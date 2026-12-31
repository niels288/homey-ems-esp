const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// The part of Homey's Device that discovery uses.
class Device {
	constructor({ host, token = "", store = {}, announced = {} }) {
		this.settings = { host, token, poll_interval: 60 };
		this.store = store;
		this.capabilities = new Map();
		this.triggered = [];
		this.listeners = {};
		this.driver = { modesOf: () => [] };
		this.homey = {
			__: (key) => key,
			flow: {
				getDeviceTriggerCard: (card) => ({
					trigger: async (_, tokens) => this.triggered.push([card, tokens]),
				}),
			},
			setTimeout: (callback) => {
				this.next = callback;
			},
			clearTimeout: () => {},
			discovery: {
				getStrategy: () => ({ getDiscoveryResults: () => announced }),
			},
		};
	}
	log() {}
	error(err) {
		throw err;
	}
	getSettings = () => this.settings;
	getSetting = (key) => this.settings[key];
	getData = () => ({ type: "thermostat" });
	getStoreValue = (key) => this.store[key] ?? null;
	setStoreValue = async (key, value) => {
		this.store[key] = structuredClone(value);
	};
	getCapabilities = () => [...this.capabilities.keys()];
	hasCapability = (id) => this.capabilities.has(id);
	addCapability = async (id) => this.capabilities.set(id, {});
	removeCapability = async (id) => this.capabilities.delete(id);
	getCapabilityOptions = (id) => this.capabilities.get(id);
	setCapabilityOptions = async (id, options) =>
		this.capabilities.set(id, options);
	registerCapabilityListener(id, listener) {
		this.listeners[id] = listener;
	}
	setWarning = async (message) => {
		this.warning = message;
	};
	unsetWarning = async () => {
		this.warning = null;
	};
	getCapabilityValue = () => null;
	setCapabilityValue = async () => {};
	setAvailable = async () => {
		this.unavailable = null;
	};
	setUnavailable = async (reason) => {
		this.unavailable = reason;
	};
}

const load = Module._load;
Module._load = (request, ...rest) =>
	request === "homey" ? { Device } : load(request, ...rest);
const EmsDevice = require("../drivers/ems-device/device");
Module._load = load;

const entities = require("./fixtures/thermostat-entities.json");
const values = require("./fixtures/thermostat-values.json");
const wrongDevice = {
	errorcode: { type: "string" },
	datetime: { type: "string" },
};

function gateway(t, list) {
	t.mock.method(globalThis, "fetch", async (url) => ({
		ok: true,
		status: 200,
		json: async () => (String(url).endsWith("/entities") ? list : values),
	}));
}

test("a restart of the gateway in another order costs no capability", async (t) => {
	const device = new EmsDevice({ host: "gw" });
	gateway(t, entities);
	await device.onInit();
	const before = device.getCapabilities();
	assert.ok(before.length > 10);

	gateway(t, wrongDevice);
	await device.onInit();
	for (const id of before) assert.ok(device.hasCapability(id), id);
	assert.equal(device.unavailable, null);
});

test("without a remembered list, a list without values removes nothing", async (t) => {
	const device = new EmsDevice({ host: "gw" });
	await device.addCapability("measure_temperature.hc1_seltemp");
	gateway(t, wrongDevice);
	await device.onInit();
	assert.ok(device.hasCapability("measure_temperature.hc1_seltemp"));
	assert.equal(device.unavailable, "errors.no_values");
});

test("a new address from the user forgets the old gateway's entities", async (t) => {
	const device = new EmsDevice({
		host: "gw",
		store: { gateway: "ems-esp", entities },
	});
	gateway(t, wrongDevice);
	await device.onSettings({
		newSettings: { host: "other", poll_interval: 60 },
		changedKeys: ["host"],
	});
	assert.equal(device.getStoreValue("entities"), null);
	assert.equal(device.getStoreValue("gateway"), null);
});

// EMS-ESP 3.10 at "gw"; any other address is a gateway that needs no key.
function locked(t, key) {
	t.mock.method(globalThis, "fetch", async (url, { headers }) => {
		const { hostname, pathname } = new URL(url);
		const open = hostname !== "gw" || headers.Authorization === `Bearer ${key}`;
		const body = pathname.endsWith("/system")
			? { devices: [{ type: "thermostat", name: "RC300" }] }
			: pathname.endsWith("/entities")
				? entities
				: values;
		return {
			ok: open,
			status: open ? 200 : 401,
			headers: new Headers(),
			json: async () => (open ? body : { message: "authentication failed" }),
		};
	});
}

