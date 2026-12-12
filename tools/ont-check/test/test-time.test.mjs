// The class test of task enforcement-test-time (item 2 of its statement, answer 1301 a, D-230, D-231): every place
// the audit pass must run and every place it must not. (a) The run of the root's suites and npm test do not run
// it; (b) test:audit runs it, by the run of a suite apart, and ends with a code that is not 0 when it failed, was
// skipped, was marked todo or was not found; (c) the report gate of npm test needs no proof in its report of a
// check a suite run apart names, and still names every other automatic check without a passing test, and a check
// run apart with no test of its tag anywhere; (d) the full check of CI starts the pass beside test:ci on a pull
// request whose diff touches a gate path of its base, fails when it failed, and does not run it on any other, a path
// taken out of mergeGate.paths judged by the paths of the base; (e) release.mjs makes no release without it; and
// the texts name the command and where it runs (item 7).
// ont: field.test-suite.audit-command, action.run-apart, inv.report-proves, field.merge-gate.full-check, action.release-protocol
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listFiles, loadConfig } from "../lib.mjs";
import { sealed } from "../seal.mjs";
import { temp as caseTemp, test } from "./temps.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const PKG = JSON.parse(readFileSync(join(TOP, "package.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["NODE_TEST_CONTEXT", "BASE"]) delete GIT_ENV[k];
const temp = (name = "ont-test-time-") => caseTemp(name);
const read = (p) => readFileSync(join(TOP, p), "utf8");

// The pass of the table of the audit rows, by the start of its title, written in two parts so that this file holds
// no copy of it.
const PASS = 'test("[check.agent-rules.audit-rows-held] each fixture of the table ' + 'is held by its command with its diagnostic';
const AUDIT_CHECK = "check.agent-rules.audit-rows-held";

// The commands a script of package.json runs, through the scripts it runs by npm run, whole.
const expand = (name, seen = new Set()) => {
  if (seen.has(name)) return "";
  seen.add(name);
  const s = PKG.scripts[name] ?? "";
  return [s, ...[...s.matchAll(/npm run (?:--silent )?([\w:-]+)/g)].map((m) => expand(m[1], seen))].join("\n");
};

// (a) and (b), on the approach itself: the pass is in one file, of the suite `audit` alone, which the report leaves
// out and which names its check; the files the root's --run-suites runs, those of the suites the report covers,
// hold no pass; npm test runs nothing that runs a suite apart; and test:audit is the run of the suite `audit` apart.
test("[check.test-suite.audit-command] the approach's --run-suites and npm test do not run the audit pass, and test:audit runs the suite that holds it apart", () => {
  const cfg = loadConfig(join(TOP, "ont.config.json"));
  const left = new Set(cfg.testReport?.exclude ?? []);
  const holders = readdirSync(join(TOOLS, "test"))
    .filter((f) => f.endsWith(".mjs"))
    .map((f) => resolve(TOOLS, "test", f))
    .filter((f) => readFileSync(f, "utf8").includes(PASS));
  assert.deepEqual(holders, [resolve(TOOLS, "test/audit-rows.audit.mjs")], "the pass is in tools/ont-check/test/audit-rows.audit.mjs alone");
  const covered = cfg.testSuites.filter((t) => !left.has(t.name)).flatMap((t) => listFiles(t.dir, t.match).map((f) => resolve(f)));
  assert.ok(covered.length > 0, "the suites the report covers have files");
  assert.deepEqual(covered.filter((f) => holders.includes(f)), [], "no file the root's --run-suites runs holds the pass");
  const audit = cfg.testSuites.find((t) => t.name === "audit");
  assert.ok(audit, "the configuration has the suite audit");
  assert.ok(left.has("audit"), "the report leaves the suite audit out");
  assert.deepEqual(audit.checks, [AUDIT_CHECK], "the suite audit names the check of the pass");
  assert.deepEqual(listFiles(audit.dir, audit.match).map((f) => resolve(f)), holders, "the suite audit is the file of the pass");
  // The glob of the verification of AGENTS.md takes no file of the pass either.
  assert.match(read("AGENTS.md"), /tools\/ont-check\/test\/\*\.test\.mjs/);
  for (const s of ["test", "test:ci", "test:report"]) {
    const all = expand(s);
    assert.doesNotMatch(all, /--run-apart|test:audit|\.audit\.mjs/, `${s} runs nothing of the pass: ${all}`);
  }
  assert.equal(PKG.scripts["test:audit"], "node tools/ont-check/ont-check.mjs --config ont.config.json --run-apart audit");
});

