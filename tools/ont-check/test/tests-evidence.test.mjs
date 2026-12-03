// The gates of task enforcement-tests-evidence (D-202): tests by the report of their run, the baseline of
// survivors of the mutations, the end-to-end suite of the templates, the records of judged runs, the checks
// of run due before a release, and a row of the catalogue that cannot be read. Each attack of items 2 and 4
// to 7 of its statement is a test here, on copies of the example and of the templates, and so is each usual
// path.
// ont: ent.test-report, inv.report-proves, inv.report-file-ran, inv.report-classes-kept, inv.report-given, concept.mutation-baseline, inv.no-new-survivor, action.record-judged-runs, inv.judged-runs-recorded, derived.run-due, inv.check-row-readable
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative as relativeOf } from "node:path";
import { after, test } from "node:test";
import { configObligations, listFiles as listFilesOf, loadConfig as loadConfigOf, readTestReport as readTapOf, reportTests } from "../lib.mjs";
import { parseTaskRecords as parseTaskRecordsOf } from "../tasks.mjs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const PKG = JSON.parse(readFileSync(join(TOP, "package.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["NODE_TEST_CONTEXT", "JUDGE", "JUDGE_VERDICTS", "JUDGE_SCREENS", "JUDGE_RECORDS", "BASE"]) delete GIT_ENV[k];

// A record of a judged run, which names a commit of this repository's history (D-202).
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
  // The reports of a run of the tests, as --run-suites writes them (D-202): each file of each covered suite,
  // and of systemTests, run alone into its own TAP report; more files, run alone into reports no suite reads,
  // node's options, files the run leaves out and the reports of files it takes from another run may be given.
  const report = (o = {}) => {
    const out = join(temp("ont-report-"), "test-report");
    spawnSync("sh", ["-c", reportScript(dir, cfgPath, out, o)], { cwd: dir, encoding: "utf8", env: GIT_ENV });
    return out;
  };
  git("init", "-q", "-b", "main");
  commit("base");
  return { dir, put, read, edit, config, git, commit, check, report };
}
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
// The lines of one report of the check: its label line and the items under it.
const block = (out, label) => {
  const lines = out.split("\n");
  const at = lines.findIndex((l) => l.includes(label));
  if (at < 0) return "";
  const end = lines.findIndex((l, i) => i > at && !l.startsWith("  "));
  return lines.slice(at, end < 0 ? undefined : end).join("\n");
};

const RENEW = 'test("[check.loan.renew-twice] renewal adds 14 days, at most twice", () => {';
const TITLE = "[check.loan.renew-twice] renewal adds 14 days, at most twice";
const PART = "renewal adds 14 days";

// The usual paths and the attacks on the example's reports, one TAP report for the run of each file, which
// gives no file of a test on any version of Node.js, also with no file of a test as Node.js 22 writes it
// (D-202).
test("[check.test-report.unproven] the example's report proves its checks; a tag in a comment, on a skipped test, in a file outside the suites or on a failed test, and a skipped trace on the code, are TEST_UNPROVEN, also with no file of a test as Node.js 22 writes it", () => {
  const p = copy("example");
  // The usual path: the report of the example's run, every test passed.
  const ok = p.check(["--report", p.report()]);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /^REPORT \d+ tests · \d+ passed · 0 failed · 0 skipped or todo$/m);
  assert.deepEqual(codes(ok.out), []);
  const unproven = (out) => block(out, "TEST_UNPROVEN");
  // The tag only in a comment: the check by tags passes, the report does not.
  p.edit("example/app/library.test.mjs", RENEW, `// [check.loan.renew-twice]\ntest("renewal adds 14 days, at most twice", () => {`);
  assert.doesNotMatch(p.check().out, /check\.loan\.renew-twice/);
  let r = p.check(["--report", p.report()]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r.out), /check\.loan\.renew-twice: no test with its tag ran and passed/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  // The trace of a check on the code skipped, by node's own option: a passing trace counts, a skipped one not.
  r = p.check(["--report", p.report({ options: ["--test-skip-pattern='\\[check\\.item\\.one-open-loan\\] its trace on the code'"] })]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r.out), /check\.item\.one-open-loan: no test of systemTests that runs its trace on the code ran and passed/);
  assert.doesNotMatch(unproven(r.out), /check\.loan\.renew-twice/);
});

// The matrix of the proof of a test (inv.report-proves, inv.report-file-ran, D-202): the state of the tagged
// test, pass, skip, todo or fail, × a parent around it that fails after it passed, or none, × a namesake of
// the same title in a second file of the same suite or in a file outside every suite, passing, or none,
// through each consumer of the rule: the proof of the automatic check by the report gate, the proof of the
// unit suite's class, and the proof of the test of a fix whose record names the file of the tagged test by
// a part of its name. The reports give no file of a test, as Node.js 22's do not. A test proves only by its
// own state, with the tags and the title of the tests around it only when they passed; a namesake of
// another file proves the check but never the test of a fix named in its own file.
test("[check.test-report.unproven] the matrix of the proof of a test: each state of the tagged test, a parent that fails after it passed, and a namesake in a second file of its suite or outside every suite, through the report gate, the class of the suite and the test of a fix", () => {
  const p = copy("example");
  p.config((c) => (c.taskRecords = { dir: "records" }));
  // The base holds no record of fixes: the pull request's record names the test of a fix.
  const before = p.commit("the matrix starts");
  p.put("example/records/20261101T100000Z-t-fixes.md", ["Record: fixes", "Task: t", "Round: 20261101T090000Z-t-result-1.md", "Time: 2026-11-01T10:00:00Z", "Tests:", `- a gap · example/app/matrix.test.mjs · ${PART}`, ""].join("\n"));
  // The renewal's own test leaves library.test.mjs, so that the matrix's file holds the one test of the check
  // and of rule.renewal; the other tests and suites keep their reports.
  const lib = p.read("example/app/library.test.mjs");
  const start = lib.indexOf(RENEW);
  p.put("example/app/library.test.mjs", lib.slice(0, start) + lib.slice(lib.indexOf("\n});\n", start) + 5));
  // The reports of every other file, run once; each case of the matrix runs its own files again.
  const others = p.report();
  const body = (state) => ({ pass: "() => {}", skip: "{ skip: true }, () => {}", todo: "{ todo: true }, () => {}", fail: '() => { throw new Error("fails on purpose"); }' })[state];
  // The tagged test alone, the tagged test as the child of a parent that fails after it, or the tag and the
  // title on a parent that fails after its untagged child.
  const fileOf = (state, parent) =>
    `import { test } from "node:test";\n` +
    ({
      none: `test(${JSON.stringify(TITLE)}, ${body(state)});\n`,
      "failing parent of the tagged test": `test("renewal, around its test", async (t) => {\n  await t.test(${JSON.stringify(TITLE)}, ${body(state)});\n  throw new Error("the parent fails after its child");\n});\n`,
      "tagged parent that fails": `test(${JSON.stringify(TITLE)}, async (t) => {\n  await t.test("its subtest", ${body(state)});\n  throw new Error("the parent fails after its child");\n});\n`,
    })[parent];
  const namesake = `import { test } from "node:test";\ntest(${JSON.stringify(TITLE)}, () => {});\n`;
  let n = 0;
  for (const state of ["pass", "skip", "todo", "fail"])
    for (const parent of ["none", "failing parent of the tagged test", "tagged parent that fails"])
      for (const other of ["none", "same suite", "outside"]) {
        n++;
        p.put("example/app/matrix.test.mjs", fileOf(state, parent));
        rmSync(join(p.dir, "example/app/namesake.test.mjs"), { force: true });
        rmSync(join(p.dir, "example/outside.test.mjs"), { force: true });
        if (other === "same suite") p.put("example/app/namesake.test.mjs", namesake);
        if (other === "outside") p.put("example/outside.test.mjs", namesake);
        const r = p.check(["--report", p.report({ from: others, only: ["example/app/matrix.test.mjs", "example/app/namesake.test.mjs"], files: other === "outside" ? ["example/outside.test.mjs"] : [] }), "--base", before]);
        // The tagged test proves by its own state; a child takes nothing of a parent that failed.
        const own = state === "pass" && parent !== "tagged parent that fails";
        const where = `${state}, ${parent}, namesake ${other}`;
        const u = block(r.out, "TEST_UNPROVEN");
        // The automatic check and the class: the tagged test itself, or a passing namesake of the same suite.
        const checkProven = own || other === "same suite";
        assert.equal(!/check\.loan\.renew-twice: no test with its tag ran and passed/.test(u), checkProven, `${where}: the check\n${u}`);
        assert.equal(!/rule\.renewal: no test of the unit suite/.test(u), checkProven, `${where}: the class\n${u}`);
        // The test of a fix, named in its own file: only by its own state.
        assert.equal(!/matrix\.test\.mjs · renewal adds 14 days: the test of a fix/.test(u), own, `${where}: the test of a fix\n${u}`);
        assert.equal(r.code === 0, own, `${where}: the run\n${r.out.slice(-800)}`);
      }
  assert.equal(n, 36);
  // The record is the pull request's, read by the gate: its test of a fix named in a file of no test fails.
  p.put("example/app/matrix.test.mjs", 'import { test } from "node:test";\ntest("another test", () => {});\n');
  assert.match(block(p.check(["--report", p.report(), "--base", before]).out, "TEST_UNPROVEN"), /matrix\.test\.mjs · renewal adds 14 days: the test of a fix of 20261101T100000Z-t-fixes\.md, whose file does not hold that name/);
});

// A skipped test of the unit suite and a passing test of the same title in a file outside every suite, run
// apart (D-202): the passing one is of no covered suite's run and proves nothing.
test("[check.test-report.unproven] a skipped test of a covered suite and a passing test of the same title outside every suite, as Node.js 22 writes the reports, leave the check unproven; the same test passing in the suite proves it", () => {
  const p = copy("example");
  p.put("example/outside.test.mjs", `import { test } from "node:test";\ntest(${JSON.stringify(TITLE)}, () => {});\n`);
  p.edit("example/app/library.test.mjs", RENEW, RENEW.replace(", () => {", ", { skip: true }, () => {"));
  const r = p.check(["--report", p.report({ files: ["example/outside.test.mjs"] })]);
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "TEST_UNPROVEN"), /check\.loan\.renew-twice: no test with its tag ran and passed/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  assert.equal(p.check(["--report", p.report({ files: ["example/outside.test.mjs"] })]).code, 0);
});

// The emptiness of a file of a suite (inv.report-file-ran, D-202): a file of the unit suite with no test in
// its report, and one its suite's run left out, whose report is not there, though the run of its suite has
// other files; the judged suite, left out by name, is neither read nor empty.
test("[check.test-report.file-empty] a file of a covered suite with no test in the report of its suite's run is SUITE_EMPTY, also as Node.js 22 writes it; the judged suite, left out by name, is neither read nor empty", () => {
  const p = copy("example");
  p.put("example/app/nothing.test.mjs", "// A file of the unit suite that holds no test.\n");
  let r = p.check(["--report", p.report()]);
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "SUITE_EMPTY"), /app\/nothing\.test\.mjs \(unit suite\)/);
  assert.doesNotMatch(r.out, /judged suite|judged\/library\.judged\.mjs/);
  assert.deepEqual(codes(r.out), ["SUITE_EMPTY"]);
  rmSync(join(p.dir, "example/app/nothing.test.mjs"));
  assert.equal(p.check(["--report", p.report()]).code, 0);
});

