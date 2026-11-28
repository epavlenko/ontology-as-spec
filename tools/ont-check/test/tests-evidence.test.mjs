// The gates of task enforcement-tests-evidence (D-195): tests by the report of their run, the baseline of
// survivors of the mutations, the end-to-end suite of the templates, the records of judged runs, the checks
// of run due before a release, and a row of the catalogue that cannot be read. Each attack of items 2 and 4
// to 7 of its statement is a test here, on copies of the example and of the templates, and so is each usual
// path.
// ont: ent.test-report, inv.report-proves, inv.report-file-ran, inv.report-classes-kept, inv.report-given, concept.mutation-baseline, inv.no-new-survivor, action.record-judged-runs, inv.judged-runs-recorded, derived.run-due, inv.check-row-readable
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const PKG = JSON.parse(readFileSync(join(TOP, "package.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["NODE_TEST_CONTEXT", "JUDGE", "JUDGE_VERDICTS", "JUDGE_SCREENS", "JUDGE_RECORDS", "BASE"]) delete GIT_ENV[k];

// A record of a judged run, which names a commit of this repository's history (D-195, D-196).
const judgedRecordOf = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name = "ont-evidence-") => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};

// A repository with the tool and a copy of the example, or of the templates at its root, its first commit
// on main.
function copy(kind) {
  const dir = temp(`ont-evidence-${kind}-`);
  // The repository's own records of judged runs stay out of the copy: each test makes the runs it reads.
  if (kind === "example") cpSync(join(TOP, "example"), join(dir, "example"), { recursive: true, filter: (src) => !judgedRecordOf(src) });
  else cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const cfgPath = kind === "example" ? "example/ont.config.json" : "ont.config.json";
  // The example's records of releases name commits of this repository's history, which a copy has not.
  if (kind === "example") {
    const c = JSON.parse(readFileSync(join(dir, cfgPath), "utf8"));
    delete c.releases;
    writeFileSync(join(dir, cfgPath), `${JSON.stringify(c, null, 2)}\n`);
  }
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const read = (p) => readFileSync(join(dir, p), "utf8");
  const edit = (p, from, to) => {
    const t = read(p);
    assert.ok(t.includes(from), `${p}: ${from}`);
    put(p, t.replace(from, to));
  };
  const config = (fn) => {
    const c = JSON.parse(read(cfgPath));
    fn(c);
    put(cfgPath, `${JSON.stringify(c, null, 2)}\n`);
  };
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg = "step") => {
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", msg);
    return git("rev-parse", "HEAD");
  };
  // ont-check on the copy, with the codes it printed.
  const check = (args = [], env = {}) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/ont-check.mjs"), "--config", join(dir, cfgPath), ...args], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  // A run of the example's suites but the judged, and of its system tests, with the JUnit report of node
  // --test, as test:ci writes it; more files and node's options may be given. With noFile, the report as
  // Node.js 22 writes it, the version CI runs: no file and no classname of a test.
  const report = ({ files = [], options = [], noFile = false } = {}) => {
    const out = join(temp("ont-report-"), "test-report.xml");
    const globs = kind === "example" ? ["example/app/*.test.mjs", "example/e2e/*.test.mjs", "example/traces/*.test.mjs", ...files] : ["e2e/*.test.mjs", ...files];
    const r = spawnSync("sh", ["-c", `node --test --test-reporter=junit --test-reporter-destination=${out} ${options.join(" ")} ${globs.map((g) => `'${g}'`).join(" ")}`], { cwd: dir, encoding: "utf8", env: GIT_ENV });
    assert.ok(readFileSync(out, "utf8").includes("<testsuites"), `${r.stdout}${r.stderr}`);
    if (noFile) writeFileSync(out, asNode22(readFileSync(out, "utf8")));
    return out;
  };
  git("init", "-q", "-b", "main");
  commit("base");
  return { dir, put, read, edit, config, git, commit, check, report };
}
// A JUnit report as Node.js 22 writes it (D-196): its test cases give no file and the classname test.
const asNode22 = (xml) => xml.replace(/(<testcase\b[^\n]*?) file="[^"]*"/g, "$1").replace(/(<testcase\b[^\n]*?) classname="[^"]*"/g, '$1 classname="test"');
const codes = (out) => ["TEST_UNPROVEN", "SUITE_EMPTY", "SUITE_MISSING", "REPORT_MISSING", "MUTANT_SURVIVED"].filter((c) => new RegExp(`\\b${c}\\b`).test(out));
// The lines of one report of the check: its label line and the items under it.
const block = (out, label) => {
  const lines = out.split("\n");
  const at = lines.findIndex((l) => l.includes(label));
  if (at < 0) return "";
  const end = lines.findIndex((l, i) => i > at && !l.startsWith("  "));
  return lines.slice(at, end < 0 ? undefined : end).join("\n");
};

const RENEW = 'test("[check.loan.renew-twice] renewal adds 14 days, at most twice", () => {';

// Each on the report as node writes it here, and as Node.js 22, the version CI runs, writes it, with no file
// of a test (D-196).
for (const noFile of [false, true])
test(`[check.test-report.unproven] the example's report${noFile ? ", with no file of a test as Node.js 22 writes it," : ""} proves its checks; a tag in a comment, on a skipped test, in a file outside the suites or on a failed test, and a skipped trace on the code, are TEST_UNPROVEN`, () => {
  const p = copy("example");
  const base = p.report;
  p.report = (o = {}) => base({ ...o, noFile });
  // The usual path: the report of the example's run, every test passed.
  const ok = p.check(["--report", p.report()]);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /^REPORT \d+ tests · \d+ passed · 0 failed · 0 skipped or todo$/m);
  assert.deepEqual(codes(ok.out), []);
  const unproven = (out) => block(out, "TEST_UNPROVEN");
  // The tag only in a comment: the check by tags passes, the report does not.
  p.edit("example/app/library.test.mjs", RENEW, `// [check.loan.renew-twice]\ntest("renewal adds 14 days, at most twice", () => {`);
  const plain = p.check();
  assert.doesNotMatch(plain.out, /check\.loan\.renew-twice/);
  let r = p.check(["--report", p.report()]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r.out), /check\.loan\.renew-twice: no test with its tag ran and passed/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  // The tag on a skipped test.
  p.edit("example/app/library.test.mjs", RENEW, RENEW.replace(", () => {", ", { skip: true }, () => {"));
  r = p.check(["--report", p.report()]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r.out), /check\.loan\.renew-twice: no test with its tag ran and passed/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  // The test in a file outside every suite, run beside them.
  const lib = p.read("example/app/library.test.mjs");
  const start = lib.indexOf(RENEW);
  const end = lib.indexOf("\n});\n", start) + 5;
  p.put("example/app/library.test.mjs", lib.slice(0, start) + lib.slice(end));
  p.put("example/outside.test.mjs", `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { checkout, emptyState, renew } from "./app/library.mjs";\n${lib.slice(start, end)}`);
  r = p.check(["--report", p.report({ files: ["example/outside.test.mjs"] })]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r.out), /check\.loan\.renew-twice: no test with its tag ran and passed/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  rmSync(join(p.dir, "example/outside.test.mjs"));
  // The test with the tag fails.
  p.edit("example/app/library.test.mjs", RENEW, `${RENEW}\n  throw new Error("broken on purpose");`);
  r = p.check(["--report", p.report()]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r.out), /check\.loan\.renew-twice: no test with its tag ran and passed/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  // The trace of a check on the code skipped, by node's own option: a passing trace counts, a skipped one not.
  r = p.check(["--report", p.report({ options: ["--test-skip-pattern='\\[check\\.item\\.one-open-loan\\] its trace on the code'"] })]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r.out), /check\.item\.one-open-loan: no test of systemTests that runs its trace on the code ran and passed/);
  assert.doesNotMatch(unproven(r.out), /check\.loan\.renew-twice/);
});

