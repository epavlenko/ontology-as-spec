Seal: v1 001495ef9d93fd8938c19dc6335fa1ff4a194c51f4500691bcbb2d2aa40aae9f
Task: source-register-check
Step: result-review
Narrow: false
Number: 1
Time: 2026-12-12T00:49:58Z
Commits: 822cc48865e6cb1973db14688df43f6d644b4a7a
Done: 20261212T001808Z-source-register-check-done.md
By: codex gpt-6.1-sol
Statement-hash: 9aae6c1a568c320a0721ccd736e983a925e7e2f144e9a9e75f6f4c05e5799af2
Brief-time: 2026-12-12T00:24:31Z
Tokens-new: 193626
Tokens-cached: 10836232
Tokens-out: 34796
Spend-record: 20261212T004958Z-source-register-check-spend-snapshot.md
Findings:
- Empty normalized quote accepted · important · change · fixable
- Unclassified target fact is empty · nit · change · fixable
Acceptance:
- Empty normalized quote accepted · important · change · fixable
- Unclassified target fact is empty · nit · change · fixable

## Notes

- Empty normalized quote accepted: usual path, the step it breaks: writing a statement with a blank quote placeholder and running the check before taking its requirement into the ontology
- Unclassified target fact is empty: usual path, the step it breaks: reading the facts of a statement whose target is free text, which item 3 of the statement requires field by field
- evidence of Empty normalized quote accepted: tools/ont-check/sources.mjs:104-108; reproduced empty normalized quote with no malformed error and no diagnostic.
- evidence of Unclassified target fact is empty: tools/ont-check/sources.mjs:192 and tools/ont-check/test/source-register.test.mjs:262 conflict with ontology.md:896.
