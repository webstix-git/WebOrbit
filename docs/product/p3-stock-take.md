# P3 (Operational): stock-take, 2026-12-07

P3 in the architecture (v1.4): **Projects, Tickets (incl. inbound email), SEO, Questionnaires + reminders, branded email
templates**, for WebStix and Midwest staff. Row counts are from the old app (see
[lovable-inventory.md](../migration/lovable-inventory.md)).

## Where each part stands

| Part                                  | Old app                                                 | Status                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Projects**                          | 12 tables, 2,662 rows (41 projects, 298 project tasks)  | **Built** ([projects-scope.md](projects-scope.md)). All projects imported 2026-12-07 ([projects-import.md](../migration/projects-import.md)). Left: email notifications, reply-by-email, the customer portal page (P5).            |
| **Task type → module link**           | –                                                       | **Built.** Task type "Project" opens Project → Deliverable on the task form. "Ticket" and "SEO" are in the list and marked, and link once those modules exist.                                                                     |
| **Tickets** (with inbound email)      | Mostly in `email_routing_map` (1,710 rows) and Projects | **Not started.** Needs the email service first (inbound pipe, replies).                                                                                                                                                            |
| **SEO Projects** (MWF Estimator)      | Separate Lovable app (estimates, proposals, orders)     | **Built 2026-12-10** ([seo-projects-scope.md](seo-projects-scope.md)). Messages (private/public, clients in the portal) added 2026-12-11. Left: import from the old Estimator, the 11 proposal artwork pages, email notifications. |
| **SEO Reports** (reports, rankings)   | 20 tables, 8,979 rows (130 reports, 1,830 rankings)     | **Not started.** A separate app, next.                                                                                                                                                                                             |
| **Questionnaires** (+ reminders)      | 10 tables, 679 rows (8 templates, 24 assignments)       | **Not started.** Uses file uploads (198 rows) and reminders (email).                                                                                                                                                               |
| **Checklists**                        | 9 tables, 359 rows (4 checklists)                       | **Dropped for Projects** (decision 2026-12-06). Decide whether anything else needs them; otherwise archive the data.                                                                                                               |
| **Branded email service** + templates | –                                                       | **Not started.** Resend or Postmark, templates per brand, sent by an Edge Function; email and job lists in Admin. Blocks the items below.                                                                                          |
| **Files / attachments**               | `file_uploads` (198 rows)                               | **Not started.** Storage buckets with RLS; needed by Questionnaires, deliverable comments and Tickets.                                                                                                                             |
| **Events between modules**            | –                                                       | **Not started.** Modules react to each other's changes (e.g. a ticket creates a task).                                                                                                                                             |

## Waiting on the email service

Renewal reminders (queued since P1), late-work emails (Tasks), project comment and approval notifications, SEO message
notifications (outbox `seo_notifications` is filled already), reply-by-email,
questionnaire reminders, Tickets' inbound email.

## Suggested order (to confirm)

1. **Branded email service** + Admin email/job lists: unblocks five waiting features at once.
2. **Projects import** (dry run, check report, then the real run).
3. **Tickets** with inbound email; the "Ticket" task type then links a task to a ticket.
4. **SEO**; the "SEO" task type then links a task to the SEO work.
5. **Questionnaires** + reminders, with files.

## Started 2026-12-09

- **Super Admin on both sites + View as anyone** (done): a Super Admin can sign in on the WebStix and the Midwest site;
  View as works for staff of either brand and for customers, opening the person's own site when its address is set.
  See [auth-and-roles.md](../engineering/auth-and-roles.md).

- **SEO Projects** (built 2026-12-10): the MWF Estimator rebuilt for both brands, plus the MWF kit look on every
  Midwest screen. See [seo-projects-scope.md](seo-projects-scope.md).

## Needed from Ram

1. **Midwest dev site on Vercel**: a second Vercel project from this repo (e.g. `weborbit-midwest`) with
   `VITE_BRAND=midwest`, the same Supabase URL and anon key, plus `VITE_SITE_URL_WEBSTIX` and
   `VITE_SITE_URL_MIDWEST` on both projects. Or a Vercel access token (saved as a network secret, never in chat) so
   the agent can set it up.
2. **Email provider account** (Postmark recommended, Resend also fine): an account, the server API token (saved as a
   network secret), and the DNS records it shows added for `webstix.com` and `midwestportal.com` (DKIM +
   Return-Path) by whoever manages DNS.
3. **Sender names and addresses** per brand (e.g. "WebStix <notifications@…>", "Midwest Family Support <…>").
4. **Confirm the order** above.
