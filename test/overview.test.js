const test = require("node:test");
const assert = require("node:assert/strict");
const { overview } = require("../lib/overview");

const boiler = {
	"measure_temperature.outdoortemp": 8.8,
	"measure_temperature.hptc1": 33.5,
	"measure_temperature.hptc0": 32.3,
	"measure_temperature.headertemp": 33,
	"measure_temperature.dhw_curtemp": 45.6,
	"measure_temperature.dhw_curtemp2": 44.9,
	"ems_percent.hpcircspd": 10,
	"ems_boolean.hpcompon": true,
	"measure_power.hppower": 1250,
	"ems_percent.auxheaterlevel": 0,
	"ems_boolean.dhw_3wayvalve": false,
	"ems_number.dhw_curflow": 0,
	"ems_cop.day": 3.69,
	"measure_temperature.hppl1": -2.5,
	"measure_temperature.hptr6": 74,
};
const thermostat = {
	"measure_temperature.hc1_currtemp": 22,
	"ems_setpoint.hc1_seltemp": 21.5,
};

test("the overview hands the widget numbers to animate towards", () => {
	const { mode, values } = overview({ boiler, thermostat });
	assert.equal(mode, "heating");
	assert.deepEqual(
		{
			outdoor: values.outdoor,
			room: values.room,
			target: values.target,
			flow: values.flow,
			return: values.return,
			tankBottom: values.tankBottom,
			power: values.power,
			cop: values.cop,
			evaporation: values.evaporation,
		},
		{
			outdoor: 8.8,
			room: 22,
			target: 21.5,
			flow: 33.5,
			return: 32.3,
			tankBottom: 44.9,
			power: 1.25,
			cop: 3.69,
			evaporation: -2.5,
		},
	);
});

test("the mode follows defrosting, then the compressor and the 3-way valve, then the aux heater", () => {
	const mode = (patch) => overview({ boiler: { ...boiler, ...patch } }).mode;
	assert.equal(mode({ "ems_boolean.dhw_3wayvalve": true }), "dhw");
	assert.equal(mode({ "ems_boolean.defrosting": true }), "defrost");
	assert.equal(mode({ "measure_power.hppower": 0 }), "standby");
	assert.equal(
		mode({ "measure_power.hppower": 0, "ems_percent.auxheaterlevel": 40 }),
		"aux",
	);
});

test("compressor power decides whether the compressor runs; the flag only without power", () => {
	// An EnviLine reports hpcompon off while it delivers power.
	assert.equal(
		overview({
			boiler: { "ems_boolean.hpcompon": false, "measure_power.hppower": 3200 },
		}).mode,
		"heating",
	);
	assert.equal(
		overview({ boiler: { "ems_boolean.hpcompon": true } }).mode,
		"heating",
	);
});

test("missing or hidden values are null, and fall back where the gateway has a second source", () => {
	const { mode, values } = overview({});
	assert.equal(mode, "standby");
	assert.equal(values.room, null);
	assert.equal(values.cop, null);
	assert.equal(values.tap, 0);
	const fallback = overview({
		boiler: {
			"measure_temperature.curflowtemp": 30,
			"measure_temperature.dhw_curtemp": 48,
			"ems_cop.total": 3.2,
		},
		thermostat: { "measure_temperature.dampedoutdoortemp": 4 },
	}).values;
	assert.deepEqual(
		[fallback.flow, fallback.tankBottom, fallback.cop, fallback.outdoor],
		[30, 48, 3.2, 4],
	);
});
