// The class test of task enforcement-rules-spend (D-209, D-210, D-211): no step stops by tokens at any spend
// and with any old data of a budget; the line of spend; the ceiling of the review of a result and the three
// outcomes after it; and the outcome merge as is, read by --task, round.mjs brief, done.mjs, the writer of
// the owner's answer and the guard of the merge gate.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../lib.mjs";
import { CAUSE, nextRound } from "../review-rounds.mjs";
import { sealed } from "../seal.mjs";
import { readStatement, readTaskInputs, sha256, taskNext, taskState } from "../tasks.mjs";
import { shared, temp as caseTemp, test } from "./temps.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const RULES = JSON.parse(readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMITTER_DATE", "GIT_AUTHOR_DATE", "NODE_TEST_CONTEXT", "ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_GROK_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "ONT_GH_CMD"]) delete GIT_ENV[k];
const temp = (name = "ont-rules-spend-") => caseTemp(name);
const writeFile = (text) => {
  const f = join(temp("ont-file-"), "file.txt");
  writeFileSync(f, text);
  return f;
};
const ENGLISH = shared(() => writeFile("yes"));

// ── Rounds as data, for derived.next-round alone ─────────────────────────────────────────────────────

// A round by its findings named: "a" an important finding of class a, "a:untested" one with no test yet,
// "a:not" one not fixable, "a:later" and "a:limitation" filed ones; acceptance, the findings of acceptance.
const named = (number, names, { narrow = false, step = "result-review", time, acceptance = [], condition = false, file } = {}) => {
  const f = (n) => {
    const [cls, how = ""] = n.split(":");
    return { cls, weight: "important", ofChange: true, fixable: !["not", "later", "limitation"].includes(how), filed: ["later", "limitation"].includes(how) ? how : null, file: how === "later" ? "issues/0001-x.md" : how === "limitation" ? "docs/limitations.md" : null, test: how === "untested" || ["later", "limitation"].includes(how) ? null : "t.mjs" };
  };
  return { task: "t", step, narrow, number, time, file: file ?? `${time}-${narrow ? "narrow-" : ""}${number}.md`, tokens: { new: 1, cached: 0, out: 1 }, findings: names.map(f), acceptance: { findings: acceptance.map(f) }, ...(condition ? { condition: true } : {}) };
};
const T = (h, m = 0) => `2026-12-01T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`;

// ── A project: the templates with the tool, its records and the keys of the gate, in a repository ───────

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
    return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout, stderr: r.stderr };
  };
  const config = () => loadConfig(join(dir, "ont.config.json"));
  const gate = (base = git("rev-parse", "main"), head = git("rev-parse", "HEAD")) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/merge-gate.mjs"), "guard", "--base", base, "--head", head, "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: r.stdout, codes: [...r.stdout.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]) };
  };
  const inputs = () => readTaskInputs(config());
  const next = (statement = null, task = "t") => {
    const i = inputs();
    return taskNext({ rounds: i.rounds, spend: i.records.spend, done: i.records.done, approvals: i.records.approvals, task, statement: statement ? readStatement(statement.file) : null, malformed: i.malformed, needFile: Boolean(statement), head: git("rev-parse", "HEAD"), tickets: i.records.tickets, acceptTasks: i.records.acceptTasks });
  };
  return { dir, put, git, commit, tool, config, gate, inputs, next };
}
function registry(entries) {
  const d = temp("ont-registry-");
  writeFileSync(join(d, "entries.json"), JSON.stringify(entries));
  writeFileSync(join(d, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(d, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
  return `${process.execPath} ${join(d, "registry.mjs")}`;
}
const answered = (question, meaning) => ({ question, options: [{ key: "a", meaning }], answer: { by: "owner", date: "2026-12-02", option: "a" } });

// The base: main with the merge by the state of the task, seals, the goals, the owner's permission to publish
// goal g, and old keys of a budget where asked; the task's branch from it.
function base({ goals = { g: ["t"], enforcement: ["t"] }, budgetKeys = false, fromLogs = false } = {}) {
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
    spend: { fromLogs },
    goals,
    statements: { todoHeadings: ["What to do"] },
    ...(budgetKeys ? { budget: { newInput: 10, output: 10, reserve: 1.5 } } : {}),
  });
  p.put("ont.config.json", JSON.stringify(cfg, null, 2));
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs", "issues"]) p.put(`${d}/.keep`, "");
  p.put("docs/page.md", "# A page\n\nA line of text.\n");
  p.git("init", "-q", "-b", "main");
  p.commit("main");
  const cmd = registry({ 50: answered("Publish the work of g?", "publish") });
  const r = p.tool("approve.mjs", ["--kind", "publish", "--scope", "g", "--question", "50", "--english", ENGLISH], { ONT_REGISTRY_CMD: cmd });
  assert.equal(r.code, 0, r.out);
  p.commit("the permission to publish");
  p.git("checkout", "-q", "-b", "task");
  return p;
}
const copy = (p) => {
  const dir = temp("ont-copy-");
  cpSync(p.dir, dir, { recursive: true });
  return helpers(dir);
};
// A statement outside the repository, with the old lines of a budget where asked, small limits that any
// spend passes, and a reserve the tool once could not read where asked.
function statement({ budget = true, reserve = "1.5", done = "true", goal = "g" } = {}) {
  const f = join(temp("ont-statement-"), "statement.md");
  writeFileSync(f, `# A statement\n\n## What to do\n\n1. one\n2. two\n\n${done === null ? "" : `Done-when: ${done}\n`}${goal ? `Goal: ${goal}\n` : ""}${budget ? `Budget-new-input: 10\nBudget-output: 10\nBudget-reserve: ${reserve}\n` : ""}`);
  return { file: f, hash: sha256(readFileSync(f)) };
}
const briefLines = (out) => out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Budget-new-input|Budget-output|Budget-reserve|Gate-paths|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
// The evidence of acceptance a reply names since D-291, which the tests of task enforcement-gates-reporting
// prove: the commit of the brief and a place read for a verdict clean or a confirmed condition, and a label for
// a finding of a refused acceptance.
const withEvidence = (lines, rest) => {
  const commit = String(lines).match(/^Commits: (\S+)/m)?.[1];
  let out = String(rest).replace(/^(- [^·\n|]+ · (?:important|nit) · (?:change|before))$/gm, "$1 · inferred: the reviewer read the diff");
  if (commit && /^(Acceptance: (clean|pass)|Condition: holds)\s*$/m.test(out) && !/^Evidence:/m.test(out)) out += `\nEvidence:\n- commit ${commit}\n- read tools/ont-check/tasks.mjs:1`;
  return out;
};
const reply = (lines, rest) => writeFile(`${lines}\n${withEvidence(lines, rest)}\n`);
// The configuration's key spend.fromLogs switched on, after the rounds a test writes without logs.
function fromLogs(p) {
  const cfg = JSON.parse(readFileSync(join(p.dir, "ont.config.json"), "utf8"));
  p.put("ont.config.json", JSON.stringify({ ...cfg, spend: { fromLogs: true } }, null, 2));
  p.commit("spend from the logs");
}
function statementRound(p, st, env = {}) {
  const b = p.tool("round.mjs", ["brief", "t", "--step", "statement", "--statement", st.file], env);
  assert.equal(b.code, 0, b.out);
  const r = p.tool("round.mjs", ["record", "t", "--from", reply(briefLines(b.out), "By: m (p)")], env);
  assert.equal(r.code, 0, r.out);
  p.commit("a round of the statement");
}
// A round of the result: its findings on merging, each "class" with its triage, and its acceptance.
function resultRound(p, st, { findings = [], triage = {}, condition = false, acceptance = "Acceptance: clean", cause = null } = {}) {
  const b = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file, ...(cause ? ["--cause", writeFile(cause)] : [])]);
  assert.equal(b.code, 0, b.out);
  const rows = findings.map((c) => `| ${c} | important | change |`).join("\n");
  const rest = `By: m (p)\n\n${rows}\n\nCondition: ${condition ? "holds" : "not yet"}\n${acceptance}`;
  const tri = findings.map((c) => `${c} · ${triage[c] ?? "usual path: the work"}`).join("\n");
  const r = p.tool("round.mjs", ["record", "t", "--from", reply(briefLines(b.out), rest), ...(findings.length ? ["--triage", writeFile(`${tri}\n`)] : [])]);
  assert.equal(r.code, 0, r.out);
  p.commit("a round of the result");
  return readdirSync(join(p.dir, "reviews/rounds")).filter((f) => f.includes("-t-result-")).sort().at(-1);
}
// The work of the task, then its record of done, committed.
function workAndDone(p, st, line = `${Math.random()}`) {
  p.put("docs/page.md", `${readFileSync(join(p.dir, "docs/page.md"), "utf8")}A line of the work, ${line}.\n`);
  const c = p.commit("the work");
  const d = p.tool("done.mjs", ["t", "--statement", st.file]);
  assert.equal(d.code, 0, d.out);
  p.commit("done");
  return c;
}

