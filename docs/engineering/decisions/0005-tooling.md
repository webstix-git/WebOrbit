# ADR 0005: oxlint and Vitest with TypeScript 7

Status: accepted (2026-12-06)

## Decision

TypeScript 7 (native) is used for type checking. typescript-eslint does not support it yet, so linting uses oxlint (includes React hooks rules). Unit tests use Vitest; database tests are plain SQL.

## Why

Fast, works with TS 7 today.

## Consequences

Revisit ESLint when typescript-eslint supports TS 7.