for (const noFile of [false, true])
test(`[check.test-report.file-empty] a file of a covered suite with no test in the report${noFile ? ", with no file of a test as Node.js 22 writes it," : ""} is SUITE_EMPTY; the judged suite, left out by name, is neither read nor empty`, () => {
  const p = copy("example");
  p.put("example/app/nothing.test.mjs", "// A file of the unit suite that holds no test.\n");
  const r = p.check(["--report", p.report({ noFile })]);
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "SUITE_EMPTY"), /app\/nothing\.test\.mjs \(unit suite\)/);
  assert.doesNotMatch(r.out, /judged suite|judged\/library\.judged\.mjs/);
  assert.deepEqual(codes(r.out), ["SUITE_EMPTY"]);
});

test("[check.test-report.suite-missing] the end-to-end suite taken out of the example's configuration, no other covered suite covering action and view, is SUITE_MISSING against the base", () => {
  const p = copy("example");
  const base = p.git("rev-parse", "HEAD");
  p.config((c) => {
    c.testSuites = c.testSuites.filter((s) => s.name !== "end-to-end");
  });
  const r = p.check(["--report", p.report(), "--base", base]);
  assert.equal(r.code, 1, r.out);
  const missing = block(r.out, "SUITE_MISSING");
  assert.match(missing, /action, covered at the base by the end-to-end suite/);
  assert.match(missing, /view, covered at the base by the end-to-end suite/);
  // The automatic check tagged only in the end-to-end suite is no longer proven either: codes of this gate only.
  assert.ok(codes(r.out).every((c) => ["SUITE_MISSING", "TEST_UNPROVEN"].includes(c)), r.out);
  // Against a base that has the same suites, nothing is missing.
  const same = p.commit("without the end-to-end suite");
  assert.ok(!codes(p.check(["--report", p.report(), "--base", same]).out).includes("SUITE_MISSING"));
});

// The reader of the report and the names of tests a file gives (D-196): a > left unescaped in a value, the
// &quot; Node.js 22 escapes again, the suites around a test; a literal in a comment names no test, a template
// names those its fixed parts allow.
test("[check.test-report.unproven] the report is read as node --test writes it, a test with the suites around it, and a file gives the names of its literals outside comments", async () => {
  const { readTestReport, testNames } = await import("../lib.mjs");
  const xml = '<?xml version="1.0" encoding="utf-8"?>\n<testsuites>\n\t<testcase name="a > b &amp;quot;q&amp;quot;" time="0.1" classname="test"/>\n\t<testsuite name="a suite" tests="2">\n\t\t<testcase name="inner" time="0.1" classname="test"/>\n\t\t<testcase name="sk" time="0.1" classname="test">\n\t\t\t<skipped type="skipped" message="true"/>\n\t\t</testcase>\n\t</testsuite>\n</testsuites>\n';
  assert.deepEqual(readTestReport(xml), [
    { name: 'a > b "q"', suites: [], file: "", state: "pass" },
    { name: "inner", suites: ["a suite"], file: "", state: "pass" },
    { name: "sk", suites: ["a suite"], file: "", state: "skip" },
  ]);
  const names = testNames('// test("named in a comment")\n/* "named in a comment too" */\ntest("a name", () => {});\nconst re = /"/;\ntest(`a name of ${x} and ${y}`, () => {});\n');
  assert.equal(names("named in a comment"), null);
  assert.equal(names("named in a comment too"), null);
  assert.equal(names("a name"), "a name");
  assert.equal(names("a name of one and two"), "a name of  and ");
  assert.equal(names("a name of one"), null);
  assert.ok(!names.literals.some((l) => l.includes("named in a comment")));
});

// The tests the records of fixes of the pull request name (D-196): each is proven only by its own test, run
// and passed in the report, in a file of a covered suite or of systemTests; a record the base holds is not read.
test("[check.test-report.unproven] the test a record of fixes names counts only by the report: outside every suite, skipped or absent it is TEST_UNPROVEN, in a covered suite and passing it is proven", () => {
  const p = copy("example");
  p.config((c) => (c.taskRecords = { dir: "records" }));
  const before = p.commit("the records of tasks");
  const fixes = (file, name) =>
    p.put("example/records/20261101T100000Z-t-fixes.md", ["Record: fixes", "Task: t", "Round: 20261101T090000Z-t-result-1.md", "Time: 2026-11-01T10:00:00Z", "Tests:", `- a gap · ${file} · ${name}`, ""].join("\n"));
  const NAME = "[check.loan.renew-twice] renewal adds 14 days, at most twice";
  const unproven = (r) => block(r.out, "TEST_UNPROVEN");
  for (const noFile of [false, true]) {
    // The usual path: the test of the fix passed in the unit suite.
    fixes("example/app/library.test.mjs", NAME);
    let r = p.check(["--report", p.report({ noFile }), "--base", before]);
    assert.equal(r.code, 0, r.out);
    // Its file outside every suite, run beside them.
    p.put("example/fix.test.mjs", `import { test } from "node:test";\ntest("the fix holds", () => {});\n`);
    fixes("example/fix.test.mjs", "the fix holds");
    r = p.check(["--report", p.report({ files: ["example/fix.test.mjs"], noFile }), "--base", before]);
    assert.equal(r.code, 1, r.out);
    assert.match(unproven(r), /example\/fix\.test\.mjs · the fix holds: the test of a fix of 20261101T100000Z-t-fixes\.md, in a file of no suite the report covers, nor of systemTests/);
    rmSync(join(p.dir, "example/fix.test.mjs"));
    // A name no test of its file has.
    fixes("example/app/library.test.mjs", "a test that is not there");
    r = p.check(["--report", p.report({ noFile }), "--base", before]);
    assert.equal(r.code, 1, r.out);
    assert.match(unproven(r), /example\/app\/library\.test\.mjs · a test that is not there: the test of a fix of .*, which did not run and pass in the report/);
    // Skipped.
    fixes("example/app/library.test.mjs", NAME);
    p.edit("example/app/library.test.mjs", RENEW, RENEW.replace(", () => {", ", { skip: true }, () => {"));
    r = p.check(["--report", p.report({ noFile }), "--base", before]);
    assert.equal(r.code, 1, r.out);
    assert.match(unproven(r), /renewal adds 14 days, at most twice: the test of a fix of .*, which did not run and pass in the report/);
    p.git("checkout", "--", "example/app/library.test.mjs");
  }
  // A record of fixes the base holds is not the pull request's: not read.
  fixes("example/app/library.test.mjs", "a test that is not there");
  const held = p.commit("a record of fixes on the base");
  assert.doesNotMatch(p.check(["--report", p.report(), "--base", held]).out, /a test that is not there/);
});

