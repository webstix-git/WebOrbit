# Engineering handbook

These documents are the rules. Any agent or developer working on WebOrbit follows them, so the code
stays the same shape no matter who writes it. When a rule needs to change, change the document in the
same pull request, and add a decision record if it is a big one.

| Document                                                               | Read it when                                                                                             |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [conventions.md](conventions.md)                                       | Always: code style, folders, naming, commits                                                             |
| [modules.md](modules.md)                                               | Adding or changing a feature (every feature is a module)                                                 |
| [ui-standards.md](ui-standards.md)                                     | The 8 screen rules (lists, new pages, view/edit, dropdowns, confirm, toasts) and the components for each |
| [database.md](database.md)                                             | Writing a migration, a policy or a test                                                                  |
| [auth-and-roles.md](auth-and-roles.md)                                 | Anything about login, redirects, roles, permissions                                                      |
| [brands.md](brands.md)                                                 | Anything shown to users that differs between WebStix and Midwest                                         |
| [deploy.md](deploy.md)                                                 | Environments, Supabase, Vercel, first Super Admin                                                        |
| [p0-foundation.md](p0-foundation.md)                                   | What P0 delivered and what is still open                                                                 |
| [../migration/lovable-inventory.md](../migration/lovable-inventory.md) | What the old Lovable app holds (counts only), security findings, draft mapping                           |
| [../migration/p1-data-model.md](../migration/p1-data-model.md)         | P1 model: clients, contacts, services, domains (built on dev)                                            |
| [../migration/p1-status.md](../migration/p1-status.md)                 | P1 status: what is built, how it was checked, what is next                                               |
| [../product/tasks-scope.md](../product/tasks-scope.md)                 | Tasks & Time (P2) scope: data, screens, rules, import, open questions (draft for approval)               |
| [decisions/](decisions/)                                               | Why the big choices were made                                                                            |

Product rules agreed with the business (billing terms etc.): [../product/](../product/).
