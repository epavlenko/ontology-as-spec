Seal: v1 92e1b2e9825a8c2f929ff1bdba9e233300e5efcea092b19fbbddd3d2e1e24f11
Record: fixes
Task: enforcement-tests-evidence
Round: 20261201T000638Z-enforcement-tests-evidence-result-narrow-5.md
Time: 2026-12-01T00:43:10Z
Issue: 8837ba374b0504d40480e6b54a5fd9530fd02c25
Tests:
- Audit sweep regression misses incorrect bounds · tools/ont-check/test/tests-evidence.test.mjs · the bound of the audit sweep hands a place over with no gap while a job waits
- Decision regression ignores forward supersession · tools/ont-check/test/tests-evidence.test.mjs · the decision in force states the evidence of a child of a failed parent as the ontology does
Issue-findings:
- Audit sweep regression misses incorrect bounds
- Decision regression ignores forward supersession
