const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// The part of Homey's Device that discovery uses.
class Device {
	constructor({ host, store = {} }) {
		this.settings = { host, poll_interval: 60 };
		this.store = store;
		this.capabilities = new Map();
		this.homey = {
			__: (key) => key,
			setTimeout: () => 0,
			clearTimeout: () => {},
			discovery: {
				getStrategy: () => ({ getDiscoveryResults: () => ({}) }),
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
