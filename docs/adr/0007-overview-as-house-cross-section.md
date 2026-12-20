# ADR 0007 — The overview as an animated cross-section of the house

- **Status:** accepted, 2026-12-20 (#36); replaces the drawing and the text formatting of ADR 0005

## Context

The first overview (ADR 0005) was a technical schematic: every part equally
loud, values as text, motion only as on/off. On a phone (the widget spans
about 360 px) its labels were hard to read, and nothing showed what actually
happens: where the heat goes, how fast, from where.

The gateway reports much more than the schematic used: the refrigerant cycle
(TL2 air in, PL1 evaporation, TR6 compressor outlet, TR7 hot gas, PH1
condensation, TR3 liquid), the open header, the cylinder's top and bottom,
the pump speed and the tap water flow.

## Decision

- A cross-section of the house: outside with the outdoor unit, the wall, the
  indoor unit, cylinder and open header, floor heating under the floor. The
  room temperature is the largest number; a status chip names the mode.
- `lib/overview.js` hands over **numbers and a mode** (`heating`, `dhw`,
  `defrost`, `aux`, `standby`), not text. The widget animates towards them:
  each quantity has its own time constant, so a new reading every 30 s becomes
  a smooth change. Number formatting and texts happen in the widget, with
  Homey's language and labels from `locales/*.json`.
- Motion follows the physics and the gateway's values:
  - the fan follows compressor power and spins down to defrost;
  - the refrigerant streams from compressor to condenser and reverses while
    defrosting;
  - ice grows only while the evaporator (PL1) is below 0 °C, and melts with
    steam and dripping water during a defrost;
  - water streams follow the pump speed along the route the 3-way valve
    chooses; pipe, tank and floor colours follow their temperatures;
  - the aux heater glows with its level; the tap runs with the tap flow;
  - the heat split is the 24-hour COP: 1 − 1/COP comes from the air.
- A value the gateway does not have shows as a dash, and the animation uses a
  neutral stand-in; the technical layer (tap the outdoor unit) only exists
  where the refrigerant temperatures do.
- A narrow column (under 260 px) keeps only the key numbers, larger.
- At most 30 frames a second; `prefers-reduced-motion` stops all movement,
  colours and numbers still follow.
- The preview images are screenshots of the widget itself (no text,
  transparent background), so they cannot drift from the drawing.

## Consequences

- A storing (alarm) is not shown yet: `hpactivity`'s alarm position is not
  exposed as its own reading.
- The sky follows the phone's clock, not the gateway's.
