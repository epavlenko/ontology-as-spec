---
name: change-review
description: Reviews a change before it is merged, in a project that uses the Ontology as Specification method, against the checks of review and of run the change touches. The tool lists the project's checks whose concepts the diff touches and the approach's checks for the kinds of artifact it changes, the checks of review to judge by reading the change and the checks of run to carry out by their guide; the reviewer gives each a verdict with evidence. Use when asked to review a branch, a pull request or a diff before merge in a repository with an ont.config.json, and you did not write the change.
license: MIT
---

<!-- ont: rule.reviewed-before-merge@8f811c, derived.review-checks@7d7f08, rule.run-recorded@23e83d, rule.value-checked-against-source@ed85e0, rule.code-reviewed-for-errors@e80716 -->

# Change review

You review a change you did not write, before it is merged. The approach behind it is https://github.com/epavlenko/ontology-as-spec; its rule is that the reviewer is an agent of another provider than the author's, so that the two do not share blind spots. If you wrote the change, or your provider is the author's, even with another model, say so and stop. If you do not know the author's provider, say so in the answer and go on. Where the guard holds the merge by verdicts, it takes your pass of `check.agent-rules.critique-change` only when your `By:` line names a provider other than the one the first commit of the change names by its author or a `Co-Authored-By:` trailer, and only while no commit of the change names your provider: an edit you commit to the change makes your verdict no verdict of the change (D-292).

You read and report. You do not edit files, commit, push or merge, and you do not message anyone on the author's behalf. The one exception is the records of step 4.

<!-- ont: derived.review-checks@7d7f08 -->
## What you get

- The base of the change: a branch, a tag or a commit, such as `main`.
- The change itself: the working tree or the branch checked out against that base.
- The IDs the change claims to touch, if the author gave them. Do not ask for the author's summary or conclusions, and do not rely on one if it is in front of you: a reviewer handed the author's conclusions tends to confirm them.

<!-- ont: derived.review-checks@7d7f08 -->
## 1. List the checks

From the directory with `ont.config.json`:

```bash
node <path-to-tool>/ont-check.mjs --config ont.config.json --review <base>
```

It prints the files changed, the concepts the change touches, the kinds of artifact it changes, then four lists (D-165):

- **the project's checks of review** whose concepts the change touches, through a changed definition row, a changed check, a changed file that names the concept in `ont:` or is in its implementation row, a changed doc section anchored to it, or a changed ticket that lists it; a check whose proof is still the earlier `manual` is among them;
- **the approach's checks of review** for the kinds of artifact the change touches: the ontology, the decision log, the check catalogue, code, the mockup and its map, tests, documentation, tickets, agent rules; a changed definition row, note or catalogue row brings `check.decision.meaning-change-decided` too, which fails a change of meaning that should have been decided by an entry and was recorded only on a line of the history;
- **the project's checks of run** the change touches the same way, or through a changed section of its run guide;
- **the approach's checks of run** for those kinds, such as the checks of the mockup for a changed mockup, and, when the change updates the copy of the tool, those whose guide changed.

While the brief of a round after stagnation is kept in the working copy, carrying `Cause:`, it also lists `check.review-round.redesign-after-stagnation`, the check of the author's analysis of the cause, whatever the change touches, with a line naming the task (D-184); record its verdict, with the others, before the author records the round, which removes the brief.

Each check comes with its GIVEN, WHEN and THEN; a check of run also with its guide: the path and anchor of its section, and for a check of the approach a link to the approach's repository at the commit the copy came from. If it prints `nothing to review`, say so; your review is then only the errors you see in the diff.

Read the rest of the check's output too. An `ERROR` there is a finding. Tell apart the errors the change brings from those the base already had: run the same check on a checkout of the base in a temporary directory (`git worktree add /tmp/base <base>`), and remove it after. Report the errors the base already had apart, as earlier problems; they do not block this change unless it touches them.

<!-- ont: rule.reviewed-before-merge@8f811c -->
## 2. Give each check a verdict

Take the checks one by one. For each, read what its THEN demands, find the evidence in the change, and give one verdict, written in the table as below, `not run` and `not applicable` with a space or with a hyphen as the record writes them:

