# <Product> — sources of requirements

Created: YYYY-MM-DD
Context: [ontology.md](./ontology.md), [decisions.md](./decisions.md)

Each source of the product's requirements, once: what someone other than the owner asked for, a partner's document, a customer's messages, the notes of an interview. Rules:

- A requirement from a source goes into this register first, as a statement with its quote and its outcome, and only then into the ontology, the catalogue of checks or a ticket that outcome names (`rule.source-before-ontology`).
- A source is a section headed at level two by its ID and its title. Its lines: `Copy:`, the path of its verbatim copy, relative to the configuration, absolute or from `~/`, outside the repository for a business document; `SHA-256:`, the hash of that copy; `Received:`; `From:`; `Written by:`, who wrote its statements; and `Recognized by:`, the entry of the decision log that recognized it as a source.
- Its statements are the rows of one table, ID, Quote, Place, Outcome, Target and Reason. The quote is verbatim. The outcome is `taken`, naming the row or the check it became; `deferred`, naming a ticket; `rejected`, naming an accepted entry of the log; `not-a-requirement`, with a reason; `duplicate`, naming the statement it repeats, with a reason; or `open`, naming a tentative entry or `question <n>`.
- IDs are never reused. A second reader, who wrote none of the statements, compares them with the copy and records the processed mark with `node tools/ont-check/source-mark.mjs S-<n> --reader <name>`.
- A task's statement names the sources it takes requirements from on its line `Requirement-sources:`, or `none — <reason>`.

`ont-check` reads this file on every run once `ont.config.json` names it, `"sources": { "file": "sources.md" }`; name it when the first source arrives. A source looks like this; write each one below, at level two:

```markdown
## S-1 · <Title of the source>

Copy: <path of the verbatim copy>
SHA-256: <its SHA-256>
Received: YYYY-MM-DD
From: <who sent it>
Written by: <who wrote the statements>
Recognized by: D-<n>

| ID | Quote | Place | Outcome | Target | Reason |
| --- | --- | --- | --- | --- | --- |
| S-1.1 | "<the words of the source>" | <where in it> | taken | `<ID of a row or a check>` | |
```
