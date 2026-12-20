// What the system overview widget shows, from the app's devices' capability values (ADR 0005, 0007). Pure: no I/O.
// The widget animates towards these numbers itself, so they stay numbers; null where the gateway has no value
// or the user hid it.

/**
 * @param {{ [type: string]: { [capabilityId: string]: unknown } }} byType capability values per EMS device type
 * @returns {{ mode: "heating" | "dhw" | "defrost" | "aux" | "standby", values: { [name: string]: number | null } }}
 */
function overview(byType) {
	const boiler = byType.boiler ?? {};
	const thermostat = byType.thermostat ?? {};
	const temp = (device, key) => numberOf(device[`measure_temperature.${key}`]);
	const powerW = numberOf(boiler["measure_power.hppower"]);
	// Compressor power decides: an EnviLine reports `hpcompon` off while it delivers 3.2 kW (2026-10-20).
	// The flag only counts for a heat pump that reports no power.
	const compressorOn =
		powerW !== null ? powerW > 0 : boiler["ems_boolean.hpcompon"] === true;
	const auxLevel = numberOf(boiler["ems_percent.auxheaterlevel"]) ?? 0;
	const tankTop = temp(boiler, "dhw_curtemp");
	return {
		mode: modeOf({
			defrost: boiler["ems_boolean.defrosting"] === true,
			compressorOn,
			toCylinder: boiler["ems_boolean.dhw_3wayvalve"] === true,
			auxOn: auxLevel > 0,
		}),
		values: {
			outdoor:
				temp(boiler, "outdoortemp") ?? temp(thermostat, "dampedoutdoortemp"),
			room: temp(thermostat, "hc1_currtemp"),
			target:
				numberOf(thermostat["ems_setpoint.hc1_seltemp"]) ??
				temp(thermostat, "hc1_seltemp"),
			flow: temp(boiler, "hptc1") ?? temp(boiler, "curflowtemp"),
			return: temp(boiler, "hptc0") ?? temp(boiler, "rettemp"),
			header: temp(boiler, "headertemp"),
			tankTop,
			tankBottom: temp(boiler, "dhw_curtemp2") ?? tankTop,
			power: powerW === null ? null : powerW / 1000,
			pump: numberOf(boiler["ems_percent.hpcircspd"]),
			auxLevel,
			tap: numberOf(boiler["ems_number.dhw_curflow"]) ?? 0,
			cop: numberOf(boiler["ems_cop.day"] ?? boiler["ems_cop.total"]),
			// The refrigerant cycle, for the technical layer.
			airIn: temp(boiler, "hptl2"),
			evaporation: temp(boiler, "hppl1"),
			compressorOut: temp(boiler, "hptr6"),
			gas: temp(boiler, "hptr7"),
			condensation: temp(boiler, "hpph1"),
			liquid: temp(boiler, "hptr3"),
		},
	};
}

function modeOf({ defrost, compressorOn, toCylinder, auxOn }) {
	if (defrost) return "defrost";
	if (compressorOn) return toCylinder ? "dhw" : "heating";
	if (auxOn) return "aux";
	return "standby";
}

function numberOf(value) {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

module.exports = { overview };
