const test = require("node:test");
const assert = require("node:assert/strict");
const { Gateway, describeError } = require("../lib/gateway");

function answering(byPath) {
	return async (url) => {
		const body = byPath[new URL(url).pathname];
		return {
			ok: body !== undefined,
			status: body === undefined ? 404 : 200,
			json: async () => body,
		};
	};
}

test("discover builds capabilities from one /entities answer", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/boiler/entities": require("./fixtures/boiler-entities.json"),
		}),
	);
	const capabilities = await new Gateway("gw").discover("boiler");
	assert.ok(
		capabilities.some(
			({ id, key }) =>
				id === "measure_temperature.curflowtemp" && key === "curflowtemp",
		),
	);
	assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("discover refuses firmware before 3.7 instead of probing every entity", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/boiler/entities": require("./fixtures/boiler-entities-3.6.3-names-only.json"),
		}),
	);
	await assert.rejects(new Gateway("gw").discover("boiler"), /3\.7 or newer/);
});

test("readings take values from /values, keyed like the entities", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/thermostat/values": require("./fixtures/thermostat-values.json"),
		}),
	);
	const readings = await new Gateway("gw").readings("thermostat", [
		{ id: "measure_temperature.hc1_seltemp", key: "hc1.seltemp", factor: 1 },
	]);
	assert.deepEqual(readings, [
		{ id: "measure_temperature.hc1_seltemp", value: 21.5 },
	]);
});

test("discovery adds the defrost reading, which takes its value from the activity", async (t) => {
	const values = require("./fixtures/boiler-values.json");
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/boiler/entities": require("./fixtures/boiler-entities.json"),
			"/api/boiler/values": { ...values, hpactivity: "defrost" },
		}),
	);
	const gateway = new Gateway("gw");
	const defrosting = (await gateway.discover("boiler")).find(
		({ id }) => id === "ems_boolean.defrosting",
	);
	assert.ok(defrosting);
	assert.deepEqual(await gateway.readings("boiler", [defrosting]), [
		{ id: "ems_boolean.defrosting", value: true },
	]);
});

test("emsDevices lists each EMS device type once, as the API addresses them by type", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/system": {
				devices: [
					{ type: "boiler", name: "CUHP/Enviline", entities: 155 },
					{ type: "thermostat", name: "RC300", entities: 48 },
					{ type: "thermostat", name: "EasyControl/CT200", entities: 0 },
				],
			},
		}),
	);
	assert.deepEqual(await new Gateway("gw").emsDevices(), [
		{ type: "boiler", name: "CUHP/Enviline" },
		{ type: "thermostat", name: "RC300" },
	]);
});

test("discover fails on an empty entity list instead of removing every capability", async (t) => {
	t.mock.method(globalThis, "fetch", answering({ "/api/boiler/entities": {} }));
	await assert.rejects(
		new Gateway("gw").discover("boiler"),
		/no boiler entities yet/,
	);
});

// A gateway with a room controller (HMC310) and an app controller (EasyControl) on one bus.
const thermostat = require("./fixtures/thermostat-entities.json");
const easyControl = {
	errorcode: { type: "string" },
	lastcode: { type: "string" },
	datetime: { type: "string" },
};

test("entities refuses a first answer without a single value", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({ "/api/thermostat/entities": easyControl }),
	);
	await assert.rejects(new Gateway("gw").entities("thermostat"), {
		code: "no_values",
	});
});

test("entities completes the answer of another device, with or without values", async (t) => {
	const withValue = {
		...easyControl,
		datetime: { type: "string", value: "x" },
	};
	for (const answer of [easyControl, withValue]) {
		t.mock.method(
			globalThis,
			"fetch",
			answering({ "/api/thermostat/entities": answer }),
		);
		const entities = await new Gateway("gw").entities("thermostat", thermostat);
		assert.deepEqual(entities, { ...answer, ...thermostat });
	}
});

