# 6. Checks and tests

<!-- ont: ent.check@d0dcbc, inv.required-concepts-checked@4f9fa8, inv.required-classes-kept@84cfa9 -->

## What it is

A catalogue of checks: what must hold, stated in the product's own terms, so that it applies to any implementation. The ontology says what a concept is; a check gives the case with data that proves it. Tests implement checks, and a test carries the ID of the check it implements at the start of its title.

```markdown
## Loan

| Check                         | Concepts                                 | GIVEN                                | WHEN                | THEN                        | Proof |
| ----------------------------- | ---------------------------------------- | ------------------------------------ | ------------------- | --------------------------- | ----- |
| `check.loan.renew-while-held` | `inv.no-renew-when-held`, `action.renew` | ana waits for Dune, ben has `dune-2` | ben renews `dune-2` | refused: someone is waiting | auto  |
```

```js
test("[check.loan.renew-while-held] renewal is refused while someone waits for the title", () => { … });
```

The proof says who or what holds the check: `auto` when a test implements it; `judged` when a test runs the product and a model judges the output; `review` when a reviewer of another provider gives it a verdict reading the change before merge; `run` when an agent carries it out on the working product, in the mockup or blind, by a run guide, or a person where the project chooses so. `auto` and `judged` are automatic. `review` and `run` have no test, and the record of each verdict says who carried the check out. The earlier proof `manual`, which said "done by a person" while most such checks are a reviewer's reading, is read as before until a later decision retires it: the tool lists each such check and says to write `review` or `run` (D-154). Every concept of a class the configuration requires under `checks.require` has a check, built or not; given the base of a pull request, every obligation of the base's configuration, a check of each class it requires, the proof of the automatic checks by the report, the gate of the report and the checks of a judged suite, given by one function of the configuration as the check loads it, with its defaults and its single-suite key `tests`, must be given by the pull request's configuration too, so that no requirement is lifted by an edit of the configuration, whether it takes away one class, the section `checks`, the last suite or the whole key (D-202).

The catalogue has one section per entity, in the order of the ontology, and a check's ID names its section. The same check can be implemented by a unit test of the code that applies the rule and by an end-to-end test through the interface. If the product is rewritten in another language or moves from a command line to the web, the catalogue does not change; the tests are written again against it.

<!-- ont: ent.check@d0dcbc -->
## Why

The ontology states an invariant in a sentence. A test proves it in the terms of one implementation: a function, a command, a selector. Between the two there was nothing persistent. Examples with data lived in tickets, which close, and then survived only as test code. A rewrite had to dig the cases out of old tests.

The catalogue is that missing layer. It is the split behavior-driven development tools make between scenarios in the language of the product and the code that runs them. In Cucumber's words, "A Step Definition is a method with an expression that links it to one or more Gherkin steps" ([Cucumber, Step definitions](https://cucumber.io/docs/cucumber/step-definitions/)). A check is written before the code, from the ontology; a test is written by whoever implements the check, a person or an agent, the way code is written from the ontology.

<!-- ont: concept.ontology-layer@0c2853, concept.product-layer@4e4ce9 -->

## Two layers

A project made with the approach is checked twice. The tool checks the ontology and the artifacts that refer to it: that every ID is defined and used, that the mockup and the map agree, that accepted decisions stay as they were, that the gap is computed. That is the ontology layer, and it is the same in every project. The catalogue and the tests check something else: the product that agents build from the ontology, whether it behaves as the checks say. That is the product layer, and it depends on what the product is.

The two meet in this repository. The tool is the approach's product, so its own tests are the product layer of the tool, and the checks they implement are the ontology layer of every other project.

<!-- ont: ent.test@af89b6, inv.test-names-known-checks@1384c7, inv.test-only-implemented@059c2e, inv.no-manual-tested@b09f5d, rule.validator-test-breaks@b4a061 -->

## Tests that name checks

A test starts its title with the IDs of the checks it implements, in square brackets. The tag is plain text in the title, so it works with any test runner and shows up in its output. A test may also name a concept directly, `[field.loan.renewals]`, for something that is not a product check, such as comparing the code's constants with the generated contract. A check of review or run has no test, the project's or one of the approach's, and the tool fails on a test or a suite that names one; the approach's comparison with the oracle, which a project's test registers by its tag, is the one exception (D-103).

