Seal: v1 5fe355ae26e99d14b3fb8d4f44715d984cc59ad40f6875ee1234e409d81a1e75
Record: done
Task: source-register-adoption
Commit: 302da64efb0302f93a6861e2eae38ebbcc201061
Statement-hash: 10e259f0b5bb6b4cff2698e8e8f6a7583e7a96a793fbb635cf59854d3d056c9e
Goal: source-register
Time: 2026-12-12T04:10:59Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/ont-check.mjs --config example/ont.config.json --run · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json --config example/ont.config.json --config templates/ont.config.json · pass
- node --test tools/ont-check/test/source-register.test.mjs tools/ont-check/test/docs-anchors.test.mjs tools/ont-check/test/test-time.test.mjs tools/ont-check/test/ont-check.test.mjs tools/ont-check/test/prose-gates.test.mjs · pass
- node tools/ont-check/gen-reference.mjs --config ont.config.json && git diff --exit-code -- docs/reference.md · pass
