# #23 Findings left by the last result round of enforcement-tests-evidence-rest

The last round of the review of the result of task enforcement-tests-evidence-rest (round 4) left two findings. The owner chose to merge the task as it is and to file them here for later.

## Split decisions supersede before the whole replacement takes effect

The test-evidence decision supersedes the earlier combined decision and removes its rule for which diagnostics of a narrowed audit run are a broken baseline. It refers readers to the audit-verdict decision, which can still be tentative. Accepting the test-evidence decision on its own leaves no rule in force for judging a narrowed audit run. Fix: keep the earlier verdict rule in force until its replacement is accepted, with a test that accepts the entries one at a time.

## Case discovery interprets a file path as a Node option

The run of a file of `systemTests` for its cases passes a relative path straight to Node, so a configured system test whose file name starts with a hyphen is read as an option and gives no cases. Fix: pass the file as a positional argument after `--`, keeping the working directory of the check.

## Slice

IDs: `rule.one-choice`, `field.test-suite.proof-by-checks`.

## Depends on

Task enforcement-tests-evidence-rest.
