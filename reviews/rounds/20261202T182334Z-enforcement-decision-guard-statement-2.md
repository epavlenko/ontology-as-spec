Seal: v1 7c9acb38576f856d61c8d167009e4ff9dee792be56be68b0d3c67b7d8e53fabd
Task: enforcement-decision-guard
Step: statement-review
Narrow: false
Number: 2
Time: 2026-12-02T18:23:34Z
Commits: df4de88fea4fcae48f1b2a81fb3865cf6e0413e0
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 39f250539cfb20c424c871abbdb5ecd8d792221d5b3ca31a54f7df1db695317b
Gate-paths: tools/ont-check/guard-decisions.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/review.mjs, tools/ont-check/lib.mjs, tools/ont-check/pin.mjs, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/test/guard-decisions.test.mjs, tools/ont-check/test/decision-forms.test.mjs, tools/ont-check/test/decision-gates.test.mjs, tools/ont-check/test/review.test.mjs, ont.config.json, example/ont.config.json, templates/ont.config.json
Brief-time: 2026-12-02T18:11:02Z
Tokens-new: 93893
Tokens-cached: 819712
Tokens-out: 6020
Spend-record: 20261202T182334Z-enforcement-decision-guard-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Decision-log gate misses the readiness step · important · change · fixable
- Meaning-change positive test omits the decision · important · change · fixable
- Brief issued before prerequisite merge · important · change · fixable

## Notes

- Decision-log gate misses the readiness step: usual path, the step it breaks: take the next slice from `--next`
- Meaning-change positive test omits the decision: usual path, the step it breaks: review and merge a choice recorded in the journal
- Brief issued before prerequisite merge: usual path, the step it breaks: issue the task brief from registered main
