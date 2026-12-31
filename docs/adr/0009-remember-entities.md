# ADR 0009 — Remember the entity list; complete an answer from the wrong device

- **Status:** accepted, 2026-12-31

## Context

The API addresses EMS devices by type. With two thermostats on the bus (an
HMC310 and an EasyControl), `/api/thermostat/entities` answers for the first
one that returns anything, and the order depends on which one the gateway heard
first after it started. After a power cut the list had 3 entities instead of
98, and the app removed the other capabilities with their Insights (#51).
`/api/thermostat/values` merges all devices of the type. Read in the EMS-ESP
source of 3.8.6 and the development version of 2026-12-31.

## Decision

- The device's store keeps the last entity list with its meta. Capabilities are
  derived from it again at every start, so new limits in the app apply.
- An entity missing from a new list stays when `/values` still has it. All
  missing ones stay when the new list has no value at all or misses more than
  half: that is another device, or a gateway that is still starting, and then
  `/values` proves nothing.
- Without a remembered list, a list without any value is refused.
- A new address entered by the user clears the list; following the same gateway
  to its new address does not.

## Consequences

- Entities a firmware update drops are still removed, as ADR 0001 says.
- After replacing a thermostat by one with less than half of the entities, the
  old capabilities stay until the device is added again.
- Pairing while the wrong device answers, and it has a value, gives a short
  list. It grows after a gateway restart in the other order.
- The first start after updating to 1.5.2 has no remembered list yet. If the
  wrong device answers then, and it has a value, capabilities are still lost
  once. Refusing every short first list would shut out buses where the smaller
  thermostat always answers.
