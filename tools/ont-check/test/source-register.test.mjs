// The register of sources as the check reads it (D-306, D-307, D-308): a register a configuration names is read on
// every run, whatever the task; the problems and notes of its statements and sources come from the forms the tool
// carries in approach.json, evaluated on the facts its reader computes; a file it cannot read, and a section, line or
// row out of form, are errors of their own; a project that names no register reads none.
// ont: inv.source-register-readable, field.source-register.file, derived.statement-problem, derived.source-problem, derived.source-note, ent.source-state, ent.source-statement-state
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, parseChecks, parseGlossary, parseRetired } from "../lib.mjs";
import { parseRegister, projectContext, registerFacts } from "../sources.mjs";
import { temp, test } from "./temps.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ENV = { ...process.env };
for (const k of ["ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "NODE_TEST_CONTEXT"]) delete ENV[k];

const ONTOLOGY = `# Ontology of a lending library

## Loan

| Kind | ID | Term | Type | Definition |
| --- | --- | --- | --- | --- |
| Entity | \`ent.loan\` | Loan | | A copy lent to a member. |
| Field | \`field.loan.due\` | Due | date | When the copy is due back. |
| Rule | \`rule.due-in-two-weeks\` | Two weeks | | A loan is due two weeks after it starts. |

## Retired IDs

| Retired ID | Replaced by | Decision |
| --- | --- | --- |
| \`field.due\` | \`field.loan.due\` | D-01 |
`;
const CHECKS = `# Checks

## Loan

| Check | Concepts | GIVEN | WHEN | THEN | Proof |
| --- | --- | --- | --- | --- | --- |
| \`check.loan.due\` | \`rule.due-in-two-weeks\` | a loan started today | the member looks at it | it is due in two weeks | review |
`;
const entry = (n, title, status, extra = "") => `### D-0${n} · ${title}\n\n- Date: 2026-12-01 · Status: ${status}\n- Concepts: \`rule.due-in-two-weeks\`\n${extra}\n`;
const DECISIONS = `# Decisions

${entry(1, "Loans are due in two weeks", "accepted")}
${entry(2, "A partner's brief is a source of requirements", "accepted")}
${entry(3, "Whether overdue fines are charged", "tentative")}
${entry(4, "An earlier recognition", "accepted")}
${entry(5, "A later recognition", "accepted", "- Supersedes: D-04\n")}`;
const TICKET = "# #1 Reminders\n\nIDs: `ent.loan`, `field.loan.due`\n\n## Out of scope\n\nNothing\n\n## Depends on\n\nNothing\n\n## Pre-authorized\n\nNothing\n";
// The copy of a partner's brief: the second quote wraps across lines here.
const BRIEF = "The partner asked: members get a reminder three days before a loan is due.\nThey also said that loans\n   last two weeks.\n";
const sha = (text) => createHash("sha256").update(text).digest("hex");

const TABLE = "| ID | Quote | Place | Outcome | Target | Reason |\n| --- | --- | --- | --- | --- | --- |";
// A section of a source: its lines, and its rows of statements.
const section = (id, title, { copy = "brief.txt", hash = sha(BRIEF), recognized = "D-02", rows = [], lines = null } = {}) =>
  [
    `## ${id} · ${title}`,
    "",
    ...(lines ?? [`Copy: ${copy}`, `SHA-256: ${hash}`, "Received: 2026-12-01", "From: partner", "Written by: writer-a", ...(recognized ? [`Recognized by: ${recognized}`] : [])]),
    "",
    TABLE,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
    "",
  ].join("\n");
const register = (...sections) => `# Sources of requirements\n\nEach source of requirements, once, with its statements.\n\n${sections.join("\n")}`;

function project({ sources, config = {}, files = {} }) {
  const d = temp("ont-sources-");
  const put = (p, text) => {
    mkdirSync(dirname(join(d, p)), { recursive: true });
    writeFileSync(join(d, p), text);
  };
  put("ontology.md", ONTOLOGY);
  put("checks.md", CHECKS);
  put("decisions.md", DECISIONS);
  put("issues/0001-reminders.md", TICKET);
  put("brief.txt", BRIEF);
  if (sources !== undefined) put("sources.md", sources);
  for (const [p, text] of Object.entries(files)) put(p, text);
  put(
    "ont.config.json",
    JSON.stringify({
      classes: { ent: "Entity", field: "Field", rule: "Rule" },
      ontology: "ontology.md",
      headings: { retired: "## Retired IDs" },
      root: ".",
      decisions: { file: "decisions.md", entry: "^### (D-\\d+) · .+$", ref: "\\bD-\\d+\\b" },
      checks: { file: "checks.md", require: [] },
      tickets: { dir: "issues" },
      sources: { file: "sources.md" },
      ...config,
    }),
  );
  return d;
}
const check = (d, tool = join(TOOLS, "ont-check.mjs")) => {
  const r = spawnSync(process.execPath, [tool, "--config", join(d, "ont.config.json")], { encoding: "utf8", env: ENV });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};
// Where a statement or a source stands in the register: the line of its row or its heading.
const lineOf = (text, id) => text.split("\n").findIndex((l) => l.startsWith(`| ${id} |`) || l.startsWith(`## ${id} `)) + 1;

// The six outcomes, each with what it needs.
const USUAL = [
  ["S-1.1", '"loans last two weeks"', "second line", "taken", "`rule.due-in-two-weeks`", ""],
  ["S-1.2", "loans last two weeks", "second line", "taken", "`check.loan.due`", ""],
  ["S-1.3", "members get a reminder three days before a loan is due", "first line", "deferred", "#1", ""],
  ["S-1.4", "members get a reminder", "first line", "deferred", "`0001-reminders.md`", ""],
  ["S-1.5", "The partner asked", "first line", "rejected", "D-01", ""],
  ["S-1.6", "They also said", "second line", "not-a-requirement", "", "a transition of the text"],
  ["S-1.7", "last two weeks", "third line", "duplicate", "S-1.1", "the same words as S-1.1"],
  ["S-1.8", "three days", "first line", "open", "D-03", ""],
  ["S-1.9", "a reminder", "first line", "open", "question 12", ""],
];

test("[check.source-register.usual-passes] a register with a statement of each of the six outcomes, each with what it needs and its quote in the copy, passes", () => {
  const d = project({ sources: register(section("S-1", "Partner brief", { rows: USUAL })) });
  const r = check(d);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /ONT_OK/);
  assert.doesNotMatch(r.out, /register of sources|SOURCE_/);
});

test("[check.source-register.reported-every-run] each error of a statement and of a source is reported with its code, the register's file, the line and the ID, with no task given", () => {
  const bad = [
    ["S-1.1", "words the brief does not hold", "first line", "taken", "`rule.due-in-two-weeks`", "", "SOURCE_QUOTE_NOT_IN_COPY"],
    ["S-1.2", "The partner asked", "first line", "", "`rule.due-in-two-weeks`", "", "SOURCE_NO_OUTCOME"],
    ["S-1.3", "The partner asked", "first line", "accepted", "`rule.due-in-two-weeks`", "", "SOURCE_UNKNOWN_OUTCOME"],
    ["S-1.4", "The partner asked", "first line", "not-a-requirement", "", "", "SOURCE_NO_REASON"],
    ["S-1.5", "The partner asked", "first line", "taken", "", "", "SOURCE_NO_TARGET"],
    ["S-1.6", "The partner asked", "first line", "taken", "#1", "", "SOURCE_WRONG_TARGET"],
    ["S-1.7", "The partner asked", "first line", "taken", "`ent.no-such-thing`", "", "SOURCE_DEAD_TARGET"],
    ["S-1.8", "The partner asked", "first line", "deferred", "#7", "", "SOURCE_DEAD_TARGET"],
    ["S-1.9", "The partner asked", "first line", "taken", "`field.due`", "", "SOURCE_RETIRED_TARGET"],
    ["S-1.10", "The partner asked", "first line", "rejected", "D-04", "", "SOURCE_RETIRED_TARGET"],
    ["S-1.11", "The partner asked", "first line", "rejected", "D-03", "", "SOURCE_REJECTION_UNDECIDED"],
    ["S-1.12", "The partner asked", "first line", "open", "D-01", "", "SOURCE_QUESTION_CLOSED"],
    ["S-1.13", "The partner asked", "first line", "duplicate", "S-1.2", "", "SOURCE_NO_REASON"],
    ["S-1.14", "The partner asked", "first line", "duplicate", "", "the same words", "SOURCE_NO_TARGET"],
  ];
  const text = register(
    section("S-1", "Partner brief", { rows: bad.map((x) => x.slice(0, 6)) }),
    section("S-2", "Customer messages", { recognized: null, rows: [["S-2.1", "The partner asked", "first line", "rejected", "D-01", ""]] }),
    section("S-3", "Interview notes", { recognized: "D-04", rows: [["S-3.1", "The partner asked", "first line", "rejected", "D-01", ""]] }),
    section("S-4", "A changed brief", { hash: sha("another text"), rows: [["S-4.1", "The partner asked", "first line", "rejected", "D-01", ""]] }),
  );
  const d = project({ sources: text });
  const r = check(d);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /ERROR · statements and sources of the register of sources with a problem/);
  const want = [
    ...bad.map(([id, , , , , , code]) => [id, code]),
    ["S-2", "SOURCE_NOT_RECOGNIZED"],
    ["S-3", "SOURCE_RECOGNITION_SUPERSEDED"],
    ["S-4", "SOURCE_COPY_CHANGED"],
  ];
  for (const [id, code] of want) assert.ok(r.out.includes(`sources.md:${lineOf(text, id)} · ${id} · ${code}`), `${id} ${code}\n${r.out}`);
  // A statement of a source with no problem of its own, and a source with none, give none.
  assert.doesNotMatch(r.out, / · S-2\.1 · | · S-3\.1 · | · S-4\.1 · /);
  assert.match(r.out, /CHECK check\.source-register\.reported-every-run/);
});

