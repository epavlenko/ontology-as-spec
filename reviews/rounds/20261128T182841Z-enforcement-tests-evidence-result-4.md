Seal: v1 1c5db5f5bed840b13480eb12f04851d76e810eb93ed90e41bdb4372891acfbb9
Task: enforcement-tests-evidence
Step: result-review
Narrow: false
Number: 4
Time: 2026-11-28T18:28:41Z
Commits: 60112815b1511efc6addde881c42b547a0aed10f
Done: 20261128T174728Z-enforcement-tests-evidence-done.md
By: gpt-6.2-sol (OpenAI, Codex)
Statement-hash: e78af958720285d37b1ffe9af840b8a37d457cc6c6643344355896b9860bdfbf
Brief-time: 2026-11-28T17:51:25Z
Tokens-new: 266099
Tokens-cached: 16441600
Tokens-out: 45472
Spend-record: 20261128T182841Z-enforcement-tests-evidence-spend-snapshot.md
Findings:
- Fix tests bypass the report gate · important · change · fixable
- Report lookup loses suite identity · important · change · fixable
- Missing template report file lacks its diagnostic · important · change · fixable
- Judged writer accepts incomplete evidence · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable
- Implementation row names JUnit · nit · change · fixable
Acceptance:
- Fix tests bypass the report gate · important · change · fixable
- Report lookup loses suite identity · important · change · fixable
- Missing template report file lacks its diagnostic · important · change · fixable
- Judged writer accepts incomplete evidence · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable
- Implementation row names JUnit · nit · change · fixable

## Notes

- Fix tests bypass the report gate: usual path, the step it breaks: record done after a narrow-round fix whose record names a part of a test name that several tests of its file hold
- Report lookup loses suite identity: usual path, the step it breaks: check the reports when two suites of a configuration run the same test file
- Missing template report file lacks its diagnostic: usual path, the step it breaks: run the templates' CI on an implemented action when the test step wrote no TAP file into the report directory
- Judged writer accepts incomplete evidence: usual path, the step it breaks: record a judged run after npm run --silent test:judged exited non-zero because an untagged helper test was skipped
- Audit fixtures miss required edits: usual path, the step it breaks: run the audit table test after a row defers an ordinary diff edit, such as an ontology edit without its mockup, to another task with no fixture
- Implementation row names JUnit: usual path, the step it breaks: configure a project's test output from the implementation table of ontology.md
