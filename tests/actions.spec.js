// Every control sends exactly the right command.
const { test, expect } = require("card-tests");
const { CONFIG, STATES, TYPE, hass, id, leaveAndReturn, states, stopClock, unfold } = require("./machine");

const act = (name) => `[data-act='${name}']`;
const of = (key) => `[data-entity='${id(key)}']`;
const press = (selector) => (card) => card.get(selector).click();
const pick = (selector, value) => (card) => card.get(selector).selectOption(value);
const preselected = (program, on, off) => ({ entity_id: id("preselect"), value: JSON.stringify({ program, on, off }) });
const toggled = (key) => ["homeassistant.toggle", { entity_id: id(key) }];

// [what, changes from the ready dishwasher, what the user does, the one action that follows]
const CASES = [
  ["switch on", STATES.off, press(act("power")), "switch.turn_on", { entity_id: id("power") }],
  ["switch off", {}, press(act("power-off")), "switch.turn_off", { entity_id: id("power") }],
  ["start the chosen program", {}, press(act("start")), "select.select_option", { entity_id: id("active"), option: "Eco50" }],
  ["choose a program", {}, pick(act("program"), "Auto2"), "select.select_option", { entity_id: id("selected"), option: "Auto2" }],
  ["an option before the start", {}, press(of("extradry")), ...toggled("extradry")],
  ["silence while it runs", STATES.running, press(of("silence")), ...toggled("silence")],
  ["speed up while it runs", STATES.running, press(of("speed")), ...toggled("speed")],
  ["the user's own switch", {}, press(of("starter")), ...toggled("starter")],
  ["acknowledge a hint", { SaltLack: "Present", RinseAidLack: "Present" }, press("[data-hint='RinseAidLack']"),
    "select.select_option", { entity_id: id("ack_select"), option: "RinseAidLack (8)" }],
  ["preselect machine care when it is due", { MachineCareReminder: "Present" }, press(act("care-program")),
    "select.select_option", { entity_id: id("selected"), option: "MachineCare" }],
  ["a setting of the dishwasher", {}, pick(of("waterhardness"), "H07"), "select.select_option", { entity_id: id("waterhardness"), option: "H07" }],
  ["program when switched on", {}, pick(act("pre-program"), "Quick45"),
    "input_text.set_value", preselected("Quick45", ["extradry"], ["halfload", "variospeedplus"])],
  ["add an option when switched on", {}, press("[data-opt='halfload']"),
    "input_text.set_value", preselected("Auto2", ["extradry", "halfload"], ["variospeedplus"])],
  ["remove an option when switched on", {}, press("[data-opt='extradry']"),
    "input_text.set_value", preselected("Auto2", [], ["extradry", "halfload", "variospeedplus"])],
];
for (const [name, changes, use, service, data] of CASES) {
  test(name, async ({ card }) => {
    await card.mount(TYPE, CONFIG, hass(changes));
    await unfold(card);
    await use(card);
    expect(await card.calls()).toEqual([{ service, data }]);
  });
}

test("acknowledge with the button, if there is no list", async ({ card }) => {
  const data = hass({ SaltLack: "Present" }, { without: ["ack_select"] });
  const ack = "button.demo_acknowledgeevent";
  data.states[ack] = "unknown";
  data.entities[ack] = { platform: "mqtt", device_id: data.entities[id("state")].device_id };
  await card.mount(TYPE, {}, data);
  await card.get(act("ack")).click();
  expect(await card.calls()).toEqual([{ service: "button.press", data: { entity_id: ack } }]);
});

test("cancelling needs a second tap within four seconds", async ({ card, page }) => {
  await stopClock(page);
  await card.mount(TYPE, {}, hass(STATES.running));
  const abort = card.get(act("abort"));
  const before = await abort.getAttribute("aria-label");
  await abort.click();
  await expect(abort).not.toHaveAttribute("aria-label", before);
  await page.clock.runFor(4000);
  await expect(abort).toHaveAttribute("aria-label", before);
  await abort.click();
  expect(await card.calls()).toEqual([]);
  await abort.click();
  expect(await card.calls()).toEqual([{ service: "button.press", data: { entity_id: id("abort") } }]);
});

test("cancelling starts over when the card was away in between", async ({ card, page }) => {
  await card.mount(TYPE, {}, hass(STATES.running));
  const abort = card.get(act("abort"));
  const before = await abort.getAttribute("aria-label");
  await abort.click();
  // a tap on a phone does not focus the button
  await abort.blur();
  await leaveAndReturn(page);
  await expect(abort).toHaveAttribute("aria-label", before);
  await abort.click();
  expect(await card.calls()).toEqual([]);
});

test("holding Enter asks, but does not cancel", async ({ card, page }) => {
  await card.mount(TYPE, {}, hass(STATES.running));
  await card.get(act("abort")).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(card.get(act("abort"))).toHaveClass(/ask/);
  expect(await card.calls()).toEqual([]);
});

test("without a known program each one can be picked, also the first", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass({ selected: "unknown", preselect: JSON.stringify({ program: "Gone" }) }));
  await unfold(card);
  for (const name of ["program", "pre-program"]) {
    await expect(card.get(act(name))).toHaveValue("");
    await card.get(act(name)).selectOption("001");
  }
  expect((await card.calls()).map(({ service }) => service)).toEqual(["select.select_option", "input_text.set_value"]);
});