// The state of task t at the ceiling, once: approved, then full round 1 with two findings and full round 2
// with one, converging,
// each fixed and done again, then narrow round 1, whose findings and triage each caller gives.
let approvedOnce = null;
const approved = () => {
  if (!approvedOnce)
    shared(() => {
      const p = base();
      const st = statement();
      statementRound(p, st);
      approvedOnce = { p, st };
    });
  return { p: copy(approvedOnce.p), st: approvedOnce.st };
};
let twoFullOnce = null;
const twoFull = () => {
  if (!twoFullOnce)
    shared(() => {
      const { p, st } = approved();
      workAndDone(p, st);
      resultRound(p, st, { findings: ["a gap", "a hole"] });
      workAndDone(p, st);
      resultRound(p, st, { findings: ["a slip"] });
      workAndDone(p, st);
      twoFullOnce = { p, st };
    });
  return { p: copy(twoFullOnce.p), st: twoFullOnce.st };
};
const atCeiling = (findings = ["a seam"], triage = {}) => {
  const { p, st } = twoFull();
  const n = p.next(st);
  assert.match(n.say, /narrow round 1/, n.say);
  const round = resultRound(p, st, { findings, triage });
  return { p, st, round };
};

// ── D-209: no stop by tokens; the line of spend ─────────────────────────────────────────────────────────

// Records of spend of one contribution each, so that the task's spend is the given new input and output.
const spendRecord = (p, n, [newIn, out]) =>
  p.put(`reviews/tasks/20261101T10000${n}Z-t-spend-${n}.md`, sealed(["Record: spend", "Task: t", `Contribution: a provider · run-${n}`, `Start: 2026-11-01T09:0${n}:00Z`, `End: 2026-11-01T09:0${n}:30Z`, `Tokens-new: ${newIn}`, "Tokens-cached: 999999", `Tokens-out: ${out}`, ""].join("\n")));
// Spend below, exactly at and above the old limits of 10 and 10, and above them with the reserve of 1.5.
const SPENDS = [[1, 1], [10, 10], [11, 11], [16, 16], [1000000, 1000000]];

test("[check.task-statement.no-token-stop-next] at every spend, with old lines of a budget, --task and --rounds name the step the records give, never a question by tokens", () => {
  const { p, st } = approved();
  const old = statement({ reserve: "1,5" });
  for (const [i, s] of SPENDS.entries()) {
    const q = copy(p);
    spendRecord(q, i + 1, s);
    q.commit("spend");
    const task = q.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]);
    assert.match(task.stdout, /^NEXT t: the executor works under version [0-9a-f]{12}, then records done with done\.mjs$/m, task.out);
    assert.doesNotMatch(task.stdout, /question|budget|REPORT|exhausted|overspend/i, task.out);
    assert.match(task.stdout, new RegExp(`^SPEND t: from the records: new input ${s[0]}, output ${s[1]}; known for \\d+ of \\d+ contributions$`, "m"));
    const rounds = q.tool("ont-check.mjs", ["--rounds"]);
    assert.match(rounds.stdout, /NEXT t: the executor works under version/, rounds.out);
    assert.doesNotMatch(rounds.stdout, /budget|REPORT/i);
  }
  // A statement with an unreadable line of the old budget, under its approval: the step is work too.
  const q = base();
  statementRound(q, old);
  const n = q.next(old);
  assert.equal(n.kind, "work", n.say);
  // The old keys budget.* of the configuration change nothing but a line of information.
  const k = base({ budgetKeys: true });
  statementRound(k, st);
  const t = k.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]);
  assert.match(t.stdout, /^NEXT t: the executor works under version/m, t.out);
  assert.match(t.stderr, /info · the configuration key budget\.newInput is retired \(D-209\)/);
});

test("[check.task-statement.no-token-stop-brief] at every spend, with old lines of a budget, round.mjs brief writes the brief, with no line Budget-", () => {
  const { p, st } = approved();
  workAndDone(p, st);
  for (const [i, s] of SPENDS.entries()) {
    const q = copy(p);
    spendRecord(q, i + 1, s);
    q.commit("spend");
    const b = q.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file]);
    assert.equal(b.code, 0, b.out);
    assert.match(b.out, /^BRIEF t: full round 1 of the result/m);
    assert.doesNotMatch(b.out, /^Budget-/m);
  }
});

test("[check.task-statement.no-token-stop-done] at every spend, with old lines of a budget, done.mjs writes the record of done, with no line Budget-", () => {
  const { p, st } = approved();
  for (const [i, s] of SPENDS.entries()) {
    const q = copy(p);
    spendRecord(q, i + 1, s);
    q.put("docs/page.md", `# A page\n\nThe work ${i}.\n`);
    q.commit("spend and work");
    const d = q.tool("done.mjs", ["t", "--statement", st.file]);
    assert.equal(d.code, 0, d.out);
    const rec = readdirSync(join(q.dir, "reviews/tasks")).find((f) => f.endsWith("-t-done.md"));
    assert.doesNotMatch(readFileSync(join(q.dir, "reviews/tasks", rec), "utf8"), /^Budget-/m);
  }
});

test("[check.task-statement.no-token-stop-merge] at every spend, with old lines of a budget, a task whose last round is clean with its acceptance passes the guard", () => {
  const { p, st } = approved();
  workAndDone(p, st);
  resultRound(p, st);
  for (const [i, s] of SPENDS.entries()) {
    const q = copy(p);
    spendRecord(q, i + 1, s);
    q.commit("spend");
    const g = q.gate();
    assert.ok(!g.codes.includes("TASK_NOT_DONE"), g.out);
    assert.match(q.next(st).say, /^done: /);
  }
});

test("[check.task-statement.old-budget-history] lines Budget-, an unreadable Budget-reserve: 1,5, Overspend: and snapshots with limits are history: the check refuses none and compares no Overspend:; the keys budget.* give a line of information and the command goes on", () => {
  const p = base({ budgetKeys: true });
  const st = statement({ reserve: "1,5" });
  statementRound(p, st);
  workAndDone(p, st);
  const r = resultRound(p, st);
  // A round with Overspend: and a snapshot with limits, as written before D-209.
  const roundText = readFileSync(join(p.dir, "reviews/rounds", r), "utf8").replace(/^Seal: .*\n/, "");
  p.put(`reviews/rounds/${r}`, sealed(roundText.replace(/^(Brief-time: .*)$/m, "$1\nOverspend: new input 99 of 15, output 99 of 15")));
  p.put("reviews/tasks/20261201T000000Z-t-spend-snapshot.md", sealed(["Record: spend-snapshot", "Task: t", "Unit: t", "Round: none", "Time: 2026-12-01T00:00:00Z", "Unit-start: none", "Unit-new: 5", "Unit-cached: 0", "Unit-out: 5", "Unit-limit-new: 10", "Unit-limit-out: 10", "Unit-reserve: 1.5", `Unit-statement-hash: ${st.hash}`, "Task-limit-new: 10", "Task-limit-out: 10", "Task-reserve: 1,5", `Task-statement-hash: ${st.hash}`, ""].join("\n")));
  p.put("reviews/tasks/20261201T000001Z-t-done-old.md", sealed(["Record: done", "Task: t", `Commit: ${p.git("rev-parse", "HEAD~1")}`, `Statement-hash: ${st.hash}`, "Budget-new-input: 10", "Budget-output: 10", "Budget-reserve: 1,5", "Time: 2026-12-01T00:00:01Z", "Checks:", "- true · pass", ""].join("\n")));
  const c = p.tool("ont-check.mjs", []);
  assert.doesNotMatch(c.stdout, /Overspend|Budget-|reserve|limit/i, c.out);
  assert.match(c.stderr, /info · the configuration key budget\.reserve is retired \(D-209\): spend has no limit, and the key changes nothing/);
  const t = p.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]);
  assert.match(t.stdout, /^SPEND t: /m, t.out);
  assert.match(t.stdout, /^NEXT t: /m, t.out);
});

test("[check.task-statement.no-done-command] an approved version with no line Done-when: is the question of branch no command of done, and done.mjs refuses", () => {
  const p = base();
  const st = statement({ done: null });
  // Approved before round.mjs brief refused such a statement (D-313): the record of its one review.
  p.put("reviews/rounds/20261101T100000Z-t-statement-1.md", ["Task: t", "Step: statement-review", "Narrow: false", "Number: 1", "Time: 2026-11-01T10:00:00Z", "By: m (p)", `Statement-hash: ${st.hash}`, "Approval-rule: one-review", ""].join("\n"));
  p.commit("a round of the statement");
  const n = p.next(st);
  assert.equal(n.branch, "no command of done", n.say);
  assert.equal(n.kind, "question");
  assert.match(p.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]).stdout, /^NEXT t: the approved statement has no line Done-when: with a command of done: a question to the owner/m);
  const d = p.tool("done.mjs", ["t", "--statement", st.file]);
  assert.equal(d.code, 1, d.out);
  assert.match(d.out, /no line Done-when/);
});

