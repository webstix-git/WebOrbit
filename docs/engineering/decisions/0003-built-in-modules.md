# ADR 0003: Modules are compiled in and switched on in settings

Status: accepted (2026-12-06)

## Decision

Every feature is a module folder with a manifest, registered in code, switched on per brand in Admin -> Modules. No runtime plugin loading.

## Why

Only the Webstix team writes modules; runtime plugins would add risk without flexibility.

## Consequences

Adding a module needs a release. Switching on/off and settings need none.
