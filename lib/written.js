// Whether a setting keeps the value Homey wrote (ADR 0012). Pure: no I/O.

// The device on the bus needs a moment to take a value; until then the gateway still reports the old one.
const GRACE_MS = 60_000;
const WATCH_MS = 10 * 60_000;

/**
 * Judges a written value by a later reading: "failed" when it is another value, "held" when it needs no more
 * watching, else "wait". A switch is judged once: a hot water charge turns itself off when it is done.
 * @param {{ id: string, value: unknown, at: number }} written
 */
function verdict({ id, value, at }, reading, now) {
	const age = now - at;
	if (age < GRACE_MS) return "wait";
	if (String(reading) !== String(value)) return "failed";
	return age >= WATCH_MS || id.startsWith("ems_switch.") ? "held" : "wait";
}

module.exports = { verdict };
