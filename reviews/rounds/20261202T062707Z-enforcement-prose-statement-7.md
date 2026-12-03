Seal: v1 f254caaa7e305078a6673521d7241f26ac2d3e453673a72b67ce52764eae3e2b
Task: enforcement-prose
Step: statement-review
Narrow: false
Number: 7
Time: 2026-12-02T06:27:07Z
Commits: 65f770cae6c114bc7180a178dae7122382618e0b
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 01828e774035dbd48e591516651e673e5a609c255b6896a2d9955dd5a902f95f
Gate-paths: ont.config.json, templates/agents-section.md, templates/README.md, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/test/prose-rows.json, tools/ont-check/test/prose-rows.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/docs-anchors.test.mjs
Brief-time: 2026-12-02T06:08:06Z
Tokens-new: 98759
Tokens-cached: 1736704
Tokens-out: 6854
Spend-record: 20261202T062707Z-enforcement-prose-spend-snapshot.md
Cause: a43856b1f6a63b5c50ce947acdfecbddb984db1e1071f4461c9d196bc72342c8
Round-checks: check.review-round.filed-right, check.review-round.whole-class, check.review-round.redesign-after-stagnation
Findings:
- Selector requirements survive in the prose port · important · change · fixable

## Notes

- Selector requirements survive in the prose port: usual path, the step it breaks: prepare the parent PR and run its acceptance tests before the selector task can start
