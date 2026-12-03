Seal: v1 4ff7baba2b1af12daf94ef48e8ade6699dc12ab01437f57edf2ae959e3307a0a
Task: enforcement-decision-guard
Step: statement-review
Narrow: false
Number: 3
Time: 2026-12-03T11:03:07Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: ab2414b65440a57c89926295c37c124e8a371e5cc2f8a47de7f2301bbab951be
Gate-paths: tools/ont-check/guard-decisions.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/review.mjs, tools/ont-check/lib.mjs, tools/ont-check/pin.mjs, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/test/guard-decisions.test.mjs, tools/ont-check/test/decision-forms.test.mjs, tools/ont-check/test/decision-gates.test.mjs, tools/ont-check/test/review.test.mjs, ont.config.json, example/ont.config.json, templates/ont.config.json
Brief-time: 2026-12-03T10:09:59Z
Tokens-new: 106276
Tokens-cached: 12640870
Tokens-out: 36732
Spend-record: 20261203T110307Z-enforcement-decision-guard-spend-snapshot.md
Cause: a2759a9696c78b8971e154010a6678cbcac4f1903330cc20d6db82a36d9053d9
Round-checks: check.review-round.filed-right, check.review-round.whole-class, check.review-round.redesign-after-stagnation
Findings:
- Readiness gate proof deferred to a later task · important · change · fixable
- PR probe can leave no recordable refusal · important · change · fixable

## Notes

- Readiness gate proof deferred to a later task: usual path, the step it breaks: record the refusal and the first ordinary `--next` pass after merge
- PR probe can leave no recordable refusal: usual path, the step it breaks: record the two required PR refusals after merge
