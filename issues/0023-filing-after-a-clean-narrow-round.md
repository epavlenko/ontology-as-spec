# #23 A rare finding of a narrow round cannot be filed without another round

The step of the review of a task's result ends after the one narrow round that follows the confirmed condition (`derived.step-end`, `rule.ready-after-clean-round`): a clean narrow round ends it at once, and a narrow round with findings ends it when the fixes it asks for are held by tests and a record of done names them (`rule.fixes-held-by-tests`). A rare finding of that round, which the executor files as a stated limitation or for later (`rule.findings-filed`), changes a file outside `reviews/`, `docs/limitations.md` or a ticket of `issues/`. That change is work after the end of the step, so its record of done is a new result, and the next action is one more narrow round, which can find another rare case and ask for one more:

- task enforcement-tests-evidence went through narrow rounds 2 to 5 this way, each filing the rare findings of the one before;
- a narrow round whose findings are all rare is no clean round, though nothing of it goes into the work.

A filing could be read as part of the round that found it, so that a narrow round whose findings are all filed ends the step as a clean round does, and the record of done after it carries the filings without a new result.

## Slice

IDs: `rule.findings-filed`, `rule.ready-after-clean-round`, `rule.fixes-held-by-tests`, `derived.step-end`.

Checks: `check.review-round.filed-right`, `check.review-round.ready-after-clean`, `check.review-round.fixes-after-narrow`, `check.review-round.step-end-one`.

## Depends on

Task enforcement-tests-evidence.
