const Homey = require("homey");
const { announced, gatewaysAmong } = require("../../lib/finder");
const { Gateway, describeError, isKeyError } = require("../../lib/gateway");

const CHOICES = ["ems_dhw_mode"];

// Pairing and repair share the "values" view: `values` lists each device's choices, `save` takes the selection (`hidden` and `picked` keys) per device id.
module.exports = class EmsDriver extends Homey.Driver {
	async onInit() {
		this.#action("set_switch", ["ems_switch"], ({ state }) => state === "on");
		this.#action("set_number", ["ems_setpoint"], ({ value }) => value);
		const choice = this.#action(
			"set_choice",
			CHOICES,
			({ choice }) => choice.id,
		);
		choice.registerArgumentAutocompleteListener(
			"choice",
			async (query, { setting }) =>
				setting ? this.#choicesOf(setting.id, query) : [],
		);
	}

	// Every action picks one of the device's settings of these kinds and writes the value `valueFrom` takes from its arguments.
	#action(id, kinds, valueFrom) {
		const card = this.homey.flow.getActionCard(id);
		card.registerRunListener((args) =>
			args.device.writeSetting(args.setting.id, valueFrom(args)),
		);
		card.registerArgumentAutocompleteListener(
			"setting",
			async (query, { device }) => matching(device.settings(kinds), query),
		);
		return card;
	}

	// The titles come from the capability definition, in the user's language.
	#choicesOf(capabilityId, query) {
		const base = capabilityId.split(".")[0];
		const values = this.homey.manifest.capabilities[base]?.values ?? [];
		const language = this.homey.i18n.getLanguage();
		return matching(
			values.map(({ id, title }) => ({
				id,
				name: title[language] ?? title.en,
			})),
			query,
		);
	}

	// A device that followed its gateway still has the old address in its id; giving that id again lets Homey see it is already added.
	#pairedData(host, type) {
		return this.getDevices()
			.find(
				(device) =>
					device.getSetting("host") === host && device.getData().type === type,
			)
			?.getData();
	}

	// The views show a rejected handler's message to the user.
	#explained(handler) {
		return async (...args) => {
			try {
				return await handler(...args);
			} catch (err) {
				throw new Error(
					describeError(err, (key, tokens) => this.homey.__(key, tokens)),
				);
			}
		};
	}

	async onPair(session) {
		let gateway;
		let emsDevices = [];
		let selected = [];

		session.setHandler("gateways", async () =>
			gatewaysAmong(announced(this.homey)),
		);

		// Answers what to tell the user when the gateway wants an API key, for the view to ask it; null when connected.
		session.setHandler(
			"host",
			this.#explained(async ({ host, key }) => {
				gateway = new Gateway(host.trim(), key);
				try {
					emsDevices = await gateway.emsDevices();
				} catch (err) {
					if (isKeyError(err)) return this.homey.__(`pair.${err.code}`);
					throw err;
				}
				if (emsDevices.length === 0)
					throw new Error(this.homey.__("pair.no_devices"));
				return null;
			}),
		);

		session.setHandler("list_devices", async () =>
			emsDevices.map(({ type }) => ({
				name: `EMS ${type}`,
				data: this.#pairedData(gateway.host, type) ?? {
					id: `${gateway.host}/${type}`,
					type,
				},
				settings: { host: gateway.host, token: gateway.token },
			})),
		);

		session.setHandler("list_devices_selection", async (devices) => {
			selected = devices;
		});

		// Nothing exists yet, so the proposal is every reading that has a value now, or will once the device has watched long enough.
		session.setHandler(
			"values",
			this.#explained(async () =>
				Promise.all(
					selected.map(async (device) => ({
						id: device.data.id,
						name: device.name,
						paired: false,
						choices: (await gateway.choices(device.data.type)).map(
							(choice) => ({
								...choice,
								shown:
									!choice.optIn && (choice.value !== null || choice.pending),
							}),
						),
					})),
				),
			),
		);

		session.setHandler("save", async (selectionById) =>
			selected.map((device) => ({
				...device,
				store: selectionById[device.data.id] ?? {},
			})),
		);
	}

	async onRepair(session, device) {
		const id = device.getData().id;

		session.setHandler(
			"values",
			this.#explained(async () => [
				{
					id,
					name: device.getName(),
					paired: true,
					choices: await device.valueChoices(),
				},
			]),
		);

		session.setHandler("save", async (selectionById) => {
			if (selectionById[id]) await device.selectValues(selectionById[id]);
			return [];
		});
	}
};

function matching(items, query) {
	const wanted = query.toLowerCase();
	return items.filter(({ name }) => name.toLowerCase().includes(wanted));
}
