Seal: v1 835583c0f20598471b803e5c7bcd999c430958e83e9426457fdf5a5d6825cdef
Task: enforcement-prose
Step: statement-review
Narrow: false
Number: 6
Time: 2026-12-02T05:28:17Z
Commits: 098f710943293c49833e7234f0719b24ad628924
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: 41b27325972def616252f86fb5893c4fc34fa30fa6af197b1ac09202f706e40b
Gate-paths: templates/agents-section.md, templates/README.md, tools/ont-check/approach.json, tools/ont-check/README.md, tools/ont-check/review.mjs, tools/ont-check/test/prose-rows.json, tools/ont-check/test/prose-rows.test.mjs, tools/ont-check/test/review.test.mjs, tools/ont-check/test/review-rounds.test.mjs, tools/ont-check/test/tasks.test.mjs, tools/ont-check/test/docs-anchors.test.mjs
Brief-time: 2026-12-02T05:02:01Z
Tokens-new: 70260
Tokens-cached: 829184
Tokens-out: 5436
Spend-record: 20261202T052817Z-enforcement-prose-spend-snapshot.md
Cause: 2fe1204401b41fd6122332750267711b052f1ed365fbd786b6ab40c12b22e420
Round-checks: check.review-round.filed-right, check.review-round.whole-class, check.review-round.redesign-after-stagnation
Findings:
- Review selector loses mechanism triggers · important · change · fixable
- Review selector can miss deleted obligations · important · change · fixable

## Notes

- Review selector loses mechanism triggers: usual path, the step it breaks: run --review on a PR that adds a catalogue check or an ontology rule
- Review selector can miss deleted obligations: usual path, the step it breaks: update the first PR from main and rerun --review on a deletion
