// The gates of the three obligations of Reporting back (docs/parts/agent-workflow.md:109, :110, :111), task
// enforcement-gates-reporting, refused on their own step outside a pull request (D-291): a claim of a record of
// done or of an acceptance names its evidence or a label; a long unattended run handed back to another executor
// is followed by a record of the handoff; a paused task leaves a resume note on its ticket and stays paused until
// it is resumed. Each attack is a test here, beside its usual path.
// ont: field.task-result.evidence, field.review-round.acceptance-evidence, ent.reporting-record, field.reporting-record.kind, field.reporting-record.executor, field.reporting-record.ticket, field.reporting-record.note, derived.task-next, action.record-reporting
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { sha256 } from "../tasks.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "NODE_TEST_CONTEXT", "ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "ONT_GH_CMD"]) delete GIT_ENV[k];
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name) => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
const writeFile = (text) => {
  const f = join(temp("ont-rep-file-"), "file.txt");
  writeFileSync(f, text);
  return f;
};

// A project of the templates with a copy of the tool, task t approved by a clean round of its statement.
function approved() {
  const dir = temp("ont-rep-project-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  Object.assign(cfg, {
    reviewRounds: { dir: "reviews/rounds" },
    taskRecords: { dir: "reviews/tasks" },
    verdicts: { dir: "reviews/runs" },
    records: { latinOnly: true },
    mergeGate: { paths: ROOT_CFG.mergeGate.paths, codes: {}, rules: ".github/merge-gate.json" },
    spend: { fromLogs: false },
    statements: { todoHeadings: ["What to do"] },
  });
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  put("ont.config.json", JSON.stringify(cfg, null, 2));
  put(".github/merge-gate.json", readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
  for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs"]) put(`${d}/.keep`, "");
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const st = join(temp("ont-rep-statement-"), "statement.md");
  writeFileSync(st, "# A statement\n\n## What to do\n\n1. one\n\nDone-when: true\n");
  const hash = sha256(readFileSync(st));
  put("reviews/rounds/20261101T100000Z-t-statement-1.md", ["Task: t", "Step: statement-review", "Number: 1", "Time: 2026-11-01T10:00:00Z", "By: a model (a provider)", `Statement-hash: ${hash}`, ""].join("\n"));
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "approved");
  const commit = (msg = "step") => (git("add", "-A"), git("commit", "-q", "--allow-empty", "-m", msg), git("rev-parse", "HEAD"));
  const tool = (script, args, env = {}) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check", script), ...args, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const files = (sub) => readdirSync(join(dir, sub)).filter((f) => f.endsWith(".md"));
  const next = (env = {}) => tool("ont-check.mjs", ["--task", "t", "--statement", st], env).out.split("\n").find((l) => l.startsWith("NEXT t:")) ?? "";
  return { dir, put, git, commit, tool, st, hash, files, next };
}
const doneOf = (p) => p.files("reviews/tasks").filter((f) => f.endsWith("-t-done.md"));

// ── :109, a claim of a record of done names its evidence or a label ─────────────────────────────────

test("[check.task-result.evidence-named] a line of evidence that names no path, check, test, command with its result or label is refused, and no record of done is written", () => {
  const p = approved();
  const r = p.tool("done.mjs", ["t", "--statement", p.st, "--evidence", writeFile("all checks pass\n")]);
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /EVIDENCE_UNNAMED/);
  assert.match(r.out, /all checks pass/);
  assert.deepEqual(doneOf(p), []);
});

test("[check.task-result.evidence-named] the usual path: each form of evidence or a label writes the record of done", () => {
  const rows = [
    "tools/ont-check/test/x.test.mjs · passed",
    "inferred: the reader keeps the old records as history",
    "measured: 12 records read in 40 ms",
    "guessed: no project writes such a line",
    "check.task-result.evidence holds the language",
    "node --test tools/ont-check/test/x.test.mjs · pass",
    "the reader at tools/ont-check/tasks.mjs:284 reads it",
  ];
  for (const line of rows) {
    const p = approved();
    const r = p.tool("done.mjs", ["t", "--statement", p.st, "--evidence", writeFile(`${line}\n`)]);
    assert.equal(r.code, 0, `${line}: ${r.out}`);
    assert.equal(doneOf(p).length, 1, line);
  }
});

