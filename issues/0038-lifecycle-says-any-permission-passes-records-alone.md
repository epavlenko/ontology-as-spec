# #38 The lifecycle says a pull request of records alone passes on any permission

Status: open

Class: publication-lifecycle-stale (a finding of result round 1 of task owner-order-merge, filed as later).

`docs/lifecycle.md`, "The state of the task", says that a pull request of records alone passes on any permission to publish the base holds, and describes the permission only through a question of the registry. Since D-314 a permission of the origin `order` covers its own task alone: the guard does not count it for a pull request of records alone (`rule.order-permission-held`), and refuses such a pull request on a base whose only permission is of that origin with `MERGE_UNPERMITTED`, naming why. An agent following the lifecycle would expect it to pass.

Expected: the section says that a pull request of records alone passes on a permission of the origin `question` the base holds, and names the origin `order` and its limits, as `docs/parts/agent-rules.md` and `docs/limitations.md` do.

## Slice

IDs: `ent.publish-permission`, `field.publish-permission.origin`, `rule.order-permission-held`, `rule.records-only-pr`.

Why now: the page was outside the paths of the approved statement of task owner-order-merge; the guard already holds the behavior.

## Out of scope

- Any change of what the guard counts.

## Depends on

Nothing open.

## Pre-authorized

Nothing.
