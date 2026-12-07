# Projects and clients import (old app → WebOrbit)

Scripts: [`scripts/import-projects.mjs`](../../scripts/import-projects.mjs),
[`scripts/import-clients.mjs`](../../scripts/import-clients.mjs) (every organization and its contacts); shared rules in
[`scripts/lib/import-common.mjs`](../../scripts/lib/import-common.mjs). Source: a snapshot of the old app
(`portal-webstix-dev-new`, refreshed by the team 2026-12-07), read with SELECTs only. Target: the WebOrbit project in
`supabase/project-ref`.

```bash
node scripts/import-projects.mjs --source <snapshot ref>            # dry run, active projects (rolls back)
node scripts/import-projects.mjs --source <snapshot ref> --apply    # import active projects
node scripts/import-projects.mjs --source <snapshot ref> --all --apply   # every project
node scripts/import-clients.mjs --source <snapshot ref> [--apply]        # every client and contact
```

Needs `SUPABASE_ACCESS_TOKEN`. One transaction per run; prints counts and a check report (no names, no emails).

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
| 2026-12-07 | clients, dev         | All 484 organizations (430 WebStix incl. 4 partners and Unassigned, 55 Midwest; 19 need review) and 354 contacts (9 duplicates merged). Re-run of both: no changes.             |

Check report of the first run: 125 staff memberships, 6 owners and 47 assignees wait for their people (mostly Midwest
staff and 3 former WebStix staff); 229 comments are shown by author name for now (Midwest staff, clients); 6 internal
projects lost a client link; 2 client projects went under Unassigned; 1 project had no type (imported as Regular).

Not yet: domains, services, client portal logins (contacts are not linked to logins yet), and the remaining staff
(Midwest and former WebStix staff). After the staff import, re-run `import-projects.mjs --all --apply` to put
authors, assignees and members back.
