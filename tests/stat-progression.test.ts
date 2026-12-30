import assert from "node:assert/strict";
import { test } from "node:test";

import {
  calculateSpiritProgression,
  type SpiritProgressionRules,
  type SpiritPurchase,
} from "../src/spirit-progression.ts";
import {
  calculateCombatStatPoints,
  getAbilityPropertyScale,
  getScalableAbilityPropertyKeys,
  itemStatModifiersFromAsset,
  type CombatStatRules,
} from "../src/stat-progression.ts";

const spiritRules: SpiritProgressionRules = {
  startingSouls: 600,
  spiritPowerPerBoon: 0,
  boonThresholds: [],
  spiritInvestmentTiers: [],
};

function purchase(overrides: Partial<SpiritPurchase>): SpiritPurchase {
  return {
    id: "item",
    name: "Test item",
    price: 800,
    itemSlotType: "weapon",
    flatSpiritPower: 0,
    percentSpiritPower: 0,
    included: true,
    ...overrides,
  };
}

function rules(overrides: Partial<CombatStatRules> = {}): CombatStatRules {
  return {
    startingStats: {
      maxHealth: 100,
      movementSpeed: 6,
      techRange: 1,
    },
    perBoon: {
      bulletDamage: 0,
      maxHealth: 0,
      spiritPower: 0,
      bulletResist: 0,
      spiritResist: 0,
    },
    scalingStats: {},
    investments: {
      weapon: [],
      vitality: [],
      spirit: [],
    },
    weapon: {
      bulletDamage: 10,
      burst: 1,
      intraBurst: 0,
      cycle: 1,
    },
    ...overrides,
  };
}

test("bullet damage is attributed to the hero, weapon investment, and each item", () => {
  const progression = calculateSpiritProgression(
    spiritRules,
    1400,
    [
      purchase({
        statModifiers: { MODIFIER_VALUE_WEAPON_DAMAGE_INCREASE: 20 },
      }),
    ],
  );
  const points = calculateCombatStatPoints(
    rules({
      investments: {
        weapon: [{ souls: 800, bonus: 10 }],
        vitality: [],
        spirit: [],
      },
    }),
    progression.points,
    "gun-damage",
  );
  const finalPoint = points.at(-1);

  assert.ok(finalPoint);
  assert.ok(Math.abs(finalPoint.value - 13) < 1e-9);
  assert.deepEqual(
    finalPoint.contributions.map(({ name, value }) => ({ name, value })),
    [
      { name: "Hero base", value: 10 },
      { name: "Weapon investment", value: 1 },
      { name: "Test item", value: 2 },
    ],
  );
});

test("health and resistance effects are represented as item contribution areas", () => {
  const progression = calculateSpiritProgression(
    spiritRules,
    1400,
    [
      purchase({
        itemSlotType: null,
        statModifiers: {
          MODIFIER_VALUE_HEALTH_MAX: 20,
          MODIFIER_VALUE_BULLET_ARMOR_DAMAGE_RESIST: 20,
        },
        conditionalStatModifiers: {
          MODIFIER_VALUE_BULLET_ARMOR_DAMAGE_RESIST: 10,
        },
      }),
    ],
  );
  const combatRules = rules();
  const healthPoint = calculateCombatStatPoints(
    combatRules,
    progression.points,
    "max-health",
  ).at(-1);
  const ehpPoint = calculateCombatStatPoints(
    combatRules,
    progression.points,
    "bullet-ehp",
  ).at(-1);
  const resistPoint = calculateCombatStatPoints(
    combatRules,
    progression.points,
    "bullet-resist",
  ).at(-1);

  assert.equal(healthPoint?.value, 120);
  assert.equal(ehpPoint?.value, 150);
  assert.ok(Math.abs((resistPoint?.value ?? 0) - 20) < 1e-9);
  assert.ok(Math.abs((resistPoint?.conditionalValue ?? 0) - 28) < 1e-9);
  assert.ok(Math.abs((ehpPoint?.conditionalValue ?? 0) - 166.6666666667) < 1e-8);
  assert.ok(
    Math.abs(
      (ehpPoint?.contributions.find((entry) => entry.id === "item-conditional")
        ?.conditionalValue ?? 0) - 16.6666666667,
    ) < 1e-8,
  );
});

