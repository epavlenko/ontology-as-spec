# Lending Library — sources of requirements

Each source of the library's requirements, once: what someone other than the owner asked for. A source is recognized by an entry of [decisions.md](./decisions.md); each statement of it that carries a need, a constraint or a condition of acceptance is a row with its verbatim quote, its place and its outcome. `tools/ont-check/ont-check.mjs` reads this file on every run (`sources.file` in [ont.config.json](./ont.config.json)); a second reader's processed mark is in [source-marks/](./source-marks/).

## S-1 · Notes of the branch staff, opening meeting

Copy: sources/branch-notes.txt
SHA-256: d18d22b41b14fb61a4bcf25c73b233ab0b5e9da3bc5e11868b3463d4c2b18de4
Received: 2026-10-15
From: the branch staff
Written by: analyst-a
Recognized by: D-14

| ID | Quote | Place | Outcome | Target | Reason |
| --- | --- | --- | --- | --- | --- |
| S-1.1 | "A member may keep a borrowed item for three weeks." | line 3 | taken | `rule.loan-period` | |
| S-1.2 | "Members get a reminder before a loan is due." | line 4 | taken | `check.loan.due-reminder` | |
| S-1.3 | "Only the member who borrowed an item renews it." | line 5 | deferred | #5 | |
| S-1.4 | "Late returns cost ten cents a day." | line 6 | rejected | D-03 | |
| S-1.5 | "The meeting opened at ten in the reading room." | line 2 | not-a-requirement | | the time and place of the meeting |
| S-1.6 | "Again: a loan lasts three weeks." | line 7 | duplicate | S-1.1 | the loan period, said again |
| S-1.7 | "A reserved item should wait a week, since some members visit only on weekends." | line 8 | open | D-05 | |
