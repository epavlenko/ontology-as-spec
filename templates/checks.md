# <Product> — checks

Created: YYYY-MM-DD
Status: maintained
Context: [ontology.md](./ontology.md)

What must hold, in the product's own terms, for any implementation. Tests implement checks and start their title with the check's ID. One section per entity, in the order of the ontology; a check's ID names its section. `auto` means a test implements the check; `judged` that a test runs it and a model judges the output; `review` that a reviewer of another provider gives it a verdict reading the change before merge; `run` that an agent carries it out on the working product, in the mockup or blind, by its section in `verify/`, or a person where the project chooses so.

## Thing

Outcomes: the checks of every action cover success, refusal, empty, error and silence, each named in the Covers column, or a Cannot occur line says why one cannot happen.

- Cannot occur: `action.close` empty — the page closes the one thing it shows, so there is always a thing to act on; a project whose action finds a thing by a name writes the check of a name it does not know.
- Cannot occur: `action.close` error, silence — the placeholder action reads no stored state and calls no other service; a project whose action does writes the check of that outcome.

| Check                        | Concepts                                | GIVEN             | WHEN                                       | THEN                                       | Proof  | Covers  |
| ---------------------------- | --------------------------------------- | ----------------- | ------------------------------------------ | ------------------------------------------ | ------ | ------- |
| `check.thing.close`          | `action.close`, `field.thing.state`     | an open thing     | its owner closes it                        | its state is closed                        | auto   | success |
| `check.thing.stays-closed`   | `inv.closed-is-final`, `action.close`   | a closed thing    | anyone tries to close it again or reopen it | the request is refused with the reason     | auto   | refusal |
| `check.thing.close-is-clear` | `action.close`                          | a first-time user | they look at an open thing                 | they can tell how to close it without help | run    |         |