// A copy of the example and the tool, its first commit on main, with a suite `audit` the report leaves out that
// names a check of its own, check.item.apart-held, of an implemented concept, tested only in that suite's file.
const APART = "check.item.apart-held";
const APART_ROW = "| `check.item.apart-held` | `action.checkout` | the state file holds something that is not the library's state | the desk checks out `dune-1` to ben, by the suite run apart | it stops with a message that the state cannot be read | auto | error |\n";
const APART_FILE = (body) => `import assert from "node:assert/strict";\nimport { test } from "node:test";\n${body}\n`;
const PASSING = `test("[${APART}] the suite run apart holds its check", () => assert.equal(1, 1));`;
function example() {
  const dir = temp("ont-test-time-example-");
  cpSync(join(TOP, "example"), join(dir, "example"), { recursive: true, filter: (src) => !(src.endsWith(".md") && src.includes(join("verify", "runs"))) });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const cfgPath = join(dir, "example/ont.config.json");
  const c = JSON.parse(readFileSync(cfgPath, "utf8"));
  delete c.releases;
  c.testSuites.push({ name: "audit", dir: "apart", match: "\\.audit\\.mjs$", checks: [APART] });
  c.testReport.exclude.push("audit");
  writeFileSync(cfgPath, `${JSON.stringify(c, null, 2)}\n`);
  const checks = join(dir, "example/checks.md");
  const text = readFileSync(checks, "utf8");
  const at = text.indexOf("| `check.item.one-open-loan`");
  assert.ok(at > 0);
  const end = text.indexOf("\n", at) + 1;
  const withRow = text.slice(0, end) + APART_ROW + text.slice(end);
  const nt = withRow.indexOf("- Not traced: `check.loan.overdue-in-real-time`");
  assert.ok(nt > 0);
  const note = "- Not traced: `check.item.apart-held` — a test of the suite run apart, not a trace.\n";
  writeFileSync(checks, withRow.slice(0, nt) + note + withRow.slice(nt));
  const put = (p, t) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), t);
  };
  put("example/apart/held.audit.mjs", APART_FILE(PASSING));
  const tool = (args) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/ont-check.mjs"), "--config", cfgPath, ...args], { cwd: dir, encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 26 });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  return { dir, put, tool, rm: (p) => rmSync(join(dir, p), { force: true }) };
}
// The items under the label of one error of the output, by its code.
const itemsOf = (out, code) => {
  const lines = out.split("\n");
  const at = lines.findIndex((l) => l.startsWith(`ERROR · ${code} `));
  if (at < 0) return [];
  const end = lines.findIndex((l, i) => i > at && !l.startsWith("  "));
  return lines.slice(at + 1, end < 0 ? undefined : end).map((l) => l.trim());
};

// (b) The run of a suite apart, through each state of the test of the check it names: passed, failed, skipped,
// marked todo, not there under its tag, and no file; a suite the report covers and a name of no suite are refused.
const RUN_APART = [
  ["passed", PASSING, 0, null],
  ["failed", `test("[${APART}] the suite run apart holds its check", () => assert.equal(1, 2));`, 1, /a run of .*held\.audit\.mjs ended with 1/],
  ["skipped", `test.skip("[${APART}] the suite run apart holds its check", () => {});`, 1, new RegExp(`${APART.replaceAll(".", "\\.")}: no test with its tag ran and passed`)],
  ["marked todo", `test.todo("[${APART}] the suite run apart holds its check", () => {});`, 1, new RegExp(`${APART.replaceAll(".", "\\.")}: no test with its tag ran and passed`)],
  ["not there under its tag", 'test("the suite run apart holds no tag", () => {});', 1, new RegExp(`${APART.replaceAll(".", "\\.")}: no test with its tag ran and passed`)],
  ["no file", null, 1, /the audit suite has no file/],
];
test("[check.test-report.run-apart] --run-apart runs the suite apart and exits 0 only when each check it names passed: failed, skipped, todo, untagged and no file exit 1; a covered suite and an unknown name are refused", () => {
  const p = example();
  for (const [what, body, code, says] of RUN_APART) {
    if (body === null) p.rm("example/apart/held.audit.mjs");
    else p.put("example/apart/held.audit.mjs", APART_FILE(body));
    const r = p.tool(["--run-apart", "audit"]);
    assert.equal(r.code, code, `${what}: ${r.out}`);
    if (says) assert.match(r.out, says, what);
    if (code === 0) assert.match(r.out, /^RUN_APART audit: 1 files · checks passed: check\.item\.apart-held$/m, r.out);
    assert.doesNotMatch(r.out, /ONT_OK|DRIFT/, `${what}: it runs no check`);
  }
  for (const [name, why] of [["unit", /the unit suite is covered by the report/], ["nowhere", /no suite nowhere/]]) {
    const r = p.tool(["--run-apart", name]);
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, why);
  }
  // --run-suites writes no report of the suite run apart.
  p.put("example/apart/held.audit.mjs", APART_FILE(PASSING));
  const out = join(temp("ont-test-time-runs-"), "report");
  const r = p.tool(["--run-suites", out]);
  assert.equal(r.code, 0, r.out);
  assert.ok(existsSync(join(out, "unit")) && !existsSync(join(out, "audit")), "--run-suites leaves the suite run apart out");
});

// (c) The report gate of the example, its suites run by --run-suites as npm test runs them, through each case.
test("[check.test-report.apart-checks] the report gate needs no proof in its report of a check a suite run apart names, names any other automatic check without a passing test, and a check run apart with no test of its tag anywhere", () => {
  const p = example();
  const out = join(temp("ont-test-time-report-"), "report");
  const gate = () => {
    rmSync(out, { recursive: true, force: true });
    const runs = p.tool(["--run-suites", out]);
    const r = p.tool(["--report", out]);
    return { runs, unproven: itemsOf(r.out, "TEST_UNPROVEN"), out: r.out };
  };
  // The check run apart, its only test in the suite run apart: nothing unproven.
  let g = gate();
  assert.equal(g.runs.code, 0, g.runs.out);
  assert.deepEqual(g.unproven, [], g.out);
  assert.match(g.out, /^ONT_OK$/m, g.out);
  // Another automatic check whose only test is skipped in a covered suite: that check, and not the one run apart.
  const lib = join(p.dir, "example/app/library.test.mjs");
  const was = readFileSync(lib, "utf8");
  const RENEW = 'test("[check.loan.renew-twice] renewal adds 14 days, at most twice"';
  assert.ok(was.includes(RENEW));
  writeFileSync(lib, was.replace(RENEW, RENEW.replace("test(", "test.skip(")));
  g = gate();
  assert.ok(g.unproven.includes("check.loan.renew-twice: no test with its tag ran and passed"), g.out);
  assert.ok(!g.unproven.some((l) => l.includes(APART)), g.out);
  writeFileSync(lib, was);
  // The check run apart with no test of its tag in any file: named.
  p.put("example/apart/held.audit.mjs", APART_FILE('test("the suite run apart holds no tag", () => {});'));
  g = gate();
  assert.deepEqual(g.unproven, [`${APART}: run apart by the audit suite, and no test of any suite has its tag`], g.out);
});

