import type {
  SpiritProgressionPoint,
  SpiritPurchase,
  SpiritInvestmentTier,
} from "./spirit-progression";

export type CombatStatAxis =
  | "gun-damage"
  | "fire-rate"
  | "max-health"
  | "bullet-resist"
  | "spirit-resist"
  | "movement-speed"
  | "bullet-ehp"
  | "spirit-ehp"
  | "ability-property";

const combatStatAxes = new Set<string>([
  "gun-damage",
  "fire-rate",
  "max-health",
  "bullet-resist",
  "spirit-resist",
  "movement-speed",
  "bullet-ehp",
  "spirit-ehp",
  "ability-property",
]);

export function isCombatStatAxis(value: string): value is CombatStatAxis {
  return combatStatAxes.has(value);
}

export type CombatStatContribution = {
  id: string;
  name: string;
  value: number;
  conditionalValue: number;
};

export type CombatStatPoint = {
  souls: number;
  value: number;
  conditionalValue: number;
  contributions: CombatStatContribution[];
  purchases: string[];
  boons: number;
  itemSlots: number;
  activeItemSlots: number;
};

export type CombatStatRules = {
  startingStats: {
    maxHealth?: number;
    movementSpeed?: number;
    techRange?: number;
  };
  perBoon: {
    bulletDamage: number;
    maxHealth: number;
    spiritPower: number;
    bulletResist: number;
    spiritResist: number;
  };
  scalingStats: Record<string, { scalingStat: string; scale: number }>;
  investments: Record<"weapon" | "vitality" | "spirit", SpiritInvestmentTier[]>;
  weapon: {
    bulletDamage: number;
    burst: number;
    intraBurst: number;
    cycle: number;
  } | null;
};

export type StatModifierMap = Record<string, number>;

