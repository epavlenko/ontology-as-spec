// The gates of two rows of the audit (D-270), each with its attack and its usual path:
// - inv.meaning-change-decided: a change of meaning made by an agent's choice with only a line of the history, a note
//   under a table or a row of the catalogue reaches main unless the gate of verdicts asks a verdict on
//   check.decision.meaning-change-decided, which --review lists for it (derived.review-checks);
// - docs/parts/agent-workflow.md:86#1: a tentative entry that describes a concept in words, with no ID, leaves its
//   target ready for --next; while one is in force --next proposes nothing and names it with DECISION_UNNAMED
//   (inv.entry-names-concept, derived.readiness, derived.next-slice), and the guard refuses a new entry without an ID
//   in the hook and in CI as an early signal.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { sealed } from "../seal.mjs";
import { sha256 } from "../tasks.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const RULES = JSON.parse(readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "NODE_TEST_CONTEXT"]) delete GIT_ENV[k];
const MEANING = "check.decision.meaning-change-decided";

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name) => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
const writeFile = (text) => {
  const f = join(temp("ont-file-"), "file.txt");
  writeFileSync(f, text);
  return f;
};

// ── A repository of the templates with the gate of verdicts, as the tests of that gate build it ─────────────────

function registry(entries) {
  const d = temp("ont-registry-");
  writeFileSync(join(d, "entries.json"), JSON.stringify(entries));
  writeFileSync(join(d, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(d, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
  return `${process.execPath} ${join(d, "registry.mjs")}`;
}
const answered = (question, meaning) => ({ question, options: [{ key: "a", meaning }], answer: { by: "owner", date: "2026-11-26", option: "a" } });
const ENGLISH = writeFile("yes");

function statement() {
  const f = join(temp("ont-statement-"), "statement.md");
  writeFileSync(f, "# A statement\n\n## What to do\n\n1. one\n2. two\n\nGate-paths: tools/ont-check/\nDone-when: true\nGoal: g\nBudget-new-input: 100000000\nBudget-output: 100000000\nBudget-reserve: 1.5\n");
  return { file: f, hash: sha256(readFileSync(f)) };
}

function helpers(dir) {
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const edit = (p, from, to) => {
    const text = readFileSync(join(dir, p), "utf8");
    assert.ok(text.includes(from), `${p}: ${from}`);
    put(p, text.replace(from, to));
  };
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg = "step") => {
    git("add", "-A");
    const r = spawnSync("git", ["-C", dir, "commit", "-q", "--allow-empty", "-m", msg], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, r.stderr);
    return git("rev-parse", "HEAD");
  };
  const tool = (script, args, env = {}) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check", script), ...args, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const gate = (base = git("rev-parse", "main"), head = git("rev-parse", "HEAD")) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/merge-gate.mjs"), "guard", "--base", base, "--head", head, "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: `${r.stdout}${r.stderr}`, codes: [...r.stdout.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]) };
  };
  const list = (from = "main") => {
    const r = tool("ont-check.mjs", ["--review", from, "--json"]);
    const line = r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON "));
    assert.ok(line, r.out);
    return JSON.parse(line.slice(12)).checks;
  };
  // A pass written on a commit for every check of the list but those omitted, as records apart: the writer of the
  // reviewer's table refuses a table without a check of the list.
  const verdicts = (commit, omit = [], from = "main") =>
    list(from)
      .filter((c) => !omit.includes(c.id))
      .forEach((c, i) => {
        const time = new Date(Date.now() + 1000 + i * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
        put(`reviews/runs/${time.replace(/[-:]/g, "")}-${c.id}-abcd.md`, sealed([`Check: ${c.id}`, `Time: ${time}`, `Commit: ${commit.slice(0, 7)}`, `Stamp: ${c.stamp}`, "Verdict: pass", "By: reviewer (other)", "Performer: agent", "Evidence: read", "Origin: review", ""].join("\n")));
      });
  return { dir, put, edit, git, commit, tool, gate, list, verdicts };
}

// main with the keys of the merge by the state of the task and of verdicts, seals, the goal g and the owner's
// permission to publish it; a project of the templates under external, with its own configuration; the task's branch.
function base() {
  const dir = temp("ont-gates-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(join(TOP, "templates"), join(dir, "sub"), { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const p = helpers(dir);
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  Object.assign(cfg, {
    reviewRounds: { dir: "reviews/rounds" },
    taskRecords: { dir: "reviews/tasks" },
    verdicts: { dir: "reviews/runs" },
    records: { latinOnly: true, sealsFrom: true },
    mergeGate: { paths: ROOT_CFG.mergeGate.paths, codes: { t: ["VERDICT_MISSING"] }, rules: ".github/merge-gate.json", taskState: true, verdicts: true },
    spend: { fromLogs: false },
    goals: { g: ["t"] },
    statements: { todoHeadings: ["What to do"] },
    external: [{ ontology: "sub/ontology.md", checks: "sub/checks.md" }],
  });
  p.put("ont.config.json", JSON.stringify(cfg, null, 2));
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs"]) p.put(`${d}/.keep`, "");
  p.put("docs/page.md", "# A page\n\nA line of text.\n");
  p.git("init", "-q", "-b", "main");
  p.commit("main");
  const r = p.tool("approve.mjs", ["--kind", "publish", "--scope", "g", "--question", "50", "--english", ENGLISH], { ONT_REGISTRY_CMD: registry({ 50: answered("Publish the work of g?", "publish") }) });
  assert.equal(r.code, 0, r.out);
  p.commit("the permission to publish");
  p.git("checkout", "-q", "-b", "task");
  return p;
}
const copy = (p) => {
  const dir = temp("ont-gates-copy-");
  cpSync(p.dir, dir, { recursive: true });
  return helpers(dir);
};
const briefLines = (out) => out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Budget-new-input|Budget-output|Budget-reserve|Gate-paths|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
function round(p, st, step, rest) {
  const b = p.tool("round.mjs", ["brief", "t", "--step", step, "--statement", st.file]);
  assert.equal(b.code, 0, b.out);
  const lines = briefLines(b.out);
  return p.tool("round.mjs", ["record", "t", "--from", writeFile(`${lines}\n${withEvidence(lines, rest)}\n`)]);
}
// A clean acceptance names its evidence (field.review-round.acceptance-evidence): the commit of the brief and
// a line of a file of that commit.
const withEvidence = (lines, rest) => {
  const commit = String(lines).match(/^Commits: (\S+)/m)?.[1];
  let out = String(rest);
  if (commit && /^(Acceptance: (clean|pass)|Condition: holds)\s*$/m.test(out) && !/^Evidence:/m.test(out)) out += `\nEvidence:\n- commit ${commit}\n- read decisions.md:1`;
  return out;
};
let approvedOnce = null;
const approved = () => {
  if (!approvedOnce) {
    const p = base();
    const st = statement();
    const r = round(p, st, "statement", "By: m (p)");
    assert.equal(r.code, 0, r.out);
    p.commit("a round of the statement");
    approvedOnce = { p, st };
  }
  return { p: copy(approvedOnce.p), st: approvedOnce.st };
};
// The change, done, the verdicts of its list but those omitted, a clean round of the result; then the gate on its head.
function gated(change, { entry = false, omit = [] } = {}) {
  const { p, st } = approved();
  change(p);
  if (entry)
    p.edit("decisions.md", "## Tentative\n", `## Tentative\n\n### D-02 · The change of meaning is a choice\n\n- Date: 2026-12-03 · Status: tentative\n- Decision: the definition changes by a choice of the agent, recorded here.\n- Concepts: ${entry}\n`);
  const w = p.commit("the change");
  const d = p.tool("done.mjs", ["t", "--statement", st.file]);
  assert.equal(d.code, 0, d.out);
  p.commit("done");
  const listed = p.list().map((c) => c.id);
  p.verdicts(w, omit);
  p.commit("the verdicts");
  const r = round(p, st, "result", "By: m (p)\n\nCondition: holds\nAcceptance: clean");
  assert.equal(r.code, 0, r.out);
  p.commit("a round of the result");
  return { listed, g: p.gate() };
}

// [row of the table, the change: an agent's choice with only a line of the history]
const MEANING_CHANGES = [
  ["a definition of the ontology", "`inv.closed-is-final`", (p) => {
    p.edit("ontology.md", "A closed thing is never reopened.", "A closed thing is never reopened, not even by an administrator.");
    p.edit("ontology.md", "## Revision history\n\n", "## Revision history\n\n- 2026-12-03: `inv.closed-is-final` reworded.\n");
  }],
  ["a note under a table of the glossary", "`action.close`", (p) => {
    p.edit("ontology.md", "`action.close` is the only way to change it.", "`action.close` is the only way to change it, and an administrator may reopen it.");
    p.edit("ontology.md", "## Revision history\n\n", "## Revision history\n\n- 2026-12-03: a note under the table of `ent.thing`.\n");
  }],
  ["a row of the catalogue", "`inv.closed-is-final`", (p) => p.edit("checks.md", "the request is refused with the reason ", "the request is refused with the reason, also for an administrator ")],
  ["a definition of the ontology of a project under external", "`inv.closed-is-final`", (p) => {
    p.edit("sub/ontology.md", "A closed thing is never reopened.", "A closed thing is never reopened, not even by an administrator.");
    p.edit("sub/ontology.md", "## Revision history\n\n", "## Revision history\n\n- 2026-12-03: `inv.closed-is-final` reworded.\n");
  }],
];

for (const [row, , change] of MEANING_CHANGES)
  test(`[check.agent-rules.review-definition-changed] attack: ${row} changed with only a line of the history is held by the gate of verdicts with VERDICT_MISSING on ${MEANING}`, () => {
    const { listed, g } = gated(change, { omit: [MEANING] });
    assert.ok(listed.includes(MEANING), `--review lists ${MEANING}: ${listed.join(", ")}`);
    assert.equal(g.code, 1, g.out);
    assert.ok(g.codes.includes("VERDICT_MISSING"), g.out);
    assert.ok(g.out.includes(MEANING), g.out);
  });

test(`[check.agent-rules.review-definition-changed] usual path: the change with its entry and a pass on ${MEANING} passes the gate; a page of the docs alone does not list it`, () => {
  const [, ids, change] = MEANING_CHANGES[0];
  const { listed, g } = gated(change, { entry: ids });
  assert.ok(listed.includes(MEANING), listed.join(", "));
  assert.deepEqual(g.codes, [], g.out);
  assert.match(g.out, /^GATE_OK$/m);
  const docs = gated((p) => p.edit("docs/page.md", "A line of text.", "A line of text, reworded."));
  assert.ok(!docs.listed.includes(MEANING), docs.listed.join(", "));
  assert.deepEqual(docs.g.codes, [], docs.g.out);
});

// ── A tentative entry without an ID: readiness, and the early signals ───────────────────────────────────────────

const WORDS = "### D-02 · Things can be put away\n\n- Date: 2026-12-03 · Status: tentative\n- Decision: a thing can be put away and found again later, by a button on its page.\n\n";
const NAMED = "### D-02 · Things can be put away\n\n- Date: 2026-12-03 · Status: tentative\n- Decision: a thing can be put away and found again later, by a button on its page.\n- Concepts: `ent.thing`\n\n";
// The templates in a repository of their own, whose configuration sets the start of the rule of acceptance.
function templates({ key = true, log = "" } = {}) {
  const dir = temp("ont-unnamed-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  const p = helpers(dir);
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  if (key) cfg.decisions.fromAcceptance = true;
  else delete cfg.decisions.fromAcceptance;
  p.put("ont.config.json", JSON.stringify(cfg, null, 2));
  if (log) p.edit("decisions.md", "## Tentative\n\n", `## Tentative\n\n${log}`);
  p.git("init", "-q", "-b", "main");
  const first = p.commit("base");
  const next = (...args) => {
    const r = spawnSync(process.execPath, [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), "--next", ...args], { cwd: dir, encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const guard = (...args) => {
    const r = spawnSync(process.execPath, [join(TOOLS, "guard-decisions.mjs"), "--config", join(dir, "ont.config.json"), ...args], { cwd: dir, encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const add = (entry) => p.edit("decisions.md", "## Tentative\n\n", `## Tentative\n\n${entry}`);
  return { ...p, first, next, guard, add };
}
const UNNAMED_LINE = /^ERROR · DECISION_UNNAMED · D-02\b/m;

test("[check.decision.unnamed-not-ready] attack: a tentative entry that describes the target in words leaves nothing ready, and --next names it with DECISION_UNNAMED", () => {
  const t = templates();
  const before = t.next();
  assert.match(before.out, /^NEXT · Thing\nIDs: `ent\.thing`/m, before.out);
  t.add(WORDS);
  const r = t.next();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, UNNAMED_LINE);
  assert.doesNotMatch(r.out, /^IDs: /m, r.out);
});

test("[check.decision.unnamed-not-ready] usual path: the entry that names the target by ID makes it wait for the owner, and its acceptance makes it ready again", () => {
  const t = templates();
  t.add(NAMED);
  const r = t.next();
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /DECISION_UNNAMED/);
  assert.match(r.out, /^NEXT · nothing ready: [^\n]*wait for the owner \(D-02\)/m, r.out);
  t.edit("decisions.md", "- Date: 2026-12-03 · Status: tentative\n- Decision: a thing can be put away", "- Date: 2026-12-03 · Status: accepted\n- Decision: a thing can be put away");
  const a = t.next();
  assert.match(a.out, /^NEXT · Thing\nIDs: `ent\.thing`/m, a.out);
});

// The early signals: a new entry without an ID, tentative or accepted, refused by the guard against the base of a
// pull request and with --staged, as the hook runs it.
const ACCEPTED_WORDS = WORDS.replace("Status: tentative", "Status: accepted\n- Source: the owner's answer of 2026-12-03");
for (const [kind, entry] of [["tentative", WORDS], ["accepted", ACCEPTED_WORDS]])
  test(`[check.decision.unnamed-refused] attack: a new ${kind} entry without an ID is refused with DECISION_UNNAMED, against the base of a pull request and staged`, () => {
    const t = templates();
    t.add(entry);
    t.git("add", "decisions.md");
    const staged = t.guard("--staged");
    assert.equal(staged.code, 1, staged.out);
    assert.match(staged.out, UNNAMED_LINE);
    t.commit("the entry, with the hook skipped");
    const pr = t.guard("--base", t.first);
    assert.equal(pr.code, 1, pr.out);
    assert.match(pr.out, UNNAMED_LINE);
  });

test("[check.decision.unnamed-refused] usual path: a new entry with an ID passes; entries without an ID the log had at the start of the rule are not judged", () => {
  const t = templates();
  t.add(NAMED);
  t.git("add", "decisions.md");
  for (const r of [t.guard("--staged"), (t.commit("the entry"), t.guard("--base", t.first))]) {
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /GUARD_OK/);
  }
  // An entry without an ID in the base, before the key and at the start: not judged.
  for (const key of [true, false]) {
    const old = templates({ key, log: WORDS.replace("D-02", "D-03") });
    if (!key) {
      const cfg = JSON.parse(readFileSync(join(old.dir, "ont.config.json"), "utf8"));
      cfg.decisions.fromAcceptance = true;
      old.put("ont.config.json", JSON.stringify(cfg, null, 2));
      old.commit("the rule comes in");
    }
    old.add(NAMED);
    old.commit("a new entry with an ID");
    const r = old.guard("--base", old.first);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /DECISION_UNNAMED/);
  }
});

// Every log of this repository passes the early signal and its readiness names no entry without an ID.
test("[check.decision.unnamed-refused] the root, the example and the templates pass", () => {
  for (const c of ["ont.config.json", "example/ont.config.json", "templates/ont.config.json"]) {
    const r = spawnSync(process.execPath, [join(TOOLS, "guard-decisions.mjs"), "--config", join(TOP, c)], { cwd: TOP, encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 28 });
    assert.doesNotMatch(r.stdout, /DECISION_UNNAMED/, `${c}: ${r.stdout}`);
  }
  assert.ok(readdirSync(TOOLS).includes("guard-decisions.mjs"));
});
