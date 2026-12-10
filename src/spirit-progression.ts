// Match data empirically places the boon thresholds 600 above API required_gold.
export const STARTING_SOULS = 600;
export const MAX_ITEM_SLOTS = 12;
export const MAX_ACTIVE_ITEM_SLOTS = 4;

export type SpiritInvestmentTier = {
  souls: number;
  bonus: number;
};

export type SpiritProgressionRules = {
  startingSouls: number;
  spiritPowerPerBoon: number;
  boonThresholds: number[];
  spiritInvestmentTiers: SpiritInvestmentTier[];
};

export type SpiritPurchase = {
  id: string;
  name: string;
  className?: string | null;
  componentItemClassNames?: string[];
  price: number;
  itemSlotType: string | null;
  isActiveItem?: boolean;
  flatSpiritPower: number;
  percentSpiritPower: number;
  conditionalFlatSpiritPower?: number;
  conditionalPercentSpiritPower?: number;
  statModifiers?: Record<string, number>;
  conditionalStatModifiers?: Record<string, number>;
  included: boolean;
  replaceItemId?: string | null;
};

export type SpiritProgressionPoint = {
  souls: number;
  spiritPower: number;
  boons: number;
  spiritInvestment: number;
  investedSpiritSouls: number;
  flatItemSpiritPower: number;
  percentItemSpiritPower: number;
  conditionalFlatItemSpiritPower: number;
  conditionalPercentItemSpiritPower: number;
  conditionalSpiritPower: number;
  spiritPowerContributions: SpiritPowerContribution[];
  heldItems: SpiritPurchase[];
  investedWeaponSouls: number;
  investedVitalitySouls: number;
  itemSlots: number;
  activeItemSlots: number;
  purchases: string[];
};

export type SpiritPowerContribution = {
  id: string;
  name: string;
  spiritPower: number;
  conditionalSpiritPower: number;
};

export type PlannedSpiritPurchase = {
  purchase: SpiritPurchase;
  cost: number;
  componentPurchaseIds: string[];
  componentPurchaseNames: string[];
  replacedPurchaseIds: string[];
  replacedPurchaseNames: string[];
  itemSlotsAfterPurchase: number;
  activeItemSlotsAfterPurchase: number;
};

export type SpiritPurchasePlan = {
  purchases: PlannedSpiritPurchase[];
  totalCost: number;
  finalItemSlots: number;
  itemLimitReachedAt: string | null;
  activeItemLimitReachedAt: string | null;
  blockedPurchasePrice: number | null;
  blockedPurchaseIds: string[];
  activeItemLimitBlockedPurchaseIds: string[];
};

export type SpiritProgressionResult = {
  points: SpiritProgressionPoint[];
  itemLimitReachedAt: string | null;
  activeItemLimitReachedAt: string | null;
};

export type InnateSpiritModifiers = {
  flat: number;
  percent: number;
  error: string | null;
};

export function getPurchaseReplacementCandidates<
  T extends Pick<SpiritPurchase, "id" | "className" | "isActiveItem">,
>(
  purchase: Pick<
    SpiritPurchase,
    "className" | "componentItemClassNames" | "isActiveItem"
  >,
  inventory: readonly T[],
  maxItemSlots = MAX_ITEM_SLOTS,
  maxActiveItemSlots = MAX_ACTIVE_ITEM_SLOTS,
): T[] {
  const consumedComponents: T[] = [];
  for (const componentClassName of purchase.componentItemClassNames ?? []) {
    const component = inventory.find(
      (item) =>
        item.className === componentClassName &&
        !consumedComponents.some((candidate) => candidate.id === item.id),
    );
    if (component) {
      consumedComponents.push(component);
    }
  }
  const consumedIds = new Set(consumedComponents.map((item) => item.id));
  const replaceableItems = inventory.filter((item) => !consumedIds.has(item.id));
  const activeItems = replaceableItems.filter((item) => item.isActiveItem);
  if (
    purchase.isActiveItem &&
    activeItems.length >= maxActiveItemSlots
  ) {
    return activeItems;
  }
  return replaceableItems.length >= maxItemSlots ? replaceableItems : [];
}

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

