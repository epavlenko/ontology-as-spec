// The gate of rule.commit-finished-work at the record of done (D-280): done.mjs refuses, with the code
// DONE_NOT_COMMITTED, work not committed in the working tree, and, for a statement that names its own paths,
// a commit of the task with a path outside its lines Paths: and Gate-paths:; a project whose
// log holds an entry in force overriding the rule is not refused. Each path of the usual work is one test,
// its variants the rows of its table (rule.check-not-redundant); the attacks and the usual passes are rows
// of the same tables. Written before the code: on the base every row that expects a refusal fails.
// ont: rule.commit-finished-work, action.record-done, field.task-statement.paths, rule.departure-by-entry, inv.departure-well-formed, derived.in-force
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { sha256 } from "../tasks.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "NODE_TEST_CONTEXT", "ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "ONT_GH_CMD"]) delete GIT_ENV[k];
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name) => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
const APPROVED = "2026-11-01T10:00:00Z";
const CODE = /DONE_NOT_COMMITTED/;

// A project: the templates with a copy of the tool and the directories of records, in a repository whose
// root is the project's, or one directory above it (`sub`), with one commit on main and the task's work on
// a branch of its own.
// pathsFrom: a UTC time; the configuration of main sets taskRecords.pathsFrom, brought in by the first commit of
// main, committed at that time, so that a statement first approved after it must name its own paths.
function project({ sub = false, pathsFrom = null } = {}) {
  const dir = temp("ont-gdc-");
  const rel = sub ? "sub" : "";
  const base = join(dir, rel);
  cpSync(join(TOP, "templates"), base, { recursive: true });
  cpSync(TOOLS, join(base, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const cfg = JSON.parse(readFileSync(join(base, "ont.config.json"), "utf8"));
  Object.assign(cfg, { reviewRounds: { dir: "reviews/rounds" }, taskRecords: { dir: "reviews/tasks", ...(pathsFrom ? { pathsFrom: true } : {}) }, records: { latinOnly: true } });
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const at = (p) => (rel ? `${rel}/${p}` : p);
  put(at("ont.config.json"), JSON.stringify(cfg, null, 2));
  for (const d of ["reviews/rounds", "reviews/tasks"]) put(at(`${d}/.keep`), "");
  put("root-note.txt", "a file at the root of the repository\n");
  put(".gitignore", "*.log\n");
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git("init", "-q", "-b", "main");
  git("add", "-A");
  const dated = pathsFrom ? { ...GIT_ENV, GIT_COMMITTER_DATE: pathsFrom, GIT_AUTHOR_DATE: pathsFrom } : GIT_ENV;
  assert.equal(spawnSync("git", ["-C", dir, "commit", "-q", "-m", "main"], { encoding: "utf8", env: dated }).status, 0);
  git("checkout", "-q", "-b", "work");
  const commit = (msg = "step") => (git("add", "-A"), git("commit", "-q", "--allow-empty", "-m", msg), git("rev-parse", "HEAD"));
  const done = (st) => {
    const r = spawnSync(process.execPath, [join(base, "tools/ont-check/done.mjs"), "t", "--statement", st.file, "--config", join(base, "ont.config.json")], { cwd: base, encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const records = () => readdirSync(join(base, "reviews/tasks")).filter((f) => f.endsWith("-t-done.md"));
  return { dir, at, put, git, commit, done, records };
}

// A statement outside the repository, with its own paths and gate paths where given.
function statement({ paths = null, gatePaths = null } = {}) {
  const f = join(temp("ont-gdc-statement-"), "statement.md");
  writeFileSync(f, `# A statement\n\n## What to do\n\n1. one\n2. two\n\n${paths !== null ? `Paths: ${paths}\n` : ""}${gatePaths ? `Gate-paths: ${gatePaths}\n` : ""}Done-when: true\n`);
  return { file: f, hash: sha256(readFileSync(f)) };
}
// A clean round of the review of the statement at a time, written as records were before the writers, committed.
const cleanRound = (task, hash, time) => ["Task: " + task, "Step: statement-review", "Number: 1", `Time: ${time}`, "By: a model (a provider)", `Statement-hash: ${hash}`, ""].join("\n");
function approved(p, st, time = APPROVED) {
  p.put(p.at(`reviews/rounds/${time.replace(/[-:]/g, "")}-t-statement-1.md`), cleanRound("t", st.hash, time));
  p.commit("approved");
}

// Path (a): an executor writes done with work it forgot to commit, at the root and where the configuration
// is not at the root, under a statement with no line Paths:.
test("[check.task-result.uncommitted-work] done refuses work not committed in the working tree, at the root and below it, and records done on a clean tree, an ignored file or records of the process alone", async (t) => {
  const rows = [
    { name: "a clean tree", act: () => {}, refused: false },
    { name: "a tracked file changed", act: (p, f) => p.put(f, "changed\n"), refused: true },
    { name: "a change added to the index", act: (p, f) => (p.put(f, "staged\n"), p.git("add", f)), refused: true },
    { name: "a file not tracked", act: (p, f) => p.put(`${f}.new`, "new\n"), refused: true, file: (f) => `${f}.new` },
    { name: "a file removed", act: (p, f) => rmSync(join(p.dir, f)), refused: true },
    { name: "a file .gitignore ignores", act: (p, f) => p.put(`${f}.log`, "ignored\n"), refused: false },
    {
      name: "a record of the process not committed",
      act: (p) => p.put(p.at(`reviews/rounds/20261101T110000Z-u-statement-1.md`), cleanRound("u", "0".repeat(64), "2026-11-01T11:00:00Z")),
      refused: false,
    },
  ];
  for (const sub of [false, true])
    for (const where of sub ? ["root", "sub"] : ["root"])
      for (const row of rows)
        await t.test(`${row.name}, ${sub ? `the configuration below the root, the edit ${where === "root" ? "at the root" : "below it"}` : "the configuration at the root"}`, () => {
          const p = project({ sub });
          const st = statement();
          approved(p, st);
          const f = where === "root" ? "root-note.txt" : p.at("ontology.md");
          row.act(p, f);
          const r = p.done(st);
          if (row.refused) {
            assert.equal(r.code, 1, r.out);
            assert.match(r.out, CODE);
            assert.ok(r.out.includes(row.file ? row.file(f) : f), r.out);
            assert.deepEqual(p.records(), []);
          } else {
            assert.equal(r.code, 0, r.out);
            assert.doesNotMatch(r.out, CODE);
            assert.equal(p.records().length, 1);
          }
        });
});

// Path (b): an executor writes done after `git add -A` swept another agent's file into a commit of the task, or
// changed it in the resolution of a merge of main; and, where the configuration of main sets
// taskRecords.pathsFrom, a statement first approved after it that names no own paths.
test("[check.task-result.foreign-files] done refuses a commit of the task with a path outside its own paths and gate paths, every commit counted, under a statement that names its own paths", async (t) => {
  const rows = [
    {
      name: "every file of every commit within Paths: and Gate-paths:",
      st: { paths: "help/ ontology.md", gatePaths: "tools/ont-check/README.md" },
      work: (p) => (p.put("help/page.md", "own\n"), p.put("ontology.md", `${readFileSync(join(p.dir, "ontology.md"), "utf8")}\n`), p.put("tools/ont-check/README.md", "gate\n"), p.commit("own")),
      refused: false,
    },
    {
      name: "another agent's file in the last commit",
      st: { paths: "help/" },
      work: (p) => (p.put("help/page.md", "own\n"), p.commit("own"), p.put("other-agent.txt", "theirs\n"), p.put("help/page.md", "own 2\n"), p.commit("git add -A")),
      refused: true,
      names: "other-agent.txt",
    },
    {
      name: "another agent's file added by one commit and removed by the next",
      st: { paths: "help/" },
      work: (p) => (p.put("help/page.md", "own\n"), p.put("other-agent.txt", "theirs\n"), p.commit("git add -A"), rmSync(join(p.dir, "other-agent.txt")), p.commit("removed")),
      refused: true,
      names: "other-agent.txt",
    },
    {
      name: "another agent's file under a statement with no line Paths:, named on a line NOTE",
      st: {},
      work: (p) => (p.put("other-agent.txt", "theirs\n"), p.commit("git add -A")),
      refused: false,
      note: /^NOTE the statement names no line Paths:/m,
    },
    {
      name: "a statement with no line Paths: first approved after taskRecords.pathsFrom reached main",
      pathsFrom: "2026-10-01T00:00:00Z",
      st: {},
      work: (p) => (p.put("help/page.md", "own\n"), p.commit("own")),
      refused: true,
      names: "Paths:",
    },
    {
      name: "a statement with no line Paths: first approved before taskRecords.pathsFrom reached main, named on a line NOTE",
      pathsFrom: "2026-11-15T00:00:00Z",
      st: {},
      work: (p) => (p.put("other-agent.txt", "theirs\n"), p.commit("git add -A")),
      refused: false,
      note: /^NOTE the statement names no line Paths:/m,
    },
    {
      name: "every file within Paths: under taskRecords.pathsFrom",
      pathsFrom: "2026-10-01T00:00:00Z",
      st: { paths: "help/" },
      work: (p) => (p.put("help/page.md", "own\n"), p.commit("own")),
      refused: false,
    },
    {
      name: "another agent's file changed only by the resolution of a merge of main",
      st: { paths: "help/" },
      work: (p) => {
        p.put("help/page.md", "own\n");
        p.commit("own");
        p.git("checkout", "-q", "main");
        p.put("main-work.txt", "main moved on\n");
        p.commit("main moves on");
        p.git("checkout", "-q", "work");
        p.git("merge", "-q", "--no-ff", "--no-commit", "main");
        p.put("root-note.txt", "changed in the merge alone\n");
        p.commit("merge main");
      },
      refused: true,
      names: "root-note.txt",
    },
    {
      name: "an ordinary merge of main that brings main's files",
      st: { paths: "help/" },
      work: (p) => {
        p.put("help/page.md", "own\n");
        p.commit("own");
        p.git("checkout", "-q", "main");
        p.put("main-work.txt", "main moved on\n");
        p.commit("main moves on");
        p.git("checkout", "-q", "work");
        p.git("merge", "-q", "--no-ff", "--no-edit", "main");
      },
      refused: false,
    },
  ];
  for (const row of rows)
    await t.test(row.name, () => {
      const p = project({ pathsFrom: row.pathsFrom ?? null });
      const st = statement(row.st);
      approved(p, st);
      row.work(p);
      const r = p.done(st);
      if (row.refused) {
        assert.equal(r.code, 1, r.out);
        assert.match(r.out, CODE);
        assert.ok(r.out.includes(row.names), r.out);
        assert.deepEqual(p.records(), []);
      } else {
        assert.equal(r.code, 0, r.out);
        if (row.note) assert.match(r.out, row.note);
        assert.equal(p.records().length, 1);
      }
    });
});

// Path (c): a project that departs from the rule writes done with work not committed.
const entry = (n, lines, status = "accepted") => `### D-${n} · An entry\n\n- Date: 2026-11-01 · Status: ${status}\n${lines.map((l) => `- ${l}\n`).join("")}- Decision: agents leave commits to the owner.\n- Why: the owner commits.\n\n`;
test("[check.task-result.departure-commit] done records with a note under an entry in force that overrides the rule, and refuses under one superseded, one that extends it and a tentative one", async (t) => {
  const rows = [
    { name: "no entry departs", entries: [], refused: true },
    { name: "an accepted entry in force overrides the rule", entries: [entry("02", ["Layer: process", "Overrides: `rule.commit-finished-work`"])], refused: false, note: "D-02" },
    {
      name: "the overriding entry superseded by a later accepted one",
      entries: [entry("02", ["Layer: process", "Overrides: `rule.commit-finished-work`"]), entry("03", ["Supersedes: D-02"])],
      refused: true,
    },
    { name: "an accepted entry extends the rule", entries: [entry("02", ["Layer: process", "Extends: `rule.commit-finished-work`"])], refused: true },
    { name: "a tentative entry overrides the rule", entries: [entry("02", ["Layer: process", "Overrides: `rule.commit-finished-work`"], "tentative")], refused: true },
  ];
  for (const row of rows)
    await t.test(row.name, () => {
      const p = project();
      const log = readFileSync(join(p.dir, "decisions.md"), "utf8");
      p.put("decisions.md", log.replace("## Tentative", `${row.entries.join("")}## Tentative`));
      const st = statement({ paths: "help/ decisions.md" });
      approved(p, st);
      p.put("help/page.md", "not committed\n");
      const r = p.done(st);
      if (row.refused) {
        assert.equal(r.code, 1, r.out);
        assert.match(r.out, CODE);
        assert.deepEqual(p.records(), []);
      } else {
        assert.equal(r.code, 0, r.out);
        assert.match(r.out, new RegExp(`^NOTE .*${row.note}.*help/page\\.md`, "m"));
        assert.equal(p.records().length, 1);
      }
    });
});
