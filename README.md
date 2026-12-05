# WebOrbit

Architecture plan (draft v1): [docs/architecture/weborbit-architecture-v1.html](docs/architecture/weborbit-architecture-v1.html)

Internal portal for Webstix. This is a **UI preview** (no database yet). All data comes from `src/data/mock.ts`.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173.

| Screen | Route |
| --- | --- |
| Task Details (employee) | `/tasks/new` |
| Weekly Team Report | `/reports/weekly` |

## Stack

- React 19 + TypeScript + Vite
- Tailwind CSS v4. Brand tokens live in `src/index.css`: `brand-*` is WSX red `#a51e22`, `ink-*` is charcoal `#231f20`
- shadcn-style structure (`components.json`, `src/components/ui`, `src/lib/utils.ts` with `cn()`)
- lucide-react icons

## Billing rules used in the preview

- **Billable**: the hours the manager sets for a task (read-only for the employee). On internal projects this is
  called **Internal billable**. There is no separate "approved estimate" term anywhere.
- **Overrun**: any time logged beyond the billable hours. (There is no "non-billable" bucket.)
- **Weekly report**: Total time logged | Billable | Internal billable | Overrun, where Billable is client time logged
  within each task's billable hours and Total time logged = Billable + Internal billable + Overrun.
- The task's time log has one row per day: the day plan, the actual time logged, and the difference between them.

## Next: Supabase

The types in `src/data/mock.ts` (`Member`, `Client`, `DayEntry`, `WeeklyRow`) map directly to the
tables we expect to create. Replace the constants with Supabase queries; the pages don't need structural changes.

`src/components/ui/tracerocket-reports-dashboard.tsx` is the 21st.dev reference component used for the look and feel.
It isn't routed anywhere.

## Screenshots

![Task Details](docs/screenshots/task-details.png)
![Weekly Team Report](docs/screenshots/weekly-report.png)
