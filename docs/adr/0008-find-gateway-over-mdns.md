# ADR 0008 — Find the gateway over mDNS; follow it only when it is gone

- **Status:** accepted, 2026-12-29

## Context

Typing an IP address is a poor way to pair (App Store review of 1.4.1), and a
device stopped working when the gateway got another address. EMS-ESP 3.7+
announces `_http._tcp` with TXT `address=<hostname>.local`, on by default. The
hostname is the only identity it announces, and two gateways can share it.

## Decision

- Pairing offers the announced hosts that answer `/api/system` as EMS-ESP.
  Typing an address stays: mDNS can be off, and does not cross subnets.
- A device remembers the **gateway name** seen at its address. Only after a
  request fails does it look for that name elsewhere, and it moves only if the
  new address serves the same EMS device type.
- The strategy is not tied to the driver (`discovery` in
  `driver.compose.json`): Homey then manages availability itself, and devices
  whose gateway does not announce itself must keep working.

## Consequences

- Two gateways with the same name do not swap while both answer. When one is
  down, its devices can move to the other: give each its own hostname.
- An address the user enters wins; the name is learned anew.
- Device ids keep the address they were paired with. Pairing gives the existing
  id for a gateway already in use, so its devices are not offered twice.