The tool reads tags anywhere in a test file, not only in titles, because it cannot parse the syntax of every test framework. A string in a fixture that looks like a tag counts as one. When a fixture must contain an invalid tag, build the string from parts, as the tool's own tests do.

Some checks are held by a validator: a program that refuses bad files or data, such as this tool or a project's own check of its records. A test of such a check gives the validator an input that passes and one broken in that check's way, and asserts that the validator reports that check's error. A test that feeds only good input passes even when the validator refuses nothing. The tool's own tests work this way: each breaks the example in one way and expects one message. A check that a person or a model judges has no broken input, and the rule does not apply to it.

<!-- ont: ent.test-suite@6bf22e, inv.suite-covers-classes@39e870, inv.suite-names-unique@f69f85, inv.suite-not-empty@635787 -->

## Test suites

Different kinds of concepts need different kinds of proof. A rule is proven by a fast test of the code that applies it. An action is proven only when it works the way a person uses it, through the interface. A hook is proven only by a test that controls time. The configuration says which suite must prove which kind of concept:

```json
"testSuites": [
  { "name": "unit",        "dir": "test/unit",        "cover": ["inv", "rule", "derived"] },
  { "name": "integration", "dir": "test/integration", "cover": ["hook"] },
  { "name": "end-to-end",  "dir": "test/e2e",         "cover": ["action", "view"] }
]
```

The names and the split are the project's; these three are common. Unit tests run the code in isolation. Integration tests run it with its real database and services, here with a clock the test controls. End-to-end tests drive the product from the outside, through its interface. A suite proves a concept when one of its tests names the concept or a check that lists it.

The suites themselves, how to run them and what they cost, belong to the team's process and its agent instructions, not to the ontology. A different team could test the same product with different suites, and neither the ontology nor the catalogue would change.

`ont-check.mjs --coverage` prints what proves each implemented concept: how many checks name it, how many of them are of review and of run, and which suites prove it.

```text
| concept                  | checks       | unit | end-to-end |
| ------------------------ | ------------ | ---- | ---------- |
| `derived.overdue`        | 2 (1 run)    | yes  |            |
| `action.renew`           | 3            | yes  | yes        |
| `edge.loan.item`         |              |      |            |
```

<!-- ont: ent.test-report@2a23a0, inv.report-proves@d7992b, inv.report-file-ran@94f057, inv.report-classes-kept@9eb28b, inv.report-given@44a8ec, action.run-suites@aaee3b, field.test-suite.proof-by-checks@c91d87, derived.config-obligations@bf0f6e, field.test-report.exclude@dc178b, action.run-apart@ea8169, field.test-suite.audit-command@895e89 -->

## The report of a run

A tag in a file says what a test means to prove; only a run says that it proved it. `ont-check --config <file> --run-suites DIR [--base REF]` runs each file of each suite the report covers alone, and each file of `systemTests`, with the reporters `node --test` has built in, spec for people and TAP into `DIR/<suite>/<path in its suite>.tap`; `test:ci` runs it for each configuration, and `ont-check --report DIR [--base REF]` reads the reports after the tests, CI giving both the base of the pull request, whatever they ended with (D-202). A test is of the file and the suite whose report holds it, never placed by its title, so that a test of the same title in another file proves nothing for this one, and the reports need no file of a test, which those of Node.js 22, the version CI runs, do not give. Where the configuration sets `testReport`, at the base of the pull request that `--base` names, an automatic check, a concept of a suite's classes, a check a suite names and a traced check run on the code count as tested only by a test whose own state is passed, with the tags of its name and of the tests around it when they passed too, a class or a check a suite names only in the reports of that suite, so that a second suite running the same file proves nothing for the first (D-202): a tag in a comment, a skipped test, a todo and a failed test prove nothing, and the check names each with `TEST_UNPROVEN`; a passing child is proven by its own tags, and a parent that failed passes none of its tags or its title down to its children. A suite that sets `proofByChecks`, as the templates' end-to-end suite does, proves its classes only by a passing test tagged with a check of the concept, never by the concept's own tag (D-202). The report covers every suite but those `testReport.exclude` leaves out by name, such as a judged suite, which runs apart and is neither read nor empty, and it covers the files of `systemTests` apart from the suites. The test a record of fixes of the pull request names counts the same way, by the record's own rule: its file holds the part of a name the record gives, and a test of the report of that file whose name, or the name of a passed test around it, holds that part passed; each configuration proves the tests of its own files (D-202).

