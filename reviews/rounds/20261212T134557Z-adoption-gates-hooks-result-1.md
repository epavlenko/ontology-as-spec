Seal: v1 10fe6db74c91587a89bffa3e5c8a1a730bd5c1b117f9bf6729d6837b3d14b4cc
Task: adoption-gates-hooks
Step: result-review
Narrow: false
Number: 1
Time: 2026-12-12T13:45:57Z
Commits: a1e7fd09044248443ded4daaf65794d02cc887f7
Done: 20261212T133157Z-adoption-gates-hooks-done.md
By: gpt-6.1-sol (Codex)
Statement-hash: 34136dff68a6eb844248d9cf51486f92623c4f150777df46a3f351c03387fd95
Brief-time: 2026-12-12T13:38:04Z
Tokens-new: 101301
Tokens-cached: 3582711
Tokens-out: 15764
Spend-record: 20261212T134557Z-adoption-gates-hooks-spend-snapshot.md
Findings:
- Initial commit checks working tree · important · change · fixable
- Matching hook remains non-executable · important · change · fixable
- Hook variables are not shell-quoted · important · change · fixable
Acceptance:
- Initial commit checks working tree · important · change · fixable
- Matching hook remains non-executable · important · change · fixable
- Hook variables are not shell-quoted · important · change · fixable

## Notes

- Initial commit checks working tree: usual path, the step it breaks: the first commit of a new project after the install, with a staged change its working copy no longer holds
- Matching hook remains non-executable: usual path, the step it breaks: installing into a project whose matching hook came without its mode, by a copy or an archive, after which every commit skips the hook
- Hook variables are not shell-quoted: usual path, the step it breaks: installing with --config or --tool naming a path with a space, after which the hook checks with an empty variable
- evidence of Initial commit checks working tree: templates/.githooks/pre-commit:36; statement item 1 requires checking the index; reproduced a successful initial commit containing an undefined rule.
- evidence of Matching hook remains non-executable: tools/ont-check/adopt.mjs:113; statement item 3 requires an executable hook; reinstall returned success with mode 0644, and Git accepted a broken commit while ignoring the hook.
- evidence of Hook variables are not shell-quoted: tools/ont-check/adopt.mjs:56; statement item 3 requires the project's configuration path; `spec config.json` becomes a command invocation rather than the variable's value.
