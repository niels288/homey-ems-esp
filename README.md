# EMS-ESP for Homey

Homey Pro app for an [EMS-ESP](https://emsesp.org) gateway (e.g. BBQKees) on a
Bosch, Buderus, Nefit, Junkers or Worcester heat pump or boiler. The app
finds the gateway on your network, asks it which values exist and creates
them in Homey. No MQTT broker, no manual mapping.

**Status:** reads values, and writes a short list of settings for price-based
control (ADR 0006): extra hot water, aux heater only / off, compressor max
power, hot water switch-off temperature (comfort, eco), room temperature,
heating-curve offset and hot water mode. On the device and as Flow action cards, within
safe limits. Writing needs a "Read and Write" API key (EMS-ESP web interface →
Security → API Keys) or, before EMS-ESP 3.10, an access token (Settings →
Security → Manage Users → key icon), entered in the device settings.
Developed with a Nefit EnviLine split heat pump.

## Requirements

- Homey Pro
- EMS-ESP **3.7 or newer** (update through the EMS-ESP web interface);
  3.10 and newer want an API key for reading too

## Install (development)

```bash
npm install -g homey
homey login
homey app run        # or: homey app install
```

Then in Homey: *Add device → EMS-ESP*, pick the gateway the app found (or enter
its IP address, when mDNS is off in EMS-ESP or it is on another subnet), and pick
the EMS devices (heat pump/boiler, thermostat) to add, then which of their values to
show. Change that later through the device's *Repair* or the app's settings.

Value names come from the gateway, in its language. For Dutch (or German,
Swedish, …) names, set the language in the EMS-ESP web interface and restart
the app in Homey.

If `homey app install` fails with a bare `400`, run it from a computer on the
same network as the Homey: the install route through the Athom cloud failed
on a Homey Pro (Early 2023), the local one worked.

## Dashboard widget

*Heat pump overview* draws the installation as a cross-section of the house:
outdoor unit, refrigerant lines, indoor unit, cylinder, open header and floor
heating, animated from the devices' values (fan, flows, 3-way valve, ice and
defrosting, tap water, where the heat comes from). Tap the outdoor unit for
the refrigerant temperatures. Needs Homey 12.3 or newer (ADR 0007).

## Develop

```bash
npm test                         # unit tests, no Homey needed
npx biome check .                # lint + format
node scripts/discover.js <ip>    # what a gateway yields (2 requests per device)
```

Working agreements: [`AGENTS.md`](AGENTS.md). Design decisions: [`docs/adr`](docs/adr).

## License

MIT
