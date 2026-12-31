// The installation's settings, to tell which ones differ after a restart (ADR 0014). Pure: no I/O.
const { isSetting } = require("./capabilities");

// Writeable, but the installation changes these itself, as `<device type>/<name>` in any circuit.
const CHANGES_BY_ITSELF = new Set([
	"boiler/selflowtemp",
	"boiler/seltemp",
	"boiler/seltemplow",
	"boiler/circ",
	"boiler/onetime",
	"boiler/disinfecting",
	"boiler/primepump",
	"boiler/primepumpmod",
	"boiler/vc0valve",
	"boiler/hp3way",
	"boiler/heatcable",
	"boiler/elheatstep1",
	"boiler/elheatstep2",
	"boiler/elheatstep3",
	"thermostat/seltemp",
	"thermostat/tempautotemp",
	"thermostat/charge",
]);

/**
 * The settings among a poll's readings, by entity key. One from a list is kept as its position, because the
 * gateway names it in its own language; free text (clock, time programs) is left out.
 */
function settingsOf(type, capabilities, readings) {
	const valueById = new Map(readings.map(({ id, value }) => [id, value]));
	const settings = {};
	for (const capability of capabilities) {
		if (!isKept(type, capability)) continue;
		const value = valueById.get(capability.id) ?? null;
		const kept = capability.names ? positionOf(capability.names, value) : value;
		if (kept !== null) settings[capability.key] = kept;
	}
	return settings;
}

function isKept(type, { id, key, optIn, names }) {
	if (!optIn && !isSetting(id)) return false;
	if (id.startsWith("ems_text.") && !names) return false;
	return !CHANGES_BY_ITSELF.has(`${type}/${key.split(".").at(-1)}`);
}

function positionOf(names, name) {
	const position = names.indexOf(name);
	return position === -1 ? null : position;
}

/** The keys that have another value than before; one without a value on either side says nothing. */
function changedKeys(before, now) {
	return Object.keys(now).filter(
		(key) => key in before && String(before[key]) !== String(now[key]),
	);
}

module.exports = { changedKeys, settingsOf };
