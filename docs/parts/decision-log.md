# 2. Decision log

<!-- ont: ent.decision@4607b2, rule.one-choice@c773d8, inv.superseded-whole@768dfb -->
## What it is

A dated, append-only list of product decisions. Each entry records the decision, the reason, the rejected alternatives and the concepts it touches, by ID. It is the ontology's memory: the ontology says what the product is, and the log says why.

```markdown
### D-03 · No money fines; an overdue loan suspends borrowing

- Date: 2026-10-17 · Status: accepted
- Decision: there are no fines. A member with an overdue loan is suspended …
- Why: fines kept members with a late book away from the library altogether …
- Rejected: fines with a cap (still keeps people away); a suspension for a fixed number of days after return (punishes the return itself).
- Concepts: `concept.suspension`, `derived.overdue`, `inv.suspended-cannot-borrow`.
```

It descends from [Architecture Decision Records](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions) (Michael Nygard, 2011). Two things differ. It records product decisions rather than architecture, and every entry names the concepts it touches by ID, so the log can be read from a concept ("why is renewal refused here?") as well as in date order.

<!-- ont: inv.accepted-never-edited@a7c76a, action.supersede-decision@0d21ae, derived.meaning-changed@8d5a8c, rule.guard-from-acceptance@f0eb1b, rule.guard-reads-base@944b7d, inv.entry-names-concept@59888d -->
## The guard

A second script, `tools/ont-check/guard-decisions.mjs`, enforces the never-edit rule. It takes every entry that was accepted in an earlier commit and fails if its text changed or the entry disappeared. New entries, tentative entries, open questions and history may change freely. It runs in the pre-commit hook against `HEAD` and in CI against the base of the push or pull request:

```text
$ node tools/ont-check/guard-decisions.mjs --config example/ont.config.json --staged
ERROR · decisions.md: accepted entries edited since HEAD (1):
  D-01, first change: - Why: members like one number. Per-title periods made the desk explain the rule on every
decisions.md: 5 accepted entries in HEAD
Write a new entry that supersedes the old one instead of editing it.
DRIFT: 1
```

The guard also compares the definition rows with the same commit. A row whose term, type or definition changed fails unless a decision entry added or changed since then, or a line added to the ontology's revision history, names its ID: a change of meaning leaves a trace, and a change that rests on a choice gets an entry. The Kind cell and the alignment are formatting, and new and removed rows follow their own rules. A history under another heading is set in `headings.history`. An ontology renamed since the base is compared with its old path, the one the base's configuration names or git finds it renamed from; when the base has no ontology to compare with, or the ontology is outside the repository, the guard says that it compared no definition.

Which text an accepted entry is compared with depends on one key of the configuration. Without it, the guard compares with one commit: `HEAD` in the hook, the base of the push or pull request in CI. A commit made with `--no-verify` then goes unseen whenever that commit already holds the edit, and CI sees an edit only when its base already has the entry. A project sets `decisions.fromAcceptance` to `true` to compare each accepted entry with its text in the first commit, on the history of `HEAD`, that accepted it (`rule.guard-from-acceptance`). The rule starts at the oldest commit of the first-parent history whose configuration sets the key, and a later commit that removes the key or sets it false does not end it, so an edit cannot switch the rule off on its own branch. An entry accepted before the start is compared with its text there: the history before the key is not judged again, so entries already edited and merged do not fail every run. Restoring the accepted text after an edit passes, and the message names the commit that accepted the text:

```text
ERROR · decisions.md: accepted entries edited since their acceptance (from 3f1c2a9b0d4e) (1):
  D-01, first change: - Why: members like one number., against its text accepted in 9e0b7c1d2a3f
```

The guard reads every file it compares at a commit whole: the log, its configuration and the ontology at the base, and the log at each commit of that history (`rule.guard-reads-base`). Only a file that the commit's tree does not hold is compared with nothing, as when the log is new. A file the tree holds that cannot be read, a read cut short by the limit of the buffer among them, a tree that cannot be read to tell, and a shallow clone while the rule of acceptance is on, fail the guard with a line that names the file and the commit, never a pass that compares nothing:

```text
ERROR · BASE_UNREADABLE · decisions.md at HEAD: the commit holds it and it cannot be read (…), so nothing of it is compared
```

The buffer is 256 MiB by default and is set in bytes by `ONT_GUARD_MAX_BUFFER`.

