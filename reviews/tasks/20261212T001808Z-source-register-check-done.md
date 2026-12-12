Seal: v1 b0376a261a39f48e56bc7e0f07b3129e998656d0cdfba5ba1c4e372af6ce301c
Record: done
Task: source-register-check
Commit: 822cc48865e6cb1973db14688df43f6d644b4a7a
Statement-hash: 9aae6c1a568c320a0721ccd736e983a925e7e2f144e9a9e75f6f4c05e5799af2
Goal: source-register
Time: 2026-12-12T00:18:08Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/source-register.test.mjs tools/ont-check/test/oracle.test.mjs · pass