test("max health applies base health, Vitality investment, and item percentages", () => {
  const progression = calculateSpiritProgression(
    spiritRules,
    1400,
    [
      purchase({
        itemSlotType: "vitality",
        statModifiers: {
          MODIFIER_VALUE_HEALTH_MAX: 50,
          MODIFIER_VALUE_BASE_HEALTH_PERCENT: 5,
          MODIFIER_VALUE_HEALTH_MAX_PERCENT: 20,
        },
      }),
    ],
  );
  const points = calculateCombatStatPoints(
    rules({
      investments: {
        weapon: [],
        vitality: [{ souls: 800, bonus: 10 }],
        spirit: [],
      },
    }),
    progression.points,
    "max-health",
  );

  assert.equal(points.at(-1)?.value, 198);
});

test("fire rate combines item bonuses with the hero weapon timing", () => {
  const progression = calculateSpiritProgression(
    spiritRules,
    1400,
    [
      purchase({
        itemSlotType: null,
        statModifiers: { MODIFIER_VALUE_FIRE_RATE: 50 },
      }),
    ],
  );
  const points = calculateCombatStatPoints(
    rules(),
    progression.points,
    "fire-rate",
  );

  assert.equal(points[0]?.value, 1);
  assert.ok(Math.abs((points.at(-1)?.value ?? 0) - 1.5) < 1e-9);
});

test("item modifiers use innate and passive tooltip sections, not active sections", () => {
  const modifiers = itemStatModifiersFromAsset(
    {
      properties: {
        InnateDamage: {
          value: "12",
          provided_property_type: "MODIFIER_VALUE_WEAPON_DAMAGE_INCREASE",
        },
        PassiveFireRate: {
          value: "8",
          provided_property_type: "MODIFIER_VALUE_FIRE_RATE",
        },
        ActiveHealth: {
          value: "100",
          provided_property_type: "MODIFIER_VALUE_HEALTH_MAX",
        },
      },
      tooltip_sections: [
        {
          section_type: "innate",
          section_attributes: [{ properties: ["InnateDamage"] }],
        },
        {
          section_type: "passive",
          section_attributes: [{ properties: ["PassiveFireRate"] }],
        },
        {
          section_type: "active",
          section_attributes: [{ properties: ["ActiveHealth"] }],
        },
      ],
    },
    ["innate"],
  );

  assert.deepEqual(modifiers, {
    MODIFIER_VALUE_WEAPON_DAMAGE_INCREASE: 12,
  });
  assert.deepEqual(
    itemStatModifiersFromAsset(
      {
        properties: {
          PassiveFireRate: {
            value: "8",
            provided_property_type: "MODIFIER_VALUE_FIRE_RATE",
          },
        },
        tooltip_sections: [
          {
            section_type: "passive",
            section_attributes: [{ properties: ["PassiveFireRate"] }],
          },
        ],
      },
      ["passive", "conditional"],
    ),
    { MODIFIER_VALUE_FIRE_RATE: 8 },
  );
});

