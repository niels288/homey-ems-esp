const test = require("node:test");
const assert = require("node:assert/strict");
const {
	flattenValues,
	capabilityFor,
	homeyValue,
	isDiscovered,
	isSetting,
	gatewayValue,
	defrostCapabilities,
} = require("../lib/capabilities");

// EnviLine + RC300; see fixtures/README.md for how these were captured.
const entities = {
	boiler: require("./fixtures/boiler-entities.json"),
	thermostat: require("./fixtures/thermostat-entities.json"),
};
const values = {
	boiler: require("./fixtures/boiler-values.json"),
	thermostat: require("./fixtures/thermostat-values.json"),
};

test("flattenValues keys heating circuits like /entities does", () => {
	const flat = flattenValues(values.thermostat);
	assert.equal(flat["hc1.seltemp"], 21.5);
	assert.equal(flat.hc1, undefined);
	assert.ok("hc1.seltemp" in entities.thermostat);
});

test("readings map to standard capabilities where Homey has one", () => {
	assert.deepEqual(capabilityFor("curflowtemp", entities.boiler.curflowtemp), {
		id: "measure_temperature.curflowtemp",
		options: { title: { en: "current flow temperature" } },
		factor: 1,
	});
	assert.equal(
		capabilityFor("hppower", entities.boiler.hppower).id,
		"measure_power.hppower",
	);
	assert.equal(
		capabilityFor("nrgsupptotal", entities.boiler.nrgsupptotal).id,
		"meter_power.nrgsupptotal",
	);
});

test("other readings map to the generic app capabilities", () => {
	assert.equal(
		capabilityFor("hpactivity", entities.boiler.hpactivity).id,
		"ems_text.hpactivity",
	);
	assert.equal(
		capabilityFor("heatingactive", entities.boiler.heatingactive).id,
		"ems_boolean.heatingactive",
	);
	assert.equal(
		capabilityFor("hpcircspd", entities.boiler.hpcircspd).id,
		"ems_percent.hpcircspd",
	);
	const minutes = capabilityFor("burnworkmin", entities.boiler.burnworkmin);
	assert.equal(minutes.id, "ems_number.burnworkmin");
	assert.deepEqual(minutes.options.units, { en: "min" });
});

test("circuit keys become valid capability ids", () => {
	const meta = { ...entities.thermostat["hc1.seltemp"], writeable: false };
	assert.equal(
		capabilityFor("hc1.seltemp", meta).id,
		"measure_temperature.hc1_seltemp",
	);
});

// Offered to the user, shown as a value and never writeable.
function assertOnlyShown(capability, key) {
	assert.equal(capability.optIn, true, key);
	assert.ok(!isSetting(capability.id) && isDiscovered(capability.id), key);
}

test("unknown meta is not exposed", () => {
	assert.equal(capabilityFor("remotetemp", {}), null);
});

test("every discovered capability id is valid and unique within its device", () => {
	for (const [device, byKey] of Object.entries(entities)) {
		const ids = Object.entries(byKey)
			.map(([key, meta]) => capabilityFor(key, meta))
			.filter(Boolean)
			.map(({ id }) => id);
		assert.ok(ids.length > 10, `${device}: only ${ids.length} capabilities`);
		assert.equal(new Set(ids).size, ids.length, device);
		for (const id of ids) assert.match(id, /^[a-z_]+\.[a-z0-9_]+$/);
	}
});

test("homeyValue scales power to W, reads every on/off format, and drops values that are not set", () => {
	const kw = capabilityFor("hppower", entities.boiler.hppower);
	const w = capabilityFor("hpcurrpower", entities.boiler.hpcurrpower);
	assert.equal(w.id, "measure_power.hpcurrpower");
	assert.equal(homeyValue(kw, 1.5), 1500);
	assert.equal(homeyValue(w, 1500), 1500);
	const flag = { id: "ems_boolean.heatingactive", factor: 1 };
	assert.equal(homeyValue(flag, "off"), false);
	assert.equal(homeyValue(flag, "ON"), true);
	assert.equal(
		homeyValue({ id: "ems_text.hpactivity", factor: 1 }, "none"),
		"none",
	);
	assert.equal(
		homeyValue({ id: "meter_power.nrgsupptotal", factor: 1 }, "not set"),
		null,
	);
	assert.equal(
		homeyValue({ id: "ems_number.burnworkmin", factor: 1 }, undefined),
		null,
	);
});

test("isDiscovered recognises every capability discovery can create, and nothing else", () => {
	const ids = Object.values(entities).flatMap((device) =>
		Object.entries(device)
			.map(([key, meta]) => capabilityFor(key, { ...meta, writeable: false }))
			.filter(Boolean)
			.map(({ id }) => id),
	);
	for (const id of ids) assert.ok(isDiscovered(id), id);
	assert.equal(isDiscovered("measure_temperature"), false);
	assert.equal(isDiscovered("onoff"), false);
});

test("homeyValue drops EMS-ESP's unset marker, also after its seconds-to-minutes conversion", () => {
	const counter = capabilityFor(
		"nrgsuppcooling",
		entities.boiler.nrgsuppcooling,
	);
	const minutes = capabilityFor(
		"uptimecompcooling",
		entities.boiler.uptimecompcooling,
	);
	assert.equal(homeyValue(counter, values.boiler.nrgsuppcooling), null);
	assert.equal(homeyValue(minutes, values.boiler.uptimecompcooling), null);
	assert.equal(homeyValue(minutes, values.boiler.uptimecompheating), 386665);
});

