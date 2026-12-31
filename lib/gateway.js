const {
	capabilityFor,
	defrostCapabilities,
	flattenValues,
	homeyValue,
	unitsOf,
} = require("./capabilities");
const { copCapabilities, energyOf, ratio } = require("./cop");

const TIMEOUT_MS = 10_000;
const BUSY_PAUSE_MS = 30_000;

// One request at a time per gateway, whichever device sends it: the ESP32 also serves MQTT
// and its web UI, and stalled under parallel requests (2026-10-20). After a 429 it gets a pause.
const queues = new Map();

function inTurn(host, send) {
	const result = (queues.get(host) ?? Promise.resolve()).then(send);
	queues.set(
		host,
		result.then(
			(res) =>
				res.status === 429
					? new Promise((resolve) => setTimeout(resolve, BUSY_PAUSE_MS))
					: undefined,
			() => undefined,
		),
	);
	return result;
}

/**
 * Client for one EMS-ESP gateway's REST API (firmware 3.7 or newer). `token` is its API key, which 3.10 wants
 * for every request, or the access token older firmware wants for a write (ADR 0010).
 */
class Gateway {
	constructor(host, token) {
		this.host = host;
		this.token = token?.trim() ?? "";
	}

	/** The EMS device types on the bus, one entry per type (the API addresses devices by type). */
	async emsDevices() {
		const system = await this.#get("system");
		const byType = new Map();
		for (const device of system.devices ?? []) {
			if (!byType.has(device.type))
				byType.set(device.type, { type: device.type, name: device.name });
		}
		return [...byType.values()];
	}

	/** Seconds since the gateway started; undefined when it does not say. */
	async uptime() {
		const { system } = await this.#get("system");
		return system?.uptimeSec;
	}

	/**
	 * Every entity of one EMS device type with its meta. `known` is the last answer, which completes one
	 * that came from another device of the same type (ADR 0009).
	 */
	async entities(type, known = {}) {
		const entities = await this.#get(`${type}/entities`);
		// Before 3.7 `/entities` maps each key to its name in a list; the per-entity fallback crashed a 3.6.3 gateway.
		// A starting gateway has not detected its devices yet; syncing that would delete every capability and its Insights.
		if (Object.keys(entities).length === 0)
			throw new Error(`EMS-ESP has no ${type} entities yet`);
		if (Object.values(entities).some(Array.isArray)) {
			throw new Error("EMS-ESP 3.7 or newer is required");
		}
		const total = Object.keys(known).length;
		const hasValues = Object.values(entities).some(
			({ value }) => value !== undefined,
		);
		if (!hasValues && total === 0)
			throw Object.assign(new Error(`EMS-ESP has no ${type} values yet`), {
				code: "no_values",
			});
		const missing = Object.keys(known).filter((key) => !(key in entities));
		if (missing.length === 0) return entities;
		if (!hasValues || missing.length > total / 2)
			return { ...entities, ...known };
		// Unlike `/entities`, `/values` merges every device of the type.
		const values = flattenValues(await this.#get(`${type}/values`));
		const kept = missing.filter((key) => key in values);
		return {
			...entities,
			...Object.fromEntries(kept.map((key) => [key, known[key]])),
		};
	}

	/**
	 * The capabilities one EMS device offers, from a single `/entities` request.
	 * @returns {Promise<{ id: string, key: string, options: object }[]>}
	 */
	async discover(type) {
		return capabilitiesOf(await this.entities(type), type);
	}

	/**
	 * Current values for the discovered capabilities; entities without a usable value are left out.
	 * A COP over a time window has no value here: it carries the counters' `energy`, and the device, which keeps the history, works it out.
	 */
	async readings(type, capabilities) {
		const raw = flattenValues(await this.#get(`${type}/values`));
		return capabilities
			.map((capability) => readingOf(capability, raw))
			.filter(({ value, energy }) => value !== null || energy);
	}

	/**
	 * Every value one EMS device offers, as a user picks from them: its title, unit and current reading.
	 * `known` as for `entities`.
	 * @returns {Promise<{ key: string, title: string, units: string, optIn: boolean, value: number | boolean | string | null }[]>}
	 */
	async choices(type, known) {
		const capabilities = capabilitiesOf(await this.entities(type, known), type);
		const readings = await this.readings(type, capabilities);
		const valueById = new Map(readings.map(({ id, value }) => [id, value]));
		return capabilities.map((capability) => ({
			id: capability.id,
			key: capability.key,
			title: capability.options.title.en,
			units: unitsOf(capability),
			optIn: Boolean(capability.optIn),
			value: valueById.get(capability.id) ?? null,
			// Has a value once the device has watched long enough, not at the first look.
			pending: Boolean(capability.cop?.windowMs),
		}));
	}

	/** Writes one entity; EMS-ESP wants a token with write access for that. */
	async write(type, key, value) {
		const path = `${type}/${key.replaceAll(".", "/")}`;
		const res = await this.#send(path, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ value }),
		});
		if (res.status === 401 || res.status === 403)
			throw Object.assign(new Error("EMS-ESP refused the change"), {
				code: this.token ? "write_refused" : "write_needs_key",
			});
		if (!res.ok) throw new Error(`EMS-ESP ${path}: HTTP ${res.status}`);
	}

