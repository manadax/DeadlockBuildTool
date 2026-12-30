# Deadlock Build Analyzer

A static TypeScript site for exploring Deadlock hero and community build data,
deployed to GitHub Pages. Enter a community build ID to view its latest version
and automatically detect the hero, or optionally select a hero to verify it.
The analyzer shows hero starting stats, per-level boon growth, and
Spirit/attribute scaling relationships, as well as ability properties and
upgrades, item details by build section (with optional sections marked), and
the ability upgrade order. Build sections show in-game item icons when the API
provides them, with hero and ability icons shown throughout the analyzer and
hero catalog.

The progression workspace plots supported combat stats against total net worth:
Spirit Power, bullet damage, fire rate, max health, bullet and Spirit resist,
movement speed, and derived effective health. Stacked areas show hero boon
growth, shop investment, and each item's contribution; conditional item
modifiers appear as separate areas above the baseline. Ability properties can
also be graphed when their API scaling uses supported Spirit Power, Tech Range,
or Weapon Power inputs; static properties are omitted. Ability-order upgrades
are not assigned net-worth thresholds, and triggered item procs are not
simulated because the API does not identify which ability hits trigger them.
Required purchases stay in
build order within the net-worth cap; optional items start in a separate list
and can be dragged into, positioned within, or removed from the purchase order.
Required items can also be skipped. The simulated inventory is capped at 12
items. Item assets automatically identify direct upgrade components; held
components are consumed and their prices are credited toward the upgrade. The
simulated inventory has 12 item slots, including at most 4 active items. When
a purchase would exceed either limit, the timeline asks the user to replace an
eligible held item; replacing an item does not discount the purchase. The
graph can be zoomed on both axes with the mouse wheel and dragged to pan; its
zoom control resets the view.
Active item effects remain excluded. The 600-soul starting offset used for
boon thresholds is an empirical
inference from match data, not a published game rule. Hover over or
keyboard-focus a build, ability, item, or stat name to see its detailed API
information. Raw build data remains available for inspection.

The hero catalog also includes descriptions, overview tags, loadout
identifiers, and level progression. Heroes missing overview tags or descriptions
are highlighted and sorted last.

For a repository-oriented guide covering architecture, data flow, progression
assumptions, testing, and deployment, see
[Project Documentation](./PROJECT_DOCUMENTATION.md).

**Live site:** [manadax.github.io/DeadlockBuildTool](https://manadax.github.io/DeadlockBuildTool/)

## Local development

Requires Node.js 22.18+ and pnpm 12.28.0.

```sh
pnpm install
pnpm dev
```

Use **Load hero data** to populate the hero selector and catalog. Build
lookups request the latest matching version and resolve its hero ability,
ability-order, and item assets. `pnpm test:api` runs a separate Node.js API
smoke test, `node --test tests/spirit-progression.test.ts tests/stat-progression.test.ts`
runs the focused progression calculation tests, and `pnpm build` type-checks
and builds the static site into `dist/`.

## GitHub Pages deployment

1. Push this repository to GitHub using the `main` branch.
2. In **Settings → Pages**, set the build and deployment source to **GitHub
   Actions**.
3. Each push to `main` runs `.github/workflows/deploy.yml`. The deployed URL is
   shown in the workflow run's deployment environment. Use
   `workflow_dispatch` to deploy manually.

If the default branch is not `main`, update the workflow trigger to match.

## Attribution

Deadlock is a game by Valve Corporation; its game data and assets belong to
Valve. The community API is provided by
[Deadlock API](https://deadlock-api.com/).
