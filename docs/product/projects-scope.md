# Projects: scope (P3, first module)

Status: **draft for approval 2026-12-06.** Nothing is built until the open questions in §10 are answered.

Sources:

- Architecture §5 (module table: "Projects, deliverables, approvals, files"), §6 (data model, Work group), Q3 (what
  clients see).
- The old Lovable app's code (`src/pages/admin/Projects*.tsx`, `ProjectDetail.tsx`, `components/projects/*`,
  `supabase/migrations` and `drizzle/migrations`).
- Counts from the read-only backup of 2026-12-06 (counts and patterns only, no row data).
- The user's decisions of 2026-12-06 (§9).

Screens follow [ui-standards.md](../engineering/ui-standards.md); the app has its own left nav (Projects, Templates,
Stages, Statuses, Settings).

## 1. What it is for

A project is a piece of client work with a clear end: a website build, a redesign, an SEO setup. Staff need to see
where every project stands (stage, next step, who is waiting on whom), plan the work, and know the hours against the
estimate. Clients need to see progress and approve deliverables, never time or internal notes.

Day-to-day work and time stay in **Tasks & Time**: a task links to a project deliverable, and its time counts once,
there.

## 2. What the old app tells us

| What                          | Count (backup 2026-12-06)                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Projects                      | **90** for 70 organizations. Types: Next.js/quick 48, Regular 28, Internal 13, none 1. 42 created since August. |
| Status                        | In progress 36, Completed 31, Waiting for response 8, On hold 4, Yet to start 3, none 8                         |
| Templates used                | Legacy templates 47, v2 defaults 8, none 35 (8 templates, 34 template tasks)                                    |
| Detail view                   | Classic **88**, Sheet 1, Threads 1. Thread line items 0, client digests 1.                                      |
| Project tasks (deliverables)  | **726** in 75 projects (avg 9.7, max 19). Public 674, private 20, internal 32.                                  |
| Deliverable status            | Completed 342, Yet to start 288, In progress 93, Waiting 3                                                      |
| Deliverables with a stage     | 291 of 726 (the rest have none). Stages: Launch, Information Gathering, Design, Development, First Draft, SEO … |
| Deliverables with an estimate | 594; with an assignee 497; with a finish date 87                                                                |
| Comments                      | **1,267** on 191 deliverables; **268 written by clients**; 55 arrived by email                                  |
| Time on projects              | 1,708 logs, **1,164 h**, in 72 projects; 1,591 logs (93%) are copies of Day Planner time                        |
| Day Planner links             | 3,041 planner tasks link to a project; 1,158 also to a deliverable                                              |
| Members                       | 513 (staff 483, client contacts 30)                                                                             |
| Fields in use                 | Owners 90, market 59, sales rep 41, estimate low/high 18, target date 14, "next step" 12                        |
| Other                         | Field-change history 393, checklists on projects 25, approved estimates on deliverables 0                       |

What this means:

- **The Classic view is the one in use** (88 of 90). Sheet and Threads were tried once each: not carried over.
- **Clients take part**: 268 of the comments are theirs. Client comments and approvals matter from day one of the
  portal.
- **Time is already Day Planner time** (93% copied). Logging once in Tasks & Time and summing per deliverable loses
  nothing.
- **Stages are half-used** (291 of 726). Templates give every new project its stages, so this improves on its own.
- Estimates live on deliverables (594), rarely on the project (18): the project figure is the sum, with an optional
  approved low/high range.

## 3. Who can do what

New module `projects`, permissions `view`, `create`, `edit`, `delete`, `manage_settings` (templates, stages,
statuses). Scope follows the platform: own / team / market / all (`app.perm_scope`).

| Role                       | sees                                                                                                    | create / edit                                    | delete | settings |
| -------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------ | -------- |
| Webstix employee           | projects they own, are a member of, or have a task on                                                   | create; edit the ones they own or are members of | –      | –        |
| Webstix manager            | the same, plus their team's projects                                                                    | yes                                              | team   | –        |
| Super Admin                | everything, internal projects included                                                                  | yes                                              | all    | yes      |
| Midwest staff              | projects of organizations in their markets (not internal ones)                                          | view only                                        | –      | –        |
| Client (portal, P5 logins) | their organization's projects: status, stage timeline, client-visible deliverables, comments, approvals | comment, approve / ask for changes               | –      | –        |

Rules the database enforces (RLS, each with a test in `supabase/tests/006_projects_rls.sql`):

- Clients only see rows of `app.my_organization()`, only `visibility = 'client'` deliverables and comments, never
  time, estimates, internal notes or internal projects.
- Internal projects (type `internal`) are staff only.
- Soft delete only; a project with logged time cannot be hard-deleted.

## 4. Data (proposed)

Every table carries `brand_id`, `market_id` (copied from the organization by `app.inherit_org_tags()`), audit columns,
`app.touch()` and the audit trigger.

