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
} = require("../../lib/capabilities");
const { windowCop } = require("../../lib/cop");
const { announced, movedTo } = require("../../lib/finder");

const RETRY_DISCOVERY_MS = 60_000;

module.exports = class EmsDevice extends Homey.Device {
	#timer = null;
	#translate = (key, tokens) => this.homey.__(key, tokens);
	#listening = new Set();
	// Each (re)start bumps the run; an older poll still in flight then stops instead of rescheduling.
	#run = 0;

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
		let capabilities;
		try {
			const entities = await gateway.entities(type, this.#knownEntities());
			// A newer run may be on another gateway: this answer is not to be remembered then.
			if (run !== this.#run) return;
			await this.setStoreValue("entities", entities);
			const selection = this.#selection();
			capabilities = capabilitiesOf(entities, type).filter((capability) =>
				isShown(capability, selection),
			);
			capabilities = await this.#syncCapabilities(capabilities);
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
			await this.#update(gateway, type, capabilities, run);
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
			throw new Error(describeError(err, this.#translate));
		}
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

	async #update(gateway, type, capabilities, run) {
		try {
			const readings = await Promise.all(
				(await gateway.readings(type, capabilities)).map((reading) =>
					reading.energy ? this.#windowed(reading, capabilities) : reading,
				),
			);
			await Promise.all(
				readings
					.filter(({ value }) => value !== null)
					.map(({ id, value }) => this.setCapabilityValue(id, value)),
			);
			await this.setAvailable();
			if (run === this.#run) await this.#learnGatewayName(gateway.host);
		} catch (err) {
			if (run !== this.#run || (await this.#followGateway(run, gateway, err)))
				return;
			await this.setUnavailable(describeError(err, this.#translate)).catch(
				this.error,
			);
		}
	}
};
