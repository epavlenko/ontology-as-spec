# Limitations and open questions

What the approach does not do, what a user of the approach meets in its usual work and must know (`rule.findings-filed`, D-210), the open questions, and what could make it stronger. What is deferred is under [Deferred](#deferred).

<!-- ont: -->
## Weaknesses

<!-- ont: ent.reporting-record@35c9e9, field.reporting-record.ticket@469437 -->
### Reporting back is held by its records, not by the ticket

The gates of Reporting back (D-291) read only the records the tool writes: that a long unattended run started, that it was handed off with its decision trail on the ticket, that a paused task has its resume note on the ticket and was resumed. The trail and the note live on the ticket, outside the repository, and the tool never reads them; the executor is known by the sessions `ONT_EXECUTOR_SESSIONS` lists, so a false list of sessions, a false label `measured`, `inferred` or `guessed`, or evidence that names a real path for a false claim passes (the owner's answer 1036 a).

<!-- ont: rule.code-names-concepts@701aa5, derived.named-in-code@5e7772 -->
### The check reads names in code, not what code does

Code names the concepts it implements in `ont:` comments, and the check confirms that every name resolves and lists implemented concepts that the files of their row do not name. It does not read what the code does. A tagged test ties a concept to behavior as far as the test goes, so code that behaves differently from the ontology where no test looks passes. A project that turns the [oracle](parts/oracle.md) on also compares its code with the ontology's formal forms on random sequences of actions (`rule.code-compared-with-oracle`); that comparison reaches only the actions the code implements and the state the project's test reads, and the project writes the test itself. The generated contracts carry IDs, and whether the code follows them is up to the project's own checks. The [Spec Growth Engine](comparison.md#the-spec-growth-engine) reads code structure instead. With an adapter (D-101), a check's trace also runs on the code itself, so a traced check holds the code's records and refusals for its case; the derived values an assertion reads are still computed by the forms from the code's records, and a check without a trace, or whose trace takes an action the adapter does not run, is held as before.

<!-- ont: rule.ontology-is-source@df6b8f, action.derive-blind@73594f -->
### A model does not write the same code twice

The ontology is the source of the code, and a model writes it. Two runs write different code; what makes them the same product is that both pass the same checks. Where the catalogue has no check, two runs may behave differently and the check does not notice; where the ontology has formal forms, the comparison with the oracle notices it for the actions the code implements. A blind derivation from the ontology and the catalogue finds such cases before code is written, and a behavior found later becomes a check.

A rare history of the audit of obligations, by the record of its row (D-250): `action.derive-blind`: no step of the usual work: a blind derivation is an optional practice whose skip gives only information, and its check is of run (the agent's opinion).

<!-- ont: inv.test-does-what-check-says@2b7515 -->
### A tag says what a test implements, not that it does

An invariant such as "an item is on at most one open loan" is written in prose, and the check catalogue gives the case with data that proves it. A test names the check in a tag, and the check requires such a test for every automatic check of implemented concepts. It cannot see whether the test actually does what the check says: a test tagged `[check.item.one-open-loan]` that asserts nothing passes. Checks of review are given a verdict by a reviewer, and checks of run carried out on the working product, in the mockup or blind, by an agent or, where the project chooses so, a person; a project may record each verdict (`verdicts` in the configuration of the tool, D-165), and the check then lists the checks of review and run without a current record, but it cannot see whether a recorded run was done as its guide says. `--mutate` (D-102) changes the forms one line at a time: a test of a check written against a system must fail on the oracle with every change its check's trace fails on, or it is reported as empty; a test that calls the code directly, not through a system, is not run there, and a change no trace fails on fails the check only when it is outside the baseline of survivors the configuration keeps (`mutate.survivors`, read from the base of a pull request, D-202), since some changes alter nothing that can be observed. On the example 23 of 115 changes survive, and the baseline holds them; among them, a member at the borrow limit refused one loan early, `open > limit` turned into `open >= limit`, which no check of the example's catalogue tells apart. The checks of the tool count what a project's files register and run, not what they mean: an adapter that answers for the code instead of calling it, or a divergence whose stated effect accepts everything, passes them, and the reviewer of the change reads those two files (`concept.code-adapter`, D-101).

<!-- ont: inv.no-restated-definition@21be03 -->
### Notes can still restate a definition

Each concept has one definition row, in the table of its entity, and no second table explains it again. The notes under a table may still describe a concept in words of their own, and the check compares IDs, not text. In the project where the approach took shape, an explanatory table listed five items where the glossary row listed four; the layout removes the second table, not the temptation.

<!-- ont: ent.mockup-element@54a519 -->
### The mockup cannot show time

A mockup shows a state: overdue, reserved, suspended. It cannot show a loan becoming overdue, a reminder arriving two days before the due date, or a reservation passing to the next person after three days. Hooks, derived values that depend on the date, and rules with durations need tests against code, or traces on the [oracle](parts/oracle.md), where a day is a step; the real calendar passing by itself still needs a run on the live product. A partial substitute is to use the mockup with persistent state and real data for a week or two, so that time-based states actually occur. A person still has to notice them.

<!-- ont: inv.implementation-true@182ebf -->
### The implementation table trusts its author

The check confirms that the files named in the table exist and which of them name the concept in an `ont:` comment, not that they implement it. For the classes that tests must cover, a tagged test is required as well. For the other classes, a row is a claim that a reviewer confirms.

<!-- ont: derived.approval@267bf2, derived.statement-state@36e909 -->
### A later version of a statement is trusted to keep the owner's items

A finding `not fixable`, a question among the findings of the review of a statement, other than one of a new class on a goal's narrow round, which holds nothing, is a question to the owner, and only his answer to the gate of that round or his record of approval of a version answers it; a clean round of review cannot. When the author edits the statement of a task for any other reason, its one review approves the new version: clean or with suggestions alone, it approves the version itself, and a record of corrections is needed only after the fixes or after the owner's answer to a question; the statement of a goal is approved by its full and narrow round, or by the owner's explicit record of approval (D-219). The tool compares versions by their hash only: it does not see whether a version approved by a review still holds every item the owner decided with its source, nor whether an edit changed one of them, which would need his approval, nor whether the version a record of corrections approves made only the fixes of its round. The record approves every edit made before it, the what as much as the how, and no round is briefed before it, so the executor is trusted to record the corrections before any change beyond them, which then gets its own review (D-220). The reviewer of the new version judges that, against the owner's words (D-152).

<!-- ont: rule.rounds-converge@235bb5, derived.next-round@26928e -->
### The tool does not see whether the design changed after stagnation

When the rounds stagnate, `--task` and `--rounds` name a short analysis of the cause first, and `round.mjs brief` refuses the next round's brief without it, `--cause`, keeping its SHA-256 on `Cause:` of the brief and of the round's record; then what `derived.next-round` names follows, except after a narrow round that does not end the step, the one round after a confirmed condition among them, and once the ceiling is spent: there no round and no fixes follow without the owner's answer to the gate of that round, and each finding left takes one of the three outcomes, the question to the owner, a limitation or a ticket `later` (D-210, D-213). The tool reads only the records of rounds and the hash of the analysis: it cannot tell whether the analysis names the cause, whether what was chosen, a change of design where the cause lies, a fix of the error or a rare case filed, follows from it, nor whether the next round read the whole change. The reviewer of that round judges them (D-182, D-183).

<!-- ont: rule.findings-filed@2e8694 -->
### A filed finding is trusted to belong where it is filed

The tool checks that a finding filed as `limitation` or `later` names `docs/limitations.md` or a file under `issues/` that holds its class word for word, and refuses it in a verdict of acceptance. It does not see whether the finding is a rare history, whether the step of usual work the notes name is real, whether the finding is outside the approved statement, or whether the text there says what the finding means. The executor decides that (`rule.executor-triage`); the reviewer of the next round, if there is one, may name a wrong filing as a finding (D-182).

<!-- ont: field.review-round.condition@b7e15c, derived.next-round@26928e -->
### A full round after a confirmed condition counts as the one round

Once a reviewer of the result has confirmed the goal's condition, the one round allowed after it should be narrow. The tool counts whatever round is recorded next, narrow or full, as that one round: a full round written in its place ends the step when it is clean, and when it is not each finding left takes one of the three outcomes, as after the narrow round, and no round follows without the owner's answer to its gate (D-182, D-210, D-213).

<!-- ont: rule.executor-triage@64218d, rule.findings-filed@2e8694 -->
### A finding filed in the round that ends the step is seen by no reviewer

The executor files a rare history in the commit of the round's record. When that round is the one that ends the step, the confirmed condition or the one round after it, no later reviewer reads the filing: by the owner's answer "1020 b", the executor decides and the merge follows, so whether such a filing is right rests on the executor alone (D-182).

<!-- ont: inv.named-commits-resolve@1a801e, inv.acceptance-after-done@3c3c5e -->
### A record of acceptance of a wrong commit, corrected later, still fails the check

A round of the result whose verdict of acceptance names a commit that is not the one the record of done is of is refused by the check. A later round that corrects it ends the step, but the refused verdict of the earlier record is still reported by the check until that record is moved or removed (D-182).

<!-- ont: rule.findings-filed@2e8694 -->
### A filing is looked up in the working tree, not in the commit of the record

The tool looks up the file a filed finding names, and the class it holds, in the working tree of the repository, not in the commit of the round's record. A filing written but not yet committed, or removed after the commit, is read as the working tree has it (D-182).

<!-- ont: field.owner-approval.outcome@993ed4, rule.rounds-converge@235bb5 -->
### The outcome merge as is rests on the registry's tag and the goal's list

`approve.mjs` writes `Outcome: merge as is` when the option the owner chose has the meaning `accept`, which the registry's adapter gives for an option tagged `[accept]`; the tool does not read the owner's words, only that meaning, as it reads `approve` and `answer`. Its scope ends when the configuration no longer lists the task under the goal `enforcement`, so the end of the goal is the edit that removes that list, not a date. A ticket `later` is any file under `issues/` that holds the class word for word: the tool does not see whether it says more than the class, as it does not for a finding filed by triage (D-211).

<!-- ont: rule.records-english-in-repo@326bd9 -->
### Records refuse a path strictly

A verdict record or a record of a round may name no path outside the repository, and the check finds one without reading Markdown. After a line's web URLs and HTML end tags are dropped, it refuses a prefix that names something on a machine anywhere in the line (`/home/`, `/Users/`, `/tmp/`, `~/`, a drive such as `C:/`, `\\server`, `file:`, `mailto:`), an absolute path or a URL of another scheme where no letter or digit stands before it, and any `..` next to a slash. So a path inside the repository written with `..`, such as `docs/../README.md`, or one after a combining mark, is refused too, and is written from the repository's root instead. A web URL is taken up to a comma or a bracket, so one with a comma in it is cut there (D-151).

<!-- ont: inv.accepted-never-edited@a7c76a, rule.guard-from-acceptance@f0eb1b -->
### The decision guard compares text, from the commit that sets its key

`guard-decisions.mjs` refuses an edit or removal of an accepted entry. It sees text, not intent: a typo fix in an accepted entry is refused too, by design. Where the configuration sets `decisions.fromAcceptance`, it compares each accepted entry with its text in the first commit that accepted it, from the oldest commit of the first-parent history that set the key, so an edit committed with `--no-verify`, or made after the base CI compares with, is refused whatever the base, and restoring the accepted text is not (`rule.guard-from-acceptance`). What it cannot see is a history rewritten or forged: it trusts the commits it reads, so a rewrite that removes the commit that accepted an entry, or one made to look as if the edited text was the accepted one, passes, and only review of the push catches it. An entry accepted before the key is compared with its text at the start, so an edit merged before the key stays as merged. A project without the key is compared with one commit, `HEAD` in the hook and the base in CI, and an edit committed with the hook skipped goes unseen there whenever that commit already holds it. It compares the definition rows with the ontology of the same commit, found under its path, under the path the base's configuration names, or under the path git finds it renamed from; when it finds none, it says so and compares nothing. That a changed definition is named by an entry or a history line is seen by the guard; whether the change is a choice that needs an entry rather than a line of history is a reviewer's call, by `check.decision.meaning-change-decided`, which `--review` lists for every changed definition, note and catalogue row. It does not check that a new entry which replaces an older one names it on its `Supersedes:` line; it checks only that the entries named there exist and are older. Before the first commit it has nothing to compare with and says `GUARD_OFF`: until then, accepted entries are protected by review only. It sees that an entry accepted since its base has a `Source:` line, not that the line names where the decision was really made. When the first source arrives within the commits it compares, it asks a source only of the entries numbered after that one, so an older tentative entry accepted in the same commits goes unasked. An entry names a concept by its ID or fails, from the start of the key on; that the ID it names is the concept it decides is a reviewer's call.

<!-- ont: derived.in-force@95e4f1 -->
### A reference to a replaced entry is read as history

`--decisions` lists which entries are in force (`derived.in-force`), and the agent instructions may cite only those. Elsewhere, in the docs, the tickets and the code, a `D-nn` is checked only to have an entry, not to be in force: a page that cites a superseded entry as the rule still in force is not caught. Such a reference is often legitimate, as history of why a rule is as it is, and the tool cannot tell the two readings apart, so it does not try; the reader who follows the reference finds on `--decisions` what superseded it.

<!-- ont: inv.test-names-known-checks@1384c7, inv.code-names-resolve@052349 -->
### Test tags and code names are read anywhere in a file

The tool cannot parse the syntax of every language and test framework, so it reads a tag wherever it appears in a test file, not only in a title, and an `ont:` name wherever it appears in a file it reads for names, not only in a comment. A fixture string that looks like a tag or a name counts as one: an invalid one fails the check, a valid one claims a proof or a name the code does not give. Fixtures that need such strings build them from parts. The same holds for the owner of a code file under `codeNames.owner`: a name ties the file to a concept, and does not prove that the ontology describes everything the file does. Only in Markdown are code blocks and inline code left out, as examples, found as CommonMark finds them, except that a code block inside a block quote is read as text.

<!-- ont: rule.code-names-concepts@701aa5 -->
### Code names live in comments

`ont:` names are comments, and some projects forbid comments or run an agent that deletes them. Such a cleanup deletes the names with the rest, and by default the check only lists implemented concepts their files no longer name, as information. A project that removes comments sets `codeNames.require` in the configuration, so the check fails instead, and tells its cleanup to keep `ont:` names.

<!-- ont: derived.readiness@37eae1 -->
### Readiness reads names, not intent

The tool learns that a target waits from the decision log, by the entries that name it. A tentative entry that names no concept by ID holds every target, since the tool cannot tell which it decides: `--next` proposes nothing and names the entry. An entry that names some ID but describes another concept in words leaves that other concept looking ready, and an accepted entry that mentions a concept in passing counts as naming it. A target that no entry names counts as agreed, since the ontology is the agreed target.

In this repository no target waits for the owner or for another goal on the usual path: every concept but one is implemented, and the one goal left is in a ticket, so the check does not tell a concept implemented while it waits from one that was ready (D-260). A project that keeps targets waiting for its owner reads their readiness from its log, with this weakness.

<!-- ont: ent.reference-page@b1ec8f -->
### Reference pages show the target

A generated reference page shows each concept's definition, which describes the target. A page limited to implemented concepts still shows the target definition of a concept that is only partly built: the example's terms page says the borrow limit is set by staff, while the code fixes it at five. The note column of the implementation table is not on the page.

<!-- ont: inv.section-declared@1b1726 -->
### The check reads headings at the top level of a page

Every section of a doc set declares what it explains, and the check finds the sections by their headings. It reads Markdown itself, without a library ([part 5](parts/drift-check.md#design-choices)), and it reads the blocks pages are written in: headings of hashes and underlined ones, code, HTML blocks, rules. A heading inside a block quote or a list item, such as `> ## Notes`, it does not read as a section, so such a section is not required to declare anything. None of the doc sets the approach knows of has one; a project that writes them anchors them by hand, and the reviewer of a change sees them.

<!-- ont: inv.ontology-connected@423c04, rule.link-is-real@452652 -->
### Joined is not right

The check sees that every piece of the ontology is joined to the rest by IDs. It does not see whether a link is true, and one link joins two pieces however large they are. A graph can pass with a link that relates nothing in the product, or with every entity pointing at one that means nothing. The reviewer of a change reads each link it adds (`rule.link-is-real`); the tool does not.

<!-- ont: inv.typed-fields@7e1493 -->
### Types are checked only with contracts

The vocabulary of types is checked where contracts are generated: a project without `contracts` in its configuration may write a type the vocabulary does not have, and nothing reports it. The graph does not read such a type as a link, so it cannot join a piece of the ontology; it only goes unnoticed.

<!-- ont: concept.oracle@88e2a7, rule.form-follows-rows@8006af, inv.form-names-defined@50002b -->
### The oracle runs what its language can say

The forms restate the rows in a small language of records, actions, refusals and days. What the language cannot say stays in prose: screens (views are not in the oracle), the real calendar, errors of reading a state file, lists of references, and processes about text and files, such as parsing a page or comparing a commit. Most rules of the approach itself are of the second kind: they are about pages and commits, and the check's code, not the oracle, runs them. A form also restates its row: where the two disagree the row is the meaning (D-73), and the check sees only that the form's names are defined, not that it says what the row says; a trace that fails, or a reviewer, finds that.

<!-- ont: ent.manual-run@1f6ae3 -->
### A legacy record of a run carries as a reviewer's verdict

Records of runs written before the split of the earlier proof `manual` into `review` and `run` name no performer, and the tool reads every such record as a reviewer's verdict, which a later review may carry (class "run handoff during the migration"). A record a person or an agent wrote by hand for a run outside a review is read the same way. It is still a verdict on the same check, at the same stamp, with no file it read changed since; the case is rare, as records were written by the reviewer's table.

<!-- ont: ent.manual-run@1f6ae3 -->
### A guide link falls back to main without a known pin

The link `--review` prints for the run guide of a bundled check points at the commit the project's pin file records, found through `releases.pin` or at its default place. A project that keeps its pin elsewhere and configures no releases would get a link to the guide on main, which may be newer than its pinned tool (class "bundled run guides for pinned projects"). Review found that this is the documented way to update a pin, so it is not left as a limitation: the pin command writes the approach's commit into the copied bundle, and the link uses it wherever the pin file lives (task enforcement-review-run).

<!-- ont: ent.manual-run@1f6ae3 -->
### The verifier of a pin does not check the information about the copy

The pin command writes the commit of the approach into a file of information about the copy, listed among the pin's own files, and `--review` builds the links to run guides from it. `pin.mjs verify` compares only the copied files, so a commit of an upgrade that leaves that file out, or a file edited by hand to another commit, still verifies, and the links then point at another version of the guides (class "pin verification without guide metadata"). The pin command writes the file together with the copy, so the case needs a partial commit or a hand edit.

<!-- ont: field.tool-copy.copy-info@cd7554 -->
### The pin writes its file of information over a project's own file of that name

`pin.mjs` writes the file of information about the copy, `copy.json`, into the tool's directory on every update. A project that already keeps a file of its own by that name there, even listed among the pin's own files, loses it to the update (class "project file overwritten by the pin"). The name is the tool's; a project that needs such a file keeps it elsewhere.

<!-- ont: action.record-verdicts@51eb82 -->
### The recorder takes some cells its reader refuses

The recorder of a reviewer's table checks that a row of a run given to a person has evidence, but a cell of only spaces in backticks passes it, and the record then fails the check when it is read (class "recorder accepts evidence its reader treats as empty"). A row whose verdict is misspelt with a doubled hyphen, such as `not--run`, is not read as a row at all, so a duplicate or an unlisted check written that way is dropped instead of refused (class "malformed verdict row bypasses validation"). Both need a cell or a spelling no reviewer writes by habit, and the check of the records catches the first.

<!-- ont: ent.merge-gate@572acd, rule.ci-from-main@e2531a, ent.gate-proof@740782 -->
### The merge gate trusts the pull request's own workflow for its rights and names

The full check runs the pull request's own workflow, so a pull request can declare wider rights for that workflow's token before the guard answers, or add a second workflow with the same job name (classes "read-only rights declared by the pull request" and "workflow provenance of the required checks"). Both need a pull request written to attack the gate; the guard still refuses the merge of a change to `.github/` without an approval, and a deliberate attack by an agent with write access is the limitation the owner accepted. For the same reason a record of a probe of the gate names the pull request, its head, the check and its outcome and GitHub's answer, but not which commit each run checked out (class "proof records tied to what github evaluated"): that detail only guards against a forged record.

<!-- ont: rule.copy-verified-in-ci@1eddb8, ent.merge-gate@572acd, action.install-checks@6ee8d6, inv.ci-workflow-present@9334e8 -->
### An adopting project with records of tasks needs the guard; one without them may keep the full check alone

One command, `adopt.mjs`, installs the full check, the guard, the rule file of main and the pre-commit hook into a project, and a project that keeps records of review rounds or of tasks fails its own check without a CI workflow or a merge gate (D-310). A project without such records may keep the full check alone, or no CI, which its check reports as information; an update of its pinned tool is then not guarded (class "first protected pin upgrade of an adopting project"). The command copies the template's workflows whole: a project whose tests need more than the template sets up, another runtime for instance, puts it into its own test command, since a step of its own makes its workflow differ from the template's and the command then stops on every later run (issue #37). It writes the project's directory of the tool into the workflows' environment and not into the comment of the full check's workflow, which still names the template's directory (issue #35). The template's guard compares the rules of main with the rule file on every pull request, so it fails until `merge-gate.mjs switch-on` has created the ruleset, while `switch-on` asks for it green on a preflight pull request first (issue #36). Two classes filed here at first, "ci suite list behind the project configuration" and "owner record lookup without task records", are of the usual path and were given to the task that checks a project made from the templates end to end (D-296) rather than accepted.

<!-- ont: -->
### Three rare cases of the merge gate

The review of the merge gate's result found three cases that need a pull request written to attack the gate or an unusual repository, and they are accepted for now. The full check runs npm in the pull request's checkout, so a root npm configuration added by the pull request could change how its commands run without touching a gate path (class "full check accepting execution settings outside the gate paths"); it is the same deliberate attack by an agent with write access that the owner accepted. The early hook checks the working tree, not the index, in a repository with no commit yet (class "initial commit checking the working tree"). The trusted guard uses actions by their major tags rather than by commit (class "trusted guard using mutable action references"). A fourth case was filed here at first and is no longer accepted: the reader of a probe record took a few malformed kinds (class "gate-proof kind validation incomplete"), and round 2 of that review fixed it, since reading the record is part of the task; a kind is now refusal or pass by that name and its result must agree with it.

<!-- ont: inv.gate-change-approved@e3880c, rule.merge-what-was-checked@1c05b7 -->
### The check that only records follow compares the final tree

The check that only records follow the reviewed commit compares the head's tree outside `reviews/` with the reviewed commit merged with main; a change made after the review and undone again before the head passes it (class "records-only confirmation checks the final tree alone"). What is merged is still what was reviewed; only the history between holds an edit no one read. The guard's binding of a record of a gate change is stricter since round 4 of the review of the merge gate's result: it refuses any commit of the pull request outside `reviews/` after the one the record names, even when the final tree is the same (class "gate limitation describes superseded behavior"). A merge of main into the pull request after the record is not such a commit when git makes it with no conflict: outside `reviews/` the head is then the commit the record names merged with main, and the record of a gate change stays valid, also with a later round of records; a merge whose resolution changes a file outside `reviews/` is refused (class "gate limitation omits the clean main merge exception").

<!-- ont: rule.fixes-held-by-tests@3e5d61, derived.step-end@32aa03 -->
### Without the gate of verdicts the tool does not see the issue after the narrow round, nor a test for each fix

After the narrow round that follows a confirmed condition, the tool gives the range of fixes and reads it. Where the configuration at the base sets `mergeGate.verdicts`, the guard sees that the one issue of verdicts was given at the commit the record of fixes names, and that each finding of the usual path of the narrow round and of that issue is closed by a test `done.mjs` ran and passed, or filed (`rule.one-issue-after-narrow`, D-187); a project without the key has the executor name each fix's test when he reports the task done, and the reviewer of the merge reads them. A verdict given in the range, or its commit, is current when a fix of the range changed its stamp, whatever fix it was: the tool cannot tell a fix of a finding from another change in the range. Only a range recorded before D-210, whose narrow round no answer of the owner names, is read so: the record of done of the one round an answer gives ends no range, and that round counts in the ceiling (D-215). A record of done after the one that ends the range, of a later commit, is a new result: one narrow round on it follows (`derived.step-end`, D-187).

<!-- ont: inv.named-commits-resolve@1a801e, rule.fixes-held-by-tests@3e5d61 -->
### A narrow round that supplies the acceptance is read without its missing commits

After the narrow round, the acceptance of the result is the narrow round's verdict together with a later record of done. The rule on missing commits keeps an error for a clean acceptance given after the latest record of done and treats other rounds as information, so a clone that lacks the start commit the narrow round names reads that round without an error (class "missing-commit decision excludes the narrow round that now supplies acceptance"). It needs a clone with the record of done but not the narrow round's start commit; the check of the repository that has both is unchanged.

<!-- ont: derived.current-run@b03841, rule.fixes-held-by-tests@3e5d61 -->
### Required verdicts and the fixes after the narrow round

Where a project sets `verdicts.require`, a fix after the narrow round that changes the stamp of a check can be refused by the pre-commit check before the fix is in the range of fixes the exception covers (class "required verdicts still block the first fix commit"). This repository does not set `verdicts.require`; a project that does commits such a fix with the check of required verdicts reported and not refused, or gives the one verdict pass first.

<!-- ont: rule.fixes-held-by-tests@3e5d61, field.task-result.evidence@8abfa7 -->
### Three rare cases of the path after the narrow round

When a narrow round has findings but no verdict of acceptance and the acceptance is given again on the same result, the reader takes the new record as the last round and can lose the narrow round's findings from the next action (class "reissued acceptance drops the narrow-round findings"); it needs a reviewer who leaves the verdict of acceptance out, and the executor reads the narrow round's findings from its record. Where `verdicts.require` is set, a clean update with main after the record of done compares the head with that record's commit directly and reports a verdict of the one issue as missing (class "clean update from main invalidates verdicts in the fix range"); this repository reports it as information. The record of done named its commands and their results, not the rows of the catalogue a task changed (class "done omits the catalogue changes required for acceptance"); since D-166 it carries them, and whatever else the statement asks it to name, under `Evidence:`, which `done.mjs --evidence` writes (`field.task-result.evidence`). The faults of the tool among these cases are filed in [ticket 16](../issues/0016-faults-of-the-range-of-fixes.md), as `rule.findings-filed` routes a fault of the tool, rather than kept here (class "tool faults filed as limitations"). A record of a round of the review of a result says which of its findings the executor holds of the usual path, but the step each breaks only where its notes say it (class "usual-path triage without the step in the round record"); the record of done can name them in its evidence.

<!-- ont: inv.record-sealed@8b4426, rule.records-by-tool@958f81 -->
### A seal does not stop a deliberate forgery

A record of the process carries a seal, the hash of its text after a prefix every copy of the tool knows, so an agent with access to the files can compute the seal of a record it wrote by hand, and an agent with the rights of an administrator can change the rules on GitHub. The seal holds the usual path: records the writers wrote, steps the writers refused, and no record edited after its commit. The owner accepted that it is no more (his answer to question 1036, a); keys and separate accounts for agents, option b of that question, are not part of the approach (D-167). A writer that reads the registry of the owner's answers or the session logs trusts what the command and the files of the environment give it.

<!-- ont: -->
### Verdicts are stamped when they are recorded

`--review --record` writes the verdicts of a reviewer's table with the commit and the stamps of the working tree when it runs, not of the moment the reviewer was given the change (class "verdicts still use the snapshot at recording time"). On the usual path the verdicts are recorded right after the review, and the commits in between hold only records of the process, which change no stamp; a verdict recorded after the code changed would carry the wrong snapshot. The executor records the verdicts before any further change of code.


<!-- ont: -->
### Spend of a task counts only the sessions given to it

The tool sums spend from the session logs afresh, from the start of the goal. A task's spend is the sessions whose first message names it: the reviewers of its rounds and the agents it was handed to. The executor's own work in a session shared by several tasks is counted to the goal, not to a task; and a round recorded before the round writer has no spend of its own, so its payoff is not known (class "historical rounds still share an attribution key"). Spend counts from the unit's first brief of a round, or, for rounds before the round writer, from its first round, so the drafting of a statement before its first review is not counted. For the rounds before the round writer the count starts at the first round's record, after its reviewer has worked (class "the first legacy review drops out of the goal budget"); one review of the goal is left out. A fresh reader of a run guide is given only the section, not the task, so its session is not found as the task's or the goal's (class "blind review spend omitted from the goal total"); it is a short session, and only a change of a run guide asks for it. The snapshot of spend that the writer of a round commits with the round is a record of the process too; a change of it alone would read as a new result to the brief of the next round (class "round-generated spend counting as a new result"), which needs a record of done and a brief made before the fix. So the executor's work in the goal's shared session is not counted to a task, whose line of spend reads less than the task took (class "shared executor work escapes the task cap", named when spend had a cap); the goal's line still counts it.


<!-- ont: -->
### A late round recorded after a newer version is approved

A reply of a reviewer that comes after a newer version of the statement was approved, and is recorded from its saved brief, makes a late record; the reader asks to move or remove it, which the rule that records are never changed after their commit forbids (class "delayed reply leaving an immutable record that blocks every task"). It needs a review that outlives a new version and an executor who records it anyway; the executor drops such a reply instead of recording it.


<!-- ont: -->
### A retried acceptance leaves the refused verdict in place

When a round's acceptance is refused because it names another commit and the round is retried on the same result, the earlier committed verdict stays, since records are never changed after their commit, and the check still reports it (class "acceptance retry leaving CI red"). It needs a reviewer who names the wrong commit; the executor reads the reply's commit before recording it.


<!-- ont: -->
### The brief of a round takes the step it is given

The writer of a round's brief checks that the next action is a round, but not that the step it is asked for, statement or result, is the one the next action names (class "brief can open the wrong review step"). It needs an executor who asks for the other step; the next action names the step, and the reply is recorded against it.

<!-- ont: -->
### The rules of this repository's agents are longer than one screen

The Rules section of `AGENTS.md` has grown past one screen with the rules of the merge gate and of the records written by the tool (class "Agent rules exceed the one-screen check", and in a later round "Agent rules exceed one screen"); each row still names its command or file, and the rules of the process are explained in `docs/parts/agent-rules.md`.

<!-- ont: -->
### The line `Goal:` is the same in every version of a task's statement

The readers of a task's spend combine its versions: the version in force with the statement given while a revision is under review, and the other way after an approval. They give the right unit where every version carries the same line `Goal:`, or none does; a revision that adds, drops or changes the line can sum the spend of one version under the goal of another (class "Goal membership without a Goal line changes the approved budget unit", round 6). It needs a task moved into or out of a goal between versions of its statement; the statements of a goal carry its line from the first version.

<!-- ont: inv.rules-match-file@96bd59, field.merge-gate.drift-workflow@795ef7 -->
### The guard's token does not read every setting of the rule file

The guard compares the rules of main on GitHub with the rule file on each pull request by the fields its read-only token reads (D-260): the ruleset found by its name, its enforcement, its target, its conditions `include` and `exclude`, the types of its rules, and every parameter of every rule the rule file names, the methods of merge, the count of approvals and the required checks with their strictness among them, a field given as null being refused as not read. Four parts of the rule file it does not read, as the one-off read of this task with the guard's permissions showed: the actors that bypass the ruleset, which GitHub gives only to a reader with the right to write, the permissions of Actions, the settings of the workflows' token, and the event policies of Actions, which need the right to administer. So a change of any of these is no difference to the guard. `--task` compares all four before each step with the executor's `gh`, a difference being its question to the owner, and the daily workflow `ont-rules-drift` compares what its own read-only token reads and says each of the four on a line of its report as not read. That read ran on pull request 13, after the commit that brought the guard's comparison and before the merge that switches it on, since the pull request that brings a workflow of `pull_request_target` runs main's, not its own. A change of the rules by an agent with the rights of an administrator is refused by no gate, as the owner accepted (his answer to question 1036, a); the comparison makes it seen, and only the owner changes the rules back.

<!-- ont: ent.publish-permission@0a3b41, action.record-publication@ccbde8 -->
### A permission to publish is compared with the registry by its writer, not by CI

The owner's answers are kept in a registry outside the repository, which CI does not read. `approve.mjs --kind publish` compares the answer with the registry when it writes the record, and the guard checks the record's seal, its kind and its scope (D-260). A record forged by an agent that computes the seal itself, or a registry's command that answers wrongly, is not caught; the owner accepted that the records hold no more than this (his answer to question 1036, a).

A permission of the owner's order (D-314) rests on the registry's word too: that both messages are his, that the first holds his standing rule, and that the project has no open public site when the record is written; a site opened later is not seen by the record. What binds the order to the task is the version of the task's statement approved in force, which names the order and which its reviewer compared with it, or, for a version approved before the order had an ID, the binding the registry keeps of the order's messages to the task and the whole hash of that version, which a reviewer compared with the source conversation (D-315): the tool checks that the ID is named or the binding answered, not what the order says. That an order of several messages is not a phrase of consent alone, such as a bare yes, is the word of that reviewer, which the registry keeps and the tool takes; it does not detect consent itself.

<!-- ont: rule.merge-by-task-state@8a6c81 -->
### Committer time is the committer's word

The guard refuses a commit of the work made before the task's first approval by the time its committer gave it (D-260). Git takes that time from the committer's clock or from what the committer sets, so a commit dated after the approval passes whenever it was written; the owner accepted that the gate does not stop a deliberate forgery of records or times (his answer to question 1036, a).

<!-- ont: rule.work-under-approval@a14b00 -->
### A review asked for late is not refused

The review of a statement is asked for in the action that finishes it, for work put off too (`rule.work-under-approval`, D-313). The tool sees a statement only when it is given the file, so neither it nor the guard knows when the statement was finished: a review asked for later, just before the work, passes like one asked for at once. Two working copies that brief the same version each give a brief of their own, with its own time, since each keeps its own. Whoever runs the threads of work sees to the first and keeps one brief a version.

<!-- ont: derived.statement-state@36e909 -->
### A statement edited after its approval is seen only where its file is given

The statement may live outside the repository, so the guard and the full check read its version only from the records: the version of the record of done and of the round that ends the task is the version in force, and the guard holds that (D-260). A file edited after its approval with no new review is seen only by `done.mjs` and `--task`, which are given the file and refuse it; a merge after such an edit, with no new step, is not refused by the server.

<!-- ont: field.ticket.control-test@b38ce2, edge.ticket.depends-on@b1ddcd, derived.slice-done@40030c -->
### What the gates of a slice's control test and order do not hold

`--gap` with a ticket holds that its control test is named and passed in the run of its file, and that each slice it depends on is done (D-295). It does not judge whether that test would expose a wrong foundation, nor keep a recorded baseline of it: those stay the reviewer's. It does not refuse the start of work on a slice whose ground is open: it shows the wait, and refuses only the close, `SLICE_DONE`. A slice the agent never closes with `--gap` passes no gate of its own here. In this repository the tickets of `issues/` hold findings put off and name no control test, so `--gap` with any of them stays `SLICE_OPEN` until the task that closes it names one.

<!-- ont: action.cut-slice@2b0910, derived.gap@14d3ee, derived.next-slice@ca4501, derived.slice-done@40030c -->
### Here the work is cut by statements, not by slices

The chain the guard holds proves that a task's statement was reviewed and approved and that its result was accepted against it; it does not prove that a ticket has the limits and permissions of its template, that a slice was taken from `--gap` and `--next`, or that a ticket was closed only on `SLICE_DONE` (D-260). In this repository the work is cut by the statements of tasks: every concept but one is implemented, the one goal left is in a ticket and the later tickets hold findings put off, so no slice is cut or closed on the usual path. In a project that adopts the approach this step is usual, and its proof is the end-to-end check of a project made from the templates.

<!-- ont: rule.verdicts-hold-merge@f96dc3, rule.one-issue-after-narrow@106123, rule.round-verdicts@862074 -->
### What the gate of verdicts does not hold

The gate of verdicts (D-187) holds the checks of the list of the change that `--review` of the root gives, and so not the checks that the configuration of the example alone names: no remaining work changes the mockup, the map or the run guide of the example, and the guard reads one configuration (class "verdict gate rows of the example's configuration"). It believes the classes of the findings of a fail and the table of findings of the one issue, which the writers copy from the reviewer's answer, and the answer of an empty issue where the executor gave one: a forged class, row or answer is the bound of the owner's answer 1036 a, under which the records are written by the tool and nothing protects from a deliberate forgery of files. The filing of the round that ended the step is read by no one, since by its check only the reviewer of the next round reads it, and there is none (`checks.md`, `check.review-round.filed-right`). An author who reviews his own change can write any `By:`, the same bound of answer 1036 a. A verdict of the record of a round is bound to its round by time alone, between the round's brief and its record (ticket 20).

<!-- ont: -->
### What the tests of the words of review and run do not hold

The tests of `check.check.no-manual-left` and `check.check.run-ways-named` read the texts of the approach by paragraphs and sentences and deny by default, with closed lists of the places allowed (D-242). A text that asks a person to carry out a check without giving the check a kind, such as "ask a librarian to try it", is given no kind, and passes them. A sentence of the closed lists is matched by its text or its hash, so any edit of it fails the test until its place is listed again, and the reviewer reads each new place in the diff of the test. No sentence is selected: every sentence of the texts, of a page, a string of the configuration, a comment or a string of the code read by its tokens, is a place of the lists or names the working product, the mockup and blind in the one form the test allows, so an edit of any sentence of the texts, one that changes nothing of a kind or of a way included, fails the test until its place is listed; the message names the entry to add, and the list holds about twenty-six thousand of them. Whether a new place gives no check another kind and no run another place is the reviewer's reading of the diff of the test, not the test's. The writers hold the form of a record of a check of run, its way and the place of its evidence, in every project; the guard holds it only where the configuration at the base lists `VERDICT_RUN_UNSHOWN` under `mergeGate.codes` (D-240): in a project that does not list it, the example and the templates among them, the guard reads the records as before, and it holds the checks of run of the list of the change, not a check of run that only a round's `Round-checks:` names.

<!-- ont: -->
### A probe merged as a round

By the owner's answer 1082 a, `reviews/rounds/20261124T013358Z-enforcement-tool-records-result-narrow-4.md` on main is the probe of pull request 9, merged by mistake, a copy of narrow round 3 of task `enforcement-tool-records` without a seal, and not a review. The tool reads it as an extra narrow round of that task, and its 76 K of new input (`Tokens-new: 76218`) as part of the outdated count by the records of rounds; the record stays as it is.

<!-- ont: ent.test-report@2a23a0, inv.report-classes-kept@9eb28b, inv.report-given@44a8ec, inv.judged-runs-recorded@dc66fc -->
### What the gate of the report does not hold

The report of a run (D-202) proves that a test with the tag ran and passed, not what it asserts, which stays the reviewer's (`inv.test-does-what-check-says`). `SUITE_MISSING` holds only the classes that the suites of the base's configuration cover: a class no suite of the base covered is not asked for, and a suite taken out while another covered suite still covers its classes passes, since then the classes are still proven (the rare case "Required end-to-end suite can disappear"). The records of judged runs sit in the example's directory of verdicts, which the guard of the root does not read; their seals are checked by `test:judged-records` and by the release that consumes them. A project whose test command writes no TAP reports of the run of each file, as `--run-suites` writes them, gets `REPORT_MISSING` from its first implemented action or view, until it writes them. `node --test` reports a test that the tool's `checkTest` registers at the place of its call to `test()`, inside the tool, so a test of `systemTests` is read by the name its file registers. The full check reads the cases of such a file from its run only where it runs the traces, with `--run`; without it, from the registrations alone, so a test of `node:test` written directly under the title of a trace is named as a title held twice only with `--run`, while the report gate never takes it for the trace (D-216). With `--run`, the full check counts every case of such a file by its full title, the names of the suites around it and its own, at any depth and of any kind, registered or not, and names two cases of one full title; the report gate gives `TEST_UNPROVEN` for a failed trace whose title a passing test takes from the same constant (D-241). A test is of the file whose report holds it (D-202): the gate cannot see a test that a file of a suite imports from a file outside the suites, run under the suite's file. The state of the screen of a judged check of a view is the one the suite names for it under `screens`; that the name is the state the note of the view describes stays the reviewer's. A check of run put off and then changed by a fix of the same range of fixes, so that its stamp moves, is no longer due (the rare case "Release run debt loses merged deferrals"), and a project that removes the templates' end-to-end suite when it sets them up departs from them (the rare case "Template end-to-end work deferred").

One more case stays open, with no task to close it: **Audit sweep uses an early load sample.** The sweep of the audit table bounds how many of the commands its function `run()` starts, the gates, the tool's writers, the runs of the tests and the Git commands of the copies, run at once by an estimate of the free cores, never fewer than two nor more than the cores: the machine's cores less the processes of other work running on it, read from the system's table of processes, outside the sweep's own processes, and averaged over its last five readings, or, where the system has no such table, the load average with the sweep's own running commands taken out, read each time a command asks for a place and each time one ends, no longer once when its test file loads. A reading is a moment, at most once a second, and the load average follows the work of the last minute, with a command of the sweep that starts several processes counted as one, so the sweep can run more of them at once than the cores then free, or fewer than it could. The formatting and generation a usual-path edit asks for, and the Git commands that list the files of the repository for its copies and remove and prune the worktrees it adds, run synchronously outside that bound, one at a time, so one more process can run beside those the bound counts. The results do not change, only how long the run takes.

**The audit pass runs apart from `npm test`.** By the owner's answer 1301 a (D-230, D-231), the test of the table of the audit rows runs by `npm run --silent test:audit`, before a release, in CI on a pull request that touches a gate path of its base, and in the final check of the goal `enforcement`, never in `npm test`; the report gate of `npm test` does not ask for the check it holds, `check.agent-rules.audit-rows-held`, only that a test of some suite carries its tag. So a change that touches no gate path, a document, the catalogue or the log, and breaks a fixture of the table is not caught when it is made: it is caught only by the next audit pass, on the next pull request that touches a gate path, the next release or the final check of the goal, which then fails on a cause that the change it checks did not bring.

<!-- ont: derived.review-checks@c4c1f4, rule.verdicts-hold-merge@f96dc3 -->
### What the table of the audit rows marks

The table of the audit rows, `tools/ont-check/test/audit-selection.json` (D-202), holds each usual trigger of a gap whose step is an edit of a diff by a fixture, and its test runs the fixture's edit through each gate that applies to it, derived from the paths the edit touches and the configurations: the guard of verdicts, which refuses the merge without the verdict of a check the root's `--review` lists or with its fail, the full check, naming the approach's check that holds the edit, the gate of the report of the example or of the templates for every edit of a file of that configuration, and the mutations of the example; the gates that refuse the edit are exactly those the fixture declares, each with its diagnostic (D-216). Each fixture says on `exercises` how its edit performs the quote of its trigger; that the sentence is true, and that the edit is the step the quote names, stays the reviewer's. The whole report of the approach's own suite is not run there, since that suite holds the table's test: for an edit of a file of the tool, the files of that suite that are edited, or whose code names the edited file as a module, run on a worktree of the repository with its records, and the real gate of the report reads their reports with the suite narrowed to them, its run healthy only when it ends with 0, or with 1 and every diagnostic one the narrowing gives on a check that none of those files tests, with the edit or without it, `TEST_UNPROVEN` or an automatic check without a test; any other code, any other diagnostic, and a file of them that does not load, has no test or ends with a code that is not 0 refuse, and without the edit are a broken baseline; a test that reaches the edited file only through another module, or names it only in a comment or a text it compares, is not run there. Each gate runs once on each content, shared by the fixtures that ask it, so that the audit pass, run apart from `npm test` since D-231, keeps within 35 minutes on this machine (D-218). Every gate a fixture declares, its command and those under `also`, runs on its usual-path edit as well and passes it, each run judged by its exit code and its diagnostics together, so that a run that ends with a code that is not 0 with no diagnostic it knows refuses, and so does a file of the suites of the example or of the templates whose report holds a failing test (D-217). Every gate runs on the copy without the fixture's edit as well, and a refusal there fails the table's test as a broken baseline, so a refusal is credited to an edit only when the edit adds it. Each run is judged by one evaluator, `tools/ont-check/test/audit-evaluator.mjs`, which every executor calls, and the class "Audit fixtures miss required edits" is held by its test (D-273): the runs given as text, by executor, role of a command and outcome, in `npm test`, and each executor in each role on each run through its real path, with a probe that replaces the evaluator, in the audit pass. What stays outside that test: a run of a report gate or of the mutations whose every diagnostic is an error the full check gives on the same content is the full check's refusal, not theirs; a code a gate does not give today is judged by the evaluator's fallback, not by a cell of its own; and the real path of each executor is taken in at least one cell of each role and run, its other outcomes only as text. Where the record of a row in the section of stages and gates is a mark, a trigger of the row whose step is an edit of a diff has a mark at the place of its fixture, with the kind and the holders of that record, which the test of the form of the table finds on the branch (D-271); such a mark holds what its holders hold, and no run of the pass. The table also marks a step of a row that is no edit of a diff, saying why (D-202), held in part or not at all:

- **Verdicts and reviews.** Of a pass or a fail of a check of run, the writers hold the form of its record, its way and the place of its evidence outside the repository, and the guard where the configuration at the base lists `VERDICT_RUN_UNSHOWN` (D-240); whether the run it names took place, and whether a not-applicable rests on its guide's section, stays the reviewer's verdict on `check.check.unreachable-reported` (`rule.unreachable-reported`, `rule.manual-evidence-kept`), and a record forged with its seal is the forgery that answer 1036 a leaves out. An acceptance written without reading the statement, or by the executor (`rule.acceptance-against-approved`), a review from the author's summary, or by a reviewer whose `By:` line or `Co-Authored-By:` trailers name a provider falsely (`action.critique-change`), and whether each finding says whom it misleads, which the reviewer of the next round, or after the last narrow round, judges (`rule.findings-mislead`): the writers and the guard hold the form of a record, a reason for a not-run and the executor's triage, not who wrote a verdict or what was read.
- **Outside the repository.** Work left uncommitted, or another agent's files swept into a commit (`rule.commit-finished-work`): `done.mjs` refuses both at the record of done, but a change made outside a task with a statement writes no record of done and is seen by a reviewer alone; a record of done on an earlier commit by `--commit` with a clean tree does not see what was left after it; another agent's file at a path the statement names in `Paths:` passes; and a statement with no line `Paths:` first approved before `taskRecords.pathsFrom` reached main, as every statement approved before the gate, or in a project whose main does not set the key, is held for work not committed alone, with a line `NOTE`; a path whose name Git would quote, outside ASCII, is read as Git writes it, NUL-delimited, but no test holds it yet ([#28](../issues/0028-findings-filed-non-ascii-paths-at-done.md)). A question asked only in a chat, or sent to the owner before a prototype with no record in the repository (`rule.question-as-tentative`, `rule.run-settles-question`): the gate of verdicts sees a question only when a line under open questions or a tentative entry reaches the repository.
- **Runs of the judged suite.** A run of `judge()` outside `test:judged` keeps no verdict and no screen (`rule.verdict-kept`, `rule.screens-kept`). The release consumes those records.
- **Rounds.** A record of a round written or removed by hand is the forgery that answer 1036 a leaves out, and the tokens of a round stay optional (`rule.round-recorded`).
- **Values from sources.** No configuration here names `reviewPaths`; in the repository of the approach an added line with a link or a `Source:` lists the check of a value against its source, and a value changed with no such line is seen by the reviewer only (`rule.value-checked-against-source`).
- **Events of a diff.** In the repository of the approach a new format in a file of code that was there, with no new label, pattern or code it reports, is seen by the reviewer only, and whether the entry of the log came before the mechanism the reviewer reads in the history of its branch (`rule.mechanism-decided`).
- **The tree.** The tests of the tree assert its structure, not that nothing else is shown; that is the reviewer's verdict on `check.ontology-tree.not-a-hierarchy` (`rule.tree-structure-only`).
- **Held by a reviewer's verdict alone.** A vocabulary the product ships apart from its terms, a file of code with words of its own, is the verdict on `check.concept.code-from-ontology` (`rule.second-vocabulary`); a form that writes out of type on a path no trace takes, the verdict on `check.formal-form.writes-reviewed` (`inv.writes-in-type`, D-202); and a check whose Covers cell says error without covering one, the verdict on `check.check.error-covered` (`inv.trace-per-check`, D-202).
- **A rare history by the record of its row** (D-250): `rule.second-vocabulary`: no step of the usual work: a second vocabulary outside the known divergence is rare; the usual case is the check that a divergence becomes work.

The rows of the release, groups C, F2 and L, and the parts of the settings, the classes of `checks.require`, the classes the approach's own suite covers and which suite may name a judged check, are held by the gates of task 5 or marked, as "Releases and the settings" below says (D-260 to D-262). The rows of a project made from the templates, group K and parts of B1, B4, D, H and I, wait for task 7. The table names what holds each of them now. The selection reads a project the root names under `external` by the configuration beside its ontology and lists the approach's checks for its files, not the checks of its own catalogue.

<!-- ont: rule.release-record-pr@53857c, rule.release-needs-evidence@f6d1e3, rule.narrowing-by-entry@cefad2, field.merge-gate.tag-ruleset@09980c, action.publish-release@85e7fc -->
### Releases and the settings: what their gates leave

- **The rules on GitHub.** An agent with the rights of an administrator can remove or weaken the tag ruleset and the ruleset of main, and change the environment of the publication workflow; no gate refuses it, a limitation the owner accepted (answer 1036 a). The comparison of the rules sees it after: the guard on each pull request, the daily workflow and `--task`.
- **The bypass actors of the tag ruleset.** The guard on a pull request and the daily workflow read the rules with a read-only token, which GitHub does not give the actors that bypass a ruleset; they say so on a line of their output and refuse nothing for it. The actors are read and decide only at the readback of the switch-on and before the publication, both with the executor's `gh`, whose rights read them.
- **The tests of a release pull request.** The guard runs `npm test` and the check on the verified commit of an entry of `releases.md`, which takes as long as `npm test` does, on each run of the guard on that pull request; a record of a product's release is verified by its reviewer's run of `--verify`, which the guard requires as a pass, and not by a run of the guard's own.
- **A changed element of the cover.** A path, a pattern or a heading the check reads, and an element of a list it covers, such as a directory and pattern of `code`, a class of `scoped` or a page of `references`, changed in place count as a narrowing even where they widen, since the tool does not compare what two of them select; a widening adds an element beside the old one.
- **A ruleset removed right after its switch-on.** `--task` reads a ruleset of main's file that GitHub lacks as the step of switching it on while the merge that added it is main's tip; one removed on GitHub between its switch-on and the next merge into main reads so too, until main moves on, and the comparison on each pull request and the daily one say the difference.
- **No positive proof of a publication.** The goal makes no release: a real release and its tag wait for a question to the owner, so the publication workflow is proven by its tests on repositories of the tests and by the refusals of the probes, not by a tag it pushed on GitHub. The approach does not use GitHub's objects of a release.
- **Judged tests in CI.** The approach runs the judged tests on the executor's machine and consumes their records (answer 1042 b); a project that chooses to run them in CI with the model's key in its secrets, option a of that answer, sets that up itself, and the approach does not configure it.
- **A key no configuration sets.** `codeNames.require`, which makes an implemented concept that its code does not name an error (`inv.implemented-named`), is set by no configuration here, so the narrowing of it is held once a project sets it, and until then it is information only.
- **The guard of the log reads the settings of the head.** The guard of accepted entries, `npm run guard`, reads the place and the patterns of the decision log from the configuration it runs with, the head's on a pull request, so a pull request that moves the log can escape it; reading them from the base is the work of another task of the goal, with the guard from the text an entry was accepted with.
- **A forged log or settings.** The gate of narrowing reads the log and the configurations as files: an agent with access to the disk who writes an entry with a source by hand, or changes the base it is compared with, is not refused by it, a limitation the owner accepted (answer 1036 a).

<!-- ont: ent.audit-key@ba9803, field.concept.hold@371143 -->
### Rare histories of the audit of obligations

The markup of the audit of 2026-11-22 by the rule of need left these keys of the list of the audit's keys as rare histories: no step of the usual work skips them, or a skip changes nothing that reaches main, a release or the owner. Their records of stages and gates name this section (D-250); four more name the sections above that already named them.

- `rule.scoped-ids`: no step of the usual work: an ID of another class with an extra segment does not change what reaches main; a field out of its place is caught by the check of a field elsewhere.
- `inv.other-word-not-used`: no step: the lexer of a script skips a rare form such as `obj . if() / 2`, a known divergence with its ticket; the rest is caught by the checks of an other word used, cited and none listed.
- `inv.implementation-files-exist`: no step: the removal of the change-review skill or of the post-merge hook, outside the paths of the hook; the rest is caught by the check of a missing file.
- `derived.in-force`: a rare step: a reference to an entry after its replacement, in a page, a ticket or code outside the area of the check; the list is kept by the check of the report of what is in force, and contradictions by its neighbour (the agent's opinion).
- `inv.supersedes-older`: no step: only the first line `Supersedes:` is read, and no entry has a second; the rest is the automatic check of an entry that supersedes an older one.
- `rule.reread-then-stamp`: no step can be named: a reread without reading cannot be told apart, by a test or by a review, and no gate can be built (the agent's opinion).
- `inv.no-manual-tested`: the step, a test tagged with one of the checks of review or of run of the approach in a project, does not happen in the usual work; the check of a test that names a check of review or of run holds the rest (the agent's opinion).
- `derived.step-payoff`: a report that stops nothing; a skipped report does not change what reaches main (the agent's opinion).
- `derived.newer-releases`: there is a step, an adopting agent reads the output of `pin.mjs update`, but its skip changes neither main, nor a release, nor the owner of the approach; the output advises and does not require.
- `derived.running-now`: no step anyone sees: a deployment happens outside the repository, nobody asks for its record and nothing can catch its skip; this repository deploys nothing, and the check of what runs now stays a test of the tool.
- `AGENTS.md:19#2`: a step can be named, writing the example, but the harm is the style of the example, which changes nothing that matters in main, a release or for the owner.
- `CONTRIBUTING.md:23#2`: a duplicate of `AGENTS.md:19#2`: the style of the example, no harm to main.
- `docs/parts/agent-rules.md:86#1`: a setting of an adopter; the template sets `agentInstructions` itself, so a skip can only happen to an adopter (the agent's opinion).
- `docs/parts/agent-rules.md:107#3`: a step can be named, the reviewer of the second round, but the reading is seen neither by a test nor by a record (the agent's opinion).
- `docs/parts/agent-rules.md:157#2`: no step in this repository: no `reviewPaths` is configured, a setting of an adopter.
- `skills/change-review/SKILL.md:38#2`: an advice to the reviewer, to run on the base; a skip does not harm main, whose merge the verdict holds.
- `skills/change-review/SKILL.md:50#1`: the reviewer's judgement of the size, with no step anyone sees.
- `skills/change-review/SKILL.md:63#1`: no usual step: a literal key in a diff is rare; a ban for the reviewer, in a sandbox without a network (the agent's opinion).
- `skills/change-review/SKILL.md:95#1`: the same as `skills/change-review/SKILL.md:38#2`: an advice on a check that failed on the base.
- `skills/change-review/SKILL.md:146#1`: optional lines given when known; a skip is no harm, and the check that a contribution needs its start holds their consistency.
- `skills/ontology-as-spec/SKILL.md:103#1`: a setting of an adopter with formal forms; a skip can only happen to an adopter.

<!-- ont: rule.tree-refreshed-after-merge@8b7800, derived.process-stale@9abfe3 -->
### A command outside the paths of the hooks leaves the pages behind

The protocol's hooks write the ontology tree and the page of the process after each usual path that moves main in a clone that names their places: a pull or a merge, a pull that rebases or a rebase on main, a merge ended after a conflict, and the commit after a squash merge or after a merge stopped before its commit (D-297). A command outside these paths moves main with no hook that writes them: a hard reset, `git reset --hard`, an update of the reference by hand, `git update-ref`, a checkout that sets main anew, `git checkout -B main`, and any command in a clone without the protocol's hooks. After such a command, run `node tools/ont-check/gen-tree.mjs --refresh` and `node tools/ont-check/gen-process.mjs --refresh` on main; `--stale` of each names a page left behind. No check holds these commands: no step of the usual work takes them.

<!-- ont: action.remove-concept@7f8c20 -->
### The guard of a removal compares with the merge base

The guard refuses the removal of a concept's row with no row of the retired IDs and no new entry of the log by comparing the head with the merge base (D-251). When two branches remove the same concept and one is merged first, the merge base of the second may already lack the row, and the second removal is not seen; the first was. An entry of the log written only to name the ID, or a row of the retired IDs that misstates the replacement, passes: forgery is outside what the approach defends against (answer 1036 a). The guard of this repository is a report and not a required check until the end of the goal `enforcement`.

<!-- ont: action.check-gates@77bfed, inv.obligation-record-formed@154f2a, rule.gates-required@a172f0 -->
### Records of stages and gates are required from the base that sets the key

The full check refuses a record out of form, never a key with no record or with two: that is what `--gates` names, and it refuses them with `AUDIT_KEY_OPEN` only where the configuration at the base of the pull request sets `gatesRequired` (`rule.gates-required`, D-298). The pull request that brings the key passes on its base, so a record removed between the merge of task enforcement-obligation-fields and the merge of task enforcement-goal-check is seen only by `--gates` after it. A run with no base reads the key from the configuration itself, so a working copy that removes the key is held only in CI, where the base is given. The key of a sentence of the prose, `file:line#n`, names a row of the audit at its commit and is never compared with the line of the file now, so a sentence moved or reworded keeps its key and its record (D-250).

<!-- ont: ent.goal-end@a7d110, field.goal-end.task-records@ac710a, field.goal-end.proofs@572257, field.goal-end.gates-by-tests@451b17, edge.goal-end.gate-proofs@1fce9e, derived.goal-done@907863, action.check-goal@81e6ba, field.gate-proof.codes@20e052 -->
### The end of a goal trusts its records of probes and its list of them

`--goal` reads the records of gate proofs of one commit and the list of the probes the goal expects, written by hand from the statements of its tasks (`field.goal-end.proofs`, D-298). A record of a probe written by hand in the writer's form, with a code its run never gave, is counted: forgery is outside what the approach defends against (answer 1036 a). It counts no publication of a release: the goal has no positive proof of a real release, which waits for the owner, so `--goal` holds the refusals of the gates of a release alone. Where a goal's tasks are not read by their records, as for the goal `enforcement`, whose tasks write no record of done until it ends (the owner's answer 1368 a), that each task was merged is not read by `--goal` but by the merges of its pull requests. By the owner's answer 1400 b, `--goal enforcement` expects no records of gate proofs of the tasks of the goal's restart, version 9, listed under `goalEnd.enforcement.gatesByTests` (`field.goal-end.gates-by-tests`) and named by `--goal` as information: their gates are held by the tests of their attack and their usual path, which the full check runs on every pull request, and not by a live probe on GitHub; the records of the probes of the five tasks before it, enforcement-merge-gate, enforcement-tool-records, enforcement-task-state, enforcement-verdicts-tests and enforcement-tests-evidence, are still expected.

<!-- ont: rule.english-only@c5655e, rule.nothing-from-source-product@0753bc, rule.no-personal-data@f9cc3d, rule.primary-sources-cited@9bc3fb, field.agent-rules.text-checks@0ba69d, inv.agent-rule-paths-exist@a96194 -->
### What the gates of the text of this repository do not hold

The full check holds the letters of the files of text under `text.latinOnly` to the Latin script; it reads no binary file, so a letter of another script in a picture or in a file with a zero byte passes it, and no step of the usual work writes text into one. That a text in Latin letters is English, that a change carries nothing from the source product and no personal data, and that a claim about another tool cites its primary source, are held by the verdicts of the checks of review of the text: the gate of verdicts takes only a pass of each, but a pass is the reader's judgement, which no machine checks again (`field.agent-rules.text-checks`, D-290). Until the goal enforcement makes `ont-gate-guard` required again, a pull request of the goal's own merges by its rounds of review, not by that gate. A path of the agent rules is checked where it stands in a code span with a slash, or as one file name with an extension of the tree; a bare file name is found in the file's directory, the root, a directory the instructions name with its slash or a directory of the approach outside the project, so a file renamed while another file of its name stays in one of them passes, and a name whose extension no file of the tree has, such as a dotted ID, is no path.

<!-- ont: -->
## Kinds of checks the approach does not run yet

A check of the approach is proven by a test, by a test whose output a model judges, by a reviewer's verdict on a change, or by a run on the working product, in the mockup or blind. The industry uses more kinds of checks than these, and the approach has no concept, no gate and no record for the following ones yet. A project can run them on its own; the approach does not ask for them, does not see them and does not count them.

- **Fuzzing.** Random and broken input, to find crashes and holes in the code that reads it. It matters where a product reads data it does not control: forms, files, an API, and the records and tables this tool parses.
- **Performance testing**: load, stress, soak and spike. How fast the product answers and how it holds up as users and data grow.
- **Dynamic security testing and penetration testing.** Attacks on the running system, by a tool, a person or an agent. The reviewer reads a change for security problems, but nothing attacks the product.
- **Calibration of a judge.** Whether the model that judges a judged check agrees with people on a sample of its verdicts.
- **Exploratory testing.** A search, by a person or an agent, for what no check was written for. The catalogue proves only the checks it holds; a blind derivation from the ontology comes closest, and it is bounded by the ontology.
- **Usability testing.** Whether people, or agents that simulate them, reach their goal in the product.
- **Red teaming.** Deliberate attacks on a product that uses a model: getting round its rules, leaking data, instructions hidden in data. The suite of attacks on the process of the approach is red teaming of the approach itself.
- **Smoke tests.** Whether the system starts at all after a build or a deployment.
- **Canary releases.** A new version on a small share of the traffic, its metrics compared with the old one.
- **Synthetic monitoring.** Scenarios run on a schedule against the product in production.
- **Observation of real users**: metrics of real use, service levels, evaluations of a model's answers on real traffic.

The approach ends at a release. The last five begin after it, and the approach has no stage after a release yet.

<!-- ont: -->
## Open questions

- **Scale.** One ontology file with about 150 concepts was workable. At what size should it split, and along which lines: by bounded context, by product surface?
- **Several products sharing concepts.** When a word means different things in two neighbouring products, one ontology with namespaces, or two ontologies with a mapping?
- **How much behavior belongs in the ontology.** Too little, and agents guess. Too much, and the ontology becomes the verbose spec that Böckeler criticizes. Formal forms (D-93) put behavior under the tables, folded, so the tables stay the overview; whether people still read the ontology when every row has a form is not known yet.
- **Two languages.** The target model can be written in the team's language while code and user documentation use another. The approach handles this as two vocabularies with recorded divergences. Does it hold up with a larger team?

Versions are no longer an open question: a release of the approach is an entry of `releases.md`, pending until the publication workflow sets its tag, a release of a product records the commit and the pin its checks passed on, and both are described in the lifecycle, [Releases of the approach](lifecycle.md#releases-of-the-approach) and [Releases of the product](lifecycle.md#releases-of-the-product) (D-260, D-111).

<!-- ont: -->
## Deferred

- **Other words**: words a project lists for its concepts are searched for in its tickets, doc sets and mockup (D-91). No project has listed any yet, so how many false alarms the check raises is not known; the first project that lists words reports it.
