# ADR 0001: One codebase, two builds, /admin and /portal

Status: accepted (2026-12-06)

## Decision

Two sites (crm.webstix.com, app.midwestfamilyportal.com) are one React codebase built twice with VITE_BRAND. Each has /admin for staff and /portal for customers behind one login that redirects by role. A separate my.webstix.com was dropped (architecture v1.3); it can be added later as an alias with no code change.

## Why

Less to build, host and secure than 2-3 apps. Brand differences live in config, not forks.

## Consequences

Two Vercel projects. Brand-specific features must be expressed as module switches or brand config.