// A pull request that brings a suite left out of the report narrows the configuration of its base (D-262): it carries
// the accepted entry with a source that names the narrowing on its line Narrows:, as such a pull request must.
const AUDIT_NARROWS = (n) => `### D-${n} · The audit suite runs apart from the report

- Date: 2026-12-03 · Status: accepted
- Source: the owner's answer of 2026-12-03 to question 70, "a".
- Decision: the suite audit is left out of the report and run apart.
- Narrows: \`example/ont.config.json#testReport.exclude audit\`
- Why: a reason.
- Rejected: nothing.
- Concepts: \`action.checkout\`.

`;
// The entry takes the next number of the example's log, whatever entries the example has.
const withAuditEntry = (dir) => {
  const log = join(dir, "example/decisions.md");
  const text = readFileSync(log, "utf8");
  const next = Math.max(...[...text.matchAll(/^### D-(\d+) ·/gm)].map((m) => Number(m[1]))) + 1;
  writeFileSync(log, text.replace("## Open questions", `${AUDIT_NARROWS(next)}## Open questions`));
};

// (c) with the base of a pull request, as CI judges it: a pull request that brings a suite left out of the report, whose
// base leaves no such suite out, cannot take the check that suite names out of the report it is judged by. Given the
// base, --run-suites runs that suite as a covered one and the report needs its check proven by that suite's own run,
// whatever test of another suite has its tag; once the base leaves the suite out too, neither runs it. Only the
// suite's own test has the tag here, so no other test proves the check for it.
test("[check.test-report.apart-checks] given the base, a suite the base does not leave out is run by --run-suites and read by the report, its check proven only by its own run; one the base leaves out too is neither", () => {
  const p = example();
  const git = (...a) => {
    const r = spawnSync("git", ["-C", p.dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const cfgPath = join(p.dir, "example/ont.config.json");
  const head = readFileSync(cfgPath, "utf8");
  const atBase = JSON.parse(head);
  atBase.testSuites = atBase.testSuites.filter((t) => t.name !== "audit");
  atBase.testReport.exclude = atBase.testReport.exclude.filter((x) => x !== "audit");
  writeFileSync(cfgPath, `${JSON.stringify(atBase, null, 2)}\n`);
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "the base, with no suite left out but the judged");
  const base = git("rev-parse", "HEAD");
  writeFileSync(cfgPath, head);
  withAuditEntry(p.dir);
  git("add", "-A");
  git("commit", "-q", "-m", "a suite audit the report leaves out");
  const brought = git("rev-parse", "HEAD");
  const out = join(temp("ont-test-time-base-"), "report");
  const gate = (ref) => {
    rmSync(out, { recursive: true, force: true });
    const runs = p.tool(["--run-suites", out, "--base", ref]);
    const r = p.tool(["--report", out, "--base", ref]);
    return { runs, code: r.code, unproven: itemsOf(r.out, "TEST_UNPROVEN"), out: r.out };
  };
  // The pull request that brings the suite: its suite is run with the others and its check proven by its run.
  let g = gate(base);
  assert.equal(g.runs.code, 0, g.runs.out);
  assert.ok(existsSync(join(out, "audit", "held.audit.mjs.tap")), `--run-suites with the base runs the suite the base does not leave out: ${g.runs.out}`);
  assert.deepEqual(g.unproven, [], g.out);
  assert.match(g.out, /^ONT_OK$/m, g.out);
  // Its only test skipped, and a passing test of a covered suite with its tag: the check is not proven by the report,
  // whatever the configuration of the head says, and no test of another suite proves it for the suite's own run.
  p.put("example/apart/held.audit.mjs", APART_FILE(`test.skip("[${APART}] the suite run apart holds its check", () => {});`));
  const lib = join(p.dir, "example/app/library.test.mjs");
  const was = readFileSync(lib, "utf8");
  writeFileSync(lib, `${was}\ntest("[${APART}] a test of another suite with its tag", () => {});\n`);
  g = gate(base);
  assert.ok(g.unproven.includes(`${APART}: named by the audit suite, and no test of it with its tag ran and passed`), g.out);
  assert.doesNotMatch(g.out, /^ONT_OK$/m, g.out);
  writeFileSync(lib, was);
  // The report given without the run of that suite: its reports are missing.
  p.put("example/apart/held.audit.mjs", APART_FILE(PASSING));
  rmSync(out, { recursive: true, force: true });
  assert.equal(p.tool(["--run-suites", out]).code, 0);
  const missing = p.tool(["--report", out, "--base", base]);
  assert.match(missing.out, /^ERROR · REPORT_MISSING /m, missing.out);
  // A base that leaves the suite out too: --run-suites does not run it and the report needs no proof of it there.
  p.put("example/apart/held.audit.mjs", APART_FILE('test("the suite run apart holds no tag here", () => {});'));
  git("add", "-A");
  git("commit", "-q", "-m", "a later change");
  g = gate(brought);
  assert.equal(g.runs.code, 0, g.runs.out);
  assert.ok(!existsSync(join(out, "audit")), "--run-suites leaves out a suite the base leaves out too");
  assert.deepEqual(g.unproven, [`${APART}: run apart by the audit suite, and no test of any suite has its tag`], g.out);
});

// (d) The steps of the full check, run by a runner of their own: the env of each step, with the base of the pull
// request and the temporary directory of the runner, each run a bash script with -e and pipefail, as GitHub
// Actions runs it.
const FULL = read(".github/workflows/ont-check.yml");
// The steps of the job ont-check, the first; the jobs after it are the shards and the audit pass it waits for (D-302).
const steps = () => {
  const first = FULL.slice(FULL.indexOf("\n    steps:\n") + 12);
  const end = first.search(/\n {2}[a-z][a-z-]*:\n/);
  return first.slice(0, end < 0 ? undefined : end).split(/\n(?= {6}- )/);
};
const stepNamed = (name) => {
  const b = steps().find((s) => s.match(/- name: (.*)/)?.[1] === name);
  assert.ok(b, `the step ${name} is in the workflow`);
  const run = b.match(/^ {8}run: \|\n((?: {10}.*\n?|\n)*)/m)?.[1]?.replace(/^ {10}/gm, "") ?? b.match(/^ {8}run: (.*)$/m)?.[1];
  const env = Object.fromEntries([...(b.match(/^ {8}env:\n((?: {10}.*\n?)*)/m)?.[1] ?? "").matchAll(/^ {10}([A-Z_]+): (.*)$/gm)].map((m) => [m[1], m[2]]));
  return { name, run, env, cond: b.match(/^ {8}if: (.*)$/m)?.[1] ?? null };
};
const START = "The audit pass, started beside the tests when the pull request touches a gate path of its base";
const WAIT = "The audit pass, waited for when it started";
const TESTS = "Tests of every suite but the judged";
function runSteps(names, { cwd, base, runnerTemp, env: extra = {} }) {
  const outcomes = [];
  let out = "";
  for (const n of names) {
    const s = stepNamed(n);
    const env = Object.fromEntries(Object.entries(s.env).map(([k, v]) => [k, v.replace("${{ github.event.pull_request.base.sha }}", base).replace("${{ runner.temp }}", runnerTemp)]));
    const r = spawnSync("bash", ["-e", "-o", "pipefail", "-c", s.run], { cwd, encoding: "utf8", env: { ...GIT_ENV, ...extra, ...env }, maxBuffer: 1 << 26, timeout: 60000 });
    out += `${r.stdout}${r.stderr}`;
    outcomes.push(`${n}: ${r.status === 0 ? "success" : "failure"}`);
  }
  return { outcomes, out };
}
// A repository with the tool, a configuration whose gate paths are app/ and notes/*.gate, and scripts test:audit and
// test:ci that log when they start and end, the pass failing while the file audit-fail exists.
const STUB = (what) => `const { appendFileSync, existsSync } = require("node:fs");\nconst log = (x) => appendFileSync(process.env.STEPS_LOG, \`\${x} \${Date.now()}\\n\`);\nlog("${what}-start");\nsetTimeout(() => { log("${what}-end"); process.exit("${what}" === "audit" && existsSync("audit-fail") ? 1 : 0); }, 1500);\n`;
function gateRepo(paths = ["app/", "notes/*.gate"]) {
  const dir = temp("ont-test-time-ci-");
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  cpSync(join(TOP, "templates"), dir, { recursive: true, filter: (src) => !src.includes(join("templates", ".github")) });
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  cfg.mergeGate = { paths };
  writeFileSync(join(dir, "ont.config.json"), `${JSON.stringify(cfg, null, 2)}\n`);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ private: true, scripts: { "test:audit": "node audit.cjs", "test:ci": "node ci.cjs" } }));
  writeFileSync(join(dir, "audit.cjs"), STUB("audit"));
  writeFileSync(join(dir, "ci.cjs"), STUB("ci"));
  mkdirSync(join(dir, "app"), { recursive: true });
  writeFileSync(join(dir, "app/a.mjs"), "export const a = 1;\n");
  mkdirSync(join(dir, "notes"), { recursive: true });
  writeFileSync(join(dir, "notes/plain.txt"), "a note\n");
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg) => {
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", msg);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main");
  const base = commit("base");
  git("checkout", "-q", "-b", "pr");
  const change = (files, msg) => {
    for (const [p, t] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), t);
    }
    return commit(msg);
  };
  const gateTouched = (b, h = "HEAD") => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/merge-gate.mjs"), "gate-touched", "--base", b, "--head", h, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  return { dir, base, git, change, gateTouched, cfg };
}
const logOf = (file) => (existsSync(file) ? Object.fromEntries(readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => l.split(" ")).map(([k, v]) => [k, Number(v)])) : {});

