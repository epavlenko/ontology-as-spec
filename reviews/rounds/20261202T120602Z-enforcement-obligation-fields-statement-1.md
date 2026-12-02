Seal: v1 f6210fd1d2235eb624df92f2700ed7bfbd8508010898a33bc31504e383a90441
Task: enforcement-obligation-fields
Step: statement-review
Narrow: false
Number: 1
Time: 2026-12-02T12:06:02Z
Commits: 98e6a2e23fddae3e74b05385f6e123c6b7930473
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 2e3deaeb038ec36535048f55ddb7433d7cec799424baabedeef577792b9e8908
Gate-paths: ont.config.json, .github/workflows/ont-check.yml, tools/ont-check/lib.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/audit-keys.json, tools/ont-check/test/obligation-fields.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/options-documented.test.mjs
Brief-time: 2026-12-02T11:46:44Z
Tokens-new: 91016
Tokens-cached: 1632379
Tokens-out: 8146
Spend-record: 20261202T120602Z-enforcement-obligation-fields-spend-snapshot.md
Findings:
- Brief precedes task registration on main · important · change · fixable
- Done command overstates mutation baseline · nit · change · fixable

## Notes

- Brief precedes task registration on main: usual path, the step it breaks: start the task from main after its prerequisite merges
- Done command overstates mutation baseline: usual path, the step it breaks: interpret the mutation evidence from the done run