test.describe("delayed start", () => {
  const written = (minutes) => [{ service: "number.set_value", data: { entity_id: id("delay_set"), value: minutes * 60 } }];
  const less = `${act("delay")}[data-dir='-1']`;
  const more = `${act("delay")}[data-dir='1']`;

  test("quick steps are sent as one change", async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, {}, hass());
    for (const step of [more, more, more, less]) await card.get(step).click();
    await expect(card.get(act("delay-pick"))).toHaveValue("60");
    await page.clock.runFor(1000);
    expect(await card.calls()).toEqual(written(60));
  });

  test("a time from the list", async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, {}, hass());
    await card.get(act("delay-pick")).selectOption("90");
    await page.clock.runFor(1000);
    expect(await card.calls()).toEqual(written(90));
  });

  test("a time set elsewhere shows as it is", async ({ card }) => {
    await card.mount(TYPE, {}, hass({ delay_set: 45 * 60 }));
    await expect(card.get(act("delay-pick"))).toHaveValue("45");
  });

  test("is sent at once when the user leaves, and only once", async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, {}, hass());
    await card.get(more).click();
    await leaveAndReturn(page);
    expect(await card.calls()).toEqual(written(30));
    // out of the page there is no answer, which is no error
    await page.evaluate((type) => (window.away = document.querySelector(type)).remove(), TYPE);
    await page.clock.runFor(6000);
    await page.evaluate(() => document.body.append(window.away));
    await card.set(states({ delay_set: 1800 }));
    expect(await card.calls()).toEqual([]);
    await expect(card.get(act("delay-pick"))).toHaveValue("30");
    await expect(card.get(".msg")).toHaveCount(0);
  });

  test("ends at right away and at 24 hours", async ({ card }) => {
    await card.mount(TYPE, {}, hass());
    await expect(card.get(less)).toBeDisabled();
    await expect(card.get(more)).toBeEnabled();
    await card.set(states({ delay_set: 24 * 3600 }));
    await expect(card.get(less)).toBeEnabled();
    await expect(card.get(more)).toBeDisabled();
  });
});

test.describe("options for every start", () => {
  const turnOn = (key) => ({ service: "switch.turn_on", data: { entity_id: id(key) } });
  const start = { service: "select.select_option", data: { entity_id: id("active"), option: "Eco50" } };
  const choose = { service: "select.select_option", data: { entity_id: id("selected"), option: "Auto2" } };

  test("start: options one by one, then the delay just picked, then the program", async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, { start_options: ["halfload", "extradry"] }, hass({ halfload: "on" }));
    await card.get(`${act("delay")}[data-dir='1']`).click();
    await card.get(act("start")).click();
    expect(await card.calls()).toEqual([turnOn("extradry")]);
    await card.set(states({ extradry: "on" }));
    await page.clock.runFor(300);
    expect(await card.calls()).toEqual([{ service: "number.set_value", data: { entity_id: id("delay_set"), value: 1800 } }]);
    await card.set(states({ delay_set: 1800 }));
    await page.clock.runFor(300);
    expect(await card.calls()).toEqual([start]);
  });

  test("an option the program does not allow does not stop the start", async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, { start_options: ["extradry"] }, hass());
    await card.get(act("start")).click();
    await page.clock.runFor(5500);
    expect(await card.calls()).toEqual([turnOn("extradry"), start]);
  });

  test("a new program resets them on the dishwasher, so they are set again", async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, { start_options: ["extradry"] }, hass({ extradry: "on" }));
    await card.get(act("program")).selectOption("Auto2");
    expect(await card.calls()).toEqual([choose]);
    await card.set(states({ selected: "Auto2", extradry: "off" }));
    await page.clock.runFor(300);
    expect(await card.calls()).toEqual([turnOn("extradry")]);
  });
});

test("row: tap, hold and keys run its actions, the button only its own", async ({ card, page }) => {
  await stopClock(page);
  const hold_action = { action: "navigate", navigation_path: "/demo" };
  await card.mount(TYPE, { mode: "row", hold_action }, hass());
  const row = card.get("[data-tap]");
  const at = { position: { x: 60, y: 10 } };
  const sent = async () => (await card.events()).map(({ type, detail }) => [type, detail.action, detail.config.entity, detail.config.tap_action]);
  const tap = ["hass-action", "tap", id("state"), { action: "more-info" }];
  await row.click(at);
  expect(await sent()).toEqual([tap]);
  for (const key of ["Enter", " "]) {
    await row.press(key);
    expect(await sent()).toEqual([tap]);
  }

  await row.hover(at);
  await page.mouse.down();
  await page.clock.runFor(600);
  await page.mouse.up();
  const [held, ...more] = await card.events();
  expect([held.detail.action, held.detail.config.hold_action, more]).toEqual(["hold", hold_action, []]);

  const start = await card.get(act("start")).boundingBox();
  // the second tap hits the button while it waits
  for (let i = 0; i < 2; i++) await page.mouse.click(start.x + start.width / 2, start.y + start.height / 2);
  expect(await card.calls()).toHaveLength(1);
  expect(await card.events()).toEqual([]);
});
