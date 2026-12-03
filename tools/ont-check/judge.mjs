// Judged checks (D-60): a test runs the product on a fixed sample, and a model judges the output
// against the check's case. The judge gets the case and the output and nothing else: not the code,
// not the test, not an expected text. A verdict is written outside the repository, named by the check
// and the date, when JUDGE_VERDICTS names a directory; every run of a day is kept in that file.
//   const { pass, verdict } = judge({ checks: "checks.md", id: "check.member.limit-refusal-explained", output });
// The judge is a command the project chooses, set in JUDGE: it reads the prompt on stdin and answers
// with PASS or FAIL, in capitals, as its first word, then why. An answer that starts otherwise, or whose
// first line holds both words, is not a verdict: judge() fails rather than guess.
// ont: rule.judge-sees-the-check, rule.verdict-kept
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { gitEnv, loadConfig, parseChecks, parseGlossary, read, reportTests } from "./lib.mjs";
import { parseRuns, runStamp } from "./manual-runs.mjs";
import { sealState, sealed, timeAfter } from "./seal.mjs";

export const judgePrompt = (check, output) =>
  [
    "You judge one check of a product, from its case and the product's output alone.",
    "",
    `GIVEN ${check.given}`,
    `WHEN ${check.when}`,
    `THEN ${check.then}`,
    "",
    "The product's output:",
    "<<<",
    output,
    ">>>",
    "",
    "Answer PASS on the first line if the output shows that THEN holds, otherwise FAIL; then say why in one sentence.",
  ].join("\n");

// A blind derivation (D-62): a model that sees only the ontology and the catalogue says what should
// happen in a case the catalogue does not hold. The owner's answer is the THEN of a judged check kept
// outside the catalogue, and judge() compares the derived answer with it.
// ont: action.derive-blind
export const blindPrompt = ({ ontology, catalogue, given, when }) =>
  [
    "Here are a product's ontology and its catalogue of checks. You have not seen its code.",
    "",
    "<<< ontology",
    ontology,
    ">>>",
    "",
    "<<< catalogue",
    catalogue,
    ">>>",
    "",
    `GIVEN ${given}`,
    `WHEN ${when}`,
    "",
    "Say what should happen, in the product's terms, in one or two sentences.",
  ].join("\n");

// PASS or FAIL, from the first word of the answer; null when the answer is not a verdict. Only the words
// in capitals count, as the prompt asks, so that "Pass, Fail" is no more a verdict than "PASS, FAIL".
export const verdictOf = (answer) => {
  const first = answer.split("\n")[0].replace(/\*\*/g, "").trim();
  const word = first.match(/^(PASS|FAIL)(?=$|[\s.,:;—–-])/)?.[1];
  return word && !(/\bPASS\b/.test(first) && /\bFAIL\b/.test(first)) ? word : null;
};

// The screens of a view's judged checks (D-83): the snapshot of each state, and its image when the
// product took one, in the directory JUDGE_SCREENS names, by date, view and state, for the owner to
// judge layout and style on. Returns the files written; nothing without JUDGE_SCREENS.
// ont: rule.screens-kept
export function keepScreen({ view, state, text, image, screens = process.env.JUDGE_SCREENS, date = new Date().toISOString().slice(0, 10) }) {
  if (!screens) return [];
  mkdirSync(screens, { recursive: true });
  const base = join(screens, `${date}-${view}-${state}`);
  const written = [];
  if (text !== undefined) {
    writeFileSync(`${base}.txt`, text);
    written.push(`${base}.txt`);
  }
  if (image) {
    const to = `${base}${extname(image) || ".png"}`;
    copyFileSync(image, to);
    written.push(to);
  }
  // In a run of test:judged, each capture is kept with its view, its state and the hash of its snapshot, so
  // that the writer of the records reads the screens this run captured, never those a file's time names
  // (D-202).
  if (process.env.JUDGE_RUN && text !== undefined) appendFileSync(process.env.JUDGE_RUN, `${JSON.stringify({ capture: basename(`${base}.txt`), view, state, output: outputHash(text) })}\n`);
  return written;
}

// The hash of an output a judge judged, or of the snapshot of a screen, its blank ends aside (D-202).
export const outputHash = (text) => createHash("sha256").update(String(text).trim()).digest("hex");

