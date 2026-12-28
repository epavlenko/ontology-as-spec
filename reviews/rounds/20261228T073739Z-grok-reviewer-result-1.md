Seal: v1 1175ec43f5fde33437051dc6d337d2427569a9b7578424aac27b0f30535c4dc7
Task: grok-reviewer
Step: result-review
Narrow: false
Number: 1
Time: 2026-12-28T07:37:39Z
Commits: 9a7bcebf5e6ff145a324dc5c557724c46d40a0de
Done: 20261228T064513Z-grok-reviewer-done.md
By: Codex gpt-6.1-sol (OpenAI)
Statement-hash: f999d0bc869a6b6564a39113eb93026f7c6261c2e5655811c734c7ff3564dd6d
Brief-time: 2026-12-28T07:17:38Z
Tokens-new: 162847
Tokens-cached: 4592914
Tokens-out: 22184
Spend-record: 20261228T073739Z-grok-reviewer-spend-snapshot.md
Findings:
- Harness-prefixed Grok prompts discarded · important · change · fixable
- Non-reviewer Grok usage poisons snapshots · important · change · fixable
Acceptance:
- Harness-prefixed Grok prompts discarded · important · change · fixable

## Notes

- Harness-prefixed Grok prompts discarded: usual path, the step it breaks: recording a Grok review whose prompt carries a harness block before the brief with no block user_request
- Non-reviewer Grok usage poisons snapshots: usual path, the step it breaks: reading the task's records after a round recorded while the logs hold a Grok session with an unreadable count, whose snapshot then fails to read
- evidence of Harness-prefixed Grok prompts discarded: tools/ont-check/spend.mjs:160; measured: a valid user_message_chunk containing a closed runtime_info block followed by the brief, without user_request, produces messages:[] and roundSpend found:false despite a valid turn_completed.
