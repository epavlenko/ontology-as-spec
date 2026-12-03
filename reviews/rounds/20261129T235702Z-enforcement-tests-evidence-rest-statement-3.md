Seal: v1 959dd93139b4e87713f7171ccd8f5e592ab9aeb9e113c4738826e3a4d89f719b
Task: enforcement-tests-evidence-rest
Step: statement-review
Narrow: false
Number: 3
Time: 2026-11-29T23:57:02Z
Commits: 97fb772420d6755f397b1bbcc6ab1fac4c921b13
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 3b3ad0f153e22bb9e78bc3571d54b16ba4cce9948c2d1a12c832c0977ac8a6db
Gate-paths: ont.config.json, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/code-traces.mjs, tools/ont-check/approach.json, tools/ont-check/test/tests-evidence.test.mjs, tools/ont-check/test/audit-selection.json, tools/ont-check/test/code-traces.test.mjs, tools/ont-check/test/ont-check.test.mjs
Brief-time: 2026-11-29T23:46:55Z
Tokens-new: 137072
Tokens-cached: 3828337
Tokens-out: 10815
Spend-record: 20261129T235702Z-enforcement-tests-evidence-rest-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Expected narrowing failures reject healthy fixtures · important · change · fixable

## Notes

- Expected narrowing failures reject healthy fixtures: usual path, the step it breaks: validate the unedited baseline of an audit fixture that changes a tool file
