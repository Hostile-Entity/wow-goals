# WowGoals

WowGoals is a mobile-first, local-only personal execution PWA: capture notes → sort them into topics or turn them into work → do tasks → review the week.

## Current behavior

- **Inbox:** quick capture without choosing a topic. The newest notes come first, and editing one doesn't move it. A note's first topic moves it to the Library.
- **Library:** flat topics, with the most recently active first, each with its own color, page and note box, plus All notes, which hides archived notes unless you change its filter. A note can have several topics. Note editors offer the five most recently active topics on one line, plus any others the note already has; choose Other to add one by name. Select notes in the Inbox or in search to add them to a topic together. Archiving and adding notes in bulk can be undone.
- **Notes:** basic Markdown with headings, eight-line previews that stay open until closed, Copy text, Turn into… (a task, project or goal) with safe Undo, and Add task, which links a new task to its note.
- **Tasks:** Now / Next / Someday. A task whose deadline or planned date has arrived appears in Now without changing its saved list. Descriptions have three-line previews. Deadlines and planned dates are independent. Goal and project links are under More in the task editor. Done can be undone.
- **Projects:** compact summary/count cards; detail popup with the original newline-based checklist, completed items and separate linked Tasks; Complete/Reopen without cascading changes.
- **Goals:** Active / Completed / Archived, primary metric on cards, quick value updates, full metrics/charts and linked work in details.
- **Sorting:** Sort, in the Inbox and Review, opens up to 5 notes in a row, oldest first. Skipped notes go to the back, and their order is remembered only on this device. Adding a topic, turning a note into something else, archiving or deleting it opens the next one. Saving without a topic counts as skipping.
- **Review:** a 5-minute check with nothing to fill in. It shows notes to sort, each active goal's next step, projects that are overdue or have no next step, late tasks, and the next 7 days. Add task links the new task to its goal or project. Late tasks can be completed or archived. If only the planned date was missed, they can also move to next Monday or Someday. All of these have Undo. Deadlines change only in the editor. Someday tasks don't count as next steps. Past weeks has older saved reviews and daily counts, and loads only when opened.
- **Review reminder:** a highlighted reminder in the Inbox, only on the review day. This is Sunday unless changed in Settings. It goes away when you finish the review or hide it, and a missed day doesn't carry over.
- **Navigation:** Inbox, Library, Tasks, Projects, More; More contains Review and Goals. Filters remember your preferences. Search starts with the current screen, matches words in any order, can widen to everything, and never changes your filters.
- **Safety:** one-time atomic database upgrade, validated atomic JSON restore, pre-upgrade/pre-import safety snapshots, visible save failures and accessible, dirty-protected dialogs.
- **PWA:** offline shell/assets, manual update handling using installed-worker version, optional sound/themes and date debugging. No account, server, analytics or cloud synchronization.
- **Interface:** light and WOW themes restored during startup, compact spacing with visible Created/Updated timestamps, and full-height phone editors with an always-reachable Save bar. New items open with the cursor in the title. Archive is reversible; Delete is permanent after confirmation.

## Development

Requires Node.js 22.12+ (Node 24 recommended).

```bash
npm ci
npm run dev
```

```bash
npm test
npm run build
npx playwright install chromium
npm run test:e2e          # desktop and mobile
npm run test:e2e:mobile   # faster everyday check
npm audit
```

Both browser test commands build the app first. They run 4 tests at a time, each worker with its own local server on ports 4173–4176, under the GitHub Pages base path. Some tests change how their server behaves, so workers can't share one. `PLAYWRIGHT_PORT=4183 npm run test:e2e` uses ports 4183–4186 instead. To debug a failure, record traces with `npm run test:e2e -- --trace=retain-on-failure`. They use isolated test data, not your installed app's database. Service workers register only in production builds.

`npm run release:check` runs a locked install, a fresh build that type-checks the app and tests, unit tests, and desktop/mobile Chromium tests. Deployment runs this gate automatically; install the Playwright Chromium binary first. See [startup measurements](docs/startup-performance.md) for the benchmark and the remaining physical-device checks.

## Organization

- `src/App.tsx`: screen/dialog orchestration.
- `src/state/`: commands, lifecycle/filter/sorting rules, history, device/PWA hooks and targeted React state updates.
- `src/db/`: IndexedDB transactions, one-time migration and backup validation.
- `src/features/`: tab-level UI; `src/components/`: shared dialogs/editors/controls.
- `src/styles/`: theme, layout, shared component and feature styles.
- `tests/`: migration/command regression tests and production browser tests.

## Deployment and transition

```bash
npm run deploy
```

Publishes to `https://hostile-entity.github.io/wow-goals/`.

**Before this update, export your existing data to a file.** The new app upgrades the existing IndexedDB once, in one transaction, and keeps an exportable original snapshot. Close old app tabs/windows so they do not block the upgrade. Do not clear browser storage or redeploy the old build after transitioning.

The current schema 7 upgrade is documented in [Routines removal and migration safety](docs/routines-removal.md). The schema 6 upgrade is documented in [Library update and migration safety](docs/library-update.md). The earlier schema 5 upgrade is documented in [status update and migration safety](docs/archive/status-update.md).

The archived [product update notes](docs/archive/product-update.md) cover the schema 2 decisions, mappings, safety behavior and validation scope. Persistent browser storage and a PWA installation are not substitutes for an off-device backup.

The archived [interface update notes](docs/archive/interface-update.md) document the schema 4 review options, phone usability corrections and non-destructive upgrades.
