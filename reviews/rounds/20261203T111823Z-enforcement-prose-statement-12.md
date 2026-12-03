Seal: v1 3d29b585553ab2dbdbd2ceaea3c897181816156a2c462c1de029cfb22b1c5b07
Task: enforcement-prose
Step: statement-review
Narrow: false
Number: 12
Time: 2026-12-03T11:18:23Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 63a49fc5fdd19f06ff68692fa0ab950f72a670c3fb5048c0a0e3cc3f55b0b0f6
Gate-paths: ont.config.json, example/ont.config.json, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/review.mjs, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/test/prose-gates.test.mjs, tools/ont-check/test/review.test.mjs, tools/ont-check/test/options-documented.test.mjs, tools/ont-check/test/obligation-fields.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/guard-decisions.test.mjs
Brief-time: 2026-12-03T10:13:35Z
Tokens-new: 110329
Tokens-cached: 14464
Tokens-out: 1050
Spend-record: 20261203T111823Z-enforcement-prose-spend-snapshot.md
Findings:
- Superseded merge procedure still governs the task · important · change · fixable
- Live proof assumes an advisory check can refuse a merge · important · change · fixable
- Shared gate cites the wrong audit rationale · important · change · fixable
- Script detection is accepted as English enforcement · important · change · fixable
- Verdict tests can pass without checking the prohibited content · important · change · fixable

## Notes

- Superseded merge procedure still governs the task: usual path, the step it breaks: prepare the result review and merge the task PR
- Live proof assumes an advisory check can refuse a merge: usual path, the step it breaks: run the post-merge verdict probes and close the goal
- Shared gate cites the wrong audit rationale: usual path, the step it breaks: replace the configuration obligation's waiting record with a gate record
- Script detection is accepted as English enforcement: usual path, the step it breaks: add a non-English document written in Latin script
- Verdict tests can pass without checking the prohibited content: usual path, the step it breaks: review a text PR carrying prohibited material or an unsupported claim