// The cases of the step of CI, each a distinct usual path: a pull request that touches a gate path, its pass passing
// and failing; one that touches none; and one that takes a gate path out of mergeGate.paths and changes a file under it.
const CI_CASES = [
  ["a gate path touched, the pass passing", { "app/a.mjs": "export const a = 2;\n" }, false, true, "success"],
  ["a gate path touched, the pass failing", { "app/a.mjs": "export const a = 3;\n", "audit-fail": "" }, false, true, "failure"],
  ["no gate path touched", { "notes/plain.txt": "another note\n" }, false, false, "success"],
  ["a gate path taken out of mergeGate.paths and changed", { "app/a.mjs": "export const a = 4;\n" }, true, true, "success"],
];
test("[check.merge-gate.audit-on-gate-paths] the full check starts the audit pass before test:ci and beside it on a pull request that touches a gate path of its base, fails when it failed, and does not run it on any other; a path taken out of the gate paths is judged by the base's", () => {
  // The steps in the order of the workflow: the start before the tests, the wait after the report, each run
  // whatever the steps before it ended with, and no filter of paths on the workflow.
  const names = steps().map((s) => s.match(/- name: (.*)/)?.[1]).filter(Boolean);
  assert.ok(names.indexOf(START) > 0 && names.indexOf(START) < names.indexOf(TESTS), names.join("\n"));
  assert.equal(names.at(-1), WAIT, names.join("\n"));
  for (const n of [START, WAIT]) assert.equal(stepNamed(n).cond, "${{ !cancelled() }}", n);
  assert.doesNotMatch(FULL.match(/^on:\n((?: {2}.*\n|\n)*)/m)[1], /paths/);
  for (const [what, files, takeOut, runs, wait] of CI_CASES) {
    const r = gateRepo();
    if (takeOut) {
      const c = JSON.parse(readFileSync(join(r.dir, "ont.config.json"), "utf8"));
      c.mergeGate.paths = c.mergeGate.paths.filter((x) => x !== "app/");
      files["ont.config.json"] = `${JSON.stringify(c, null, 2)}\n`;
    }
    r.change(files, what);
    const logFile = join(temp("ont-test-time-log-"), "steps.log");
    const runnerTemp = temp("ont-test-time-runner-");
    const res = runSteps([START, TESTS, WAIT], { cwd: r.dir, base: r.base, runnerTemp, env: { STEPS_LOG: logFile } });
    // The log of the stubs, which the steps reach through the environment.
    const log = logOf(logFile);
    assert.deepEqual(res.outcomes, [`${START}: success`, `${TESTS}: success`, `${WAIT}: ${wait}`], `${what}: ${res.out}`);
    if (runs) {
      assert.ok(log["audit-start"] && log["audit-end"], `${what}: the pass ran: ${res.out}`);
      assert.ok(log["audit-start"] < log["ci-end"] && log["audit-end"] > log["ci-start"], `${what}: the pass ran beside test:ci: ${JSON.stringify(log)}`);
    } else {
      assert.equal(log["audit-start"], undefined, `${what}: the pass did not run: ${res.out}`);
      assert.match(res.out, /no gate path of the base is touched: the audit pass does not run/, what);
    }
  }
});

