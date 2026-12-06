# ADR 0002: Row Level Security instead of an API layer

Status: accepted (2026-12-06)

## Decision

The browser talks to Supabase directly; every table is protected by RLS policies built on app.has_perm(). Edge Functions exist only for service-role work (invites, email, imports).

## Why

One place for security rules that cannot be bypassed by a buggy screen; no API server to maintain.

## Consequences

Every table needs policies and SQL tests. Complex logic goes in SQL functions or Edge Functions.
