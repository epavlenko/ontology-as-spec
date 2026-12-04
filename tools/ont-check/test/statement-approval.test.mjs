// The class test of one review of a statement (D-219, D-220): the statement of a task is approved by its
// one review, clean or with suggestions alone, or by the record of corrections after it; the statement of a
// goal by one full and one narrow round, or by the owner's approval. Every history is made by the tool's
// own writers, round.mjs brief, record and corrected, approve.mjs and done.mjs, on a copy of the templates
// with the tool, and read by taskNext, which --task, --rounds, done.mjs and the guard all ask.
// Run: node --test tools/ont-check/test/statement-approval.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../lib.mjs";
import { parseRounds } from "../review-rounds.mjs";
import { approvedHash, readStatement, readTaskInputs, sha256, taskNext } from "../tasks.mjs";
import { timeAfter, writeSealed } from "../seal.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const RULES = JSON.parse(readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMITTER_DATE", "GIT_AUTHOR_DATE", "NODE_TEST_CONTEXT", "ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "ONT_GH_CMD"]) delete GIT_ENV[k];
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name = "ont-approval-") => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
// The evidence of acceptance a reply names since D-291, which the tests of task enforcement-gates-reporting
// prove: the commit of the brief and a place read for a verdict clean or a confirmed condition, and a label for
// a finding of a refused acceptance.
const withEvidence = (lines, rest) => {
  const commit = String(lines).match(/^Commits: (\S+)/m)?.[1];
  let out = String(rest).replace(/^(- [^·\n|]+ · (?:important|nit) · (?:change|before))$/gm, "$1 · inferred: the reviewer read the diff");
  if (commit && /^(Acceptance: (clean|pass)|Condition: holds)\s*$/m.test(out) && !/^Evidence:/m.test(out)) out += `\nEvidence:\n- commit ${commit}\n- read tools/ont-check/tasks.mjs:1`;
  return out;
};
const writeFile = (text) => {
  const f = join(temp("ont-file-"), "file.txt");
  writeFileSync(f, text);
  return f;
};

// A registry's command: prints the entry of the question it is given from a file of entries.
function registry(entries) {
  const d = temp("ont-registry-");
  writeFileSync(join(d, "entries.json"), JSON.stringify(entries));
  writeFileSync(join(d, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(d, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
  return `${process.execPath} ${join(d, "registry.mjs")}`;
}
const answered = (question, meaning = "approve") => ({ question, options: [{ key: "a", meaning }], answer: { by: "owner", date: "2026-12-03", option: "a" } });
const ENGLISH = writeFile("yes");

// A version of a statement outside the repository; extra makes another version, gatePaths its gate paths.
function statement({ gatePaths = ["tools/ont-check/"], extra = "", goal = "g" } = {}) {
  const f = join(temp("ont-statement-"), "statement.md");
  writeFileSync(f, `# A statement\n\n## What to do\n\n1. one\n2. two\n\n${extra}${gatePaths.length ? `Gate-paths: ${gatePaths.join(" ")}\n` : ""}Done-when: true\n${goal ? `Goal: ${goal}\n` : ""}`);
  return { file: f, hash: sha256(readFileSync(f)) };
}

// The project on a directory: a copy of the templates with the tool, its records and the keys of the gate.
function helpers(dir) {
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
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
  const gate = () => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/merge-gate.mjs"), "guard", "--base", git("rev-parse", "main"), "--head", git("rev-parse", "HEAD"), "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: r.stdout, codes: [...r.stdout.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]) };
  };
  const config = () => loadConfig(join(dir, "ont.config.json"));
  return { dir, put, git, commit, tool, gate, config };
}

