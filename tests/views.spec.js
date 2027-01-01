// What the card offers in each state of the dishwasher, and that nothing keeps spinning there.
const { test, expect } = require("card-tests");
const { CONFIG, DEVICE, EVENTS, IDS, STATES, TYPE, hass, id, states, unfold } = require("./machine");

const ALWAYS = ["ack", "fold", "pre-opt", "pre-program"];
const SETUP = [...ALWAYS, "care-program", "delay", "delay-pick", "program", "setting", "toggle extradry", "toggle halfload", "toggle starter", "toggle variospeedplus"];
const DONE = [...ALWAYS, "power-off", "setting", "toggle starter"];
// Enabled controls by state: in the full card with both folds open, and in the row.
const VIEWS = {
  ready: [[...SETUP, "power-off", "start"], ["start"]],
  "door open": [[...SETUP, "power-off"], []],
  "remote start locked": [[...SETUP, "power-off"], []],
  off: [[...SETUP, "power"], ["power"]],
  delayed: [[...ALWAYS, "abort"], ["abort"]],
  running: [[...ALWAYS, "abort", "toggle silence", "toggle speed"], ["abort"]],
  paused: [[...ALWAYS, "abort"], ["abort"]],
  aborting: [ALWAYS, []],
  finished: [DONE, []],
  "action required": [DONE, []],
  error: [DONE, []],
  unavailable: [[], []],
};
const offered = async (card) => {
  const all = await card.get("[data-act]:not([disabled])").evaluateAll((found) => found.map((el) => ({ ...el.dataset })));
  const name = ({ act, entity }) => (act === "toggle" ? `toggle ${Object.keys(IDS).find((key) => IDS[key] === entity)}` : act);
  return [...new Set(all.map(name))].sort();
};

for (const [name, [full, row]] of Object.entries(VIEWS)) {
  test(`full ${name}`, async ({ card }) => {
    await card.mount(TYPE, CONFIG, hass({ MachineCareReminder: "Present" }));
    await unfold(card);
    await card.set(states(STATES[name]));
    expect(await offered(card)).toEqual([...full].sort());
    await card.expectRest();
  });

  test(`row ${name}`, async ({ card }) => {
    await card.mount(TYPE, { mode: "row" }, hass());
    await card.set(states(STATES[name]));
    await expect(card.get("[data-tap]")).toHaveCount(1);
    expect(await offered(card)).toEqual(row);
    await card.expectRest();
  });
}

for (const language of ["en", "de"]) {
  test(`everything at once fits into a narrow column (${language})`, async ({ card }) => {
    const everything = Object.fromEntries(EVENTS.map((name) => [name, "Present"]));
    await card.mount(TYPE, CONFIG, { ...hass({ ...everything, door: "Open" }), language });
    await unfold(card);
    await expect(card.get(".hint")).toHaveCount(EVENTS.length);
    await card.expectFits();
    await card.set(states({ ...STATES.running, extradry: "on", halfload: "on", silence: "on", silence_left: 1200 }));
    await card.expectFits();
  });

  test(`row fits into a narrow column (${language})`, async ({ card }) => {
    await card.mount(TYPE, { mode: "row" }, { ...hass({ ...STATES.running, SaltLack: "Present" }), language });
    await card.expectFits();
  });
}

test("the power switch tells that it is off, but a running program wins", async ({ card }) => {
  await card.mount(TYPE, {}, hass({ power: "off" }));
  await expect(card.get("[data-act='power']")).toBeVisible();
  await card.set(states({ ...STATES.running, power: "off" }));
  await expect(card.get("[data-act='abort']")).toBeVisible();
  await expect(card.get("[data-act='power']")).toHaveCount(0);
});

test("progress only while a program runs", async ({ card }) => {
  await card.mount(TYPE, {}, hass(STATES.running));
  await expect(card.get("[role='progressbar']")).toHaveAttribute("aria-valuenow", "30");
  await card.set(states(STATES.finished));
  await expect(card.get("[role='progressbar']")).toHaveCount(0);
});

test("speeding up cannot be taken back", async ({ card }) => {
  await card.mount(TYPE, {}, hass({ ...STATES.running, speed: "on" }));
  await expect(card.get(`[data-entity='${id("speed")}']`)).toHaveCount(0);
  await expect(card.get(".tag")).toHaveCount(1);
});

test("care tells empty, nearly empty and fine apart", async ({ card }) => {
  await card.mount(TYPE, {}, hass());
  await unfold(card);
  const seen = new Set();
  for (const change of [{}, { SaltNearlyEmpty: "Present" }, { SaltLack: "Present" }]) {
    await card.set(states(change));
    seen.add(await card.get(".cs").first().textContent());
  }
  expect(seen.size).toBe(3);
});

test("row: names the most urgent problem, no reminders", async ({ card }) => {
  await card.mount(TYPE, { mode: "row" }, hass());
  const line = card.get(".t-line");
  const calm = await line.textContent();
  await card.set(states({ SaltNearlyEmpty: "Present" }));
  await expect(line).toHaveText(calm);
  await card.set(states({ SaltLack: "Present", DrainPumpBlocked: "Present" }));
  await expect(line).toContainText("Drain pump blocked");
  await expect(line).not.toContainText("Salt");
});