test("[check.source-register.copy-outside] a copy that cannot be read here is information: neither its quotes nor its hash are compared, and the check passes", () => {
  const outside = join(temp("ont-private-"), "no-such-notes", "brief.txt");
  const text = register(section("S-1", "Partner brief", { copy: outside, hash: sha("whatever"), rows: [["S-1.1", "words in no file here", "page 2", "taken", "`rule.due-in-two-weeks`", ""]] }));
  const d = project({ sources: text });
  const r = check(d);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /ONT_OK/);
  assert.match(r.out, /^info · sources whose copy cannot be read here/m);
  assert.ok(r.out.includes(`sources.md:${lineOf(text, "S-1")} · S-1 · SOURCE_COPY_UNREADABLE`), r.out);
  assert.doesNotMatch(r.out, /SOURCE_QUOTE_NOT_IN_COPY|SOURCE_COPY_CHANGED/);
});

test("[check.source-register.unreadable] a register the configuration names that does not exist is one error, and nothing else of it is read", () => {
  const d = project({ config: { sources: { file: "missing.md" } } });
  const r = check(d);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /ERROR · the register of sources cannot be read/);
  assert.match(r.out, /^  missing\.md · SOURCE_REGISTER_UNREADABLE · no such file/m);
  assert.doesNotMatch(r.out, /SOURCE_(?!REGISTER_UNREADABLE)[A-Z_]+/);
});

