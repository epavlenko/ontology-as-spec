// The pass of the table of the audit rows (item 8 of the statement of task enforcement-tests-evidence, D-202), the
// suite audit of the approach, which the report of npm test leaves out and test:audit runs apart (D-230, D-231):
// each fixture of tools/ont-check/test/audit-selection.json run on a copy of this repository through its gates. Its
// helpers live here beside it and are exported for the tests of the form of the table and of the bound of the
// sweep, which tests-evidence.test.mjs keeps in npm test; the pass is a test of this file only when the file itself
// is run, as ont-check --run-apart runs it, never when another file imports it.
// ont: field.test-suite.audit-command, field.test-report.exclude
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, loadavg, tmpdir } from "node:os";
import { dirname, join, relative as relativeOf, resolve } from "node:path";
import { after, test as nodeTest } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { listFiles as listFilesOf, loadConfig as loadConfigOf, reportTests } from "../lib.mjs";
import { outsideRecord } from "../manual-runs.mjs";
import { isGatePath } from "../merge-gate.mjs";
import { sealed } from "../seal.mjs";
import { declaredProblem, EXECUTORS, evaluator as EVALUATOR } from "./audit-evaluator.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["NODE_TEST_CONTEXT", "JUDGE", "JUDGE_VERDICTS", "JUDGE_SCREENS", "JUDGE_RECORDS", "BASE"]) delete GIT_ENV[k];
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name = "ont-evidence-") => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
// The pass runs only where this file is the one run (D-231): a file that imports the helpers registers no pass.
const ENTRY = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
const test = ENTRY ? nodeTest : () => {};

// A record of a judged run, which names a commit of this repository's history (D-202).
const judgedRecordOf = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));

// The shell script of the reports of a copy (D-202): each file of each covered suite of its configuration,
// and of systemTests, run alone by the node of the PATH, the version CI runs, into
// out/<suite>/<path in its suite>.tap and out/systemTests/<path>.tap, side by side; files given to run beside
// them go to out/other, and files left out are not run.
// With from, the reports of another run are taken and only the files of only run again.
// With `share`, a file that two suites hold, such as a file of the unit suite that is also a file of systemTests, runs
// once and its report is copied to the other suite's place (D-218): one content gives one run.
function reportScript(dir, cfgPath, out, { files = [], options = [], omit = [], from = null, only = null, share = false } = {}) {
  const c = loadConfigOf(join(dir, cfgPath));
  const left = new Set(c.testReport?.exclude ?? []);
  const runs = [
    ...c.testSuites.filter((t) => !left.has(t.name)).flatMap((t) => [[null, join(out, t.name)], ...listFilesOf(t.dir, t.match).map((f) => [f, join(out, t.name, `${relativeOf(t.dir, f)}.tap`)])]),
    ...(c.systemTests.length ? [[null, join(out, "systemTests")], ...c.systemTests.map((f) => [f, join(out, "systemTests", `${relativeOf(c.base, f)}.tap`)])] : []),
    ...files.map((f) => [join(dir, f), join(out, "other", `${f.split("/").at(-1)}.tap`)]),
  ];
  const q = (x) => `'${x.replaceAll("'", "'\\''")}'`;
  const picked = runs.filter(([f]) => f && !omit.includes(relativeOf(dir, f)) && (!only || only.includes(relativeOf(dir, f)) || files.includes(relativeOf(dir, f))));
  const first = new Map();
  if (share) for (const [f, at] of picked) if (!first.has(f)) first.set(f, at);
  const copied = ([f, at]) => share && first.get(f) !== at;
  return [
    ...(from ? [`mkdir -p ${q(out)}`, `cp -R ${q(from)}/. ${q(out)}/`] : []),
    ...runs.map(([f, at]) => (f ? `mkdir -p ${q(dirname(at))}` : `mkdir -p ${q(at)}`)),
    ...picked.filter((x) => !copied(x)).map(([f, at]) => `node --test --test-reporter=tap --test-reporter-destination=${q(at)} ${options.join(" ")} ${q(relativeOf(dir, f))} >/dev/null 2>&1 &`),
    "wait",
    ...picked.filter(copied).map(([f, at]) => `cp ${q(first.get(f))} ${q(at)}`),
  ].join("\n");
}

const codes = (out) => ["TEST_UNPROVEN", "SUITE_EMPTY", "SUITE_MISSING", "REPORT_MISSING", "MUTANT_SURVIVED"].filter((c) => new RegExp(`\\b${c}\\b`).test(out));

// ── The table of the audit rows (item 8) ─────────────────────────────────────────────────────────────
// audit-selection.json holds a row for each of the 105 audit rows that issue 0022 names: its gap verbatim,
// each usual trigger of the gap with its fixtures, and the marks and waits of the rest. Each fixture is
// run here on a copy of this repository: its edit is held by its command with its diagnostic, and its
// usual-path edit leaves that command green. The fixtures run concurrently, each in its own copy.

const AUDIT = JSON.parse(readFileSync(join(TOOLS, "test/audit-selection.json"), "utf8"));
const COMMANDS = { a: "the root's --review and the guard", b: "the required full ont-check", c: "ont-check --report", d: "ont-check --mutate" };
const ROOT_PATHS = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8")).mergeGate.paths;
// The automatic checks of the approach's catalogue, which the full check names on its lines CHECK (D-202).
const ROOT_CHECKS = readFileSync(join(TOP, "checks.md"), "utf8").split("\n").map((l) => l.match(/^\|\s*`(check\.[a-z0-9.-]+)`\s*\|.*\|\s*(auto|judged|review|run)\s*\|/)).filter(Boolean);
const ROOT_AUTO = new Set(ROOT_CHECKS.filter((m) => m[2] === "auto").map((m) => m[1]));
// The one evaluator every executor is to call, and the record of its calls (D-273): the test of the class reads them.
const judge = { use: EVALUATOR, calls: [] };

// At most as many of the commands run() starts, through slot(), at once as the machine has free cores, read each
// time a job asks for a place and each time one ends (D-218): its cores less the other work running on it, never
// fewer than two nor more than the cores, so that the copies of the sweep do not crowd the other runs of npm test,
// nor another run on the machine, and take the cores those leave when they end. The other work is the processes
// running outside this file's own tree, read from the system's table of processes at most once a second and
// averaged over its last five readings, since a command of the sweep may run several processes; where the system
// has no such table, the load average less the commands of the sweep. The synchronous commands, the formatting and generation of an edit and the Git commands that list the
// files of the repository for the copies and remove and prune the worktrees, run outside this bound
// (docs/limitations.md, "Audit sweep uses an early load sample").
const others = { readings: [], at: 0 };
const otherWork = () => {
  if (Date.now() - others.at < 1000 && others.readings.length) return others.readings.reduce((a, b) => a + b, 0) / others.readings.length;
  others.at = Date.now();
  let now;
  try {
    const parent = new Map();
    const busy = [];
    for (const d of readdirSync("/proc")) {
      if (!/^\d+$/.test(d)) continue;
      let stat;
      try {
        stat = readFileSync(`/proc/${d}/stat`, "utf8");
      } catch {
        continue;
      }
      const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      parent.set(Number(d), Number(fields[1]));
      if (fields[0] === "R") busy.push(Number(d));
    }
    const ours = (p) => {
      for (let x = p, n = 0; x > 1 && n < 64; x = parent.get(x) ?? 0, n++) if (x === process.pid) return true;
      return false;
    };
    now = busy.filter((p) => !ours(p)).length;
  } catch {
    now = Math.max(0, loadavg()[0] - running);
  }
  others.readings = [...others.readings, now].slice(-5);
  return others.readings.reduce((a, b) => a + b, 0) / others.readings.length;
};
const load = { now: otherWork };
const freeCores = () => Math.min(availableParallelism(), Math.max(2, Math.floor(availableParallelism() - load.now())));
let running = 0;
const waiting = [];
// The jobs that wait start in their order while the bound, read now, has room: a job that ends gives its place to
// the first waiting one at once, so the count never drops while a job waits and a place is free.
const admit = () => {
  while (waiting.length && running < freeCores()) {
    running++;
    waiting.shift()();
  }
};
const slot = async (fn) => {
  await new Promise((r) => {
    waiting.push(r);
    admit();
  });
  try {
    return await fn();
  } finally {
    running--;
    admit();
  }
};
const run = (cmd, args, { cwd, env = {} } = {}) =>
  slot(
    () =>
      new Promise((done) => {
        const p = spawn(cmd, args, { cwd, env: { ...GIT_ENV, ...env } });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (out += d));
        p.on("close", (code) => done({ code, out }));
      }),
  );
const gitIn = async (dir, ...a) => {
  const r = await run("git", ["-C", dir, ...a]);
  assert.equal(r.code, 0, `git ${a.join(" ")}: ${r.out}`);
  return r.out.trim();
};
const commitIn = async (dir, msg) => {
  await gitIn(dir, "add", "-A");
  await gitIn(dir, "commit", "-q", "--allow-empty", "-m", msg);
  return gitIn(dir, "rev-parse", "HEAD");
};

// The steps of an edit, on the files of a copy; a step whose text is not there is an error of the table. A step
// { generate: true }, for a usual path that changes definition rows or what they generate, runs the repository's
// own npm run format and npm run generate on the copy, as AGENTS.md asks after such a change (D-216).
const SCRIPTS = JSON.parse(readFileSync(join(TOP, "package.json"), "utf8")).scripts;
function applyEdit(dir, steps) {
  for (const s of steps) {
    if (s.generate) {
      const r = spawnSync("sh", ["-c", `${SCRIPTS.format} && ${SCRIPTS.generate}`], { cwd: dir, encoding: "utf8", env: GIT_ENV });
      assert.equal(r.status, 0, `npm run format and generate on the copy: ${r.stdout}${r.stderr}`);
      continue;
    }
    const path = join(dir, s.file);
    if (s.write !== undefined) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, s.write);
      continue;
    }
    if (s.remove) {
      rmSync(path);
      continue;
    }
    const text = readFileSync(path, "utf8");
    if (s.append !== undefined) {
      writeFileSync(path, text + s.append);
      continue;
    }
    const find = s.replace ?? s.afterLine ?? s.beforeLine;
    const at = text.indexOf(find);
    assert.ok(at >= 0, `${s.file}: the text of the edit is not there: ${find}`);
    if (s.replace !== undefined) writeFileSync(path, text.slice(0, at) + s.with + text.slice(at + find.length));
    else {
      const start = text.lastIndexOf("\n", at) + 1;
      const end = text.indexOf("\n", at) + 1 || text.length;
      const where = s.afterLine !== undefined ? end : start;
      writeFileSync(path, `${text.slice(0, where)}${s.text}\n${text.slice(where)}`);
    }
  }
}

