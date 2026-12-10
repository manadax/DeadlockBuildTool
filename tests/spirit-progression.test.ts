import assert from "node:assert/strict";
import { test } from "node:test";

import {
  calculateSpiritProgression,
  conditionalSpiritModifiersFromAsset,
  getPurchaseReplacementCandidates,
  innateSpiritModifiersFromAsset,
  MAX_ACTIVE_ITEM_SLOTS,
  MAX_ITEM_SLOTS,
  type SpiritProgressionRules,
  type SpiritPurchase,
} from "../src/spirit-progression.ts";

const rules: SpiritProgressionRules = {
  startingSouls: 600,
  spiritPowerPerBoon: 2,
  boonThresholds: [800, 1100, 1500],
  spiritInvestmentTiers: [
    { souls: 800, bonus: 7 },
    { souls: 1600, bonus: 11 },
  ],
};

function purchase(overrides: Partial<SpiritPurchase>): SpiritPurchase {
  return {
    id: "item",
    name: "Spirit item",
    price: 800,
    itemSlotType: "spirit",
    flatSpiritPower: 0,
    percentSpiritPower: 0,
    included: true,
    ...overrides,
  };
}

test("Spirit Power combines boon, Spirit investment, flat, and percent bonuses", () => {
  const { points } = calculateSpiritProgression(rules, 800, [
    purchase({
      flatSpiritPower: 30,
      percentSpiritPower: 15,
    }),
  ]);
  const finalPoint = points.at(-1);

  assert.ok(finalPoint);
  assert.equal(finalPoint.boons, 1);
  assert.equal(finalPoint.spiritInvestment, 7);
  assert.equal(finalPoint.flatItemSpiritPower, 30);
  assert.equal(finalPoint.percentItemSpiritPower, 15);
  assert.ok(Math.abs(finalPoint.spiritPower - 44.85) < 1e-9);
});

test("boons can change Spirit Power between purchases", () => {
  const { points } = calculateSpiritProgression(rules, 1500, []);

  assert.deepEqual(
    points.map(({ souls, boons, spiritPower }) => ({
      souls,
      boons,
      spiritPower,
    })),
    [
      { souls: 600, boons: 0, spiritPower: 0 },
      { souls: 800, boons: 1, spiritPower: 2 },
      { souls: 1100, boons: 2, spiritPower: 4 },
      { souls: 1500, boons: 3, spiritPower: 6 },
    ],
  );
});

test("skipped optional items do not spend souls or block later build items", () => {
  const { points } = calculateSpiritProgression(rules, 1600, [
    purchase({ id: "first", name: "First item" }),
    purchase({
      id: "optional",
      name: "Optional item",
      included: false,
    }),
    purchase({
      id: "last",
      name: "Last item",
      itemSlotType: "weapon",
    }),
  ]);

  assert.deepEqual(
    points
      .filter((point) => point.purchases.length > 0)
      .map(({ souls, purchases }) => ({ souls, purchases })),
    [
      { souls: 800, purchases: ["First item"] },
      { souls: 1600, purchases: ["Last item"] },
    ],
  );
});

test("purchases beyond the net-worth budget are not included", () => {
  const { points } = calculateSpiritProgression(rules, 1200, [
    purchase({ id: "first", name: "First item" }),
    purchase({
      id: "second",
      name: "Second item",
      itemSlotType: "weapon",
    }),
  ]);

  assert.equal(points.at(-1)?.souls, 1200);
  assert.deepEqual(
    points.flatMap((point) => point.purchases),
    ["First item"],
  );
});

test("a budget below starting net worth is rejected", () => {
  assert.throws(
    () => calculateSpiritProgression(rules, 599, []),
    /at least 600/,
  );
});

test("upgrading replaces the old item and charges only the price difference", () => {
  const { points } = calculateSpiritProgression(rules, 6400, [
    purchase({
      id: "slowing-hex",
      name: "Slowing Hex",
      className: "upgrade_containment",
      price: 1600,
      flatSpiritPower: 5,
    }),
    purchase({
      id: "vortex-web",
      name: "Vortex Web",
      price: 6400,
      componentItemClassNames: ["upgrade_containment"],
      flatSpiritPower: 10,
    }),
  ]);
  const itemEvents = points.filter((point) => point.purchases.length > 0);

  assert.deepEqual(
    itemEvents.map(({ souls, itemSlots, flatItemSpiritPower, purchases }) => ({
      souls,
      itemSlots,
      flatItemSpiritPower,
      purchases,
    })),
    [
      {
        souls: 1600,
        itemSlots: 1,
        flatItemSpiritPower: 5,
        purchases: ["Slowing Hex"],
      },
      {
        souls: 6400,
        itemSlots: 1,
        flatItemSpiritPower: 10,
        purchases: ["Upgraded Slowing Hex to Vortex Web (+4800)"],
      },
    ],
  );
});

