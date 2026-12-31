# ADR 0014 — Report settings that changed over a restart, do not restore them

- **Status:** accepted, 2026-12-31 (#61); builds on ADR 0012

## Context

After a power cut a heating curve went from 40/55 to 60/75 °C, twice (#58).
Nobody noticed until the house got warm.

## Decision

- Each device remembers its settings: every writeable entity with a value,
  shown in Homey or not. A Flow card starts when some differ after a restart of
  the gateway, with the old and new values in one text.
- They are remembered at the uptime check (every 5 minutes), and only when that
  shows no restart, so values from after a restart never replace the old ones
  unseen. They are compared once the gateway has been up for 10 minutes: after
  a restart the values come in one by one.
- Left out: free text (clock, time programs) and a list of entities that the
  installation changes itself, such as the selected flow temperature.
- A setting from a list is remembered as its position. The gateway gives its
  name in its own language, and changing that would look like many changes.
- The app **does not restore** anything. That means writing settings off the
  allowlist, against ADR 0006, and is a separate decision with a test on a real
  installation.

## Consequences

- A change is reported 10 to 15 minutes after the restart.
- A power cut that does not restart the gateway is not noticed.
- A setting changed by hand in the last minutes before the restart, or soon
  after it, is reported too. The text states only the old and new value.
- An entity missing from the list of self-changing ones gives a needless
  report after a restart. The list comes from two moments on one installation.