test("[check.source-register.malformed] each section, line and row out of form is an error naming the file and the line", () => {
  const text = [
    "# Sources of requirements",
    "",
    "## Notes on the register",
    "",
    section("S-1", "No copy", { lines: ["SHA-256: 00", "Received: 2026-12-01", "From: partner", "Written by: writer-a", "Recognized by: D-02"], rows: [["S-1.1", "The partner asked", "first line", "rejected", "D-01", ""]] }),
    section("S-2", "A line twice", { lines: ["Copy: brief.txt", `SHA-256: ${sha(BRIEF)}`, "Received: 2026-12-01", "From: partner", "From: customer", "Written by: writer-a", "Recognized by: D-02"] }),
    "## S-3 · Wrong columns\n\nCopy: brief.txt\nSHA-256: 00\nReceived: 2026-12-01\nFrom: partner\nWritten by: writer-a\n\n| ID | Words | Outcome |\n| --- | --- | --- |\n| S-3.1 | The partner asked | taken |\n",
    section("S-4", "Rows out of form", { rows: [["S-5.1", "The partner asked", "first line", "rejected", "D-01", ""], ["S-4.1", "The partner asked", "first line", "rejected", "D-01", ""], ["S-4.1", "The partner asked", "first line", "rejected", "D-01", ""], ["S-4.2", "The partner asked", "first line", "rejected"]] }),
  ].join("\n");
  const d = project({ sources: text });
  const r = check(d);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /ERROR · sections, lines and rows of the register of sources out of form/);
  const lines = text.split("\n");
  const at = (pred) => lines.findIndex(pred) + 1;
  const want = [
    [at((l) => l === "## Notes on the register"), "names no source"],
    [at((l) => l.startsWith("## S-1 ")), "has no line Copy:"],
    [at((l) => l === "From: customer"), "is given twice"],
    [at((l) => l.startsWith("| ID | Words |")), "not ID, Quote, Place, Outcome, Target, Reason"],
    [at((l) => l.startsWith("| S-5.1 |")), "is not a statement S-4.<m> of S-4"],
    [lines.findLastIndex((l) => l.startsWith("| S-4.1 |")) + 1, "the statement S-4.1 is given twice"],
    [at((l) => l.startsWith("| S-4.2 |")), "has 4 cells, not 6"],
  ];
  for (const [line, why] of want) assert.ok(r.out.split("\n").some((l) => l.includes(`sources.md:${line} · SOURCE_REGISTER_MALFORMED · `) && l.includes(why)), `${line} ${why}\n${r.out}`);
});