export function judge({
  checks,
  id,
  output,
  command = process.env.JUDGE,
  verdicts = process.env.JUDGE_VERDICTS,
  date = new Date().toISOString().slice(0, 10),
}) {
  const check = parseChecks(read(checks)).find((c) => c.id === id);
  if (!check) throw new Error(`${id} is not in ${checks}`);
  if (check.proof !== "judged") throw new Error(`${id} is proven ${check.proof || "by nothing"}, not judged`);
  if (!command) throw new Error("no judge: set JUDGE to a command that reads the prompt on stdin");
  const r = spawnSync(command, { shell: true, input: judgePrompt(check, output), encoding: "utf8" });
  if (r.status !== 0) throw new Error(`the judge failed: ${r.stderr.trim()}`);
  const verdict = r.stdout.trim();
  if (verdicts) {
    const dir = join(verdicts, id);
    mkdirSync(dir, { recursive: true });
    // A later run of the same day is added after the earlier ones, which stay as evidence.
    const file = join(dir, `${date}.md`);
    if (!existsSync(file)) writeFileSync(file, `# ${id} · ${date}\n`);
    appendFileSync(file, `\n## Run at ${new Date().toISOString()}\n\n${verdict}\n\n### Output\n\n${output}\n`);
  }
  const word = verdictOf(verdict);
  // In a run of test:judged, which names a file in JUDGE_RUN, each judgement is kept there with the judge's
  // word and the hash of the output it judged, so that the writer of the records reads the judge's own
  // verdict and the screen of the check's own state, the one whose snapshot is that output (D-202).
  if (process.env.JUDGE_RUN) appendFileSync(process.env.JUDGE_RUN, `${JSON.stringify({ check: id, verdict: word, output: outputHash(output) })}\n`);
  if (!word) throw new Error(`the judge did not answer with PASS or FAIL first: ${verdict.split("\n")[0]}`);
  return { pass: word === "PASS", verdict };
}

// The judged command (field.test-suite.judged-command, answer 1042 b, D-187): `npm run --silent
// test:judged` runs the judged suite with the judge JUDGE names, and fails when JUDGE is not set, when
// JUDGE_VERDICTS, or for a suite with judged checks of views JUDGE_SCREENS, is not set or is inside the
// repository, when a test is skipped or marked todo, and when one does not pass. CI does not run it, and
// npm test no longer runs the judged suite: the executor runs it on changes that touch what it judges and
// before a release.
//   node tools/ont-check/judge.mjs --suite example/judged
// ont: field.test-suite.judged-command
export function judgedRunProblems({ env = process.env, root, files, screens }) {
  // Inside the repository by the real paths, symbolic links followed, of the path's deepest existing
  // directory and of the root, and by whole parts of the path, so that "..evidence" is a name in it.
  const real = (p) => {
    let at = resolve(root, p);
    const rest = [];
    while (!existsSync(at) && dirname(at) !== at) {
      rest.unshift(basename(at));
      at = dirname(at);
    }
    return join(realpathSync(at), ...rest);
  };
  const inside = (p) => {
    const rel = relative(realpathSync(resolve(root)), real(p));
    return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
  };
  const wrong = [];
  if (!env.JUDGE) wrong.push("JUDGE is not set: set it to the command of the judge, which reads a prompt on stdin");
  for (const [k, need] of [["JUDGE_VERDICTS", true], ["JUDGE_SCREENS", screens]]) {
    if (!need) continue;
    if (!env[k]) wrong.push(`${k} is not set: set it to a directory outside the repository`);
    else if (inside(env[k])) wrong.push(`${k} is ${env[k]}, inside the repository: the verdicts and screens are kept outside it`);
  }
  if (!files.length) wrong.push("the judged suite has no file");
  return wrong;
}
// Each test of a TAP report of node --test, at any depth, with its name, its state, pass, fail, skip or todo, and
// the IDs of its tags, of its name and of the tests around it that passed, by the one reader of the evidence of a
// test, reportTests of lib.mjs (D-216): an entry of kind suite is no test of it.
export function tapTests(tap, files = []) {
  return reportTests(tap, files).tests.map((c) => ({ name: c.name, state: c.state, tags: c.tags }));
}

// The report of a run of the judged suite (D-202): the commit, the paths the working tree had changed, the
// tests with their states and the screens the run kept, by their names in JUDGE_SCREENS; kept outside the
// repository, where JUDGE_VERDICTS points, as reports/<commit>.json, for judge.mjs record.
export const reportPath = (verdicts, commit) => join(verdicts, "reports", `${commit}.json`);
const gitIn = (dir, ...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 26 });
// The paths that differ from HEAD in the working tree, untracked ones included.
export const treeChanges = (top) => gitIn(top, "status", "--porcelain", "-z", "--untracked-files=all").stdout.split("\0").filter(Boolean).map((l) => l.slice(3));

