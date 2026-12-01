Seal: v1 4c393ec39afc22bb11b4d1cc2a13dba8c4b90fc6fb886ed51903d54932f9fb55
Record: fixes
Task: enforcement-tests-evidence
Round: 20261128T211618Z-enforcement-tests-evidence-result-5.md
Time: 2026-11-28T22:44:13Z
Tests:
- Fix tests bypass the report gate · tools/ont-check/test/tests-evidence.test.mjs · a part only the name of a file with no test holds is not found by done.mjs nor by the report gate
- Fix tests bypass the report gate · tools/ont-check/test/tests-evidence.test.mjs · the same report through the report gate and through done.mjs gives the same state for every part of the matrix of round 3
- Template end-to-end test can omit the check tag · tools/ont-check/test/tests-evidence.test.mjs · an implemented view whose passing end-to-end test is tagged only with the view is TEST_UNPROVEN
- Audit fixtures miss required edits · tools/ont-check/test/tests-evidence.test.mjs · a mark of a step that is an edit of a diff is refused
- Audit fixtures miss required edits · tools/ont-check/test/tests-evidence.test.mjs · each fixture of the table is held by its command with its diagnostic
