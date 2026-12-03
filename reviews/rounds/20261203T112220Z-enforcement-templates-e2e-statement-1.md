Seal: v1 abdd5b3d1cf3a61878f5cb533ce15a7b5a2d0c71e3323a56aa9e7460b693cd4a
Task: enforcement-templates-e2e
Step: statement-review
Narrow: false
Number: 1
Time: 2026-12-03T11:22:20Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 9efe1bd8ba3f1e6137f0f9baada71ea46ab6bba7458f4af504ce4f75bde3f2f6
Gate-paths: templates/ont.config.json, templates/README.md, templates/checks.md, templates/issue.md, templates/agents-section.md, templates/help/terms.md, templates/.github/workflows/ont-check.yml, templates/.github/workflows/ont-gate-guard.yml, templates/.github/merge-gate.json, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/merge-gate.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/adoption.test.mjs, tools/ont-check/test/ont-check.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/tests-evidence.test.mjs, tools/ont-check/test/audit-selection.json
Brief-time: 2026-12-03T10:17:30Z
Tokens-new: 2656
Tokens-cached: 100096
Tokens-out: 823
Spend-record: 20261203T112220Z-enforcement-templates-e2e-spend-snapshot.md
Findings:
- Superseded merge procedure · important · change · fixable
- Post-merge positive proof has no eligible run · important · change · fixable
- Ticket enforcement extends to existing findings records · important · change · fixable
- Documented adopter startup drops ticket checking · important · change · fixable

## Notes

- Superseded merge procedure: usual path, the step it breaks: review and merge the task PR
- Post-merge positive proof has no eligible run: usual path, the step it breaks: record proof for the four template gates after merge
- Ticket enforcement extends to existing findings records: usual path, the step it breaks: run the root check after filing a later finding
- Documented adopter startup drops ticket checking: usual path, the step it breaks: follow the starter README and cut the first slice
