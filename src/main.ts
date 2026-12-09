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
const buildDetails = requireElement<HTMLDListElement>("#build-details");
const heroCount = requireElement<HTMLParagraphElement>("#hero-count");
const heroList = requireElement<HTMLDivElement>("#hero-list");

type FeaturedBuild = {
  name: string;
  buildId: number;
  heroId: number;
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

function parseFeaturedBuild(payload: unknown): FeaturedBuild {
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
  };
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
  const hasDescription = descriptionRows.length > 0;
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

function renderResults(build: FeaturedBuild, heroes: Hero[]): void {
  const buildRows = createDefinitionList([
    ["Name", build.name],
    ["Build ID", String(build.buildId)],
    ["Hero ID", String(build.heroId)],
  ]);
  buildDetails.replaceChildren(...Array.from(buildRows.childNodes));

  heroCount.textContent = `${heroes.length} heroes available. Red names have no overview tags or description. Expand a hero, then open a section for details.`;
  heroList.replaceChildren(...heroes.map(renderHero));
}

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  resultsPanel.hidden = true;
  statusMessage.dataset.state = "pending";
  statusMessage.textContent = "Checking the API…";

  try {
    const [buildPayload, heroPayload] = await Promise.all([
      fetchArray("/v1/builds?limit=1"),
      fetchArray("/v1/assets/heroes"),
    ]);

    if (buildPayload.length === 0 || heroPayload.length === 0) {
      throw new Error("The API returned an empty builds or heroes list.");
    }

    const build = parseFeaturedBuild(buildPayload[0]);
    const heroes = parseHeroes(heroPayload);
    renderResults(build, heroes);
    resultsPanel.hidden = false;

    statusMessage.dataset.state = "success";
    statusMessage.textContent =
      `Connected: received ${buildPayload.length} ${buildPayload.length === 1 ? "build" : "builds"} and ${heroes.length} ${heroes.length === 1 ? "hero" : "heroes"}.`;
  } catch (error) {
    statusMessage.dataset.state = "error";
    statusMessage.textContent =
      `API check failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    checkButton.disabled = false;
  }
});
