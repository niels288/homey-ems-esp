# ADR 0012 — Check that a written value holds, and notice restarts

- **Status:** accepted, 2026-12-31 (#54, #55); adds to ADR 0006

## Context

EMS-ESP answers 200 to a write that the device on the bus then ignores or
takes back: on an EnviLine `boiler/dhw.ecooff` keeps going from 45 back to
48 °C. The user saw nothing of it. After a power cut settings can change too,
and no Flow could react to the restart.

## Decision

- The regular poll compares what Homey wrote with what the gateway reports.
  There is no extra request and nothing is written again: whether to retry is
  up to the user's Flow.
- A value gets one minute to arrive and must then hold for ten. A switch is
  judged once, after that minute: a hot water charge turns itself off when done.
- A failure shows as a warning on the device, until a later change is accepted,
  and starts the Flow card "Changing a setting failed". A refused write starts
  the same card. It starts at most once a minute per setting, so a Flow that
  retries at once cannot loop on a refusing gateway.
- A restart is seen by an uptime lower than the last one, which needs no clock.
  Each device asks `/api/system` every 5 minutes, and at once after a failed
  request. The uptime is stored about hourly, because a power cut restarts
  Homey as well.

## Consequences

- Someone changing the same setting at the thermostat within ten minutes, or a
  time program doing so, is reported as a failure. The message states only what
  is true: the value now, and the value asked for.
- A value taken back after more than ten minutes goes unnoticed, and so does
  one written just before the app restarts.
- Homey starts the card for each device of the gateway, so a Flow picks one.
