// A made-up dishwasher, switched on and ready, as hcpy describes it over MQTT.
const TYPE = "hcpy-dishwasher-card";
const DEVICE = "demo-dishwasher";

// Key used in the tests → entity id
const IDS = {
  state: "sensor.demo_status_operationstate",
  phase: "sensor.demo_programphase",
  progress: "sensor.demo_programprogress",
  remaining: "sensor.demo_remainingprogramtime",
  estimated: "binary_sensor.demo_remainingprogramtimeisestimated",
  active: "select.demo_activeprogram",
  selected: "select.demo_selectedprogram",
  door: "sensor.demo_doorstate",
  delay: "sensor.demo_startinrelative",
  delay_set: "number.demo_option_startinrelative",
  remote_start: "binary_sensor.demo_remotecontrolstartallowed",
  abort: "button.demo_abortprogram",
  power: "switch.demo_setting_powerstate",
  ack_select: "select.demo_acknowledgeevent",
  favorite: "sensor.demo_favorite_001_name",
  started_count: "sensor.demo_all_count_started",
  rinseaid: "select.demo_setting_rinseaid",
  waterhardness: "select.demo_setting_waterhardness",
  extradry: "switch.demo_option_extradry",
  halfload: "switch.demo_option_halfload",
  variospeedplus: "switch.demo_option_variospeedplus",
  silence: "switch.demo_option_silenceondemand",
  silence_left: "sensor.demo_silenceondemandremainingtime",
  speed: "switch.demo_setting_speedondemand",
  // helpers of the user, not part of the dishwasher
  starter: "input_boolean.starter",
  preselect: "input_text.preselect",
};
const EVENTS = [
  "AquaStopOccured", "DrainPumpBlocked", "DrainingNotPossible", "InternalError", "LowWaterPressure", "LowVoltage",
  "SaltLack", "RinseAidLack", "CheckFilterSystem", "WaterheaterCalcified", "SaltNearlyEmpty", "RinseAidNearlyEmpty",
  "MachineCareReminder", "MachineCareAndFilterCleaningReminder", "SmartFilterCleaningReminder",
];
for (const name of EVENTS) IDS[name] = `sensor.demo_event_${name.toLowerCase()}`;
const HELPERS = ["starter", "preselect"];
// With the user's two helpers
const CONFIG = { starter_entity: IDS.starter, preselect_entity: IDS.preselect };

const id = (key) => IDS[key];
// { power: "on" } -> { "switch.demo_setting_powerstate": "on" }
const states = (changes) => Object.fromEntries(Object.entries(changes).map(([key, value]) => [id(key), value]));

const PROGRAMS = ["001", "Auto2", "Eco50", "Quick45", "MachineCare", "SuperClean60"];
const choice = (state, options) => ({ state, attributes: { options } });

const READY = {
  state: "Ready",
  phase: "None",
  progress: 0,
  remaining: 7200,
  estimated: "off",
  active: choice("unknown", PROGRAMS),
  selected: choice("Eco50", PROGRAMS),
  door: "Closed",
  delay: 0,
  delay_set: 0,
  remote_start: "on",
  abort: "unknown",
  power: "on",
  ack_select: choice("unknown", EVENTS.map((name, i) => `${name} (${i + 1})`)),
  favorite: "Sunday plates",
  started_count: 42,
  rinseaid: choice("R03", ["Off", "R01", "R02", "R03"]),
  waterhardness: choice("H04", ["H00", "H04", "H07"]),
  extradry: "off",
  halfload: "off",
  variospeedplus: "off",
  silence: "off",
  silence_left: 0,
  speed: "off",
  ...Object.fromEntries(EVENTS.map((name) => [name, "Off"])),
  starter: { state: "off", attributes: { friendly_name: "My start", icon: "mdi:timer" } },
  preselect: JSON.stringify({ program: "Auto2", on: ["extradry"], off: ["halfload", "variospeedplus"] }),
};

const run = (state, more) => ({ state, phase: "MainWash", active: "Eco50", remaining: 5400, progress: 30, ...more });
// The other states of the dishwasher, as changes from READY.
const STATES = {
  ready: {},
  "door open": { door: "Open" },
  "remote start locked": { remote_start: "off" },
  off: { state: "Inactive", power: "off" },
  delayed: { state: "DelayedStart", active: "Eco50", delay: 7800 },
  running: run("Run"),
  paused: run("Pause"),
  aborting: run("Aborting"),
  finished: { state: "Finished", active: "Eco50", remaining: 0, progress: 100 },
  "action required": { state: "ActionRequired" },
  error: { state: "Error" },
  unavailable: Object.fromEntries(Object.keys(READY).filter((key) => !HELPERS.includes(key)).map((key) => [key, "unavailable"])),
};

// `without`: entities this dishwasher does not have.
const hass = (changes = {}, { without = [] } = {}) => {
  const keys = Object.keys(READY).filter((key) => !without.includes(key));
  const full = (value) => (value !== null && typeof value === "object" ? value : { state: value });
  return {
    states: states(
      Object.fromEntries(
        keys.map((key) => {
          const own = full(READY[key]);
          const next = full(changes[key] ?? {});
          return [key, { ...own, ...next, attributes: { friendly_name: `Demo ${key}`, ...own.attributes, ...next.attributes } }];
        })
      )
    ),
    entities: Object.fromEntries(
      keys.filter((key) => !HELPERS.includes(key)).map((key) => [id(key), { platform: "mqtt", device_id: DEVICE }])
    ),
    devices: { [DEVICE]: { name: "Demo" } },
  };
};

// Opens both folds, care and settings.
const unfold = async (card) => {
  for (const fold of ["care", "settings"]) await card.get(`[data-fold='${fold}']`).click();
};

// Time stands still from now on, until page.clock.runFor().
const stopClock = async (page) => {
  await page.clock.install({ time: new Date("2026-01-01T12:00:00") });
  await page.clock.pauseAt(new Date("2026-01-01T12:00:10"));
};

// Out of the page and back, as when the user looks at another view in between.
const leaveAndReturn = (page) =>
  page.evaluate((type) => {
    const card = document.querySelector(type);
    card.remove();
    document.body.append(card);
  }, TYPE);

module.exports = { CONFIG, DEVICE, EVENTS, IDS, STATES, TYPE, hass, id, leaveAndReturn, states, stopClock, unfold };
