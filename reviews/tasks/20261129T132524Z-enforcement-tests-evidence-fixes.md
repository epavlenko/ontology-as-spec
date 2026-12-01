Seal: v1 0f2ded0fc2b067278e99f19481185b95227bb15ee8128ff5e8369215bf3fb826
Record: fixes
Task: enforcement-tests-evidence
Round: 20261129T114628Z-enforcement-tests-evidence-result-10.md
Time: 2026-11-29T13:25:24Z
Tests:
- Report credits suites without passing tests · tools/ont-check/test/tests-evidence.test.mjs · a tagged suite with no test, or whose only test is skipped, proves nothing at the report gate
- Report credits suites without passing tests · tools/ont-check/test/tests-evidence.test.mjs · done.mjs refuses the test of a fix named by a suite with no test or whose only test is skipped
- Audit fixtures miss required edits · tools/ont-check/test/tests-evidence.test.mjs · a fixture that declares fewer gates than refuse its edit is refused
- Audit fixtures miss required edits · tools/ont-check/test/tests-evidence.test.mjs · the gates that refuse its edit are those it declares