With `--shard I/N` the runner runs only the files of shard I of N: the files go to the shards by size, the largest first, each to the shard with the fewest bytes so far, so that N runs side by side run each file once (`action.run-suites`, D-302). The full check of this repository runs its tests that way, in jobs of shards, and the audit pass in a job of its own; the required job `ont-check` waits for them, prints their output, takes their reports and reads them as one, and runs the tests or starts the pass itself where a result is missing, so that a lost result makes the check slower and never weaker (`field.merge-gate.full-check`).

A suite that `testReport.exclude` leaves out may name checks of its own, which then run apart (D-231): the report does not need them proven, only a test with their tag in a file of a suite of the configuration, and without one anywhere names them with `TEST_UNPROVEN`; `ont-check --config <file> --run-apart <suite>` runs that suite's files alone, as `--run-suites` runs a covered suite's, and fails unless each check it names passed in the reports of their runs, a test of it skipped, marked todo, failed or not found failing alike. Only the configuration makes a check one run apart, never an ID in the code of the tool. Given the base of a pull request, `--base`, only a check the configuration at the base runs apart too is run apart, and, where that configuration sets `testReport`, only a suite it leaves out too is left out: a suite the base does not leave out, or does not have, as on the pull request that brings it, is covered, `--run-suites` with that base runs it and the report needs its checks proven by its own run, so that no pull request takes its own checks out of the report it is judged by (D-232). The approach's own suite `audit` holds the pass of the table of the audit rows, `check.agent-rules.audit-rows-held`, which runs each fixture on a copy of the repository: `npm run --silent test:audit` runs it before a release of the protocol, in CI on a pull request whose diff touches a gate path of the configuration at its base, beside `test:ci`, and in the final check of the goal `enforcement`; `npm test`, `test:ci` and CI on any other pull request do not run it (D-230), but for `test:ci` given a base that does not leave the suite out, as on the pull request that brings it, when `test:audit` given that base runs nothing, so that a run of CI runs the pass once (D-232). The risk this leaves is stated in the [limitations](../limitations.md).

A file of a covered suite whose report holds no test is `SUITE_EMPTY`. A class that a covered suite of the base's configuration covers, an obligation of the base, and no covered suite covers now, is `SUITE_MISSING`, so that taking the end-to-end suite out of the configuration does not take its classes out of the proof. Where something implemented needs a test and no directory of reports is given, or it is not there, or it holds no directory of a covered suite's run, whether or not the suite has a file yet, or no TAP report of a file of the suite, the check fails with `REPORT_MISSING`, read before any proof of a test: one function decides for each file whether its report is given, and a file at its place that is no TAP report of `node --test`, the document whose first line is `TAP version` and whose top level is TAP alone, such as the spec output a test command may write instead, or output that logs a TAP run inside it, is missing too, never an empty suite (D-202, D-203); while nothing is implemented, no report is needed, which is how the templates' end-to-end suite passes before the first action. A pull request that brings `testReport` is not held by it: before the base sets the key, what the report would refuse is listed as information. In CI every step after the drift check runs whatever the steps before it ended with, and `test:report` reads the example's report when the approach's fails, so that a failed test or a failed drift check hides no code of these gates (D-202).

<!-- ont: edge.test-suite.checks@44582d, inv.suite-implements-checks@a2592f -->

## Checks a suite must implement

Classes say which suite proves a kind of concept. A suite may also name checks it must implement, which covers what classes cannot: a key scenario that runs through several actions must be proven end to end as a whole, not action by action. The configuration lists them on the suite, `"checks": ["check.loan.renew-while-held"]`, and the check fails on a named check of implemented concepts that none of the suite's tests implements, on one the catalogue does not have, and on a check of review or of run, or one whose proof is still the earlier `manual`, which has no test.

<!-- ont: inv.judged-check-tested@39910a, rule.judge-sees-the-check@2d7cba, rule.verdict-kept@8e493e, inv.judged-named-apart@a94bf1 -->

## Checks a model judges

