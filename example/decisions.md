# Lending Library — decisions

Created: 2026-10-17
Status: maintained
Context: [ontology.md](./ontology.md)

Log of product decisions about the ontology and the interface. Each entry has a date, a status, the decision, the reason, the rejected alternatives and the affected concepts by ID.

Log rules:

- An entry is never edited after it is accepted. A later entry either adds to it, leaving it in force, or supersedes it whole and names it on a `- Supersedes: D-nn` line.
- One entry answers one question; the parts of one answer stay together.
- "Tentative" means a chosen course that may still change without a separate entry. A choice the owner has not explicitly approved is tentative; accepting it changes its status and adds a line to History.
- History lists only what the entries do not show: the log created, a tentative entry accepted.
- `tools/ont-check/ont-check.mjs` checks the IDs mentioned here against the glossary and the retired IDs, and every `D-nn` reference in the ontology and the map against this log.

## Accepted

### D-01 · A loan is 21 days with a fixed rule, not a per-title setting

- Date: 2026-10-17 · Status: accepted
- Decision: every loan lasts `rule.loan-period` from checkout. Titles do not carry their own loan period.
- Why: members remember one number. Per-title periods made the desk explain the rule on every checkout in the pilot.
- Rejected: 7 days for new titles and 28 for the rest (a second rule nobody remembers); a period chosen at the desk (unequal treatment).
- Concepts: `rule.loan-period`, `field.due-date`, `action.checkout`.

### D-02 · Members wait for titles, not for items

- Date: 2026-10-17 · Status: accepted
- Decision: a hold is placed on a title (`edge.waits-for`). Whichever item of the title comes back first serves the head of the queue.
- Why: members want the book, not copy number 3. A hold on a specific item waits longer for nothing.
- Rejected: holds on items (longer waits, more holds to manage); both (two queues for one title).
- Concepts: `ent.hold`, `edge.waits-for`, `ent.item`, `hook.hold-ready`.

### D-03 · No money fines; an overdue loan suspends borrowing

- Date: 2026-10-17 · Status: accepted
- Decision: there are no fines. A member with an overdue loan is suspended (`concept.suspension`): no checkouts and no holds until the overdue item comes back. The suspension ends at that moment.
- Why: fines kept members with a late book away from the library altogether, so the book stayed out longer. Suspension asks for exactly one thing, the item.
- Rejected: fines with a cap (still keeps people away); a suspension for a fixed number of days after return (punishes the return itself).
- Concepts: `concept.suspension`, `derived.overdue`, `inv.suspended-cannot-borrow`.

### D-04 · Renewal is refused while someone waits, and the member sees why

- Date: 2026-10-17 · Status: accepted
- Decision: `action.renew` is refused when the title has a waiting hold (`inv.no-renew-when-held`). The renew button stays visible, disabled, with the reason.
- Why: a hidden button reads as a bug; a visible reason explains the queue and tells the member someone is waiting.
- Rejected: hide the button (looks broken); allow renewal and shorten it (a rule nobody can predict).
- Concepts: `action.renew`, `inv.no-renew-when-held`, `view.member.loans`.

### D-06 · Fields and relations name their entity in the ID

- Date: 2026-10-21 · Status: accepted
- Decision: the ID of a field or a relation includes its entity: `field.loan.due-date`, `edge.item.copy-of`. The six earlier IDs are retired and listed under "Retired IDs" in the ontology, so the entries above that use them still resolve. Other classes keep names without an entity.
- Why: the ontology is organised by entity, and two entities will soon have fields with the same name, such as the status of a loan and of an item. A global status field ID would be ambiguous, and renaming later touches more artifacts.
- Rejected: the entity in every ID (rules, invariants and actions often involve several entities, and their owner would be arbitrary); keeping global field names and renaming on the first collision (the rename then happens in a larger ontology).
- Concepts: `field.loan.due-date`, `field.loan.renewals`, `field.member.borrow-limit`, `field.item.condition`, `edge.item.copy-of`, `edge.hold.waits-for`.

### D-07 · When both renewals are used, the renew button stays visible and disabled, with the reason

- Date: 2026-11-05 · Status: accepted
- Decision: on `view.member.loans`, a loan that has used both renewals of `rule.renewal` shows the renew button visible and disabled, with the reason that both renewals are used, as D-04 does while someone waits for the title.
- Why: the owner chose this on 2026-11-05. A hidden button reads as a bug, as D-04 says, and a refusal that comes only after the press leaves the member guessing; the reason next to the button says it at once.
- Rejected: hiding the button (looks broken); leaving it enabled and refusing on the press (the member learns the rule only by trying).
- Concepts: `view.member.loans`, `action.renew`, `rule.renewal`.

### D-08 · When both renewals are used, the renew button stays visible and disabled, with the reason, as the owner answered