// The paths a pull request touches, by the gate paths of its base: a path under a directory, one by a pattern with *,
// none, a path taken out of the gate paths at the head, and a base or a common commit that is not there.
test("[check.merge-gate.gate-paths-touched] gate-touched answers by the gate paths of the base, and fails closed with 2 on a base that is no commit or has no common commit", () => {
  const cases = [
    ["a directory of the gate paths", { "app/b.mjs": "export const b = 1;\n" }, false, /^GATE_PATHS_TOUCHED 1\n {2}app\/b\.mjs$/m],
    ["a pattern with *", { "notes/x.gate": "x\n" }, false, /^GATE_PATHS_TOUCHED 1\n {2}notes\/x\.gate$/m],
    ["no gate path", { "notes/plain.txt": "changed\n", "notes/sub/x.gate": "not one part\n" }, false, /^GATE_PATHS_UNTOUCHED$/m],
    ["a path taken out at the head", { "app/a.mjs": "export const a = 5;\n" }, true, /^GATE_PATHS_TOUCHED \d+\n(?: {2}.*\n)* {2}app\/a\.mjs$/m],
  ];
  for (const [what, files, takeOut, says] of cases) {
    const r = gateRepo();
    if (takeOut) files["ont.config.json"] = `${JSON.stringify({ ...r.cfg, mergeGate: { paths: ["notes/*.gate"] } }, null, 2)}\n`;
    r.change(files, what);
    const g = r.gateTouched(r.base);
    assert.equal(g.code, 0, `${what}: ${g.out}`);
    assert.match(g.out, says, `${what}: ${g.out}`);
  }
  const r = gateRepo();
  r.change({ "app/a.mjs": "export const a = 6;\n" }, "a change");
  const none = r.gateTouched("0123456789abcdef0123456789abcdef01234567");
  assert.equal(none.code, 2, none.out);
  assert.doesNotMatch(none.out, /GATE_PATHS_/);
  r.git("checkout", "-q", "--orphan", "other");
  const lone = r.git("commit-tree", r.git("write-tree"), "-m", "no common commit");
  r.git("checkout", "-q", "pr");
  const apart = r.gateTouched(lone);
  assert.equal(apart.code, 2, apart.out);
  assert.doesNotMatch(apart.out, /GATE_PATHS_/);
});