// The base, once: main with the merge by the state of the task, seals, the goal g of tasks t and u, and the
// owner's permission to publish g; the branch task from it. Each history takes a copy.
let baseOnce = null;
function base() {
  if (!baseOnce) {
    const dir = temp("ont-base-");
    cpSync(join(TOP, "templates"), dir, { recursive: true });
    cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
    const p = helpers(dir);
    const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    Object.assign(cfg, {
      reviewRounds: { dir: "reviews/rounds" },
      taskRecords: { dir: "reviews/tasks" },
      verdicts: { dir: "reviews/runs" },
      records: { latinOnly: true, sealsFrom: true },
      mergeGate: { paths: ROOT_CFG.mergeGate.paths, codes: { t: ["TASK_UNNAMED"] }, rules: ".github/merge-gate.json", taskState: true },
      spend: { fromLogs: false },
      goals: { g: ["t", "u"] },
      statements: { todoHeadings: ["What to do"] },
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
    baseOnce = p;
  }
  const dir = temp("ont-copy-");
  cpSync(baseOnce.dir, dir, { recursive: true });
  return helpers(dir);
}

// The rows of a reviewer's table of findings by the kind the reviewer gives, and the executor's triage of each.
const ROW = {
  fix: (c) => `| ${c} | important | change | usual: the work | fix | the evidence |`,
  suggestion: (c) => `| ${c} | nit | change | rare | suggestion | the evidence |`,
  question: (c) => `| ${c} | important | change | usual: the work | question | the evidence |`,
};
const TRIAGE = { fix: (c) => `${c} · usual path: the work`, suggestion: (c) => `${c} · suggestion`, question: (c) => `${c} · not fixable` };
const briefLines = (out) => out.split("\n").filter((l) => /^[A-Z][A-Za-z-]*: /.test(l)).join("\n");
const brief = (p, task, st) => p.tool("round.mjs", ["brief", task, "--step", "statement", "--statement", st.file]);
// A round of the review of the statement by round.mjs brief and record, findings [kind, class], committed;
// the file of its record.
function round(p, task, st, findings = []) {
  const b = brief(p, task, st);
  assert.equal(b.code, 0, b.out);
  const reply = writeFile(`${briefLines(b.out)}\nBy: m (p)\n\n${findings.map(([k, c]) => ROW[k](c)).join("\n")}\n`);
  const triage = findings.length ? ["--triage", writeFile(findings.map(([k, c]) => TRIAGE[k](c)).join("\n"))] : [];
  const r = p.tool("round.mjs", ["record", task, "--from", reply, ...triage]);
  assert.equal(r.code, 0, r.out);
  p.commit("a round of the statement");
  return r.out.match(/RECORDED (\S+)/)[1].split("/").at(-1);
}
// The record of corrections by round.mjs corrected, the classes of fixes made, uncommitted; its output.
const corrected = (p, task, roundFile, st, fixed = []) => p.tool("round.mjs", ["corrected", task, "--round", roundFile, "--statement", st.file, ...(fixed ? ["--fixed", writeFile(fixed.join("\n"))] : [])]);
function correct(p, task, roundFile, st, fixed = []) {
  const r = corrected(p, task, roundFile, st, fixed);
  assert.equal(r.code, 0, r.out);
  p.commit("the corrections");
}
// The owner's answer to the gate of a round, or his approval of a version, by approve.mjs, committed.
let question = 100;
function owner(p, task, st, roundFile = null) {
  const n = String(question++);
  const text = roundFile ? `Task ${task}: the gate of ${roundFile}` : `Approve task ${task}, version ${st.hash.slice(0, 12)}?`;
  const a = p.tool("approve.mjs", [task, "--statement", st.file, "--english", ENGLISH, "--question", n, "--kind", roundFile ? "gate" : "approval", ...(roundFile ? ["--round", roundFile] : [])], { ONT_REGISTRY_CMD: registry({ [n]: answered(text) }) });
  assert.equal(a.code, 0, a.out);
  p.commit("the owner's record");
}
// The next action of a task, as --task gives it with the file of a version.
const next = (p, task, st) => {
  const inputs = readTaskInputs(p.config());
  assert.deepEqual(inputs.malformed, [], "every record can be read");
  return taskNext({ rounds: inputs.rounds, done: inputs.records.done, approvals: inputs.records.approvals, task, statement: readStatement(st.file), needFile: true, malformed: inputs.malformed, head: p.git("rev-parse", "HEAD"), tickets: inputs.records.tickets });
};
const approved = (p, task) => {
  const inputs = readTaskInputs(p.config());
  return approvedHash(inputs.rounds, task, null, inputs.records.approvals);
};
// Work is allowed on the version: the next action is the work, and the version is the one approved.
const works = (p, task, st) => {
  const n = next(p, task, st);
  assert.equal(n.kind, "work", `the next action is the work: ${n.say}`);
  assert.equal(approved(p, task), st.hash, "the version is approved");
};
const records = (p) => readdirSync(join(p.dir, "reviews/tasks")).filter((f) => f.endsWith("-corrected.md"));
// The work, its record of done and a clean round of the result, committed.
function finish(p, st, task = "t") {
  p.put("docs/page.md", `${readFileSync(join(p.dir, "docs/page.md"), "utf8")}A line of the work.\n`);
  p.commit("the work");
  const d = p.tool("done.mjs", [task, "--statement", st.file]);
  assert.equal(d.code, 0, d.out);
  p.commit("done");
  const b = p.tool("round.mjs", ["brief", task, "--step", "result", "--statement", st.file]);
  assert.equal(b.code, 0, b.out);
  const r = p.tool("round.mjs", ["record", task, "--from", writeFile(`${briefLines(b.out)}\n${withEvidence(briefLines(b.out), "By: m (p)\n\nCondition: holds\nAcceptance: clean")}\n`)]);
  assert.equal(r.code, 0, r.out);
  p.commit("a round of the result");
}

// ── (a) The one review of a task's statement, clean or with suggestions alone ─────────────────────────

test("[check.task-statement.approved] the one review of a task's statement, clean or with suggestions alone, approves the version itself with no record of corrections, and an edit after it needs a new one review", () => {
  for (const findings of [[], [["suggestion", "a wording"]], [["suggestion", "a wording"], ["suggestion", "an order"]]]) {
    const p = base();
    const v1 = statement();
    round(p, "t", v1, findings);
    works(p, "t", v1);
    assert.deepEqual(records(p), [], "no record of corrections is needed");
    // An edit of the file after the approval: a new one review of the new version, and no work.
    const v2 = statement({ extra: "An edit after the approval.\n" });
    const n = next(p, "t", v2);
    assert.equal(n.branch, "changed", n.say);
    assert.notEqual(n.kind, "work");
    const b = brief(p, "t", v2);
    assert.equal(b.code, 0, b.out);
    assert.match(b.out, /^Narrow: false$/m);
    assert.match(b.out, /^Number: 2$/m);
  }
});

// ── (b) A review with fixes, the record of corrections, work, done and the guard ──────────────────────

test("[check.statement-correction.merges] after the one review of a task's statement with fixes the next is the record of corrections, not a round; once recorded, --task names the work, done.mjs records done and the guard passes the pull request with no approval of the owner and no work before approval", () => {
  const p = base();
  const v1 = statement();
  const r1 = round(p, "t", v1, [["fix", "a gap"], ["suggestion", "a wording"]]);
  const n = next(p, "t", v1);
  assert.notEqual(n.kind, "work", n.say);
  assert.match(n.say, /round\.mjs corrected/);
  assert.equal(approved(p, "t"), null);
  const v2 = statement({ extra: "The fix of the gap.\n" });
  correct(p, "t", r1, v2, ["a gap"]);
  works(p, "t", v2);
  finish(p, v2);
  const g = p.gate();
  assert.deepEqual(g.codes, [], g.out);
  assert.equal(g.code, 0, g.out);
  assert.equal(readdirSync(join(p.dir, "reviews/tasks")).filter((f) => f.endsWith("-approval.md")).length, 0, "no approval of the owner");
});

// ── (c) A question: the owner's answer, then the record of corrections ────────────────────────────────

test("[check.owner-approval.gate-answer-not-approval] a question of the one review of a task's statement holds its approval until the owner's answer to the gate of that round; then the record of corrections approves the same version with no edit, or the version corrected by his answer", () => {
  for (const edit of [false, true]) {
    const p = base();
    const v1 = statement();
    const r1 = round(p, "t", v1, [["question", "a scope"]]);
    assert.equal(next(p, "t", v1).kind, "question");
    assert.equal(brief(p, "t", v1).code, 1, "no round while the question is open");
    assert.match(corrected(p, "t", r1, v1).out, /no record written/);
    owner(p, "t", v1, r1);
    const n = next(p, "t", v1);
    assert.match(n.say, /round\.mjs corrected/);
    const v = edit ? statement({ extra: "The scope the owner gave.\n" }) : v1;
    correct(p, "t", r1, v);
    works(p, "t", v);
  }
});

// ── (d) The refusals of the writer of the record of corrections ───────────────────────────────────────

test("[check.statement-correction.refused] round.mjs corrected writes nothing for a round that is not the last of the task's statement or of another task, a round that approves itself, a fix not named or a class that is no fix, the version read with a fix, an unanswered question, wider gate paths, a full round of a goal's statement, and corrections recorded already", () => {
  const v1 = statement();
  const v2 = statement({ extra: "The fix of the gap.\n" });
  const rows = [
    { name: "a round of another task", make: (p) => ({ task: "u", r: round(p, "t", v1, [["fix", "a gap"]]), st: v2, fixed: ["a gap"] }), why: /not a round of the review of the statement of u/ },
    {
      name: "not the last round of the statement",
      make: (p) => {
        const r = round(p, "t", v1, [["fix", "a gap"]]);
        correct(p, "t", r, v2, ["a gap"]);
        round(p, "t", statement({ extra: "A third version.\n" }), [["fix", "a slip"]]);
        return { task: "t", r, st: v2, fixed: ["a gap"] };
      },
      why: /not the last round/,
    },
    { name: "a clean round", make: (p) => ({ task: "t", r: round(p, "t", v1), st: v1, fixed: [] }), why: /approves its version itself/ },
    { name: "suggestions alone", make: (p) => ({ task: "t", r: round(p, "t", v1, [["suggestion", "a wording"]]), st: v1, fixed: [] }), why: /approves its version itself/ },
    { name: "a fix not named", make: (p) => ({ task: "t", r: round(p, "t", v1, [["fix", "a gap"], ["fix", "a slip"]]), st: v2, fixed: ["a gap"] }), why: /a slip.*not named/ },
    { name: "a class that is no fix", make: (p) => ({ task: "t", r: round(p, "t", v1, [["fix", "a gap"], ["suggestion", "a wording"]]), st: v2, fixed: ["a gap", "a wording"] }), why: /a wording.*not a fix/ },
    { name: "the version read with a fix", make: (p) => ({ task: "t", r: round(p, "t", v1, [["fix", "a gap"]]), st: v1, fixed: ["a gap"] }), why: /the version the round read/ },
    { name: "an unanswered question", make: (p) => ({ task: "t", r: round(p, "t", v1, [["fix", "a gap"], ["question", "a scope"]]), st: v2, fixed: ["a gap"] }), why: /no answer of the owner/ },
    {
      // The owner's approval of the version the round read approves that version itself; it is no answer to
      // the gate of the round for a record of corrections that approves another version (D-219).
      name: "the owner's approval of another version, with no answer to the gate of the round",
      make: (p) => {
        const r = round(p, "t", v1, [["fix", "a gap"], ["question", "a scope"]]);
        owner(p, "t", v1);
        return { task: "t", r, st: v2, fixed: ["a gap"] };
      },
      why: /no answer of the owner/,
    },
    { name: "wider gate paths", make: (p) => ({ task: "t", r: round(p, "t", v1, [["fix", "a gap"]]), st: statement({ extra: "The fix of the gap.\n", gatePaths: ["tools/ont-check/", "ont.config.json"] }), fixed: ["a gap"] }), why: /gate paths.*beyond/ },
    { name: "a full round of a goal's statement", make: (p) => ({ task: "g", r: round(p, "g", v1, [["fix", "a gap"]]), st: v2, fixed: ["a gap"] }), why: /not a narrow round after a full one/ },
    {
      name: "corrections recorded already",
      make: (p) => {
        const r = round(p, "t", v1, [["fix", "a gap"]]);
        correct(p, "t", r, v2, ["a gap"]);
        return { task: "t", r, st: v2, fixed: ["a gap"] };
      },
      why: /recorded already/,
    },
  ];
  for (const row of rows) {
    const p = base();
    const { task, r, st, fixed } = row.make(p);
    const before = records(p).length;
    const out = corrected(p, task, r, st, fixed);
    assert.equal(out.code, 1, `${row.name}: ${out.out}`);
    assert.match(out.out, /no record written/, row.name);
    assert.match(out.out, row.why, `${row.name}: ${out.out}`);
    assert.equal(records(p).length, before, `${row.name}: nothing written`);
  }
});

// ── (e) No second round of a task's statement ─────────────────────────────────────────────────────────

test("[check.round-brief.refused-off-round] after the one review of a task's statement with fixes, a round of the version it read is refused and --task names the record of corrections, never a narrow round; after the record, no round of the statement is briefed on the corrected version", () => {
  const p = base();
  const v1 = statement();
  const r1 = round(p, "t", v1, [["fix", "a gap"]]);
  const b = brief(p, "t", v1);
  assert.equal(b.code, 1, b.out);
  assert.match(b.out, /round\.mjs corrected/);
  const n = next(p, "t", v1);
  assert.doesNotMatch(n.say, /narrow round/);
  const v2 = statement({ extra: "The fix of the gap.\n" });
  correct(p, "t", r1, v2, ["a gap"]);
  assert.equal(brief(p, "t", v2).code, 1, "no round of the corrected version");
});

// ── (f) A goal's statement: one full and one narrow round ─────────────────────────────────────────────

test("[check.task-statement.goal-rounds] a goal's statement: a clean full round approves nothing and the next is the narrow round; a narrow round with no fix of the full round left approves, a new class holding nothing; one that leaves a fix is followed by the record of corrections and no second narrow round; an open gate of the full round holds the narrow round until the owner's answer; the owner's approval after the full round approves with no narrow round; a full round of a new version withdraws the approval and the numbers of narrow rounds go on", () => {
  const rows = [
    {
      name: "a clean full round, then a clean narrow round",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1);
        assert.equal(approved(p, "g"), null, "a clean full round approves nothing");
        assert.match(next(p, "g", v1).say, /narrow round 1/);
        round(p, "g", v1);
        works(p, "g", v1);
      },
    },
    {
      name: "a full round with a fix, a narrow round on the corrected version with a new class",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1, [["fix", "a gap"]]);
        assert.equal(brief(p, "g", v1).code, 1, "not on the version the full round found a fix in");
        const v2 = statement({ extra: "The fix of the gap.\n" });
        round(p, "g", v2, [["fix", "a new slip"]]);
        works(p, "g", v2);
      },
    },
    {
      name: "a narrow round that leaves a fix not made",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1, [["fix", "a gap"]]);
        const v2 = statement({ extra: "A part of the fix.\n" });
        const n1 = round(p, "g", v2, [["fix", "a gap"]]);
        assert.equal(approved(p, "g"), null);
        assert.match(next(p, "g", v2).say, /round\.mjs corrected/);
        assert.equal(brief(p, "g", v2).code, 1, "no second narrow round");
        const v3 = statement({ extra: "The whole fix of the gap.\n" });
        correct(p, "g", n1, v3, ["a gap"]);
        works(p, "g", v3);
      },
    },
    {
      // A question of a new class in the narrow round holds nothing and opens no gate (D-219): it is for a
      // new version or the review of the result.
      name: "a narrow round with a question of a new class",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1, [["fix", "a gap"]]);
        const v2 = statement({ extra: "The fix of the gap.\n" });
        round(p, "g", v2, [["question", "a new scope"]]);
        assert.notEqual(next(p, "g", v2).kind, "question", "no gate of the owner");
        works(p, "g", v2);
      },
    },
    {
      name: "a narrow round with a question of a new class and a fix of the full round left",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1, [["fix", "a gap"]]);
        const v2 = statement({ extra: "A part of the fix.\n" });
        const n1 = round(p, "g", v2, [["fix", "a gap"], ["question", "a new scope"]]);
        const n = next(p, "g", v2);
        assert.notEqual(n.kind, "question", n.say);
        assert.match(n.say, /round\.mjs corrected/);
        const v3 = statement({ extra: "The whole fix of the gap.\n" });
        correct(p, "g", n1, v3, ["a gap"]);
        works(p, "g", v3);
      },
    },
    {
      name: "an open gate of the full round, then the owner's answer",
      run: (p) => {
        const v1 = statement();
        const f1 = round(p, "g", v1, [["question", "a scope"]]);
        assert.equal(next(p, "g", v1).kind, "question");
        assert.equal(brief(p, "g", v1).code, 1, "no narrow round while the gate is open");
        assert.equal(approved(p, "g"), null);
        owner(p, "g", v1, f1);
        const b = brief(p, "g", v1);
        assert.equal(b.code, 0, b.out);
        assert.match(b.out, /^Narrow: true$/m);
      },
    },
    {
      name: "the owner's approval after the full round",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1, [["question", "a scope"]]);
        owner(p, "g", v1);
        works(p, "g", v1);
        assert.equal(brief(p, "g", v1).code, 1, "no narrow round after his approval");
      },
    },
    {
      name: "a full round of a new version after a clean narrow round",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1);
        round(p, "g", v1);
        works(p, "g", v1);
        const v2 = statement({ extra: "An edit after the approval.\n" });
        const b = brief(p, "g", v2);
        assert.match(b.out, /^Narrow: false$/m);
        assert.match(b.out, /^Number: 2$/m);
        round(p, "g", v2, [["fix", "a gap"]]);
        assert.equal(approved(p, "g"), null, "the full round of the new version withdraws the approval");
        const v3 = statement({ extra: "An edit after the approval.\nThe fix of the gap.\n" });
        const n = brief(p, "g", v3);
        assert.match(n.out, /^Narrow: true$/m);
        assert.match(n.out, /^Number: 2$/m, "the numbers of narrow rounds go on over the versions");
      },
    },
  ];
  for (const row of rows) {
    const p = base();
    try {
      row.run(p);
    } catch (e) {
      e.message = `${row.name}: ${e.message}`;
      throw e;
    }
  }
});