// ── :109, a verdict of acceptance names its evidence ───────────────────────────────────────────────

// A record of done on the head, committed, and the brief of the first round of the result.
function briefed(setup = null) {
  const p = approved();
  if (setup) (setup(p), p.commit("files of the repository"));
  const head = p.git("rev-parse", "HEAD");
  p.put("reviews/tasks/20261101T101000Z-t-done.md", ["Record: done", "Task: t", `Commit: ${head}`, `Statement-hash: ${p.hash}`, "Time: 2026-11-01T10:10:00Z", "Checks:", "- true · pass", ""].join("\n"));
  p.commit("done");
  const b = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", p.st]);
  assert.equal(b.code, 0, b.out);
  const lines = b.out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
  const record = (rest, triage = null) => p.tool("round.mjs", ["record", "t", "--from", writeFile(`${lines}\n${rest}\n`), ...(triage ? ["--triage", writeFile(triage)] : [])]);
  return { p, head, record };
}
const rounds = (p) => p.files("reviews/rounds").filter((f) => f.includes("-t-result-"));

test("[check.review-round.acceptance-evidence] an acceptance clean with no evidence, and a finding of a refused acceptance with no evidence or label, are refused and no round is written", () => {
  const a = briefed();
  const r = a.record("By: m (p)\n\nCondition: not yet\nAcceptance: clean");
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /ACCEPTANCE_EVIDENCE/);
  assert.deepEqual(rounds(a.p), []);
  const held = a.record("By: m (p)\n\nCondition: holds\nAcceptance: clean");
  assert.match(held.out, /ACCEPTANCE_EVIDENCE/);
  // A commit and nothing the reviewer ran, read or took from the executor's run.
  const commitOnly = a.record(`By: m (p)\n\nCondition: not yet\nAcceptance: clean\nEvidence:\n- commit ${a.head}`);
  assert.match(commitOnly.out, /ACCEPTANCE_EVIDENCE/);
  // The executor's run on another commit.
  const other = a.record(`By: m (p)\n\nCondition: not yet\nAcceptance: clean\nEvidence:\n- commit ${a.head}\n- run ci ont-check · success on ${"0".repeat(40)}`);
  assert.match(other.out, /ACCEPTANCE_EVIDENCE/);
  const refused = a.record("By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change", "item one unmet · usual path: the executor records done\n");
  assert.notEqual(refused.code, 0, refused.out);
  assert.match(refused.out, /ACCEPTANCE_EVIDENCE/);
  assert.deepEqual(rounds(a.p), []);
});

test("[check.review-round.acceptance-evidence] the usual path: an acceptance with its commit and the reviewer's command, the executor's run on that commit or a place read, and a refused finding with evidence, are written", () => {
  const forms = (head) => [`- ran node --test tools/ont-check/test/x.test.mjs · pass`, `- run ci ont-check 123 · success on ${head}`, "- read tools/ont-check/tasks.mjs:284"];
  for (const i of [0, 1, 2]) {
    const a = briefed();
    const r = a.record(`By: m (p)\n\nCondition: not yet\nAcceptance: clean\nEvidence:\n- commit ${a.head.slice(0, 12)}\n${forms(a.head)[i]}`);
    assert.equal(r.code, 0, r.out);
    const text = readFileSync(join(a.p.dir, "reviews/rounds", rounds(a.p)[0]), "utf8");
    assert.match(text, /^Acceptance: clean$/m);
    assert.match(text, new RegExp(`^- evidence of acceptance: commit ${a.head.slice(0, 12)}$`, "m"));
  }
  const a = briefed();
  const r = a.record("By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change · tools/ont-check/tasks.mjs:284 reads no such record", "item one unmet · usual path: the executor records done\n");
  assert.equal(r.code, 0, r.out);
  const b = briefed();
  const label = b.record("By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change · inferred: the diff has no writer", "item one unmet · usual path: the executor records done\n");
  assert.equal(label.code, 0, label.out);
});

