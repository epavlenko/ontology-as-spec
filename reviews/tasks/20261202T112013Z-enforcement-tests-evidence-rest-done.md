Seal: v1 73d57802e24e3f398ed468d9ae1d5a38c0426b520316bfbfa0f10532d404084c
Record: done
Task: enforcement-tests-evidence-rest
Commit: c508d2ac6b3f9224bb95332ab4f1a1950550b7a1
Statement-hash: 1e9b48fb33aebcf63f9b18aec81da6c63c07bbb59a6de654b5cd6938dc50763d
Budget-new-input: 1000000000
Budget-output: 100000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-12-02T11:20:13Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Fix-tests:
- tools/ont-check/test/tests-evidence.test.mjs · the texts of the carried regression of the evaluator are its titles, the sentences of the runs it recorded · passed
