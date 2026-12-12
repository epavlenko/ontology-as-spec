Seal: v1 eabcd20dfbbda638ef39810427da1995e4e54abbbb62267600837b4fd891f818
Task: adoption-gates-hooks
Step: result-review
Narrow: true
Number: 1
Time: 2026-12-12T14:36:01Z
Commits: 96efb7ee0c5f2f8af1934a77dcfde51856ed5d09
Done: 20261212T141425Z-adoption-gates-hooks-done.md
By: gpt-6.1-sol (Codex)
Statement-hash: 34136dff68a6eb844248d9cf51486f92623c4f150777df46a3f351c03387fd95
Brief-time: 2026-12-12T14:19:45Z
Tokens-new: 91765
Tokens-cached: 2137600
Tokens-out: 8045
Spend-record: 20261212T143601Z-adoption-gates-hooks-spend-snapshot.md
Condition: holds
Round-checks: check.review-round.filed-right, check.review-round.whole-class, check.agent-rules.findings-that-matter
Acceptance: clean

## Notes

- Written by round.mjs record from the reviewer's reply and the executor's triage.
- evidence of acceptance: commit 96efb7ee0c5f2f8af1934a77dcfde51856ed5d09
- evidence of acceptance: ran `node tools/ont-check/ont-check.mjs --config ont.config.json --review main` · ONT_OK; listed 47 review checks and two run checks.
- evidence of acceptance: ran `node --test tools/ont-check/test/adopt.test.mjs` with the requested temporary directory · nine passed.
- evidence of acceptance: ran the two new regression cases against pre-fix code in an isolated temporary clone · both failed at the original defects.
- evidence of acceptance: ran shell round-trip assertions for both hook variables · spaces, single quotes, substitutions, separators and glob characters preserved.
- evidence of acceptance: read templates/.githooks/pre-commit:17
- evidence of acceptance: read tools/ont-check/adopt.mjs:52
- evidence of acceptance: read tools/ont-check/adopt.mjs:114
- evidence of acceptance: read tools/ont-check/test/adopt.test.mjs:224
- evidence of acceptance: read tools/ont-check/test/adopt.test.mjs:247
- evidence of acceptance: read reviews/tasks/20261212T141425Z-adoption-gates-hooks-done.md:4
