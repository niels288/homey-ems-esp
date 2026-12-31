# ADR 0014 — Report settings that changed outside Homey, do not restore them

- **Status:** accepted, 2026-12-31 (#61); builds on ADR 0012

## Context

After a power cut a heating curve went from 40/55 to 60/75 °C. A day later it
was at 60 °C again, and it is not known whether the gateway had restarted then
(#58, #61). Nothing in Homey told.

## Decision

- Each device remembers its settings: every writeable entity with a value,
  shown in Homey or not. A Flow card starts when some have another value and
  Homey did not write it, with the old and new values in one text.
- A restart of the gateway is not required, only told in a tag: the heat pump
  or the thermostat can lose settings while the gateway keeps running.
- Settings are compared at the uptime check, every 5 minutes, and not before
  the gateway has been up for 10: after a restart the values come in one by one,
  and one report beats several. Until then the old values stay remembered.
- A value Homey writes is remembered at once. While it is being watched it is
  left out; when it does not hold, only "Changing a setting failed" reports it.
- Left out: free text (clock, time programs) and a list of entities that the
  installation changes itself, such as the selected flow temperature.
- A setting from a list is remembered as its position. The gateway gives its
  name in its own language, and changing that would look like many changes.
- The app **does not restore** anything. That means writing settings off the
  allowlist, against ADR 0006, and is a separate decision with a test on a real
  installation.

## Consequences

- Someone changing a setting at the thermostat starts the card too. The app
  cannot tell who did it; the text gives the setting and both values.
- A setting that changes and changes back within 5 minutes can go unnoticed.
- An entity missing from the list of self-changing ones gives needless reports.
  The list comes from a few moments on one installation.