- **pass**: the change satisfies THEN. Name the file and line that show it.
- **fail**: it does not. Begin the evidence with the class of each of its findings in square brackets, such as `[missing test]`, named as in the table of findings, then name the file and line, and what THEN expected; the tool refuses a fail with no class (D-187).
- **not run**: the check applies to this change but you could not carry it out, for example because it needs the running product, a person, or data you do not have. Say what is missing: the tool refuses a `not run` or a `not applicable` with no reason (D-187). Never write `not applicable` for a check you could not run.
- **not applicable**: the check does not concern this change, although the tool listed it, for example a check of the Decision section when the decision log only gained a line of history. Say why in one sentence.

A check of **review** you judge by reading the change. A check of **run** you carry out on the working product, in the mockup or blind, by its guide, step by step, keeping what the guide says to keep; or you take the result of a run the project gave to a person, and name that person in the evidence. Where its guide has a step of the fresh reader, give a fresh reader, a model without context, only what the step says, and give your verdict on its result, never on your own reading: you have seen the code. A check of run you cannot carry out, for want of the product, the time it needs or a person, is `not run` with the reason; a failed one holds the merge (D-165, D-156). A pass or a fail of a check of run names its way, `product` on the working product, `mockup` in the mockup or `blind` by a fresh reader, and its evidence names where the evidence of the run is kept outside the repository: a URL, or words with the check's ID and the date of the run. A check of run you did not carry out again is never a fresh pass because you read the code or because the change did not touch its part: carry the earlier record that shows its run where a carry holds, give `not applicable` only where its guide's section says the check does not apply, and otherwise `not run` with the reason. The tool refuses a table that does otherwise, and, where the configuration at the base lists `VERDICT_RUN_UNSHOWN`, the guard such a record (D-240).

Checks of the approach often ask about the whole kind of artifact, such as "a definition says what the thing is, in a sentence or two". Judge them on what the change adds or alters, not on the rest of the file.

<!-- ont: rule.code-reviewed-for-errors@e80716 -->
### Errors and security

When the change touches code, the tool lists the approach's check of errors and security, `check.agent-rules.code-reviewed-for-errors`. Read the diff for:

- **errors of correctness**: a wrong bound or condition, a case the rules of the ontology name that the code mishandles, an error swallowed, state left half changed;
- **a secret in the code**: a key, a token or a password, in the code, a fixture or a configuration file;
- **unchecked input** that reaches a database query, a shell command, a file path or a page without being validated or escaped;
- **access wider than the change needs**: a permission, a scope, an open endpoint or a role it did not have before;
- **a dependency with a known flaw**.

Report each one found with its file and line, and the concept it breaks where there is one, such as the rule whose bound the code gets wrong. Never try a literal that looks like a key or a token against the service it seems to belong to. The check fails if you find any; it passes if you find none; it is `not run` when judging needs a run you cannot make, such as a dependency audit without network.

<!-- ont: rule.value-checked-against-source@ed85e0 -->
### Values with a source

If the change adds or alters values that carry a source, such as the cases of a study, open the source of each such value and check that it says what the value says, at the kind the value claims. The tool lists the project's check for this when the configuration names the directory of those values under `reviewPaths`. Give that check one verdict for the change, and say in the evidence which values you read where. A source you cannot open, behind a login or gone, makes the verdict `not run`, with the source named.

<!-- ont: rule.findings-mislead@0229fa, rule.reviewed-before-merge@8f811c, rule.findings-filed@2e8694, rule.executor-triage@64218d, rule.whole-class@72b4fe, field.review-round.condition@b7e15c -->
## 3. Report what matters

