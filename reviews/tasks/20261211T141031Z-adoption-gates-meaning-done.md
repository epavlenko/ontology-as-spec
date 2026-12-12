Seal: v1 098ea2fadacf9e87b693708b487f91437473d75522648e7577c2dd976e3bf6a4
Record: done
Task: adoption-gates-meaning
Commit: 572a231be07ea3a559176eac33e6e35f627c72f5
Statement-hash: 061d9adf77d0c515e07af566881dbda26095425a4d425835c2f3badfa70ef264
Goal: adoption-gates
Time: 2026-12-11T14:10:31Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
- npm run --silent test:audit · pass
