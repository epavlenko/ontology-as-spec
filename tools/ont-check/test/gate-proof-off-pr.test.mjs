// A gate proof of a step of the tool outside a pull request (D-270): after the merge of a task whose gate refuses
// at --next, gate-record.mjs proof --step next runs the step on main and records a refusal only with a code of that
// gate's and none of another's on a line of diagnostics, and a pass only on an ordinary run of the step; the reader
// of the records takes `step next` as it takes `pr N` and `push <ref>`. The variants are rows of one table.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { gateProofOf, parseTaskRecords, sha256 } from "../tasks.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const RULES = JSON.parse(readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "NODE_TEST_CONTEXT"]) delete GIT_ENV[k];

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
  const config = (change) => {
    const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    change(cfg);
    put("ont.config.json", JSON.stringify(cfg, null, 2));
  };
  return { dir, put, edit, git, commit, tool, config };
}

const briefLines = (out) => out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Budget-new-input|Budget-output|Budget-reserve|Gate-paths|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
// The templates with the tool, task t approved, done and merged into main.
let mergedOnce = null;
function merged() {
  if (!mergedOnce) {
    const dir = temp("ont-step-proof-");
    cpSync(join(TOP, "templates"), dir, { recursive: true });
    cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
    const p = helpers(dir);
    p.config((cfg) =>
      Object.assign(cfg, {
        reviewRounds: { dir: "reviews/rounds" },
        taskRecords: { dir: "reviews/tasks" },
        records: { latinOnly: true, sealsFrom: true },
        mergeGate: { paths: ["tools/ont-check/"], codes: { t: ["DECISION_UNNAMED"], u: ["VERDICT_MISSING"] }, rules: ".github/merge-gate.json" },
        spend: { fromLogs: false },
        goals: { g: ["t", "u"] },
        statements: { todoHeadings: ["What to do"] },
      }),
    );
    p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
    for (const d of ["reviews/rounds", "reviews/tasks"]) p.put(`${d}/.keep`, "");
    p.git("init", "-q", "-b", "main");
    p.commit("main");
    p.git("checkout", "-q", "-b", "task");
    const st = join(temp("ont-statement-"), "statement.md");
    writeFileSync(st, "# A statement\n\n## What to do\n\n1. one\n\nGate-paths: tools/ont-check/\nDone-when: true\nGoal: g\nBudget-new-input: 100000000\nBudget-output: 100000000\nBudget-reserve: 1.5\n");
    assert.ok(sha256(readFileSync(st)));
    const brief = p.tool("round.mjs", ["brief", "t", "--step", "statement", "--statement", st]);
    assert.equal(brief.code, 0, brief.out);
    const rec = p.tool("round.mjs", ["record", "t", "--from", writeFile(`${briefLines(brief.out)}\nBy: m (p)\n`)]);
    assert.equal(rec.code, 0, rec.out);
    p.commit("a round of the statement");
    p.put("docs/work.md", "# Work\n");
    p.commit("the work");
    const d = p.tool("done.mjs", ["t", "--statement", st]);
    assert.equal(d.code, 0, d.out);
    p.commit("done");
    p.git("checkout", "-q", "main");
    p.git("merge", "-q", "--no-ff", "--no-edit", "task");
    mergedOnce = p;
  }
  const dir = temp("ont-step-copy-");
  cpSync(mergedOnce.dir, dir, { recursive: true });
  return helpers(dir);
}

const WORDS = "### D-02 · Things can be put away\n\n- Date: 2026-12-03 · Status: tentative\n- Decision: a thing can be put away and found again later.\n\n";
const proofs = (p) => readdirSync(join(p.dir, "reviews/tasks")).filter((f) => f.endsWith("-gate-proof.md"));
const proof = (p, gate, kind) => p.tool("gate-record.mjs", ["proof", gate, "--gate", gate, "--step", "next", "--kind", kind]);