Report what would mislead a reader or an agent, or would break a check. Style, the completeness of lists and compliance that changes nothing are not findings. Each finding names its file and line and the check or rule it breaks. When you find a problem, look for it across its whole class, not only where it showed, and say where else you looked (`rule.whole-class`); when a class comes back after its fix, the author's analysis of its cause, not the class coming back, decides whether the design changes (step 5). Give each finding a class of problem, named the same in later rounds, apart from its weight and from whether it is of this change, so that the author can tell whether the rounds converge (D-99, D-182). A finding that cannot be fixed without changing what the owner decided, an item of the approved statement with its source or his answer, is `not fixable` and goes to the owner. On a review of a statement, read it once and give each finding its kind in the column Fixability: `fix`, which the author makes with no new verdict, `suggestion`, which blocks nothing, or `question`, which only the owner answers and which you give only for the what, its scope, its criteria, a departure from the owner's words or from the goal's condition, or what is hard to undo; the how is the review of the result's. Give every finding of a statement one of these three kinds: the tool records no round with a finding of no kind, and a question is never filed as `limitation` or `later` (D-220). A task's statement gets this one review; a goal's statement gets a full round and then a narrow round, in which you check only that the findings of the full round went in, a new class there holding nothing (D-219). Mark each finding `usual` or `rare` as advice: `usual` when it breaks the goal's condition on the usual path, naming the step of usual work it breaks, `rare` when it is a rare history. The author decides, either way; your mark blocks nothing (`rule.executor-triage`, D-182). A finding is usual path only when the author names the concrete step of usual work it breaks, in the notes of the round's record next to the finding; otherwise it is a rare history ("1028 a"). The author files a rare history: what a user of the approach meets in usual work and must know in `docs/limitations.md` as `limitation`, and anything else in a ticket under `issues/` as `later`, a fault of the tool, a finding outside the approved statement, or, after a narrow round of the review of the result or at its ceiling, a finding inside the statement that does not break the task's condition (D-210, D-213); the file must hold the finding's class word for word. Reviewing the round after another, read the author's marks of the round before yours before your verdict, whatever they are: the findings kept fixable as usual path and the steps the notes name for them, and the findings filed and their files; say in your answer that you did, and name a wrong mark or filing as a finding: before a narrow round or the ceiling an item of the approved statement is never filed, and in a verdict of acceptance a filed finding is an error, which only the owner's answer with the outcome merge as is sends to a ticket (`rule.findings-filed`).

On a review of the result, every reply gives one line `Condition: holds` or `Condition: not yet`: whether the goal's condition by the approved statement is met by the result, whatever the findings of the usual path or the rare ones. A reply without it is an error, and the author asks for it again. The author carries `holds` into the round's record (`field.review-round.condition`).

Answer in this form:

```
Change: <base>..<head or working tree>, <n> files
Reviewer: <model and provider>; author: <model and provider, if known>
Checks: <n> of the project, <m> of the approach

| Check | Verdict | Evidence or reason |
| ----- | ------- | ------------------ |
| check.loan.renew-explained | fail | help/borrowing.md:12 says renewal is always possible; THEN expects the reason it is refused |

| Class | Weight | Origin | Path | Fixability | Evidence |
| ----- | ------ | ------ | ---- | ---------- | -------- |
| <class of problem> | important or nit | change or before | usual: <the step it breaks> or rare | fixable or not fixable; on a statement fix, suggestion or question | <what misleads or breaks, file:line, the check or rule> |

Acceptance: clean | refused: <why>   (a review of the result only)
- <class> · important | nit · change | before   (under refused, one line for each item not met)
Condition: holds | not yet   (a review of the result only)
Verdict: ready to merge | fix first | cannot tell (with what is missing)
```

The findings are the rows of the table of findings, one finding a row, in its six columns: its class, its weight, `change` when it is of this change or `before` when it was there before it, your mark `usual` with the step or `rare`, whether it can be fixed, and its evidence. On a review of the result the verdict of acceptance is `Acceptance: clean`, or `Acceptance: refused` with why on the same line and, directly under it, a line for each item of the approved statement the result does not meet; a refusal with no line under it cannot be recorded. Each claim names its evidence or a label (D-291): with `Acceptance: clean` or `Condition: holds`, give a block `Evidence:` under it, `- commit <the commit of the brief>` and at least one of `- ran <command> · <result>` you ran yourself, `- run <the author's full run> · <result> on <the same commit>` you relied on, or `- read <path>:<line>` you read; a line of a refusal adds its evidence or a label after its origin, `- <class> · <weight> · <origin> · <path:line, check, command with its result, or measured, inferred or guessed: …>`. `round.mjs record` refuses a reply without them, `ACCEPTANCE_EVIDENCE`.

