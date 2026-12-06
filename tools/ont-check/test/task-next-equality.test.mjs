// The test of equality of the pilot of an executable ontology (pilot-task-next, D-299): derived.task-next, taken
// by taskNext from the behavior block that approach.json carries, gives on every history the branch, the outcome
// and the kind the code of commit ad4f18fd gave, which decided them itself. The old code is the oracle of the
// change (differential testing): a difference is a finding against the block, and the old code is right.
// The histories: the arguments of every call of taskNext the tests of derived.task-next make, collected while
// they run (ONT_TASK_NEXT_TRACE, the child processes they start included), and, for every task the records of
// reviews/ of this repository name, its calls with no file as --rounds, --task and done.mjs make them.
// ont: derived.task-next
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadConfig } from "../lib.mjs";
import { cleanEnv, readTaskInputs, reportingFrom, taskIds, taskNext } from "../tasks.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HERE = fileURLToPath(new URL(".", import.meta.url));
const OLD = "ad4f18fd";
// The test files of derived.task-next: those that call taskNext or taskState, --task or --rounds, done.mjs or the
// guard on records of tasks; this file aside.
const FILES = readdirSync(HERE)
  .filter((f) => f.endsWith(".test.mjs") && f !== "task-next-equality.test.mjs")
  .filter((f) => /taskNext|taskState|--task|--rounds|done\.mjs|merge-gate|records-only/.test(readFileSync(join(HERE, f), "utf8")))
  .sort();
const revive = (k, v) => (v && typeof v === "object" && "__set" in v ? new Set(v.__set) : v && typeof v === "object" && "__map" in v ? new Map(v.__map) : v);
// What both codes give: the branch, the outcome and the kind, nothing for nothing, or the error each throws.
const outcomeOf = (fn, args) => {
  try {
    const n = fn(args);
    return n ? `${n.branch} · ${n.outcome} · ${n.kind}` : null;
  } catch (e) {
    return `throws: ${String(e.message).split("\n")[0]}`;
  }
};

test("[check.task-statement.task-next-equal-old] taskNext, by the behavior block of derived.task-next, gives the branch, the outcome and the kind the code of ad4f18fd gave, on every history of the tests of derived.task-next and on the records of reviews/", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "ont-task-next-old-"));
  try {
    // GIVEN the tree tools/ont-check of commit ad4f18fd, read from the repository; the test fails where it cannot be.
    const arc = spawnSync("git", ["-C", ROOT, "archive", OLD, "tools/ont-check"], { maxBuffer: 1 << 28, env: cleanEnv() });
    assert.equal(arc.status, 0, `cannot read commit ${OLD}: ${arc.stderr}`);
    const tar = spawnSync("tar", ["-x", "-C", tmp], { input: arc.stdout });
    assert.equal(tar.status, 0, `cannot unpack the tree of ${OLD}: ${tar.stderr}`);
    const old = await import(pathToFileURL(join(tmp, "tools/ont-check/tasks.mjs")).href);
    assert.equal(typeof old.taskNext, "function");
    assert.ok(Array.isArray(old.TASK_BRANCHES), `${OLD} is the code with its own copy of the rule`);

    // GIVEN the histories the tests of derived.task-next make, collected while they run.
    const trace = join(tmp, "trace.jsonl");
    const run = spawnSync(process.execPath, ["--test", ...FILES.map((f) => join(HERE, f))], { cwd: ROOT, env: { ...cleanEnv(), ONT_TASK_NEXT_TRACE: trace }, encoding: "utf8", maxBuffer: 1 << 28 });
    assert.ok(existsSync(trace), `the tests of derived.task-next made no call of taskNext:\n${run.stdout.slice(-2000)}`);
    const histories = readFileSync(trace, "utf8").split("\n").filter(Boolean).map((l) => ({ from: "tests", args: JSON.parse(l, revive) }));

    // GIVEN, for every task the records of reviews/ name, its calls as --rounds, --task and done.mjs make them.
    const cfg = loadConfig(join(ROOT, "ont.config.json"));
    const { rounds, malformed, records } = readTaskInputs(cfg);
    const base = { rounds, spend: records.spend, done: records.done, approvals: records.approvals, malformed, gatesFrom: cfg.reviewRounds.gatesFrom ?? null, tickets: records.tickets, acceptTasks: records.acceptTasks, reporting: reportingFrom(records, {}) };
    const tasks = taskIds({ rounds, spend: records.spend, done: records.done, approvals: records.approvals });
    for (const task of tasks)
      for (const call of [{ needFile: false }, { needFile: true }, { needFile: true, forWork: true }]) histories.push({ from: `reviews/ ${task} ${JSON.stringify(call)}`, args: { ...base, task, statement: null, ...call } });

    // WHEN each history is given to the old taskNext and to the new one;
    // THEN both give the same branch, outcome and kind, nothing for nothing included.
    const differ = [];
    const seen = new Map();
    for (const h of histories) {
      const was = outcomeOf(old.taskNext, h.args);
      const now = outcomeOf(taskNext, h.args);
      seen.set(was, (seen.get(was) ?? 0) + 1);
      if (was !== now) differ.push(`${h.from} ${h.args.task}: ${OLD} gives ${was}, the block ${now}`);
    }
    t.diagnostic(`${histories.length} histories compared (${tasks.length} tasks of reviews/), by what the old code gives: ${[...seen].map(([k, n]) => `${k ?? "nothing"} ${n}`).join("; ")}`);
    assert.ok(histories.length > 0, "no history compared");
    assert.ok(tasks.length > 0, "no task of reviews/ compared");
    assert.deepEqual(differ.slice(0, 20), [], `${differ.length} histories differ`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