test("entities keeps a missing entity that still has a value, and drops one that is gone", async (t) => {
	const { "hc1.seltemp": seltemp, ...rest } = thermostat;
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/thermostat/entities": rest,
			"/api/thermostat/values": { hc1: { seltemp: 21.5 } },
		}),
	);
	const entities = await new Gateway("gw").entities("thermostat", {
		...thermostat,
		renamed: { type: "number" },
	});
	assert.deepEqual(entities["hc1.seltemp"], seltemp);
	assert.ok(!("renamed" in entities));
});

test("entities grows from a list learned while the wrong device answered", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/thermostat/entities": { ...thermostat, ...easyControl },
		}),
	);
	const entities = await new Gateway("gw").entities("thermostat", easyControl);
	assert.ok("hc1.seltemp" in entities);
	assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("choices list every value with its current reading, null where the gateway has none", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/boiler/entities": require("./fixtures/boiler-entities.json"),
			"/api/boiler/values": require("./fixtures/boiler-values.json"),
		}),
	);
	const choices = await new Gateway("gw").choices("boiler");
	const flow = choices.find(({ key }) => key === "curflowtemp");
	assert.equal(flow.title, "current flow temperature");
	assert.equal(flow.units, "°C");
	assert.equal(typeof flow.value, "number");
	assert.ok(choices.some(({ value }) => value === null));
	assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test("readings carry lifetime COP, and the energy for the 24-hour COP the device keeps", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({
			"/api/boiler/entities": require("./fixtures/boiler-entities.json"),
			"/api/boiler/values": require("./fixtures/boiler-values.json"),
		}),
	);
	const gateway = new Gateway("gw");
	const capabilities = await gateway.discover("boiler");
	const readings = await gateway.readings("boiler", capabilities);
	const of = (id) => readings.find((reading) => reading.id === id);
	assert.equal(of("ems_cop.total").value, 3.69);
	assert.deepEqual(of("ems_cop.day"), {
		id: "ems_cop.day",
		value: null,
		energy: { supplied: 32513, consumed: 8816 },
	});
	const choices = await gateway.choices("boiler");
	assert.equal(choices.find(({ key }) => key === "cop.day").pending, true);
});

// EMS-ESP 3.10: the same body whether the key is missing or wrong.
const refusing = async () => ({
	ok: false,
	status: 401,
	headers: new Headers(),
	json: async () => ({ message: "authentication failed" }),
});

test("every request carries the token, and none is sent without one", async (t) => {
	t.mock.method(
		globalThis,
		"fetch",
		answering({ "/api/system": { devices: [] } }),
	);
	const sent = () =>
		globalThis.fetch.mock.calls.at(-1).arguments[1].headers.Authorization;
	await new Gateway("gw", " emsesp_key\n").emsDevices();
	assert.equal(sent(), "Bearer emsesp_key");
	for (const token of [undefined, null, ""]) {
		await new Gateway("gw", token).emsDevices();
		assert.equal(sent(), undefined);
	}
});

test("a read that EMS-ESP refuses tells a missing key from a wrong one", async (t) => {
	t.mock.method(globalThis, "fetch", refusing);
	await assert.rejects(new Gateway("gw").emsDevices(), { code: "key_needed" });
	await assert.rejects(new Gateway("gw", "old").emsDevices(), {
		code: "key_refused",
	});
});

test("a locked gateway is recognised by its header alone", async (t) => {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: false,
		status: 401,
		headers: new Headers({ "WWW-Authenticate": 'Basic realm="EMS-ESP"' }),
		json: async () => ({ message: "worded otherwise" }),
	}));
	await assert.rejects(new Gateway("gw").emsDevices(), { code: "key_needed" });
});

test("another web server's 401 does not ask for an EMS-ESP key", async (t) => {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: false,
		status: 401,
		headers: new Headers({ "WWW-Authenticate": 'Basic realm="printer"' }),
		json: async () => JSON.parse("<html>"),
	}));
	await assert.rejects(new Gateway("gw").emsDevices(), /HTTP 401/);
});

