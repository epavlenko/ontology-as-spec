Seal: v1 5feaa8ab92ab389f6abd6610a2539afe18d7aec81a2575b518697cb0bafad94f
Record: fixes
Task: enforcement-tests-evidence
Round: 20261129T144031Z-enforcement-tests-evidence-result-11.md
Time: 2026-11-29T18:14:29Z
Tests:
- Report credits suites without passing tests · tools/ont-check/test/tests-evidence.test.mjs · a judged check whose judged test is a tagged suite with no test, the judge answering PASS in its callback, gets no record
- Report credits suites without passing tests · tools/ont-check/test/tests-evidence.test.mjs · no module of the tool but lib.mjs parses a TAP report or counts its tests itself
- Custom tests can prove failed traces · tools/ont-check/test/tests-evidence.test.mjs · a failed trace with a passing test of the project's own function under the same tag in the same file of systemTests is TEST_UNPROVEN
- Audit fixtures miss required edits · tools/ont-check/test/tests-evidence.test.mjs · the edit that takes the sole tag of check.ontology-tree.structure off its test is refused by the report gate of the approach's own suite
- Audit fixtures miss required edits · tools/ont-check/test/tests-evidence.test.mjs · the gates that refuse its edit are those it declares
