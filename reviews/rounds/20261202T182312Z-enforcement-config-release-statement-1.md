Seal: v1 0bf880b906e5703cb879fcb8de20288acc2ec329d251788c5fb1f18584a352e4
Task: enforcement-config-release
Step: statement-review
Narrow: false
Number: 1
Time: 2026-12-02T18:23:12Z
Commits: df4de88fea4fcae48f1b2a81fb3865cf6e0413e0
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 9a9ae59f340c31b237ec45071651f53bba189634c020b357b8966ee1231ed691
Gate-paths: .github/merge-gate.json, .github/workflows/ont-gate-guard.yml, .github/workflows/ont-rules-drift.yml, .github/workflows/ont-release.yml, ont.config.json, example/ont.config.json, templates/ont.config.json, templates/README.md, package.json, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/release.mjs, tools/ont-check/releases.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/merge-gate.mjs, tools/ont-check/approve.mjs, tools/ont-check/tasks.mjs, tools/ont-check/gate-record.mjs, tools/ont-check/review.mjs, tools/ont-check/judge.mjs, tools/ont-check/manual-runs.mjs, tools/ont-check/briefs.mjs, tools/ont-check/round.mjs, tools/ont-check/review-rounds.mjs, tools/ont-check/test/config-release.test.mjs, tools/ont-check/test/config-narrowing.test.mjs, tools/ont-check/test/releases.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/task-state.test.mjs, tools/ont-check/test/verdicts-gate.test.mjs, tools/ont-check/test/options-documented.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/oracle.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/review-run.test.mjs, tools/ont-check/test/tree-refresh.test.mjs
Brief-time: 2026-12-02T18:10:37Z
Tokens-new: 127612
Tokens-cached: 1805056
Tokens-out: 7226
Spend-record: 20261202T182312Z-enforcement-config-release-spend-snapshot.md
Findings:
- Release refusal probes lack eligible candidates · important · change · fixable
- Screenshot acceptance leaves the pre-merge judged run uncovered · important · change · fixable
- Release acceptance omits the pre-release audit · important · change · fixable
- Task-wide diagnostics can credit the wrong refusal · important · change · fixable
- Goal acceptance undercounts the assigned rows · important · before · fixable

## Notes

- Release refusal probes lack eligible candidates: usual path, the step it breaks: record release-gate refusals after merge
- Screenshot acceptance leaves the pre-merge judged run uncovered: usual path, the step it breaks: run judged checks before merging a change to a judged view
- Release acceptance omits the pre-release audit: usual path, the step it breaks: prepare or publish a protocol release
- Task-wide diagnostics can credit the wrong refusal: usual path, the step it breaks: record proof for each release gate
- Goal acceptance undercounts the assigned rows: usual path, the step it breaks: accept the task's audit gate records
