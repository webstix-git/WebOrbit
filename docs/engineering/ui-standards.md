# UI standards

Every screen in every module behaves the same way. These are the rules (agreed 2026-12-06) and the component that
implements each one. Use the components; do not hand-build a table, dropdown, toast or confirm. The module template
(`src/modules/_template/`) already follows all of them: start there.

| #   | Rule                                                                                      | Use                                                                                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The **New** button is always at the **top right** of a list page.                         | `PageHeader primaryAction={<LinkButton to="new">…</LinkButton>}` (`src/platform/layout/states.tsx`). Other buttons go in `actions`, to its left.                                                         |
| 2   | Every list is a **data table with search and filters**.                                   | `DataTable` (`src/components/ui/data-table.tsx`): columns, `filters`, `searchText`, `rowHref`, `defaultSort`. Search, filters and sort are in the URL.                                                   |
| 3   | A record opens in **view mode**. **Edit** switches it to a form with **Save / Cancel**.   | `RecordHeader` + `useEditable` + `ViewFields` (`src/platform/layout/detail-page.tsx`). Cancel with unsaved changes asks first.                                                                           |
| 4   | A **new main record is a page** (`…/new`), never a pop-up.                                | A `new` page in the manifest (with `permission: "<module>.create"`) using `RecordHeader mode="create"`. Small child items (a contact on a client, a catalog item, a day plan) use `Sheet`, a side panel. |
| 5   | Every dropdown is a **searchable dropdown**. No native `<select>`.                        | `Combobox` (`src/components/ui/combobox.tsx`): single or `multiple`, keyboard, `hint` line per option. `Select` was removed from the kit.                                                                |
| 6   | **Tabs, radios and toggles** look and work the same everywhere.                           | `Tabs` + `useTabParam` (tab in `?tab=`), `RadioGroup`, `Switch` for on/off. `Segmented` only as a compact 2–3 choice radio. No bare checkboxes for on/off.                                               |
| 7   | **Every delete asks for confirmation** (including removing a link or a child item).       | `const confirm = useConfirm(); if (await confirm({ title: "Delete X?", confirmLabel: "Delete X" }))` (`src/components/ui/confirm.tsx`).                                                                  |
| 8   | Messages show as a **toast at the top** that **hides after 6 seconds** (hover pauses it). | `const toast = useToast(); toast.success("Saved.") / toast.error(message)` (`src/components/ui/toast.tsx`). `ErrorNote` is only for a page that cannot load.                                             |

Wizards and pickers (SEO Projects estimate): `Stepper` for steps, `ChoiceCards` for big selectable cards (single or
`multiple`), `SummaryPanel` for a sticky totals box. All three follow the brand look ([brands.md](brands.md#brand-look-theme-layer)).

## Left nav

The left nav on Home lists the apps only. Opening an app switches the nav to **that app's own links** ("← All apps",
the app name, then its pages and Settings), built from the manifest's `pages[].nav` by `appNav()`
(`src/platform/modules/visible.ts`). Give every nav page a `nav.label` and a `nav.icon`; the index page's label is its
first link (e.g. "Tasks", "All clients"). Detail and New pages keep the index link highlighted.

## Page shapes

```
List   /admin/<module>             PageHeader (title · New ▸)  →  DataTable
New    /admin/<module>/new         RecordHeader mode="create" (Back · title · Cancel · Create)  →  form card
Detail /admin/<module>/:id         RecordHeader view (Back · title · badges · Delete · Edit)  →  Tabs (if more than one area)  →  ViewFields
                                   RecordHeader edit (Cancel · Save)  →  the same form as New
```

- Write the form once (`<Thing>Fields` + `<thing>Problem()` for validation) and use it on both the New page and the
  detail page's edit mode. See `src/modules/clients/pages/org-form.tsx`.
- Validation problems are shown as `toast.error(...)`; the database checks the same rules (golden rule 2).
- After a create, go to the new record's page. After a delete, go back to the list.
- Filters a link can preset (e.g. `/admin/domains?client=<id>`) are just `FilterDef` keys.
- Text: sentence case, short, no "successfully". Toasts name the thing: `Client "Acme" created.`

## People

Show a person with `PersonAvatar` (`src/platform/auth/avatars.tsx`): their profile picture, else initials. It needs
only the profile id and a name, works across companies (the `avatars` RPC returns only id + picture path) and batches
every avatar on a screen into one request. Use the plain `Avatar` only for things that are not people.

## Rich text and attachments

Where people write formatted text (e.g. SEO messages), use `RichTextEditor` and `FilePicker`/`FileList` from
`src/modules/seo_projects/components/messages/` (TipTap, loaded only on those pages). Clean the HTML with
`sanitize` (`lib/sanitize.ts`) before saving and before showing it (`ui-prose` class). Files go to a private bucket and download
through short-lived signed links.

## Optional long text

A long text field that is rarely filled (e.g. a task description) starts **collapsed**: a dashed "Add a description (optional)" button with a pencil opens the textarea. It opens by itself when it already has text.

## Errors and new versions

- Every module page sits inside an `ErrorBoundary` (`src/platform/layout/error-boundary.tsx`, added by the module
  routes; one more wraps the whole app). An error while showing a page gives "Something went wrong" with Reload and
  keeps the menu, never a blank window. Moving to another page clears it.
- Pages are separate files that change name on every deploy. If the app was open during a deploy and asks for a file
  that is gone, it reloads itself once to get the new version (at most once a minute); if that doesn't help it shows
  "A new version is available" with Reload. Nothing to do in a module for this.