// ── One approval for every reader, whatever the configuration says later ─────────────────────────────

// The approval in force of a task as each reader reads it: --task, gate-record.mjs and done.mjs through
// readTaskInputs, and the guard of the merge gate from the records it copies out of Git's objects, by
// parseRounds alone.
function readers(p, task) {
  const cfg = p.config();
  const raw = parseRounds(join(p.dir, "reviews/rounds"), { latinOnly: true, root: p.dir, hashFrom: "" }).rounds;
  const { records } = readTaskInputs(cfg);
  return { task: approved(p, task), guard: approvedHash(raw, task, null, records.approvals) };
}

test("[check.task-statement.goal-rounds] the guard of the merge gate, --task and gate-record.mjs read one approval of a goal's statement on every history of its rounds, a clean full round approving nothing for each", () => {
  const p = base();
  const v1 = statement();
  const steps = [
    ["a clean full round", () => round(p, "g", v1), null],
    ["a clean narrow round", () => round(p, "g", v1), v1.hash],
  ];
  for (const [name, make, want] of steps) {
    make();
    assert.deepEqual(readers(p, "g"), { task: want, guard: want }, name);
  }
  const v2 = statement({ extra: "An edit after the approval.\n" });
  round(p, "g", v2);
  assert.deepEqual(readers(p, "g"), { task: null, guard: null }, "a clean full round of a new version withdraws the approval for every reader");
  const g = p.tool("gate-record.mjs", ["change", "g", "--statement", v2.file, "--clause", "1", "--paths", "tools/ont-check/x.mjs", "--base", "main"]);
  assert.equal(g.code, 1, g.out);
  assert.match(g.out, /no approval in force/);
});

