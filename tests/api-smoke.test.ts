import assert from "node:assert/strict";
import { test } from "node:test";

const apiBaseUrl = "https://api.deadlock-api.com";

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(new URL(path, apiBaseUrl), {
    signal: AbortSignal.timeout(30_000),
  });

  assert.equal(response.status, 200, `Unexpected status for ${path}`);
  return response.json();
}

test("community builds endpoint returns a build with numeric identifiers", async () => {
  const payload = await fetchJson("/v1/builds?limit=1");

  assert.ok(Array.isArray(payload), "Expected an array of builds");
  assert.ok(payload.length > 0, "Expected at least one community build");

  const firstBuild = payload[0] as {
    hero_build?: {
      hero_build_id?: unknown;
      hero_id?: unknown;
      name?: unknown;
    };
  };

  assert.equal(typeof firstBuild.hero_build?.hero_build_id, "number");
  assert.equal(typeof firstBuild.hero_build?.hero_id, "number");
  assert.equal(typeof firstBuild.hero_build?.name, "string");
});

test("heroes assets endpoint returns named heroes with numeric IDs", async () => {
  const payload = await fetchJson("/v1/assets/heroes");

  assert.ok(Array.isArray(payload), "Expected an array of heroes");
  assert.ok(payload.length > 0, "Expected at least one hero");

  const firstHero = payload[0] as {
    id?: unknown;
    name?: unknown;
    description?: unknown;
    starting_stats?: unknown;
    items?: unknown;
    level_info?: unknown;
  };

  assert.equal(typeof firstHero.id, "number");
  assert.equal(typeof firstHero.name, "string");
  for (const section of [
    firstHero.description,
    firstHero.starting_stats,
    firstHero.items,
    firstHero.level_info,
  ]) {
    assert.ok(section !== null && typeof section === "object" && !Array.isArray(section));
  }
});
