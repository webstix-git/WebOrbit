# WebOrbit

Internal portal for Webstix. This is a **UI preview** (no database yet). All data comes from `src/data/mock.ts`.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173.

| Screen | Route |
| --- | --- |
| Create Task (employee) | `/tasks/new` |
| Weekly Team Report | `/reports/weekly` |

## Stack

- React 19 + TypeScript + Vite
- Tailwind CSS v4. Brand tokens live in `src/index.css`: `brand-*` is WSX red `#a51e22`, `ink-*` is charcoal `#231f20`
- shadcn-style structure (`components.json`, `src/components/ui`, `src/lib/utils.ts` with `cn()`)
- lucide-react icons

## Billing rules used in the preview

- **Billable**: time logged on a client task, up to the approved estimate.
- **Internal billable**: time logged on an internal project, up to the approved estimate.
- **Non-billable**: any time logged beyond the approved estimate.

## Next: Supabase

The types in `src/data/mock.ts` (`Member`, `Client`, `TimeLog`, `DayPlan`, `WeeklyRow`) map directly to the
tables we expect to create. Replace the constants with Supabase queries; the pages don't need structural changes.

`src/components/ui/tracerocket-reports-dashboard.tsx` is the 21st.dev reference component used for the look and feel.
It isn't routed anywhere.

## Screenshots

![Create Task](docs/screenshots/create-task.png)
![Weekly Team Report](docs/screenshots/weekly-report.png)