test("[check.task-statement.goal-rounds] a gate path the approval of a goal's narrow round allows, with a new class in it, passes the guard of the merge gate as gate-record.mjs wrote it", () => {
  const p = base();
  const v1 = statement();
  round(p, "g", v1, [["fix", "a gap"]]);
  const v2 = statement({ extra: "The fix of the gap.\n" });
  round(p, "g", v2, [["fix", "a new slip"]]);
  works(p, "g", v2);
  p.put("tools/ont-check/added.mjs", "export const added = 1;\n");
  p.commit("the work on a gate path");
  const g = p.tool("gate-record.mjs", ["change", "g", "--statement", v2.file, "--clause", "1", "--paths", "tools/ont-check/added.mjs", "--base", "main"]);
  assert.equal(g.code, 0, g.out);
  p.commit("the record of the gate change");
  const d = p.tool("done.mjs", ["g", "--statement", v2.file]);
  assert.equal(d.code, 0, d.out);
  p.commit("done");
  const b = p.tool("round.mjs", ["brief", "g", "--step", "result", "--statement", v2.file]);
  assert.equal(b.code, 0, b.out);
  const r = p.tool("round.mjs", ["record", "g", "--from", writeFile(`${briefLines(b.out)}\n${withEvidence(briefLines(b.out), "By: m (p)\n\nCondition: holds\nAcceptance: clean")}\n`)]);
  assert.equal(r.code, 0, r.out);
  p.commit("a round of the result");
  const gate = p.gate();
  assert.deepEqual(gate.codes, [], gate.out);
  assert.equal(gate.code, 0, gate.out);
});

