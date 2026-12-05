# ISS-21 — Implement "Refined dark" design (mockup 1)

Reference: `docs/mockups/iss-21/1-refined-dark.html`

## Goal

Make the web app feel more modern by adopting mockup 1: a darker, denser, quieter dark theme with status icons, issues grouped by status, compact chrome, and visible keyboard hints. This is a **visual refresh**. Behaviour, routes, API, CLI, and keyboard shortcuts stay the same.

## Decisions

- **Dark only.** Keep `color-scheme: dark`. No light theme or theme switcher.
- **No new dependencies.** Use the system font stack, with `Inter` first so it's used where it's installed. Don't bundle a web font.
- **Keep native controls and semantics.** The issue list stays a `<table>` with `tr[data-issue-id]` rows, sort buttons in `<thead>`, a native `<select>` for inline status, and the existing ARIA labels. Keyboard navigation, scroll restore, and tests depend on these.
- **Don't add the mockup's placeholder features.** The mockup's "Status: not archived" chip and "+ Filter" button are not real features. The filter bar keeps today's controls: search, status select, and removable label chips, restyled as chips.
- **Status colours are derived, not hard-coded by name.** Statuses can be customised per project, so a status's icon comes from its position in the workflow and its `isComplete` flag (see Phase 3).
- **Hierarchy wins over status sections** (current behaviour). Status group headers group root issues, and their Sub-Tasks stay beneath them even when the Sub-Tasks have a different status, as in the mockup.

## Out of scope

- New filtering, sorting, or view features.
- A split view or detail panel, and layout changes to the issue detail page beyond restyling.
- Light mode.

## Phase 1 — Design tokens and base elements

Files: `web/src/style.css`, `web/index.html`, `web/src/shortcutHelp.css`

1. Replace the `:root` tokens with the mockup palette. Keep the existing token names so all CSS picks the new values up automatically:
   - `--background:#0b0d12`, `--surface:#101319`, `--surface-subtle:#0e1016`, `--surface-hover:#1a1f2a`
   - `--border:#1f2430`, `--input-border:#2a3140`
   - `--text:#e8eaf0`, `--muted:#8a93a6`, plus a new `--faint:#5d6578`
   - `--accent:#7c8cff`, `--accent-subtle:#7c8cff1f`, `--primary:#7c8cff` (dark text on primary buttons)
   - status hues: `--green:#4cc38a`, `--amber:#f0b45a`, `--red:#f2777a`, `--violet:#b48cff`, `--blue:#5fa8ff`; update `--success`/`--danger` to match
2. Base font size 13px. Tighten buttons (`padding:5px 10px`, radius 7px), inputs, headings, `.count`, and `.card`.
3. Add a global `kbd` style (taken from the mockup) and use it in shortcut help.
4. Update `<meta name="theme-color">` in `web/index.html` to `#0b0d12`.

Check: every screen should be usable and on-palette after this phase alone.

## Phase 2 — App shell

Files: `web/src/App.tsx`, possibly a new `web/src/AppSidebar.tsx`, and `style.css`

1. **Remove the 72px top header.** The brand ("i" mark + "issues") and the user avatar move to the top of the sidebar. The username and the **Log out** button go in the sidebar footer.
2. **Sidebar:**
   - Add a "Jump to… `P`" button that opens the existing `ProjectPicker`. The P shortcut rules stay as they are.
   - Add a "Projects" section heading with a `+` button.
   - Project rows: 16px icon, title, and key aligned right; the selected row uses `--surface-hover`.
   - Views are indented, and the selected view uses `--accent-subtle`.
   - The `? Keyboard shortcuts` trigger moves into the sidebar footer, replacing the fixed bottom-right button. Update `ShortcutHelp` to accept a placement or render the trigger from there.
