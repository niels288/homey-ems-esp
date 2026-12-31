// The fault in an EMS device's `lastcode` (ADR 0013). Pure: no I/O.

// "A01(5347) 29.12.2026 13:08 - now". What follows the start differs per device and changes when the fault ends;
// an installation without a clock gives no start.
const LAST_CODE = /^\s*([^(]+\(\d+\))(?: (\d\d)\.(\d\d)\.(\d{4}) (\d\d:\d\d))?/;

/** @returns {{ code: string, since: string } | null} `since` sorts by time; empty without a start. */
function faultOf(lastCode) {
	const match = LAST_CODE.exec(lastCode ?? "");
	if (!match) return null;
	const [, code, day, month, year, time] = match;
	return { code, since: day ? `${year}-${month}-${day} ${time}` : "" };
}

/**
 * Whether a fault came after the last known one. After a restart the gateway can show an older fault first,
 * or the code before its date, so only a later start counts; without one, another code.
 */
function isNewFault(known, fault) {
	if (known.since) return fault.since > known.since;
	return fault.code !== known.code;
}

/**
 * What a device knows before any fault: only one that starts later is new. The clock is UTC and the installation's
 * is local, so in Europe a fault up to two hours old may still count.
 */
function noFaultAt(now) {
	return {
		code: "",
		since: new Date(now).toISOString().slice(0, 16).replace("T", " "),
	};
}

/**
 * What to remember after seeing `fault`. The remembered start never goes back, or the rest of an old fault log
 * would look new; a fault without a date replaces only "no fault", for an installation without a clock.
 */
function remembered(known, fault) {
	const replaces =
		!known ||
		!known.since ||
		(!known.code && !fault.since) ||
		isNewFault(known, fault);
	return replaces ? fault : known;
}

module.exports = { faultOf, isNewFault, remembered, noFaultAt };