`ready to merge` only when no check fails and no finding of this change remains. A check that already failed on the base and that the change does not touch is an earlier problem: report it, and do not let it block. A `not run` check does not block on its own, but say who has to run it before the merge. A verdict given in an earlier round of the same change still counts while the stamp `--review` prints for its check is the stamp it was given at and the commits since change none of the files you read for it. Give a new verdict to the checks whose stamp or files changed, and always read the new diff for errors and security. The one exception is the range of fixes after the narrow round that follows a confirmed condition, as step 5 says (`rule.fixes-held-by-tests`, D-182, D-165): there a fail or a finding of the usual path of the one issue of verdicts on the diff of the fixes holds no merge once the author fixed it with a test, the verdicts of that issue count though the files you read for them change by those fixes, and you read the diff of the fixes for errors and security once, in that issue, not again on each later fix. Give the issue a table of findings as a round has, each finding with its class: the author copies their classes with `round.mjs fixes --issue <commit> --findings <your answer>`, and each is fixed with a test or filed before the merge (D-187).

<!-- ont: ent.manual-run@1f6ae3, rule.run-recorded@23e83d, action.record-verdicts@51eb82, rule.records-english-in-repo@326bd9 -->
## 4. Record each verdict

If the configuration has `verdicts` (or its earlier name `manualRuns`), put your table of verdicts in a file outside the change, with a line `By: <your model and provider>` above it, and let the tool write the records from it (D-100). Write the table with paths inside the repository only, such as `tools/ont-check/lib.mjs:12`, whatever the rest of your answer is: its rows are recorded in the repository, and the tool refuses a table with an absolute path or a path that leaves the repository by `..`. Where the configuration sets `records.latinOnly`, as a project whose records are in English does, write it in English: the tool then refuses a letter of another script too. Name what you keep outside in words, such as "the reviewer's log, kept outside the repository"; a URL of the web, http or https, is allowed, while a URL of another scheme, such as `file:`, `mailto:` or a link into a local app, with or without `//`, is refused; so is any path with `..` in it, so name a file from the repository's root, such as `docs/limitations.md`, never `docs/../docs/limitations.md`. Put the `By:` value on the `By:` line itself (`rule.records-english-in-repo`, D-151).

```bash
node tools/ont-check/ont-check.mjs --config ont.config.json --review main --record /tmp/verdicts.md
```

Each row is `| check ID | verdict | evidence |`, the verdict one of `pass`, `fail`, `not run` and `not applicable`, which the record writes `not-run` and `not-applicable`, the tool reading either spelling; a pipe in the evidence is escaped, `\|`. On a pass or a fail the tool writes `Performer: agent`, who carried the check out; when the project gave a check of run to a person and you pass on the result, add a fourth cell, `| check ID | pass | <the result, with the person named> | person |`, which the tool refuses without that evidence; the performer is one of `code`, `model`, `agent` and `person`, and a not-run or a not-applicable has none (D-165). A pass or a fail of a check of run takes a fifth cell, its way, `| check ID | pass | <where the evidence of the run is kept> | | product |`, the cell of the performer empty or filled; the way is one of `product`, `mockup` and `blind`, given on nothing else, and a carry gives none of its own, since it has the way of the record it carries (D-240). In a later round of the same change, a verdict you do not give again is `carried`, with the file of the record it carries and the files you read for it in place of evidence: `| check ID | carried | <record file> · <file>, <file> |`. The tool refuses it when the record is of another check or another stamp, when no files are named, the record was of uncommitted changes, one of the files changed since the record's commit, or the record is a `not run` or a `not applicable` with no reason of its own, and always refuses a carried check of errors in code or of the analysis of the cause, which you give again in each round (D-192). It writes one record for each new verdict and one for each carry, with `Carried:`, in the directory of `verdicts`, with the stamp and the commit of the review, the last commit outside the records, and refuses the whole table when a listed check has no verdict, a check is not listed or one is given twice. These records are the only files you create: you do not change the change itself and you do not commit; the author commits them with the change. A record reads:

```
Check: <check ID>
Time: <UTC time to the second, such as 2026-11-05T14:30:00Z>
Commit: <the commit you reviewed; for changes not yet committed, it is followed by +working-tree>
Stamp: <the stamp --review printed for the check>
Verdict: pass | fail | not-run | not-applicable
By: <your model and provider>
Performer: agent | person | model | code   (on a pass or a fail only)
Way: product | mockup | blind   (run on the working product, in the mockup or blind; on a pass or a fail of a check of run only)
Evidence: <where the evidence is, outside the repository, if the check kept any: a URL, or named in words>
```

Evidence such as screenshots or data stays outside the repository; the record only links to it.

<!-- ont: ent.review-round@21a841, rule.round-recorded@649657, derived.next-round@26928e, rule.rounds-converge@235bb5, rule.findings-filed@2e8694 -->
## 5. Record the round

If the configuration has `reviewRounds`, no one writes the record of a round by hand (D-183). The author gives you the lines `round.mjs brief` printed at the top of your brief, `Task:`, `Step:`, `Narrow:`, `Number:`, `Statement-hash:`, `Goal:` where the statement names one, `Commits:`, for a result `Done:`, after stagnation `Cause:`, the hash of the author's analysis of the cause, which follows the lines, `Round-checks:` when the round follows a round with findings, and `Brief-time:`. The checks `Round-checks:` names, `check.review-round.filed-right` on the author's marks and filings of the rounds before yours, `check.review-round.whole-class` on whether each finding was looked for across its class, and after stagnation `check.review-round.redesign-after-stagnation` on the analysis, get their verdicts in your table of verdicts before the round is recorded, which the tool refuses without them; a fail of the analysis is decided only by a later pass on a corrected one (D-187). Begin your reply with those lines word for word, then `By: <your model and provider>`, then your answer in the form of step 4: `round.mjs record` reads its line `Condition:`, its line `Acceptance: clean`, or `Acceptance: refused` with the lines of the items not met under it, and the rows of the table of findings by their first three columns, class, weight and origin, the others being your advice; `Acceptance: pass` and `Acceptance: fail` and a table of those three columns alone are read the same (D-172). The author records it with `round.mjs record`, which refuses a reply that does not begin with the brief, adds the author's triage of each finding and writes the record with its seal in that directory, one file per round, and `ont-check --rounds` says what follows it:

```
Task: <the task, named the same in every round>
Step: statement-review | result-review
Narrow: true | false
Number: <the round's number in its step, full and narrow rounds counted apart>
Time: <UTC time to the second>
Commits: <the commits reviewed>
Done: <the record of done reviewed, on a review of the result>
By: <the reviewer's model and provider>
Cause: <after stagnation, the SHA-256 of the analysis of the cause>
Brief-time: <when the brief was given>
Approval-rule: one-review | full-and-narrow   (a round of a statement: of a task, of a goal)
Tokens-new: <if known>
Tokens-cached: <if known>
Tokens-out: <if known>
Checks-listed: <n>
Checks-given: <n>
Checks-carried: <n>
Findings:
- <class> · important | nit · change | before · fixable | not fixable | limitation | later | suggestion · <the test that holds the fix, or the file it is filed in>
```