const itemModifierTypes = new Set([
  "MODIFIER_VALUE_WEAPON_DAMAGE_INCREASE",
  "MODIFIER_VALUE_FIRE_RATE",
  "MODIFIER_VALUE_HEALTH_MAX",
  "MODIFIER_VALUE_HEALTH_MAX_PERCENT",
  "MODIFIER_VALUE_BASE_HEALTH_PERCENT",
  "MODIFIER_VALUE_BULLET_ARMOR_DAMAGE_RESIST",
  "MODIFIER_VALUE_TECH_RESIST",
  "MODIFIER_VALUE_MOVEMENT_SPEED_MAX",
  "MODIFIER_VALUE_TECH_POWER",
  "MODIFIER_VALUE_TECH_POWER_PERCENT",
  "MODIFIER_VALUE_TECH_RANGE_PERCENT",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numericValue(value: unknown): number | undefined {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseFloat(value)
        : Number.NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

function statValue(value: unknown): number | undefined {
  return numericValue(isRecord(value) ? value.value : value);
}

export function combatStatRulesFromHero(
  hero: {
    startingStats: Record<string, unknown>;
    standardLevelUpUpgrades: Record<string, unknown>;
    scalingStats: Record<string, unknown>;
    costBonuses: Record<string, unknown>;
  },
  weaponAsset: Record<string, unknown> | null,
): CombatStatRules {
  const startingStats: CombatStatRules["startingStats"] = {};
  const maxHealth = statValue(hero.startingStats.max_health);
  const movementSpeed = statValue(hero.startingStats.max_move_speed);
  const techRange = statValue(hero.startingStats.tech_range);
  if (maxHealth !== undefined) {
    startingStats.maxHealth = maxHealth;
  }
  if (movementSpeed !== undefined) {
    startingStats.movementSpeed = movementSpeed;
  }
  if (techRange !== undefined) {
    startingStats.techRange = techRange;
  }

  const scalingStats: CombatStatRules["scalingStats"] = {};
  for (const [stat, value] of Object.entries(hero.scalingStats)) {
    if (!isRecord(value) || typeof value.scaling_stat !== "string") {
      continue;
    }
    const scale = numericValue(value.scale);
    if (scale !== undefined) {
      scalingStats[stat] = {
        scalingStat: value.scaling_stat,
        scale,
      };
    }
  }

  const investments: CombatStatRules["investments"] = {
    weapon: [],
    vitality: [],
    spirit: [],
  };
  for (const slot of ["weapon", "vitality", "spirit"] as const) {
    const tiers = hero.costBonuses[slot];
    if (!Array.isArray(tiers)) {
      continue;
    }
    investments[slot] = tiers.flatMap((tier) => {
      if (!isRecord(tier)) {
        return [];
      }
      const souls = numericValue(tier.gold_threshold);
      const bonus = numericValue(tier.bonus);
      return souls === undefined || bonus === undefined
        ? []
        : [{ souls, bonus }];
    });
  }

  const weaponInfo = isRecord(weaponAsset?.weapon_info)
    ? weaponAsset.weapon_info
    : null;
  const weaponBulletDamage = numericValue(weaponInfo?.bullet_damage);
  const cycle = numericValue(weaponInfo?.cycle_time);
  const weapon =
    weaponInfo && weaponBulletDamage !== undefined && cycle !== undefined
      ? {
          bulletDamage: weaponBulletDamage,
          burst: numericValue(weaponInfo.burst_shot_count) ?? 1,
          intraBurst:
            numericValue(weaponInfo.intra_burst_cycle_time) ?? 0,
          cycle,
        }
      : null;

  return {
    startingStats,
    perBoon: {
      bulletDamage:
        numericValue(
          hero.standardLevelUpUpgrades
            .MODIFIER_VALUE_BASE_BULLET_DAMAGE_FROM_LEVEL,
        ) ?? 0,
      maxHealth:
        numericValue(
          hero.standardLevelUpUpgrades.MODIFIER_VALUE_BASE_HEALTH_FROM_LEVEL,
        ) ?? 0,
      spiritPower:
        numericValue(hero.standardLevelUpUpgrades.MODIFIER_VALUE_TECH_POWER) ??
        0,
      bulletResist:
        numericValue(
          hero.standardLevelUpUpgrades
            .MODIFIER_VALUE_BULLET_ARMOR_DAMAGE_RESIST,
        ) ?? 0,
      spiritResist:
        numericValue(hero.standardLevelUpUpgrades.MODIFIER_VALUE_TECH_RESIST) ??
        0,
    },
    scalingStats,
    investments,
    weapon,
  };
}

export function itemStatModifiersFromAsset(
  asset: Record<string, unknown>,
  sectionTypes: readonly string[],
): StatModifierMap {
  const properties = asset.properties;
  const tooltipSections = asset.tooltip_sections;
  if (!isRecord(properties)) {
    return {};
  }
  if (!Array.isArray(tooltipSections)) {
    const hasTrackedModifiers = Object.values(properties).some(
      (property) =>
        isRecord(property) &&
        typeof property.provided_property_type === "string" &&
        itemModifierTypes.has(property.provided_property_type),
    );
    if (hasTrackedModifiers) {
      throw new Error(
        "API data does not classify the item's stat modifiers.",
      );
    }
    return {};
  }

  const propertyNames = new Set<string>();
  for (const section of tooltipSections) {
    if (
      !isRecord(section) ||
      typeof section.section_type !== "string" ||
      !sectionTypes.includes(section.section_type) ||
      !Array.isArray(section.section_attributes)
    ) {
      continue;
    }
    for (const attributes of section.section_attributes) {
      if (!isRecord(attributes)) {
        continue;
      }
      for (const field of [
        "properties",
        "elevated_properties",
        "important_properties",
      ]) {
        const values = attributes[field];
        if (Array.isArray(values)) {
          for (const value of values) {
            if (typeof value === "string") {
              propertyNames.add(value);
            }
          }
        }
      }
    }
  }

  const modifiers: StatModifierMap = {};
  for (const name of propertyNames) {
    const property = properties[name];
    if (
      !isRecord(property) ||
      typeof property.provided_property_type !== "string" ||
      !itemModifierTypes.has(property.provided_property_type)
    ) {
      continue;
    }
    const value = numericValue(property.value);
    if (value === undefined) {
      throw new Error(
        `API data has a non-numeric item modifier (${name}).`,
      );
    }
    modifiers[property.provided_property_type] =
      (modifiers[property.provided_property_type] ?? 0) + value;
  }
  return modifiers;
}

function investmentBonus(
  tiers: readonly SpiritInvestmentTier[],
  souls: number,
): number {
  let bonus = 0;
  for (const tier of tiers) {
    if (tier.souls <= souls) {
      bonus = tier.bonus;
    }
  }
  return bonus;
}

type StatSource = {
  id: string;
  name: string;
  boons?: number;
  investment?: { slot: "weapon" | "vitality" | "spirit"; bonus: number };
  item?: SpiritPurchase;
  base?: boolean;
  conditional?: boolean;
};

export type AbilityPropertyScale = {
  baseValue: number;
  statScale: number;
  scalingStat: "ETechPower" | "ETechRange" | "EWeaponPower";
};

function isSupportedAbilityScalingStat(
  value: unknown,
): value is AbilityPropertyScale["scalingStat"] {
  return ["ETechPower", "ETechRange", "EWeaponPower"].includes(
    typeof value === "string" ? value : "",
  );
}

export function getAbilityPropertyScale(
  asset: Record<string, unknown>,
  propertyKey: string,
): AbilityPropertyScale | string {
  const properties = asset.properties;
  const property = isRecord(properties) ? properties[propertyKey] : undefined;
  if (!isRecord(property)) {
    return "The selected ability property is unavailable.";
  }
  const baseValue = numericValue(property.value);
  if (baseValue === undefined) {
    return "The selected ability property has no numeric base value.";
  }
  const scaleFunction = property.scale_function;
  if (!isRecord(scaleFunction)) {
    return "This ability property does not scale with a supported stat.";
  }
  const scalingStat = scaleFunction.specific_stat_scale_type;
  const statScale = numericValue(scaleFunction.stat_scale);
  if (
    !isSupportedAbilityScalingStat(scalingStat) ||
    statScale === undefined ||
    (scalingStat === "EWeaponPower" &&
      scaleFunction.class_name !== "scale_function_kinetic_carbine_damage")
  ) {
    return "This ability property's scaling formula is not supported yet.";
  }
  return {
    baseValue,
    statScale,
    scalingStat,
  };
}

export function getScalableAbilityPropertyKeys(
  asset: Record<string, unknown>,
): string[] {
  const properties = asset.properties;
  if (!isRecord(properties)) {
    return [];
  }
  return Object.keys(properties).filter(
    (key) => typeof getAbilityPropertyScale(asset, key) !== "string",
  );
}

function calculateValue(
  axis: CombatStatAxis,
  rules: CombatStatRules,
  sources: readonly StatSource[],
  abilityScale?: AbilityPropertyScale,
): number {
  const hasBase = sources.some((source) => source.base);
  const boons = sources.reduce((total, source) => total + (source.boons ?? 0), 0);
  const investment = {
    weapon: 0,
    vitality: 0,
    spirit: 0,
  };
  const modifiers: StatModifierMap = {};
  for (const source of sources) {
    if (source.investment) {
      investment[source.investment.slot] += source.investment.bonus;
    }
    if (!source.item) {
      continue;
    }
    const sourceModifiers = source.conditional
      ? source.item.conditionalStatModifiers
      : source.item.statModifiers;
    for (const [key, value] of Object.entries(sourceModifiers ?? {})) {
      modifiers[key] = (modifiers[key] ?? 0) + value;
    }
  }
  const spiritPower =
    (boons * rules.perBoon.spiritPower +
      investment.spirit +
      (modifiers.MODIFIER_VALUE_TECH_POWER ?? 0)) *
    (1 + (modifiers.MODIFIER_VALUE_TECH_POWER_PERCENT ?? 0) / 100);
  const weaponDamagePercent =
    investment.weapon +
    (modifiers.MODIFIER_VALUE_WEAPON_DAMAGE_INCREASE ?? 0);
  const baseHealth =
    (hasBase ? rules.startingStats.maxHealth ?? 0 : 0) +
    boons * rules.perBoon.maxHealth;
  const maxHealth =
    (baseHealth *
      (1 +
        ((investment.vitality +
          (modifiers.MODIFIER_VALUE_BASE_HEALTH_PERCENT ?? 0)) /
          100)) +
      (modifiers.MODIFIER_VALUE_HEALTH_MAX ?? 0)) *
    (1 + (modifiers.MODIFIER_VALUE_HEALTH_MAX_PERCENT ?? 0) / 100);
  const resist = (base: number, scalingStat: string, modifier: string) => {
    const spiritScale = rules.scalingStats[scalingStat];
    const scaledSpirit =
      spiritScale?.scalingStat === "ETechPower"
        ? spiritPower * spiritScale.scale
        : 0;
    const resistSources = [
      boons * base + scaledSpirit,
      ...Object.values(
        sourcesByModifier(sources, modifier),
      ),
    ];
    return 1 - resistSources.reduce(
      (remaining, source) => remaining * (1 - source / 100),
      1,
    );
  };

  switch (axis) {
    case "gun-damage": {
      if (!rules.weapon) {
        throw new Error("The hero's primary weapon data is unavailable.");
      }
      const scaling = rules.scalingStats.EBulletDamage;
      const spiritScale =
        scaling?.scalingStat === "ETechPower"
          ? spiritPower * scaling.scale
          : 0;
      return (
        (rules.weapon.bulletDamage +
          boons * rules.perBoon.bulletDamage +
          spiritScale) *
        (1 + weaponDamagePercent / 100)
      );
    }
    case "fire-rate": {
      if (!rules.weapon || rules.weapon.cycle <= 0) {
        throw new Error("The hero's primary weapon timing data is unavailable.");
      }
      const scaling = rules.scalingStats.EFireRate;
      const fireRatePercent = Math.max(
        -50,
        (modifiers.MODIFIER_VALUE_FIRE_RATE ?? 0) +
          (scaling?.scalingStat === "ETechPower"
            ? spiritPower * scaling.scale
            : 0),
      );
      const speed = 1 + fireRatePercent / 100;
      return (
        rules.weapon.burst /
        (rules.weapon.burst * (rules.weapon.intraBurst / speed) +
          rules.weapon.cycle / speed)
      );
    }
    case "max-health":
      return maxHealth;
    case "bullet-resist":
      return (
        resist(
          rules.perBoon.bulletResist,
          "EBulletArmorDamageReduction",
          "MODIFIER_VALUE_BULLET_ARMOR_DAMAGE_RESIST",
        ) * 100
      );
    case "spirit-resist":
      return (
        resist(
          rules.perBoon.spiritResist,
          "ETechArmorDamageReduction",
          "MODIFIER_VALUE_TECH_RESIST",
        ) * 100
      );
    case "movement-speed": {
      const scaling = rules.scalingStats.EMaxMoveSpeed;
      return (
        (hasBase ? rules.startingStats.movementSpeed ?? 0 : 0) +
        (modifiers.MODIFIER_VALUE_MOVEMENT_SPEED_MAX ?? 0) +
        (scaling?.scalingStat === "ETechPower"
          ? spiritPower * scaling.scale
          : 0)
      );
    }
    case "bullet-ehp":
    case "spirit-ehp": {
      const resistance =
        axis === "bullet-ehp"
          ? resist(
              rules.perBoon.bulletResist,
              "EBulletArmorDamageReduction",
              "MODIFIER_VALUE_BULLET_ARMOR_DAMAGE_RESIST",
            )
          : resist(
              rules.perBoon.spiritResist,
              "ETechArmorDamageReduction",
              "MODIFIER_VALUE_TECH_RESIST",
            );
      if (resistance >= 1) {
        throw new Error(
          "Effective health is undefined at 100% or greater resistance.",
        );
      }
      return maxHealth / (1 - resistance);
    }
    case "ability-property": {
      if (!abilityScale) {
        throw new Error("Select an ability property to calculate.");
      }
      if (abilityScale.scalingStat === "ETechPower") {
        return abilityScale.baseValue + abilityScale.statScale * spiritPower;
      }
      if (abilityScale.scalingStat === "ETechRange") {
        const techRange =
          (hasBase ? rules.startingStats.techRange ?? 1 : 0) *
          (1 + (modifiers.MODIFIER_VALUE_TECH_RANGE_PERCENT ?? 0) / 100);
        return abilityScale.baseValue + abilityScale.statScale * techRange;
      }
      const baseWeaponDamage = rules.weapon?.bulletDamage;
      if (baseWeaponDamage === undefined || baseWeaponDamage <= 0) {
        throw new Error(
          "The hero's primary weapon damage is unavailable for this ability property.",
        );
      }
      const weaponDamage = calculateValue("gun-damage", rules, sources);
      // The Carbine's weapon-power scale is a percentage of primary-weapon damage.
      return (
        abilityScale.baseValue +
        (abilityScale.statScale / 100) * weaponDamage
      );
    }
  }
}

function sourcesByModifier(
  sources: readonly StatSource[],
  modifier: string,
): Record<string, number> {
  return Object.fromEntries(
    sources.flatMap((source) => {
      const modifiers = source.conditional
        ? source.item?.conditionalStatModifiers
        : source.item?.statModifiers;
      const value = modifiers?.[modifier];
      return value ? [[source.id, value]] : [];
    }),
  );
}

function createSources(
  rules: CombatStatRules,
  point: SpiritProgressionPoint,
): StatSource[] {
  const sources: StatSource[] = [{ id: "hero-base", name: "Hero base", base: true }];
  if (point.boons > 0) {
    sources.push({
      id: "hero-boons",
      name: "Hero boons",
      boons: point.boons,
    });
  }
  for (const slot of ["weapon", "vitality", "spirit"] as const) {
    const souls =
      slot === "weapon"
        ? point.investedWeaponSouls
        : slot === "vitality"
          ? point.investedVitalitySouls
          : point.investedSpiritSouls;
    if (souls > 0 && rules.investments[slot].length === 0) {
      throw new Error(
        `The API did not provide ${slot} investment thresholds.`,
      );
    }
    const bonus = investmentBonus(rules.investments[slot], souls);
    if (bonus > 0) {
      sources.push({
        id: `${slot}-investment`,
        name: `${slot[0]?.toUpperCase()}${slot.slice(1)} investment`,
        investment: { slot, bonus },
      });
    }
  }
  for (const item of point.heldItems) {
    sources.push({ id: item.id, name: item.name, item });
  }
  return sources;
}

export function calculateCombatStatPoints(
  rules: CombatStatRules,
  points: readonly SpiritProgressionPoint[],
  axis: CombatStatAxis,
  abilityScale?: AbilityPropertyScale,
): CombatStatPoint[] {
  if (
    ["max-health", "bullet-ehp", "spirit-ehp"].includes(axis) &&
    rules.startingStats.maxHealth === undefined
  ) {
    throw new Error("The hero's starting max health is unavailable.");
  }
  if (
    axis === "movement-speed" &&
    rules.startingStats.movementSpeed === undefined
  ) {
    throw new Error("The hero's starting movement speed is unavailable.");
  }

  return points.map((point) => {
    const sources = createSources(rules, point);
    const contributions: CombatStatContribution[] = [];
    let activeSources: StatSource[] = [];
    let previousValue = 0;
    for (const source of sources) {
      activeSources = [...activeSources, source];
      const value = calculateValue(axis, rules, activeSources, abilityScale);
      contributions.push({
        id: source.id,
        name: source.name,
        value: value - previousValue,
        conditionalValue: 0,
      });
      previousValue = value;
    }
    let conditionalValue = previousValue;
    for (const item of point.heldItems) {
      if (Object.keys(item.conditionalStatModifiers ?? {}).length === 0) {
        continue;
      }
      const conditionalSource: StatSource = {
        id: `${item.id}-conditional`,
        name: item.name,
        item,
        conditional: true,
      };
      activeSources = [...activeSources, conditionalSource];
      const value = calculateValue(axis, rules, activeSources, abilityScale);
      contributions.push({
        id: conditionalSource.id,
        name: conditionalSource.name,
        value: 0,
        conditionalValue: value - conditionalValue,
      });
      conditionalValue = value;
    }
    return {
      souls: point.souls,
      value: previousValue,
      conditionalValue,
      contributions,
      purchases: point.purchases,
      boons: point.boons,
      itemSlots: point.itemSlots,
      activeItemSlots: point.activeItemSlots,
    };
  });
}