test("[check.task-spend.spend-line] the line SPEND gives new input and output with cached tokens left out, from the records, from the logs of a task of a goal and of a task alone, and from the snapshot of the version", () => {
  const { p, st } = approved();
  spendRecord(p, 1, [7, 3]);
  spendRecord(p, 2, [5, 4]);
  p.commit("spend");
  const out = p.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]).stdout;
  assert.match(out, /^SPEND t: from the records: new input 12, output 7; known for \d+ of \d+ contributions$/m, out);
  assert.doesNotMatch(out, /999999|of 10|×|half|limit|REPORT/);
  // From the logs: a task of goal g and a task alone.
  for (const goal of ["g", null]) {
    // A task listed under one goal: the count of spend from the logs refuses one under two.
    const q = base({ goals: goal ? { g: ["t"] } : { g: ["u"] } });
    const s = statement({ goal });
    const logs = temp("ont-logs-");
    mkdirSync(join(logs, "claude"));
    writeFileSync(join(logs, "claude", "exec-1.jsonl"), [JSON.stringify({ type: "user", sessionId: "exec-1", timestamp: "2026-01-01T00:00:00Z", message: { role: "user", content: "task t" } }), JSON.stringify({ type: "assistant", sessionId: "exec-1", timestamp: "2099-01-01T00:00:01Z", message: { id: "m1", role: "assistant", usage: { input_tokens: 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 500, output_tokens: 9 } } })].join("\n") + "\n");
    const env = { ONT_CLAUDE_LOGS: join(logs, "claude"), ONT_CODEX_LOGS: join(logs, "codex"), ONT_EXECUTOR_SESSIONS: "exec-1" };
    statementRound(q, s);
    fromLogs(q);
    const t = q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file], env);
    assert.match(t.stdout, goal ? /^SPEND t: from the session logs since .*: goal g new input \d+, output \d+; task t new input \d+, output \d+$/m : /^SPEND t: from the session logs since .*: task t new input \d+, output \d+$/m, t.out);
    assert.doesNotMatch(t.stdout, /limit|REPORT|reserve/);
    assert.doesNotMatch(t.out, /ONT_GOAL_STATEMENT/);
  }
  // From the snapshot of the version, with no logs: the snapshot of another version is never taken.
  const q = base({ goals: { g: ["t"] } });
  const s = statement();
  statementRound(q, s);
  fromLogs(q);
  q.put("reviews/tasks/20261201T000000Z-t-spend-snapshot.md", sealed(["Record: spend-snapshot", "Task: t", "Unit: g", "Round: none", "Time: 2026-12-01T00:00:00Z", "Unit-start: none", "Unit-new: 70", "Unit-cached: 5", "Unit-out: 8", "Task-new: 30", "Task-cached: 5", "Task-out: 6", `Task-statement-hash: ${s.hash}`, ""].join("\n")));
  q.put("reviews/tasks/20261201T000001Z-t-spend-snapshot.md", sealed(["Record: spend-snapshot", "Task: t", "Unit: t", "Round: none", "Time: 2026-12-01T00:00:01Z", "Unit-start: none", "Unit-new: 1", "Unit-cached: 0", "Unit-out: 1", "Task-new: 1", "Task-cached: 0", "Task-out: 1", `Task-statement-hash: ${"0".repeat(64)}`, ""].join("\n")));
  q.commit("snapshots");
  const t = q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file]);
  assert.match(t.stdout, /^SPEND t: from the snapshot 20261201T000000Z-t-spend-snapshot\.md: goal g new input 70, output 8; task t new input 30, output 6$/m, t.out);
});

// ── D-210: the ceiling of the review of a result ────────────────────────────────────────────────────────

test("[check.review-round.ceiling-full] after two full rounds with findings the next is narrow, never a third full round: tested, untested, stagnating, and across an approval of a new version", () => {
  // Two full rounds converging, two important classes then one, unless the second repeats a class.
  const two = (b) => [named(1, ["a", "c"], { time: T(1) }), named(2, b, { time: T(2) })];
  assert.deepEqual([nextRound(two(["b"])).next, nextRound(two(["b"])).number], ["narrow", 1]);
  const untested = nextRound(two(["b:untested"]));
  assert.deepEqual([untested.next, untested.number], ["narrow", 1], untested.say);
  const stagnates = nextRound(two(["a"]));
  assert.equal(stagnates.next, CAUSE);
  assert.equal(stagnates.narrow, true, stagnates.say);
  assert.match(stagnates.say, /narrow round 1/);
  // The first round of an earlier version counts: the owner's approval restarts nothing.
  const rounds = two(["b:untested"]);
  const across = nextRound(rounds, { since: T(1, 30), ceiling: rounds });
  assert.equal(across.next, "narrow", across.say);
  // The review of a statement has no ceiling.
  const st = [named(1, ["a", "b"], { time: T(1), step: "statement-review" }), named(2, ["c:untested"], { time: T(2), step: "statement-review" })];
  assert.equal(nextRound(st).next, "full");
  // Through --task: after two full rounds, the narrow round.
  const { p, st: s } = twoFull();
  assert.match(p.tool("ont-check.mjs", ["--task", "t", "--statement", s.file]).stdout, /^NEXT t: narrow round 1/m);
  assert.match(p.tool("ont-check.mjs", ["--rounds"]).stdout, /NEXT t: narrow round 1/);
});

test("[check.review-round.ceiling-outcomes] after the narrow round at the ceiling, and after the one round that follows a confirmed condition, each finding left has its outcome, no round and no fixes; done.mjs refuses", () => {
  const rounds = [named(1, ["a"], { time: T(1) }), named(2, ["b"], { time: T(2) }), named(1, ["c", "d:later"], { time: T(3), narrow: true, acceptance: ["e"] })];
  const n = nextRound(rounds);
  assert.equal(n.next, "question", n.say);
  assert.match(n.say, /c: usual path, a question to the owner at the gate of approval of work/);
  assert.match(n.say, /e: usual path, a question to the owner at the gate of approval of work/);
  assert.match(n.say, /d: a ticket later, issues\/0001-x\.md/);
  assert.doesNotMatch(n.say, /full round|narrow round \d|fix its findings/);
  // After a confirmed condition: C, then the one narrow round with a finding.
  const c = [named(1, ["a"], { time: T(1), condition: true }), named(1, ["b"], { time: T(2), narrow: true })];
  const nc = nextRound(c);
  assert.equal(nc.next, "question", nc.say);
  assert.match(nc.say, /b: usual path, a question to the owner at the gate of approval of work/);
  // Through --task and done.mjs.
  const { p, st } = atCeiling(["a seam"]);
  const t = p.next(st);
  assert.equal(t.kind, "question", t.say);
  assert.match(p.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]).stdout, /^NEXT t: the ceiling of the review of the result is spent at .*a seam: usual path, a question to the owner at the gate of approval of work/m);
  p.put("docs/page.md", "# A page\n\nA fix.\n");
  p.commit("a fix");
  const d = p.tool("done.mjs", ["t", "--statement", st.file]);
  assert.equal(d.code, 1, d.out);
  assert.match(d.out, /not work on the result: the ceiling of the review of the result is spent/);
});

test("[check.review-round.ceiling-brief] a brief after the narrow round at the ceiling is refused; the owner's answer to its gate gives one round, after which the brief is refused again", () => {
  const { p, st, round } = atCeiling(["a seam"]);
  const refused = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file]);
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.out, /no brief written: the task's next action is not a round: the ceiling of the review of the result is spent/);
  const cmd = registry({ 7: answered(`Task t: the gate of ${round}`, "answer") });
  const a = p.tool("approve.mjs", ["t", "--statement", st.file, "--english", ENGLISH, "--question", "7", "--kind", "gate", "--round", round], { ONT_REGISTRY_CMD: cmd });
  assert.equal(a.code, 0, a.out);
  assert.doesNotMatch(readFileSync(join(p.dir, "reviews/tasks", readdirSync(join(p.dir, "reviews/tasks")).find((f) => f.endsWith("-t-gate-answer.md"))), "utf8"), /^Outcome:/m);
  p.commit("the answer");
  // The answer allows work again, then the one round on its record of done; the narrow round found no fewer
  // classes than the full round before it, so the round comes after the analysis of the cause.
  workAndDone(p, st);
  const one = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file, "--cause", writeFile("The fix of a slip left its neighbour a seam; the cause is one reader.\n")]);
  assert.equal(one.code, 0, one.out);
  const r = p.tool("round.mjs", ["record", "t", "--from", reply(briefLines(one.out), "By: m (p)\n\n| a rib | important | change |\n\nCondition: not yet\nAcceptance: clean"), "--triage", writeFile("a rib · usual path: the work\n")]);
  assert.equal(r.code, 0, r.out);
  p.commit("the one round");
  const again = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file]);
  assert.equal(again.code, 1, again.out);
  assert.match(again.out, /the ceiling of the review of the result is spent/);
});

test("[check.review-round.ceiling-end] the narrow round at the ceiling whose findings are all filed, a ticket later for a finding inside the statement among them, ends the step with the merge; one usual path left is the question", () => {
  const { p: q, st } = twoFull();
  q.put("issues/0001-a-seam.md", "# A seam\n\nThe class a seam, inside the approved statement, put off.\n");
  q.put("docs/limitations.md", `${existsSync(join(q.dir, "docs/limitations.md")) ? readFileSync(join(q.dir, "docs/limitations.md"), "utf8") : "# Limitations\n"}\nThe class a rare fold: a user meets it.\n`);
  q.commit("the filings");
  resultRound(q, st, { findings: ["a seam", "a rare fold"], triage: { "a seam": "later: issues/0001-a-seam.md", "a rare fold": "limitation" } });
  const n = q.next(st);
  assert.equal(n.branch, "done", n.say);
  assert.match(q.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]).stdout, /^NEXT t: done: /m);
  const { p } = atCeiling(["a seam"]);
  const u = p.next(st);
  assert.equal(u.kind, "question");
  assert.match(u.say, /a seam: usual path, a question to the owner at the gate of approval of work/);
});

