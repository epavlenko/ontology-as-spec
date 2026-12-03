Seal: v1 8908e22580afc8865af225ff899c0b47acb79001008cbd669031e05f25e27672
Task: enforcement-obligation-fields
Step: statement-review
Narrow: false
Number: 3
Time: 2026-12-03T10:59:51Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 28fec7e4913971e1683942f2b99023bbdac374c66673567ca4b8e39bbabe3f80
Gate-paths: ont.config.json, .github/workflows/ont-check.yml, tools/ont-check/lib.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/audit-keys.json, tools/ont-check/test/obligation-fields.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/options-documented.test.mjs
Brief-time: 2026-12-03T10:07:16Z
Tokens-new: 90686
Tokens-cached: 9532162
Tokens-out: 30619
Spend-record: 20261203T105951Z-enforcement-obligation-fields-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Acceptance can miss errors copied into both artifacts · important · change · fixable
- Superseded reasons can supply holders · important · change · fixable

## Notes

- Acceptance can miss errors copied into both artifacts: usual path, the step it breaks: accept the transcribed audit inventory
- Superseded reasons can supply holders: usual path, the step it breaks: transcribe and accept the holders of approved marks
