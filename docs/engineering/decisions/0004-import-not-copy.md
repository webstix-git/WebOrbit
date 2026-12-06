# ADR 0004: Import Lovable data into the planned schema

Status: accepted (2026-12-06)

## Decision

The old Lovable app's tables are not copied. Data is extracted to a holding area, mapped, cleaned and transformed into the WebOrbit schema (architecture §15).

## Why

The old tables are unplanned and have relational problems that make reporting poor.

## Consequences

A one-off migration project with dry runs and reconciliation counts before switch-over.