test("a manual slot replacement pays full price, even across item categories", () => {
  const { points } = calculateSpiritProgression(rules, 2400, [
    purchase({
      id: "weapon",
      name: "Weapon item",
      itemSlotType: "weapon",
    }),
    purchase({
      id: "spirit-upgrade",
      name: "Spirit upgrade",
      price: 1600,
      replaceItemId: "weapon",
    }),
  ]);
  assert.equal(
    points.flatMap((point) => point.purchases).at(-1),
    "Replaced Weapon item with Spirit upgrade (1600)",
  );
  assert.equal(points.at(-1)?.itemSlots, 1);
});

test("a multi-component recipe consumes each held component and discounts both", () => {
  const { points } = calculateSpiritProgression(rules, 4000, [
    purchase({
      id: "long-range",
      name: "Long Range",
      className: "upgrade_long_range",
      price: 1600,
      flatSpiritPower: 5,
    }),
    purchase({
      id: "high-velocity",
      name: "High-Velocity Rounds",
      className: "upgrade_high_velocity_mag",
      price: 800,
      flatSpiritPower: 3,
    }),
    purchase({
      id: "sharpshooter",
      name: "Sharpshooter",
      price: 3200,
      componentItemClassNames: [
        "upgrade_long_range",
        "upgrade_high_velocity_mag",
      ],
      flatSpiritPower: 10,
    }),
  ]);

  assert.deepEqual(
    points
      .filter((point) => point.purchases.length > 0)
      .map(({ souls, itemSlots, flatItemSpiritPower, purchases }) => ({
        souls,
        itemSlots,
        flatItemSpiritPower,
        purchases,
      })),
    [
      {
        souls: 1600,
        itemSlots: 1,
        flatItemSpiritPower: 5,
        purchases: ["Long Range"],
      },
      {
        souls: 2400,
        itemSlots: 2,
        flatItemSpiritPower: 8,
        purchases: ["High-Velocity Rounds"],
      },
      {
        souls: 3200,
        itemSlots: 1,
        flatItemSpiritPower: 10,
        purchases: [
          "Upgraded Long Range and High-Velocity Rounds to Sharpshooter (+800)",
        ],
      },
    ],
  );
});

test("a recipe discounts only components already held", () => {
  const { points } = calculateSpiritProgression(rules, 3200, [
    purchase({
      id: "long-range",
      name: "Long Range",
      className: "upgrade_long_range",
      price: 1600,
    }),
    purchase({
      id: "sharpshooter",
      name: "Sharpshooter",
      price: 3200,
      componentItemClassNames: [
        "upgrade_long_range",
        "upgrade_high_velocity_mag",
      ],
    }),
  ]);

  assert.equal(points.at(-1)?.souls, 3200);
  assert.equal(points.at(-1)?.itemSlots, 1);
  assert.equal(
    points.flatMap((point) => point.purchases).at(-1),
    "Upgraded Long Range to Sharpshooter (+1600)",
  );
});

test("manual replacement must refer to an item currently held", () => {
  assert.throws(
    () =>
      calculateSpiritProgression(rules, 2400, [
        purchase({
          id: "spirit-upgrade",
          name: "Spirit upgrade",
          price: 1600,
          replaceItemId: "missing-item",
        }),
      ]),
    /not currently held/,
  );
});

test("purchases stop at the 12-item limit until a prior item is replaced", () => {
  const purchases = Array.from({ length: MAX_ITEM_SLOTS + 1 }, (_, index) =>
    purchase({
      id: `item-${index}`,
      name: `Item ${index + 1}`,
      itemSlotType: "weapon",
    }),
  );
  const result = calculateSpiritProgression(rules, 20000, purchases);

  assert.equal(result.itemLimitReachedAt, "Item 13");
  assert.equal(result.points.at(-1)?.itemSlots, MAX_ITEM_SLOTS);
  assert.equal(
    result.points.flatMap((point) => point.purchases).length,
    MAX_ITEM_SLOTS,
  );
});

