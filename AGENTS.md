# AGENTS

## Project at a glance
- App: **WowGoals** (mobile-first PWA for personal execution)
- Stack: **Vite + React + TypeScript + IndexedDB + Service Worker**
- Main flow: capture notes in Inbox -> sort them into Library topics or turn them into tasks/projects/goals -> do tasks -> review weekly

## Repository organization
- `src/App.tsx`: composition shell (wires tabs, modals, top/bottom nav)
- `src/state/`: app state and business logic (`useAppData.ts`, `commands.ts`, `lifecycle.ts` and focused helpers)
- `src/features/`: screens (Inbox in `NotesTab.tsx`, Library, Tasks, Projects, Search, and More, which contains Review and Goals)
- `src/components/`: shared UI pieces (top bar, tabs, filters, modals)
- `src/db/`: IndexedDB access, migrations and backup validation
- `src/styles/`: split CSS (`theme.css`, `layout.css`, `components.css`, `features.css`)
- `tests/unit/`: Vitest tests; `tests/e2e/`: Playwright tests by feature, with shared helpers in `helpers.ts` and `currentData.ts`; `tests/fixtures/`: shared test data
- `docs/`: current guides; `docs/archive/`: notes for older versions

## Checks
- `npm test`: unit tests
- `npm run build`: type-check the app and tests, then build
- `npm run test:e2e:mobile`: build, then run mobile browser tests (everyday check)
- `npm run test:e2e`: build, then run desktop and mobile browser tests (use for layout changes and before releases)
- `npm run release:check`: clean install, build and all tests (runs automatically before deployment)
- Each browser test worker needs its own server. Don't make workers share one.

## Basic principles
- Keep **business logic in `state/`**, not in feature/component render code.
- Keep **feature screens in `features/`** and reusable pieces in `components/`.
- Keep `App.tsx` as a **thin orchestrator**.
- Prefer **small focused files** over monoliths.
- Keep migrations for older schemas and their tests, even when they mention removed features. Old data and backups still need them.
- Preserve existing class names and UX behavior when refactoring.
- Put new styles in the appropriate split stylesheet; avoid recreating a single global CSS file.