test("[check.review-round.ceiling-merge-gate] the guard passes a task after the narrow round at the ceiling whose findings are all filed, and refuses one with a finding of the usual path and no answer", () => {
  const { p: q, st } = twoFull();
  q.put("issues/0001-a-seam.md", "# A seam\n\nThe class a seam, put off.\n");
  q.commit("the ticket");
  workAndDone(q, st);
  resultRound(q, st, { findings: ["a seam"], triage: { "a seam": "later: issues/0001-a-seam.md" } });
  const ok = q.gate();
  assert.ok(!ok.codes.includes("TASK_NOT_DONE"), ok.out);
  const { p } = atCeiling(["a seam"]);
  const g = p.gate();
  assert.ok(g.codes.includes("TASK_NOT_DONE"), g.out);
});

// ── D-211: the outcome merge as is ──────────────────────────────────────────────────────────────────────

// The owner's answer to the gate of a round, by approve.mjs, with an option tagged [accept] or not.
const answer = (p, st, round, meaning, n = 9) => p.tool("approve.mjs", ["t", "--statement", st.file, "--english", ENGLISH, "--question", String(n), "--kind", "gate", "--round", round], { ONT_REGISTRY_CMD: registry({ [n]: answered(`Task t: the gate of ${round}`, meaning) }) });

test("[check.owner-approval.accept-record] an option tagged [accept] is recorded with Outcome: merge as is within its scope; outside it, and on --kind approval and --kind publish, it is refused and nothing is written", () => {
  const { p, st, round } = atCeiling(["a seam"]);
  const tasks = () => readdirSync(join(p.dir, "reviews/tasks")).length;
  // Before the ceiling: the gate of the first full round.
  const first = readdirSync(join(p.dir, "reviews/rounds")).filter((f) => f.includes("-t-result-")).sort()[0];
  let n = tasks();
  assert.match(answer(p, st, first, "accept").out, /holds only at the gate of a round at which the ceiling of the review of the result is spent/);
  assert.equal(tasks(), n);
  // On --kind approval and on --kind publish.
  const h = st.hash.slice(0, 12);
  assert.match(p.tool("approve.mjs", ["t", "--statement", st.file, "--english", ENGLISH, "--question", "3", "--kind", "approval"], { ONT_REGISTRY_CMD: registry({ 3: answered(`Approve task t, version ${h}?`, "accept") }) }).out, /tagged \[accept\].*answers only the gate of a round/);
  assert.match(p.tool("approve.mjs", ["--kind", "publish", "--scope", "g", "--question", "4", "--english", ENGLISH], { ONT_REGISTRY_CMD: registry({ 4: answered("Publish the work of g?", "accept") }) }).out, /tagged \[accept\].*answers only the gate of a round/);
  assert.equal(tasks(), n);
  // A task outside the goal enforcement, and after the goal's list is gone.
  for (const goals of [{ g: ["t"], enforcement: ["u"] }, { g: ["t"] }]) {
    const q = copy(p);
    const cfg = JSON.parse(readFileSync(join(q.dir, "ont.config.json"), "utf8"));
    q.put("ont.config.json", JSON.stringify({ ...cfg, goals }, null, 2));
    const r = answer(q, st, round, "accept");
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /goal enforcement/);
  }
  // Within its scope, with the tag and without it.
  const ok = answer(p, st, round, "accept");
  assert.equal(ok.code, 0, ok.out);
  const rec = (re) => readFileSync(join(p.dir, "reviews/tasks", readdirSync(join(p.dir, "reviews/tasks")).filter((f) => re.test(f)).sort().at(-1)), "utf8");
  assert.match(rec(/-t-gate-answer/), /^Outcome: merge as is$/m);
  assert.doesNotMatch(rec(/-t-gate-answer/), /^Budget-/m);
  const q = copy(p);
  n = readdirSync(join(q.dir, "reviews/tasks")).length;
  assert.equal(answer(q, st, round, "answer", 10).code, 0);
  const of10 = readdirSync(join(q.dir, "reviews/tasks")).map((f) => readFileSync(join(q.dir, "reviews/tasks", f), "utf8")).filter((t) => /^Question: 10$/m.test(t));
  assert.equal(of10.length, 1);
  assert.doesNotMatch(of10[0], /^Outcome:/m);
});

test("[check.review-round.accept-next] with the outcome merge as is --task names each missing ticket, then the merge; the brief is refused and done.mjs is not; without the tag one more round; with no answer a finding of acceptance is not filed later", () => {
  const { p, st, round } = atCeiling(["a seam"]);
  // With no answer, a finding of acceptance triaged later is refused by round.mjs record: at the narrow
  // round itself, before any answer.
  const nb = twoFull().p;
  // With the tag: the ticket is missing.
  assert.equal(answer(p, st, round, "accept").code, 0);
  p.commit("the answer");
  let n = p.next(st);
  assert.equal(n.kind, "work", n.say);
  assert.match(n.say, /merges .* as is \(D-211\): file each finding left as a ticket later under issues\/ that holds its class word for word, "a seam"; then merge/);
  const b = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file]);
  assert.equal(b.code, 1, b.out);
  assert.equal(p.gate().codes.includes("TASK_NOT_DONE"), true);
  // With the ticket: the merge.
  p.put("issues/0002-a-seam.md", "# Left by the narrow round\n\na seam\n");
  p.commit("the ticket");
  n = p.next(st);
  assert.equal(n.branch, "done", n.say);
  assert.match(n.say, /merge/);
  const d = p.tool("done.mjs", ["t", "--statement", st.file]);
  assert.equal(d.code, 0, d.out);
  // Without the tag: one more round, with no ceiling for it.
  const q = atCeiling(["a seam"]);
  assert.equal(answer(q.p, q.st, q.round, "answer").code, 0);
  q.p.commit("the answer");
  assert.match(q.p.next(q.st).say, /(full|narrow) round \d/);
  // The latest answer decides: an answer without the tag after one with it gives the round.
  assert.equal(answer(p, st, round, "answer", 11).code, 0);
  assert.doesNotMatch(p.next(st).say, /as is/);
  // At the gate of a finding not fixable of a round past the ceiling, as in a step with more rounds than it.
  const many = [named(1, ["a"], { time: T(1) }), named(2, ["b"], { time: T(2) }), named(1, ["c"], { time: T(3), narrow: true }), named(3, ["d:not"], { time: T(4), acceptance: ["e"] })];
  const last = many.at(-1);
  const out = nextRound(many, { answered: new Set([last.file]), accepted: new Map([[last.file, { file: "answer.md" }]]), tickets: [{ file: "issues/0003-x.md", text: "d and e" }] });
  assert.equal(out.next, "clean", out.say);
  assert.equal(out.accepted, true);
  const missing = nextRound(many, { answered: new Set([last.file]), accepted: new Map([[last.file, { file: "answer.md" }]]), tickets: [{ file: "issues/0003-x.md", text: "only d" }] });
  assert.equal(missing.next, "tickets");
  assert.deepEqual(missing.missing, ["e"]);
  // No answer: round.mjs record refuses a finding of acceptance triaged later, as before.
  nb.put("issues/0002-an-item-unmet.md", "# Left\n\nan item unmet\n");
  nb.commit("a ticket");
  const b2 = nb.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file]);
  assert.equal(b2.code, 0, b2.out);
  const r = nb.tool("round.mjs", ["record", "t", "--from", reply(briefLines(b2.out), "By: m (p)\n\nCondition: not yet\nAcceptance: refused\n- an item unmet · important · change"), "--triage", writeFile("an item unmet · later: issues/0002-an-item-unmet.md\n")]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /an item of the approved statement not met is not put off/);
});

test("[check.review-round.accept-merge-gate] the guard passes a ticket added after the checked commit with the outcome merge as is and a fail of the same class in the verdicts; another change outside the records, or a ticket of another finding, is refused", () => {
  const { p, st, round } = atCeiling(["a seam"]);
  assert.equal(answer(p, st, round, "accept").code, 0);
  p.commit("the answer");
  const good = copy(p);
  good.put("issues/0002-a-seam.md", "# Left\n\na seam\n");
  good.commit("the ticket");
  const g = good.gate();
  assert.ok(!g.codes.includes("TASK_NOT_DONE") && !g.codes.includes("TASK_HEAD_UNREVIEWED"), g.out);
  const other = copy(good);
  other.put("docs/page.md", "# A page\n\nAnother change.\n");
  other.commit("another change");
  assert.ok(other.gate().codes.includes("TASK_HEAD_UNREVIEWED"));
  const wrong = copy(p);
  wrong.put("issues/0002-other.md", "# Left\n\nanother finding\n");
  wrong.commit("a ticket of another finding");
  assert.ok(wrong.gate().codes.includes("TASK_NOT_DONE"));
});