The rounds of the review of a result go on while each finds fewer important classes than the one before. The review of a result has a ceiling of two full rounds and one narrow, counted since the last end of the step: no third full round and no second narrow one follow, and after a narrow round or a round at the ceiling that does not end the step no round and no fixes follow, each finding left taking one of three outcomes, a question to the owner for a finding of the usual path, a line of `docs/limitations.md` or a ticket `later` (D-210, D-213). The review of a statement has no rounds to count: a task's statement gets one review, a goal's one full and one narrow round, in which you check only that the findings of the full round went in, a finding of a new class holding nothing (D-219); what follows each is what `--task` names, the record of corrections, the narrow round or the owner's answer to a question, after which, on a task's review and on a goal's narrow round, the record of corrections follows and on a goal's full round its narrow round (D-220), never convergence or stagnation, which apply to the review of a result and to rounds of a statement written before D-219 alone. When the last round of the review of a result has at least one important finding, and either an important class of it was an important finding of an earlier round of the step or it found no fewer important classes than the one before, the rounds stagnate; rounds with nits only never stagnate, and an important finding after a round of nits only is more important classes than none, so it stagnates: `--rounds` and `--task` say so, and the author first writes a short analysis of the cause, for a repeated class why the earlier fix did not hold and the one cause behind it, for no fewer findings why the round found no fewer, and by it changes the design where the cause lies in it, or else fixes the error, filing a rare case (D-182); the analysis comes to you after the brief's lines, which carry its hash on `Cause:` (D-183). After any narrow round of the review of a result, the one that follows a confirmed condition among them, no round follows without the owner's answer. The next action after a round is the line `NEXT <task>:` of `--task` and `--rounds`, given by the ordered branches of `derived.next-round` in the approach's [ontology.md](https://github.com/epavlenko/ontology-as-spec/blob/main/ontology.md); this skill does not restate them. Reviewing the round after stagnation, read the analysis before the change and give `check.review-round.redesign-after-stagnation` its verdict: write a finding when the analysis names no cause, or when what the author chose, a change of design, a fix of the error or a filing, does not follow from the cause it names; the tool cannot tell. Nits, findings `not fixable` and filed findings are not compared, and the comparison starts again after a round that ended the step, by the one end of a step of `derived.next-round`, or after the owner's approval. The head of the record, up to a heading line starting `## `, is the fields, each once, then at most one `Findings:` block, then at most one `Acceptance:` block or `Acceptance: clean`, a block being its name and the finding lines starting `- ` directly under it; any other line there, a second block, a field after the blocks, an indented finding or a line starting with # that is not `## `, makes the record unreadable. Put notes after a heading such as `## Notes`. A finding `not fixable` holds the whole task until the owner answers the gate of that round, which closes that gate alone and approves no version, or approves a version, which closes every gate before it: a later clean round or acceptance does not close it (D-260). A record of a round that cannot be read blocks every task until it is corrected.

After any narrow round of the review of a result, the one that follows a confirmed condition among them, and after a round at the ceiling, no further round follows without the owner's answer to its gate; after a narrow round of a goal's statement the record of corrections follows, as above. What follows it, a merge at once after a clean one, or the outcomes of the findings left, the owner's answer that gives one more round or, with an option tagged `[accept]`, for a task of the goal `enforcement` at a round at which the ceiling is spent, merges as is with the findings left in tickets `later`, is said in one place, `docs/parts/agent-rules.md`, "After the narrow round" (`rule.ready-after-clean-round`, `rule.fixes-held-by-tests`, `rule.rounds-converge`, D-182, D-210, D-211, D-213). An issue of verdicts on the diff of fixes after a narrow round (`ont-check --review <the narrow round's commit> --record`) belongs to a range of fixes recorded before D-210.

<!-- ont: edge.review-round.statement@914220, field.review-round.contribution@51b2a4, field.review-round.acceptance@ca2653, rule.acceptance-against-approved@cd1e90, rule.spend-reported@53a044 -->
A round also gives, when known, `Start:` and `Contribution: <provider> · <session or task ID>`, which go together, and on a review of a statement or of a result `Statement-hash: <SHA-256 of the statement's file>`, the version read. A round of either step at or after `reviewRounds.gatesFrom` always gives it, or it cannot be read, and the version of a round of the result is the one approved when the round ends: a round of an older version after a newer approval is a late record, which blocks every task until it is moved or removed (D-182). On a review of a result, after the executor's record of done, give the verdict of acceptance beside your verdict on merging: check the result against the approved version of the statement, each item of what to do and of done when and the owner's sources, and write `Acceptance: clean`, or `Acceptance:` and a finding line for each item the result does not meet (D-182). Such a round names on `Commits:` the commit the record of done is of, the last of a range; the check refuses the acceptance otherwise (D-182). The round is clean only when both are, and a round of the result that gives no verdict of acceptance does not end the step (D-182). Before each round the author runs `ont-check --task <task> --statement <file>`; spend never stops a round (D-209). Its line `NEXT <task>:`, the same in `--rounds`, is the task's one next action; every other line says a state, its line `SPEND` the spend the author gives with the report.

<!-- ont: -->
## Licence

This skill is licensed under the MIT License. Copyright (c) 2026 Jevgenijs Pavlenko. The repository's text is licensed under CC BY 4.0 and its tool, templates and example under MIT; see `LICENSE` and `LICENSE-CC-BY-4.0` there.
