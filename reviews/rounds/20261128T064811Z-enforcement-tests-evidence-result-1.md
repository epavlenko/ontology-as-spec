Seal: v1 b8fc0d80960ec1e1a10e2ce0a0ce720bddff9cce86f98a4d450333758292f7ba
Task: enforcement-tests-evidence
Step: result-review
Narrow: false
Number: 1
Time: 2026-11-28T06:48:11Z
Commits: 5a4990558ffbdef50a3bd8d9a9527e6b82530079
Done: 20261128T062315Z-enforcement-tests-evidence-done.md
By: gpt-6.2-sol, OpenAI
Statement-hash: 384a7a048913bc6169345f85389317afa7df6cc75e5aa42fcf2668d1dab1af6e
Brief-time: 2026-11-28T06:26:16Z
Tokens-new: 235454
Tokens-cached: 13400320
Tokens-out: 31344
Spend-record: 20261128T064811Z-enforcement-tests-evidence-spend-snapshot.md
Findings:
- JUnit omits test file paths · important · change · fixable
- Fix tests bypass the report gate · important · change · fixable
- Workflow drops required diagnostics · important · change · fixable
- Probe writer counts test names as refusals · important · change · fixable
- Judged writer accepts incomplete evidence · important · change · fixable
- Run debt reads unmerged records · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable
- Local judged records break test fixtures · important · change · fixable
Acceptance:
- JUnit omits test file paths · important · change · fixable
- Fix tests bypass the report gate · important · change · fixable
- Workflow drops required diagnostics · important · change · fixable
- Probe writer counts test names as refusals · important · change · fixable
- Judged writer accepts incomplete evidence · important · change · fixable
- Run debt reads unmerged records · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable
- Local judged records break test fixtures · important · change · fixable

## Notes

- JUnit omits test file paths: usual path, the step it breaks: run the required check after passing tests
- Fix tests bypass the report gate: usual path, the step it breaks: record done after fixing a finding
- Workflow drops required diagnostics: usual path, the step it breaks: run CI on an example or template edit that breaks test evidence
- Probe writer counts test names as refusals: usual path, the step it breaks: record the negative report or mutation proof after merge
- Judged writer accepts incomplete evidence: usual path, the step it breaks: write sealed records after running the judged suite
- Run debt reads unmerged records: usual path, the step it breaks: inspect run debt before releasing from main
- Audit fixtures miss required edits: usual path, the step it breaks: validate an ordinary diff against the audit table
- Local judged records break test fixtures: usual path, the step it breaks: run `npm test` from the checkout that holds the judged evidence
