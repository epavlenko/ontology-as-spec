# #36 The guard's step of the rules fails before the ruleset of main exists

Status: open

The last step of `templates/.github/workflows/ont-gate-guard.yml` runs `merge-gate.mjs rules`, which fails while GitHub has no ruleset of the rule file's name, and `merge-gate.mjs switch-on` creates that ruleset only after `ont-gate-guard` is green on a preflight pull request. A newly adopting project therefore cannot switch its gate on with the template as it is: an adopting project worked around it by a step of its own that passes while no ruleset of that name exists, which made its workflow differ from the template's, and later had to remove it.

Expected: the template's guard, or `merge-gate.mjs rules`, reports a ruleset not created yet as information until `switch-on` creates it, and compares the rules from then on.

## Slice

IDs: `rule.gate-switched-on`, `inv.rules-match-file`.

Why now: every project that adopts the gate meets it on its first pull request.

## Out of scope

- Any change of what the command refuses: a file of the project that differs from the template's still stops it.

## Depends on

Nothing open.

## Pre-authorized

Nothing.
