---
name: ontology-as-spec
description: Builds and checks a product's ontology with the Ontology as Specification method, and writes the code from it. The ontology is one Markdown table per entity, every concept a row with a permanent ID, with a catalogue of checks; it describes the product's behavior, the code and the mockup are written from it, and decisions, checks, tests, code and documentation refer to its IDs, verified by a script on every commit. Use when the user asks to set up or extend a product ontology, give product concepts permanent IDs, keep specs, decisions and code consistent for coding agents, or run or fix ont-check.
license: MIT
---

# Ontology as Specification

This skill teaches you to build a product's ontology and keep it checked, by the method in https://github.com/epavlenko/ontology-as-spec. The repository is the source: the method, a worked example, templates for every file, and the check. When this skill and the repository disagree, the repository wins.

The idea in one paragraph: every concept of the product gets one name, one short definition and a permanent ID, in a table for the entity it belongs to. Decisions, checks, tests, code comments, mockups and help pages name concepts by ID. A script, `ont-check`, fails when a reference does not resolve, a concept lacks what the configuration requires, or a generated file is stale. Agents then read one definition of each thing instead of guessing from whatever document is in front of them.

The ontology, its tables and its catalogue of checks, is the product's specification. It describes behavior as completely as it can, and you write the code from it, the mockup included. A change of behavior starts in the ontology, then the code and its tests follow.

<!-- ont: -->
## When to use it, and when not

Use it when a product has enough concepts that people argue about their names and rules, when coding agents do most of the work, or when the user asks for an ontology, a glossary with IDs, a decision log that agents must respect, or traceability from rules to tests and code.

The ontology is the source of the code, but no script turns it into code: a model writes the code from it, and two runs write different code that passes the same checks. What the code would do that the ontology does not say is a gap in the ontology. For a throwaway script or a product with three concepts it is overhead.

<!-- ont: ent.tool-copy@cea475 -->
## What you need

- Node 20 or later and git. The check has no dependencies and installs nothing globally.
- Network access once, to clone the repository from GitHub. Nothing else in this skill reaches the network.
- The product owner, or whoever decides what the product means. You propose definitions; they decide.

<!-- ont: ent.tool-copy@cea475, action.update-copy@32bd58 -->
## 1. Get the tool

Clone the approach next to the project and copy the tool in with its own pin script, so that the copy records which commit it came from:

```bash
git clone https://github.com/epavlenko/ontology-as-spec ../ontology-as-spec
node ../ontology-as-spec/tools/ont-check/pin.mjs update --dir tools/ont-check
node tools/ont-check/pin.mjs verify      # PIN_OK ontology-as-spec D-nn (hash)
```

The copy is never edited in place. A fix to the tool goes to the approach, and the project takes it with the next `pin.mjs update`, which also prints the approach's decisions made since the old pin so you can carry them into the project's rules. Read `templates/README.md` in the clone: it has a starting file for every step below.

<!-- ont: ent.concept@58346b, rule.behavior-in-ontology@bb739f, ent.formal-form@c38589, rule.form-follows-rows@8006af -->
## 2. Write the ontology

Start with the ten concepts people argue about most, then grow the ontology until it describes the product's behavior: what each screen shows in each state and what the user can do there, and every outcome of every action as a check. Layout and style are left to the implementation, and the owner judges them on the mockup. Copy `templates/ontology.md` and keep its layout:

```markdown
## Loan

| Kind      | ID                       | Term                 | Type | Definition                                                  |
| --------- | ------------------------ | -------------------- | ---- | ----------------------------------------------------------- |
| Entity    | `ent.loan`               | Loan                 |      | An item lent to a member, from checkout until return.       |
| Field     | `field.loan.due-date`    | Due date             | date | When the item must be back: checkout plus the loan period.  |
| Invariant | `inv.no-renew-when-held` | No renewal when held |      | A loan cannot be renewed while someone waits for the title. |
| Action    | `action.renew`           | Renew                |      | Move the due date by the renewal rule.                      |
```

The rules the check enforces or relies on:

- **One section per entity, one row per concept.** A concept that involves several entities sits with the entity it constrains or changes. Screens get a section of their own, with a note per screen on what it shows in each state and what can be done there.
- **Kinds in order**, the kind written on the first row of its group: Entity (`ent.`), Field (`field.`), Relation (`edge.`), Derived (`derived.`), Concept (`concept.`), Rule (`rule.`), Invariant (`inv.`), Hook (`hook.`), Action (`action.`), View (`view.`).
- **IDs are `class.name` and permanent.** Fields and relations name their entity: `field.loan.due-date`. Renaming a term changes the row's text, never its ID. An ID that must change moves to "Retired IDs" with its replacement and the decision.
- **Only fields and relations have a type**, from a vocabulary that belongs to no programming language: `text`, `integer` (or `integer 0..2`), `number`, `boolean`, `date`, `datetime`, `one of a, b`, `ref <entity>`, `refs <entity>`, and `optional` after any of them. JSON Schema contracts are generated from these.
- **A definition says what the thing is, in one or two sentences.** Notes under a table add detail and name concepts by ID; they never restate a definition.
- **The ontology describes the target.** What the code already does is listed in "Implementation status"; everything absent from that table is target.
- **"Deliberately out of scope"** lists what a helpful contributor would otherwise add, and why it is absent. What one element deliberately does not do, such as a button that is never offered, goes in its definition or the note of its screen.

When the rules have settled, a row of a derived value, rule, invariant, hook or action may also get a formal form, its behavior in the approach's small form language, in a folded behavior block under its table; the tool's oracle runs the forms (`docs/parts/oracle.md`, `"oracle": true` in step 4). Where a form and its row disagree, the row is the meaning.

Once the configuration of step 4 exists, run `node tools/ont-check/format-ontology.mjs --config ont.config.json` after editing rows: it writes the kind order, the Kind cells and the alignment.

<!-- ont: ent.decision@4607b2, rule.question-as-tentative@7c4575 -->
## 3. Start the decision log

Copy `templates/decisions.md`. Record the last five decisions someone would otherwise reverse. An entry looks like this:

```markdown
### D-01 · A loan cannot be renewed while someone waits for the title

- Date: 2026-01-15 · Status: accepted
- Source: the owner's message of 2026-01-15.
- Decision: what was chosen, precisely enough to implement.
- Why: the reason, including what went wrong before.
- Rejected: each alternative with its reason in brackets.
- Concepts: `inv.no-renew-when-held`, `action.renew`.
```

- **An accepted entry is never edited.** A later entry adds to it or supersedes it whole, on a `- Supersedes: D-nn` line. The guard refuses edits to accepted entries.
- **What the owner has not explicitly approved is tentative**, including a value you picked when asked to tune something. A question you ask with a recommendation is written as a tentative entry; the owner's answer accepts it.
- **Every entry names its source**: the call with the time of the passage, the message with its date, the owner's answer. When sources disagree, the owner's latest word wins.
- **What is put off** gets an entry with a `- Return when:` line.
- **What someone other than the owner asks for**, a partner's document, a customer's messages, the notes of an interview, is no decision: copy `templates/sources.md` to `sources.md` and name it with `"sources": {"file": "sources.md"}` in `ont.config.json`. Each source gets a section with the path and SHA-256 of its verbatim copy and the entry that recognized it, and each of its statements a row with its quote and its outcome, before any row of the ontology is written from it (`rule.source-before-ontology`); a second reader records the processed mark with `node tools/ont-check/source-mark.mjs S-<n> --reader <name>`, and a task's statement names its sources on `Requirement-sources:`.

<!-- ont: concept.oracle@88e2a7 -->
## 4. Configure and run the check

Copy `templates/ont.config.json` next to the ontology and remove the keys for parts the project does not have yet: `glossaryOut`, `contracts`, `mockup`, `map`, `checks`, `tickets`, `notYetShown`, `docSets`, `references`, and the template's `agents-section.md` under `agentInstructions` (point it at the project's own `AGENTS.md` or `CLAUDE.md` instead). Then run both scripts, put them in the project's test command, and install the checks into CI and the hooks with the command after them:

```bash
node tools/ont-check/ont-check.mjs --config ont.config.json          # ONT_OK, or each problem and exit code 1
node tools/ont-check/guard-decisions.mjs --config ont.config.json    # GUARD_OK, or the edited accepted entries
```

When the ontology has formal forms, set `"oracle": true`: the check then refuses a form it cannot run and a check with neither a trace nor a reason, and `ont-check.mjs --run` runs every trace on the oracle (`docs/parts/oracle.md`).

Fix every line the check prints; do not weaken the configuration to make it pass (`rule.narrowing-by-entry`). Add the section from `templates/agents-section.md` to the project's agent instructions: it tells every later agent what else to update after each kind of change.

Install the checks into CI and the hooks with one command, run from a clone of the approach, giving `--tool`, `--config` and `--test` where the project's differ from the templates':

```bash
node <clone>/tools/ont-check/adopt.mjs --dir <project> --tool tools/ont-check --config ont.config.json --test "npm test"
```

It copies the tool with `pin.mjs update`, puts the files of `templates/.github`, the workflows of the full check and of the guard and the rule file of main, with the project's values, puts the pre-commit hook of the templates with its `prepare` script and sets `core.hooksPath`, adds each key of the template configuration the project's lacks and keeps every value it gives, and prints the steps of `merge-gate.mjs switch-on`, which switch the rules of main on, taken with the owner's permission. A second run changes nothing. Where a workflow, the rule file, the `prepare` script, `core.hooksPath` or the pre-commit hook of the project differs from the template's, it stops before its first write, names each, and changes nothing: bring the file to the template's, putting what the project needs into its own values, such as its test command, and run it again. A project that keeps records of review rounds or of tasks fails its check without a CI workflow, `CI_WORKFLOW_REQUIRED`, or a merge gate, `MERGE_GATE_REQUIRED`.

<!-- ont: ent.check@d0dcbc, ent.test@af89b6, ent.trace@eb1f36 -->
## 5. Write the checks and tag the tests

Copy `templates/checks.md`. Every invariant and rule gets at least one check: GIVEN, WHEN, THEN, in the product's own terms, true for any implementation. `auto` means a test proves it, `judged` that a model judges the product's output, `review` that a reviewer of another provider gives it a verdict reading the change before merge, `run` that an agent carries it out on the working product, in the mockup or blind, by its section in a run guide, or a person where the project chooses so.

```markdown
| Check                         | Concepts                 | GIVEN                      | WHEN              | THEN                                    | Proof |
| ----------------------------- | ------------------------ | -------------------------- | ----------------- | --------------------------------------- | ----- |
| `check.loan.renew-while-held` | `inv.no-renew-when-held` | a loan whose title is held | the member renews | the renewal is refused, with the reason | auto  |
```

With the oracle on, each check also gets a trace, its case as steps and observations, in a folded traces block of its section, or a line that says why it has none; `ont-check.mjs --run` runs every trace on the oracle, before any code exists.

A test starts its title with the check's ID: `test("[check.loan.renew-while-held] renewal is refused while someone waits")`. A tag is a claim that the test does what the check says; do not tag a test that does not. `testSuites` in the configuration says which suite must prove which kind of concept, and `--coverage` shows what proves each implemented concept.

<!-- ont: rule.ontology-is-source@df6b8f, rule.code-names-concepts@701aa5, rule.code-compared-with-oracle@39c0ea -->
## 6. Write the code from the ontology

- Write the code from the rows and checks of the concepts it implements. If it would do something the ontology does not say, add the row or the check first, or ask the owner.
- Code that implements a concept names it next to the code: `// ont: inv.no-renew-when-held`, in any comment syntax. The check fails on a name that does not resolve.
- When a concept is built, add its row to "Implementation status" with the files. What a partial implementation leaves out is named in the note of its row.
- With the oracle on, add a test that compares the code with the oracle on random sequences of the implemented actions, as `example/app/oracle.test.mjs` does; only a known divergence may differ. The check fails while no test runs the oracle.
- Write an adapter (`adapter` in the configuration, like `example/app/adapter.mjs`) so that each check's trace runs on the code, by `checkTest("[check.id] …")` in a file of `systemTests` (`example/traces/traces.test.mjs`), and run `--mutate`: it lists the changes of the forms no trace fails on, cases the catalogue may not hold, and fails on a test that passes where its trace fails.
- When the code disagrees with the ontology, add a line under "Known divergences" naming the IDs. Do not silently change either side: a divergence becomes a ticket, or a new decision if the target changed.