// The tests a TAP report of node --test failed, skipped or left todo, and how many passed, by the one reader of
// lib.mjs (D-216); a text that is no TAP report says so.
export function judgedReport(tap, files = []) {
  const g = reportTests(tap, files);
  return {
    report: g.report,
    failed: g.tests.filter((c) => c.state === "fail").map((c) => `not ok - ${c.name}`),
    skipped: g.tests.filter((c) => c.state === "skip" || c.state === "todo").map((c) => `ok - ${c.name} # ${c.state.toUpperCase()}`),
    passed: g.passing.length,
  };
}
// The directories of records of the process, of the configuration and of the repository's own at its top,
// whose changes a judged run does not count (D-171).
function recordDirsOf(cfg, top) {
  const own = [cfg.manualRuns?.dir, cfg.reviewRounds?.dir, cfg.taskRecords?.dir];
  let root = null;
  try {
    root = existsSync(join(top, "ont.config.json")) ? loadConfig(join(top, "ont.config.json")) : null;
  } catch {}
  return [...own, root?.manualRuns?.dir, root?.reviewRounds?.dir, root?.taskRecords?.dir].filter(Boolean).map((d) => relative(top, d).split(sep).join("/"));
}
const outside = (paths, dirs) => paths.filter((p) => !dirs.some((d) => p === d || p.startsWith(`${d}/`)));

// The judged suite of a configuration, its checks with their cases and their stamps now.
function judgedSuite(cfg, dir) {
  const suite = cfg.testSuites.find((s) => resolve(s.dir) === resolve(dir));
  if (!suite) return { error: `${dir} is the directory of no test suite of ${cfg.file}` };
  if (!suite.checks.length) return { error: `the suite ${suite.name || "(unnamed)"} names no judged checks` };
  const md = read(cfg.ontology);
  const { ONT, rows, notes } = parseGlossary(md);
  const all = parseChecks(read(cfg.checks.file));
  const byId = new Map(all.map((c) => [c.id, c]));
  const missing = suite.checks.filter((x) => !byId.has(x));
  if (missing.length) return { error: `the catalogue has no ${missing.join(", ")}` };
  return { suite, checks: suite.checks.map((x) => ({ ...byId.get(x), stamp: runStamp(byId.get(x), ONT, rows, byId, notes) })) };
}

