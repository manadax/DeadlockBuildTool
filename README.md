# Deadlock Planner

A static TypeScript starter for a Deadlock build planner, deployed to GitHub
Pages. Its API panel displays expandable hero details, including overview,
descriptions, starting stats, loadout identifiers, and level progression.
Heroes missing overview tags or descriptions are listed last, both in the list
and hero selector. The build lookup lets users select a hero and community
build ID to view the latest matching build version, categorized item names,
and the raw API response.

**Live site:** [manadax.github.io/DeadlockBuildTool](https://manadax.github.io/DeadlockBuildTool/)

## Local development

Requires Node.js 22.18+ and pnpm 12.28.0.

```sh
pnpm install
pnpm dev
```

Use the **Check API connection** button to load the hero list. Build lookups
request the latest matching version and its item assets. `pnpm test:api` runs a
separate Node.js smoke test, while `pnpm build` type-checks and builds the
static site into `dist/`.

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
