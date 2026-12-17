Seal: v1 f4cd8e366ec19d7286ee4844792c41ee71118a233c6ec972cff624107599584c
Record: done
Task: owner-order-merge
Commit: bb3f8e62ca7d6e7064d3b1dfe7700bde632acc7f
Statement-hash: 58ab9f5a8edbaf07a2b8b77242b26e164dbdff4c99ff55e0359faedfee626d2f
Time: 2026-12-17T14:24:08Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/tool-records.test.mjs tools/ont-check/test/merge-gate.test.mjs · pass