// The writer of the records of judged runs (D-202): from the report of test:judged on HEAD, one sealed
// record Origin: judged for each judged check the suite names, in the configuration's directory of verdicts.
//   node tools/ont-check/judge.mjs record --suite example/judged --config example/ont.config.json
// ont: action.record-judged-runs, field.manual-run.origin, rule.screens-kept, field.manual-run.screen
export function recordJudged({ cfg, dir, env = process.env, now = () => timeAfter() }) {
  const top = gitIn(cfg.base, "rev-parse", "--show-toplevel").stdout?.trim();
  if (!top) return { error: "not in a Git repository" };
  if (!cfg.manualRuns) return { error: `${cfg.file} names no directory of verdicts` };
  if (!env.JUDGE_VERDICTS) return { error: "JUDGE_VERDICTS is not set: it names where test:judged kept the report of its run" };
  const s = judgedSuite(cfg, dir);
  if (s.error) return s;
  const commit = gitIn(top, "rev-parse", "--verify", "HEAD").stdout.trim();
  const file = reportPath(env.JUDGE_VERDICTS, commit);
  if (!existsSync(file)) return { error: `no report of a run of test:judged on ${commit.slice(0, 12)} in ${env.JUDGE_VERDICTS}: run it on this commit first` };
  let rep;
  try {
    rep = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { error: `${file} is no report of test:judged` };
  }
  if (rep.commit !== commit) return { error: `the report is of ${String(rep.commit).slice(0, 12)}, not of ${commit.slice(0, 12)}` };
  // The run itself passed: node --test ended with 0, whatever the tests of the checks did (D-202).
  if (rep.status !== 0) return { error: `the run of test:judged ended with ${rep.status ?? "no status"}, not 0: a test or a file of the suite failed` };
  // The command itself ended with 0 (D-202): its exit, taken after its own refusal of a skipped, todo or
  // failed test, which a run of node --test that ended with 0 can still have.
  if (rep.exit !== 0) return { error: `the command test:judged ended with ${rep.exit ?? "no exit"}, not 0: it refused a test of the suite that was skipped, todo or failed` };
  const dirs = recordDirsOf(cfg, top);
  const then = outside(rep.changed ?? [], dirs);
  if (then.length) return { error: `the working tree differed from the commit outside the records during the run: ${then.join(", ")}` };
  const nowChanged = outside(treeChanges(top), dirs);
  if (nowChanged.length) return { error: `the working tree differs from the commit outside the records: ${nowChanged.join(", ")}` };
  const wrong = [];
  // The problems of screens alone, each with its check and view, which the writer names by their code, and the
  // screens each check of a view kept, which its record names (field.manual-run.screen, D-261).
  const screenWrong = [];
  const kept = new Map();
  for (const c of s.checks) {
    // The tests tagged with the check, of their names or of the tests around them that passed, never a suite
    // (D-216), from the reader of lib.mjs; a report of an earlier run gives the tag by the name alone.
    const tests = (rep.tests ?? []).filter((x) => (x.tags ?? (x.name.startsWith(`[${c.id}]`) ? [c.id] : [])).includes(c.id));
    if (!tests.length) wrong.push(`${c.id}: no test of it in the report`);
    else if (tests.some((x) => x.state === "skip" || x.state === "todo")) wrong.push(`${c.id}: skipped or marked todo in the report`);
    else if (tests.some((x) => x.state !== "pass")) wrong.push(`${c.id}: failed in the report`);
    // The judge's own verdict of the check in the run, never the test's alone (D-202): a judgement, every one
    // PASS.
    const own = (rep.judged ?? []).filter((j) => j.check === c.id);
    if (!own.length) wrong.push(`${c.id}: no judgement of the judge in the run`);
    else if (own.some((j) => j.verdict !== "PASS")) wrong.push(`${c.id}: the judge answered ${own.map((j) => j.verdict ?? "no verdict").join(", ")} in the run`);
    // A judged check of a view keeps the screen of that view in its own state (rule.screens-kept, D-202):
    // the state the suite names for the check under screens, a capture of this run of that view and state,
    // whose snapshot is the output the judge judged and is the file in JUDGE_SCREENS now.
    for (const v of c.concepts.filter((x) => x.startsWith("view."))) {
      const state = s.suite.screens?.[c.id];
      if (!state) {
        screenWrong.push(`${c.id}: the suite names no state of its screen of ${v} under screens`);
        continue;
      }
      const judgedOutputs = new Set(own.filter((j) => j.verdict === "PASS").map((j) => j.output));
      const capture = (rep.captures ?? []).find((x) => x.view === v && x.state === state && judgedOutputs.has(x.output));
      const file = capture && env.JUDGE_SCREENS ? join(env.JUDGE_SCREENS, capture.capture) : null;
      if (!capture) screenWrong.push(`${c.id}: no screen of ${v} in its state ${state}, captured by this run, shows the output its judge judged`);
      else if (!file || !existsSync(file) || outputHash(readFileSync(file, "utf8")) !== capture.output) screenWrong.push(`${c.id}: the screen ${capture.capture} of ${v} in JUDGE_SCREENS is not the one this run captured`);
      else kept.set(c.id, [...(kept.get(c.id) ?? []), `Screen: ${v} · ${state} · ${capture.capture} · ${capture.output}`]);
    }
  }
  if (wrong.length || screenWrong.length) return { error: `the report of the run does not prove every judged check of the suite: ${[...wrong, ...screenWrong].join("; ")}`, screens: screenWrong };
  const time = now();
  mkdirSync(cfg.manualRuns.dir, { recursive: true });
  const written = s.checks.map((c) => {
    const tail = createHash("sha256").update(`${c.id}|${time}|judged`).digest("hex").replace(/[^a-z]/g, "").slice(0, 4).padEnd(4, "x");
    const name = `${time.replace(/[-:]/g, "")}-${c.id}-${tail}.md`;
    const passed = rep.passed ?? 0;
    writeFileSync(join(cfg.manualRuns.dir, name), sealed([`Check: ${c.id}`, `Time: ${time}`, `Commit: ${commit}`, `Stamp: ${c.stamp}`, "Verdict: pass", "By: the judge of test:judged", "Performer: model", `Evidence: the report of test:judged on ${commit.slice(0, 12)}, ${passed} tests passed, none skipped; the verdicts and the screens are kept outside the repository`, "Origin: judged", ...(kept.get(c.id) ?? []), ""].join("\n")), { flag: "wx" });
    return name;
  });
  return { written, dir: cfg.manualRuns.dir };
}

