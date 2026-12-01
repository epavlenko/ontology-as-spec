Seal: v1 b8923f986736d5e92dc9d04bec8588205fd6f4cde0779c59dc17e8e679c2ebb0
Record: fixes
Task: enforcement-tests-evidence
Round: 20261128T182841Z-enforcement-tests-evidence-result-4.md
Time: 2026-11-28T19:52:12Z
Tests:
- Fix tests bypass the report gate · tools/ont-check/test/tests-evidence.test.mjs · a part held by a skipped top-level test and by a passing subtest under a parent of another name is passed alike by done.mjs and by the report gate
- Report lookup loses suite identity · tools/ont-check/test/tests-evidence.test.mjs · two suites that run the same test file, the tagged test skipped in the end-to-end suite's report and passing in the other's
- Missing template report file lacks its diagnostic · tools/ont-check/test/tests-evidence.test.mjs · the suite's directory with no report of its file
- Judged writer accepts incomplete evidence · tools/ont-check/test/tests-evidence.test.mjs · a judged run whose command ended with 1, every judged check passing and an untagged helper test skipped, writes no record
- Audit fixtures miss required edits · tools/ont-check/test/tests-evidence.test.mjs · a mark of a step that is an edit of a diff is refused
