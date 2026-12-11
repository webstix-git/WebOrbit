# Login, roles and permissions

## Who is who

Every login is one Supabase Auth user with one `profiles` row:

| Field          | Values                                                       | Set by                            |
| -------------- | ------------------------------------------------------------ | --------------------------------- |
| `kind`         | `staff` or `client`                                          | Admin (invite), never by the user |
| `brand_id`     | `webstix` or `midwest`: the site they belong to              | Admin                             |
| `status`       | `invited` → `active` (first sign-in) → `deactivated`         | Automatic / Admin                 |
| `display_name` | Shown to customers instead of the staff email                | User or Admin                     |
| `manager_id`   | Deprecated (2026-12-07): **teams** decide team scope         | –                                 |
| markets        | `profile_markets` (Midwest staff)                            | Admin                             |
| roles          | `user_roles` → `roles` (per brand, area `admin` or `portal`) | Admin                             |

The `app.protect_profile()` trigger stops anyone without `admin.manage_users` changing kind, brand, status,
manager, organization or email, even on their own row.

## Sign-in flow

1. One login page per site (`/login`): email + password. Accounts are created only by invitation
   (Admin → Users → Invite → `invite-user` Edge Function); the person chooses a password at `/set-password`.
2. After sign-in the app calls `whoami()` once: profile, roles, permissions (with scope), markets, and the
   modules switched on for their site.
3. `/` decides where to go (`resolveLanding` in `src/platform/auth/landing.ts`):

| Situation                         | Result                                                                  |
| --------------------------------- | ----------------------------------------------------------------------- |
| Not signed in                     | `/login`                                                                |
| Account belongs to the other site | Refused ("sign in on the other site"); a Super Admin may use both sites |
| Deactivated / not yet active      | Refused with the reason                                                 |
| Staff, MFA required and not done  | `/mfa` (enrol authenticator, then verify each sign-in)                  |
| Staff                             | `/admin`                                                                |
| Client                            | `/portal`                                                               |

4. A client opening `/admin` is sent to `/portal`. Staff may open `/portal` to preview the customer area
   (yellow banner). Data is still filtered by their own permissions. To see exactly what one customer sees, use View as.
5. **View as** (Super Admin only): Admin → Users → a person → **View as** signs in as that person (staff of either
   brand, or a customer, who lands in `/portal`) to see the app exactly as they do, with an amber banner and **Exit**.
   The `view-as` Edge Function checks the caller is a Super Admin and the person is active and not a Super Admin,
   returns a one-time sign-in token (no email, no password change), and writes `view_as_log` (also in Audit log).
   Anything changed while viewing is saved as that person. Not available for staff while staff two-step sign-in is
   required.
   - Same brand: this tab switches; Exit restores the Super Admin's session.
   - Other brand, and that site's address is set (`VITE_SITE_URL_WEBSTIX` / `VITE_SITE_URL_MIDWEST`): their site opens
     in a new tab at `/view-as#…` (token in the fragment, used once, then cleared), with their branding. The Super
     Admin's own tab is untouched; Exit signs that tab out and goes back.
   - Other brand, address not set: viewed on this site.
6. Forgot password: `/forgot-password` emails a link to `/reset-password`.

## Permissions

- Key: `<module>.<action>`, declared in the module manifest and registered by its migration.
- Granted to roles in `role_permissions` with a **scope**: `own`, `team`, `market` or `all`.
- **Super Admin** (`super_admin` role, Webstix) has every permission on every module that is switched on.
- **MFA**: when the `admin.require_staff_mfa` setting is on, staff without an `aal2` session have no permissions
  at all (enforced in `app.has_perm`).
- **Modules switched off** for a site give no permissions on that site, even to Super Admin.
- Webstix staff work on Midwest data from crm.webstix.com: module switches follow the person's own site.

In the UI use `can(me, "module.action")`, `usePermission()` or `<Can perm="…">`. These only hide things;
the database enforces the same rules.

## System roles (seeded)

| Brand   | Area   | Role                      | Default permissions      |
| ------- | ------ | ------------------------- | ------------------------ |
| Webstix | admin  | Super Admin               | everything               |
| Webstix | admin  | Employee                  | home                     |
| Webstix | admin  | Manager                   | home, Admin → view users |
| Midwest | admin  | Midwest staff             | home (scope: market)     |
| Midwest | admin  | Midwest manager           | home                     |
| both    | portal | Client admin, Client user | home                     |

Modules add their own default grants in their migrations. Admins add custom roles in Admin → Roles.

## Teams

Admin → Teams (`teams`, `team_members`; permission `admin.manage_teams`). A team has **leads** and **members**; a
person can be in several teams. A lead with `team` scope (the Manager role) sees and manages the members' work:
`app.is_my_team(p)` is true for themselves and for members of an active team they lead (`my_team()` returns the ids).
Leads without the Manager role are offered it when the team is saved.
