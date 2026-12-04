# #30 Findings filed: a file of code in the directory of tickets, named in Depends on

Narrow round 6 of the review of the result of task enforcement-gates-workflow left one rare finding, filed here as `later` ([the reviewer's comment](https://github.com/epavlenko/ontology-as-spec/pull/38#issuecomment-7422199547)): a file that is no ticket, kept in the directory of tickets and named in backticks in the explanation of a ticket's Depends on. No ticket of the example, the templates or this repository keeps code beside its tickets.

Class: the presence of a file overrides the boundary that `tickets.match` draws between a reference to a ticket and an explanation. The text in backticks of Depends on is a reference when the pattern admits it or when it is a file in the directory of tickets; the second condition keeps refused the name of a ticket file the configuration does not admit, and it also takes any other file there for a reference.

The reviewer's reproduction, at commit `42ebc51e`: with the default pattern of ticket names, `\.md$`, create `issues/parser.js` and give a ticket the Depends on ``#11 — parsed by `issues/parser.js`.``, with #11 a slice done. `--gap` refuses with `names no ticket issues/parser.js`; without that file the same explanation passes. Expected: the explanation passes, as it does without the file. Where the directory of tickets is the root of the configuration, every file of the project is in it, so a quoted path to any existing file of code the pattern does not admit is refused the same way. Until it is fixed, name such a file outside backticks, or keep code out of the directory of tickets.

## Slice

IDs: `edge.ticket.depends-on`, `check.ticket.order`.

## Out of scope

Nothing.

## Depends on

Task enforcement-gates-workflow.

## Pre-authorized

Nothing.
