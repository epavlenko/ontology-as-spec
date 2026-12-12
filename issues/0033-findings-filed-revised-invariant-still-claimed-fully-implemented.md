# #33 Findings filed: Revised invariant still claimed fully implemented

Round 1 of the review of the result of task adoption-gates-meaning left one finding, filed here for later: the owning thread marked it a rare story, since the wrong status lives only between the merge of task adoption-gates-meaning and the merge of task adoption-gates-check of the same goal, which implements the revised rule and so makes the row true.

The finding: the implementation row of `inv.ci-workflow-present` in `ontology.md` keeps an empty note after the row's definition was revised to refuse a project with records of rounds or tasks and no CI workflow or merge gate, while `tools/ont-check/ont-check.mjs` still prints the information line for it. Expected: the row is true when task adoption-gates-check merges, its code computing the facts of `ent.adoption-state` and evaluating the form of `derived.adoption-problem`; until then a reader of the implementation table takes the revised invariant as partial.

## Slice

IDs: `inv.ci-workflow-present`, `derived.adoption-problem`.

## Out of scope

Nothing.

## Depends on

Task adoption-gates-meaning.

## Pre-authorized

Nothing.