export function innateSpiritModifiersFromAsset(
  asset: Record<string, unknown>,
): InnateSpiritModifiers {
  const properties = asset.properties;
  if (!isRecord(properties)) {
    return { flat: 0, percent: 0, error: null };
  }

  const modifierTypes = new Set([
    "MODIFIER_VALUE_TECH_POWER",
    "MODIFIER_VALUE_TECH_POWER_PERCENT",
  ]);
  const hasSpiritModifier = Object.values(properties).some(
    (property) =>
      isRecord(property) &&
      typeof property.provided_property_type === "string" &&
      modifierTypes.has(property.provided_property_type),
  );
  const tooltipSections = asset.tooltip_sections;
  if (!Array.isArray(tooltipSections)) {
    return hasSpiritModifier
      ? {
          flat: 0,
          percent: 0,
          error: "API data does not identify whether its Spirit stats are innate.",
        }
      : { flat: 0, percent: 0, error: null };
  }

  const innatePropertyNames = new Set<string>();
  for (const section of tooltipSections) {
    if (
      !isRecord(section) ||
      section.section_type !== "innate" ||
      !Array.isArray(section.section_attributes)
    ) {
      continue;
    }
    for (const attributes of section.section_attributes) {
      if (!isRecord(attributes)) {
        continue;
      }
      for (const key of [
        "properties",
        "elevated_properties",
        "important_properties",
      ]) {
        const names = attributes[key];
        if (Array.isArray(names)) {
          for (const name of names) {
            if (typeof name === "string") {
              innatePropertyNames.add(name);
            }
          }
        }
      }
    }
  }

  let flat = 0;
  let percent = 0;
  for (const name of innatePropertyNames) {
    const property = properties[name];
    if (
      !isRecord(property) ||
      typeof property.provided_property_type !== "string"
    ) {
      continue;
    }
    if (!modifierTypes.has(property.provided_property_type)) {
      continue;
    }
    const value = numericValue(property.value);
    if (value === undefined) {
      return {
        flat: 0,
        percent: 0,
        error: `API data has a non-numeric Spirit modifier (${name}).`,
      };
    }
    if (property.provided_property_type === "MODIFIER_VALUE_TECH_POWER") {
      flat += value;
    } else {
      percent += value;
    }
  }
  return { flat, percent, error: null };
}

export function conditionalSpiritModifiersFromAsset(
  asset: Record<string, unknown>,
): InnateSpiritModifiers {
  const properties = asset.properties;
  if (!isRecord(properties)) {
    return { flat: 0, percent: 0, error: null };
  }

  const modifierTypes = new Set([
    "MODIFIER_VALUE_TECH_POWER",
    "MODIFIER_VALUE_TECH_POWER_PERCENT",
  ]);
  const conditionalPropertyNames = new Set<string>();
  const tooltipSections = asset.tooltip_sections;
  if (Array.isArray(tooltipSections)) {
    for (const section of tooltipSections) {
      if (
        !isRecord(section) ||
          !["passive", "conditional"].includes(
            typeof section.section_type === "string"
              ? section.section_type
              : "",
          )
      ) {
        continue;
      }
      if (!Array.isArray(section.section_attributes)) {
        continue;
      }
      for (const attributes of section.section_attributes) {
        if (!isRecord(attributes)) {
          continue;
        }
        for (const key of [
          "properties",
          "elevated_properties",
          "important_properties",
        ]) {
          const names = attributes[key];
          if (Array.isArray(names)) {
            for (const name of names) {
              if (typeof name === "string") {
                conditionalPropertyNames.add(name);
              }
            }
          }
        }
      }
    }
  }

  let flat = 0;
  let percent = 0;
  for (const name of conditionalPropertyNames) {
    const property = properties[name];
    if (
      !isRecord(property) ||
      typeof property.provided_property_type !== "string"
    ) {
      continue;
    }
    if (!modifierTypes.has(property.provided_property_type)) {
      continue;
    }
    const value = numericValue(property.value);
    if (value === undefined) {
      return {
        flat: 0,
        percent: 0,
        error: `API data has a non-numeric conditional Spirit modifier (${name}).`,
      };
    }
    if (property.provided_property_type === "MODIFIER_VALUE_TECH_POWER") {
      flat += value;
    } else {
      percent += value;
    }
  }
  return { flat, percent, error: null };
}