test("a device without a key says so, keeps its values, and works once the key is entered", async (t) => {
	locked(t, "key");
	const device = new EmsDevice({
		host: "gw",
		token: "old",
		store: { entities },
	});
	await device.addCapability("measure_temperature.hc1_seltemp");
	await device.onInit();
	assert.equal(device.unavailable, "errors.key_refused");
	assert.ok(device.hasCapability("measure_temperature.hc1_seltemp"));

	device.settings = { ...device.settings, token: "key" };
	await device.onSettings({
		newSettings: device.settings,
		changedKeys: ["token"],
	});
	// onSettings does not wait for the restart.
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(device.unavailable, null);
	assert.ok(device.getCapabilities().length > 10);
});

test("a refused key does not move the device to another gateway with the same name", async (t) => {
	locked(t, "key");
	const device = new EmsDevice({
		host: "gw",
		store: { gateway: "ems-esp.local" },
		announced: { other: { id: "ems-esp.local", address: "other" } },
	});
	device.setSettings = async (settings) =>
		Object.assign(device.settings, settings);
	await device.onInit();
	assert.equal(device.getSetting("host"), "gw");
	assert.equal(device.unavailable, "errors.key_needed");
});

test("settings off the allowlist appear only when picked, and can go again", async (t) => {
	const design = "measure_temperature.hc1_designtemp";
	const device = new EmsDevice({ host: "gw" });
	gateway(t, entities);
	await device.onInit();
	const readings = device.getCapabilities();
	assert.ok(!readings.includes(design));
	const choice = (await device.valueChoices()).find(
		({ key }) => key === "hc1.designtemp",
	);
	assert.deepEqual(
		[choice.optIn, choice.shown, choice.value],
		[true, false, 60],
	);

	await device.selectValues({ hidden: [], picked: ["hc1.designtemp"] });
	assert.deepEqual(
		device.getCapabilities().toSorted(),
		[...readings, design].toSorted(),
	);
	await device.selectValues({ hidden: [], picked: [] });
	assert.deepEqual(device.getCapabilities().toSorted(), readings.toSorted());
});

// A device that has polled once, and a clock and gateway to steer the next polls.
async function polling(t, { store, uptime = 1000 } = {}) {
	const state = { now: 1e12, uptime, offset: 1, status: 200, more: {} };
	t.mock.method(Date, "now", () => state.now);
	t.mock.method(globalThis, "fetch", async (url, { method }) => {
		const { pathname } = new URL(url);
		const body = pathname.endsWith("/system")
			? { system: { uptimeSec: state.uptime } }
			: pathname.endsWith("/entities")
				? entities
				: {
						...values,
						...state.more,
						hc1: { ...values.hc1, ...state.hc1, offsettemp: state.offset },
					};
		const status = method === "POST" ? state.status : 200;
		return {
			ok: status === 200,
			status,
			headers: new Headers(),
			json: async () => body,
		};
	});
	const device = new EmsDevice({ host: "gw", token: "key", store });
	await device.onInit();
	const after = async (minutes) => {
		state.now += minutes * 60_000;
		await device.next();
	};
	return { device, state, after };
}
const OFFSET = "ems_setpoint.hc1_offsettemp";

test("a value the installation takes back starts the Flow card and warns on the device, once", async (t) => {
	const { device, state, after } = await polling(t);
	await device.listeners[OFFSET](3);
	await after(0.5);
	assert.deepEqual(device.triggered, [], "still on its way");
	state.offset = 3;
	await after(1);
	state.offset = 1;
	await after(3);
	await after(1);
	assert.equal(device.triggered.length, 1);
	const [card, tokens] = device.triggered[0];
	assert.equal(card, "setting_failed");
	assert.match(tokens.value, /^3/);
	assert.equal(device.warning, "errors.not_kept");

	await device.listeners[OFFSET](2);
	assert.equal(device.warning, null);
});

test("a value that holds is not watched for ever", async (t) => {
	const { device, state, after } = await polling(t);
	await device.listeners[OFFSET](3);
	state.offset = 3;
	await after(10);
	state.offset = 1;
	await after(1);
	assert.deepEqual(device.triggered, []);
});