// The configuration's goals with the keys given, as a goal is opened or closed after its rounds.
function setGoals(p, goals) {
  const cfg = JSON.parse(readFileSync(join(p.dir, "ont.config.json"), "utf8"));
  cfg.goals = goals;
  p.put("ont.config.json", JSON.stringify(cfg, null, 2));
  p.commit("the goals change");
}

test("[check.task-statement.goal-rounds] the kind of a statement is that of its rounds as they were recorded: closing a goal or opening one with the task's ID changes no approval and no next action", () => {
  const rows = [
    {
      name: "a goal's narrow round with a new class, then the goal closed",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1, [["fix", "a gap"]]);
        const v2 = statement({ extra: "The fix of the gap.\n" });
        round(p, "g", v2, [["fix", "a new slip"]]);
        works(p, "g", v2);
        setGoals(p, { h: ["t", "u"] });
        works(p, "g", v2);
        assert.deepEqual(readers(p, "g"), { task: v2.hash, guard: v2.hash });
      },
    },
    {
      name: "a goal's clean full round, then the goal closed",
      run: (p) => {
        const v1 = statement();
        round(p, "g", v1);
        setGoals(p, { h: ["t", "u"] });
        assert.equal(approved(p, "g"), null, "the full round approves nothing still");
        assert.match(next(p, "g", v1).say, /narrow round 1/);
      },
    },
    {
      name: "a task's clean one review, then a goal opened with its ID",
      run: (p) => {
        const v1 = statement();
        round(p, "t", v1);
        works(p, "t", v1);
        setGoals(p, { g: ["u"], t: ["u"] });
        works(p, "t", v1);
        assert.deepEqual(readers(p, "t"), { task: v1.hash, guard: v1.hash });
      },
    },
  ];
  for (const row of rows) {
    const p = base();
    try {
      row.run(p);
    } catch (e) {
      e.message = `${row.name}: ${e.message}`;
      throw e;
    }
  }
});