// The real sequence of task enforcement-tests-evidence-rest, where this clone has it: the round that checked
// a commit, done on it, the ticket later in a commit of its own, then the record of the round with a fail of
// the same class in its verdicts and the owner's answer, here with the outcome merge as is.
const REST = "d515e70c";
const hasRest = spawnSync("git", ["-C", TOP, "cat-file", "-e", `${REST}^{commit}`]).status === 0;
test("[check.review-round.accept-merge-gate] the real sequence of task enforcement-tests-evidence-rest passes the full guard with the outcome merge as is; another change after the checked commit is refused", { skip: hasRest ? false : `commit ${REST} is not in this clone` }, () => {
  const dir = temp("ont-rest-");
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  assert.equal(spawnSync("git", ["clone", "-q", "--shared", "--no-checkout", TOP, dir], { env: GIT_ENV }).status, 0);
  git("checkout", "-q", "-b", "rest", REST);
  const subject = git("log", "-1", "--format=%B");
  git("reset", "-q", "--soft", `${REST}~1`);
  // The verdicts of round 4 were given on a4f62d1+working-tree, a tree with uncommitted files beside the
  // checked commit, which no guard takes as a verdict on that commit (VERDICT_MISSING, before this task as
  // after it). Here they are given on the checked commit itself, as a clean tree gives them; nothing else
  // in them changes, and the commit that adds them is made again with them, so that no record of the pull
  // request is edited after it was added.
  const checked = git("rev-parse", "a4f62d16");
  for (const f of readdirSync(join(dir, "reviews/runs"))) {
    const text = readFileSync(join(dir, "reviews/runs", f), "utf8");
    if (!/^Commit: a4f62d1\+working-tree$/m.test(text)) continue;
    writeFileSync(join(dir, "reviews/runs", f), sealed(text.replace(/^Seal: .*\n/, "").replace(/^Commit: a4f62d1\+working-tree$/m, `Commit: ${checked}`)));
  }
  git("add", "-A");
  git("commit", "-q", "-m", subject);
  const baseCommit = git("rev-parse", `${REST}~5`);
  const mb = spawnSync("git", ["-C", dir, "merge-base", "--is-ancestor", "6c1bd46b", REST]).status === 0 ? git("rev-parse", "6c1bd46b") : baseCommit;
  const old = readFileSync(join(dir, "reviews/tasks/20261202T201523Z-enforcement-tests-evidence-rest-gate-answer.md"), "utf8").replace(/^Seal: .*\n/, "");
  const body = old.split("\n").filter((l) => !/^Budget-/.test(l)).join("\n").replace(/^Round: (.*)$/m, "Round: $1\nOutcome: merge as is").replace(/^Time: .*$/m, "Time: 2026-12-02T20:30:00Z");
  writeFileSync(join(dir, "reviews/tasks/20261202T203000Z-enforcement-tests-evidence-rest-gate-answer.md"), sealed(body));
  git("add", "-A");
  git("commit", "-q", "-m", "the answer with the outcome");
  // The guard of this tree, with the approach's checks of review and of run of the sequence's own commit: the
  // reviewers of its rounds gave verdicts to the checks the tool listed then, and a check of review the
  // approach gained later (task enforcement-gates-catalog added check.concept.id-changed-retired, D-251) has
  // no verdict in that history. The code of the guard is this tree's; only approach.json, its data, is the
  // sequence's, but for the rules derived.task-next and derived.approval, which this tree's code takes from its own
  // approach.json (D-300, D-305).
  const then = temp("ont-rest-tool-");
  cpSync(TOOLS, then, { recursive: true, filter: (src) => !/[\\/]test([\\/]|$)|[\\/]node_modules([\\/]|$)/.test(src.slice(TOOLS.length)) });
  const seq = JSON.parse(git("show", `${REST}:tools/ont-check/approach.json`));
  const own = JSON.parse(readFileSync(join(TOOLS, "approach.json"), "utf8"));
  writeFileSync(join(then, "approach.json"), `${JSON.stringify({ ...seq, taskNext: own.taskNext, approval: own.approval }, null, 2)}\n`);
  const guard = (head, tools = then) => {
    const r = spawnSync(process.execPath, [join(tools, "merge-gate.mjs"), "guard", "--base", mb, "--head", head, "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: GIT_ENV, cwd: dir });
    return { out: r.stdout, codes: [...r.stdout.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]) };
  };
  const ok = guard(git("rev-parse", "HEAD"));
  assert.ok(!ok.codes.some((c) => /^TASK_|^GATE_PATH|^VERDICT_|^FIX_/.test(c)), ok.out);
  // With this tree's approach.json the guard requires a verdict of each check of review the approach gained
  // after the sequence that the change selects, and of nothing else: the only VERDICT_ codes are missing
  // verdicts of checks the sequence's approach.json does not have.
  const ids = (text) => new Set(JSON.parse(text).checks.map((c) => c.id));
  const before = ids(git("show", `${REST}:tools/ont-check/approach.json`));
  const now = guard(git("rev-parse", "HEAD"), TOOLS);
  const missing = [...now.out.matchAll(/^\s*VERDICT_MISSING: (\S+):/gm)].map((m) => m[1]);
  assert.ok(missing.length > 0 && missing.every((c) => !before.has(c) && ids(readFileSync(join(TOOLS, "approach.json"), "utf8")).has(c)), now.out);
  assert.ok(!now.codes.some((c) => /^TASK_|^GATE_PATH|^FIX_/.test(c) || (/^VERDICT_/.test(c) && c !== "VERDICT_MISSING")), now.out);
  writeFileSync(join(dir, "docs/limitations.md"), `${readFileSync(join(dir, "docs/limitations.md"), "utf8")}\nAnother change.\n`);
  git("add", "-A");
  git("commit", "-q", "-m", "another change");
  assert.ok(guard(git("rev-parse", "HEAD")).codes.includes("TASK_HEAD_UNREVIEWED"));
});

// ── Round 1 of the review of the result of enforcement-rules-spend: each class over its whole extent ───────

// The class "the ceiling bypassed by the choice of a round": every reader that chooses the next round of the
// review of a result, derived.next-round over rounds, --task and round.mjs brief, after a narrow round with
// findings and after an approval of a new version, names no round the ceiling does not allow.
test("[check.review-round.ceiling-outcomes] after one full round and one narrow round with findings each finding left has its outcome, never another full round: tested, untested and stagnating, until the owner's answer gives one round", () => {
  for (const narrowFound of [["b"], ["b:untested"], ["a"]]) {
    const rounds = [named(1, ["a", "c"], { time: T(1) }), named(1, narrowFound, { time: T(2), narrow: true })];
    const n = nextRound(rounds);
    assert.equal(n.next, "question", `${narrowFound}: ${n.say}`);
    assert.doesNotMatch(n.say, /full round \d|narrow round \d/);
    // The owner's answer to its gate gives one round, of the kind the branches name with no ceiling for it.
    const a = nextRound(rounds, { answered: new Set([rounds.at(-1).file]) });
    assert.ok(["full", "narrow", CAUSE].includes(a.next), a.say);
    // After that round with findings the ceiling is spent: the outcomes again.
    const more = [...rounds, named(2, ["d"], { time: T(3) })];
    assert.equal(nextRound(more, { answered: new Set([rounds.at(-1).file]) }).next, "question");
  }
});

test("[check.review-round.ceiling-full] an approval of a new version after the ceiling is spent restarts no count: --task and round.mjs brief name no third full round, and the owner's approval gives one round of the kind the ceiling allows", () => {
  const { p, st, round } = atCeiling(["a seam"]);
  // A new version the reviewer approves alone: the outcomes of the last round still stand.
  const v2 = statement({ reserve: "2" });
  statementRound(p, v2);
  const q = p.next(v2);
  assert.equal(q.kind, "question", q.say);
  assert.match(q.say, /a seam: usual path/);
  assert.doesNotMatch(q.say, /full round 3/);
  assert.equal(p.tool("done.mjs", ["t", "--statement", v2.file]).code, 1);
  // The owner's approval of a newer version, his answer to drop an item, gives one round: work, then the
  // narrow round the ceiling allows, never a third full one.
  const v3 = statement({ reserve: "3" });
  const h = v3.hash.slice(0, 12);
  const a = p.tool("approve.mjs", ["t", "--statement", v3.file, "--english", ENGLISH, "--question", "12", "--kind", "approval"], { ONT_REGISTRY_CMD: registry({ 12: answered(`Approve task t, version ${h}, the item of ${round} dropped?`, "approve") }) });
  assert.equal(a.code, 0, a.out);
  p.commit("the owner's approval");
  workAndDone(p, v3);
  const t = p.tool("ont-check.mjs", ["--task", "t", "--statement", v3.file]).stdout;
  assert.doesNotMatch(t, /full round 3/, t);
  assert.match(t, /^NEXT t: .*narrow round 2/m, t);
  const b = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", v3.file]);
  assert.equal(b.code, 0, b.out);
  assert.match(b.out, /^BRIEF t: narrow round 2 of the result/m);
});

// The class "the outcome merge as is beyond the owner's words": the writer of the answer and the action shown
// to the executor offer and take the tag only for a task of the goal enforcement at a round at which the
// ceiling is spent.
test("[check.owner-approval.accept-record] the option tagged [accept] is refused at the narrow round after a confirmed condition before the ceiling is spent; the outcomes offer [accept] only for a task of the goal enforcement at the spent ceiling", () => {
  const { p, st } = approved();
  workAndDone(p, st);
  resultRound(p, st, { findings: ["a gap"], condition: true });
  workAndDone(p, st);
  const narrow = resultRound(p, st, { findings: ["a seam"] });
  const n = p.next(st);
  assert.equal(n.kind, "question", n.say);
  assert.doesNotMatch(n.say, /\[accept\]|merges as is/, n.say);
  const tasks = readdirSync(join(p.dir, "reviews/tasks")).length;
  const r = answer(p, st, narrow, "accept");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ceiling of the review of the result is spent/);
  assert.equal(readdirSync(join(p.dir, "reviews/tasks")).length, tasks);
  // At the spent ceiling: [accept] offered for a task of enforcement, not for a task outside it.
  const at = atCeiling(["a seam"]);
  assert.match(at.p.next(at.st).say, /\[accept\]/);
  const out = copy(at.p);
  const cfg = JSON.parse(readFileSync(join(out.dir, "ont.config.json"), "utf8"));
  out.put("ont.config.json", JSON.stringify({ ...cfg, goals: { g: ["t"], enforcement: ["u"] } }, null, 2));
  out.commit("t outside enforcement");
  const o = out.next(at.st);
  assert.equal(o.kind, "question", o.say);
  assert.doesNotMatch(o.say, /\[accept\]|merges as is/, o.say);
  assert.doesNotMatch(out.tool("ont-check.mjs", ["--task", "t", "--statement", at.st.file]).stdout, /\[accept\]/);
});

