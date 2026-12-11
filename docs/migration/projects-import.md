# Projects, clients and Day Planner import (old app → WebOrbit)

Scripts: [`scripts/import-projects.mjs`](../../scripts/import-projects.mjs),
[`scripts/import-clients.mjs`](../../scripts/import-clients.mjs) (every organization and its contacts),
[`scripts/import-domains.mjs`](../../scripts/import-domains.mjs) (domains, domain contacts, service catalog, client
services), [`scripts/import-staff.mjs`](../../scripts/import-staff.mjs) (staff logins, roles, markets),
[`scripts/import-tasks.mjs`](../../scripts/import-tasks.mjs) (Day Planner → Tasks & Time); shared rules in
[`scripts/lib/import-common.mjs`](../../scripts/lib/import-common.mjs). Source: a snapshot of the old app
(`portal-webstix-dev-new`, refreshed by the team 2026-12-07), read with SELECTs only. Target: the WebOrbit project in
`supabase/project-ref`.

```bash
node scripts/import-projects.mjs --source <snapshot ref>            # dry run, active projects (rolls back)
node scripts/import-projects.mjs --source <snapshot ref> --apply    # import active projects
node scripts/import-projects.mjs --source <snapshot ref> --all --apply   # every project
node scripts/import-clients.mjs --source <snapshot ref> [--apply]        # every client and contact
node scripts/import-domains.mjs --source <snapshot ref> [--apply]        # domains and services (after clients)
node scripts/import-staff.mjs --source <snapshot ref> [--apply]          # staff not in WebOrbit yet
node scripts/import-avatars.mjs --source <snapshot ref> [--apply]        # profile pictures (after staff/clients)
node scripts/import-tasks.mjs --source <snapshot ref> [--apply]          # Day Planner (after projects)
node scripts/import-passwords.mjs --source <snapshot ref> [--apply]      # old passwords for imported logins
```

Order at switch-over: clients → domains → staff → projects (`--all`) → tasks → passwords (last, so passwords
changed in the old app until then come across). Every script can be re-run: it adds only
what is new and, for projects, links rows to people imported since.

