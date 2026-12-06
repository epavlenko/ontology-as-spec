# #31 Findings filed: a test copy whose removal keeps failing stays without a sign

Full round 2 of the review of the result of task enforcement-test-copies left one rare finding, filed here for later: a file system that keeps refusing the removal of a test's temporary directory, which the fixtures of this repository do not meet on their successful path.

The reviewer's reproduction: a two-case file on `tools/ont-check/test/temps.mjs` made a directory with a child that is not writable (the condition of the last case of `tools/ont-check/test/test-copies.test.mjs`). Both cases passed and the run exited 0, while the copy was still there in the next case and after the process ended. `drop` in `temps.mjs` catches every error of a removal, tries again for about two seconds, then puts the directory in `lingering`, and the `after()` of the file tries it once more and ignores the result, so a removal that never succeeds leaves no trace in the run. Expected: the retries of a removal that git still writes in stay, but a directory still there after them fails the run, or at least prints its path, and a test shows that branch. Until it is fixed, a run that leaves directories behind is seen only by listing the temporary directory after it; `TMPDIR` set to a directory of the run's own makes that one listing.

## Slice

IDs: `derived.report-proven`.

## Out of scope

Nothing.

## Depends on

Task enforcement-test-copies.

## Pre-authorized

Nothing.
