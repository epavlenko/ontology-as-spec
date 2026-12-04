# Templates

<!-- ont: ent.tool-copy@cea475, concept.oracle@88e2a7 -->

Starting files for every artifact. The set is itself a valid, tiny project: `node tools/ont-check/ont-check.mjs --config templates/ont.config.json` passes on it, so a broken template is caught in CI.

Copy what you need, replace the placeholder concepts (`ent.thing`, `field.thing.state`, `view.thing.page`, `action.close`) with your own, and adjust the paths in `ont.config.json`.

| File                                   | Part                                                            |
| -------------------------------------- | --------------------------------------------------------------- |
| `ontology.md`                          | one definition table per entity, screens, implementation status, divergences, retired IDs (parts 1 and 3) |
| `decisions.md`                         | decision log (part 2)                                           |
| `mockup/index.html`                    | wiring for `data-ont` and generated tooltips (part 4)            |
| `mockup/ontology-map.md`               | UI-to-ontology map (part 4)                                     |
| `contracts/ontology.schema.json`       | contracts generated from the field types (part 1)               |
| `help/thing.md`, `help/terms.md`       | a help page anchored to concepts, and the generated terms page (part 9) |
| `verify/close.md`                     | a run guide: how an agent carries out a check of run, with the step of the fresh reader (parts 6 and 9) |
| `ont.config.json`                      | configuration of the check (part 5)                             |
| `checks.md`                            | check catalogue: what must hold, for any implementation (part 6) |
| `agents-section.md`                    | the section to paste into `AGENTS.md` (part 7)                  |
| `issue.md`                             | ticket shape: a slice of the gap, its limits and permissions (part 8); checked through `tickets` in the config |
| `.github/workflows/ont-check.yml`     | the workflow of the project's full check in CI: it verifies the pinned copy of the tool with `pin.mjs verify --pin`, runs the check, guards the decisions against the pull request's base and runs the test command; copy it to `.github/workflows/` and write in the values of its `env` ([lifecycle](../docs/lifecycle.md#a-projects-ci)) |

Start with `ontology.md`, `decisions.md` and a config that has only those two (remove `mockup`, `map`, `glossaryOut`, `contracts`, `checks`, `tickets`, `docSets` and `references`, and set `"implementation": null` under `headings` until code exists). Write checks for invariants and rules as soon as they exist; they come before the code. When code has tests, tag them with the IDs of the checks they implement and add `"testSuites"`: one entry per suite the team runs, such as `{ "name": "unit", "dir": "<tests>", "cover": ["inv", "rule"] }`. Run `tools/ont-check/guard-decisions.mjs` from the start, in the test command too: the decision log is the first file worth guarding, and there the guard shows `GUARD_OFF` before the first commit and the accepted entries that are not committed yet.

A project records its releases, and its deployments if it has any, by naming `releases` in `ont.config.json`: `{ "dir": "releases", "pin": "<the pin of the copy of the tool>", "evidence": true }`; `release.mjs --product <version>` writes a release ([lifecycle](../docs/lifecycle.md#releases-of-the-product)). With `evidence`, a release consumes what its suites cannot run: a judged suite it skips needs a fresh record of a judged run of each judged check at its commit, written by `judge.mjs record` after `test:judged`, the record of a check of a view naming the screen its run kept, no check of run may be due there, and the check runs its traces when the oracle is on (D-261). The record names that evidence and carries the seal `--product` puts on it once its checks ran, which `--verify` and the guard of its pull request need: a record by hand proves no run, however intact. Its reviewer verifies it with `--verify` before it is trusted, and a blind walk of the product passes before it, recorded by the verdict of `check.divergence.walk-blind`; where the guard of the merge gate routes releases, `mergeGate.releases`, the pull request of the record needs the owner's permission of that release, `approve.mjs --kind publish --scope product-release-<major>-<minor>-<patch>` (D-260).

The configuration sets `narrowing`: once it is in a project's main, a pull request that takes a check away from it, a key such as `scoped`, `contracts` or `mockup`, or the place or the patterns of the decision log, is refused by the check given its base, `CONFIG_NARROWED`, unless an accepted entry with its source, added in that pull request, names the narrowing on a line `- Narrows:` (D-262). A class taken from `checks.require` or from a suite's cover is refused whatever entry names it (`inv.required-classes-kept`).

The templates leave the [oracle](../docs/parts/oracle.md) off (part 10). A project turns it on with `"oracle": true` once its rules have settled: a behavior block under each table with the formal forms of its rows, and a traces block in each section of `checks.md`, written as in [the example](../example/ontology.md); `ont-check.mjs --run` runs the traces.

`ont.config.json` names one suite, `end-to-end`, for `action` and `view`, and sets `testReport` (D-202). While nothing is implemented the suite needs no file and the check passes. Once an action or a view is implemented, the workflow's last step reads the TAP reports of the project's tests in the directory `ONT_REPORT`, one for the run of each file alone, which `node <tool>/ont-check.mjs --config ont.config.json --run-suites <dir> ${BASE:+--base "$BASE"}` writes as the project's test command (D-202), given the base of the pull request in `BASE` as the workflow's step of the tests sets it and its last step gives it to the reader of the report, so that a suite left out of the report that the base does not leave out is run and read (D-232): with `ONT_REPORT` empty, naming a directory that is not there, or with no report of the suite's run, the check fails with `REPORT_MISSING`; a tagged end-to-end test that did not run and pass fails it with `TEST_UNPROVEN`, and a file of the suite with no test in the report with `SUITE_EMPTY`. The step runs whatever the tests ended with, and the drift check, the guard and the tests run whatever the steps before them ended with, so that the codes are in its output (D-202).

After editing a definition row, regenerate the tooltips, the contracts and the reference pages:

```bash
node tools/ont-check/gen-glossary.mjs --config ont.config.json
node tools/ont-check/gen-contracts.mjs --config ont.config.json
node tools/ont-check/gen-reference.mjs --config ont.config.json
```
