Seal: v1 42ab734607e52cdb16279967e2f93b2e2c159c068ac3b858126f6d698b09709f
Task: grok-reviewer
Step: result-review
Narrow: true
Number: 1
Time: 2026-12-28T09:04:54Z
Commits: 58bcc459a4f2e96020662d1e81891af7bb78ea7f
Done: 20261228T082138Z-grok-reviewer-done.md
By: Codex gpt-6.1-sol (OpenAI)
Statement-hash: f999d0bc869a6b6564a39113eb93026f7c6261c2e5655811c734c7ff3564dd6d
Brief-time: 2026-12-28T08:26:01Z
Tokens-new: 144238
Tokens-cached: 3065893
Tokens-out: 16492
Spend-record: 20261228T090454Z-grok-reviewer-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class, check.agent-rules.findings-that-matter
Findings:
- Non-reviewer Grok usage poisons snapshots · important · change · fixable
Acceptance:
- Non-reviewer Grok usage poisons snapshots · important · change · fixable

## Notes

- Non-reviewer Grok usage poisons snapshots: usual path, the step it breaks: reading the task's records after a round recorded while the logs hold a same-task Grok session with an unreadable count, whose snapshot then fails to read
- evidence of Non-reviewer Grok usage poisons snapshots: tools/ont-check/test/tool-records.test.mjs:961; measured: removing only the sumEvents invalid-count guard still passes the credited regression test because the bad session is excluded before aggregation.