<!-- ont: derived.gap@14d3ee, derived.next-slice@ca4501 -->
## 7. Plan the work from the gap

```bash
node tools/ont-check/ont-check.mjs --config ont.config.json --gap    # concepts not built, checks without a test, divergences, what each target waits for
node tools/ont-check/ont-check.mjs --config ont.config.json --next   # the next slice of what is ready, as IDs: and Checks: lines
```

A ticket is a slice of the gap: an `IDs:` line, a `Checks:` line, a `Control test:` line naming the one test that shows the slice works, what is out of scope, the slices it depends on and permissions. It does not describe behavior; new behavior goes into the check catalogue first. The ticket is done when `--gap <ticket>` prints `SLICE_DONE`: its concepts built and tested, its control test passed, and each slice it depends on done.

Later parts, when the product has them: the mockup, the first implementation of the interface, written from the ontology, with each element labelled by `data-ont` and a map that links elements to concepts, and anchoring help pages so the check says which sections to reread after a definition changed. Both are described in `docs/parts/` of the repository.

<!-- ont: rule.start-from-ids@8804d9, rule.ontology-changes-first@a547a8, rule.reviewed-before-merge@8f811c, rule.work-under-approval@a14b00, rule.spend-reported@53a044, rule.merge-by-task-state@8a6c81, rule.records-only-pr@d69da8 -->
## Rules for you, the agent

- **Start every task from the IDs it touches.** If a concept you need has no ID, propose its definition row, in its entity's table, before writing code or markup.
- **Never invent product meaning.** You propose; the owner decides. Record your proposal as a tentative entry with your recommendation.
- **Change behavior in the ontology first**, its rows or its checks, then write the code and tests from it. What you would build that the ontology does not say goes into it first. Generated files (tooltips, contracts, reference pages) are regenerated, never edited by hand.
- **Removing a concept is a decision**: write the entry and retire the ID; the check then finds every reference left.
- **Work under an approved statement.** Ask for the review of a statement in the same action that finishes it, for work put off too. Before each step and each round, run `ont-check --task <task> --statement <file>`: start only when it says work may start, give its line of spend with your report, never stopping by it, and when done run `done.mjs` so that the result can be accepted (`rule.work-under-approval`, `rule.spend-reported`, D-182, D-209, D-313).
- **Merge by the state of the task.** Where the configuration sets `mergeGate.taskState`, a pull request that changes any file that is no record of the process is the work of the task its records of done and of gate changes name; it merges only when that task's next action is the merge, the owner's permission to publish of the task or its goal is recorded, and each gate path it changes is in the line `Gate-paths:` of the approved statement. The owner's answer to a gate closes that gate and approves no version (`rule.merge-by-task-state`, `rule.records-only-pr`, D-260).
- **Report what misleads.** A consistency review lists what would mislead a reader or an agent, or would break a check, not style or the completeness of lists.

<!-- ont: -->
## Read more

- The method and why it works: `README.md` and `docs/principles.md`.
- The ten parts, one page each: `docs/parts/`.
- Adopting it in a running project, step by step, and updating the copy of the tool: `docs/lifecycle.md`.
- Every rule and check of the approach: `docs/reference.md`.
- A fictional lending library described end to end: `example/`. Run `node tools/ont-check/ont-check.mjs --config example/ont.config.json` in the clone to see `ONT_OK`.
- Known limits: `docs/limitations.md`.

<!-- ont: -->
## Licence

This skill is licensed under the MIT License. Copyright (c) 2026 Jevgenijs Pavlenko. The repository's text is licensed under CC BY 4.0 and its tool, templates and example under MIT; see `LICENSE` and `LICENSE-CC-BY-4.0` there.
