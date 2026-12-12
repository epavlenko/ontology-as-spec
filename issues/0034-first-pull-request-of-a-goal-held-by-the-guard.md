# #34 The first pull request of a goal passes the guard on the permission of its goal

Status: open

The guard holds the first pull request of every goal, here and in an adopting project, for two causes that are no fault of the task. First, `MERGE_UNPERMITTED`: the guard finds the goal of a task in the configuration of the base, while the entry of the goal in `goals` is added by that very pull request, so the owner's permission to publish with the goal's scope is not counted, and the owner is asked again for a permission with the name of the task. Second, `WORK_BEFORE_APPROVAL`: the commits that write the goal's statement and its entry, made before the first approval of its first task, are counted as work of that task. Both happened to the first task of goal adoption-gates here and to the first tasks of three goals of an adopting project. Carrying the goal's statement to a new branch as one commit after the approval and the task's commits after it by cherry-pick does not help: the record of done of the reviewed commit no longer names the head, and a new record of done on the picked commit, whose tree is the reviewed one's, asks for a narrow round that the writer of the brief refuses, since nothing changed.

What an adopting project proposed, to be decided by the owner: count the permission of a goal when the goal's entry in the configuration is added by the same pull request or is on the base; and not count as work of a task the commits that change only the goal's statement and its records, made before the approval of that statement.

The owner's answer, 2026-12-12: the approach is not changed for this now; the adopting project merged the first pull request of its goal once around the guard, by an administrator's merge, and its later tasks pass the guard in the usual way. The ticket stays open as a finding for later.

## Slice

IDs: `rule.merge-by-task-state`, `inv.gate-path-in-approval`.

Why now: every new goal costs the owner one more question with the name of its first task, and the only way around the second cause without rewriting history is to carry the goal's entry over to a new branch by hand.

## Out of scope

- Any change before the owner's answer: both points change what the guard counts as a permission and as work, a rule of the approach.
- The other codes of the guard.

## Depends on

Nothing open.

## Pre-authorized

Nothing.
