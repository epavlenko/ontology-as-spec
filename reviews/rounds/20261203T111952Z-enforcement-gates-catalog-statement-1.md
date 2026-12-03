Seal: v1 380727d7de68d05e562d66b7a3da2ba1d3ed6c76fe2b5a0c6dbc7255ff9c87a9
Task: enforcement-gates-catalog
Step: statement-review
Narrow: false
Number: 1
Time: 2026-12-03T11:19:52Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 660f391d0b5b219f5ff0f7d6057a88893e3c84d33a2b5dfef26612d092cbfb88
Gate-paths: ont.config.json, tools/ont-check/merge-gate.mjs, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/README.md, tools/ont-check/approach.json, tools/ont-check/test/gates-catalog.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/ont-check.test.mjs
Brief-time: 2026-12-03T10:15:07Z
Tokens-new: 2696
Tokens-cached: 111616
Tokens-out: 908
Spend-record: 20261203T111952Z-enforcement-gates-catalog-spend-snapshot.md
Findings:
- Superseded merge procedure · important · change · fixable
- Removal gate lacks a feasible live proof · important · change · fixable
- Probe diagnostics cannot be recorded · important · change · fixable
- Existing decision mention satisfies removal · important · change · fixable
- Format test contradicts legacy proof handling · important · change · fixable

## Notes

- Superseded merge procedure: usual path, the step it breaks: prepare and merge the task PR
- Removal gate lacks a feasible live proof: usual path, the step it breaks: record the removal gate's post-merge refusal proof
- Probe diagnostics cannot be recorded: usual path, the step it breaks: write the live refusal records
- Existing decision mention satisfies removal: usual path, the step it breaks: remove a concept already mentioned in the decision log
- Format test contradicts legacy proof handling: usual path, the step it breaks: check a catalogue that still contains a supported legacy proof