// The class "the check before the merge refuses what the guard allows": records-only takes the same tickets
// after the reviewed commit as the guard.
test("[check.review-round.accept-merge-gate] merge-gate.mjs records-only takes the tickets later of the outcome merge as is after the reviewed commit, as the guard does, and refuses any other change", () => {
  const { p, st, round } = atCeiling(["a seam"]);
  assert.equal(answer(p, st, round, "accept").code, 0);
  p.commit("the answer");
  const reviewed = readFileSync(join(p.dir, "reviews/rounds", round), "utf8").match(/^Commits: (.*)$/m)[1].split("..").at(-1).trim();
  const only = (q) => q.tool("merge-gate.mjs", ["records-only", "--reviewed", reviewed, "--head", q.git("rev-parse", "HEAD"), "--base", q.git("rev-parse", "main")]);
  const good = copy(p);
  good.put("issues/0002-a-seam.md", "# Left\n\na seam\n");
  good.commit("the ticket");
  assert.ok(!good.gate().codes.includes("TASK_HEAD_UNREVIEWED"));
  const ok = only(good);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /^RECORDS_ONLY: /m);
  const other = copy(good);
  other.put("docs/page.md", "# A page\n\nAnother change.\n");
  other.commit("another change");
  assert.equal(only(other).code, 1);
  // With no answer that merges as is, a ticket after the reviewed commit is a change no reviewer read.
  const { p: none } = atCeiling(["a seam"]);
  none.put("issues/0002-a-seam.md", "# Left\n\na seam\n");
  none.commit("a ticket");
  assert.equal(only(none).code, 1);
});

// The class "a fail waived beyond the classes the owner put off": in the real sequence of task
// enforcement-tests-evidence-rest, a fail of a class that is not a finding left of the round answered, even
// with a ticket that names it, is refused.
test("[check.review-round.accept-merge-gate] a failed verdict of a class the answer with the outcome merge as is did not put off is refused, even when a ticket holds the class", { skip: hasRest ? false : `commit ${REST} is not in this clone` }, () => {
  const dir = temp("ont-rest-");
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  assert.equal(spawnSync("git", ["clone", "-q", "--shared", "--no-checkout", TOP, dir], { env: GIT_ENV }).status, 0);
  git("checkout", "-q", "-b", "rest", REST);
  const subject = git("log", "-1", "--format=%B");
  git("reset", "-q", "--soft", `${REST}~1`);
  const checked = git("rev-parse", "a4f62d16");
  const STRAY = "A stray class no finding of the round names";
  for (const f of readdirSync(join(dir, "reviews/runs"))) {
    const text = readFileSync(join(dir, "reviews/runs", f), "utf8");
    if (!/^Commit: a4f62d1\+working-tree$/m.test(text)) continue;
    let body = text.replace(/^Seal: .*\n/, "").replace(/^Commit: a4f62d1\+working-tree$/m, `Commit: ${checked}`);
    // One verdict that passed fails now, of a class no finding of round 4 names.
    if (/^Check: check\.check\.redundant$/m.test(body)) body = body.replace(/^Verdict: pass$/m, "Verdict: fail").replace(/^Evidence: (.*)$/m, `Evidence: [${STRAY}] $1`).replace(/^Origin: /m, `Class: ${STRAY}\nOrigin: `);
    writeFileSync(join(dir, "reviews/runs", f), sealed(body));
  }
  git("add", "-A");
  git("commit", "-q", "-m", subject);
  const mb = spawnSync("git", ["-C", dir, "merge-base", "--is-ancestor", "6c1bd46b", REST]).status === 0 ? git("rev-parse", "6c1bd46b") : git("rev-parse", `${REST}~5`);
  const old = readFileSync(join(dir, "reviews/tasks/20261202T201523Z-enforcement-tests-evidence-rest-gate-answer.md"), "utf8").replace(/^Seal: .*\n/, "");
  const body = old.split("\n").filter((l) => !/^Budget-/.test(l)).join("\n").replace(/^Round: (.*)$/m, "Round: $1\nOutcome: merge as is").replace(/^Time: .*$/m, "Time: 2026-12-02T20:30:00Z");
  writeFileSync(join(dir, "reviews/tasks/20261202T203000Z-enforcement-tests-evidence-rest-gate-answer.md"), sealed(body));
  // The ticket of the class put off names the stray class too.
  const ticket = "issues/0023-findings-left-by-the-test-evidence-rest.md";
  writeFileSync(join(dir, ticket), `${readFileSync(join(dir, ticket), "utf8")}\n${STRAY}.\n`);
  git("add", "-A");
  git("commit", "-q", "-m", "the answer with the outcome");
  const r = spawnSync(process.execPath, [join(TOOLS, "merge-gate.mjs"), "guard", "--base", mb, "--head", git("rev-parse", "HEAD"), "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: GIT_ENV, cwd: dir });
  const codes = [...r.stdout.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]);
  assert.ok(codes.includes("VERDICT_FAILED"), r.stdout);
  assert.match(r.stdout, new RegExp(STRAY));
});

// The class "no stop by spend counted from the session logs": the four steps, for a task of a goal and a
// task alone, at a small and a huge spend in the logs, with old lines of a budget.
function sessionLogs(newIn, out) {
  const d = temp("ont-logs-");
  mkdirSync(join(d, "claude"));
  mkdirSync(join(d, "codex"));
  const claude = (id, entries) => writeFileSync(join(d, "claude", `${id}.jsonl`), `${entries.map((e) => JSON.stringify(e.user ? { type: "user", sessionId: id, timestamp: e.time, message: { role: "user", content: e.user } } : { type: "assistant", sessionId: id, timestamp: e.time, message: { id: e.msg, role: "assistant", usage: { input_tokens: e.new, cache_creation_input_tokens: 0, cache_read_input_tokens: 777, output_tokens: e.out } } })).join("\n")}\n`);
  claude("exec-1", [{ user: "task t", time: "2026-01-01T00:00:00Z" }, { msg: "m1", time: "2026-01-01T00:00:01Z", new: newIn, out }]);
  const env = { ONT_CLAUDE_LOGS: join(d, "claude"), ONT_CODEX_LOGS: join(d, "codex"), ONT_EXECUTOR_SESSIONS: "exec-1" };
  // The reviewer's session of a round, which holds its brief.
  const reviewer = (briefOut) => {
    const lines = briefLines(briefOut);
    const time = lines.match(/^Brief-time: (.*)$/m)[1];
    claude(`rev-${time.replace(/\D/g, "")}`, [{ user: lines, time }, { msg: `r${time}`, time, new: newIn, out }]);
  };
  return { env, reviewer };
}
for (const goal of ["g", null])
  for (const [newIn, out] of [[1, 1], [1000000000, 1000000000]])
    test(`[check.task-statement.no-token-stop-next] [check.task-statement.no-token-stop-brief] [check.task-statement.no-token-stop-done] [check.task-statement.no-token-stop-merge] spend from the session logs, ${goal ? "a task of a goal" : "a task alone"}, new input ${newIn} and output ${out}: --task, --rounds, round.mjs brief, done.mjs and the guard stop nothing`, () => {
      // A task listed under one goal: the count of spend from the logs refuses one under two.
      const q = base({ goals: goal ? { g: ["t"] } : { g: ["u"] } });
      const s = statement({ goal, reserve: "1,5" });
      const L = sessionLogs(newIn, out);
      statementRound(q, s);
      fromLogs(q);
      const task = q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file], L.env);
      assert.match(task.stdout, /^NEXT t: the executor works under version [0-9a-f]{12}, then records done with done\.mjs$/m, task.out);
      assert.match(task.stdout, /^SPEND t: from the session logs since /m, task.out);
      assert.doesNotMatch(task.stdout, /question|budget|REPORT|exhausted|overspend|limit/i, task.out);
      assert.doesNotMatch(q.tool("ont-check.mjs", ["--rounds"], L.env).stdout, /budget|REPORT|question/i);
      q.put("docs/page.md", "# A page\n\nThe work.\n");
      q.commit("the work");
      const d = q.tool("done.mjs", ["t", "--statement", s.file], L.env);
      assert.equal(d.code, 0, d.out);
      q.commit("done");
      const b = q.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", s.file], L.env);
      assert.equal(b.code, 0, b.out);
      assert.doesNotMatch(b.out, /^Budget-/m);
      L.reviewer(b.out);
      const r = q.tool("round.mjs", ["record", "t", "--from", reply(briefLines(b.out), "By: m (Anthropic, Claude)\n\nCondition: holds\nAcceptance: clean")], L.env);
      assert.equal(r.code, 0, r.out);
      q.commit("the round");
      assert.match(q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file], L.env).stdout, /^NEXT t: done: /m);
      const g = q.gate();
      assert.ok(!g.codes.includes("TASK_NOT_DONE"), g.out);
    });

