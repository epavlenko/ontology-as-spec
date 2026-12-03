Seal: v1 c53f42dca96b1271895e2710226db4d4723dceb29dd79225ad847240d2b34437
Task: enforcement-obligation-fields
Step: statement-review
Narrow: false
Number: 2
Time: 2026-12-02T18:22:49Z
Commits: df4de88fea4fcae48f1b2a81fb3865cf6e0413e0
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 5b7d1ae2a4a41b2ee50fab8449501c1d502ec77074515c870e48f02725f8a28c
Gate-paths: ont.config.json, .github/workflows/ont-check.yml, tools/ont-check/lib.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/audit-keys.json, tools/ont-check/test/obligation-fields.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/options-documented.test.mjs
Brief-time: 2026-12-02T18:10:12Z
Tokens-new: 96928
Tokens-cached: 1060224
Tokens-out: 8036
Spend-record: 20261202T182249Z-enforcement-obligation-fields-spend-snapshot.md
Findings:
- Brief precedes task registration on main · important · change · fixable
- Catalogue holders confused with ontology references · important · change · fixable
- Acceptance can miss errors copied into both artifacts · important · change · fixable

## Notes

- Brief precedes task registration on main: usual path, the step it breaks: record statement approval before starting work
- Catalogue holders confused with ontology references: usual path, the step it breaks: transcribe the holders for the approved marks
- Acceptance can miss errors copied into both artifacts: usual path, the step it breaks: accept the 284 records against the approved markup
