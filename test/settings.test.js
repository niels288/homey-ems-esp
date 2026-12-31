const test = require("node:test");
const assert = require("node:assert/strict");
const { Gateway } = require("../lib/gateway");
const { changedKeys, settingsOf } = require("../lib/settings");

async function settings(t, type, change = (values) => values) {
	const entities = require(`./fixtures/${type}-entities.json`);
	const values = change(require(`./fixtures/${type}-values.json`));
	t.mock.method(globalThis, "fetch", async (url) => ({
		ok: true,
		status: 200,
		json: async () => (String(url).endsWith("/entities") ? entities : values),
	}));
	const gateway = new Gateway("gw");
	const capabilities = await gateway.discover(type);
	const readings = await gateway.readings(type, capabilities);
	return settingsOf(type, capabilities, readings);
}

test("settings are kept whether Homey may write them or not; readings and what changes by itself are not", async (t) => {
	const thermostat = await settings(t, "thermostat");
	assert.equal(thermostat["hc1.designtemp"], 60);
	assert.equal(thermostat["hc1.offsettemp"], 0);
	assert.equal(thermostat["dhw.disinfecting"], false);
	for (const key of ["datetime", "hc1.seltemp", "dhw.charge", "hc1.currtemp"])
		assert.ok(!(key in thermostat), key);
	const boiler = await settings(t, "boiler");
	assert.equal(boiler["dhw.ecooff"], 55);
	for (const key of ["selflowtemp", "dhw.seltemp", "curflowtemp", "lastcode"])
		assert.ok(!(key in boiler), key);
});

test("a setting from a list is its position, and an unknown name says nothing", async (t) => {
	assert.equal((await settings(t, "thermostat"))["hc1.heatingtype"], 3);
	const other = await settings(t, "thermostat", (values) => ({
		...values,
		hc1: { ...values.hc1, heatingtype: "vloer" },
	}));
	assert.ok(!("hc1.heatingtype" in other));
});

test("only a value known on both sides counts as changed", () => {
	const before = { a: 40, b: 1, mode: 3, gone: 5 };
	assert.deepEqual(changedKeys(before, { a: 60, b: 1, mode: "3", new: 7 }), [
		"a",
	]);
});
