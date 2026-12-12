Seal: v1 61558b906eec33dd40b06f433a38763f9ba062e2aa124c320ac38186dcbc8aeb
Task: adoption-gates-install
Step: result-review
Narrow: false
Number: 1
Time: 2026-12-12T10:25:25Z
Commits: 65ad331134ab1603c4f518d202bf5996513f7991
Done: 20261212T101102Z-adoption-gates-install-done.md
By: gpt-6.1-sol (Codex)
Statement-hash: 072c4c4e592fdc0a9cd5b6ade8d2f5829925b6694b08345c8f9c67c2163a53f5
Brief-time: 2026-12-12T10:17:48Z
Tokens-new: 141038
Tokens-cached: 4119580
Tokens-out: 13325
Spend-record: 20261212T102525Z-adoption-gates-install-spend-snapshot.md
Findings:
- Switch-on commands ignore project paths · important · change · fixable
- Installer interface missing from tool reference · important · change · fixable
Acceptance:
- Switch-on commands ignore project paths · important · change · fixable
- Installer interface missing from tool reference · important · change · fixable

## Notes

- Switch-on commands ignore project paths: usual path, the step it breaks: an adopter installs with the default directory of the copy and follows the printed steps of switch-on; the command of the ruleset fails with MODULE_NOT_FOUND
- Installer interface missing from tool reference: usual path, the step it breaks: the full suite of every pull request runs the test of documented options, which fails on adopt.mjs and --tool, so no pull request merges
- evidence of Switch-on commands ignore project paths: tools/ont-check/adopt.mjs:141; reproduced default installation followed by its printed ruleset command: exit 1, MODULE_NOT_FOUND.
- evidence of Installer interface missing from tool reference: tools/ont-check/test/options-documented.test.mjs:40; targeted run fails, naming adopt.mjs and --tool.