test("ability property scaling resolves Spirit Power-based API scales", () => {
  const scale = getAbilityPropertyScale(
    {
      properties: {
        Damage: {
          value: "45",
          scale_function: {
            specific_stat_scale_type: "ETechPower",
            stat_scale: 0.55,
          },
        },
      },
    },
    "Damage",
  );
  assert.deepEqual(scale, {
    baseValue: 45,
    statScale: 0.55,
    scalingStat: "ETechPower",
  });
  assert.equal(
    typeof getAbilityPropertyScale(
      {
        properties: {
          Cooldown: {
            value: "30",
            scale_function: {
              specific_stat_scale_type: "ETechCooldown",
              stat_scale: -1,
            },
          },
        },
      },
      "Cooldown",
    ),
    "string",
  );
  assert.equal(
    typeof getAbilityPropertyScale(
      { properties: { Charges: { value: "2" } } },
      "Charges",
    ),
    "string",
  );
  if (typeof scale === "string") {
    return;
  }

  const progression = calculateSpiritProgression(
    {
      ...spiritRules,
      spiritPowerPerBoon: 2,
      boonThresholds: [800],
    },
    1400,
    [
      purchase({
        itemSlotType: null,
        flatSpiritPower: 10,
        statModifiers: { MODIFIER_VALUE_TECH_POWER: 10 },
      }),
    ],
  );
  const combatRules = rules({
    perBoon: {
      bulletDamage: 0,
      maxHealth: 0,
      spiritPower: 2,
      bulletResist: 0,
      spiritResist: 0,
    },
  });
  const points = calculateCombatStatPoints(
    combatRules,
    progression.points,
    "ability-property",
    scale,
  );
  assert.ok(Math.abs((points.at(-1)?.value ?? 0) - 51.6) < 1e-9);
});

test("ability property choices omit static and unsupported properties", () => {
  const asset = {
    properties: {
      Constant: { value: "5" },
      Cooldown: {
        value: "30",
        scale_function: {
          class_name: "scale_function_single_stat",
          specific_stat_scale_type: "ETechCooldown",
          stat_scale: -1,
        },
      },
      CarbineDamage: {
        value: 5,
        scale_function: {
          class_name: "scale_function_kinetic_carbine_damage",
          specific_stat_scale_type: "EWeaponPower",
          stat_scale: 110,
        },
      },
      UnknownWeaponScale: {
        value: 2,
        scale_function: {
          class_name: "scale_function_single_stat",
          specific_stat_scale_type: "EWeaponPower",
          stat_scale: 0.5,
        },
      },
    },
  };

  assert.deepEqual(getScalableAbilityPropertyKeys(asset), ["CarbineDamage"]);
});

test("Kinetic Carbine damage scales with calculated weapon damage", () => {
  const minScale = getAbilityPropertyScale(
    {
      properties: {
        MinBonusBulletDamage: {
          value: 5,
          scale_function: {
            class_name: "scale_function_kinetic_carbine_damage",
            specific_stat_scale_type: "EWeaponPower",
            stat_scale: 10,
          },
        },
      },
    },
    "MinBonusBulletDamage",
  );
  const maxScale = getAbilityPropertyScale(
    {
      properties: {
        MaxBonusBulletDamage: {
          value: 5,
          scale_function: {
            class_name: "scale_function_kinetic_carbine_damage",
            specific_stat_scale_type: "EWeaponPower",
            stat_scale: 110,
          },
        },
      },
    },
    "MaxBonusBulletDamage",
  );
  if (typeof minScale === "string" || typeof maxScale === "string") {
    throw new Error("Expected supported Kinetic Carbine damage scales.");
  }

  const progression = calculateSpiritProgression(
    spiritRules,
    1400,
    [
      purchase({
        itemSlotType: null,
        statModifiers: { MODIFIER_VALUE_WEAPON_DAMAGE_INCREASE: 50 },
      }),
    ],
  );
  const minimum = calculateCombatStatPoints(
    rules(),
    progression.points,
    "ability-property",
    minScale,
  );
  const maximum = calculateCombatStatPoints(
    rules(),
    progression.points,
    "ability-property",
    maxScale,
  );

  assert.equal(minimum[0]?.value, 6);
  assert.equal(minimum.at(-1)?.value, 6.5);
  assert.equal(maximum[0]?.value, 16);
  assert.equal(maximum.at(-1)?.value, 21.5);
});