// ── :110, a long unattended run handed back to another executor ────────────────────────────────────

test("[check.reporting-record.handoff-required] a long unattended run of executor A followed by a step of executor B with no record of handoff: --task names the handoff, brief and done refuse", () => {
  const p = approved();
  const a = { ONT_EXECUTOR_SESSIONS: "sess-a1" };
  const b = { ONT_EXECUTOR_SESSIONS: "sess-b1" };
  const u = p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], a);
  assert.equal(u.code, 0, u.out);
  p.commit("unattended");
  assert.match(p.next(b), /handoff/);
  const d = p.tool("done.mjs", ["t", "--statement", p.st], b);
  assert.notEqual(d.code, 0, d.out);
  assert.match(d.out, /handoff/);
  assert.deepEqual(doneOf(p), []);
});

test("[check.reporting-record.handoff-required] the usual path: with the record of handoff work goes on; the same executor, a new session of it and a short handoff with no unattended run need none", () => {
  const p = approved();
  const a = { ONT_EXECUTOR_SESSIONS: "sess-a1" };
  assert.equal(p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], a).code, 0);
  p.commit("unattended");
  // The same executor, and a new session of it, which keeps its earlier sessions in its list.
  assert.match(p.next(a), /executor works/);
  assert.match(p.next({ ONT_EXECUTOR_SESSIONS: "sess-a1, sess-a2" }), /executor works/);
  // Executor B records the handoff: its trail is attached to the ticket, named in words.
  const b = { ONT_EXECUTOR_SESSIONS: "sess-b1" };
  const refusedTrail = p.tool("task-record.mjs", ["t", "handoff", "--ticket", "issues/0007-t.md", "--branch", "protocol/t"], b);
  assert.notEqual(refusedTrail.code, 0, refusedTrail.out);
  const h = p.tool("task-record.mjs", ["t", "handoff", "--ticket", "issues/0007-t.md", "--branch", "protocol/t", "--trail", "the decision trail is a comment on the ticket"], b);
  assert.equal(h.code, 0, h.out);
  p.commit("handoff");
  assert.match(p.next(b), /executor works/);
  assert.equal(p.tool("done.mjs", ["t", "--statement", p.st], b).code, 0);
  // A short handoff of a step with no unattended run.
  const q = approved();
  assert.match(q.next({ ONT_EXECUTOR_SESSIONS: "sess-c1" }), /executor works/);
  assert.equal(q.tool("done.mjs", ["t", "--statement", q.st], { ONT_EXECUTOR_SESSIONS: "sess-c1" }).code, 0);
});

// ── :111, a paused task leaves its resume note on the ticket ───────────────────────────────────────

const NOTE = ["--ticket", "issues/0007-t.md", "--branch", "protocol/t", "--done", "items 1 and 2, their tests pass", "--open", "item 3", "--first", "write the test of item 3"];

test("[check.reporting-record.resume-note] a paused task with no resume note: --task names the note, done refuses; a note with no ticket or no first action is refused; with the note and no resume the task stays paused", () => {
  const p = approved();
  const pause = p.tool("task-record.mjs", ["t", "pause", "--by", "the owner", "--source", "the owner stopped the task on 2026-11-01"]);
  assert.equal(pause.code, 0, pause.out);
  p.commit("pause");
  assert.match(p.next(), /resume note/);
  const d = p.tool("done.mjs", ["t", "--statement", p.st]);
  assert.notEqual(d.code, 0, d.out);
  assert.match(d.out, /paused/);
  const noTicket = NOTE.slice(2);
  assert.notEqual(p.tool("task-record.mjs", ["t", "resume-note", ...noTicket]).code, 0);
  const noFirst = NOTE.slice(0, -2);
  assert.notEqual(p.tool("task-record.mjs", ["t", "resume-note", ...noFirst]).code, 0);
  assert.equal(p.tool("task-record.mjs", ["t", "resume-note", ...NOTE]).code, 0);
  p.commit("note");
  assert.match(p.next(), /paused/);
  assert.notEqual(p.tool("done.mjs", ["t", "--statement", p.st]).code, 0);
  assert.deepEqual(doneOf(p), []);
});

