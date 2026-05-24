function buildLookup(items) {
  return Object.fromEntries(items.map((item) => [item.id, item]));
}

function createEvent(type, round, startedAt, timestamp, payload = {}) {
  return {
    type,
    round,
    elapsedMs: Math.max(0, timestamp - startedAt),
    timestamp,
    ...payload
  };
}

function quoteCsv(value) {
  const rendered = value == null ? "" : String(value);
  return `"${rendered.replaceAll("\"", "\"\"")}"`;
}

function formatClaimValue(value, suspectLookup) {
  if (value === true) {
    return "Yes";
  }

  if (value === false) {
    return "No";
  }

  if (value === "none") {
    return "No one";
  }

  return suspectLookup[value]?.name ?? String(value);
}

function buildContradictions(caseData, answers) {
  const suspectLookup = buildLookup(caseData.suspects);
  const grouped = new Map();

  for (const answer of answers) {
    for (const claim of answer.claims) {
      const key = `${claim.subjectId}|${claim.fact}`;
      const entry = grouped.get(key) ?? {
        key,
        subjectId: claim.subjectId,
        fact: claim.fact,
        label: claim.label,
        claims: []
      };

      entry.claims.push({
        ...claim,
        witnessId: answer.witnessId,
        witnessName: answer.witnessName,
        questionId: answer.questionId,
        questionLabel: answer.questionLabel,
        answerText: answer.text,
        valueLabel: formatClaimValue(claim.value, suspectLookup)
      });

      grouped.set(key, entry);
    }
  }

  return [...grouped.values()]
    .filter((entry) => new Set(entry.claims.map((claim) => String(claim.value))).size > 1)
    .sort((left, right) => left.label.localeCompare(right.label));
}

function nextRound(state) {
  return state.answers.length + 1;
}

export function createGameState(caseData, startedAt = Date.now()) {
  return {
    startedAt,
    caseData,
    caseId: caseData.id,
    questionLimit: caseData.questionLimit,
    remainingQuestions: caseData.questionLimit,
    suspects: caseData.suspects,
    witnesses: caseData.witnesses,
    answers: [],
    contradictions: [],
    suspectStatuses: {},
    verdict: null,
    events: [createEvent("session_started", 0, startedAt, startedAt, { caseId: caseData.id })]
  };
}

export function listAvailableQuestions(state, witnessId) {
  const testimony = state.caseData.testimony[witnessId];
  if (!testimony) {
    return [];
  }

  const askedIds = new Set(
    state.answers
      .filter((answer) => answer.witnessId === witnessId)
      .map((answer) => answer.questionId)
  );

  return state.caseData.questions.filter(
    (question) => testimony[question.id] && !askedIds.has(question.id)
  );
}

export function askQuestion(state, witnessId, questionId, timestamp = Date.now()) {
  if (state.verdict) {
    throw new Error("Case already closed.");
  }

  if (state.remainingQuestions <= 0) {
    throw new Error("No questions remaining.");
  }

  const witnessLookup = buildLookup(state.witnesses);
  const questionLookup = buildLookup(state.caseData.questions);
  const witness = witnessLookup[witnessId];
  const question = questionLookup[questionId];
  const testimony = state.caseData.testimony[witnessId]?.[questionId];

  if (!witness || !question || !testimony) {
    throw new Error("Question not available for this witness.");
  }

  const duplicate = state.answers.some(
    (answer) => answer.witnessId === witnessId && answer.questionId === questionId
  );

  if (duplicate) {
    throw new Error("This witness has already answered that question.");
  }

  const round = nextRound(state);
  const answer = {
    round,
    witnessId,
    witnessName: witness.name,
    witnessRole: witness.role,
    questionId,
    questionLabel: question.label,
    text: testimony.text,
    claims: testimony.claims
  };
  const answers = [...state.answers, answer];
  const contradictions = buildContradictions(state.caseData, answers);

  return {
    state: {
      ...state,
      answers,
      contradictions,
      remainingQuestions: state.remainingQuestions - 1,
      events: [
        ...state.events,
        createEvent("question_asked", round, state.startedAt, timestamp, {
          witnessId,
          witnessName: witness.name,
          questionId,
          questionLabel: question.label
        })
      ]
    },
    answer
  };
}

export function setSuspectStatus(state, suspectId, status, timestamp = Date.now()) {
  return {
    ...state,
    suspectStatuses: {
      ...state.suspectStatuses,
      [suspectId]: status
    },
    events: [
      ...state.events,
      createEvent("suspect_status_set", nextRound(state), state.startedAt, timestamp, {
        suspectId,
        status
      })
    ]
  };
}

export function recordWitnessSelection(state, witnessId, timestamp = Date.now()) {
  const witnessLookup = buildLookup(state.witnesses);
  const witness = witnessLookup[witnessId];
  if (!witness) {
    throw new Error("Unknown witness.");
  }

  return {
    ...state,
    events: [
      ...state.events,
      createEvent("witness_selected", nextRound(state), state.startedAt, timestamp, {
        witnessId,
        witnessName: witness.name
      })
    ]
  };
}

export function commitVerdict(state, suspectId, timestamp = Date.now()) {
  if (state.verdict) {
    throw new Error("Verdict already locked.");
  }

  const correct = state.caseData.culpritId === suspectId;
  const elapsedMs = Math.max(0, timestamp - state.startedAt);
  const round = nextRound(state);
  const verdict = {
    suspectId,
    correct,
    elapsedMs
  };

  return {
    correct,
    state: {
      ...state,
      verdict,
      events: [
        ...state.events,
        createEvent("suspect_locked_in", round, state.startedAt, timestamp, {
          suspectId,
          correct
        }),
        createEvent("time_to_verdict", round, state.startedAt, timestamp, {
          suspectId,
          elapsedMs
        })
      ]
    }
  };
}

export function exportEventsToCsv(events) {
  const columns = ["type", "round", "elapsedMs", "timestamp", "witnessId", "questionId", "suspectId", "status", "correct"];
  const rows = events.map((event) =>
    columns.map((column) => quoteCsv(event[column])).join(",")
  );

  return [columns.join(","), ...rows].join("\n");
}
