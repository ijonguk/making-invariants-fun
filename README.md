# 확실하게해드립니다

A silly little game intended to make finding invariants fun (for the most part).

Note, the game is in Korean.

## Game Instructions (KOREAN)

진료실에 찾아온 환자의 사연을 듣고, 환자가 걱정하는 일이 절대로 일어날 수 없다는 걸 **불변식** 처방전으로 안심시켜주세요.

1. 환자의 사연을 끝까지 듣고 처음에 어떤 상태였는지, 어떤 행동을 할 수 있는지, 무엇을 걱정하는지 파악하세요. 처음이라면 화면 위의 **튜토리얼**에서 연습할 수 있습니다.
2. 블록을 드래그해 처방전 불변식을 만들고 **처방하기**를 누르세요. 처음부터 참이고, 어떤 행동을 한 번 해도 계속 참이면서, 환자가 걱정하는 상태는 제외하는 식을 찾으면 됩니다.
3. 처방이 맞지 않으면 환자의 답변과 **반례**에 나온 상태를 확인하고 식을 고쳐 보세요. 처방이 통과해야 다음 환자를 진료할 수 있습니다!

## Build and preview

Run `npm ci`, then `npm run build` to generate the static site in `dist/`. Puzzle generation, block parsing, and verification with Z3 WebAssembly all run in the browser.

After building, run `npm start` and open [http://127.0.0.1:8424/](http://127.0.0.1:8424/). The preview uses [uv](https://docs.astral.sh/uv/getting-started/installation/) to run a standard-library Python script. You can also run it directly with `uv run game.py`.

## Browser verification

The game loads the single-threaded Z3 4.16.0 WebAssembly build from `z3-josh` on the first submission. A dedicated Web Worker checks SMT-LIB formulas locally. GitHub Pages needs no custom headers or service worker. Keep `isolation-worker.js` at its old URL so browsers can retire earlier registrations.

Run `npm test` for campaign and editor tests. After `npm run build`, run `node browser-test.mjs` and open the printed local URL in each browser. The test hides the service worker API, serves the game without isolation headers, checks that `x = 0` produces the transition from 0 to 1, then verifies that `x ≤ 3` passes. The tab title and terminal report the result. Stop the test server with Ctrl+C.

## Campaign and saves

A new campaign covers two in-game workweeks, with three patients each weekday. The patient lineup can vary between campaigns. Free practice unlocks after the 30th visit. Reopening the game in the same browser restores the patient lineup, prescription, and progress. Visits already started in older campaigns are preserved when their saves are migrated.

## Editing patients

Edit the ten JSON files in [patients](patients/). Each file defines five cases. The groups in [campaign.mjs](campaign.mjs) determine which cases can fill each daily slot. Start with [week1-monday.json](patients/week1-monday.json). With `npm start`, save the file and refresh the browser. For an existing static deployment, upload the edited JSON to the matching path under `patients/`. A full build copies all ten files into `dist/patients/`.

| Field | Meaning |
| --- | --- |
| `pre` | Declare the integer state and its starting values, e.g. `var x, y := {C}, 0`. |
| `steps` | Each line is one possible move, e.g. `if x >= 1 then x, y := x - 1, y + 1`. Assignments are simultaneous. Omitted variables keep their values. Use `skip` for an idle move. |
| `bad`, `invariant` | The feared state and a verified example prescription. Operators include `== != <= >= + - * % && || ==>`. Players may submit any invariant Z3 proves. |
| `blockLabels` | Short names for variables in hints, blocks, and prescriptions, e.g. `{"x": "오리"}`. Numeric constants appear as numbers. |
| `story` | One string per speech bubble. Text and rules share holes such as `{C}` or `{C + 1}`. |
| `replies.success` | One speech bubble when the prescription passes. Accepts the same parameter holes as the story. |
| `replies` | `initial`, `step`, and `bad` are the three counterexample replies. In reply text, `{B}` and `{A}` describe the before and after states. Use `{before.x}` or `{after.x}` for an individual value. The after state exists for step failures. |
| `replies.state`, `labels` | A state format like `도장 {x}개`, or a dictionary of variable labels. Label-based replies append the state evidence automatically unless the reply includes it explicitly. |
| `aliases` | Optional map from a visible block name to its predicate, e.g. `"[준비]": "( q == 0 )"`. |
| `parameters`, `variants` | Optional additional seeded draws and derived values, or a list of alternative field overrides from which one is drawn. |

The advanced examples in week two use `shuffle` for permutations, `at` for indexed selection and `lookup` for named selection. A `legacy` value preserves draws for older saves. Optional `goal` and `traceLength` check that a procedural phase can be reached in the stated number of steps. Preserve visit order for existing saves. Run `npm test` after changing rules to verify the campaign with Z3.