test("a fifth active item is blocked until an active item is replaced", () => {
  const purchases = Array.from({ length: MAX_ACTIVE_ITEM_SLOTS + 1 }, (_, index) =>
    purchase({
      id: `active-${index}`,
      name: `Active item ${index + 1}`,
      itemSlotType: "spirit",
      isActiveItem: true,
    }),
  );
  const result = calculateSpiritProgression(rules, 5000, purchases);

  assert.equal(result.itemLimitReachedAt, null);
  assert.equal(result.activeItemLimitReachedAt, "Active item 5");
  assert.equal(result.points.at(-1)?.itemSlots, MAX_ACTIVE_ITEM_SLOTS);
  assert.equal(result.points.at(-1)?.activeItemSlots, MAX_ACTIVE_ITEM_SLOTS);
  assert.equal(
    result.points.flatMap((point) => point.purchases).length,
    MAX_ACTIVE_ITEM_SLOTS,
  );
});

test("active-item replacement choices only include currently held active items", () => {
  const inventory = [
    ...Array.from({ length: MAX_ACTIVE_ITEM_SLOTS }, (_, index) =>
      purchase({
        id: `active-${index}`,
        name: `Active item ${index + 1}`,
        isActiveItem: true,
      }),
    ),
    purchase({ id: "passive", name: "Passive item", isActiveItem: false }),
  ];
  const candidates = getPurchaseReplacementCandidates(
    purchase({ id: "fifth-active", isActiveItem: true }),
    inventory,
  );

  assert.deepEqual(
    candidates.map((item) => item.id),
    ["active-0", "active-1", "active-2", "active-3"],
  );
});

test("replacing a held active item allows a fifth active purchase", () => {
  const purchases = [
    ...Array.from({ length: MAX_ACTIVE_ITEM_SLOTS }, (_, index) =>
      purchase({
        id: `active-${index}`,
        name: `Active item ${index + 1}`,
        itemSlotType: "spirit",
        isActiveItem: true,
      }),
    ),
    purchase({
      id: "active-4",
      name: "Active item 5",
      itemSlotType: "spirit",
      isActiveItem: true,
      replaceItemId: "active-0",
    }),
  ];
  const result = calculateSpiritProgression(rules, 5000, purchases);

  assert.equal(result.activeItemLimitReachedAt, null);
  assert.equal(result.points.at(-1)?.itemSlots, MAX_ACTIVE_ITEM_SLOTS);
  assert.equal(result.points.at(-1)?.activeItemSlots, MAX_ACTIVE_ITEM_SLOTS);
  assert.equal(
    result.points.flatMap((point) => point.purchases).at(-1),
    "Replaced Active item 1 with Active item 5 (800)",
  );
});

test("replacing a passive item does not free an active item slot", () => {
  const purchases = [
    ...Array.from({ length: MAX_ACTIVE_ITEM_SLOTS }, (_, index) =>
      purchase({
        id: `active-${index}`,
        name: `Active item ${index + 1}`,
        itemSlotType: "spirit",
        isActiveItem: true,
      }),
    ),
    purchase({
      id: "passive",
      name: "Passive item",
      itemSlotType: "weapon",
      isActiveItem: false,
    }),
    purchase({
      id: "active-4",
      name: "Active item 5",
      itemSlotType: "spirit",
      isActiveItem: true,
      replaceItemId: "passive",
    }),
  ];
  const result = calculateSpiritProgression(rules, 5000, purchases);

  assert.equal(result.activeItemLimitReachedAt, "Active item 5");
  assert.equal(result.points.at(-1)?.itemSlots, MAX_ACTIVE_ITEM_SLOTS + 1);
  assert.equal(result.points.at(-1)?.activeItemSlots, MAX_ACTIVE_ITEM_SLOTS);
});

