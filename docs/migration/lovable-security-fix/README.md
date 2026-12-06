# Fix plan: data exposure in the Lovable app

Status: **ready to run** (steps 1-2 tested; step 3 is manual follow-up). Owner: whoever maintains the Lovable app.
Found during the P1 data discovery ([../lovable-inventory.md](../lovable-inventory.md) §1). WebOrbit itself is not
affected: its policies are tested in `supabase/tests/`.

## What is wrong

The Lovable app has "token links" that work without logging in (domain portal, SEO reports, estimates, proposals,
questionnaires, DNS wizard, invites). Their database policies check that a record **has** a token, never that the
visitor **sent** it. Anyone with the site's public anon key, which every browser downloads, can therefore read or
change these records directly:

| Exposed to anyone (counts from the 2026-07-24 snapshot)                       |                          Rows |
| ----------------------------------------------------------------------------- | ----------------------------: |
| Stored client logins with plain-text passwords (`logins`)                     | 1,277 (1,256 with a password) |
| Website form leads with personal data (`form_submissions`)                    |                        12,648 |
| All contacts (`contacts`: policy is just "not logged in")                     |                           303 |
| Domains (with every token), organizations, client services                    |                 519 / 65 / 59 |
| SEO reports with sections, items, rankings                                    |      130 reports, ~4,400 rows |
| Estimates, prospects, proposals, questionnaire answers, uploaded-file records |        74 / 25 / 7 / 45 / 198 |
| Invited profiles (invite tokens)                                              |                  open invites |

**Anyone can also change data:** approve or reject any estimate, edit any DNS-wizard submission, edit open invite
profiles, change questionnaire answers, and add or delete questionnaire files. In addition, **all 122 privileged
(`security definer`) functions can be called without logging in**, and about 30 of them never check the caller.
Examples: staff lists with emails, `create_project_from_template` and leave-notification recipients.

Because every token was readable, **every token must be treated as leaked** (step 3).

## Step 1: lock-down (today, SQL only, no app change)

Run [`01-lockdown.sql`](01-lockdown.sql) in the SQL editor of the **live** Lovable project.

- Removes the anonymous policies on stored logins, website leads, contacts and the DNS-wizard update.
- Takes 11 staff-only functions away from anonymous visitors. Signed-in users keep them.
- Side effect until step 2: token links no longer show stored logins, website leads or the questionnaire contact block.
  Everything for logged-in users works as before.

## Step 2: make token links check the token (with a small app change)

1. Ask Lovable to make this change, and deploy it **first**:

   > On every page opened by a token link (domain portal, SEO report, estimate, proposal, questionnaire, DNS wizard,
   > invite), create the Supabase client with the token from the URL as a request header:
   > `createClient(url, anonKey, { global: { headers: { "x-access-token": token } } })`.
   > Keep the existing `.eq(...token...)` filters. Do not change pages that need a login.

2. Then run [`02-token-check.sql`](02-token-check.sql). Every anonymous policy now compares the record's token with the
   `x-access-token` header (`public.request_token()`). A link opens only its own records, and stored logins stay
   closed to token links (clients see them after logging in).
3. Click through one link of each kind. If a page shows nothing, it is not sending the header yet.

Try both steps on a copy first if you can (a Supabase branch or the snapshot project). `03-test-on-a-copy.sql` proves
the policies themselves: it passed on 2026-12-06.

## Step 3: follow-up (manual)

1. **New tokens.** Regenerate every token, because all of them were readable: `domains.portal_access_token`,
   `estimates`, `proposals`, `seo_reports`, `questionnaire_assignments`, `questionnaire_links`,
   `dns_wizard_submissions` `access_token` columns, and open `profiles.invite_token`. Links already sent to clients
   then stop working, so re-send the ones still in use.
2. **Change the client passwords** stored in `logins`, most important first (hosting, DNS, registrar, payment).
3. **Function audit.** Go through the ~75 remaining anonymous-callable `security definer` functions. Revoke what
   only staff use, and make anonymous ones take and check a token. Look first at `get_seo_report_portal` (takes
   only an ID prefix), `get_domain_public_planner_tasks` (domain ID only), the `emergency_*` and `get_dns_wizard_*`
   functions.
4. **Storage.** Anyone can list `questionnaire-uploads`, `seo-report-uploads`, `estimator-uploads`,
   `proposal-uploads`, `chat-uploads`, `feedback-uploads` and `mini-audit-uploads`, and anyone can **delete** any
   questionnaire upload. Tie those policies to the token or the owner.
5. **Narrow writes.** The estimate-approval and invite policies still let a visitor holding the right token change
   other columns of that one row. Move them into functions that only set status and signature, or only the allowed
   profile fields.
6. **Plain-text passwords** remain until the WebOrbit Vault app replaces `logins` with encrypted storage.

## Who does what

| Step | Who                                                   | Needs                                      |
| ---- | ----------------------------------------------------- | ------------------------------------------ |
| 1    | Lovable app owner                                     | SQL editor on the live project (5 minutes) |
| 2    | Lovable app owner + Lovable                           | the prompt above, then the SQL             |
| 3    | Lovable app owner, account managers for the passwords | a few days                                 |

WebOrbit's access to the old app is read-only (snapshot only), so these steps are run by the app owner. On request
I can test them on a copy first.
