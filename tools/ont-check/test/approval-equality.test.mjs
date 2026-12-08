// The test of equality of the probe of derived.approval as forms over collections of records (probe-approval-forms,
// D-301): the functions of derived.approval, which evaluate its forms that approach.json carries, give on every history
// what the code of commit 5bfa7037 gave, which decided the rule itself. The old code is the oracle of the change
// (differential testing): a difference is a finding against the forms, and the old code is right.
// The histories: for every task the records of reviews/ of this repository name, its events of approval, the approval
// in force now and before each event, and, for each round of the review of its statement, whether it approves, the
// full round before it and the findings that hold; and the calls of these functions the tests of derived.approval
// make, collected while they run (ONT_APPROVAL_TRACE, the child processes they start included).
// ont: derived.approval
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadConfig } from "../lib.mjs";
import * as now from "../tasks.mjs";
import { temp, test } from "./temps.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HERE = fileURLToPath(new URL(".", import.meta.url));
const OLD = "5bfa7037";
// The test files of derived.approval: those that call its functions, or the writers and readers that do; this file
// and the test of equality of derived.task-next, which runs these files itself, aside.
const FILES = readdirSync(HERE)
  .filter((f) => f.endsWith(".test.mjs") && !["approval-equality.test.mjs", "task-next-equality.test.mjs"].includes(f))
  .filter((f) => /approvedHash|approvalInForce|approvalEvents|roundApproves|holdingFix|questionsOf|fullBefore|--task|done\.mjs|round\.mjs|gate-record|merge-gate/.test(readFileSync(join(HERE, f), "utf8")))
  .sort();
const revive = (k, v) => (v && typeof v === "object" && "__set" in v ? new Set(v.__set) : v && typeof v === "object" && "__map" in v ? new Map(v.__map) : v);

// What a function gives, in a form both codes can be compared on, or the error it throws.
const eventShape = (e) => (e ? [e.kind, e.hash ?? null, e.gatePaths ?? null, e.file ?? null] : null);
const roundShape = (r) => (r ? [r.file ?? null, r.step ?? null, r.number ?? null, Boolean(r.narrow)] : null);
const SHAPES = {
  approvalEvents: (m, h) => m.approvalEvents(h.rounds, h.task, h.approvals).map(eventShape),
  approvalInForce: (m, h) => eventShape(m.approvalInForce(h.rounds, h.task, h.before ?? null, h.approvals)),
  approvedHash: (m, h) => m.approvedHash(h.rounds, h.task, h.before ?? null, h.approvals),
  roundApproves: (m, h) => m.roundApproves(h.rounds, h.r),
  fullBefore: (m, h) => roundShape(m.fullBefore(h.rounds, h.r)),
  holdingFindings: (m, h) => m.holdingFindings(h.rounds, h.r).map((x) => [x.cls ?? null, Boolean(x.fixable)]),
};
const outcomeOf = (m, h) => {
  try {
    return JSON.stringify(SHAPES[h.fn](m, h));
  } catch (e) {
    return `throws: ${String(e.message).split("\n")[0]}`;
  }
};
// Every call of every function on the records of one task: the events, the approval now and just before each event,
// and the rounds of the review of its statement one by one.
const callsOf = (task, rounds, approvals) => {
  const own = rounds.filter((r) => r.task === task);
  const times = [...new Set([...own.map((r) => r.time), ...approvals.filter((a) => a.task === task).map((a) => a.time)].filter(Boolean))];
  return [
    { fn: "approvalEvents", task, rounds, approvals },
    { fn: "approvalInForce", task, rounds, approvals, before: null },
    ...times.map((before) => ({ fn: "approvalInForce", task, rounds, approvals, before })),
    ...own.filter((r) => r.step === "statement-review").flatMap((r) => ["roundApproves", "fullBefore", "holdingFindings"].map((fn) => ({ fn, task, rounds, r }))),
  ];
};

// The histories the run of the tests wrote to its trace, only when that run ended with 0: a run that failed, was
// killed or never started may have written a part of them, and a part compared proves nothing. A round a call names
// is taken from the records of its call where one of them is that round, so both codes read the same object.
const capturedHistories = (run, trace) => {
  if (run.error || run.signal || run.status !== 0) throw new Error(`the run of the tests of derived.approval did not end with 0 (status ${run.status}, signal ${run.signal}${run.error ? `, ${run.error.message}` : ""}):\n${String(run.stdout ?? "").slice(-2000)}`);
  if (!existsSync(trace)) throw new Error(`the tests of derived.approval made no call of its functions:\n${String(run.stdout ?? "").slice(-2000)}`);
  const seen = new Set();
  const out = [];
  for (const l of readFileSync(trace, "utf8").split("\n").filter(Boolean)) {
    if (seen.has(l)) continue;
    seen.add(l);
    const h = JSON.parse(l, revive);
    if (h.r) h.r = h.rounds.find((x) => x.file === h.r.file && x.number === h.r.number && x.step === h.r.step && Boolean(x.narrow) === Boolean(h.r.narrow)) ?? h.r;
    out.push({ from: "tests", ...h });
  }
  return out;
};

