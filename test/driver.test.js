const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

class Driver {
	homey = { __: (key) => key };
	getDevices = () => [];
}

const load = Module._load;
Module._load = (request, ...rest) =>
	request === "homey" ? { Driver } : load(request, ...rest);
const EmsDriver = require("../drivers/ems-device/driver");
Module._load = load;

test("pairing asks for the key a gateway wants, and gives it to the device", async (t) => {
	t.mock.method(globalThis, "fetch", async (_, { headers }) => {
		const open = headers.Authorization === "Bearer key";
		return {
			ok: open,
			status: open ? 200 : 401,
			headers: new Headers(),
			json: async () =>
				open
					? { devices: [{ type: "boiler", name: "Enviline" }] }
					: { message: "authentication failed" },
		};
	});
	const handlers = {};
	await new EmsDriver().onPair({
		setHandler: (name, handler) => {
			handlers[name] = handler;
		},
	});

	assert.equal(await handlers.host({ host: " gw " }), "pair.key_needed");
	assert.equal(
		await handlers.host({ host: "gw", key: "wrong" }),
		"pair.key_refused",
	);
	assert.equal(await handlers.host({ host: "gw", key: " key " }), null);
	const [device] = await handlers.list_devices();
	assert.deepEqual(device.settings, { host: "gw", token: "key" });
});