// ── Every branch of derived.statement-next, as --task names it and round.mjs brief follows it ─────────

// The table of the branches of derived.statement-next (D-219, D-220): each history of the rounds of a
// statement and the owner's records, what --task names next, and the files round.mjs brief is given with
// what it does on each: a narrow round, or a refusal. After a round whose next is the record of corrections
// no round is briefed, neither on the version the round read nor on the corrected file before the record.
test("[check.round-brief.refused-off-round] every branch of derived.statement-next: --task names the next action of the table, and round.mjs brief briefs only the round it names, refusing on the version read and on the corrected file before the record of corrections, after a task's one review and after a goal's narrow round, a question of the full round's class answered included", () => {
  const v1 = statement();
  const v2 = statement({ extra: "The fix of the round.\n" });
  const v3 = statement({ extra: "The fix of the narrow round.\n" });
  const rows = [
    { name: "a task's review, clean", make: (p) => round(p, "t", v1), task: "t", next: "work", briefs: [[v1, null]] },
    { name: "a task's review with a fix", make: (p) => round(p, "t", v1, [["fix", "a gap"]]), task: "t", next: "corrected", briefs: [[v1, null], [v2, null]] },
    { name: "a task's review with a question, open", make: (p) => round(p, "t", v1, [["question", "a scope"]]), task: "t", next: "question", briefs: [[v1, null], [v2, null]] },
    { name: "a task's review with a question, answered", make: (p) => owner(p, "t", v1, round(p, "t", v1, [["question", "a scope"]])), task: "t", next: "corrected", briefs: [[v1, null], [v2, null]] },
    { name: "a task's review with a fix and a question, answered", make: (p) => owner(p, "t", v1, round(p, "t", v1, [["fix", "a gap"], ["question", "a scope"]])), task: "t", next: "corrected", briefs: [[v1, null], [v2, null]] },
    { name: "a goal's full round, clean", make: (p) => round(p, "g", v1), task: "g", next: "narrow", briefs: [[v1, "narrow"]] },
    { name: "a goal's full round with a fix", make: (p) => round(p, "g", v1, [["fix", "a gap"]]), task: "g", next: "narrow", briefs: [[v1, null], [v2, "narrow"]] },
    { name: "a goal's full round with a question, open", make: (p) => round(p, "g", v1, [["question", "a scope"]]), task: "g", next: "question", briefs: [[v1, null], [v2, null]] },
    { name: "a goal's full round with a question, answered", make: (p) => owner(p, "g", v1, round(p, "g", v1, [["question", "a scope"]])), task: "g", next: "narrow", briefs: [[v1, "narrow"]] },
    { name: "the owner's approval after a goal's full round", make: (p) => (round(p, "g", v1, [["question", "a scope"]]), owner(p, "g", v1)), task: "g", next: "work", file: v1, briefs: [[v1, null]] },
    {
      name: "a goal's narrow round with a fix of the full round left",
      make: (p) => (round(p, "g", v1, [["fix", "a gap"]]), round(p, "g", v2, [["fix", "a gap"]])),
      task: "g",
      next: "corrected",
      file: v2,
      briefs: [[v2, null], [v3, null]],
    },
    {
      name: "a goal's narrow round with a question of the full round's class, open",
      make: (p) => {
        owner(p, "g", v1, round(p, "g", v1, [["question", "a scope"]]));
        round(p, "g", v1, [["question", "a scope"]]);
      },
      task: "g",
      next: "question",
      briefs: [[v1, null], [v3, null]],
    },
    {
      // The returning class of round 2: the gate the narrow round opened, once answered, is followed by the
      // record of corrections of that narrow round, never by another narrow round.
      name: "a goal's narrow round with a question of the full round's class, answered",
      make: (p) => {
        owner(p, "g", v1, round(p, "g", v1, [["question", "a scope"]]));
        owner(p, "g", v1, round(p, "g", v1, [["question", "a scope"]]));
      },
      task: "g",
      next: "corrected",
      briefs: [[v1, null], [v3, null]],
    },
    { name: "a goal's narrow round with a question of a new class", make: (p) => (round(p, "g", v1, [["fix", "a gap"]]), round(p, "g", v2, [["question", "a new scope"]])), task: "g", next: "work", file: v2, briefs: [[v2, null]] },
  ];
  for (const row of rows) {
    const p = base();
    try {
      row.make(p);
      const file = row.file ?? v1;
      const n = next(p, row.task, file);
      if (row.next === "work") works(p, row.task, file);
      else if (row.next === "question") assert.equal(n.kind, "question", n.say);
      else if (row.next === "narrow") assert.match(n.say, /narrow round \d+ of the review of the statement/);
      else {
        assert.match(n.say, /round\.mjs corrected/);
        assert.doesNotMatch(n.say, /narrow round/, "the record of corrections, never a narrow round");
        // --task names the same with the corrected file given, before the record.
        assert.match(next(p, row.task, row.briefs.at(-1)[0]).say, /round\.mjs corrected/);
      }
      for (const [st, want] of row.briefs) {
        const b = brief(p, row.task, st);
        if (want === "narrow") {
          assert.equal(b.code, 0, b.out);
          assert.match(b.out, /^Narrow: true$/m);
        } else {
          assert.equal(b.code, 1, `no round on version ${st.hash.slice(0, 12)}: ${b.out}`);
          assert.match(b.out, /no brief written/);
          if (row.next === "corrected") assert.match(b.out, /round\.mjs corrected/, "the refusal names the record of corrections");
        }
      }
    } catch (e) {
      e.message = `${row.name}: ${e.message}`;
      throw e;
    }
  }
});