// [row, what is done on the copy of main, gate, kind, recorded: the result, or null for a refusal of the writer]
const ROWS = [
  ["a refusal of --next with the code of the gate", (p) => (p.edit("decisions.md", "## Tentative\n\n", `## Tentative\n\n${WORDS}`), p.commit("the attack: an entry in words")), "t", "refusal", "refused"],
  ["an ordinary run of --next", () => {}, "t", "pass", "passed"],
  ["a run of --next with no code of the gate", () => {}, "t", "refusal", null],
  ["a refusal of --next whose code is another gate's", (p) => (p.edit("decisions.md", "## Tentative\n\n", `## Tentative\n\n${WORDS}`), p.commit("the attack")), "foreign", "refusal", null],
  ["an ordinary run claimed while the step refuses", (p) => (p.edit("decisions.md", "## Tentative\n\n", `## Tentative\n\n${WORDS}`), p.commit("the attack")), "t", "pass", null],
];

for (const [row, prepare, gate, kind, result] of ROWS)
  test(`[check.gate-proof.step-probe] ${row}: ${result ? `recorded ${result} and read` : "refused, nothing written"}`, () => {
    const p = merged();
    if (gate === "foreign") {
      // The code the step gives, DECISION_UNNAMED, belongs to the gate u, and none of t's is in the output.
      p.config((cfg) => (cfg.mergeGate.codes = { t: ["VERDICT_MISSING"], u: ["DECISION_UNNAMED"] }));
      p.commit("the codes of the gates");
    }
    prepare(p);
    const before = proofs(p);
    const r = proof(p, gate === "foreign" ? "t" : gate, kind);
    const written = proofs(p).filter((f) => !before.includes(f));
    if (!result) {
      assert.notEqual(r.code, 0, r.out);
      assert.match(r.out, /^ERROR · no record written: /m);
      assert.deepEqual(written, [], r.out);
      return;
    }
    assert.equal(r.code, 0, r.out);
    assert.equal(written.length, 1, r.out);
    const text = readFileSync(join(p.dir, "reviews/tasks", written[0]), "utf8");
    assert.match(text, /^Probe: step next$/m);
    assert.match(text, new RegExp(`^Result: ${result}$`, "m"));
    assert.match(text, new RegExp(`^Head: ${p.git("rev-parse", "HEAD")}$`, "m"));
    if (kind === "refusal") assert.match(text, /^Answer: ERROR · DECISION_UNNAMED · D-02\b/m);
    // The codes of the gate the output held, on Codes: (field.gate-proof.codes, D-298); a pass has none.
    if (kind === "refusal") assert.match(text, /^Codes: DECISION_UNNAMED$/m);
    else assert.doesNotMatch(text, /^Codes:/m);
    const { wrong, record } = gateProofOf(text, written[0]);
    assert.deepEqual(wrong, [], text);
    assert.equal(record.probe, "step next");
    const read = parseTaskRecords(join(p.dir, "reviews/tasks"), { latinOnly: true });
    assert.deepEqual(read.malformed, []);
    assert.ok(read.gateProofs.some((g) => g.file === written[0] && g.result === result));
  });

