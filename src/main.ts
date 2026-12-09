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
const heroList = requireElement<HTMLUListElement>("#hero-list");

type FeaturedBuild = {
  name: string;
  buildId: number;
  heroId: number;
};

type Hero = {
  id: number;
  name: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
      typeof value.name !== "string"
    ) {
      throw new Error("The heroes endpoint returned an unexpected hero shape.");
    }

    return { id: value.id, name: value.name };
  });
}

function renderResults(build: FeaturedBuild, heroes: Hero[]): void {
  buildDetails.replaceChildren();
  for (const [label, value] of [
    ["Name", build.name],
    ["Build ID", String(build.buildId)],
    ["Hero ID", String(build.heroId)],
  ]) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    buildDetails.append(term, description);
  }

  heroCount.textContent = `${heroes.length} heroes available`;
  heroList.replaceChildren();
  for (const hero of heroes.slice(0, 8)) {
    const item = document.createElement("li");
    item.textContent = `${hero.name} (ID ${hero.id})`;
    heroList.append(item);
  }
  if (heroes.length > 8) {
    const remaining = document.createElement("li");
    remaining.textContent = `And ${heroes.length - 8} more`;
    heroList.append(remaining);
  }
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
