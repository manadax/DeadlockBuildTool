import "./style.css";
import {
  calculateSpiritProgression,
  conditionalSpiritModifiersFromAsset,
  getPurchaseReplacementCandidates,
  innateSpiritModifiersFromAsset,
  MAX_ACTIVE_ITEM_SLOTS,
  MAX_ITEM_SLOTS,
  planSpiritPurchases,
  STARTING_SOULS,
  type SpiritProgressionRules,
  type SpiritPurchase,
} from "./spirit-progression";
import {
  calculateCombatStatPoints,
  combatStatRulesFromHero,
  getAbilityPropertyScale,
  getScalableAbilityPropertyKeys,
  itemStatModifiersFromAsset,
  isCombatStatAxis,
  type AbilityPropertyScale,
  type CombatStatPoint,
  type CombatStatRules,
} from "./stat-progression";

const apiBaseUrl = "https://api.deadlock-api.com";
const heroStatLabels: Record<string, string> = {
  EBulletArmorDamageReduction: "Bullet Resist",
  EBulletDamage: "Bullet Damage",
  EHeavyMeleeDamage: "Heavy Melee",
  ELightMeleeDamage: "Light Melee",
  EMaxHealth: "Health",
  ETechArmorDamageReduction: "Spirit Resist",
  ETechPower: "Spirit Power",
};

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Required page element is missing: ${selector}`);
  }
  return element;
}

const checkButton = requireElement<HTMLButtonElement>("#check-api");
const statusMessage = requireElement<HTMLParagraphElement>("#api-status");
const resultsPanel = requireElement<HTMLDivElement>("#api-results");
const heroCount = requireElement<HTMLParagraphElement>("#hero-count");
const heroList = requireElement<HTMLDivElement>("#hero-list");
const buildLookupForm = requireElement<HTMLFormElement>("#build-lookup-form");
const buildLookupHero = requireElement<HTMLSelectElement>("#build-lookup-hero");
const buildLookupId = requireElement<HTMLInputElement>("#build-lookup-id");
const buildLookupSubmit =
  requireElement<HTMLButtonElement>("#build-lookup-submit");
const progressionBudget = requireElement<HTMLInputElement>(
  "#progression-soul-budget",
);
const progressionBudgetOutput = requireElement<HTMLOutputElement>(
  "#progression-budget-output",
);
const progressionYAxis = requireElement<HTMLSelectElement>(
  "#progression-y-axis",
);
const progressionYAxisLabel = requireElement<HTMLSpanElement>(
  "#progression-y-axis-label",
);
const progressionAbilityControls = requireElement<HTMLDivElement>(
  "#progression-ability-controls",
);
const progressionAbility = requireElement<HTMLSelectElement>(
  "#progression-ability",
);
const progressionAbilityProperty = requireElement<HTMLSelectElement>(
  "#progression-ability-property",
);
const progressionPurchaseTimeline = requireElement<HTMLDivElement>(
  "#progression-purchase-timeline",
);
const progressionChart = requireElement<HTMLDivElement>("#progression-chart");
const progressionZoomReset = requireElement<HTMLButtonElement>(
  "#progression-zoom-reset",
);
const buildLookupStatus =
  requireElement<HTMLParagraphElement>("#build-lookup-status");
const buildLookupResult =
  requireElement<HTMLDivElement>("#build-lookup-result");
const buildLookupName =
  requireElement<HTMLHeadingElement>("#build-lookup-name");
const buildLookupDetails =
  requireElement<HTMLDListElement>("#build-lookup-details");
const buildLookupNameTooltip =
  requireElement<HTMLDivElement>("#build-lookup-name-tooltip");
const buildLookupSections =
  requireElement<HTMLDivElement>("#build-lookup-sections");
const buildHeroStats = requireElement<HTMLDivElement>("#build-hero-stats");
const buildHeroScaling = requireElement<HTMLDivElement>("#build-hero-scaling");
const buildHeroAbilities =
  requireElement<HTMLDivElement>("#build-hero-abilities");
const buildHeroLevels = requireElement<HTMLDivElement>("#build-hero-levels");
const buildAbilityOrder = requireElement<HTMLOListElement>(
  "#build-ability-order",
);
const buildLookupRaw = requireElement<HTMLPreElement>("#build-lookup-raw");
const openProgressionDialog =
  requireElement<HTMLButtonElement>("#open-progression-dialog");
const closeProgressionDialog =
  requireElement<HTMLButtonElement>("#close-progression-dialog");
const progressionDialog =
  requireElement<HTMLDialogElement>("#progression-dialog");
const progressionDialogContent =
  requireElement<HTMLDivElement>("#progression-dialog-content");
const buildProgressionWorkspace =
  requireElement<HTMLElement>("#build-progression-workspace");
const buildProgressionHost =
  requireElement<HTMLDivElement>("#build-progression-host");

type BuildMod = {
  assetId: number;
  annotation?: string;
};

type BuildSection = {
  name: string;
  description?: string;
  optional: boolean;
  items: BuildMod[];
};

type AbilityOrderStep = {
  assetId: number;
  currencyType: unknown;
  delta: unknown;
  annotation?: string;
};

type GameAsset = {
  id: number;
  name: string;
  className?: string;
  raw: Record<string, unknown>;
};

type CommunityBuild = {
  name: string;
  buildId: number;
  heroId: number;
  heroBuild: Record<string, unknown>;
  payload: Record<string, unknown>;
  sections: BuildSection[];
  abilityOrder: AbilityOrderStep[];
};

type Hero = {
  id: number;
  name: string;
  complexity: number;
  tags: string[];
  heroType?: string;
  gender?: string;
  playerSelectable?: boolean;
  description: Record<string, unknown>;
  startingStats: Record<string, unknown>;
  scalingStats: Record<string, unknown>;
  standardLevelUpUpgrades: Record<string, unknown>;
  costBonuses: Record<string, unknown>;
  items: Record<string, unknown>;
  images: Record<string, unknown>;
  levelInfo: Record<string, unknown>;
};

type ProgressionTimelinePurchase = Omit<SpiritPurchase, "price"> & {
  assetId: number;
  sectionName: string;
  annotation: string | null;
  optional: boolean;
  asset: GameAsset | null;
  cost: number | undefined;
  modifierError: string | null;
};

type ProgressionGraphPoint = CombatStatPoint & {
  details: string[];
};

type PurchaseDropLocation = {
  destination: "purchase-order" | "optional-items";
  list: HTMLOListElement;
  position: number;
  targetStep: HTMLLIElement | null;
  side: "before" | "after" | null;
};

type PurchasePointerDrag = {
  purchaseId: string;
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
};

let availableHeroes: Hero[] = [];
let heroSelectionWasAutoDetected = false;
const gameAssetCache = new Map<string, GameAsset | null>();
let progressionAbilityAssets = new Map<string, GameAsset>();
let currentSpiritRules: SpiritProgressionRules | null = null;
let currentSpiritRulesError: string | null = null;
let currentCombatStatRules: CombatStatRules | null = null;
let currentProgressionPurchases: ProgressionTimelinePurchase[] = [];
let currentProgressionOrder: string[] = [];
let currentCapacityBlockedPurchaseIds = new Set<string>();
let currentActiveCapacityBlockedPurchaseIds = new Set<string>();
let currentPurchasePointerDrag: PurchasePointerDrag | null = null;
let progressionBudgetWasCustomized = false;
const soulCostByItemTier: Record<number, number> = {
  1: 800,
  2: 1600,
  3: 3200,
  4: 6400,
};
let progressionZoomX = 1;
let progressionZoomCenterX = 0.5;
let progressionZoomY = 1;
let progressionZoomCenterY = 0.5;
let progressionPanDrag: {
  pointerId: number;
  startX: number;
  startY: number;
  startMinSouls: number;
  startMinPower: number;
  minSouls: number;
  maxSouls: number;
  minPower: number;
  maxPower: number;
  soulsRange: number;
  powerRange: number;
  plotWidth: number;
  plotHeight: number;
} | null = null;
let tooltipId = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getNumericValue(value: unknown): number | undefined {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseFloat(value)
        : Number.NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

async function fetchArray(path: string): Promise<unknown[]> {
  const response = await fetch(new URL(path, apiBaseUrl));
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}.`);
  }

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) {
    throw new Error(`${path} returned an unexpected response shape.`);
  }

  return payload;
}

function parseBuildSections(value: unknown): BuildSection[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!isRecord(value)) {
    throw new Error("The build details were returned in an unexpected format.");
  }

  const categories = value.mod_categories;
  if (categories === undefined || categories === null) {
    return [];
  }
  if (!Array.isArray(categories)) {
    throw new Error("The build item sections were returned in an unexpected format.");
  }

  return categories.map((category) => {
    if (
      !isRecord(category) ||
      typeof category.name !== "string" ||
      !Array.isArray(category.mods)
    ) {
      throw new Error("A build item section was returned in an unexpected format.");
    }

    const items = category.mods.map((mod) => {
      if (!isRecord(mod) || typeof mod.ability_id !== "number") {
        throw new Error("A build item was returned without a valid item ID.");
      }

      return {
        assetId: mod.ability_id,
        annotation:
          typeof mod.annotation === "string" && mod.annotation.trim().length > 0
            ? mod.annotation
            : undefined,
      };
    });

    return {
      name: category.name,
      description:
        typeof category.description === "string"
          ? category.description
          : undefined,
      optional: category.optional === true,
      items,
    };
  });
}

function parseAbilityOrder(value: unknown): AbilityOrderStep[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!isRecord(value)) {
    throw new Error("The build ability order was returned in an unexpected format.");
  }

  const changes = value.currency_changes;
  if (changes === undefined || changes === null) {
    return [];
  }
  if (!Array.isArray(changes)) {
    throw new Error("The build ability order was returned in an unexpected format.");
  }

  return changes.map((change) => {
    if (!isRecord(change) || typeof change.ability_id !== "number") {
      throw new Error("A build ability upgrade was returned without a valid ability ID.");
    }

    return {
      assetId: change.ability_id,
      currencyType: change.currency_type,
      delta: change.delta,
      annotation:
        typeof change.annotation === "string" && change.annotation.trim()
          ? change.annotation
          : undefined,
    };
  });
}

function parseCommunityBuild(payload: unknown): CommunityBuild {
  if (!isRecord(payload) || !isRecord(payload.hero_build)) {
    throw new Error("The builds endpoint returned an unexpected build shape.");
  }

  const build = payload.hero_build;
  if (
    typeof build.name !== "string" ||
    typeof build.hero_build_id !== "number" ||
    typeof build.hero_id !== "number"
  ) {
    throw new Error("The featured build is missing its name or identifiers.");
  }

  return {
    name: build.name,
    buildId: build.hero_build_id,
    heroId: build.hero_id,
    heroBuild: build,
    payload,
    sections: parseBuildSections(build.details),
    abilityOrder: isRecord(build.details)
      ? parseAbilityOrder(build.details.ability_order)
      : [],
  };
}

