const Homey = require("homey");
const {
	Gateway,
	capabilitiesOf,
	describeError,
	isKeyError,
} = require("../../lib/gateway");
const {
	gatewayValue,
	isDiscovered,
	isSetting,
	isShown,
	unitsOf,
} = require("../../lib/capabilities");
const { windowCop } = require("../../lib/cop");
const {
	faultOf,
	isNewFault,
	noFaultAt,
	remembered,
} = require("../../lib/fault");
const { announced, movedTo } = require("../../lib/finder");
const { changedKeys, settingsOf } = require("../../lib/settings");
const { verdict } = require("../../lib/written");

const RETRY_DISCOVERY_MS = 60_000;
const UPTIME_CHECK_MS = 5 * 60_000;
const UPTIME_STORE_S = 60 * 60;
// After a restart the gateway collects the values from the bus bit by bit.
const SETTLED_S = 10 * 60;
// A Flow that tries again at once must not keep a refusing gateway busy in a loop.
const FAILED_PAUSE_MS = 60_000;

module.exports = class EmsDevice extends Homey.Device {
	#timer = null;
	#translate = (key, tokens) => this.homey.__(key, tokens);
	#listening = new Set();
	// Each (re)start bumps the run; an older poll still in flight then stops instead of rescheduling.
	#run = 0;
	// Written values still being watched, and when a failure was last reported, by capability id.
	#written = new Map();
	#failedAt = new Map();
	#uptimeCheckedAt = 0;
	#uptime;

	async onInit() {
		await this.#start(this.getSettings());
	}

	async onSettings({ newSettings, changedKeys }) {
		// Stopped first: a poll still in flight must not bring the old address or name back.
		this.#stop();
		// The user's address wins: forget the old gateway's name, or the device would go back to it, and its entities.
		if (changedKeys.includes("host")) {
			await this.setStoreValue("gateway", null);
			await this.setStoreValue("entities", null);
			await this.setStoreValue("uptime", null);
			await this.setStoreValue("fault", null);
			await this.setStoreValue("settings", null);
			await this.setStoreValue("restarted", null);
			this.#uptime = undefined;
			this.#uptimeCheckedAt = 0;
			this.#written.clear();
		}
		// Not awaited: Homey saves the new settings only after onSettings returns.
		this.#start(newSettings).catch(this.error);
	}

	/** Every value this device's gateway offers, marked whether the user shows it. */
	async valueChoices() {
		const selection = this.#selection();
		const choices = await this.#gateway().choices(
			this.getData().type,
			this.#knownEntities(),
		);
		return choices.map((choice) => ({
			...choice,
			// A windowed COP's value lives here, not on the gateway.
			value:
				choice.value ??
				(this.hasCapability(choice.id)
					? this.getCapabilityValue(choice.id)
					: null),
			shown: isShown(choice, selection),
		}));
	}

	/** Shows the user's selection: entity keys `hidden` and opt-in keys `picked`. Any other value's capability (and its Insights) is removed. */
	async selectValues({ hidden, picked }) {
		await this.setStoreValue("hidden", hidden);
		await this.setStoreValue("picked", picked);
		await this.#start(this.getSettings());
	}

	#gateway({ host, token } = this.getSettings()) {
		return new Gateway(host, token);
	}

	// Hidden rather than shown keys are stored, so readings a firmware update adds appear on their own; settings only when picked.
	#selection() {
		return {
			hidden: this.getStoreValue("hidden") ?? [],
			picked: this.getStoreValue("picked") ?? [],
		};
	}

	#knownEntities() {
		return this.getStoreValue("entities") ?? {};
	}

	async onDeleted() {
		this.#stop();
	}

	#stop() {
		this.#run++;
		this.homey.clearTimeout(this.#timer);
	}

	async #start(settings) {
		this.#stop();
		const run = this.#run;
		const gateway = this.#gateway(settings);
		const { type } = this.getData();
		let offered;
		let capabilities;
		try {
			const entities = await gateway.entities(type, this.#knownEntities());
			// A newer run may be on another gateway: this answer is not to be remembered then.
			if (run !== this.#run) return;
			await this.setStoreValue("entities", entities);
			const selection = this.#selection();
			offered = capabilitiesOf(entities, type);
			capabilities = await this.#syncCapabilities(
				offered.filter((capability) => isShown(capability, selection)),
			);
		} catch (err) {
			if (run !== this.#run || (await this.#followGateway(run, gateway, err)))
				return;
			await this.setUnavailable(describeError(err, this.#translate)).catch(
				this.error,
			);
			this.#timer = this.homey.setTimeout(
				() => this.#start(this.getSettings()).catch(this.error),
				RETRY_DISCOVERY_MS,
			);
			return;
		}
		if (run !== this.#run) return;
		this.log(`${type}: ${capabilities.length} capabilities`);
		const poll = async () => {
			await this.#update(gateway, type, offered, capabilities, run);
			if (run !== this.#run) return;
			this.#timer = this.homey.setTimeout(poll, settings.poll_interval * 1000);
		};
		await poll();
	}

	/** Makes the device's capabilities match discovery; returns the ones it has, leaving out any Homey refused. */
	async #syncCapabilities(capabilities) {
		const wanted = new Set(capabilities.map(({ id }) => id));
		for (const id of this.getCapabilities()) {
			if (isDiscovered(id) && !wanted.has(id)) await this.removeCapability(id);
		}
		const synced = [];
		for (const capability of capabilities) {
			// One capability Homey refuses must not take the device's other values down with it.
			try {
				await this.#syncCapability(capability);
				synced.push(capability);
			} catch (err) {
				this.error(`${capability.id}: ${err.message}`);
			}
		}
		return synced;
	}

	async #syncCapability(capability) {
		const { id, options } = capability;
		if (!this.hasCapability(id)) await this.addCapability(id);
		if (isSetting(id) && !this.#listening.has(id)) {
			this.#listening.add(id);
			this.registerCapabilityListener(id, (value) =>
				this.#write(capability, value),
			);
		}
		// Titles follow the gateway's language setting, which can change after pairing; limits change with the app.
		if (!this.#hasOptions(id, options)) {
			await this.setCapabilityOptions(id, options);
		}
	}

	// Homey throws "Invalid Capability" for a capability that has no options stored yet,
	// such as one added after pairing (athombv/homey-apps-sdk-issues#296).
	#hasOptions(id, options) {
		let stored;
		try {
			stored = this.getCapabilityOptions(id);
		} catch {
			return false;
		}
		return Object.entries(options).every(
			([name, value]) => JSON.stringify(stored[name]) === JSON.stringify(value),
		);
	}

	/** The settings of one kind (`ems_switch`, `ems_setpoint`, a choice) this device offers, for a flow card to pick from. */
	settings(kinds) {
		return this.getCapabilities()
			.filter((id) => kinds.includes(id.split(".")[0]))
			.map((id) => ({
				id,
				name: this.getCapabilityOptions(id).title?.en ?? id,
			}));
	}

	/** A setting's value as the user knows it: "on", "45 °C", or a mode's name. The device need not show it. */
	#textOf(capability, value) {
		if (typeof value === "boolean")
			return this.homey.__(value ? "values.on" : "values.off");
		if (capability.names) return capability.names[value] ?? String(value);
		const mode = this.driver
			.modesOf(capability.id)
			.find((mode) => mode.id === value);
		if (mode) return mode.name;
		const units = unitsOf(capability);
		return units ? `${value} ${units}` : String(value);
	}

	/** Writes a setting from a flow, through the same listener as the device's own controls. */
	async writeSetting(id, value) {
		await this.triggerCapabilityListener(id, value);
		await this.setCapabilityValue(id, value);
	}

	// Host and token are read at write time: either may have changed in the settings since discovery.
	async #write(capability, value) {
		try {
			await this.#gateway().write(
				this.getData().type,
				capability.key,
				gatewayValue(capability, value),
			);
		} catch (err) {
			const reason = describeError(err, this.#translate);
			this.#written.delete(capability.id);
			await this.#reportFailed(capability, value, reason);
			throw new Error(reason);
		}
		this.#written.set(capability.id, {
			id: capability.id,
			capability,
			value,
			at: Date.now(),
		});
		await this.#rememberSetting(capability.key, value);
		await this.unsetWarning().catch(this.error);
	}

	// EMS-ESP accepts a write that the device on the bus then ignores or takes back.
	async #checkWritten(readings) {
		for (const { id, value } of readings) {
			const written = this.#written.get(id);
			if (!written || value === null) continue;
			const outcome = verdict(written, value, Date.now());
			if (outcome === "wait") continue;
			this.#written.delete(id);
			if (outcome === "held") continue;
			await this.#rememberSetting(written.capability.key, value);
			const { capability } = written;
			const reason = this.homey.__("errors.not_kept", {
				setting: capability.options.title.en,
				wanted: this.#textOf(capability, written.value),
				actual: this.#textOf(capability, value),
			});
			await this.setWarning(reason).catch(this.error);
			await this.#reportFailed(capability, written.value, reason);
		}
	}

	async #reportFailed(capability, value, reason) {
		const { id } = capability;
		if (Date.now() - (this.#failedAt.get(id) ?? 0) < FAILED_PAUSE_MS) return;
		this.#failedAt.set(id, Date.now());
		await this.#trigger("setting_failed", {
			setting: capability.options.title.en,
			value: this.#textOf(capability, value),
			reason,
		});
	}

	// A Flow that cannot start must not make the device unavailable.
	async #trigger(card, tokens) {
		await this.homey.flow
			.getDeviceTriggerCard(card)
			.trigger(this, tokens)
			.catch(this.error);
	}

	// A fault that is there at the first look is history: it says nothing about now.
	async #noticeFault(readings) {
		const text = readings.find(({ id }) => id === "ems_text.lastcode")?.value;
		const fault = faultOf(text);
		const known = this.getStoreValue("fault");
		if (!fault) {
			if (!known) await this.setStoreValue("fault", noFaultAt(Date.now()));
			return;
		}
		const next = remembered(known, fault);
		if (next.code !== known?.code || next.since !== known.since)
			await this.setStoreValue("fault", next);
		if (known && isNewFault(known, fault))
			await this.#trigger("fault_reported", {
				code: fault.code,
				details: text,
			});
	}

	/**
	 * Every 5 minutes: compares the settings, and tells Flows when the gateway restarted: its uptime went down. The last one is stored too, because a power
	 * cut restarts Homey as well; about once an hour, not on every check.
	 */
	async #checkGateway(gateway, run, offered, readings) {
		if (Date.now() - this.#uptimeCheckedAt < UPTIME_CHECK_MS) return;
		this.#uptimeCheckedAt = Date.now();
		const uptime = await gateway.uptime();
		if (run !== this.#run || typeof uptime !== "number") return;
		const stored = this.getStoreValue("uptime");
		const last = this.#uptime ?? stored;
		this.#uptime = uptime;
		const restarted = last !== null && uptime < last;
		if (restarted || stored === null || uptime - stored >= UPTIME_STORE_S)
			await this.setStoreValue("uptime", uptime);
		if (restarted) {
			await this.setStoreValue("restarted", true);
			await this.#trigger("gateway_restarted");
		}
		// Until then the values are still coming in from the bus.
		if (uptime >= SETTLED_S) await this.#compareSettings(offered, readings);
	}

	/** Tells Flows which settings changed since the last look, other than by Homey, and remembers them. */
	async #compareSettings(offered, readings) {
		const before = this.getStoreValue("settings") ?? {};
		const now = settingsOf(this.getData().type, offered, readings);
		// A value Homey just wrote is judged by #checkWritten.
		for (const { capability } of this.#written.values())
			delete now[capability.key];
		const changed = changedKeys(before, now);
		const restarted = Boolean(this.getStoreValue("restarted"));
		if (restarted) await this.setStoreValue("restarted", null);
		const added = Object.keys(now).some((key) => !(key in before));
		if (added || changed.length > 0)
			await this.setStoreValue("settings", { ...before, ...now });
		if (changed.length === 0) return;
		const changes = offered
			.filter(({ key }) => changed.includes(key))
			.map((capability) => {
				const [from, to] = [before, now].map((settings) =>
					this.#textOf(capability, settings[capability.key]),
				);
				return `${capability.options.title.en}: ${from} → ${to}`;
			});
		await this.#trigger("settings_changed", {
			changes: changes.join(", "),
			count: changed.length,
			restarted,
		});
	}

	// Homey's own change, or one already reported as failed, is not a change from outside.
	async #rememberSetting(key, value) {
		const settings = this.getStoreValue("settings");
		if (settings && key in settings)
			await this.setStoreValue("settings", { ...settings, [key]: value });
	}

	// The name outlives an address change, so it is kept while the gateway still answers here.
	async #learnGatewayName(host) {
		const name = announced(this.homey).find(
			({ address }) => address === host,
		)?.id;
		if (name && name !== this.getStoreValue("gateway"))
			await this.setStoreValue("gateway", name);
	}

	/** After a failed request: restarts on the gateway's new address if it has one. Returns whether the failure needs no more handling: moved, or a newer run took over. */
	async #followGateway(run, gateway, err) {
		// It still answers here; another gateway with the same name must not take over.
		if (isKeyError(err)) return false;
		const address = await movedTo(announced(this.homey), {
			name: this.getStoreValue("gateway"),
			host: gateway.host,
			type: this.getData().type,
			token: gateway.token,
		});
		if (run !== this.#run) return true;
		if (!address) return false;
		this.log(`${this.getStoreValue("gateway")} moved to ${address}`);
		await this.setSettings({ host: address });
		if (run === this.#run)
			await this.#start({
				...this.getSettings(),
				host: address,
				token: gateway.token,
			});
		return true;
	}

	// Counter samples go in the store, so a restart does not cost a day of waiting.
	async #windowed({ id, energy }, capabilities) {
		const { cop } = capabilities.find((capability) => capability.id === id);
		const stored = this.getStoreValue(`samples.${id}`) ?? [];
		const { samples, value } = windowCop(
			stored,
			Date.now(),
			energy,
			cop.windowMs,
		);
		// About once an hour, not on every poll.
		if (samples.at(-1)?.t !== stored.at(-1)?.t) {
			await this.setStoreValue(`samples.${id}`, samples);
		}
		return { id, value };
	}

	// Reads everything the gateway offers: a fault counts even when the user hid its value.
	async #update(gateway, type, offered, capabilities, run) {
		try {
			const readings = await gateway.readings(type, offered);
			const shown = new Set(capabilities.map(({ id }) => id));
			const values = await Promise.all(
				readings
					.filter(({ id }) => shown.has(id))
					.map((reading) =>
						reading.energy ? this.#windowed(reading, capabilities) : reading,
					),
			);
			await Promise.all(
				values
					.filter(({ value }) => value !== null)
					.map(({ id, value }) => this.setCapabilityValue(id, value)),
			);
			await this.setAvailable();
			if (run !== this.#run) return;
			await this.#learnGatewayName(gateway.host);
			await this.#checkWritten(readings);
			await this.#noticeFault(readings);
			// The values arrived, so the device is fine without this answer.
			await this.#checkGateway(gateway, run, offered, readings).catch(
				this.error,
			);
		} catch (err) {
			// It may be restarting: look as soon as it answers.
			this.#uptimeCheckedAt = 0;
			if (run !== this.#run || (await this.#followGateway(run, gateway, err)))
				return;
			await this.setUnavailable(describeError(err, this.#translate)).catch(
				this.error,
			);
		}
	}
};