test("[check.source-register.malformed] a quote, a place or a line of a source left empty once its backticks, quotation marks and white space are taken off is out of form", () => {
  const blank = ["``", "` `", "`  `"];
  const quoteBlank = [...blank, '""', '" "', "“”", "“ ”", '`""`', '`" "`', "`“ ”`"];
  const row = (quote, place) => ["S-1.1", quote, place, "taken", "`rule.due-in-two-weeks`", ""];
  for (const q of quoteBlank) {
    const r = parseRegister(register(section("S-1", "Empty quote", { rows: [row(q, "first line")] })));
    assert.ok(r.malformed.some((m) => m.why === "the statement S-1.1 has no quote"), `quote ${q}: ${JSON.stringify(r.malformed)}`);
    assert.deepEqual(r.sources[0].statements, [], `quote ${q} is read as a statement`);
  }
  for (const p of blank) {
    const r = parseRegister(register(section("S-1", "Empty place", { rows: [row("The partner asked", p)] })));
    assert.ok(r.malformed.some((m) => m.why === "the statement S-1.1 has no place"), `place ${p}: ${JSON.stringify(r.malformed)}`);
  }
  for (const v of blank)
    for (const line of ["Copy", "SHA-256", "Received", "From", "Written by"]) {
      const lines = [`Copy: brief.txt`, `SHA-256: ${sha(BRIEF)}`, "Received: 2026-12-01", "From: partner", "Written by: writer-a", "Recognized by: D-02"].map((l) => (l.startsWith(`${line}:`) ? `${line}: ${v}` : l));
      const r = parseRegister(register(section("S-1", "Empty line", { lines })));
      assert.ok(r.malformed.some((m) => m.why === `the source S-1 has no line ${line}:`), `${line} ${v}: ${JSON.stringify(r.malformed)}`);
    }
});

