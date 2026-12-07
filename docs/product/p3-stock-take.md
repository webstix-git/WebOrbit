# P3 (Operational): stock-take, 2026-12-07

P3 in the architecture (v1.4): **Projects, Tickets (incl. inbound email), SEO, Questionnaires + reminders, branded email
templates**, for WebStix and Midwest staff. Row counts are from the old app (see
[lovable-inventory.md](../migration/lovable-inventory.md)).

## Where each part stands

| Part                                  | Old app                                                 | Status                                                                                                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Projects**                          | 12 tables, 2,662 rows (41 projects, 298 project tasks)  | **Built** ([projects-scope.md](projects-scope.md)). Active projects imported 2026-12-07 ([projects-import.md](../migration/projects-import.md)). Left: the old projects, email notifications, reply-by-email, the customer portal page (P5). |
| **Task type → module link**           | –                                                       | **Built.** Task type "Project" opens Project → Deliverable on the task form. "Ticket" and "SEO" are in the list and marked, and link once those modules exist.                                                                               |
| **Tickets** (with inbound email)      | Mostly in `email_routing_map` (1,710 rows) and Projects | **Not started.** Needs the email service first (inbound pipe, replies).                                                                                                                                                                      |
| **SEO** (reports, rankings, keywords) | 20 tables, 8,979 rows (130 reports, 1,830 rankings)     | **Not started.** The largest P3 module.                                                                                                                                                                                                      |
| **Questionnaires** (+ reminders)      | 10 tables, 679 rows (8 templates, 24 assignments)       | **Not started.** Uses file uploads (198 rows) and reminders (email).                                                                                                                                                                         |
| **Checklists**                        | 9 tables, 359 rows (4 checklists)                       | **Dropped for Projects** (decision 2026-12-06). Decide whether anything else needs them; otherwise archive the data.                                                                                                                         |
| **Branded email service** + templates | –                                                       | **Not started.** Resend or Postmark, templates per brand, sent by an Edge Function; email and job lists in Admin. Blocks the items below.                                                                                                    |
| **Files / attachments**               | `file_uploads` (198 rows)                               | **Not started.** Storage buckets with RLS; needed by Questionnaires, deliverable comments and Tickets.                                                                                                                                       |
| **Events between modules**            | –                                                       | **Not started.** Modules react to each other's changes (e.g. a ticket creates a task).                                                                                                                                                       |

## Waiting on the email service

Renewal reminders (queued since P1), late-work emails (Tasks), project comment and approval notifications, reply-by-email,
questionnaire reminders, Tickets' inbound email.

## Suggested order (to confirm)

1. **Branded email service** + Admin email/job lists: unblocks five waiting features at once.
2. **Projects import** (dry run, check report, then the real run).
3. **Tickets** with inbound email; the "Ticket" task type then links a task to a ticket.
4. **SEO**; the "SEO" task type then links a task to the SEO work.
5. **Questionnaires** + reminders, with files.
