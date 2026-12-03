Seal: v1 912a83ff4c7cc1760c8d556aa9a06e69bc46aed5af600f310020e05c8ba53c94
Task: enforcement-prose
Step: statement-review
Narrow: false
Number: 4
Time: 2026-12-02T03:47:02Z
Commits: 0be23427a97c9089336272b7a9b07688ec1edc46
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: d661119fa959da6b9b86e4c5ab78b6ed8af88b5f945d63b9a235d26ea6c17ce5
Gate-paths: templates/agents-section.md, templates/README.md, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/review.mjs, tools/ont-check/test/prose-rows.json, tools/ont-check/test/prose-rows.test.mjs, tools/ont-check/test/review.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/docs-anchors.test.mjs
Brief-time: 2026-12-02T03:27:24Z
Tokens-new: 75518
Tokens-cached: 953600
Tokens-out: 6220
Spend-record: 20261202T034702Z-enforcement-prose-spend-snapshot.md
Cause: f0737ba9b5aefc4f72b768166d6f7194b38ab2ef0ae9649ce17314db828c0a90
Round-checks: check.review-round.filed-right, check.review-round.whole-class, check.review-round.redesign-after-stagnation
Findings:
- Review selector loses mechanism triggers · important · change · fixable
- Review selector can miss deleted obligations · important · change · fixable

## Notes

- Review selector loses mechanism triggers: usual path, the step it breaks: run --review on a PR that adds a generator
- Review selector can miss deleted obligations: usual path, the step it breaks: run --review after a PR deletes a surviving obligation