// The reader takes the records of a pull request and of a push as before, and a step's only as a step's.
test("[check.gate-proof.step-probe] the reader takes a step's records, and those of a pull request and of a push as before", () => {
  const C = "a".repeat(40);
  const name = "20261203T120000Z-t-gate-proof.md";
  const rec = (lines) => `Record: gate-proof\nGate: t\n${lines.join("\n")}\nTime: 2026-12-03T12:00:00Z\n`;
  const rows = [
    [["Kind: refusal", "Probe: step next", "Result: refused", "Refused-by: ont-check --next", `Head: ${C}`, "Check: ont-check --next · failure", "Answer: ERROR · DECISION_UNNAMED · D-02: names no concept"], []],
    [["Kind: pass", "Probe: step next", "Result: passed", `Head: ${C}`, "Check: ont-check --next · success"], []],
    [["Kind: pass", "Probe: step next", "Result: merged", `Head: ${C}`, "Check: ont-check --next · success"], [/disagrees with the kind/]],
    [["Kind: pass", "Probe: pr 7", "Result: passed", `Head: ${C}`, `Base: ${C}`, "Check: ont-check · success", "Run: 1 · https://example.org/1", "Required: ont-check · success", `Merge: ${C}`], [/disagrees with the kind/]],
    [["Kind: refusal", "Probe: pr 7", "Result: refused", "Refused-by: ont-check", `Head: ${C}`, `Base: ${C}`, "Check: ont-check · failure", "Run: 1 · https://example.org/1", "Required: ont-check · failure", "Answer: refused"], []],
    [["Kind: refusal", "Probe: push main", "Result: refused", "Refused-by: the ruleset", "Answer: refused"], []],
  ];
  for (const [lines, expected] of rows) {
    const { wrong } = gateProofOf(rec(lines), name);
    if (!expected.length) assert.deepEqual(wrong, [], lines.join("\n"));
    else for (const re of expected) assert.ok(wrong.some((w) => re.test(w)), `${lines.join("\n")}\n${wrong.join("\n")}`);
  }
});

