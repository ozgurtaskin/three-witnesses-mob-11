import {
  askQuestion,
  commitVerdict,
  createGameState,
  exportEventsToCsv,
  listAvailableQuestions,
  recordWitnessSelection,
  setSuspectStatus
} from "./game-state.js";

const STATUS_LABELS = {
  open: "Open",
  watch: "Watch",
  clear: "Cleared"
};

function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function formatElapsed(ms) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function buildExportPayload(state) {
  return {
    caseId: state.caseId,
    askedCount: state.answers.length,
    remainingQuestions: state.remainingQuestions,
    contradictionCount: state.contradictions.length,
    verdict: state.verdict,
    events: state.events
  };
}

function downloadFile(name, type, content) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function renderWitnesses(state, selectedWitnessId) {
  return state.witnesses
    .map((witness) => {
      const activeClass = witness.id === selectedWitnessId ? " active-witness" : "";
      return `
        <button class="witness-button" data-select-witness="${witness.id}" ${state.verdict ? "disabled" : ""}>
          <article class="witness-card${activeClass}">
            <div class="witness-top">
              <div>
                <h3 class="witness-name">${escapeHtml(witness.name)}</h3>
                <div class="witness-role">${escapeHtml(witness.role)}</div>
              </div>
            </div>
            <p class="witness-bias">${escapeHtml(witness.bias)}</p>
          </article>
        </button>
      `;
    })
    .join("");
}

function renderQuestions(state, selectedWitnessId) {
  const availableQuestions = listAvailableQuestions(state, selectedWitnessId);
  if (!selectedWitnessId) {
    return `<div class="empty-state">Pick a witness to reveal their question pool.</div>`;
  }

  if (!availableQuestions.length) {
    return `<div class="empty-state">That witness has nothing new left to say. Try another angle.</div>`;
  }

  return availableQuestions
    .map(
      (question) => `
        <button class="question-button" data-ask-question="${question.id}" ${state.verdict ? "disabled" : ""}>
          ${escapeHtml(question.label)}
          <span>Round ${state.answers.length + 1} of ${state.questionLimit}</span>
        </button>
      `
    )
    .join("");
}

