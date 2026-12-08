// The shards of the run of the suites, and the jobs of the full check that run them (D-302): --run-suites with
// --shard I/N runs each file in exactly one shard, and the job ont-check takes the results of the jobs of the shards
// and of the audit pass, or runs the tests and starts the pass itself where a result is missing.
// ont: action.run-suites, field.merge-gate.full-check
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { shardOf } from "../lib.mjs";
import { temp, test } from "./temps.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOL = join(TOP, "tools/ont-check/ont-check.mjs");
const run = (args) => spawnSync(process.execPath, [TOOL, "--config", join(TOP, "example/ont.config.json"), ...args], { cwd: TOP, encoding: "utf8", env: { ...process.env, NODE_TEST_CONTEXT: "" } });
const reports = (dir) => {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else out.push(relative(dir, join(d, e.name)));
    }
  };
  walk(dir);
  return out.sort();
};

test("[check.test-report.run-shards] the shards of --run-suites run each file once, the largest first, and a shard out of range is refused", () => {
  // The rule of the shards on sizes: each run in exactly one shard, the largest in the first, a shard with none empty.
  const runs = [5, 9, 1, 7, 3, 3].map((size, k) => ({ file: `f${k}`, size }));
  for (const n of [1, 2, 3, 4, 10]) {
    const all = Array.from({ length: n }, (_, i) => shardOf(runs, i + 1, n));
    assert.deepEqual(all.flat().map((r) => r.file).sort(), runs.map((r) => r.file).sort(), `${n} shards`);
    assert.ok(all[0].some((r) => r.size === 9), `${n} shards: the largest in the first`);
  }
  assert.deepEqual(shardOf(runs, 7, 10), []);
  // The example's suites, run whole, then in two and in three shards: the reports together are the run's.
  const whole = join(temp("ont-shards-"), "r");
  let r = run(["--run-suites", whole]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const want = reports(whole);
  assert.ok(want.length > 3, want.join(", "));
  for (const n of [2, 3]) {
    const seen = [];
    for (let i = 1; i <= n; i++) {
      const out = join(temp("ont-shards-"), "r");
      r = run(["--run-suites", out, "--shard", `${i}/${n}`]);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, new RegExp(`^RUN_SUITES \\d+ files of ${want.length}, shard ${i}/${n} · 0 failed`, "m"));
      seen.push(...reports(out));
    }
    assert.deepEqual(seen.sort(), want, `${n} shards`);
  }
  // More shards than files: the last writes no report and exits 0.
  const none = join(temp("ont-shards-"), "r");
  r = run(["--run-suites", none, "--shard", "1000/1000"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^RUN_SUITES 0 files of \d+, shard 1000\/1000 · 0 failed/m);
  // The shard is the run's, never its tests': a test file run with SHARD set in the runner's environment, as the
  // jobs of the shards set it, does not see it, so that a test that runs test:ci in a copy runs all of the copy.
  const root = temp("ont-shards-copy-");
  cpSync(join(TOP, "example"), join(root, "example"), { recursive: true });
  cpSync(join(TOP, "tools/ont-check"), join(root, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  writeFileSync(join(root, "example/app/shard-env.test.mjs"), 'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("no shard in the environment of a test", () => assert.equal(process.env.SHARD, undefined));\n');
  const leak = spawnSync(process.execPath, [join(root, "tools/ont-check/ont-check.mjs"), "--config", join(root, "example/ont.config.json"), "--run-suites", join(temp("ont-shards-"), "r"), "--shard", "1/1"], { cwd: root, encoding: "utf8", env: { ...process.env, NODE_TEST_CONTEXT: "", SHARD: "1/1" } });
  assert.equal(leak.status, 0, leak.stdout + leak.stderr);
  assert.match(leak.stdout, /no shard in the environment of a test/);
  for (const bad of ["0/2", "3/2", "x", "1/0"]) {
    r = run(["--run-suites", join(temp("ont-shards-"), "r"), "--shard", bad]);
    assert.equal(r.status, 2, `${bad}: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout + r.stderr, /--shard needs I\/N/);
  }
});

const FULL = readFileSync(join(TOP, ".github/workflows/ont-check.yml"), "utf8");
const jobBlock = (name) => {
  const at = FULL.indexOf(`\n  ${name}:\n`);
  assert.ok(at >= 0, name);
  const next = FULL.slice(at + 1).search(/\n {2}[a-z][a-z-]*:\n/);
  return FULL.slice(at + 1, next < 0 ? undefined : at + 2 + next);
};
const stepOf = (job, name) => {
  const at = job.indexOf(`- name: ${name}`);
  assert.ok(at >= 0, name);
  const next = job.indexOf("\n      - ", at + 1);
  const block = job.slice(at, next < 0 ? undefined : next);
  const env = Object.fromEntries([...(block.match(/^ {8}env:\n((?: {10}.*\n?)*)/m)?.[1] ?? "").matchAll(/^ {10}([A-Z_]+): (.*)$/gm)].map((m) => [m[1], m[2]]));
  return { block, env, run: block.match(/^ {8}run: \|\n((?: {10}.*\n?|\n)*)/m)[1].replace(/^ {10}/gm, "") };
};

test("[check.merge-gate.shard-jobs] the job ont-check waits for the jobs of the shards and of the audit pass, takes their results, and runs the tests itself where one is missing", () => {
  const job = jobBlock("ont-check");
  const shard = jobBlock("ont-check-shard");
  const audit = jobBlock("ont-check-audit");
  assert.match(job, /^ {4}name: ont-check\n {4}needs: \[ont-check-shard, ont-check-audit\]\n {4}if: \$\{\{ !cancelled\(\) \}\}$/m);
  assert.doesNotMatch(FULL, /write|secrets\.|continue-on-error/);
  // As many shards in the matrix as the step of the tests expects, each test:ci with its SHARD.
  const tests = stepOf(job, "Tests of every suite but the judged");
  const n = Number(tests.env.SHARDS);
  assert.deepEqual(JSON.parse(shard.match(/^ {8}shard: (\[.*\])$/m)[1]), Array.from({ length: n }, (_, i) => i + 1));
  const one = stepOf(shard, "Tests of one shard of every suite but the judged");
  assert.equal(one.env.SHARD, `\${{ matrix.shard }}/${n}`);
  assert.match(one.run, /npm run --silent test:ci/);
  assert.match(shard, /fail-fast: false/);
  assert.match(stepOf(audit, "The audit pass, when the pull request touches a gate path of its base").run, /merge-gate\.mjs gate-touched --base "\$BASE" --head HEAD[\s\S]*npm run --silent test:audit -- --base "\$BASE"/);
  for (const j of [shard, audit]) assert.match(j, /actions\/upload-artifact@v\d+\n {8}if: \$\{\{ !cancelled\(\) \}\}/);

  // The steps of the job ont-check, run by bash with a fake npm and node that say what they were asked.
  const bin = temp("ont-shard-bin-");
  writeFileSync(join(bin, "npm"), '#!/bin/sh\necho "NPM $*"\n');
  writeFileSync(join(bin, "node"), '#!/bin/sh\necho "GATE_PATHS_UNTOUCHED"\n');
  for (const f of ["npm", "node"]) chmodSync(join(bin, f), 0o755);
  const step = (s, jobs, extra = {}) => {
    const cwd = temp("ont-shard-cwd-");
    const r = spawnSync("bash", ["-e", "-c", s.run], { cwd, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...s.env, JOBS: jobs, JOB: join(jobs, "ont-check-audit"), AUDIT: join(cwd, "audit"), ...extra } });
    return { code: r.status, out: r.stdout + r.stderr, cwd };
  };
  const shards = (codes) => {
    const jobs = temp("ont-shard-jobs-");
    codes.forEach((c, i) => {
      if (c === null) return;
      const d = join(jobs, `ont-check-shard-${i + 1}`);
      mkdirSync(join(d, "test-report/root/tool"), { recursive: true });
      writeFileSync(join(d, "test-report/root/tool", `f${i + 1}.test.mjs.tap`), "TAP version 13\n");
      writeFileSync(join(d, "log"), `output of shard ${i + 1}\n`);
      writeFileSync(join(d, "exit"), `${c}\n`);
    });
    return jobs;
  };
  let r = step(tests, shards(Array(n).fill(0)));
  assert.equal(r.code, 0, r.out);
  for (let i = 1; i <= n; i++) assert.match(r.out, new RegExp(`output of shard ${i}`));
  assert.doesNotMatch(r.out, /NPM/);
  assert.deepEqual(readdirSync(join(r.cwd, "test-report/root/tool")).sort(), Array.from({ length: n }, (_, i) => `f${i + 1}.test.mjs.tap`).sort());
  r = step(tests, shards([0, 1, ...Array(n - 2).fill(0)]));
  assert.equal(r.code, 1, r.out);
  r = step(tests, shards([0, null, ...Array(n - 2).fill(0)]));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`results of ${n - 1} of ${n} shards: the tests run here\\nNPM run --silent test:ci`));

  // The audit pass: the job's result is taken; a touched one with no code, or none, starts the pass here.
  const start = stepOf(job, "The audit pass, started beside the tests when the pull request touches a gate path of its base");
  const auditJob = (files) => {
    const jobs = temp("ont-shard-jobs-");
    mkdirSync(join(jobs, "ont-check-audit"), { recursive: true });
    for (const [f, t] of Object.entries(files)) writeFileSync(join(jobs, "ont-check-audit", f), t);
    return jobs;
  };
  r = step(start, auditJob({ touched: "GATE_PATHS_TOUCHED x\n", out: "the pass\n", exit: "1\n" }));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /the audit pass ran in its own job/);
  assert.equal(readFileSync(join(r.cwd, "audit/exit"), "utf8"), "1\n");
  assert.equal(readFileSync(join(r.cwd, "audit/out"), "utf8"), "the pass\n");
  for (const files of [{ touched: "GATE_PATHS_TOUCHED x\n" }, {}]) {
    r = step(start, auditJob(files));
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /ran in its own job/);
    assert.match(readFileSync(join(r.cwd, "audit/touched"), "utf8"), /^GATE_PATHS_UNTOUCHED/);
  }
});
