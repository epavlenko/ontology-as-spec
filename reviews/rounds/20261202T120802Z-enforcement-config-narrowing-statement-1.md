Seal: v1 86bb554d1a711060a386868e0e032144af6d1d036ed29c3b2ae9f8df3b0b0b30
Task: enforcement-config-narrowing
Step: statement-review
Narrow: false
Number: 1
Time: 2026-12-02T12:08:02Z
Commits: 98e6a2e23fddae3e74b05385f6e123c6b7930473
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: ab9057fc3dd03ca8c3e3a43c1ad7df87747737109ae755b38c35b5f1db37afd4
Gate-paths: ont.config.json, example/ont.config.json, templates/ont.config.json, templates/README.md, package.json, tools/ont-check/lib.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/config-narrowing.test.mjs, tools/ont-check/test/options-documented.test.mjs
Brief-time: 2026-12-02T11:49:57Z
Tokens-new: 84766
Tokens-cached: 1123323
Tokens-out: 7374
Spend-record: 20261202T120802Z-enforcement-config-narrowing-spend-snapshot.md
Findings:
- Brief issued before prerequisite merge · important · change · fixable
- Active code-name check treated as optional · important · change · fixable
- Acceptance conflicts with existing obligation checks · important · change · fixable
- Done command overstates base comparison · nit · change · fixable

## Notes

- Brief issued before prerequisite merge: usual path, the step it breaks: recording the statement review before starting work
- Active code-name check treated as optional: usual path, the step it breaks: reviewing a PR that removes codeNames.require
- Acceptance conflicts with existing obligation checks: usual path, the step it breaks: checking a PR that removes a required class
- Done command overstates base comparison: usual path, the step it breaks: running the task's done command
