# CONTEXT

| Term | Meaning |
|---|---|
| **Gateway** | The BBQKees EMS-ESP board on the heating bus, reached over HTTP. |
| **EMS device** | A device on the bus as EMS-ESP groups it: `boiler` (also heat pumps such as the EnviLine, product 172), `thermostat`, `mixer`, … One Homey device per EMS device. |
| **Entity** | One value of an EMS device, e.g. `curflowtemp` or `hc1.seltemp`. Identified by its **key**: the short name, prefixed with the circuit (`hc1.`, `dhw.`) where it has one. |
| **Meta** | What EMS-ESP says about an entity: `type`, `uom`, `fullname`, `writeable`, `min`/`max`, `enum`. Comes with every entity in `GET /api/<device>/entities` (EMS-ESP 3.7+). |
| **Reading** | An entity that is not `writeable`. Everything the app exposes is a reading, except the settings and the opt-in values. |
| **Opt-in value** | A `writeable` entity Homey may not change. Shown read-only, and only when the user picks it (ADR 0011). |
| **Discovery** | Turning the entity list plus meta into Homey capabilities; runs on device init, so new firmware entities appear without re-pairing. |
| **Gateway name** | The `<hostname>.local` a gateway announces over mDNS. A device remembers it to find its gateway back at a new IP address (ADR 0008). |
| **Hidden value** | An entity the user chose not to show; its key is kept in the device store, and discovery skips it (ADR 0002). |
| **COP** | Coefficient of performance: heat supplied ÷ electricity consumed (aux heater included), from the gateway's own counters (ADR 0003). |
| **Setting** | A writeable entity Homey may change, from an allowlist per device type (`SETTINGS` in `lib/capabilities.js`): a **switch** (on/off), a **setpoint** (number within the app's own limits) or a **mode** (picker over the gateway's enum). Needs an API key with write access (ADR 0004, 0006). |
| **API key** | What EMS-ESP 3.10+ wants with every request, reads included; made in its web interface with "Read" or "Read and Write". Older versions have an **access token** instead, needed only for a setting. Both live in the device setting `token` (ADR 0010). |
| **Changed setting** | A setting with another value after a restart of the gateway than before it, whether Homey shows or may write it (ADR 0014). |
| **Defrosting** | Derived on/off reading: the heat pump's `hpactivity` at its defrost position (the 7th), compared by position because the gateway names it in its own language. |
| **Overview** | The dashboard widget: an animated cross-section of the house, drawn from the devices' capabilities; `lib/overview.js` gives it numbers and a **mode** (heating, hot water, defrosting, aux heater, standby) (ADR 0005, 0007). |