	// The timeout starts when it is this request's turn, not while it waits in the queue.
	#send(path, init) {
		return inTurn(this.host, () =>
			fetch(`http://${this.host}/api/${path}`, {
				...init,
				headers: {
					...init.headers,
					...(this.token && { Authorization: `Bearer ${this.token}` }),
				},
				signal: AbortSignal.timeout(TIMEOUT_MS),
			}).catch((err) => {
				throw unreachable(this.host, err);
			}),
		);
	}

	async #get(path) {
		const res = await this.#send(path, {});
		if (res.status === 401 && (await isEmsEspRefusal(res)))
			throw Object.assign(new Error("EMS-ESP needs a valid API key"), {
				code: this.token ? "key_refused" : "key_needed",
			});
		if (!res.ok) throw new Error(`EMS-ESP ${path}: HTTP ${res.status}`);
		return res.json();
	}
}

// Another web server can answer 401 too. EMS-ESP names itself in this header, but leaves it out when it refuses a key.
async function isEmsEspRefusal(res) {
	if (res.headers.get("WWW-Authenticate")?.includes("EMS-ESP")) return true;
	const body = await res.json().catch(() => null);
	return body?.message === "authentication failed";
}

/** Whether EMS-ESP answered, but wants a (different) API key. */
function isKeyError(err) {
	return err.code === "key_needed" || err.code === "key_refused";
}

/** The capabilities for the entities of one EMS device type. */
function capabilitiesOf(entities, type) {
	const direct = Object.entries(entities).flatMap(([key, meta]) => {
		const capability = capabilityFor(key, meta, type);
		return capability ? [{ ...capability, key }] : [];
	});
	return [
		...direct,
		...copCapabilities(entities),
		...defrostCapabilities(entities),
	];
}

function readingOf(capability, raw) {
	const { id, cop } = capability;
	if (!cop) {
		const value = homeyValue(
			capability,
			raw[capability.source ?? capability.key],
		);
		return { id, value };
	}
	const energy = energyOf(cop, raw);
	if (cop.windowMs)
		return energy ? { id, value: null, energy } : { id, value: null };
	return { id, value: energy && ratio(energy) };
}

// Node's fetch says only "fetch failed"; the reason is in its cause.
function unreachable(host, err) {
	const reason =
		err.name === "TimeoutError"
			? "ETIMEDOUT"
			: (err.cause?.code ?? err.message);
	return Object.assign(new Error(`EMS-ESP at ${host} unreachable: ${reason}`), {
		code: "unreachable",
		host,
		reason,
	});
}

const REASONS = {
	ECONNREFUSED: "refused",
	EHOSTUNREACH: "no_route",
	ENETUNREACH: "no_route",
	ETIMEDOUT: "timeout",
	ENOTFOUND: "not_found",
};

// Error codes with a text of their own in `locales`.
const EXPLAINED = new Set([
	"key_needed",
	"key_refused",
	"no_values",
	"write_needs_key",
	"write_refused",
]);

/** What to tell the user about a gateway error, through Homey's `__` so it is in their language. */
function describeError(err, __) {
	if (EXPLAINED.has(err.code)) return __(`errors.${err.code}`);
	if (err.code !== "unreachable") return err.message;
	const reason = REASONS[err.reason];
	return __("errors.unreachable", {
		host: err.host,
		reason: reason ? __(`errors.reason_${reason}`) : err.reason,
	});
}

module.exports = { Gateway, capabilitiesOf, describeError, isKeyError };
