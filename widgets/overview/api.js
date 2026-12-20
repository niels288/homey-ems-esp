const { overview } = require("../../lib/overview");

const LABELS = [
	"status_heating",
	"status_dhw",
	"status_defrost",
	"status_aux",
	"status_standby",
	"outdoor",
	"room",
	"target",
	"cylinder",
	"flow",
	"return",
	"compressor",
	"off",
	"defrost",
	"reversed",
	"aux_only",
	"heat_from_air",
	"electricity",
	"air_in",
	"evaporation",
	"compressor_out",
	"condensation",
	"liquid",
];

module.exports = {
	async getOverview({ homey }) {
		const byType = {};
		// shortcut: one installation per Homey; with two gateways the first device of each type wins. Add a widget setting then.
		for (const device of homey.drivers.getDriver("ems-device").getDevices()) {
			const { type } = device.getData();
			if (byType[type]) continue;
			byType[type] = Object.fromEntries(
				device
					.getCapabilities()
					.map((id) => [id, device.getCapabilityValue(id)]),
			);
		}
		return {
			...overview(byType),
			language: homey.i18n.getLanguage(),
			labels: Object.fromEntries(
				LABELS.map((label) => [label, homey.__(`overview.${label}`)]),
			),
		};
	},
};