test("[check.reporting-record.resume-note] the usual path: a pause, the note with its four fields on the ticket, then an explicit resume: the work goes on and done is written", () => {
  const p = approved();
  assert.equal(p.tool("task-record.mjs", ["t", "pause", "--by", "the thread of the goal", "--source", "the goal stopped on 2026-11-01"]).code, 0);
  // No resume before the note.
  assert.notEqual(p.tool("task-record.mjs", ["t", "resume", "--by", "the owner"]).code, 0);
  assert.equal(p.tool("task-record.mjs", ["t", "resume-note", ...NOTE]).code, 0);
  assert.equal(p.tool("task-record.mjs", ["t", "resume", "--by", "the owner"]).code, 0);
  p.commit("resumed");
  assert.match(p.next(), /executor works/);
  assert.equal(p.tool("done.mjs", ["t", "--statement", p.st]).code, 0);
  assert.equal(doneOf(p).length, 1);
  const ok = p.tool("ont-check.mjs", []);
  assert.doesNotMatch(ok.out, /reviews\/tasks\/.*(pause|resume|unattended|handoff).*(malformed|not spend)/);
});

test("[check.reporting-record.resume-note] the records of reporting are sealed, read with their form, and a record of a kind out of form cannot be read", () => {
  const p = approved();
  assert.equal(p.tool("task-record.mjs", ["t", "pause", "--by", "the owner", "--source", "a stop"]).code, 0);
  const f = p.files("reviews/tasks").find((x) => x.endsWith("-t-pause.md"));
  assert.ok(f, "the record of the pause is written");
  const text = readFileSync(join(p.dir, "reviews/tasks", f), "utf8");
  assert.match(text, /^Record: pause$/m);
  p.put("reviews/tasks/20261101T120000Z-t-resume-note.md", "Record: resume-note\nTask: t\nTime: 2026-11-01T12:00:00Z\n");
  p.commit("a note out of form");
  assert.match(p.next(), /correct|cannot be read|unreadable|resume-note/i);
  assert.ok(existsSync(join(p.dir, "reviews/tasks", f)));
});

// ── Result round 1: the classes its findings named, each held whole ────────────────────────────────

// Class "valid evidence forms rejected": a file at the root, with or without its line, a test's file alone, and
// the evidence of a finding of a refused acceptance, are evidence as a nested path is; a claim with none is not.
test("[check.task-result.evidence-named] every form of a path names evidence, at the root or nested, with or without a line, a test's file alone, in done and in a refused finding", async () => {
  const { evidenceNamed } = await import("../review-rounds.mjs");
  const named = [
    "ontology.md:12",
    "README.md",
    "ontology.md defines the field",
    "the row at checks.md:40 holds it",
    "`ontology.md:12`",
    "gates-reporting.test.mjs · passed",
    "the test gates-reporting.test.mjs covers it",
    "tools/ont-check/tasks.mjs",
    "tools/ont-check/tasks.mjs:284",
    "package.json names the script",
  ];
  for (const line of named) assert.equal(evidenceNamed(line), true, line);
  for (const line of ["all checks pass", "works fine.", "version 1.2 is good", "e.g. the reader keeps it", "it is done"]) assert.equal(evidenceNamed(line), false, line);
  for (const line of ["ontology.md:12", "README.md", "gates-reporting.test.mjs · passed"]) {
    const p = approved();
    const r = p.tool("done.mjs", ["t", "--statement", p.st, "--evidence", writeFile(`${line}\n`)]);
    assert.equal(r.code, 0, `${line}: ${r.out}`);
    assert.equal(doneOf(p).length, 1, line);
  }
  const a = briefed();
  const r = a.record("By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change · ontology.md:397 defines no such field", "item one unmet · usual path: the executor records done\n");
  assert.equal(r.code, 0, r.out);
});