test("a later upgrade remains purchasable after an over-cap item is skipped", () => {
  const purchases = [
    ...Array.from({ length: MAX_ITEM_SLOTS }, (_, index) =>
      purchase({
        id: `item-${index}`,
        name: `Item ${index + 1}`,
        itemSlotType: "weapon",
      }),
    ),
    purchase({ id: "blocked", name: "Blocked item", itemSlotType: "weapon" }),
    purchase({
      id: "upgrade",
      name: "Upgrade",
      price: 1600,
      itemSlotType: "weapon",
      replaceItemId: "item-0",
    }),
  ];
  const result = calculateSpiritProgression(rules, 11200, purchases);

  assert.equal(result.itemLimitReachedAt, "Blocked item");
  assert.equal(result.points.at(-1)?.itemSlots, MAX_ITEM_SLOTS);
  assert.equal(
    result.points.flatMap((point) => point.purchases).at(-1),
    "Replaced Item 1 with Upgrade (1600)",
  );
});

test("conditional Spirit extraction excludes innate and unrelated properties", () => {
  const modifiers = conditionalSpiritModifiersFromAsset({
    properties: {
      InnateTechPower: {
        value: "20",
        provided_property_type: "MODIFIER_VALUE_TECH_POWER",
      },
      ConditionalTechPower: {
        value: "12",
        provided_property_type: "MODIFIER_VALUE_TECH_POWER",
      },
      ConditionalTechPowerPercent: {
        value: "8",
        provided_property_type: "MODIFIER_VALUE_TECH_POWER_PERCENT",
      },
    },
    tooltip_sections: [
      {
        section_type: "innate",
        section_attributes: [
          { properties: ["InnateTechPower"] },
        ],
      },
      {
        section_type: "passive",
        section_attributes: [
          {
            properties: ["ConditionalTechPower"],
            elevated_properties: ["ConditionalTechPowerPercent"],
          },
        ],
      },
    ],
  });

  assert.deepEqual(modifiers, { flat: 12, percent: 8, error: null });
});

test("Spirit progression includes a separate conditional-assumed value", () => {
  const { points } = calculateSpiritProgression(rules, 800, [
    purchase({
      flatSpiritPower: 30,
      percentSpiritPower: 10,
      conditionalFlatSpiritPower: 20,
      conditionalPercentSpiritPower: 5,
    }),
  ]);

  const finalPoint = points.at(-1);
  assert.ok(finalPoint);
  assert.ok(Math.abs(finalPoint.spiritPower - 42.9) < 1e-9);
  assert.equal(finalPoint.conditionalFlatItemSpiritPower, 20);
  assert.equal(finalPoint.conditionalPercentItemSpiritPower, 5);
  assert.ok(Math.abs(finalPoint.conditionalSpiritPower - 67.85) < 1e-9);
  assert.deepEqual(
    finalPoint.spiritPowerContributions.map(
      ({ name, spiritPower, conditionalSpiritPower }) => ({
        name,
        spiritPower,
        conditionalSpiritPower,
      }),
    ),
    [
      {
        name: "Hero boons",
        spiritPower: 2,
        conditionalSpiritPower: 0,
      },
      {
        name: "Spirit investment",
        spiritPower: 7,
        conditionalSpiritPower: 0,
      },
      {
        name: "Spirit item",
        spiritPower: 33.9,
        conditionalSpiritPower: 24.95,
      },
    ],
  );
});

test("item extraction reads only innate flat and percentage Spirit modifiers", () => {
  const modifiers = innateSpiritModifiersFromAsset({
    properties: {
      TechPower: {
        value: "30",
        provided_property_type: "MODIFIER_VALUE_TECH_POWER",
      },
      TechPowerPercent: {
        value: "15",
        provided_property_type: "MODIFIER_VALUE_TECH_POWER_PERCENT",
      },
      ActiveTechPower: {
        value: "50",
        provided_property_type: "MODIFIER_VALUE_TECH_POWER",
      },
    },
    tooltip_sections: [
      {
        section_type: "innate",
        section_attributes: [
          {
            properties: ["TechPower"],
            elevated_properties: ["TechPowerPercent"],
          },
        ],
      },
      {
        section_type: "active",
        section_attributes: [{ properties: ["ActiveTechPower"] }],
      },
    ],
  });

  assert.deepEqual(modifiers, { flat: 30, percent: 15, error: null });
});

test("item extraction reports unclassified Spirit modifiers", () => {
  const modifiers = innateSpiritModifiersFromAsset({
    properties: {
      TechPower: {
        value: "30",
        provided_property_type: "MODIFIER_VALUE_TECH_POWER",
      },
    },
  });

  assert.equal(modifiers.error, "API data does not identify whether its Spirit stats are innate.");
});
