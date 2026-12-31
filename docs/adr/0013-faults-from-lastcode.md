# ADR 0013 — Faults come from `lastcode`, told apart by when they started

- **Status:** accepted, 2026-12-31 (#60)

## Context

EMS-ESP gives the last fault as one text, `lastcode`, for the boiler or heat
pump and for the thermostat: a code, a start and, once it is over, an end. The
text differs per device and firmware, and changes when a fault ends. After a
restart the gateway reads the fault log again and can show an older one first.

## Decision

- A fault is its code plus its start. A Flow card starts when a fault appears
  that started later than the last one the device knew; without a clock on the
  installation, when the code differs.
- A fault that is there at the first look is only remembered. When there is
  none, the moment is remembered instead, so the first fault ever counts.
- The poll reads every value the gateway offers and shows the selected ones, so
  hiding `lastcode` does not switch the card off. It is the same request.

## Consequences

- A fault that came and went between two polls, or while Homey was off, still
  starts the card: the text stays.
- Without a clock the same code twice in a row counts as one fault, and the
  first fault ever is taken for history.
- Of two faults that start in the same minute only the first starts the card.
- The heat pump and the thermostat log most faults both, a minute apart. The
  card is per device, so a Flow picks one.
- The formats come from the EMS-ESP source and two finished faults on a real
  installation; a fault in progress was not seen yet.