test("hints also come from event entities", async ({ card }) => {
  const data = hass({}, { without: ["SaltLack"] });
  const event = "event.demo_event_saltlack";
  data.states[event] = { state: "2026-01-01T08:00:00+00:00", attributes: { event_type: "Present" } };
  data.entities[event] = { platform: "mqtt", device_id: DEVICE };
  await card.mount(TYPE, {}, data);
  await expect(card.get(".hint")).toHaveCount(1);
  await card.set({ [event]: { state: "2026-01-01T09:00:00+00:00", attributes: { event_type: "Confirmed" } } });
  await expect(card.get(".hint")).toHaveCount(0);
});

test("options leave out their part, or all the controls", async ({ card }) => {
  const shown = hass({ SaltLack: "Present", door: "Open" });
  const PARTS = {
    options: `[data-entity='${id("extradry")}']`,
    program: ".setup",
    hints: ".hints",
    door: ".badge",
    care: "[data-fold='care']",
    settings: "[data-fold='settings']",
    controls: "[data-act]:not([data-fold='care'])",
  };
  await card.mount(TYPE, {}, shown);
  for (const selector of Object.values(PARTS)) await expect(card.get(selector)).not.toHaveCount(0);
  for (const [part, selector] of Object.entries(PARTS)) {
    await card.page.evaluate(([type, hide]) => document.querySelector(type).setConfig({ hide }), [TYPE, [part]]);
    await expect(card.get(selector), part).toHaveCount(0);
    await expect(card.get(".head"), part).toBeVisible();
  }
});

test("programs: a favorite has its name, an unknown one is readable", async ({ card }) => {
  await card.mount(TYPE, {}, hass());
  await expect(card.get("[data-act='program'] option[value='001']")).toHaveText("Sunday plates");
  await expect(card.get("[data-act='program'] option[value='SuperClean60']")).toHaveText("Super clean 60");
});

test("renamed entities are found by their unique_id", async ({ card }) => {
  const { states: all, entities, devices } = hass(STATES.running);
  const renamed = {};
  const entries = {};
  Object.keys(entities).forEach((old, i) => {
    const [domain, name] = old.split(".");
    renamed[`${domain}.mine_${i}`] = all[old];
    entries[`${domain}.mine_${i}`] = { unique_id: `Demo-${name}` };
  });
  await card.answer({ ws: { "config/entity_registry/get_entries": entries } });
  const found = Object.fromEntries(Object.keys(renamed).map((key) => [key, { platform: "mqtt", device_id: DEVICE }]));
  await card.mount(TYPE, {}, { states: renamed, entities: found, devices });
  await expect(card.get("[data-act='abort']")).toBeVisible();
});

test("device_id picks one of two dishwashers", async ({ card }) => {
  const first = hass();
  const second = hass(STATES.running);
  const other = (key) => key.replace("demo_", "other_");
  const both = {
    states: { ...first.states, ...Object.fromEntries(Object.entries(second.states).map(([key, value]) => [other(key), value])) },
    entities: { ...first.entities, ...Object.fromEntries(Object.keys(second.entities).map((key) => [other(key), { platform: "mqtt", device_id: "other" }])) },
    devices: { ...first.devices, other: { name_by_user: "Cellar" } },
  };
  await card.mount(TYPE, { device_id: "other" }, both);
  await expect(card.get(".name")).toHaveText("Cellar");
  await expect(card.get("[data-act='abort']")).toBeVisible();
});

test("without a dishwasher both views say so, until there is one", async ({ card, page }) => {
  for (const mode of ["full", "row"]) {
    await card.mount(TYPE, { mode }, { states: {} });
    await expect(card.get(".note")).toBeVisible();
    await expect(card.get("[data-tap]")).toHaveCount(0);
    await page.evaluate((type) => document.querySelector(type).remove(), TYPE);
  }
});

test("names are text, not HTML", async ({ card }) => {
  const name = `<b class="bad">Mine</b>`;
  await card.mount(TYPE, { ...CONFIG, name, starter_name: name }, hass({ favorite: name, selected: "001" }));
  await expect(card.get(".name")).toHaveText(name);
  await expect(card.get(`[data-entity='${id("starter")}']`)).toHaveText(name);
  await expect(card.get(".bad")).toHaveCount(0);
});

test("every field of the editor has a label", async ({ card, page }) => {
  await card.mount(TYPE, {}, hass());
  const raw = await page.evaluate((type) => {
    const { schema, computeLabel } = customElements.get(type).getConfigForm();
    const fields = schema.flatMap((field) => [field, ...(field.schema || [])]);
    const texts = fields.flatMap((field) => [computeLabel(field), ...(field.selector?.select?.options || []).map((o) => o.label)]);
    return texts.filter((text) => /^[a-z]+_/.test(text));
  }, TYPE);
  expect(raw).toEqual([]);
});