async function fetchGameAsset(identifier: string): Promise<GameAsset | null> {
  const cacheKey = identifier.toLowerCase();
  if (gameAssetCache.has(cacheKey)) {
    return gameAssetCache.get(cacheKey) ?? null;
  }

  const path = `/v1/assets/items/${encodeURIComponent(identifier)}`;
  const response = await fetch(new URL(path, apiBaseUrl));
  if (response.status === 404) {
    gameAssetCache.set(cacheKey, null);
    return null;
  }
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}.`);
  }

  const payload: unknown = await response.json();
  if (!isRecord(payload) || typeof payload.id !== "number") {
    throw new Error(`${path} returned an unexpected item asset.`);
  }

  const asset: GameAsset = {
    id: payload.id,
    name: typeof payload.name === "string" ? payload.name : "",
    className:
      typeof payload.class_name === "string" ? payload.class_name : undefined,
    raw: payload,
  };
  gameAssetCache.set(String(asset.id), asset);
  if (asset.className) {
    gameAssetCache.set(asset.className.toLowerCase(), asset);
  }
  gameAssetCache.set(cacheKey, asset);
  return asset;
}

async function resolveGameAssets(
  build: CommunityBuild,
  hero: Hero,
): Promise<Map<string, GameAsset | null>> {
  const heroAssetIds = Object.entries(hero.items)
    .filter(([slot, value]) =>
      (/^(ability_innate\d+|signature\d+)$/.test(slot) ||
        slot === "weapon_primary") &&
      typeof value === "string" &&
      value.length > 0,
    )
    .map(([, value]) => String(value));
  const buildAssetIds = [
    ...build.sections.flatMap((section) =>
      section.items.map((item) => String(item.assetId)),
    ),
    ...build.abilityOrder.map((step) => String(step.assetId)),
  ];
  const identifiers = Array.from(new Set([...heroAssetIds, ...buildAssetIds]));
  const uncachedIds = identifiers.filter(
    (identifier) => !gameAssetCache.has(identifier.toLowerCase()),
  );
  for (let index = 0; index < uncachedIds.length; index += 5) {
    await Promise.all(uncachedIds.slice(index, index + 5).map(fetchGameAsset));
  }

  return new Map(
    identifiers.map((identifier) => [
      identifier,
      gameAssetCache.get(identifier.toLowerCase()) ?? null,
    ]),
  );
}

function parseHeroes(payload: unknown[]): Hero[] {
  return payload.map((value) => {
    if (
      !isRecord(value) ||
      typeof value.id !== "number" ||
      typeof value.name !== "string" ||
      typeof value.complexity !== "number" ||
      !Array.isArray(value.tags) ||
      !value.tags.every((tag) => typeof tag === "string") ||
      !isRecord(value.starting_stats) ||
      !isRecord(value.items) ||
      !isRecord(value.level_info)
    ) {
      throw new Error("The heroes endpoint returned an unexpected hero asset.");
    }

    const description = value.description;
    if (
      description !== undefined &&
      description !== null &&
      !isRecord(description)
    ) {
      throw new Error("A hero description was returned in an unexpected format.");
    }

    return {
      id: value.id,
      name: value.name,
      complexity: value.complexity,
      tags: value.tags,
      heroType: typeof value.hero_type === "string" ? value.hero_type : undefined,
      gender: typeof value.gender === "string" ? value.gender : undefined,
      playerSelectable:
        typeof value.player_selectable === "boolean"
          ? value.player_selectable
          : undefined,
      description: isRecord(description) ? description : {},
      startingStats: value.starting_stats,
      scalingStats: isRecord(value.scaling_stats) ? value.scaling_stats : {},
      standardLevelUpUpgrades: isRecord(value.standard_level_up_upgrades)
        ? value.standard_level_up_upgrades
        : {},
      costBonuses: isRecord(value.cost_bonuses) ? value.cost_bonuses : {},
      items: value.items,
      images: isRecord(value.images) ? value.images : {},
      levelInfo: value.level_info,
    };
  });
}

function getHeroSpiritRules(
  hero: Hero,
): { rules: SpiritProgressionRules; error?: never } | { rules?: never; error: string } {
  const spiritPowerPerBoon = getNumericValue(
    hero.standardLevelUpUpgrades.MODIFIER_VALUE_TECH_POWER,
  );
  if (spiritPowerPerBoon === undefined) {
    return {
      error: "The hero API data has no numeric per-boon Spirit Power value.",
    };
  }

  const boonThresholds: number[] = [];
  for (const level of Object.values(hero.levelInfo)) {
    if (!isRecord(level) || level.use_standard_upgrade !== true) {
      continue;
    }
    const requiredGold = getNumericValue(level.required_gold);
    if (requiredGold === undefined) {
      return {
        error: "A hero boon is missing its required soul threshold.",
      };
    }
    boonThresholds.push(requiredGold + STARTING_SOULS);
  }
  if (boonThresholds.length === 0) {
    return { error: "The hero API data has no standard stat-boon levels." };
  }

  const spiritTiers = hero.costBonuses.spirit;
  if (!Array.isArray(spiritTiers) || spiritTiers.length === 0) {
    return {
      error: "The hero API data has no Spirit investment thresholds.",
    };
  }
  const spiritInvestmentTiers: SpiritProgressionRules["spiritInvestmentTiers"] =
    [];
  for (const tier of spiritTiers) {
    if (!isRecord(tier)) {
      return { error: "A Spirit investment tier has an invalid format." };
    }
    const souls = getNumericValue(tier.gold_threshold);
    const bonus = getNumericValue(tier.bonus);
    if (souls === undefined || bonus === undefined) {
      return {
        error: "A Spirit investment tier is missing its threshold or bonus.",
      };
    }
    spiritInvestmentTiers.push({ souls, bonus });
  }

  return {
    rules: {
      startingSouls: STARTING_SOULS,
      spiritPowerPerBoon,
      boonThresholds: boonThresholds.sort((a, b) => a - b),
      spiritInvestmentTiers: spiritInvestmentTiers.sort(
        (a, b) => a.souls - b.souls,
      ),
    },
  };
}

function createDetails(label: string, className: string): HTMLDetailsElement {
  const details = document.createElement("details");
  details.className = className;
  const summary = document.createElement("summary");
  summary.textContent = label;
  details.append(summary);
  return details;
}

function createDefinitionList(
  entries: [string, string][],
  highlightedLabels: string[] = [],
): HTMLDListElement {
  const list = document.createElement("dl");
  list.className = "hero-detail-list";
  for (const [label, value] of entries) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    if (highlightedLabels.includes(label)) {
      term.classList.add("hero-detail--missing-info");
      description.classList.add("hero-detail--missing-info");
    }
    list.append(term, description);
  }
  return list;
}

function createHoverInfo(
  label: string,
  content: HTMLElement,
  className = "",
): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.className = `hover-info ${className}`.trim();

  const tooltip = document.createElement("div");
  tooltip.className = "hover-info-panel";
  tooltip.id = `hover-info-${++tooltipId}`;
  tooltip.setAttribute("role", "tooltip");
  tooltip.append(content);

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "hover-info-trigger";
  trigger.textContent = label;
  trigger.setAttribute("aria-label", `Details for ${label}`);
  trigger.setAttribute("aria-describedby", tooltip.id);

  wrapper.append(trigger, tooltip);
  return wrapper;
}

function formatApiValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(formatApiValue).join(", ");
  }
  if (isRecord(value)) {
    return Object.entries(value)
      .map(([key, child]) => `${formatLabel(key)}: ${formatApiValue(child)}`)
      .join("; ");
  }
  return value === null ? "null" : String(value);
}

function formatLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/^E(?=[A-Z])/, "")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    .replace(/\bApi\b/g, "API")
    .replace(/\bOoc\b/g, "OOC");
}

function formatHeroStatName(value: string): string {
  return heroStatLabels[value] ?? formatLabel(value);
}

function hasDescriptionText(value: unknown): boolean {
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.some(hasDescriptionText);
  }
  return isRecord(value) && Object.values(value).some(hasDescriptionText);
}

function heroHasDescription(hero: Hero): boolean {
  return Object.values(hero.description).some(hasDescriptionText);
}

function heroHasMissingInfo(hero: Hero): boolean {
  return hero.tags.length === 0 || !heroHasDescription(hero);
}

function orderHeroes(heroes: Hero[]): Hero[] {
  return [...heroes].sort(
    (left, right) =>
      Number(heroHasMissingInfo(left)) - Number(heroHasMissingInfo(right)),
  );
}

function renderHero(hero: Hero): HTMLDetailsElement {
  const hasTags = hero.tags.length > 0;
  const descriptionEntries = Object.entries(hero.description).filter(
    ([, value]) => hasDescriptionText(value),
  );
  const descriptionRows = descriptionEntries
    .map(
      ([key, value]): [string, string] => [
        formatLabel(key),
        formatApiValue(value),
      ],
    )
  const hasDescription = heroHasDescription(hero);
  const missingInfo: string[] = [];
  const highlightedLabels: string[] = [];
  if (!hasTags) {
    missingInfo.push("no tags");
    highlightedLabels.push("Tags");
  }
  if (!hasDescription) {
    missingInfo.push("no description");
    highlightedLabels.push("Description");
  }
  const hasMissingInfo = missingInfo.length > 0;
  const entry = createDetails(
    `${hero.name} (ID ${hero.id})${hasMissingInfo ? ` — ${missingInfo.join(" and ")}` : ""}`,
    hasMissingInfo ? "hero-entry hero-entry--missing-info" : "hero-entry",
  );
  const entrySummary = entry.querySelector("summary");
  if (entrySummary) {
    const heroName = document.createElement("span");
    heroName.className = "hero-entry-name";
    heroName.textContent = `${hero.name} (ID ${hero.id})${hasMissingInfo ? ` — ${missingInfo.join(" and ")}` : ""}`;
    const icon = createHeroIcon(hero, "hero-entry-icon");
    entrySummary.replaceChildren(...(icon ? [icon, heroName] : [heroName]));
  }

  const overview = createDetails(
    "Overview",
    hasMissingInfo
      ? "hero-section hero-section--missing-info"
      : "hero-section",
  );
  const overviewRows: [string, string][] = [
    ["Complexity", String(hero.complexity)],
    ["Tags", hero.tags.length > 0 ? hero.tags.join(", ") : "None"],
  ];
  if (!hasDescription) {
    overviewRows.push(["Description", "None"]);
  }
  if (hero.heroType) {
    overviewRows.push(["Hero type", hero.heroType]);
  }
  if (hero.gender) {
    overviewRows.push(["Gender", hero.gender]);
  }
  if (hero.playerSelectable !== undefined) {
    overviewRows.push([
      "Player selectable",
      hero.playerSelectable ? "Yes" : "No",
    ]);
  }
  overview.append(createDefinitionList(overviewRows, highlightedLabels));
  entry.append(overview);

  const description = createDetails("Description", "hero-section");
  if (hasDescription) {
    description.append(createDefinitionList(descriptionRows));
  } else {
    const emptyMessage = document.createElement("p");
    emptyMessage.textContent = "No description returned.";
    description.append(emptyMessage);
  }
  entry.append(description);

  const stats = createDetails("Starting stats", "hero-section");
  stats.append(
    createDefinitionList(
      Object.entries(hero.startingStats).map(([key, value]) => {
        if (isRecord(value) && "value" in value) {
          const label =
            typeof value.display_stat_name === "string"
              ? value.display_stat_name
              : formatLabel(key);
          return [label, formatApiValue(value.value)];
        }
        return [formatLabel(key), formatApiValue(value)];
      }),
    ),
  );
  entry.append(stats);

  const items = createDetails("Loadout identifiers", "hero-section");
  items.append(
    createDefinitionList(
      Object.entries(hero.items).map(([key, value]) => [
        formatLabel(key),
        formatApiValue(value),
      ]),
    ),
  );
  entry.append(items);

  const progression = createDetails("Level progression", "hero-section");
  const levels = Object.entries(hero.levelInfo)
    .filter(([, value]) =>
      isRecord(value) ? Object.keys(value).length > 0 : value !== null,
    )
    .sort(
    ([left], [right]) => Number(left) - Number(right),
    );
  if (levels.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.textContent = "No level progression data returned.";
    progression.append(emptyMessage);
  }
  for (const [level, value] of levels) {
    const levelDetails = createDetails(`Level ${level}`, "hero-level");
    const rows: [string, string][] = isRecord(value)
      ? Object.entries(value).map(([key, child]): [string, string] => [
          formatLabel(key),
          formatApiValue(child),
        ])
      : [["Value", formatApiValue(value)]];
    levelDetails.append(createDefinitionList(rows));
    progression.append(levelDetails);
  }
  entry.append(progression);

  return entry;
}

function renderResults(heroes: Hero[]): void {
  availableHeroes = orderHeroes(heroes);
  heroSelectionWasAutoDetected = false;
  buildLookupHero.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Auto-detect from build ID";
  buildLookupHero.append(placeholder);
  for (const hero of availableHeroes) {
    const option = document.createElement("option");
    option.value = String(hero.id);
    option.textContent = `${hero.name} (ID ${hero.id})${heroHasMissingInfo(hero) ? " — missing overview info" : ""}`;
    buildLookupHero.append(option);
  }
  buildLookupHero.disabled = false;

  heroCount.textContent = `${heroes.length} heroes available. Red names have no overview tags or description. Expand a hero, then open a section for details.`;
  heroList.replaceChildren(...availableHeroes.map(renderHero));
}

function appendMessage(
  container: HTMLElement,
  message: string,
  className = "empty-data",
): void {
  const paragraph = document.createElement("p");
  paragraph.className = className;
  paragraph.textContent = message;
  container.append(paragraph);
}

function createTooltipText(lines: string[]): HTMLDivElement {
  const content = document.createElement("div");
  content.className = "hover-info-copy";
  for (const line of lines) {
    const paragraph = document.createElement("p");
    paragraph.textContent = line;
    content.append(paragraph);
  }
  return content;
}

function createDataChip(
  label: string,
  value: string,
  tooltipLines: string[],
  growthText?: string,
  valueClassName = "",
): HTMLDivElement {
  const chip = document.createElement("div");
  chip.className = "data-chip";
  chip.append(
    createHoverInfo(
      label,
      createTooltipText(tooltipLines),
      "data-chip-tooltip",
    ),
  );
  const valueGroup = document.createElement("span");
  valueGroup.className = "data-chip-value-group";
  const valueElement = document.createElement("strong");
  valueElement.className = `data-chip-value ${valueClassName}`.trim();
  valueElement.textContent = value;
  valueGroup.append(valueElement);
  if (growthText) {
    const growth = document.createElement("span");
    growth.className = "data-chip-growth";
    growth.textContent = growthText;
    valueGroup.append(growth);
  }
  chip.append(valueGroup);
  return chip;
}

function formatGrowthValue(value: unknown): string {
  const formatted = formatApiValue(value);
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0
    ? `+${formatted}`
    : formatted;
}

function getNumericStatValue(value: unknown): number | undefined {
  const rawValue = isRecord(value) && "value" in value ? value.value : value;
  return typeof rawValue === "number" ? rawValue : undefined;
}

function getStartingStatGrowth(
  hero: Hero,
  statKey: string,
): { text: string; tooltip: string } | undefined {
  const modifierFields: Record<string, string> = {
    light_melee_damage: "MODIFIER_VALUE_BASE_MELEE_DAMAGE_FROM_LEVEL",
    max_health: "MODIFIER_VALUE_BASE_HEALTH_FROM_LEVEL",
  };
  const modifierField = modifierFields[statKey];
  if (modifierField) {
    const value = hero.standardLevelUpUpgrades[modifierField];
    if (hasUsefulPropertyValue(value)) {
      return {
        text: `${formatGrowthValue(value)} / level`,
        tooltip: `API per-level modifier: ${modifierField} = ${formatApiValue(value)}`,
      };
    }
  }

  if (statKey === "heavy_melee_damage") {
    const baseGrowth =
      hero.standardLevelUpUpgrades[
        "MODIFIER_VALUE_BASE_MELEE_DAMAGE_FROM_LEVEL"
      ];
    const lightMelee = getNumericStatValue(hero.startingStats.light_melee_damage);
    const heavyMelee = getNumericStatValue(hero.startingStats.heavy_melee_damage);
    if (
      typeof baseGrowth === "number" &&
      typeof lightMelee === "number" &&
      lightMelee !== 0 &&
      typeof heavyMelee === "number"
    ) {
      const derivedGrowth = Number(
        (baseGrowth * (heavyMelee / lightMelee)).toFixed(2),
      );
      return {
        text: `${formatGrowthValue(derivedGrowth)} / level`,
        tooltip:
          `Derived from the API melee modifier (${baseGrowth}) multiplied by ` +
          `the heavy/light base damage ratio (${heavyMelee}/${lightMelee}).`,
      };
    }
  }
  return undefined;
}

function compactValue(value: unknown, limit = 32): string {
  const formatted = formatApiValue(value);
  return formatted.length > limit
    ? `${formatted.slice(0, limit - 1)}…`
    : formatted;
}

function createSectionHeading(text: string): HTMLHeadingElement {
  const heading = document.createElement("h5");
  heading.className = "analysis-section-title";
  heading.textContent = text;
  return heading;
}

function plainText(value: string): string {
  return new DOMParser()
    .parseFromString(value, "text/html")
    .body.textContent?.replace(/\s+/g, " ")
    .trim() ?? "";
}

function collectDescriptionEntries(
  value: unknown,
  label = "Description",
): [string, string][] {
  if (typeof value === "string") {
    const text = plainText(value);
    return text ? [[label, text]] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((child, index) =>
      collectDescriptionEntries(child, `${label} ${index + 1}`),
    );
  }
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([key, child]) =>
      collectDescriptionEntries(
        child,
        key === "desc" ? "Description" : formatLabel(key),
      ),
    );
  }
  return [];
}

function getAssetName(asset: GameAsset): string {
  if (asset.name.trim()) {
    return asset.name;
  }
  const className =
    asset.className?.replace(/^citadel_ability_/, "") ?? "Unknown asset";
  return formatLabel(className);
}

function getImageUrls(
  source: Record<string, unknown>,
  imageFieldPairs: [string, string][],
): { fallbackUrl: string; webpUrl?: string } | undefined {
  for (const [webpField, fallbackField] of imageFieldPairs) {
    const webpUrl = getHttpsUrl(source[webpField]);
    const fallbackUrl = getHttpsUrl(source[fallbackField]) ?? webpUrl;
    if (fallbackUrl) {
      return { fallbackUrl, ...(webpUrl ? { webpUrl } : {}) };
    }
  }
  return undefined;
}

function getHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }
  try {
    const url = new URL(value, apiBaseUrl);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function createApiIcon(
  source: Record<string, unknown>,
  imageFieldPairs: [string, string][],
  className: string,
): HTMLPictureElement | undefined {
  const imageUrls = getImageUrls(source, imageFieldPairs);
  if (!imageUrls) {
    return undefined;
  }

  const picture = document.createElement("picture");
  picture.className = `api-icon ${className}`;
  picture.setAttribute("aria-hidden", "true");
  if (imageUrls.webpUrl) {
    const source = document.createElement("source");
    source.type = "image/webp";
    source.srcset = imageUrls.webpUrl;
    picture.append(source);
  }

  const image = document.createElement("img");
  image.src = imageUrls.fallbackUrl;
  image.alt = "";
  image.width = 40;
  image.height = 40;
  image.loading = "lazy";
  image.decoding = "async";
  picture.append(image);
  return picture;
}

function createAssetIcon(
  asset: GameAsset,
  className = "build-item-icon",
): HTMLPictureElement | undefined {
  return createApiIcon(
    asset.raw,
    [
      ["shop_image_webp", "shop_image"],
      ["image_webp", "image"],
    ],
    className,
  );
}

function createHeroIcon(
  hero: Hero,
  className: string,
): HTMLPictureElement | undefined {
  return createApiIcon(
    hero.images,
    [
      ["icon_image_small_webp", "icon_image_small"],
      ["icon_hero_card_webp", "icon_hero_card"],
    ],
    className,
  );
}

function hasUsefulPropertyValue(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) {
      return false;
    }
    const number = Number.parseFloat(text);
    return !Number.isFinite(number) || number !== 0;
  }
  return true;
}

function getPropertyRows(properties: unknown): [string, string][] {
  if (!isRecord(properties)) {
    return [];
  }

  return Object.entries(properties).flatMap(([key, value]) => {
    if (!isRecord(value)) {
      return [];
    }
    const scale = value.scale_function;
    if (!hasUsefulPropertyValue(value.value) && !isRecord(scale)) {
      return [];
    }

    const label =
      typeof value.label === "string" && value.label.trim()
        ? value.label
        : formatLabel(key);
    const rawValue = value.value;
    let displayValue = formatApiValue(rawValue);
    const postfix = typeof value.postfix === "string" ? value.postfix : "";
    if (
      postfix &&
      typeof rawValue !== "undefined" &&
      !String(rawValue).trim().endsWith(postfix)
    ) {
      displayValue += postfix;
    }
    if (isRecord(scale) && Object.keys(scale).length > 0) {
      displayValue += ` (scaling: ${formatApiValue(scale)})`;
    }
    return [[label, displayValue] as [string, string]];
  });
}

function getScalableAbilityProperties(
  asset: GameAsset,
): { key: string; label: string }[] {
  const properties = asset.raw.properties;
  if (!isRecord(properties)) {
    return [];
  }
  const options = getScalableAbilityPropertyKeys(asset.raw).map((key) => {
    const property = properties[key];
    return {
      key,
      label:
        isRecord(property) &&
        typeof property.label === "string" &&
        property.label.trim()
          ? property.label
          : formatLabel(key),
    };
  });
  const labelCounts = new Map<string, number>();
  for (const { label } of options) {
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  }
  return options.map(({ key, label }) => ({
    key,
    label:
      (labelCounts.get(label) ?? 0) > 1
        ? `${label} (${formatLabel(key)})`
        : label,
  }));
}

function renderAssetMetadata(
  asset: GameAsset,
  kind: "ability" | "item",
  extraRows: [string, string][] = [],
): HTMLDListElement {
  const raw = asset.raw;
  const entries: [string, string][] = [];
  const add = (label: string, key: string, format = (value: unknown) => formatApiValue(value)) => {
    const value = raw[key];
    if (value !== undefined && value !== null) {
      entries.push([label, format(value)]);
    }
  };

  add("Asset type", "type");
  if (kind === "ability") {
    add("Ability type", "ability_type");
    add("Starts trained", "start_trained", (value) =>
      value === true ? "Yes" : value === false ? "No" : formatApiValue(value),
    );
  } else {
    add("Item slot", "item_slot_type");
    add("Tier", "item_tier");
    add("Cost", "cost");
    add("Activation", "activation");
    add("Active item", "is_active_item", (value) =>
      value === true ? "Yes" : value === false ? "No" : formatApiValue(value),
    );
  }
  entries.push(...extraRows);
  return createDefinitionList(entries);
}

function renderAssetUpgrades(asset: GameAsset): HTMLElement | null {
  if (!Array.isArray(asset.raw.upgrades) || asset.raw.upgrades.length === 0) {
    return null;
  }

  const upgrades = document.createElement("div");
  upgrades.className = "asset-upgrades";
  asset.raw.upgrades.forEach((value, index) => {
    const upgrade = document.createElement("div");
    upgrade.className = "asset-upgrade";
    const title = document.createElement("strong");
    title.textContent = `Upgrade ${index + 1}`;
    const rows: [string, string][] = [];
    if (isRecord(value) && Array.isArray(value.property_upgrades)) {
      for (const propertyUpgrade of value.property_upgrades) {
        if (!isRecord(propertyUpgrade)) {
          continue;
        }
        const label =
          typeof propertyUpgrade.name === "string"
            ? formatLabel(propertyUpgrade.name)
            : "Property";
        const valueParts: string[] = [];
        if (propertyUpgrade.bonus !== undefined) {
          valueParts.push(formatApiValue(propertyUpgrade.bonus));
        }
        if (propertyUpgrade.scale_stat_filter !== undefined) {
          valueParts.push(
            `Scale stat filter: ${formatApiValue(propertyUpgrade.scale_stat_filter)}`,
          );
        }
        if (propertyUpgrade.upgrade_type !== undefined) {
          valueParts.push(
            `Upgrade type: ${formatApiValue(propertyUpgrade.upgrade_type)}`,
          );
        }
        rows.push([label, valueParts.join("; ") || "Upgrade data returned"]);
      }
    } else if (isRecord(value)) {
      rows.push(
        ...Object.entries(value).map(([key, child]): [string, string] => [
          formatLabel(key),
          formatApiValue(child),
        ]),
      );
    } else {
      rows.push(["Value", formatApiValue(value)]);
    }
    if (rows.length > 0) {
      upgrade.append(title, createDefinitionList(rows));
    } else {
      upgrade.append(title);
      appendMessage(upgrade, "No property details returned for this upgrade.");
    }
    upgrades.append(upgrade);
  });
  return upgrades;
}

function renderAssetContent(
  asset: GameAsset,
  kind: "ability" | "item",
  extraRows: [string, string][] = [],
): HTMLDivElement {
  const content = document.createElement("div");
  content.className = "asset-content";
  content.append(
    renderAssetMetadata(asset, kind, [["Asset ID", String(asset.id)], ...extraRows]),
  );

  const descriptions = collectDescriptionEntries(asset.raw.description);
  for (const [label, text] of descriptions) {
    const paragraph = document.createElement("p");
    paragraph.className = "asset-description";
    if (descriptions.length > 1) {
      const strong = document.createElement("strong");
      strong.textContent = `${label}: `;
      paragraph.append(strong);
    }
    paragraph.append(document.createTextNode(text));
    content.append(paragraph);
  }

  const propertyRows = getPropertyRows(asset.raw.properties);
  if (propertyRows.length > 0) {
    content.append(createSectionHeading("Properties and scaling"));
    const properties = createDefinitionList(propertyRows);
    properties.classList.add("asset-properties");
    content.append(properties);
  }

  const upgrades = renderAssetUpgrades(asset);
  if (upgrades) {
    content.append(createSectionHeading("Property upgrades"));
    content.append(upgrades);
  }
  return content;
}

function renderHeroAnalysis(
  hero: Hero,
  assets: Map<string, GameAsset | null>,
): void {
  buildHeroStats.replaceChildren(createSectionHeading("Starting stats"));
  const startingStats = Object.entries(hero.startingStats);
  const inlineGrowthFields: Record<string, string> = {
    max_health: "MODIFIER_VALUE_BASE_HEALTH_FROM_LEVEL",
    light_melee_damage: "MODIFIER_VALUE_BASE_MELEE_DAMAGE_FROM_LEVEL",
  };
  if (startingStats.length > 0) {
    const grid = document.createElement("div");
    grid.className = "data-chip-grid";
    for (const [key, stat] of startingStats) {
      const value = isRecord(stat) && "value" in stat ? stat.value : stat;
      const displayName =
        isRecord(stat) && typeof stat.display_stat_name === "string"
          ? stat.display_stat_name
          : undefined;
      const growth = getStartingStatGrowth(hero, key);
      grid.append(
        createDataChip(
          displayName ? formatHeroStatName(displayName) : formatLabel(key),
          compactValue(value),
          [
            `API field: ${key}`,
            ...(displayName ? [`API display name: ${displayName}`] : []),
            `Value: ${formatApiValue(value)}`,
            ...(growth
              ? [`Per-level growth: ${growth.text}`, growth.tooltip]
              : []),
          ],
          growth?.text,
        ),
      );
    }
    buildHeroStats.append(grid);
  } else {
    appendMessage(buildHeroStats, "No starting stats returned.");
  }

  buildHeroScaling.replaceChildren(
    createSectionHeading("Scales with Spirit or other stats"),
  );
  const scalingStats = Object.entries(hero.scalingStats);
  if (scalingStats.length > 0) {
    const grid = document.createElement("div");
    grid.className = "data-chip-grid";
    for (const [key, value] of scalingStats) {
      const isScalingRule = isRecord(value);
      const scalingStat =
        isScalingRule && typeof value.scaling_stat === "string"
          ? value.scaling_stat
          : undefined;
      const scale =
        isScalingRule && value.scale !== undefined ? value.scale : undefined;
      const relationship =
        scalingStat && scale !== undefined
          ? `${formatHeroStatName(scalingStat)} × ${formatApiValue(scale)}`
          : compactValue(value);
      grid.append(
        createDataChip(
          formatHeroStatName(key),
          relationship,
          [
            `API target stat: ${key}`,
            ...(scalingStat
              ? [
                  `Scales with: ${formatHeroStatName(scalingStat)}`,
                  `API scaling stat: ${scalingStat}`,
                ]
              : []),
            ...(scale !== undefined ? [`API scale value: ${formatApiValue(scale)}`] : []),
            `Raw API value: ${formatApiValue(value)}`,
          ],
          undefined,
          scalingStat ? "data-chip-scaling-value" : "",
        ),
      );
    }
    buildHeroScaling.append(grid);
  } else {
    appendMessage(buildHeroScaling, "No Spirit or attribute scaling declared.");
  }

  buildHeroScaling.append(createSectionHeading("Per-level (boon) growth"));
  const inlineGrowthKeys = new Set(Object.values(inlineGrowthFields));
  const growthLabels: Record<string, string> = {
    MODIFIER_VALUE_BASE_BULLET_DAMAGE_FROM_LEVEL: "Bullet Damage",
    MODIFIER_VALUE_BOON_COUNT: "Boon Count",
    MODIFIER_VALUE_TECH_POWER: "Spirit Power",
  };
  const levelUpgrades = Object.entries(hero.standardLevelUpUpgrades).filter(
    ([key, value]) =>
      hasUsefulPropertyValue(value) && !inlineGrowthKeys.has(key),
  );
  if (levelUpgrades.length > 0) {
    const grid = document.createElement("div");
    grid.className = "data-chip-grid";
    for (const [key, value] of levelUpgrades) {
      const label =
        growthLabels[key] ??
        formatLabel(key.replace(/^MODIFIER_VALUE_/, ""));
      const growth = `${formatGrowthValue(value)} / level`;
      grid.append(
        createDataChip(
          label,
          growth,
          [`API field: ${key}`, `Reported per-level value: ${formatApiValue(value)}`],
          undefined,
          "data-chip-growth-value",
        ),
      );
    }
    buildHeroScaling.append(grid);
  } else {
    appendMessage(buildHeroScaling, "No additional per-level growth returned.");
  }

  const abilities = Object.entries(hero.items).filter(
    ([slot, value]) =>
      /^(ability_innate\d+|signature\d+)$/.test(slot) &&
      typeof value === "string" &&
      value.length > 0,
  );
  buildHeroAbilities.replaceChildren(createSectionHeading("Abilities"));
  if (abilities.length === 0) {
    appendMessage(buildHeroAbilities, "No hero abilities returned.");
  }
  const abilityList = document.createElement("div");
  abilityList.className = "hero-ability-list";
  for (const [slot, value] of abilities) {
    const className = String(value);
    const asset = assets.get(className) ?? null;
    const slotLabel = slot.startsWith("signature")
      ? `Signature ${slot.replace("signature", "")}`
      : `Innate ${slot.replace("ability_innate", "")}`;
    const name = asset ? getAssetName(asset) : formatLabel(className);
    const row = document.createElement("div");
    row.className = "ability-row";
    const slotElement = document.createElement("span");
    slotElement.className = "ability-slot";
    slotElement.textContent = slotLabel;
    row.append(slotElement);
    if (asset) {
      const icon = createAssetIcon(asset, "ability-icon");
      if (icon) {
        row.append(icon);
      }
      row.append(createHoverInfo(name, renderAssetContent(asset, "ability")));
    } else {
      const nameElement = document.createElement("span");
      nameElement.className = "unresolved-name";
      nameElement.textContent = `${name} (details unavailable)`;
      row.append(nameElement);
    }
    abilityList.append(row);
  }
  if (abilities.length > 0) {
    buildHeroAbilities.append(abilityList);
  }

  const levels = Object.entries(hero.levelInfo)
    .filter(([, value]) =>
      isRecord(value) ? Object.keys(value).length > 0 : value !== null,
    )
    .sort(([left], [right]) => Number(left) - Number(right));
  buildHeroLevels.replaceChildren();
  if (levels.length === 0) {
    appendMessage(buildHeroLevels, "No level progression data returned.");
  } else {
    buildHeroLevels.replaceChildren(
      ...levels.map(([level, value]) => {
        const details = createDetails(`Level ${level}`, "hero-level");
        const rows: [string, string][] = isRecord(value)
          ? Object.entries(value).map(([key, child]): [string, string] => [
              formatLabel(key),
              formatApiValue(child),
            ])
          : [["Value", formatApiValue(value)]];
        details.append(createDefinitionList(rows));
        return details;
      }),
    );
  }
}

function renderBuildSections(
  sections: BuildSection[],
  assets: Map<string, GameAsset | null>,
): void {
  if (sections.length === 0) {
    buildLookupSections.replaceChildren();
    appendMessage(buildLookupSections, "No item sections were returned for this build.");
    return;
  }

  const sectionElements = sections.map((section) => {
    const itemCount = section.items.length;
    const sectionDetails = createDetails(
      `${section.name} (${itemCount} ${itemCount === 1 ? "item" : "items"})`,
      "build-item-section",
    );
    if (section.optional) {
      sectionDetails.classList.add("build-item-section--optional");
    }
    const sectionSummary = sectionDetails.querySelector("summary");
    if (sectionSummary) {
      const sectionName = document.createElement("span");
      sectionName.className = "build-section-name";
      sectionName.textContent =
        section.name.length > 56
          ? `${section.name.slice(0, 55).trimEnd()}…`
          : section.name;
      sectionName.title = section.name;
      sectionName.setAttribute("aria-label", section.name);
      const sectionCount = document.createElement("span");
      sectionCount.className = "build-section-count";
      sectionCount.textContent = `(${itemCount} ${itemCount === 1 ? "item" : "items"})`;
      const summaryContent: HTMLElement[] = [sectionName];
      if (section.optional) {
        const optionalLabel = document.createElement("span");
        optionalLabel.className = "build-section-optional-label";
        optionalLabel.textContent = "Optional";
        summaryContent.push(optionalLabel);
      }
      summaryContent.push(sectionCount);
      sectionSummary.replaceChildren(...summaryContent);
    }
    if (section.description?.trim()) {
      const description = document.createElement("p");
      description.className = "build-item-description";
      description.textContent = section.description;
      sectionDetails.append(description);
    }

    if (section.items.length === 0) {
      appendMessage(sectionDetails, "No items listed in this section.");
      return sectionDetails;
    }

    const itemList = document.createElement("ul");
    itemList.className = "build-item-list";
    for (const item of section.items) {
      const row = document.createElement("li");
      row.className = "build-item-row";
      const asset = assets.get(String(item.assetId)) ?? null;
      const name = asset ? getAssetName(asset) : "Unknown item";
      if (!asset) {
        row.classList.add("build-item--unresolved");
        const missingName = document.createElement("span");
        missingName.className = "unresolved-name";
        missingName.textContent = `${name} · ID ${item.assetId}`;
        row.append(missingName);
      } else {
        const extraRows: [string, string][] = [];
        if (item.annotation) {
          extraRows.push(["Build note", item.annotation]);
        }
        const icon = createAssetIcon(asset);
        if (icon) {
          row.append(icon);
        }
        row.append(
          createHoverInfo(
            name,
            renderAssetContent(asset, "item", extraRows),
            "build-item-tooltip",
          ),
        );

        const metadata: string[] = [];
        if (typeof asset.raw.item_slot_type === "string") {
          metadata.push(formatLabel(asset.raw.item_slot_type));
        }
        if (asset.raw.item_tier !== undefined) {
          metadata.push(`Tier ${formatApiValue(asset.raw.item_tier)}`);
        }
        if (asset.raw.cost !== undefined) {
          metadata.push(`Cost ${formatApiValue(asset.raw.cost)}`);
        }
        if (typeof asset.raw.activation === "string") {
          const activity =
            asset.raw.is_active_item === true
              ? "Active"
              : asset.raw.is_active_item === false
                ? "Passive"
                : formatLabel(asset.raw.activation);
          metadata.push(activity);
        }
        if (metadata.length > 0) {
          const meta = document.createElement("span");
          meta.className = "build-item-meta";
          meta.textContent = metadata.join(" · ");
          row.append(meta);
        }
      }
      itemList.append(row);
    }
    sectionDetails.append(itemList);
    return sectionDetails;
  });

  buildLookupSections.replaceChildren(...sectionElements);
}

function updateProgressionBudgetDefault(): void {
  if (progressionBudgetWasCustomized) {
    return;
  }

  const purchasesById = new Map(
    currentProgressionPurchases.map((purchase) => [purchase.id, purchase]),
  );
  const purchases = currentProgressionOrder
    .map((purchaseId) => purchasesById.get(purchaseId))
    .filter(
      (purchase): purchase is ProgressionTimelinePurchase =>
        purchase !== undefined,
    );
  const purchaseWithoutCost = purchases.find(
    (purchase) =>
      purchase.included &&
      (purchase.cost === undefined ||
        !Number.isSafeInteger(purchase.cost) ||
        purchase.cost <= 0),
  );
  if (purchaseWithoutCost) {
    progressionBudget.value = "";
    progressionBudgetOutput.value =
      `Full build price unavailable: ${purchaseWithoutCost.name} has no supported tier cost. Enter a cap manually.`;
    return;
  }

  const plan = planSpiritPurchases(
    purchases.map(toSpiritPurchase),
    Number.MAX_SAFE_INTEGER,
  );
  const netWorthCap = Math.max(STARTING_SOULS, plan.totalCost);
  progressionBudget.value = String(netWorthCap);
  progressionBudgetOutput.value =
    `Full build price: ${netWorthCap.toLocaleString("en-US")} net worth (after upgrade discounts)`;
}

function toSpiritPurchase(
  purchase: ProgressionTimelinePurchase,
): SpiritPurchase {
  return {
    id: purchase.id,
    name: purchase.name,
    className: purchase.className,
    componentItemClassNames: purchase.componentItemClassNames,
    price: purchase.cost ?? 0,
    itemSlotType: purchase.itemSlotType,
    isActiveItem: purchase.isActiveItem,
    flatSpiritPower: purchase.flatSpiritPower,
    percentSpiritPower: purchase.percentSpiritPower,
    conditionalFlatSpiritPower: purchase.conditionalFlatSpiritPower,
    conditionalPercentSpiritPower: purchase.conditionalPercentSpiritPower,
    statModifiers: purchase.statModifiers,
    conditionalStatModifiers: purchase.conditionalStatModifiers,
    included: purchase.included,
    replaceItemId: purchase.replaceItemId,
  };
}

function getMatchingComponentPurchases(
  purchase: ProgressionTimelinePurchase,
  inventory: readonly ProgressionTimelinePurchase[],
): ProgressionTimelinePurchase[] {
  const matched: ProgressionTimelinePurchase[] = [];
  for (const componentClassName of purchase.componentItemClassNames ?? []) {
    const component = inventory.find(
      (item) =>
        item.asset?.className === componentClassName &&
        !matched.some((candidate) => candidate.id === item.id),
    );
    if (component) {
      matched.push(component);
    }
  }
  return matched;
}

function reconcilePurchaseReplacements(): void {
  const purchasesById = new Map(
    currentProgressionPurchases.map((purchase) => [purchase.id, purchase]),
  );
  for (const purchaseId of currentProgressionOrder) {
    const purchase = purchasesById.get(purchaseId);
    if (!purchase?.included) {
      continue;
    }

    const inventory = getInventoryBeforePurchase(purchaseId);
    const replaceablePurchases = getPurchaseReplacementCandidates(
      purchase,
      inventory,
    );
    if (
      purchase.replaceItemId &&
      !replaceablePurchases.some((item) => item.id === purchase.replaceItemId)
    ) {
      purchase.replaceItemId = null;
    }
  }

  const orderedPurchases = currentProgressionOrder
    .map((purchaseId) => purchasesById.get(purchaseId))
    .filter(
      (purchase): purchase is ProgressionTimelinePurchase =>
        purchase !== undefined,
    );
  if (
    orderedPurchases.some(
      (purchase) =>
        purchase.included &&
        (!Number.isSafeInteger(purchase.cost) || (purchase.cost ?? 0) <= 0),
    )
  ) {
    currentCapacityBlockedPurchaseIds = new Set();
    currentActiveCapacityBlockedPurchaseIds = new Set();
    return;
  }
  const plan = planSpiritPurchases(
    orderedPurchases.map(toSpiritPurchase),
  );
  currentCapacityBlockedPurchaseIds = new Set(plan.blockedPurchaseIds);
  currentActiveCapacityBlockedPurchaseIds = new Set(
    plan.activeItemLimitBlockedPurchaseIds,
  );
}

function getInventoryBeforePurchase(
  purchaseId: string,
): ProgressionTimelinePurchase[] {
  const purchaseIndex = currentProgressionOrder.indexOf(purchaseId);
  if (purchaseIndex < 0) {
    return [];
  }
  const purchasesById = new Map(
    currentProgressionPurchases.map((purchase) => [purchase.id, purchase]),
  );
  const purchases = currentProgressionOrder
    .slice(0, purchaseIndex)
    .map((currentId) => purchasesById.get(currentId))
    .filter(
      (purchase): purchase is ProgressionTimelinePurchase =>
        purchase !== undefined,
    );
  if (
    purchases.some(
      (purchase) =>
        purchase.included &&
        (!Number.isSafeInteger(purchase.cost) || (purchase.cost ?? 0) <= 0),
    )
  ) {
    return [];
  }
  const plan = planSpiritPurchases(purchases.map(toSpiritPurchase));
  const inventory = new Map<string, ProgressionTimelinePurchase>();
  for (const step of plan.purchases) {
    for (const replacedId of step.replacedPurchaseIds) {
      inventory.delete(replacedId);
    }
    const purchase = purchasesById.get(step.purchase.id);
    if (purchase) {
      inventory.set(purchase.id, purchase);
    }
  }
  return Array.from(inventory.values());
}

function updateOptionalPurchaseOrder(
  purchaseId: string,
  included: boolean,
  position?: number,
): void {
  const purchase = currentProgressionPurchases.find(
    (candidate) => candidate.id === purchaseId,
  );
  if (!purchase?.optional) {
    return;
  }

  const previousPosition = currentProgressionOrder.indexOf(purchaseId);
  if (previousPosition >= 0) {
    currentProgressionOrder.splice(previousPosition, 1);
  }

  purchase.included = included;
  if (included) {
    let insertAt = position ?? currentProgressionOrder.length;
    if (
      position !== undefined &&
      previousPosition >= 0 &&
      previousPosition < position
    ) {
      insertAt -= 1;
    }
    insertAt = Math.max(0, Math.min(insertAt, currentProgressionOrder.length));
    currentProgressionOrder.splice(insertAt, 0, purchaseId);
  }

  reconcilePurchaseReplacements();
  updateProgressionBudgetDefault();
  renderPurchaseTimelineView();
  renderSpiritProgressionGraph();
}

function updateRequiredPurchaseIncluded(
  purchaseId: string,
  included: boolean,
): void {
  const purchase = currentProgressionPurchases.find(
    (candidate) => candidate.id === purchaseId,
  );
  if (!purchase || purchase.optional) {
    return;
  }
  purchase.included = included;
  reconcilePurchaseReplacements();
  updateProgressionBudgetDefault();
  renderPurchaseTimelineView();
  renderSpiritProgressionGraph();
}

function createPurchaseTimelineStep(
  purchase: ProgressionTimelinePurchase,
  index: number,
  selected: boolean,
): HTMLLIElement {
  const listItem = document.createElement("li");
  listItem.className = "purchase-timeline-step";
  listItem.dataset.purchaseId = purchase.id;
  const capacityBlocked = currentCapacityBlockedPurchaseIds.has(purchase.id);
  if (!selected) {
    listItem.classList.add("purchase-timeline-step--excluded");
  }
  if (capacityBlocked) {
    listItem.classList.add("purchase-timeline-step--capacity-blocked");
  }
  if (purchase.optional) {
    listItem.classList.add("purchase-timeline-step--optional");
    listItem.classList.add("purchase-timeline-step--draggable");
  }

  const stepHeader = document.createElement("div");
  stepHeader.className = "purchase-timeline-step-header";
  const stepNumber = document.createElement("span");
  stepNumber.className = "purchase-timeline-step-number";
  stepNumber.textContent = String(index + 1).padStart(2, "0");
  stepHeader.append(stepNumber);
  if (purchase.optional) {
    const dragHandle = document.createElement("span");
    dragHandle.className = "purchase-timeline-drag-handle";
    dragHandle.textContent = "Drag";
    dragHandle.setAttribute("aria-hidden", "true");
    const optionalLabel = document.createElement("span");
    optionalLabel.className = "purchase-timeline-optional-label";
    optionalLabel.textContent = "Optional";
    stepHeader.append(dragHandle, optionalLabel);
  } else if (!selected) {
    const skippedLabel = document.createElement("span");
    skippedLabel.className = "purchase-timeline-optional-label";
    skippedLabel.textContent = "Skipped";
    stepHeader.append(skippedLabel);
  }
  if (capacityBlocked) {
    const capacityLabel = document.createElement("span");
    capacityLabel.className = "purchase-timeline-capacity-label";
    capacityLabel.textContent = currentActiveCapacityBlockedPurchaseIds.has(
      purchase.id,
    )
      ? "Blocked · 4 active slots"
      : "Blocked · 12 slots";
    stepHeader.append(capacityLabel);
  }

  const itemContent = document.createElement("div");
  itemContent.className = "purchase-timeline-item";
  if (purchase.asset) {
    const icon = createAssetIcon(purchase.asset, "purchase-timeline-icon");
    if (icon) {
      itemContent.append(icon);
    }
    const tooltipRows: [string, string][] = [];
    if (purchase.annotation) {
      tooltipRows.push(["Build note", purchase.annotation]);
    }
    itemContent.append(
      createHoverInfo(
        purchase.name,
        renderAssetContent(purchase.asset, "item", tooltipRows),
        "build-item-tooltip",
      ),
    );
  } else {
    const unresolvedName = document.createElement("span");
    unresolvedName.className = "unresolved-name";
    unresolvedName.textContent = purchase.name;
    itemContent.append(unresolvedName);
  }

  const sectionName = document.createElement("span");
  sectionName.className = "purchase-timeline-section";
  sectionName.textContent = purchase.sectionName;
  sectionName.title = purchase.sectionName;

  const purchaseCost = document.createElement("span");
  purchaseCost.className = "purchase-timeline-cost";
  const inventoryBeforePurchase = selected
    ? getInventoryBeforePurchase(purchase.id)
    : [];
  const componentPurchases = getMatchingComponentPurchases(
    purchase,
    inventoryBeforePurchase,
  );
  const replaceablePurchases = getPurchaseReplacementCandidates(
    purchase,
    inventoryBeforePurchase,
  );
  const requiresActiveReplacement =
    selected &&
    purchase.isActiveItem === true &&
    replaceablePurchases.length > 0 &&
    replaceablePurchases.every((item) => item.isActiveItem);
  const replacedPurchase = replaceablePurchases.find(
    (candidate) => candidate.id === purchase.replaceItemId,
  );
  const componentCost = componentPurchases.reduce(
    (total, component) => total + (component.cost ?? 0),
    0,
  );
  const effectiveCost =
    purchase.cost === undefined ? undefined : purchase.cost - componentCost;
  const replacementDetails = [
    ...(componentPurchases.length > 0
      ? [`upgrades from ${componentPurchases.map((item) => item.name).join(" + ")}`]
      : []),
    ...(replacedPurchase ? [`replaces ${replacedPurchase.name}`] : []),
  ];
  purchaseCost.textContent =
    purchase.asset &&
    typeof purchase.asset.raw.item_tier === "number" &&
    effectiveCost !== undefined
      ? `T${purchase.asset.raw.item_tier} · ${effectiveCost.toLocaleString("en-US")} souls${replacementDetails.length > 0 ? ` (${replacementDetails.join("; ")})` : ""}`
      : "Cost unavailable";

  listItem.append(stepHeader, itemContent, sectionName, purchaseCost);
  if (replaceablePurchases.length > 0) {
    const replaceLabel = document.createElement("label");
    replaceLabel.className = "purchase-timeline-replacement";
    replaceLabel.textContent = requiresActiveReplacement
      ? "Replace active item"
      : "Replace item";
    const replaceSelect = document.createElement("select");
    replaceSelect.setAttribute(
      "aria-label",
      `Choose an inventory item to replace with ${purchase.name}`,
    );
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = requiresActiveReplacement
      ? "Choose active item to remove"
      : "Choose item to remove";
    replaceSelect.append(emptyOption);
    for (const heldItem of replaceablePurchases) {
      const option = document.createElement("option");
      option.value = heldItem.id;
      option.textContent = heldItem.name;
      replaceSelect.append(option);
    }
    replaceSelect.value = replacedPurchase?.id ?? "";
    replaceSelect.addEventListener("change", () => {
      purchase.replaceItemId = replaceSelect.value || null;
      reconcilePurchaseReplacements();
      updateProgressionBudgetDefault();
      renderPurchaseTimelineView();
      renderSpiritProgressionGraph();
    });
    replaceLabel.append(replaceSelect);
    listItem.append(replaceLabel);
  }
  const action = document.createElement("button");
  action.type = "button";
  action.className = "purchase-timeline-action";
  action.textContent = purchase.optional
    ? selected
      ? "Return to optional items"
      : "Add to purchases"
    : selected
      ? "Skip item"
      : "Include item";
  action.setAttribute(
    "aria-label",
    purchase.optional
      ? `${selected ? "Remove" : "Add"} ${purchase.name} ${selected ? "from" : "to"} the purchase order`
      : `${selected ? "Skip" : "Include"} ${purchase.name}`,
  );
  action.addEventListener("click", () => {
    if (purchase.optional) {
      updateOptionalPurchaseOrder(purchase.id, !selected);
    } else {
      updateRequiredPurchaseIncluded(purchase.id, !selected);
    }
  });
  listItem.append(action);
  return listItem;
}

function getPurchaseDropLocation(
  x: number,
  y: number,
): PurchaseDropLocation | null {
  const target = document.elementFromPoint(x, y);
  if (!(target instanceof Element)) {
    return null;
  }
  const list = target.closest<HTMLOListElement>(
    ".purchase-timeline--selected, .purchase-timeline--available",
  );
  if (!list || !progressionPurchaseTimeline.contains(list)) {
    return null;
  }

  if (list.classList.contains("purchase-timeline--available")) {
    return {
      destination: "optional-items",
      list,
      position: currentProgressionOrder.length,
      targetStep: null,
      side: null,
    };
  }

  const targetStep = target.closest<HTMLLIElement>(
    ".purchase-timeline-step[data-purchase-id]",
  );
  if (!targetStep || targetStep.parentElement !== list) {
    return {
      destination: "purchase-order",
      list,
      position: currentProgressionOrder.length,
      targetStep: null,
      side: null,
    };
  }

  const targetIndex = currentProgressionOrder.indexOf(
    targetStep.dataset.purchaseId ?? "",
  );
  if (targetIndex < 0) {
    return null;
  }
  const bounds = targetStep.getBoundingClientRect();
  const side = x < bounds.left + bounds.width / 2 ? "before" : "after";
  return {
    destination: "purchase-order",
    list,
    position: targetIndex + (side === "after" ? 1 : 0),
    targetStep,
    side,
  };
}

function clearPurchaseDropIndicators(): void {
  progressionPurchaseTimeline
    .querySelectorAll(".purchase-timeline--drag-over")
    .forEach((list) => list.classList.remove("purchase-timeline--drag-over"));
  progressionPurchaseTimeline
    .querySelectorAll(
      ".purchase-timeline-step--drop-before, .purchase-timeline-step--drop-after",
    )
    .forEach((step) =>
      step.classList.remove(
        "purchase-timeline-step--drop-before",
        "purchase-timeline-step--drop-after",
      ),
    );
}

function initializePurchasePointerDragging(): void {
  progressionPurchaseTimeline.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !(event.target instanceof Element)) {
      return;
    }
    const handle = event.target.closest(".purchase-timeline-drag-handle");
    const step = handle?.closest<HTMLLIElement>(
      ".purchase-timeline-step[data-purchase-id]",
    );
    const purchaseId = step?.dataset.purchaseId;
    const purchase = currentProgressionPurchases.find(
      (candidate) => candidate.id === purchaseId,
    );
    if (!purchase?.optional) {
      return;
    }

    event.preventDefault();
    currentPurchasePointerDrag = {
      purchaseId: purchase.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
  });

  document.addEventListener("pointermove", (event) => {
    const drag = currentPurchasePointerDrag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (
      !drag.active &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6
    ) {
      return;
    }
    drag.active = true;
    const sourceStep = Array.from(
      progressionPurchaseTimeline.querySelectorAll<HTMLLIElement>(
        ".purchase-timeline-step[data-purchase-id]",
      ),
    ).find((step) => step.dataset.purchaseId === drag.purchaseId);
    sourceStep?.classList.add("purchase-timeline-step--dragging");

    clearPurchaseDropIndicators();
    const location = getPurchaseDropLocation(event.clientX, event.clientY);
    location?.list.classList.add("purchase-timeline--drag-over");
    if (location?.targetStep && location.side) {
      location.targetStep.classList.add(
        location.side === "before"
          ? "purchase-timeline-step--drop-before"
          : "purchase-timeline-step--drop-after",
      );
    }
  });

  document.addEventListener("pointerup", (event) => {
    const drag = currentPurchasePointerDrag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    currentPurchasePointerDrag = null;
    const sourceStep = Array.from(
      progressionPurchaseTimeline.querySelectorAll<HTMLLIElement>(
        ".purchase-timeline-step[data-purchase-id]",
      ),
    ).find((step) => step.dataset.purchaseId === drag.purchaseId);
    sourceStep?.classList.remove("purchase-timeline-step--dragging");
    clearPurchaseDropIndicators();
    if (!drag.active) {
      return;
    }

    const purchase = currentProgressionPurchases.find(
      (candidate) => candidate.id === drag.purchaseId,
    );
    const location = getPurchaseDropLocation(event.clientX, event.clientY);
    if (!purchase?.optional || !location) {
      return;
    }
    if (location.destination === "purchase-order") {
      updateOptionalPurchaseOrder(
        purchase.id,
        true,
        location.position,
      );
    } else if (purchase.included) {
      updateOptionalPurchaseOrder(purchase.id, false);
    }
  });

  document.addEventListener("pointercancel", () => {
    const drag = currentPurchasePointerDrag;
    currentPurchasePointerDrag = null;
    if (drag) {
      const sourceStep = Array.from(
        progressionPurchaseTimeline.querySelectorAll<HTMLLIElement>(
          ".purchase-timeline-step[data-purchase-id]",
        ),
      ).find((step) => step.dataset.purchaseId === drag.purchaseId);
      sourceStep?.classList.remove("purchase-timeline-step--dragging");
    }
    clearPurchaseDropIndicators();
  });
}

initializePurchasePointerDragging();

function renderPurchaseTimelineView(): void {
  const purchasesById = new Map(
    currentProgressionPurchases.map((purchase) => [purchase.id, purchase]),
  );
  const purchaseOrder = currentProgressionOrder
    .map((purchaseId) => purchasesById.get(purchaseId))
    .filter(
      (purchase): purchase is ProgressionTimelinePurchase =>
        purchase !== undefined,
    );
  const optionalItems = currentProgressionPurchases.filter(
    (purchase) => purchase.optional && !purchase.included,
  );

  const groups = document.createElement("div");
  groups.className = "purchase-timeline-groups";

  const purchaseGroup = document.createElement("section");
  purchaseGroup.className = "purchase-timeline-group";
  const purchaseHeading = document.createElement("h5");
  purchaseHeading.textContent = "Purchase order";
  const purchaseDescription = document.createElement("p");
  purchaseDescription.textContent =
    "Required items stay in build order and can be skipped. Add or position optional items; API-listed upgrade components are consumed automatically, and a manual replacement is requested when the 12-item limit or 4 active-item limit is reached.";
  const purchaseList = document.createElement("ol");
  purchaseList.className = "purchase-timeline purchase-timeline--selected";
  purchaseList.setAttribute("aria-label", "Required and selected purchase order");
  if (purchaseOrder.length === 0) {
    const empty = document.createElement("li");
    empty.className = "purchase-timeline-empty";
    empty.textContent = "No required items in this build.";
    purchaseList.append(empty);
  } else {
    purchaseOrder.forEach((purchase, index) => {
      purchaseList.append(
        createPurchaseTimelineStep(purchase, index, purchase.included),
      );
    });
  }
  purchaseGroup.append(purchaseHeading, purchaseDescription, purchaseList);

  const optionalGroup = document.createElement("section");
  optionalGroup.className = "purchase-timeline-group";
  const optionalHeading = document.createElement("h5");
  optionalHeading.textContent = "Optional items";
  const optionalDescription = document.createElement("p");
  optionalDescription.textContent =
    "Drag an item into the purchase order or use its Add button. Drag selected items back here to remove them.";
  const optionalList = document.createElement("ol");
  optionalList.className = "purchase-timeline purchase-timeline--available";
  optionalList.setAttribute("aria-label", "Available optional items");
  if (optionalItems.length === 0) {
    const empty = document.createElement("li");
    empty.className = "purchase-timeline-empty";
    empty.textContent = "No unselected optional items.";
    optionalList.append(empty);
  } else {
    optionalItems.forEach((purchase, index) => {
      optionalList.append(
        createPurchaseTimelineStep(purchase, index, false),
      );
    });
  }
  optionalGroup.append(optionalHeading, optionalDescription, optionalList);

  groups.append(purchaseGroup, optionalGroup);
  progressionPurchaseTimeline.replaceChildren(groups);
}

function renderPurchaseTimeline(
  sections: BuildSection[],
  assets: Map<string, GameAsset | null>,
): void {
  const steps = sections.flatMap((section) =>
    section.items.map((item) => ({ section, item })),
  );
  currentProgressionPurchases = steps.map(({ section, item }, index) => {
    const asset = assets.get(String(item.assetId)) ?? null;
    const modifiers = asset
      ? innateSpiritModifiersFromAsset(asset.raw)
      : {
          flat: 0,
          percent: 0,
          error: `Item ${item.assetId} could not be resolved from the API.`,
        };
    const conditionalModifiers = asset
      ? conditionalSpiritModifiersFromAsset(asset.raw)
      : { flat: 0, percent: 0, error: null };
    const statModifiers = asset
      ? itemStatModifiersFromAsset(asset.raw, ["innate"])
      : {};
    const conditionalStatModifiers = asset
      ? itemStatModifiersFromAsset(asset.raw, ["passive", "conditional"])
      : {};
    const tier =
      asset && typeof asset.raw.item_tier === "number"
        ? asset.raw.item_tier
        : undefined;
    const itemSlotType =
      asset && typeof asset.raw.item_slot_type === "string"
        ? asset.raw.item_slot_type.toLowerCase()
        : null;
    return {
      id: `${index}-${item.assetId}`,
      name: asset ? getAssetName(asset) : `Unknown item · ID ${item.assetId}`,
      className: asset?.className ?? null,
      assetId: item.assetId,
      sectionName: section.name,
      annotation: typeof item.annotation === "string" ? item.annotation : null,
      optional: section.optional,
      asset,
      cost: tier === undefined ? undefined : soulCostByItemTier[tier],
      itemSlotType,
      isActiveItem: asset?.raw.is_active_item === true,
      componentItemClassNames:
        asset && Array.isArray(asset.raw.component_items)
          ? asset.raw.component_items.filter(
              (component): component is string =>
                typeof component === "string",
            )
          : [],
      flatSpiritPower: modifiers.flat,
      percentSpiritPower: modifiers.percent,
      conditionalFlatSpiritPower: conditionalModifiers.flat,
      conditionalPercentSpiritPower: conditionalModifiers.percent,
      statModifiers,
      conditionalStatModifiers,
      modifierError: modifiers.error ?? conditionalModifiers.error,
      included: !section.optional,
    };
  });
  currentProgressionOrder = currentProgressionPurchases
    .filter((purchase) => purchase.included)
    .map((purchase) => purchase.id);
  progressionZoomX = 1;
  progressionZoomCenterX = 0.5;
  progressionZoomY = 1;
  progressionZoomCenterY = 0.5;
  reconcilePurchaseReplacements();
  updateProgressionBudgetDefault();
  renderPurchaseTimelineView();
  renderSpiritProgressionGraph();
}

function renderSpiritProgressionGraph(): void {
  progressionChart.replaceChildren();
  progressionZoomReset.hidden =
    progressionZoomX <= 1.001 && progressionZoomY <= 1.001;
  const selectedAxis = progressionYAxis.value;
  if (
    selectedAxis !== "spirit-power" &&
    !isCombatStatAxis(selectedAxis)
  ) {
    appendMessage(progressionChart, "The selected graph stat is unsupported.");
    return;
  }
  if (currentSpiritRulesError) {
    appendMessage(
      progressionChart,
      `Stat progression data unavailable: ${currentSpiritRulesError}`,
    );
    return;
  }
  if (!currentSpiritRules) {
    appendMessage(progressionChart, "Load a build to calculate stat progression.");
    return;
  }

  const budget = progressionBudget.valueAsNumber;
  if (!Number.isSafeInteger(budget) || budget < currentSpiritRules.startingSouls) {
    appendMessage(
      progressionChart,
      `Enter a whole net worth of at least ${currentSpiritRules.startingSouls.toLocaleString("en-US")} souls.`,
    );
    return;
  }

  const purchasesById = new Map(
    currentProgressionPurchases.map((purchase) => [purchase.id, purchase]),
  );
  const orderedPurchases = currentProgressionOrder
    .map((purchaseId) => purchasesById.get(purchaseId))
    .filter(
      (purchase): purchase is ProgressionTimelinePurchase =>
        purchase !== undefined,
    );
  const simulationPurchases: SpiritPurchase[] = [];
  for (const purchase of orderedPurchases) {
    if (!purchase.included) {
      continue;
    }
    if (!purchase.asset) {
      appendMessage(progressionChart, purchase.modifierError ?? `${purchase.name} is unavailable.`);
      return;
    }
    if (purchase.cost === undefined) {
      appendMessage(
        progressionChart,
        `Cannot calculate ${selectedAxis}: ${purchase.name} has no supported tier cost.`,
      );
      return;
    }
    if (!["weapon", "vitality", "spirit"].includes(purchase.itemSlotType ?? "")) {
      appendMessage(
        progressionChart,
        `Cannot calculate investment: ${purchase.name} has an unknown item category.`,
      );
      return;
    }
    if (purchase.modifierError) {
      appendMessage(
        progressionChart,
        `Cannot calculate ${selectedAxis}: ${purchase.name}: ${purchase.modifierError}`,
      );
      return;
    }
    simulationPurchases.push(toSpiritPurchase(purchase));
  }

  let result: ReturnType<typeof calculateSpiritProgression>;
  try {
    result = calculateSpiritProgression(
      currentSpiritRules,
      budget,
      simulationPurchases,
    );
  } catch (error) {
    appendMessage(
      progressionChart,
      `${selectedAxis} graph could not be calculated: ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }

  const axisLabel =
    selectedAxis === "ability-property"
      ? progressionYAxisLabel.textContent || "Ability property"
      : progressionYAxis.selectedOptions[0]?.label ?? selectedAxis;
  let axisUnit =
    selectedAxis === "fire-rate"
      ? "shots/s"
      : selectedAxis === "gun-damage"
        ? "damage/bullet"
        : selectedAxis === "movement-speed"
          ? "m/s"
          : ["bullet-resist", "spirit-resist"].includes(selectedAxis)
            ? "%"
            : ["max-health", "bullet-ehp", "spirit-ehp"].includes(selectedAxis)
              ? "HP"
              : "";
  if (selectedAxis === "ability-property") {
    const asset = progressionAbilityAssets.get(progressionAbility.value);
    const properties = asset?.raw.properties;
    const property = isRecord(properties)
      ? properties[progressionAbilityProperty.value]
      : undefined;
    if (isRecord(property) && typeof property.postfix === "string") {
      axisUnit = property.postfix;
    }
  }
  const formatAxisValue = (value: number) =>
    `${value.toFixed(1)}${axisUnit ? ` ${axisUnit}` : ""}`;
  let points: ProgressionGraphPoint[];
  if (selectedAxis === "spirit-power") {
    points = result.points.map((point) => ({
      souls: point.souls,
      value: point.spiritPower,
      conditionalValue: point.conditionalSpiritPower,
      contributions: point.spiritPowerContributions.map((contribution) => ({
        id: contribution.id,
        name: contribution.name,
        value: contribution.spiritPower,
        conditionalValue: contribution.conditionalSpiritPower,
      })),
      purchases: point.purchases,
      boons: point.boons,
      itemSlots: point.itemSlots,
      activeItemSlots: point.activeItemSlots,
      details: [
        `${point.boons} boon${point.boons === 1 ? "" : "s"}`,
        `${point.spiritInvestment} Spirit investment`,
        `${point.flatItemSpiritPower} flat item Spirit`,
        `${point.percentItemSpiritPower}% item Spirit modifier`,
        `${point.conditionalFlatItemSpiritPower} additional flat Spirit if conditions are met`,
        `${point.conditionalPercentItemSpiritPower}% additional item Spirit if conditions are met`,
      ],
    }));
  } else {
    if (!currentCombatStatRules) {
      appendMessage(progressionChart, "Hero stat data is unavailable.");
      return;
    }

    let abilityScale: AbilityPropertyScale | undefined;
    if (selectedAxis === "ability-property") {
      const asset = progressionAbilityAssets.get(progressionAbility.value);
      const propertyKey = progressionAbilityProperty.value;
      if (!asset || !propertyKey) {
        appendMessage(
          progressionChart,
          "Select an ability and numeric property to calculate its progression.",
        );
        return;
      }
      const propertyScale = getAbilityPropertyScale(asset.raw, propertyKey);
      if (typeof propertyScale === "string") {
        appendMessage(progressionChart, propertyScale);
        return;
      }
      abilityScale = propertyScale;
    }

    try {
      points = calculateCombatStatPoints(
        currentCombatStatRules,
        result.points,
        selectedAxis,
        abilityScale,
      ).map((point) => ({
        ...point,
        details: point.contributions.map(
          (contribution) =>
            `${contribution.name}: ${formatAxisValue(contribution.value)}`,
        ),
      }));
    } catch (error) {
      appendMessage(
        progressionChart,
        `${axisLabel} graph could not be calculated: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
  }

  const namespace = "http://www.w3.org/2000/svg";
  const width = 1000;
  const height = 460;
  const left = 78;
  const right = 24;
  const top = 22;
  const bottom = 44;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const minSouls = currentSpiritRules.startingSouls;
  const maxSouls = Math.max(budget, minSouls + 1);
  const fullSoulsRange = maxSouls - minSouls;
  const visibleSoulsRange = fullSoulsRange / progressionZoomX;
  const visibleMinSouls =
    minSouls +
    (fullSoulsRange - visibleSoulsRange) * progressionZoomCenterX;
  const visibleMaxSouls = visibleMinSouls + visibleSoulsRange;
  const chartYValues = points.flatMap((point) => {
    let baseStack = 0;
    let conditionalStack = point.value;
    return [
      point.value,
      point.conditionalValue,
      ...point.contributions.flatMap((contribution) => {
        baseStack += contribution.value;
        conditionalStack += contribution.conditionalValue;
        return [baseStack, conditionalStack];
      }),
    ];
  });
  const minPower = Math.min(0, ...chartYValues);
  const maxPower = Math.max(minPower + 1, ...chartYValues);
  const fullPowerRange = maxPower - minPower;
  const visiblePowerRange = fullPowerRange / progressionZoomY;
  const visibleMinPower =
    minPower + (fullPowerRange - visiblePowerRange) * progressionZoomCenterY;
  const visibleMaxPower = visibleMinPower + visiblePowerRange;
  const x = (souls: number) =>
    left +
    ((souls - visibleMinSouls) / (visibleMaxSouls - visibleMinSouls)) *
      plotWidth;
  const y = (power: number) =>
    top +
    plotHeight -
    ((power - visibleMinPower) /
      (visibleMaxPower - visibleMinPower)) *
      plotHeight;
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("progression-chart-svg");
  if (progressionPanDrag) {
    svg.classList.add("progression-chart-svg--panning");
  }
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    `${axisLabel} from ${Math.round(visibleMinSouls).toLocaleString("en-US")} to ${Math.round(visibleMaxSouls).toLocaleString("en-US")} souls and ${visibleMinPower.toFixed(1)} to ${visibleMaxPower.toFixed(1)}. Scroll to zoom both axes; drag to pan.`,
  );
  svg.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const bounds = svg.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) {
        return;
      }
      const pointerX =
        ((event.clientX - bounds.left) / bounds.width) * width;
      const pointerY =
        ((event.clientY - bounds.top) / bounds.height) * height;
      const anchorFractionX = Math.max(
        0,
        Math.min(1, (pointerX - left) / plotWidth),
      );
      const anchorFractionY = Math.max(
        0,
        Math.min(1, (pointerY - top) / plotHeight),
      );
      const zoomMultiplier = event.deltaY < 0 ? 0.8 : 1.25;
      const anchorSouls =
        visibleMinSouls + anchorFractionX * visibleSoulsRange;
      const nextSoulsRange = Math.max(
        fullSoulsRange / 8,
        Math.min(fullSoulsRange, visibleSoulsRange * zoomMultiplier),
      );
      const nextMinSouls = Math.max(
        minSouls,
        Math.min(
          maxSouls - nextSoulsRange,
          anchorSouls - anchorFractionX * nextSoulsRange,
        ),
      );
      const anchorPower =
        visibleMaxPower - anchorFractionY * visiblePowerRange;
      const nextPowerRange = Math.max(
        fullPowerRange / 8,
        Math.min(fullPowerRange, visiblePowerRange * zoomMultiplier),
      );
      const nextMinPower = Math.max(
        minPower,
        Math.min(
          maxPower - nextPowerRange,
          anchorPower -
            (1 - anchorFractionY) * nextPowerRange,
        ),
      );

      progressionZoomX = fullSoulsRange / nextSoulsRange;
      progressionZoomCenterX =
        nextSoulsRange === fullSoulsRange
          ? 0.5
          : (nextMinSouls - minSouls) /
            (fullSoulsRange - nextSoulsRange);
      progressionZoomY = fullPowerRange / nextPowerRange;
      progressionZoomCenterY =
        nextPowerRange === fullPowerRange
          ? 0.5
          : (nextMinPower - minPower) / (fullPowerRange - nextPowerRange);
      renderSpiritProgressionGraph();
    },
    { passive: false },
  );
  svg.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || progressionPanDrag) {
      return;
    }
    const bounds = svg.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) {
      return;
    }
    event.preventDefault();
    progressionChart.setPointerCapture(event.pointerId);
    progressionPanDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startMinSouls: visibleMinSouls,
      startMinPower: visibleMinPower,
      minSouls,
      maxSouls,
      minPower,
      maxPower,
      soulsRange: visibleSoulsRange,
      powerRange: visiblePowerRange,
      plotWidth: (plotWidth / width) * bounds.width,
      plotHeight: (plotHeight / height) * bounds.height,
    };
    svg.classList.add("progression-chart-svg--panning");
  });

  const addElement = (
    tagName: string,
    attributes: Record<string, string>,
    text?: string,
  ): SVGElement => {
    const element = document.createElementNS(namespace, tagName);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value);
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    svg.append(element);
    return element;
  };
  const roundedPath = (
    vertices: { x: number; y: number }[],
    closed: boolean,
  ): string => {
    const pathVertices = vertices.filter(
      (point, index) =>
        index === 0 ||
        point.x !== vertices[index - 1]?.x ||
        point.y !== vertices[index - 1]?.y,
    );
    if (
      closed &&
      pathVertices.length > 1 &&
      pathVertices[0]?.x === pathVertices.at(-1)?.x &&
      pathVertices[0]?.y === pathVertices.at(-1)?.y
    ) {
      pathVertices.pop();
    }
    if (pathVertices.length < 3) {
      return pathVertices
        .map((point, index) =>
          `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`,
        )
        .join(" ");
    }

    const roundedCorner = (index: number) => {
      const current = pathVertices[index];
      const previous =
        pathVertices[(index - 1 + pathVertices.length) % pathVertices.length];
      const next = pathVertices[(index + 1) % pathVertices.length];
      if (!current || !previous || !next) {
        return null;
      }
      const previousDistance = Math.hypot(
        previous.x - current.x,
        previous.y - current.y,
      );
      const nextDistance = Math.hypot(
        next.x - current.x,
        next.y - current.y,
      );
      const radius = Math.min(7, previousDistance / 2, nextDistance / 2);
      if (radius <= 0) {
        return null;
      }
      return {
        before: {
          x: current.x + ((previous.x - current.x) * radius) / previousDistance,
          y: current.y + ((previous.y - current.y) * radius) / previousDistance,
        },
        after: {
          x: current.x + ((next.x - current.x) * radius) / nextDistance,
          y: current.y + ((next.y - current.y) * radius) / nextDistance,
        },
        control: current,
      };
    };

    if (!closed) {
      const first = pathVertices[0];
      const last = pathVertices.at(-1);
      if (!first || !last) {
        return "";
      }
      let path = `M ${first.x} ${first.y}`;
      for (let index = 1; index < pathVertices.length - 1; index += 1) {
        const corner = roundedCorner(index);
        if (corner) {
          path += ` L ${corner.before.x} ${corner.before.y} Q ${corner.control.x} ${corner.control.y} ${corner.after.x} ${corner.after.y}`;
        }
      }
      return `${path} L ${last.x} ${last.y}`;
    }

    const firstCorner = roundedCorner(0);
    if (!firstCorner) {
      return "";
    }
    let path = `M ${firstCorner.before.x} ${firstCorner.before.y}`;
    for (let index = 0; index < pathVertices.length; index += 1) {
      const corner = roundedCorner(index);
      if (corner) {
        path += ` L ${corner.before.x} ${corner.before.y} Q ${corner.control.x} ${corner.control.y} ${corner.after.x} ${corner.after.y}`;
      }
    }
    return `${path} L ${firstCorner.before.x} ${firstCorner.before.y} Z`;
  };
  const definitions = document.createElementNS(namespace, "defs");
  const clipPath = document.createElementNS(namespace, "clipPath");
  clipPath.setAttribute("id", "progression-chart-plot-clip");
  const clipRect = document.createElementNS(namespace, "rect");
  clipRect.setAttribute("x", String(left));
  clipRect.setAttribute("y", String(top));
  clipRect.setAttribute("width", String(plotWidth));
  clipRect.setAttribute("height", String(plotHeight));
  clipPath.append(clipRect);
  definitions.append(clipPath);
  svg.append(definitions);

  for (let index = 0; index <= 4; index += 1) {
    const power =
      visibleMinPower + ((visibleMaxPower - visibleMinPower) * index) / 4;
    const yPosition = y(power);
    addElement(
      "line",
      {
        x1: String(left),
        x2: String(width - right),
        y1: String(yPosition),
        y2: String(yPosition),
        class: "progression-chart-gridline",
      },
    );
    addElement(
      "text",
      {
        x: String(left - 8),
        y: String(yPosition + 4),
        "text-anchor": "end",
        class: "progression-chart-tick",
      },
      formatAxisValue(power),
    );
  }

  const xTickSteps = visibleMaxSouls === visibleMinSouls ? 0 : 4;
  for (let index = 0; index <= xTickSteps; index += 1) {
    const souls =
      xTickSteps === 0
        ? visibleMinSouls
        : visibleMinSouls +
          ((visibleMaxSouls - visibleMinSouls) * index) / xTickSteps;
    const xPosition = x(souls);
    addElement(
      "line",
      {
        x1: String(xPosition),
        x2: String(xPosition),
        y1: String(top),
        y2: String(top + plotHeight),
        class: "progression-chart-gridline",
      },
    );
    addElement(
      "text",
      {
        x: String(xPosition),
        y: String(height - 8),
        "text-anchor": "middle",
        class: "progression-chart-tick",
      },
      Math.round(souls).toLocaleString("en-US"),
    );
  }

  const areaColors = [
    "#f2c14e",
    "#6fb1d8",
    "#86c98a",
    "#dc8b67",
    "#a995dc",
    "#67c6b5",
    "#d37da2",
    "#b9c56a",
    "#8298e8",
    "#d2a06b",
    "#73a978",
    "#c985c5",
    "#8ab8a7",
    "#db9c9b",
  ];
  const contributionNames = new Map<string, string>();
  for (const point of points) {
    for (const contribution of point.contributions) {
      contributionNames.set(contribution.id, contribution.name);
    }
  }
  const sourceIds = Array.from(contributionNames.keys()).filter((id) =>
    points.some((point) =>
      point.contributions.some(
        (contribution) =>
          contribution.id === id && contribution.value !== 0,
      ),
    ),
  );
  const conditionalIds = Array.from(contributionNames.keys()).filter((id) =>
    points.some((point) =>
      point.contributions.some(
        (contribution) =>
          contribution.id === id &&
          contribution.conditionalValue !== 0,
      ),
    ),
  );
  const contributionFor = (
    point: (typeof points)[number],
    id: string,
  ) =>
    point.contributions.find(
      (contribution) => contribution.id === id,
    );
  const areaPath = (lower: number[], upper: number[]): string => {
    const first = points[0];
    if (!first) {
      return "";
    }
    const vertices = [
      { x: x(first.souls), y: y(upper[0] ?? 0) },
    ];
    for (let index = 1; index < points.length; index += 1) {
      const point = points[index];
      if (point) {
        vertices.push(
          { x: x(point.souls), y: y(upper[index - 1] ?? 0) },
          { x: x(point.souls), y: y(upper[index] ?? 0) },
        );
      }
    }
    const last = points.at(-1);
    if (!last) {
      return "";
    }
    vertices.push({ x: x(last.souls), y: y(lower.at(-1) ?? 0) });
    for (let index = points.length - 1; index >= 0; index -= 1) {
      const point = points[index];
      if (point && index > 0) {
        const previousPoint = points[index - 1];
        if (previousPoint) {
          vertices.push(
            { x: x(point.souls), y: y(lower[index - 1] ?? 0) },
            { x: x(previousPoint.souls), y: y(lower[index - 1] ?? 0) },
          );
        }
      }
    }
    return roundedPath(vertices, true);
  };
  const addContributionArea = (
    name: string,
    values: number[],
    lower: number[],
    upper: number[],
    color: string,
    conditional: boolean,
  ) => {
    if (!values.some((value) => value !== 0)) {
      return;
    }
    const area = addElement(
      "path",
      {
        d: areaPath(lower, upper),
        class: conditional
          ? "progression-chart-area progression-chart-area--conditional"
          : "progression-chart-area",
        fill: color,
        "clip-path": "url(#progression-chart-plot-clip)",
      },
    );
    const title = document.createElementNS(namespace, "title");
    title.textContent = `${name}: ${formatAxisValue(values.at(-1) ?? 0)} ${axisLabel} at budget`;
    area.append(title);
  };
  let baseStack = points.map(() => 0);
  sourceIds.forEach((id, index) => {
    const values = points.map(
      (point) => contributionFor(point, id)?.value ?? 0,
    );
    const upper = baseStack.map((value, pointIndex) =>
      value + (values[pointIndex] ?? 0),
    );
    addContributionArea(
      contributionNames.get(id) ?? id,
      values,
      baseStack,
      upper,
      areaColors[index % areaColors.length] ?? "#9db6ff",
      false,
    );
    baseStack = upper;
  });
  let conditionalStack = points.map((point) => point.value);
  conditionalIds.forEach((id, index) => {
    const values = points.map(
      (point) => contributionFor(point, id)?.conditionalValue ?? 0,
    );
    const upper = conditionalStack.map((value, pointIndex) =>
      value + (values[pointIndex] ?? 0),
    );
    addContributionArea(
      `${contributionNames.get(id) ?? id} (conditional)`,
      values,
      conditionalStack,
      upper,
      areaColors[(index + 5) % areaColors.length] ?? "#f0a6ff",
      true,
    );
    conditionalStack = upper;
  });

  const firstPoint = points[0];
  if (firstPoint) {
    const pathData = roundedPath(
      points.flatMap((point, index) => {
        if (index === 0) {
          return [{ x: x(point.souls), y: y(point.value) }];
        }
        const previousPoint = points[index - 1];
        return previousPoint
          ? [
              { x: x(point.souls), y: y(previousPoint.value) },
              { x: x(point.souls), y: y(point.value) },
            ]
          : [];
      }),
      false,
    );
    addElement("path", {
      d: pathData,
      class: "progression-chart-line",
      "clip-path": "url(#progression-chart-plot-clip)",
    });

    const hasConditionalModifier = points.some(
      (point) =>
      point.contributions.some(
        (contribution) => contribution.conditionalValue !== 0,
      ),
    );
    if (hasConditionalModifier) {
      const conditionalPathData = roundedPath(
        points.flatMap((point, index) => {
          if (index === 0) {
            return [
              { x: x(point.souls), y: y(point.conditionalValue) },
            ];
          }
          const previousPoint = points[index - 1];
          return previousPoint
            ? [
                {
                  x: x(point.souls),
                  y: y(previousPoint.conditionalValue),
                },
                { x: x(point.souls), y: y(point.conditionalValue) },
              ]
            : [];
        }),
        false,
      );
      addElement("path", {
        d: conditionalPathData,
        class: "progression-chart-line progression-chart-line--conditional",
        "clip-path": "url(#progression-chart-plot-clip)",
      });
    }
  }

  let previousBoons = 0;
  for (const point of points) {
    const hasBoonEvent = point.boons > previousBoons;
    const hasItemEvent = point.purchases.length > 0;
    const bothEvents = hasBoonEvent && hasItemEvent;
    const markerEvents: ("item" | "boon" | "neutral")[] = [
      ...(hasItemEvent ? ["item" as const] : []),
      ...(hasBoonEvent ? ["boon" as const] : []),
    ];
    if (markerEvents.length === 0) {
      markerEvents.push("neutral");
    }

    const tooltip = [
      `${point.souls.toLocaleString("en-US")} net worth`,
      `${formatAxisValue(point.value)} ${axisLabel}`,
      ...point.details,
      ...(point.conditionalValue !== point.value
        ? [`${formatAxisValue(point.conditionalValue)} ${axisLabel} if conditions are met`]
        : []),
      `${point.itemSlots}/${MAX_ITEM_SLOTS} item slots`,
      `${point.activeItemSlots}/${MAX_ACTIVE_ITEM_SLOTS} active item slots`,
      ...(point.purchases.length > 0
        ? [`Purchased: ${point.purchases.join(", ")}`]
        : []),
    ].join(" · ");
    for (const event of markerEvents) {
      const offset = bothEvents ? (event === "item" ? -4 : 4) : 0;
      const marker =
        event === "item"
          ? addElement("rect", {
              x: String(x(point.souls) + offset - 3.5),
              y: String(y(point.value) - 3.5),
              width: "7",
              height: "7",
              class: "progression-chart-point progression-chart-point--item",
              "clip-path": "url(#progression-chart-plot-clip)",
            })
          : addElement("circle", {
              cx: String(x(point.souls) + offset),
              cy: String(y(point.value)),
              r: "3.5",
              class: `progression-chart-point progression-chart-point--${event}`,
              "clip-path": "url(#progression-chart-plot-clip)",
            });
      const title = document.createElementNS(namespace, "title");
      title.textContent = tooltip;
      marker.append(title);
    }
    previousBoons = point.boons;
  }

  const legend = document.createElement("div");
  legend.className = "progression-chart-legend";
  legend.setAttribute("role", "group");
  legend.setAttribute("aria-label", "Stat contribution and graph event legend");
  const appendContributionLegend = (
    label: string,
    color: string,
    conditional = false,
  ) => {
    const conditionalEntry = document.createElement("span");
    conditionalEntry.className = "progression-chart-legend-entry";
    const conditionalIcon = document.createElement("span");
    conditionalIcon.className =
      `progression-chart-legend-icon progression-chart-legend-icon--contribution${conditional ? " progression-chart-legend-icon--conditional" : ""}`;
    conditionalIcon.style.backgroundColor = color;
    conditionalIcon.setAttribute("aria-hidden", "true");
    conditionalEntry.append(
      conditionalIcon,
      document.createTextNode(label),
    );
    legend.append(conditionalEntry);
  };
  sourceIds.forEach((id, index) => {
    appendContributionLegend(
      contributionNames.get(id) ?? id,
      areaColors[index % areaColors.length] ?? "#9db6ff",
    );
  });
  conditionalIds.forEach((id, index) => {
    appendContributionLegend(
      `${contributionNames.get(id) ?? id} (conditional)`,
      areaColors[(index + 5) % areaColors.length] ?? "#f0a6ff",
      true,
    );
  });
  for (const [event, label] of [
    ["item", "Item purchase"],
    ["boon", "Boon"],
  ] as const) {
    const entry = document.createElement("span");
    entry.className = "progression-chart-legend-entry";
    const icon = document.createElement("span");
    icon.className = `progression-chart-legend-icon progression-chart-legend-icon--${event}`;
    icon.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.textContent = label;
    entry.append(icon, text);
    legend.append(entry);
  }
  progressionChart.append(svg, legend);
  if (selectedAxis === "ability-property") {
    const note = document.createElement("p");
    note.className = "progression-stat-note";
    note.textContent =
      "Ability-point upgrades are not assigned to a net-worth threshold and are not included. Triggered item procs are also excluded because the API does not identify which ability hits trigger them.";
    progressionChart.append(note);
  }
  const capacityWarnings = [
    result.itemLimitReachedAt
      ? `12-item limit reached before ${result.itemLimitReachedAt}. Replace an item or skip purchases to continue.`
      : null,
    result.activeItemLimitReachedAt
      ? `4 active-item limit reached before ${result.activeItemLimitReachedAt}. Choose an active item to replace or skip it.`
      : null,
  ].filter((warning): warning is string => warning !== null);
  if (capacityWarnings.length > 0) {
    appendMessage(
      progressionChart,
      capacityWarnings.join(" "),
      "progression-capacity-warning",
    );
  }
  progressionZoomReset.hidden =
    progressionZoomX <= 1.001 && progressionZoomY <= 1.001;
}

document.addEventListener("pointermove", (event) => {
  const drag = progressionPanDrag;
  if (!drag || drag.pointerId !== event.pointerId) {
    return;
  }
  event.preventDefault();
  const soulsDelta =
    ((event.clientX - drag.startX) / drag.plotWidth) * drag.soulsRange;
  const powerDelta =
    ((event.clientY - drag.startY) / drag.plotHeight) * drag.powerRange;
  const nextMinSouls = Math.max(
    drag.minSouls,
    Math.min(
      drag.maxSouls - drag.soulsRange,
      drag.startMinSouls - soulsDelta,
    ),
  );
  const nextMinPower = Math.max(
    drag.minPower,
    Math.min(
      drag.maxPower - drag.powerRange,
      drag.startMinPower + powerDelta,
    ),
  );
  const fullSoulsRange = drag.maxSouls - drag.minSouls;
  const fullPowerRange = drag.maxPower - drag.minPower;
  progressionZoomX = fullSoulsRange / drag.soulsRange;
  progressionZoomCenterX =
    drag.soulsRange === fullSoulsRange
      ? 0.5
      : (nextMinSouls - drag.minSouls) /
        (fullSoulsRange - drag.soulsRange);
  progressionZoomY = fullPowerRange / drag.powerRange;
  progressionZoomCenterY =
    drag.powerRange === fullPowerRange
      ? 0.5
      : (nextMinPower - drag.minPower) /
        (fullPowerRange - drag.powerRange);
  renderSpiritProgressionGraph();
});

function finishProgressionPan(event: PointerEvent): void {
  if (progressionPanDrag?.pointerId !== event.pointerId) {
    return;
  }
  progressionPanDrag = null;
  renderSpiritProgressionGraph();
}

document.addEventListener("pointerup", finishProgressionPan);
document.addEventListener("pointercancel", finishProgressionPan);

function updateProgressionYAxisLabel(): void {
  const selectedAxis = progressionYAxis.selectedOptions[0];
  if (!selectedAxis) {
    return;
  }
  if (selectedAxis.value !== "ability-property") {
    progressionYAxisLabel.textContent = selectedAxis.label;
    return;
  }

  const asset = progressionAbilityAssets.get(progressionAbility.value);
  const property = progressionAbilityProperty.selectedOptions[0];
  progressionYAxisLabel.textContent =
    asset && property?.value
      ? `${asset.name}: ${property.label}`
      : "Ability property";
}

function populateProgressionAbilityProperties(): void {
  const asset = progressionAbilityAssets.get(progressionAbility.value);
  const propertyOptions = asset ? getScalableAbilityProperties(asset) : [];
  if (propertyOptions.length === 0) {
    const emptyOption = document.createElement("option");
    emptyOption.textContent = "No supported scalable properties available";
    emptyOption.disabled = true;
    emptyOption.selected = true;
    progressionAbilityProperty.replaceChildren(emptyOption);
    updateProgressionYAxisLabel();
    return;
  }

  progressionAbilityProperty.replaceChildren(
    ...propertyOptions.map(({ key, label }) => {
      const option = document.createElement("option");
      option.value = key;
      option.textContent = label;
      return option;
    }),
  );
  updateProgressionYAxisLabel();
}

function populateProgressionAbilityOptions(
  hero: Hero,
  assets: Map<string, GameAsset | null>,
): void {
  progressionAbilityAssets = new Map();
  const options: HTMLOptionElement[] = [];
  for (const [slot, identifier] of Object.entries(hero.items)) {
    if (
      !/^(ability_innate\d+|signature\d+)$/.test(slot) ||
      typeof identifier !== "string"
    ) {
      continue;
    }

    const asset = assets.get(identifier);
    if (!asset) {
      continue;
    }
    const value = asset.className ?? identifier;
    if (progressionAbilityAssets.has(value)) {
      continue;
    }
    progressionAbilityAssets.set(value, asset);
    const option = document.createElement("option");
    option.value = value;
    option.textContent = asset.name;
    options.push(option);
  }

  if (options.length === 0) {
    const emptyOption = document.createElement("option");
    emptyOption.textContent = "No ability data available";
    emptyOption.disabled = true;
    emptyOption.selected = true;
    progressionAbility.replaceChildren(emptyOption);
  } else {
    progressionAbility.replaceChildren(...options);
  }
  populateProgressionAbilityProperties();
}

function renderAbilityOrder(
  steps: AbilityOrderStep[],
  assets: Map<string, GameAsset | null>,
): void {
  if (steps.length === 0) {
    const emptyStep = document.createElement("li");
    emptyStep.className = "empty-data";
    emptyStep.textContent = "No ability upgrade order returned for this build.";
    buildAbilityOrder.replaceChildren(emptyStep);
    return;
  }

  buildAbilityOrder.replaceChildren(
    ...steps.map((step) => {
      const listItem = document.createElement("li");
      listItem.className = "ability-order-step";
      const asset = assets.get(String(step.assetId)) ?? null;
      const name = asset
        ? getAssetName(asset)
        : `Unknown ability (ID ${step.assetId})`;
      const extraRows: [string, string][] = [
        ["Ability ID", String(step.assetId)],
      ];
      const metadata: string[] = [];
      if (step.currencyType !== undefined) {
        metadata.push(
          `API currency type ${formatApiValue(step.currencyType)}`,
        );
      }
      if (step.delta !== undefined) {
        metadata.push(`API delta ${formatApiValue(step.delta)}`);
      }
      if (step.annotation) {
        extraRows.push(["Annotation", step.annotation]);
      }
      if (asset) {
        const nameGroup = document.createElement("span");
        nameGroup.className = "ability-order-name";
        const icon = createAssetIcon(asset, "ability-icon");
        if (icon) {
          nameGroup.append(icon);
        }
        nameGroup.append(
          createHoverInfo(
            name,
            renderAssetContent(asset, "ability", extraRows),
            "ability-order-tooltip",
          ),
        );
        listItem.append(nameGroup);
      } else {
        const unresolvedName = document.createElement("span");
        unresolvedName.className = "unresolved-name";
        unresolvedName.textContent = name;
        listItem.append(unresolvedName);
      }
      if (metadata.length > 0) {
        const meta = document.createElement("span");
        meta.className = "ability-order-meta";
        meta.textContent = metadata.join(" · ");
        listItem.append(meta);
      }
      return listItem;
    }),
  );
}

function renderBuildLookup(
  build: CommunityBuild,
  hero: Hero,
  assets: Map<string, GameAsset | null>,
): void {
  progressionBudgetWasCustomized = false;
  buildLookupName.textContent = build.name;
  const summaryEntries: [string, string][] = [
    ["Build ID", String(build.buildId)],
    ["Hero", hero.name],
  ];
  const verboseEntries: [string, string][] = [];
  const buildFields: [string, string][] = [
    ["Author account ID", "author_account_id"],
    ["Last updated (API timestamp)", "last_updated_timestamp"],
    ["Version", "version"],
    ["Language", "language"],
    ["Development build", "development_build"],
    ["Tags", "tags"],
  ];
  for (const [label, key] of buildFields) {
    const value = build.heroBuild[key];
    if (value !== undefined && value !== null) {
      verboseEntries.push([label, formatApiValue(value)]);
      if (key === "version") {
        summaryEntries.push([label, formatApiValue(value)]);
      }
    }
  }
  for (const [label, key] of [
    ["Favorites", "num_favorites"],
    ["Weekly favorites", "num_weekly_favorites"],
  ]) {
    const value = build.payload[key];
    if (value !== undefined && value !== null) {
      verboseEntries.push([label, formatApiValue(value)]);
    }
  }
  const buildRows = createDefinitionList(summaryEntries);
  const heroLabel = Array.from(buildRows.querySelectorAll("dt")).find(
    (term) => term.textContent === "Hero",
  );
  const heroValue = heroLabel?.nextElementSibling;
  if (heroValue) {
    const heroName = document.createElement("span");
    heroName.textContent = hero.name;
    const icon = createHeroIcon(hero, "hero-summary-icon");
    heroValue.classList.add("hero-summary-value");
    heroValue.replaceChildren(...(icon ? [icon, heroName] : [heroName]));
  }
  buildLookupDetails.replaceChildren(...Array.from(buildRows.childNodes));

  const description = build.heroBuild.description;
  if (typeof description === "string" && description.trim().length > 0) {
    const descriptionElement = document.createElement("p");
    descriptionElement.className = "build-tooltip-description";
    descriptionElement.textContent = description;
    buildLookupNameTooltip.replaceChildren(
      descriptionElement,
      createDefinitionList(verboseEntries),
    );
  } else {
    buildLookupNameTooltip.replaceChildren(createDefinitionList(verboseEntries));
  }

  const spiritRules = getHeroSpiritRules(hero);
  currentSpiritRules = spiritRules.rules ?? null;
  currentSpiritRulesError = spiritRules.error ?? null;
  const primaryWeaponId = hero.items.weapon_primary;
  const primaryWeapon =
    typeof primaryWeaponId === "string"
      ? assets.get(primaryWeaponId) ?? null
      : null;
  currentCombatStatRules = combatStatRulesFromHero(
    hero,
    primaryWeapon?.raw ?? null,
  );
  renderHeroAnalysis(hero, assets);
  populateProgressionAbilityOptions(hero, assets);
  renderBuildSections(build.sections, assets);
  renderPurchaseTimeline(build.sections, assets);
  renderAbilityOrder(build.abilityOrder, assets);
  buildLookupRaw.textContent = JSON.stringify(build.payload, null, 2);
  buildLookupResult.hidden = false;
  openProgressionDialog.hidden = false;
}

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  resultsPanel.hidden = true;
  statusMessage.dataset.state = "pending";
  statusMessage.textContent = "Loading hero data…";

  try {
    const heroPayload = await fetchArray("/v1/assets/heroes");

    if (heroPayload.length === 0) {
      throw new Error("The API returned an empty heroes list.");
    }

    const heroes = parseHeroes(heroPayload);
    renderResults(heroes);
    resultsPanel.hidden = false;

    statusMessage.dataset.state = "success";
    statusMessage.textContent =     `Loaded ${heroes.length} ${heroes.length === 1 ? "hero" : "heroes"}. Build analysis is ready.`;
  } catch (error) {
    statusMessage.dataset.state = "error";
    statusMessage.textContent =
      `API check failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    checkButton.disabled = false;
  }
});

