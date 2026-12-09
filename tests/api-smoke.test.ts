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

test("Venator asset links both armor stats to Spirit Power", async () => {
  const payload = await fetchJson("/v1/assets/heroes");
  assert.ok(Array.isArray(payload), "Expected an array of heroes");

  const value = payload.find(
    (hero) =>
      hero !== null &&
      typeof hero === "object" &&
      !Array.isArray(hero) &&
      (hero as { name?: unknown }).name === "Venator",
  );
  assert.ok(value, "Expected the Venator hero asset");

  const venator = value as {
    scaling_stats?: Record<string, unknown>;
    standard_level_up_upgrades?: Record<string, unknown>;
    images?: Record<string, unknown>;
  };
  assert.equal(typeof venator.images?.icon_image_small, "string");
  assert.equal(typeof venator.images?.icon_image_small_webp, "string");
  for (const stat of [
    "EBulletArmorDamageReduction",
    "ETechArmorDamageReduction",
  ]) {
    const rule = venator.scaling_stats?.[stat] as
      | { scaling_stat?: unknown; scale?: unknown }
      | undefined;
    assert.equal(rule?.scaling_stat, "ETechPower");
    assert.equal(typeof rule?.scale, "number");
  }
  assert.equal(
    typeof venator.standard_level_up_upgrades?.MODIFIER_VALUE_TECH_POWER,
    "number",
  );
});

test("hero ability and item assets expose properties and upgrade data", async () => {
  const abilityPayload = await fetchJson(
    "/v1/assets/items/citadel_ability_chrono_pulse_grenade",
  );
  assert.ok(
    abilityPayload !== null &&
      typeof abilityPayload === "object" &&
      !Array.isArray(abilityPayload),
  );
  const ability = abilityPayload as {
    type?: unknown;
    properties?: unknown;
    upgrades?: unknown;
    image?: unknown;
    image_webp?: unknown;
  };
  assert.equal(ability.type, "ability");
  assert.equal(typeof ability.image, "string");
  assert.equal(typeof ability.image_webp, "string");
  assert.ok(
    ability.properties !== null &&
      typeof ability.properties === "object" &&
      !Array.isArray(ability.properties),
  );
  assert.ok(Array.isArray(ability.upgrades));

  const itemPayload = await fetchJson("/v1/assets/items/upgrade_crackshot");
  assert.ok(
    itemPayload !== null &&
      typeof itemPayload === "object" &&
      !Array.isArray(itemPayload),
  );
  const item = itemPayload as {
    type?: unknown;
    item_slot_type?: unknown;
    item_tier?: unknown;
    activation?: unknown;
    is_active_item?: unknown;
    properties?: unknown;
  };
  assert.equal(item.type, "upgrade");
  assert.equal(item.item_slot_type, "weapon");
  assert.equal(item.item_tier, 2);
  assert.equal(item.activation, "passive");
  assert.equal(item.is_active_item, false);
  assert.ok(
    item.properties !== null &&
      typeof item.properties === "object" &&
      !Array.isArray(item.properties),
  );
});

test("item assets expose direct upgrade component class names", async () => {
  const payload = await fetchJson("/v1/assets/items/upgrade_aoe_root");
  assert.ok(
    payload !== null &&
      typeof payload === "object" &&
      !Array.isArray(payload),
  );
  const item = payload as { component_items?: unknown };
  assert.ok(Array.isArray(item.component_items));
  assert.ok(item.component_items.includes("upgrade_containment"));
});

test("latest Paradox build exposes its ability upgrade sequence", async () => {
  const payload = await fetchJson(
    "/v1/builds?build_id=684386&only_latest=true&limit=1",
  );
  assert.ok(Array.isArray(payload), "Expected an array of matching builds");
  assert.ok(payload.length > 0, "Expected build 684386 to be available");

  const build = payload[0] as {
    hero_build?: {
      details?: {
        ability_order?: {
          currency_changes?: {
            ability_id?: unknown;
            currency_type?: unknown;
            delta?: unknown;
          }[];
        };
      };
    };
  };
  const steps = build.hero_build?.details?.ability_order?.currency_changes;
  assert.ok(Array.isArray(steps), "Expected ability currency changes");
  assert.ok(steps.length > 0, "Expected at least one ability upgrade step");
  assert.equal(typeof steps[0].ability_id, "number");
  assert.equal(typeof steps[0].currency_type, "number");
  assert.equal(typeof steps[0].delta, "number");
});
