Seal: v1 44004f7fb4052e8cdbfd38bb0500f87c6cedef2b397b0b8b22e78634f37f8f4c
Record: done
Task: auto-review-protocol
Commit: e47e257a90f3e4b1cdfa743abb90162ef0b5b0e1
Statement-hash: 5935f88317eb983cd62d7809e7bf4a4aa5aafff3523680f3b63de368091d67cc
Time: 2026-12-16T12:59:54Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/tool-records.test.mjs · pass
Evidence:
- check.round-brief.done-when-required: tools/ont-check/test/tool-records.test.mjs, pass; fails with the round.mjs and briefs.mjs of main
- check.round-brief.repeat-kept: tools/ont-check/test/tool-records.test.mjs, pass; fails with the round.mjs and briefs.mjs of main
- rule.work-under-approval: ontology.md, docs/parts/agent-rules.md, AGENTS.md, templates/agents-section.md, skills/ontology-as-spec/SKILL.md, docs/limitations.md
- check.check.no-manual-left: tools/ont-check/test/review-run.test.mjs, 31 pass; tools/ont-check/test/review-run-places.json lists the sentences of this task
- check.task-statement.no-done-command: tools/ont-check/test/rules-spend.test.mjs, pass