buildLookupId.addEventListener("input", () => {
  if (heroSelectionWasAutoDetected) {
    buildLookupHero.value = "";
    heroSelectionWasAutoDetected = false;
  }
});

buildLookupHero.addEventListener("change", () => {
  heroSelectionWasAutoDetected = false;
});

progressionBudget.addEventListener("input", () => {
  progressionBudgetWasCustomized = true;
  const budget = progressionBudget.valueAsNumber;
  progressionBudgetOutput.value =
    Number.isSafeInteger(budget) && budget >= STARTING_SOULS
      ? `Scenario cap: ${budget.toLocaleString("en-US")} net worth`
      : `Enter a whole net worth of at least ${STARTING_SOULS.toLocaleString("en-US")} souls.`;
  renderSpiritProgressionGraph();
});

progressionYAxis.addEventListener("change", () => {
  progressionAbilityControls.hidden =
    progressionYAxis.value !== "ability-property";
  progressionZoomY = 1;
  progressionZoomCenterY = 0.5;
  updateProgressionYAxisLabel();
  renderSpiritProgressionGraph();
});

progressionZoomReset.addEventListener("click", () => {
  progressionZoomX = 1;
  progressionZoomCenterX = 0.5;
  progressionZoomY = 1;
  progressionZoomCenterY = 0.5;
  renderSpiritProgressionGraph();
});

