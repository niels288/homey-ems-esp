# ADR 0006 — Settings for price-based control

- **Status:** accepted, 2026-12-20 (#32); widens ADR 0004; written values are checked: ADR 0012

## Context

The gateway's owner wants Homey flows to steer the heat pump on electricity
prices: heat on the element when the price is negative, keep the aux heater
off otherwise, pre-heat the house and the tank in cheap hours. ADR 0004 only
allowed boolean switches. EMS-ESP also offers numbers and enums, and its own
limits are loose: `dhw.seltemp` accepts 0–254 °C.

Checked against the EnviLine + HMC310 (2026-12-20): several entities are
listed as writeable but never carry a value (`boiler/pvmaxcomp`,
`boiler/dhw.comfort`, `thermostat/dhw.settemp`). Like the boiler's
`dhw.onetime` (ADR 0004), writing those is expected to do nothing. The ones
with a value were chosen instead: `boiler/hpmaxpower`, `boiler/dhw.seltemp`,
`thermostat/dhw.mode`.

Then each setting was written, read back and restored on that installation
(2026-12-20). Accepted (HTTP 200) but without effect: `boiler/dhw.seltemp`
(the thermostat sets it), `thermostat/hc1.mode` (as text and as position).
The tank temperature a heat pump holds is the boiler's switch-off temperature
per mode, `dhw.comfoff` and `dhw.ecooff`; both took a new value. The
thermostat's `dhw.disinfecting` turns the weekly legionella program on or off
(day and time are separate entities); it does not start a run now, so a flow
"on in a cheap hour" would not do what it says.

## Decision

- The allowlist (`SETTINGS` in `lib/capabilities.js`) holds three kinds:
  - **switch** (`ems_switch`): `thermostat/dhw.charge`,
    `boiler/auxheateronly`, `boiler/auxheateroff`;
  - **setpoint** (`ems_setpoint`, a slider) with the app's own limits:
    `boiler/hpmaxpower` 50–100 %, `boiler/dhw.comfoff` and `boiler/dhw.ecooff` 45–60 °C,
    `thermostat/hc1.seltemp` 15–25 °C, `thermostat/hc1.offsettemp` −5…+5 °C;
  - **mode** (a picker): `thermostat/dhw.mode` (`ems_dhw_mode`).
- A mode's values are fixed in its capability definition (titles in English
  and Dutch) and written as the gateway's enum position, because the gateway
  names them in its own language. When the gateway's list has another length
  than the picker, the mode is left out rather than writing a wrong position.
- A value outside the limits is refused (`RangeError`), also from a flow.
- Three Flow action cards (switch, value, mode) pick one of the device's
  settings and write through the same capability listener as the device.
- Not on the list, on purpose: the heating-curve shape, max flow temperature,
  frost protection, pump settings. Set once, then left alone. Nor the
  entities the installation ignores, nor the legionella program switch.

## Consequences

- A new setting is still a Critical Change: the owner's go-ahead, then a test
  on the real installation.
- Per-device enum values through capability options are not documented by
  Homey; fixed capabilities avoid depending on them, at the cost of one
  capability per mode.
- A write the gateway accepts may still be ignored by the bus device; the next
  poll shows the real value again. One restore of the legionella switch was
  ignored once and taken on a second try.
- Other thermostats with other enums for these keys get no picker.
