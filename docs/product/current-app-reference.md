# Current app reference: Day Planner in the Lovable CRM (as of 2026-12-06)

The Webstix CRM built in Lovable (repo `webstix-git/wsx-crm-05ae42c3`, database backup of 2026-12-06) is what staff use
today. This page records how its Day Planner works, so screens can be referenced by name ("like the old board") while we
build WebOrbit **Tasks & Time** (`docs/product/tasks-scope.md`). Data figures are aggregates only.

Paths below are in the Lovable repo. Most of its planner database logic (triggers, RPCs) is not in its
`supabase/migrations`; it lives only in the live database, the generated `src/integrations/supabase/types.ts`, and the
in-app changelog `src/pages/admin/Docs.tsx`.

## 1. The data (backup of 2026-12-06)

| What                                                   | Figure                                                                                                                                                                                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tasks (`planner_tasks`)                                | **12,643** created 2026-05-24 → 2026-12-04 by 28 owners. 12,496 completed, 119 not started, 28 on hold.                                                                                                                     |
| Recurring                                              | 433 (daily 360, monthly 36, weekly 26, custom 2).                                                                                                                                                                           |
| Links                                                  | 3,705 to a domain, 3,041 to a project (P3), 5,918 to neither.                                                                                                                                                               |
| Priority / public / testing                            | 45 priority, 8 public (shown in the client portal), 36 with a testing round.                                                                                                                                                |
| Day logs (`planner_task_daily_logs`)                   | 17,196 rows (14,617 task/person/day groups; logs are now one row **per timer session**). About **14,100 h**: Billable 4,950, Internal 2,600, Non-billable 6,530.                                                            |
| Timer sessions (`planner_task_time_sessions`)          | 6,196 since 2026-10-08. Median 14 min, average 27 min. 705 were ended by the idle guard. **2,194 overlapping pairs**: one person can run timers on several tasks at once.                                                   |
| Day plans (`planner_task_day_plans`)                   | 15,077 (about one per task, average 0.87 h); 14,930 closed by "Complete day".                                                                                                                                               |
| Manager-approved estimates (`task_approved_estimates`) | 387 tasks only (average 1.09 h). The developer's own estimate (`planner_tasks.approved_hours`) is on 12,385 tasks.                                                                                                          |
| Activity                                               | 92,637 events (day_logged, status_changed, completed, created, rescheduled, timer_started/paused/stopped, approved_hours_changed, reopened, …).                                                                             |
| Late working                                           | 486 sessions, all completed; checklist table unused.                                                                                                                                                                        |
| Lists                                                  | 10 task types (General, Bug Fix, Design, Meeting, Research, Other, Email, Review, Technical, Newsletter); 19 categories (adds Support Tickets (Portal), Videos); billing types Billable / Internal Billable / Non-Billable. |

The first snapshot we profiled (2,485 tasks) was much smaller; the import (`tasks-scope.md` §7) must be re-checked
against these tables, including the new ones: `planner_task_time_sessions`, `planner_task_time_adjustments`,
`planner_task_day_plans`, `task_approved_estimates`, `planner_billing_types`, and the testing columns.

## 2. Screens

All under `/admin/planner`, gated by the `day_planner` module. Sidebar: **Day Planner** (My Dashboard, My Tasks, Day
Status, Working Late, Categories, Task Types) and **Reports** (Employee Time Report, Team Report, Customer Billing).

### 2.1 My Tasks: the Kanban board (`PlannerTasks.tsx`, board at lines 1311–1381)

```
Tasks                                   [View as: teammate ▾]  (admins; read-only banner when viewing someone else)
[Total estimate]  [Time logged: Billable | Internal | Non-billable bar]  [Tasks completed]
[Search] [Today ▾ date presets] [Project ▾] [Category ▾] [Status ▾]   [Board | List] [Export CSV] [+ Add Task]
┌ Not Started (n · Σh) + ┐┌ In Progress (n · Σh) + ┐┌ On Hold (n · Σh) + ┐┌ Completed (n · Σh) + ┐
│ card                   ││ card                   ││ card              ││ card + progress bar   │
```

- **Columns are the four statuses**, fixed. The header shows a count, the sum of estimates and a "+" that opens New task.
  No swimlanes, no WIP limits, no manual card order (overdue first, then by date).
- **Drag and drop** (`@dnd-kit/core`) changes the status. Dropping on **Completed** opens the Complete dialog instead.
  Because the timer follows the status (2.3), dragging to In Progress starts the timer and to On Hold pauses it.