3. **46px top bar in the main area:**
   - On the left, a breadcrumb `Project / View title` (or `Project / All issues`). Its last part is the page `h1`, styled at 13px.
   - Next to it, the Table/Board segmented control (`.layout-toggle`, restyled).
   - On the right: Edit view, Duplicate view, Settings, and **New issue** with a `<kbd>N</kbd>` hint (`aria-hidden`; the accessible name is "New issue"). Keep the `.heading-actions` class.
   - The saved-view filter summary becomes one muted line under the bar.
4. **Main content runs edge to edge.** Remove the `.main-content` padding and the max-width card framing. The table fills the width, bordered only by row lines.
5. **Mobile (≤720px):** the sidebar becomes a top block with the brand and user row, then the horizontal project scroller (today's behaviour). The top bar's actions wrap.

## Phase 3 — Issue table

Files: extract `web/src/IssueTable.tsx` from `App.tsx`; add `web/src/issueVisuals.tsx` and `web/src/issueTable.css`; small changes to `projectIcons.ts`

1. **Shared visual components** in `issueVisuals.tsx`, reused by the table, board, and sub-task list:
   - `StatusIcon({ status, statuses })` is the 14px ring from the mockup, derived as follows:
     - A complete status gets a filled green check. If it comes after the first complete status (e.g. `archived`), it's a muted check instead.
     - Incomplete statuses fill in proportion to their position among the incomplete statuses. The first is a dashed gray ring, then the hue moves from gray to violet to blue to amber as the fill grows.
     - Rendered as an SVG with `aria-hidden`; the status name stays in the select or a title.
   - `Avatar({ name })` shows an initial on a stable hashed colour. An empty name shows a dashed circle with "Unassigned" (tests click this text).
   - `LabelChip` is an outline pill with a hashed colour dot. It's still a `button.label` with the current `aria-label`/`aria-pressed` filter behaviour.
   - Generalise `projectColor` into `stableColor(text, palette)` in `projectIcons.ts` and use the mockup's hue palette.
2. **Columns:** Priority, Key, Type, Title (+ Blocked badge, attachment count, labels aligned right), Assignee, Status, Actions.
   - Labels move into the title cell, so the Labels column header goes away.
   - Priority, Key, and Type are narrow and muted, with tabular numbers.
   - Status is a `StatusIcon` plus a borderless native `<select>`. Keep `aria-label="Status of KEY"` and the inline change behaviour, and drop the `.status-pill` look.
   - The Actions column (Add sub-tasks) is muted, and full-contrast on row hover or selection.
3. **Header:** a slim 32px `<thead>` with the sort buttons, muted 11px text, and a sticky position. The active sort column shows its arrow; inactive columns hide the `↕` until hover.
4. **Status sections (optional, on by default):**
   - When on and the table is sorted by Status, render one `<tbody>` per status group, starting with a header row `<tr class="status-group"><th scope="rowgroup" colspan=…>` that holds `StatusIcon`, the status title, and the number of root issues in that group on this page. This applies even when a single status is filtered (one group).
   - Otherwise, render a single flat `<tbody>`.
   - **Toggle:** a "Group by status" chip in the filter bar (`button` with `aria-pressed`). Store it in `localStorage` (`issues.groupByStatus`) so it applies to every project and view and survives reloads. It's a per-browser display preference, unlike sort, which stays in memory.
   - When sorting by Key, Type, or Assignee, the chip is disabled with the title "Grouping requires sorting by Status". The saved preference is untouched and comes back into effect when Status sorting returns. Sorting and pagination are server-side, so groups only make sense in status order.
   - The board ignores the setting, since its columns already group by status.
5. **Rows:**
   - 38px tall, divided by `--border` lines.
   - Hover is `#ffffff05`.
   - The selected row gets `--accent-subtle` plus an inset 2px left bar in `--accent`, replacing today's outline.
   - Sub-Tasks get the mockup's tree connector in the title cell. This replaces indentation on key, type, and title; keep 24px per level of nesting on the title only.
6. **Filter bar:** a 40px row below the top bar containing:
   - the search input styled as a chip
   - the status select styled as a chip (set state when not "All statuses")
   - label filter chips with ×
   - on the right, muted `N issues · M complete` (keep the `.toolbar-left` class or update the two tests that use it)
7. **Footer:** a compact pagination bar pinned to the bottom of the list (range text; Rows select; ‹ page/count ›). Keep the accessible names "Previous" and "Next" through `aria-label`.
8. **Remove the `.table-hint` paragraphs** under both the table and the board. Their content is covered by shortcut help and the docs.
9. Restyle the empty and loading states to match.

## Phase 4 — Other surfaces

Files: `issueBoard.css`, `IssueBoard.tsx`, `IssueDetail.tsx`, `IssueSubTasks.tsx`, `issueComments.css`, `style.css`

1. **Board:**
   - Column headers use `StatusIcon` + title + count.
   - Lane headers match the status-group rows.
   - Cards are `--surface` with a 1px `--border`, using `Avatar` and `LabelChip` and a muted key.
   - The parent status select is restyled like the table's.
2. **Issue detail:**
   - Reuse the top bar: breadcrumb `PROJECT / KEY`, with Move, Delete, and Save (`<kbd>⌘S</kbd>`/`Ctrl S` hint) on the right.
   - The "← Back to issues" button stays (tests and Esc depend on it) but is restyled as a muted breadcrumb link.
   - The properties card becomes a compact label/value grid.
   - Sub-tasks, links, comments, and attachments become flat sections separated by `--border`.
3. **Sub-task list, status picker, project picker, modals, login, project settings, and view editor:** these adopt the tokens with spacing tweaks only. Dialogs get a 12px radius, `--surface` background, and a dimmed backdrop.

## Phase 5 — Tests and docs

1. **Update the Playwright tests** for intentional changes:
   - `web.spec.ts:16`: the background becomes `rgb(11, 13, 18)`.
   - Rename `'+ Create issue'` to `'New issue'` (desktop and navigation specs).
   - Change row selectors from `.issues-table tbody tr` to `.issues-table tr[data-issue-id]`, via a helper in `tests/webTest.ts`.
   - Fix `td` `nth()` indices for the new column order, and fix label assertions now that labels live in the title cell.
   - Keep the `Log out`, `Back to issues`, `Sort by …`, `Status of …`, and `Unassigned` names unchanged.
2. **Add one happy-path test:**
   - With the default sort, status-group headers appear in workflow order, and a Sub-Task with a different status still sits under its parent.
   - Turning "Group by status" off removes the headers, and the setting survives a reload.
   - Sorting by Key disables the toggle and shows no headers.
3. **Update `docs/design.md` §7 (Web app):** the shell (no header; sidebar brand/user/Jump to/shortcuts), status sections and the "Group by status" preference, status icon derivation, the moved shortcut-help trigger, the "New issue" button (replacing "+ Create issue"), and the removed table/board hints. Add the grouping toggle to the README's feature list.
4. Keep files under about 1,500 lines. Extracting `IssueTable.tsx` keeps `App.tsx` small.

## Verification (each phase)

```sh
npm run typecheck
npm test
npm run test:web
```

Also take Playwright screenshots of the issue list, board, issue detail, and login at 1440×860 and 390×844, and compare them by eye with the mockup.

## Delivery

Commit each phase separately (`ISS-21: …`), with the app working after every commit. Phases 1–3 can ship alone if Phase 4 slips.

## Risks

- **Test churn** from the column order and group rows. This is limited to selectors; behaviour assertions shouldn't change.
- **Contrast:** `--faint` text on `--background` is below WCAG AA. Use it only for decorative or secondary info (keys, priority), never for the only copy of meaningful text.
- **Long titles and many labels in the title cell.** Truncate the title with an ellipsis and let labels wrap below it on narrow widths.

## Resolved questions

1. The primary button reads **"New issue"**.
2. The `.table-hint` help text is removed from both the table and the board.
3. Status grouping is a user option ("Group by status"), on by default and remembered per browser. It still applies when a single status is filtered.
