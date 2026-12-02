Seal: v1 a0923ce8e3057f8071218bceffdeb4d4c6ae7b55becf11cdb837d9d5d219c9a9
Task: enforcement-review-run-wording
Step: statement-review
Narrow: false
Number: 2
Time: 2026-12-02T18:22:28Z
Commits: df4de88fea4fcae48f1b2a81fb3865cf6e0413e0
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 2878767b77f3f370e0c8527932fe7b5ada0cecf037f07fe6a82bf00cc8a79291
Gate-paths: ont.config.json, templates/verify/close.md, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/code-traces.mjs, tools/ont-check/manual-runs.mjs, tools/ont-check/merge-gate.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/review-run.test.mjs, tools/ont-check/test/tests-evidence.test.mjs, tools/ont-check/test/code-traces.test.mjs, tools/ont-check/test/ont-check.test.mjs, tools/ont-check/test/run-evidence.test.mjs, tools/ont-check/test/verdicts-gate.test.mjs, tools/ont-check/test/manual-runs.test.mjs
Brief-time: 2026-12-02T18:09:47Z
Tokens-new: 119911
Tokens-cached: 1047936
Tokens-out: 8008
Spend-record: 20261202T182228Z-enforcement-review-run-wording-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Brief issued before prerequisite merge · important · change · fixable
- Legacy proof assignment by reference · important · change · fixable
- Inapplicable verdict used for an unavailable run · important · change · fixable
- Separate evidence gate lacks a separate rejection probe · important · change · fixable
- Public merge permission for combined scope · important · change · fixable

## Notes

- Brief issued before prerequisite merge: usual path, the step it breaks: issue the formal statement-review brief
- Legacy proof assignment by reference: usual path, the step it breaks: edit the catalogue migration instructions
- Inapplicable verdict used for an unavailable run: usual path, the step it breaks: record the verdict of a listed run check
- Separate evidence gate lacks a separate rejection probe: usual path, the step it breaks: record post-merge proof for an enabled gate
- Public merge permission for combined scope: usual path, the step it breaks: merge the completed task into public main