| Table                  | Columns                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `projects`             | code `PR-<seq>`, name, description, `organization_id` (null only for internal), `type` (`website_quick`, `website_regular`, `seo`, `internal`), `status_id`, `template_id`, `owner_ids[]`, `sales_rep_id`, `estimate_low_minutes`, `estimate_high_minutes`, `start_on`, `target_on`, `next_step_text`, `next_step_owner_id`, `next_step_due_on`, `completed_at`, `deleted_at`, `legacy_id` |
| `project_members`      | project, `profile_id` (staff) **or** `contact_id` (client), `notify_on_comments`                                                                                                                                                                                                                                                                                                           |
| `project_stages`       | per brand: name, colour, sort, `client_visible`, `on_timeline` (Information gathering, Design, First draft, Feedback, Final revision, Development, SEO, Launch)                                                                                                                                                                                                                            |
| `project_statuses`     | per brand: name, colour, `is_closed`, `is_default`, sort                                                                                                                                                                                                                                                                                                                                   |
| `deliverables`         | project, stage, code, name, description, `status` (`not_started`, `in_progress`, `waiting`, `completed`: the old four), `needs_approval`, assignee, `due_on`, `estimate_minutes`, `visibility` (`client`, `team`), sort, `approval` (`none`, `requested`, `approved`, `changes_requested`), `approved_by`, `approved_at`, `legacy_id`                                                      |
| `deliverable_comments` | deliverable, author (profile), body, `visibility` (`client`, `team`), `source` (`app`, `email`), attachments later (P3 files)                                                                                                                                                                                                                                                              |
| `project_activity`     | who changed what (status, stage, next step, approvals), like `task_activity`                                                                                                                                                                                                                                                                                                               |
| `project_templates`    | per brand: name, `type` default, active; `project_template_items` (stage, name, description, estimate, visibility, sort)                                                                                                                                                                                                                                                                   |
| `tasks` (Tasks & Time) | **adds** `project_id`, `deliverable_id` (deliverable must belong to the project; project must match the task's client)                                                                                                                                                                                                                                                                     |
| `project_time_summary` | view: per deliverable and project, estimate vs logged (from `task_day_logs` through `tasks.deliverable_id`)                                                                                                                                                                                                                                                                                |

Functions: `projects_create_from_template(...)` (project, members, deliverables from the template in one go),
`deliverable_request_approval`, `deliverable_decide(approved | changes_requested, note)` (client or staff).

## 5. Screens

| Screen               | Route                                 | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Projects**         | `/admin/projects`                     | DataTable: code, name, client, type, status, stage, progress %, owners, target date, hours (logged / estimate), last activity. Filters: type, status, owner (default: mine), market, due (overdue, this week, this month). A **Board** tab: one column per status, drag to change.                                                                                                                                                                 |
| **New project**      | `/admin/projects/new`                 | A page. Left: type and template (deliverables preview by stage). Right: name, client, owners, sales rep, members, estimate range, start and target dates.                                                                                                                                                                                                                                                                                          |
| **Project**          | `/admin/projects/:id`                 | Header: code, name, client, status, Edit. **Status card**: stage timeline, progress, "Next step" (text, owner, date), hours vs estimate. **Deliverables** tab: grouped by stage; each row shows status, assignee, due, estimate vs logged, approval, and its linked tasks; click opens it in a side panel (details, comments, tasks, **New task** pre-filled). **Members**, **Activity** tabs. **Client view** toggle (what the client would see). |
| **Templates**        | `/admin/projects/templates`           | List and editor: stages, deliverables per stage (estimate, visibility), default for a type.                                                                                                                                                                                                                                                                                                                                                        |
| **Stages, Statuses** | `/admin/projects/stages`, `/statuses` | Simple lists with side panels.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Task form**        | Tasks & Time                          | For client tasks: **Project** then **Deliverable** (searchable), after Client.                                                                                                                                                                                                                                                                                                                                                                     |
| **Portal** (P5)      | `/portal/projects/:id`                | Status, stage timeline, client-visible deliverables, comments, **Approve / Ask for changes**.                                                                                                                                                                                                                                                                                                                                                      |

## 6. Rules

- **Progress** = completed deliverables ÷ all deliverables, by count (an approval completes a deliverable). In the
  client view, only client-visible deliverables count. Shown on the list, the board and the status card.
- **Stage** of a project = the stage of its first deliverable that is not done (in stage order); all done = "Complete".
- **Hours**: logged = the time of tasks linked to the project's deliverables (Tasks & Time day logs). Estimate = sum of
  deliverable estimates; the approved low/high range shows beside it when set. Over the high figure = red.
- **Approval**: staff request it; the client (or a staff member on the client's behalf, recorded) approves or asks for
  changes with a note. Changes requested reopens the deliverable.
- A project closes when its status is a closed one; open tasks on it are listed first and must be completed or moved.
- Notifications (comment, approval requested, approved) come with the P3 email service.

## 7. Import from the old app (dry run first, with a check report)

| Old                                                       | New                                                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `projects` (90)                                           | `projects`, `legacy_id`; type mapped (client_quick → website_quick …); status by name                                                                        |
| `project_task_categories` (9)                             | `project_stages` (audience public → client_visible)                                                                                                          |
| `project_statuses` (5)                                    | `project_statuses`                                                                                                                                           |
| `project_tasks` (726)                                     | `deliverables`; public → client, private/internal → team; status mapped                                                                                      |
| `project_task_comments` (1,267)                           | `deliverable_comments` (author matched by email to profiles; client authors kept by name)                                                                    |
| `project_members` (513)                                   | `project_members` (staff by profile, contacts by contact)                                                                                                    |
| `project_templates` + tasks (8 / 34)                      | only the 2 active v2 defaults (+ their tasks); legacy templates are not carried over                                                                         |
| `planner_tasks.project_id` / `project_task_id`            | `tasks.project_id` / `deliverable_id` when the planner import runs                                                                                           |
| `project_task_time_logs` (1,708)                          | **not imported**: 93% are planner copies, already in Tasks & Time. The 117 manual-only logs become day logs on a "Project time (imported)" task per project. |
| Sheet config, threads, line items, digests, field history | not carried over (unused, see §2)                                                                                                                            |

## 8. Delivery steps (each ends with `npm run check`, `npm run db:test`, an e2e on dev, and screenshots)

1. **Data + security:** tables, views, functions, RLS, tests; `tasks.project_id` / `deliverable_id`.
2. **Screens:** list + board, New (from template), project page with deliverables, side panel, client preview;
   templates, stages, statuses; Project → Deliverable in the task form.
3. **Import dry run** with the check report, then the real import.
4. With P3 email: comment and approval notifications, the inbound email pipe (with Tickets).
5. P5: portal page with approvals.

## 9. Decisions (2026-12-06)

1. **Deliverables + Tasks link.** A project has stages and deliverables; work is done as Tasks & Time tasks linked to
   a deliverable. Time is logged once (no copies).
2. **Classic stage view first.** The data confirms it (88 of 90 projects); Sheet and Threads are not carried over.

3. **Types (2026-12-07):** Next.js (`website_quick`), Regular (`website_regular`), SEO (`seo`), Internal (`internal`).
   **2026-12-10:** "SEO" is retired for new projects: an approved order in SEO Projects is the SEO project. Existing SEO
   projects keep their type.
4. **Deliverable statuses:** the old four: Yet to start, In progress, Waiting, Completed.
5. **Approvals:** only on deliverables marked **needs approval** (in the templates: First draft, Final revision,
   Launch). Approving completes the deliverable; asking for changes (with a note) puts it back to In progress.
6. **Reports:** start with **Active projects: hours vs estimate**; the others later (P4).
7. **Midwest staff:** view only, in their markets.
8. **Reply to comments by email:** later, with Tickets and the P3 email service.
9. **Checklists:** dropped (not carried over).

## 10. What was built (2026-12-07)

| Part                                     | Where                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tables, RLS, approvals, task link, hours | `supabase/migrations/202612070008_projects_module.sql`; picker views `202612070009_projects_options.sql`; templates match stages by name per brand `202612070010_projects_template_brand.sql`                                                                                                                                                                                                          |
| Tests                                    | `supabase/tests/006_projects_rls.sql`: own / member / task / team / market / all, internal projects, Midwest view only, clients (own organization, client-visible only), approvals only through the functions, task link checks, hours                                                                                                                                                                 |
| Screens                                  | `src/modules/projects/`: **Projects** (list + status board, drag or "Move to…"), **New project** (type and template left, details right), **Project** (stage timeline, progress, next step, hours vs estimate; deliverables by stage with a side panel for details, approval, tasks, comments; Members; Activity; **Client view**), **Hours vs estimate** report, **Templates**, **Stages & statuses** |
| Tasks & Time                             | Task type **Project** shows Project → Deliverable on the task form (`task_categories.links_to`, `202612070011_tasks_type_links.sql`); New task from a deliverable is pre-filled; the task page links back to the project                                                                                                                                                                               |
| Shared UI                                | drag-and-drop board parts moved to `src/components/ui/board.tsx` (Tasks and Projects use them)                                                                                                                                                                                                                                                                                                         |

Not in this round: the import from the old app (dry run next), email notifications and reply-by-email (P3 email
service), the portal page (P5; the database rules for clients are already in place and tested).

**Import (2026-12-07):** all 90 projects with their deliverables and conversations, and every client and contact,
are in dev from the refreshed snapshot: [projects-import.md](../migration/projects-import.md).

Where P3 stands as a whole: [p3-stock-take.md](p3-stock-take.md).

## 11. Open questions

None for this round. Built: `supabase/migrations/202612070008_projects_module.sql`, tests
`supabase/tests/006_projects_rls.sql`, module `src/modules/projects/`.
