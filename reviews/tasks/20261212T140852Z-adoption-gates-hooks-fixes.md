Seal: v1 99a74af888fd6a268dc99d965287f5fc9f773c3847c670e16e4f89efea1c43e3
Record: fixes
Task: adoption-gates-hooks
Round: 20261212T134557Z-adoption-gates-hooks-result-1.md
Time: 2026-12-12T14:08:52Z
Tests:
- Initial commit checks working tree · tools/ont-check/test/adopt.test.mjs · the hook checks the index of the commit, not the working copy
- Matching hook remains non-executable · tools/ont-check/test/adopt.test.mjs · a hook the install finds already the template's is made executable
- Hook variables are not shell-quoted · tools/ont-check/test/adopt.test.mjs · a path with a space reaches the hook as it is
