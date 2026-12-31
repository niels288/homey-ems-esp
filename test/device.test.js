const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// The part of Homey's Device that discovery uses.
class Device {
	constructor({ host, token = "", store = {}, announced = {} }) {
		this.settings = { host, token, poll_interval: 60 };
		this.store = store;
		this.capabilities = new Map();
		this.homey = {
			__: (key) => key,
			setTimeout: () => 0,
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
	registerCapabilityListener() {}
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
