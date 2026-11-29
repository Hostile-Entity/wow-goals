# WowGoals

WowGoals is a mobile-first, local-only personal execution PWA: capture notes → sort them into topics or turn them into work → do tasks and daily routines → review the week.

## Current behavior

- **Inbox:** quick capture without choosing a topic. The newest notes come first, and editing one doesn't move it. A note's first topic moves it to the Library.
- **Library:** flat topics, with the most recently active first, each with its own color, page and note box, plus All notes, which hides archived notes unless you change its filter. A note can have several topics. Note editors offer the five most recently active topics on one line, plus any others the note already has; type a name to add another. Select notes in the Inbox or in search to add them to a topic together. Archiving and adding notes in bulk can be undone.
- **Notes:** basic Markdown with headings, five-line previews that stay open until closed, Copy text, conversion with safe Undo, and Make task, which links a new task to its note.
- **Tasks:** Now / Next / Someday, with today's routines at the top. A task whose deadline or planned date has arrived appears in Now without changing its saved list. Descriptions have three-line previews. Deadlines and planned dates are independent. Goal and project links are under More in the task editor. Done can be undone.
- **Projects:** compact summary/count cards; detail popup with the original newline-based checklist, completed items and separate linked Tasks; Complete/Reopen without cascading changes.
- **Goals:** Active / Completed / Archived, primary metric on cards, quick value updates, full metrics/charts and linked work in details.
- **Routines:** On / Completed today / Archived views. Daily completion resets at the configured day boundary without removing history.
- **Review:** actionable prompts, weekly checklist/reflection and stable completion/history days.
- **Navigation:** Inbox, Library, Tasks, Projects, More; More contains Review, Goals and Routines. Filters remember your preferences. Search starts with the current screen, matches words in any order, can widen to everything, and never changes your filters.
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
npm run test:e2e
npm audit
```

Browser tests serve the production build on loopback port 4173 under the GitHub Pages base path (`PLAYWRIGHT_PORT=4183 npm run test:e2e` selects another port). They use isolated test data, not your installed app's database. Service workers register only in production builds.

`npm run release:check` runs a locked install, a fresh type-check/build, unit tests, and desktop/mobile Chromium tests. Deployment runs this gate automatically; install the Playwright Chromium binary first. See [startup measurements](docs/startup-performance.md) for the benchmark and the remaining physical-device checks.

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

The current schema 6 upgrade is documented in [Library update and migration safety](docs/library-update.md). The earlier schema 5 upgrade is documented in [status update and migration safety](docs/status-update.md).

See [the product update and migration notes](docs/product-update.md) for every selected decision, exact mappings, safety behavior and validation scope. Persistent browser storage and a PWA installation are not substitutes for an off-device backup.

The [interface update notes](docs/interface-update.md) document the selected review options, phone usability corrections and non-destructive upgrades.
