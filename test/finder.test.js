const test = require("node:test");
const assert = require("node:assert/strict");
const { gatewaysAmong, movedTo } = require("../lib/finder");

function network(t, answers) {
	return t.mock.method(globalThis, "fetch", async (url) => {
		const body = answers[new URL(url).hostname];
		if (!body) throw new TypeError("fetch failed");
		return { ok: true, status: 200, json: async () => body };
	});
}

const BOILER = { devices: [{ type: "boiler", name: "Enviline" }] };

test("only hosts that answer as an EMS-ESP gateway are offered", async (t) => {
	network(t, { "10.0.0.1": BOILER, "10.0.0.2": { hello: "printer" } });
	const found = await gatewaysAmong([
		{ id: "ems-esp.local", address: "10.0.0.1" },
		{ id: "printer.local", address: "10.0.0.2" },
		{ id: "gone.local", address: "10.0.0.3" },
	]);
	assert.deepEqual(found, [{ name: "ems-esp.local", host: "10.0.0.1" }]);
});

// EMS-ESP 3.10 answers nothing without its API key.
function locked(t, key) {
	return t.mock.method(globalThis, "fetch", async (_, { headers }) => {
		const open = headers.Authorization === `Bearer ${key}`;
		return {
			ok: open,
			status: open ? 200 : 401,
			headers: new Headers(),
			json: async () => (open ? BOILER : { message: "authentication failed" }),
		};
	});
}

test("a gateway that wants an API key is offered too", async (t) => {
	locked(t, "key");
	assert.deepEqual(
		await gatewaysAmong([{ id: "ems-esp.local", address: "10.0.0.1" }]),
		[{ name: "ems-esp.local", host: "10.0.0.1" }],
	);
});

test("a gateway that wants an API key is followed with the device's key", async (t) => {
	locked(t, "key");
	const results = [{ id: "ems-esp.local", address: "10.0.0.9" }];
	const device = { name: "ems-esp.local", host: "10.0.0.1", type: "boiler" };
	assert.equal(await movedTo(results, { ...device, token: "key" }), "10.0.0.9");
	assert.equal(await movedTo(results, device), null);
});

test("a gateway is followed to its new address by name", async (t) => {
	network(t, { "10.0.0.9": BOILER, "10.0.0.8": BOILER });
	const results = [
		{ id: "other.local", address: "10.0.0.8" },
		{ id: "ems-esp.local", address: "10.0.0.9" },
	];
	const device = { name: "ems-esp.local", host: "10.0.0.1", type: "boiler" };
	assert.equal(await movedTo(results, device), "10.0.0.9");
	assert.equal(await movedTo(results, { ...device, name: null }), null);
});

test("a new address is refused unless it serves the same EMS device", async (t) => {
	network(t, { "10.0.0.9": BOILER });
	const device = {
		name: "ems-esp.local",
		host: "10.0.0.1",
		type: "thermostat",
	};
	const at = (address) => [{ id: "ems-esp.local", address }];
	assert.equal(await movedTo(at("10.0.0.9"), device), null);
	assert.equal(await movedTo(at("10.0.0.7"), device), null);
});

test("a gateway still announced at the same address is not asked again", async (t) => {
	const fetch = network(t, { "10.0.0.1": BOILER });
	const device = { name: "ems-esp.local", host: "10.0.0.1", type: "boiler" };
	const results = [{ id: "ems-esp.local", address: "10.0.0.1" }];
	assert.equal(await movedTo(results, device), null);
	assert.equal(fetch.mock.callCount(), 0);
});