function renderSuspects(state, selectedSuspectId) {
  return state.suspects
    .map((suspect) => {
      const status = state.suspectStatuses[suspect.id] ?? "open";
      const activeClass = suspect.id === selectedSuspectId ? " active-suspect" : "";
      return `
        <article class="suspect-card status-${status}${activeClass}">
          <div class="suspect-top">
            <div>
              <h3 class="suspect-name">${escapeHtml(suspect.name)}</h3>
              <div class="suspect-role">${escapeHtml(suspect.role)}</div>
            </div>
            <div class="status-badge status-${status}">${STATUS_LABELS[status]}</div>
          </div>
          <p class="suspect-summary">${escapeHtml(suspect.summary)}</p>
          <div class="suspect-actions">
            <button class="ghost-button" data-select-suspect="${suspect.id}" ${state.verdict ? "disabled" : ""}>Lock Target</button>
            <button class="status-button" data-set-status="${suspect.id}" data-status="watch" ${state.verdict ? "disabled" : ""}>Watch</button>
            <button class="status-button" data-set-status="${suspect.id}" data-status="clear" ${state.verdict ? "disabled" : ""}>Clear</button>
            <button class="status-button" data-set-status="${suspect.id}" data-status="open" ${state.verdict ? "disabled" : ""}>Reopen</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderAnswers(state) {
  if (!state.answers.length) {
    return `<div class="empty-state">No testimony logged yet. Pick a witness, spend a question, and the contradiction board will start filling itself in.</div>`;
  }

  return state.answers
    .map(
      (answer) => `
        <article class="answer-card">
          <div class="answer-top">
            <div>
              <strong>${escapeHtml(answer.witnessName)}</strong>
              <div class="small-note">${escapeHtml(answer.questionLabel)}</div>
            </div>
            <div class="round-badge">Round ${answer.round}</div>
          </div>
          <p class="answer-text">${escapeHtml(answer.text)}</p>
        </article>
      `
    )
    .join("");
}

function renderContradictions(state) {
  if (!state.contradictions.length) {
    return `<div class="empty-state">Contradictions will appear here once two witnesses disagree about the same fact.</div>`;
  }

  return state.contradictions
    .map(
      (item) => `
        <article class="contradiction-card">
          <div class="contradiction-top">
            <strong>${escapeHtml(item.label)}</strong>
            <div class="round-badge">${item.claims.length} conflicting claims</div>
          </div>
          <ul class="claim-list">
            ${item.claims
              .map(
                (claim) => `
                  <li class="contradiction-claim">
                    <strong>${escapeHtml(claim.witnessName)}</strong> says
                    <em>${escapeHtml(claim.valueLabel)}</em>.
                  </li>
                `
              )
              .join("")}
          </ul>
        </article>
      `
    )
    .join("");
}

function renderVerdict(state, selectedSuspectId) {
  if (state.verdict) {
    const suspect = state.suspects.find((entry) => entry.id === state.verdict.suspectId);
    const resultClass = state.verdict.correct ? "correct" : "wrong";
    const title = state.verdict.correct ? "Verdict: Correct" : "Verdict: Wrong";
    const body = state.verdict.correct
      ? `You named ${suspect?.name ?? "the culprit"} before the file closed.`
      : `You locked in ${suspect?.name ?? "that suspect"}, and the file closed against you.`;

    return `
      <article class="verdict-card ${resultClass}">
        <div class="verdict-top">
          <h3 class="verdict-title">${title}</h3>
          <div class="round-badge">${formatElapsed(state.verdict.elapsedMs)}</div>
        </div>
        <p class="verdict-body">${escapeHtml(body)}</p>
        <p class="footer-note">No reveal is included in this prototype slice. Export the local event log before starting the next tester.</p>
      </article>
    `;
  }

  const suspect = state.suspects.find((entry) => entry.id === selectedSuspectId);
  const disabled = !suspect ? "disabled" : "";
  const copy = state.remainingQuestions
    ? `You still have ${state.remainingQuestions} question${state.remainingQuestions === 1 ? "" : "s"} left, but you can accuse early if the contradiction board feels conclusive.`
    : "No questions remain. Pick a suspect and lock the file.";

  return `
    <article class="verdict-card">
      <div class="verdict-top">
        <h3 class="verdict-title">Lock The File</h3>
        <div class="round-badge">${state.answers.length}/${state.questionLimit} questions used</div>
      </div>
      <p class="verdict-body">${escapeHtml(copy)}</p>
      <div class="verdict-actions">
        <button class="commit-button" data-commit-verdict ${disabled}>Accuse ${escapeHtml(suspect?.name ?? "..." )}</button>
      </div>
    </article>
  `;
}

function render(root, state, selectedWitnessId, selectedSuspectId) {
  root.innerHTML = `
    <div class="shell">
      <header class="masthead">
        <div class="eyebrow">Three Witnesses Prototype</div>
        <div class="masthead-grid">
          <div>
            <h1 class="title">${escapeHtml(state.caseData.title)}</h1>
            <p class="hook">${escapeHtml(state.caseData.hook)}</p>
            <div class="chips">
              <div class="chip">${state.answers.length}/${state.questionLimit} questions spent</div>
              <div class="chip">${state.contradictions.length} contradiction cluster${state.contradictions.length === 1 ? "" : "s"}</div>
              <div class="chip">${formatElapsed((state.verdict?.elapsedMs ?? (Date.now() - state.startedAt)))}</div>
            </div>
          </div>
          <aside class="meta-card">
            <h2>Case Rule</h2>
            <p>The witnesses may bend the truth, but the case does not. Cross-reference the conflicts, manage your own suspect notes, then lock a single accusation.</p>
          </aside>
        </div>
        <div class="action-row">
          <button class="action-button" data-export="json">Export Event Log JSON</button>
          <button class="ghost-button" data-export="csv">Export Event Log CSV</button>
        </div>
      </header>

      <div class="board">
        <section class="panel">
          <h2 class="section-title">Suspects</h2>
          <p class="support-copy">Five suspects, one accusation. Use Watch and Clear to manage your own theory without losing the final lock target.</p>
          <div class="suspect-grid">
            ${renderSuspects(state, selectedSuspectId)}
          </div>
        </section>

        <section class="panel">
          <h2 class="section-title">Interrogate</h2>
          <p class="support-copy">Pick a witness, then spend one of five questions. Each witness only answers the topics they actually know.</p>
          <div class="witness-list">
            ${renderWitnesses(state, selectedWitnessId)}
          </div>
          <div class="question-list">
            ${renderQuestions(state, selectedWitnessId)}
          </div>
          ${renderVerdict(state, selectedSuspectId)}
        </section>

        <section class="panel">
          <h2 class="section-title">Deduction Board</h2>
          <p class="support-copy">Raw testimony stays on top. Automatic contradiction clusters appear underneath once two answers collide on the same fact.</p>
          <div class="answer-list">
            ${renderAnswers(state)}
          </div>
          <h3 class="section-title">Contradictions</h3>
          <div class="contradiction-list">
            ${renderContradictions(state)}
          </div>
        </section>
      </div>
    </div>
  `;
}

export function bootstrap(root, caseData) {
  let state = createGameState(caseData);
  let selectedWitnessId = caseData.witnesses[0]?.id ?? null;
  let selectedSuspectId = null;

  render(root, state, selectedWitnessId, selectedSuspectId);

  root.addEventListener("click", (event) => {
    const witnessButton = event.target.closest("[data-select-witness]");
    if (witnessButton) {
      selectedWitnessId = witnessButton.dataset.selectWitness;
      state = recordWitnessSelection(state, selectedWitnessId, Date.now());
      render(root, state, selectedWitnessId, selectedSuspectId);
      return;
    }

    const questionButton = event.target.closest("[data-ask-question]");
    if (questionButton && selectedWitnessId) {
      const questionId = questionButton.dataset.askQuestion;
      const result = askQuestion(state, selectedWitnessId, questionId, Date.now());
      state = result.state;
      render(root, state, selectedWitnessId, selectedSuspectId);
      return;
    }

    const suspectButton = event.target.closest("[data-select-suspect]");
    if (suspectButton) {
      selectedSuspectId = suspectButton.dataset.selectSuspect;
      render(root, state, selectedWitnessId, selectedSuspectId);
      return;
    }

    const statusButton = event.target.closest("[data-set-status]");
    if (statusButton) {
      const suspectId = statusButton.dataset.setStatus;
      const status = statusButton.dataset.status;
      state = setSuspectStatus(state, suspectId, status, Date.now());
      render(root, state, selectedWitnessId, selectedSuspectId);
      return;
    }

    const verdictButton = event.target.closest("[data-commit-verdict]");
    if (verdictButton && selectedSuspectId) {
      const result = commitVerdict(state, selectedSuspectId, Date.now());
      state = result.state;
      render(root, state, selectedWitnessId, selectedSuspectId);
      return;
    }

    const exportButton = event.target.closest("[data-export]");
    if (exportButton) {
      const format = exportButton.dataset.export;
      const timestamp = new Date().toISOString().replaceAll(":", "-");
      if (format === "json") {
        const content = JSON.stringify(buildExportPayload(state), null, 2);
        downloadFile(`${state.caseId}-${timestamp}.json`, "application/json", content);
      } else {
        downloadFile(`${state.caseId}-${timestamp}.csv`, "text/csv", exportEventsToCsv(state.events));
      }
    }
  });
}
