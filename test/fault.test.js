const test = require("node:test");
const assert = require("node:assert/strict");
const { faultOf, isNewFault, remembered, noFaultAt } = require("../lib/fault");

test("a fault keeps its identity while it lasts and after it ended, in every format EMS-ESP writes", () => {
	for (const text of [
		"A01(5347) 29.12.2026 13:08 - now",
		"A01(5347) 29.12.2026 13:08 - 29.12.2026 13:55",
		"A01(5347) 29.12.2026 13:08-29.12.2026 13:55",
		"A01(5347) 29.12.2026 13:08",
		"A01(5347) 29.12.2026 13:08 (47 min)",
		"A01(5347) 29.12.2026 13:08 - @uptime 12 min",
	])
		assert.deepEqual(
			faultOf(text),
			{ code: "A01(5347)", since: "2026-12-29 13:08" },
			text,
		);
	assert.deepEqual(faultOf(" --(5141)"), { code: "--(5141)", since: "" });
	assert.deepEqual(faultOf("A11(3091) 123 min"), {
		code: "A11(3091)",
		since: "",
	});
	for (const text of [undefined, null, "", "none"])
		assert.equal(faultOf(text), null);
});

test("only a later fault is new, whatever the gateway shows first after a restart", () => {
	const known = faultOf("A01(5347) 29.12.2026 13:08 - 29.12.2026 13:55");
	const isNew = (text) => isNewFault(known, faultOf(text));
	assert.ok(isNew("H01(5602) 02.01.2027 08:00 - now"));
	assert.ok(isNew("A01(5347) 30.12.2026 07:00 - now"), "the same code again");
	assert.ok(!isNew("A01(5347) 29.12.2026 13:08 - now"));
	assert.ok(!isNew("H01(5602) 23.07.2026 13:15 - 23.07.2026 13:18"));
	assert.ok(!isNew("H01(5602)"), "its date is still to come");
});

test("without a clock another code is new", () => {
	const known = faultOf("A01(5347)");
	assert.ok(isNewFault(known, faultOf("H01(5602)")));
	assert.ok(!isNewFault(known, faultOf("A01(5347)")));
});

test("a date that comes later is remembered, an older fault is not", () => {
	const undated = faultOf("A01(5347)");
	const dated = faultOf("A01(5347) 29.12.2026 13:08 - now");
	const older = faultOf("H01(5602) 23.07.2026 13:15 - 23.07.2026 13:18");
	assert.equal(remembered(null, undated), undated);
	assert.equal(remembered(undated, dated), dated);
	assert.equal(remembered(dated, older), dated);
	assert.equal(remembered(dated, undated), dated);
});

test("on an installation without faults the first one is new, but history that arrives late is not", () => {
	const none = noFaultAt(Date.UTC(2026, 11, 29, 12, 0));
	const older = faultOf("H01(5602) 23.07.2026 13:15 - 23.07.2026 13:18");
	assert.ok(isNewFault(none, faultOf("A01(5347) 29.12.2026 13:08 - now")));
	assert.ok(!isNewFault(none, older));
	assert.equal(remembered(none, older), none, "the rest of the log may follow");
	const undated = faultOf("A01(5347)");
	assert.ok(!isNewFault(none, undated));
	assert.equal(remembered(none, undated), undated);
});