// (e) A release of the protocol on a small repository of an approach whose test passes and whose audit pass fails,
// or has no command; and --resume on a verified commit whose audit pass fails.
function approachRepo(scripts) {
  const repo = temp("ont-test-time-approach-");
  cpSync(join(TOP, "templates"), repo, { recursive: true });
  const cfg = JSON.parse(readFileSync(join(repo, "ont.config.json"), "utf8"));
  writeFileSync(join(repo, "ont.config.json"), JSON.stringify({ ...cfg, protocolReleases: { file: "releases.md" }, taskRecords: { dir: "reviews/tasks" } }, null, 2));
  mkdirSync(join(repo, "reviews/tasks"), { recursive: true });
  writeFileSync(join(repo, "reviews/tasks/.keep"), "");
  writeFileSync(join(repo, "package.json"), JSON.stringify({ private: true, scripts }));
  writeFileSync(join(repo, "t.js"), "process.exit(0);\n");
  writeFileSync(join(repo, "a.js"), 'process.exit(require("fs").existsSync("audit-fail") ? 1 : 0);\n');
  const git = (...a) => spawnSync("git", ["-C", repo, ...a], { encoding: "utf8", env: GIT_ENV }).stdout.trim();
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  git("tag", "-a", "v0.1", "-m", "v0.1");
  const commit = (msg) => (git("add", "-A"), git("commit", "-q", "--allow-empty", "-m", msg), git("rev-parse", "HEAD"));
  const release = (...a) => {
    const r = spawnSync(process.execPath, [join(TOOLS, "release.mjs"), ...a], { cwd: repo, encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  // A sealed record, as the writers of the tool write it, committed.
  const record = (name, text) => (writeFileSync(join(repo, "reviews/tasks", name), sealed(text)), commit(name));
  return { repo, git, commit, release, record };
}
const RELEASE_CASES = [
  ["the audit pass failing", { test: "node t.js", "test:audit": "node a.js" }, true, 1],
  ["no command test:audit", { test: "node t.js" }, false, 1],
  ["the audit pass passing", { test: "node t.js", "test:audit": "node a.js" }, false, 0],
];
// A release enters main as a pending entry through a pull request of its own and only the publication tags it
// (D-260): release.mjs <version> puts the branch release/v<version> on the release commit and makes no tag, and
// release.mjs --publish runs the checks again on the verified commit before it tags.
test("[check.protocol-release.audit-before-release] release.mjs refuses with no commit, no branch and no tag when the audit pass fails or has no command, prepares the release when it passes, and --publish tags nothing when it fails on the verified commit", () => {
  for (const [what, scripts, fails, code] of RELEASE_CASES) {
    const a = approachRepo(scripts);
    if (fails) writeFileSync(join(a.repo, "audit-fail"), "");
    const head = a.commit(what);
    const r = a.release("0.2.0");
    assert.equal(r.code, code, `${what}: ${r.out}`);
    assert.equal(a.git("rev-parse", "HEAD"), head, what);
    assert.equal(a.git("tag", "-l", "v0.2.0"), "", what);
    if (code) {
      assert.match(r.out, /test:audit failed on [0-9a-f]{7}; nothing written/, what);
      assert.equal(a.git("branch", "--list", "release/v0.2.0"), "", what);
    } else assert.match(a.git("branch", "--list", "release/v0.2.0"), /release\/v0\.2\.0/, what);
  }
  // --publish on main, with a pending entry whose release commit has the right shape, the sealed record of a run
  // that passed and the owner's permission, while the audit pass fails on its verified commit.
  const a = approachRepo({ test: "node t.js", "test:audit": "node a.js" });
  writeFileSync(join(a.repo, "audit-fail"), "");
  const verified = a.commit("a verified commit whose audit pass fails");
  writeFileSync(join(a.repo, "releases.md"), `# Releases\n\n## v0.2.0 · 2026-12-03\n\n- Verified: ${verified}\n`);
  a.commit("Release v0.2.0");
  rmSync(join(a.repo, "audit-fail"));
  a.commit("the audit pass passes again");
  a.record("20261203T100000Z-release-run.md", `Record: release-run\nRelease: v0.2.0\nCommit: ${verified}\nChecks:\n- npm test · pass\n- test:audit · pass\n- ont-check · pass\nTime: 2026-12-03T10:00:00Z\n`);
  a.record("20261203T100100Z-release-0-2-0-publish.md", 'Record: approval\nKind: publish\nScope: release-0-2-0\nBy: owner\nQuestion: 70\nSource: question 70, answered 2026-12-03, option a, publish: "yes" (translated from Russian)\nTime: 2026-12-03T10:01:00Z\n');
  const r = a.release("--publish");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /on the verified commit [0-9a-f]{7} test:audit failed; no tag/);
  assert.equal(a.git("tag", "-l", "v0.2.0"), "");
});

// Item 7: the texts name test:audit and where it runs, and the limitations state the risk of option a of question 1301.
test("[check.test-suite.audit-command] AGENTS.md, the page of checks and tests and the README of the tool name test:audit and where it runs, and the limitations state its risk once", () => {
  for (const f of ["AGENTS.md", "docs/parts/checks-and-tests.md", "tools/ont-check/README.md"]) {
    const t = read(f).replace(/\s+/g, " ");
    assert.match(t, /npm run --silent test:audit/, f);
    for (const where of [/before a release/, /gate path/, /final check of the goal/]) assert.match(t, where, `${f}: ${where}`);
  }
  const lim = read("docs/limitations.md").split(/\n{2,}/).filter((p) => p.includes("test:audit"));
  assert.equal(lim.length, 1, "one entry of the limitations names test:audit");
  assert.match(lim[0], /caught only by the next (audit )?pass/);
});

// Result round 2 of the review of the result: the audit pass runs once in a run of CI, whatever its base. A repository
// with the tool, the templates as the configurations of the root, the example and the templates, the approach's own
// scripts test:ci and test:audit as they are, and the steps of its workflow that start the pass, run the tests and wait
// for the pass, as they are; the configuration of the root has a suite audit the report leaves out, whose one test logs
// each run, and the gate path app/. Its base brings no suite audit, as the base of the pull request that brings the
// pass, or leaves it out already, as the base of every later one.
const ONCE = "check.item.audit-once";
const ONCE_FILE = `import assert from "node:assert/strict";\nimport { appendFileSync, existsSync } from "node:fs";\nimport { test } from "node:test";\ntest("[${ONCE}] the pass", () => { appendFileSync(process.env.STEPS_LOG, "audit\\n"); assert.ok(!existsSync("audit-fail")); });\n`;
function onceRepo(baseHasPass) {
  const dir = temp("ont-test-time-once-");
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  for (const at of [".", "example", "templates"]) cpSync(join(TOP, "templates"), join(dir, at), { recursive: true, filter: (src) => !src.includes(join("templates", ".github")) });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ private: true, scripts: { "test:ci": PKG.scripts["test:ci"], "test:audit": PKG.scripts["test:audit"] } }));
  const cfgPath = join(dir, "ont.config.json");
  const plain = JSON.parse(readFileSync(cfgPath, "utf8"));
  plain.mergeGate = { paths: ["app/"] };
  const withPass = structuredClone(plain);
  withPass.testSuites.push({ name: "audit", dir: "sweep", match: "\\.audit\\.mjs$", cover: [], checks: [ONCE] });
  withPass.testReport.exclude.push("audit");
  const put = (p, t) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), t);
  };
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg) => (git("add", "-A"), git("commit", "-q", "--allow-empty", "-m", msg), git("rev-parse", "HEAD"));
  put("app/a.mjs", "export const a = 1;\n");
  put("notes/plain.txt", "a note\n");
  put("ont.config.json", `${JSON.stringify(baseHasPass ? withPass : plain, null, 2)}\n`);
  if (baseHasPass) put("sweep/pass.audit.mjs", ONCE_FILE);
  git("init", "-q", "-b", "main");
  const base = commit("base");
  git("checkout", "-q", "-b", "pr");
  if (!baseHasPass) {
    put("ont.config.json", `${JSON.stringify(withPass, null, 2)}\n`);
    put("sweep/pass.audit.mjs", ONCE_FILE);
  }
  return { dir, base, put, commit };
}
const runsOf = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter((l) => l === "audit").length : 0);
const ONCE_CASES = [
  ["the pull request that brings the pass, touching a gate path", false, { "app/a.mjs": "export const a = 2;\n" }, 1],
  ["the pull request that brings the pass, touching no gate path", false, { "notes/plain.txt": "another note\n" }, 1],
  ["a later pull request, its base leaving the pass out, touching a gate path", true, { "app/a.mjs": "export const a = 3;\n" }, 1],
  ["a later pull request, its base leaving the pass out, touching no gate path", true, { "notes/plain.txt": "another note\n" }, 0],
];
test("[check.merge-gate.audit-on-gate-paths] a run of CI runs the audit pass once on the pull request that brings it, once on a later one that touches a gate path and not on one that touches none, by the approach's own scripts and steps; with no base test:ci does not run it and test:audit does", () => {
  for (const [what, baseHasPass, files, times] of ONCE_CASES) {
    const r = onceRepo(baseHasPass);
    for (const [p, t] of Object.entries(files)) r.put(p, t);
    r.commit(what);
    const logFile = join(temp("ont-test-time-once-log-"), "steps.log");
    const res = runSteps([START, TESTS, WAIT], { cwd: r.dir, base: r.base, runnerTemp: temp("ont-test-time-once-runner-"), env: { STEPS_LOG: logFile } });
    assert.deepEqual(res.outcomes, [`${START}: success`, `${TESTS}: success`, `${WAIT}: success`], `${what}: ${res.out}`);
    assert.equal(runsOf(logFile), times, `${what}: the pass ran ${runsOf(logFile)} times, not ${times}: ${res.out}`);
  }
  // The pull request that brings the pass, the pass failing: the job fails, the pass still run once.
  const f = onceRepo(false);
  f.put("app/a.mjs", "export const a = 4;\n");
  f.put("audit-fail", "");
  f.commit("the pass failing");
  const failLog = join(temp("ont-test-time-once-log-"), "steps.log");
  const failed = runSteps([START, TESTS, WAIT], { cwd: f.dir, base: f.base, runnerTemp: temp("ont-test-time-once-runner-"), env: { STEPS_LOG: failLog } });
  assert.ok(failed.outcomes.some((o) => o.endsWith(": failure")), failed.outcomes.join("\n"));
  assert.equal(runsOf(failLog), 1, failed.out);
  // With no base, as npm test runs test:ci, it does not run the pass, and test:audit does, once.
  const n = onceRepo(false);
  n.commit("the pass brought");
  const noBase = join(temp("ont-test-time-once-log-"), "steps.log");
  const npm = (script) => spawnSync("npm", ["run", "--silent", script], { cwd: n.dir, encoding: "utf8", env: { ...GIT_ENV, STEPS_LOG: noBase }, maxBuffer: 1 << 26 });
  const ci = npm("test:ci");
  assert.equal(ci.status, 0, `${ci.stdout}${ci.stderr}`);
  assert.equal(runsOf(noBase), 0, "test:ci with no base does not run the pass");
  const audit = npm("test:audit");
  assert.equal(audit.status, 0, `${audit.stdout}${audit.stderr}`);
  assert.equal(runsOf(noBase), 1, "test:audit with no base runs the pass once");
});