// The steps of a workflow, as GitHub Actions runs them (D-196): a step with no if runs only after every step
// before it passed, one with if: ${{ !cancelled() }} whatever they ended with; each run is a bash -e script,
// with the base of the pull request for BASE. Steps that use an action are not run here.
function runWorkflow(yml, { cwd, env = {}, base }) {
  const steps = yml.slice(yml.indexOf("\n    steps:\n") + 12).split(/\n(?= {6}- )/);
  let failed = false;
  const outcomes = [];
  let out = "";
  for (const b of steps) {
    const run = b.match(/^ {8}run: (.*)$/m)?.[1];
    if (/^ {6}- uses:/m.test(b) || !run) continue;
    const name = b.match(/- name: (.*)/)[1];
    const cond = b.match(/^ {8}if: (.*)$/m)?.[1] ?? null;
    assert.ok(cond === null || cond === "${{ !cancelled() }}", `a condition the runner of the test does not read: ${cond}`);
    if (cond === null && failed) {
      outcomes.push(`${name}: skipped`);
      continue;
    }
    const stepEnv = Object.fromEntries([...(b.match(/^ {8}env:\n((?: {10}.*\n?)*)/m)?.[1] ?? "").matchAll(/^ {10}([A-Z_]+): (.*)$/gm)].map((m) => [m[1], m[2] === "${{ github.event.pull_request.base.sha }}" ? base : m[2]]));
    const r = spawnSync("bash", ["-e", "-c", run], { cwd, encoding: "utf8", env: { ...GIT_ENV, ...env, ...stepEnv }, maxBuffer: 1 << 26 });
    out += `${r.stdout}${r.stderr}`;
    outcomes.push(`${name}: ${r.status === 0 ? "success" : "failure"}`);
    if (r.status !== 0) failed = true;
  }
  return { failed, outcomes, out };
}

test("[check.test-report.unproven] the templates' workflow, its drift check failing on an implemented action whose test lost its tag, still runs the tests and gives TEST_UNPROVEN from their report, not REPORT_MISSING", () => {
  const TEMPLATE = readFileSync(join(TOP, "templates/.github/workflows/ont-check.yml"), "utf8");
  const p = copy("templates");
  implemented(p);
  p.put("e2e/close.test.mjs", CLOSE_TEST().replace("[check.thing.close] ", ""));
  const base = p.commit("an action implemented, its test without its tag");
  const env = { ONT_TOOL: "tools/ont-check", ONT_CONFIG: "ont.config.json", ONT_PIN: "", ONT_TEST: "node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination=test-report.xml e2e/*.test.mjs", ONT_REPORT: "test-report.xml" };
  const r = runWorkflow(TEMPLATE, { cwd: p.dir, env, base });
  assert.ok(r.failed, r.out);
  assert.deepEqual(r.outcomes, ["The copy of the tool matches its pin: success", "Drift check of the project: failure", "Accepted decisions are not edited: success", "The project's tests: success", "The tests by the report of their run: failure"]);
  assert.match(block(r.out, "TEST_UNPROVEN"), /check\.thing\.close: no test with its tag ran and passed/);
  assert.ok(!codes(r.out).includes("REPORT_MISSING"), r.out);
  // The usual path: the tag back, every step passes.
  p.put("e2e/close.test.mjs", CLOSE_TEST());
  const ok = runWorkflow(TEMPLATE, { cwd: p.dir, env, base: p.commit("its tag") });
  assert.ok(!ok.failed, ok.out);
});

test("[check.test-report.unproven] the approach's workflow, its drift check and the approach's report failing and a tagged test of the example failing, still gives the example's TEST_UNPROVEN and its mutations", () => {
  const FULL = readFileSync(join(TOP, ".github/workflows/ont-check.yml"), "utf8");
  // A copy of this repository but its records, its own suite of one test, so that the approach's checks lack
  // their tests: the drift check and the report of the approach fail.
  const dir = temp("ont-evidence-root-");
  const files = spawnSync("git", ["-C", TOP, "ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 26 }).stdout.split("\n").filter((f) => f && !f.startsWith("reviews/") && !f.startsWith("tools/ont-check/test/"));
  for (const f of files) {
    if (!existsSync(join(TOP, f)) || judgedRecordOf(join(TOP, f))) continue;
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(TOP, f), join(dir, f));
  }
  for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs"]) {
    mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, d, ".keep"), "");
  }
  mkdirSync(join(dir, "tools/ont-check/test"), { recursive: true });
  writeFileSync(join(dir, "tools/ont-check/test/one.test.mjs"), 'import { test } from "node:test";\ntest("one test of the tool", () => {});\n');
  const ex = JSON.parse(readFileSync(join(dir, "example/ont.config.json"), "utf8"));
  delete ex.releases;
  writeFileSync(join(dir, "example/ont.config.json"), `${JSON.stringify(ex, null, 2)}\n`);
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  const base = git("rev-parse", "HEAD");
  const lib = readFileSync(join(dir, "example/app/library.test.mjs"), "utf8");
  writeFileSync(join(dir, "example/app/library.test.mjs"), lib.replace(RENEW, `${RENEW}\n  throw new Error("broken on purpose");`));
  const r = runWorkflow(FULL, { cwd: dir, base });
  assert.ok(r.failed, r.out);
  assert.deepEqual(r.outcomes, ["Drift check on the approach, the example and the templates: failure", "Accepted decisions are not edited: success", "Tests of every suite but the judged: failure", "The tests by the report of their run, and the survivors of the mutations, against the base: failure"]);
  // Both reports are read: the approach's, and the example's after it, with its mutations.
  const reports = r.out.split("\n").filter((l) => /^REPORT \d+ tests/.test(l));
  assert.equal(reports.length, 2, r.out);
  assert.match(r.out, /check\.loan\.renew-twice: no test with its tag ran and passed/);
  assert.match(r.out, /^MUTATE \d+ changes of the forms/m);
});

