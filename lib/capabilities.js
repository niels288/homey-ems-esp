// How EMS-ESP entities become Homey capabilities (ADR 0001). Pure: no I/O.

/** Flattens a `/api/<device>/values` answer to `{ key: raw }`; circuits become `hc1.seltemp`, matching the `/entities` keys. */
function flattenValues(values) {
	const flat = {};
	for (const [name, value] of Object.entries(values)) {
		if (value !== null && typeof value === "object") {
			for (const [inner, innerValue] of Object.entries(value)) {
				flat[`${name}.${inner}`] = innerValue;
			}
		} else {
			flat[name] = value;
		}
	}
	return flat;
}

// The gateway's "boolean format" setting picks on/off, ON/OFF, true/false or 1/0, and on/off come in its
// language: EMS-ESP's own translations (src/core/locale_translations.h), compared as is because
// lowercasing "AÇIK" does not give "açık".
const ON = [
	...["on", "an", "aan", "på", "włączono", "açık", "zap"],
	...["ON", "AN", "AAN", "PÅ", "wł.", "AÇIK", "ZAP"],
	...["true", true, 1],
];
const OFF = [
	...["off", "aus", "uit", "av", "wyłączono", "kapalı", "vyp"],
	...["OFF", "AUS", "UIT", "AV", "wył.", "KAPALI", "VYP"],
	...["false", false, 0],
];

// The only settings Homey may write, as `<device type>/<key>`, each with the gateway owner's go-ahead (AGENTS.md: Critical Change).
// Numbers carry limits stricter than the gateway's (which allows 254 °C), so a wrong flow cannot do harm (ADR 0006).
// A choice names its fixed capability; its values are the gateway's enum positions, so the list length must match.
// Tested on an EnviLine + HMC310 (2026-10-20, 2026-12-20): it ignores the boiler's `dhw.onetime` and `dhw.seltemp`
// and the thermostat's `hc1.mode`; the tank temperature is the boiler's switch-off temperature per mode.
const SETTINGS = {
	"thermostat/dhw.charge": {},
	"boiler/auxheateronly": {},
	"boiler/auxheateroff": {},
	"boiler/hpmaxpower": { min: 50, max: 100, step: 10 },
	"boiler/dhw.comfoff": { min: 45, max: 60, step: 1 },
	"boiler/dhw.ecooff": { min: 45, max: 60, step: 1 },
	"thermostat/hc1.seltemp": { min: 15, max: 25, step: 0.5 },
	"thermostat/hc1.offsettemp": { min: -5, max: 5, step: 1 },
	"thermostat/dhw.mode": { choice: "ems_dhw_mode", count: 5 },
};

/**
 * The capability for one entity, or null when the app does not expose it (commands, unknown meta).
 * A writeable entity off the allowlist is only shown, and only when the user picks it: `optIn` (ADR 0011).
 * `factor` scales the EMS-ESP number to the capability's unit (kW → W); `names` are the texts of a list.
 * @returns {{ id: string, options: object, factor: number, choices?: string[], names?: string[], optIn?: true } | null}
 */
function capabilityFor(key, meta, type) {
	if (!meta.type) return null;
	if (!meta.writeable) return readingFor(key, meta);
	const setting = settingFor(key, meta, SETTINGS[`${type}/${key}`]);
	if (setting) return setting;
	// A command such as "reset" has no value to show.
	if (meta.readable === false) return null;
	const reading = readingFor(key, meta);
	return reading && { ...reading, optIn: true };
}

function readingFor(key, meta) {
	const base = baseCapability(meta);
	if (!base) return null;
	const options = { title: { en: meta.fullname || key } };
	if (base === "ems_number" && meta.uom) options.units = { en: meta.uom };
	const factor = meta.uom === "kW" ? 1000 : 1;
	const reading = { id: idOf(base, key), options, factor };
	return meta.type === "enum" && meta.enum
		? { ...reading, names: meta.enum }
		: reading;
}

function settingFor(key, meta, setting) {
	if (!setting) return null;
	const title = { en: meta.fullname || key };
	if (meta.type === "boolean")
		return { id: idOf("ems_switch", key), options: { title }, factor: 1 };
	if (meta.type === "number" && setting.min !== undefined) {
		const { min, max, step } = setting;
		const options = { title, min, max, step, units: { en: meta.uom ?? "" } };
		return { id: idOf("ems_setpoint", key), options, factor: 1 };
	}
	if (meta.type === "enum" && meta.enum?.length === setting.count) {
		const id = idOf(setting.choice, key);
		return { id, options: { title }, factor: 1, choices: meta.enum };
	}
	return null;
}