test("[check.task-statement.approval-equal-old] the functions of derived.approval, by its forms, give what the code of 5bfa7037 gave, on the records of reviews/ and on every history of the tests of derived.approval", { timeout: 3_600_000 }, async (t) => {
  const tmp = temp("ont-approval-old-");
  // GIVEN the tree tools/ont-check of commit 5bfa7037, read from the repository; the test fails where it cannot be.
  const arc = spawnSync("git", ["-C", ROOT, "archive", OLD, "tools/ont-check"], { maxBuffer: 1 << 28, env: now.cleanEnv() });
  assert.equal(arc.status, 0, `cannot read commit ${OLD}: ${arc.stderr}`);
  const tar = spawnSync("tar", ["-x", "-C", tmp], { input: arc.stdout });
  assert.equal(tar.status, 0, `cannot unpack the tree of ${OLD}: ${tar.stderr}`);
  const old = await import(pathToFileURL(join(tmp, "tools/ont-check/tasks.mjs")).href);
  assert.equal(typeof old.approvalInForce, "function");
  assert.ok(!("approvalForms" in old), `${OLD} is the code with its own copy of the rule`);

  // GIVEN, for every task the records of reviews/ name, every call of the functions on its records.
  const cfg = loadConfig(join(ROOT, "ont.config.json"));
  const { rounds, records } = now.readTaskInputs(cfg);
  const tasks = now.taskIds({ rounds, spend: records.spend, done: records.done, approvals: records.approvals });
  const histories = tasks.flatMap((task) => callsOf(task, rounds, records.approvals).map((h) => ({ from: "reviews/", ...h })));

  // GIVEN the calls the tests of derived.approval make, collected while they run.
  const trace = join(tmp, "trace.jsonl");
  const run = spawnSync(process.execPath, ["--test", ...FILES.map((f) => join(HERE, f))], { cwd: ROOT, env: { ...now.cleanEnv(), ONT_APPROVAL_TRACE: trace }, encoding: "utf8", maxBuffer: 1 << 28 });
  histories.push(...capturedHistories(run, trace));

  // WHEN each history is given to the old function and to the new one;
  // THEN both give the same, an error included.
  const differ = [];
  const byFn = new Map();
  for (const h of histories) {
    const was = outcomeOf(old, h);
    const is = outcomeOf(now, h);
    byFn.set(`${h.from} ${h.fn}`, (byFn.get(`${h.from} ${h.fn}`) ?? 0) + 1);
    if (was !== is) differ.push(`${h.from} ${h.fn} ${h.task}${h.r ? ` ${h.r.file}` : ""}${h.before ? ` before ${h.before}` : ""}: ${OLD} gives ${was}, the forms ${is}`);
  }
  t.diagnostic(`${histories.length} histories compared (${tasks.length} tasks of reviews/, ${FILES.length} test files): ${[...byFn].map(([k, n]) => `${k} ${n}`).join("; ")}`);
  assert.ok(tasks.length > 0, "no task of reviews/ compared");
  assert.ok(histories.some((h) => h.from === "tests"), "no history of the tests compared");
  assert.deepEqual(differ.slice(0, 20), [], `${differ.length} histories differ`);
});

test("[check.task-statement.approval-equal-old] the histories of the tests count only from a run of them that ended with 0: a failed, killed or unstarted run, or one with no trace, fails the test rather than compare a part of them", () => {
  const tmp = temp("ont-approval-capture-");
  const trace = join(tmp, "trace.jsonl");
  writeFileSync(trace, `${JSON.stringify({ fn: "approvalEvents", task: "t", rounds: [], approvals: [] })}\n`);
  const ok = { status: 0, signal: null, error: undefined, stdout: "", stderr: "" };
  assert.deepEqual(capturedHistories(ok, trace).map((h) => h.task), ["t"]);
  for (const run of [{ ...ok, status: 1 }, { ...ok, status: null, signal: "SIGTERM" }, { ...ok, status: null, error: new Error("spawn ENOBUFS") }])
    assert.throws(() => capturedHistories(run, trace), /did not end with 0/, JSON.stringify(run));
  assert.throws(() => capturedHistories(ok, join(tmp, "none.jsonl")), /made no call of its functions/);
});
