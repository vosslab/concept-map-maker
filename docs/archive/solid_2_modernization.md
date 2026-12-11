# Plan: Modernize Concept Map Maker for SolidJS 2

## Context

Concept Map Maker is a pre-production, browser-only editor for students building concept maps.
The modernization restores a working build, completes the SolidJS 2 migration, and fixes verified
interaction problems while preserving the editor's current appearance.

Keep `pipeline/build.mjs` and `build_github_pages.sh` as the build entry points. The repository's
TypeScript guide explicitly supports esbuild's JavaScript API for Solid. A read-only probe confirmed
that Solid's official compiler transforms TSX for `@solidjs/web` and produces a source map.

## Objectives

- Ship a clean-installable SolidJS 2 application with TypeScript 7, typed Oxlint, and a
  reproducible GitHub Pages build.
- Make document identity, editor drafts, autosave, and map geometry each have a clear owner.
- Preserve the student workflow and fix verified keyboard, text-entry, and accessibility problems.
- Give the manager and subagents an automated or independent-agent acceptance path for every
  milestone.

## Design philosophy

Apply the repository's "Fix the design, not the symptom" principle and KISS. Keep the triples
model and pure graph logic. Tighten contracts where current inputs break them, and remove duplicate
state or timing workarounds where ownership solves the problem.

- Evidence strategy for uncertain methods: use compiler probes, built-app browser tests, and
  independent agent walkthroughs at the affected boundary.

## Scope

- Modernize the Solid runtime, JSX compiler, lint stack, npm dependencies, and Pages workflow.
- Enforce document invariants and migrate state, rendering, and editor interactions to Solid 2.
- Fix IME handling, focus order, destructive confirmations, and pointer-only concept movement.
- Restore repository gates and update affected documentation and the changelog.

## Non-goals

- Redesign the editor or introduce a separate mobile layout.
- Add accounts, collaboration, routing, or server-side rendering.
- Build a compatibility or migration layer for pre-release files.

## Current state summary

- The lockfile resolves SolidJS 2.0.5, while the source uses Solid 1 APIs and JSX types. The
  manifest lacks the compiler imported by the build and both packages needed for typed Oxlint.
- Modern Web Guidance found IME composition risk in the verb input and a redundant copied sort.
  Source review found the same composition risk in autocomplete and a Tab path that blocks focus.
- The interface has a clear authoring flow. Concept movement is pointer-only, and valid JSON can
  replace a populated map without confirmation.
- Python hygiene reports three failures from shell script length and the root script budget.

## Architecture boundaries and ownership

### Mapping (milestones -> components)

| Milestone | Component | Review boundary |
| --- | --- | --- |
| M1-M2 | Build and dependency tooling | Compiler/runtime compatibility, typed lint, clean install |
| M3-M4 | Document codec, app state, map rendering | Identity, persistence, reactive ownership, geometry |
| M5-M6 | Editor, dialog, map controls | Draft commits, focus, cancellation, movement |
| M7-M9 | Pages, launchers, documentation | Published artifact, repository gates, handoff evidence |

### File scope

| File or directory | Intended change | Canonical source |
| --- | --- | --- |
| `package.json`, `package-lock.json`, `pipeline/build.mjs`, `tsconfig.json`, `.oxlintrc.json` | Repair dependency, compiler, JSX, and lint wiring | npm manifest and lockfile |
| `src/` | Document validation, Solid state and JSX, editor and map interactions | TypeScript, TSX, CSS, and vendored assets |
| `tests/test_*.mjs`, `tests/playwright/` | Extend existing tests for changed contracts | Existing shipped fixtures and templates |
| Pages workflows and launchers | Align install, build, deploy, and local verification | `build_github_pages.sh` produces `dist/` |
| `README.md`, `docs/`, `devel/` | Document toolchain, file contract, and launcher paths | Implementation and verification evidence |

## Milestone plan

| M | Title | Summary | Goal |
| --- | --- | --- | --- |
| M1 | Restore JSX compilation | Wire official Solid compiler into esbuild | Compile Solid 2 TSX with source maps |
| M2 | Restore typed lint | Install Oxlint and refresh dependencies | Reproduce compatible toolchain from lockfile |
| M3 | Enforce document invariants | Validate row identity and position keys | Keep imports and saved maps reliable |
| M4 | Migrate state and rendering | Convert Solid APIs and consolidate ownership | Preserve updates, autosave, and export |
| M5 | Fix editor input | Repair composition, draft commits, and focus | Author triples reliably with keyboard |
| M6 | Fix confirmation and movement | Add native controls for verified gaps | Protect work and make movement accessible |
| M7 | Update Pages | Refresh Node and Actions versions | Publish reproducible static artifact |
| M8 | Restore Python hygiene | Simplify and relocate launchers | Clear existing hygiene failures |
| M9 | Integrate and close | Verify app and update documentation | Complete handoff with reproducible evidence |