Some values are written by a model: a summary of an event, the claims extracted from an interview, a reply to a member. A test that compares them with an exact text breaks on every harmless change, and a check of run, carried out each time on the working product, in the mockup or blind, is seldom carried out. A judged check sits between the two: its proof is `judged`, a test runs the product on a fixed sample, and a model reads the output next to the check's THEN and says whether it holds.

```js
import { judge } from "../tools/ont-check/judge.mjs";
test("[check.member.limit-refusal-explained] a refusal at the borrow limit says why", () => {
  const output = refusalFor("ana", "dune-6");
  const { pass, verdict } = judge({
    checks: "checks.md",
    id: "check.member.limit-refusal-explained",
    output,
  });
  assert.ok(pass, verdict);
});
```

The judge reads the check's case and the product's output, never the code, the test or an expected text, so that it judges the product and not the implementation; `judge.mjs` builds exactly that prompt and runs the command in `JUDGE`, which the project chooses. The verdict is kept outside the repository, named by the check and the date, like the evidence of a check of review or run: the helper writes it where `JUDGE_VERDICTS` points, and a later run of the same day is added to the file rather than replacing it. The judge answers with PASS or FAIL, in capitals, as its first word; an answer that starts otherwise, or whose first line holds both words, fails the test as an error rather than counting as either. Nothing in a product's ontology tells a generated value from another, so the suite that runs judged checks names them, and the check fails on a judged check of implemented concepts that no suite names. Where the configuration sets `testReport`, only the suite it leaves out by name, the judged suite that runs apart, names a judged check; a suite the report covers that names one is an error (D-202). Judged checks are automatic, so they count wherever automatic ones do: in the gap, in a finished slice and in a check a ticket waits for. Each run costs a call to a model, so a project may keep their suite apart and run it on purpose, and a test may skip itself when no judge is set.

A screen is judged the same way, one state at a time: the test sets the state up, takes the screen as text, keeps it for the owner with `keepScreen`, and the judge says whether it shows what the screen's note records for that state ([profile Interface](../profiles.md#interface)).
<!-- ont: action.record-judged-runs@14fd49, inv.judged-runs-recorded@dc66fc -->

## Records of judged runs

The judged suite runs on the executor's machine, never in CI (D-187), so its evidence is a record. `npm run --silent test:judged` keeps the report of its run where `JUDGE_VERDICTS` points, with the commit, the files that differed from it, each judgement of the judge and each capture of a screen, by its view and its state. `node tools/ont-check/judge.mjs record --suite example/judged --config example/ont.config.json` then writes one sealed record `Origin: judged` for each judged check the suite names, and refuses when there is no report of the commit, when the command `test:judged` did not end with 0, its exit taken after its own refusal of a skipped, todo or failed test (D-202), when a check is missing, skipped or failed in it, when the working tree differed outside the records, when a judged check has no judgement of the judge in the run, or one that is not PASS though its test passed, or when a judged check of a view has no capture of this run of the view in the state the suite names for it under `screens`, whose snapshot is the output its judge judged; `judge()` keeps each judgement, with the judge's word and the hash of the output, and `keepScreen()` each capture, through the file `JUDGE_RUN` names in the run, and a file of an older run is no capture (D-202). `npm run --silent test:judged-records` reads those records from the clone `JUDGE_RECORDS` names, since a temporary tree of the commit holds none written after it, and fails unless each judged check has a record with a valid seal at its stamp now, on the commit or on one from which nothing outside the records changed. A release consumes them.

<!-- ont: concept.completeness-axis@a17be3, inv.axis-values-covered@3a3db0, rule.check-not-redundant@2f43b8, action.derive-blind@73594f -->

## When the catalogue is complete

A catalogue with a check for every concept can still miss what matters: a renewal checked only for success says nothing about the refusal a member meets when someone waits for the title. Completeness is measured by forks, not by the number of checks. The forks are the axes along which behavior diverges, each with its values. Every action has one axis, its outcome: success, refusal, empty when there is nothing to act on, error, and silence when no answer comes back. A product adds axes of its own, such as who acts first or how much time passes. Every value of every axis is covered by a check, and each action's outcomes by its own checks, unless the catalogue says why a value cannot occur.