export function planSpiritPurchases(
  purchases: readonly SpiritPurchase[],
  maxItemSlots = MAX_ITEM_SLOTS,
  maxActiveItemSlots = MAX_ACTIVE_ITEM_SLOTS,
): SpiritPurchasePlan {
  if (
    !Number.isSafeInteger(maxItemSlots) ||
    maxItemSlots < 1 ||
    !Number.isSafeInteger(maxActiveItemSlots) ||
    maxActiveItemSlots < 1
  ) {
    throw new RangeError("Item slot limit must be a positive whole number.");
  }

  const inventory = new Map<string, SpiritPurchase>();
  const plannedPurchases: PlannedSpiritPurchase[] = [];
  let totalCost = 0;
  let itemLimitReachedAt: string | null = null;
  let activeItemLimitReachedAt: string | null = null;
  let blockedPurchasePrice: number | null = null;
  const blockedPurchaseIds: string[] = [];
  const activeItemLimitBlockedPurchaseIds: string[] = [];

  for (const purchase of purchases) {
    if (!purchase.included) {
      continue;
    }
    if (!Number.isSafeInteger(purchase.price) || purchase.price <= 0) {
      throw new RangeError(`Purchase price is invalid for ${purchase.name}.`);
    }

    const componentPurchases: SpiritPurchase[] = [];
    for (const componentClassName of purchase.componentItemClassNames ?? []) {
      const component = Array.from(inventory.values()).find(
        (item) =>
          item.className === componentClassName &&
          !componentPurchases.some((candidate) => candidate.id === item.id),
      );
      if (component) {
        componentPurchases.push(component);
      }
    }

    const explicitlyReplacedPurchase = purchase.replaceItemId
      ? inventory.get(purchase.replaceItemId)
      : undefined;
    if (purchase.replaceItemId && !explicitlyReplacedPurchase) {
      throw new RangeError(
        `Replacement item for ${purchase.name} is not currently held.`,
      );
    }
    const replacedPurchases = [
      ...componentPurchases,
      ...(explicitlyReplacedPurchase &&
      !componentPurchases.some(
        (component) => component.id === explicitlyReplacedPurchase.id,
      )
        ? [explicitlyReplacedPurchase]
        : []),
    ];
    const componentIds = new Set(
      componentPurchases.map((item) => item.id),
    );
    const explicitlyReplacedNonComponent =
      explicitlyReplacedPurchase &&
      !componentIds.has(explicitlyReplacedPurchase.id)
        ? explicitlyReplacedPurchase
        : undefined;
    const remainingSlots = inventory.size - componentPurchases.length;
    const remainingActiveSlots = Array.from(inventory.values()).filter(
      (item) => item.isActiveItem && !componentIds.has(item.id),
    ).length;
    const activeSlotsAfterManualReplacement =
      remainingActiveSlots -
      (explicitlyReplacedNonComponent?.isActiveItem ? 1 : 0);
    const exceedsItemLimit =
      remainingSlots -
        (explicitlyReplacedNonComponent ? 1 : 0) +
        1 >
      maxItemSlots;
    const exceedsActiveItemLimit =
      Boolean(purchase.isActiveItem) &&
      activeSlotsAfterManualReplacement + 1 > maxActiveItemSlots;
    if (exceedsItemLimit || exceedsActiveItemLimit) {
      if (exceedsItemLimit) {
        itemLimitReachedAt ??= purchase.name;
      }
      if (exceedsActiveItemLimit) {
        activeItemLimitReachedAt ??= purchase.name;
        activeItemLimitBlockedPurchaseIds.push(purchase.id);
      }
      blockedPurchasePrice ??= purchase.price;
      blockedPurchaseIds.push(purchase.id);
      continue;
    }

    const componentCost = componentPurchases.reduce(
      (total, component) => total + component.price,
      0,
    );
    const cost = purchase.price - componentCost;
    if (!Number.isSafeInteger(cost) || cost <= 0) {
      throw new RangeError(
        `Upgrade cost for ${purchase.name} must exceed its held component cost.`,
      );
    }
    for (const replacedPurchase of replacedPurchases) {
      inventory.delete(replacedPurchase.id);
    }
    inventory.set(purchase.id, purchase);
    totalCost += cost;
    plannedPurchases.push({
      purchase,
      cost,
      componentPurchaseIds: componentPurchases.map((item) => item.id),
      componentPurchaseNames: componentPurchases.map((item) => item.name),
      replacedPurchaseIds: replacedPurchases.map((item) => item.id),
      replacedPurchaseNames: replacedPurchases.map((item) => item.name),
      itemSlotsAfterPurchase: inventory.size,
      activeItemSlotsAfterPurchase: Array.from(inventory.values()).filter(
        (item) => item.isActiveItem,
      ).length,
    });
  }

  return {
    purchases: plannedPurchases,
    totalCost,
    finalItemSlots: inventory.size,
    itemLimitReachedAt,
    activeItemLimitReachedAt,
    blockedPurchasePrice,
    blockedPurchaseIds,
    activeItemLimitBlockedPurchaseIds,
  };
}

