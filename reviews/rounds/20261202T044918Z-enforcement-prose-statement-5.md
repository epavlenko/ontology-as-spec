Seal: v1 263209eabd03c695ef818e7cb7b6b8c561cc1bdf8f634487d67337e57bbc72e5
Task: enforcement-prose
Step: statement-review
Narrow: false
Number: 5
Time: 2026-12-02T04:49:18Z
Commits: be53ecd44c07d96bbfe81bcd1fb1786e5de00ff7
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 8f85944a15ac4d54ac636d6afb6c50c4dd41d12d71b1a7ae06928e1795b5a390
Gate-paths: templates/agents-section.md, templates/README.md, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/review.mjs, tools/ont-check/test/prose-rows.json, tools/ont-check/test/prose-rows.test.mjs, tools/ont-check/test/review.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/docs-anchors.test.mjs
Brief-time: 2026-12-02T04:08:05Z
Tokens-new: 100818
Tokens-cached: 3305186
Tokens-out: 10244
Spend-record: 20261202T044918Z-enforcement-prose-spend-snapshot.md
Cause: 6e7ac96cf647e7991b9ab27ab05cdbd449ecde0b9a8623e59ecb3b0be3b02d20
Round-checks: check.review-round.filed-right, check.review-round.whole-class, check.review-round.redesign-after-stagnation
Findings:
- Review selector loses mechanism triggers · important · change · fixable
- Review selector can miss deleted obligations · important · change · fixable

## Notes

- Review selector loses mechanism triggers: usual path, the step it breaks: run --review on a PR adding a generator or checker diagnostic
- Review selector can miss deleted obligations: usual path, the step it breaks: run --review on the first PR that introduces the prose records and removes an existing obligation