test("a refused write starts the Flow card, but not again within a minute", async (t) => {
	const { device, state } = await polling(t);
	state.status = 401;
	const write = () =>
		assert.rejects(device.listeners[OFFSET](3), /write_refused/);
	await write();
	await write();
	assert.equal(device.triggered.length, 1);
	assert.equal(device.triggered[0][1].reason, "errors.write_refused");
	state.now += 60_000;
	await write();
	assert.equal(device.triggered.length, 2);
});

test("a restart of the gateway is noticed by its uptime, once", async (t) => {
	const { device, state, after } = await polling(t);
	state.uptime = 1300;
	await after(5);
	assert.deepEqual(device.triggered, []);
	state.uptime = 60;
	await after(5);
	state.uptime = 360;
	await after(5);
	assert.deepEqual(device.triggered, [["gateway_restarted", undefined]]);
});

test("a restart is noticed too when Homey restarted with it", async (t) => {
	const { device } = await polling(t, {
		store: { uptime: 90_000 },
		uptime: 60,
	});
	assert.deepEqual(device.triggered, [["gateway_restarted", undefined]]);
	assert.equal(device.getStoreValue("uptime"), 60);
});

test("a new fault starts the Flow card once, also when the user hid the value", async (t) => {
	const { device, state, after } = await polling(t, {
		store: { hidden: ["lastcode"] },
	});
	await after(1);
	assert.ok(!device.hasCapability("ems_text.lastcode"));
	assert.deepEqual(device.triggered, [], "the fault it finds is history");

	state.more = { lastcode: "A01(5347) 29.12.2026 13:08" };
	await after(1);
	state.more = { lastcode: "A01(5347) 29.12.2026 13:08-29.12.2026 13:55" };
	await after(1);
	assert.deepEqual(device.triggered, [
		[
			"fault_reported",
			{ code: "A01(5347)", details: "A01(5347) 29.12.2026 13:08" },
		],
	]);
});

test("settings that differ once a restart has settled start the Flow card, with old and new value", async (t) => {
	const { device, state, after } = await polling(t);
	state.uptime = 30;
	state.hc1 = { designtemp: 75 };
	await after(5);
	state.uptime = 330;
	await after(5);
	assert.deepEqual(
		device.triggered.map(([card]) => card),
		["gateway_restarted"],
		"values are still arriving",
	);
	state.uptime = 630;
	await after(5);
	assert.deepEqual(device.triggered.at(-1), [
		"settings_changed",
		{
			changes: "hc1 design temperature: 60 °C → 75 °C",
			count: 1,
			restarted: true,
		},
	]);
	state.uptime = 930;
	await after(5);
	assert.equal(device.triggered.length, 2);
});

test("a setting that changes while the gateway keeps running is reported too, once", async (t) => {
	const { device, state, after } = await polling(t);
	state.offset = 3;
	state.uptime = 1300;
	await after(5);
	state.uptime = 1600;
	await after(5);
	assert.deepEqual(device.triggered, [
		[
			"settings_changed",
			{
				changes: "hc1 offset temperature: 1 °C → 3 °C",
				count: 1,
				restarted: false,
			},
		],
	]);
});

test("a write the installation does not keep is reported as failed, not as a change from outside too", async (t) => {
	const { device, state, after } = await polling(t);
	await after(4.5);
	await device.listeners[OFFSET](3);
	// The settings are compared here, before the write can be judged.
	state.uptime = 1300;
	await after(0.5);
	state.uptime = 1600;
	await after(5);
	await after(5);
	assert.deepEqual(
		device.triggered.map(([card]) => card),
		["setting_failed"],
	);
});

test("Homey's own change after a restart is not reported", async (t) => {
	const { device, state, after } = await polling(t);
	state.uptime = 20;
	await after(5);
	await device.listeners[OFFSET](3);
	state.offset = 3;
	state.uptime = 620;
	await after(10);
	assert.deepEqual(
		device.triggered.map(([card]) => card),
		["gateway_restarted"],
	);
});

test("a refused write leaves the earlier one being watched", async (t) => {
	const { device, state, after } = await polling(t);
	await device.listeners[OFFSET](3);
	state.status = 401;
	await assert.rejects(device.listeners[OFFSET](4));
	state.uptime = 1300;
	await after(5);
	state.uptime = 1600;
	await after(5);
	assert.deepEqual(
		device.triggered.map(([card, { value }]) => [card, value]),
		[
			["setting_failed", "4 °C"],
			["setting_failed", "3 °C"],
		],
	);
});
