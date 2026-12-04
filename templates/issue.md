# #<n> <Title that says what changes for the user>

A slice of the gap between the target and the implementation. What the slice means is already in the ontology and the checks; the ticket says which part to build now and within which limits. `ont-check.mjs --gap` lists the gap to cut slices from.

Status: open

A ticket is cut open when its work starts. When `--gap` with it prints `SLICE_DONE` and its tests pass, its line `Status: open` becomes `Status: closed` and the file stays: it is the record of the slice. A change of a ticket lists the approach's checks of tickets, whose verdicts the reviewer gives for the state the change leaves.

The sections Out of scope, Depends on and Pre-authorized stay in every ticket, each saying "Nothing" where it has nothing: the full check refuses a ticket added or changed without them.

## Slice

IDs: `action.close`, `inv.closed-is-final`.

Checks: `check.thing.close`, `check.thing.stays-closed`.

Control test: `<test file> · <part of the name of the one test that shows the slice works>`

Why now: one sentence on why this slice comes before the rest of the gap.

## Out of scope

What a helpful agent would otherwise add, including target concepts left for later slices.

## Depends on

`#<n>` of each slice that must be done first, or "Nothing open". `--gap` reads them: the slice is done only when each of them is.

## Done when

```bash
node tools/ont-check/ont-check.mjs --config <path>/ont.config.json --gap <path>/issues/<this ticket>.md   # SLICE_DONE
<test command>
```

## Pre-authorized

Permissions the agent may otherwise stop and ask for. A missing line means the repository default.

- commit: allowed on the task branch
- PR: not yet
- browser verification: not needed
