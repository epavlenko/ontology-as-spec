Seal: v1 04cfc1e7151518220e2dbfaec4598bb12e7688a3d634a893e453494dcf75ebe4
Task: enforcement-tests-evidence
Step: result-review
Narrow: false
Number: 5
Time: 2026-11-28T21:16:18Z
Commits: 6ee844d2bb1d93404dcb003ed6580b2e458d7d67
Done: 20261128T203552Z-enforcement-tests-evidence-done.md
By: gpt-6.2-sol (OpenAI, Codex)
Statement-hash: 89eb6e9508bad92ceefadf4da3177577144eaaa504a7c60cecec7affc9ae0e52
Brief-time: 2026-11-28T20:38:38Z
Tokens-new: 250099
Tokens-cached: 16858240
Tokens-out: 45573
Spend-record: 20261128T211618Z-enforcement-tests-evidence-spend-snapshot.md
Findings:
- Fix tests bypass the report gate · important · change · fixable
- Template end-to-end test can omit the check tag · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable
- Decision log partially supersedes the report design · nit · change · fixable
- Report guidance discards passing children · nit · change · fixable
Acceptance:
- Decision log partially supersedes the report design · nit · change · fixable
- Fix tests bypass the report gate · important · change · fixable
- Template end-to-end test can omit the check tag · important · change · fixable
- Audit fixtures miss required edits · important · change · fixable

## Notes

- Fix tests bypass the report gate: usual path, the step it breaks: record done after moving the fix test out of a file whose name holds the part the record of fixes gives
- Template end-to-end test can omit the check tag: usual path, the step it breaks: implement the first view in a project copied from the templates and pass its end-to-end test tagged only with the view
- Audit fixtures miss required edits: usual path, the step it breaks: run the audit suite after a row whose gap is a configuration edit, such as removing a required class, is marked as a wait with no fixture
- Decision log partially supersedes the report design: usual path, the step it breaks: consult the decision log before changing the runner of the tests of fixes
- Report guidance discards passing children: usual path, the step it breaks: read the diagnostic TEST_UNPROVEN after a parent test fails