test("the thermostat's hot water charge is a switch; the boiler's one-time charge is only shown", () => {
	const charge = capabilityFor(
		"dhw.charge",
		entities.thermostat["dhw.charge"],
		"thermostat",
	);
	assert.equal(charge.id, "ems_switch.dhw_charge");
	assert.equal(homeyValue(charge, "off"), false);
	assert.equal(homeyValue(charge, "on"), true);
	assertOnlyShown(
		capabilityFor("dhw.charge", entities.thermostat["dhw.charge"], "boiler"),
	);
	assertOnlyShown(
		capabilityFor("dhw.onetime", entities.boiler["dhw.onetime"], "boiler"),
	);
	assert.ok(isDiscovered("ems_switch.dhw_charge"));
});

test("homeyValue reads on/off in every language the gateway speaks", () => {
	const flag = capabilityFor("heatingactive", entities.boiler.heatingactive);
	for (const on of ["aan", "AAN", "an", "på", "wł.", "açık", "ZAP"]) {
		assert.equal(homeyValue(flag, on), true, on);
	}
	for (const off of ["uit", "UIT", "aus", "AV", "wył.", "kapalı", "vyp"]) {
		assert.equal(homeyValue(flag, off), false, off);
	}
	assert.equal(homeyValue(flag, "misschien"), null);
});

test("allowlisted numbers become sliders with the app's limits, not the gateway's", () => {
	const tank = capabilityFor(
		"dhw.comfoff",
		entities.boiler["dhw.comfoff"],
		"boiler",
	);
	assert.equal(tank.id, "ems_setpoint.dhw_comfoff");
	assert.deepEqual(
		[tank.options.min, tank.options.max, tank.options.units.en],
		[45, 60, "°C"],
	);
	assert.equal(homeyValue(tank, 55), 55);
	assert.equal(gatewayValue(tank, 58), 58);
	assert.throws(() => gatewayValue(tank, 65), RangeError);
	assert.throws(() => gatewayValue(tank, 44), RangeError);
	const offset = capabilityFor(
		"hc1.offsettemp",
		entities.thermostat["hc1.offsettemp"],
		"thermostat",
	);
	assert.equal(gatewayValue(offset, -5), -5);
	assert.throws(() => gatewayValue(offset, -6), RangeError);
});

test("the hot water mode becomes a picker that reads the gateway's text and writes its position", () => {
	const water = capabilityFor(
		"dhw.mode",
		entities.thermostat["dhw.mode"],
		"thermostat",
	);
	assert.equal(water.id, "ems_dhw_mode.dhw_mode");
	assert.equal(homeyValue(water, "comfort"), "3");
	assert.equal(homeyValue(water, "unknown"), null);
	assert.equal(gatewayValue(water, "2"), 2);
});

test("a mode whose list differs from the app's picker is only shown instead of writing the wrong position", () => {
	const other = { ...entities.thermostat["dhw.mode"], enum: ["off", "on"] };
	assertOnlyShown(capabilityFor("dhw.mode", other, "thermostat"));
});

test("settings the heat pump ignores are only shown", () => {
	for (const [type, key] of [
		["boiler", "dhw.seltemp"],
		["thermostat", "hc1.mode"],
		["thermostat", "dhw.disinfecting"],
	])
		assertOnlyShown(capabilityFor(key, entities[type][key], type), key);
});

test("aux heater switches are settings; settings off the allowlist or on the wrong device are only shown", () => {
	for (const key of ["auxheateronly", "auxheateroff"]) {
		const aux = capabilityFor(key, entities.boiler[key], "boiler");
		assert.equal(aux.id, `ems_switch.${key}`);
		assert.ok(isSetting(aux.id) && isDiscovered(aux.id));
	}
	assert.equal(gatewayValue({ id: "ems_switch.auxheateroff" }, true), true);
	assertOnlyShown(
		capabilityFor("hc1.seltemp", entities.thermostat["hc1.seltemp"], "boiler"),
	);
	const design = capabilityFor(
		"hc1.designtemp",
		entities.thermostat["hc1.designtemp"],
		"thermostat",
	);
	assertOnlyShown(design);
	assert.equal(design.id, "measure_temperature.hc1_designtemp");
	assert.equal(homeyValue(design, 60), 60);
	assert.ok(!isSetting("measure_temperature.hc1_seltemp"));
});

test("defrosting is recognised by the activity's position, in every gateway language", () => {
	const english = entities.boiler.hpactivity;
	const dutch = {
		...english,
		enum: [
			"uit",
			"verwarmen",
			"koelen",
			"warm water",
			"zwembad",
			"zwembadverwarming",
			"ontdooien",
			"compressor alarm",
		],
	};
	for (const [meta, word] of [
		[english, "defrost"],
		[dutch, "ontdooien"],
	]) {
		const [defrosting] = defrostCapabilities({ hpactivity: meta });
		assert.equal(defrosting.id, "ems_boolean.defrosting");
		assert.ok(isDiscovered(defrosting.id) && !isSetting(defrosting.id));
		assert.equal(homeyValue(defrosting, word), true);
		assert.equal(homeyValue(defrosting, meta.enum[1]), false);
		assert.equal(homeyValue(defrosting, undefined), null);
	}
});

test("no defrost reading without an activity, or with an activity list the app does not know", () => {
	assert.deepEqual(defrostCapabilities({}), []);
	const shorter = { ...entities.boiler.hpactivity, enum: ["off", "heating"] };
	assert.deepEqual(defrostCapabilities({ hpactivity: shorter }), []);
});

test("write-only commands stay out: they have no value to show", () => {
	for (const key of ["reset", "shutdown", "chimneysweeper", "mandefrost"])
		assert.equal(capabilityFor(key, entities.boiler[key], "boiler"), null, key);
});
