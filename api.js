// Web API for settings/index.html; same answers as the pairing session's `values` and `save`.
const { describeError } = require("./lib/gateway");
const devicesOf = (homey) => homey.drivers.getDriver("ems-device").getDevices();

module.exports = {
	async getDevices({ homey }) {
		return Promise.all(
			devicesOf(homey).map(async (device) => {
				const answer = {
					id: device.getData().id,
					name: device.getName(),
					paired: true,
				};
				// One unreachable gateway must not hide every other device's values.
				try {
					return { ...answer, choices: await device.valueChoices() };
				} catch (err) {
					return {
						...answer,
						choices: [],
						error: describeError(err, (key, tokens) => homey.__(key, tokens)),
					};
				}
			}),
		);
	},

	async setSelection({ homey, body }) {
		for (const device of devicesOf(homey)) {
			const selection = body[device.getData().id];
			if (Array.isArray(selection?.hidden) && Array.isArray(selection.picked))
				await device.selectValues(selection);
		}
		return [];
	},
};
