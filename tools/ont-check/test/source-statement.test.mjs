// The processed mark and the line of a statement that names its sources (D-306, D-307, D-309): the writer of the
// mark refuses what a statement naming the source alone would be refused for once the mark were written, and writes
// a sealed record beside the register; --task --statement reports the refusal of the line as an error of the
// statement's lines, and approve.mjs and done.mjs refuse such a statement; the refusals come from the forms
// approach.json carries, evaluated on the facts of the marks and of the line.
// ont: action.mark-source, ent.source-mark, field.task-statement.requirement-sources, field.source-register.from, derived.sources-refusal
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, parseChecks, parseGlossary, parseRetired } from "../lib.mjs";
import { sealState, sealed } from "../seal.mjs";
import { parseRegister, projectContext, readMarks, readSourcesLine, registerFacts, sectionHash, sourcesLineFacts } from "../sources.mjs";
import { temp, test } from "./temps.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ENV = { ...process.env };
for (const k of ["ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "NODE_TEST_CONTEXT", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete ENV[k];

const ONTOLOGY = `# Ontology of a lending library

## Loan

| Kind | ID | Term | Type | Definition |
| --- | --- | --- | --- | --- |
| Entity | \`ent.loan\` | Loan | | A copy lent to a member. |
| Field | \`field.loan.due\` | Due | date | When the copy is due back. |
| Rule | \`rule.due-in-two-weeks\` | Two weeks | | A loan is due two weeks after it starts. |
`;
const CHECKS = `# Checks

## Loan

| Check | Concepts | GIVEN | WHEN | THEN | Proof |
| --- | --- | --- | --- | --- | --- |
| \`check.loan.due\` | \`rule.due-in-two-weeks\` | a loan started today | the member looks at it | it is due in two weeks | review |
`;
const DECISIONS = `# Decisions

### D-01 · A partner's brief is a source of requirements

- Date: 2026-12-01 · Status: accepted
- Concepts: \`rule.due-in-two-weeks\`
`;
const TICKET = "# #1 Reminders\n\nIDs: `ent.loan`, `field.loan.due`\n\n## Out of scope\n\nNothing\n\n## Depends on\n\nNothing\n\n## Pre-authorized\n\nNothing\n";
const BRIEF = "The partner asked: loans last two weeks, and members get a reminder.\n";
const sha = (text) => createHash("sha256").update(text).digest("hex");
const TABLE = "| ID | Quote | Place | Outcome | Target | Reason |\n| --- | --- | --- | --- | --- | --- |";
const GOOD = (n) => [
  [`S-${n}.1`, "loans last two weeks", "first line", "taken", "`rule.due-in-two-weeks`", ""],
  [`S-${n}.2`, "The partner asked", "first line", "not-a-requirement", "", "a transition of the text"],
];
// A section of a source, written by writer-a unless said otherwise.
const section = (id, { hash = sha(BRIEF), writers = "writer-a", rows = GOOD(id.slice(2)) } = {}) =>
  [`## ${id} · Partner brief`, "", "Copy: brief.txt", `SHA-256: ${hash}`, "Received: 2026-12-01", "From: partner", `Written by: ${writers}`, "Recognized by: D-01", "", TABLE, ...rows.map((r) => `| ${r.join(" | ")} |`), ""].join("\n");
const register = (...sections) => `# Sources of requirements\n\n${sections.join("\n")}`;

// A project with a register, its records of rounds and of tasks, and no Git: the writer, --task, approve.mjs and
// done.mjs read it as they read any project.
function project({ sources, config = {} }) {
  const d = temp("ont-source-statement-");
  const put = (p, text) => {
    mkdirSync(dirname(join(d, p)), { recursive: true });
    writeFileSync(join(d, p), text);
  };
  put("ontology.md", ONTOLOGY);
  put("checks.md", CHECKS);
  put("decisions.md", DECISIONS);
  put("brief.txt", BRIEF);
  put("issues/0001-reminders.md", TICKET);
  put("sources.md", sources);
  put("ci.yml", "on: pull_request\n");
  for (const dir of ["reviews/rounds", "reviews/tasks"]) mkdirSync(join(d, dir), { recursive: true });
  put(
    "ont.config.json",
    JSON.stringify({
      classes: { ent: "Entity", field: "Field", rule: "Rule" },
      ontology: "ontology.md",
      root: ".",
      decisions: { file: "decisions.md", entry: "^### (D-\\d+) · .+$", ref: "\\bD-\\d+\\b" },
      checks: { file: "checks.md", require: [] },
      tickets: { dir: "issues" },
      sources: { file: "sources.md" },
      reviewRounds: { dir: "reviews/rounds" },
      taskRecords: { dir: "reviews/tasks" },
      // A project with records of rounds and tasks names its CI workflow and turns its merge gate on (D-310).
      ci: { workflow: "ci.yml" },
      mergeGate: { paths: [] },
      ...config,
    }),
  );
  return { dir: d, put };
}
const run = (d, script, args) => {
  const r = spawnSync(process.execPath, [join(TOOLS, script), ...args, "--config", join(d, "ont.config.json")], { cwd: d, encoding: "utf8", env: ENV });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};
const mark = (d, id, reader) => run(d, "source-mark.mjs", [id, "--reader", reader]);
const marks = (d) => (existsSync(join(d, "source-marks")) ? readdirSync(join(d, "source-marks")) : []);
// A version of a statement outside the project, with its line, and a clean round of its review at a time.
function statement(line) {
  const f = join(temp("ont-source-statement-file-"), "statement.md");
  writeFileSync(f, `# Task t\n\nGoal: g\n${line === null ? "" : `Requirement-sources: ${line}\n`}Done-when: true\n\n## What to do\n\n1. one\n`);
  return { file: f, hash: sha(readFileSync(f)) };
}
const reviewed = (p, s, time = "2026-12-01T10:00:00Z") =>
  p.put(`reviews/rounds/${time.replace(/[-:]/g, "")}-t-statement-1.md`, ["Task: t", "Step: statement-review", "Number: 1", `Time: ${time}`, "By: a model (a provider)", `Statement-hash: ${s.hash}`, ""].join("\n"));
const task = (d, s) => run(d, "ont-check.mjs", ["--task", "t", "--statement", s.file]);
const refusedLine = (out) => out.match(/the statement's line (Requirement-sources: .*)$/m)?.[1] ?? null;
const records = (d) => readdirSync(join(d, "reviews/tasks"));

test("[check.source-register.mark-written] the writer writes one sealed mark beside the register naming the source, the reader, the time and the hash of its section, and the check still passes", () => {
  const text = register(section("S-1"), section("S-2"));
  const p = project({ sources: text });
  const r = mark(p.dir, "S-1", "reader-b");
  assert.equal(r.status, 0, r.out);
  const files = marks(p.dir);
  assert.equal(files.length, 1, files.join(", "));
  assert.match(files[0], /^\d{8}T\d{6}Z-S-1-mark\.md$/);
  const body = readFileSync(join(p.dir, "source-marks", files[0]), "utf8");
  assert.equal(sealState(body).state, "valid");
  assert.match(body, /^Record: source-mark$/m);
  assert.match(body, /^Source: S-1$/m);
  assert.match(body, /^Reader: reader-b$/m);
  assert.match(body, /^Time: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/m);
  // The section is the source's own lines, from its heading to the next one, the blank lines at its end left out.
  const own = section("S-1").replace(/\n+$/, "");
  assert.match(body, new RegExp(`^Section-SHA-256: ${sha(own)}$`, "m"));
  const c = run(p.dir, "ont-check.mjs", []);
  assert.equal(c.status, 0, c.out);
  assert.match(c.out, /ONT_OK/);
});

test("[check.source-register.mark-refused] the writer refuses a source with no statements, a reader who wrote its statements, a statement with no outcome and a changed copy, by the refusal of the forms, and writes nothing", () => {
  const text = register(
    section("S-1", { rows: [] }),
    section("S-2", { writers: "writer-a, Reader-B" }),
    section("S-3", { rows: [["S-3.1", "loans last two weeks", "first line", "", "`rule.due-in-two-weeks`", ""]] }),
    section("S-4", { hash: sha("another text") }),
  );
  const p = project({ sources: text });
  const want = [
    ["S-1", "SOURCES_EMPTY"],
    ["S-2", "SOURCES_READER_WROTE"],
    ["S-3", "SOURCES_UNPROCESSED"],
    ["S-4", "SOURCES_UNPROCESSED"],
  ];
  for (const [id, code] of want) {
    const r = mark(p.dir, id, "reader-b");
    assert.equal(r.status, 1, `${id}: ${r.out}`);
    assert.match(r.out, new RegExp(`^ERROR · ${code} · no mark written: ${id} would not be processed with this mark: ${code}$`, "m"), `${id}: ${r.out}`);
  }
  assert.deepEqual(marks(p.dir), []);
  // A source the register does not hold, and a register out of form, are refused too.
  assert.match(mark(p.dir, "S-9", "reader-b").out, /no mark written: S-9 is no source of the register/);
  p.put("sources.md", `${text}\n## Notes\n`);
  assert.match(mark(p.dir, "S-2", "reader-c").out, /no mark written: the register of sources is out of form/);
  assert.deepEqual(marks(p.dir), []);
});

test("[check.source-register.statement-refused] --task reports each refusal of the line with what it names, and approve.mjs and done.mjs refuse the statement and write nothing", () => {
  const text = register(section("S-1"), section("S-2", { rows: [] }), section("S-3"), section("S-4"), section("S-5"));
  const p = project({ sources: text });
  // S-3: a mark written by hand, with no seal; S-4: a sealed mark by the writer of its statements; S-5: a mark
  // the writer wrote, then an edit of its section.
  const regs = parseRegister(text).sources;
  const hashOf = (id) => sectionHash(regs.find((s) => s.id === id));
  p.put("source-marks/20261201T090000Z-S-3-mark.md", `Record: source-mark\nSource: S-3\nReader: reader-b\nTime: 2026-12-01T09:00:00Z\nSection-SHA-256: ${hashOf("S-3")}\n`);
  p.put("source-marks/20261201T090000Z-S-4-mark.md", sealed(`Record: source-mark\nSource: S-4\nReader: Writer-A\nTime: 2026-12-01T09:00:00Z\nSection-SHA-256: ${hashOf("S-4")}\n`));
  assert.equal(mark(p.dir, "S-5", "reader-b").status, 0);
  p.put("sources.md", text.replace("| S-5.2 | The partner asked |", "| S-5.2 | The partner asked: |"));
  const cases = [
    [null, "Requirement-sources: SOURCES_LINE_MISSING"],
    ["S-1", "Requirement-sources: SOURCES_UNPROCESSED · S-1"],
    ["S-2", "Requirement-sources: SOURCES_EMPTY · S-2"],
    ["S-3", "Requirement-sources: SOURCES_MARK_UNSEALED · S-3"],
    ["S-4", "Requirement-sources: SOURCES_READER_WROTE · S-4"],
    ["S-5", "Requirement-sources: SOURCES_UNPROCESSED · S-5"],
    ["S-2, S-1", "Requirement-sources: SOURCES_EMPTY · S-2"],
    ["S-1 S-9", "Requirement-sources: SOURCES_UNKNOWN · S-9"],
  ];
  for (const [line, want] of cases) {
    const s = statement(line);
    reviewed(p, s);
    const before = records(p.dir);
    const r = task(p.dir, s);
    assert.equal(r.status, 1, `${line}: ${r.out}`);
    assert.equal(refusedLine(r.out), want, `${line}: ${r.out}`);
    const a = run(p.dir, "approve.mjs", ["t", "--statement", s.file, "--question", "1", "--kind", "approval"]);
    assert.equal(a.status, 1, a.out);
    assert.ok(a.out.includes(`no record written: the statement's ${want}`), `${line}: ${a.out}`);
    const dn = run(p.dir, "done.mjs", ["t", "--statement", s.file]);
    assert.equal(dn.status, 1, dn.out);
    assert.ok(dn.out.includes(want), `${line}: ${dn.out}`);
    assert.deepEqual(records(p.dir), before);
  }
});

test("[check.source-register.statement-passes] a statement naming a source the writer marked by a reader who wrote none of its statements, and one whose line is none with a reason, have no error of their lines", () => {
  const p = project({ sources: register(section("S-1"), section("S-2", { rows: [] })) });
  assert.equal(mark(p.dir, "S-1", "reader-b").status, 0);
  for (const line of ["S-1", "none — the task changes only the tool's messages"]) {
    const s = statement(line);
    reviewed(p, s);
    const r = task(p.dir, s);
    assert.equal(refusedLine(r.out), null, `${line}: ${r.out}`);
    assert.doesNotMatch(r.out, /Requirement-sources/, r.out);
  }
  // none with no reason after a dash is refused.
  const s = statement("none");
  reviewed(p, s);
  assert.equal(refusedLine(task(p.dir, s).out), "Requirement-sources: SOURCES_NONE_WITHOUT_REASON");
});

test("[check.source-register.line-required] the line is required only where the configuration names a register, for a version first reviewed at or after sources.from or not reviewed yet", () => {
  const sources = register(section("S-1"));
  const s = statement(null);
  const before = project({ sources, config: { sources: { file: "sources.md", from: "2026-12-02T00:00:00Z" } } });
  reviewed(before, s, "2026-12-01T10:00:00Z");
  assert.equal(refusedLine(task(before.dir, s).out), null);
  const at = project({ sources, config: { sources: { file: "sources.md", from: "2026-12-01T10:00:00Z" } } });
  reviewed(at, s, "2026-12-01T10:00:00Z");
  assert.equal(refusedLine(task(at.dir, s).out), "Requirement-sources: SOURCES_LINE_MISSING");
  const unreviewed = project({ sources, config: { sources: { file: "sources.md", from: "2026-12-02T00:00:00Z" } } });
  assert.equal(refusedLine(task(unreviewed.dir, s).out), "Requirement-sources: SOURCES_LINE_MISSING");
  const none = project({ sources, config: { sources: undefined } });
  reviewed(none, s);
  assert.doesNotMatch(task(none.dir, s).out, /Requirement-sources/);
  // sources.from is a UTC time to the second, or the configuration does not load.
  const bad = project({ sources, config: { sources: { file: "sources.md", from: "2026-12-02" } } });
  assert.throws(() => loadConfig(join(bad.dir, "ont.config.json")), /sources\.from "2026-12-02" is not a UTC time/);
});

test("[check.source-register.line-facts] the facts of each source's mark and of the line are the values their definitions give", () => {
  const text = register(section("S-1"), section("S-2"), section("S-3", { writers: "writer-a,  Reader-B " }), section("S-4"), section("S-5"), section("S-6"));
  const p = project({ sources: text });
  const cfg = loadConfig(join(p.dir, "ont.config.json"));
  const reg = parseRegister(text);
  const hashOf = (id) => sectionHash(reg.sources.find((s) => s.id === id));
  const md = readFileSync(join(p.dir, "ontology.md"), "utf8");
  const ctx = projectContext(cfg, { rows: new Set(Object.keys(parseGlossary(md).ONT)), retired: parseRetired(md, "## Retired IDs"), checks: new Set(parseChecks(CHECKS).map((c) => c.id)), tickets: [] });
  const body = (id, reader, hash, time) => `Record: source-mark\nSource: ${id}\nReader: ${reader}\nTime: ${time}\nSection-SHA-256: ${hash}\n`;
  // S-1 no mark; S-2 a sealed current mark; S-3 a sealed mark by a writer in other letters' case; S-4 a mark edited
  // by hand; S-5 a mark of an earlier section; S-6 two marks, the later of which, stale, counts.
  p.put("source-marks/a-S-2-mark.md", sealed(body("S-2", "reader-b", hashOf("S-2"), "2026-12-01T09:00:00Z")));
  p.put("source-marks/a-S-3-mark.md", sealed(body("S-3", "reader-b", hashOf("S-3"), "2026-12-01T09:00:00Z")));
  p.put("source-marks/a-S-4-mark.md", sealed(body("S-4", "reader-b", hashOf("S-4"), "2026-12-01T09:00:00Z")).replace("reader-b", "reader-c"));
  p.put("source-marks/a-S-5-mark.md", sealed(body("S-5", "reader-b", sha("an earlier section"), "2026-12-01T09:00:00Z")));
  p.put("source-marks/b-S-6-mark.md", sealed(body("S-6", "reader-b", hashOf("S-6"), "2026-12-01T09:00:00Z")));
  p.put("source-marks/a-S-6-mark.md", sealed(body("S-6", "reader-b", sha("an earlier section"), "2026-12-01T10:00:00Z")));
  const line = sourcesLineFacts(cfg, { text: "Requirement-sources: S-2, S-3 S-9,S-10\n", hash: "h", file: "f" }, { register: reg });
  const facts = registerFacts(reg, ctx, { marks: readMarks(join(p.dir, "source-marks")), line });
  const of = (id) => facts["source-states"].find((s) => s.source === id);
  const pick = (s) => ({ mark: s.mark, "reader-wrote": s["reader-wrote"], "mark-current": s["mark-current"], "named-by": s["named-by"] });
  assert.deepEqual(pick(of("S-1")), { mark: "none", "reader-wrote": false, "mark-current": false, "named-by": null });
  assert.deepEqual(pick(of("S-2")), { mark: "sealed", "reader-wrote": false, "mark-current": true, "named-by": "sources-line:given" });
  assert.deepEqual(pick(of("S-3")), { mark: "sealed", "reader-wrote": true, "mark-current": true, "named-by": "sources-line:given" });
  assert.deepEqual(pick(of("S-4")), { mark: "unsealed", "reader-wrote": false, "mark-current": true, "named-by": null });
  assert.deepEqual(pick(of("S-5")), { mark: "sealed", "reader-wrote": false, "mark-current": false, "named-by": null });
  assert.deepEqual(pick(of("S-6")), { mark: "sealed", "reader-wrote": false, "mark-current": false, "named-by": null });
  assert.deepEqual({ required: line.required, line: line.line, unknown: line.unknown, ids: line.ids }, { required: true, line: "sources", unknown: 2, ids: ["S-2", "S-3", "S-9", "S-10"] });
  // The line read: absent, empty, none with and without a reason after a dash.
  assert.deepEqual(readSourcesLine("Goal: g\n"), { line: "absent", ids: [], reasonGiven: false });
  assert.deepEqual(readSourcesLine("Requirement-sources:   \n"), { line: "absent", ids: [], reasonGiven: false });
  assert.deepEqual(readSourcesLine("Requirement-sources: none — the tool's own messages\n"), { line: "none", ids: [], reasonGiven: true });
  assert.deepEqual(readSourcesLine("Requirement-sources: none - no source\n"), { line: "none", ids: [], reasonGiven: true });
  assert.deepEqual(readSourcesLine("Requirement-sources: none\n"), { line: "none", ids: [], reasonGiven: false });
  assert.deepEqual(readSourcesLine("Requirement-sources: none because\n"), { line: "none", ids: [], reasonGiven: false });
  // A configuration that names no register requires no line.
  assert.equal(sourcesLineFacts({ ...cfg, sources: null }, { text: "", hash: "h" }, { register: reg }).required, false);
});