// ── Round 2 of the review of the result of enforcement-rules-spend: each class over its whole extent ───────

// What one reader names next: "question", "<full|narrow> <number>", "done" or another action.
const nextOf = (n) => (n.next === "question" ? "question" : n.next === CAUSE ? `${n.narrow ? "narrow" : "full"} ${n.number}` : ["full", "narrow"].includes(n.next) ? `${n.next} ${n.number}` : n.next === "clean" ? "done" : `other: ${n.say}`);
// The three readers of the next round of the result at one state of task t, which must agree: taskNext, as
// --task gives it; derived.next-round over the task's rounds of the result alone, a round whose gate the
// owner answered, or after which he approved a version, given as such; and round.mjs brief, after the work
// and its record of done where done.mjs allows it.
function threeReaders(p, st) {
  const t = p.next(st);
  const task = t.kind === "question" ? "question" : t.branch === "done" ? "done" : t.result && ["full", "narrow", CAUSE].includes(t.result.next) ? nextOf(t.result) : `other: ${t.say}`;
  const i = p.inputs();
  const rr = i.rounds.filter((r) => r.task === "t" && r.step === "result-review").sort((a, b) => a.time.localeCompare(b.time));
  const answeredSet = new Set(i.records.approvals.filter((a) => a.task === "t" && a.kind === "gate" && a.round).map((a) => a.round));
  const approvedSet = new Set();
  for (const a of i.records.approvals.filter((x) => x.task === "t" && x.kind !== "gate")) {
    // A round at the same second comes before the approval (tasks.mjs approvalEvents).
    const before = rr.filter((r) => r.time <= a.time).at(-1);
    if (before) approvedSet.add(before.file);
  }
  const pure = nextOf(nextRound(rr, { answered: answeredSet, approved: approvedSet }));
  // The work and its record of done only where a round is named: after the end of the step a new record of
  // done would be a new result.
  const q = copy(p);
  if (t.kind !== "question" && t.branch !== "done") {
    q.put("docs/page.md", `${readFileSync(join(q.dir, "docs/page.md"), "utf8")}A line of the work, ${Math.random()}.\n`);
    q.commit("the work");
    if (q.tool("done.mjs", ["t", "--statement", st.file]).code === 0) q.commit("done");
  }
  const b = q.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file, ...(t.result?.next === CAUSE ? ["--cause", writeFile("The cause: one reader.\n")] : [])]);
  const m = b.out.match(/^BRIEF t: (full|narrow) round (\d+) of the result/m);
  const brief = b.code === 0 && m ? `${m[1]} ${m[2]}` : "refused";
  return { task, pure, brief, say: t.say };
}
// A sequence of states of the step of the result: each event, a round with its findings and condition, the
// owner's answer to the gate of the last round, or his approval of a new version; after each, what every
// reader names, which the table gives: never a round past the ceiling without an answer, one per answer.
function sequence(p, st, events) {
  let s = st;
  const seen = [];
  const check = (want, at) => {
    const r = threeReaders(p, s);
    seen.push(`${at}: ${JSON.stringify(r)}`);
    assert.equal(r.task, want, `${at}: --task names ${r.task}, the table ${want}: ${r.say}\n${seen.join("\n")}`);
    assert.equal(r.pure, want, `${at}: derived.next-round names ${r.pure}, the table ${want}\n${seen.join("\n")}`);
    assert.equal(r.brief, ["question", "done"].includes(want) ? "refused" : want, `${at}: round.mjs brief gives ${r.brief}, the table ${want}\n${seen.join("\n")}`);
  };
  for (const [i, e] of events.entries()) {
    const at = `event ${i + 1} (${JSON.stringify(e)})`;
    if (e.round) {
      workAndDone(p, s);
      const t = p.next(s);
      resultRound(p, s, { findings: e.round, condition: Boolean(e.condition), cause: t.result?.next === CAUSE ? "The cause: one reader.\n" : null });
      if (e.tests) {
        const file = readdirSync(join(p.dir, "reviews/rounds")).filter((f) => f.includes("-t-result-")).sort().at(-1);
        p.put("app/fix.test.mjs", `import { test } from "node:test";\n${e.tests.map((c) => `test("the fix of ${c}", () => {});`).join("\n")}\n`);
        p.commit("the tests of the fixes");
        const fx = p.tool("round.mjs", ["fixes", "t", "--round", file, "--from", writeFile(e.tests.map((c) => `${c} · app/fix.test.mjs · the fix of ${c}\n`).join(""))]);
        assert.equal(fx.code, 0, fx.out);
        p.commit("the record of the tests");
      }
    } else if (e.answer) {
      const file = readdirSync(join(p.dir, "reviews/rounds")).filter((f) => f.includes("-t-result-")).sort().at(-1);
      const a = answer(p, s, file, "answer", 20 + i);
      assert.equal(a.code, 0, a.out);
      p.commit("the owner's answer");
    } else if (e.approve) {
      const v = statement({ reserve: String(30 + i) });
      const a = p.tool("approve.mjs", ["t", "--statement", v.file, "--english", ENGLISH, "--question", String(40 + i), "--kind", "approval"], { ONT_REGISTRY_CMD: registry({ [40 + i]: answered(`Approve task t, version ${v.hash.slice(0, 12)}, an item dropped?`, "approve") }) });
      assert.equal(a.code, 0, a.out);
      p.commit("the owner's approval");
      s = v;
    } else if (e.reviewerVersion) {
      const v = statement({ reserve: String(30 + i) });
      statementRound(p, v);
      s = v;
    }
    if (e.next !== null) check(e.next, at);
  }
}

// The table of the sequences of the step of the result, to the ceiling of answer 1322 and past it: full,
// full, narrow; a narrow round that first confirms the condition; the round the owner allows after the narrow
// round that follows a confirmed condition, whose record of done ends no range of fixes; a change of version
// before and after the ceiling. The owner's answer gives one round of the kind the branch next round names
// with no ceiling for it (D-210), the first round of a version the kind the ceiling allows (D-213).
const SEQUENCES = {
  "full, full, narrow, then past the ceiling": [
    { round: ["a gap", "a hole"], next: "full 2" },
    { round: ["a slip"], next: "narrow 1" },
    { round: ["a seam"], next: "question" },
    { answer: true, next: "full 3" },
    { round: ["a rib"], next: "question" },
    { answer: true, next: "full 4" },
    { round: ["a fold"], next: "question" },
    { answer: true, next: "full 5" },
    { round: [], next: "done" },
  ],
  "a narrow round that first reports Condition: holds with findings": [
    { round: ["a gap"], tests: ["a gap"], next: "narrow 1" },
    { round: ["a seam"], condition: true, next: "question" },
    { answer: true, next: "narrow 2" },
    { round: ["a rib"], next: "question" },
    { answer: true, next: "full 2" },
    { round: ["a fold"], next: "question" },
  ],
  "the round the owner allows after the narrow round that follows a confirmed condition": [
    { round: ["a gap"], next: "full 2" },
    { round: ["a slip"], condition: true, next: "narrow 1" },
    { round: ["a seam"], next: "question" },
    { answer: true, next: "full 3" },
    { round: ["a rib"], next: "question" },
    { answer: true, next: "full 4" },
    { round: [], next: "done" },
  ],
  "a change of version before and after the ceiling": [
    { round: ["a gap", "a hole"], next: "full 2" },
    { reviewerVersion: true, next: "full 2" },
    { round: ["a slip"], next: "narrow 1" },
    { round: ["a seam"], next: "question" },
    { reviewerVersion: true, next: "question" },
    { approve: true, next: "narrow 2" },
    { round: ["a rib"], next: "question" },
    { approve: true, next: "narrow 3" },
    { round: [], next: "done" },
  ],
};
test("[check.review-round.ceiling-full] [check.review-round.ceiling-outcomes] [check.review-round.ceiling-brief] [check.review-round.fixes-after-narrow] the table of the step of the result, every sequence to the ceiling and past it: --task, derived.next-round and round.mjs brief agree; no round past the ceiling without the owner's answer, one round per answer", () => {
  const failed = [];
  for (const [name, events] of Object.entries(SEQUENCES)) {
    const { p, st } = approved();
    try {
      sequence(p, st, events);
    } catch (e) {
      failed.push(`${name}: ${e.message.split("\n")[0]}`);
    }
  }
  assert.deepEqual(failed, []);
});