progressionAbility.addEventListener("change", () => {
  progressionZoomY = 1;
  progressionZoomCenterY = 0.5;
  populateProgressionAbilityProperties();
  renderSpiritProgressionGraph();
});
progressionAbilityProperty.addEventListener("change", () => {
  progressionZoomY = 1;
  progressionZoomCenterY = 0.5;
  updateProgressionYAxisLabel();
  renderSpiritProgressionGraph();
});

openProgressionDialog.addEventListener("click", () => {
  progressionDialogContent.append(buildProgressionWorkspace);
  document.body.classList.add("progression-dialog-open");
  progressionDialog.showModal();
});

function closeProgressionDialogAndRestore(): void {
  if (progressionDialog.open) {
    progressionDialog.close();
  }
  buildProgressionHost.append(buildProgressionWorkspace);
  document.body.classList.remove("progression-dialog-open");
}

closeProgressionDialog.addEventListener("click", () => {
  closeProgressionDialogAndRestore();
});

progressionDialog.addEventListener("close", () => {
  buildProgressionHost.append(buildProgressionWorkspace);
  document.body.classList.remove("progression-dialog-open");
});

progressionDialog.addEventListener("click", (event) => {
  if (event.target === progressionDialog) {
    closeProgressionDialogAndRestore();
  }
});

buildLookupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  buildLookupResult.hidden = true;
  buildLookupStatus.dataset.state = "pending";
  buildLookupStatus.textContent = "Looking up build and resolving game data…";

  const controls = [buildLookupHero, buildLookupId, buildLookupSubmit];
  for (const control of controls) {
    control.disabled = true;
  }

  try {
    const selectedHeroId = buildLookupHero.value;
    const selectedHero = selectedHeroId
      ? availableHeroes.find((hero) => hero.id === Number(selectedHeroId))
      : undefined;
    if (selectedHeroId && !selectedHero) {
      throw new Error("The selected hero is not in the loaded hero catalog.");
    }

    const buildId = Number(buildLookupId.value);
    if (!Number.isSafeInteger(buildId) || buildId <= 0) {
      throw new Error("Enter a valid positive build ID.");
    }

    const payload = await fetchArray(
      `/v1/builds?build_id=${encodeURIComponent(String(buildId))}&only_latest=true&limit=1`,
    );
    if (payload.length === 0) {
      throw new Error(`No community build found with ID ${buildId}.`);
    }

    const build = parseCommunityBuild(payload[0]);
    if (build.buildId !== buildId) {
      throw new Error(`The API returned build ID ${build.buildId} instead.`);
    }
    const actualHero = availableHeroes.find((hero) => hero.id === build.heroId);
    if (!actualHero) {
      throw new Error(
        `Build ${buildId} belongs to hero ID ${build.heroId}, which is not in the loaded hero catalog.`,
      );
    }
    if (selectedHero && build.heroId !== selectedHero.id) {
      throw new Error(
        `Build ${buildId} belongs to ${actualHero.name}, not ${selectedHero.name}.`,
      );
    }

    const assets = await resolveGameAssets(build, actualHero);
    renderBuildLookup(build, actualHero, assets);
    buildLookupHero.value = String(actualHero.id);
    heroSelectionWasAutoDetected = !selectedHero;
    buildLookupStatus.dataset.state = "success";
    buildLookupStatus.textContent =
      `Loaded build ${build.buildId} for ${actualHero.name}.` +
      (selectedHero ? "" : " Hero auto-detected from build ID.");
  } catch (error) {
    buildLookupStatus.dataset.state = "error";
    buildLookupStatus.textContent =
      `Build lookup failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    for (const control of controls) {
      control.disabled = false;
    }
  }
});
