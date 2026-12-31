const test = require("node:test");
const assert = require("node:assert/strict");
const { verdict } = require("../lib/written");

const MINUTE = 60_000;

test("a written number gets a minute to arrive, then must hold for ten", () => {
	const written = { id: "ems_setpoint.dhw_ecooff", value: 45, at: 0 };
	assert.equal(verdict(written, 48, 0.5 * MINUTE), "wait");
	assert.equal(verdict(written, 45, 2 * MINUTE), "wait");
	assert.equal(verdict(written, 48, 5 * MINUTE), "failed");
	assert.equal(verdict(written, 45, 10 * MINUTE), "held");
	// A poll interval longer than the watch still judges once.
	assert.equal(verdict(written, 48, 60 * MINUTE), "failed");
});

test("a hot water charge is judged once, because it ends on its own", () => {
	const written = { id: "ems_switch.dhw_charge", value: true, at: 0 };
	assert.equal(verdict(written, true, MINUTE), "held");
	assert.equal(verdict(written, false, MINUTE), "failed");
	const aux = { id: "ems_switch.auxheateroff", value: true, at: 0 };
	assert.equal(verdict(aux, true, MINUTE), "wait");
});

test("a mode compares by its position, whichever type it was written as", () => {
	const written = { id: "ems_dhw_mode.dhw_mode", value: 3, at: 0 };
	assert.equal(verdict(written, "3", 10 * MINUTE), "held");
});