test("[check.source-register.facts] the reader computes each field of the facts of a source and of a statement as their definitions give it", () => {
  const rows = [
    ["S-1.1", "loans last two weeks", "second line", "taken", "`rule.due-in-two-weeks`", ""],
    ["S-1.2", "words the brief does not hold", "first line", "taken", "`field.due`", ""],
    ["S-1.3", "The partner asked", "first line", "taken", "`check.loan.due`", ""],
    ["S-1.4", "The partner asked", "first line", "deferred", "#1", ""],
    ["S-1.5", "The partner asked", "first line", "deferred", "issues/0001-reminders.md", ""],
    ["S-1.6", "The partner asked", "first line", "rejected", "D-01", "a reason"],
    ["S-1.7", "The partner asked", "first line", "open", "D-03", ""],
    ["S-1.8", "The partner asked", "first line", "rejected", "D-04", ""],
    ["S-1.9", "The partner asked", "first line", "duplicate", "S-1.1", "same"],
    ["S-1.10", "The partner asked", "first line", "open", "question 12", ""],
    ["S-1.11", "The partner asked", "first line", "taken", "the reminder feature", ""],
    ["S-1.12", "The partner asked", "first line", "taken", "`ent.no-such-thing`", ""],
    ["S-1.13", "The partner asked", "first line", "", "", ""],
  ];
  const text = register(
    section("S-1", "Partner brief", { rows }),
    section("S-2", "Superseded recognition", { recognized: "D-04", hash: sha("other"), rows: [["S-2.1", "The partner asked", "first line", "rejected", "D-01", ""]] }),
    section("S-3", "No recognition", { recognized: null, copy: "~/no-such-dir-of-the-tests/brief.txt" }),
    section("S-4", "Tentative recognition", { recognized: "D-03" }),
  );
  const d = project({ sources: text });
  const cfg = loadConfig(join(d, "ont.config.json"));
  const md = readFileSync(cfg.ontology, "utf8");
  const { ONT } = parseGlossary(md);
  const tickets = readdirSync(cfg.tickets.dir).map((f) => ({ file: join(cfg.tickets.dir, f), number: readFileSync(join(cfg.tickets.dir, f), "utf8").match(/^# #(\d+)\b/m)?.[1] ?? null }));
  const ctx = projectContext(cfg, { rows: new Set(Object.keys(ONT)), retired: parseRetired(md, cfg.headings.retired), checks: new Set(parseChecks(readFileSync(cfg.checks.file, "utf8")).map((c) => c.id)), tickets });
  const parsed = parseRegister(text);
  assert.deepEqual(parsed.malformed, []);
  const facts = registerFacts(parsed, ctx);
  const of = (id) => facts["source-statement-states"].find((x) => x.statement === id);
  const pick = (x) => ({ outcome: x.outcome, "target-kind": x["target-kind"], target: x.target, "reason-given": x["reason-given"], quote: x.quote, source: x.source });
  const st = (outcome, kind, target, reason, quote, source = "source-state:S-1") => ({ outcome, "target-kind": kind, target, "reason-given": reason, quote, source });
  assert.deepEqual(pick(of("S-1.1")), st("taken", "row", "live", false, "found"));
  assert.deepEqual(pick(of("S-1.2")), st("taken", "row", "retired", false, "absent"));
  assert.deepEqual(pick(of("S-1.3")), st("taken", "check", "live", false, "found"));
  assert.deepEqual(pick(of("S-1.4")), st("deferred", "ticket", "live", false, "found"));
  assert.deepEqual(pick(of("S-1.5")), st("deferred", "ticket", "live", false, "found"));
  assert.deepEqual(pick(of("S-1.6")), st("rejected", "entry", "live", true, "found"));
  assert.deepEqual(pick(of("S-1.7")), st("open", "entry", "tentative", false, "found"));
  assert.deepEqual(pick(of("S-1.8")), st("rejected", "entry", "superseded", false, "found"));
  assert.deepEqual(pick(of("S-1.9")), st("duplicate", "statement", "live", true, "found"));
  assert.deepEqual(pick(of("S-1.10")), st("open", "question", "outside", false, "found"));
  assert.deepEqual(pick(of("S-1.11")), st("taken", "other", "missing", false, "found"));
  assert.deepEqual(pick(of("S-1.12")), st("taken", "row", "missing", false, "found"));
  assert.deepEqual(pick(of("S-1.13")), st(null, null, null, false, "found"));
  assert.deepEqual(pick(of("S-2.1")), st("rejected", "entry", "live", false, "found", "source-state:S-2"));
  const src = (id) => {
    const s = facts["source-states"].find((x) => x.source === id);
    return { entry: s.entry, copy: s.copy, statements: s.statements, mark: s.mark, "reader-wrote": s["reader-wrote"], "mark-current": s["mark-current"], "named-by": s["named-by"] };
  };
  const none = { mark: "none", "reader-wrote": false, "mark-current": false, "named-by": null };
  assert.deepEqual(src("S-1"), { entry: "live", copy: "match", statements: 13, ...none });
  assert.deepEqual(src("S-2"), { entry: "superseded", copy: "differs", statements: 1, ...none });
  assert.deepEqual(src("S-3"), { entry: "missing", copy: "unreadable", statements: 0, ...none });
  assert.deepEqual(src("S-4"), { entry: "live", copy: "match", statements: 0, ...none });
});

// A copy of the tool whose approach.json is edited: the forms it carries decide the report.
function toolCopy(edit) {
  const d = temp("ont-tool-");
  cpSync(TOOLS, d, { recursive: true, filter: (src) => !src.startsWith(join(TOOLS, "test")) && !src.includes("node_modules") });
  const at = join(d, "approach.json");
  writeFileSync(at, edit(readFileSync(at, "utf8")));
  return join(d, "ont-check.mjs");
}
test("[check.source-register.forms-carried] the report follows the forms approach.json carries, and a copy of the tool with none refuses a register", () => {
  const text = register(section("S-1", "Partner brief", { rows: [["S-1.1", "The partner asked", "first line", "taken", "`ent.no-such-thing`", ""]] }));
  const d = project({ sources: text });
  const changed = toolCopy((json) => {
    const a = JSON.parse(json);
    assert.ok(a.sources.forms.includes('"SOURCE_DEAD_TARGET"'));
    a.sources.forms = a.sources.forms.replace('"SOURCE_DEAD_TARGET"', '"SOURCE_TARGET_GONE"');
    return JSON.stringify(a, null, 2);
  });
  const r = check(d, changed);
  assert.equal(r.status, 1, r.out);
  assert.ok(r.out.includes(`sources.md:${lineOf(text, "S-1.1")} · S-1.1 · SOURCE_TARGET_GONE`), r.out);
  assert.doesNotMatch(r.out, /SOURCE_DEAD_TARGET/);
  const without = toolCopy((json) => {
    const a = JSON.parse(json);
    delete a.sources;
    return JSON.stringify(a, null, 2);
  });
  const n = check(d, without);
  assert.equal(n.status, 1, n.out);
  assert.match(n.out, /ERROR · approach\.json next to the tool carries no forms of the register of sources/);
  assert.doesNotMatch(n.out, /SOURCE_DEAD_TARGET|SOURCE_TARGET_GONE/);
});

test("[check.source-register.no-key] a project whose configuration names no register reads none, whatever lies beside it", () => {
  const d = project({ sources: "# Sources\n\n## Not a source at all\n\n| ID |\n| --- |\n| S-9.9 |\n", config: { sources: undefined } });
  const r = check(d);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /ONT_OK/);
  assert.doesNotMatch(r.out, /register of sources|SOURCE_/);
});
