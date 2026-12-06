# Screen prototypes

The approved demo screens are kept **out of the app build** so the build stays clean, but they remain
available to show when someone asks for a change.

- **Clickable prototype (shareable):** https://claude.ai/artifact/VgAUprJhj3jBQYvMmn4n1o
  (Task Details at `#/tasks/new`, Weekly Team Report at `#/reports/weekly`)
- **Source code:** git commit `8c2d681` ("Architecture doc v1.4…"), the last commit before P0 removed it.
  `git show 8c2d681:src/pages/task-create.tsx`, `git show 8c2d681:src/pages/weekly-report.tsx`,
  `git show 8c2d681:src/data/mock.ts`.
- **Screenshots:** [../screenshots/](../screenshots/)

When Tasks & Time (P2) and Reports (P4) are built as modules, these screens are the starting point. The rules
behind them are in [billing-terms.md](billing-terms.md).
