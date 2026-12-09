import "./style.css";

const apiBaseUrl = "https://api.deadlock-api.com";
const checkButton = document.querySelector<HTMLButtonElement>("#check-api");
const statusMessage = document.querySelector<HTMLParagraphElement>("#api-status");

if (!checkButton || !statusMessage) {
  throw new Error("API check controls are missing from the page.");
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

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  statusMessage.dataset.state = "pending";
  statusMessage.textContent = "Checking the API…";

  try {
    const [builds, heroes] = await Promise.all([
      fetchArray("/v1/builds?limit=1"),
      fetchArray("/v1/assets/heroes"),
    ]);

    if (builds.length === 0 || heroes.length === 0) {
      throw new Error("The API returned an empty builds or heroes list.");
    }

    statusMessage.dataset.state = "success";
    statusMessage.textContent =
      `Connected: received ${builds.length} build and ${heroes.length} heroes.`;
  } catch (error) {
    statusMessage.dataset.state = "error";
    statusMessage.textContent =
      `API check failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    checkButton.disabled = false;
  }
});
