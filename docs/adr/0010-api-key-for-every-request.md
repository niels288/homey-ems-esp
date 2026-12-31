# ADR 0010 — Send the API key with every request

- **Status:** accepted, 2026-12-31

## Context

EMS-ESP 3.10 (in development, issue #50) refuses every `/api` request without
an API key, reads included: HTTP 401 with
`{"message":"authentication failed"}`. The access tokens of older versions stop
working. The app sent a token only when writing, so pairing, finding the
gateway and reading all fail on 3.10.

## Decision

- One device setting, `token`, holds the API key (3.10+) or the access token
  (older), and goes with every request. Firmware before 3.10 uses it only to
  decide about writes.
- Pairing first connects without a key and asks for one only when the gateway
  wants it. A gateway that refuses counts as found.
- EMS-ESP is recognised by its 401: the `WWW-Authenticate` header names it, or,
  because that is left out when a wrong key was sent, the body above. Any other
  401 is an ordinary error: the app does not ask for an EMS-ESP key then.
- A refused key does not make a device look for its gateway elsewhere (ADR
  0008): the gateway is there, and one with the same name must not take over.

- A refused write tells a missing key from one without write access.

## Consequences

- After the update to 3.10 a device keeps its values, but shows as unavailable
  until the user enters a key in its settings; the message says where.
- The key travels over plain HTTP, like the token did: EMS-ESP offers no HTTPS.
  When a gateway moves, its key goes to the address that announces its name.
- Built from the EMS-ESP source (dev, 2026-12-31), not yet tested on a 3.10
  gateway.
