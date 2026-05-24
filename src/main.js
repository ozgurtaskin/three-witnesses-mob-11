import { bootstrap } from "./app.js";

async function loadCaseData() {
  const response = await fetch("./data/cases/unfinished-ledger.json");
  if (!response.ok) {
    throw new Error(`Failed to load case data (${response.status})`);
  }

  return response.json();
}

async function main() {
  const root = document.querySelector("#app");
  try {
    const caseData = await loadCaseData();
    bootstrap(root, caseData);
  } catch (error) {
    root.innerHTML = `
      <div class="shell">
        <section class="panel">
          <h1 class="section-title">Prototype failed to boot</h1>
          <p class="support-copy">${error instanceof Error ? error.message : "Unknown error"}</p>
        </section>
      </div>
    `;
  }
}

main();