function idOf(base, key) {
	return `${base}.${key.replaceAll(".", "_")}`;
}

/**
 * The value EMS-ESP takes for a Homey value of a setting: a choice is written as its enum position.
 * Throws for a number outside the setting's limits; the slider keeps to them, a flow may not.
 */
function gatewayValue({ id, options }, value) {
	const base = id.split(".")[0];
	if (base === "ems_switch") return Boolean(value);
	if (base === "ems_setpoint") {
		if (typeof value !== "number" || value < options.min || value > options.max)
			throw new RangeError(
				`${options.title.en}: ${value} is outside ${options.min}–${options.max}`,
			);
		return value;
	}
	return Number(value);
}

// EMS-ESP's heat pump activities in its own order (enum_hpactivity); it names them in the gateway's language,
// so defrosting is recognised by position. The length check keeps a firmware that reorders them from lying.
const ACTIVITIES = 8;
const DEFROST = 6;

/** "Defrosting" as on/off, derived from the heat pump's activity; none when the device reports no activity. */
function defrostCapabilities(entities) {
	const activity = entities.hpactivity?.enum;
	if (activity?.length !== ACTIVITIES) return [];
	return [
		{
			id: "ems_boolean.defrosting",
			key: "defrosting",
			source: "hpactivity",
			whenText: activity[DEFROST],
			options: { title: { en: "Defrosting", nl: "Ontdooien" } },
			factor: 1,
		},
	];
}

function baseCapability({ type, uom }) {
	if (type === "boolean") return "ems_boolean";
	if (type === "enum" || type === "string") return "ems_text";
	if (type !== "number") return null;
	if (uom === "°C") return "measure_temperature";
	if (uom === "kW" || uom === "W") return "measure_power";
	if (uom === "kWh") return "meter_power";
	if (uom === "%") return "ems_percent";
	return "ems_number";
}

// EMS-ESP sends 0xFFFFFFFF for a 32-bit value the device never set; uptimes in minutes get it divided by 60.
const UNSET = [0xffffffff, Math.floor(0xffffffff / 60)];

/** Converts a raw EMS-ESP value for a capability from `capabilityFor`; null when there is no usable value. */
function homeyValue({ id, factor, choices, whenText }, raw) {
	const base = id.split(".")[0];
	if (whenText !== undefined)
		return raw === undefined ? null : raw === whenText;
	if (base === "ems_boolean" || base === "ems_switch") {
		if (ON.includes(raw)) return true;
		if (OFF.includes(raw)) return false;
		return null;
	}
	if (base === "ems_text") return raw === undefined ? null : String(raw);
	if (choices) {
		const position = choices.indexOf(raw);
		return position === -1 ? null : String(position);
	}
	return isSet(raw) ? raw * factor : null;
}

/** True for a number the device actually reported. */
function isSet(raw) {
	return typeof raw === "number" && !UNSET.includes(raw);
}

const STANDARD_UNITS = {
	measure_temperature: "°C",
	measure_power: "W",
	meter_power: "kWh",
	ems_percent: "%",
};

/** The unit Homey shows for a capability from `capabilityFor`; empty for text and on/off values. */
function unitsOf({ id, options }) {
	return options.units?.en ?? STANDARD_UNITS[id.split(".")[0]] ?? "";
}

const BASES = [
	"measure_temperature",
	"measure_power",
	"meter_power",
	"ems_number",
	"ems_percent",
	"ems_boolean",
	"ems_text",
	"ems_cop",
	"ems_switch",
	"ems_setpoint",
	"ems_dhw_mode",
];

/** True for capabilities Homey may write to the gateway. */
function isSetting(capabilityId) {
	return SETTING_BASES.includes(capabilityId.split(".")[0]);
}

const SETTING_BASES = ["ems_switch", "ems_setpoint", "ems_dhw_mode"];

/** True for capabilities that discovery creates (and may remove again), as opposed to ones a user or Homey added. */
function isDiscovered(capabilityId) {
	return (
		capabilityId.includes(".") && BASES.includes(capabilityId.split(".")[0])
	);
}

/**
 * What a device shows. The user hides readings and picks opt-in values, so an update adds new readings
 * on its own but never dozens of settings.
 */
function isShown({ key, optIn }, { hidden, picked }) {
	return optIn ? picked.includes(key) : !hidden.includes(key);
}

module.exports = {
	flattenValues,
	capabilityFor,
	defrostCapabilities,
	gatewayValue,
	homeyValue,
	isDiscovered,
	isSet,
	isSetting,
	isShown,
	unitsOf,
};
