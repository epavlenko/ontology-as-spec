Seal: v1 82161fa2550e328c8f6a8cfb3cc71023ee0131d6d841f92ea28c0b23ee366a5c
Task: enforcement-config-release
Step: statement-review
Narrow: false
Number: 2
Time: 2026-12-03T11:01:51Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 947e1ac8026f5fd06e1afe0b84416ca13036d0c454d0459dc3b228677192321d
Gate-paths: .github/merge-gate.json, .github/workflows/ont-gate-guard.yml, .github/workflows/ont-rules-drift.yml, .github/workflows/ont-release.yml, ont.config.json, example/ont.config.json, templates/ont.config.json, templates/README.md, package.json, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/release.mjs, tools/ont-check/releases.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/merge-gate.mjs, tools/ont-check/approve.mjs, tools/ont-check/tasks.mjs, tools/ont-check/gate-record.mjs, tools/ont-check/review.mjs, tools/ont-check/judge.mjs, tools/ont-check/manual-runs.mjs, tools/ont-check/briefs.mjs, tools/ont-check/round.mjs, tools/ont-check/review-rounds.mjs, tools/ont-check/test/config-release.test.mjs, tools/ont-check/test/config-narrowing.test.mjs, tools/ont-check/test/releases.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/task-state.test.mjs, tools/ont-check/test/verdicts-gate.test.mjs, tools/ont-check/test/options-documented.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/oracle.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/review-run.test.mjs, tools/ont-check/test/tree-refresh.test.mjs
Brief-time: 2026-12-03T10:09:16Z
Tokens-new: 100105
Tokens-cached: 11585678
Tokens-out: 33813
Spend-record: 20261203T110151Z-enforcement-config-release-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Release refusal probes lack eligible candidates · important · change · fixable
- Release screenshot proof is deferred · important · change · fixable
- Pre-release audit has conflicting applicability · important · change · fixable

## Notes

- Release refusal probes lack eligible candidates: usual path, the step it breaks: prepare the post-merge blind-walk and missing-judged probes
- Release screenshot proof is deferred: usual path, the step it breaks: record post-merge proof of the release screenshot gate
- Pre-release audit has conflicting applicability: usual path, the step it breaks: verify a product release against its configured checks
