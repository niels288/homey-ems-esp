# ADR 0011 — Settings off the allowlist are shown when the user picks them

- **Status:** accepted, 2026-12-31 (#53); changes ADR 0001, 0002 and 0004

## Context

A writeable entity off the allowlist was not visible at all. After a power cut
a heating curve jumped from 40/55 to 60/75 °C and nothing in Homey could tell.
Showing every such entity would add about 180 values to a heat pump with a
thermostat, and burying the useful values is why ADR 0001 left them out.

## Decision

- An entity that is writeable but not on the allowlist becomes an ordinary
  read-only capability, chosen by its meta like any reading. It never gets a
  control, a write listener or a place in the Flow action cards. A write-only
  entity (`readable: false`, such as `reset`) stays out: it has no value.
- It is **opt-in**: listed apart in the list of values, off until the user
  picks it. The buttons "All readings" and "Only with a value" leave it alone.
- The device's store keeps the picked keys (`picked`) next to the hidden ones
  (`hidden`). Readings still appear on their own after a firmware update;
  settings never do.

## Consequences

- An update of the app changes nothing on an existing device.
- An allowlisted setting this gateway offers in another form (another list of
  modes) can now be shown, where it was left out before.
- Adding a picked key to the allowlist later gives it another capability id:
  its Insights start again and Flows with it need a new choice.
