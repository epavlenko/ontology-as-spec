Seal: v1 1e6e83cd20a7af392b8aa044c27cee47481d668b9886a066cf36cea3d7826072
Task: adoption-gates-meaning
Step: result-review
Narrow: false
Number: 2
Time: 2026-12-11T14:33:01Z
Commits: 572a231be07ea3a559176eac33e6e35f627c72f5
Done: 20261211T141031Z-adoption-gates-meaning-done.md
By: gpt-6.1-sol (Codex)
Statement-hash: 061d9adf77d0c515e07af566881dbda26095425a4d425835c2f3badfa70ef264
Brief-time: 2026-12-11T14:17:52Z
Tokens-new: 374671
Tokens-cached: 7693017
Tokens-out: 30576
Spend-record: 20261211T143301Z-adoption-gates-meaning-spend-snapshot.md
Condition: holds
Findings:
- Gate-change records name an obsolete statement version · important · change · fixable
- Publication scope cannot cover a goal absent from the base · important · change · fixable
- Revised invariant still claimed fully implemented · important · change · later · issues/0033-findings-filed-revised-invariant-still-claimed-fully-implemented.md
Acceptance: clean

## Notes

- Gate-change records name an obsolete statement version: usual path, the step it breaks: merge the reviewed task through its required guard
- Publication scope cannot cover a goal absent from the base: usual path, the step it breaks: merge the first task introducing the goal
- evidence of acceptance: commit 572a231be07ea3a559176eac33e6e35f627c72f5
- evidence of acceptance: read decisions.md:2994
- evidence of acceptance: read ontology.md:580
- evidence of acceptance: read ontology.md:591
- evidence of acceptance: read ontology.md:602
- evidence of acceptance: read ontology.md:614
- evidence of acceptance: read ontology.md:962
- evidence of acceptance: read checks.md:549
- evidence of acceptance: read checks.md:598
- evidence of acceptance: read checks.md:614
- evidence of acceptance: read checks.md:908
- evidence of acceptance: read docs/lifecycle.md:65
- evidence of acceptance: read ont.config.json:461
- evidence of acceptance: read reviews/tasks/20261211T141031Z-adoption-gates-meaning-done.md:9
- evidence of acceptance: ran node --test tools/ont-check/test/review-run.test.mjs · 31 passed, 0 failed
- evidence of acceptance: run node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass on 572a231be07ea3a559176eac33e6e35f627c72f5
- evidence of acceptance: run node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass on 572a231be07ea3a559176eac33e6e35f627c72f5
- evidence of acceptance: run node --test tools/ont-check/test/oracle.test.mjs · pass on 572a231be07ea3a559176eac33e6e35f627c72f5
- evidence of acceptance: run npm run --silent test:audit · pass on 572a231be07ea3a559176eac33e6e35f627c72f5