// The gate of done.mjs (D-280) refuses outside a pull request too, at the record of done: its refusal is the command
// of an attack the writer runs itself in a temporary worktree of main, never in the checkout, and its pass the next
// record of done of another task on main after the merge of the task whose gate it is.
function approveOnMain(p, task) {
  const st = join(temp("ont-statement-"), "statement.md");
  writeFileSync(st, `# A statement of ${task}\n\n## What to do\n\n1. one\n\nDone-when: true\nGoal: g\n`);
  const brief = p.tool("round.mjs", ["brief", task, "--step", "statement", "--statement", st]);
  assert.equal(brief.code, 0, brief.out);
  const rec = p.tool("round.mjs", ["record", task, "--from", writeFile(`${briefLines(brief.out)}\nBy: m (p)\n`)]);
  assert.equal(rec.code, 0, rec.out);
  p.commit(`a round of the statement of ${task}`);
  return st;
}
const doneGate = () => {
  const p = merged();
  p.config((cfg) => (cfg.mergeGate.codes = { t: ["DONE_NOT_COMMITTED"], u: ["VERDICT_MISSING"] }));
  p.commit("the code of the gate of done");
  return p;
};
const worktrees = (p) => p.git("worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("worktree ")).length;

test("[check.gate-proof.step-probe] the refusal of done.mjs on a copy of main: the writer runs the attack in a temporary worktree of main, never the checkout, and records it by the code of the gate", () => {
  const p = doneGate();
  const st = approveOnMain(p, "u");
  const work = readFileSync(join(p.dir, "docs/work.md"), "utf8");
  const attack = `sh -c 'echo attack >> docs/work.md; node tools/ont-check/done.mjs u --statement ${st}'`;
  const before = proofs(p);
  const r = p.tool("gate-record.mjs", ["proof", "t", "--gate", "t", "--step", attack, "--kind", "refusal"]);
  assert.equal(r.code, 0, r.out);
  // The checkout is untouched, and the temporary worktree is gone.
  assert.equal(readFileSync(join(p.dir, "docs/work.md"), "utf8"), work);
  assert.equal(p.git("status", "--porcelain", "--untracked-files=no"), "");
  assert.equal(worktrees(p), 1);
  const written = proofs(p).filter((f) => !before.includes(f));
  assert.equal(written.length, 1, r.out);
  const text = readFileSync(join(p.dir, "reviews/tasks", written[0]), "utf8");
  assert.match(text, /^Probe: step sh -c /m);
  assert.match(text, /^Result: refused$/m);
  assert.match(text, new RegExp(`^Head: ${p.git("rev-parse", "HEAD")}$`, "m"));
  assert.match(text, /^Answer: DONE_NOT_COMMITTED · [^\n]*docs\/work\.md/m);
  assert.deepEqual(gateProofOf(text, written[0]).wrong, [], text);
  // An attack that does not refuse, or refuses by another gate's code, writes nothing.
  for (const command of [`node tools/ont-check/done.mjs u --statement ${st}`, `node -e "console.log('ERROR · VERDICT_MISSING · x'); process.exit(1)"`]) {
    const n = p.tool("gate-record.mjs", ["proof", "t", "--gate", "t", "--step", command, "--kind", "refusal"]);
    assert.notEqual(n.code, 0, n.out);
    assert.match(n.out, /^ERROR · no record written: /m);
  }
  assert.equal(worktrees(p), 1);
});

test("[check.gate-proof.step-probe] the pass of done.mjs: the next record of done of another task on main after the merge of the task is recorded as step done, passed; none yet, or a refusal claimed by it, writes nothing", () => {
  const p = doneGate();
  const proof = (kind) => p.tool("gate-record.mjs", ["proof", "t", "--gate", "t", "--step", "done", "--kind", kind]);
  const none = proof("pass");
  assert.notEqual(none.code, 0, none.out);
  assert.match(none.out, /^ERROR · no record written: [^\n]*no record of done of another task/m);
  const st = approveOnMain(p, "u");
  const d = p.tool("done.mjs", ["u", "--statement", st]);
  assert.equal(d.code, 0, d.out);
  p.commit("done of u");
  // The commit the record of done of u names: the one that ended the work, under the commits of records alone.
  const doneOfU = readdirSync(join(p.dir, "reviews/tasks")).find((f) => f.endsWith("-u-done.md"));
  const at = readFileSync(join(p.dir, "reviews/tasks", doneOfU), "utf8").match(/^Commit: (\S+)$/m)[1];
  assert.match(proof("refusal").out, /^ERROR · no record written: [^\n]*pass/m);
  const before = proofs(p);
  const r = proof("pass");
  assert.equal(r.code, 0, r.out);
  const written = proofs(p).filter((f) => !before.includes(f));
  assert.equal(written.length, 1, r.out);
  const text = readFileSync(join(p.dir, "reviews/tasks", written[0]), "utf8");
  assert.match(text, /^Probe: step done$/m);
  assert.match(text, /^Result: passed$/m);
  assert.match(text, new RegExp(`^Head: ${at}$`, "m"));
  assert.match(text, /^Check: done\.mjs u [^\n]*-u-done\.md · success$/m);
  assert.deepEqual(gateProofOf(text, written[0]).wrong, [], text);
});

// The class "the pass of the gate of done counts a done that is no run after the gate reached main" (round 2 of the
// review of the result): a record of done counts only when its commit follows the commit of main's first-parent
// history that brought the task in, and is not before it. Each row starts from main before the merge of t.
const finish = (p, task) => {
  const st = approveOnMain(p, task);
  p.put(`docs/${task}.md`, `# ${task}\n`);
  p.commit(`the work of ${task}`);
  const d = p.tool("done.mjs", [task, "--statement", st]);
  assert.equal(d.code, 0, d.out);
  p.commit(`done of ${task}`);
};
const mergeInto = (p, into, from, ff = false) => (p.git("checkout", "-q", into), p.git("merge", "-q", ff ? "--ff-only" : "--no-ff", "--no-edit", from));
// [row, what is done from main before the merge of t, the task whose done the pass names, or null for a refusal]
const DONE_ROWS = [
  ["a dependent task done on a branch of the gate before the merge, merged with it", (p) => (p.git("checkout", "-q", "-b", "dep", "task"), finish(p, "u"), mergeInto(p, "main", "dep")), null],
  ["a dependent task done on a side branch that merged the gate before main did", (p) => (p.git("checkout", "-q", "-b", "side", "main"), p.git("merge", "-q", "--no-ff", "--no-edit", "task"), finish(p, "u"), mergeInto(p, "main", "side")), null],
  ["a task done on a branch merged into main before the gate", (p) => (p.git("checkout", "-q", "-b", "early", "main"), finish(p, "u"), mergeInto(p, "main", "early"), mergeInto(p, "main", "task")), null],
  ["a done before the merge, then an ordinary done after it", (p) => (p.git("checkout", "-q", "-b", "dep", "task"), finish(p, "u"), mergeInto(p, "main", "dep"), finish(p, "v")), "v"],
  ["an ordinary done after a merge of the gate", (p) => (mergeInto(p, "main", "task"), finish(p, "u")), "u"],
  ["an ordinary done after a fast-forward of main to the gate", (p) => (mergeInto(p, "main", "task", true), finish(p, "u")), "u"],
  ["an ordinary done on a branch from main after the merge, merged", (p) => (mergeInto(p, "main", "task"), p.git("checkout", "-q", "-b", "late", "main"), finish(p, "u"), mergeInto(p, "main", "late")), "u"],
];
for (const [row, prepare, counted] of DONE_ROWS)
  test(`[check.gate-proof.step-probe] the pass of done after the gate reached main: ${row}: ${counted ? `recorded, the done of ${counted}` : "refused, nothing written"}`, () => {
    const p = merged();
    p.git("reset", "-q", "--hard", "HEAD^1");
    // The configuration of the gate on the branch of t, so that main can still be fast-forwarded to it.
    p.git("checkout", "-q", "task");
    p.config((cfg) => ((cfg.mergeGate.codes = { t: ["DONE_NOT_COMMITTED"], u: ["VERDICT_MISSING"] }), (cfg.goals = { g: ["t", "u", "v"] })));
    p.commit("the code of the gate of done");
    p.git("checkout", "-q", "main");
    prepare(p);
    p.git("checkout", "-q", "main");
    const before = proofs(p);
    const r = p.tool("gate-record.mjs", ["proof", "t", "--gate", "t", "--step", "done", "--kind", "pass"]);
    const written = proofs(p).filter((f) => !before.includes(f));
    if (!counted) {
      assert.notEqual(r.code, 0, r.out);
      assert.match(r.out, /^ERROR · no record written: /m);
      assert.deepEqual(written, [], r.out);
      return;
    }
    assert.equal(r.code, 0, r.out);
    assert.equal(written.length, 1, r.out);
    const text = readFileSync(join(p.dir, "reviews/tasks", written[0]), "utf8");
    assert.match(text, new RegExp(`^Check: done\\.mjs ${counted} [^\\n]*-${counted}-done\\.md · success$`, "m"));
  });

test("[check.gate-proof.step-probe] the reader refuses a step's record of a refusal with no code of a gate in its answer, and one with no commit of main", () => {
  const C = "a".repeat(40);
  const name = "20261203T120000Z-t-gate-proof.md";
  const rec = (lines) => `Record: gate-proof\nGate: t\n${lines.join("\n")}\nTime: 2026-12-03T12:00:00Z\n`;
  const rows = [
    [["Kind: pass", "Probe: step done", "Result: passed", `Head: ${C}`, "Check: done.mjs u 20261203T110000Z-u-done.md · success"], []],
    [["Kind: refusal", "Probe: step sh -c attack", "Result: refused", "Refused-by: sh -c attack", `Head: ${C}`, "Check: sh -c attack · failure", "Answer: refused, with no code"], [/no code/]],
    [["Kind: refusal", "Probe: step sh -c attack", "Result: refused", "Refused-by: sh -c attack", "Check: sh -c attack · failure", "Answer: DONE_NOT_COMMITTED · a file"], [/head/]],
  ];
  for (const [lines, expected] of rows) {
    const { wrong } = gateProofOf(rec(lines), name);
    if (!expected.length) assert.deepEqual(wrong, [], lines.join("\n"));
    else for (const re of expected) assert.ok(wrong.some((w) => re.test(w)), `${lines.join("\n")}\n${wrong.join("\n")}`);
  }
});
