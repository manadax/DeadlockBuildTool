import "./style.css";

const apiBaseUrl = "https://api.deadlock-api.com";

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
const buildLookupDescription =
  requireElement<HTMLParagraphElement>("#build-lookup-description");
const buildLookupSections =
  requireElement<HTMLDivElement>("#build-lookup-sections");
const buildLookupRaw = requireElement<HTMLPreElement>("#build-lookup-raw");

type BuildMod = {
  assetId: number;
  annotation?: string;
};

type BuildSection = {
  name: string;
  description?: string;
  items: BuildMod[];
};

type ItemAsset = {
  id: number;
  name: string;
};

type CommunityBuild = {
  name: string;
  buildId: number;
  heroId: number;
  heroBuild: Record<string, unknown>;
  payload: Record<string, unknown>;
  sections: BuildSection[];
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
  items: Record<string, unknown>;
  levelInfo: Record<string, unknown>;
};

let availableHeroes: Hero[] = [];
const itemAssetCache = new Map<number, ItemAsset | null>();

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
      items,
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
  };
}

async function fetchItemAsset(id: number): Promise<ItemAsset | null> {
  if (itemAssetCache.has(id)) {
    return itemAssetCache.get(id) ?? null;
  }

  const path = `/v1/assets/items/${encodeURIComponent(String(id))}`;
  const response = await fetch(new URL(path, apiBaseUrl));
  if (response.status === 404) {
    itemAssetCache.set(id, null);
    return null;
  }
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}.`);
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    payload.id !== id ||
    typeof payload.name !== "string"
  ) {
    throw new Error(`${path} returned an unexpected item asset.`);
  }

  const asset = { id: payload.id, name: payload.name };
  itemAssetCache.set(id, asset);
  return asset;
}

async function resolveBuildItemAssets(
  sections: BuildSection[],
): Promise<Map<number, ItemAsset | null>> {
  const ids = Array.from(
    new Set(sections.flatMap((section) => section.items.map((item) => item.assetId))),
  );
  const uncachedIds = ids.filter((id) => !itemAssetCache.has(id));
  for (let index = 0; index < uncachedIds.length; index += 5) {
    await Promise.all(
      uncachedIds.slice(index, index + 5).map(fetchItemAsset),
    );
  }

  return new Map(
    ids.map((id) => [id, itemAssetCache.get(id) ?? null]),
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
      items: value.items,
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
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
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
  buildLookupHero.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a hero";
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

function renderBuildSections(
  sections: BuildSection[],
  itemAssets: Map<number, ItemAsset | null>,
): void {
  if (sections.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.textContent = "No item sections were returned for this build.";
    buildLookupSections.replaceChildren(emptyMessage);
    return;
  }

  const sectionElements = sections.map((section) => {
    const itemCount = section.items.length;
    const sectionDetails = createDetails(
      `${section.name} (${itemCount} ${itemCount === 1 ? "item" : "items"})`,
      "build-item-section",
    );
    if (section.description?.trim()) {
      const description = document.createElement("p");
      description.className = "build-item-description";
      description.textContent = section.description;
      sectionDetails.append(description);
    }

    if (section.items.length === 0) {
      const emptyMessage = document.createElement("p");
      emptyMessage.textContent = "No items listed in this section.";
      sectionDetails.append(emptyMessage);
      return sectionDetails;
    }

    const itemList = document.createElement("ul");
    itemList.className = "build-item-list";
    for (const item of section.items) {
      const row = document.createElement("li");
      row.className = "build-item";
      const asset = itemAssets.get(item.assetId);

      const name = document.createElement("span");
      name.className = "build-item-name";
      name.textContent = asset?.name ?? "Unknown item";
      row.append(name);

      const id = document.createElement("span");
      id.className = "build-item-id";
      id.textContent = `ID ${item.assetId}`;
      row.append(id);

      if (item.annotation) {
        const annotation = document.createElement("span");
        annotation.className = "build-item-annotation";
        annotation.textContent = item.annotation;
        row.append(annotation);
      }
      if (!asset) {
        row.classList.add("build-item--unresolved");
        const missingAsset = document.createElement("span");
        missingAsset.className = "build-item-annotation";
        missingAsset.textContent = "Item asset unavailable";
        row.append(missingAsset);
      }

      itemList.append(row);
    }
    sectionDetails.append(itemList);
    return sectionDetails;
  });

  buildLookupSections.replaceChildren(...sectionElements);
}

function renderBuildLookup(
  build: CommunityBuild,
  hero: Hero,
  itemAssets: Map<number, ItemAsset | null>,
): void {
  buildLookupName.textContent = build.name;
  const entries: [string, string][] = [
    ["Build ID", String(build.buildId)],
    ["Hero", hero.name],
  ];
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
      entries.push([label, formatApiValue(value)]);
    }
  }
  for (const [label, key] of [
    ["Favorites", "num_favorites"],
    ["Weekly favorites", "num_weekly_favorites"],
  ]) {
    const value = build.payload[key];
    if (value !== undefined && value !== null) {
      entries.push([label, formatApiValue(value)]);
    }
  }
  const buildRows = createDefinitionList(entries);
  buildLookupDetails.replaceChildren(...Array.from(buildRows.childNodes));

  const description = build.heroBuild.description;
  if (typeof description === "string" && description.trim().length > 0) {
    buildLookupDescription.textContent = description;
    buildLookupDescription.hidden = false;
  } else {
    buildLookupDescription.textContent = "";
    buildLookupDescription.hidden = true;
  }

  renderBuildSections(build.sections, itemAssets);
  buildLookupRaw.textContent = JSON.stringify(build.payload, null, 2);
  buildLookupResult.hidden = false;
}

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  resultsPanel.hidden = true;
  statusMessage.dataset.state = "pending";
  statusMessage.textContent = "Checking the API…";

  try {
    const heroPayload = await fetchArray("/v1/assets/heroes");

    if (heroPayload.length === 0) {
      throw new Error("The API returned an empty heroes list.");
    }

    const heroes = parseHeroes(heroPayload);
    renderResults(heroes);
    resultsPanel.hidden = false;

    statusMessage.dataset.state = "success";
    statusMessage.textContent = `Connected: received ${heroes.length} ${heroes.length === 1 ? "hero" : "heroes"}. Build lookup is ready.`;
  } catch (error) {
    statusMessage.dataset.state = "error";
    statusMessage.textContent =
      `API check failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    checkButton.disabled = false;
  }
});

buildLookupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  buildLookupResult.hidden = true;
  buildLookupStatus.dataset.state = "pending";
  buildLookupStatus.textContent = "Looking up build and resolving item names…";

  const controls = [buildLookupHero, buildLookupId, buildLookupSubmit];
  for (const control of controls) {
    control.disabled = true;
  }

  try {
    const selectedHero = availableHeroes.find(
      (hero) => hero.id === Number(buildLookupHero.value),
    );
    if (!selectedHero) {
      throw new Error("Select a hero before looking up a build.");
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
    if (build.heroId !== selectedHero.id) {
      const actualHero = availableHeroes.find(
        (hero) => hero.id === build.heroId,
      );
      throw new Error(
        `Build ${buildId} belongs to ${actualHero?.name ?? `hero ID ${build.heroId}`}, not ${selectedHero.name}.`,
      );
    }

    const itemAssets = await resolveBuildItemAssets(build.sections);
    renderBuildLookup(build, selectedHero, itemAssets);
    buildLookupStatus.dataset.state = "success";
    buildLookupStatus.textContent = `Loaded build ${build.buildId} for ${selectedHero.name}.`;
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