// Class "valid evidence forms rejected", round 2: a path is evidence because it is a file of the repository, not
// because of its shape. Files of several languages and with no extension at the root, nested files with no
// extension, with and without a line, pass the real done.mjs and the finding of a refused acceptance; prose that
// names no file of the repository is refused; the forms that passed before still pass.
const REPO_FILES = ["main.go", "lib.rs", "schema.sql", "Makefile", "LICENSE", "Dockerfile", "bin/run", "src/cmd/serve", "deploy/hooks/post-merge"];
const putRepoFiles = (p) => REPO_FILES.forEach((f) => p.put(f, "line one\nline two\n"));
test("[check.task-result.evidence-named] a file of the repository is evidence whatever its extension or none, at the root or nested, with or without a line, in done and in a refused finding; prose is not", () => {
  const forms = ["main.go:1", "main.go", "lib.rs:2", "schema.sql", "Makefile:1", "Makefile", "LICENSE:1", "LICENSE", "the image is built by Dockerfile:1", "bin/run:2", "bin/run", "`src/cmd/serve:1`", "deploy/hooks/post-merge holds the hook", "ontology.md:12", "tools/ont-check/tasks.mjs", "gates-reporting.test.mjs · passed"];
  const p = approved();
  putRepoFiles(p);
  p.commit("files of the repository");
  const r = p.tool("done.mjs", ["t", "--statement", p.st, "--evidence", writeFile(`${forms.join("\n")}\n`)]);
  assert.equal(r.code, 0, r.out);
  assert.equal(doneOf(p).length, 1);
  const prose = ["all checks pass", "it is done", "version 1.2 is good", "and/or either way", "the run works"];
  const q = approved();
  putRepoFiles(q);
  q.commit("files of the repository");
  const bare = q.tool("done.mjs", ["t", "--statement", q.st, "--evidence", writeFile(`${prose.join("\n")}\n`)]);
  assert.notEqual(bare.code, 0, bare.out);
  assert.match(bare.out, /ERROR · EVIDENCE_UNNAMED/);
  for (const l of prose) assert.ok(bare.out.includes(l), l);
  assert.deepEqual(doneOf(q), []);
  for (const ev of ["main.go:1", "Makefile", "bin/run:2", "src/cmd/serve"]) {
    const a = briefed(putRepoFiles);
    const rec = a.record(`By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change · ${ev}`, "item one unmet · usual path: the executor records done\n");
    assert.equal(rec.code, 0, `${ev}: ${rec.out}`);
    assert.equal(rounds(a.p).length, 1, ev);
  }
  const a = briefed(putRepoFiles);
  const rec = a.record("By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change · the run works", "item one unmet · usual path: the executor records done\n");
  assert.match(rec.out, /ACCEPTANCE_EVIDENCE/);
  assert.deepEqual(rounds(a.p), []);
});