### Restore JSX compilation

- Depends on: none.
- Deliverables: add `@solidjs/compiler` 2.0.4 to the existing esbuild pipeline, pair `solid-js`
  and `@solidjs/web` at 2.0.5, transform TSX only, preserve source maps, and set
  `jsxImportSource` to `@solidjs/web`.
- Workstreams: compiler adapter and package resolution.
- Entry criteria: compiler probe and current artifact contract are documented.
- Exit criteria: representative TSX uses the web runtime with a source map, clean installs load the
  compiler on macOS arm64 and Linux x64, and production and watch entry points remain available.
- Parallel-plan ready: yes. M1 owns manifest and lockfile until M2.

### Restore typed lint

- Depends on: M1 for the shared manifest and lockfile.
- Deliverables: add `oxlint` 1.97.0 and `oxlint-tsgolint` 7.0.2009, set browser context in local
  config, retain separate `tsc` and formatting checks, and refresh stable dependencies.
- Workstreams: configuration and dependency audit.
- Entry criteria: Solid compiler dependencies are resolved.
- Exit criteria: typed rules run with installed config and the refreshed lockfile clean-installs.
- Parallel-plan ready: yes after M1. The lockfile has one owner at a time.

### Enforce document invariants

- Depends on: none for codec implementation.
- Deliverables: reject blank or duplicate triple IDs, retain v1 wire shape, build prototype-free
  position dictionaries, validate templates through the codec, and remove obsolete definitions
  compatibility behavior.
- Workstreams: codec and existing round-trip tests.
- Entry criteria: codec, template data, and current round-trip tests identify the file boundary.
- Exit criteria: invalid IDs produce actionable errors, templates validate, and position keys
  serialize and parse intact.
- Parallel-plan ready: yes. M3 owns codec/template fixtures and M4 owns state callers.

### Migrate state and rendering

- Depends on: M1 for JSX compilation and M3 for document contract.
- Deliverables: use Solid 2 draft setters, split effects, `onSettled`, one reactive owner, autosave
  timer disposal, stable row/edge/node identity, reset drafts on replacement, shared effective node
  boxes, and explicit flush before export clone.
- Workstreams: app state, map rendering, export, and theme consumers.
- Entry criteria: TSX compiles and codec accepts intended v1 documents.
- Exit criteria: app boots from production build, edits update map, drag and hover avoid layout
  recomputation, autosave stops on disposal, and dark-mode export captures light colors.
- Parallel-plan ready: no. This establishes shared state/render APIs for M5 and M6.

### Fix editor input

- Depends on: M4 for store, identity, and lifecycle behavior.
- Deliverables: guard verb and autocomplete handlers during IME composition including `keyCode 229`,
  commit on Tab without blocking native focus, use row-owned drafts, atomically chain committed
  text and new row, focus by row ID, update widths on commits and replacement, and remove the
  redundant sort copy.
- Workstreams: autocomplete, row, and table components.
- Entry criteria: production editor opens with migrated state.
- Exit criteria: composition Enter leaves input active; ordinary Enter, Tab, Add Row, and Chain
  commit and focus correctly; same-count replacement refreshes sizing and drafts.
- Parallel-plan ready: yes for isolated components after the M4 API settles.

### Fix confirmation and movement

- Depends on: M4 for document/position actions and M5 for shared focus behavior.
- Deliverables: one named native dialog for populated Clear, template replacement, and valid JSON
  replacement; safe initial focus/cancel/focus return; compact native concept selector and
  directional controls using the drag position action.
- Workstreams: toolbar dialog and map movement control.
- Entry criteria: replacement and position actions work against migrated state.
- Exit criteria: cancellation preserves maps, confirmation replaces maps, keyboard or click movement
  persists across reload.
- Parallel-plan ready: yes. Dialog and movement have distinct interaction ownership.

### Update Pages

- Depends on: M2 for lockfile and M4 for artifact verification.
- Deliverables: update active workflow and root seed to `actions/setup-node@v7`, Node 26 LTS, and
  `npm ci --no-audit`, preserving currently up-to-date Pages action majors and job boundaries.
- Workstreams: active workflow and root seed.
- Entry criteria: Node 26 and lockfile pass install checks.
- Exit criteria: `dist/index.html`, `main.js`, `.nojekyll`, CSS, and icon font exist and load at
  root and project paths.