A check names the values it covers in a seventh column, Covers: `refusal`, or `time: days later` for an axis of the project's own. A value that cannot happen is ruled out on a line of the catalogue, with the reason after a dash:

```markdown
- Cannot occur: `action.return` refusal — no rule refuses a return; an item that is not on loan is nothing to act on.
```

A line that names no concept rules the value out for every concept, `- Cannot occur: silence — the product calls no other service`. A line without a value, or without a reason after the dash, rules nothing out, and the check fails on it.

The configuration lists the axes under `checks.axes`: `"outcome"` for the outcome axis of every action, or `{ "name": "time", "values": ["at once", "days later"] }` for an axis of the project's own, with `"each"` naming the classes whose every concept must cover it. The check then fails on a value that no check covers and no line rules out, and on a value that no axis has. The example lists the outcome axis, and its catalogue covers the five outcomes of each of its six actions: looking for the outcome error of a checkout is how it found that the command line front end crashed on a state file it could not read.

More checks are not better. Two checks whose cases differ only in the data, another member and another title with the same behavior, are one: a check whose removal loses no value or combination of values that the others cover goes.

Whether the catalogue suffices is tested by deriving blind. The owner writes cases the catalogue does not hold as judged checks in a file outside the repository, with the answer the owner expects as their THEN. A model gets the ontology, the catalogue and a case's GIVEN and WHEN, and nothing else, through `blindPrompt` in `judge.mjs`, and says what should happen; `judge` compares its answer with the owner's. A match means the case follows from what is written. A mismatch means a check is missing, or that the owner does not know the answer either, which is an open question. A reviewer, who sees the code, cannot run this test: it needs a reader who has not seen how the product is built.

<!-- ont: inv.check-ids-unique@31d42a, inv.check-in-its-section@03fc5e, inv.section-keys-match@f8649b, inv.check-well-formed@bf51db, inv.check-row-readable@ab1337, inv.auto-check-tested@5246eb, rule.check-in-product-terms@e5b72b, rule.unreachable-reported@a515e3, rule.manual-evidence-kept@a1eca3, inv.test-does-what-check-says@2b7515, rule.chosen-value-checked@ca73cc -->

## Reference