// Class "commit-file evidence bypassed by shape", narrow round 3: where the commit of the record can be looked up,
// a path is evidence only when it is a file of its tree; a path of any shape the old patterns took, nested or at
// the root, with a line, quoted or with "./", or a file of the working copy never committed, is no evidence, through
// both writers, the real done.mjs and the finding of a refused acceptance of round.mjs record. A test's file named
// alone is evidence when a file of the tree has that name.
const MISSING = ["never-created/no-such-evidence.rs:1", "never-created/no-such-evidence.rs", "src/gone/old.mjs:12", "`docs/removed.md:3`", "./tools/ont-check/no-such.mjs", "NOTES.md", "missing.json:4", "renamed.test.mjs", "the reader at lib/old-name.ts:9 reads it", "uncommitted.md:1"];
test("[check.task-result.evidence-named] a path that is no file of the tree of the commit of the record is no evidence, whatever its shape, in done and in a refused finding; a test's file alone is, by its name in the tree", () => {
  for (const ev of MISSING) {
    const p = approved();
    p.put("uncommitted.md", "a file of the working copy, never committed\n");
    const r = p.tool("done.mjs", ["t", "--statement", p.st, "--evidence", writeFile(`${ev}\n`)]);
    assert.notEqual(r.code, 0, `${ev}: ${r.out}`);
    assert.match(r.out, /ERROR · EVIDENCE_UNNAMED/, ev);
    assert.deepEqual(doneOf(p), [], ev);
    const a = briefed();
    a.p.put("uncommitted.md", "a file of the working copy, never committed\n");
    const rec = a.record(`By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change · ${ev}`, "item one unmet · usual path: the executor records done\n");
    assert.notEqual(rec.code, 0, `${ev}: ${rec.out}`);
    assert.match(rec.out, /ACCEPTANCE_EVIDENCE/, ev);
    assert.deepEqual(rounds(a.p), [], ev);
  }
  const p = approved();
  p.put("tools/ont-check/test/kept.test.mjs", "// a test\n");
  p.commit("a test");
  const r = p.tool("done.mjs", ["t", "--statement", p.st, "--evidence", writeFile("the test kept.test.mjs covers it\n")]);
  assert.equal(r.code, 0, r.out);
  assert.equal(doneOf(p).length, 1);
});

// Class "missing handoff identity permits work": with a long unattended run outstanding, a step that names no
// session of its executor does not pass for the same executor; with no run outstanding, work goes as before.
test("[check.reporting-record.handoff-required] an outstanding long unattended run and no sessions of the executor of the step: --task names the handoff, done refuses; with no run, no sessions are needed", () => {
  const p = approved();
  assert.equal(p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], { ONT_EXECUTOR_SESSIONS: "sess-a" }).code, 0);
  p.commit("unattended");
  assert.match(p.next(), /handoff/);
  assert.doesNotMatch(p.next(), /executor works/);
  const d = p.tool("done.mjs", ["t", "--statement", p.st]);
  assert.notEqual(d.code, 0, d.out);
  assert.deepEqual(doneOf(p), []);
  const q = approved();
  assert.match(q.next(), /executor works/);
  assert.equal(q.tool("done.mjs", ["t", "--statement", q.st]).code, 0);
});

// Class "new unattended record supersedes an unfulfilled handoff": a new long run of another executor is refused
// while the run before it is not handed off, the next action stays the handoff, and the reader keeps the earlier
// run outstanding whatever later runs follow it.
test("[check.reporting-record.handoff-required] a new long unattended run of another executor before the handoff is refused, the next action stays the handoff, and the reader keeps the earlier run outstanding", async () => {
  const p = approved();
  const a = { ONT_EXECUTOR_SESSIONS: "sess-a" };
  const b = { ONT_EXECUTOR_SESSIONS: "sess-b" };
  assert.equal(p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], a).code, 0);
  p.commit("unattended");
  assert.match(p.next(b), /handoff/);
  const u = p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], b);
  assert.notEqual(u.code, 0, u.out);
  assert.equal(p.files("reviews/tasks").filter((f) => f.endsWith("-t-unattended.md")).length, 1);
  p.commit("after the attempt");
  assert.match(p.next(b), /handoff/);
  assert.notEqual(p.tool("done.mjs", ["t", "--statement", p.st], b).code, 0);
  // The same executor starts its next run, and after the handoff the recipient starts its own.
  assert.equal(p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], { ONT_EXECUTOR_SESSIONS: "sess-a, sess-a2" }).code, 0);
  assert.equal(p.tool("task-record.mjs", ["t", "handoff", "--ticket", "issues/0007-t.md", "--branch", "protocol/t", "--trail", "a comment on the ticket"], b).code, 0);
  assert.equal(p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], b).code, 0);
  p.commit("handed off");
  assert.match(p.next(b), /executor works/);
  assert.match(p.next(a), /handoff/);
  // The reader: two runs of different executors with no handoff between them leave the first outstanding.
  const { reportingNext } = await import("../tasks.mjs");
  const run = (t, ex) => ({ kind: "unattended", task: "t", time: t, file: `${t}-t-unattended.md`, executor: ex, ticket: "issues/0007-t.md" });
  const records = [run("2026-11-01T10:00:00Z", ["sess-a"]), run("2026-11-01T11:00:00Z", ["sess-b"])];
  assert.equal(reportingNext({ reporting: { records, sessions: ["sess-b"] }, task: "t" })?.branch, "handoff");
});

