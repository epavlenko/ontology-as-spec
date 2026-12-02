Seal: v1 ce0a95f161b557ca32fd37b8046d5e1a167c10e28ccf0652e78c6eee908a83b0
Task: enforcement-prose
Step: statement-review
Narrow: false
Number: 10
Time: 2026-12-02T08:20:53Z
Commits: e0d7c65162116e3971524b65785d18e30b4bdc23
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 74973d593eda198a6e60f3e6517638868be6a69c94739987259fe6b84640d875
Gate-paths: ont.config.json, templates/agents-section.md, templates/README.md, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/test/prose-rows.json, tools/ont-check/test/prose-rows.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/docs-anchors.test.mjs, tools/ont-check/test/review.test.mjs
Brief-time: 2026-12-02T08:11:32Z
Tokens-new: 106388
Tokens-cached: 3498385
Tokens-out: 8437
Spend-record: 20261202T082053Z-enforcement-prose-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Adopter regression lacks a gate-change item · important · change · fixable

## Notes

- Adopter regression lacks a gate-change item: usual path, the step it breaks: record the gate change for tools/ont-check/test/review.test.mjs before opening the PR