// The class "an open gate hides the outcomes left": at a round whose outcomes are due, a finding not fixable
// beside others, NEXT names each finding left with its outcome, in --task, --rounds and done.mjs alike.
test("[check.review-round.ceiling-outcomes] at a narrow round with a finding not fixable beside a finding of the usual path and a filed one, NEXT names the open gate and the outcome of every finding left, at the ceiling and after a confirmed condition", () => {
  const rounds = [named(1, ["a"], { time: T(1) }), named(2, ["b"], { time: T(2) }), named(1, ["c", "d:not", "e:later"], { time: T(3), narrow: true })];
  const n = nextRound(rounds);
  assert.equal(n.next, "question", n.say);
  for (const re of [/c: usual path, a question to the owner at the gate of approval of work/, /d: not fixable, the open gate/, /e: a ticket later/]) assert.match(n.say, re);
  const { p: q, st: s } = twoFull();
  q.put("issues/0001-a-shelf.md", "# Left\n\na shelf\n");
  q.commit("a ticket");
  workAndDone(q, s);
  const b = q.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", s.file]);
  assert.equal(b.code, 0, b.out);
  const r = q.tool("round.mjs", ["record", "t", "--from", reply(briefLines(b.out), "By: m (p)\n\n| a seam | important | change |\n| a wall | important | change |\n| a shelf | important | change |\n\nCondition: not yet\nAcceptance: clean"), "--triage", writeFile("a seam · usual path: the work\na wall · not fixable\na shelf · later: issues/0001-a-shelf.md\n")]);
  assert.equal(r.code, 0, r.out);
  q.commit("the narrow round");
  const lines = [q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file]).stdout, q.tool("ont-check.mjs", ["--rounds"]).stdout].map((o) => o.split("\n").find((l) => l.startsWith("NEXT t:")) ?? o);
  q.put("docs/page.md", "# A page\n\nA fix.\n");
  q.commit("a fix");
  const d = q.tool("done.mjs", ["t", "--statement", s.file]);
  assert.equal(d.code, 1, d.out);
  for (const l of [...lines, d.out]) {
    assert.match(l, /a finding cannot be fixed without changing what the owner decided/, l);
    assert.match(l, /a seam: usual path, a question to the owner at the gate of approval of work/, l);
    assert.match(l, /a wall: not fixable, the open gate/, l);
    assert.match(l, /a shelf: a ticket later, issues\/0001-a-shelf\.md/, l);
  }
  // After a confirmed condition, the narrow round with the same findings.
  const { p, st } = approved();
  workAndDone(p, st);
  resultRound(p, st, { findings: ["a gap"], condition: true });
  workAndDone(p, st);
  resultRound(p, st, { findings: ["a seam", "a wall"], triage: { "a wall": "not fixable" } });
  const t = p.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]).stdout;
  assert.match(t, /^NEXT t: .*a finding cannot be fixed.*a seam: usual path, a question to the owner at the gate of approval of work.*a wall: not fixable, the open gate/m, t);
  // A finding not fixable in a full round below the ceiling is the gate alone: no outcomes are due there.
  const { p: f, st: fs } = approved();
  workAndDone(f, fs);
  resultRound(f, fs, { findings: ["a seam", "a wall"], triage: { "a wall": "not fixable" } });
  const g = f.tool("ont-check.mjs", ["--task", "t", "--statement", fs.file]).stdout;
  assert.match(g, /^NEXT t: a question to the owner: a finding cannot be fixed/m, g);
  assert.doesNotMatch(g, /usual path, a question to the owner at the gate of approval of work/);
});

// The class "the tests of spend leave out the paths of the goal's logs": the four steps, for a task of a goal
// and a task alone, at a spend in the logs below, exactly at, between the old limit and its reserve, and far
// above them, with old lines of a budget; and a goal whose total differs from its task's, its sessions given
// to different tasks.
function logsOf(sessions) {
  const d = temp("ont-logs-");
  mkdirSync(join(d, "claude"));
  mkdirSync(join(d, "codex"));
  const claude = (id, entries) => writeFileSync(join(d, "claude", `${id}.jsonl`), `${entries.map((e) => JSON.stringify(e.user ? { type: "user", sessionId: id, timestamp: e.time, message: { role: "user", content: e.user } } : { type: "assistant", sessionId: id, timestamp: e.time, message: { id: e.msg, role: "assistant", usage: { input_tokens: e.new, cache_creation_input_tokens: 0, cache_read_input_tokens: 777, output_tokens: e.out } } })).join("\n")}\n`);
  // Written after the unit's start, each session's one event later still, so that it is counted.
  for (const s of sessions) claude(s.id, [{ user: s.first, time: "2026-01-01T00:00:00Z" }, { msg: `m-${s.id}`, time: "2099-01-01T00:00:01Z", new: s.new, out: s.out }]);
  const env = { ONT_CLAUDE_LOGS: join(d, "claude"), ONT_CODEX_LOGS: join(d, "codex"), ONT_EXECUTOR_SESSIONS: "exec-1" };
  const reviewer = (briefOut) => {
    const lines = briefLines(briefOut);
    const time = lines.match(/^Brief-time: (.*)$/m)[1];
    claude(`rev-${time.replace(/\D/g, "")}`, [{ user: lines, time }, { msg: `r${time}`, time, new: 1, out: 1 }]);
  };
  return { env, reviewer };
}
// The old limits of the statement are 10 and 10 with a reserve of 1.5: below, exactly at, between the limit
// and the reserve, and far above.
const LOG_SPENDS = [[1, 1], [10, 10], [12, 12], [1000000000, 1000000000]];
for (const goal of ["g", null])
  for (const [newIn, out] of LOG_SPENDS)
    test(`[check.task-statement.no-token-stop-next] [check.task-statement.no-token-stop-brief] [check.task-statement.no-token-stop-done] [check.task-statement.no-token-stop-merge] [check.task-spend.spend-line] spend from the session logs counted, ${goal ? "a task of a goal" : "a task alone"}, new input ${newIn} and output ${out}: the line of spend gives it, and --task, round.mjs brief, done.mjs and the guard stop nothing`, () => {
      const q = base({ goals: goal ? { g: ["t"] } : { g: ["u"] } });
      const s = statement({ goal });
      statementRound(q, s);
      fromLogs(q);
      const L = logsOf([{ id: "exec-1", first: "task t", new: newIn, out }]);
      const task = q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file], L.env);
      assert.match(task.stdout, /^NEXT t: the executor works under version [0-9a-f]{12}, then records done with done\.mjs$/m, task.out);
      assert.match(task.stdout, new RegExp(`^SPEND t: from the session logs since .*: ${goal ? `goal g new input ${newIn}, output ${out}; ` : ""}task t new input ${newIn}, output ${out}$`, "m"), task.out);
      assert.doesNotMatch(task.stdout, /question|budget|REPORT|exhausted|overspend|limit/i, task.out);
      q.put("docs/page.md", "# A page\n\nThe work.\n");
      q.commit("the work");
      const d = q.tool("done.mjs", ["t", "--statement", s.file], L.env);
      assert.equal(d.code, 0, d.out);
      q.commit("done");
      const b = q.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", s.file], L.env);
      assert.equal(b.code, 0, b.out);
      assert.doesNotMatch(b.out, /^Budget-/m);
      L.reviewer(b.out);
      const r = q.tool("round.mjs", ["record", "t", "--from", reply(briefLines(b.out), "By: m (Anthropic, Claude)\n\nCondition: holds\nAcceptance: clean")], L.env);
      assert.equal(r.code, 0, r.out);
      q.commit("the round");
      assert.match(q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file], L.env).stdout, /^NEXT t: done: /m);
      const g = q.gate();
      assert.ok(!g.codes.includes("TASK_NOT_DONE"), g.out);
    });

test("[check.task-statement.no-token-stop-next] [check.task-statement.no-token-stop-brief] [check.task-statement.no-token-stop-done] [check.task-statement.no-token-stop-merge] [check.task-spend.spend-line] a goal whose sessions are given to different tasks: the goal's total differs from the task's, past the old limits on one side only, and no step stops", () => {
  for (const [exec, other] of [[[1, 1], [50, 50]], [[50, 50], [1, 1]]]) {
    const q = base({ goals: { g: ["t", "u"] } });
    const s = statement({ goal: "g" });
    statementRound(q, s);
    fromLogs(q);
    const L = logsOf([
      { id: "exec-1", first: "task t", new: exec[0], out: exec[1] },
      { id: "other-1", first: "task u", new: other[0], out: other[1] },
    ]);
    const task = q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file], L.env);
    assert.match(task.stdout, new RegExp(`^SPEND t: from the session logs since .*: goal g new input ${exec[0] + other[0]}, output ${exec[1] + other[1]}; task t new input ${exec[0]}, output ${exec[1]}$`, "m"), task.out);
    assert.match(task.stdout, /^NEXT t: the executor works under version [0-9a-f]{12}, then records done with done\.mjs$/m, task.out);
    q.put("docs/page.md", "# A page\n\nThe work.\n");
    q.commit("the work");
    const d = q.tool("done.mjs", ["t", "--statement", s.file], L.env);
    assert.equal(d.code, 0, d.out);
    q.commit("done");
    const b = q.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", s.file], L.env);
    assert.equal(b.code, 0, b.out);
    L.reviewer(b.out);
    const r = q.tool("round.mjs", ["record", "t", "--from", reply(briefLines(b.out), "By: m (Anthropic, Claude)\n\nCondition: holds\nAcceptance: clean")], L.env);
    assert.equal(r.code, 0, r.out);
    q.commit("the round");
    assert.match(q.tool("ont-check.mjs", ["--task", "t", "--statement", s.file], L.env).stdout, /^NEXT t: done: /m);
    assert.ok(!q.gate().codes.includes("TASK_NOT_DONE"));
  }
});
