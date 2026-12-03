# #24 Findings left by the last result round of enforcement-rules-spend

The last round of the review of the result of task enforcement-rules-spend (narrow round 1, after two full rounds) left three findings. The ceiling of the review of the result was spent; the owner chose to merge the task as it is and to file them here for later.

## Review ceiling bypassed by round selection

The branch of `derived.next-round` for a confirmed condition checks whether the outcomes are due and then names a narrow round whatever kind the owner's answer selects. After a result that starts again with a narrow round, the one full round the owner allows, when it confirms the condition and leaves findings, is followed by a second narrow round with no new answer; and the test of the table of the step expects a narrow round after the owner's answer where an untested finding calls for a full one. Fix: let the one count of the step choose the kind in that branch too, with the sequences of a reopened result followed by the one allowed round added to the table of the step.

## Spend tests omit the goal-log paths

The tests of the spend counted from the session logs assert the exact totals, and that the goal's total differs from its task's, but their assertions on the merge guard only exclude a refusal for a task not done. Both fixtures of a huge spend pass while the guard refuses them for other reasons (a gate path not approved, and for the standalone task no permission to publish), so a merge that succeeds with a high spend read from the logs is not tested. Fix: build fixtures that the guard passes and assert its exit 0 at every spend value.

## Stale workflow guidance

`docs/parts/agent-rules.md` still promises one more narrow round on a confirmed condition, without excepting a round that is already narrow or a spent ceiling, and `tools/ont-check/README.md` still says the tool reports what the budget allows and prints `REPORT`, which the same README later retires. Fix: say the three outcomes after the narrow round and drop the budget report.

## Slice

IDs: `rule.rounds-converge`, `derived.next-round`, `rule.spend-reported`.

## Depends on

Task enforcement-rules-spend.