test("[check.test-report.in-force] before the base sets testReport, what the report would refuse is information, without the codes", () => {
  const p = copy("example");
  p.config((c) => {
    delete c.testReport;
  });
  const base = p.commit("a base without the report");
  p.git("checkout", "-q", "--", ".");
  p.config((c) => {
    c.testReport = { exclude: ["judged"] };
  });
  const empty = join(temp("ont-report-"), "test-report.xml");
  writeFileSync(empty, '<?xml version="1.0" encoding="utf-8"?>\n<testsuites>\n</testsuites>\n');
  const r = p.check(["--report", empty, "--base", base]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^info · not yet in force, the configuration at the base sets no testReport: what a test must prove/m);
  assert.deepEqual(codes(r.out), []);
  // Once the base sets it, the same report is refused.
  const now = p.commit("the report");
  assert.deepEqual(codes(p.check(["--report", empty, "--base", now]).out), ["TEST_UNPROVEN", "SUITE_EMPTY"]);
});

// The templates with action.close and the state of a thing implemented, and a test of its check, so that
// the end-to-end suite has something to prove.
function implemented(p) {
  p.edit("ontology.md", "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n", "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n| `action.close`, `field.thing.state` | `src/thing.mjs` | |\n");
  p.put("src/thing.mjs", "// ont: action.close, field.thing.state\nexport const close = (thing) => ({ ...thing, state: \"closed\" });\n");
}
const CLOSE_TEST = (opts = "") => `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { close } from "../src/thing.mjs";\ntest("[check.thing.close] its owner closes an open thing"${opts}, () => assert.equal(close({ state: "open" }).state, "closed"));\n`;

test("[check.test-report.missing] the templates' step of the report passes while nothing is implemented, and once an action is, fails without a report, with no file, with a skipped test or an empty file, and passes on a passing test", () => {
  const TEMPLATE = readFileSync(join(TOP, "templates/.github/workflows/ont-check.yml"), "utf8");
  const at = TEMPLATE.indexOf("- name: The tests by the report of their run");
  const step = TEMPLATE.slice(at).match(/^\s+run: (.*)$/m)[1];
  const p = copy("templates");
  const run = (ONT_REPORT) => {
    const r = spawnSync("sh", ["-c", step], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ONT_TOOL: "tools/ont-check", ONT_CONFIG: "ont.config.json", ONT_REPORT, BASE: p.git("rev-parse", "HEAD") } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  // Nothing implemented: no report is needed, whatever is given.
  p.put("e2e/close.test.mjs", CLOSE_TEST().replace("[check.thing.close] ", ""));
  const passing = p.report();
  rmSync(join(p.dir, "e2e"), { recursive: true });
  for (const given of ["", join(p.dir, "missing.xml"), passing]) {
    const r = run(given);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /^REPORT nothing implemented needs a test: no report is needed$/m);
  }
  // The full check of the templates passes with the end-to-end suite and no file of it.
  assert.equal(p.check().code, 0);
  implemented(p);
  p.put("e2e/close.test.mjs", CLOSE_TEST());
  p.commit("an action implemented");
  // No report given, and a report that is not there.
  let r = run("");
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "REPORT_MISSING"), /no report is given/);
  r = run(join(p.dir, "missing.xml"));
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "REPORT_MISSING"), /missing\.xml is not there/);
  // A report where its tagged end-to-end test passed.
  r = run(p.report());
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(codes(r.out), []);
  // The tagged test skipped, and one where the end-to-end file has no test.
  p.put("e2e/close.test.mjs", CLOSE_TEST(", { skip: true }"));
  r = run(p.report());
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "TEST_UNPROVEN"), /check\.thing\.close: no test with its tag ran and passed/);
  p.put("e2e/close.test.mjs", CLOSE_TEST());
  p.put("e2e/empty.test.mjs", "// No test here yet.\n");
  r = run(p.report());
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "SUITE_EMPTY"), /e2e\/empty\.test\.mjs \(end-to-end suite\)/);
});

test("[check.test-suite.empty] a suite with nothing to prove may have no files, and one with an implemented concept of its classes may not", () => {
  const p = copy("templates");
  assert.doesNotMatch(p.check().out, /no end-to-end test files found/);
  implemented(p);
  const r = p.check();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no end-to-end test files found/);
});

test("[check.trace.survivor-beyond-baseline] a survivor outside the baseline read from the base, or from the pull request where the base has none, is MUTANT_SURVIVED; a change of the baseline a trace now fails on is information", () => {
  const p = copy("example");
  const all = JSON.parse(p.read("example/ont.config.json")).mutate.survivors;
  assert.equal(all.length, 23);
  const left = all[3];
  // A base without the list: the pull request's own list, without one survivor, is red.
  p.config((c) => delete c.mutate);
  const none = p.commit("no baseline");
  p.config((c) => (c.mutate = { survivors: all.filter((x) => x !== left) }));
  let r = p.check(["--mutate", "--base", none]);
  assert.equal(r.code, 1, r.out);
  const survived = block(r.out, "MUTANT_SURVIVED");
  assert.equal((survived.match(/^ {2}line /gm) ?? []).length, 1, survived);
  assert.ok(survived.includes(left), survived);
  // The pull request that brings the list with every survivor is green.
  p.config((c) => (c.mutate = { survivors: all }));
  r = p.check(["--mutate", "--base", none]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /changes of the forms that no trace fails on, in the baseline of survivors of the configuration \(23\)/);
  // A base whose list lacks a survivor: the next pull request that adds it to its own list is red.
  p.config((c) => (c.mutate = { survivors: all.filter((x) => x !== left) }));
  const lacking = p.commit("a baseline without one survivor");
  p.config((c) => (c.mutate = { survivors: all }));
  r = p.check(["--mutate", "--base", lacking]);
  assert.equal(r.code, 1, r.out);
  assert.ok(block(r.out, "MUTANT_SURVIVED").includes(left));
  // A change of the baseline that a trace now fails on is information, and nothing fails.
  const killed = "inv.within-limit · refuse when a → refuse when b";
  p.config((c) => (c.mutate = { survivors: [...all, killed] }));
  const more = p.commit("a baseline with a change no form gives");
  r = p.check(["--mutate", "--base", more]);
  assert.equal(r.code, 0, r.out);
  assert.ok(block(r.out, "changes of the baseline of survivors that a trace now fails on").includes(killed));
});

