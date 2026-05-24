# Three Witnesses Prototype

Vanilla web prototype for the `MOB-11` vertical slice. The current slice is one unfinished case, five suspects, three witnesses, a five-question cap, automatic contradiction surfacing, a binary verdict screen, and local-only event-log export.

## Run it

```bash
npm test
npm run serve
```

Open `http://localhost:4173` in a browser.

There is no build step. The prototype is a static bundle suitable for GitHub Pages or itch.io HTML5 hosting.

## Project layout

- `index.html` and `styles.css`: the single-screen prototype shell.
- `src/game-state.js`: pure state engine, contradiction detection, and event-log formatting.
- `src/app.js`: DOM wiring for witness selection, question flow, suspect notes, verdict commit, and JSON/CSV export.
- `data/cases/unfinished-ledger.json`: the hand-authored case file. This is where new witness/question/answer content should live.
- `tests/game-state.test.js`: focused Node tests for the engine and instrumentation.

## Instrumentation

The UI exports local-only event logs in both JSON and CSV. Current tracked events:

- `session_started`
- `witness_selected`
- `question_asked`
- `suspect_status_set`
- `suspect_locked_in`
- `time_to_verdict`

## Follow-up dev needs

- Add a deployment target for tester access (`itch.io` HTML5 page or equivalent static host).
- Expand the case-data schema only if GameDesigner needs more structured clue metadata; keep testimony hand-authored.
- If the concept survives, the next slice is a proper reveal flow and a cleaner tester handoff/export path, not more cases or procgen.