// The copy of the repository every fixture starts from: its files but the records under reviews/, with the
// example's records of releases left out of its configuration, since they name commits of this history; the
// root's configuration names a task t of a goal g, published, and on the branch task its statement is
// approved by a clean round, as verdicts-gate.test.mjs builds it with the writers.
const STATEMENT = join(temp("ont-audit-statement-"), "statement.md");
writeFileSync(STATEMENT, `# A statement\n\n## What to do\n\n1. one\n\nGate-paths: ${ROOT_PATHS.join(", ")}\nDone-when: true\nGoal: g\nBudget-new-input: 100000000\nBudget-output: 100000000\nBudget-reserve: 1.5\n`);
const toolIn = (dir, script, args, env = {}) => run(process.execPath, [join(dir, "tools/ont-check", script), ...args, "--config", join(dir, "ont.config.json")], { cwd: dir, env });
const briefOf = (out) => out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Budget-new-input|Budget-output|Budget-reserve|Gate-paths|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
const fileWith = (text) => {
  const f = join(temp("ont-audit-file-"), "file.txt");
  writeFileSync(f, text);
  return f;
};
async function roundIn(dir, step, rest) {
  const b = await toolIn(dir, "round.mjs", ["brief", "t", "--step", step, "--statement", STATEMENT]);
  assert.equal(b.code, 0, b.out);
  const r = await toolIn(dir, "round.mjs", ["record", "t", "--from", fileWith(`${briefOf(b.out)}\n${rest}\n`)]);
  assert.equal(r.code, 0, r.out);
}
let rootOnce = null;
const approvedRoot = () =>
  (rootOnce ??= (async () => {
    const dir = temp("ont-audit-root-");
    const files = spawnSync("git", ["-C", TOP, "ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 26 }).stdout.split("\n").filter((f) => f && !f.startsWith("reviews/"));
    for (const f of files) {
      // The repository's own records of judged runs name commits of its history, which the copy has not.
      if (!existsSync(join(TOP, f)) || judgedRecordOf(join(TOP, f))) continue;
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      cpSync(join(TOP, f), join(dir, f));
    }
    const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    Object.assign(cfg, { mergeGate: { ...cfg.mergeGate, codes: { t: ["TASK_UNNAMED"] } }, spend: { fromLogs: false }, goals: { ...cfg.goals, g: ["t"] } });
    writeFileSync(join(dir, "ont.config.json"), `${JSON.stringify(cfg, null, 2)}\n`);
    const ex = JSON.parse(readFileSync(join(dir, "example/ont.config.json"), "utf8"));
    delete ex.releases;
    writeFileSync(join(dir, "example/ont.config.json"), `${JSON.stringify(ex, null, 2)}\n`);
    for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs"]) {
      mkdirSync(join(dir, d), { recursive: true });
      writeFileSync(join(dir, d, ".keep"), "");
    }
    await gitIn(dir, "init", "-q", "-b", "main");
    await commitIn(dir, "main");
    const reg = temp("ont-audit-registry-");
    writeFileSync(join(reg, "entries.json"), JSON.stringify({ 50: { question: "Publish the work of g?", options: [{ key: "a", meaning: "publish" }], answer: { by: "owner", date: "2026-11-26", option: "a" } } }));
    writeFileSync(join(reg, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(reg, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
    const r = await toolIn(dir, "approve.mjs", ["--kind", "publish", "--scope", "g", "--question", "50", "--english", fileWith("yes")], { ONT_REGISTRY_CMD: `${process.execPath} ${join(reg, "registry.mjs")}` });
    assert.equal(r.code, 0, r.out);
    await commitIn(dir, "the permission to publish");
    await gitIn(dir, "checkout", "-q", "-b", "task");
    await roundIn(dir, "statement", "By: m (p)");
    await commitIn(dir, "a round of the statement");
    return dir;
  })());
const copyOfRoot = async () => {
  const from = await approvedRoot();
  const dir = temp("ont-audit-copy-");
  cpSync(from, dir, { recursive: true });
  return dir;
};

// Each gate run once on each content (D-218): every run of a gate records the content of its copy, the fixture's base
// and the steps on it, committed or in the working tree, and what it ran; the sweep refuses a run that repeats one,
// since its answer is the one it already has, and the time of npm test is bounded (the statement of task
// enforcement-tests-evidence-rest, 35 minutes on this machine).
const ranGates = [];
const contentOf = (base, steps) => JSON.stringify({ base: base ?? [], steps });
const ranGate = (content, what) => ranGates.push(`${content} · ${what}`);
const repeatedRuns = (all = ranGates) => {
  const n = new Map();
  for (const x of all) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].filter(([, c]) => c > 1).map(([x, c]) => `${c} times: ${x.slice(-300)}`);
};
// The list of --review for the change from main, each check with its stamp, by its run (D-217): none when the run
// gives no list, which the guard of verdicts refuses as RUN_FAILED.
const listOf = (dir, content) =>
  once(`the list of --review of ${content}`, async () => {
    ranGate(content, "--review main");
    const r = await toolIn(dir, "ont-check.mjs", ["--review", "main", "--json"]);
    const line = r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON "));
    return { list: line ? JSON.parse(line.slice(12)).checks : null, r };
  });
const noList = (r) => ({ head: `ERROR · RUN_FAILED · the run of the list of --review ended with ${r.code} with no list`, items: [`  ${(r.out.trim().split("\n").find((l) => /Error/.test(l)) ?? r.out.trim().split("\n").at(-1) ?? "").slice(0, 200)}`], checks: [] });
const guard = async (dir) => {
  const r = await run(process.execPath, [join(dir, "tools/ont-check/merge-gate.mjs"), "guard", "--base", await gitIn(dir, "rev-parse", "main"), "--head", await gitIn(dir, "rev-parse", "HEAD"), "--config", join(dir, "ont.config.json")]);
  return { ...r, codes: [...r.out.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]) };
};
// A record of a verdict written by hand with its seal, as a reviewer's would be (answer 1036 a: the gate
// holds what it reads).
let forged = 0;
const forge = (dir, { check, commit, stamp, verdict }, i = 0) => {
  const t = new Date(Date.now() + 1000 + i * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const fields = [`Check: ${check}`, `Time: ${t}`, `Commit: ${commit.slice(0, 7)}`, `Stamp: ${stamp}`, `Verdict: ${verdict}`, "By: reviewer (other)", "Performer: agent", `Evidence: ${verdict === "fail" ? "[a gap] " : ""}read the change`, ...(verdict === "fail" ? ["Class: a gap"] : []), "Origin: review", ""];
  writeFileSync(join(dir, "reviews/runs", `${t.replace(/[-:]/g, "")}-${check}-${(forged++ % 65536).toString(16).padStart(4, "0")}.md`), sealed(fields.join("\n")));
};
// The work of task t on a copy: the edit committed, a record of a gate change where it changes a gate path,
// done and a clean round of the result; the guard's next action is then the merge, held by the verdicts.
// The edits of a fixture's base (D-203), committed on main and merged into the task's branch before its run.
async function seedBase(dir, base = []) {
  if (!base.length) return;
  await gitIn(dir, "checkout", "-q", "main");
  applyEdit(dir, base);
  await commitIn(dir, "the base of the fixture");
  await gitIn(dir, "checkout", "-q", "task");
  await gitIn(dir, "merge", "-q", "--no-edit", "main");
}
async function chain(steps, base = []) {
  const dir = await copyOfRoot();
  await seedBase(dir, base);
  applyEdit(dir, steps);
  const work = await commitIn(dir, "the work");
  const { list, r } = await listOf(dir, contentOf(base, steps));
  if (!list) return { dir, work, list, refused: noList(r) };
  const gated = (await gitIn(dir, "diff", "--name-only", "main", "--")).split("\n").filter((p) => p && isGatePath(p, ROOT_PATHS));
  if (gated.length) {
    const g = await toolIn(dir, "gate-record.mjs", ["change", "t", "--statement", STATEMENT, "--clause", "1", "--paths", gated.join(","), "--base", "main"]);
    assert.equal(g.code, 0, g.out);
    await commitIn(dir, "the gate change");
  }
  const d = await toolIn(dir, "done.mjs", ["t", "--statement", STATEMENT]);
  assert.equal(d.code, 0, d.out);
  await commitIn(dir, "done");
  await roundIn(dir, "result", "By: m (p)\n\nCondition: holds\nAcceptance: clean");
  await commitIn(dir, "a round of the result");
  return { dir, work, list };
}

// A copy for the commands b, c and d: the edit on the files, not committed, so that --base main is the copy's
// state before it.
const ontCheck = (dir, config, args) => run(process.execPath, [join(dir, "tools/ont-check/ont-check.mjs"), "--config", join(dir, config), ...args], { cwd: dir });
// The example's suites but the judged, and its system tests, with the JUnit report test:ci writes.
// The runs of the suites of a configuration, once for each content (D-218): the report they write is read by every
// gate of that content, and its files only read.
const suitesReport = (dir, root, content) =>
  once(`the runs of the suites of ${root} on ${content}`, async () => {
    ranGate(content, `the runs of the suites of ${root}`);
    const out = join(temp("ont-audit-report-"), "test-report");
    const r = await run("sh", ["-c", reportScript(dir, `${root}/ont.config.json`, out, { share: true })], { cwd: dir });
    if (root === "example") assert.ok(existsSync(join(out, "unit")), r.out);
    return out;
  });
const exampleReport = (dir, content) => suitesReport(dir, "example", content);
// The blocks of errors of an output, for the message of a failure.
const errorsOf = (out) => out.split("\n").filter((l, i, a) => /^(ERROR|CODE|CHECK|GATE_)/.test(l) || (/^ {2}\S/.test(l) && a.slice(0, i).reverse().find((x) => !/^ {2}/.test(x))?.startsWith("ERROR"))).join("\n");
const lineOf = (out, code, check) => out.split("\n").find((l) => l.includes(`${code}: ${check}:`));

// What a command says on an edit, by the command the fixture names; a fixture whose command is none of
// a to d, or whose diagnostic is not in that output, is refused.
// The blocks of the errors of an output: the line ERROR, its items, and the CHECK lines after them.
function blocksOf(out) {
  const lines = out.split("\n");
  return lines.flatMap((l, at) => {
    if (!l.startsWith("ERROR · ")) return [];
    let end = at + 1;
    while (end < lines.length && lines[end].startsWith("  ")) end++;
    let to = end;
    while (to < lines.length && lines[to].startsWith("CHECK ")) to++;
    return [{ head: l, items: lines.slice(at + 1, end), checks: lines.slice(end, to).map((x) => x.slice(6).trim()) }];
  });
}

// The gates of an edit (D-216), derived by the table's test from the paths the edit touches and the
// configurations, never chosen by the fixture, and no list of paths: a, the guard of verdicts, which refuses an
// edit whose list of the root's --review holds a check, with VERDICT_MISSING; b, the full check of the approach,
// of the example with its traces and of the templates, against the base; c, the gate of the report of the
// example or of the templates, for every edit of a file of that configuration, whatever the file, on a report
// of the edited copy that the run of its suites writes (D-216); d, the mutations of the example, whose
// configuration sets the oracle. Each gate that refuses gives its codes and the blocks of its
// errors: of c the codes of the report, of d the survivors and the empty tests; the report gate of the
// approach's own suite is not run here, since that suite holds this test.
const REPORT_CODES = ["TEST_UNPROVEN", "SUITE_EMPTY", "SUITE_MISSING", "REPORT_MISSING", "RUN_FAILED"];
const MUTATION_LABELS = ["MUTANT_SURVIVED", "(empty tests)"];
const REPORTED = [
  { config: "example/ont.config.json", root: "example" },
  { config: "templates/ont.config.json", root: "templates" },
];
// The configurations an edit edits (D-216): the example's or the templates' for a file under their directory,
// whatever it is, so that every gate of that configuration runs on it, the gate of the report among them.
const editedIn = (c, files) => files.some((f) => f.startsWith(`${c.root}/`));
// The verdict of the runs of one gate (D-217), by their exit codes and their diagnostics together, the one verdict
// every executor of the table calls: the diagnostics of the gate its own, for the full check every error, for the
// report gates their codes, for the mutations the survivors and the empty tests; a run that ends with a code that
// is not 0 with no diagnostic at all is RUN_FAILED; a diagnostic of another gate, such as an error of the full
// check in the run of a report gate, is that gate's.
const OWN = { b: () => true, c: (b) => REPORT_CODES.some((x) => b.head.includes(` ${x} `)), d: (b) => MUTATION_LABELS.some((x) => b.head.includes(x)) };
function gateVerdict(gate, runs) {
  return runs.flatMap((r) => {
    const blocks = blocksOf(r.out);
    if (r.code !== 0 && !blocks.length) return [{ head: `ERROR · RUN_FAILED · the run of ${COMMANDS[gate]} ended with ${r.code} with no diagnostic it gives`, items: [`  ${(r.out.trim().split("\n").find((l) => /Error/.test(l)) ?? r.out.trim().split("\n").at(-1) ?? "").slice(0, 200)}`], checks: [] }];
    return blocks.filter(OWN[gate]);
  });
}
const codesOf = (gate, blocks) => (gate === "b" ? [] : [...new Set(blocks.map((b) => [...REPORT_CODES, ...MUTATION_LABELS].find((x) => b.head.includes(gate === "d" ? x : ` ${x} `))).filter(Boolean))]);
// The verdict of the narrowed report of the approach's own suite (D-217), the one verdict of its run with the edit,
// without it and on the usual path: its healthy run ends with 0, or with 1 and every diagnostic one the narrowing gives
// on a check that no selected file tests, TEST_UNPROVEN or an automatic check without a test; a refusal is any other code, 2 among them, a code
// that is not 0 with no diagnostic, any other diagnostic, and a run of a selected file that did not load, had no test
// or ended with a code that is not 0, a tagged test failing in it or not.
function narrowedVerdict(r, runs, tested = []) {
  // The checks the selected files test, with the edit or without it: an edit that takes a tag off is no narrowing.
  const selected = new Set([...runs.flatMap((x) => x.tags), ...tested]);
  const outside = (l) => {
    const id = l.trim().match(/^(check\.[a-z0-9.-]+)(?::|$)/)?.[1];
    return Boolean(id) && !selected.has(id);
  };
  // What the narrowing itself gives: a check that no selected file tests has no test in the narrowed suite, so the
  // gate names it TEST_UNPROVEN and the full check in its run names it among the automatic checks without a test.
  const narrowing = (b) => b.head.includes(" TEST_UNPROVEN ") || b.head.startsWith("ERROR · automatic checks of implemented concepts without a test ");
  const out = [];
  // Each run of a selected file: one that did not load, had no test though it exited 0, or ended with a code that is
  // not 0, a tagged failing test in it or not, is a failure.
  const failed = runs.filter((x) => x.failed || x.code !== 0).map((x) => x.failed ?? `${x.t}: the run ended with ${x.code}`);
  if (failed.length) out.push({ head: "ERROR · RUN_FAILED · runs of the selected files of the approach's own suite that did not load, had no test or failed", items: failed.map((x) => `  ${x}`), checks: [] });
  // The run of the gate: healthy only when it ends with 0, or with 1 and every diagnostic one of the narrowing on a check
  // no selected file tests; any other code, 2 among them, and any other diagnostic are refused.
  if (r.code === 0) return out;
  const blocks = blocksOf(r.out);
  const refused = blocks
    .map((b) => (narrowing(b) ? { ...b, items: b.items.filter((l) => !outside(l)) } : b))
    .filter((b) => b.items.length || !narrowing(b));
  out.push(...refused);
  if (r.code !== 1 || !blocks.length) out.push({ head: `ERROR · RUN_FAILED · the narrowed run of the report gate ended with ${r.code}${blocks.length ? "" : " with no diagnostic it gives"}`, items: [`  ${(r.out.trim().split("\n").find((l) => /Error/.test(l)) ?? r.out.trim().split("\n").at(-1) ?? "").slice(0, 200)}`], checks: [] });
  return out;
}
// The gates a and b, c of the example and the templates, and d, on a copy with the fixture's base and the
// given steps: its edit, or none for the run without it (D-216).
async function runGates(fx, steps, files, only = null) {
  const asked = (g) => !only || only.includes(g);
  const dir = await copyOfRoot();
  await seedBase(dir, fx.base);
  applyEdit(dir, steps);
  await commitIn(dir, steps.length ? "the edit" : "no edit");
  const gates = {};
  // The list of the guard, by its run (D-217): a run of --review that ends with no list refuses as the guard would.
  const content = contentOf(fx.base, steps);
  const { list, r: listed } = asked("a") ? await listOf(dir, content) : { list: [] };
  if (!list) gates.a = { codes: ["RUN_FAILED"], ids: [], blocks: [noList(listed)] };
  else if (list.length) gates.a = { codes: ["VERDICT_MISSING"], ids: list.map((c) => c.id), blocks: [] };
  // Each run of a gate once for its content (D-218): runs of the gates of one content, asked by fixtures that reach
  // other configurations or ask other gates, share it.
  const checkOf = (config, args, shown = args) => once(`${content} committed · ${config} ${shown.join(" ")}`, () => (ranGate(`${content} committed`, `${config} ${shown.join(" ")}`), ontCheck(dir, config, args)));
  const full = asked("b") ? await Promise.all([checkOf("ont.config.json", ["--base", "main"]), checkOf("example/ont.config.json", ["--run", "--base", "main"]), checkOf("templates/ont.config.json", ["--base", "main"])]) : [];
  const b = gateVerdict("b", full);
  if (b.length) gates.b = { codes: [], blocks: b, out: full.map((r) => r.out).join("\n") };
  const reports = [];
  for (const c of REPORTED.filter((c) => asked("c") && editedIn(c, files))) {
    const out = await suitesReport(dir, c.root, content);
    reports.push(await checkOf(c.config, ["--report", out, "--base", "main"], ["--report", "<the report of its copy>", "--base", "main"]));
    // The runs of the suites that write the report, as CI's step test:ci runs them (D-217): a file whose report holds a
    // failing test, or no TAP report of a run that wrote one, failed its run, whatever the gate proves of its tags.
    const failedRuns = listFilesOf(out, /\.tap$/).flatMap((f) => {
      const g = reportTests(readFileSync(f, "utf8"), f);
      return !g.report ? [`${relativeOf(out, f)}: no TAP report of its run`] : g.tests.some((x) => x.state === "fail") ? [`${relativeOf(out, f)}: a test failed in its run`] : [];
    });
    if (failedRuns.length) reports.push({ code: 1, out: `ERROR · RUN_FAILED · runs of the files of the suites of ${c.root} that failed (${failedRuns.length}):\n${failedRuns.map((x) => `  ${x}`).join("\n")}\n` });
  }
  const reportBlocks = gateVerdict("c", reports);
  if (reportBlocks.length) gates.c = { codes: codesOf("c", reportBlocks), blocks: reportBlocks };
  const mutationBlocks = asked("d") ? gateVerdict("d", [await checkOf("example/ont.config.json", ["--run", "--mutate", "--base", "main"])]) : [];
  if (mutationBlocks.length) gates.d = { codes: codesOf("d", mutationBlocks), blocks: mutationBlocks };
  return gates;
}
// A worktree of this repository at its commit, with the changes of the working tree, its records under reviews/
// and the files of the approach's own tests read, and the fixture's base and steps on it (D-216): the copy the
// approach's own tests run on, since they read records the copy of the other gates leaves out.
const worktrees = [];
after(() => {
  for (const w of worktrees) spawnSync("git", ["-C", TOP, "worktree", "remove", "--force", w], { env: GIT_ENV });
  spawnSync("git", ["-C", TOP, "worktree", "prune"], { env: GIT_ENV });
});
async function toolTree(fx, steps) {
  const dir = temp("ont-audit-tree-");
  const add = await run("git", ["-C", TOP, "worktree", "add", "-q", "--detach", dir, "HEAD"]);
  assert.equal(add.code, 0, add.out);
  worktrees.push(dir);
  const ls = (...a) => spawnSync("git", ["-C", TOP, "ls-files", ...a, "-z"], { encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 26 }).stdout.split("\0").filter(Boolean);
  for (const f of ls("-m", "-o", "--exclude-standard")) {
    if (!existsSync(join(TOP, f))) continue;
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(TOP, f), join(dir, f));
  }
  for (const f of ls("-d")) rmSync(join(dir, f), { force: true });
  applyEdit(dir, [...(fx.base ?? []), ...steps]);
  return dir;
}
// The report gate of the approach's own suite, asked (D-216): the files of the suite that the edit touches, or that
// name an edited file, run on the worktree with the edit, their reports written as --run-suites writes them, and
// the real gate, ont-check --report, reads them on the copy with the edit, its suite narrowed to those files, so
// that the rest of the suite, which holds this test, is not run. A run of one of them that does not load, has no test,
// or ends with a code that is not 0, a failing test tagged with a check in it or not, is a refusal of its own, RUN_FAILED.
async function toolGate(fx, steps, named, tested = []) {
  const { gate, runs } = await once(`the narrowed report of ${JSON.stringify(named)} on ${contentOf(fx.base, steps)}`, () => toolRuns(fx, steps, named));
  return { blocks: narrowedVerdict(gate, runs, tested), runs };
}
async function toolRuns(fx, steps, named) {
  // The worktree with the edit, made only when a file of it has not run on this content yet.
  let made = null;
  const tree = () => (made ??= toolTree(fx, steps));
  const out = join(temp("ont-audit-rootrep-"), "root");
  mkdirSync(join(out, "tool"), { recursive: true });
  const content = contentOf(fx.base, steps);
  const runs = await Promise.all(
    named.map(async (t) => {
      const tap = join(out, "tool", `${t.split("/").at(-1)}.tap`);
      const r = await once(`node --test ${t} on ${content}`, async () => {
        ranGate(content, `node --test ${t}`);
        const at = join(temp("ont-audit-tap-"), "file.tap");
        const ran = await run(process.execPath, ["--test", "--test-reporter=tap", `--test-reporter-destination=${at}`, t], { cwd: await tree() });
        return { code: ran.code, text: existsSync(at) ? readFileSync(at, "utf8") : null };
      });
      if (r.text !== null) writeFileSync(tap, r.text);
      const g = reportTests(r.text ?? "", t, TOP);
      const tagged = g.tests.some((c) => c.state === "fail" && c.tags.some((x) => x.startsWith("check.")));
      return { t, code: r.code, tags: g.tests.flatMap((c) => c.tags), failed: !g.report || !g.tests.length || r.code !== 0 ? `${t}: the run ended with ${r.code}${!g.report || !g.tests.length ? ", and no test of it ran" : tagged ? ", a test tagged with a check failing in it" : ", with no failing test tagged with a check"}` : null };
    }),
  );
  const ran = runs.map((x) => x.failed);
  const dir = await copyOfRoot();
  await seedBase(dir, fx.base);
  applyEdit(dir, steps);
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  const names = named.map((t) => t.split("/").at(-1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  cfg.testSuites.find((t) => t.name === "tool").match = `^(?:${names.join("|")})$`;
  writeFileSync(join(dir, "ont.config.json"), `${JSON.stringify(cfg, null, 2)}\n`);
  ranGate(content, `the narrowed report of ${named.join(", ")}`);
  const gate = await ontCheck(dir, "ont.config.json", ["--report", out]);
  return { gate, runs };
}
// Every gate of a fixture on the copy without its edit and on the copy with it (D-216): the runs without the edit
// are kept by the base and the configurations the edit reaches, and by the base and the tests of the tool it
// names, since they do not depend on the edit itself.
// The files of the approach's own suite the narrowed report runs for an edit of files of the tool (D-216): those edited,
// and those whose code names an edited file as a module, imported or run: its name ends a path, or is a whole string,
// outside the lines that are comments; a name inside a longer text, such as one a test compares with a page, runs
// nothing of the file. A comment after code on its line is kept, so the selection errs towards more files.
const codeOf = (text) => text.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/^\s*\/\/.*$/gm, "");
const namesModule = (text, file) => new RegExp(`[/"'\`]${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`).test(codeOf(text));
const narrowedFiles = (toolFiles, read = (t) => readFileSync(join(TOP, t), "utf8")) => {
  const suite = readdirSync(join(TOP, "tools/ont-check/test")).filter((f) => f.endsWith(".test.mjs") && f !== "tests-evidence.test.mjs").map((f) => `tools/ont-check/test/${f}`);
  return suite.filter((t) => toolFiles.includes(t) || toolFiles.some((f) => namesModule(read(t), f.split("/").at(-1))));
};
const baselines = new Map();
const once = (key, fn) => (baselines.has(key) ? baselines.get(key) : (baselines.set(key, fn()), baselines.get(key)));
// The gates run are those of the files of the edit and of the files given, so that the usual-path edit runs every
// gate the fixture's edit reaches, whatever files it touches itself (D-217).
// On the usual path only the gates the fixture declares run, `only`, and no run without the edit, which the edit's
// gates already judged (D-218). The runs of the gates are kept for each content, the base, the steps and the gates
// asked, so that no gate runs twice on one content.
const gatesRun = (fx, steps, files, only = null) => once(JSON.stringify({ gates: contentOf(fx.base, steps), reached: REPORTED.filter((c) => editedIn(c, files)).map((c) => c.root), only }), () => runGates(fx, steps, files, only));
// The sentence of the runs a carried test of the evaluator asserts, from what it recorded (result round 2 of task
// enforcement-tests-evidence-rest): each case, in the order it was first asserted, with the gates of each run.
const RUN_PHRASES = [
  ["usual", "refused", "refused on the usual path by"],
  ["edit", "refused", "refused on its edit by"],
  ["edit", "passes", "passed on its edit by"],
  ["baseline", "refused", "a broken baseline of"],
  ["baseline", "passes", "no broken baseline of"],
  ["given", "judged", "judged by"],
];
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
function coverageSentence(records) {
  const cases = [...new Set(records.map((r) => r.what))];
  return cases
    .map((what) => {
      const parts = RUN_PHRASES.map(([run, verdict, phrase]) => {
        const gates = [...new Set(records.filter((r) => r.what === what && r.run === run && r.verdict === verdict).map((r) => r.gate))];
        return gates.length ? `${phrase} ${andList(gates)}` : null;
      }).filter(Boolean);
      return `${what}: ${parts.join(", ")}`;
    })
    .join("; ");
}

// What the texts of the carried regression may say, denied by default (narrow round 2 of the review of the result of
// task enforcement-tests-evidence-rest): each title equals the sentence of the runs its test recorded, the round-1
// title with its lookup key after it; the part of the row of check.agent-rules.audit-rows-held on the regression
// equals its frame and the two sentences, and the rest of the row, whitespace made one space, is its fixed frame by
// its SHA-256, so a clause added anywhere in the row breaks it, and a change of the rest of the row is a change of
// CARRIED_ROW_FRAME made with it; and the text from the line after the statement before the first carried test, the
// recorder asserted, to the end of the second, its whole lines of CARRIED_COMMENTS taken out, holds no // and no /*
// anywhere, comments and literals alike, so that no placement of a comment is left to a pattern (the issue of
// verdicts after narrow round 2); a literal there that needs two slashes builds them with slashes().
const CARRIED_LOOKUP = " — lookup key: each executor through its real path, on both runs";
const CARRIED_FRAME = "the regression that the carried code of the evaluator holds asserts these runs alone, each judged by its exit code and its diagnostics together, case by case: ";
const CARRIED_ROW_FRAME = "9730e6cf8d336da40efcd4f141c511cac16355a316933cba93ce436d53c58c74";
const CARRIED_COMMENTS = new Set([
  "// The carried code of the evaluator, kept green here as a regression (task enforcement-tests-evidence-rest, D-217).",
  "// Its whole class, \"Audit fixtures miss required edits\", its test and its acceptance are task enforcement-audit-marks's.",
  "// The runs asserted are named by this test's title.",
  "// The record of fixes of round 1 of the review of its result finds this test by the phrase at the end of its title.",
]);
const slashes = (n) => "/".repeat(n);
const oneSpace = (x) => String(x ?? "").replace(/\s+/g, " ").trim();
function carriedTextProblems({ adapterTitle, round1Title, row, source, records }) {
  const problems = [];
  const adapter = coverageSentence(records.adapter);
  const round1 = coverageSentence(records.round1);
  if (oneSpace(adapterTitle) !== oneSpace(adapter)) problems.push(`the title of the first carried test is not the sentence of its runs: ${adapter}`);
  if (oneSpace(round1Title) !== oneSpace(`${round1}${CARRIED_LOOKUP}`)) problems.push(`the title of the second carried test is not the sentence of its runs and the lookup key: ${round1}${CARRIED_LOOKUP}`);
  const r = oneSpace(row);
  const part = oneSpace(`${CARRIED_FRAME}${adapter}; ${round1};`);
  const at = r.indexOf(oneSpace(CARRIED_FRAME));
  if (at < 0) problems.push("the row of check.agent-rules.audit-rows-held has no part on the carried regression");
  else {
    if (r.slice(at, at + part.length) !== part) problems.push(`the part of the row on the carried regression is not its frame and the sentences of its runs: ${part}`);
    const rest = `${r.slice(0, at)}<the carried regression>${r.slice(at + part.length)}`;
    if (createHash("sha256").update(rest).digest("hex") !== CARRIED_ROW_FRAME) problems.push(`the rest of the row of check.agent-rules.audit-rows-held is not its fixed frame: ${rest}`);
  }
  const lines = String(source).split("\n");
  const recorder = lines.findIndex((l) => l.startsWith("  const asserted = (test, what, run, gates, verdict"));
  const start = recorder < 0 ? -1 : lines.findIndex((l, i) => i > recorder && l === "  };") + 1;
  const second = lines.findIndex((l) => l.trim().startsWith("t.test(ROUND1_TITLE, async"));
  const end = second < 0 ? -1 : lines.findIndex((l, i) => i > second && l === "  );");
  if (start < 1 || second < start || end < 0) problems.push("the source of the carried tests is not found");
  else
    for (let i = start; i <= end; i++) {
      if (CARRIED_COMMENTS.has(lines[i].trim())) continue;
      if (lines[i].includes("//") || lines[i].includes("/*")) problems.push(`line ${i + 1}: the carried tests hold // or /* outside the lines of CARRIED_COMMENTS: ${lines[i].trim()}`);
    }
  return problems;
}

async function gatesOf(fx, reach = [], only = null) {
  const files = [...new Set([...fx.edit.map((e) => e.file), ...reach].filter(Boolean))];
  const [ran, kept] = await Promise.all([gatesRun(fx, fx.edit, files, only), only ? {} : gatesRun(fx, [], files)]);
  // The runs are kept for every fixture of their content, so what this fixture adds to them goes to a copy of its own,
  // never to the one the others read.
  const gates = { ...ran };
  const baseline = { ...kept };
  const toolFiles = files.filter((f) => f.startsWith("tools/ont-check/"));
  // The approach's own suite, narrowly (D-216): its whole report would run this test, so the files of the tool's
  // suite that are edited, or that name an edited file of the tool, run alone; an edited file that no other file of
  // the suite names has no narrowed report, nothing of the suite running on it, and the full check and the guard
  // hold it.
  const named = narrowedFiles(toolFiles);
  if (named.length && (!only || only.includes("c"))) {
    // The run without the edit, once for the base and the files (D-216): the narrowed suite leaves out the tests of
    // the rest, whose TEST_UNPROVEN the verdict leaves out as the narrowing's; the checks its selected files test are
    // kept for the run with the edit, so that an edit that takes a tag off is no narrowing.
    const { blocks: before, runs } = await toolGate(fx, [], named);
    const { blocks: after } = await toolGate(fx, fx.edit, named, runs.flatMap((x) => x.tags));
    // Both runs by the one verdict of the narrowed run (D-217): the run without the edit keeps every diagnostic of it,
    // and a selected file that ends with a code that is not 0 there, a tagged test failing in it or not, is a broken
    // baseline too (D-217); the refusals of the edit are the verdict of the run with it.
    const broken = before;
    const added = after;
    for (const [into, blocks] of [[gates, added], ...(only ? [] : [[baseline, broken]])]) if (blocks.length) into.c = { codes: [...new Set([...(into.c?.codes ?? []), ...blocks.map((b) => [...REPORT_CODES, "RUN_FAILED"].find((x) => b.head.includes(` ${x} `)))])], blocks: [...(into.c?.blocks ?? []), ...blocks] };
  }
  return { gates, baseline };
}
// The gates a fixture declares, its command and those under also, against the gates that refuse its edit: the
// same set, each declared gate refusing with its diagnostic (D-216).
function gateProblems(fx, gates, quote = "", baseline = {}) {
  const declared = new Map([[fx.command, fx.diagnostic], ...Object.entries(fx.also ?? {})]);
  const p = [];
  // A gate that refuses the copy without the edit is a broken baseline (D-216): no refusal of it is the edit's.
  for (const g of Object.keys(baseline)) p.push(`a broken baseline: ${COMMANDS[g]} refuses the copy without the edit (${[...baseline[g].codes, ...baseline[g].blocks.map((b) => `${b.head.slice(0, 100)} ${b.items.slice(0, 2).join(" ").trim()}`)].join("; ")})`);
  const shown = (g) => [...gates[g].codes, ...gates[g].blocks.map((b) => `${b.head.slice(0, 100)} ${b.items.slice(0, 3).join(" ").trim()}${b.checks.length ? ` CHECK ${b.checks.join(" ")}` : ""}`), ...(gates[g].ids ?? []).slice(0, 3)].join("; ");
  for (const g of Object.keys(gates)) if (!declared.has(g)) p.push(`${COMMANDS[g]} refuses the edit, and the fixture does not declare it (${shown(g)})`);
  for (const [g, diag] of declared) {
    if (!gates[g]) {
      p.push(`the fixture declares ${COMMANDS[g]}, which does not refuse its edit`);
      continue;
    }
    if (g === "a") {
      if (!gates.a.ids.includes(diag)) p.push(`the list of --review does not hold ${diag}: ${gates.a.ids.join(", ")}`);
      continue;
    }
    const [label, item] = Array.isArray(diag) && diag.length === 2 ? diag : [];
    // Under also as for the command (D-216): of the full check, the ID of an automatic check of the approach on a
    // line CHECK after the error, never the label of the error.
    if (g === "b" && !ROOT_AUTO.has(label)) p.push(`the diagnostic of ${COMMANDS.b} names ${label}, not an automatic check of the approach's catalogue`);
    else if (!label || !item || !gates[g].blocks.some((b) => (g === "b" ? b.checks.includes(label) : b.head.includes(label)) && b.items.some((l) => l.includes(item)))) p.push(`${COMMANDS[g]} does not refuse the edit with ${JSON.stringify(diag)}; it refuses it with ${shown(g)}`);
  }
  // A path no trace takes (D-216): a fixture whose trigger names one changes what no trace reaches, so no trace
  // of the full check fails on its edit.
  if (/no trace takes|untraced path/.test(quote) && gates.b?.blocks.some((b) => b.checks.includes("check.trace.fails"))) p.push("a trace reaches the edit of a fixture whose trigger names a path no trace takes");
  return p;
}

// The one command of a fixture (D-203): built once from the fixture and run by its edit and by its usual-path
// edit alike, the same configuration, the same flags, --run where the configuration is the example's, the same
// --base and the same edits of the base, which a fixture may name under base, committed on main before either
// run; the two runs differ only in the edit.
const REPORT_OF_COPY = "<the example's report of the copy>";
function commandOf(fx) {
  const config = fx.config ?? "ont.config.json";
  const flags = fx.command === "b" ? [...(config === "example/ont.config.json" ? ["--run"] : []), ...(fx.args ?? [])] : fx.command === "c" ? ["--report", REPORT_OF_COPY, "--base", "main"] : ["--mutate", "--base", "main"];
  return { command: fx.command, config, flags, base: fx.base ?? [] };
}
// A copy of the repository with the edits of the base committed on main and merged into the task's branch, and
// the steps of the run, under the fixture's one command.
const runCommand = (cmd, steps) => once(JSON.stringify({ command: cmd, steps }), () => commandRun(cmd, steps));
async function commandRun(cmd, steps) {
  const dir = await copyOfRoot();
  await seedBase(dir, cmd.base);
  applyEdit(dir, steps);
  const content = contentOf(cmd.base, steps);
  const flags = await Promise.all(cmd.flags.map((f) => (f === REPORT_OF_COPY ? exampleReport(dir, content) : f)));
  ranGate(`${content} in the working tree`, `${cmd.config} ${cmd.flags.join(" ")}`);
  return { ...(await ontCheck(dir, cmd.config, flags)), ran: { command: cmd.command, config: cmd.config, flags: cmd.flags, base: cmd.base } };
}
// The run of a fixture's edit and the run of its usual path are one command: two that differ in anything but
// the edit are refused (D-203).
function sameRun(red, green) {
  if (JSON.stringify(red) !== JSON.stringify(green)) throw new Error(`the run of the edit and the run of its usual path differ in more than the edit: ${JSON.stringify(red)}, ${JSON.stringify(green)}`);
}
// The guard of verdicts on an edit, in both its states (D-216): without a verdict of the check it refuses with
// VERDICT_MISSING naming it, and with a fail of it, with VERDICT_FAILED; the check is on the list of --review.
async function guardBoth(edit, base, check) {
  const { dir, work, list, refused } = await chain(edit, base ?? []);
  if (!list) throw new Error(`the guard gives no list of --review on the edit: ${refused.head} ${refused.items.join(" ").trim()}`);
  const c = list.find((x) => x.id === check);
  if (!c) throw new Error(`the diagnostic ${check} is not in the list of --review: ${list.map((x) => x.id).join(", ")}`);
  const missing = await guard(dir);
  if (!missing.codes.includes("VERDICT_MISSING") || !lineOf(missing.out, "VERDICT_MISSING", check)) throw new Error(`the guard without a verdict of ${check} does not refuse with VERDICT_MISSING naming it:\n${missing.out}`);
  forge(dir, { check, commit: work, stamp: c.stamp, verdict: "fail" });
  await commitIn(dir, "a fail");
  const failed = await guard(dir);
  if (!failed.codes.includes("VERDICT_FAILED") || !lineOf(failed.out, "VERDICT_FAILED", check)) throw new Error(`the guard with a fail of ${check} does not refuse with VERDICT_FAILED naming it:\n${failed.out}`);
  return { missing, failed };
}
async function held(fx, cmd = commandOf(fx)) {
  if (!Object.hasOwn(COMMANDS, fx.command)) throw new Error(`the fixture names no command of a to d: ${fx.command}`);
  if (fx.command === "a") return { ...(await guardBoth(fx.edit, fx.base, fx.diagnostic)), ran: { command: "a" } };
  const r = await runCommand(cmd, fx.edit);
  // Of b, the ID of the approach's check that holds the edit, on a line CHECK <id> after an error of the
  // output, and the ID or the item the edit breaks in the block of that error (D-202); of c and d, the code of
  // the error and what it names in its block (D-202): a text anywhere in the output is not the diagnostic.
  const [label, item] = Array.isArray(fx.diagnostic) && fx.diagnostic.length === 2 ? fx.diagnostic : [];
  if (!label || !item) throw new Error(`the diagnostic of a fixture of ${fx.command} is not the label of an error and the ID or the item under it: ${JSON.stringify(fx.diagnostic)}`);
  if (fx.command === "b" && !ROOT_AUTO.has(label)) throw new Error(`the diagnostic of a fixture of b names ${label}, not an automatic check of the approach's catalogue`);
  const blocks = blocksOf(r.out);
  const of = blocks.filter((b) => (fx.command === "b" ? b.checks.includes(label) : b.head.includes(label)));
  if (r.code === 0 || !of.length) throw new Error(`${COMMANDS[fx.command]} on the edit does not fail with ${label}:\n${errorsOf(r.out) || r.out.slice(-1500)}`);
  if (!of.some((b) => b.items.some((l) => l.includes(item)))) throw new Error(`${label} does not name ${item}:\n${errorsOf(r.out)}`);
  return r;
}
// The usual-path edit of one fixture, on a copy of its own, by the fixture's one command: it is green. For a,
// the guard passes once every check of the list has its pass.
async function green(fx, cmd = commandOf(fx)) {
  const guardPasses = async () => {
    const { dir, work, list, refused } = await chain(fx.usual, fx.base ?? []);
    if (!list) return { code: 1, codes: ["RUN_FAILED"], out: `${refused.head}\n${refused.items.join("\n")}\n` };
    list.forEach((c, i) => forge(dir, { check: c.id, commit: work, stamp: c.stamp, verdict: "pass" }, i));
    await commitIn(dir, "the passes");
    return guard(dir);
  };
  const r = fx.command === "a" ? { ...(await guardPasses()), ran: { command: "a" } } : await runCommand(cmd, fx.usual);
  // Every gate the fixture declares under also passes its usual path too (D-216): the guard of verdicts once each
  // check of its list has its pass, and the gates b, c and d, run on the usual-path edit, refuse it with nothing.
  const also = Object.keys(fx.also ?? {});
  if (!also.length) return r;
  const problems = [];
  if (also.includes("a")) {
    const a = await guardPasses();
    if (a.code !== 0 || a.codes.length) problems.push(`${COMMANDS.a} refuses the usual-path edit: ${a.codes.join(", ")}`);
  }
  if (also.some((g) => g !== "a")) {
    const { gates } = await gatesOf({ ...fx, edit: fx.usual }, (fx.edit ?? []).map((e) => e.file), also.filter((x) => x !== "a"));
    for (const g of also.filter((x) => x !== "a" && gates[x])) problems.push(`${COMMANDS[g]} refuses the usual-path edit: ${gates[g].blocks.map((b) => `${b.head.slice(0, 80)} ${b.items.slice(0, 2).join(" ").trim()}`).join("; ")}`);
  }
  return problems.length ? { ...r, code: r.code || 1, out: `${r.out ?? ""}\n${problems.map((x) => `ERROR · ${x}`).join("\n")}` } : r;
}

const ticketIds = () => {
  const text = readFileSync(join(TOP, "issues/0022-gates-of-tests-mutations-and-judged-evidence.md"), "utf8");
  const lines = text.split("\n");
  const from = lines.findIndex((l) => l.startsWith("- **Audit rows outside the gate of verdicts**"));
  const rest = lines.slice(from + 1);
  const end = rest.findIndex((l) => !/^- [A-L][0-9]?: /.test(l));
  return rest.slice(0, end).flatMap((l) => [...l.matchAll(/`([a-z]+\.[a-z0-9.-]+)`/g)].map((m) => m[1]));
};
const strings = (x) => (typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(strings) : x && typeof x === "object" ? Object.values(x).flatMap(strings) : []);
const allFixtures = AUDIT.rows.flatMap((row) => (row.triggers ?? []).flatMap((t) => t.fixtures.map((fx, i) => ({ row, trigger: t, fx, i }))));
const fixtures = allFixtures;

// What is wrong with one row of the table (D-202): a trigger that quotes no part of its gap or has no
// fixture, a fixture without its command, edit, usual path or diagnostic in the form of its command, a mark
// that says no step that is no edit of a diff, or that quotes a trigger, a wait for no later task, and a
// test a mark names that its file does not hold.
// The steps that are no edit of a diff of this repository, a closed list (D-202): what a mark or a wait says on
// noEdit; a wait the statement names may also say the later task that makes its step.
const NO_EDIT = ["an answer of the owner", "a setting on GitHub", "a merge on the server", "a run on a live product", "a session of another tool"];
const NO_EDIT_WAIT = { 5: "a release or a setting of a configuration, which task 5 makes", 7: "a project made from the templates, which task 7 makes" };
// A fixture of an empty body (D-216), of a trigger or an arm that says so: the test its edit reaches, in the
// edited text, holds no assertion in its body; otherwise why.
function emptyBodyProblem(fx) {
  for (const e of fx.edit ?? []) {
    if (e.replace === undefined || !existsSync(join(TOP, e.file))) continue;
    const text = readFileSync(join(TOP, e.file), "utf8");
    const at = text.indexOf(e.replace);
    if (at < 0) continue;
    const edited = text.slice(0, at) + e.with + text.slice(at + e.replace.length);
    const start = edited.lastIndexOf("\ntest(", at) + 1;
    const open = edited.indexOf("{", edited.indexOf("=>", start));
    const body = edited.slice(open + 1, edited.indexOf("\n});", open));
    if (/\bassert\b|\bexpect\(/.test(body)) return `the fixture of an empty body leaves an assertion in its test: ${body.trim().split("\n")[0]}`;
  }
  return null;
}
// A fixture whose trigger names a test of a validator (D-216): its edit invokes the validator, ont-check, and
// asserts its exit status; one fed good input alone changes no input, and one that asserts a non-zero exit
// without the label changes the input and asserts that exit, never the output.
const VALIDATOR_ROWS = new Set(["rule.validator-test-breaks"]);
function validatorProblem(row, fx, quote) {
  if (!VALIDATOR_ROWS.has(row.id)) return null;
  const text = fx.edit.map((e) => e.append ?? e.with ?? e.write ?? e.text ?? "").join("\n");
  if (!/ont-check\.mjs/.test(text) || !/\.status\b/.test(text)) return "the fixture of a test of a validator does not invoke the validator and assert its exit status";
  if (/only good input/.test(quote) && /writeFileSync\(/.test(text)) return "the fixture of a test fed good input alone changes the input";
  if (/non-zero exit/.test(quote) && (!/writeFileSync\(/.test(text) || !/notEqual\(r\.status, 0\)/.test(text) || /match\(r\.(?:stdout|out)/.test(text))) return "the fixture of a test that asserts a non-zero exit without the label does not change the input and assert that exit alone";
  return null;
}
const empty0 = () => AUDIT.rows.find((r) => r.id === "inv.auto-check-tested").triggers.find((t) => t.quote === "an empty body").fixtures[0];
function rowProblems(row) {
  const p = [];
  if (!(row.triggers?.length || row.marks?.length || row.waits)) p.push(`${row.id}: no trigger, mark or wait`);
  for (const t of row.triggers ?? []) {
    if (!row.gap.includes(t.quote)) p.push(`${row.id}: the trigger is not a quote of its gap: ${t.quote}`);
    if (!t.fixtures?.length) p.push(`${row.id}: the trigger has no fixture: ${t.quote}`);
    // An arm for each step a quote holds (D-202): a quote with the word or splits into its arms, each a part
    // of the quote with a fixture of its own, or says on oneArm why it is one step.
    if (/\bor\b/.test(t.quote) && !t.oneArm && !(t.arms?.length >= 2)) p.push(`${row.id}: the trigger holds "or" and names neither its arms nor, on oneArm, why it is one step: ${t.quote}`);
    for (const fx of t.fixtures ?? []) {
      // How the edit performs the quote of its trigger, in one English sentence (D-216), which the review reads.
      if (typeof fx.exercises !== "string" || !/^[A-Z][^\n]*\.$/.test(fx.exercises) || fx.exercises.split(" ").length < 6) p.push(`${row.id}: a fixture says on exercises in no sentence how its edit performs its trigger: ${t.quote}`);
      const validator = validatorProblem(row, fx, fx.arm ?? t.quote);
      if (validator) p.push(`${row.id}: ${validator}`);
      const empty = /empty body/.test(fx.arm ?? t.quote) && emptyBodyProblem(fx);
      if (empty) p.push(`${row.id}: ${empty}`);
    }
    for (const a of t.arms ?? []) {
      if (!t.quote.includes(a)) p.push(`${row.id}: the arm "${a}" is no part of its trigger: ${t.quote}`);
      if (!(t.fixtures ?? []).some((fx) => fx.arm === a)) p.push(`${row.id}: the arm "${a}" of its trigger has no fixture of its own: ${t.quote}`);
    }
    if (t.arms) for (const fx of t.fixtures ?? []) if (!t.arms.includes(fx.arm)) p.push(`${row.id}: a fixture names no arm of its trigger: ${t.quote}`);
    for (const fx of t.fixtures ?? []) {
      if (!Object.hasOwn(COMMANDS, fx.command)) p.push(`${row.id}: no command of a to d`);
      if (!(fx.edit?.length && fx.usual?.length && fx.diagnostic)) p.push(`${row.id}: a fixture without its edit, its usual path or its diagnostic`);
      // a names the ID of a check of review or run; b the ID of the automatic check that holds the edit and
      // the ID or the item under its error; c and d the code of the error and what it names.
      if (fx.command === "a" && !/^check\.[a-z0-9.-]+$/.test(fx.diagnostic ?? "")) p.push(`${row.id}: the diagnostic of a fixture of a is not the ID of a check`);
      if (fx.command !== "a" && !(Array.isArray(fx.diagnostic) && fx.diagnostic.length === 2 && fx.diagnostic.every((x) => typeof x === "string" && x))) p.push(`${row.id}: the diagnostic of a fixture of ${fx.command} is not two texts`);
      if (fx.command === "b" && !ROOT_AUTO.has(fx.diagnostic?.[0])) p.push(`${row.id}: the diagnostic of a fixture of b is not the ID of an automatic check of the approach's catalogue: ${fx.diagnostic?.[0]}`);
    }
  }
  for (const m of row.marks ?? []) {
    if (!(row.gap.includes(m.quote) && m.mechanism && m.proves && m.doesNotProve)) p.push(`${row.id}: a mark that does not quote its gap or say what it proves: ${m.quote}`);
    // A mark is only for a step that is no edit of a diff, which it names; a trigger whose step is an edit has
    // a fixture.
    if (!m.noEdit) p.push(`${row.id}: a mark that says no step that is not an edit of a diff, which a fixture must hold instead: ${m.quote}`);
    else if (!NO_EDIT.includes(m.noEdit)) p.push(`${row.id}: a mark whose noEdit is not of the closed list of steps that are no edit of a diff, which a fixture must hold instead: ${m.noEdit}`);
    if ((row.triggers ?? []).some((t) => t.quote === m.quote)) p.push(`${row.id}: a mark of a trigger its fixtures hold: ${m.quote}`);
    for (const ref of m.tests ?? []) {
      const [file, name] = ref.split(" :: ");
      const text = existsSync(join(TOP, file)) ? readFileSync(join(TOP, file), "utf8") : "";
      if (!text.includes(name) && !text.includes(JSON.stringify(name).slice(1, -1))) p.push(`${row.id}: no test ${ref}`);
    }
  }
  if (row.waits && !([5, 7].includes(row.waits.task) && row.gap.includes(row.waits.part) && row.waits.heldNow)) p.push(`${row.id}: a wait that names no later task or does not quote its gap`);
  // A wait, a deferral to another task, holds a part that is an edit of a diff only by a trigger with its
  // fixtures; otherwise it says on noEdit why its part is no edit of a diff of this repository (D-202).
  const heldByTrigger = row.waits && (row.triggers ?? []).some((t) => t.quote === row.waits.part && t.fixtures?.length);
  if (row.waits && !row.waits.noEdit && !heldByTrigger) p.push(`${row.id}: a wait that defers a part with no fixture and says no step that is not an edit of a diff: ${row.waits.part}`);
  if (row.waits?.noEdit && !heldByTrigger && !NO_EDIT.includes(row.waits.noEdit) && row.waits.noEdit !== NO_EDIT_WAIT[row.waits.task]) p.push(`${row.id}: a wait whose noEdit is not of the closed list of steps that are no edit of a diff, which a fixture must hold instead: ${row.waits.noEdit}`);
  return p;
}

test("[check.agent-rules.audit-rows-held] each fixture of the table is held by its command with its diagnostic, the guard refusing a fixture of a with VERDICT_MISSING and VERDICT_FAILED naming its check, and each fixture's own usual-path edit leaves its command green; a fixture with no command of a to d, or whose diagnostic is not under the label of an error of the output, is refused", { concurrency: true }, async (t) => {
  const started = Date.now();
  const name = ({ row, trigger, fx, i }) => `${row.id} · ${fx.command} · ${(fx.arm ?? trigger.quote).slice(0, 60)}${i ? ` · ${i + 1}` : ""}`;
  // One command for each fixture, built once, for its edit and its usual path (D-203).
  const reds = fixtures.map((f) => {
    const cmd = commandOf(f.fx);
    return { cmd, red: held(f.fx, cmd) };
  });
  reds.forEach((x) => x.red.catch(() => {}));
  const runs = fixtures.map((f, i) => t.test(name(f), () => reds[i].red));
  // The gates of each fixture's edit, derived, against the gates it declares (D-216).
  fixtures.forEach((f) =>
    runs.push(
      t.test(`${name(f)} · the gates that refuse its edit are those it declares`, async () => {
        const { gates, baseline } = await gatesOf(f.fx);
        // The guard of verdicts under also, in both its states, as for the command (D-216).
        if (f.fx.command !== "a" && f.fx.also?.a) await guardBoth(f.fx.edit, f.fx.base, f.fx.also.a);
        assert.deepEqual(gateProblems(f.fx, gates, f.fx.arm ?? f.trigger.quote, baseline), []);
      }),
    ),
  );
  // Each fixture's own usual-path edit, alone on its copy, leaves its command green (D-202).
  fixtures.forEach((f, i) =>
    runs.push(
      t.test(`${name(f)} · its usual path is green`, async () => {
        const r = await green(f.fx, reds[i].cmd);
        const red = await reds[i].red.catch(() => null);
        if (red) sameRun(red.ran, r.ran);
        assert.equal(r.code, 0, errorsOf(r.out) || r.out.slice(-1500));
        assert.deepEqual(codes(r.out), [], errorsOf(r.out));
        if (f.fx.command === "a") assert.deepEqual(r.codes, [], r.out);
      }),
    ),
  );
  // The refusals of the table's test, each proved with a fixture broken on purpose.
  const dup = { file: "example/checks.md", replace: "| `check.hold.cancel`", with: "| `check.hold.cancel` | `action.cancel-hold` | a | b | c | auto |\n| `check.hold.cancel`" };
  // A fixture that declares fewer gates than refuse its edit (D-216): the fixture of the change of loan behaviour
  // without the report gate it declares; and one that declares a gate that does not refuse.
  runs.push(
    t.test("a fixture that declares fewer gates than refuse its edit is refused, and so is one that declares a gate that does not refuse it", async () => {
      const loan = allFixtures.find((f) => f.row.id === "rule.table-with-code").fx;
      assert.deepEqual(loan.also, { c: ["TEST_UNPROVEN", "check.loan.renew-twice: no test with its tag ran and passed"] });
      const { gates, baseline } = await gatesOf(loan);
      assert.deepEqual(gateProblems(loan, gates, "", baseline), []);
      // A fixture whose declared refusal is there without its edit (D-216): the run without the edit refuses
      // as well, a broken baseline, and the fixture is refused.
      assert.match(gateProblems(loan, gates, "", { c: gates.c }).join("\n"), /a broken baseline: ont-check --report refuses the copy without the edit \(TEST_UNPROVEN/);
      const { also, ...fewer } = loan;
      assert.match(gateProblems(fewer, gates).join("\n"), /ont-check --report refuses the edit, and the fixture does not declare it \(TEST_UNPROVEN/);
      assert.match(gateProblems({ ...loan, also: { ...also, d: ["MUTANT_SURVIVED", "action.renew"] } }, gates).join("\n"), /the fixture declares ont-check --mutate, which does not refuse its edit/);
      assert.match(gateProblems({ ...loan, also: { c: ["TEST_UNPROVEN", "check.loan.renew-while-held"] } }, gates).join("\n"), /does not refuse the edit with/);
    }),
  );
  // The real report gate of the approach's own suite, asked (D-216): the edit that takes the sole tag of a check
  // off its test is TEST_UNPROVEN, and a test file that does not load is RUN_FAILED.
  runs.push(
    t.test("the edit that takes the sole tag of check.ontology-tree.structure off its test is refused by the report gate of the approach's own suite, and a test file of it that does not load is refused as RUN_FAILED", async () => {
      const untagged = { command: "a", edit: [{ file: "tools/ont-check/test/ont-check.test.mjs", replace: 'test("[check.ontology-tree.structure] tables in order', with: 'test("tables in order' }] };
      const u = await gatesOf(untagged);
      assert.deepEqual(u.baseline, {});
      assert.ok(u.gates.c?.blocks.some((b) => b.head.includes(" TEST_UNPROVEN ") && b.items.some((l) => l.includes("check.ontology-tree.structure: no test with its tag ran and passed"))), JSON.stringify(u.gates.c));
      const broken = { command: "a", edit: [{ file: "tools/ont-check/test/docs-anchors.test.mjs", append: "\nthis is no module of JavaScript (\n" }] };
      const b = await gatesOf(broken);
      assert.ok(b.gates.c?.blocks.some((x) => x.head.includes(" RUN_FAILED ") && x.items.some((l) => l.includes("tools/ont-check/test/docs-anchors.test.mjs: the run ended with 1"))), JSON.stringify(b.gates.c));
    }),
  );
  // What the carried regression of the evaluator asserts, recorded by its runs as each assertion passes: the case, the
  // run (the usual-path edit, the edit of the fixture, the copy without the edit, or a run given as text), the gate and
  // whether it refuses or passes. The test after the sweep holds the titles of the carried tests and the row of the
  // catalogue to exactly these runs (the class "a text of item 3 states coverage the carried test does not assert",
  // result round 2 of task enforcement-tests-evidence-rest).
  const carried = { adapter: [], round1: [] };
  const GATE_NAMES = { a: "the guard's list", b: "the full check", d: "the mutations" };
  const gateName = (g, where) => (g === "c" ? (where === "a" ? "the narrowed report" : `the report gate of the ${where}`) : GATE_NAMES[g]);
  const whereOf = (fx) => (fx.command === "a" ? "a" : (fx.config ?? fx.edit?.[0]?.file ?? "").split("/")[0]);
  const asserted = (test, what, run, gates, verdict = "refused") => {
    for (const gate of gates) carried[test].push({ what, run, gate, verdict });
  };
  // The carried code of the evaluator, kept green here as a regression (task enforcement-tests-evidence-rest, D-217).
  // Its whole class, "Audit fixtures miss required edits", its test and its acceptance are task enforcement-audit-marks's.
  // The runs asserted are named by this test's title.
  const ADAPTER_TITLE = "runs given as text: judged by gateVerdict and narrowedVerdict; an example whose adapter does not load: refused on the usual path by the report gate of the example and the mutations, a broken baseline of the full check, the report gate of the example and the mutations; a selected file with no test: a broken baseline of the narrowed report; a healthy narrowed run: passed on its edit by the narrowed report, no broken baseline of any gate";
  const ADAPTER_CRASH = { file: "example/app/adapter.mjs", replace: "export const diverges = {};", with: "export const diverges = {;" };
  const HARMLESS = { file: "example/checks.md", replace: "| she checks out a sixth item ", with: "| she checks out one more item " };
  runs.push(
    t.test(ADAPTER_TITLE, async () => {
      const stack = { code: 1, out: `file:${slashes(3)}copy/tools/ont-check/ont-check.mjs:12\nSyntaxError: Unexpected token\n\nNode.js v26\n` };
      for (const g of ["b", "c", "d"]) assert.match(JSON.stringify(gateVerdict(g, [stack])), /RUN_FAILED/, g);
      for (const g of ["b", "c", "d"]) assert.deepEqual(gateVerdict(g, [{ code: 0, out: "ONT_OK\n" }]), [], g);
      const fullError = { code: 1, out: "ERROR · duplicate checks in the catalogue (1):\n  check.hold.cancel\nCHECK check.check.duplicate\nDRIFT: 1\n" };
      assert.deepEqual(gateVerdict("c", [fullError]), []);
      assert.ok(gateVerdict("b", [fullError]).length);
      assert.match(JSON.stringify(gateVerdict("c", [{ code: 1, out: "ERROR · TEST_UNPROVEN · what a test must prove (1):\n  check.thing.close: no test with its tag ran and passed\nDRIFT: 1\n" }])), /check\.thing\.close/);
      asserted("adapter", "runs given as text", "given", ["gateVerdict"], "judged");
      const ex = await green({ command: "b", config: "example/ont.config.json", diagnostic: ["check.check.duplicate", "x"], also: { c: ["TEST_UNPROVEN", "x"], d: ["MUTANT_SURVIVED", "x"] }, edit: [HARMLESS], usual: [ADAPTER_CRASH] });
      assert.notEqual(ex.code, 0, ex.out);
      assert.match(ex.out, /ont-check --report refuses the usual-path edit/, ex.out.slice(-2000));
      assert.match(ex.out, /ont-check --mutate refuses the usual-path edit/, ex.out.slice(-2000));
      asserted("adapter", "an example whose adapter does not load", "usual", [gateName("c", "example"), gateName("d")]);
      const exBase = await gatesOf({ command: "b", base: [ADAPTER_CRASH], edit: [HARMLESS] });
      for (const g of ["b", "c", "d"]) assert.ok(exBase.baseline[g], `${COMMANDS[g]} is no broken baseline on the example whose adapter does not load: ${JSON.stringify(Object.keys(exBase.baseline))}`);
      asserted("adapter", "an example whose adapter does not load", "baseline", ["b", "c", "d"].map((g) => gateName(g, "example")));
      const empty = await gatesOf({ command: "a", base: [{ file: "tools/ont-check/test/docs-anchors.test.mjs", write: `${slashes(2)} A file of the suite that holds no test.\n` }], edit: [{ file: "tools/ont-check/test/docs-anchors.test.mjs", append: `${slashes(2)} A note.\n` }] });
      assert.ok(empty.baseline.c?.blocks.some((b) => b.items.some((l) => l.includes("docs-anchors.test.mjs") && l.includes("no test of it ran"))), JSON.stringify(empty.baseline));
      asserted("adapter", "a selected file with no test", "baseline", [gateName("c", "a")]);
      const healthy = await gatesOf({ command: "a", edit: [{ file: "tools/ont-check/test/docs-anchors.test.mjs", append: `\n${slashes(2)} A note.\n` }] });
      assert.deepEqual(Object.keys(healthy.baseline), []);
      assert.equal(healthy.gates.c, undefined, JSON.stringify(healthy.gates.c));
      asserted("adapter", "a healthy narrowed run", "edit", [gateName("c", "a")], "passes");
      asserted("adapter", "a healthy narrowed run", "baseline", ["any gate"], "passes");
      const sel = [{ t: "tools/ont-check/test/docs-anchors.test.mjs", code: 0, tags: ["check.doc-section.task-release-anchored"], failed: null }];
      const outside = "ERROR · TEST_UNPROVEN · what a test must prove and no test of the report ran and passed (1):\n  check.thing.elsewhere: no test with its tag ran and passed\nDRIFT: 1\n";
      assert.deepEqual(narrowedVerdict({ code: 1, out: outside }, sel), []);
      assert.match(JSON.stringify(narrowedVerdict(stack, sel)), /RUN_FAILED/);
      assert.match(JSON.stringify(narrowedVerdict({ code: 1, out: outside.replace("check.thing.elsewhere", "check.doc-section.task-release-anchored") }, sel)), /check\.doc-section\.task-release-anchored/);
      assert.match(JSON.stringify(narrowedVerdict({ code: 0, out: "ONT_OK\n" }, [{ ...sel[0], failed: "tools/ont-check/test/docs-anchors.test.mjs: the run ended with 0, and no test of it ran" }])), /RUN_FAILED/);
      asserted("adapter", "runs given as text", "given", ["narrowedVerdict"], "judged");
    }),
  );
  // The carried code of the evaluator, kept green here as a regression (task enforcement-tests-evidence-rest, D-217).
  // Its whole class, "Audit fixtures miss required edits", its test and its acceptance are task enforcement-audit-marks's.
  // The runs asserted are named by this test's title.
  // The record of fixes of round 1 of the review of its result finds this test by the phrase at the end of its title.
  const ROUND1_TITLE = "an example that ends with 2: refused on the usual path by the report gate of the example and the mutations, a broken baseline of the full check, the report gate of the example and the mutations; a crash of the tool: refused on the usual path by the report gate of the templates, a broken baseline of the guard's list, the full check, the report gate of the templates and the mutations; a failing test beside a passing test of the same tag: refused on the usual path by the report gate of the example and the report gate of the templates, refused on its edit by the narrowed report, a broken baseline of the report gate of the example, the report gate of the templates and the narrowed report; a crash of a module a selected file names: refused on its edit by the narrowed report; runs given as text: judged by narrowedVerdict — lookup key: each executor through its real path, on both runs";
  const EXIT_2 = { file: "example/app/adapter.mjs", replace: "export const diverges = {};", with: "process.exit(2);\nexport const diverges = {};" };
  const TOOL_CRASH = { file: "tools/ont-check/briefs.mjs", append: "\nexport const = ;\n" };
  const HARMLESS_T = { file: "templates/checks.md", replace: "| its state is closed ", with: "| its state is then closed " };
  const FAILING_EXAMPLE = { file: "example/app/library.test.mjs", append: '\ntest("[check.loan.renew-twice] renewal adds 14 days, a second test of it that fails", () => {\n  throw new Error("fails on purpose");\n});\n' };
  const FAILING_TEMPLATES = { file: "templates/e2e/close.test.mjs", write: 'import { test } from "node:test";\ntest("[check.thing.close] its owner closes an open thing", () => {});\ntest("[check.thing.close] its owner closes an open thing, again, and fails", () => {\n  throw new Error("fails on purpose");\n});\n' };
  const FAILING_SELECTED = { file: "tools/ont-check/test/docs-anchors.test.mjs", append: '\ntest("[check.doc-section.task-release-anchored] a second test of it that fails", () => {\n  throw new Error("fails on purpose");\n});\n' };
  runs.push(
    t.test(ROUND1_TITLE, async () => {
      const declared = (config, gates, edit, usual) => ({ command: "b", config, diagnostic: ["check.check.duplicate", "x"], also: Object.fromEntries(gates.map((g) => [g, g === "a" ? "check.x" : ["TEST_UNPROVEN", "x"]])), edit: [edit], usual: [usual] });
      const usualRefuses = async (fx, gates, what) => {
        const r = await green(fx);
        for (const g of gates) assert.match(r.out, new RegExp(`${COMMANDS[g].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} refuses the usual-path edit`), `${what}: ${COMMANDS[g]} on the usual path: ${r.out.slice(-1500)}`);
        asserted("round1", what, "usual", gates.map((g) => gateName(g, whereOf(fx))));
      };
      const baseBroken = async (base, edit, gates, what) => {
        const { baseline } = await gatesOf({ command: "b", base: [base], edit: [edit] });
        for (const g of gates) assert.ok(baseline[g], `${what}: ${COMMANDS[g]} is no broken baseline: ${JSON.stringify(Object.keys(baseline))}`);
        asserted("round1", what, "baseline", gates.map((g) => gateName(g, whereOf({ command: "b", edit: [edit] }))));
      };
      const HARMLESS_E = { file: "example/checks.md", replace: "| she checks out a sixth item ", with: "| she checks out one more item " };
      await usualRefuses(declared("example/ont.config.json", ["c", "d"], HARMLESS_E, EXIT_2), ["c", "d"], "an example that ends with 2");
      await baseBroken(EXIT_2, HARMLESS_E, ["b", "c", "d"], "an example that ends with 2");
      await usualRefuses(declared("templates/ont.config.json", ["a", "c"], HARMLESS_T, TOOL_CRASH), ["c"], "a crash of the tool");
      await baseBroken(TOOL_CRASH, HARMLESS_T, ["a", "b", "c", "d"], "a crash of the tool");
      await usualRefuses(declared("example/ont.config.json", ["c"], HARMLESS_E, FAILING_EXAMPLE), ["c"], "a failing test beside a passing test of the same tag");
      await baseBroken(FAILING_EXAMPLE, HARMLESS_E, ["c"], "a failing test beside a passing test of the same tag");
      await usualRefuses(declared("templates/ont.config.json", ["c"], HARMLESS_T, FAILING_TEMPLATES), ["c"], "a failing test beside a passing test of the same tag");
      await baseBroken(FAILING_TEMPLATES, HARMLESS_T, ["c"], "a failing test beside a passing test of the same tag");
      const note = { file: "tools/ont-check/test/docs-anchors.test.mjs", append: `\n${slashes(2)} A note.\n` };
      const withFailing = await gatesOf({ command: "a", edit: [FAILING_SELECTED] });
      assert.ok(withFailing.gates.c, `the narrowed report does not refuse a failing test of a selected file: ${JSON.stringify(withFailing.gates)}`);
      asserted("round1", "a failing test beside a passing test of the same tag", "edit", [gateName("c", "a")]);
      const failingBase = await gatesOf({ command: "a", base: [FAILING_SELECTED], edit: [note] });
      assert.ok(failingBase.baseline.c, `a failing test of a selected file without the edit is no broken baseline: ${JSON.stringify(Object.keys(failingBase.baseline))}`);
      asserted("round1", "a failing test beside a passing test of the same tag", "baseline", [gateName("c", "a")]);
      const crashed = await gatesOf({ command: "a", edit: [{ file: "tools/ont-check/code-traces.mjs", append: "\nexport const = ;\n" }] });
      assert.ok(crashed.gates.c?.blocks.some((b) => b.head.includes(" RUN_FAILED ")), JSON.stringify(crashed.gates.c));
      asserted("round1", "a crash of a module a selected file names", "edit", [gateName("c", "a")]);
      const sel = [{ t: "tools/ont-check/test/docs-anchors.test.mjs", code: 0, tags: ["check.doc-section.task-release-anchored"], failed: null }];
      const outside = "ERROR · TEST_UNPROVEN · what a test must prove and no test of the report ran and passed (1):\n  check.thing.elsewhere: no test with its tag ran and passed\nDRIFT: 1\n";
      assert.deepEqual(narrowedVerdict({ code: 1, out: outside }, sel), []);
      assert.ok(narrowedVerdict({ code: 2, out: outside }, sel).length, "a narrowed run that ends with 2 is no healthy run");
      const untested = (id) => `ERROR · automatic checks of implemented concepts without a test (1):\n  ${id}\nCHECK check.check.untested\n`;
      assert.deepEqual(narrowedVerdict({ code: 1, out: `${outside}${untested("check.thing.elsewhere")}` }, sel), [], "an automatic check without a test outside the selected files is the narrowing");
      assert.ok(narrowedVerdict({ code: 1, out: untested("check.doc-section.task-release-anchored") }, sel).length, "an automatic check a selected file tests, without a test, is refused");
      assert.ok(narrowedVerdict({ code: 2, out: "" }, sel).length, "a narrowed run that ends with 2 with no diagnostic is refused");
      assert.ok(narrowedVerdict({ code: 1, out: `${outside}ERROR · duplicate checks in the catalogue (1):\n  check.x\n` }, sel).length, "a diagnostic beside TEST_UNPROVEN of a check outside makes the narrowed run no healthy one");
      assert.ok(narrowedVerdict({ code: 0, out: "ONT_OK\n" }, [{ ...sel[0], code: 1 }]).length, "a selected file whose run failed with a tagged failing test is refused");
      asserted("round1", "runs given as text", "given", ["narrowedVerdict"], "judged");
    }),
  );
  // Every declared gate on both edits (D-216): a fixture whose gate under also refuses its usual-path edit is refused
  // by the run of its usual path; and a run without the edit whose selected file of the approach's own suite
  // fails with a tagged test is a broken baseline.
  runs.push(
    t.test("a fixture whose gate under also refuses its usual-path edit is refused, and a baseline whose selected file of the approach's own suite fails with a tagged test is a broken baseline", async () => {
      const redundant = allFixtures.find((f) => f.row.id === "rule.check-not-redundant").fx;
      assert.ok(redundant.also?.b && redundant.also?.c);
      const r = await green({ ...redundant, usual: redundant.edit });
      assert.notEqual(r.code, 0, `a usual path that a gate under also refuses passed: ${r.out?.slice(-1500)}`);
      assert.match(r.out, /refuses the usual-path edit/);
      const failing = { command: "a", base: [{ file: "tools/ont-check/test/docs-anchors.test.mjs", replace: "assert.ok(ids.length >= 40,", with: "assert.ok(ids.length >= 4000," }], edit: [{ file: "tools/ont-check/test/docs-anchors.test.mjs", append: "\n// A note.\n" }] };
      const { gates, baseline } = await gatesOf(failing);
      assert.match(gateProblems(failing, gates, "", baseline).join("\n"), /a broken baseline: ont-check --report refuses the copy without the edit .*docs-anchors\.test\.mjs/);
    }),
  );
  // Under also as for the command (D-216), and a path no trace takes.
  runs.push(
    t.test("a fixture whose full check under also is named by the label of the error, not an automatic check, is refused, and so is one whose trigger names a path no trace takes while a trace fails on its edit", () => {
      const gates = { a: { codes: ["VERDICT_MISSING"], ids: ["check.formal-form.writes-reviewed"], blocks: [] }, b: { codes: [], blocks: [{ head: "ERROR · traces that do not hold on the oracle (1):", items: ["  check.member.borrow-limit: out of type"], checks: ["check.trace.fails"] }] } };
      const fx = { command: "a", diagnostic: "check.formal-form.writes-reviewed", also: { b: ["traces that do not hold on the oracle", "check.member.borrow-limit"] } };
      assert.match(gateProblems(fx, gates).join("\n"), /not an automatic check of the approach's catalogue/);
      const named = { ...fx, also: { b: ["check.trace.fails", "check.member.borrow-limit"] } };
      assert.deepEqual(gateProblems(named, gates, "another quote"), []);
      assert.match(gateProblems(named, gates, "A form writes out of type on a path that no trace takes").join("\n"), /a trace reaches the edit of a fixture whose trigger names a path no trace takes/);
    }),
  );
  runs.push(
    t.test("a fixture whose run of its edit and run of its usual path differ in anything but the edit is refused", () => {
      const fx = { command: "b", config: "example/ont.config.json", args: ["--base", "main"] };
      assert.deepEqual(commandOf(fx).flags, ["--run", "--base", "main"]);
      const one = { command: "b", config: "example/ont.config.json", flags: ["--run", "--base", "main"], base: [] };
      assert.doesNotThrow(() => sameRun(one, { ...one }));
      assert.throws(() => sameRun(one, { ...one, flags: ["--base", "main"] }), /differ in more than the edit/);
      assert.throws(() => sameRun(one, { ...one, flags: ["--run"] }), /differ in more than the edit/);
      assert.throws(() => sameRun(one, { ...one, base: [{ file: "x", append: "y" }] }), /differ in more than the edit/);
    }),
  );
  // The test of the class "Audit fixtures miss required edits" (D-273), part b: cells through the real path of the
  // executors the fixtures of the table reach in no role, the report gate of the templates and the narrowed report as
  // the fixture's command and under also, each on the run without the edit, with it and on the usual path.
  const UNTAG = { file: "tools/ont-check/test/docs-anchors.test.mjs", replace: 'test("[check.doc-section.task-release-anchored] every concept', with: 'test("every concept' };
  const NOTE = { file: "tools/ont-check/test/docs-anchors.test.mjs", append: `\n${"/".repeat(2)} A note.\n` };
  const TEMPLATES_RUN = ["RUN_FAILED", "close.test.mjs"];
  const NARROWED_UNPROVEN = ["TEST_UNPROVEN", "check.doc-section.task-release-anchored"];
  const CELLS = [
    { executor: "c:templates", role: "main", fx: { command: "c", diagnostic: TEMPLATES_RUN, edit: [FAILING_TEMPLATES], usual: [HARMLESS_T] } },
    { executor: "c:templates", role: "also", fx: { command: "b", config: "templates/ont.config.json", diagnostic: ["check.check.duplicate", "x"], also: { c: TEMPLATES_RUN }, edit: [FAILING_TEMPLATES], usual: [HARMLESS_T] } },
    { executor: "narrowed", role: "main", fx: { command: "c", diagnostic: NARROWED_UNPROVEN, edit: [UNTAG], usual: [NOTE] } },
    { executor: "narrowed", role: "also", fx: { command: "a", diagnostic: "check.x", also: { c: NARROWED_UNPROVEN }, edit: [UNTAG], usual: [NOTE] } },
  ];
  for (const cell of CELLS)
    runs.push(
      t.test(`the class "Audit fixtures miss required edits", through the real path: ${cell.executor} as ${cell.role === "main" ? "the fixture's command" : "a gate under also"}, refused with its declared diagnostic on the edit, passing the usual path, no broken baseline`, async () => {
        const { fx } = cell;
        const { gates, baseline } = await gatesOf(fx);
        assert.equal(declaredProblem("c", fx.command === "c" ? fx.diagnostic : fx.also.c, gates.c), null, JSON.stringify(gates.c));
        assert.equal(baseline.c, undefined, JSON.stringify(baseline.c));
        if (cell.role === "main") {
          await held(fx);
          const r = await green(fx);
          assert.equal(r.code, 0, r.out);
        } else {
          const usual = await gatesOf({ ...fx, edit: fx.usual }, fx.edit.map((e) => e.file), ["c"], "usual");
          assert.equal(usual.gates.c, undefined, JSON.stringify(usual.gates.c));
        }
      }),
    );
  runs.push(t.test("a fixture that names no command of a to d is refused", () => assert.rejects(held({ command: "e", edit: [dup], diagnostic: "duplicate checks in the catalogue", usual: [dup] }), /no command of a to d/)));
  runs.push(t.test("a fixture whose diagnostic is not in the output of its command is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["check.check.wrong-section", "check.hold.cancel"], usual: [dup] }), /does not fail with check\.check\.wrong-section/)));
  runs.push(t.test("a fixture of b whose diagnostic is the label of the error, not the ID of the check that holds it, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["duplicate checks in the catalogue", "check.hold.cancel"], usual: [dup] }), /not an automatic check of the approach's catalogue/)));
  runs.push(t.test("a fixture of b whose diagnostic is a text alone, with no ID or item under its error, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: "check.check.duplicate", usual: [dup] }), /is not the label of an error and the ID or the item under it/)));
  runs.push(t.test("a fixture of b whose ID is not under its error, though it is elsewhere in the output, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["check.check.duplicate", "check.screens.refusal-understandable"], usual: [dup] }), /check\.check\.duplicate does not name check\.screens\.refusal-understandable/)));
  runs.push(t.test("a fixture of a whose check the list of --review does not hold is refused", () => assert.rejects(held({ command: "a", edit: [{ file: "AGENTS.md", append: "\n" }], diagnostic: "check.ticket.no-behavior", usual: [] }), /is not in the list of --review/)));
  await Promise.all(runs);
  // Part b of the test of the class (D-273): every executor of the table was judged by the one evaluator through its real
  // path in each role of a command, the fixture's command and a gate under also, on the run without the edit, with it
  // and on the usual path; the guard runs on a work, never without it.
  await t.test('the class "Audit fixtures miss required edits", through the real path: each executor in each role of a command on each run is judged by the one evaluator', () => {
    const seen = new Set(judge.calls.map((c) => `${c.executor} · ${c.role} · ${c.run}`));
    const missing = EXECUTORS.flatMap((x) => ["main", "also"].flatMap((role) => ["baseline", "edit", "usual"].filter((run) => !(x === "guard" && run === "baseline")).map((run) => `${x} · ${role} · ${run}`))).filter((k) => !seen.has(k));
    assert.deepEqual(missing, []);
  });
  // A probe that replaces the evaluator (D-273): with one that refuses every run, every executor refuses through its real
  // path, on runs the sweep already holds, so no gate runs again; with the evaluator back, they pass as before.
  await t.test('the class "Audit fixtures miss required edits", a probe: an evaluator that refuses every run makes every executor refuse', async () => {
    const PROBE = { head: "ERROR · PROBE · the evaluator of the probe refuses", items: ["  the probe"], checks: ["check.probe"] };
    const probing = (keepList) => ({ ...EVALUATOR, executorVerdict: (x, input) => (keepList && x === "list" ? EVALUATOR.executorVerdict(x, input) : { list: null, codes: ["PROBE"], ids: [], blocks: [PROBE] }) });
    const byCommand = (c) => fixtures.find((f) => f.fx.command === c && !f.fx.base?.length).fx;
    try {
      judge.use = probing(false);
      judge.calls.length = 0;
      for (const cell of CELLS) await gatesOf(cell.fx);
      await gatesOf(byCommand("c"));
      await gatesOf(fixtures.find((f) => f.fx.command === "b" && (f.fx.config ?? "ont.config.json") === "ont.config.json").fx);
      for (const c of ["b", "c", "d"]) {
        await assert.rejects(held(byCommand(c)), undefined, `the fixture's command ${c} is held by an evaluator that refuses every run`);
        assert.notEqual((await green(byCommand(c))).code, 0, `the usual path of the fixture's command ${c} passes an evaluator that refuses every run`);
      }
      judge.use = probing(true);
      await assert.rejects(held(byCommand("a")), /VERDICT_MISSING/);
      assert.notEqual((await green(byCommand("a"))).code, 0);
      const reached = new Set(judge.calls.map((c) => c.executor));
      assert.deepEqual(EXECUTORS.filter((x) => !reached.has(x)), []);
    } finally {
      judge.use = EVALUATOR;
    }
    for (const c of ["a", "b", "c", "d"]) {
      await held(byCommand(c));
      assert.equal((await green(byCommand(c))).code, 0);
    }
  });
  // The texts of the carried regression, denied by default (carriedTextProblems), and probes that each break them.
  await t.test("the texts of the carried regression of the evaluator are its titles, the sentences of the runs it recorded, the part of its row of the catalogue with a fixed frame, and comments of a closed list alone", () => {
    const source = readFileSync(fileURLToPath(import.meta.url), "utf8");
    const row = readFileSync(join(TOP, "checks.md"), "utf8").split("\n").find((l) => l.startsWith("| `check.agent-rules.audit-rows-held` |"));
    const texts = { adapterTitle: ADAPTER_TITLE, round1Title: ROUND1_TITLE, row, source, records: carried };
    assert.deepEqual(carriedTextProblems(texts), []);
    const claim = "The narrowed report also refuses the usual-path edit for the same-tag collision.";
    const at = (text, marker, add) => {
      assert.ok(text.includes(marker), marker);
      return text.replace(marker, add(marker));
    };
    const probes = {
      "the claim added before the part of the row on the regression": { row: at(row, CARRIED_FRAME, (m) => `${claim} ${m}`) },
      "the claim added inside the part of the row on the regression": { row: at(row, CARRIED_FRAME, (m) => `${m}${claim} `) },
      "the claim added at the end of the row": { row: row.replace(/ \| auto \|\s*$/, ` ${claim} | auto |`) },
      "a claim comment inside the body of the first carried test": { source: at(source, "t.test(ADAPTER_TITLE, async () => {\n", (m) => `${m}      // ${claim}\n`) },
      "a claim comment inside the body of the second carried test": { source: at(source, "t.test(ROUND1_TITLE, async () => {\n", (m) => `${m}      // ${claim}\n`) },
      "a claim comment above the first carried test": { source: at(source, "  const ADAPTER_TITLE = ", (m) => `  // ${claim}\n${m}`) },
      "a claim comment above the second carried test": { source: at(source, "  const ROUND1_TITLE = ", (m) => `  // ${claim}\n${m}`) },
      "a claim comment after code in a carried test": { source: at(source, "t.test(ROUND1_TITLE, async () => {", (m) => `${m} // ${claim}`) },
      "a claim comment after code with no space before it, in the first body": { source: at(source, "t.test(ADAPTER_TITLE, async () => {", (m) => `${m}//${claim}`) },
      "a claim comment after code with a space on one side alone, in the second body": { source: at(source, "t.test(ROUND1_TITLE, async () => {", (m) => `${m} //${claim}`) },
      "a block comment above the first carried test": { source: at(source, "  const ADAPTER_TITLE = ", (m) => `  /* ${claim} */\n${m}`) },
      "a line comment and a blank line above the header of the first carried test": { source: at(source, `  ${[...CARRIED_COMMENTS][0]}\n`, (m) => `  // ${claim}\n\n${m}`) },
      "a line comment and a blank line inside the header of the first carried test": { source: at(source, `  ${[...CARRIED_COMMENTS][1]}\n`, (m) => `${m}  // ${claim}\n\n`) },
    };
    for (const [name, probe] of Object.entries(probes)) {
      assert.notEqual(name.includes("row") ? probe.row : probe.source, name.includes("row") ? row : source, name);
      assert.ok(carriedTextProblems({ ...texts, ...probe }).length, `${name} passes`);
    }
  });
  t.diagnostic(`the fixtures ran in ${Math.round((Date.now() - started) / 1000)} s`);
  // The bound of npm test (the statement of task enforcement-tests-evidence-rest): each gate of the sweep runs once on
  // each content, its run without the edit, its edit and its usual path; a run that repeats one is refused.
  await t.test("each gate of the sweep runs once on each content: no run of a gate repeats one on the same base and steps", () => assert.deepEqual(repeatedRuns(), []));
});

// What the tests of the rest of the tool's suite import from this file (D-231).
export { AUDIT, codes, commitIn, copyOfRoot, empty0, fileWith, fixtures, green, held, judgedRecordOf, load, narrowedFiles, NO_EDIT_WAIT, once, ontCheck, others, reportScript, rowProblems, run, running, SCRIPTS, slot, strings, ticketIds, toolIn, waiting, worktrees };