// Result round 2: the base reaches the runner of the suites as it reaches the reader of their report, in every recipe
// and command of the approach, its templates, its example and its documents that runs the suites or reads their report.
// The decision log keeps its history, the catalogue describes runs of its tests, the tests build their commands, and the
// reference is generated from the ontology and the catalogue, which the check keeps it in step with.
const RECIPE = /ont-check(?:\.mjs)?(?=\s+--)[^`"\n|#]*?--(?:run-suites|report)\b[^`"\n|#]*/g;
const textFiles = (d, match) =>
  readdirSync(join(TOP, d), { recursive: true })
    .map((f) => String(f).split("\\").join("/"))
    .filter((f) => match.test(f))
    .sort()
    .map((f) => `${d}/${f}`);
const RECIPE_FILES = () => [
  "AGENTS.md",
  "ontology.md",
  "package.json",
  ".github/workflows/ont-check.yml",
  "tools/ont-check/README.md",
  ...textFiles("tools/ont-check", /^[^/]+\.mjs$/),
  ...textFiles("docs", /\.md$/).filter((f) => f !== "docs/reference.md"),
  ...textFiles("templates", /\.(md|json|ya?ml|mjs)$/),
  ...textFiles("example", /^(?!.*node_modules).*\.(md|json|ya?ml)$/),
];
test("[check.test-report.apart-checks] every recipe that runs the suites or reads their report passes the base as the reader of the report is given it, and the templates' test command, run as written with the base, gives the reader of their workflow the reports of a suite the base does not leave out", () => {
  const without = RECIPE_FILES().flatMap((f) => [...read(f).matchAll(RECIPE)].filter((m) => !m[0].includes("--base")).map((m) => `${f}: ${m[0].trim()}`));
  assert.deepEqual(without, [], "a recipe of the runner or the reader without the base");
  // The test command of the templates, as their README and their workflow give it, run with the base of a pull request
  // that brings a suite left out, and the reader of the report of the templates' workflow, given the same base.
  const tpl = read("templates/.github/workflows/ont-check.yml");
  const fromReadme = read("templates/README.md").match(/`(node <tool>\/ont-check\.mjs [^`]*--run-suites [^`]*)`/)?.[1];
  const fromWorkflow = tpl.match(/as the script test of package\.json:\n#\s+(.*)\n/)?.[1];
  const reader = tpl.match(/- name: The tests by the report of their run\n(?: {8}.*\n)*? {8}run: (.*)/)?.[1];
  assert.ok(fromReadme && fromWorkflow && reader, `the recipes are found: ${fromReadme} · ${fromWorkflow} · ${reader}`);
  const p = example();
  const git = (...a) => {
    const r = spawnSync("git", ["-C", p.dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const cfgPath = join(p.dir, "example/ont.config.json");
  const head = readFileSync(cfgPath, "utf8");
  const atBase = JSON.parse(head);
  atBase.testSuites = atBase.testSuites.filter((t) => t.name !== "audit");
  atBase.testReport.exclude = atBase.testReport.exclude.filter((x) => x !== "audit");
  writeFileSync(cfgPath, `${JSON.stringify(atBase, null, 2)}\n`);
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "the base, with no suite left out but the judged");
  const base = git("rev-parse", "HEAD");
  writeFileSync(cfgPath, head);
  withAuditEntry(p.dir);
  git("add", "-A");
  git("commit", "-q", "-m", "a suite audit the report leaves out");
  const env = { ...GIT_ENV, BASE: base, ONT_TOOL: "tools/ont-check", ONT_CONFIG: "example/ont.config.json", ONT_REPORT: "test-report" };
  for (const [where, recipe] of [["README", fromReadme], ["workflow", fromWorkflow]]) {
    const cmd = recipe.replace("<tool>", "tools/ont-check").replace("tools/ontology-as-spec/", "tools/ont-check/").replace("--config ont.config.json", "--config example/ont.config.json").replace("<dir>", "test-report");
    rmSync(join(p.dir, "test-report"), { recursive: true, force: true });
    const runs = spawnSync("bash", ["-c", cmd], { cwd: p.dir, encoding: "utf8", env, maxBuffer: 1 << 26 });
    assert.equal(runs.status, 0, `${where}: ${cmd}: ${runs.stdout}${runs.stderr}`);
    const r = spawnSync("bash", ["-c", reader], { cwd: p.dir, encoding: "utf8", env, maxBuffer: 1 << 26 });
    const out = `${r.stdout}${r.stderr}`;
    assert.doesNotMatch(out, /^ERROR · REPORT_MISSING /m, `${where}: ${cmd}: ${out}`);
    assert.match(out, /^ONT_OK$/m, `${where}: ${out}`);
  }
});