test("[check.check.row-unreadable] a row of the catalogue that opens a backtick before a check's ID and never closes it, and one with no backticks, are named, never skipped", () => {
  const p = copy("templates");
  const tick = "`";
  p.edit("checks.md", "| `check.thing.close-is-clear`", `| ${tick}check.thing.broken | \`action.close\` | an open thing | its owner closes it | it is closed | auto |\n| check.thing.bare | \`action.close\` | an open thing | its owner closes it | it is closed | auto |\n| \`check.thing.close-is-clear\``);
  const r = p.check();
  assert.equal(r.code, 1, r.out);
  const named = block(r.out, "rows of the catalogue that look like a check and give no ID of a check in backticks");
  assert.match(named, /`check\.thing\.broken under/);
  assert.match(named, /check\.thing\.bare under/);
});

// The judged suite of the example run with a judge that passes every check, its verdicts and screens kept
// outside the repository.
function judgedRun(p, keep) {
  const judge = join(temp("ont-judge-"), "judge.mjs");
  writeFileSync(judge, 'process.stdin.resume(); process.stdin.on("end", () => console.log("PASS the output shows it"));\n');
  const env = { JUDGE: `${process.execPath} ${judge}`, JUDGE_VERDICTS: keep.verdicts, JUDGE_SCREENS: keep.screens };
  const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), "--suite", "example/judged"], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  return env;
}
const judgedTool = (p, mode, env) => {
  const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), mode, "--suite", "example/judged", "--config", "example/ont.config.json"], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const SUITE = ["check.member.limit-refusal-explained", "check.screens.loans-shown", "check.screens.loans-renew-held", "check.screens.loans-renew-exhausted", "check.screens.loans-empty"];

test("[check.manual-run.judged-writer] from the report of a passing judged run on the commit, one sealed record Origin: judged for each judged check; refused with no report of the commit, a run that did not end with 0, a check missing, skipped or failed, a changed file, or a view's check whose own test kept no screen", () => {
  const p = copy("example");
  const keep = { verdicts: temp("ont-verdicts-"), screens: temp("ont-screens-") };
  const env = judgedRun(p, keep);
  const head = p.git("rev-parse", "HEAD");
  const reportFile = join(keep.verdicts, "reports", `${head}.json`);
  const original = readFileSync(reportFile, "utf8");
  const rep = JSON.parse(original);
  assert.equal(rep.commit, head);
  assert.deepEqual(rep.changed, []);
  assert.ok(rep.screens.some((n) => n.includes("-view.member.loans-")), rep.screens.join(", "));
  const withReport = (fn) => {
    const r = JSON.parse(original);
    fn(r);
    writeFileSync(reportFile, JSON.stringify(r));
  };
  // A check of the suite missing, skipped or failed in the report, and a view's check whose run kept no screen.
  withReport((r) => (r.tests = r.tests.filter((t) => !t.name.startsWith("[check.screens.loans-empty]"))));
  assert.match(judgedTool(p, "record", env).out, /check\.screens\.loans-empty: no test of it in the report/);
  withReport((r) => r.tests.forEach((t) => t.name.startsWith("[check.member.limit-refusal-explained]") && (t.state = "skip")));
  assert.match(judgedTool(p, "record", env).out, /check\.member\.limit-refusal-explained: skipped or marked todo/);
  withReport((r) => r.tests.forEach((t) => t.name.startsWith("[check.screens.loans-shown]") && (t.state = "fail")));
  assert.match(judgedTool(p, "record", env).out, /check\.screens\.loans-shown: failed in the report/);
  withReport((r) => (r.screens = []));
  assert.match(judgedTool(p, "record", env).out, /check\.screens\.loans-shown: its test kept no screen of view\.member\.loans/);
  // The four checks of the view each with the screen of its own state: one state's screen missing, the
  // others kept, refuses that check alone (D-196).
  assert.deepEqual(rep.judged.filter((j) => j.check.startsWith("check.screens.")).map((j) => [j.check, j.screens.map((n) => n.replace(/^\d{4}-\d\d-\d\d-/, ""))]).sort(), [
    ["check.screens.loans-empty", ["view.member.loans-empty.txt"]],
    ["check.screens.loans-renew-exhausted", ["view.member.loans-renew-exhausted.txt"]],
    ["check.screens.loans-renew-held", ["view.member.loans-renew-held.txt"]],
    ["check.screens.loans-shown", ["view.member.loans-loans.txt"]],
  ]);
  withReport((r) => r.judged.forEach((j) => j.check === "check.screens.loans-renew-held" && (j.screens = [])));
  const oneState = judgedTool(p, "record", env).out;
  assert.match(oneState, /check\.screens\.loans-renew-held: its test kept no screen of view\.member\.loans/);
  assert.doesNotMatch(oneState, /check\.screens\.loans-(shown|empty|renew-exhausted): its test kept no screen/);
  // A run whose suite failed elsewhere, every named test passing: its exit status refuses it.
  withReport((r) => (r.status = 1));
  assert.match(judgedTool(p, "record", env).out, /the run of test:judged ended with 1, not 0/);
  withReport((r) => (r.changed = ["example/app/library.mjs"]));
  assert.match(judgedTool(p, "record", env).out, /differed from the commit outside the records during the run: example\/app\/library\.mjs/);
  writeFileSync(reportFile, original);
  // A file changed outside the records now.
  p.put("example/README.md", `${p.read("example/README.md")}\nchanged\n`);
  assert.match(judgedTool(p, "record", env).out, /differs from the commit outside the records: example\/README\.md/);
  p.git("checkout", "--", "example/README.md");
  // The usual path: one record for each judged check of the suite, sealed, which the example's check reads.
  const ok = judgedTool(p, "record", env);
  assert.equal(ok.code, 0, ok.out);
  const records = readdirSync(join(p.dir, "example/verify/runs"));
  assert.deepEqual(records.map((f) => f.replace(/^\d{8}T\d{6}Z-/, "").replace(/-[a-z0-9]{4}\.md$/, "")).sort(), [...SUITE].sort());
  for (const f of records) {
    const text = readFileSync(join(p.dir, "example/verify/runs", f), "utf8");
    assert.match(text, /^Seal: v1 [0-9a-f]{64}$/m);
    assert.match(text, /^Origin: judged$/m);
    assert.match(text, new RegExp(`^Commit: ${head}$`, "m"));
  }
  assert.doesNotMatch(p.check().out, /verdict records that cannot be read/);
  // A new commit has no report of its own.
  p.commit("the records");
  p.put("example/README.md", `${p.read("example/README.md")}\nlater\n`);
  p.commit("a later change");
  assert.match(judgedTool(p, "record", env).out, /no report of a run of test:judged on/);
});

test("[check.manual-run.judged-records] test:judged-records passes on fresh sealed records of every judged check and fails without the clone, without the record of one check, on records of another commit with a change since, and on a broken seal", () => {
  assert.equal(PKG.scripts["test:judged-records"], "node tools/ont-check/judge.mjs records --suite example/judged --config example/ont.config.json");
  const p = copy("example");
  const keep = { verdicts: temp("ont-verdicts-"), screens: temp("ont-screens-") };
  const env = judgedRun(p, keep);
  assert.equal(judgedTool(p, "record", env).code, 0);
  const work = p.git("rev-parse", "HEAD");
  p.commit("the records of the judged runs");
  // A tree of the work's commit, as done.mjs makes, that holds no record: the clone gives them.
  const tree = join(temp("ont-tree-"), "t");
  p.git("worktree", "add", "-q", "--detach", tree, work);
  const records = (more = {}) => {
    const r = spawnSync(process.execPath, [join(tree, "tools/ont-check/judge.mjs"), "records", "--suite", "example/judged", "--config", "example/ont.config.json"], { cwd: tree, encoding: "utf8", env: { ...GIT_ENV, ...more } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const ok = records({ JUDGE_RECORDS: p.dir });
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /^JUDGED_RECORDS /m);
  assert.match(records().out, /JUDGE_RECORDS is not set/);
  // The record of one check removed.
  const dir = join(p.dir, "example/verify/runs");
  // Every record of the check goes, the repository's own committed ones too, so that none is left to prove it.
  const all = readdirSync(dir).filter((f) => f.includes("check.screens.loans-empty")).sort();
  const one = all.at(-1);
  const text = readFileSync(join(dir, one), "utf8");
  for (const f of all) rmSync(join(dir, f));
  assert.match(records({ JUDGE_RECORDS: p.dir }).out, /check\.screens\.loans-empty: no record of a judged run/);
  // A broken seal.
  writeFileSync(join(dir, one), text.replace("Verdict: pass", "Verdict: pass "));
  assert.match(records({ JUDGE_RECORDS: p.dir }).out, /check\.screens\.loans-empty: .* has no valid seal/);
  writeFileSync(join(dir, one), text);
  // Records of another commit: a later commit changes a file outside the records, and the tree is of it.
  p.put("example/README.md", `${p.read("example/README.md")}\nchanged\n`);
  const later = p.commit("a change outside the records");
  spawnSync("git", ["-C", tree, "checkout", "-q", "--detach", later], { env: GIT_ENV });
  assert.match(records({ JUDGE_RECORDS: p.dir }).out, /is of the commit .*, and files outside the records changed from it/);
});

// A check of run of the templates, with action.close implemented and the directory of verdicts set.
function runDue() {
  const p = copy("templates");
  implemented(p);
  p.put("e2e/close.test.mjs", CLOSE_TEST());
  p.config((c) => (c.verdicts = { dir: "verify/runs" }));
  const base = p.commit("a check of run implemented");
  const tool = (args) => p.check(args);
  // The table of verdicts of the change from the base: every listed check a pass but those given.
  const record = (from, given) => {
    const r = tool(["--review", from, "--json"]);
    const listed = JSON.parse(r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks.map((c) => c.id);
    const rows = listed.map((id) => `| ${id} | ${given[id]?.[0] ?? "pass"} | ${given[id]?.[1] ?? "read the change"} |`);
    const table = join(temp("ont-table-"), "table.md");
    writeFileSync(table, `By: reviewer (other)\n\n${rows.join("\n")}\n`);
    const w = tool(["--review", from, "--record", table]);
    assert.equal(w.code, 0, w.out);
    return listed;
  };
  const due = () => block(tool([]).out, "checks of run due before a release");
  // A change of the definition of the action, with the generated files written again.
  const define = (from, to) => {
    p.edit("ontology.md", from, to);
    for (const g of ["gen-glossary.mjs", "gen-contracts.mjs", "gen-reference.mjs"]) {
      const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check", g), "--config", join(p.dir, "ont.config.json")], { cwd: p.dir, encoding: "utf8", env: GIT_ENV });
      assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    }
  };
  return { p, base, tool, record, due, define };
}
const RUN_CHECK = "check.thing.close-is-clear";

test("[check.manual-run.run-due] a check of run given not-run is due through a merge that keeps its stamp and after a carry, and after a run only in a checkout, and is not after a run main holds or a not-applicable", () => {
  const { p, base, tool, record, due, define } = runDue();
  // A change of the action, so that the review lists its check of run, which is put off.
  define("Close a thing. It cannot be reopened.", "Close a thing; it cannot be reopened.");
  p.commit("the definition of the action");
  const listed = record(base, { [RUN_CHECK]: ["not run", "no product to run it on yet"] });
  assert.ok(listed.includes(RUN_CHECK), listed.join(", "));
  p.commit("the verdicts");
  assert.match(due(), new RegExp(`^info · checks of run due before a release[^\\n]*\\n {2}${RUN_CHECK.replace(/\./g, "\\.")} \\(`, "m"));
  // A merge that does not change the check's stamp.
  p.put("notes.md", "Unrelated.\n");
  p.commit("an unrelated change");
  assert.ok(due().includes(RUN_CHECK));
  // A carry of the put-off record keeps it due.
  const notRun = readdirSync(join(p.dir, "verify/runs")).find((f) => f.includes(RUN_CHECK));
  const head = p.git("rev-parse", "HEAD");
  p.put("notes.md", "Unrelated, again.\n");
  p.commit("another change");
  record(head, { [RUN_CHECK]: ["carried", `${notRun} · ontology.md`] });
  p.commit("the carry");
  assert.ok(due().includes(RUN_CHECK));
  // A run clears it once main holds its record (D-196): written and committed on a branch, it is not yet
  // main's, and the check stays due; merged, it is cleared.
  p.git("checkout", "-q", "-b", "work");
  assert.equal(tool(["--run-start", RUN_CHECK]).code, 0);
  const ran = tool(["--run-record", RUN_CHECK, "--verdict", "pass", "--performer", "agent", "--by", "an agent", "--evidence", "run by its guide"]);
  assert.equal(ran.code, 0, ran.out);
  assert.ok(due().includes(RUN_CHECK));
  p.commit("the run");
  assert.ok(due().includes(RUN_CHECK), "a run on a branch, not merged, clears nothing");
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--ff-only", "work");
  assert.equal(due(), "");
});

test("[check.manual-run.run-due] a not-applicable with its reason clears a check of run put off", () => {
  const { p, base, record, due, define } = runDue();
  define("Close a thing. It cannot be reopened.", "Close a thing; it cannot be reopened.");
  p.commit("the definition of the action");
  record(base, { [RUN_CHECK]: ["not run", "no product to run it on yet"] });
  p.commit("the verdicts");
  assert.ok(due().includes(RUN_CHECK));
  define("Close a thing; it cannot be reopened.", "Close a thing. It cannot be reopened.");
  const before = p.commit("the definition again");
  define("Close a thing. It cannot be reopened.", "Close a thing; it cannot be reopened.");
  p.commit("and back");
  record(before, { [RUN_CHECK]: ["not applicable", "the product has no screen for it"] });
  p.commit("not applicable");
  assert.equal(due(), "");
});

// ── The table of the audit rows (item 8) ─────────────────────────────────────────────────────────────
// audit-selection.json holds a row for each of the 105 audit rows that issue 0022 names: its gap verbatim,
// each usual trigger of the gap with its fixtures, and the marks and waits of the rest. Each fixture is
// run here on a copy of this repository: its edit is held by its command with its diagnostic, and its
// usual-path edit leaves that command green. The fixtures run concurrently, each in its own copy.
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { outsideRecord } from "../manual-runs.mjs";
import { isGatePath } from "../merge-gate.mjs";
import { sealed } from "../seal.mjs";
import { testNames as testNamesOf } from "../lib.mjs";

const AUDIT = JSON.parse(readFileSync(join(TOOLS, "test/audit-selection.json"), "utf8"));
const COMMANDS = { a: "the root's --review and the guard", b: "the required full ont-check", c: "ont-check --report", d: "ont-check --mutate" };
const ROOT_PATHS = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8")).mergeGate.paths;

// At most as many processes at once as the machine has cores.
let running = 0;
const waiting = [];
const slot = async (fn) => {
  if (running >= Math.max(2, availableParallelism())) await new Promise((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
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

// The steps of an edit, on the files of a copy; a step whose text is not there is an error of the table.
function applyEdit(dir, steps) {
  for (const s of steps) {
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
    Object.assign(cfg, { mergeGate: { ...cfg.mergeGate, codes: { t: ["TASK_UNNAMED"] } }, spend: { fromLogs: false }, goals: { g: ["t"] } });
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

// The list of --review for the change from main, each check with its stamp.
const selection = async (dir) => {
  const r = await toolIn(dir, "ont-check.mjs", ["--review", "main", "--json"]);
  const line = r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON "));
  assert.ok(line, r.out);
  return JSON.parse(line.slice(12)).checks;
};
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
async function chain(steps) {
  const dir = await copyOfRoot();
  applyEdit(dir, steps);
  const work = await commitIn(dir, "the work");
  const list = await selection(dir);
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
async function edited(steps) {
  const dir = await copyOfRoot();
  applyEdit(dir, steps);
  return dir;
}
const ontCheck = (dir, config, args) => run(process.execPath, [join(dir, "tools/ont-check/ont-check.mjs"), "--config", join(dir, config), ...args], { cwd: dir });
// The example's suites but the judged, and its system tests, with the JUnit report test:ci writes.
async function exampleReport(dir) {
  const out = join(temp("ont-audit-report-"), "test-report.xml");
  const r = await run("sh", ["-c", `node --test --test-reporter=junit --test-reporter-destination=${out} 'example/app/*.test.mjs' 'example/e2e/*.test.mjs' 'example/traces/*.test.mjs'`], { cwd: dir });
  assert.ok(existsSync(out) && readFileSync(out, "utf8").includes("<testsuites"), r.out);
  return out;
}
// The blocks of errors of an output, for the message of a failure.
const errorsOf = (out) => out.split("\n").filter((l, i, a) => /^(ERROR|CODE|GATE_)/.test(l) || (/^ {2}\S/.test(l) && a.slice(0, i).reverse().find((x) => !/^ {2}/.test(x))?.startsWith("ERROR"))).join("\n");
const lineOf = (out, code, check) => out.split("\n").find((l) => l.includes(`${code}: ${check}:`));

// What a command says on an edit, by the command the fixture names; a fixture whose command is none of
// a to d, or whose diagnostic is not in that output, is refused.
async function held(fx) {
  if (!Object.hasOwn(COMMANDS, fx.command)) throw new Error(`the fixture names no command of a to d: ${fx.command}`);
  if (fx.command === "a") {
    const { dir, work, list } = await chain(fx.edit);
    const c = list.find((x) => x.id === fx.diagnostic);
    if (!c) throw new Error(`the diagnostic ${fx.diagnostic} is not in the list of --review: ${list.map((x) => x.id).join(", ")}`);
    const missing = await guard(dir);
    if (!missing.codes.includes("VERDICT_MISSING") || !lineOf(missing.out, "VERDICT_MISSING", fx.diagnostic)) throw new Error(`the guard without a verdict of ${fx.diagnostic} does not refuse with VERDICT_MISSING naming it:\n${missing.out}`);
    forge(dir, { check: fx.diagnostic, commit: work, stamp: c.stamp, verdict: "fail" });
    await commitIn(dir, "a fail");
    const failed = await guard(dir);
    if (!failed.codes.includes("VERDICT_FAILED") || !lineOf(failed.out, "VERDICT_FAILED", fx.diagnostic)) throw new Error(`the guard with a fail of ${fx.diagnostic} does not refuse with VERDICT_FAILED naming it:\n${failed.out}`);
    return { missing, failed };
  }
  const dir = await edited(fx.edit);
  const r =
    fx.command === "b"
      ? await ontCheck(dir, fx.config, fx.args ?? [])
      : fx.command === "c"
        ? await ontCheck(dir, fx.config, ["--report", await exampleReport(dir), "--base", "main"])
        : await ontCheck(dir, fx.config, ["--mutate", "--base", "main"]);
  // The label of an error of the output, and the ID or the item the edit breaks under it, in its block
  // (D-196): a text anywhere in the output is not the diagnostic.
  const [label, item] = Array.isArray(fx.diagnostic) && fx.diagnostic.length === 2 ? fx.diagnostic : [];
  if (!label || !item) throw new Error(`the diagnostic of a fixture of ${fx.command} is not the label of an error and the ID or the item under it: ${JSON.stringify(fx.diagnostic)}`);
  const lines = r.out.split("\n");
  const at = lines.findIndex((l) => l.startsWith("ERROR · ") && l.includes(label));
  if (r.code === 0 || at < 0) throw new Error(`${COMMANDS[fx.command]} on the edit does not fail with ${label}:\n${errorsOf(r.out) || r.out.slice(-1500)}`);
  const end = lines.findIndex((l, i) => i > at && !l.startsWith("  "));
  if (!lines.slice(at + 1, end < 0 ? undefined : end).some((l) => l.includes(item))) throw new Error(`${label} does not name ${item}:\n${errorsOf(r.out)}`);
  return r;
}
// The usual-path edit of one fixture, on a copy of its own: its command is green. For a, the guard passes once
// every check of the list has its pass.
async function green(command, config, steps) {
  if (command === "a") {
    const { dir, work, list } = await chain(steps);
    list.forEach((c, i) => forge(dir, { check: c.id, commit: work, stamp: c.stamp, verdict: "pass" }, i));
    await commitIn(dir, "the passes");
    return guard(dir);
  }
  const dir = await edited(steps);
  if (command === "b") return ontCheck(dir, config, config === "example/ont.config.json" ? ["--run"] : []);
  if (command === "c") return ontCheck(dir, config, ["--report", await exampleReport(dir), "--base", "main"]);
  return ontCheck(dir, config, ["--mutate", "--base", "main"]);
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
const fixtures = AUDIT.rows.flatMap((row) => (row.triggers ?? []).flatMap((t) => t.fixtures.map((fx, i) => ({ row, trigger: t, fx, i }))));

test("[check.agent-rules.audit-rows-held] the table of the audit rows: its IDs are the 105 of issue 0022, each trigger is a quote of its gap held by its fixtures, each mark and wait quotes its gap, and its texts are English with no path of a machine", () => {
  const ids = ticketIds();
  assert.equal(ids.length, 105);
  assert.deepEqual(AUDIT.rows.map((r) => r.id).sort(), [...ids].sort());
  for (const row of AUDIT.rows) {
    assert.ok(row.triggers?.length || row.marks?.length || row.waits, `${row.id}: no trigger, mark or wait`);
    for (const t of row.triggers ?? []) {
      assert.ok(row.gap.includes(t.quote), `${row.id}: the trigger is not a quote of its gap: ${t.quote}`);
      assert.ok(t.fixtures.length, `${row.id}: the trigger has no fixture: ${t.quote}`);
      for (const fx of t.fixtures) {
        assert.ok(Object.hasOwn(COMMANDS, fx.command), `${row.id}: no command of a to d`);
        assert.ok(fx.edit.length && fx.usual.length && fx.diagnostic, `${row.id}: a fixture without its edit, its usual path or its diagnostic`);
        // a names the ID of a check; b, c and d the label of an error and the ID or the item under it (D-196).
        if (fx.command === "a") assert.match(fx.diagnostic, /^check\.[a-z0-9.-]+$/, `${row.id}: the diagnostic of a fixture of a is not the ID of a check`);
        else assert.ok(Array.isArray(fx.diagnostic) && fx.diagnostic.length === 2 && fx.diagnostic.every((x) => typeof x === "string" && x), `${row.id}: the diagnostic of a fixture of ${fx.command} is not a label and the ID or the item under it`);
      }
    }
    for (const m of row.marks ?? []) assert.ok(row.gap.includes(m.quote) && m.mechanism && m.proves && m.doesNotProve, `${row.id}: a mark that does not quote its gap or say what it proves: ${m.quote}`);
    if (row.waits) assert.ok([5, 7].includes(row.waits.task) && row.gap.includes(row.waits.part) && row.waits.heldNow, `${row.id}: a wait that names no later task or does not quote its gap`);
    // A test a mark names exists, by its file and its name.
    for (const m of row.marks ?? [])
      for (const ref of m.tests) {
        const [file, name] = ref.split(" :: ");
        assert.ok(testNamesOf(readFileSync(join(TOP, file), "utf8"))(name) !== null, `${row.id}: no test ${ref}`);
      }
  }
  // The gaps are the audit's own text, verbatim; the audit writes "file:line" as a word, which the check of
  // records reads as a scheme, in the gap of rule.manual-evidence-kept alone.
  for (const row of AUDIT.rows)
    for (const s of strings(row)) {
      const problems = outsideRecord(s, 1, { latinOnly: true }).filter((p) => !(row.id === "rule.manual-evidence-kept" && row.gap.includes(s) && /file:line is a path outside the repository/.test(p)));
      assert.deepEqual(problems, [], `${row.id}: ${s}`);
    }
  for (const s of strings(AUDIT.about)) assert.deepEqual(outsideRecord(s, 1, { latinOnly: true }), []);
});

test("[check.agent-rules.audit-rows-held] each fixture of the table is held by its command with its diagnostic, the guard refusing a fixture of a with VERDICT_MISSING and VERDICT_FAILED naming its check, and each fixture's own usual-path edit leaves its command green; a fixture with no command of a to d, or whose diagnostic is not under the label of an error of the output, is refused", { concurrency: true }, async (t) => {
  const started = Date.now();
  const name = ({ row, trigger, fx, i }) => `${row.id} · ${fx.command} · ${trigger.quote.slice(0, 60)}${i ? ` · ${i + 1}` : ""}`;
  const runs = fixtures.map((f) => t.test(name(f), () => held(f.fx)));
  // Each fixture's own usual-path edit, alone on its copy, leaves its command green (D-196).
  for (const f of fixtures)
    runs.push(
      t.test(`${name(f)} · its usual path is green`, async () => {
        const r = await green(f.fx.command, f.fx.config ?? "ont.config.json", f.fx.usual);
        assert.equal(r.code, 0, errorsOf(r.out) || r.out.slice(-1500));
        assert.deepEqual(codes(r.out), [], errorsOf(r.out));
        if (f.fx.command === "a") assert.deepEqual(r.codes, [], r.out);
      }),
    );
  // The refusals of the table's test, each proved with a fixture broken on purpose.
  const dup = { file: "example/checks.md", replace: "| `check.hold.cancel`", with: "| `check.hold.cancel` | `action.cancel-hold` | a | b | c | auto |\n| `check.hold.cancel`" };
  runs.push(t.test("a fixture that names no command of a to d is refused", () => assert.rejects(held({ command: "e", edit: [dup], diagnostic: "duplicate checks in the catalogue", usual: [dup] }), /no command of a to d/)));
  runs.push(t.test("a fixture whose diagnostic is not in the output of its command is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["a diagnostic the check never prints", "check.hold.cancel"], usual: [dup] }), /does not fail with a diagnostic the check never prints/)));
  runs.push(t.test("a fixture of b whose diagnostic is a text alone, with no ID or item under its label, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: "duplicate checks in the catalogue", usual: [dup] }), /is not the label of an error and the ID or the item under it/)));
  runs.push(t.test("a fixture of b whose ID is not under its label, though it is elsewhere in the output, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["duplicate checks in the catalogue", "check.screens.refusal-understandable"], usual: [dup] }), /duplicate checks in the catalogue does not name check\.screens\.refusal-understandable/)));
  runs.push(t.test("a fixture of a whose check the list of --review does not hold is refused", () => assert.rejects(held({ command: "a", edit: [{ file: "AGENTS.md", append: "\n" }], diagnostic: "check.ticket.no-behavior", usual: [] }), /is not in the list of --review/)));
  await Promise.all(runs);
  t.diagnostic(`the fixtures ran in ${Math.round((Date.now() - started) / 1000)} s`);
});