// The reports by suite and file (derived.report-proven, D-202): two suites of the templates run the same
// test file; the tagged test of an implemented action is skipped in the report of the end-to-end suite,
// which covers the action, and passes in the report of the other, which covers no class. It proves nothing:
// TEST_UNPROVEN, never ONT_OK.
test("[check.test-report.unproven] two suites that run the same test file, the tagged test skipped in the end-to-end suite's report and passing in the other's, leave the check unproven", () => {
  const p = copy("templates");
  implemented(p);
  p.put("e2e/close.test.mjs", CLOSE_TEST());
  p.config((c) => c.testSuites.push({ name: "smoke", dir: "e2e", match: "\\.test\\.mjs$", cover: [] }));
  const base = p.commit("two suites of one directory");
  const out = p.report();
  // The run of the end-to-end suite skipped the tagged test; the smoke suite's run passed it.
  p.put("e2e/close.test.mjs", CLOSE_TEST(", { skip: true }"));
  const e2e = p.report();
  cpSync(join(e2e, "end-to-end"), join(out, "end-to-end"), { recursive: true });
  p.put("e2e/close.test.mjs", CLOSE_TEST());
  assert.match(readFileSync(join(out, "end-to-end", "close.test.mjs.tap"), "utf8"), /# SKIP/);
  assert.doesNotMatch(readFileSync(join(out, "smoke", "close.test.mjs.tap"), "utf8"), /# SKIP/);
  const r = p.check(["--report", out, "--base", base]);
  assert.equal(r.code, 1, r.out);
  assert.doesNotMatch(r.out, /^ONT_OK$/m);
  const u = block(r.out, "TEST_UNPROVEN");
  // The class of the end-to-end suite is proven only by its own reports.
  assert.match(u, /action\.close: no test of the end-to-end suite tagged with a check of it ran and passed/);
  // Passing in both, it is proven.
  assert.deepEqual(codes(p.check(["--report", p.report(), "--base", base]).out), []);
});

// A missing report of a file (inv.report-given, D-202): a matching file of the suite that the run never took
// has no TAP report, which is REPORT_MISSING, read before any proof of a test.
test("[check.test-report.missing] a report missing is REPORT_MISSING, and so is a file the run of its suite left out, before any proof of a test", () => {
  const p = copy("example");
  p.put("example/app/more.test.mjs", 'import { test } from "node:test";\ntest("one more test", () => {});\n');
  const r = p.check(["--report", p.report({ omit: ["example/app/more.test.mjs"] })]);
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "REPORT_MISSING"), /unit\/more\.test\.mjs\.tap is not there: the report of the run of app\/more\.test\.mjs in the unit suite/);
  assert.deepEqual(codes(r.out), ["REPORT_MISSING"]);
  assert.match(r.out, /^REPORT the proof of the tests is not read while a report is missing$/m);
  assert.equal(p.check(["--report", p.report()]).code, 0);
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

// The reader of a TAP report (D-202): a test with the tests around it and its own state, the own state of a
// parent that failed after its child passed, a skipped and a todo one, and # and \ escaped in a name.
test("[check.test-report.unproven] the report is read as node --test writes it, a test with the suites around it, each with its own state", async () => {
  const { readTestReport } = await import("../lib.mjs");
  const tap = ["TAP version 13", "# Subtest: a parent", "    # Subtest: child", "    ok 1 - child", "      ---", "      duration_ms: 1", "      ...", "    1..1", "not ok 1 - a parent", "  ---", "  error: 'ok 2 - not a test'", "  ...", "# Subtest: a \\# b \\\\ c", "    # Subtest: sk", "    ok 1 - sk # SKIP", "    # Subtest: td", "    ok 2 - td # TODO", "    1..2", "ok 2 - a \\# b \\\\ c", "1..2", ""].join("\n");
  assert.deepEqual(readTestReport(tap), [
    { name: "child", suites: ["a parent"], passedAround: false, state: "pass", kind: "test" },
    { name: "a parent", suites: [], passedAround: true, state: "fail", kind: "test" },
    { name: "sk", suites: ["a # b \\ c"], passedAround: true, state: "skip", kind: "test" },
    { name: "td", suites: ["a # b \\ c"], passedAround: true, state: "todo", kind: "test" },
    { name: "a # b \\ c", suites: [], passedAround: true, state: "pass", kind: "test" },
  ]);
  assert.equal(readTestReport("<testsuites></testsuites>"), null);
});

// The tests the records of fixes of the pull request name (D-202), by the record's own rule, the one
// round.mjs fixes writes: a file and a part of a test's name that file holds. Each is proven only by a test
// of the report of its own file that passed and whose name, or the name of a passed test around it, holds
// that part; a record the base holds is not read.
test("[check.test-report.unproven] the test a record of fixes names counts only by the report, by a part of its name: outside every suite, held only in a comment, absent from its file or skipped it is TEST_UNPROVEN, in a covered suite and passing it is proven", () => {
  const p = copy("example");
  p.config((c) => (c.taskRecords = { dir: "records" }));
  const before = p.commit("the records of tasks");
  const fixes = (...tests) =>
    p.put("example/records/20261101T100000Z-t-fixes.md", ["Record: fixes", "Task: t", "Round: 20261101T090000Z-t-result-1.md", "Time: 2026-11-01T10:00:00Z", "Tests:", ...tests.map(([file, name]) => `- a gap · ${file} · ${name}`), ""].join("\n"));
  const unproven = (r) => block(r.out, "TEST_UNPROVEN");
  // The usual path: the test whose name holds the part passed in the unit suite, and the whole name too.
  fixes(["example/app/library.test.mjs", PART], ["example/app/library.test.mjs", TITLE]);
  let r = p.check(["--report", p.report(), "--base", before]);
  assert.equal(r.code, 0, r.out);
  // A test with subtests, its name holding the part: proven when it passed, its subtest with it.
  p.put("example/app/parent.test.mjs", `import { test } from "node:test";\ntest("a parent of the fix", async (t) => {\n  await t.test("its subtest", () => {});\n});\n`);
  fixes(["example/app/parent.test.mjs", "parent of the fix"]);
  r = p.check(["--report", p.report(), "--base", before]);
  assert.equal(r.code, 0, r.out);
  rmSync(join(p.dir, "example/app/parent.test.mjs"));
  // Its file outside every suite, run beside them.
  p.put("example/fix.test.mjs", `import { test } from "node:test";\ntest("the fix holds", () => {});\n`);
  fixes(["example/fix.test.mjs", "fix holds"]);
  r = p.check(["--report", p.report({ files: ["example/fix.test.mjs"] }), "--base", before]);
  assert.equal(r.code, 1, r.out);
  assert.match(unproven(r), /example\/fix\.test\.mjs · fix holds: the test of a fix of 20261101T100000Z-t-fixes\.md, in a file of no suite a report of any configuration covers, nor of systemTests/);
  rmSync(join(p.dir, "example/fix.test.mjs"));
  // A part its file does not hold.
  fixes(["example/app/library.test.mjs", "a test that is not there"]);
  r = p.check(["--report", p.report(), "--base", before]);
  assert.match(unproven(r), /example\/app\/library\.test\.mjs · a test that is not there: the test of a fix of .*, whose file does not hold that name/);
  // A part its file holds only in a comment: no test of its report has it in its name.
  p.edit("example/app/library.test.mjs", RENEW, `// the fix of the limit is held here\n${RENEW}`);
  fixes(["example/app/library.test.mjs", "the fix of the limit"]);
  r = p.check(["--report", p.report(), "--base", before]);
  assert.match(unproven(r), /the fix of the limit: the test of a fix of .*, which did not run and pass in the report of its file/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  // Skipped.
  fixes(["example/app/library.test.mjs", PART]);
  p.edit("example/app/library.test.mjs", RENEW, RENEW.replace(", () => {", ", { skip: true }, () => {"));
  r = p.check(["--report", p.report(), "--base", before]);
  assert.match(unproven(r), /renewal adds 14 days: the test of a fix of .*, which did not run and pass in the report of its file/);
  p.git("checkout", "--", "example/app/library.test.mjs");
  // A record of fixes the base holds is not the pull request's: not read.
  fixes(["example/app/library.test.mjs", "a test that is not there"]);
  const held = p.commit("a record of fixes on the base");
  assert.doesNotMatch(p.check(["--report", p.report(), "--base", held]).out, /a test that is not there/);
});

// The repository's own records of fixes of this task, the parts of names they give, are held by their
// files, as round.mjs fixes writes them (D-202).
test("[check.test-report.unproven] the records of fixes of this repository name tests by parts of their names that their files hold", () => {
  const dir = join(TOP, "reviews/tasks");
  const { fixes } = parseTaskRecordsOf(dir, { latinOnly: true });
  for (const f of fixes) for (const t of f.tests) if (existsSync(join(TOP, t.file))) assert.ok(readFileSync(join(TOP, t.file), "utf8").includes(t.test) || f.task !== "enforcement-tests-evidence", `${f.file}: ${t.file} · ${t.test}`);
});

// The matrix of the report given (inv.report-given, D-202): no directory of reports, a directory with no
// report of the end-to-end suite's run, and one with it, each with and without a test file of the suite,
// once an action of the templates is implemented, through the step of the report of the templates' workflow.
test("[check.test-report.missing] the matrix of the report given: no directory, a directory with no report of the suite, the suite's directory with no report of its file, and the report of the suite, each with and without a test file of the suite, through the templates' step of the report", () => {
  const TEMPLATE = readFileSync(join(TOP, "templates/.github/workflows/ont-check.yml"), "utf8");
  const step = TEMPLATE.slice(TEMPLATE.indexOf("- name: The tests by the report of their run")).match(/^\s+run: (.*)$/m)[1];
  const p = copy("templates");
  implemented(p);
  const base = p.commit("an action implemented");
  const run = (ONT_REPORT) => {
    const r = spawnSync("sh", ["-c", step], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ONT_TOOL: "tools/ont-check", ONT_CONFIG: "ont.config.json", ONT_REPORT, BASE: base } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  for (const withFile of [false, true]) {
    if (withFile) p.put("e2e/close.test.mjs", CLOSE_TEST());
    else rmSync(join(p.dir, "e2e/close.test.mjs"), { force: true });
    const where = withFile ? "with a test file" : "with no test file";
    // No directory.
    let r = run(join(p.dir, "missing"));
    assert.equal(r.code, 1, `${where}: ${r.out}`);
    assert.match(block(r.out, "REPORT_MISSING"), /missing is not there/, where);
    // A directory with no report of the end-to-end suite's run.
    const bare = join(temp("ont-report-"), "test-report");
    mkdirSync(bare, { recursive: true });
    r = run(bare);
    assert.equal(r.code, 1, `${where}: ${r.out}`);
    assert.match(block(r.out, "REPORT_MISSING"), /end-to-end is not there: the reports of the run of the end-to-end suite/, where);
    // The suite's directory with no TAP report in it (D-202): with a test file, its report is missing, read
    // before any proof; with none, there is no file to report and the proof is read.
    mkdirSync(join(bare, "end-to-end"));
    r = run(bare);
    assert.equal(r.code, 1, `${where}: ${r.out}`);
    assert.deepEqual(codes(r.out), withFile ? ["REPORT_MISSING"] : ["TEST_UNPROVEN"], `${where}: ${r.out}`);
    if (withFile) assert.match(block(r.out, "REPORT_MISSING"), /end-to-end\/close\.test\.mjs\.tap is not there: the report of the run of e2e\/close\.test\.mjs in the end-to-end suite/);
    // The report of the suite's run.
    r = run(p.report());
    assert.deepEqual(codes(r.out), withFile ? [] : ["TEST_UNPROVEN"], `${where}: ${r.out}`);
    assert.equal(r.code, withFile ? 0 : 1, `${where}: ${r.out}`);
  }
});

// The steps of a workflow, as GitHub Actions runs them (D-202): a step with no if runs only after every step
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
  // The project's test command is the tool's runner of its suites, which writes the report of each file's run
  // in the directory of reports (D-202).
  const env = { ONT_TOOL: "tools/ont-check", ONT_CONFIG: "ont.config.json", ONT_PIN: "", ONT_TEST: "node tools/ont-check/ont-check.mjs --config ont.config.json --run-suites test-report", ONT_REPORT: "test-report" };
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

// A copy of this repository but its records, with its own suite of one test, its first commit on main.
function rootCopy() {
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
  return { dir, git, base: git("rev-parse", "HEAD") };
}
const toolAt = (dir, config, args) => {
  const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/ont-check.mjs"), "--config", join(dir, config), ...args], { cwd: dir, encoding: "utf8", env: GIT_ENV });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};

test("[check.test-report.unproven] the approach's workflow, its drift check and the approach's report failing and a tagged test of the example failing, still gives the example's TEST_UNPROVEN and its mutations", () => {
  const FULL = readFileSync(join(TOP, ".github/workflows/ont-check.yml"), "utf8");
  // The approach's checks lack their tests in the copy: the drift check and the report of the approach fail.
  const { dir, base } = rootCopy();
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

// The runner of the suites (action.run-suites, D-202): each file of each covered suite of the example, and of
// systemTests, run alone into its own TAP report, the judged suite left out; the report of a run that
// passed reads green, and a failed test fails the runner.
test("[check.test-report.run-suites] --run-suites writes the TAP report of each file of each covered suite and of systemTests, leaves the judged suite out, and fails when a test fails", () => {
  const p = copy("example");
  const out = join(temp("ont-runs-"), "test-report");
  let r = p.check(["--run-suites", out]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^RUN_SUITES \d+ files · 0 failed/m);
  assert.ok(existsSync(join(out, "unit", "library.test.mjs.tap")));
  assert.ok(existsSync(join(out, "end-to-end")) && existsSync(join(out, "systemTests", "traces/traces.test.mjs.tap")));
  assert.ok(!existsSync(join(out, "judged")));
  assert.doesNotMatch(r.out, /ONT_OK|DRIFT/);
  r = p.check(["--report", out]);
  assert.equal(r.code, 0, r.out);
  p.edit("example/app/library.test.mjs", RENEW, `${RENEW}\n  throw new Error("broken on purpose");`);
  assert.equal(p.check(["--run-suites", out]).code, 1);
});

// The test of a fix through both configurations (D-202): the records are the root's, the test is in a file of
// the example's unit suite. The root's report does not name it, being the example's to prove; the example's
// report proves it when it passed and names it when it was skipped; a file of no configuration's suite is
// named by the root's.
test("[check.test-report.unproven] the test of a fix in a file of the example is proven by the example's report and not named by the root's; one in a file of no configuration's suite is named by the root's", () => {
  const { dir, git } = rootCopy();
  const base = git("rev-parse", "HEAD");
  const record = (file, part) => writeFileSync(join(dir, "reviews/tasks/20261101T100000Z-t-fixes.md"), ["Record: fixes", "Task: t", "Round: 20261101T090000Z-t-result-1.md", "Time: 2026-11-01T10:00:00Z", "Tests:", `- a gap · ${file} · ${part}`, ""].join("\n"));
  const reports = () => {
    for (const [c, d] of [["ont.config.json", "root"], ["example/ont.config.json", "example"]]) toolAt(dir, c, ["--run-suites", `test-report/${d}`]);
  };
  record("example/app/library.test.mjs", PART);
  reports();
  let root = toolAt(dir, "ont.config.json", ["--report", "test-report/root", "--base", base]);
  let ex = toolAt(dir, "example/ont.config.json", ["--report", "test-report/example", "--base", base]);
  assert.doesNotMatch(root.out, /renewal adds 14 days: the test of a fix/, root.out);
  assert.doesNotMatch(ex.out, /renewal adds 14 days: the test of a fix/, ex.out);
  // Skipped in the example: the example's report names it.
  const lib = readFileSync(join(dir, "example/app/library.test.mjs"), "utf8");
  writeFileSync(join(dir, "example/app/library.test.mjs"), lib.replace(RENEW, RENEW.replace(", () => {", ", { skip: true }, () => {")));
  reports();
  ex = toolAt(dir, "example/ont.config.json", ["--report", "test-report/example", "--base", base]);
  assert.match(block(ex.out, "TEST_UNPROVEN"), /example\/app\/library\.test\.mjs · renewal adds 14 days: the test of a fix of 20261101T100000Z-t-fixes\.md, which did not run and pass in the report of its file/);
  root = toolAt(dir, "ont.config.json", ["--report", "test-report/root", "--base", base]);
  assert.doesNotMatch(root.out, /renewal adds 14 days: the test of a fix/);
  writeFileSync(join(dir, "example/app/library.test.mjs"), lib);
  // A file of no configuration's suite: the root's report names it.
  writeFileSync(join(dir, "example/fix.test.mjs"), 'import { test } from "node:test";\ntest("the fix holds", () => {});\n');
  record("example/fix.test.mjs", "fix holds");
  reports();
  root = toolAt(dir, "ont.config.json", ["--report", "test-report/root", "--base", base]);
  assert.match(block(root.out, "TEST_UNPROVEN"), /example\/fix\.test\.mjs · fix holds: the test of a fix of .*, in a file of no suite a report of any configuration covers/);
  assert.doesNotMatch(toolAt(dir, "example/ont.config.json", ["--report", "test-report/example", "--base", base]).out, /fix holds: the test of a fix/);
});

// Judged checks named apart (inv.judged-named-apart, D-202).
test("[check.check.judged-named-apart] a suite the report covers that names a judged check is named and fails; only the judged suite, left out of the report, names one", () => {
  const p = copy("example");
  assert.doesNotMatch(p.check().out, /judged checks named by a suite the report covers/);
  p.config((c) => (c.testSuites.find((t) => t.name === "unit").checks = ["check.screens.loans-empty"]));
  const r = p.check();
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "judged checks named by a suite the report covers"), /check\.screens\.loans-empty \(unit suite\)/);
  assert.match(r.out, /^CHECK check\.check\.judged-named-apart$/m);
  p.config((c) => delete c.testReport);
  assert.doesNotMatch(p.check().out, /judged checks named by a suite the report covers/);
});

// Proof by checks (field.test-suite.proof-by-checks, D-202): the templates' end-to-end suite proves its classes
// only by a passing test tagged with a check of the concept. The view of the templates implemented, a passing
// test tagged only with the view proves nothing; tagged with a check of the view, it does.
test("[check.test-suite.proof-by-checks] in the templates, an implemented view whose passing end-to-end test is tagged only with the view is TEST_UNPROVEN, and with a check of the view it passes", () => {
  assert.equal(JSON.parse(readFileSync(join(TOP, "templates/ont.config.json"), "utf8")).testSuites.find((t) => t.name === "end-to-end").proofByChecks, true);
  const p = copy("templates");
  p.edit("ontology.md", "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n", "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n| `view.thing.page` | `src/page.mjs` | |\n");
  p.put("src/page.mjs", "// ont: view.thing.page\nexport const page = (thing) => `Thing: ${thing.state}`;\n");
  const viewTest = (tag) => `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { page } from "../src/page.mjs";\ntest("[${tag}] the page shows the state of the thing", () => assert.equal(page({ state: "closed" }), "Thing: closed"));\n`;
  p.put("e2e/page.test.mjs", viewTest("view.thing.page"));
  const base = p.commit("the view implemented");
  let r = p.check(["--report", p.report(), "--base", base]);
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "TEST_UNPROVEN"), /view\.thing\.page: no test of the end-to-end suite tagged with a check of it ran and passed; the suite proves by checks, never by the concept's own tag/);
  // A check of the view in the catalogue, and the test tagged with it.
  p.edit("checks.md", "| `check.thing.close-is-clear`", "| `check.thing.page-shows-state` | `view.thing.page` | a closed thing | its owner opens its page | it shows that the thing is closed | auto |\n| `check.thing.close-is-clear`");
  p.put("e2e/page.test.mjs", viewTest("check.thing.page-shows-state"));
  r = p.check(["--report", p.report(), "--base", base]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^ONT_OK$/m);
});

// A report that is no TAP report (inv.report-given, D-202): the templates with an action implemented and its
// test file, and at the place of the file's report the spec output of node --test of its run, as a test
// command that writes another format leaves it: REPORT_MISSING names that report, before any proof of a test.
test("[check.test-report.not-tap] the spec output of node --test at the place of a file's report is REPORT_MISSING, neither SUITE_EMPTY nor TEST_UNPROVEN", () => {
  const p = copy("templates");
  implemented(p);
  p.put("e2e/close.test.mjs", CLOSE_TEST());
  const base = p.commit("the action implemented");
  const out = p.report();
  const tap = join(out, "end-to-end", "close.test.mjs.tap");
  assert.match(readFileSync(tap, "utf8"), /^TAP version/m);
  assert.equal(p.check(["--report", out, "--base", base]).code, 0);
  const spec = spawnSync(process.execPath, ["--test", "--test-reporter=spec", "e2e/close.test.mjs"], { cwd: p.dir, encoding: "utf8", env: GIT_ENV });
  assert.match(spec.stdout, /check\.thing\.close/);
  writeFileSync(tap, spec.stdout);
  const r = p.check(["--report", out, "--base", base]);
  assert.equal(r.code, 1, r.out);
  assert.deepEqual(codes(r.out), ["REPORT_MISSING"], r.out);
  assert.match(block(r.out, "REPORT_MISSING"), /close\.test\.mjs\.tap is no TAP report of node --test: the report of the run of e2e\/close\.test\.mjs in the end-to-end suite/);
  assert.match(r.out, /^REPORT the proof of the tests is not read while a report is missing$/m);
  // The spec output of a test that logs the TAP report of a run of another file (D-203): it starts as a TAP
  // document does, and its top level then holds the lines of the spec reporter; it is no report either.
  p.put("other/logs.test.mjs", 'import { spawnSync } from "node:child_process";\nimport { test } from "node:test";\ntest("logs a run of the end-to-end file", () => console.log(spawnSync(process.execPath, ["--test", "--test-reporter=tap", "e2e/close.test.mjs"], { encoding: "utf8" }).stdout));\n');
  const logged = spawnSync(process.execPath, ["--test-reporter=spec", "other/logs.test.mjs"], { cwd: p.dir, encoding: "utf8", env: GIT_ENV }).stdout;
  assert.match(logged, /^TAP version 13$/m);
  assert.match(logged, /logs a run of the end-to-end file/);
  assert.equal(readTapOf(logged), null);
  writeFileSync(tap, logged);
  const l = p.check(["--report", out, "--base", base]);
  assert.equal(l.code, 1, l.out);
  assert.deepEqual(codes(l.out), ["REPORT_MISSING"], l.out);
  assert.match(block(l.out, "REPORT_MISSING"), /close\.test\.mjs\.tap is no TAP report of node --test/);
  // The TAP report of the run itself still passes.
  writeFileSync(tap, spawnSync(process.execPath, ["--test", "--test-reporter=tap", "e2e/close.test.mjs"], { cwd: p.dir, encoding: "utf8", env: GIT_ENV }).stdout);
  assert.equal(p.check(["--report", out, "--base", base]).code, 0);
});

// The obligations of the configuration the loader gives (derived.config-obligations, D-203): the suite of the
// documented single-suite key tests and the default requirement of inv and rule are obligations; taking the key
// tests away, or setting checks.require without rule where the base required it by default, is an error of
// check.check.required-kept; and the automatic checks that need a test of the report come from that set, so
// that a configuration of the key tests alone still needs them.
test("[check.check.required-kept] the single-suite key tests and the default requirements are obligations of the configuration the loader gives: taking either away is named, and the report needs the automatic checks of a configuration of the key tests", () => {
  const SINGLE = (c) => {
    c.tests = { dir: "e2e", cover: ["action", "view"] };
    delete c.testSuites;
  };
  const p = copy("templates");
  const lost = (out) => block(out, "however the edit took them away (inv.required-classes-kept)");
  // In the set: the suite of tests, its classes and the proof of the automatic checks; and inv and rule by default.
  const of = (fn) => {
    const c = JSON.parse(p.read("ont.config.json"));
    fn(c);
    return [...configObligations(loadConfigOf(join(p.dir, "ont.config.json"), JSON.stringify(c))).keys()];
  };
  assert.deepEqual(of(SINGLE).filter((k) => !k.startsWith("require")), ["cover action", "cover view", "auto", "report"]);
  assert.deepEqual(of((c) => delete c.checks.require), ["require inv", "require rule", "cover action", "cover view", "auto", "report"]);
  // The key tests taken away.
  p.config(SINGLE);
  const single = p.commit("the single-suite key tests");
  assert.equal(lost(p.check(["--base", single]).out), "");
  p.config((c) => delete c.tests);
  let r = p.check(["--base", single]);
  assert.equal(r.code, 1, r.out);
  assert.match(lost(r.out), /^ {2}the proof of the automatic checks by the report of the run of the tests$/m);
  assert.match(r.out, /^CHECK check\.check\.required-kept$/m);
  p.git("checkout", "-q", "--", ".");
  // The default requirement of inv and rule, made explicit without rule.
  p.config((c) => delete c.checks.require);
  const defaults = p.commit("the default requirements");
  assert.equal(lost(p.check(["--base", defaults]).out), "");
  p.config((c) => (c.checks.require = ["inv"]));
  r = p.check(["--base", defaults]);
  assert.equal(r.code, 1, r.out);
  assert.match(lost(r.out), /^ {2}a check of every rule, under checks\.require$/m);
  p.git("checkout", "-q", "--", ".");
  // A configuration of the key tests alone, the action and its check implemented and a passing test tagged with
  // the action only: the automatic check is still needed, TEST_UNPROVEN.
  p.config(SINGLE);
  implemented(p);
  p.put("e2e/close.test.mjs", CLOSE_TEST().replace("[check.thing.close]", "[action.close]"));
  const base = p.commit("the action of a configuration of the key tests");
  const out = join(temp("ont-report-"), "test-report");
  mkdirSync(join(out, "unnamed"), { recursive: true });
  writeFileSync(join(out, "unnamed", "close.test.mjs.tap"), spawnSync(process.execPath, ["--test", "--test-reporter=tap", "e2e/close.test.mjs"], { cwd: p.dir, encoding: "utf8", env: GIT_ENV }).stdout);
  r = p.check(["--report", out, "--base", base]);
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "TEST_UNPROVEN"), /^ {2}check\.thing\.close: no test with its tag ran and passed$/m);
});

// A suite proves nothing by itself (D-216): on the TAP reports node --test writes on Node.js 22 and on the
// Node.js of this run, a tagged suite with no test and a tagged suite whose only test is skipped prove nothing
// at the report gate, and a tagged suite with a passing test proves its tag through that test.
const NODES = [...new Set([process.execPath, ...(existsSync("/usr/bin/node") ? ["/usr/bin/node"] : [])])];
const SUITE_FILE = (body) => `import assert from "node:assert/strict";\nimport { describe, it } from "node:test";\nimport { close } from "../src/thing.mjs";\ndescribe("[check.thing.close] its owner closes an open thing", () => {\n${body}});\n`;
const SUITES = {
  empty: "",
  skipped: '  it("the state is closed", { skip: true }, () => assert.equal(close({ state: "open" }).state, "closed"));\n',
  passing: '  it("the state is closed", () => assert.equal(close({ state: "open" }).state, "closed"));\n',
};
test("[check.test-report.suite-proves-nothing] a tagged suite with no test, or whose only test is skipped, proves nothing at the report gate, and one with a passing test proves its tag through it, on the TAP of each Node.js", () => {
  for (const bin of NODES) {
    for (const [kind, body] of Object.entries(SUITES)) {
      const p = copy("templates");
      implemented(p);
      p.put("e2e/close.test.mjs", SUITE_FILE(body));
      const base = p.commit(`a ${kind} suite`);
      const out = join(temp("ont-report-"), "test-report");
      mkdirSync(join(out, "end-to-end"), { recursive: true });
      const tap = spawnSync(bin, ["--test", "--test-reporter=tap", "e2e/close.test.mjs"], { cwd: p.dir, encoding: "utf8", env: GIT_ENV }).stdout;
      assert.match(tap, /type: 'suite'/, `${bin}: ${tap}`);
      writeFileSync(join(out, "end-to-end", "close.test.mjs.tap"), tap);
      const r = p.check(["--report", out, "--base", base]);
      if (kind === "passing") assert.equal(r.code, 0, `${bin} ${kind}: ${r.out}`);
      else {
        assert.equal(r.code, 1, `${bin} ${kind}: ${r.out}`);
        assert.match(block(r.out, "TEST_UNPROVEN"), /check\.thing\.close: no test with its tag ran and passed/, `${bin} ${kind}`);
      }
    }
  }
});

// One reader of the evidence of a test (D-216): no module of the tool but lib.mjs parses a TAP report or counts
// its tests, and each that runs node --test with the TAP reporter and reads what it writes does so through
// reportTests.
test("[check.test-report.one-reader] no module of the tool but lib.mjs parses a TAP report or counts its tests itself, and each that runs node --test with the TAP reporter reads it through reportTests", () => {
  // releases.mjs, the result of a suite of a release, reads the summary counts node --test writes, which count
  // tests apart from suites; it is a gate path that the approved statement does not let this task change (D-216).
  const OUTSIDE_STATEMENT = new Set(["releases.mjs"]);
  const modules = readdirSync(TOOLS).filter((f) => f.endsWith(".mjs") && f !== "lib.mjs" && !OUTSIDE_STATEMENT.has(f));
  assert.ok(modules.length > 20);
  const PARSES = [/ok \\d/, /# Subtest/, /\^# \$\{/, /# (?:tests|pass|fail|skipped|todo) \\d/, /\breadTestReport\s*\(/, /\btapDocument\s*\(/];
  for (const f of modules) {
    const src = readFileSync(join(TOOLS, f), "utf8");
    for (const re of PARSES) assert.doesNotMatch(src, re, `${f} parses a TAP report or counts its tests itself (${re})`);
    if (/--test-reporter=tap/.test(src) && !/--test-reporter-destination=/.test(src)) assert.match(src, /\breportTests\(/, `${f} runs node --test with the TAP reporter and does not read it through reportTests`);
  }
  // The table's own sweep reads the runs it makes through it too.
  assert.match(readFileSync(join(TOOLS, "test/tests-evidence.test.mjs"), "utf8"), /const g = reportTests\(r\.text \?\? "", t, TOP\);/);
});

// A test of the project's own function does not stand for a trace (D-216): the trace of check.loan.renew-twice
// fails on the code while a test of the project's own with the same tag passes in the same file of systemTests,
// on the TAP of each Node.js: TEST_UNPROVEN for its trace on the code.
test("[check.test-report.custom-not-trace] a failed trace with a passing test of the project's own function under the same tag in the same file of systemTests is TEST_UNPROVEN, on the TAP of each Node.js", () => {
  const p = copy("example");
  p.edit("example/app/library.mjs", "loan.due = addDays(loan.due, RENEW_DAYS);", "loan.due = addDays(loan.due, RENEW_DAYS + 1);");
  p.edit("example/traces/traces.test.mjs", 'checkTest("[check.loan.renew-twice] its trace on the code");\n', 'checkTest("[check.loan.renew-twice] its trace on the code");\ncheckTest("[check.loan.renew-twice] the project\'s own test of renewal", () => {});\n');
  const base = p.commit("a custom test beside a failing trace");
  const out = p.report();
  for (const bin of NODES) {
    const tap = spawnSync(bin, ["--test", "--test-reporter=tap", "traces/traces.test.mjs"], { cwd: join(p.dir, "example"), encoding: "utf8", env: GIT_ENV }).stdout;
    assert.match(tap, /not ok \d+ - \[check\.loan\.renew-twice\] its trace on the code/, bin);
    assert.match(tap, /\nok \d+ - \[check\.loan\.renew-twice\] the project's own test of renewal/, bin);
    writeFileSync(join(out, "systemTests", "traces", "traces.test.mjs.tap"), tap);
    const r = p.check(["--report", out, "--base", base]);
    assert.equal(r.code, 1, r.out);
    assert.match(block(r.out, "TEST_UNPROVEN"), /check\.loan\.renew-twice: no test of systemTests that runs its trace on the code ran and passed/, `${bin}: ${r.out}`);
  }
});

// One identity of a registered case (D-216): a case of a file of systemTests is its file, its title and its kind;
// two cases of one title in one file are refused by the full check, a test of the project's own before the trace
// and the trace before it, and with the code broken the passing one of them never proves the trace.
test("[check.test-report.custom-not-trace] any two cases of one title in one file of systemTests, a test of the project's own before the trace or after it, are refused, and the passing one never proves the trace", () => {
  const trace = 'checkTest("[check.loan.renew-twice] its trace on the code");\n';
  const own = 'checkTest("[check.loan.renew-twice] its trace on the code", () => {});\n';
  for (const [order, text] of [["the project's own first", own + trace], ["the trace first", trace + own]]) {
    const p = copy("example");
    p.edit("example/traces/traces.test.mjs", trace, text);
    const r = p.check();
    assert.equal(r.code, 1, `${order}: ${r.out}`);
    assert.match(block(r.out, "registered twice under one title"), /traces\/traces\.test\.mjs: \[check\.loan\.renew-twice\] its trace on the code/, order);
    p.edit("example/app/library.mjs", "loan.due = addDays(loan.due, RENEW_DAYS);", "loan.due = addDays(loan.due, RENEW_DAYS + 1);");
    const base = p.commit(`two cases of one title, ${order}`);
    const g = p.check(["--report", p.report(), "--base", base]);
    assert.match(block(g.out, "TEST_UNPROVEN"), /check\.loan\.renew-twice: no test of systemTests that runs its trace on the code ran and passed/, `${order}: ${g.out}`);
  }
});

// One reader of a tag (D-216): for every form of a class name the configuration accepts, letters, a hyphen, digits,
// and for a bracket of several IDs, the tags the scanner of the sources reads and those the reader of a report
// gives from the TAP report node --test writes, on each Node.js, are the same.
test("[check.test-report.tags-read-alike] the tags of class names of letters, with a hyphen or with digits, and of a bracket of several IDs, are the same read from the source of a test and from its TAP report on each Node.js", async () => {
  const { tagIds } = await import("../lib.mjs");
  const classes = ["rule", "data-flow", "v2", "check"];
  const titles = ["[rule.renewal] letters", "[data-flow.import] a hyphen", "[v2.page] digits", "[check.thing.close, data-flow.export, v2.form] a bracket of several"];
  const dir = temp("ont-tags-");
  const file = join(dir, "tags.test.mjs");
  const src = `import { test } from "node:test";\n${titles.map((t) => `test(${JSON.stringify(t)}, () => {});`).join("\n")}\n`;
  writeFileSync(file, src);
  const fromSource = tagIds(src, classes).sort();
  assert.deepEqual(fromSource, ["check.thing.close", "data-flow.export", "data-flow.import", "rule.renewal", "v2.form", "v2.page"]);
  for (const bin of NODES) {
    const tap = spawnSync(bin, ["--test", "--test-reporter=tap", file], { cwd: dir, encoding: "utf8", env: GIT_ENV }).stdout;
    const fromReport = reportTests(tap, file, dir).passing.flatMap((c) => c.tags).filter((x) => classes.includes(x.split(".")[0])).sort();
    assert.deepEqual(fromReport, fromSource, bin);
  }
});

// A plain test is no trace (task enforcement-tests-evidence-rest, item 1; D-216): a test of a file of systemTests
// that is no registered case of it, plainTest or a test of node:test written directly, under the title of a trace,
// beside that trace, which fails on the broken code. Two mechanisms, each held apart, in both orders and for both
// kinds of a plain test: (a) the full check names the title registered twice in its file; (b) the reader of the
// report does not take the plain test for the trace, and the report gate gives TEST_UNPROVEN.
const TRACE_LINE = 'checkTest("[check.loan.renew-twice] its trace on the code");\n';
const PLAIN_KINDS = {
  plainTest: { line: 'plainTest("[check.loan.renew-twice] its trace on the code", () => {});\n', imports: ["const { codeTests } = globalThis.__ontCheck", "const { codeTests, plainTest } = globalThis.__ontCheck"] },
  "node:test": { line: 'nodeTest("[check.loan.renew-twice] its trace on the code", () => {});\n', imports: ["import { fileURLToPath } from \"node:url\";", "import { fileURLToPath } from \"node:url\";\nimport { test as nodeTest } from \"node:test\";"] },
};
function plainBesideTrace(kind, order) {
  const p = copy("example");
  const { line, imports } = PLAIN_KINDS[kind];
  p.edit("example/traces/traces.test.mjs", imports[0], imports[1]);
  p.edit("example/traces/traces.test.mjs", TRACE_LINE, order === "the plain test first" ? line + TRACE_LINE : TRACE_LINE + line);
  p.edit("example/app/library.mjs", "loan.due = addDays(loan.due, RENEW_DAYS);", "loan.due = addDays(loan.due, RENEW_DAYS + 1);");
  return p;
}
for (const kind of Object.keys(PLAIN_KINDS))
  for (const order of ["the plain test first", "the trace first"]) {
    test(`[check.test-report.custom-not-trace] (a) a failed trace and a passing plain test of ${kind} under its title in one file of systemTests, ${order}, are named by the full check with --run as one title registered twice`, () => {
      // The run of the file is where a test of node:test written directly is a case (D-216): the check with --run.
      const r = plainBesideTrace(kind, order).check(["--run"]);
      assert.equal(r.code, 1, r.out);
      assert.match(block(r.out, "registered twice under one title"), /traces\/traces\.test\.mjs: \[check\.loan\.renew-twice\] its trace on the code/, r.out);
    });
    test(`[check.test-report.custom-not-trace] (b) a passing plain test of ${kind} under the title of a failed trace in one file of systemTests, ${order}, is not read as the trace: TEST_UNPROVEN`, () => {
      const p = plainBesideTrace(kind, order);
      const base = p.commit(`a plain test of ${kind} beside a failed trace, ${order}`);
      const out = p.report();
      const tap = readFileSync(join(out, "systemTests", "traces", "traces.test.mjs.tap"), "utf8");
      assert.match(tap, /not ok \d+ - \[check\.loan\.renew-twice\] its trace on the code/);
      assert.match(tap, /\nok \d+ - \[check\.loan\.renew-twice\] its trace on the code/);
      const g = p.check(["--report", out, "--base", base]);
      assert.match(block(g.out, "TEST_UNPROVEN"), /check\.loan\.renew-twice: no test of systemTests that runs its trace on the code ran and passed/, g.out);
    });
  }

// The cases of a file of systemTests from its run (D-216): the full check, with --run, runs each file of systemTests
// and takes its cases from the entries of its TAP report with the registrations of code-traces.mjs, never from the
// text of the file. A title held in a constant and used by checkTest and by a test of node:test written directly, or
// by plainTest and a trace, in both orders, is one title held twice, named; a comment that repeats the title of a
// single trace is no case.
const TITLE_CONST = 'const TITLE = "[check.loan.renew-twice] its trace on the code";\n';
const SHARED_TITLE = {
  "checkTest and a test of node:test": { imports: ["import { fileURLToPath } from \"node:url\";", "import { fileURLToPath } from \"node:url\";\nimport { test as nodeTest } from \"node:test\";"], first: "checkTest(TITLE);\n", second: "nodeTest(TITLE, () => {});\n" },
  "plainTest and a trace": { imports: ["const { codeTests } = globalThis.__ontCheck", "const { codeTests, plainTest } = globalThis.__ontCheck"], first: "checkTest(TITLE);\n", second: "plainTest(TITLE, () => {});\n" },
};
for (const [kind, k] of Object.entries(SHARED_TITLE))
  for (const order of ["in their order", "the other way round"]) {
    test(`[check.test-report.custom-not-trace] a title held in a constant and used by ${kind}, ${order}, in one file of systemTests, is named by the full check with --run as one title held twice`, () => {
      const p = copy("example");
      p.edit("example/traces/traces.test.mjs", k.imports[0], k.imports[1]);
      const both = order === "in their order" ? k.first + k.second : k.second + k.first;
      p.edit("example/traces/traces.test.mjs", TRACE_LINE, TITLE_CONST + both);
      const r = p.check(["--run"]);
      assert.equal(r.code, 1, r.out);
      assert.match(block(r.out, "registered twice under one title"), /traces\/traces\.test\.mjs: \[check\.loan\.renew-twice\] its trace on the code/, r.out);
    });
  }
// A run of a file of systemTests for its cases that fails (the verdicts on the merge of main, task
// enforcement-tests-evidence-rest): the full check with --run names each such file with the error of the run, a
// code that is not 0, no TAP report or one that cannot be read, and never reads the failed run as a file with no
// cases. The runner of node --test is made to fail by options of NODE_OPTIONS that only a runner of tests reads: a
// shard it cannot parse, so that it writes no report, and a second reporter on its output, so that its report cannot
// be read; a file is made to fail by its own code, so that the runner ends with 1 beside a report it can read.
const DISCOVERY_FAILURES = {
  "the runner of the cases fails before any report": { env: { NODE_OPTIONS: "--test-shard=x" }, files: ["traces/traces.test.mjs", "app/oracle.test.mjs"], why: "no TAP report" },
  "the runner of the cases writes a report that cannot be read": { env: { NODE_OPTIONS: "--test-reporter=spec --test-reporter-destination=stdout --test-reporter-destination=stdout" }, files: ["traces/traces.test.mjs", "app/oracle.test.mjs"], why: "no TAP report" },
  "a file of systemTests ends its own run with 2": { edit: ["example/traces/traces.test.mjs", 2], files: ["traces/traces.test.mjs"], why: "ended with 1" },
  "a file of systemTests ends its own run with 1": { edit: ["example/app/oracle.test.mjs", 1], files: ["app/oracle.test.mjs"], why: "ended with 1" },
};
for (const [name, k] of Object.entries(DISCOVERY_FAILURES))
  test(`[check.test-report.custom-not-trace] a run of a file of systemTests for its cases that fails is named by the full check with --run, never read as a file with no cases: ${name}`, () => {
    const p = copy("example");
    if (k.edit) {
      const [file, code] = k.edit;
      const text = readFileSync(join(p.dir, file), "utf8");
      writeFileSync(join(p.dir, file), `if (process.env.ONT_CASES_ONLY) process.exit(${code});\n${text}`);
    }
    const r = p.check(["--run"], k.env ?? {});
    assert.equal(r.code, 1, r.out);
    const b = block(r.out, "files of systemTests whose run for their cases failed");
    for (const f of k.files) assert.match(b, new RegExp(`${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: .*${k.why}`), r.out.slice(-3000));
  });
// The run for the cases in the working directory of the suite run (result round 3 of task
// enforcement-tests-evidence-rest, D-216): a file of systemTests that reads a path relative to the directory the
// check runs from, as the run of the suites runs it, gives its cases to the full check with --run, the configuration
// nested below that directory or at its root.
const CALLER_DIR = {
  "a configuration nested below the directory the check runs from": { cwd: "", config: "example/ont.config.json", read: "example/ontology.md" },
  "a configuration at the root of the directory the check runs from": { cwd: "example", config: "ont.config.json", read: "ontology.md" },
};
for (const [name, k] of Object.entries(CALLER_DIR))
  test(`[check.test-report.custom-not-trace] a file of systemTests that reads a path relative to the directory the check runs from runs for its cases in that directory, as the run of the suites runs it: ${name}`, () => {
    const p = copy("example");
    const file = join(p.dir, "example/traces/traces.test.mjs");
    writeFileSync(file, `import { readFileSync as readFromCaller } from "node:fs";\nreadFromCaller(${JSON.stringify(k.read)}, "utf8");\n${readFileSync(file, "utf8")}`);
    const cwd = join(p.dir, k.cwd);
    const tool = join(p.dir, "tools/ont-check/ont-check.mjs");
    const reports = temp("ont-caller-reports-");
    const suites = spawnSync(process.execPath, [tool, "--config", k.config, "--run-suites", reports], { cwd, encoding: "utf8", env: GIT_ENV });
    assert.match(readFileSync(join(reports, "systemTests", "traces", "traces.test.mjs.tap"), "utf8"), /^# pass [1-9]/m, `${suites.stdout}${suites.stderr}`.slice(-3000));
    const r = spawnSync(process.execPath, [tool, "--config", k.config, "--run"], { cwd, encoding: "utf8", env: GIT_ENV });
    const out = `${r.stdout}${r.stderr}`;
    assert.doesNotMatch(out, /files of systemTests whose run for their cases failed/, out.slice(-3000));
    assert.equal(r.status, 0, out.slice(-3000));
  });

// Only one entry supersedes the entry the tentative split replaces (result round 3 of task
// enforcement-tests-evidence-rest): with D-216 to D-218 of this log in a copy of the templates' log, each accepted
// alone, D-208 is superseded only when D-216 is accepted; accepted alone, D-217 or D-218 leaves D-208 as it is.
for (const accepted of ["D-216", "D-217", "D-218"])
  test(`the entry the split of D-216 replaces is superseded only by D-216 accepted, never by D-217 or D-218 accepted alone: ${accepted} accepted`, () => {
    const log = readFileSync(join(TOP, "decisions.md"), "utf8");
    const entry = (id) => {
      const at = log.indexOf(`### ${id} ·`);
      assert.ok(at >= 0, `decisions.md has ${id}`);
      const next = log.slice(at + 1).search(/\n#{1,3} /);
      return log.slice(at, next < 0 ? undefined : at + 1 + next);
    };
    const p = copy("templates");
    const entries = ["D-208", "D-216", "D-217", "D-218"].map((id) => {
      const text = entry(id).trimEnd();
      return id === accepted ? text.replace(/^- Date: (.*)Status: tentative/m, "- Date: $1Status: accepted\n- Source: a test of the split") : text;
    });
    const t = p.read("decisions.md");
    p.put("decisions.md", t.replace("\n## Open questions", `\n${entries.join("\n\n")}\n\n## Open questions`));
    assert.ok(p.read("decisions.md").includes("### D-218 ·"), "the entries are in the copy's log");
    const r = p.check();
    const waiting = block(r.out, "tentative entries, waiting for the owner's answer");
    if (accepted === "D-216") assert.doesNotMatch(waiting, /D-208 ·/, r.out.slice(-3000));
    else assert.match(waiting, /D-208 ·/, `${accepted} accepted alone supersedes D-208: ${r.out.slice(-3000)}`);
  });
// Two cases of one full title in a file of systemTests at any depth, of any kind, registered or not (task
// enforcement-review-run-wording, items 5 and 6; D-241). One copy of the example holds every combination of the
// kinds of the two cases, a trace, a test with a function of the project's, plainTest and a test of node:test written
// directly, × the depth, at the top of the file or inside a suite one or two levels deep, × the order of the two;
// the registration follows from the kinds, a title of plainTest or of node:test alone being one no trace registers.
// The full check with --run names each of them, by its file and full title, and fails; one case of a title, the
// same title under two other suites, and a comment or a string that repeats a title name nothing.
const DUP_KINDS = {
  trace: (t) => `checkTest(${JSON.stringify(t)});`,
  custom: (t) => `checkTest(${JSON.stringify(t)}, () => {});`,
  plain: (t) => `plainTest(${JSON.stringify(t)}, () => {});`,
  node: (t) => `nodeTest(${JSON.stringify(t)}, () => {});`,
};
// A trace runs the trace of its tag; the others may carry any tag, or none.
const DUP_PAIRS = [["trace", "trace"], ["custom", "trace"], ["custom", "custom"], ["plain", "trace"], ["plain", "plain"], ["node", "trace"], ["node", "node"], ["plain", "node"], ["custom", "node"]];
const DUP_TAG = "[check.loan.due-in-21-days]";
test("[check.trace.title-once] two cases of one full title in a file of systemTests, of every pair of kinds, at the top and one or two suites deep, in both orders, registered or not, are named by the full check with --run; one case, the title under two suites and a repeat in a comment or a string are not", () => {
  const p = copy("example");
  const file = "example/traces/traces.test.mjs";
  p.edit(file, "const { codeTests } = globalThis.__ontCheck", "const { codeTests, plainTest } = globalThis.__ontCheck");
  p.edit(file, 'import { fileURLToPath } from "node:url";', 'import { fileURLToPath } from "node:url";\nimport { describe as nodeSuite, test as nodeTest } from "node:test";');
  const lines = [];
  const named = [];
  let n = 0;
  const inSuites = (depth, body, at) => {
    const names = Array.from({ length: depth }, (_, i) => `suite ${at} level ${i + 1}`);
    let text = body;
    for (const s of [...names].reverse()) text = `nodeSuite(${JSON.stringify(s)}, () => {\n${text}\n});`;
    return { text, names };
  };
  for (const [a, b] of DUP_PAIRS)
    for (const depth of [0, 1, 2])
      for (const order of ["in order", "reversed"]) {
        n++;
        const tagged = a === "trace" || b === "trace" || a === "custom" || b === "custom";
        const title = `${tagged ? `${DUP_TAG} ` : ""}a case held twice, ${a} and ${b}, ${depth} deep, ${order}, ${n}`;
        const [x, y] = order === "in order" ? [a, b] : [b, a];
        const { text, names } = inSuites(depth, `${DUP_KINDS[x](title)}\n${DUP_KINDS[y](title)}`, n);
        lines.push(text);
        named.push([...names, title].join(" > "));
      }
  // What names nothing: one case of each kind at each depth, one title under two suites, and repeats.
  for (const k of Object.keys(DUP_KINDS))
    for (const depth of [0, 1, 2]) lines.push(inSuites(depth, DUP_KINDS[k](`${k === "trace" || k === "custom" ? `${DUP_TAG} ` : ""}a single case, ${k}, ${depth} deep`), `single ${k} ${depth}`).text);
  lines.push('nodeSuite("one suite", () => {\n  nodeTest("a title under two suites", () => {});\n});\nnodeSuite("another suite", () => {\n  nodeTest("a title under two suites", () => {});\n});');
  lines.push(`// ${DUP_TAG} a single case, trace, 0 deep\nconst REPEATED = ${JSON.stringify(`${DUP_TAG} a single case, trace, 0 deep`)};`);
  p.edit(file, TRACE_LINE, `${TRACE_LINE}${lines.join("\n")}\n`);
  const r = p.check(["--run"]);
  assert.equal(r.code, 1, r.out.slice(-3000));
  const b = block(r.out, "registered twice under one title");
  const listed = b.split("\n").slice(1).map((l) => l.trim().replace(/^traces\/traces\.test\.mjs: /, ""));
  assert.deepEqual([...listed].sort(), [...named].sort(), r.out.slice(-3000));
  assert.doesNotMatch(r.out, /files of systemTests whose run for their cases failed/, r.out.slice(-3000));
});

// The report gate on a title held in one constant (D-241): the trace fails on the broken code, and a passing
// plain test, plainTest or a test of node:test written directly, takes its title from the same constant, before the
// trace or after it: the reader of the report takes neither for the trace, TEST_UNPROVEN.
for (const [kind, k] of Object.entries(SHARED_TITLE))
  for (const order of ["in their order", "the other way round"])
    test(`[check.test-report.custom-not-trace] a failed trace whose title a passing test of ${kind} takes from the same constant, ${order}, in one file of systemTests, is TEST_UNPROVEN`, () => {
      const p = copy("example");
      p.edit("example/traces/traces.test.mjs", k.imports[0], k.imports[1]);
      p.edit("example/traces/traces.test.mjs", TRACE_LINE, TITLE_CONST + (order === "in their order" ? k.first + k.second : k.second + k.first));
      p.edit("example/app/library.mjs", "loan.due = addDays(loan.due, RENEW_DAYS);", "loan.due = addDays(loan.due, RENEW_DAYS + 1);");
      const base = p.commit(`a title in one constant, ${kind}, ${order}`);
      const g = p.check(["--report", p.report(), "--base", base]);
      assert.match(block(g.out, "TEST_UNPROVEN"), /check\.loan\.renew-twice: no test of systemTests that runs its trace on the code ran and passed/, g.out.slice(-3000));
    });
test("[check.test-report.custom-not-trace] a comment that repeats the title of a single trace in a file of systemTests is no second case: the full check with --run names nothing", () => {
  const p = copy("example");
  p.edit("example/traces/traces.test.mjs", TRACE_LINE, `// The trace "[check.loan.renew-twice] its trace on the code" runs on the code.\n${TRACE_LINE}`);
  const r = p.check(["--run"]);
  assert.doesNotMatch(r.out, /registered twice under one title/, r.out);
  assert.equal(r.code, 0, r.out);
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
  // The reports of every file, each of a run with no test in it.
  const empty = p.report();
  const emptied = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? emptied(join(d, e.name)) : writeFileSync(join(d, e.name), "TAP version 13\n1..0\n")));
  emptied(empty);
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
  for (const given of ["", join(p.dir, "missing"), passing]) {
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
  assert.match(block(r.out, "REPORT_MISSING"), /no directory of reports is given/);
  r = run(join(p.dir, "missing"));
  assert.equal(r.code, 1, r.out);
  assert.match(block(r.out, "REPORT_MISSING"), /missing is not there/);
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

test("[check.check.row-unreadable] a row of the catalogue that opens a backtick before a check's ID and never closes it, one with no backticks, one indented before its first pipe and one with no final pipe, are named, never skipped; the matrix of its opening pipe, its final pipe and its indentation, through the reader and the full check", async () => {
  const p = copy("templates");
  const tick = "`";
  p.edit("checks.md", "| `check.thing.close-is-clear`", `| ${tick}check.thing.broken | \`action.close\` | an open thing | its owner closes it | it is closed | auto |\n| check.thing.bare | \`action.close\` | an open thing | its owner closes it | it is closed | auto |\n| \`check.thing.close-is-clear\``);
  const r = p.check();
  assert.equal(r.code, 1, r.out);
  const named = block(r.out, "rows of the catalogue that look like a check and give no ID of a check in backticks");
  assert.match(named, /`check\.thing\.broken under/);
  assert.match(named, /check\.thing\.bare under/);
  assert.match(r.out, /^CHECK check\.check\.row-unreadable$/m);
  // The matrix of a row's layout (inv.check-row-readable, D-202): its opening pipe, its final pipe and its
  // indentation, each present or missing, a well-formed ID in each; only the row with both pipes and no
  // indentation is a check, every other is named with what its layout lacks, by the reader and by the full
  // check, never skipped.
  const { parseChecks } = await import("../lib.mjs");
  const rows = [];
  for (const open of [true, false])
    for (const close of [true, false])
      for (const indent of [false, true]) {
        const id = `check.thing.layout-${open ? "o" : "n"}${close ? "c" : "n"}${indent ? "i" : "n"}`;
        const line = `${indent ? "  " : ""}${open ? "| " : ""}\`${id}\` | \`action.close\` | an open thing | its owner closes it | it is closed | auto${close ? " |" : ""}`;
        rows.push({ id, line, plain: open && close && !indent, lacks: [indent && "indented before its first pipe", !open && "with no opening pipe", !close && "with no final pipe"].filter(Boolean) });
      }
  for (const row of rows) {
    const read = parseChecks(`## Thing\n\n| Check | Concepts | GIVEN | WHEN | THEN | Proof |\n| --- | --- | --- | --- | --- | --- |\n${row.line}\n`);
    assert.equal(read.length, row.plain ? 1 : 0, row.line);
    assert.equal(read.unreadable.length, row.plain ? 0 : 1, row.line);
    if (!row.plain) assert.equal(read.unreadable[0], `\`${row.id}\` under "Thing", ${row.lacks.join(", ")}`, row.line);
  }
  p.git("checkout", "--", "checks.md");
  p.edit("checks.md", "| `check.thing.close-is-clear`", `${rows.filter((x) => !x.plain).map((x) => x.line).join("\n")}\n| \`check.thing.close-is-clear\``);
  const full = block(p.check().out, "rows of the catalogue that look like a check and give no ID of a check in backticks");
  for (const row of rows.filter((x) => !x.plain)) assert.ok(full.includes(`\`${row.id}\` under`), `${row.line}\n${full}`);
});
// The judged suite of the example run with a judge that passes every check, its verdicts and screens kept
// outside the repository.
function judgedRun(p, keep, exit = 0) {
  const judge = join(temp("ont-judge-"), "judge.mjs");
  writeFileSync(judge, 'process.stdin.resume(); process.stdin.on("end", () => console.log("PASS the output shows it"));\n');
  const env = { JUDGE: `${process.execPath} ${judge}`, JUDGE_VERDICTS: keep.verdicts, JUDGE_SCREENS: keep.screens };
  const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), "--suite", "example/judged"], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
  assert.equal(r.status, exit, `${r.stdout}${r.stderr}`);
  return env;
}
const judgedTool = (p, mode, env) => {
  const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), mode, "--suite", "example/judged", "--config", "example/ont.config.json"], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const SUITE = ["check.member.limit-refusal-explained", "check.screens.loans-shown", "check.screens.loans-renew-held", "check.screens.loans-renew-exhausted", "check.screens.loans-empty"];

test("[check.manual-run.judged-writer] from the report of a passing judged run on the commit, one sealed record Origin: judged for each judged check; refused with no report of the commit, a run that did not end with 0, a check missing, skipped or failed, a changed file, or a view's check whose own test kept no screen, no judgement of the judge, a FAIL its test ignored, or a screen of another state", () => {
  const p = copy("example");
  const keep = { verdicts: temp("ont-verdicts-"), screens: temp("ont-screens-") };
  const env = judgedRun(p, keep);
  const head = p.git("rev-parse", "HEAD");
  const reportFile = join(keep.verdicts, "reports", `${head}.json`);
  const original = readFileSync(reportFile, "utf8");
  const rep = JSON.parse(original);
  assert.equal(rep.commit, head);
  assert.deepEqual(rep.changed, []);
  assert.deepEqual(rep.captures.map((x) => x.state).sort(), ["empty", "loans", "renew-exhausted", "renew-held"]);
  const withReport = (fn) => {
    const r = JSON.parse(original);
    fn(r);
    writeFileSync(reportFile, JSON.stringify(r));
  };
  // A check of the suite missing, skipped or failed in the report.
  withReport((r) => (r.tests = r.tests.filter((t) => !t.name.startsWith("[check.screens.loans-empty]"))));
  assert.match(judgedTool(p, "record", env).out, /check\.screens\.loans-empty: no test of it in the report/);
  withReport((r) => r.tests.forEach((t) => t.name.startsWith("[check.member.limit-refusal-explained]") && (t.state = "skip")));
  assert.match(judgedTool(p, "record", env).out, /check\.member\.limit-refusal-explained: skipped or marked todo/);
  withReport((r) => r.tests.forEach((t) => t.name.startsWith("[check.screens.loans-shown]") && (t.state = "fail")));
  assert.match(judgedTool(p, "record", env).out, /check\.screens\.loans-shown: failed in the report/);
  // The judgement of a check of no view: absent, or FAIL though its test passed.
  withReport((r) => (r.judged = r.judged.filter((j) => j.check !== "check.member.limit-refusal-explained")));
  assert.match(judgedTool(p, "record", env).out, /check\.member\.limit-refusal-explained: no judgement of the judge in the run/);
  withReport((r) => r.judged.forEach((j) => j.check === "check.member.limit-refusal-explained" && (j.verdict = "FAIL")));
  assert.match(judgedTool(p, "record", env).out, /check\.member\.limit-refusal-explained: the judge answered FAIL in the run/);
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

// A judged check by a passing test, never by a suite (D-216): the judged test of the refusal written as a tagged
// suite with no test, whose callback calls the judge, which answers PASS; on each Node.js, the run of the judged
// suite ends with 0 and the writer of its records names no test of the check and writes no record.
test("[check.test-report.suite-proves-nothing] a judged check whose judged test is a tagged suite with no test, the judge answering PASS in its callback, gets no record of a judged run, on each Node.js", () => {
  for (const bin of NODES) {
    const p = copy("example");
    p.edit("example/judged/library.judged.mjs", 'import { test } from "node:test";', 'import { describe, test } from "node:test";');
    p.edit("example/judged/library.judged.mjs", 'test("[check.member.limit-refusal-explained] a refusal at the borrow limit says why", { skip }, () => {', 'describe("[check.member.limit-refusal-explained] a refusal at the borrow limit says why", () => {');
    p.commit("the judged test as a suite");
    const keep = { verdicts: temp("ont-verdicts-"), screens: temp("ont-screens-") };
    const judgeCmd = join(temp("ont-judge-"), "judge.mjs");
    writeFileSync(judgeCmd, 'process.stdin.resume(); process.stdin.on("end", () => console.log("PASS the output shows it"));\n');
    const env = { ...GIT_ENV, JUDGE: `${bin} ${judgeCmd}`, JUDGE_VERDICTS: keep.verdicts, JUDGE_SCREENS: keep.screens };
    const ran = spawnSync(bin, [join(p.dir, "tools/ont-check/judge.mjs"), "--suite", "example/judged"], { cwd: p.dir, encoding: "utf8", env });
    assert.equal(ran.status, 0, `${bin}: ${ran.stdout}${ran.stderr}`);
    const rep = JSON.parse(readFileSync(join(keep.verdicts, "reports", `${p.git("rev-parse", "HEAD")}.json`), "utf8"));
    assert.ok(rep.judged.some((j) => j.check === "check.member.limit-refusal-explained" && j.verdict === "PASS"), bin);
    const rec = spawnSync(bin, [join(p.dir, "tools/ont-check/judge.mjs"), "record", "--suite", "example/judged", "--config", "example/ont.config.json"], { cwd: p.dir, encoding: "utf8", env });
    assert.notEqual(rec.status, 0, `${bin}: ${rec.stdout}`);
    assert.match(`${rec.stdout}${rec.stderr}`, /check\.member\.limit-refusal-explained: no test of it in the report/, bin);
    assert.ok(!existsSync(join(p.dir, "example/verify/runs")) || !readdirSync(join(p.dir, "example/verify/runs")).some((f) => f.includes("limit-refusal-explained")), bin);
  }
});

// The matrix of a judged record (rule.screens-kept, action.record-judged-runs, D-202): the judgement of a
// check of a view, absent, FAIL or PASS, × its screen, of its own state as the suite names it, of another
// state, or absent, × the capture, by this run or older, a file kept from before that this run did not
// capture, through the writer of the records: a record only for a PASS, a screen of its own state and a
// capture of this run.
test("[check.manual-run.judged-writer] the matrix of a judged record: the judgement absent, FAIL or PASS, the screen of its own state, of another state or absent, and its capture by this run or older, through the writer", () => {
  const p = copy("example");
  const keep = { verdicts: temp("ont-verdicts-"), screens: temp("ont-screens-") };
  const env = judgedRun(p, keep);
  const reportFile = join(keep.verdicts, "reports", `${p.git("rev-parse", "HEAD")}.json`);
  const original = JSON.parse(readFileSync(reportFile, "utf8"));
  const CHECK = "check.screens.loans-renew-held";
  const judgedOf = original.judged.find((j) => j.check === CHECK);
  const ownCapture = original.captures.find((x) => x.state === "renew-held");
  const ownText = readFileSync(join(keep.screens, ownCapture.capture), "utf8");
  let n = 0;
  for (const judgement of ["absent", "FAIL", "PASS"])
    for (const screen of ["own state", "another state", "absent"])
      for (const capture of ["this run", "older"]) {
        n++;
        const r = structuredClone(original);
        r.judged = r.judged.filter((j) => j.check !== CHECK);
        if (judgement !== "absent") r.judged.push({ ...judgedOf, verdict: judgement });
        r.captures = r.captures.filter((x) => x.state !== "renew-held");
        // The screen of the check's output, saved under its own state, under another state, or not at all.
        const name = screen === "own state" ? ownCapture.capture : ownCapture.capture.replace("-renew-held.", "-held-for-another.");
        for (const f of readdirSync(keep.screens)) if (f.includes("-renew-held.") || f.includes("-held-for-another.")) rmSync(join(keep.screens, f));
        if (screen !== "absent") {
          writeFileSync(join(keep.screens, name), ownText);
          if (capture === "this run") r.captures.push({ ...ownCapture, capture: name, state: screen === "own state" ? "renew-held" : "held-for-another" });
        }
        writeFileSync(reportFile, JSON.stringify(r));
        const out = judgedTool(p, "record", env).out;
        const where = `${judgement}, ${screen}, ${capture}`;
        const ok = judgement === "PASS" && screen === "own state" && capture === "this run";
        assert.equal(new RegExp(`${CHECK.replace(/\./g, "\\.")}: `).test(out), !ok, `${where}\n${out}`);
        if (!ok && judgement === "PASS") assert.match(out, /check\.screens\.loans-renew-held: no screen of view\.member\.loans in its state renew-held, captured by this run, shows the output its judge judged/, where);
        rmSync(join(p.dir, "example/verify/runs"), { recursive: true, force: true });
      }
  assert.equal(n, 18);
});

// The command's own exit (D-202): the judge passes every judged check of the suite, an untagged helper test of
// the suite is skipped, so that the command test:judged refuses the run and ends with 1 while node --test
// ended with 0; the writer writes no record.
test("[check.manual-run.judged-writer] a judged run whose command ended with 1, every judged check passing and an untagged helper test skipped, writes no record", () => {
  const p = copy("example");
  p.edit("example/judged/library.judged.mjs", 'const CHECKS = fileURLToPath(new URL("../checks.md", import.meta.url));', 'const CHECKS = fileURLToPath(new URL("../checks.md", import.meta.url));\ntest.skip("a helper of the judged tests", () => {});');
  p.commit("a helper skipped");
  const keep = { verdicts: temp("ont-verdicts-"), screens: temp("ont-screens-") };
  const env = judgedRun(p, keep, 1);
  const rep = JSON.parse(readFileSync(join(keep.verdicts, "reports", `${p.git("rev-parse", "HEAD")}.json`), "utf8"));
  assert.equal(rep.status, 0);
  assert.equal(rep.exit, 1);
  assert.ok(SUITE.every((c) => rep.judged.some((j) => j.check === c && j.verdict === "PASS")), JSON.stringify(rep.judged));
  const r = judgedTool(p, "record", env);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /the command test:judged ended with 1, not 0/);
  assert.ok(!existsSync(join(p.dir, "example/verify/runs")) || !readdirSync(join(p.dir, "example/verify/runs")).length);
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
  // The table of verdicts of the change from the base: every listed check a pass but those given; a pass of a
  // check of run by default shows its run, its way and the place of its evidence (D-240).
  const record = (from, given) => {
    const r = tool(["--review", from, "--json"]);
    const checks = JSON.parse(r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks;
    const listed = checks.map((c) => c.id);
    const ofRun = new Set(checks.filter((c) => c.proof === "run").map((c) => c.id));
    const rows = listed.map((id) => (given[id] || !ofRun.has(id) ? `| ${id} | ${given[id]?.[0] ?? "pass"} | ${given[id]?.[1] ?? "read the change"} |` : `| ${id} | pass | the run log of ${id}, 2026-12-03, kept outside | | product |`));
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
  // A run clears it once main holds its record (D-202): written and committed on a branch, it is not yet
  // main's, and the check stays due; merged, it is cleared.
  p.git("checkout", "-q", "-b", "work");
  assert.equal(tool(["--run-start", RUN_CHECK]).code, 0);
  const ran = tool(["--run-record", RUN_CHECK, "--verdict", "pass", "--performer", "agent", "--by", "an agent", "--way", "product", "--evidence", `the run log of ${RUN_CHECK}, 2026-12-03, kept outside`]);
  assert.equal(ran.code, 0, ran.out);
  assert.ok(due().includes(RUN_CHECK));
  p.commit("the run");
  assert.ok(due().includes(RUN_CHECK), "a run on a branch, not merged, clears nothing");
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--ff-only", "work");
  assert.equal(due(), "");
});

// The records of the debt are read from the tree of main's commit, whatever the checkout holds (D-202): a
// checkout behind main, which lacks the not-run main holds, shows it due; one that holds the not-run but
// lacks the run that cleared it on main shows nothing due.
test("[check.manual-run.run-due] a checkout that lacks a not-run merged on main shows it due, and one that lacks the run that cleared it on main shows nothing due", () => {
  const { p, base, record, due, define } = runDue();
  define("Close a thing. It cannot be reopened.", "Close a thing; it cannot be reopened.");
  const defined = p.commit("the definition of the action");
  record(base, { [RUN_CHECK]: ["not run", "no product to run it on yet"] });
  const putOff = p.commit("the verdicts");
  const behind = (commit) => {
    const tree = join(temp("ont-behind-"), "t");
    p.git("worktree", "add", "-q", "--detach", tree, commit);
    const r = spawnSync(process.execPath, [join(tree, "tools/ont-check/ont-check.mjs"), "--config", join(tree, "ont.config.json")], { cwd: tree, encoding: "utf8", env: GIT_ENV });
    return block(`${r.stdout}${r.stderr}`, "checks of run due before a release");
  };
  // Main holds the not-run; the checkout of the definition's commit has no record of it.
  assert.ok(behind(defined).includes(RUN_CHECK), "a not-run merged on main counts though the checkout lacks it");
  // Main then holds the run that clears it; the checkout of the not-run's commit lacks that run.
  assert.equal(p.check(["--run-start", RUN_CHECK]).code, 0);
  const ran = p.check(["--run-record", RUN_CHECK, "--verdict", "pass", "--performer", "agent", "--by", "an agent", "--way", "product", "--evidence", `the run log of ${RUN_CHECK}, 2026-12-03, kept outside`]);
  assert.equal(ran.code, 0, ran.out);
  p.commit("the run");
  assert.equal(due(), "");
  assert.equal(behind(putOff), "", "the run main holds clears the debt though the checkout lacks it");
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

// ── The tests of the fixes through done.mjs (item 2, version 6 of the statement, D-202) ───────────────
// A task t of a goal g, its statement approved by a clean round, on the templates with the tool; its work,
// done and the verdicts of its list; round C with a finding and the condition confirmed, its fix, done and
// its verdicts; the narrow round with the finding "a slip"; its fix; and the one issue of verdicts with the
// record of fixes round.mjs fixes writes from the lines given, as verdicts-gate.test.mjs builds it.
const SHARED = 'test.skip("the shared part of the slip, skipped", () => {});\ntest("an outer test", async (t) => {\n  await t.test("the shared part of the slip, inside", () => {});\n});\n';
const FIX_FILE = `import { test } from "node:test";\ntest("[check.thing.close] the fix of the slip holds", () => {});\ntest.skip("a skipped fix of the slip", () => {});\ntest("a failing fix of the slip", () => { throw new Error("fails on purpose"); });\ntest("a parent of the fix", async (t) => {\n  await t.test("the subtest of the slip holds", () => {});\n});\n${SHARED}`;
function narrowedTask(tests, files = {}) {
  const dir = temp("ont-done-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const put = (f, text) => {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  };
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (m) => (git("add", "-A"), git("commit", "-q", "--allow-empty", "-m", m), git("rev-parse", "HEAD"));
  const tool = (script, args, env = {}) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check", script), ...args, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const fileOf = (text) => {
    const f = join(temp("ont-done-file-"), "f.txt");
    writeFileSync(f, text);
    return f;
  };
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  Object.assign(cfg, { reviewRounds: { dir: "reviews/rounds" }, taskRecords: { dir: "reviews/tasks" }, verdicts: { dir: "reviews/runs" }, records: { latinOnly: true, sealsFrom: true }, spend: { fromLogs: false }, goals: { g: ["t"] }, statements: { todoHeadings: ["What to do"] } });
  put("ont.config.json", JSON.stringify(cfg, null, 2));
  for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs"]) put(`${d}/.keep`, "");
  put("app/work.mjs", "// ont: ent.thing\nexport const work = 1;\n");
  put("app/fix.test.mjs", FIX_FILE);
  for (const [f, text] of Object.entries(files)) put(f, text);
  git("init", "-q", "-b", "main");
  commit("main");
  git("checkout", "-q", "-b", "task");
  const st = join(temp("ont-done-statement-"), "statement.md");
  writeFileSync(st, "# A statement\n\n## What to do\n\n1. one\n\nGate-paths: tools/ont-check/\nDone-when: true\nGoal: g\nBudget-new-input: 100000000\nBudget-output: 100000000\nBudget-reserve: 1.5\n");
  const brief = (out) => out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Budget-new-input|Budget-output|Budget-reserve|Gate-paths|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
  const verdicts = (from) => {
    const r = tool("ont-check.mjs", ["--review", from, "--json"]);
    // A pass of a check of run shows its run, its way and the place of its evidence (D-240).
    const checks = JSON.parse(r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks;
    const rows = checks.map((c) => (c.proof === "run" ? `| ${c.id} | pass | the run log of ${c.id}, 2026-12-03, kept outside | | product |` : `| ${c.id} | pass | read the change |`));
    const w = tool("ont-check.mjs", ["--review", from, "--record", fileOf(`By: reviewer (other)\n\n${rows.join("\n")}\n`)]);
    assert.equal(w.code, 0, w.out);
  };
  const round = (step, rest, triage = null) => {
    const b = tool("round.mjs", ["brief", "t", "--step", step, "--statement", st]);
    assert.equal(b.code, 0, b.out);
    if (/^Round-checks: /m.test(b.out)) verdicts("main");
    const r = tool("round.mjs", ["record", "t", "--from", fileOf(`${brief(b.out)}\n${rest}\n`), ...(triage ? ["--triage", fileOf(triage)] : [])]);
    assert.equal(r.code, 0, r.out);
    return commit(`a round of the ${step}`);
  };
  const work = (line) => (put("app/work.mjs", `${readFileSync(join(dir, "app/work.mjs"), "utf8")}${line}`), commit("the work"));
  const done = () => {
    const d = tool("done.mjs", ["t", "--statement", st]);
    assert.equal(d.code, 0, d.out);
    commit("done");
  };
  round("statement", "By: m (p)");
  work("export const more = 1;\n");
  done();
  verdicts("main");
  commit("the verdicts");
  round("result", "By: m (p)\n\n| a gap | important | change |\n\nCondition: holds\nAcceptance: clean", "a gap · usual path: the work\n");
  work("export const gapFixed = 1;\n");
  done();
  verdicts("main");
  commit("the verdicts of the fix");
  round("result", "By: m (p)\n\n| a slip | important | change |\n\nCondition: holds\nAcceptance: clean", "a slip · usual path: the work\n");
  work("export const slipFixed = 1;\n");
  const narrowFile = readdirSync(join(dir, "reviews/rounds")).find((f) => /-t-result-narrow-1\.md$/.test(f));
  const narrow = readFileSync(join(dir, "reviews/rounds", narrowFile), "utf8").match(/^Commits: (?:\S+\.\.)?(\S+)$/m)[1];
  verdicts(narrow);
  const issue = git("rev-parse", "HEAD");
  commit("the issue of verdicts");
  const fx = tool("round.mjs", ["fixes", "t", "--round", narrowFile, "--issue", issue, "--from", fileOf(tests)]);
  // Since D-210 the narrow round with a finding left is first the question of its outcomes, and done.mjs
  // refuses under it; the owner's answer to its gate lifts the question and leaves the range of fixes as it
  // is, so done.mjs runs the tests of its fixes as below.
  const refused = tool("done.mjs", ["t", "--statement", st]);
  assert.notEqual(refused.code, 0, refused.out);
  assert.match(refused.out, /no round and no fixes follow \(D-210\)/);
  const reg = temp("ont-done-registry-");
  writeFileSync(join(reg, "entries.json"), JSON.stringify({ 90: { question: `Task t: the gate of ${narrowFile}`, options: [{ key: "a", meaning: "answer" }], answer: { by: "owner", date: "2026-12-02", option: "a" } } }));
  writeFileSync(join(reg, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(reg, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
  const a = tool("approve.mjs", ["t", "--statement", st, "--english", fileOf("yes"), "--question", "90", "--kind", "gate", "--round", narrowFile], { ONT_REGISTRY_CMD: `${process.execPath} ${join(reg, "registry.mjs")}` });
  assert.equal(a.code, 0, a.out);
  commit("the owner's answer to the gate of the narrow round");
  return { dir, st, tool, fx };
}

// The test a record of fixes names by a part of its name, as round.mjs fixes writes it, through done.mjs
// (D-202): skipped or failed, done refuses and writes no record; passed, done is written with it under
// Fix-tests:, as is a passed subtest whose name alone holds the part; the report gate takes the same rule.
test("[check.task-result.fix-tests] done.mjs runs the test a record of fixes names by a part of its name: a part whose test is skipped or fails is refused, and the same part of a passing test, or of a passing subtest, writes done", () => {
  for (const [part, why] of [["skipped fix of the slip", /skipped fix of the slip: skipped/], ["failing fix of the slip", /failing fix of the slip: failed/], ["fix that is not there", /fix that is not there: /]]) {
    const { st, tool, fx, dir } = narrowedTask(`a slip · app/fix.test.mjs · ${part}\n`);
    if (part === "fix that is not there") {
      // round.mjs fixes refuses a part its file does not hold: no record of fixes, done refuses for the issue.
      assert.notEqual(fx.code, 0, fx.out);
      continue;
    }
    assert.equal(fx.code, 0, fx.out);
    const d = tool("done.mjs", ["t", "--statement", st]);
    assert.notEqual(d.code, 0, d.out);
    assert.match(d.out, why);
    assert.ok(!readdirSync(join(dir, "reviews/tasks")).filter((f) => /-done/.test(f)).some((f) => /Fix-tests:/.test(readFileSync(join(dir, "reviews/tasks", f), "utf8"))));
  }
  for (const part of ["fix of the slip holds", "subtest of the slip holds"]) {
    const { st, tool, fx, dir } = narrowedTask(`a slip · app/fix.test.mjs · ${part}\n`);
    assert.equal(fx.code, 0, fx.out);
    assert.match(readFileSync(join(dir, "reviews/tasks", readdirSync(join(dir, "reviews/tasks")).find((f) => /-fixes\.md$/.test(f))), "utf8"), new RegExp(`- a slip · app/fix\\.test\\.mjs · ${part}$`, "m"));
    const d = tool("done.mjs", ["t", "--statement", st]);
    assert.equal(d.code, 0, d.out);
    const record = readFileSync(join(dir, "reviews/tasks", readdirSync(join(dir, "reviews/tasks")).filter((f) => /-done/.test(f)).sort().at(-1)), "utf8");
    assert.match(record, new RegExp(`^Fix-tests:\n- app/fix\\.test\\.mjs · ${part} · passed$`, "m"), d.out);
  }
});

// One decider of the test of a fix (D-202): a part held by a skipped top-level test and by a passing subtest
// under a parent of another name is passed by done.mjs, from a run of the whole file, and by the report gate,
// by the same function, on whichever Node.js runs the tests.
test("[check.task-result.fix-tests] a part held by a skipped top-level test and by a passing subtest under a parent of another name is passed alike by done.mjs and by the report gate", () => {
  const PART_SHARED = "shared part of the slip";
  const { st, tool, fx, dir } = narrowedTask(`a slip · app/fix.test.mjs · ${PART_SHARED}\n`);
  assert.equal(fx.code, 0, fx.out);
  const d = tool("done.mjs", ["t", "--statement", st]);
  assert.equal(d.code, 0, d.out);
  const record = readFileSync(join(dir, "reviews/tasks", readdirSync(join(dir, "reviews/tasks")).filter((f) => /-done/.test(f)).sort().at(-1)), "utf8");
  assert.match(record, /^Fix-tests:\n- app\/fix\.test\.mjs · shared part of the slip · passed$/m);
  // The report gate on the same file in the example's unit suite.
  const p = copy("example");
  p.config((c) => (c.taskRecords = { dir: "records" }));
  const before = p.commit("the records of tasks");
  p.put("example/app/shared.test.mjs", `import { test } from "node:test";\n${SHARED}`);
  p.put("example/records/20261101T100000Z-t-fixes.md", ["Record: fixes", "Task: t", "Round: 20261101T090000Z-t-result-1.md", "Time: 2026-11-01T10:00:00Z", "Tests:", `- a gap · example/app/shared.test.mjs · ${PART_SHARED}`, ""].join("\n"));
  const r = p.check(["--report", p.report(), "--base", before]);
  assert.doesNotMatch(r.out, /shared part of the slip: the test of a fix/, r.out);
  assert.equal(r.code, 0, r.out);
});

// One reader of a file's report (D-202): the test node --test names after a file with no test is dropped by
// lib.mjs's reportTests for every consumer, so that a part only the file's name holds is not found by
// done.mjs nor by the report gate.
const NAMED = 'app/the-slip-holds.test.mjs';
test("[check.task-result.fix-tests] a part only the name of a file with no test holds is not found by done.mjs nor by the report gate", () => {
  const { st, tool, fx } = narrowedTask(`a slip · ${NAMED} · the-slip-holds\n`, { [NAMED]: "// the-slip-holds is all this file holds.\n" });
  assert.equal(fx.code, 0, fx.out);
  const d = tool("done.mjs", ["t", "--statement", st]);
  assert.notEqual(d.code, 0, d.out);
  assert.match(d.out, /app\/the-slip-holds\.test\.mjs · the-slip-holds: not found in a run of its file/);
  const p = copy("example");
  p.config((c) => (c.taskRecords = { dir: "records" }));
  const before = p.commit("the records of tasks");
  p.put(`example/${NAMED}`, "// the-slip-holds is all this file holds.\n");
  p.put("example/records/20261101T100000Z-t-fixes.md", ["Record: fixes", "Task: t", "Round: 20261101T090000Z-t-result-1.md", "Time: 2026-11-01T10:00:00Z", "Tests:", `- a gap · example/${NAMED} · the-slip-holds`, ""].join("\n"));
  const r = p.check(["--report", p.report(), "--base", before]);
  assert.match(block(r.out, "TEST_UNPROVEN"), /the-slip-holds\.test\.mjs · the-slip-holds: the test of a fix of .*, which did not run and pass in the report of its file/);
  assert.match(block(r.out, "SUITE_EMPTY"), /app\/the-slip-holds\.test\.mjs \(unit suite\)/);
});

// The same report through the report gate and through done.mjs (D-202): each part of the matrix of round 3,
// the state of a test, passed, skipped, todo or failed, × no parent, a parent that fails after it passed, or
// the part on a parent that fails after its child, written in one file; done.mjs refuses exactly the parts the
// gate names, from one run of the same file.
const MATRIX_FILE = (() => {
  const body = (state) => ({ pass: "() => {}", skip: "{ skip: true }, () => {}", todo: "{ todo: true }, () => {}", fail: '() => { throw new Error("fails on purpose"); }' })[state];
  const lines = ['import { test } from "node:test";'];
  const parts = [];
  for (const state of ["pass", "skip", "todo", "fail"])
    for (const parent of ["none", "failing parent", "part on a failing parent"]) {
      const part = `matrix part ${state} ${parent.replaceAll(" ", "-")}`;
      parts.push(part);
      if (parent === "none") lines.push(`test(${JSON.stringify(part)}, ${body(state)});`);
      if (parent === "failing parent") lines.push(`test("around ${state}", async (t) => {\n  await t.test(${JSON.stringify(part)}, ${body(state)});\n  throw new Error("the parent fails after its child");\n});`);
      if (parent === "part on a failing parent") lines.push(`test(${JSON.stringify(part)}, async (t) => {\n  await t.test("a child of ${state}", ${body(state)});\n  throw new Error("the parent fails after its child");\n});`);
    }
  return { text: `${lines.join("\n")}\n`, parts };
})();
test("[check.task-result.fix-tests] the same report through the report gate and through done.mjs gives the same state for every part of the matrix of round 3", () => {
  const { st, tool, fx } = narrowedTask(MATRIX_FILE.parts.map((x) => `a slip · app/matrix.test.mjs · ${x}`).join("\n") + "\n", { "app/matrix.test.mjs": MATRIX_FILE.text });
  assert.equal(fx.code, 0, fx.out);
  const d = tool("done.mjs", ["t", "--statement", st]);
  const byDone = new Set([...d.out.matchAll(/app\/matrix\.test\.mjs · (matrix part [a-z-]+ [a-z-]+): (?:not found|failed|skipped|marked todo)/g)].map((m) => m[1]));
  const p = copy("example");
  p.config((c) => (c.taskRecords = { dir: "records" }));
  const before = p.commit("the records of tasks");
  p.put("example/app/matrix.test.mjs", MATRIX_FILE.text);
  p.put("example/records/20261101T100000Z-t-fixes.md", ["Record: fixes", "Task: t", "Round: 20261101T090000Z-t-result-1.md", "Time: 2026-11-01T10:00:00Z", "Tests:", ...MATRIX_FILE.parts.map((x) => `- a gap · example/app/matrix.test.mjs · ${x}`), ""].join("\n"));
  const r = p.check(["--report", p.report(), "--base", before]);
  const byGate = new Set([...block(r.out, "TEST_UNPROVEN").matchAll(/matrix\.test\.mjs · (matrix part [a-z-]+ [a-z-]+): the test of a fix/g)].map((m) => m[1]));
  // Only a passing test, with no parent or as the passing child of a failing parent, passes.
  const passed = MATRIX_FILE.parts.filter((x) => !byGate.has(x));
  assert.deepEqual(passed, ["matrix part pass none", "matrix part pass failing-parent"]);
  assert.deepEqual([...byDone].sort(), [...byGate].sort(), d.out);
});

// done.mjs reads the same reader (D-216): a part of the name of a tagged suite with no test, or whose only test is
// skipped, is refused; the part of the name of a suite with a passing test is passed by that test.
const SUITE_FIXES = 'import { describe, it } from "node:test";\ndescribe("empty suite of the slip", () => {});\ndescribe("skipped suite of the slip", () => {\n  it("the slip", { skip: true }, () => {});\n});\ndescribe("passing suite of the slip", () => {\n  it("the slip", () => {});\n});\n';
test("[check.test-report.suite-proves-nothing] done.mjs refuses the test of a fix named by a suite with no test or whose only test is skipped, and passes one named by a suite with a passing test", () => {
  let { st, tool, fx } = narrowedTask("a slip · app/suites.test.mjs · empty suite of the slip\na slip · app/suites.test.mjs · skipped suite of the slip\n", { "app/suites.test.mjs": SUITE_FIXES });
  assert.equal(fx.code, 0, fx.out);
  const d = tool("done.mjs", ["t", "--statement", st]);
  assert.notEqual(d.code, 0, d.out);
  assert.match(d.out, /empty suite of the slip: not found in a run of its file/);
  assert.match(d.out, /skipped suite of the slip: skipped/);
  ({ st, tool, fx } = narrowedTask("a slip · app/suites.test.mjs · passing suite of the slip\n", { "app/suites.test.mjs": SUITE_FIXES }));
  assert.equal(fx.code, 0, fx.out);
  const ok = tool("done.mjs", ["t", "--statement", st]);
  assert.equal(ok.code, 0, ok.out);
});

// ── The table of the audit rows (item 8) ─────────────────────────────────────────────────────────────
// audit-selection.json holds a row for each of the 105 audit rows that issue 0022 names: its gap verbatim,
// each usual trigger of the gap with its fixtures, and the marks and waits of the rest. Each fixture is
// run here on a copy of this repository: its edit is held by its command with its diagnostic, and its
// usual-path edit leaves that command green. The fixtures run concurrently, each in its own copy.
import { spawn } from "node:child_process";
import { availableParallelism, loadavg } from "node:os";
import { outsideRecord } from "../manual-runs.mjs";
import { isGatePath } from "../merge-gate.mjs";
import { sealed } from "../seal.mjs";

const AUDIT = JSON.parse(readFileSync(join(TOOLS, "test/audit-selection.json"), "utf8"));
const COMMANDS = { a: "the root's --review and the guard", b: "the required full ont-check", c: "ont-check --report", d: "ont-check --mutate" };
const ROOT_PATHS = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8")).mergeGate.paths;
// The automatic checks of the approach's catalogue, which the full check names on its lines CHECK (D-202).
const ROOT_CHECKS = readFileSync(join(TOP, "checks.md"), "utf8").split("\n").map((l) => l.match(/^\|\s*`(check\.[a-z0-9.-]+)`\s*\|.*\|\s*(auto|judged|review|run)\s*\|/)).filter(Boolean);
const ROOT_AUTO = new Set(ROOT_CHECKS.filter((m) => m[2] === "auto").map((m) => m[1]));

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
const CARRIED_ROW_FRAME = "910d329e17f154b6cdec7d7bd8a70031da2394cc0e7badb0df414f3cae224e2f";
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

// The obligations of a configuration kept (inv.required-classes-kept, derived.config-obligations, D-202): on
// the configuration of the approach and of the templates, each of four edits takes an obligation of the base
// away, a class out of checks.require, the whole section checks, the last suite and the whole key testReport,
// and each is named under the one error, whatever the shape the edit left; the same configuration passes.
const EDITS = [
  ["a class out of checks.require", (c) => c.checks.require.pop(), (c) => `a check of every ${c.checks.require.at(-1)}, under checks.require`],
  ["the whole section checks", (c) => delete c.checks, (c) => `a check of every ${c.checks.require[0]}, under checks.require`],
  ["the last suite", (c) => (c.testSuites = []), () => "the proof of the automatic checks by the report of the run of the tests"],
  ["the whole key testReport", (c) => delete c.testReport, () => "the gate of the report, testReport"],
];
const LOST = "gives, and this one no longer does, however the edit took them away (inv.required-classes-kept)";
test("[check.check.required-kept] each of four edits that takes an obligation of the base away, a class out of checks.require, the whole section checks, the last suite and the whole key testReport, is named and fails on the configuration of the approach and of the templates; the same configuration passes", async () => {
  const lostIn = (out) => {
    const lines = out.split("\n");
    const at = lines.findIndex((l) => l.startsWith("ERROR · obligations the configuration at the base") && l.includes(LOST));
    if (at < 0) return null;
    let end = at + 1;
    while (end < lines.length && lines[end].startsWith("  ")) end++;
    return { items: lines.slice(at + 1, end).map((l) => l.trim()), held: lines[end] === "CHECK check.check.required-kept" };
  };
  // The templates.
  const p = copy("templates");
  const base = p.git("rev-parse", "HEAD");
  assert.equal(lostIn(p.check(["--base", base]).out), null);
  const was = JSON.parse(p.read("ont.config.json"));
  for (const [what, edit, item] of EDITS) {
    p.config(edit);
    const r = p.check(["--base", base]);
    p.git("checkout", "-q", "--", ".");
    const lost = lostIn(r.out);
    assert.equal(r.code, 1, `${what}: ${r.out}`);
    assert.ok(lost?.items.includes(item(was)) && lost.held, `the templates, ${what}: ${r.out}`);
  }
  // The approach's own configuration, on a copy of this repository whose main is the base.
  const dir = await copyOfRoot();
  const file = join(dir, "ont.config.json");
  const text = readFileSync(file, "utf8");
  const root = JSON.parse(text);
  assert.equal(lostIn((await ontCheck(dir, "ont.config.json", ["--base", "main"])).out), null);
  for (const [what, edit, item] of EDITS) {
    const c = JSON.parse(text);
    edit(c);
    writeFileSync(file, `${JSON.stringify(c, null, 2)}\n`);
    const r = await ontCheck(dir, "ont.config.json", ["--base", "main"]);
    writeFileSync(file, text);
    const lost = lostIn(r.out);
    assert.notEqual(r.code, 0, `${what}: ${r.out}`);
    assert.ok(lost?.items.includes(item(root)) && lost.held, `the approach, ${what}: ${r.out.slice(-3000)}`);
  }
});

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

test("[check.agent-rules.audit-rows-held] the table of the audit rows: its IDs are the 105 of issue 0022, each trigger is a quote of its gap held by its fixtures, each mark and wait quotes its gap, and its texts are English with no path of a machine; a mark of a step that is an edit of a diff is refused", () => {
  const ids = ticketIds();
  assert.equal(ids.length, 105);
  assert.deepEqual(AUDIT.rows.map((r) => r.id).sort(), [...ids].sort());
  assert.deepEqual(AUDIT.rows.flatMap(rowProblems), []);
  // A row whose usual trigger, an edit of a diff, has a mark and no fixture is refused, as the write out of
  // type and the shipped vocabulary were before (D-202); so are a fixture of b that names the label of its
  // error, not its check, and a mark of a trigger that has fixtures.
  const gap = "A form writes out of type on a path that no trace takes.";
  const mark = { quote: "A form writes out of type on a path that no trace takes", mechanism: "Not held.", tests: [], proves: "nothing", doesNotProve: "that a form writes in type" };
  assert.match(rowProblems({ id: "inv.x", gap, marks: [mark] }).join("\n"), /a mark that says no step that is not an edit of a diff/);
  const fx = { command: "b", exercises: "Adds a second row with the ID of a check to the catalogue.", config: "example/ont.config.json", edit: [{ file: "x", append: "y" }], usual: [{ file: "x", append: "z" }], diagnostic: ["duplicate checks in the catalogue", "check.hold.cancel"] };
  assert.match(rowProblems({ id: "inv.x", gap, triggers: [{ quote: mark.quote, fixtures: [fx] }] }).join("\n"), /not the ID of an automatic check/);
  assert.match(rowProblems({ id: "inv.x", gap, triggers: [{ quote: mark.quote, fixtures: [{ ...fx, diagnostic: ["check.check.duplicate", "x"] }] }], marks: [{ ...mark, noEdit: "a run on a live product" }] }).join("\n"), /a mark of a trigger its fixtures hold/);
  // noEdit is of the closed list (D-202): a mark or a wait with any other text is refused; a wait the statement
  // names may say the later task that makes its step, and only that task.
  assert.match(rowProblems({ id: "inv.x", gap, marks: [{ ...mark, noEdit: "not an edit, as the row says" }] }).join("\n"), /a mark whose noEdit is not of the closed list/);
  // A fixture says how its edit performs its trigger (D-216): one with no sentence on exercises is refused.
  const { exercises, ...bare } = empty0();
  assert.match(rowProblems({ id: "inv.x", gap: "an empty body.", triggers: [{ quote: "an empty body", fixtures: [bare] }] }).join("\n"), /says on exercises in no sentence how its edit performs its trigger/);
  assert.match(rowProblems({ id: "inv.x", gap: "an empty body.", triggers: [{ quote: "an empty body", fixtures: [{ ...bare, exercises: "an edit" }] }] }).join("\n"), /says on exercises in no sentence/);
  // A fixture of a test of a validator (D-216) invokes the validator and asserts its exit: one that asserts a
  // literal is refused.
  const val = AUDIT.rows.find((r) => r.id === "rule.validator-test-breaks");
  assert.deepEqual(rowProblems(val), []);
  const literal = { ...val.triggers[0].fixtures[0], edit: [{ file: "tools/ont-check/test/docs-anchors.test.mjs", append: '\ntest("[check.doc-section.not-an-id] the anchors of the docs are IDs", () => {\n  assert.ok(true);\n});\n' }] };
  assert.match(rowProblems({ ...val, triggers: [{ ...val.triggers[0], fixtures: [literal] }, val.triggers[1]] }).join("\n"), /does not invoke the validator and assert its exit status/);
  const labelled = { ...val.triggers[1].fixtures[0], edit: [{ ...val.triggers[1].fixtures[0].edit[0], append: val.triggers[1].fixtures[0].edit[0].append.replace("assert.notEqual(r.status, 0);", "assert.notEqual(r.status, 0);\n  assert.match(r.stdout, /not IDs/);") }] };
  assert.match(rowProblems({ ...val, triggers: [val.triggers[0], { ...val.triggers[1], fixtures: [labelled] }] }).join("\n"), /does not change the input and assert that exit alone/);
  // A fixture of an empty body (D-216) removes the whole body of its test: one that leaves an assertion is refused.
  const empty = AUDIT.rows.find((r) => r.id === "inv.auto-check-tested").triggers.find((t) => t.quote === "an empty body");
  assert.deepEqual(rowProblems({ id: "inv.auto-check-tested", gap: AUDIT.rows.find((r) => r.id === "inv.auto-check-tested").gap, triggers: [empty] }), []);
  const one = { ...empty.fixtures[0], edit: [{ file: "example/app/library.test.mjs", replace: '  assert.equal(renew(s, { item: "dune-1", today: "2026-10-20" }).due, "2026-11-05");\n', with: "" }] };
  assert.match(rowProblems({ id: "inv.x", gap: "an empty body.", triggers: [{ quote: "an empty body", fixtures: [one] }] }).join("\n"), /the fixture of an empty body leaves an assertion in its test/);
  assert.deepEqual(rowProblems({ id: "inv.x", gap, marks: [{ ...mark, noEdit: "a session of another tool" }] }), []);
  const deferred = { status: "waits for task 7", task: 7, part: mark.quote, heldNow: "a project made from the templates" };
  assert.match(rowProblems({ id: "inv.x", gap, waits: { ...deferred, noEdit: "a project of its own, outside this repository" } }).join("\n"), /a wait whose noEdit is not of the closed list/);
  assert.match(rowProblems({ id: "inv.x", gap, waits: { ...deferred, noEdit: NO_EDIT_WAIT[5] } }).join("\n"), /a wait whose noEdit is not of the closed list/);
  assert.deepEqual(rowProblems({ id: "inv.x", gap, waits: { ...deferred, noEdit: NO_EDIT_WAIT[7] } }), []);
  assert.deepEqual(rowProblems({ id: "inv.x", gap, triggers: [{ quote: mark.quote, fixtures: [{ ...fx, diagnostic: ["check.check.duplicate", "x"] }] }] }), []);
  // A row that defers to another task a part whose step is an edit of a diff, with no fixture, is refused; the
  // same with the part held by a trigger with its fixture, or with the reason it is no edit, is not (D-202).
  const wait = { status: "waits for task 5", task: 5, part: mark.quote, heldNow: "the release" };
  assert.match(rowProblems({ id: "inv.x", gap, waits: wait }).join("\n"), /a wait that defers a part with no fixture/);
  assert.deepEqual(rowProblems({ id: "inv.x", gap, waits: wait, triggers: [{ quote: mark.quote, fixtures: [{ ...fx, diagnostic: ["check.check.duplicate", "x"] }] }] }), []);
  assert.deepEqual(rowProblems({ id: "inv.x", gap, waits: { ...wait, noEdit: NO_EDIT_WAIT[5] } }), []);
  // A trigger of two arms, an absent line or an empty one, with a fixture of one arm alone, or with no arms
  // at all, is refused; with a fixture of each it is not (D-202).
  const two = { quote: "An agent commits an entry with no Why line, or an empty one", fixtures: [{ ...fx, diagnostic: ["check.check.duplicate", "x"], arm: "or an empty one" }] };
  const gap2 = `${two.quote}.`;
  assert.match(rowProblems({ id: "inv.x", gap: gap2, triggers: [{ ...two, fixtures: two.fixtures.map(({ arm, ...f }) => f) }] }).join("\n"), /holds "or" and names neither its arms/);
  assert.match(rowProblems({ id: "inv.x", gap: gap2, triggers: [{ ...two, arms: ["with no Why line", "or an empty one"] }] }).join("\n"), /the arm "with no Why line" of its trigger has no fixture of its own/);
  assert.deepEqual(rowProblems({ id: "inv.x", gap: gap2, triggers: [{ ...two, arms: ["with no Why line", "or an empty one"], fixtures: [...two.fixtures, { ...two.fixtures[0], arm: "with no Why line" }] }] }), []);
  // The gaps are the audit's own text, verbatim; the audit writes "file:line" as a word, which the check of
  // records reads as a scheme, in the gap of rule.manual-evidence-kept alone. The text an edit replaces, held
  // verbatim by its file in the repository, is the repository's own, such as a regular expression of a test,
  // which the check of records reads as a path (D-216).
  const quoted = new Set(
    AUDIT.rows.flatMap((row) => (row.triggers ?? []).flatMap((t) => t.fixtures.flatMap((fx) => [...(fx.base ?? []), ...fx.edit, ...(fx.usual ?? [])]))).filter((e) => typeof e.replace === "string" && existsSync(join(TOP, e.file)) && readFileSync(join(TOP, e.file), "utf8").includes(e.replace)).map((e) => e.replace),
  );
  for (const row of AUDIT.rows)
    for (const s of strings(row)) {
      const problems = outsideRecord(s, 1, { latinOnly: true }).filter((p) => !(row.id === "rule.manual-evidence-kept" && row.gap.includes(s) && /file:line is a path outside the repository/.test(p)) && !(quoted.has(s) && /is a path outside the repository/.test(p)));
      assert.deepEqual(problems, [], `${row.id}: ${s}`);
    }
  for (const s of strings(AUDIT.about)) assert.deepEqual(outsideRecord(s, 1, { latinOnly: true }), []);
});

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
  runs.push(t.test("a fixture that names no command of a to d is refused", () => assert.rejects(held({ command: "e", edit: [dup], diagnostic: "duplicate checks in the catalogue", usual: [dup] }), /no command of a to d/)));
  runs.push(t.test("a fixture whose diagnostic is not in the output of its command is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["check.check.wrong-section", "check.hold.cancel"], usual: [dup] }), /does not fail with check\.check\.wrong-section/)));
  runs.push(t.test("a fixture of b whose diagnostic is the label of the error, not the ID of the check that holds it, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["duplicate checks in the catalogue", "check.hold.cancel"], usual: [dup] }), /not an automatic check of the approach's catalogue/)));
  runs.push(t.test("a fixture of b whose diagnostic is a text alone, with no ID or item under its error, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: "check.check.duplicate", usual: [dup] }), /is not the label of an error and the ID or the item under it/)));
  runs.push(t.test("a fixture of b whose ID is not under its error, though it is elsewhere in the output, is refused", () => assert.rejects(held({ command: "b", config: "example/ont.config.json", edit: [dup], diagnostic: ["check.check.duplicate", "check.screens.refusal-understandable"], usual: [dup] }), /check\.check\.duplicate does not name check\.screens\.refusal-understandable/)));
  runs.push(t.test("a fixture of a whose check the list of --review does not hold is refused", () => assert.rejects(held({ command: "a", edit: [{ file: "AGENTS.md", append: "\n" }], diagnostic: "check.ticket.no-behavior", usual: [] }), /is not in the list of --review/)));
  await Promise.all(runs);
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

// The narrowed report runs the files of the approach's own suite that an edit of the tool can change (D-216): the files
// edited, and those whose code names an edited file as a module, imported or run; a name in a comment, or in a text the
// test compares, runs nothing of the file, and so does not select it (the bound of npm test, statement of task
// enforcement-tests-evidence-rest).
test("the narrowed report of an edit of the tool selects the files of its suite whose code names the edited file as a module, never by a comment or a text that holds its name", () => {
  const T = (f) => `tools/ont-check/test/${f}`;
  assert.deepEqual(narrowedFiles(["tools/ont-check/gen-tree.mjs"]), [T("ont-check.test.mjs"), T("tree-refresh.test.mjs")]);
  assert.deepEqual(narrowedFiles(["tools/ont-check/judge.mjs"]), [T("judge.test.mjs"), T("review.test.mjs")]);
  assert.deepEqual(narrowedFiles([T("docs-anchors.test.mjs")]), [T("docs-anchors.test.mjs")]);
  const suite = narrowedFiles([], () => "").length === 0 && readdirSync(join(TOP, "tools/ont-check/test")).filter((f) => f.endsWith(".test.mjs") && f !== "tests-evidence.test.mjs").map(T);
  const texts = [
    ['import { buildTree } from "../x.mjs";', true],
    ['const args = [join(TOOLS, "x.mjs"), "--stale"];', true],
    ['const gen = "tools/ont-check/x.mjs";', true],
    ["const order = ['x.mjs --stale', 'x.mjs --refresh'];", false],
    ["// A record that x.mjs writes.", false],
    ["/* x.mjs reads it */ const y = 1;", false],
  ];
  const read = (t) => texts[suite.indexOf(t)]?.[0] ?? "";
  assert.deepEqual(narrowedFiles(["tools/ont-check/x.mjs"], read), texts.flatMap(([, named], i) => (named ? [suite[i]] : [])));
});

// Task enforcement-tests-evidence-rest in the goal enforcement (item 11 of the statement, version 12): the real
// writer of rounds, on a copy of this repository with its own goals, gives the brief of a round of the statement of
// enforcement-tests-evidence-rest, whose statement names the goal on its line Goal:, with the line Goal: enforcement;
// and the same brief of a task the goal does not list is refused by the required full check, which reads each
// kept brief's line Goal: against the goals of the configuration (D-179), the writer giving it as it gives any.
test("the writer of rounds gives the brief of enforcement-tests-evidence-rest with the line Goal: enforcement, and the same brief of a task the goal does not list is refused by the full check", async () => {
  const goals = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8")).goals;
  assert.equal(goals.enforcement[goals.enforcement.indexOf("enforcement-tests-evidence") + 1], "enforcement-tests-evidence-rest");
  const dir = await copyOfRoot();
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  cfg.goals = goals;
  writeFileSync(join(dir, "ont.config.json"), `${JSON.stringify(cfg, null, 2)}\n`);
  await commitIn(dir, "the goals of this repository");
  const st = fileWith("# A statement\n\n## What to do\n\n1. one\n\nGate-paths: tools/ont-check/\nDone-when: true\nGoal: enforcement\nBudget-new-input: 100000000\nBudget-output: 100000000\nBudget-reserve: 1.5\n");
  const b = await toolIn(dir, "round.mjs", ["brief", "enforcement-tests-evidence-rest", "--step", "statement", "--statement", st]);
  assert.equal(b.code, 0, b.out);
  assert.match(b.out, /^Task: enforcement-tests-evidence-rest$/m);
  assert.match(b.out, /^Goal: enforcement$/m, b.out);
  // The full check reads the line Goal: of each kept brief where the configuration counts spend from the logs, as
  // this repository's does (D-179); the copy counts none, so the repository's own spend is set back for it.
  const full = async () => {
    const c = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    c.spend = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8")).spend;
    writeFileSync(join(dir, "ont.config.json"), `${JSON.stringify(c, null, 2)}\n`);
    const r = await ontCheck(dir, "ont.config.json", []);
    writeFileSync(join(dir, "ont.config.json"), `${JSON.stringify(cfg, null, 2)}\n`);
    return r;
  };
  const kept = await full();
  assert.doesNotMatch(kept.out, /records whose line Goal: names a goal/, kept.out);
  const other = await toolIn(dir, "round.mjs", ["brief", "a-task-of-no-goal", "--step", "statement", "--statement", st]);
  assert.equal(other.code, 0, other.out);
  const refused = await full();
  assert.notEqual(refused.code, 0, refused.out);
  assert.match(block(refused.out, "records whose line Goal: names a goal"), /the kept brief of a-task-of-no-goal.*names the goal enforcement on Goal:, and the configuration does not list a-task-of-no-goal among its tasks/, refused.out);
});

// The fix of narrow round 4 of the result: the limitation of the audit sweep is held whole. Its paragraph is held by
// its exact text, so any change to it fails here until this test changes with it; each fact of the code it states
// is held by an exact line of this file outside comments and outside this test, found exactly once: the bound, read
// each time a job asks for a place and each time one ends, never fewer than two nor more than the cores; the condition
// that enforces it;
// slot() called by run() alone, which starts its commands with spawn(); and the synchronous calls of the sweep,
// which are these and no other.
test("the limitation of the audit sweep states what its bound holds and what runs outside it", () => {
  const PARAGRAPH = `One more case stays open, with no task to close it: **Audit sweep uses an early load sample.** The sweep of the audit table bounds how many of the commands its function \`run()\` starts, the gates, the tool's writers, the runs of the tests and the Git commands of the copies, run at once by an estimate of the free cores, never fewer than two nor more than the cores: the machine's cores less the processes of other work running on it, read from the system's table of processes, outside the sweep's own processes, and averaged over its last five readings, or, where the system has no such table, the load average with the sweep's own running commands taken out, read each time a command asks for a place and each time one ends, no longer once when its test file loads. A reading is a moment, at most once a second, and the load average follows the work of the last minute, with a command of the sweep that starts several processes counted as one, so the sweep can run more of them at once than the cores then free, or fewer than it could. The formatting and generation a usual-path edit asks for, and the Git commands that list the files of the repository for its copies and remove and prune the worktrees it adds, run synchronously outside that bound, one at a time, so one more process can run beside those the bound counts. The results do not change, only how long the run takes.`;
  const BOUND = "const freeCores = () => Math.min(availableParallelism(), Math.max(2, Math.floor(availableParallelism() - load.now())));";
  const ENFORCED = "while (waiting.length && running < freeCores()) {";
  const RUN = ["const run = (cmd, args, { cwd, env = {} } = {}) =>", "slot" + "(", "() =>", "new Promise((done) => {", "const p = spawn" + "(cmd, args, { cwd, env: { ...GIT_ENV, ...env } });"];
  const SYNC = [
    "const r = spawnSync" + '("sh", ["-c", `${SCRIPTS.format} && ${SCRIPTS.generate}`], { cwd: dir, encoding: "utf8", env: GIT_ENV });',
    "const files = spawnSync" + String.raw`("git", ["-C", TOP, "ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 26 }).stdout.split("\n").filter((f) => f && !f.startsWith("reviews/"));`,
    "for (const w of worktrees) spawnSync" + '("git", ["-C", TOP, "worktree", "remove", "--force", w], { env: GIT_ENV });',
    "spawnSync" + '("git", ["-C", TOP, "worktree", "prune"], { env: GIT_ENV });',
    "const ls = (...a) => spawnSync" + String.raw`("git", ["-C", TOP, "ls-files", ...a, "-z"], { encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 26 }).stdout.split("\0").filter(Boolean);`,
  ];
  const page = readFileSync(join(TOP, "docs/limitations.md"), "utf8");
  assert.deepEqual(
    page.split(/\n{2,}/).filter((p) => p.includes("**Audit sweep uses an early load sample.**")),
    [PARAGRAPH],
    "docs/limitations.md has the paragraph of the early load sample once, in its exact text",
  );
  const src = readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n");
  const from = src.indexOf('test("the limitation of the audit sweep states what its bound holds and what runs outside it", () => {');
  const to = src.indexOf("});", from);
  assert.ok(from > 0 && to > from, "this test is found in its file");
  // The tests of the behaviour of the bound, below, call slot() and set the load by design; they are left out too.
  const behaviour = src.map((l, i) => (l.startsWith('test("the bound of the audit sweep ') ? i : -1)).filter((i) => i > to);
  assert.equal(behaviour.length, 3, "the three tests of the behaviour of the bound are found after this one");
  const out = new Set();
  for (const [a, b] of [[from, to], ...behaviour.map((i) => [i, src.indexOf("});", i)])]) for (let k = a; k <= b; k++) out.add(k);
  const code = src.filter((l, k) => !out.has(k) && !l.trim().startsWith("//"));
  const lines = code.map((l) => l.trim());
  const once = (line, what) => assert.equal(lines.filter((l) => l === line).length, 1, `${what}, exactly once outside comments: ${line}`);
  assert.equal(code.filter((l) => l === BOUND).length, 1, `the bound, read each time a job asks for a place and each time one ends, never fewer than two nor more than the cores: ${BOUND}`);
  assert.equal(code.join("\n").match(/\bfreeCores\b/g).length, 2, "the bound is declared and read by the one condition that enforces it");
  once(ENFORCED, "the condition that enforces the bound");
  once(RUN[0], "run()");
  const at = lines.indexOf(RUN[0]);
  assert.deepEqual(lines.slice(at, at + RUN.length), RUN, "run() goes through slot() and starts its commands with spawn()");
  assert.equal(code.join("\n").match(/\bslot\(/g).length, 1, "slot() is called by run() alone");
  assert.equal(code.join("\n").match(/\bspawn\(/g).length, 1, "spawn() is called by run() alone");
  for (const line of SYNC) once(line, "a synchronous call of the sweep");
  const sweep = lines.slice(lines.indexOf(BOUND));
  assert.deepEqual(sweep.filter((l) => /\bspawnSync\(/.test(l)), SYNC, "the synchronous calls of the sweep are these and no other");
});

// The fix of narrow round 5 of the result: the bound of the audit sweep is held by what slot() does, not by its
// spelling: with the load of other work fixed, more jobs than the cores it leaves go through it, and at no moment do
// more of them run; every job runs to its end, and the counter and the queue are empty after.
test("the bound of the audit sweep admits at most FREE_CORES jobs at once and releases each, FREE_CORES the free cores it reads", async (t) => {
  const saved = load.now;
  load.now = () => availableParallelism() - FREE;
  t.after(() => (load.now = saved));
  let now = 0;
  let most = 0;
  const gates = [];
  const jobs = Array.from({ length: FREE + 3 }, (_, i) =>
    slot(async () => {
      now++;
      most = Math.max(most, now);
      await new Promise((r) => gates.push(r));
      now--;
      return i;
    }),
  );
  for (let t = 0; t < 200 && gates.length < FREE; t++) await new Promise((r) => setImmediate(r));
  assert.equal(gates.length, FREE, "exactly as many jobs as the cores free run before any ends");
  while (gates.length || now) {
    gates.shift()?.();
    await new Promise((r) => setImmediate(r));
  }
  assert.deepEqual(await Promise.all(jobs), Array.from({ length: FREE + 3 }, (_, i) => i), "every job ran to its end");
  assert.equal(most, FREE, "at no moment did more jobs run than the cores free");
  load.now = saved;
  assert.equal(running, 0, "the counter is back to zero");
  assert.equal(waiting.length, 0, "no job is left waiting");
});

// The cores the other work leaves free in the two tests of the behaviour of the bound above and below this line.
const FREE = 3;
// The fix of the issue of verdicts after narrow round 5: a job that ends while another waits hands its place over,
// so at no moment between its end and the waiting job's start is a place free for a job that comes in between.
test("the bound of the audit sweep hands a place over with no gap while a job waits", async (t) => {
  const saved = load.now;
  load.now = () => availableParallelism() - FREE;
  t.after(() => (load.now = saved));
  const gates = [];
  const hold = () => new Promise((r) => gates.push(r));
  const jobs = Array.from({ length: FREE + 1 }, () => slot(hold));
  for (let t = 0; t < 200 && gates.length < FREE; t++) await new Promise((r) => setImmediate(r));
  assert.equal(gates.length, FREE, "as many jobs as the cores free run and one waits");
  assert.equal(waiting.length, 1, "one job waits");
  gates.shift()();
  const seen = [];
  for (let t = 0; t < 50; t++) {
    seen.push(running);
    await Promise.resolve();
  }
  assert.ok(seen.every((n) => n === FREE), `the count stays at the cores free while the place passes on: ${seen.join(",")}`);
  for (let t = 0; t < 200 && gates.length < FREE; t++) await new Promise((r) => setImmediate(r));
  while (gates.length) gates.shift()();
  await Promise.all(jobs);
  assert.equal(running, 0, "the count is back to zero");
  assert.equal(waiting.length, 0, "no job is left waiting");
  load.now = saved;
});

// The bound of npm test (the statement of task enforcement-tests-evidence-rest, 35 minutes on this machine): the
// bound of the audit sweep reads the load each time a place frees or a job asks for one, not once when the file
// loads, so a sweep that starts beside other runs takes the cores they leave when they end, and gives cores back when
// other work comes (D-218).
test("the bound of the audit sweep reads the load as places free: more jobs start when the load falls, none when it rises", async () => {
  const cores = availableParallelism();
  const saved = load.now;
  let otherCores = cores;
  // The other work on the machine, as the bound reads it.
  load.now = () => otherCores;
  try {
    const gates = [];
    const settle = async () => {
      for (let t = 0; t < 50; t++) await new Promise((r) => setImmediate(r));
    };
    const jobs = Array.from({ length: cores + 2 }, () => slot(() => new Promise((r) => gates.push(r))));
    await settle();
    assert.equal(running, 2, "with every core taken by other work, two jobs run, the floor of the bound");
    otherCores = 1;
    gates.shift()();
    await settle();
    assert.equal(running, cores - 1, "when the other work leaves all but one core, the place a job frees starts as many as the cores then free");
    otherCores = cores;
    gates.shift()();
    await settle();
    assert.equal(running, cores - 2, "when the other work takes the cores again, a job that ends starts none");
    while (gates.length || waiting.length) {
      gates.shift()?.();
      await settle();
    }
    await Promise.all(jobs);
    assert.equal(running, 0, "the count is back to zero");
    assert.equal(waiting.length, 0, "no job is left waiting");
  } finally {
    load.now = saved;
  }
});

// The fix of narrow round 5 of the result: the decision in force on the evidence of a test says of a passing child
// of a parent that failed what the ontology says, so a reader of the log is not sent to a rule no longer in force.
test("the decision in force states the evidence of a child of a failed parent as the ontology does", () => {
  const log = readFileSync(join(TOP, "decisions.md"), "utf8");
  const entry = (id) => {
    const at = log.indexOf(`### ${id} ·`);
    assert.ok(at >= 0, `decisions.md has ${id}`);
    const next = log.indexOf("\n### ", at + 1);
    return log.slice(at, next < 0 ? undefined : next);
  };
  // An entry is superseded when a later entry names it on its line Supersedes: (ontology.md, inv.superseded-whole);
  // every entry no line names is in force, and each of them that speaks of a child of a parent that failed says
  // what the ontology says.
  const heads = [...log.matchAll(/^### (D-\d+) ·/gm)].map((m) => m[1]);
  const superseded = new Set([...log.matchAll(/^- Supersedes: (.+)$/gm)].flatMap((m) => m[1].match(/D-\d+/g) ?? []));
  const inForceIds = heads.filter((id) => !superseded.has(id));
  assert.ok(inForceIds.includes("D-202"), "no entry supersedes D-202, so it is in force");
  for (const id of inForceIds) {
    const text = entry(id);
    if (!text.includes("parent that failed")) continue;
    assert.ok(!/child of a parent that failed[^.;]*prove nothing/.test(text), `${id}, in force, does not say a child of a parent that failed proves nothing`);
    assert.ok(text.includes("a passing child of a parent that failed is proven by its own tags alone"), `${id}, in force, credits a passing child's own tags`);
  }
  const inForce = entry("D-202");
  assert.ok(inForce.includes("a passing child of a parent that failed is proven by its own tags alone, and takes none of the parent's tags or title"), "D-202 credits a passing child's own tags");
  assert.ok(!inForce.includes("and a child of a parent that failed, which takes none of the parent's tags or title, prove nothing"), "D-202 no longer says such a child proves nothing");
  const row = readFileSync(join(TOP, "ontology.md"), "utf8").split("\n").find((l) => l.includes("`derived.report-proven`") && l.startsWith("| Derived")) ?? "";
  assert.ok(row.includes("a passing child is proven by its own tags, and a parent that failed passes none of its tags or its title down"), "the ontology says the same");
});
