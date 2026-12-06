Seal: v1 455e3d47cd21361e67181213e34f49adda26f3dc3f16f7184273656cf19b00e6
Task: enforcement-prose
Step: statement-review
Narrow: false
Number: 8
Time: 2026-12-02T06:51:33Z
Commits: 1680d2244363100d456f896e614d5ee386680081
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 1cb20dc27db17ac5db6d95b5e6469fa12254a62f0c34fd143104e82d2c7d28da
Gate-paths: ont.config.json, templates/agents-section.md, templates/README.md, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/test/prose-rows.json, tools/ont-check/test/prose-rows.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/docs-anchors.test.mjs
Brief-time: 2026-12-02T06:39:13Z
Tokens-new: 126013
Tokens-cached: 5283271
Tokens-out: 17649
Spend-record: 20261202T065133Z-enforcement-prose-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Selector requirements survive in the prose port · important · change · fixable
- Selector evidence has two closing tasks · important · change · fixable

## Notes

- Selector requirements survive in the prose port: usual path, the step it breaks: prepare and review the parent PR before row 10a starts
- Selector evidence has two closing tasks: usual path, the step it breaks: prepare the missing-gates PR after the parent prose PR merges
