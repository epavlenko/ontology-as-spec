Seal: v1 b8ce0bd584697676c70c386351bf76baf7445b644e6f21da5ba5ca0e6c8812d7
Task: enforcement-tests-evidence
Step: result-review
Narrow: false
Number: 2
Time: 2026-11-28T09:53:36Z
Commits: 3eaf30761261e3e3e4842c5ecbc029a6858cd6d8
Done: 20261128T092452Z-enforcement-tests-evidence-done.md
By: gpt-6.2-sol (OpenAI, Codex)
Statement-hash: 384a7a048913bc6169345f85389317afa7df6cc75e5aa42fcf2668d1dab1af6e
Brief-time: 2026-11-28T09:27:37Z
Tokens-new: 235302
Tokens-cached: 16481536
Tokens-out: 31615
Spend-record: 20261128T095336Z-enforcement-tests-evidence-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Fix tests bypass the report gate · important · change · fixable
- JUnit omits test file paths · important · change · fixable
- Judged writer accepts incomplete evidence · important · change · fixable
- Run debt reads unmerged records · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable
- Malformed catalogue rows still skipped · important · change · fixable
Acceptance:
- Fix tests bypass the report gate · important · change · fixable
- JUnit omits test file paths · important · change · fixable
- Judged writer accepts incomplete evidence · important · change · fixable
- Run debt reads unmerged records · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable
- Malformed catalogue rows still skipped · important · change · fixable

## Notes

- Fix tests bypass the report gate: usual path, the step it breaks: run `npm test` after recording the tests that hold the fixes
- JUnit omits test file paths: usual path, the step it breaks: verify a suite after skipping or moving a test whose title also appears in another suite
- Judged writer accepts incomplete evidence: usual path, the step it breaks: write sealed records after editing and running a judged test
- Run debt reads unmerged records: usual path, the step it breaks: inspect run debt in the full root check after fetching a newer main
- Audit fixtures miss required edits: usual path, the step it breaks: validate the audit table against an ordinary diff
- Malformed catalogue rows still skipped: usual path, the step it breaks: edit a catalogue row and run the required full check
