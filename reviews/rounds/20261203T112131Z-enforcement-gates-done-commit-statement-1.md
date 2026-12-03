Seal: v1 ad948d5cd094cce6db4808d11752f5ec61f188e1e872ce8647d81cf4bcfb51a3
Task: enforcement-gates-done-commit
Step: statement-review
Narrow: false
Number: 1
Time: 2026-12-03T11:21:31Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 0d1627c2d91b4579cec903b869f2f1a0a6de87baf5e4c5a5be1166b9ea2a3bd6
Gate-paths: tools/ont-check/done.mjs, tools/ont-check/tasks.mjs, tools/ont-check/lib.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/gate-record.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/gates-done-commit.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/tool-records.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/task-state.test.mjs, tools/ont-check/test/verdicts-gate.test.mjs, tools/ont-check/test/tests-evidence.test.mjs, tools/ont-check/test/judge.test.mjs, tools/ont-check/test/options-documented.test.mjs
Brief-time: 2026-12-03T10:16:38Z
Tokens-new: 24981
Tokens-cached: 3788503
Tokens-out: 5867
Spend-record: 20261203T112131Z-enforcement-gates-done-commit-spend-snapshot.md
Findings:
- Superseded goal merge procedure · important · change · fixable
- Resolved merge authorization shown as open · important · change · fixable
- Net diff omits files present in task commits · important · change · fixable
- Superseded override still waives the gate · important · change · fixable

## Notes

- Superseded goal merge procedure: usual path, the step it breaks: prepare the result review and merge the task PR
- Resolved merge authorization shown as open: usual path, the step it breaks: merge the reviewed task into public main
- Net diff omits files present in task commits: usual path, the step it breaks: record done after correcting an accidental commit in a follow-up commit
- Superseded override still waives the gate: usual path, the step it breaks: record done after a project returns to the standard commit rule