Needs `SUPABASE_ACCESS_TOKEN`. One transaction per run (tasks: one per batch of 400, the API's size limit); prints counts and a check report (no names, no emails).

## What it brings

| Old                                  | New                                                                                                                    |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `projects` (active = open status)    | `projects` (same id, `legacy_id`); type mapped; status and brand by name; internal projects have no client             |
| `project_tasks`                      | `deliverables` (same id); status mapped (On hold → Waiting); stage by name; public → client-visible, others team only  |
| `project_task_comments`              | `deliverable_comments` (same id); HTML → plain text with links kept; email replies marked; attachments listed as links |
| `project_members`, owners            | `project_members`: staff already in WebOrbit, and client contacts                                                      |
| `organizations`, `contacts` (needed) | `organizations`, `contacts` (same ids) by the P1 brand/market rule; the full P1 import takes over later                |

Rules:

- **Old ids are kept**, so a re-run skips what is there, and `--all` adds the rest later.
- People not in WebOrbit yet (Midwest staff, clients, former staff): comments keep the author's **name**
  (`legacy_author`, never built from an email), assignees and members are left out. **Each re-run puts the real
  person back** once they exist in WebOrbit (same old id).
- Internal projects that had a client lose the client link (WebOrbit: internal = no client). Client projects with no
  client go under the **Unassigned** client.
- Completion dates and the activity timeline keep the old dates.
- Not carried: time logs (Tasks & Time holds the time), field history, checklists, Sheet/Threads data. Attachments
  stay in the old storage and are listed in the comment until files arrive (P3).

## Runs

| Date       | Run                  | Result                                                                                                                                                                          |
| ---------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-07 | active projects, dev | 51 projects, 364 deliverables (206 with a stage), 710 comments (70 attachments listed), 211 members, 40 clients (3 need review, + Unassigned), 37 contacts. Re-run: no changes. |
| 2026-12-07 | `--all`, dev         | + 39 old projects (31 completed, 8 with no status → Yet to start): 90 projects, 726 deliverables (291 with a stage), 1,267 comments (163 attachments listed), 321 members.      |
| 2026-12-07 | clients, dev         | All 484 organizations (430 Webstix incl. 4 partners and Unassigned, 55 Midwest; 19 need review) and 354 contacts (9 duplicates merged). Re-run of both: no changes.             |

| 2026-12-07 | clients re-run, dev | + 2 contacts for people who are contacts at a second client (old `contact_organizations`); phone and job title kept from 2 merged duplicates: 356 contacts. Organization fields checked against the old app: all equal. |
| 2026-12-07 | domains, dev | 538 domains (84 under Unassigned, 23 given their contacts' client, 4 names cleaned, 4 `www.` duplicates merged), 305 domain contacts, catalog 6 categories / 9 services (3 duplicate names merged), 201 client services. 81 vendor-tool "domains" left for the Vault app. |
| 2026-12-07 | staff, dev | 78 staff logins (62 Midwest staff, 5 Midwest managers, 7 Midwest + 3 Webstix deactivated, 1 Webstix employee), 97 market links; old ids kept, no passwords, no e-mails sent. |
| 2026-12-07 | projects re-run, dev | People linked back: all 497 deliverable assignees, 509 members (106 owners), 40 sales reps; only the 119 client-written comments still show a name. |
| 2026-12-07 | passwords, dev | 91 logins now take their old-app password; 5 that had already signed in to WebOrbit kept theirs; 10 deactivated skipped. Re-run: no changes. |
| 2026-12-07 | Day Planner, dev | 12,643 tasks (2,498 internal, 3,041 on a project, 4,156 under Unassigned), 12,644 assignees, 16,455 day logs (17,196 logs + 15,077 day plans merged per task, person and day), 6,196 timer entries, 92,637 history events, 486 late-work sessions. Hours old vs new: logged 14,106 / 14,105 (rounding), billable 11,708 / 11,708, overrun 3,158 / 3,158. Re-run: no changes. |

Check report of the first projects run: 125 staff memberships, 6 owners and 47 assignees wait for their people
(mostly Midwest staff and 3 former Webstix staff); 229 comments are shown by author name for now (Midwest staff,
clients); 6 internal projects lost a client link; 2 client projects went under Unassigned; 1 project had no type
(imported as Regular).

Domains rules: client = the domain's own, else the one client of its contacts, else **Unassigned**; names cleaned like
the Domains screen (scheme, `www.`, path); domain contacts kept as is even when the contact is at another client (73,
mostly the Unassigned domains: a clue to who owns them). Services with the same name are one service (the billing
cycle is per client service). Old billing types: annually → annual, along with hosting → with hosting.

Staff rules (inventory §3): sales_rep, digital_team, guest → `midwest_staff` with their markets; management →
`midwest_manager`; user, admin → `employee`. Inactive and deleted people are deactivated and blocked from signing in.
A login that already exists in WebOrbit under another id (same e-mail) is matched by e-mail.

Passwords (`import-passwords.mjs`): people keep the password they use in the old app; nobody has to reset. Supabase
stores passwords only as bcrypt hashes and both apps use Supabase Auth, so the old hash is copied into the WebOrbit
login (same id, else same e-mail). A login that has already signed in to WebOrbit keeps its WebOrbit password;
deactivated logins are skipped. Hashes are never printed. Checked on dev: a login with a copied hash signs in.

Linked to organizations in the old app but not imported (their modules come later): `estimates` 123 (Sales),
`chat_conversations` 41 (chat), `emergency_clients` 8 / `emergency_incidents` 5, `customers` 7 (archive).

Day Planner rules ([tasks-scope.md §7](../product/tasks-scope.md)):

- Same ids; code `WO-<old number>`, old code kept in `legacy_code`; new tasks continue after the highest old number.
- **Work for:** a task on a project takes the project's client (internal project → internal task); else a task with a
  domain is a client task for the domain's client; else an internal category (HR, Training, Admin, Internal Projects,
  Business Development, Billing, General Meeting) makes it internal under that internal project; AI Projects and
  Project Management (removed from the internal projects list in WebOrbit) go under **Internal Projects**; client work
  with no client at all (3,940, mostly SEO, Maintenance and Website Care) goes under **Unassigned**
  to sort out. A domain on another client than the project is dropped (7); extra domains are listed in the
  description (71).
- Task type = old category (typo "Business Devlopment" fixed; "Videos" added); the old task type is kept as Activity
  (old) ("Technical" and "Newsletter" added).
- Approved hours → billable (shown as "Set in the old planner"); day logs summed per person and day; day plans become
  the planned minutes of the person who planned them; timer sessions are kept as history (their time is already in
  the logs); the history keeps its old dates (approved hours changes → billable changes).
- Recurring tasks: only the first task of a series carries the rule, and only for the 24 series still in use (open
  task or used in the last 14 days), with the next date moved to today or later so the nightly job does not back-fill.
  73 stopped series and 11 with a custom interval do not repeat.
- Not carried: the 16 time adjustments (already in the logs; listed in the history), testing rounds (history only),
  `visibility`, `add_to_my_work`, chat links.

Not yet: client portal logins (74 old client users; contacts are not linked to logins yet) and the `legacy` archive
schema.

## Profile pictures (2026-12-11)

`import-avatars.mjs` copies each person's picture from the old portal: the snapshot's `profiles.avatar_url` points at
the old app's public `avatars` bucket; the file is downloaded (plain GET, read-only), checked (image, at most 2 MB) and
stored in WebOrbit's public `avatars` bucket as `<profile id>/<hash>.<ext>` (`profiles.avatar_path`). Matched by id,
else email; people who already have a picture are skipped (`--force` replaces). Dev, 2026-12-11: 63 old pictures,
62 copied, 1 person not in WebOrbit. People change their own picture in My profile.
