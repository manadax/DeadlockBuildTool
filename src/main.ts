import "./style.css";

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
  items: Record<string, unknown>;
  images: Record<string, unknown>;
  levelInfo: Record<string, unknown>;
};

let availableHeroes: Hero[] = [];
let heroSelectionWasAutoDetected = false;
const gameAssetCache = new Map<string, GameAsset | null>();
let tooltipId = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  const heroAbilityIds = Object.entries(hero.items)
    .filter(([slot, value]) =>
      /^(ability_innate\d+|signature\d+)$/.test(slot) &&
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
  const identifiers = Array.from(new Set([...heroAbilityIds, ...buildAssetIds]));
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
      items: value.items,
      images: isRecord(value.images) ? value.images : {},
      levelInfo: value.level_info,
    };
  });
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

  renderHeroAnalysis(hero, assets);
  renderBuildSections(build.sections, assets);
  renderAbilityOrder(build.abilityOrder, assets);
  buildLookupRaw.textContent = JSON.stringify(build.payload, null, 2);
  buildLookupResult.hidden = false;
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
