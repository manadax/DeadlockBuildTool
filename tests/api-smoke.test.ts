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

test("community build lookup returns the latest version for a build ID", async () => {
  const payload = await fetchJson("/v1/builds?limit=1&only_latest=true");

  assert.ok(Array.isArray(payload), "Expected an array of builds");
  assert.ok(payload.length > 0, "Expected at least one community build");

  const firstBuild = payload[0] as {
    hero_build?: {
      hero_build_id?: unknown;
      hero_id?: unknown;
      name?: unknown;
      version?: unknown;
      details?: {
        mod_categories?: {
          mods?: { ability_id?: unknown }[];
        }[];
      };
    };
  };

  assert.equal(typeof firstBuild.hero_build?.hero_build_id, "number");
  assert.equal(typeof firstBuild.hero_build?.hero_id, "number");
  assert.equal(typeof firstBuild.hero_build?.name, "string");

  const buildId = firstBuild.hero_build?.hero_build_id;
  const allVersionsPayload = await fetchJson(
    `/v1/builds?build_id=${buildId}&limit=1000`,
  );
  assert.ok(Array.isArray(allVersionsPayload));
  const versions = allVersionsPayload
    .map(
      (value) =>
        (value as { hero_build?: { version?: unknown } }).hero_build?.version,
    )
    .filter((version): version is number => typeof version === "number");
  assert.ok(versions.length > 0, "Expected at least one build version");

  const lookupPayload = await fetchJson(
    `/v1/builds?build_id=${buildId}&only_latest=true&limit=1`,
  );
  assert.ok(Array.isArray(lookupPayload), "Expected an array of matching builds");
  assert.ok(lookupPayload.length > 0, "Expected the build ID lookup to match");

  const lookupBuild = lookupPayload[0] as {
    hero_build?: { hero_build_id?: unknown; version?: unknown };
  };
  assert.equal(lookupBuild.hero_build?.hero_build_id, buildId);
  assert.equal(lookupBuild.hero_build?.version, Math.max(...versions));

  const firstItemId =
    firstBuild.hero_build?.details?.mod_categories?.[0]?.mods?.[0]?.ability_id;
  assert.equal(typeof firstItemId, "number");
  const itemPayload = await fetchJson(`/v1/assets/items/${firstItemId}`);
  assert.ok(
    itemPayload !== null && typeof itemPayload === "object" && !Array.isArray(itemPayload),
  );
  const itemAsset = itemPayload as { id?: unknown; name?: unknown };
  assert.equal(itemAsset.id, firstItemId);
  assert.equal(typeof itemAsset.name, "string");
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