From the same start, every entry the log gains, tentative or accepted, names at least one concept by its ID, of the project or of the approach (`inv.entry-names-concept`): readiness ties an entry to a target only by an ID in its text, so an entry that describes a concept in words leaves the concept looking agreed. The guard refuses such an entry against its base, in the hook and in CI, with `ERROR · DECISION_UNNAMED · D-nn in decisions.md: it names no concept …`; the entries the log had at the start are not judged. A tentative entry with no ID that is already in the log holds `--next` instead ([readiness](agent-workflow.md#ready-waiting-and-deferred)).

Nor can the guard see a rewritten history, which removes the commits it compares with, or a forged one. Before the first commit there is nothing to compare with: the guard prints `GUARD_OFF` and says that accepted entries are not protected yet, rather than failing on every run. Once there are commits, it also lists accepted entries that the commit does not have yet: they are protected only after they are committed, so every change ends with a commit ([part 7](agent-rules.md#reference)), and the guard runs in the project's test command, where this list is seen.

<!-- ont: inv.decision-has-reason@03ecfb, inv.rejected-recorded@b6fb01, rule.cite-decisions@b77959, rule.product-decisions-only@4f3292, inv.supersession-named@bc24b3, inv.meaning-change-decided@641c3e, inv.decision-numbers-unique@ba43af, inv.decision-references-resolve@790733, inv.supersedes-older@44385a, rule.number-by-role@367261, rule.unconfirmed-tentative@f4a9a4, inv.entry-form-read@606031 -->
## Reference

A log has four sections: Accepted, Tentative, Open questions and History. History lists only what the entries do not show: when the log was created, when a tentative entry was accepted or withdrawn. A new entry needs no line there, since it carries its date and `--decisions` lists every entry. The fields of an entry, the rules a log follows and the checks that hold them are in the reference: [Decision](../reference.md#decision).

Two of those rules carry the log's purpose. An entry always says why, so that the next reader knows whether there was a deeper reason. It lists the rejected alternatives, because they are what stops an agent from proposing the same alternative again. Both are checks of review: the tool sees that an entry exists, not that its reason is a reason.

One entry answers one question, and the parts of one answer stay together: what was chosen, how it works, its direct consequences. A later entry may add to an earlier one without changing anything in it, and both stay in force. If it contradicts any part, it supersedes the earlier entry whole: it names it on a line of its own, `- Supersedes: D-05`, and restates what still holds, because "supersedes the … part of D-nn" leaves every later reader to work out what of D-nn still applies. A tentative entry's line takes effect when the entry is accepted: until then the entry it names stays in force, since the replacement is only proposed. The check confirms that every entry named there exists and is older, and `ont-check.mjs --decisions` lists every entry as in force, tentative or superseded by what, and which later entries name it, so that a reader of an old entry finds what came after it in any language. The tool also lists, as information, entries replaced only in part in prose ("supersedes the … part of", "no longer applies") until some entry supersedes them whole. Whether an entry answers one question or two, and whether a later entry adds or contradicts, is a reviewer's call.

The tools read the log by two patterns of the configuration, the heading of an entry (`decisions.entry`) and the status that accepts it (`decisions.accepted`). An entry they cannot read is unprotected: a heading such as `### D-12: …` or `### D-12 — …` where the pattern expects `### D-12 · …` is no entry to the checks or the guard, and neither is `Status: accepted` on a line of its own where the pattern reads it after the date. So the full check fails on every heading that names an entry at its start and misses the pattern, and on every entry that says it is accepted where the pattern of acceptance does not read it (`inv.entry-form-read`). A reference `D-nn` resolves to an entry wherever it can act as a source: in the ontology and the map, in the tickets, in the pages of every doc set but the generated ones, and in the files of code the check reads for names, or the files of the implementation table when the configuration names no code (`inv.decision-references-resolve`). Every `Supersedes:` line of an entry is read, not only the first.

An entry about how agents work rather than about the product carries a `Layer: process` line. When it departs from a rule of the approach, it names the rule on an `Extends:` or `Overrides:` line, and the agent instructions cite the entry ([part 7](agent-rules.md#where-a-rule-comes-from)).

An entry the owner has not explicitly approved is tentative. That includes a value an agent picked when it was asked to tune something: the agent chose, the owner did not. The owner accepts the entry by changing its status, and History records when. Whether a changed number is an entry depends on the role the number plays. The value of a product rule, such as a loan period of 21 days, sits in the rule's definition, and changing it is a decision. Settings tuned to meet a requirement, such as a cache sized so that a page opens within two seconds, need no entry: the requirement is the decision, and its check holds it. The assumptions of a model whose results inform people, such as the prices and conversion rates of a business model, are its base scenario, which the people who use the model agree on; each change of them is a short entry about one topic, tentative when an agent chose the values. Data that people edit in the product stays out of the log. Keep a value with a reason of its own, such as a price set by a market corridor, in a short entry of its own, so that changing it later supersedes that entry and not a long one about the structure of the offer.

<!-- ont: rule.source-precedence@4cbea6, inv.sourced-since-first@c9054a, rule.unknown-author-not-owner@b84cca -->
## Sources

An entry names where the decision was made, on a line of its own:

```markdown
- Source: call of 2026-10-24 with the head librarian, 00:41
```

A source is a call with the time of the passage, so that it can be found again in the recording; a message with its date; the owner's answer to a question in the log; or a document by its path and section, not by line numbers, which shift. A quote, when the entry needs one, is verbatim. When someone later doubts an entry, the source says whom to ask and what to replay.

The sources of one decision sometimes disagree: the owner said one thing in a call and wrote another a week later, or a colleague answered a question on the owner's behalf. The entry follows the source that ranks highest and names it: the owner's latest explicit statement, then the owner's earlier statements, then the project's documents, then answers others gave for the owner. An entry that rests only on such an answer is tentative until the owner confirms it. So is an entry that rests on a statement whose author is not certain, a line of a transcript with no speaker or a note that says "someone suggested": it is not the owner's, and a `Source:` line naming it does not make it so. A later statement that contradicts an accepted entry does not change the entry; it leads to a new entry that supersedes it.

Once a log names a source, every entry accepted after that names its own. The guard fails on an entry accepted since its base commit without a `Source:` line, whether the entry is new or a tentative one accepted now. Entries accepted before the first source need none, since they can no longer be edited, so an existing log adopts sources from its next entry on. When the first source arrives in one of the commits the guard compares, as in CI after a push of several commits, the guard cannot tell which entries were accepted before it, and asks a source only of the entries numbered after the first one that has a source. A log in another language sets the pattern of the line in `decisions.source`.

<!-- ont: ent.source-register@36e04e, ent.source@6fe306, ent.source-statement@996d7b, ent.source-mark@d5d55a, rule.source-before-ontology@1cf8b5, field.task-statement.requirement-sources@d66fb8, inv.source-register-readable@e4209a, action.mark-source@22e80d, field.source-register.file@111bd3, field.source-register.from@7a9a57, derived.statement-problem@b04386, derived.source-problem@dba001, derived.source-note@e74bc9, derived.source-processed@5ee41a, derived.sources-refusal@6d19fd -->
## Sources of requirements

A `Source:` line says who decided. What someone other than the owner asked for, a partner's document, a customer's messages, the notes of an interview, is not a decision yet, and it does not go into the log: it goes into the project's register of sources, one file the configuration names (D-306). The register lists each source once, with the path and the SHA-256 of its verbatim copy, the copy of a business document staying outside the repository, and an entry of the log that recognized it as a source. Under it, each statement of the source that carries a need, a constraint or a condition of acceptance is a row with its verbatim quote, its place in the source and its outcome: taken, naming the row of the ontology or the check it became; deferred, naming a ticket; rejected, naming an entry of the log, which the owner decides; not a requirement, or a duplicate of another statement, each with a reason; or open, naming the question that waits for the owner. The log keeps only the recognition of a source and the rejections; the rest of a source's words and their fate live in the register.

A requirement from a source goes into the register first and only then into the ontology (`rule.source-before-ontology`), so that a statement never written down shows as a gap and a rejected one is told apart from a forgotten one. The check reads the register by its form, a section headed by the source's ID with its lines and a table of its statements, and reports a register it cannot read, or a section, line or row out of that form, as an error of its own (`inv.source-register-readable`); then a row without an outcome or without what its outcome needs, a target that is gone, a quote not in the copy and a copy that changed. A copy that cannot be read where the check runs, a business document kept outside the repository when CI runs, is information, not an error.

A tool can prove that each row has its outcome, never that every statement of the source became a row, so a second reader, one who wrote none of the rows, compares them with the copy and records it with `node tools/ont-check/source-mark.mjs S-<n> --reader <name>`. The writer seals the mark in `source-marks/` beside the register, with the SHA-256 of the source's section as the reader read it, so that an edit of the section makes the mark stale; it refuses a source with no statements, a reader its line `Written by:` names, and a source or a statement with a problem (`action.mark-source`). A source is processed when it has statements, neither it nor any of them has a problem, and its last mark is sealed, current and by such a reader (`derived.source-processed`). A task's statement names the sources it takes requirements from on its line `Requirement-sources:`, or `none — <reason>`; `--task --statement`, `approve.mjs` and `done.mjs` refuse a version whose line is missing, names an ID that is no source of the register, or names a source not yet processed (`derived.sources-refusal`). A project that adopts the register while tasks are in flight sets `sources.from`, the time from which a version first reviewed needs the line. The rules of the outcomes, of a processed source and of the refusals are forms the tool evaluates on the facts it reads (D-306, D-309); the [example's register](../../example/sources.md) has a source with all six outcomes and its mark.

<!-- ont: rule.question-as-tentative@7c4575, action.answer-tentative@82178a, rule.run-settles-question@804ee6 -->
## Questions and tentative entries

A question that has options and a recommendation does not wait in Open questions. It is written at once as a tentative entry: the recommendation is its decision, the other options are its rejected alternatives with their reasons, and the reasons for the recommendation are its why. The analysis then lives in the log rather than in a chat, where whoever works on the product sees the recommended course and that the owner has not answered yet. The entry gives no permission to act on the recommendation: a task or the owner does. Open questions keep only questions nobody can recommend an answer to yet.

Not every question needs the owner. One that a run can answer, such as whether a screen stays fast with a thousand rows, whether a layout fits a phone, or whether a service accepts a call, is answered by a throwaway prototype first (`rule.run-settles-question`). The result, with the branch or the numbers it came from, is the evidence on the entry: a question of fact is then closed, and a choice still waits for the owner, now with what the run showed. What goes to the owner is what no run settles: the meaning of the product, a preference, a price. An agent that asks a question a prototype could answer spends the owner's time on its own work.

The owner answers the entry in one of three ways. Taking the recommendation, the owner accepts the entry as it stands. Picking another option, the entry is rewritten to it and accepted, since a tentative entry may change without a new entry. Dropping the question, the entry is removed, and History says so. An accepted entry names the answer on its `Source:` line, and History records when it was accepted. Until the owner answers, the check lists the entry on every run, as information:

```text
info · tentative entries, waiting for the owner's answer (1):
  D-05 · A reserved item waits three days
```

An answer someone else gives for the owner does not accept the entry: among the sources it ranks last, and the entry stays tentative until the owner confirms it.

<!-- ont: rule.deferral-returns@cbbdd0 -->
## Deferrals

What is put off is put off by an entry that says when to take it up again, on a line of its own:

```markdown
### D-09 · Reminders by text message wait until members need them

- Date: 2026-10-24 · Status: accepted
- Source: call of 2026-10-24 with the head librarian, 00:41
- Decision: due reminders go by e-mail only; reminders by text message are deferred.
- Return when: one member in ten has no e-mail address on file.
- Why: …
```

The thing put off may be a target concept, a mechanism or anything left out of scope. The condition says what has to change, which a date alone does not. The entry is a deferral, and it stays in force until a later entry supersedes it: one that builds the thing, drops it or defers it again with another condition. While it is accepted and in force, the check lists it with its condition, as information, so that a goal put off is not forgotten; a tentative deferral waits with the other tentative entries:

```text
info · deferrals in force, each with the condition for taking it up again (1):
  D-09: one member in ten has no e-mail address on file.
```

Work left for another slice is not deferred: the gap keeps it. The tool cannot tell whether a condition holds; people see the list and judge. A log in another language sets the pattern of the line in `decisions.returnWhen`.

<!-- ont: ent.decision@4607b2 -->
## How it fails in practice

- **Decisions recorded as outcomes without the fight.** "We use suspension" without "fines kept people away" is useless the day someone proposes fines again.
- **The log becomes a changelog.** Not every edit is a decision. A decision is a choice between alternatives that someone could reasonably make differently.
- **Superseded entries silently edited to match the new state.** That destroys the one thing the log is for.
- **Numbers inside a long entry.** An entry that fixes the structure of an offer and lists every price and rate has to be superseded whole whenever one of them is tuned, and until then it quotes numbers that no longer hold. Give each topic of values a short entry of its own, and let a check hold what they produce.

<!-- ont: -->
## In the example

[`example/decisions.md`](../../example/decisions.md): five accepted decisions, one tentative, one open question. This repository's own log, [decisions.md](../../decisions.md), names sources from D-47 on and defers a mechanism in D-51.
