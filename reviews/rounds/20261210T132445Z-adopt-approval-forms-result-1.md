Seal: v1 1c217eca9439ffbf4509dbe177da89d4320ab4ce05586099175729a6f8726438
Task: adopt-approval-forms
Step: result-review
Narrow: false
Number: 1
Time: 2026-12-10T13:24:45Z
Commits: eebb6fd8c6dac8567422d359fdf02f4c845e6585
Done: 20261210T125931Z-adopt-approval-forms-done.md
By: Claude Opus 5.5 (Anthropic)
Statement-hash: e06becf744ce7a1b912d5fe8cfd8cbbb114ada8444a988b9ab68df596a1159f4
Brief-time: 2026-12-10T13:04:59Z
Tokens-new: 165883
Tokens-cached: 5007957
Tokens-out: 25991
Spend-record: 20261210T132445Z-adopt-approval-forms-spend-snapshot.md
Condition: holds
Acceptance: clean

## Notes

- Written by round.mjs record from the reviewer's reply and the executor's triage.
- evidence of acceptance: commit eebb6fd8c6dac8567422d359fdf02f4c845e6585
- evidence of acceptance: read tools/ont-check/tasks.mjs:941
- evidence of acceptance: ran node tools/ont-check/ont-check.mjs --config ont.config.json · ONT_OK on eebb6fd8c6dac8567422d359fdf02f4c845e6585
- evidence of acceptance: ran node --test tools/ont-check/test/tasks.test.mjs tools/ont-check/test/oracle.test.mjs · 76 of 76 pass on eebb6fd8c6dac8567422d359fdf02f4c845e6585
- evidence of acceptance: ran the executor's comparison script with origin/main 1b127853 (git archive) as control and eebb6fd8 as candidate · 44 tasks, 2299 deepStrictEqual comparisons of approvalEvents, approvalInForce, taskView, roundApproves, fullBefore, holdingFindings, 0 differences
- evidence of acceptance: run CI ont-check shards 1 to 4 and audit pass · pass on 1a6f92c44c6aa79213cac76c2552c855339d55e3, which differs from eebb6fd8 only by two records under reviews/tasks
- evidence of acceptance: read tools/ont-check/tasks.mjs:941 (event order and seq match the removed sort; findings include acceptance findings as ofChange did)
- evidence of acceptance: read ontology.md:351 (full-before by time then highest number matches byTime; finding-holds and round-approves match ofChange, isClean and the narrow-round rule; window-last-approved, window-break and window-start reproduce the removed backward walk and inForce)
- evidence of acceptance: measured: approval and view calls over all recorded tasks take about 60 ms against 12 ms before, negligible beside the suite
- evidence of acceptance: prior observation from review (nit, before this change): ontology.md:1001 rule.oracle-not-the-product still says the oracle is never run as the product, while since D-300, and now D-305, the tool evaluates oracleScope forms with the oracle's evaluator; docs/parts/oracle.md:44 and ontology.md:405 explain the exception, so a careful reader is not misled. Looked across the class: docs/parts/oracle.md:10 has the same wording; no other place.
