import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  askQuestion,
  commitVerdict,
  createGameState,
  exportEventsToCsv,
  listAvailableQuestions,
  recordWitnessSelection,
  setSuspectStatus
} from "../src/game-state.js";

const caseData = JSON.parse(
  await readFile(new URL("../data/cases/unfinished-ledger.json", import.meta.url), "utf8")
);

test("createGameState exposes the five-question case structure", () => {
  const state = createGameState(caseData, 10_000);

  assert.equal(state.caseId, "unfinished-ledger");
  assert.equal(state.questionLimit, 5);
  assert.equal(state.remainingQuestions, 5);
  assert.equal(state.suspects.length, 5);
  assert.equal(state.witnesses.length, 3);
  assert.deepEqual(
    listAvailableQuestions(state, "vesa-quin").map((question) => question.id),
    ["midnight", "ledger", "mud", "argument"]
  );
});

test("asking two conflicting testimony entries surfaces a contradiction cluster", () => {
  let state = createGameState(caseData, 25_000);

  state = askQuestion(state, "vesa-quin", "ledger", 26_000).state;
  state = askQuestion(state, "orrin-pell", "ledger", 27_000).state;

  assert.equal(state.remainingQuestions, 3);
  assert.equal(state.answers.length, 2);
  assert.equal(state.contradictions.length, 1);
  assert.equal(state.contradictions[0].fact, "torn-page-holder");
  assert.equal(state.contradictions[0].claims.length, 2);
  assert.equal(state.events.filter((event) => event.type === "question_asked").length, 2);
  assert.deepEqual(
    listAvailableQuestions(state, "vesa-quin").map((question) => question.id),
    ["midnight", "mud", "argument"]
  );
});

test("suspect notes update and verdict commit writes the instrumentation summary", () => {
  let state = createGameState(caseData, 100_000);
  state = setSuspectStatus(state, "sera-dane", "watch", 101_000);
  const result = commitVerdict(state, "sera-dane", 112_500);

  assert.equal(result.correct, true);
  assert.equal(result.state.verdict.suspectId, "sera-dane");
  assert.equal(result.state.verdict.elapsedMs, 12_500);
  assert.equal(result.state.suspectStatuses["sera-dane"], "watch");
  assert.deepEqual(
    result.state.events.slice(-2).map((event) => event.type),
    ["suspect_locked_in", "time_to_verdict"]
  );
});

test("recordWitnessSelection writes the picker interaction to the event log", () => {
  const state = createGameState(caseData, 2_000);
  const next = recordWitnessSelection(state, "sister-cal", 3_250);

  assert.equal(next.events.at(-1).type, "witness_selected");
  assert.equal(next.events.at(-1).witnessId, "sister-cal");
  assert.equal(next.events.at(-1).elapsedMs, 1_250);
});

test("exportEventsToCsv keeps the event log download-ready", () => {
  const state = createGameState(caseData, 5_000);
  const csv = exportEventsToCsv(state.events);

  assert.match(csv, /type,round,elapsedMs/);
  assert.match(csv, /session_started/);
});