// The check of the records of judged runs (D-202), test:judged-records: on the commit it runs on, each judged
// check of the suite has a record Origin: judged with a valid seal, at its stamp now, whose commit is this
// one or one from which nothing outside the records changed (D-171), read from the clone JUDGE_RECORDS
// names, since a temporary tree of the commit holds none written after it.
//   JUDGE_RECORDS=<clone> node tools/ont-check/judge.mjs records --suite example/judged --config example/ont.config.json
// ont: inv.judged-runs-recorded
export const judgedRecordsProblems = (args) => judgedRecordsOf(args).problems;
// The same, with the record that holds each judged check, for the evidence of a release, which reads it by
// this function and names those records (derived.release-evidence, D-261).
// ont: derived.release-evidence
export function judgedRecordsOf({ cfg, dir, env = process.env }) {
  const only = (p) => ({ problems: [p], records: [], screens: [] });
  if (!env.JUDGE_RECORDS) return only("JUDGE_RECORDS is not set: it names the clone that holds the records of judged runs");
  if (!existsSync(env.JUDGE_RECORDS) || !statSync(env.JUDGE_RECORDS).isDirectory()) return only(`JUDGE_RECORDS is ${env.JUDGE_RECORDS}, which is no directory`);
  if (!cfg.manualRuns) return only(`${cfg.file} names no directory of verdicts`);
  const s = judgedSuite(cfg, dir);
  if (s.error) return only(s.error);
  const top = gitIn(cfg.base, "rev-parse", "--show-toplevel").stdout?.trim();
  if (!top) return only("not in a Git repository");
  const commit = gitIn(top, "rev-parse", "--verify", "HEAD").stdout.trim();
  const clone = resolve(env.JUDGE_RECORDS);
  const runsDir = join(clone, relative(top, cfg.manualRuns.dir));
  const { runs } = existsSync(runsDir) ? parseRuns(runsDir, { has: () => true }) : { runs: [] };
  const dirs = recordDirsOf(cfg, top);
  const fresh = (c) => {
    if (c === commit) return true;
    if (!/^[0-9a-f]{7,40}$/.test(c) || gitIn(clone, "merge-base", "--is-ancestor", c, commit).status !== 0) return false;
    const d = gitIn(clone, "diff", "--no-renames", "--name-only", "-z", c, commit);
    return d.status === 0 && !outside(d.stdout.split("\0").filter(Boolean), dirs).length;
  };
  const problems = [];
  const records = [];
  // A check of a view with no record that counts and names the screen of each of its views in the state the
  // suite gives it counts for no release (rule.screens-kept, D-261): a screen missing, with the check and its
  // views, whether its record lacks the screen or there is no record that counts at all, the writer having
  // refused to write it; the problems of a missing record are said besides.
  const screens = [];
  for (const c of s.checks) {
    const views = c.concepts.filter((x) => x.startsWith("view."));
    const state = s.suite.screens?.[c.id] ?? "(none under screens)";
    const unscreened = (why) => views.length && screens.push(`${c.id}: ${why}, so no record names a screen of ${views.join(", ")} in its state ${state}`);
    const own = runs.filter((r) => r.check === c.id && r.origin === "judged");
    const at = own.filter((r) => r.stamp === c.stamp && r.verdict === "pass").sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file));
    if (!own.length) { problems.push(`${c.id}: no record of a judged run`); unscreened("no record of a judged run"); continue; }
    if (!at.length) { problems.push(`${c.id}: no record of a passing judged run at its stamp now, ${c.stamp}`); unscreened("no record of a passing judged run at its stamp now"); continue; }
    const r = at.at(-1);
    const seal = sealState(readFileSync(join(runsDir, r.file), "utf8"));
    if (seal.state !== "valid") { problems.push(`${c.id}: ${r.file} has no valid seal: ${seal.why}`); unscreened(`${r.file} has no valid seal`); }
    else if (!fresh(r.commit)) { problems.push(`${c.id}: ${r.file} is of the commit ${r.commit.slice(0, 12)}, and files outside the records changed from it to ${commit.slice(0, 12)}`); unscreened(`${r.file} is of another commit`); }
    else {
      const lacking = views.filter((v) => !(r.screens ?? []).some((x) => x.view === v && x.state === s.suite.screens?.[c.id]));
      if (lacking.length) screens.push(`${c.id}: ${r.file} names no screen of ${lacking.join(", ")} in its state ${state}`);
      else records.push({ check: c.id, file: r.file });
    }
  }
  return { problems, records, screens };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && ["record", "records"].includes(process.argv[2])) {
  const value = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
  const dir = value("--suite");
  if (!dir || !existsSync(dir)) {
    console.log(`ERROR · give the judged suite with --suite DIR: ${dir ?? "(none)"} is no directory`);
    process.exit(2);
  }
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (process.argv[2] === "record") {
    const r = recordJudged({ cfg, dir });
    if (r.error) {
      // A check of a view without the screen of this run, by its code, with the check and its view (rule.screens-kept).
      for (const w of r.screens ?? []) console.log(`ERROR · JUDGED_SCREEN_MISSING · ${w}`);
      console.log(`ERROR · no record of a judged run written: ${r.error}`);
      process.exit(1);
    }
    for (const w of r.written) console.log(`RECORDED ${relative(process.cwd(), join(r.dir, w))}`);
  } else {
    const problems = judgedRecordsProblems({ cfg, dir });
    if (problems.length) {
      console.log(`ERROR · the records of judged runs do not hold (${problems.length}):\n${problems.map((p) => `  ${p}`).join("\n")}`);
      process.exit(1);
    }
    console.log(`JUDGED_RECORDS every judged check of the suite has a fresh sealed record of a judged run`);
  }
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--suite");
  const dir = at > 0 ? process.argv[at + 1] : null;
  if (!dir || !existsSync(dir)) {
    console.log(`ERROR · give the judged suite with --suite DIR: ${dir ?? "(none)"} is no directory`);
    process.exit(2);
  }
  const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim() || process.cwd();
  const files = readdirSync(dir).filter((f) => f.endsWith(".judged.mjs")).sort().map((f) => join(dir, f));
  const screens = files.some((f) => /\bJUDGE_SCREENS\b/.test(read(f)));
  const wrong = judgedRunProblems({ root, files, screens });
  if (wrong.length) {
    console.log(`ERROR · the judged tests do not run (${wrong.length}):\n${wrong.map((w) => `  ${w}`).join("\n")}`);
    process.exit(1);
  }
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const commit = spawnSync("git", ["-C", root, "rev-parse", "--verify", "HEAD"], { encoding: "utf8", env: gitEnv() }).stdout?.trim() || "unknown";
  const changed = treeChanges(root);
  // Where the judgements of the run are kept, each with its check and the screens its test kept (D-202).
  const judgedFile = `${reportPath(process.env.JUDGE_VERDICTS, commit)}.judged`;
  mkdirSync(dirname(judgedFile), { recursive: true });
  writeFileSync(judgedFile, "");
  env.JUDGE_RUN = judgedFile;
  const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap", ...files], { encoding: "utf8", env, maxBuffer: 1 << 26 });
  const judged = readFileSync(judgedFile, "utf8").split("\n").filter(Boolean).flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  });
  const rep = judgedReport(r.stdout ?? "", files);
  const problems = [...(!rep.report ? ["the run of node --test wrote no TAP report"] : []), ...rep.failed.map((l) => `failed: ${l}`), ...rep.skipped.map((l) => `skipped or todo: ${l}`), ...(r.status !== 0 && !rep.failed.length ? [`node --test ended with ${r.status}: ${(r.stderr ?? "").trim().split("\n").slice(-3).join(" / ")}`] : []), ...(!rep.passed ? ["no judged test passed"] : [])];
  // The report of the run, for the writer of the records of judged runs (D-202): with the exit of this
  // command itself, taken after its own refusals, so that a run the command fails, a skipped helper test
  // among them, qualifies for no record.
  const out = reportPath(process.env.JUDGE_VERDICTS, commit);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify({ commit, changed, time: new Date().toISOString(), status: r.status, exit: problems.length ? 1 : 0, passed: rep.passed, tests: tapTests(r.stdout ?? "", files), judged: judged.filter((j) => j.check), captures: judged.filter((j) => j.capture) }, null, 2)}\n`);
  if (problems.length) {
    console.log(`ERROR · the judged tests (${problems.length}):\n${problems.map((p) => `  ${p}`).join("\n")}`);
    process.exit(1);
  }
  console.log(`JUDGED ${rep.passed} passed in ${files.length} files, none skipped`);
}