// Class "refusal diagnostics incompatible with step proofs": the refusal of each gate of Reporting back, as its
// writer prints it, is read by the reader of the writer of gate proofs as the own diagnostic of that gate, with
// the codes the configuration gives the task.
test("[check.task-result.evidence-named] each refusal of the gates of Reporting back gives the own diagnostic of its gate, as the reader of gate proofs reads it", async () => {
  const { loadConfig } = await import("../lib.mjs");
  const { withinWrong, diagnostics } = await import("../gate-record.mjs");
  const cfg = loadConfig(join(TOP, "ont.config.json"));
  const gates = cfg.mergeGate.gates["enforcement-gates-reporting"] ?? [];
  const allCodes = [...new Set(Object.values(cfg.mergeGate.codes).flat())];
  const outputs = [];
  {
    const p = approved();
    outputs.push(["evidence", "done with a bare claim", p.tool("done.mjs", ["t", "--statement", p.st, "--evidence", writeFile("all checks pass\n")])]);
    const a = briefed();
    outputs.push(["evidence", "an acceptance clean with no evidence", a.record("By: m (p)\n\nCondition: not yet\nAcceptance: clean")]);
    outputs.push(["evidence", "a refused finding with no evidence", a.record("By: m (p)\n\nCondition: not yet\nAcceptance: refused. Item 1 is not done.\n- item one unmet · important · change", "item one unmet · usual path: the executor records done\n")]);
  }
  {
    const p = approved();
    const b = { ONT_EXECUTOR_SESSIONS: "sess-b" };
    p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], { ONT_EXECUTOR_SESSIONS: "sess-a" });
    p.commit("unattended");
    outputs.push(["handoff", "done of another executor", p.tool("done.mjs", ["t", "--statement", p.st], b)]);
    outputs.push(["handoff", "a brief of another executor", p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", p.st], b)]);
    outputs.push(["handoff", "a new run of another executor", p.tool("task-record.mjs", ["t", "unattended", "--ticket", "issues/0007-t.md"], b)]);
  }
  {
    const p = approved();
    p.tool("task-record.mjs", ["t", "pause", "--by", "the owner", "--source", "a stop"]);
    p.commit("pause");
    outputs.push(["pause", "done of a task paused with no note", p.tool("done.mjs", ["t", "--statement", p.st])]);
    outputs.push(["pause", "a brief of a task paused with no note", p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", p.st])]);
    p.tool("task-record.mjs", ["t", "resume-note", ...NOTE]);
    p.commit("note");
    outputs.push(["pause", "done of a task paused with its note", p.tool("done.mjs", ["t", "--statement", p.st])]);
  }
  for (const [within, what, r] of outputs) {
    assert.notEqual(r.code, 0, `${what}: ${r.out}`);
    assert.equal(withinWrong({ log: r.out, gates, within, allCodes, what }), null, `${what}: ${r.out}`);
    assert.ok(diagnostics(r.out, allCodes).length, `${what}: ${r.out}`);
  }
});
