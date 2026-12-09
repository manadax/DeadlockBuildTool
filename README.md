# Deadlock Build Analyzer

A static TypeScript site for exploring Deadlock hero and community build data,
deployed to GitHub Pages. Enter a community build ID to view its latest version
and automatically detect the hero, or optionally select a hero to verify it.
The analyzer shows hero starting stats, per-level boon growth, and
Spirit/attribute scaling relationships, as well as ability properties and
upgrades, item details by build section (with optional sections marked), and
the ability upgrade order. Build sections show in-game item icons when the API
provides them, with hero and ability icons shown throughout the analyzer and
hero catalog. API currency types and deltas are shown as returned without
assigning unverified meanings. Hover over or keyboard-focus a build, ability,
item, or stat name to see its detailed API information. Raw build data remains
available for inspection.

The hero catalog also includes descriptions, overview tags, loadout
identifiers, and level progression. Heroes missing overview tags or descriptions
are highlighted and sorted last.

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
smoke test, while `pnpm build` type-checks and builds the static site into
`dist/`.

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
