// The card stays calm while the states change.
const { test, expect } = require("card-tests");
const { CONFIG, EVENTS, STATES, TYPE, hass, id, states, unfold } = require("./machine");

// The card redraws once a minute, for the clock times on it.
const noon = (page) => page.clock.setFixedTime(new Date("2026-01-01T12:00:00"));

test("a running program updates the elements instead of building them anew", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass(STATES.running));
  await unfold(card);
  for (const change of [
    { progress: 31, remaining: 5300 },
    { phase: "Drying", estimated: "on" },
    { silence: "on", silence_left: 1200 },
    { started_count: 43 },
  ]) await card.expectKept("*", states(change));
});

test("so do options, settings and hints", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass({ RinseAidLack: "Present" }));
  await unfold(card);
  for (const change of [
    { extradry: "on", rinseaid: "R01" },
    { selected: "Auto2", remaining: 3600, delay_set: 1800 },
    { SaltLack: "Present", SaltNearlyEmpty: "Present" },
    { starter: "on", preselect: JSON.stringify({ program: "Eco50", on: [], off: [] }) },
  ]) await card.expectKept("*", states(change));
});

test("what stays is kept from the start to the end of a program", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass());
  await unfold(card);
  for (const name of ["delayed", "running", "paused", "finished", "door open", "off"])
    await card.expectKept("ha-card, .head, .dicon, .dicon > ha-icon, .name, .status, .fold *", states(STATES[name]));
});

test("row: the elements are kept", async ({ card }) => {
  await card.mount(TYPE, { mode: "row" }, hass(STATES.running));
  await card.expectKept("*", states({ progress: 31, remaining: 5300, SaltLack: "Present" }));
  await card.expectKept("ha-card, .dicon, .dicon > ha-icon, .text, .r-name", states(STATES.finished));
});

test("nothing moves", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass());
  await card.expectStill(".fold >> nth=-1", ...[{ extradry: "on" }, { delay_set: 1800 }, { selected: "Auto2" }, { starter: "on" }].map(states));
  await card.set(states(STATES.running));
  await card.expectStill(".fold >> nth=-1", ...[{ progress: 31 }, { phase: "Drying" }, { silence: "on", silence_left: 1200 }, { speed: "on" }].map(states));
});

for (const mode of ["full", "row"]) {
  test(`${mode}: other devices do not matter`, async ({ card, page }) => {
    await noon(page);
    await card.mount(TYPE, { mode }, hass(STATES.running));
    await card.expectUntouched({ "light.other": "on" });
  });
}

test("the time it is done moves with the clock", async ({ card, page }) => {
  await noon(page);
  await card.mount(TYPE, {}, hass(STATES.running));
  const before = await card.get(".sub").textContent();
  await page.clock.setFixedTime(new Date("2026-01-01T12:05:00"));
  await card.set({ "light.other": "on" });
  await expect(card.get(".sub")).not.toHaveText(before);
});

test("a tap counts although the card changes under the finger", async ({ card, page }) => {
  await card.mount(TYPE, {}, hass());
  await card.get(`[data-entity='${id("halfload")}']`).hover();
  await page.mouse.down();
  await card.set(states({ remaining: 7100, extradry: "on" }));
  await page.mouse.up();
  expect(await card.calls()).toEqual([{ service: "homeassistant.toggle", data: { entity_id: id("halfload") } }]);
});

test("the keyboard keeps its place", async ({ card, page }) => {
  await card.mount(TYPE, {}, hass());
  const more = card.get("[data-act='delay'][data-dir='1']");
  await more.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press("Enter");
  await expect(card.get("[data-act='delay-pick']")).toHaveValue("60");
  await card.set(states({ extradry: "on" }));
  await expect(more).toBeFocused();
});

test("an open drop-down is left alone, the rest of the card goes on", async ({ card }) => {
  await card.mount(TYPE, {}, hass());
  const program = card.get("[data-act='program']");
  await program.focus();
  await card.set(states({ selected: "Auto2", SaltLack: "Present" }));
  await expect(program).toHaveValue("Eco50");
  await expect(card.get(".hint")).toHaveCount(1);
  await program.blur();
  await expect(program).toHaveValue("Auto2");
});

test("a choice from a drop-down shows at once", async ({ card }) => {
  await card.mount(TYPE, {}, hass());
  const program = card.get("[data-act='program']");
  await program.focus();
  await program.selectOption("Auto2");
  await expect(program).toBeDisabled();
  await card.set(states({ selected: "Auto2" }));
  await expect(program).toBeEnabled();
  await expect(program).toHaveValue("Auto2");
});

test("a folded area stays as it was opened", async ({ card }) => {
  await card.mount(TYPE, {}, hass());
  const care = card.get("[data-fold='care']");
  await care.click();
  await card.set(states({ ...STATES.running, [EVENTS[0]]: "Present" }));
  await expect(care).toHaveAttribute("aria-expanded", "true");
  await expect(card.get(".fold-body")).toHaveCount(1);
  await care.click();
  await expect(card.get(".fold-body")).toHaveCount(0);
});

test("switching between card and row in the editor leaves nothing behind", async ({ card, page }) => {
  const config = (next) => page.evaluate(([type, c]) => document.querySelector(type).setConfig(c), [TYPE, { type: `custom:${TYPE}`, ...next }]);
  const look = () => card.get("ha-card").evaluate((el) => [...el.attributes].map(({ name, value }) => `${name}=${value}`).sort());
  await card.mount(TYPE, {}, hass());
  const full = await look();
  await config({ mode: "row" });
  await expect(card.get("[data-tap]")).toHaveCount(1);
  await config({});
  expect(await look()).toEqual(full);
});

test("what card-mod adds to the card stays", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass());
  await card.get("ha-card").evaluate((el) => el.append(document.createElement("card-mod")));
  await card.expectKept("card-mod", states({ state: "Run" }));
});

test("a switch that changes under the finger is not switched back", async ({ card, page }) => {
  await card.mount(TYPE, CONFIG, hass());
  const chip = card.get(`[data-entity='${id("extradry")}']`);
  await chip.hover();
  await page.mouse.down();
  await card.set(states({ extradry: (await chip.getAttribute("aria-checked")) === "true" ? "off" : "on" }));
  await page.mouse.up();
  expect(await card.calls()).toEqual([]);
  await chip.click();
  expect(await card.calls()).toHaveLength(1);
});