- Parallel-plan ready: yes for workflow files. Artifact check follows application build.

### Restore Python hygiene

- Depends on: none.
- Deliverables: move optional walkthrough launcher under `devel/`, simplify browser launchers, and
  update live references.
- Workstreams: launchers and references.
- Entry criteria: script-length and root-script failures are reproduced.
- Exit criteria: launcher commands work and all hygiene checks pass.
- Parallel-plan ready: yes.

### Integrate and close

- Depends on: M1-M8.
- Deliverables: full verification, independent review, and updated install, architecture, file-format,
  and deployment documentation.
- Workstreams: browser, documentation, and artifact verification.
- Entry criteria: each prior milestone has passing exit evidence.
- Exit criteria: repository gates and artifact checks pass, walkthrough validates student tasks and
  focus, and changelog and plan record evidence.
- Parallel-plan ready: yes after integration.

## Test and verification strategy

- Run `npm ci --no-audit`, dependency audit, `bash check_codebase.sh`,
  `bash build_github_pages.sh`, `bash run_playwright_tests.sh --build`, and
  `source source_me.sh && python3 -m pytest tests/`. Return failures to the milestone owner and
  rerun affected checks after correction.
- Extend existing Node tests for IDs, position-key round trips, autosave disposal, and layout
  granularity. Extend Playwright for IME Enter, ordinary Enter, Tab, Chain, cancellation, movement,
  reload, and dark-mode export.
- Use targeted WebKit checks for editor, dialog, and export. An independent agent walks through
  blank start, template editing, invalid import recovery, and save/export at 768 px and desktop
  widths in both themes.

## Migration and compatibility policy

Keep one v1 document representation with stricter identity validation. Pre-release sample files may
be regenerated from current templates. Keep ES2020 output and Baseline Widely available browser
policy. Use the bundled npm with Node 26 and validate the same lockfile on both build platforms.

## Risk register

| Risk | Impact | Trigger | Owner | Mitigation |
| --- | --- | --- | --- | --- |
| Compiler differs by platform | Clean builds fail | Native compiler binding fails | Build tooling | Repair selected release or lockfile and rerun both installs |
| Staged updates expose stale state | Wrong chain, export, or focus | State regression | State and editor | Correct owning action or commit boundary and rerun focused test |
| Interaction blocks authoring | Controls become unreachable | Keyboard or narrow-view walkthrough fails | Editor and map UI | Correct affected control and rerun browser journey |
| Asset URL assumes root | Pages loads without assets | Project-path smoke test fails | Pages | Correct source URL resolution and rebuild |

## Rollout and release checklist

- [x] Verify lockfile, repository gates, and both locally built Pages artifact paths.
- [x] Obtain independent agent acceptance of data integrity, editor interactions, and artifact behavior.
- [ ] Publish through the configured Pages trigger and verify the job and published editor with an
  automated smoke check. Publication remains pending the normal workflow trigger.

## Documentation close-out requirements

- Active plan / progress tracker: record milestone status and verification evidence in this file.
- docs/CHANGELOG.md entry: document every edit.
- Archive / closure notes: archive through the repository's normal close-out process.
- Temporary verification closeout, when applicable: remove one-time probes after recording results.

## Execution record

### 2026-12-11 verification

- Foundation and application specification/quality reviews accepted the completed implementation.
- Dependency updater policy and freshness checks, dependency audit, typecheck, lint, format, 191
  Node tests, production build, and clean `npm ci` all passed.
- `source source_me.sh && python3 -m pytest tests/` passed 1,211 tests. Browser coverage passed 37
  Chromium tests and 20 targeted WebKit tests.
- Clean Node 26 native-compiler installs passed on macOS arm64 and, independently, Linux x64.
- Pages artifact smoke tests passed at both the site root and `/concept-map-maker/`, with no browser
  errors. The independent UI walkthrough passed, and Modern Web Guidance found zero matches across
  52 rules.
- Hosted Pages deployment was not initiated here; it will occur through the normal repository
  trigger. The local Pages artifact is verified; publication remains pending the normal workflow.

### 2026-12-11 final acceptance

- Final independent integration review accepted the completed modernization with no blockers.
- The first two release checks are complete. The hosted deployment remains intentionally outside
  this local closeout and will run through the normal repository workflow.

## Open questions and decisions needed

- Manager/subagent decision procedure:
  - Decision owner or dedicated class: manager, with architect review for a new cross-cutting contract.
  - Evidence and decision rule: choose the smallest design that passes compiler, repository, and
    targeted behavior evidence. Record and propagate every shared contract decision.