- **Card:** checkbox and grip, due date (red when overdue), priority flag, live timer chip (today's time), title,
  project code, category pill, Recurring badge, tags, up to 3 avatars, logged / estimate, Play/Pause, Complete, and a
  "…" menu (Log time, Reschedule, Reassign, Delete). Completed cards add a progress bar and the Est / Billable / Internal
  / Non-billable split; On Hold cards show Spent / Pending / Over by.
- **List view** groups rows by status (drag between groups works too). Bulk bar: change status, due date, delete.
- **What shows:** open tasks until closed (overdue ones stay), completed tasks on their completion day, no future tasks.
  Filters and the view mode are remembered in the browser.
- **Complete dialog:** notes, or **"Complete today & continue"**, which closes today's plan and moves the task to a next
  date with a new estimate (`planner_complete_day`).

### 2.2 Task detail (`PlannerTaskDetail.tsx`, a page)

- **Left (2/3):** title with Reschedule; recurring strip (Open next, Skip this occurrence); Task Details (name,
  description, category, project type → project → deliverable, ticket, domains, task type); **Time Logs** table (Date,
  Start, End, Spent, Billable, Notes) with edit-with-reason.
- **Right:** Testing panel; "Waiting for manager approval"; **Approved estimate** (managers); **Task Timer** panel (my
  time live, Pause mine, Start my timer, Total / Estimate / Remaining bar, time per person); Progress vs Estimate; **Day
  plans**; Task Options (status, priority, recurring, visibility); Scheduling & Assignment (assignees, due date,
  estimate presets 5m–4h, tags); Activity timeline with comments (live).

### 2.3 Timer

- **The timer is the status.** Play = In Progress, Pause = On Hold, Completed = stop. A database trigger opens and closes
  a row in `planner_task_time_sessions` per person. Each person on a task has their own session ("Start my timer").
- **No limit of one timer per person** (2,194 overlapping pairs in the data).
- **No global timer widget**; time shows on the card chip and the detail panel (live, today from zero).
- **Idle guard** (`TimerIdleGuard.tsx`): heartbeat every 60 s; screen lock or 15 min idle, or a sleep gap, pauses all
  the person's running tasks (On Hold) and caps the session; a server job pauses sessions silent for 15 min; a toast
  offers "Resume timer".
- **Logs come from the timer.** Each session becomes a day-log row with start and end. Time beyond the approved estimate
  is split into a **Non-billable** row. Manual time is off except on Meeting tasks (and Research / Other), and for
  managers; staff may only move the end time of their own last entry of the day.

### 2.4 Other screens

| Screen                                                                 | What it does                                                                                                                                                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **My Dashboard** (`PlannerDashboard.tsx`)                              | Staff: Planned today, Unplanned capacity, Logged today, Overdue, today's progress. Managers: team capacity, delivery, team planner.                                             |
| **All Tasks** (`PlannerAllTasks.tsx`)                                  | Managers: table with approved column, "Awaiting approval" filter, row actions, bulk status / reschedule / delete / export. Not in the sidebar.                                  |
| **New task** (`PlannerTaskNew.tsx`)                                    | Sections Task Details / Context / Scheduling & Assignment / Options. One assignee (owner); estimate presets; testing (tester, need-by); notify by email; recurring; visibility. |
| **Day Status** (`DayStatus.tsx`)                                       | Managers: who logged what today, by department.                                                                                                                                 |
| **Team / Capacity / Employee / Individual / Customer Billing reports** | Date-range reports by person, department, market, client; column settings.                                                                                                      |
| **Working Late** (my, team, settings)                                  | Header moon toggle (ETA + note), live countdown with check-in / extend, a daily prompt, team view, email recipients and templates.                                              |
| **Categories / Task Types**                                            | Simple lists.                                                                                                                                                                   |

## 3. How WebOrbit compares (built = in Tasks & Time today)

| Old feature                                       | WebOrbit today                                                    | Gap                                                                                           |
| ------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Board by status with drag and drop                | **Built:** Work board (today by status, drag) + Plan board (week) | Done. Team rows show each person's board read-only.                                           |
| Timer = status, several at once, per person       | **Timer = status**, one running timer per person                  | Decided: one at a time; starting another puts the first On hold.                              |
| Idle guard (15 min idle, sleep, heartbeat)        | Auto-stop at 21:00 local or after 12 h                            | **Idle and sleep auto-pause** with "Resume".                                                  |
| Session logs with start / end                     | One row per person per day (timer adds to Actual)                 | Optional: keep sessions with start/end for the log table.                                     |
| Developer estimate + manager-approved estimate    | Billable only (manager)                                           | Decide whether the developer's own estimate comes back (as the day plan, or a task estimate). |
| Non-billable split rows                           | Overrun (time beyond billable)                                    | Same idea, different name: Overrun = old Non-billable.                                        |
| Manual time locked except Meeting / managers      | Anyone may correct their own day                                  | Decide: lock manual time to Meeting tasks and managers, as today.                             |
| Complete dialog, "Complete today & continue"      | Complete button                                                   | Complete with notes; "continue tomorrow".                                                     |
| Testing rounds (tester, pass / fail)              | —                                                                 | Later (scope it separately).                                                                  |
| View as teammate, bulk actions, CSV, date presets | Team tab, filters                                                 | Bulk actions, CSV export, date-range presets.                                                 |
| Dashboard tiles and reports                       | Today stats                                                       | Reports are P4 (Weekly Team Report first).                                                    |
| Late working: header toggle, countdown, prompt    | Late work tab and side panel                                      | Header toggle and countdown; emails in P3.                                                    |
| Project / deliverable / ticket links              | Client (+ domain, service) or internal project                    | Projects arrive in P3: see [projects-scope.md](projects-scope.md).                            |

## 4. Projects (old app)

The old Projects feature (list and kanban by status, a 4-step create wizard, the Classic / Sheet / Threads detail views,
templates, stage categories, statuses, 7 reports, the portal timeline and the email pipe) is described, with counts, in
[projects-scope.md](projects-scope.md) §2. In short: 90 projects, 726 deliverables, 1,267 comments (268 from clients);
the Classic view is used by 88 of 90 projects.