// ── The kind of every finding of a statement is the reviewer's, and a question is never filed ─────────

test("[check.round-brief.record-refused] round.mjs record writes no round of a statement with a finding the reviewer gives no kind, a fix, a suggestion or a question, and none whose question the triage files as later or limitation, on a task's statement and a goal's", () => {
  const v1 = statement();
  const rows = [
    { name: "a row of three cells", task: "t", rows: ["| a gap | important | change |"], triage: ["a gap · usual path: the work"], why: /a gap.*no kind/ },
    { name: "a kind that is none of the three", task: "t", rows: ["| a gap | important | change | usual: the work | maybe | the evidence |"], triage: ["a gap · usual path: the work"], why: /a gap.*no kind/ },
    { name: "a question filed later", task: "t", rows: [ROW.question("a scope")], triage: ["a scope · later: issues/0001-a-scope.md"], why: /a scope.*question.*later/ },
    { name: "a question filed as a limitation", task: "t", rows: [ROW.question("a scope")], triage: ["a scope · limitation"], why: /a scope.*question.*limitation/ },
    { name: "a question of a goal's full round filed later", task: "g", rows: [ROW.question("a scope")], triage: ["a scope · later: issues/0001-a-scope.md"], why: /a scope.*question.*later/ },
  ];
  for (const row of rows) {
    const p = base();
    p.put("issues/0001-a-scope.md", "# a scope\n\nThe class a scope, for later.\n");
    p.put("docs/limitations.md", "# Limitations\n\n- a scope: a limitation.\n");
    p.commit("the files a finding may be filed in");
    const b = brief(p, row.task, v1);
    assert.equal(b.code, 0, `${row.name}: ${b.out}`);
    const reply = writeFile(`${briefLines(b.out)}\nBy: m (p)\n\n${row.rows.join("\n")}\n`);
    const r = p.tool("round.mjs", ["record", row.task, "--from", reply, "--triage", writeFile(row.triage.join("\n"))]);
    assert.equal(r.code, 1, `${row.name}: ${r.out}`);
    assert.match(r.out, /no record written/, row.name);
    assert.match(r.out, row.why, `${row.name}: ${r.out}`);
    assert.deepEqual(readdirSync(join(p.dir, "reviews/rounds")).filter((f) => f.endsWith(".md")), [], `${row.name}: no round written`);
    // The same reply with the kind given and the question left to the owner is recorded, and it holds the approval.
    if (/question/.test(row.name)) {
      const ok = p.tool("round.mjs", ["record", row.task, "--from", reply, "--triage", writeFile("a scope · not fixable")]);
      assert.equal(ok.code, 0, `${row.name}: ${ok.out}`);
      p.commit("the round");
      assert.equal(next(p, row.task, v1).kind, "question", `${row.name}: the question waits for the owner`);
    }
  }
});

