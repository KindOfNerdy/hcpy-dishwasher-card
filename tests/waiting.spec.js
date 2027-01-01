// A pressed control waits for the dishwasher and always comes to an end.
const { test, expect } = require("card-tests");
const { CONFIG, STATES, TYPE, hass, id, states, stopClock, unfold } = require("./machine");

const click = (control) => control.click();
const choose = (value) => (control) => control.selectOption(value);
const twice = async (control) => {
  await control.click();
  await control.click();
};
// [control, state before, selector, how to use it, what the dishwasher reports then]
const CONTROLS = [
  ["switch on", STATES.off, "[data-act='power']", click, { power: "on", state: "Ready" }],
  ["switch off", {}, "[data-act='power-off']", click, STATES.off],
  ["start", {}, "[data-act='start']", click, STATES.running],
  ["cancel", STATES.running, "[data-act='abort']", twice, STATES.aborting],
  ["option", {}, `[data-entity='${id("extradry")}']`, click, { extradry: "on" }],
  ["acknowledge", { SaltLack: "Present" }, "[data-act='ack']", click, { SaltLack: "Confirmed" }],
  ["program", {}, "[data-act='program']", choose("Auto2"), { selected: "Auto2" }],
  ["setting", {}, `[data-entity='${id("rinseaid")}']`, choose("R01"), { rinseaid: "R01" }],
];
for (const [name, before, selector, use, done] of CONTROLS) {
  test(`${name}: locked until the dishwasher reports it`, async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, {}, hass(before));
    await unfold(card);
    await use(card.get(selector));
    await page.clock.runFor(10);
    await expect(card.get(selector)).toBeDisabled();
    await expect(card.get(".spin")).toHaveCount(use === click || use === twice ? 1 : 0);
    await card.set(states(done));
    await page.clock.runFor(300);
    await expect(card.get(selector).and(card.get(":disabled"))).toHaveCount(0);
    await expect(card.get(".msg")).toHaveCount(0);
    await card.expectRest();
  });

  test(`${name}: free again after an error or without an answer`, async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, {}, hass(before));
    await unfold(card);
    const control = card.get(selector);
    const value = () => control.evaluate((el) => (el.localName === "select" ? el.value : el.getAttribute("aria-checked")));
    const old = await value();
    await card.answer({ error: "Not now" });
    await use(control);
    await page.clock.runFor(10);
    await expect(card.get(".msg")).toContainText("Not now");
    await expect(control).toBeEnabled();
    expect(await value()).toBe(old);
    await card.expectRest();

    await card.answer({});
    await use(control);
    await page.clock.runFor(10);
    await expect(control).toBeDisabled();
    await expect(card.get(".msg")).toHaveCount(0);
    await page.clock.runFor(31000);
    await expect(control).toBeEnabled();
    expect(await value()).toBe(old);
    await card.expectRest();
  });
}

for (const [name, answer] of [["an error", { error: "Not now" }], ["no answer", {}]]) {
  test(`delayed start: shows the dishwasher's time again after ${name}`, async ({ card, page }) => {
    await stopClock(page);
    await card.mount(TYPE, {}, hass({ delay_set: 3600 }));
    await card.answer(answer);
    await card.get("[data-act='delay'][data-dir='1']").click();
    await expect(card.get("[data-act='delay-pick']")).toHaveValue("90");
    await page.clock.runFor(7000);
    await expect(card.get("[data-act='delay-pick']")).toHaveValue("60");
    await expect(card.get(".msg")).toBeVisible();
  });
}

test("an error is gone with the next action", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass());
  await unfold(card);
  for (const selector of ["[data-act='delay'][data-dir='1']", "[data-opt='halfload']"]) {
    await card.answer({ error: "Not now" });
    await card.get("[data-act='power-off']").click();
    await expect(card.get(".msg")).toHaveCount(1);
    await card.answer({});
    await card.get(selector).click();
    await expect(card.get(".msg")).toHaveCount(0);
  }
});

test("preselection: an error is shown, the old program stays", async ({ card }) => {
  await card.mount(TYPE, CONFIG, hass());
  await unfold(card);
  await card.answer({ error: "Not now" });
  await card.get("[data-act='pre-program']").selectOption("Quick45");
  await expect(card.get(".msg")).toContainText("Not now");
  await expect(card.get("[data-act='pre-program']")).toHaveValue("Auto2");
});

test("row: an error is shown below, the button works again", async ({ card }) => {
  await card.mount(TYPE, { mode: "row" }, hass());
  await card.answer({ error: "Not now" });
  await card.get("[data-act='start']").click();
  await expect(card.get(".msg")).toContainText("Not now");
  await expect(card.get("[data-act='start']")).toBeEnabled();
  await card.expectFits();
});