export function calculateSpiritProgression(
  rules: SpiritProgressionRules,
  netWorthBudget: number,
  purchases: readonly SpiritPurchase[],
): SpiritProgressionResult {
  if (
    !Number.isSafeInteger(netWorthBudget) ||
    netWorthBudget < rules.startingSouls
  ) {
    throw new RangeError(
      `Net worth budget must be a whole number of at least ${rules.startingSouls}.`,
    );
  }

  const plan = planSpiritPurchases(purchases);
  const scheduledPurchases: {
    souls: number;
    step: PlannedSpiritPurchase;
  }[] = [];
  let netWorth = rules.startingSouls;
  let totalSpent = 0;
  for (const step of plan.purchases) {
    const purchaseSouls = Math.max(netWorth, totalSpent + step.cost);
    if (purchaseSouls > netWorthBudget) {
      break;
    }
    scheduledPurchases.push({ souls: purchaseSouls, step });
    netWorth = purchaseSouls;
    totalSpent += step.cost;
  }

  const purchaseEvents = new Map<number, PlannedSpiritPurchase[]>();
  for (const event of scheduledPurchases) {
    const atSouls = purchaseEvents.get(event.souls) ?? [];
    atSouls.push(event.step);
    purchaseEvents.set(event.souls, atSouls);
  }

  const eventSouls = new Set<number>([
    rules.startingSouls,
    netWorthBudget,
    ...rules.boonThresholds.filter(
      (souls) => souls >= rules.startingSouls && souls <= netWorthBudget,
    ),
    ...scheduledPurchases.map((event) => event.souls),
  ]);
  const sortedEventSouls = Array.from(eventSouls).sort((a, b) => a - b);
  const heldPurchases = new Map<string, SpiritPurchase>();
  let investedSpiritSouls = 0;
  let investedWeaponSouls = 0;
  let investedVitalitySouls = 0;
  let nextPurchase = 0;

  const points = sortedEventSouls.map((souls) => {
    const purchasesAtPoint = purchaseEvents.get(souls) ?? [];
    while (
      nextPurchase < scheduledPurchases.length &&
      scheduledPurchases[nextPurchase].souls <= souls
    ) {
      const step = scheduledPurchases[nextPurchase].step;
      for (const replacedPurchaseId of step.replacedPurchaseIds) {
        heldPurchases.delete(replacedPurchaseId);
      }
      heldPurchases.set(step.purchase.id, step.purchase);
      if (step.purchase.itemSlotType === "spirit") {
        investedSpiritSouls += step.cost;
      } else if (step.purchase.itemSlotType === "weapon") {
        investedWeaponSouls += step.cost;
      } else if (step.purchase.itemSlotType === "vitality") {
        investedVitalitySouls += step.cost;
      }
      nextPurchase += 1;
    }

    const boons = rules.boonThresholds.filter(
      (threshold) => threshold <= souls,
    ).length;
    let spiritInvestment = 0;
    for (const tier of rules.spiritInvestmentTiers) {
      if (tier.souls <= investedSpiritSouls) {
        spiritInvestment = tier.bonus;
      }
    }

    const flatItemSpiritPower = Array.from(heldPurchases.values()).reduce(
      (total, purchase) => total + purchase.flatSpiritPower,
      0,
    );
    const percentItemSpiritPower = Array.from(heldPurchases.values()).reduce(
      (total, purchase) => total + purchase.percentSpiritPower,
      0,
    );
    const conditionalFlatItemSpiritPower = Array.from(
      heldPurchases.values(),
    ).reduce(
      (total, purchase) => total + (purchase.conditionalFlatSpiritPower ?? 0),
      0,
    );
    const conditionalPercentItemSpiritPower = Array.from(
      heldPurchases.values(),
    ).reduce(
      (total, purchase) =>
        total + (purchase.conditionalPercentSpiritPower ?? 0),
      0,
    );
    const totalFlatItemSpiritPower =
      flatItemSpiritPower + conditionalFlatItemSpiritPower;
    const totalPercentItemSpiritPower =
      percentItemSpiritPower + conditionalPercentItemSpiritPower;
    const conditionalSpiritPower =
      (boons * rules.spiritPowerPerBoon +
        spiritInvestment +
        totalFlatItemSpiritPower) *
      (1 + totalPercentItemSpiritPower / 100);
    const spiritPower =
      (boons * rules.spiritPowerPerBoon +
        spiritInvestment +
        flatItemSpiritPower) *
      (1 + percentItemSpiritPower / 100);
    const basePower =
      boons * rules.spiritPowerPerBoon +
      spiritInvestment +
      flatItemSpiritPower;
    const conditionalBasePower =
      basePower + conditionalFlatItemSpiritPower;
    const spiritPowerContributions: SpiritPowerContribution[] = [
      {
        id: "hero-boons",
        name: "Hero boons",
        spiritPower: boons * rules.spiritPowerPerBoon,
        conditionalSpiritPower: 0,
      },
      {
        id: "spirit-investment",
        name: "Spirit investment",
        spiritPower: spiritInvestment,
        conditionalSpiritPower: 0,
      },
      ...Array.from(heldPurchases.values()).map((purchase) => ({
        id: purchase.id,
        name: purchase.name,
        spiritPower:
          purchase.flatSpiritPower +
          (basePower * purchase.percentSpiritPower) / 100,
        conditionalSpiritPower:
          (purchase.conditionalFlatSpiritPower ?? 0) *
            (1 + percentItemSpiritPower / 100) +
          (conditionalBasePower *
            (purchase.conditionalPercentSpiritPower ?? 0)) /
            100,
      })),
    ];

    return {
      souls,
      spiritPower,
      boons,
      spiritInvestment,
      investedSpiritSouls,
      flatItemSpiritPower,
      percentItemSpiritPower,
      conditionalFlatItemSpiritPower,
      conditionalPercentItemSpiritPower,
      conditionalSpiritPower,
      spiritPowerContributions,
      heldItems: Array.from(heldPurchases.values()),
      investedWeaponSouls,
      investedVitalitySouls,
      itemSlots: heldPurchases.size,
      activeItemSlots: Array.from(heldPurchases.values()).filter(
        (purchase) => purchase.isActiveItem,
      ).length,
      purchases: purchasesAtPoint.map((step) => {
        if (step.componentPurchaseNames.length > 0) {
          return `Upgraded ${step.componentPurchaseNames.join(" and ")} to ${step.purchase.name} (+${step.cost})`;
        }
        if (step.replacedPurchaseNames.length > 0) {
          return `Replaced ${step.replacedPurchaseNames.join(" and ")} with ${step.purchase.name} (${step.cost})`;
        }
        return step.purchase.name;
      }),
    };
  });

  return {
    points,
    itemLimitReachedAt: plan.itemLimitReachedAt,
    activeItemLimitReachedAt: plan.activeItemLimitReachedAt,
  };
}