- Date: 2026-11-05 · Status: accepted
- Supersedes: D-07
- Source: the owner's answer of 2026-11-05: as when someone waits, the button is visible and disabled, with the reason «renewed 2 of 2» next to it (translated from Russian).
- Decision: on `view.member.loans`, a loan that has used both renewals of `rule.renewal` shows the renew button visible and disabled, with the reason that both renewals are used, as D-04 does while someone waits for the title. This replaces D-07 whole, which said the same without naming its source.
- Why: a hidden button reads as a bug, as D-04 says, and a refusal that comes only after the press leaves the member guessing; the reason next to the button says it at once. D-07 named its source only as a date, and an accepted entry is never edited.
- Rejected: hiding the button (looks broken); leaving it enabled and refusing on the press (the member learns the rule only by trying).
- Concepts: `view.member.loans`, `action.renew`, `rule.renewal`.

### D-14 · The notes of the branch staff are a source of requirements

- Date: 2026-12-11 · Status: accepted
- Source: the owner's message of 2026-10-16: read the notes of the branch staff from the opening meeting as requirements, each line kept or turned down for a reason.
- Decision: the notes of the branch staff from the opening meeting, 2026-10-15, are a source of the library's requirements, `S-1` of [sources.md](./sources.md), with its verbatim copy in `sources/branch-notes.txt`; each of its statements has its outcome there. What the notes asked that this log turned down stays turned down by its own entry, as the fines of D-03.
- Why: the staff's words are not the owner's decision; recognized as a source, they are kept whole with what became of each, so that a statement nobody wrote down shows as a gap.
- Rejected: copying the notes into the ontology line by line (the owner decides what the library does, the staff ask); no record of them (a turned-down request comes back with nothing to say why).
- Concepts: `rule.loan-period`, `rule.pickup-window`, `action.renew`.

## Tentative

### D-05 · A reserved item waits three days

- Date: 2026-10-17 · Status: tentative
- Course: `rule.pickup-window` is 3 days.
- Why tentative: not tested with members who visit only on weekends; a week may be needed.
- Concepts: `rule.pickup-window`, `concept.reservation`, `hook.hold-expire`.

### D-09 · The next hold's member is notified when a reservation passes on

- Date: 2026-11-19 · Status: tentative
- Course: when the pickup window ends, `hook.hold-expire` passes the reserved item to the next hold and notifies its member, as `hook.hold-ready` notifies the head of the queue.
- Why tentative: the definition of `hook.hold-expire` did not say; the oracle's form showed the gap. The agent proposed this and the owner chose on 2026-11-19 to record it as tentative.
- Concepts: `hook.hold-expire`, `hook.hold-ready`, `concept.reservation`.

### D-10 · A cancelled hold passes its reservation on

- Date: 2026-11-19 · Status: tentative
- Course: when a hold with a reserved item is cancelled, `action.cancel-hold` passes the item to the next hold and notifies its member, as `hook.hold-expire` does; with nobody next, the item becomes available.
- Why tentative: the ontology did not say what happens to the reservation; the agent proposed this and the owner chose on 2026-11-19 to record it as tentative.
- Concepts: `action.cancel-hold`, `concept.reservation`, `hook.hold-expire`.

### D-11 · Only the borrower renews a loan

- Date: 2026-11-19 · Status: tentative
- Course: `action.renew` is refused unless the member renewing is the one who borrowed the item (`inv.borrower-renews`).
- Why tentative: the notes said renewal is done "by the member", not which one; the agent proposed this and the owner chose on 2026-11-19 to record it as tentative. The code does not know who renews yet: ticket #5 Only the borrower renews a loan.
- Concepts: `action.renew`, `inv.borrower-renews`, `edge.loan.member`.

### D-12 · Of several refusals, the first in the order of the rows is named

- Date: 2026-11-19 · Status: tentative
- Course: when several refusals of an action apply, the message names one, the first in the order its row stands in the ontology. Checkout: `inv.within-limit`, `inv.suspended-cannot-borrow`, `inv.one-loan-per-item`, `inv.damaged-not-lent`, then the reservation; renewal: `rule.renewal`, `inv.no-renew-when-held`, `inv.borrower-renews`.
- Why tentative: the ontology did not say which reason comes first; the agent proposed this and the owner chose on 2026-11-19 to record it as tentative. With this order a member renewing another's loan that used both renewals hears about the renewals first.
- Concepts: `action.checkout`, `action.renew`, `inv.within-limit`, `inv.one-loan-per-item`.

### D-13 · A damaged item is refused by its own invariant

- Date: 2026-11-19 · Status: tentative
- Course: `inv.damaged-not-lent` refuses checkout of a damaged item until it is repaired, instead of a refusal written only in the definition of `field.item.condition`.
- Why tentative: the refusal had no row of its own, so no check proved it; the agent proposed this and the owner chose on 2026-11-19 to record it as tentative.
- Concepts: `inv.damaged-not-lent`, `field.item.condition`, `action.checkout`.

## Open questions

- Should staff be able to extend a borrow limit for a single loan, or only change `field.member.borrow-limit`?

## History

- 2026-10-21: D-06: fields and relations name their entity.
- 2026-10-17: log created with D-01…D-05.