test("write posts the value with the access token to the entity's path", async (t) => {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		status: 200,
		json: async () => ({ message: "OK" }),
	}));
	await new Gateway("gw", "tok").write("thermostat", "dhw.charge", true);
	const [url, init] = globalThis.fetch.mock.calls[0].arguments;
	assert.equal(url, "http://gw/api/thermostat/dhw/charge");
	assert.equal(init.method, "POST");
	assert.equal(init.headers.Authorization, "Bearer tok");
	assert.deepEqual(JSON.parse(init.body), { value: true });
});

test("a refused write tells a missing token from one without write access", async (t) => {
	t.mock.method(globalThis, "fetch", refusing);
	const write = (token) =>
		new Gateway("gw", token).write("thermostat", "dhw.charge", true);
	await assert.rejects(write(""), { code: "write_needs_key" });
	await assert.rejects(write("read-only"), { code: "write_refused" });
});

test("every explained error has its text in both languages", () => {
	for (const language of ["en", "nl"]) {
		const { errors } = require(`../locales/${language}.json`);
		for (const code of [
			"key_needed",
			"key_refused",
			"no_values",
			"write_needs_key",
			"write_refused",
		]) {
			assert.ok(errors[code], `${language}: ${code}`);
			assert.equal(
				describeError({ code }, (key) => errors[key.split(".")[1]]),
				errors[code],
			);
		}
	}
});

test("requests to one gateway go one at a time, also from different devices", async (t) => {
	let inFlight = 0;
	let most = 0;
	t.mock.method(globalThis, "fetch", async () => {
		most = Math.max(most, ++inFlight);
		await new Promise((resolve) => setImmediate(resolve));
		inFlight--;
		return { ok: true, status: 200, json: async () => ({ devices: [] }) };
	});
	await Promise.all([
		new Gateway("one-at-a-time").emsDevices(),
		new Gateway("one-at-a-time").emsDevices(),
		new Gateway("one-at-a-time", "tok").write("thermostat", "dhw.charge", true),
	]);
	assert.equal(globalThis.fetch.mock.callCount(), 3);
	assert.equal(most, 1);
});

test("a gateway that answers 429 gets a pause before the next request", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const statuses = [429, 200];
	t.mock.method(globalThis, "fetch", async () => {
		const status = statuses.shift();
		return { ok: status === 200, status, json: async () => ({ devices: [] }) };
	});
	const gateway = new Gateway("busy");
	await assert.rejects(gateway.emsDevices(), /HTTP 429/);
	const next = gateway.emsDevices();
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(globalThis.fetch.mock.callCount(), 1, "still pausing");
	t.mock.timers.tick(30_000);
	await next;
	assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test("an unreachable gateway is reported with its address and the reason, in the user's language", async (t) => {
	t.mock.method(globalThis, "fetch", async () => {
		throw Object.assign(new TypeError("fetch failed"), {
			cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }),
		});
	});
	const err = await new Gateway("192.168.0.3").emsDevices().catch((e) => e);
	const __ = (key, tokens) => `${key} ${JSON.stringify(tokens ?? {})}`;
	assert.equal(
		describeError(err, __),
		'errors.unreachable {"host":"192.168.0.3","reason":"errors.reason_refused {}"}',
	);
	assert.equal(
		describeError(new Error("EMS-ESP 3.7 or newer is required"), __),
		"EMS-ESP 3.7 or newer is required",
	);
});

test("a request that times out counts as unreachable too", async (t) => {
	t.mock.method(globalThis, "fetch", async () => {
		throw new DOMException(
			"The operation was aborted due to timeout",
			"TimeoutError",
		);
	});
	const err = await new Gateway("slow").emsDevices().catch((e) => e);
	assert.equal(err.code, "unreachable");
	assert.equal(err.reason, "ETIMEDOUT");
});
