# #27 Findings filed: the records command discards screen errors

Round 2 of the review of the result of task enforcement-config-release left one rare finding, filed here for later.

`judge.mjs records`, the command of `test:judged-records`, reads the records of judged runs by `judgedRecordsProblems`, which returns only the `problems` of `judgedRecordsOf` and drops its `screens`. A record in the old format, sealed, fresh and passing but with no line `Screen:` for the view of its check, therefore passes `judge.mjs records`, which prints `JUDGED_RECORDS` and exits 0, while the evidence of a release refuses the same record with `RELEASE_SCREEN_MISSING`. The current writer never writes such a record, and the release consumers catch it, so this is no release bypass. Fix: have the records command report the screen errors of `judgedRecordsOf` too, or state on `inv.judged-runs-recorded` that it accepts a record without a screen and why.

## Slice

IDs: `inv.judged-runs-recorded`, `rule.screens-kept`.

## Depends on

Task enforcement-config-release.
