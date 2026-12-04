# 5. Drift check

<!-- ont: inv.references-defined@060f13, inv.concept-referenced@b457ed, inv.error-fails-run@6df096 -->
## What it is

One script that reads every artifact holding or referring to meaning and checks that the references are whole. It exits non-zero on drift, and on every error it prints, of a flag or of the configuration a flag needs too, and then prints no ONT_OK (D-129); it runs in two places: a pre-commit hook on the paths it covers, and CI. The generic version is [`tools/ont-check`](../../tools/ont-check/README.md).

A run on the example:

```text
$ node tools/ont-check/ont-check.mjs --config example/ont.config.json
glossary 40 · retired 6 · mockup 23 · map 23 · implemented 25 · checks 22 · unit 15 · end-to-end 10 · tickets 2 · help 15 · verify 1
ONT_OK
```

A run after someone renamed `data-ont="view.desk"` to `view.counter` in the mockup without touching anything else:

```text
ERROR · data-ont in the mockup but not in the glossary (1):
  view.counter
ERROR · data-ont in the mockup but not in the map (1):
  view.counter
glossary 40 · retired 6 · mockup 24 · map 23 · implemented 25 · checks 22 · unit 15 · end-to-end 10 · tickets 2 · help 15 · verify 1
DRIFT: 2
```

<!-- ont: inv.references-defined@060f13, inv.concept-referenced@b457ed, inv.concept-tried@739910, inv.ontology-connected@423c04 -->
## Reference

Every automatic check in the [reference](../reference.md) is something this script, or the guard, verifies; each one is implemented by a test in `tools/ont-check/test/` that carries its ID. Every check of review or run is something it cannot verify: a reviewer of another provider gives a check of review its verdict reading the change, and an agent carries a check of run out on the working product, in the mockup or blind. The checks that run across artifacts are under [Concept](../reference.md#concept): every ID used anywhere is defined, every concept is referred to, the ontology is one graph by ID ([part 1](glossary-and-ids.md#one-graph)), and, as information, every concept has been tried by a mockup element, a ticket or code.

Three flags print reports on top of the check. `--coverage` shows, for each implemented concept, how many checks name it and which suites prove it. `--decisions` lists every entry of the decision log as in force, tentative or superseded by what, and which later entries name it. `--gap` lists the work left by entity: target concepts with their checks, automatic checks without a test and the known divergences; given a ticket, it narrows to the ticket's slice and exits 1 until the slice is done.

The "both directions" part matters. Checking only that references resolve catches typos. Checking also that every concept is referenced, every labelled element is mapped and every implemented concept has a way to be proven catches the slower failure: things that quietly stop being connected.

A separate script, `guard-decisions.mjs`, checks history rather than state: it refuses an edit or removal of an accepted decision entry since an earlier commit ([part 2](decision-log.md#the-guard)).

What the script cannot see, beyond the checks of review and run, is meaning and code behavior. It does not know whether a definition is right, and code that contradicts the ontology where no test looks passes. [Limitations](../limitations.md) lists these with possible remedies.

<!-- ont: inv.references-defined@060f13, inv.tooltips-generated@b5fdb9 -->
## Design choices

- **One parser for the generator and the check.** If the two read the glossary differently, a malformed row can pass the check and still break the tooltips.
- **IDs are recognized in backticks only** in Markdown, and only for configured classes. Prose stays prose; a version number like `v1.2` is not an ID.
- **Errors and information are separate.** "Not yet in the mockup" is a backlog, not a failure. Failing on it would push people to add meaningless labels.
- **Plain text output, one line per finding.** Agents read it and fix the exact line.
- **No dependencies.** It runs wherever Node runs, in a hook, in CI, in an agent's sandbox.

<!-- ont: field.concept.stage@f564b1, field.concept.hold@371143, inv.obligation-record-formed@154f2a, ent.audit-key@ba9803, edge.audit-key.obligation@08d8e4, action.check-gates@77bfed, rule.gates-required@a172f0, derived.goal-done@99eca2 -->
## Stages and gates

Where the configuration names a heading of stages and gates, `headings.gates`, every rule, invariant, derived concept and action can carry two fields: the stage of the process at which it acts, and what holds it. Both are written as one record, a row of the one table under that heading, with five cells: the key, the stage, the gate or mark, its holder and its reason (D-250).

- **The stage** is one of eighteen, in the order of the process, from `any-time` and `ontology-and-decision` to `after-merge` and `release-and-deploy`.
- **The gate or mark** is one of three forms. `gate` names the checks of the catalogue whose refusal holds a breach. `mark:` with one kind of a closed list, `proved by a test of the tool`, `caught by other gates`, `a rare history in the limitations` or `not of this project`, gives its reason and its holder: checks of the catalogue for the first two, a section of a page of limitations that names the key, `docs/limitations.md#<anchor>`, for a rare history, and IDs of the ontology for a mark not of this project. `waits for <task>` names the task of a goal that is to write the gate, with the step of the attack it waits to hold.
- **The key** is an ID, or a sentence of the prose named `file:line#n`, a name of a row of an audit that is never compared with the file now. Where the configuration names a list of an audit's keys, `auditKeys`, each key there carries its group, its stage and the decision of the markup, and a record must agree with it.

The full check refuses a record out of form and names it with its key; it does not ask for a record of every key. That is what `ont-check --gates` shows: each key with no record, each with two or more and where they are, a record of a key that is neither listed nor an obligation, and the records that wait, by task. The section is not the text of the ontology, as the retired table is not: a record holds no concept alive, and a key the ontology retired keeps its record. Where the configuration at the base of a pull request sets `gatesRequired`, each of them is refused with `AUDIT_KEY_OPEN` and exit 1; before that its findings change no exit code, so the pull request that brings the key passes on its base (`rule.gates-required`). CI runs it given the base of the pull request, after the report of the tests, for the approach and the example, before the step that waits for the audit pass. At the end of a goal, `ont-check --goal <goal>` reads, from the records and the configuration of the commit of main it runs on, the goal's tasks and each probe of a gate the goal expects under `goalEnd`, and names each one missing, a probe by another check or code, or a pass on a base where the gate was not in force yet (`derived.goal-done`).

<!-- ont: rule.code-names-concepts@701aa5 -->
## How it fails in practice

- **The hook covers too few paths.** If code changes do not trigger the check, the implementation table goes stale without a signal. Include the code paths that implement concepts: the check reads their `ont:` names, and a change there is the reminder.
- **The hook is bypassed** with `--no-verify`. CI runs the same check and the guard, so the drift reaches the branch but not unnoticed.
- **Someone adds a rule to silence a finding.** A finding means two artifacts disagree. Fix one of them.
- **The check grows into a linter of style.** Keep it about references between artifacts.

<!-- ont: -->
## In the example

`example/ont.config.json` configures the check for the example. `tools/ont-check/test/` breaks the example in fifty-six different ways and asserts that each break is named, and runs the guard on edits it must allow and edits it must refuse.