// ── No record of corrections after the owner's approval of a version ─────────────────────────────────

// The owner's explicit approval of a version after a round approves that version and ends what followed
// the round (derived.statement-next): a record of corrections of the round after it, of any version, is
// refused by its writer, and one found in the records, as written by hand, cannot be read (D-220).
test("[check.statement-correction.refused] after the owner's approval of a version made after a round of the statement, round.mjs corrected writes no record of corrections of that round, of the version he approved or of another, on a task's review and on a goal's narrow round, his approval staying in force; a record of corrections made after his approval cannot be read", () => {
  const v1 = statement();
  const v2 = statement({ extra: "The version the owner approved.\n" });
  const v3 = statement({ extra: "The fix of the round.\n" });
  const rows = [
    { name: "a task's review with a fix", task: "t", make: (p) => round(p, "t", v1, [["fix", "a gap"]]), fixed: ["a gap"] },
    { name: "a task's review with a fix and a question, answered", task: "t", make: (p) => { const r = round(p, "t", v1, [["fix", "a gap"], ["question", "a scope"]]); owner(p, "t", v1, r); return r; }, fixed: ["a gap"] },
    { name: "a task's review with a question, answered", task: "t", make: (p) => { const r = round(p, "t", v1, [["question", "a scope"]]); owner(p, "t", v1, r); return r; }, fixed: [], also: [v1] },
    { name: "a goal's narrow round with a fix of the full round left", task: "g", make: (p) => (round(p, "g", v1, [["fix", "a gap"]]), round(p, "g", v3, [["fix", "a gap"]])), fixed: ["a gap"] },
  ];
  for (const row of rows) {
    const p = base();
    try {
      const r = row.make(p);
      owner(p, row.task, v2);
      works(p, row.task, v2);
      for (const st of [v3, v2, ...(row.also ?? [])]) {
        if (st === v3 && row.task === "g") continue;
        const out = corrected(p, row.task, r, st, row.fixed);
        assert.equal(out.code, 1, `on version ${st.hash.slice(0, 12)}: ${out.out}`);
        assert.match(out.out, /no record written/);
        assert.match(out.out, /owner's approval/, out.out);
        assert.deepEqual(records(p), [], "nothing written");
      }
      works(p, row.task, v2);
      // A record of corrections made after his approval, sealed as a writer would seal it: no reader takes it.
      const inputs = readTaskInputs(p.config());
      const after = inputs.records.approvals.filter((a) => a.task === row.task).map((a) => a.time);
      const time = timeAfter(...after);
      writeSealed(join(p.dir, "reviews/tasks"), () => `${time.replace(/[-:]/g, "")}-${row.task}-corrected.md`, ["Record: corrected", `Task: ${row.task}`, `Round: ${r}`, `Read-hash: ${inputs.rounds.find((x) => x.file === r).statementHash}`, `Statement-hash: ${v3.hash}`, "Gate-paths: tools/ont-check/", ...(row.fixed.length ? ["Fixed:", ...row.fixed.map((c) => `- ${c}`)] : []), `Time: ${time}`, ""].join("\n"));
      const read = readTaskInputs(p.config());
      assert.ok(read.malformed.some((m) => /after the owner's approval/.test(m)), `the record cannot be read: ${read.malformed.join("; ")}`);
      assert.equal(approvedHash(read.rounds, row.task, null, read.records.approvals), v2.hash, "his approval stays in force");
    } catch (e) {
      e.message = `${row.name}: ${e.message}`;
      throw e;
    }
  }
});
