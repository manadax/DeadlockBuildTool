# Deadlock Build Analyzer — Project Documentation

## Purpose

Deadlock Build Analyzer is a static, browser-based TypeScript application for
inspecting Deadlock community builds and exploring how a build progresses as
its net worth increases. It uses live data from the community Deadlock API, has
no application backend, and is suitable for deployment on GitHub Pages.

The live application is available at
[manadax.github.io/DeadlockBuildTool](https://manadax.github.io/DeadlockBuildTool/).

## Core capabilities

- Load the current hero catalog and hero assets.
- Look up a community build by build ID.
- Auto-detect a build's hero or let the user select and verify a hero.
- Display the latest build version, build sections, optional items, ability
  upgrade order, raw build data, and API-provided icons.
- Show hero starting statistics, level-up growth, and combat-stat scaling.
- Display ability properties and upgrades from ability assets.
- Visualize selected combat statistics and ability properties over net worth.
- Reorder or enable optional purchases, skip required purchases, and replace
  held items when inventory limits are reached.
- Attribute Spirit Power and combat-stat graph values to hero growth,
  shop investment, purchased items, and conditional item modifiers.
- Open the build progression graph in a temporary full-screen interface mode
  without scrolling the rest of the page.

## Technology stack

- TypeScript with strict compiler settings.
- Vite for development and static production builds.
- Vanilla DOM and browser APIs; no UI framework or application server.
- Node.js test runner for focused unit tests and API smoke tests.
- GitHub Actions and GitHub Pages for deployment.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `index.html` | Page structure and controls for the analyzer UI. |
| `src/main.ts` | API requests, DOM state, build rendering, catalog rendering, and progression orchestration. |
| `src/spirit-progression.ts` | Spirit Progression rules, purchase planning, inventory limits, upgrade components, and Spirit Power calculations. |
| `src/stat-progression.ts` | Hero combat-stat rules, item/ability modifiers, effective-health calculations, and combat-stat graph points. |
| `src/style.css` | Application layout and visual styling. |
| `tests/spirit-progression.test.ts` | Unit tests for Spirit investment, boons, purchases, replacement, and inventory limits. |
| `tests/stat-progression.test.ts` | Unit tests for combat stats, modifiers, EHP, and ability scaling. |
| `tests/api-smoke.test.ts` | Live checks of the community API response shapes and representative assets. |
| `.github/workflows/deploy.yml` | GitHub Pages build and deployment workflow. |
| `BUILD_ANALYSIS_STATUS_AND_ROADMAP.md` | Current feature status, assumptions, and planned work. |
| `Deadlock Planner Coding Agent Brief.md` | Original product and implementation brief. |

## Runtime architecture

The application is organized around three main areas:

1. **API and rendering in `src/main.ts`**

   `main.ts` loads hero assets and community builds from
   `https://api.deadlock-api.com`, normalizes the pieces needed by the UI,
   caches item and ability assets, and renders the catalog, build summary,
   sections, ability order, tooltips, and progression workspace.

2. **Spirit and purchase engine in `src/spirit-progression.ts`**

   This module converts hero and item data into a progression:

   - the 600-soul starting offset;
   - hero boon thresholds and Spirit Power per boon;
   - shop investment tiers;
   - innate and conditional item Spirit modifiers;
   - required and optional purchase order;
   - direct upgrade component consumption;
   - 12-item and 4-active-item inventory limits.

3. **Combat-stat engine in `src/stat-progression.ts`**

   This module derives supported graph axes from hero and item asset data. It
   calculates values for gun damage, fire rate, health, resistances, movement
   speed, bullet/Spirit effective health, and scalable ability properties.

## Data flow

```text
Deadlock API
    |
    +-- /v1/assets/heroes
    +-- /v1/assets/items/{id or class name}
    +-- /v1/builds?build_id=...&only_latest=true&limit=1
    |
    v
src/main.ts
    |
    +-- normalize hero/build/asset fields
    +-- cache API assets
    |
    v
progression modules
    |
    +-- spirit-progression.ts -> purchase plan and Spirit Power points
    +-- stat-progression.ts -> combat and ability-property points
    |
    v
DOM chart, timeline, summaries, and tooltips
```

The site does not commit a synced game-data snapshot. It fetches the API at
runtime and must handle unavailable or changed upstream data gracefully.

## Progression model

The graph starts at 600 souls and applies hero progression and purchases through
the selected net-worth cap.

Spirit Power is calculated using the project model:

```text
(boons × Spirit Power per boon
 + Spirit investment bonus
 + innate flat item Spirit)
× (1 + summed innate percentage item Spirit / 100)
```

Conditional item modifiers are presented separately as additional graph
contributions. Active item effects are not simulated.

Supported graph axes include:

- Spirit Power
- Gun damage
- Fire rate
- Max health
- Bullet resist
- Spirit resist
- Movement speed
- Bullet effective health
- Spirit effective health
- Supported scalable ability properties

Ability properties are displayed only when their API scaling uses a supported
Spirit Power, Tech Range, or Weapon Power input. Static properties are omitted.
Upgrade-order steps and triggered item procs are not assigned to graph thresholds
because the API data does not associate those events with a net-worth point or
identify the ability hits that trigger a proc.

## Purchase planning

Purchases follow the build's section order. Required purchases remain in that
order until the net-worth cap is reached, while optional items start outside
the purchase list.

The purchase planner supports:

- Skipping required items.
- Dragging or button-moving optional items into the purchase order.
- Removing items from the purchase order.
- Repositioning optional purchases.
- Consuming API-listed direct upgrade components already in the inventory.
- Crediting component prices toward a direct upgrade.
- Replacing a held item when inventory or active-item limits are reached.

The inventory uses a maximum of 12 item slots and 4 active item slots. A manual
replacement does not receive a purchase discount.

## Temporary graph view

After a community build has loaded, **Open graph** moves the existing progression
workspace into a full-screen dialog. Closing the dialog restores the workspace
to the build page. The temporary view removes page scrolling while the graph is
open and is intentionally isolated so it can later be replaced by the main
application interface shell without changing the graph calculations.

## Verification and assumptions

The project intentionally separates verified API structure from inferred game
mechanics:

- The 600-soul starting offset is an empirical match-data inference, not a
  published game rule.
- API item tier prices used by the timeline are planning assumptions.
- EHP calculations and modifier stacking follow the implemented rules but should
  be verified against in-game values before being considered authoritative.
- Unsupported or incomplete API fields are surfaced or omitted rather than
  silently represented as zero.
- Ability upgrade timing, item proc triggers, and mutually exclusive build
  branches remain open areas for verification.

See `BUILD_ANALYSIS_STATUS_AND_ROADMAP.md` for the detailed status and roadmap.

## Local development

Requirements:

- Node.js 22.18 or newer.
- pnpm 12.28.0.

```sh
pnpm install
pnpm dev
```

Vite serves the application locally. Use **Load hero data** in the UI, then
enter a community build ID to inspect the build and progression workspace.

## Commands

```sh
pnpm dev
pnpm build
pnpm preview
pnpm test:api
node --test tests/spirit-progression.test.ts tests/stat-progression.test.ts
```

- `pnpm build` runs strict TypeScript checking and creates `dist/`.
- `pnpm test:api` performs live API smoke checks.
- The focused Node.js test commands cover Spirit and combat progression logic.

## Deployment

The `deploy.yml` workflow builds and deploys the static `dist/` directory to
GitHub Pages:

1. Push changes to the `main` branch, or run the workflow manually.
2. In GitHub repository settings, configure Pages to use GitHub Actions.
3. The workflow installs dependencies with pnpm, runs `pnpm build`, uploads
   `dist/`, and deploys the Pages artifact.

The Vite base path is relative (`./`), allowing the assets to work from the
GitHub Pages project URL.

## Attribution

Deadlock is a game by Valve Corporation. Game data and assets belong to Valve.
Community build and asset data is provided by
[Deadlock API](https://deadlock-api.com/).