The fields of a check, a test and a test suite, their rules and the checks that hold them are in the reference: [Check](../reference.md#check), [Test](../reference.md#test) and [Test suite](../reference.md#test-suite). A check's ID has the form `check.<section>.<name>`. The section is the key of the catalogue heading: the code span in it when there is one, ``## Préstamo `loan` ``, and otherwise the heading's Latin letters and digits in lowercase, joined by hyphens. A heading with other letters, accented ones included, therefore needs a code span, and the ontology's section of the same entity carries the same key; the tool fails when a catalogue key names no ontology section, or two ontology sections share one. Its cases use concrete data from a fixed sample and the product's words, never a function, a command or a selector.

The tool reads tags, and with the report of a run it knows which tests ran and passed; it still cannot tell whether a tagged test does what its check says, or whether anyone gave a check of review or run its verdict. A check of review or run that could not be carried out is reported as not run, and the evidence of those that were is kept outside the repository, named by check and date.

A row of a table of the catalogue that starts like a check, its first cell opening with `check.` or a backtick, and gives no ID of a check in backticks fails the check, so that a row with a broken ID is never skipped in silence (D-202).

A value that a decision chose, or a target that is a requirement on the product, is held by an automatic check; without one, a later edit can move the product away from what was decided while every test passes. A model whose results inform people, such as a business model, is different. Its assumptions are held by a snapshot of its base scenario: a check that records what the default values produce, so that an unintended change fails and an intended one updates the snapshot together with an entry in the log ([part 2](decision-log.md#reference)). No check requires the model to reach its goal. Whether it does is what the model is for, and a test that demands it would turn an honest gap into a failure that tuning the assumptions makes go away.

<!-- ont: rule.guide-runs-check@58dd54 -->

## Carrying out checks of run

A check of review is a reading of the change: the reviewer of another provider reads the diff with the check's case and gives its verdict before merge ([part 7](agent-rules.md#an-independent-critic)). A check of run is carried out on the working product, in the mockup or blind, by an agent, or by a person where the project chooses so, and the catalogue says what should be seen, in the product's terms. How to get there is a different kind of knowledge: where to start, the steps and what shows after each one, what to keep as evidence, and the traps where a run gets lost, such as content that loads late or a notice that covers a button. For an automatic check that knowledge is the test. For a check of run it lives in a run guide, a doc set whose sections anchor the checks they explain ([part 9](documentation.md#how-it-is-written)). A section names its check by ID and does not restate GIVEN, WHEN or THEN, so the catalogue stays the one place that says what must hold; when a check's case changes, its stamp lists the section to reread.

Some cases need someone who has not seen something: a reader of the ontology who has not seen the code, a user who has not read the rules. The reviewer has seen everything, so the section of such a check gives a step of a fresh reader: the reviewer gives a fresh reader, a model without context, only what the case lets it see, takes its result, and gives the verdict on that result (`rule.guide-runs-check`, D-156).

A doc set that lists `"checks": ["run"]` must name every check of run of implemented concepts, so a check of run without a way to carry it out fails the check at the moment an automatic check without a test would. A set that still lists the earlier `["manual"]` asks for the checks of run and for those whose proof is still `manual`, and the tool says to write `["run"]`. The evidence of a run is kept outside the repository, named by the check's ID and the date; the guide says what to keep. The approach's own checks of run have their guide in [`docs/run-guide.md`](../run-guide.md); `--review` in a project links each of them to its section at the commit the project's copy of the tool came from (D-165).

<!-- ont: ent.manual-run@1f6ae3, derived.current-run@b03841, rule.run-recorded@23e83d, inv.manual-checks-run@a05fc2, inv.manual-runs-well-formed@2ae9a4, rule.records-english-in-repo@326bd9 -->

## Verdict records

A verdict on a check of review or run leaves a record: one short file in the directory the configuration names, `"verdicts": { "dir": "verify/runs" }`, named by its time in UTC, the check and a short random suffix, so that two branches never write the same file. The key was `manualRuns`; the tool reads it as `verdicts` and says to rename it, and a configuration with both is an error (D-165).

```
Check: check.loan.overdue-in-real-time
Time: 2026-11-05T14:30:00Z
Commit: 3ca577b
Stamp: 6b1f0c2e
Verdict: pass
By: gpt-6.1-sol, OpenAI
Performer: agent
Evidence: https://example.org/runs/2026-11-05-overdue
```

`By:` names who gave the verdict, one value for every record of a review; `Performer:` names who carried the check out, one of `code`, `model`, `agent` and `person`, on a pass or a fail only, since no one carried out a `not-run`. The reviewer's table names `person` where the project gave the run to a person and the reviewer passes on the result; the person's name is then in the evidence. A record with a performer on a `not-run` or a `not-applicable`, or with `person` and no evidence, cannot be read, and `--record` refuses such a row. A record without the line, written before it, is read as before. The IDs of the record keep the word manual of their first name, `ent.manual-run` and its fields, since what they name did not change.

The record is not the evidence. It may sit in the repository, where CI sees it, and it links to the evidence, which stays outside. The stamp covers the check's case, its proof and the stamps of its concepts, and `--review` prints it for each check, so a record goes stale the moment the check or one of its concepts changes, as a doc section does. In the stamp `review` is written as the earlier `manual`, so the rename alone stales no verdict, while `run` is written as itself: a check that became a run needs a new verdict, its way of being checked having changed. A check of run of the approach adds the hash of its guide's section, so that an edit of the guide stales its verdict once the project updates its copy. The reviewer of a change writes a record for each verdict it gives.

A check's current record is its latest pass or fail, by time, whose stamp is the check's stamp now, or, for a record given in the range of fixes after a narrow round, a stamp a fix of the range changed (`rule.fixes-held-by-tests`); a record of `not-run` or `not-applicable` says why the check was not carried out and is not current. The tool lists the checks of review and run of implemented concepts that have no current record, and those still `manual`, as information, or as an error when the configuration sets `"require": true`. A check whose current record failed is listed as information either way: the key asks that the checks get a verdict, and whether a failure blocks a merge is the reviewer's verdict on the change. A record the tool cannot read, or two records with the same check, time and author, fail the check. A record of a check that the Retired IDs table retires is read as history: it is no current record of any check, and the records stay as they were written (D-152). A run of a check of run may also be made outside a review, in two steps on one committed state, `ont-check --run-start <check>` before it and `--run-record <check> --verdict … --performer … --by … --evidence …` after it: its record says `Origin: run`, the reviewer's `Origin: review`, and it is current, and carried by `--review` as the reviewer's verdict, only while no file outside the directories of records of the process changed since its commit (D-171). Every record is written with its seal (D-167).

A record sits in the repository, so it holds what anyone with a clone can read: no path outside the repository, a verdict record as much as a record of a round of review, and, where the configuration sets `records.latinOnly`, as a project whose rule is English only does, Latin letters only. There a record of a gate change or of a gate proof is held to the same, while a record of a task of the kinds that came before them, of spend, of done or of approval, is read as before, with no rule of language (D-162), but for the lines under `Evidence:` of a record of done, new text that no earlier record carries, held to it there (D-166). An absolute path such as `/home/…` or `/tmp/…`, a path that leaves the repository by `..`, and, with the key set, a letter of a script other than Latin fail the check, which names the file and the line; `--record` refuses a table of verdicts with one and writes nothing. A URL of the web, http or https, is allowed; a `file:` URL is a path outside the repository. What stays outside, such as a reviewer's log or a task's statement kept in private notes, is named in words, such as "the reviewer's log, kept outside the repository".

<!-- ont: field.manual-run.way@9ae49c, inv.run-verdict-shows-run@2bc541 -->
## A run shown by its record

A pass or a fail of a check of run says how the check was carried out and where its evidence is. `Way:` names the way, `product` on the working product, `mockup` in the mockup or `blind` by a fresh reader without context; a person who carried it out, where the project chooses so, is on `Performer:`. The evidence names where the evidence of the run is kept outside the repository: a URL of the web, or words that hold the check's ID and the date of the run, such as "the run log of check.loan.overdue-in-real-time, 2026-11-05, kept in the team's drive". The reviewer's table gives the way in a fifth cell, after the performer, which may be left empty, and `--run-record` takes `--way`. A check of run the reviewer did not carry out again is carried, where a valid carry of an earlier record exists, given `not-applicable` with its reason where its section of the run guide says the check does not apply, or `not-run` with its reason; never a fresh pass whose evidence is a reading of the code or the diff, or the words that the part was not touched. `--record` and `--run-record` refuse a pass or a fail that does not show its run, a carry by the record it carries, and the guard of the merge refuses such a record the pull request adds with `VERDICT_RUN_UNSHOWN` once the configuration at its base lists the code; records the base holds are read as before (D-240). The form is all the tool sees: whether the run took place, and whether a `not-applicable` rests on the guide, is the reviewer's verdict on `check.check.unreachable-reported`.

<!-- ont: rule.check-in-product-terms@e5b72b, inv.test-does-what-check-says@2b7515 -->
## How it fails in practice

- **Checks written after the code**, copied from what the tests already do. They then describe the implementation, not the product. Write them from the ontology, before the ticket starts.
- **Review or run as a way out.** A check marked `review` or `run` because its test is hard to write, not impossible. Review every such check: could a suite with a controlled clock or a test double do it?
- **Tags added to old tests wholesale** to satisfy the check. A tag is a claim that the test implements the check. Read the test before tagging it.

<!-- ont: -->
## Before the catalogue

Earlier versions kept a verification map: a directory of scenario files, one per feature, with an `IDs:` line. The tool still reads it under the `features` key, so existing projects keep working, but a new project uses the catalogue. The scenarios were recipes that nothing ran, and most of them repeated tests.

<!-- ont: -->
## In the example

[`example/checks.md`](../../example/checks.md): forty checks, two of them of run, for every invariant, rule, hook and action, including the hold queue that is not built yet. Each check of run has a section of a run guide: [`example/verify/overdue.md`](../../example/verify/overdue.md) for the loan that becomes overdue on its own, [`example/verify/refusal.md`](../../example/verify/refusal.md) for the message of a refusal at the desk, with the step of the fresh reader. Two test suites implement the automatic ones: unit tests in [`example/app/library.test.mjs`](../../example/app/library.test.mjs) and end-to-end tests in [`example/e2e/cli.test.mjs`](../../example/e2e/cli.test.mjs), which run the command line front end as a separate process.
