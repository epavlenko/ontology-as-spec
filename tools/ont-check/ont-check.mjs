// Drift check between the ontology and everything that refers to it: the generated tooltips,
// contracts and reference pages, the mockup and its map, the decision log, the implementation table,
// the check catalogue, the tests, the tickets, the documentation, and the older verification map.
// Usage: node tools/ont-check/ont-check.mjs [--config path/to/ont.config.json] [--coverage]
//          [--gap [path/to/ticket.md]] [--next] [--decisions] [--review <base>] [--run]
// --coverage also prints which checks and test suites prove each implemented concept, and where code names it.
// --gap also prints the work left: target concepts with their checks, untested checks, divergences;
//   with a ticket, only its slice, and the exit code is 1 until the slice is done. Without one, each
//   target says what it waits for: a ticket, a deferral, the owner, another target, or nothing (ready).
// --next also prints the next slice to build, as IDs: and Checks: lines for a ticket.
// --decisions also prints every entry of the decision log: in force, tentative or superseded by what,
//   and the later entries that name it.
// --run also runs every trace of the catalogue on the oracle (D-93) and prints each check's result.
// --gates also names each key of the list of the audit's keys with no record of stages and gates and each with two
//   or more, the records of a key neither listed nor an obligation, and the waits by task (D-250): as information,
//   or as a refusal AUDIT_KEY_OPEN where the configuration at --base, or else this one, sets gatesRequired (D-298).
// --goal <goal> reads the end of a goal from the records and the configuration of HEAD (derived.goal-done, D-298).
// --confine <root>, with --review <base> --json alone, is the guard's run of the list of the change: every read
//   of a file passes the boundary of lib.mjs, and one outside root ends the run with READ_OUTSIDE (D-190).
// Exit code 1 on any error. Prints ONT_OK when everything is consistent.
// First: lib.mjs, which, given --confine <root>, sets the boundary of the checked tree for every read of the run
// as it is evaluated, before any other module of the checker (D-190).
import "./lib.mjs";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import {
  shardOf,
  DEFAULT_REQUIRE,
  agentPathProblems,
  backtickIds,
  codeNames,
  decisionEntries,
  departureOf,
  idPattern,
  listFiles,
  loadApproach,
  latinTextProblems,
  loadConfig,
  axisValue,
  parseCannotOccur,
  parseChecks,
  parseGlossary,
  parseImplemented,
  parseOtherWords,
  parseRetired,
  parseObligationRecords,
  readAuditKeys,
  holdOf,
  slug,
  STAGES,
  MARK_KINDS,
  OBLIGATION_CLASSES,
  TEXT_KEY,
  proseText,
  visibleText,
  wordPattern,
  read,
  renderApproach,
  renderGlossary,
  SECTION_KEY,
  section,
  keySpans,
  sectionKey,
  tagIds,
  readTestReport,
  fixTestState,
  controlTestState,
  reportTests,
  configObligations,
  configNarrowings,
  narrowsOf,
  leftOut,
  reportGiven,
  docSetFiles,
  isFile,
  guideSections,
  loadCopyInfo,
  readOwnData,
  APPROACH_REPO,
  OLD_PROOF,
  PROOFS,
  untested,
} from "./lib.mjs";
import { REF_TYPE, buildContracts, parseShows, renderContracts } from "./contracts.mjs";
import { parseAnchors, renderReference, stampOf, undeclaredSections } from "./docs.mjs";
import { CAUSE_CHECK, renderReview, reviewChange } from "./review.mjs";
import { currentRun, latestRecordTime, parseRunTexts, parseRuns, recordVerdicts, runShownWhy, runStamp, runsDue, WAYS } from "./manual-runs.mjs";
import { LATER_DIR, LIMITATIONS_FILE, renderRounds } from "./review-rounds.mjs";
import { checkRegister, projectContext, sourcesWrong } from "./sources.mjs";
import { FINDINGS_CHECK, acceptanceProblems, goalProofLacks, goalTaskLack, failedCause, fixesRange, gitEnv, heldByFixes, openWindow, overlaps, parseTaskRecords, approvedHash, readStatement, readTaskInputs, reportingFrom, taskNext, taskView, resolveRecords, rulesInput, spendOf, roundWindow, taskIds, taskState, unjudgedFindings } from "./tasks.mjs";
import { goalLineProblem } from "./spend.mjs";
import { compareRules, configAt, githubRepo, localRecordNotes, mainRef, recordDirs, rulesInForce, workCommit } from "./merge-gate.mjs";
import { briefsDir, pendingBriefs } from "./briefs.mjs";
import { sealed, timeAfter } from "./seal.mjs";
import { PERFORMERS, outsideRecord as outsideRecordText } from "./manual-runs.mjs";
const outsideRecordOf = (text) => outsideRecordText(text, 1, { latinOnly: true });
import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { entriesHeldByEvidence, parseProductRecords, parseReleasesFile, productReleaseProblems, protocolEvidenceConfigs, protocolReleaseProblems, releaseHold, releaseNews, releaseScope, runningNow } from "./releases.mjs";
import { emptyTests, mutate, registry } from "./code-traces.mjs";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import { checkForms, checkTraces, evalForm, readForms, readOneForm, readTraces, runTrace } from "./oracle.mjs";

const groupBy = (xs, key) =>
  xs.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map());

// --confine <root> is the guard's: only with --review and --json, for the list of the change (D-190).
const confined = process.argv.includes("--confine");
if (confined && !(process.argv.includes("--review") && process.argv.includes("--json"))) {
  console.error("--confine is the guard's run of the list of the change: give it with --review <base> --json");
  process.exit(2);
}
const arg = process.argv.indexOf("--config");
const cfg = loadConfig(arg > 0 ? process.argv[arg + 1] : "ont.config.json");
const { classes } = cfg;

const ids = (text) => backtickIds(text, classes);
const diff = (a, b) => [...a].filter((x) => !b.has(x)).sort();
const errors = [];
// An error of a flag or of the configuration it needs: printed, and counted, so that the run never ends
// with ONT_OK and exit 0 after it (D-129). Every ERROR of this file goes through fail or report; with a
// code, the run stops there.
// ont: inv.error-fails-run
const fail = (message, code = null) => {
  console.log(`ERROR · ${message}`);
  if (code !== null) process.exit(code);
  errors.push(message);
};

// --run-suites DIR [--base REF] (D-202): runs each file of each suite the report covers alone, given --base REF by the suites the
// configuration at the base leaves out too (leftOut, D-232), and each file of
// systemTests, with the built-in reporters of node --test, the spec one for people and the TAP one into
// DIR/<suite>/<path of the file in its suite>.tap, or DIR/systemTests/<path of the file in the
// configuration>.tap, so that a test is of the file and the suite whose report holds it; the runs go side
// by side, as many as the machine has cores. Exits 1 when a run failed, and runs no check. --shard I/N runs only the files
// of shard I of N (shardOf, D-302), as the jobs of the shards of the full check run them.
//   node tools/ont-check/ont-check.mjs --config ont.config.json --run-suites test-report/root --base REF
// ont: action.run-suites
if (process.argv.includes("--run-suites")) {
  const out = process.argv[process.argv.indexOf("--run-suites") + 1];
  if (!out || out.startsWith("--")) fail("--run-suites needs the directory of the reports", 2);
  const dir = resolve(process.cwd(), out);
  const at = process.argv.indexOf("--base");
  const left = leftOut(cfg, at < 0 ? null : baseAt(process.argv[at + 1]).raw);
  const slash = (x) => x.split("\\").join("/");
  const runs = [
    ...cfg.testSuites.filter((t) => !left.has(t.name)).flatMap((t) => {
      mkdirSync(join(dir, t.name || "unnamed"), { recursive: true });
      return listFiles(t.dir, t.match).map((f) => ({ file: f, tap: join(dir, t.name || "unnamed", `${slash(relative(t.dir, f))}.tap`) }));
    }),
    ...(cfg.systemTests.length ? (mkdirSync(join(dir, "systemTests"), { recursive: true }), cfg.systemTests.map((f) => ({ file: f, tap: join(dir, "systemTests", `${slash(relative(cfg.base, f))}.tap`) }))) : []),
  ];
  // --shard I/N (D-302): only the files of shard I of N, the files going to the shards by size, the largest
  // first, each to the shard with the fewest bytes so far, ties to the lower shard.
  const sh = process.argv.indexOf("--shard");
  let mine = runs;
  if (sh >= 0) {
    const m = String(process.argv[sh + 1] ?? "").match(/^(\d+)\/(\d+)$/);
    const [i, n] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
    if (!m || n < 1 || i < 1 || i > n) fail(`--shard needs I/N with 1 <= I <= N, such as 1/4: ${process.argv[sh + 1] ?? "(none)"}`, 2);
    mine = shardOf(runs.map((r) => ({ ...r, size: statSync(r.file).size })), i, n);
  }
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  // The shard is this run's, never the tests': a test that runs test:ci in a copy runs all of the copy (D-302).
  delete env.SHARD;
  let failed = 0;
  let next = 0;
  const one = () => {
    const r = mine[next++];
    if (!r) return Promise.resolve();
    mkdirSync(dirname(r.tap), { recursive: true });
    return new Promise((done) => {
      const child = spawn(process.execPath, ["--test", "--test-reporter=spec", "--test-reporter-destination=stdout", "--test-reporter=tap", `--test-reporter-destination=${r.tap}`, relative(process.cwd(), r.file) || r.file], { env });
      let text = "";
      child.stdout.on("data", (d) => (text += d));
      child.stderr.on("data", (d) => (text += d));
      child.on("close", (code) => {
        process.stdout.write(`# ${relative(process.cwd(), r.file)}\n${text}`);
        if (code !== 0) failed++;
        done();
      });
    }).then(one);
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, one));
  console.log(`RUN_SUITES ${mine.length} files${sh >= 0 ? ` of ${runs.length}, shard ${process.argv[sh + 1]}` : ""} · ${failed} failed · reports in ${relative(process.cwd(), dir) || "."}`);
  process.exit(failed ? 1 : 0);
}
// --run-apart <suite> (action.run-apart, D-231): runs each file of a suite the report leaves out alone, one after
// another, with the spec reporter of node --test for people and the TAP one into a temporary directory, and reads
// each report by the one reader of lib.mjs; exits 1 when the suite has no file, a run ended with a code that is
// not 0 or gave no TAP report, or a check the suite names did not pass in those reports (derived.report-proven):
// skipped, todo, failed or not found. A suite the report covers, or a name of no suite, is refused with 2. Given
// --base REF, a suite the configuration at the base does not leave out, as leftOut says with that base for
// --run-suites and --report too, is not run apart: --run-suites with that base runs it, so this runs nothing and
// exits 0, and a run of CI that gives both the base runs the suite once (D-232). It runs no check. test:audit runs
// the approach's suite audit so (field.test-suite.audit-command, D-230), and CI gives it the base.
//   node tools/ont-check/ont-check.mjs --config ont.config.json --run-apart audit [--base REF]
// ont: action.run-apart, field.test-report.exclude
if (process.argv.includes("--run-apart")) {
  const name = process.argv[process.argv.indexOf("--run-apart") + 1];
  if (!name || name.startsWith("--")) fail("--run-apart needs the name of a suite the report leaves out", 2);
  const t = cfg.testSuites.find((s) => s.name === name);
  if (!t) fail(`--run-apart: no suite ${name} in ${relative(process.cwd(), cfg.file) || cfg.file}`, 2);
  if (!(cfg.testReport?.exclude ?? []).includes(name)) fail(`--run-apart: the ${name} suite is covered by the report, which --run-suites runs; only a suite testReport.exclude leaves out runs apart`, 2);
  const baseFlag = process.argv.indexOf("--base");
  if (baseFlag >= 0 && !leftOut(cfg, baseAt(process.argv[baseFlag + 1]).raw).has(name)) {
    console.log(`RUN_APART ${name}: not run apart: the configuration at the base ${process.argv[baseFlag + 1]} does not leave it out of the report, so --run-suites with that base runs it with the covered suites (D-232)`);
    process.exit(0);
  }
  const files = listFiles(t.dir, t.match);
  if (!files.length) fail(`the ${name} suite has no file in ${relative(process.cwd(), t.dir) || "."}`, 1);
  const dir = mkdtempSync(join(tmpdir(), "ont-run-apart-"));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const problems = [];
  const passed = new Set();
  for (const f of files) {
    const tap = join(dir, `${relative(t.dir, f).split("\\").join("/").replaceAll("/", "__")}.tap`);
    const shown = relative(process.cwd(), f) || f;
    console.log(`# ${shown}`);
    const r = spawnSync(process.execPath, ["--test", "--test-reporter=spec", "--test-reporter-destination=stdout", "--test-reporter=tap", `--test-reporter-destination=${tap}`, shown], { env, stdio: ["ignore", "inherit", "inherit"] });
    if (r.status !== 0) problems.push(`a run of ${shown} ended with ${r.status ?? r.signal}`);
    const g = reportGiven(tap);
    if (!g.given) problems.push(`the run of ${shown} gave no TAP report: its report ${g.why}`);
    else reportTests(g.text, f, process.cwd(), { classes: [...classes, "check"] }).passing.forEach((c) => c.tags.forEach((x) => passed.add(x)));
  }
  rmSync(dir, { recursive: true, force: true });
  problems.push(...t.checks.filter((x) => !passed.has(x)).map((x) => `${x}: no test with its tag ran and passed`));
  if (problems.length) {
    fail(`the run of the ${name} suite apart (action.run-apart) (${problems.length}):\n${problems.map((x) => `  ${x}`).join("\n")}`, 1);
  }
  console.log(`RUN_APART ${name}: ${files.length} files · checks passed: ${t.checks.join(", ") || "none named"}`);
  process.exit(0);
}
// The checks of the approach's catalogue that an error of the full check holds, each printed on a line
// "CHECK <id>" after the error, so that the output names the check that refused the edit (D-202).
const HELD_BY = [
  // The errors of the decision log, each with its check (D-270).
  [/^duplicate entries in the decision log$/, ["check.decision.duplicate-number"]],
  [/^decision references without an entry in the log$/, ["check.decision.unknown-reference"]],
  [/^Supersedes lines that name no older entry$/, ["check.decision.supersedes-older"]],
  [/^process entries that extend or override the approach wrongly$/, ["check.decision.departure-malformed"]],
  [/^entries and headings of the decision log that its patterns do not read/, ["check.decision.form-unread"]],
  [/^CONFIG_NARROWED · /, ["check.check.narrowed"]],
  [/^RELEASE_(?:JUDGED_MISSING|RUN_DUE) · pending releases of the protocol/, ["check.protocol-release.publish-refuses"]],
  [/^RELEASE_(?:JUDGED_MISSING|RUN_DUE) · records of releases/, ["check.product-release.evidence-consumed"]],
  [/^rows of the catalogue that look like a check/, ["check.check.row-unreadable"]],
  [/^duplicate checks in the catalogue$/, ["check.check.duplicate"]],
  [/^checks outside their section /, ["check.check.wrong-section"]],
  [/^catalogue sections whose key names no ontology section /, ["check.check.section-key-unmatched"]],
  [/^axis values that no check covers /, ["check.check.axis-value-uncovered"]],
  [/^test suites with the same name$/, ["check.test-suite.duplicate-name"]],
  [/^checks in .*tests but not in the catalogue$/, ["check.test.unknown-check"]],
  [/^checks of review or run tagged in .*tests /, ["check.test.tags-manual"]],
  [/^checks in .*tests whose concepts are not all implemented$/, ["check.test.proves-unbuilt"]],
  [/^tickets without an `IDs:` line$/, ["check.ticket.no-ids"]],
  [/^formal forms that break the form of their block /, ["check.formal-form.out-of-order"]],
  [/^rows without a formal form$/, ["check.formal-form.missing"]],
  [/^names in formal forms that are not defined$/, ["check.formal-form.unknown-name", "check.formal-form.cycle"]],
  [/^traces that do not hold on the oracle$/, ["check.trace.fails"]],
  // The errors of the register of sources, each with its check (D-308).
  [/^the register of sources cannot be read/, ["check.source-register.unreadable"]],
  [/^sections, lines and rows of the register of sources out of form/, ["check.source-register.malformed"]],
  [/^approach\.json next to the tool carries no forms of the register of sources/, ["check.source-register.forms-carried"]],
  [/^statements and sources of the register of sources with a problem/, ["check.source-register.reported-every-run"]],
  [/^obligations the configuration at the base .* gives, and this one no longer does/, ["check.check.required-kept"]],
  [/^judged checks named by a suite the report covers/, ["check.check.judged-named-apart"]],
  // The errors of the generated files, of retired and unreferenced IDs, of untested and untraced checks, of
  // tickets and of review paths, each with the approach's check that holds it (D-216).
  [/^retired IDs named in code$/, ["check.implementation-row.code-name-retired"]],
  [/^retired IDs still in use outside the decision log$/, ["check.retired-id.used-outside-log"]],
  [/^generated approach IDs differ from the ontology/, ["check.agent-rules.approach-ids-stale"]],
  [/^generated glossary differs/, ["check.mockup-element.tooltips-stale"]],
  [/^generated contracts differ/, ["check.contract.stale"]],
  [/^generated reference differs/, ["check.reference-page.stale"]],
  [/^concepts without a check$/, ["check.check.required-missing"]],
  [/^(?:implemented )?concepts the .+ do not explain$/, ["check.doc-set.unexplained"]],
  [/^glossary concepts nobody refers to$/, ["check.concept.dead-row"]],
  [/^records of stages and gates out of form$/, ["check.concept.obligation-record-formed"]],
  [/^inputs of the records of stages and gates that do not read$/, ["check.audit-key.gates-listed"]],
  [/^automatic checks of implemented concepts without a test$/, ["check.check.untested"]],
  [/^checks with no trace and no Not traced line$/, ["check.trace.untraced"]],
  [/^IDs in the map but not in the mockup$/, ["check.mockup-element.map-and-mockup-differ"]],
  [/^checks the .* suite names, of implemented concepts, that none of its tests implements$/, ["check.test-suite.unimplemented-check"]],
  [/^implemented concepts without a test in the .* suite$/, ["check.test-suite.uncovered-concept"]],
  [/^checks in tickets but not in the catalogue$/, ["check.ticket.unknown-check"]],
  [/^ticket checks that name none of the ticket's IDs$/, ["check.ticket.unrelated-check"]],
  [/^tickets added or changed without the sections of the template/, ["check.ticket.sections-kept"]],
  [/^concepts that need a check, and no catalogue under checks in the configuration/, ["check.check.catalogue-configured"]],
  [/^concepts under reviewPaths without a check of review or run/, ["check.agent-rules.review-path-unchecked"]],
  [/^tests of systemTests registered twice under one title/, ["check.test-report.custom-not-trace", "check.trace.title-once"]],
  // The gates of the text of this repository (D-290): the letters of its text and the paths its agent rules name.
  [/^text in letters other than Latin /, ["check.agent-rules.english-text"]],
  [/^paths the agent instructions name that do not exist/, ["check.agent-rules.paths-exist"]],
];
// The codes of the gates an error of the full check holds (D-251), each printed on a line of diagnostics
// "ERROR · <code> · …" after the error, which the writer of gate proofs reads (diagnosticCodes): an action
// with no check where the configuration requires the class action (action.add-concept), and a row of the
// catalogue out of form (inv.check-well-formed). The items an error names that are the gate's, or none.
// ont: action.add-concept, inv.check-well-formed
const GATE_CODES = [
  [/^concepts without a check$/, "ACTION_UNCHECKED", "actions without a check, which the configuration requires (action.add-concept)", (items) => items.filter((x) => x.startsWith("action."))],
  [/^rows of the catalogue that look like a check/, "CHECK_ROW_MALFORMED", "rows of the catalogue out of form (inv.check-well-formed)", (items) => items],
  [/^malformed checks: /, "CHECK_ROW_MALFORMED", "rows of the catalogue out of form (inv.check-well-formed)", (items) => items],
  // The gates of task enforcement-templates-e2e (D-296): an outcome of an action neither covered nor ruled out
  // (inv.axis-values-covered), concepts that need a check with no catalogue in the configuration
  // (inv.required-concepts-checked), and a ticket added or changed without the sections of the template
  // (action.cut-slice).
  // ont: inv.axis-values-covered, inv.required-concepts-checked, action.cut-slice
  [/^axis values that no check covers and no Cannot occur line rules out$/, "AXIS_UNCOVERED", "values of an axis that no check covers and no Cannot occur line rules out (inv.axis-values-covered)", (items) => items],
  [/^concepts that need a check, and no catalogue under checks in the configuration/, "CHECKS_UNCONFIGURED", "concepts that need a check, with no catalogue to hold it (inv.required-concepts-checked)", (items) => items],
  [/^tickets added or changed without the sections of the template/, "TICKET_UNBOUNDED", "tickets without the sections of their bounds and permissions (action.cut-slice)", (items) => items],
];
const report = (label, items, fatal = true, limit = Infinity) => {
  if (!items.length) return;
  const shown = items.length > limit ? [...items.slice(0, limit), `… ${items.length - limit} more`] : items;
  console.log(`${fatal ? "ERROR" : "info"} · ${label} (${items.length}):\n  ${shown.join("\n  ")}`);
  if (fatal) for (const id of HELD_BY.find(([re]) => re.test(label))?.[1] ?? []) console.log(`CHECK ${id}`);
  if (fatal)
    for (const [re, code, what, of] of GATE_CODES) {
      const held = re.test(label) ? of(items) : [];
      if (held.length) console.log(`ERROR · ${code} · ${what}: ${held.join(", ")}`);
    }
  if (fatal) errors.push(label);
};

const md = read(cfg.ontology);
const { ONT, rows, notes } = parseGlossary(md);
const glossary = new Set(Object.keys(ONT));
const retired = parseRetired(md, cfg.headings.retired);
const retiredSection = retired.size ? section(md, cfg.headings.retired) : "";
// The records of stages and gates (D-250): like the retired table, not the text of the ontology, so that a record
// holds no concept alive and is no use of a retired ID.
// ont: inv.obligation-record-formed
const gatesSection = cfg.headings.gates && md.includes(cfg.headings.gates) ? section(md, cfg.headings.gates) : "";
// The ontology text: everything except the ID cell of each definition row, the retired table and the records of
// stages and gates.
const body = new Set(
  ids(
    rows.reduce(
      (text, r) => text.replace(r.line, r.line.replace(`\`${r.id}\``, "")),
      md.replace(retiredSection, "").replace(gatesSection, ""),
    ),
  ),
);

// IDs of external ontologies (examples quoted in the text of a method, fixtures in its tests) are
// known but not this ontology's: they are skipped wherever IDs are resolved.
const external = new Set(
  cfg.external.flatMap((e) => [
    ...(e.ontology ? Object.keys(parseGlossary(read(e.ontology)).ONT) : []),
    ...(e.ontology ? [...parseRetired(read(e.ontology), cfg.headings.retired).keys()] : []),
    ...(e.checks ? parseChecks(read(e.checks)).map((c) => c.id) : []),
  ]),
);
const ours = (set) => new Set([...set].filter((x) => glossary.has(x) || !external.has(x)));

// The approach's own IDs, copied with the tool (D-53): agent instructions and process entries of a
// project name rules of the approach, which its ontology does not define.
const approach = loadApproach();
// File names such as `action.yml` or `view.tsx` look like IDs of the approach's classes and are not.
const FILE_NAME = /\.(md|mdx|txt|json|jsonc|ya?ml|toml|ini|lock|m?js|cjs|jsx|tsx?|html?|css|scss|py|rb|go|rs|java|kt|swift|sh|sql|csv|svg|png|jpe?g)$/;
const anyIds = (text) =>
  backtickIds(text, [...new Set([...classes, ...(approach?.classes ?? [])])]).filter((x) => !FILE_NAME.test(x));
const ofApproach = (x) => Boolean(approach?.ids.has(x) || approach?.retired.has(x));

// The glossary is the only source of IDs: everything that refers to a concept must find it there.
// A retired ID resolves in the decision log, which is never edited; anywhere else it is drift.
// ont: inv.references-defined, inv.known-classes, ent.retired-id, edge.retired-id.replaced-by, edge.retired-id.decision, inv.retired-not-defined, inv.retired-only-in-log, inv.replacement-exists
const retiredUse = [];
const unknown = (label, where, set, allowRetired = false) => {
  const missing = diff(ours(set), glossary);
  const old = missing.filter((x) => retired.has(x));
  if (!allowRetired)
    retiredUse.push(...old.map((x) => `${x} in ${where}, now ${retired.get(x) ?? "removed"}`));
  report(label, missing.filter((x) => !retired.has(x)));
};
const isId = idPattern(classes);
report(
  "glossary IDs of a class not listed in the config",
  [...glossary].filter((x) => !isId.test(x)),
);
unknown("IDs in the ontology text but not in the glossary", "the ontology text", body);
report(
  "retired IDs still defined in the glossary",
  [...retired.keys()].filter((x) => glossary.has(x)),
);
report(
  "retired IDs replaced by an ID not in the glossary",
  [...retired].filter(([, now]) => now && !glossary.has(now)).map(([x, now]) => `${x} → ${now}`),
);

// Definition tables: kinds in the configured order, the kind named on the first row of each group,
// and a field or relation in the table of the entity its ID names (field.loan.due-date → ent.loan).
// ont: ent.concept, field.concept.id, field.concept.kind, field.concept.term, field.concept.type, field.concept.definition, edge.concept.entity, rule.kind-order, rule.scoped-ids, inv.one-definition-row, inv.kind-named-once, inv.field-in-its-entity
const cls = (id) => id.split(".")[0];
const tables = groupBy(rows, (r) => r.table);
const outOfOrder = [];
const badKind = [];
const misplaced = [];
const twoEntities = [];
for (const t of tables.values()) {
  const ents = t.filter((r) => cls(r.id) === "ent");
  if (ents.length > 1) twoEntities.push(ents.map((r) => r.id).join(", "));
  const entity = ents[0]?.id.split(".")[1];
  t.forEach((r, i) => {
    const prev = t[i - 1];
    if (prev && classes.indexOf(cls(r.id)) < classes.indexOf(cls(prev.id)))
      outOfOrder.push(`${r.id} after ${prev.id}`);
    if (cfg.kinds) {
      const want = !prev || cls(prev.id) !== cls(r.id) ? cfg.kinds[cls(r.id)] : "";
      if (r.kind !== want)
        badKind.push(`${r.id}: "${r.kind}", expected ${want ? `"${want}"` : "an empty cell inside its group"}`);
    }
    if (cfg.scoped.includes(cls(r.id))) {
      const [c, owner, ...name] = r.id.split(".");
      if (!name.length) misplaced.push(`${r.id}: expected ${c}.<entity>.<name>`);
      else if (!glossary.has(`ent.${owner}`)) misplaced.push(`${r.id}: no entity ent.${owner}`);
      else if (owner !== entity)
        misplaced.push(`${r.id}: belongs in the table of ent.${owner}${entity ? `, not ent.${entity}` : ""}`);
    }
  });
}
report("definition rows out of kind order (run format-ontology.mjs)", outOfOrder);
report("Kind cells that do not match the row's class (run format-ontology.mjs)", badKind);
report("fields or relations outside their entity's table", misplaced);
report("definition tables with more than one entity", twoEntities);

// Implementation status: | `id` | `path`, `path` | note |. Files must exist; completeness is a human call.
// Set "implementation": null under headings until there is code.
// ont: ent.implementation-row, field.implementation-row.files, field.implementation-row.note, edge.implementation-row.concept, inv.implementation-files-exist, derived.implemented, derived.target
const implRows = parseImplemented(md, cfg.headings.implementation);
const implemented = new Set(implRows.map(([id]) => id));
const implFiles = [...new Set(implRows.flatMap(([, files]) => files))];
unknown("IDs in the implementation table but not in the glossary", "the implementation table", implemented);
report(
  "files from the implementation table not found",
  implFiles.filter((f) => !existsSync(resolve(cfg.root, f))),
);

// Code names the concepts it implements in a comment, "// ont: rule.renewal" (D-57). The names in the
// files of the implementation table and of the configured code directories resolve; an implemented
// concept that the files of its row do not name is listed as information, since a name is not an
// implementation and the table still says where a concept is built (D-38), or fails when the
// configuration requires names, so a cleanup that deletes them cannot pass unseen (D-66).
// ont: derived.named-in-code, inv.code-names-resolve, inv.implemented-named, inv.code-has-owner
const namedIn = new Map();
{
  // A file of the code directories that names no defined concept serves nothing the ontology says (D-75).
  const codeFiles = new Set(cfg.code.flatMap((c) => listFiles(c.dir, c.match)));
  const files = new Set([
    ...implFiles.map((f) => resolve(cfg.root, f)).filter((f) => existsSync(f)),
    ...codeFiles,
  ]);
  const undefinedNames = [];
  const retiredNames = [];
  // A doc anchor in such a file may name a check of the catalogue, as anchors do (D-41).
  const catalogue = new Set(cfg.checks ? parseChecks(read(cfg.checks.file)).map((c) => c.id) : []);
  for (const f of files) {
    const rel = relative(cfg.root, f);
    for (const x of new Set(codeNames(read(f), /\.(md|markdown)$/i.test(f)))) {
      if (glossary.has(x)) namedIn.set(x, [...(namedIn.get(x) ?? []), rel]);
      else if (external.has(x) || catalogue.has(x)) continue;
      else if (retired.has(x)) retiredNames.push(`${rel}: ${x}, now ${retired.get(x) ?? "removed"}`);
      else undefinedNames.push(`${rel}: ${x}`);
    }
  }
  const owned = new Set([...namedIn.values()].flat());
  report(
    "code files that name no concept of the ontology",
    [...codeFiles].map((f) => relative(cfg.root, f)).filter((f) => !owned.has(f)),
    cfg.codeNames.owner,
    cfg.codeNames.owner ? Infinity : 20,
  );
  report("IDs named in code that the ontology does not define", undefinedNames);
  report("retired IDs named in code", retiredNames);
  const rowFiles = new Map();
  for (const [id, fs] of implRows) rowFiles.set(id, [...(rowFiles.get(id) ?? []), ...fs]);
  report(
    "implemented concepts that the files of their row do not name",
    [...rowFiles].filter(([id, fs]) => glossary.has(id) && !fs.some((f) => namedIn.get(id)?.includes(f))).map(([id]) => id),
    cfg.codeNames.require,
    cfg.codeNames.require ? Infinity : 20,
  );
}

// Known divergences: bullets under the configured heading, each naming the concepts involved.
// --gap matches a divergence to a ticket by those IDs, so a line that names none belongs to no slice.
// ont: ent.divergence, field.divergence.description, edge.divergence.concepts, inv.divergence-names-concepts
const divHeading = cfg.headings.divergences
  ? md.split("\n").find((l) => l.startsWith(cfg.headings.divergences))
  : null;
const divergenceLines = divHeading ? section(md, divHeading).split("\n").filter((l) => /^- /.test(l)) : [];
report(
  "known divergences that name no concept by ID",
  divergenceLines.filter((l) => !ids(l).some((x) => glossary.has(x))).map((l) => l.slice(0, 70)),
);

// Generated tooltips are compared whole: catches both a forgotten regeneration and a hand edit.
// ont: inv.tooltips-generated
if (cfg.glossaryOut) {
  const expected = renderGlossary(ONT, relative(cfg.base, cfg.ontology));
  const actual = existsSync(cfg.glossaryOut) ? read(cfg.glossaryOut) : "";
  report(
    "generated glossary differs from the ontology (run gen-glossary.mjs)",
    actual === expected ? [] : [relative(cfg.base, cfg.glossaryOut)],
  );
}

// Contracts: every field and relation row has a type from the vocabulary, and the generated
// JSON Schema equals what the generator would write now.
if (cfg.contracts) {
  const { problems, schema } = buildContracts(rows, ONT, cfg);
  report("types that cannot become a contract", problems);
  if (!problems.length) {
    const actual = existsSync(cfg.contracts.out) ? read(cfg.contracts.out) : "";
    report(
      "generated contracts differ from the ontology (run gen-contracts.mjs)",
      actual === renderContracts(schema) ? [] : [relative(cfg.base, cfg.contracts.out)],
    );
  }
}

// The sections of the project's run guides, the doc sets that list the checks of run (D-156): where
// --review points a reviewer for each check of run, and, in the approach's repository, what
// approach.json carries for each.
const runGuides = guideSections(cfg.docSets.filter((d) => d.checks.includes("run")).flatMap((d) => docSetFiles(d)), cfg.base, parseAnchors);
// The keys of an earlier version the configuration still uses (rule.tool-before-files, D-157).
// ont: rule.tool-before-files
report("configuration keys of an earlier version, read as before (rename them)", cfg.oldKeys.map(([a, b]) => `${a}: write ${b}`), false);

// The approach's own repository writes its IDs next to the tool, and they match its ontology (D-53).
// ont: inv.approach-ids-current
if (cfg.approachIds) {
  const actual = existsSync(cfg.approachIds.out) ? read(cfg.approachIds.out) : "";
  report(
    "generated approach IDs differ from the ontology (run gen-approach.mjs)",
    actual === renderApproach(ONT, retired, cfg.checks ? parseChecks(read(cfg.checks.file)) : [], runGuides) ? [] : [relative(cfg.base, cfg.approachIds.out)],
  );
}

// Mockup: data-ont attributes plus quoted IDs in scripts ('view.catalog').
// ont: ent.mockup-element, edge.mockup-element.concept, inv.dynamic-ids-declared
const classAlt = classes.join("|");
const html = cfg.mockup.map(read).join("\n");
const used = new Set([
  ...[...html.matchAll(/data-ont="([a-z][a-z0-9.-]+)"/g)].map((m) => m[1]),
  ...[...html.matchAll(new RegExp(`'((?:${classAlt})\\.[a-z0-9.-]+)'`, "g"))].map((m) => m[1]),
]);
if (cfg.mockup.length) {
  unknown("data-ont in the mockup but not in the glossary", "the mockup", used);
  // IDs built from a template (data-ont="derived.${key}") are declared in a comment so the check
  // sees them. The comment proves nothing, so every declared class needs a live template.
  const declared = [
    ...new Set(
      [...html.matchAll(/\/\* data-ont dynamic[^*]*\*\//g)].flatMap((m) =>
        [...m[0].matchAll(/'([a-z]+)\.[a-z0-9.-]+'/g)].map((x) => x[1]),
      ),
    ),
  ];
  report(
    "class declared dynamic but the mockup has no data-ont template for it",
    declared.filter((c) => !html.includes(`data-ont="${c}.\${`)),
  );
}

// Map: the ID column of every table row. The map and the mockup describe the same set of elements.
// ont: ent.map-row, field.map-row.shows, edge.map-row.concept, inv.mockup-matches-map
let mapped = new Set();
if (cfg.map) {
  const map = read(cfg.map.file);
  const col = cfg.map.idColumn;
  mapped = new Set(
    map
      .split("\n")
      .filter((l) => l.startsWith("|"))
      .flatMap((l) => ids(l.split("|")[col] ?? "")),
  );
  unknown("IDs in the map but not in the glossary", "the map", mapped);
  report("IDs in the map but not in the mockup", diff(mapped, used));
  report("data-ont in the mockup but not in the map", diff(used, mapped));
}

// Decision log: IDs exist, references point at real entries, entries are not duplicated.
// ont: ent.decision, field.decision.number, field.decision.status, field.decision.date, field.decision.choice, field.decision.why, field.decision.rejected, field.decision.title, edge.decision.concepts, inv.decision-numbers-unique, inv.decision-references-resolve, inv.entry-form-read
const decisionLog = [];
if (cfg.decisions) {
  const dec = read(cfg.decisions.file);
  unknown(
    "IDs in the decision log but not in the glossary",
    "the decision log",
    new Set(ids(dec).filter((x) => glossary.has(x) || !ofApproach(x))),
    true,
  );
  const entries = [...dec.matchAll(cfg.decisions.entry)].map((m) => m[1]);
  // The references of the ontology and the map, and of the tickets, the pages of the doc sets but the generated
  // ones, and the files of code the check reads, those of the implementation table and those under `code`, each
  // named by its file (inv.decision-references-resolve, D-270).
  const generated = new Set([...cfg.references.map((r) => r.out), cfg.approachIds?.out, cfg.contracts?.out, cfg.glossaryOut, cfg.ontology, cfg.decisions.file].filter(Boolean).map((f) => resolve(f)));
  const refFiles = [
    ...(cfg.tickets ? listFiles(cfg.tickets.dir, cfg.tickets.match) : []),
    ...cfg.docSets.flatMap((d) => docSetFiles(d)),
    ...implRows.flatMap(([, files]) => files).map((f) => resolve(cfg.root, f)),
    ...cfg.code.flatMap((c) => listFiles(c.dir, c.match)),
  ].map((f) => resolve(f));
  const known = new Set(entries);
  const unresolved = [...diff(new Set([...[md, cfg.map ? read(cfg.map.file) : ""].join("\n").matchAll(cfg.decisions.ref)].map((m) => m[0])), known)];
  for (const f of [...new Set(refFiles)].filter((x) => !generated.has(x) && isFile(x)))
    for (const r of new Set([...read(f).matchAll(cfg.decisions.ref)].map((m) => m[0])))
      if (!known.has(r)) unresolved.push(`${r} in ${relative(cfg.base, f)}`);
  report("decision references without an entry in the log", [...new Set(unresolved)]);
  // A heading that names an entry and misses the pattern of an entry, and an entry that says it is accepted where
  // the pattern of acceptance does not read it, are read by no check and no guard (inv.entry-form-read, D-270).
  const refAtStart = new RegExp(`^#{1,6}[ \\t]*(?:${cfg.decisions.ref.source})`);
  const entryLine = new RegExp(cfg.decisions.entry.source);
  const unread = dec
    .split("\n")
    .filter((l) => refAtStart.test(l) && !entryLine.test(l))
    .map((l) => `the heading "${l.trim()}" misses the pattern of an entry`);
  for (const m of dec.matchAll(cfg.decisions.entry)) {
    const body = m[0] + dec.slice(m.index + m[0].length).split(/\n#{1,3} /)[0];
    // Every line of the entry that carries the mark, wherever on the line, whatever its bullet, indent or colons,
    // and the line itself read by the pattern of acceptance: a mark quoted as code is no status.
    const pattern = new RegExp(cfg.decisions.accepted.source, cfg.decisions.accepted.flags.replace(/[gy]/g, ""));
    const marked = body.split("\n").filter((l) => /\bStatus\b[ \t*_]*:?[ \t*_]*accepted\b/i.test(l.replace(/`[^`]*`/g, "")));
    if (marked.some((l) => !pattern.test(l))) unread.push(`${m[1]}: a status accepted that the pattern of acceptance does not read`);
  }
  report("entries and headings of the decision log that its patterns do not read (inv.entry-form-read)", unread);
  report(
    "duplicate entries in the decision log",
    entries.filter((x, i) => entries.indexOf(x) !== i),
  );
  // Supersession is written on a line of its own: "- Supersedes: D-05". Every entry named there exists
  // and is older than the entry naming it. The line takes effect when its entry is accepted (D-52): an
  // entry that no accepted entry names there is in force, since a tentative one only proposes the change.
  // ont: edge.decision.supersedes, derived.in-force, inv.supersedes-older
  // The one reader of the log, which done.mjs reads a departure by too (D-280).
  const { log, number, refIn, supersededBy, badSupersedes } = decisionEntries(cfg, dec);
  report("Supersedes lines that name no older entry", badSupersedes);
  // Later entries that mention an entry by number, whatever language the log is in: where a reader of
  // an older entry looks for what came after it.
  // ont: derived.named-by
  const namedBy = new Map();
  for (const e of log)
    for (const old of new Set(refIn(e.body)))
      if (old !== e.id && entries.includes(old) && number(old) !== null && number(old) < number(e.id))
        namedBy.set(old, [...(namedBy.get(old) ?? []), e.id]);
  // One entry, one choice: an entry that replaces only part of another, in prose, shows the older one
  // bundled several choices. Information, because the older entry can no longer be edited; it leaves
  // the list once some entry supersedes the older one whole.
  // ont: inv.superseded-whole
  const ref = cfg.decisions.ref.source;
  const partly = [
    new RegExp(`\\b(?:supersedes|replaces)\\s+(?:the\\s+)?[\\w\\s,-]*?\\bpart\\s+of\\s+(${ref})`, "gi"),
    new RegExp(`(${ref})\\s+no\\s+longer\\s+applies\\b`, "gi"),
  ];
  report(
    "entries replaced only in part and not yet superseded whole (split them when they are next replaced)",
    log.flatMap((e) =>
      [...new Set(partly.flatMap((re) => [...e.body.matchAll(re)].map((x) => x[1])))]
        .filter((old) => old !== e.id && !supersededBy.has(old))
        .map((old) => `${e.id} → ${old}`),
    ),
    false,
  );
  // A question with a recommendation is written as a tentative entry, and the owner's answer accepts
  // it (D-48). Listed while it waits, so that the question stays in sight.
  // ont: derived.waiting-for-owner
  const open = log.filter((e) => !supersededBy.has(e.id));
  report(
    "tentative entries, waiting for the owner's answer",
    open.filter((e) => !cfg.decisions.accepted.test(e.body)).map((e) => `${e.id} · ${e.title}`),
    false,
  );
  // A deferral names what must happen before the thing it put off is taken up again (D-49). Listed
  // while it is in force, so that what was put off is not forgotten; a tentative deferral is not in
  // force and waits with the other tentative entries.
  // ont: field.decision.return-when, derived.deferral-in-force
  report(
    "deferrals in force, each with the condition for taking it up again",
    open
      .filter((e) => cfg.decisions.accepted.test(e.body) && cfg.decisions.returnWhen.test(e.body))
      .map((e) => `${e.id}: ${e.body.match(cfg.decisions.returnWhen)[1]}`),
    false,
  );
  // A project departs from a rule of the approach only by a process entry (D-53): its Extends or
  // Overrides line names concepts the approach defines and has not retired, and it says Layer: process.
  // ont: field.decision.layer, edge.decision.extends, edge.decision.overrides, inv.departure-well-formed
  const departures = [];
  // A superseded entry is history and cannot be edited: it may name a rule the approach has retired since.
  for (const e of log) departures.push(...departureOf(cfg, e, { approach, anyIds, history: supersededBy.has(e.id) }).errors);
  if (departures.length && !approach) departures.push("approach.json is missing next to the tool: copy it with the tool");
  report("process entries that extend or override the approach wrongly", departures);
  decisionLog.push(
    ...log.map((e) => ({
      ...e,
      namedBy: (namedBy.get(e.id) ?? []).join(", "),
      state: supersededBy.has(e.id)
        ? `superseded by ${supersededBy.get(e.id).join(", ")}`
        : cfg.decisions.accepted.test(e.body)
          ? "in force"
          : "tentative",
    })),
  );
}

// Agent instructions (D-53): every concept ID they mention is defined, in the project's ontology or the
// approach's, and not retired; every entry they cite exists and is in force. In them D-nn is an entry of
// the project's log. Whether a line is a process rule that should name its source, and whether it is
// stricter or looser than the approach, is for a reviewer.
// ont: field.agent-rules.files, edge.agent-rules.sources, inv.agent-rule-references-resolve
if (cfg.agentInstructions.length) {
  const where = (f) => relative(cfg.base, f);
  report("agent instruction files that do not exist", cfg.agentInstructions.filter((f) => !existsSync(f)).map(where));
  if (!approach) report("approach.json is missing next to the tool: copy it with the tool", ["approach.json"]);
  const state = new Map(decisionLog.map((e) => [e.id, e.state]));
  const undefinedIds = [];
  const retiredIds = [];
  const missingEntries = [];
  const supersededEntries = [];
  for (const f of cfg.agentInstructions.filter((x) => existsSync(x))) {
    const text = read(f);
    // The project's own IDs come first: one it retired stays retired where the approach has the same ID.
    for (const x of new Set(anyIds(text))) {
      if (glossary.has(x) || external.has(x)) continue;
      if (retired.has(x)) retiredIds.push(`${where(f)}: ${x}, now ${retired.get(x) ?? "removed"}`);
      else if (approach?.ids.has(x)) continue;
      else if (approach?.retired.has(x)) retiredIds.push(`${where(f)}: ${x}, now ${approach.retired.get(x) ?? "removed"}`);
      else undefinedIds.push(`${where(f)}: ${x}`);
    }
    if (!cfg.decisions) continue;
    for (const d of new Set([...text.matchAll(new RegExp(cfg.decisions.ref.source, "g"))].map((m) => m[0])))
      if (!state.has(d)) missingEntries.push(`${where(f)}: ${d}`);
      else if (state.get(d).startsWith("superseded")) supersededEntries.push(`${where(f)}: ${d}, ${state.get(d)}`);
  }
  report("IDs in the agent instructions that neither the ontology nor the approach defines", undefinedIds);
  report("retired IDs in the agent instructions", retiredIds);
  report("decision entries the agent instructions cite that the log does not have", missingEntries);
  report("superseded decision entries the agent instructions cite (cite the entry in force)", supersededEntries);
}

// English only (D-03, D-290): the text under the paths text.latinOnly names, in letters of the Latin script.
// ont: rule.english-only
if (cfg.text.latinOnly.length) {
  report("text in letters other than Latin in the files text.latinOnly names (rule.english-only)", latinTextProblems(cfg));
  report("files and directories text.latinOnly names that do not exist", cfg.text.latinOnly.filter((p) => !existsSync(p)).map((p) => relative(cfg.base, p)));
  report("exceptions of text.latinExcept with no context, no reason or no file", cfg.text.latinExcept.filter((e) => !e.context || !e.reason || !existsSync(e.file)).map((e) => relative(cfg.base, e.file)));
}
// The paths the agent rules name exist (D-290), where the configuration sets agentPaths.
// ont: inv.agent-rule-paths-exist
report("paths the agent instructions name that do not exist (inv.agent-rule-paths-exist)", agentPathProblems(cfg));

// Check catalogue: what must hold, in product terms, for any implementation. One row per check,
// under the section of the entity it belongs to; every concept of a required class has a check.
// ont: ent.check, field.check.given, field.check.when, field.check.then, field.check.proof, edge.check.concepts, inv.check-ids-unique, inv.check-in-its-section, inv.check-well-formed, inv.required-concepts-checked, inv.section-keys-match
const checks = cfg.checks ? parseChecks(read(cfg.checks.file)) : [];
const checkById = new Map(checks.map((c) => [c.id, c]));
const checkConcepts = new Set(checks.flatMap((c) => c.concepts));
const fullyImplemented = (c) => c.concepts.every((x) => implemented.has(x));
// A configuration with no key checks, while the ontology has rows of the classes the loader requires a check of by
// default, inv and rule, is an error, not silence (inv.required-concepts-checked, D-296): a project that starts
// without the catalogue would hold none of its rules.
// ont: inv.required-concepts-checked
if (!cfg.checks) {
  const byDefault = new RegExp(`^(?:${DEFAULT_REQUIRE.join("|")})\\.`);
  report(
    `concepts that need a check, and no catalogue under checks in the configuration to hold it (the classes ${DEFAULT_REQUIRE.join(", ")} by default; add "checks": { "file": "checks.md" })`,
    [...glossary].filter((x) => byDefault.test(x)).sort(),
  );
}
if (cfg.checks) {
  // ont: inv.check-row-readable
  report("rows of the catalogue that look like a check and give no ID of a check in backticks, or are indented or have no final pipe (inv.check-row-readable)", checks.unreadable);
  report(
    "duplicate checks in the catalogue",
    checks.map((c) => c.id).filter((x, i, a) => a.indexOf(x) !== i),
  );
  report(
    "checks outside their section (check.<section>.<name>)",
    checks
      .filter((c) => c.id.split(".")[1] !== c.section)
      .map((c) => `${c.id} under "${c.heading}", whose key is ${c.section ? `"${c.section}"` : "empty"}`),
  );
  // Section keys (D-39). --gap and the reference pages place each check under the ontology section its
  // key names, so a key names one section with definition rows, every catalogue section's key names one
  // of them, and a key written in a heading is one code span of lowercase letters, digits and hyphens.
  const ontologySections = groupBy([...new Set(rows.map((r) => r.heading))], sectionKey);
  const catalogueSections = [...new Set(checks.map((c) => c.heading))];
  report(
    "ontology sections that share a key (give each its own key in a code span: ## Préstamo `loan`)",
    [...ontologySections].filter(([, hs]) => hs.length > 1).map(([k, hs]) => `${k || "(empty)"}: ${hs.join(" / ")}`),
  );
  report(
    "catalogue sections whose key names no ontology section (write the same key in both headings)",
    catalogueSections.filter((h) => !ontologySections.has(sectionKey(h))).map((h) => `${h} → ${sectionKey(h) || "(empty)"}`),
  );
  report(
    "section headings whose code span is not one key of lowercase letters, digits and hyphens",
    [...new Set([...ontologySections.values()].flat().concat(catalogueSections))].filter((h) => {
      const spans = keySpans(h);
      return spans.length > 1 || (spans.length === 1 && !SECTION_KEY.test(spans[0]));
    }),
  );
  report(
    "malformed checks: six or seven cells, concepts, GIVEN, WHEN, THEN, auto, judged, review or run",
    checks
      .filter(
        (c) =>
          ![6, 7].includes(c.cells) ||
          !c.concepts.length ||
          !c.given ||
          !c.when ||
          !c.then ||
          ![...PROOFS, OLD_PROOF].includes(c.proof),
      )
      .map((c) => c.id),
  );
  // The earlier proof manual is read as before, until a decision retires it (D-154).
  // ont: rule.tool-before-files
  report(
    "checks whose proof is the earlier manual, read as before (write review when a reviewer gives the verdict reading the change, run when an agent carries it out on the working product, in the mockup or blind)",
    checks.filter((c) => c.proof === OLD_PROOF).map((c) => c.id),
    false,
  );
  unknown("IDs in the check catalogue but not in the glossary", "the check catalogue", checkConcepts);
  // Completeness (D-62): every value of every axis the configuration lists is covered by a check, and
  // an axis with classes by each concept of them, unless a Cannot occur line rules the value out there.
  // ont: inv.axis-values-covered
  if (cfg.checks.axes.length) {
    const axes = new Map(cfg.checks.axes.map((a) => [a.name, a]));
    const ruledOut = parseCannotOccur(read(cfg.checks.file), cfg.checks.cannotOccur);
    const valid = (v) => {
      const [a, value] = axisValue(v);
      return axes.get(a)?.values.includes(value) ? `${a}: ${value}` : null;
    };
    const strange = [];
    // Values covered or ruled out in the whole catalogue, values ruled out for every concept by a line
    // that names none, and values covered or ruled out per concept.
    const whole = new Set();
    const everywhere = new Set();
    const of = new Map();
    const add = (ids, key) => ids.forEach((x) => of.set(x, new Set([...(of.get(x) ?? []), key])));
    for (const c of checks)
      for (const v of c.covers) {
        const key = valid(v);
        if (!key) strange.push(`${c.id}: ${v}`);
        else {
          whole.add(key);
          add(c.concepts, key);
        }
      }
    // A line rules a value out only when it says why, after a dash.
    const unexplained = ruledOut.filter((r) => !r.values.length || !r.reason);
    for (const r of ruledOut.filter((r) => !unexplained.includes(r)))
      for (const v of r.values) {
        const key = valid(v);
        if (!key) strange.push(`Cannot occur: ${v}`);
        else if (r.ids.length) add(r.ids, key);
        else {
          whole.add(key);
          everywhere.add(key);
        }
      }
    report("Cannot occur lines without a value, or without a reason after a dash", unexplained.map((r) => r.line));
    report("axis values that no configured axis has", strange);
    unknown("IDs in Cannot occur lines but not in the glossary", "the check catalogue", new Set(ruledOut.flatMap((r) => r.ids)));
    report(
      "axis values that no check covers and no Cannot occur line rules out",
      [...axes.values()].flatMap((a) => {
        const lack = (have) => a.values.filter((v) => !have.has(`${a.name}: ${v}`) && !everywhere.has(`${a.name}: ${v}`));
        if (!a.each.length) return lack(whole).length ? [`${a.name}: ${lack(whole).join(", ")}`] : [];
        const isOf = new RegExp(`^(?:${a.each.join("|")})\\.`);
        return [...glossary].filter((x) => isOf.test(x) && lack(of.get(x) ?? new Set()).length).map((x) => `${x}: ${lack(of.get(x) ?? new Set()).join(", ")}`);
      }),
    );
  }
  const required = new RegExp(`^(?:${cfg.checks.require.join("|")})\\.`);
  report(
    "concepts without a check",
    cfg.checks.require.length ? diff(glossary, checkConcepts).filter((x) => required.test(x)) : [],
  );
}

// Tests carry the IDs they prove in a tag at the start of the title: a check from the catalogue,
// test("[check.loan.renew-while-held] …"), or a concept directly, test("[inv.queue-order] …").
// A test may only prove what is implemented. Each suite (unit, end-to-end, …) names the classes it
// must cover: every implemented concept of those classes needs a test in that suite, directly or
// through a check that names it.
// ont: ent.test, edge.test.checks, edge.test.suite, inv.test-names-known-checks, inv.test-only-implemented, inv.no-manual-tested, inv.auto-check-tested, ent.test-suite, field.test-suite.name, field.test-suite.cover, inv.suite-names-unique, inv.suite-not-empty, inv.suite-covers-classes
const approachCheckIds = new Set((approach?.checks ?? []).map((c) => c.id));
// The proof of a check a test or a suite names: the project's, or the approach's bundled one.
const approachProof = new Map((approach?.checks ?? []).map((c) => [c.id, c.proof]));
// The approach's comparison with the oracle is a check of review whose test a project must register by
// its tag (D-103, inv.code-compared): the one check of review or run a test may carry.
const proofOf = (x) => checkById.get(x)?.proof ?? (x === "check.formal-form.code-compared" ? undefined : approachProof.get(x));
let tested = new Set();
const bySuite = new Map();
const checksTested = new Set();
const suiteName = (t) => (t.name ? `${t.name} ` : "");
const dupes = cfg.testSuites.map((t) => t.name).filter((n, i, a) => a.indexOf(n) !== i);
report("test suites with the same name", [...new Set(dupes)].map((n) => n || "(unnamed)"));
// What a suite has to prove (D-202): an implemented concept of its classes, a check it names of implemented
// concepts, or, for a suite with no classes, anything implemented; a suite with nothing to prove may have no
// files yet, as the templates' end-to-end suite.
const coverOf = (t) => new RegExp(`^(?:${t.cover.join("|")})\\.`);
const toProve = (t) => (t.cover.length ? [...implemented].some((x) => coverOf(t).test(x)) : implemented.size > 0) || t.checks.some((x) => checkById.has(x) && fullyImplemented(checkById.get(x)));
for (const t of cfg.testSuites) {
  const files = listFiles(t.dir, t.match);
  report(
    `no ${suiteName(t)}test files found`,
    files.length || !toProve(t) ? [] : [relative(cfg.base, t.dir) || "."],
  );
  const tags = [...ours(files.flatMap((f) => tagIds(read(f), [...classes, "check"])))];
  const ids = new Set(tags.filter((x) => !x.startsWith("check.")));
  const own = new Set(tags.filter((x) => x.startsWith("check.")));
  own.forEach((x) => checksTested.add(x));
  report(
    `checks in ${suiteName(t)}tests but not in the catalogue`,
    // A test may carry a check of the approach that a project's test must implement, such as the
    // comparison with the oracle (D-103).
    [...own].filter((x) => !checkById.has(x) && !approachCheckIds.has(x)).sort(),
  );
  report(
    `checks of review or run tagged in ${suiteName(t)}tests (a check of review or run has no test; mark it auto or judged)`,
    [...own].filter((x) => untested(proofOf(x))).sort(),
  );
  report(
    `checks in ${suiteName(t)}tests whose concepts are not all implemented`,
    [...own].filter((x) => checkById.has(x) && !fullyImplemented(checkById.get(x))).sort(),
  );
  unknown(`IDs in ${suiteName(t)}tests but not in the glossary`, `${suiteName(t)}tests`, ids);
  report(
    `IDs in ${suiteName(t)}tests but not in the implementation table`,
    diff(ids, implemented).filter((x) => glossary.has(x)),
  );
  // A suite may name checks it must implement, such as the checks it runs with a judge (D-60).
  // ont: edge.test-suite.checks, inv.suite-implements-checks
  report(`checks the ${suiteName(t)}suite names that the catalogue does not have`, t.checks.filter((x) => !checkById.has(x)));
  report(
    `checks of review or run the ${suiteName(t)}suite names (a check of review or run has no test)`,
    t.checks.filter((x) => untested(proofOf(x))),
  );
  report(
    `checks the ${suiteName(t)}suite names, of implemented concepts, that none of its tests implements`,
    t.checks.filter((x) => checkById.has(x) && fullyImplemented(checkById.get(x)) && !own.has(x)),
  );
  const proven = new Set([...ids, ...[...own].flatMap((x) => checkById.get(x)?.concepts ?? [])]);
  bySuite.set(t.name, proven);
  proven.forEach((x) => tested.add(x));
  const cover = new RegExp(`^(?:${t.cover.join("|")})\\.`);
  report(
    t.name ? `implemented concepts without a test in the ${t.name} suite` : "implemented concepts without a test",
    t.cover.length ? diff(implemented, proven).filter((x) => cover.test(x)) : [],
  );
}
if (cfg.checks && cfg.testSuites.length)
  report(
    "automatic checks of implemented concepts without a test",
    checks
      .filter((c) => c.proof === "auto" && fullyImplemented(c) && !checksTested.has(c.id))
      .map((c) => c.id),
  );
// A judged check runs in a suite that names it, so that the tool knows which test runs a judge (D-60).
// ont: inv.judged-check-tested
if (cfg.checks)
  report(
    "judged checks of implemented concepts that no test suite names (the suite that runs a judge lists them under checks)",
    checks
      .filter((c) => c.proof === "judged" && fullyImplemented(c) && !cfg.testSuites.some((t) => t.checks.includes(c.id)))
      .map((c) => c.id),
  );

// Tickets: a slice of the gap between target and implementation. An `IDs:` line names the concepts
// and a `Checks:` line the checks of the slice, which must concern those concepts. A check named
// elsewhere in the ticket, such as under out of scope, must exist but is not part of the slice.
// Older tickets may still carry tagged one-line scenarios under "## Scenarios"; those are validated
// as before.
// ont: ent.ticket, edge.ticket.concepts, edge.ticket.checks, inv.ticket-has-ids, inv.ticket-checks-related, field.ticket.control-test, edge.ticket.depends-on
// The sections of a ticket's bounds and permissions, in the template's words (field.ticket.out-of-scope,
// edge.ticket.depends-on, field.ticket.pre-authorized, action.cut-slice, D-296).
const TICKET_SECTIONS = ["Out of scope", "Depends on", "Pre-authorized"];
// The tickets added or changed against the base (action.cut-slice, D-296), as absolute paths: against the base of
// the pull request, --base, where it is given; otherwise against HEAD, as the pre-commit hook and a local run see
// the commit to come; null, every ticket, where there is no history to compare with. A ticket not tracked yet is
// added.
function ticketsChanged() {
  const at = process.argv.indexOf("--base");
  const ref = at > 0 ? process.argv[at + 1] : "HEAD";
  const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim();
  if (!top || spawnSync("git", ["-C", top, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { env: gitEnv() }).status !== 0) return null;
  const listed = (...a) => spawnSync("git", ["-C", top, ...a], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 }).stdout.split("\n").filter(Boolean);
  return new Set([...listed("diff", "--name-only", "--no-renames", ref, "--"), ...listed("ls-files", "--others", "--exclude-standard")].map((x) => resolve(top, x)));
}
let ticketIds = new Set();
const tickets = [];
if (cfg.tickets) {
  const files = listFiles(cfg.tickets.dir, cfg.tickets.match);
  const name = (f) => relative(cfg.base, f);
  const noLine = [];
  const malformed = [];
  const outside = [];
  const unknownChecks = [];
  const unrelated = [];
  const unbounded = [];
  const changed = ticketsChanged();
  for (const f of files) {
    const text = read(f);
    const line = text.match(/^(?:Ontology )?IDs:(.*)$/m);
    if (!line) noLine.push(name(f));
    // The sections of the template a ticket cut from it keeps (action.cut-slice, D-296): a ticket added or changed
    // against the base, or all tickets where there is no history, with the line IDs: and without one of them.
    if (line && (!changed || changed.has(resolve(f)))) {
      const lack = TICKET_SECTIONS.filter((s) => !new RegExp(`^## ${s}[ \\t]*$`, "m").test(text));
      if (lack.length) unbounded.push(`${name(f)}: no section ${lack.join(", ")}`);
    }
    const own = new Set(line ? ids(line[1]) : []);
    const checkIds = (s) => [...new Set([...s.matchAll(/`(check\.[a-z0-9.-]+)`/g)].map((m) => m[1]))];
    const listed = checkIds(text.match(/^Checks:(.*)$/m)?.[1] ?? "");
    for (const c of checkIds(text)) if (!checkById.has(c)) unknownChecks.push(`${name(f)}: ${c}`);
    for (const c of listed)
      if (checkById.has(c) && !checkById.get(c).concepts.some((x) => own.has(x))) unrelated.push(`${name(f)}: ${c}`);
    // The control test and what the ticket depends on, which --gap reads (D-295): the `Control test:` lines, and
    // the text of the section `## Depends on`, null when the ticket has none.
    const control = [...text.matchAll(/^Control test:(.*)$/gm)].map((m) => m[1].trim());
    const depends = /^## Depends on[ \t]*$/m.test(text) ? section(text.slice(text.search(/^## Depends on[ \t]*$/m)), "## Depends on").slice("## Depends on".length).trim() : null;
    tickets.push({ file: f, own, checks: listed, number: text.match(/^# #(\d+)\b/m)?.[1] ?? null, control, depends });
    const bullets = /^## Scenarios$/m.test(text)
      ? section(text, "## Scenarios").split("\n").filter((l) => /^- /.test(l))
      : [];
    for (const b of bullets) {
      const tags = tagIds(b, classes);
      if (!tags.length || !/\bGIVEN\b.*\bWHEN\b.*\bTHEN\b/.test(b))
        malformed.push(`${name(f)}: ${b.slice(0, 70)}`);
      outside.push(...tags.filter((t) => !own.has(t)).map((t) => `${name(f)}: ${t}`));
      tags.forEach((t) => ticketIds.add(t));
    }
    ids(text).forEach((t) => ticketIds.add(t));
  }
  report("tickets without an `IDs:` line", noLine);
  report("tickets added or changed without the sections of the template, Out of scope, Depends on and Pre-authorized, each of which says \"Nothing\" where it has nothing (action.cut-slice)", unbounded);
  report("ticket scenarios without an ID tag or GIVEN … WHEN … THEN", malformed);
  report("scenario tags not on the ticket's `IDs:` line", outside);
  report("checks in tickets but not in the catalogue", unknownChecks);
  report("ticket checks that name none of the ticket's IDs", unrelated);
  unknown("IDs in tickets but not in the glossary", "tickets", ticketIds);
}

// The register of sources (D-306, D-307, D-308), read on every run of a configuration that names one, whatever the
// task: a file that cannot be read, a section, line or row out of form, and each statement and source whose problem
// its forms give are errors; a copy that cannot be read here is information, and the check passes it. The problems
// and notes come from the forms approach.json carries; the code gives them facts alone.
// ont: inv.source-register-readable, field.source-register.file, derived.statement-problem, derived.source-problem, derived.source-note
if (cfg.sources) {
  const ctx = projectContext(cfg, { rows: glossary, retired, checks: new Set(checkById.keys()), tickets });
  const got = checkRegister(cfg, ctx, { forms: approach?.sources?.forms ?? null, rel: (f) => relative(cfg.base, f) });
  // Each item names its file, its line, its ID and its code, so one report of each kind carries every code.
  if (got.unreadable) report("the register of sources cannot be read (inv.source-register-readable)", [got.unreadable]);
  report("sections, lines and rows of the register of sources out of form (inv.source-register-readable)", got.malformed);
  if (got.noForms) report("approach.json next to the tool carries no forms of the register of sources: copy it with the tool", [relative(cfg.base, cfg.sources.file)]);
  report("statements and sources of the register of sources with a problem (derived.statement-problem, derived.source-problem)", got.errors);
  report("sources whose copy cannot be read here, their quotes and hash not compared (derived.source-note)", got.notes, false);
}

// Documentation: hand-written pages carry anchors naming the concepts and checks they explain. Each
// doc set must explain every concept of its classes (the implemented ones, or all of them); a stamp
// older than the definition marks a section to reread. Reference pages are generated and compared.
// ont: ent.doc-section, inv.section-declared, field.doc-section.stamp, edge.doc-section.explains, edge.doc-section.set, derived.to-reread, inv.anchors-resolve, ent.doc-set, field.doc-set.name, field.doc-set.cover, field.doc-set.scope, field.doc-set.checks, inv.doc-set-covers, inv.doc-set-names-unique
const anchored = new Set();
const bySet = new Map();
const setDupes = cfg.docSets.map((d) => d.name).filter((n, i, a) => a.indexOf(n) !== i);
report("doc sets with the same name", [...new Set(setDupes)].map((n) => n || "(unnamed)"));
const generatedPages = new Set(cfg.references.map((r) => r.out));
for (const d of cfg.docSets) {
  const label = d.name ? `${d.name} docs` : "docs";
  const files = docSetFiles(d).filter((f) => !generatedPages.has(f) && isFile(f));
  report(`no ${label} pages found`, files.length ? [] : [relative(cfg.base, d.dir ?? cfg.base) || "."]);
  report(`${label} pages named in the configuration that do not exist`, (d.files ?? []).filter((f) => !isFile(f)).map((f) => relative(cfg.base, f)));
  const ids = new Set();
  const stale = [];
  const notIds = [];
  const undeclared = [];
  for (const f of files) {
    for (const u of undeclaredSections(read(f))) undeclared.push(`${relative(cfg.base, f)}:${u.line}  ${u.heading}`);
    for (const a of parseAnchors(read(f)))
      for (const { id, stamp } of a.refs) {
        if (!isId.test(id) && !/^check\.[a-z0-9.-]+$/.test(id)) {
          notIds.push(`${relative(cfg.base, f)}: ${id}`);
          continue;
        }
        ids.add(id);
        const now = stampOf(id, ONT, rows, checkById, notes);
        if (stamp && now && stamp !== now) stale.push(`${relative(cfg.base, f)}: ${id}`);
      }
  }
  bySet.set(d.name, ids);
  ids.forEach((x) => anchored.add(x));
  report(`anchors in ${label} that are not IDs`, notIds);
  // D-84: a section without an anchor is checked by nobody, so each one says what it explains.
  report(
    `${label} sections that declare nothing (put <!-- ont: id, … --> right above the heading, or <!-- ont: --> if the section explains no concept)`,
    undeclared,
  );
  const concepts = new Set([...ids].filter((x) => !x.startsWith("check.")));
  unknown(`IDs in ${label} anchors but not in the glossary`, label, concepts);
  report(
    `checks in ${label} anchors but not in the catalogue`,
    [...ids].filter((x) => x.startsWith("check.") && !checkById.has(x)).sort(),
  );
  const cover = new RegExp(`^(?:${d.cover.join("|")})\\.`);
  const scope = d.scope === "all" ? glossary : implemented;
  report(
    `${d.scope === "all" ? "concepts" : "implemented concepts"} the ${label} do not explain`,
    d.cover.length ? diff(scope, concepts).filter((x) => cover.test(x)) : [],
  );
  // A run guide covers checks rather than classes (D-156): every check of a listed proof, of implemented
  // concepts or of all of them, is named in an anchor of the set, so that a check of run has a way to
  // be run by the time it can be. The earlier ["manual"] asks for the checks of run and those still manual.
  report(`${label} list the checks of the earlier proof manual, read as run and manual (write ["run"])`, d.oldChecks ? [d.name || "(unnamed)"] : [], false);
  report(
    `${d.checks.map((p) => (p === OLD_PROOF ? "earlier manual" : p)).join(" and ")} checks the ${label} do not explain how to run`,
    checks
      .filter((c) => d.checks.includes(c.proof) && (d.scope === "all" || fullyImplemented(c)) && !ids.has(c.id))
      .map((c) => c.id),
  );
  report(
    `${label} sections anchored to a definition changed since review (reread, then run stamp-docs.mjs)`,
    stale,
    false,
  );
}
for (const ref of cfg.references) {
  const expected = renderReference(ref, {
    ONT,
    rows,
    checks,
    implemented,
    kinds: cfg.kinds,
    sourceName: relative(dirname(ref.out), cfg.ontology),
  });
  const actual = existsSync(ref.out) ? read(ref.out) : "";
  report(
    "generated reference differs from the ontology (run gen-reference.mjs)",
    actual === expected ? [] : [relative(cfg.base, ref.out)],
  );
}

// One concept per term (D-59): prose that uses a term two concepts share is ambiguous. Fields and
// relations of different entities may share one, and so may a relation named after the entity it
// refers to. Information, since what remains can still be legitimate.
// ont: inv.one-concept-per-term
{
  const entityOf = (x) => (cfg.scoped.includes(x.split(".")[0]) ? x.split(".")[1] : null);
  const typeOf = new Map(rows.map((r) => [r.id, r.type ?? ""]));
  const refersTo = (a, b) => new RegExp(`\\brefs?\\s+${b.replace(/\./g, "\\.")}\\b`).test(typeOf.get(a));
  const allowed = (a, b) =>
    (entityOf(a) && entityOf(b) && entityOf(a) !== entityOf(b)) || refersTo(a, b) || refersTo(b, a);
  const shared = [];
  for (const ids of groupBy(rows.map((r) => r.id), (x) => ONT[x].name.trim().toLowerCase()).values()) {
    const clash = ids.filter((a) => ids.some((b) => a !== b && !allowed(a, b)));
    if (clash.length) shared.push(`${ONT[clash[0]].name}: ${clash.join(", ")}`);
  }
  report("terms that name more than one concept (one concept per term is clearer)", shared, false);
}

// One graph (D-89): every definition row is reached from every other through links by ID. A row is
// linked to the entity of its table; a field or relation to the entity its `ref`/`refs` type names; a
// view, which has no entity of its own, to the entities its `shows` cell names. A mention of an ID in
// a definition or a note is not a link. Each piece apart is named with the IDs of other pieces its
// text mentions, as a hint of what it may be linked to.
// ont: inv.ontology-connected, field.concept.type
{
  const near = new Map(rows.map((r) => [r.id, new Set()]));
  const link = (a, b) => {
    if (a === b || !near.has(a) || !near.has(b)) return;
    near.get(a).add(b);
    near.get(b).add(a);
  };
  // Only a field or relation refers by `ref` or `refs`, and only a view names what it shows, whatever
  // the configuration lets carry a type in a contract; any other type on another row is named here, so
  // that it cannot seem to join a piece.
  const glossaryIds = new Set(Object.keys(ONT));
  const badLinks = [];
  for (const t of tables.values()) {
    const entity = t.find((r) => cls(r.id) === "ent")?.id;
    for (const r of t) {
      if (entity) link(r.id, entity);
      if (!r.type) continue;
      const ref = r.type.trim().match(REF_TYPE);
      const shows = parseShows(r.type, glossaryIds);
      const kind = cls(r.id);
      if (kind === "field" || kind === "edge") {
        if (shows) badLinks.push(`${r.id}: only a view names what it shows`);
        else if (ref) link(r.id, ref[2]);
      } else if (kind === "view") {
        if (shows?.error) badLinks.push(`${r.id}: ${shows.error}`);
        else if (shows) for (const target of shows.targets) link(r.id, target);
        else badLinks.push(`${r.id}: a view's type names what it shows, as shows and entities`);
      } else {
        badLinks.push(
          `${r.id}: ${shows ? "only a view names what it shows" : ref ? "only a field or relation refers to an entity" : "only a field, a relation or a view has a type"}`,
        );
      }
    }
  }
  report(
    "type cells that make no link (a field or relation refers by ref or refs, a view names the entities it shows)",
    badLinks,
  );
  const pieces = [];
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.id)) continue;
    const piece = [];
    const stack = [r.id];
    seen.add(r.id);
    while (stack.length) {
      const x = stack.pop();
      piece.push(x);
      for (const y of near.get(x)) if (!seen.has(y)) {
        seen.add(y);
        stack.push(y);
      }
    }
    pieces.push(piece);
  }
  pieces.sort((a, b) => b.length - a.length);
  // The hint names entities: those the piece's text mentions, and the entities of the rows it mentions.
  // A note under a table shared with rows outside the piece counts only where it names the piece.
  const entityOf = new Map();
  for (const t of tables.values()) {
    const entity = t.find((r) => cls(r.id) === "ent")?.id;
    if (entity) for (const r of t) entityOf.set(r.id, entity);
  }
  const apart = pieces.slice(1).map((piece) => {
    const own = new Set(piece);
    const head = piece.filter((x) => cls(x) === "ent" || cls(x) === "view");
    const named = (head.length ? head : piece).sort();
    const mine = rows.filter((r) => own.has(r.id));
    const shared = (h) => rows.some((r) => r.heading === h && !own.has(r.id));
    const text = [
      ...mine.map((r) => r.line),
      ...[...new Set(mine.map((r) => r.heading))].flatMap((h) =>
        (notes.get(h) ?? []).filter((l) => !shared(h) || ids(l).some((x) => own.has(x))),
      ),
    ].join("\n");
    const hint = [...new Set(ids(text).map((x) => entityOf.get(x)).filter((x) => x && !own.has(x)))].sort();
    const more = piece.length - named.length;
    return named.join(", ") + (more ? ` and ${more} more` : "") + (hint.length ? ` (its text mentions ${hint.join(", ")})` : "");
  });
  report("pieces of the ontology linked by ID to nothing else (a ref or refs field, or shows on a view, joins them)", apart);
}

// A concept nobody refers to is a dead glossary row.
// ont: inv.concept-referenced
report(
  "glossary concepts nobody refers to",
  diff(
    glossary,
    new Set([
      ...body,
      ...mapped,
      ...used,
      ...implemented,
      ...tested,
      ...ticketIds,
      ...checkConcepts,
      ...anchored,
    ]),
  ),
);

// Verification map: each scenario file carries an `IDs:` line with the concepts it proves.
// An implemented concept of a verifiable class without a scenario cannot be checked in the product.
let featureIds = new Set();
if (cfg.features) {
  const dir = cfg.features.dir;
  const files = existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md")
    : [];
  report(
    "scenario files without an `IDs:` line",
    files.filter((f) => !/^IDs:/m.test(read(join(dir, f)))),
  );
  featureIds = new Set(
    files.flatMap((f) => {
      const line = read(join(dir, f)).match(/^IDs:(.*)$/m);
      return line ? ids(line[1]) : [];
    }),
  );
  unknown("IDs in the verification map but not in the glossary", "the verification map", featureIds);
  const cover = new RegExp(`^(?:${cfg.features.cover.join("|")})\\.`);
  report(
    "implemented concepts without a verification scenario",
    cfg.features.cover.length ? diff(implemented, featureIds).filter((x) => cover.test(x)) : [],
  );
}

// Other words (D-91): a word people may use for a concept is listed so that the text a project writes
// uses the term. The check looks only where the project listed words: tickets, the pages of its doc
// sets and the text of its mockup, never the log, the ontology or its history, and not in code or quotes.
// ont: ent.other-word, field.other-word.word, edge.other-word.concept, inv.other-word-not-used, inv.other-word-resolves
const otherWords = parseOtherWords(md, cfg.headings.otherWords);
if (otherWords.length) {
  const terms = new Map(Object.entries(ONT).map(([id, c]) => [c.name.toLowerCase(), id]));
  const seen = new Set();
  const bad = [];
  for (const w of otherWords) {
    const key = w.word.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) bad.push(`"${w.word}": listed twice`);
    seen.add(key);
    if (retired.has(w.id)) bad.push(`"${w.word}" → ${w.id}: retired, now ${retired.get(w.id) ?? "removed"}`);
    else if (!glossary.has(w.id)) bad.push(`"${w.word}" → ${w.id}: not in the glossary`);
    if (terms.has(key)) bad.push(`"${w.word}": the term of ${terms.get(key)}`);
  }
  report("other words that do not resolve (a defined concept, not a term, listed once)", bad);
  const texts = [
    ...(cfg.tickets ? listFiles(cfg.tickets.dir, cfg.tickets.match).map((f) => [f, proseText]) : []),
    ...cfg.docSets.flatMap((d) => docSetFiles(d).filter((f) => !generatedPages.has(f)).map((f) => [f, proseText])),
    ...cfg.mockup.map((f) => [f, visibleText]),
  ];
  const used = [];
  for (const [f, seen] of new Map(texts)) {
    const text = seen(read(f));
    for (const w of otherWords) {
      if (!glossary.has(w.id)) continue;
      for (const m of text.matchAll(wordPattern(w.word))) {
        const line = text.slice(0, m.index).split("\n").length;
        used.push(`${relative(cfg.base, f)}:${line}  "${w.word}" → ${ONT[w.id].name} (${w.id})`);
      }
    }
  }
  report("other words used where the term belongs (write the term instead)", used);
}

// Informational: concepts nothing has tried yet. A concept arrives with feedback: a mockup element,
// a ticket or code. One that has none of them is a review item, not an error.
// ont: inv.concept-tried
report(
  "concepts with no mockup element, ticket or implementation yet",
  diff(glossary, new Set([...used, ...ticketIds, ...implemented])),
  false,
);

// Informational: what the mockup has not shown yet.
if (cfg.mockup.length && cfg.notYetShown.length) {
  const ui = new RegExp(`^(?:${cfg.notYetShown.join("|")})\\.`);
  report(
    "glossary concepts with no mockup element yet",
    diff(glossary, used).filter((x) => ui.test(x)),
    false,
  );
}
// The records of stages and gates (D-250): one row per key under the heading the configuration names, in its form;
// a key with no record, or with two, is no error here but information of --gates.
// ont: field.concept.stage, field.concept.hold, inv.obligation-record-formed, ent.audit-key, edge.audit-key.obligation
const gateRecords = { rows: [], keys: null, read: false };
if (cfg.headings.gates || cfg.auditKeys) {
  const unread = [];
  if (cfg.auditKeys && !cfg.headings.gates) unread.push("auditKeys needs headings.gates, the heading of the records of its keys");
  if (cfg.auditKeys) {
    try {
      gateRecords.keys = readAuditKeys(cfg.auditKeys);
    } catch (e) {
      unread.push(e.message);
    }
  }
  if (cfg.headings.gates) {
    try {
      gateRecords.rows = parseObligationRecords(md, cfg.headings.gates);
    } catch (e) {
      unread.push(e.message);
    }
  }
  report("inputs of the records of stages and gates that do not read", unread);
  gateRecords.read = !unread.length;
  const where = (r) => `${relative(cfg.base, cfg.ontology)}:${r.line}`;
  const catalogue = new Set([...checkById.keys(), ...(approach?.checks ?? []).map((c) => c.id)]);
  const tasks = new Set(Object.values(cfg.goals).flat());
  const named = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  // A section of a page, path#anchor, names a key in backticks in its text or in the anchor above its heading.
  const pageNames = (target, key) => {
    const [path, anchor] = target.split("#");
    const file = resolve(cfg.root, path);
    if (!anchor || !existsSync(file)) return null;
    const lines = read(file).split("\n");
    const at = lines.findIndex((l) => /^#+ /.test(l) && slug(l.replace(/^#+ /, "")) === anchor);
    if (at < 0) return null;
    const level = lines[at].match(/^#+/)[0].length;
    const end = lines.findIndex((l, i) => i > at && new RegExp(`^#{1,${level}} `).test(l));
    const text = [/^<!-- ont:/.test(lines[at - 1] ?? "") ? lines[at - 1] : "", ...lines.slice(at, end < 0 ? undefined : end)].join("\n");
    return text.includes(`\`${key}\``) || new RegExp(`<!-- ont:[^>]*[ ,]${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:@[0-9a-f]+)?[ ,]`).test(text);
  };
  const bad = [];
  for (const r of gateRecords.rows) {
    const say = (what) => bad.push(`${r.key} (${where(r)}): ${what}`);
    if (r.cells !== 5) {
      say(`a row of ${r.cells} cells, not 5`);
      continue;
    }
    const listed = gateRecords.keys?.get(r.key) ?? null;
    if (TEXT_KEY.test(r.key)) {
      if (!listed) say("a key of text the list of the audit's keys does not hold");
    } else if (idPattern(classes).test(r.key) || /^[a-z][a-z0-9-]*\.[a-z0-9.-]+$/.test(r.key)) {
      const cls = r.key.split(".")[0];
      if (!OBLIGATION_CLASSES.includes(cls)) say(`of class ${cls}, no obligation`);
    } else say("no ID and no key of text");
    if (!STAGES.includes(r.stage)) say(`stage "${r.stage}" is not one of the stages of field.concept.stage`);
    else if (listed && listed.stage !== r.stage) say(`stage "${r.stage}", the list of the audit's keys gives "${listed.stage}"`);
    const h = r.hold;
    const checksOf = () => {
      const ids = named(r.holder);
      for (const x of ids) if (!catalogue.has(x)) say(`${x} is no check of the catalogue`);
      return ids;
    };
    if (h.form === null) {
      say(`"${h.text}" is no gate, mark or wait`);
      continue;
    }
    if (h.form === "gate") {
      if (!checksOf().length) say("a gate with no check of the catalogue");
    } else if (h.form === "mark") {
      if (!MARK_KINDS.includes(h.kind)) {
        say(`"${h.text}" is no kind of the closed list`);
        continue;
      }
      if (!r.reason) say("a mark with no reason");
      if (!r.holder) say("a mark with no holder");
      else if (h.kind === "proved by a test of the tool" || h.kind === "caught by other gates") {
        if (!checksOf().length) say("a mark with no check of the catalogue as its holder");
      } else if (h.kind === "a rare history in the limitations") {
        for (const target of named(r.holder)) {
          const names = pageNames(target, r.key);
          if (names === null) say(`${target} is no section of a page`);
          else if (!names) say(`${target} does not name the key`);
        }
        if (!named(r.holder).length) say("a mark with no section of a page as its holder");
      } else {
        for (const x of named(r.holder)) if (!glossary.has(x) && !retired.has(x)) say(`${x} is neither defined nor retired`);
        if (!named(r.holder).length) say("a mark with no ID of the ontology as its holder");
      }
    } else {
      if (!r.reason) say("a wait with no step of the attack");
      if (!tasks.has(h.task)) say(`waits for ${h.task}, which no goal lists`);
      else if (listed && listed.task !== h.task) say(`waits for ${h.task}, the list of the audit's keys gives ${listed.task}`);
    }
    if (listed) {
      const equal = listed.decision === "gate" ? h.form === "gate" || h.form === "waits" : h.form === "mark" && h.kind === listed.decision;
      if (!equal) say(`"${h.text}", the decision of the list is "${listed.decision}"`);
    }
  }
  report("records of stages and gates out of form", bad);
}

report("retired IDs still in use outside the decision log", retiredUse);

// --coverage: what proves each implemented concept: the checks that name it, one column per test
// suite, the scenarios of the older verification map, and the files that name it in code.
const flag = (name) => process.argv.indexOf(name);
if (flag("--coverage") > 0) {
  const checksOf = (x) => checks.filter((c) => c.concepts.includes(x));
  const cols = [
    ...(cfg.checks
      ? [["checks", (x) => {
          const cs = checksOf(x);
          const kinds = ["review", "run", OLD_PROOF].map((p) => [p, cs.filter((c) => c.proof === p).length]).filter(([, n]) => n);
          return cs.length ? `${cs.length}${kinds.length ? ` (${kinds.map(([p, n]) => `${n} ${p}`).join(", ")})` : ""}` : "";
        }]]
      : []),
    ...cfg.testSuites.map((t) => [t.name || "tests", (x) => (bySuite.get(t.name).has(x) ? "yes" : "")]),
    ...(cfg.features ? [["scenarios", (x) => (featureIds.has(x) ? "yes" : "")]] : []),
    ["named in", (x) => (namedIn.get(x) ?? []).join(", ")],
  ];
  const head = ["concept", ...cols.map(([n]) => n)];
  const body = Object.keys(ONT)
    .filter((x) => implemented.has(x))
    .map((x) => [`\`${x}\``, ...cols.map(([, f]) => f(x))]);
  const width = head.map((h, i) => Math.max(h.length, 3, ...body.map((r) => r[i].length)));
  const line = (r) => `| ${r.map((c, i) => c.padEnd(width[i])).join(" | ")} |`;
  console.log([line(head), line(width.map((w) => "-".repeat(w))), ...body.map(line)].join("\n"));
}

// --decisions: every entry of the log, whether it is in force, tentative or superseded, and the later
// entries that name it.
if (flag("--decisions") > 0) {
  const width = (k, h) => Math.max(h.length, 3, ...decisionLog.map((e) => e[k].length));
  const w = [width("id", "Entry"), width("title", "Title"), width("state", "State"), width("namedBy", "Named by")];
  const line = (r) => `| ${r.map((c, i) => c.padEnd(w[i])).join(" | ")} |`;
  console.log(
    [
      line(["Entry", "Title", "State", "Named by"]),
      line(w.map((x) => "-".repeat(x))),
      ...[...decisionLog]
        .sort((a, b) => (Number(a.id.replace(/\D+/g, "")) || 0) - (Number(b.id.replace(/\D+/g, "")) || 0))
        .map((e) => line([e.id, e.title, e.state, e.namedBy])),
    ].join("\n"),
  );
}

// Readiness (D-58): what each target concept waits for. A ticket that takes it has it in hand. An
// accepted deferral in force that names it puts it off until its condition. The owner holds it while
// only tentative entries name it, or while an accepted entry that names it names a tentative entry.
// It waits for another target that its definition row or one of its checks names and that is not ready
// itself. The rest is ready to build, and --next proposes the next slice of it.
// A tentative entry in force that names no concept of its project or of the approach by ID is tied to no target,
// so while one is in force no target is ready, each waiting for the owner of it (inv.entry-names-concept, D-270).
// ont: derived.readiness, inv.entry-names-concept
const readiness = new Map();
const dependsOn = new Map();
const unnamedEntries = decisionLog.filter((e) => e.state === "tentative" && !ids(e.body).some((x) => glossary.has(x) || Boolean(approach?.ids.has(x))));
{
  const targets = rows.filter((r) => !implemented.has(r.id));
  const isTarget = new Set(targets.map((r) => r.id));
  const live = decisionLog.filter((e) => !e.state.startsWith("superseded"));
  const tentative = new Set(live.filter((e) => e.state === "tentative").map((e) => e.id));
  const named = new Map(live.map((e) => [e.id, new Set(ids(e.body))]));
  const refsIn = (e) => [...e.body.matchAll(new RegExp(cfg.decisions.ref.source, "g"))].map((m) => m[0]);
  for (const r of targets) {
    const x = r.id;
    dependsOn.set(x, [
      ...new Set([
        ...ids(r.line.replace(`\`${x}\``, "")),
        ...checks.filter((c) => c.concepts.includes(x)).flatMap((c) => c.concepts),
      ]),
    ].filter((y) => y !== x && isTarget.has(y)));
    const ticket = tickets.find((t) => t.own.has(x));
    if (ticket) {
      readiness.set(x, { kind: "ticket", text: `in ticket ${relative(cfg.base, ticket.file)}` });
      continue;
    }
    const naming = live.filter((e) => named.get(e.id).has(x));
    const deferral = naming.find((e) => e.state === "in force" && cfg.decisions.returnWhen.test(e.body));
    if (deferral) {
      readiness.set(x, { kind: "deferred", text: `deferred until ${deferral.body.match(cfg.decisions.returnWhen)[1]} (${deferral.id})` });
      continue;
    }
    const accepted = naming.filter((e) => e.state === "in force");
    const pending = accepted.length
      ? [...new Set(accepted.flatMap((e) => refsIn(e).filter((d) => d !== e.id && tentative.has(d))))]
      : naming.map((e) => e.id);
    if (pending.length) readiness.set(x, { kind: "owner", text: `waits for the owner (${pending.join(", ")})` });
  }
  // Waiting spreads along the dependencies until nothing changes; a target in a ticket is not built yet either.
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of targets)
      if (!readiness.has(r.id)) {
        const blocker = dependsOn.get(r.id).find((y) => readiness.has(y));
        if (blocker) {
          readiness.set(r.id, { kind: "target", text: `waits for ${blocker}` });
          changed = true;
        }
      }
  }
  const unnamed = unnamedEntries.map((e) => e.id).join(", ");
  for (const r of targets)
    if (!readiness.has(r.id)) readiness.set(r.id, unnamed ? { kind: "owner", text: `waits for the owner of ${unnamed}, which names no concept by ID` } : { kind: "ready", text: "ready" });
}
// A deferral that names no target concept is work put off too; --gap and --next show it apart.
const deferredApart = decisionLog.filter(
  (e) => e.state === "in force" && cfg.decisions.returnWhen.test(e.body) && !ids(e.body).some((x) => readiness.has(x)),
);

// --gap: the work left, computed rather than listed by hand. Target concepts by section with their
// checks, automatic checks of implemented concepts that still lack a test, and the known
// divergences. --gap path/to/ticket narrows it to the ticket's slice and exits 1 until nothing of
// the slice is left: every concept implemented, every automatic check of the slice tested, no check
// the ticket lists waiting for a concept outside the slice, no divergence that names only its concepts.
// ont: derived.gap, derived.slice-done
let sliceOpen = 0;
let gapTicket = null;
if (flag("--gap") > 0) {
  const next = process.argv[flag("--gap") + 1];
  const ticket = next && !next.startsWith("--") ? tickets.find((t) => t.file === resolve(next)) : null;
  gapTicket = ticket;
  if (next && !next.startsWith("--") && !ticket) {
    fail(`--gap: ${next} is not a ticket the config knows`);
  }
  const automatic = (c) => c.proof === "auto" || c.proof === "judged";
  const untested = (c) => automatic(c) && fullyImplemented(c) && !checksTested.has(c.id);
  const sections = groupBy(rows, (r) => r.heading);
  const sectionOf = new Map();
  for (const heading of sections.keys())
    for (const c of checks) if (!sectionOf.has(c.id) && c.section === sectionKey(heading)) sectionOf.set(c.id, heading);
  // The gap of one ticket's slice, or of the whole when there is none: its lines and how many of them keep the
  // slice open. A ticket it depends on is weighed by the same function (D-295).
  const gapOf = (ticket) => {
    let open = 0;
    const inScope = (x) => !ticket || ticket.own.has(x);
    const checkInScope = (c) => !ticket || ticket.checks.includes(c.id) || c.concepts.some((x) => ticket.own.has(x));
    // An automatic check the ticket lists cannot be tested while it needs a concept outside the slice
    // that is not built; it waits for it. Shown once the slice's own concepts of the check are built,
    // since until then they are listed as target with the check.
    const waitsFor = (c) =>
      ticket?.checks.includes(c.id) && automatic(c) && c.concepts.every((x) => !inScope(x) || implemented.has(x))
        ? c.concepts.filter((x) => !implemented.has(x))
        : [];
    // Each check is listed once, under the first ontology section its key names. A check whose key names
    // none is listed apart rather than left out, so that it still counts.
    const checkLines = (cs) =>
      cs.flatMap((c) => {
        const missing = waitsFor(c);
        const line =
          untested(c) && checkInScope(c)
            ? `  ${c.id}  no test yet`
            : missing.length
              ? `  ${c.id}  waits for ${missing.join(", ")}`
              : null;
        if (!line) return [];
        open += 1;
        return [line];
      });
    const out = [];
    for (const [heading, rs] of sections) {
      const lines = [];
      for (const r of rs.filter((r) => inScope(r.id))) {
        const cs = checks.filter((c) => c.concepts.includes(r.id) && checkInScope(c));
        if (!implemented.has(r.id)) {
          const status = ticket ? "" : `, ${readiness.get(r.id).text}`;
          lines.push(`  ${r.id}  target${status}${cs.length ? ` · checks: ${cs.map((c) => c.id).join(", ")}` : ""}`);
          open += 1;
        }
      }
      lines.push(...checkLines(checks.filter((c) => sectionOf.get(c.id) === heading)));
      if (lines.length) out.push(`GAP · ${heading}`, ...lines);
    }
    const loose = checkLines(checks.filter((c) => !sectionOf.has(c.id)));
    if (loose.length) out.push("GAP · checks under no ontology section", ...loose);
    // With a ticket, a divergence that names only concepts of the slice is the slice's own work and keeps
    // it open until the line is removed. One that also names concepts outside the slice is shown apart:
    // it is closed by a slice that covers all of its concepts.
    const divergences = divergenceLines.filter((l) => !ticket || ids(l).some(inScope));
    const ownLines = divergences.filter((l) => ids(l).every(inScope));
    const sharedLines = divergences.filter((l) => !ownLines.includes(l));
    if (ticket) open += ownLines.length;
    if (ownLines.length) out.push("GAP · known divergences", ...ownLines.map((l) => `  ${l}`));
    if (sharedLines.length)
      out.push("GAP · known divergences partly outside the slice (not counted)", ...sharedLines.map((l) => `  ${l}`));
    // Without a ticket, the deferrals that name no target concept are shown too.
    if (!ticket && deferredApart.length)
      out.push("GAP · deferred, with no concept yet", ...deferredApart.map((e) => `  ${e.id}: ${e.body.match(cfg.decisions.returnWhen)[1]}`));
    return { out, open };
  };
  // The control test of a ticket (field.ticket.control-test, D-295): its file run alone with the TAP reporter in
  // the directory of the configuration, read by the one reader of a report, reportTests, and the one test the
  // part of a name selects; why it did not pass, or null when it passed. A file runs once for every ticket.
  const runs = new Map();
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const controlOf = (t) => {
    if (!t.control.length) return "names no control test";
    if (t.control.length > 1) return `names ${t.control.length} control tests, not one`;
    const named = t.control[0].match(/^`([^`·]+?) · ([^`]+)`$/);
    if (!named) return `${t.control[0]}: no \`<file> · <part of a name>\``;
    const [, file, part] = named;
    const shown = `${file} · ${part}`;
    const path = resolve(cfg.base, file);
    if (!existsSync(path) || !statSync(path).isFile()) return `${shown}: its file is not there`;
    if (!runs.has(path)) {
      const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap", file], { cwd: cfg.base, encoding: "utf8", env, maxBuffer: 1 << 28 });
      runs.set(path, reportTests(r.stdout ?? "", file, cfg.base));
    }
    const { state, count } = controlTestState(runs.get(path), part);
    if (state === "pass") return null;
    if (state === "many") return `${shown}: ${count} tests hold that part of a name`;
    if (state === "absent") return `${shown}: not found in the run of its file`;
    return `${shown}: ${{ fail: "failed", skip: "skipped", todo: "marked todo" }[state] ?? state}`;
  };
  // What a ticket depends on (edge.ticket.depends-on, D-295): the tickets its section `## Depends on` names by
  // the number of their heading, #<n>, or by their file name; a section that starts with "Nothing", or none, names
  // none. A reference to no ticket, or a section that names none at all, is a ticket that is not there.
  const dependsOf = (t) => {
    if (t.depends === null || t.depends === "" || /^Nothing\b/i.test(t.depends)) return { tickets: [], missing: [] };
    const found = [];
    const missing = [];
    for (const m of t.depends.matchAll(/(?<![\w-])#(\d+)\b/g)) {
      const of = tickets.filter((x) => x.number !== null && Number(x.number) === Number(m[1]));
      if (of.length === 1) found.push(of[0]);
      else missing.push(of.length ? ` #${m[1]}, which ${of.length} tickets carry` : ` #${m[1]}`);
    }
    // A ticket named by its file name is found as the name of a ticket loaded, never read by a grammar of names, each
    // compared after Unicode normalization (NFC) (D-295). First the text in backticks: a span is a reference to a
    // ticket only when `tickets.match`, the configuration's pattern of the names of tickets, admits it — a span with a
    // directory only inside the directory of tickets, matched from there, as the loader matches, and every such span inside it
    // when that directory is the root of the configuration; any other span, a command, a flag or a path to code, is an explanation and is passed over, and
    // a span that starts with # is a number, read above. A reference is compared whole with the file name of each
    // ticket loaded, or with its path from the directory of the configuration; one that is not, whole, such a name
    // names no ticket, even when the name of another ticket stands inside it. Every span is then taken out of the
    // text. Only outside backticks is each file name of a ticket loaded looked for, longest first, as a whole name, with
    // or without its directory, and resolves to that ticket; so any name the loader admits, with combining marks, of any
    // script, with spaces or dots, with or without an extension, resolves beside other references, and a known name
    // inside a longer one is not that file. What is left once those names are taken out is read as before: a file name
    // there names no ticket, so a known ticket beside it never hides it, and the name of a file the configuration does
    // not admit is no ticket. An abbreviation whose parts are single letters, e.g. or i.e., is no file name.
    const baseOf = (file) => file.split(/[\\/]/).at(-1).normalize("NFC");
    const pathOf = (file) => relative(cfg.base, file).split(/[\\/]/).join("/").normalize("NFC");
    const escape = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const quoted = /`([^`\n]+)`/g;
    const ticketsDir = relative(cfg.base, cfg.tickets.dir).split(/[\\/]/).join("/");
    const aTicketName = (ref) => {
      const within = !ref.includes("/") || ticketsDir === "" ? ref : ref.startsWith(ticketsDir + "/") ? ref.slice(ticketsDir.length + 1) : null;
      if (within === null) return false;
      return cfg.tickets.match.test(within);
    };
    let rest = t.depends.normalize("NFC");
    for (const m of rest.matchAll(quoted)) {
      const ref = m[1].trim();
      if (/^#/.test(ref)) continue;
      if (!aTicketName(ref)) continue;
      const byPath = tickets.filter((x) => pathOf(x.file) === ref);
      const of = byPath.length ? byPath : tickets.filter((x) => baseOf(x.file) === ref);
      if (of.length === 1) found.push(of[0]);
      else missing.push(of.length ? ` ${ref}, which ${of.length} tickets carry` : ` ${ref}`);
    }
    rest = rest.replace(quoted, (m) => " ".repeat(m.length));
    for (const base of [...new Set(tickets.map((x) => baseOf(x.file)))].sort((a, b) => b.length - a.length)) {
      const whole = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_.-])${escape(base)}(?![\\p{L}\\p{M}\\p{N}_\\/-]|\\.[\\p{L}\\p{M}\\p{N}_])`, "gu");
      rest = rest.replace(whole, (m) => {
        const of = tickets.filter((x) => baseOf(x.file) === base);
        if (of.length === 1) found.push(of[0]);
        else missing.push(` ${base}, which ${of.length} tickets carry`);
        return " ".repeat(m.length);
      });
    }
    const bare = rest;
    for (const m of bare.matchAll(/(?<![\p{L}\p{M}\p{N}_.\/-])((?:[\p{L}\p{M}\p{N}_.-]+\/)*([\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{M}\p{N}_-]+)*\.\p{L}[\p{L}\p{M}\p{N}_]*))(?![\p{L}\p{M}\p{N}_\/-]|\.[\p{L}\p{M}\p{N}_])/gu)) {
      if (/^(?:\p{L}\.)+\p{L}$/u.test(m[2])) continue;
      missing.push(` ${m[1]}`);
    }
    const unique = [...new Set(found)];
    if (!unique.length && !missing.length) missing.push(`: ${t.depends.split("\n")[0]}`);
    return { tickets: unique, missing };
  };
  // Whether a ticket is a slice done by the whole of derived.slice-done: its gap, its control test and each ticket
  // it depends on, through the chain (D-295). A ticket met again on the chain is a ring and is not done.
  const named = (t) => `${t.number ? `#${t.number}` : relative(cfg.base, t.file)} (${relative(cfg.base, t.file)})`;
  const doneOf = (t, chain = []) => {
    if (chain.includes(t)) return { done: false, why: "ring" };
    if (gapOf(t).open) return { done: false, why: "slice" };
    if (controlOf(t) !== null) return { done: false, why: "control" };
    const deps = dependsOf(t);
    if (deps.missing.length) return { done: false, why: "deps" };
    for (const d of deps.tickets) {
      const r = doneOf(d, [...chain, t]);
      if (!r.done) return { done: false, why: r.why === "ring" ? "ring" : "deps" };
    }
    return { done: true };
  };
  const { out, open } = gapOf(ticket);
  sliceOpen += open;
  if (ticket) {
    // The gate of the control test, at --gap <ticket>, the condition of the end of a slice (D-295).
    const control = controlOf(ticket);
    if (control !== null) {
      out.push("GAP · control test · SLICE_CONTROL_TEST", `  ${control}`);
      sliceOpen += 1;
    }
    // The gate of the order: each ticket it depends on a slice done. At the start, the same lines show the wait.
    const deps = dependsOf(ticket);
    const waits = deps.missing.map((m) => `  names no ticket${m}`);
    for (const d of deps.tickets) {
      const r = doneOf(d, [ticket]);
      if (r.done) continue;
      if (r.why === "control") waits.push(`  waits for the control test of ${named(d)}`);
      else if (r.why === "ring") waits.push(`  waits for ${named(d)}, on a ring of Depends on`);
      else if (r.why === "deps") waits.push(`  waits for ${named(d)}, which waits for what it depends on`);
      else waits.push(`  waits for ${named(d)}`);
    }
    if (waits.length) {
      out.push("GAP · depends on · SLICE_ORDER", ...waits);
      sliceOpen += waits.length;
    }
  }
  console.log(out.length ? out.join("\n") : "GAP · nothing open");
  if (ticket) console.log(sliceOpen ? `SLICE_OPEN: ${sliceOpen}` : "SLICE_DONE");
}

// --next: the next slice to build, for a ticket: the ready targets of the first ontology section that
// has any, the ready targets they depend on, and the checks whose concepts the slice and the code
// cover. With nothing ready, what the targets wait for; with no target left, what else the gap holds
// and what is deferred, so that the end of the targets is not taken for the end of the work.
// ont: derived.next-slice, inv.entry-names-concept
if (flag("--next") > 0) {
  // A tentative entry that names no concept by ID, the last cheap point before a target described only in words is
  // taken as ready (D-270).
  for (const e of unnamedEntries)
    fail(`DECISION_UNNAMED · ${e.id}: a tentative entry in force that names no concept of the project or of the approach by ID, so no target is ready; name the concepts it decides on its Concepts line`);
  const ready = rows.filter((r) => readiness.get(r.id)?.kind === "ready");
  if (!ready.length) {
    const waiting = groupBy(
      [...readiness.values()].map((s) => (s.kind === "target" ? "wait for other targets" : s.kind === "ticket" ? "are in tickets" : s.text.replace(/^waits/, "wait").replace(/^deferred/, "are deferred"))),
      (t) => t,
    );
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const untested = checks.filter((c) => (c.proof === "auto" || c.proof === "judged") && fullyImplemented(c) && !checksTested.has(c.id)).length;
    const rest = [
      ...(divergenceLines.length ? [count(divergenceLines.length, "known divergence", "known divergences")] : []),
      ...(untested ? [count(untested, "automatic check without a test", "automatic checks without a test")] : []),
    ];
    const deferred = deferredApart.map((e) => e.id).join(", ");
    console.log(
      readiness.size
        ? `NEXT · nothing ready: ${[...waiting].map(([t, xs]) => `${xs.length} ${t}`).join("; ")}`
        : rest.length
          ? `NEXT · no target concept left, but the gap still holds ${rest.join(" and ")} (--gap lists them)${deferred ? `; deferred: ${deferred}` : ""}`
          : deferred
            ? `NEXT · nothing left to build except what is deferred: ${deferred}`
            : "NEXT · nothing left to build",
    );
  } else {
    const slice = new Set(ready.filter((r) => r.heading === ready[0].heading).map((r) => r.id));
    for (let grew = true; grew; ) {
      grew = false;
      for (const x of [...slice])
        for (const y of dependsOn.get(x) ?? [])
          if (!slice.has(y) && readiness.get(y)?.kind === "ready") {
            slice.add(y);
            grew = true;
          }
    }
    const ordered = rows.map((r) => r.id).filter((x) => slice.has(x));
    const sliceChecks = checks.filter((c) => c.concepts.some((x) => slice.has(x)) && c.concepts.every((x) => slice.has(x) || implemented.has(x)));
    console.log(
      [
        `NEXT · ${ready[0].heading}`,
        `IDs: ${ordered.map((x) => `\`${x}\``).join(", ")}`,
        `Checks: ${sliceChecks.map((c) => `\`${c.id}\``).join(", ") || "none yet"}`,
      ].join("\n"),
    );
  }
}

// Review paths (D-80): every concept they name is defined and has a check of review or run of the
// project, or one still manual, so a change of their files always hands the reviewer a check to give a
// verdict, before the catalogue is moved and after (D-155).
// ont: inv.review-paths-known, inv.review-path-checked
{
  const named = [...new Set(cfg.reviewPaths.flatMap((p) => p.concepts))];
  report("concepts under reviewPaths that the ontology does not define", named.filter((x) => !glossary.has(x)));
  report(
    "concepts under reviewPaths without a check of review or run in the catalogue",
    named.filter((x) => glossary.has(x) && !checks.some((c) => untested(c.proof) && c.concepts.includes(x))),
  );
}

// Verdict records (D-157): a check of review or run of implemented concepts, or one still manual, has a
// current record, a pass or a fail whose stamp is the check's stamp now. Without verdicts.require a
// missing record is information; a failed current record is always information, since the key asks
// that checks get a verdict, not that they pass.
// ont: inv.manual-checks-run, inv.manual-runs-well-formed, derived.current-run
const stampFor = (c) => runStamp(c, ONT, rows, checkById, notes);
// The ranges of fixes after a narrow round of every task, each to HEAD while no record of done ends it,
// by the one function that gives them (rule.fixes-held-by-tests, D-164).
// ont: rule.fixes-held-by-tests
function fixesRanges() {
  if (!cfg.reviewRounds) return [];
  const { rounds, records } = readTaskInputs(cfg);
  const head = workingHead();
  return [...new Set(rounds.map((r) => r.task))].map((task) => fixesRange({ rounds, done: records.done, approvals: records.approvals, task, head })).filter(Boolean);
}
// The working copy's HEAD, or null outside Git: the end of a range of fixes before its record of done that
// the verdicts, --task, --rounds and the check all give fixesRange (rule.fixes-held-by-tests).
function workingHead() {
  return spawnSync("git", ["-C", cfg.base, "rev-parse", "--verify", "--quiet", "HEAD"], { encoding: "utf8", env: gitEnv() }).stdout?.trim() || null;
}
// What changed outside the directories of records of the process since a commit, in a commit or in the
// working copy, untracked files included (D-171): a record of a run outside a review is current, and is
// carried by --review, only while this is empty. A commit the clone lacks has changed everything; null is
// "nothing changed", a list the paths, ["(the commit ...)"] when it cannot be compared.
function runChanged(commit) {
  const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim();
  if (!top) return ["(not in a Git repository)"];
  const c = String(commit ?? "");
  if (!/^[0-9a-f]{7,40}$/.test(c) || spawnSync("git", ["-C", top, "cat-file", "-e", `${c}^{commit}`], { env: gitEnv() }).status !== 0) return [`(the commit ${c || "none"} is not a commit of this clone)`];
  const not = recordDirs(cfg, top).map((d) => `:!${d}`);
  const diff = spawnSync("git", ["-C", top, "diff", "--no-renames", "--name-only", c, "--", ".", ...not], { encoding: "utf8", env: gitEnv() });
  const other = spawnSync("git", ["-C", top, "ls-files", "--others", "--exclude-standard", "--", ".", ...not], { encoding: "utf8", env: gitEnv() });
  if (diff.status !== 0 || other.status !== 0) return [`(the commit ${c} cannot be compared)`];
  const paths = [...new Set([...diff.stdout.split("\n"), ...other.stdout.split("\n")].filter(Boolean))];
  return paths.length ? paths : null;
}
if (cfg.manualRuns) {
  // A run of a check the Retired IDs table retires is read as history and is never current (D-152).
  const known = new Set([...checkById.keys(), ...(approach?.checks ?? []).map((c) => c.id), ...[...retired.keys()].filter((x) => x.startsWith("check."))]);
  const { runs, malformed, ambiguous } = parseRuns(cfg.manualRuns.dir, known, { latinOnly: cfg.records.latinOnly });
  report("verdict records that cannot be read", malformed);
  // ont: inv.named-commits-resolve
  const runsTop = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim() ?? "";
  // A verdict record proves what it proves without its commit (D-145): one this clone lacks is information.
  report("verdict records whose commit this clone does not have (what a verdict proves does not rest on it)", resolveRecords(runsTop, { runs }).notes, false, 10);
  report("verdict records that two files claim (same check, time and author)", ambiguous);
  // Seals and the records of HEAD, as information: the guard alone refuses a merge for them (D-167).
  // ont: inv.record-sealed, inv.records-immutable
  report("records of the process with no valid seal after seals start, or changed in the working tree (the guard refuses them)", localRecordNotes(cfg), false, 10);
  const due = checks.filter((c) => untested(c.proof) && c.concepts.some((x) => implemented.has(x)));
  // A record given in the range of fixes after a narrow round stays current when a fix of the range changed
  // its check's stamp (rule.fixes-held-by-tests, D-165): the ranges are those fixesRange gives, each ended
  // at HEAD while no record of done ends it.
  const ranges = fixesRanges();
  const recordDirs = [cfg.manualRuns.dir, cfg.reviewRounds?.dir, cfg.taskRecords?.dir].filter(Boolean).map((d) => relative(runsTop || cfg.base, d).split("\\").join("/"));
  const heldCache = new Map();
  const held = (run) => {
    if (!heldCache.has(run.file)) heldCache.set(run.file, ranges.some((rg) => heldByFixes(runsTop, rg, run.commit, recordDirs)));
    return heldCache.get(run.file);
  };
  const current = new Map(due.map((c) => [c.id, currentRun(runs, c.id, stampFor(c), held, (run) => !runChanged(run.commit))]));
  report(
    "checks of review or run of implemented concepts with no current record",
    due.filter((c) => !current.get(c.id)).map((c) => c.id),
    cfg.manualRuns.require,
  );
  // A check of run due before a release (D-202): its latest record at its stamp now, carries aside, is
  // not-run; a run or a reasoned not-applicable clears it, and the release refuses it. Read from the records
  // of main's tree (D-202): one merged on main counts though the checkout lacks it, and one only in
  // this checkout counts for nothing.
  // ont: derived.run-due
  const mainOfRuns = runsTop ? mainRef(cfg, runsTop) : null;
  const runsRel = runsTop ? relative(runsTop, cfg.manualRuns.dir).split("\\").join("/") : "";
  // The records of main's tree itself, read from Git's objects, whatever the checkout holds (D-202).
  const mainRuns = (() => {
    if (!mainOfRuns) return null;
    const listed = spawnSync("git", ["-C", runsTop, "ls-tree", "-r", "-z", mainOfRuns, "--", `${runsRel}/`], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 }).stdout.split("\0").filter(Boolean).map((l) => l.match(/^\d+ blob ([0-9a-f]+)\t(.*)$/)).filter((m) => m && m[2].endsWith(".md"));
    if (!listed.length) return [];
    // Every blob at once, by git cat-file --batch: "<id> blob <size>", the bytes, and a newline.
    const out = spawnSync("git", ["-C", runsTop, "cat-file", "--batch"], { env: gitEnv(), maxBuffer: 1 << 28, input: listed.map((m) => m[1]).join("\n") + "\n" }).stdout ?? Buffer.alloc(0);
    const texts = [];
    for (let at = 0; at < out.length; ) {
      const nl = out.indexOf(10, at);
      const size = Number(out.subarray(at, nl).toString("utf8").split(" ")[2]);
      texts.push(out.subarray(nl + 1, nl + 1 + size).toString("utf8"));
      at = nl + 1 + size + 1;
    }
    return parseRunTexts(listed.map((m, k) => ({ name: m[2].split("/").at(-1), text: texts[k] ?? "" })), known, { latinOnly: cfg.records.latinOnly }).runs;
  })();
  const dueOf = (from) => runsDue({ runs: from, checks, stampFor });
  if (mainRuns) report(`checks of run due before a release: their latest record on ${mainOfRuns} at their stamp now, carried records aside, is not-run (derived.run-due)`, dueOf(mainRuns), false);
  else report("checks of run that may be due before a release, by the records of this checkout: the clone has no main branch, whose records say what is due (derived.run-due)", dueOf(runs), false);
  report(
    "checks of review or run whose last current record failed",
    due.filter((c) => current.get(c.id)?.verdict === "fail").map((c) => `${c.id} (${current.get(c.id).file})`),
    false,
  );
}

// --review <base>: the checks to review for the change from base to the working tree, for a reviewer
// that did not write it (D-77).
// ont: derived.review-checks, rule.reviewed-before-merge
if (flag("--review") > 0) {
  const base = process.argv[flag("--review") + 1];
  if (!base || base.startsWith("--")) {
    fail("--review needs a base: a branch, a tag or a commit", 2);
  }
  // --json: the list of the change alone, each check with its stamp, on one line, for the guard of the
  // base (derived.change-list, D-187); the guard runs it in a working tree of its own, whose Git directory
  // keeps no brief. The run ends here, before anything of the project is imported.
  // ont: derived.change-list
  const asJson = flag("--json") > 0;
  // In the guard's run the tree's Git directory is the guard's, which keeps no brief, and is not read (D-190).
  const r = reviewChange({ cfg, base, checks, approachChecks: approach?.checks, implRows, ids, guides: runGuides, ...(confined ? { briefs: [] } : {}) });
  if (r.error) {
    fail(r.error, 2);
  }
  // After the last narrow round, a failed verdict of the analysis of the cause in the open window of a
  // task's result, which no later pass decided, is given again by the one issue of verdicts, on the
  // corrected analysis whose hash its evidence names (rule.round-verdicts, D-187).
  // ont: rule.round-verdicts
  if (!asJson && cfg.mergeGate?.verdicts && cfg.manualRuns && cfg.reviewRounds && cfg.taskRecords && ![...r.project, ...r.approach].some((c) => c.id === CAUSE_CHECK)) {
    const { rounds, records } = readTaskInputs(cfg);
    const { runs } = parseRuns(cfg.manualRuns.dir, { has: () => true }, { latinOnly: cfg.records.latinOnly });
    const pending = [...new Set(rounds.map((x) => x.task))].filter((task) => failedCause(runs, openWindow({ rounds, done: records.done, approvals: records.approvals, task, step: "result-review" }).rounds));
    if (pending.length) {
      const own = checks.find((c) => c.id === CAUSE_CHECK && untested(c.proof));
      const theirs = (approach?.checks ?? []).find((c) => c.id === CAUSE_CHECK);
      if (own) r.project.push(own);
      else if (theirs) r.approach.push(theirs);
      console.log(`CAUSE ${pending.join(", ")}: a verdict of the analysis of the cause failed in the open window and no later pass decided it: ${CAUSE_CHECK} is listed, for a verdict on the corrected analysis whose hash its evidence names (rule.round-verdicts)`);
    }
  }
  // The current stamp of the check of findings that matter, a project's own while it has no test, or the
  // approach's, at which a verdict of the findings of the last round is held (rule.findings-mislead).
  function findingsStamp() {
    const c = checks.find((x) => x.id === FINDINGS_CHECK && untested(x.proof)) ?? (approach?.checks ?? []).find((x) => x.id === FINDINGS_CHECK);
    return c ? stampFor(c) : null;
  }
  // The findings of the last narrow round of a task, which no next round judges: the check of findings that
  // matter is listed for its verdict on them before the merge (rule.findings-mislead, D-292).
  // The guard's own list, confined, holds them by the records of the rounds instead.
  if (!confined && cfg.mergeGate?.verdicts && cfg.manualRuns && cfg.reviewRounds && cfg.taskRecords && ![...r.project, ...r.approach].some((c) => c.id === FINDINGS_CHECK)) {
    const { rounds, records } = readTaskInputs(cfg);
    const { runs } = parseRuns(cfg.manualRuns.dir, { has: () => true }, { latinOnly: cfg.records.latinOnly });
    const left = [...new Set(rounds.map((x) => x.task))].map((task) => unjudgedFindings(roundWindow({ rounds, done: records.done, approvals: records.approvals, task }).all, runs, { stamp: findingsStamp() })).filter(Boolean);
    if (left.length) {
      const own = checks.find((c) => c.id === FINDINGS_CHECK && untested(c.proof));
      const theirs = (approach?.checks ?? []).find((c) => c.id === FINDINGS_CHECK);
      if (own) r.project.push(own);
      else if (theirs) r.approach.push(theirs);
      if (!asJson) console.log(`FINDINGS ${left.map((x) => x.file).join(", ")}: the findings of the last round, which no next round judges: ${FINDINGS_CHECK} is listed for a verdict on them (rule.findings-mislead)`);
    }
  }
  if (asJson) {
    const list = [...r.project, ...r.approach].map((c) => ({ id: c.id, stamp: stampFor(c), proof: c.proof }));
    console.log(`REVIEW_JSON ${JSON.stringify({ base, checks: list, findingsStamp: findingsStamp() })}`);
    process.exit(0);
  }
  // Where the guide of each check of run is (D-155): a project's own, in its run guides; one of the
  // approach, at the commit its copy came from, which the copy information names, or in the approach's
  // own working tree.
  // ont: field.tool-copy.copy-info
  const copy = loadCopyInfo();
  const guideOf = (c, ofApproach) => {
    const g = ofApproach && !cfg.approachIds ? c.guide : runGuides.get(c.id) ?? c.guide;
    if (!g) return null;
    const at = `${g.path}${g.anchor ? `#${g.anchor}` : ""}`;
    if (!ofApproach || cfg.approachIds) return at;
    return copy?.commit ? `${at} · ${APPROACH_REPO}/blob/${copy.commit}/${at}` : `${at} (the copy has no copy.json: update it with pin.mjs)`;
  };
  // The diff from the narrow round's commit is the one issue of verdicts of its range of fixes, not a
  // round (rule.fixes-held-by-tests, D-165).
  const fullOf = (c) => spawnSync("git", ["-C", cfg.base, "rev-parse", "--verify", "--quiet", `${c}^{commit}`], { encoding: "utf8", env: gitEnv() }).stdout?.trim() || null;
  for (const rg of fixesRanges().filter((x) => x.from && fullOf(x.from) && fullOf(x.from) === fullOf(base)))
    console.log(`ISSUE ${rg.task}: the diff from ${base} is the diff of the fixes after the narrow round ${rg.narrow.file}, up to ${rg.end ? rg.end.slice(0, 12) : "the working tree"}: one issue of verdicts, not a round; its findings of the usual path are fixed with a test with no new issue, its rare ones filed (rule.fixes-held-by-tests)`);
  console.log(renderReview(r, base, cfg.base, stampFor, guideOf));
  // The records of runs outside a review the reviewer may carry as its verdicts (D-171).
  if (cfg.manualRuns) {
    const known = new Set([...checkById.keys(), ...(approach?.checks ?? []).map((c) => c.id)]);
    const { runs } = parseRuns(cfg.manualRuns.dir, known, { latinOnly: cfg.records.latinOnly });
    for (const c of [...r.project, ...r.approach]) {
      const run = currentRun(runs.filter((x) => x.origin === "run"), c.id, stampFor(c), () => false, (x) => !runChanged(x.commit));
      if (run) console.log(`CARRY ${c.id}: ${run.file}, a run outside a review on ${run.commit} with nothing changed outside the records since: the reviewer may carry it, "| ${c.id} | carried | ${run.file} |"`);
    }
  }
  // --record <table>: the records of the review, written from the reviewer's table (D-100).
  // ont: action.record-verdicts
  if (flag("--record") > 0) {
    const table = process.argv[flag("--record") + 1];
    if (!cfg.manualRuns) {
      fail("--record needs verdicts in the configuration: the directory of the records", 2);
    }
    if (!table || table.startsWith("--") || !existsSync(table)) {
      fail("--record needs the reviewer's table of verdicts, a file", 2);
    }
    const listed = new Map([...r.project, ...r.approach].map((c) => [c.id, c]));
    const known = new Set([...checkById.keys(), ...(approach?.checks ?? []).map((c) => c.id), ...[...retired.keys()].filter((x) => x.startsWith("check."))]);
    const { runs } = parseRuns(cfg.manualRuns.dir, known, { latinOnly: cfg.records.latinOnly });
    // The commit of the review is the last commit outside the records of the process: HEAD, or, when HEAD
    // is a commit of records alone over the work, the commit under it that changed something else (D-187).
    // ont: derived.change-verdict
    const top = (workCommit(cfg) ?? "").slice(0, 7);
    const dirty = spawnSync("git", ["-C", cfg.base, "status", "--porcelain", "--", ".", `:!${relative(cfg.base, cfg.manualRuns.dir)}`], { encoding: "utf8", env: gitEnv() }).stdout.trim();
    // The files read for a carried verdict that changed since its record's commit, committed or not. A
    // file with no snapshot in that commit, untracked, ignored or absent, cannot be compared, so it counts
    // as changed.
    const changedSince = (since, files) => {
      const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout.trim();
      const noSnapshot = files.filter((f) => {
        const path = relative(top, resolve(cfg.base, f)).split("\\").join("/");
        return spawnSync("git", ["-C", top, "cat-file", "-e", `${since}:${path}`], { env: gitEnv() }).status !== 0;
      });
      const diff = spawnSync("git", ["-C", cfg.base, "diff", "--name-only", since, "--", ...files], { encoding: "utf8", env: gitEnv() });
      if (diff.status !== 0) return files;
      return [...new Set([...noSnapshot, ...diff.stdout.split("\n").filter(Boolean)])];
    };
    // A record of a run outside a review is carried only when nothing outside the records changed since its
    // commit, committed or in the working copy (D-171).
    const runFresh = (run) => {
      const changed = runChanged(run.commit);
      return changed ? `${changed.join(", ")} changed outside the records since its commit ${run.commit}` : null;
    };
    // Each record names the base of the diff it was given on, Base: (D-187). A pass or a fail of a check of run
    // shows its run, whatever the configuration lists (D-240).
    // ont: field.manual-run.base, inv.run-verdict-shows-run
    const res = recordVerdicts({ text: read(table), listed, runs, base: fullOf(base), stamp: stampFor, commit: dirty ? `${top}+working-tree` : top, now: new Date(timeAfter(latestRecordTime(cfg))), changedSince, runFresh, source: table, latinOnly: cfg.records.latinOnly, unlisted: (id) => (id === CAUSE_CHECK ? ": it is listed after stagnation while the round's brief, which carries Cause:, is kept; record the verdicts before round.mjs record removes it (D-184)" : "") });
    if (res.problems.length) {
      fail(`the table of verdicts is refused, no record written (${res.problems.length}):\n${res.problems.map((x) => `  ${x}`).join("\n")}`, 1);
    }
    // The first verdicts of a project make their directory.
    mkdirSync(cfg.manualRuns.dir, { recursive: true });
    // A record is never written over another (inv.records-immutable): its time follows every record kept, and a
    // name taken all the same, by a writer run beside this one, refuses the table before any record is written.
    const taken = res.records.filter((rec) => existsSync(join(cfg.manualRuns.dir, rec.file)));
    if (taken.length) fail(`the table of verdicts is refused, no record written: ${taken.map((rec) => rec.file).join(", ")} already kept`, 1);
    for (const rec of res.records) writeFileSync(join(cfg.manualRuns.dir, rec.file), rec.text, { flag: "wx" });
    console.log(`RECORDED ${res.records.length - res.carried} verdicts, ${res.carried} carried, in ${relative(cfg.base, cfg.manualRuns.dir)}`);
  }
}
// --run-start <check> and --run-record <check>: a run of a check of run outside a review, in two steps
// (D-171). --run-start keeps HEAD in the Git directory and refuses a working copy that differs from it
// outside the directories of records; --run-record refuses when anything outside them changed since that
// HEAD, in a commit or in the working copy, and writes the verdict record of the run, Origin: run, on that
// commit, with its seal, the check's stamp now, who carried it out and who gave the verdict.
// ont: action.start-run, action.record-run, field.manual-run.origin, derived.current-run
if (flag("--run-start") > 0 || flag("--run-record") > 0) {
  const starting = flag("--run-start") > 0;
  const id = process.argv[flag(starting ? "--run-start" : "--run-record") + 1];
  if (!cfg.manualRuns) fail("--run-start and --run-record need verdicts in the configuration: the directory of the records", 2);
  const c = checkById.get(id) ?? (approach?.checks ?? []).find((x) => x.id === id);
  if (!c) fail(`--run-${starting ? "start" : "record"} needs a check of the catalogue or of the approach: ${id ?? "(none)"} is none`, 2);
  if (c.proof !== "run") fail(`${id} is not a check of run (its proof is ${c.proof}): a check of review is given its verdict by a reviewer`, 2);
  const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim();
  const dir = briefsDir(cfg.base);
  if (!top || !dir) fail("a run outside a review needs a Git repository", 2);
  const runsDir = join(dirname(dir), "ont-runs");
  const keep = join(runsDir, `${id}.json`);
  const head = spawnSync("git", ["-C", top, "rev-parse", "--verify", "HEAD"], { encoding: "utf8", env: gitEnv() }).stdout.trim();
  if (starting) {
    const changed = runChanged(head);
    if (changed) fail(`the working copy differs from HEAD outside the records (${changed.join(", ")}): a run is made on a committed state; commit or set aside the change first`, 1);
    mkdirSync(runsDir, { recursive: true });
    writeFileSync(keep, JSON.stringify({ check: id, head, time: new Date().toISOString().replace(/\.\d{3}Z$/, "Z") }));
    console.log(`RUN ${id}: started on ${head.slice(0, 12)}; carry the check out by its guide, then record it with --run-record ${id} --verdict pass|fail --performer ${PERFORMERS.join("|")} --by <who gave the verdict> --way ${WAYS.join("|")} --evidence <where the evidence is kept outside the repository: a URL, or the check and the date>`);
  } else {
    if (!existsSync(keep)) fail(`no run of ${id} was started in this working copy: run --run-start ${id} before the run`, 1);
    const start = JSON.parse(readFileSync(keep, "utf8"));
    const changed = runChanged(start.head);
    if (changed) fail(`since --run-start on ${start.head.slice(0, 12)} the files ${changed.join(", ")} changed outside the records: the run is not of one state; start it again`, 1);
    const arg = (f) => (flag(f) > 0 ? process.argv[flag(f) + 1] : undefined);
    const [verdict, performer, by, evidence, way] = [arg("--verdict"), arg("--performer"), arg("--by"), arg("--evidence"), arg("--way")];
    // The way of the run and the place of its evidence, whatever the configuration lists (D-240).
    // ont: inv.run-verdict-shows-run, field.manual-run.way
    const unshown = ["pass", "fail"].includes(verdict) ? runShownWhy({ check: c, verdict, way, evidence }) : null;
    const wrong = [
      !["pass", "fail"].includes(verdict) && `--verdict ${verdict ?? "(none)"} is not pass or fail: a run carried out gives one of them`,
      !PERFORMERS.includes(performer) && `--performer ${performer ?? "(none)"} is not one of ${PERFORMERS.join(", ")}`,
      !by && "--by names no one who gave the verdict",
      !evidence && "--evidence names no place of the evidence",
      unshown && `--way and --evidence: ${unshown}`,
    ].filter(Boolean);
    if (wrong.length) fail(`no record of the run written: ${wrong.join("; ")}`, 1);
    const time = timeAfter(latestRecordTime(cfg));
    const body = [`Check: ${id}`, `Time: ${time}`, `Commit: ${start.head}`, `Stamp: ${stampFor(c)}`, `Verdict: ${verdict}`, `By: ${by}`, `Performer: ${performer}`, ...(way ? [`Way: ${way}`] : []), `Evidence: ${evidence}`, "Origin: run", ""].join("\n");
    const outside = cfg.records.latinOnly ? outsideRecordOf(body) : [];
    if (outside.length) fail(`no record of the run written: ${outside.join("; ")}`, 1);
    const tail = createHash("sha256").update(`${id}|${time}|${by}`).digest("hex").replace(/[^a-z]/g, "").slice(0, 4).padEnd(4, "x");
    const file = `${time.replace(/[-:]/g, "")}-${id}-${tail}.md`;
    mkdirSync(cfg.manualRuns.dir, { recursive: true });
    writeFileSync(join(cfg.manualRuns.dir, file), sealed(body), { flag: "wx" });
    rmSync(keep, { force: true });
    console.log(`RECORDED the run of ${id} on ${start.head.slice(0, 12)}, ${verdict}, in ${relative(cfg.base, join(cfg.manualRuns.dir, file))}`);
  }
}
// Flags that only another flag gives a meaning to (D-129).
if (flag("--record") > 0 && !(flag("--review") > 0)) fail("--record needs --review <base>: the change whose verdicts it records");
if (flag("--statement") > 0 && !(flag("--task") > 0)) fail("--statement needs --task <task>: the task whose statement it is");
// --rounds: what follows the last round of each task's review, and the payoff of each step (D-99, D-152).
// The records are read by the one function --task and done.mjs use; one that cannot be read blocks
// every task (D-152).
// ont: derived.next-round, derived.step-payoff, inv.review-rounds-well-formed, rule.findings-filed
if (cfg.reviewRounds) {
  const { rounds, malformed, resolved, records } = readTaskInputs(cfg);
  report("records that cannot be read, of rounds by their grammar and late records of another version", malformed);
  // Records of done and of spend (D-107, D-108): a contribution recorded twice over one interval, and a
  // verdict of acceptance with no record of done behind it, are errors.
  // ont: inv.contributions-apart, inv.acceptance-after-done
  // Every commit a record names resolves in the project's repository where the record's meaning rests on
  // it (D-145): a record of done whose commit does not cannot be read, so it binds no acceptance in the
  // check, --task or --rounds; the round that gives the acceptance of the latest record of done is an
  // error; any other round that names a commit this clone lacks is information. Every use below takes
  // the rounds resolveRecords gives, which carry their missing commits, so the round that would end a
  // task is refused for one in the check, --task and --rounds alike (D-148).
  // ont: inv.named-commits-resolve
  report("task records that cannot be read", records.malformed);
  report("rounds that give the acceptance of a task whose commits are not in the repository", resolved.problems);
  report("rounds of review whose commits this clone does not have (no acceptance of the latest record of done rests on them)", resolved.notes, false, 10);
  report("contributions recorded twice over intervals that overlap", overlaps(rounds, records.spend));
  report("verdicts of acceptance refused", acceptanceProblems(rounds, records.done, records.approvals));
  // A line Goal: of a record of done or of a kept brief names a goal the configuration lists, whose list holds
  // the task: goals is the composition of a goal (D-179).
  // ont: field.task-statement.goal, field.task-result.goal, field.round-brief.lines
  if (cfg.spend?.fromLogs === true)
    report("records whose line Goal: names a goal the configuration does not list the task under", [
      ...records.done.filter((d) => d.goal).map((d) => goalLineProblem(cfg, d.task, { line: d.goal, of: `${d.file}: the record of done` })),
      ...pendingBriefs(cfg.base).filter((b) => b.brief?.Goal).map((b) => goalLineProblem(cfg, b.task, { line: b.brief.Goal, of: `the kept brief of ${b.task}, ${b.step}` })),
    ].filter(Boolean));
  // The lines Overspend: of rounds written before D-209 are history: the check compares none
  // (rule.spend-reported).
  const gatesFrom = cfg.reviewRounds.gatesFrom;
  const head = workingHead();
  // The next round of each step, by the function --task uses, a verdict of acceptance that does not hold
  // refused in both (D-123), with the line of spend of each task (derived.spend-line, D-209).
  if (flag("--rounds") > 0) {
    const inputs = { rounds, records };
    // The sums of a task where the logs or a snapshot give them; a task with neither says nothing of them.
    const shownSpend = (t) => {
      // The goal of the version in force, as the records of that version carry it (D-179).
      // ont: derived.spend-line
      const sp = spendOf({ cfg, task: t, inputs });
      return sp && (sp.used || sp.errors?.length) ? sp : null;
    };
    const stateOf = (t) => taskState({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task: t, statement: null, malformed, gatesFrom, needFile: false, head, spendNow: shownSpend(t), tickets: records.tickets, acceptTasks: records.acceptTasks, reporting: reportingFrom(records) }).lines;
    // The tokens of each round by its full identity: those of its snapshot of spend where it names one.
    const tokensOf = (r) => (r.spendRecord ? (records.snapshots.find((x) => x.file === r.spendRecord)?.sums.round ?? r.tokens) : r.tokens);
    console.log(renderRounds(rounds, { tasks: taskIds({ rounds, spend: records.spend, done: records.done, approvals: records.approvals }), stateOf, malformed, tokensOf }));
  }
  // --task <task> [--statement <file>]: what the task needs next, its statement, its result and its line
  // of spend (D-152, D-209), never a stop by it.
  // ont: derived.statement-state, derived.spend-line, rule.spend-reported
  if (flag("--task") > 0) {
    const task = process.argv[flag("--task") + 1];
    const file = flag("--statement") > 0 ? process.argv[flag("--statement") + 1] : null;
    if (!task || task.startsWith("--") || (flag("--statement") > 0 && (!file || !existsSync(file)))) {
      fail("--task needs a task, and --statement an existing file", 2);
    }
    const statement = file ? readStatement(file) : null;
    // The line Requirement-sources: refused by the forms of the register, an error of the statement's lines (D-309).
    // ont: field.task-statement.requirement-sources, derived.sources-refusal
    if (statement && cfg.sources) statement.wrong.push(...sourcesWrong(cfg, statement, { rounds, ctx: projectContext(cfg, { rows: glossary, retired, checks: new Set(checkById.keys()), tickets }), approach }));
    // The spend from the session logs first, where the configuration counts it so (D-169).
    const spendNow = spendOf({ cfg, task, statement, inputs: { rounds, records } });
    // The rules of main on GitHub compared with the rule file, every field, with the executor's gh, before
    // each step (inv.rules-match-file, D-260): a difference is the question to the owner; where they cannot
    // be compared, a line says why, and the next action stays.
    // ont: inv.rules-match-file, action.compare-rules
    const rulesNow = (() => {
      if (!cfg.mergeGate?.rules) return null;
      const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim();
      const repo = top ? githubRepo(top) : null;
      if (!repo) return { line: `RULES ${task}: rules not compared: the clone has no remote origin on GitHub` };
      // Main's rule file is the one in force (derived.rules-in-force, D-260): a ruleset the working copy adds
      // waits for the merge, and one the last change on main added that GitHub lacks is the step of switching on.
      // ont: derived.rules-in-force
      let force;
      try {
        force = rulesInForce(cfg, top);
      } catch (e) {
        return { line: `RULES ${task}: rules not compared: the rule file cannot be read: ${e.message}` };
      }
      const r = compareRules({ rules: force.rules, repo, fields: "all", pending: force.pending });
      const lines = [];
      if (force.waiting.length) lines.push(`RULES ${task}: the rule file of the working copy adds ${force.waiting.join(", ")}, which waits to be switched on after the merge; the rules are compared with main's rule file`);
      // The bypass actors of the tag ruleset not read: a line of its own, the publication refusing it (D-260).
      const tagUnread = force.rules.tagRuleset && r.notRead.some((x) => x.startsWith("tagRuleset.bypass_actors"));
      if (tagUnread) lines.push(`RULES ${task}: the bypass actors of the tag ruleset ${force.rules.tagRuleset.name} were not read with this gh: the check before the publication refuses it until they are`);
      const say = (main) => ({ line: [main, ...lines].join("\n") });
      // The input of the next action is the one rulesInput gives, which the test of the transitions takes too.
      if (r.drift.length) return { ...say(`RULES ${task}: the rules of main on ${repo} differ from main's rule file: ${r.drift.join("; ")}`), input: rulesInput(r) };
      if (r.unread.length) return say(`RULES ${task}: rules not compared: ${r.unread.join("; ")}`);
      if (r.pending.length) return { ...say(`RULES ${task}: ${r.pending.join(", ")} of main's rule file is not on GitHub yet: the step of switching it on`), input: rulesInput(r) };
      return say(`RULES ${task}: the rules of main on ${repo} are main's rule file's, ${r.read.length} fields${r.notRead.length ? `; not read: ${r.notRead.join("; ")}` : ""}`);
    })();
    const st = taskState({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task, statement, malformed, gatesFrom, head, spendNow, tickets: records.tickets, acceptTasks: records.acceptTasks, reporting: reportingFrom(records), rules: rulesNow?.input ?? null });
    const shown = [...st.lines];
    if (rulesNow) shown.splice(shown.length - 1, 0, rulesNow.line);
    console.log(shown.join("\n"));
    report("task records that do not say what --task found", st.errors);
  }
} else if (flag("--rounds") > 0 || flag("--task") > 0) fail("--rounds and --task need reviewRounds in the configuration");

// Releases (D-260, D-110, D-111). In the approach's repository, every tag v* but v0.1 has its entry, and an
// entry has its tag once the publication workflow sets it: until then it is pending, information and no error,
// though it needs its release commit, which the publication tags. In a project with a copy of the tool, the releases its approach clone knows
// that are newer than the pin, as information. With releases in the configuration, every record of a
// release is intact and every deployment names a release; --releases prints them and what runs now.
// ont: inv.release-tagged, derived.newer-releases, field.tool-copy.approach-clone, inv.product-release-intact, inv.deployment-of-release, derived.running-now
const gitOut = (...a) => spawnSync("git", ["-C", cfg.base, ...a], { encoding: "utf8", env: gitEnv() }).stdout?.trim() ?? "";
// A pending entry, with no tag yet, is information, its tag waiting for the publication workflow
// (derived.release-pending, D-260); one the rule of evidence holds is refused while its evidence at the
// verified commit does not hold, each with its code, and, given the base of the pull request that adds it, while a
// check of run is due at HEAD, by the one function of every point that admits or publishes a release; an entry
// the base holds already is only held by such a check, its tag waiting (rule.release-needs-evidence, D-261).
// ont: derived.release-pending, rule.release-needs-evidence
if (cfg.protocolReleases) {
  const top = gitOut("rev-parse", "--show-toplevel");
  const rel = top ? relative(top, cfg.protocolReleases.file).split("\\").join("/") : null;
  const r = top ? protocolReleaseProblems(top, rel) : { problems: ["not in a Git repository"], pending: [] };
  report("releases of the protocol that do not hold", r.problems);
  report("RELEASE_ENTRY_WRONG · pending releases of the protocol that the publication cannot tag (inv.release-tagged)", r.unpublishable ?? []);
  report(
    "releases of the protocol pending publication: the entry is on main, and its tag waits for the publication workflow ont-release, started with the owner's permission of the release (derived.release-pending)",
    r.pending.map((e) => `v${e.version} · verified ${e.verified.slice(0, 12)} · permission ${releaseScope(e.version)}`),
    false,
  );
  const cfgRel = top ? relative(top, cfg.file).split("\\").join("/") : null;
  const held = top && r.pending.length ? entriesHeldByEvidence(top, cfgRel, rel, r.pending) : [];
  const missing = [];
  const due = [];
  const held2 = [];
  // The entries the pull request adds, those not in releases.md at its base, --base REF.
  const baseRef = flag("--base") >= 0 ? process.argv[flag("--base") + 1] : null;
  const onBase = new Set(baseRef && top ? parseReleasesFile(gitOut("show", `${baseRef}:${rel}`)).entries.map((e) => e.version) : []);
  for (const e of held) {
    const ev = releaseHold({ top, commit: e.verified, configs: protocolEvidenceConfigs(cfg, top), tip: "HEAD" });
    missing.push(...ev.missing.map((x) => `v${e.version} at ${e.verified.slice(0, 12)}: ${x}`));
    due.push(...ev.due.map((x) => `v${e.version} at ${e.verified.slice(0, 12)}: ${x}`));
    if (baseRef && !onBase.has(e.version)) due.push(...ev.dueNow.map((x) => `v${e.version}, added since ${baseRef}, ${x}`));
    else held2.push(...ev.dueNow.map((x) => `v${e.version} · ${x}`));
  }
  report("RELEASE_JUDGED_MISSING · pending releases of the protocol whose verified commit has no fresh record of a judged run of each judged check (rule.release-needs-evidence)", missing);
  report("RELEASE_RUN_DUE · pending releases of the protocol with a check of run due at their verified commit, or, added by the pull request, at HEAD (rule.release-needs-evidence)", due);
  report("pending releases of the protocol whose tag held while a check of run is due at HEAD: the publication tags them once it is cleared (rule.release-needs-evidence)", held2, false);
}
// The pin is the one the configuration names under releases, or upstream.json in the copy's directory.
// The workflow of the project's full check in CI and its merge gate (D-158, D-310): the code computes the facts of
// ent.adoption-state from the configuration and the file it names, and the form of derived.adoption-problem, which
// approach.json carries, says what follows: a named workflow that is no file, and a project with records of rounds or
// of tasks that names no workflow or turns no gate on, fail with their code; any other project that names no workflow
// is reported, since the check then runs only where someone runs it.
// ont: inv.ci-workflow-present, field.merge-gate.ci-workflow, derived.adoption-problem, ent.adoption-state, edge.adoption-state.tool-copy
// ont: field.adoption-state.rounds-on, field.adoption-state.tasks-on, field.adoption-state.workflow-named, field.adoption-state.workflow-file, field.adoption-state.gate-on
{
  const workflow = cfg.ci?.workflow ?? null;
  const facts = {
    "rounds-on": Boolean(cfg.reviewRounds),
    "tasks-on": Boolean(cfg.taskRecords),
    "workflow-named": Boolean(workflow),
    "workflow-file": Boolean(workflow) && existsSync(workflow) && statSync(workflow).isFile(),
    "gate-on": Boolean(cfg.mergeGate),
  };
  const form = approach?.adoption?.form ?? null;
  const code = form ? evalForm(readOneForm(form), [facts]) : null;
  if (!form) fail("ADOPTION_FORM_MISSING · approach.json next to the tool carries no form of the problem of an adoption (derived.adoption-problem): copy it with the tool");
  else if (code === "CI_WORKFLOW_NOT_FILE") fail(`CI_WORKFLOW_NOT_FILE · the CI workflow ${relative(process.cwd(), workflow)} that ci.workflow names is not a file`);
  else if (code === "CI_WORKFLOW_REQUIRED") fail("CI_WORKFLOW_REQUIRED · the configuration keeps records of review rounds or of tasks (reviewRounds, taskRecords) and names no CI workflow (ci.workflow): without CI those records hold nothing; the templates give one (inv.ci-workflow-present)");
  else if (code === "MERGE_GATE_REQUIRED") fail("MERGE_GATE_REQUIRED · the configuration keeps records of review rounds or of tasks (reviewRounds, taskRecords) and turns no merge gate on (mergeGate): without it those records hold no merge; the templates give one (inv.ci-workflow-present)");
  else if (code === "CI_WORKFLOW_UNNAMED") console.log("info · no CI workflow is named (ci.workflow): the check runs only where someone runs it; the templates give one");
}
// The copy's own upstream.json is the checker's own data, read by readOwnData; a pin the configuration names
// is a file of the tree, read through the boundary (D-191).
// A pin that cannot be read or parsed, a directory among them, is no pin, as before.
const pin = (() => {
  try {
    const text = cfg.releases?.pin && existsSync(cfg.releases.pin) ? read(cfg.releases.pin) : readOwnData("upstream.json");
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
})();
if (pin?.commit) {
  const clone = gitOut("config", "--local", "ont.approachClone");
  const usedText = [...cfg.agentInstructions, cfg.decisions?.file, cfg.ontology].filter((f) => f && existsSync(f)).map(read).join("\n");
  const used = new Set(anyIds(usedText).filter(ofApproach));
  report("releases of the approach", releaseNews({ clone: clone ? resolve(cfg.base, clone) : null, pinCommit: pin.commit, used }), false);
}
if (cfg.releases) {
  const top = gitOut("rev-parse", "--show-toplevel");
  const { releases, deployments, malformed } = parseProductRecords(cfg.releases.dir);
  report("records of releases that cannot be read", malformed);
  const rel = (p) => relative(top, p).split("\\").join("/");
  // Integrity rests on the project's history: a copy of the files outside it cannot be checked.
  const held = !releases.length && !deployments.length ? [] : top ? productReleaseProblems({ top, cfgRel: rel(cfg.file), releases, deployments }) : ["the records cannot be checked outside the project's Git repository"];
  // The evidence of a record the rule holds, each with its code (rule.release-needs-evidence, D-261).
  const coded = (code) => held.filter((x) => x.includes(`${code} · `));
  report("records of releases and deployments that do not hold", held.filter((x) => !/RELEASE_(JUDGED_MISSING|RUN_DUE) · /.test(x)));
  report("RELEASE_JUDGED_MISSING · records of releases of a skipped judged suite with no fresh record of a judged run of each of its checks at their commit (rule.release-needs-evidence)", coded("RELEASE_JUDGED_MISSING"));
  report("RELEASE_RUN_DUE · records of releases with a check of run due at their commit (rule.release-needs-evidence)", coded("RELEASE_RUN_DUE"));
  if (flag("--releases") > 0) {
    for (const r of releases) console.log(`RELEASE ${r.version} · ${r.commit.slice(0, 7)} · ${r.date} · ${r.checks.map((c) => `${c.check} ${c.result}`).join(", ")}`);
    for (const [env, d] of runningNow(deployments)) console.log(`RUNNING ${env}: ${d.release}, since ${d.time}`);
  }
} else if (flag("--releases") > 0) fail("--releases needs releases in the configuration");

console.log(
  [
    `glossary ${glossary.size}`,
    ...(retired.size ? [`retired ${retired.size}`] : []),
    ...(cfg.mockup.length ? [`mockup ${used.size}`] : []),
    ...(cfg.map ? [`map ${mapped.size}`] : []),
    `implemented ${implemented.size}`,
    `named in code ${[...implemented].filter((x) => namedIn.has(x)).length}`,
    ...(cfg.checks ? [`checks ${checks.length}`] : []),
    ...(cfg.features ? [`scenarios ${featureIds.size}`] : []),
    ...cfg.testSuites.map((t) => `${t.name || "tested"} ${bySuite.get(t.name).size}`),
    ...(cfg.tickets ? [`tickets ${tickets.length}`] : []),
    ...cfg.docSets.map((d) => `${d.name || "docs"} ${bySet.get(d.name).size}`),
  ].join(" · "),
);
// The traced checks a test of systemTests runs on the code (D-101), which the report must show passed.
let dueOnCode = [];
// The names of the tests each file of systemTests registers: node:test reports them at the place of the call
// to test(), the tool's code-traces.mjs, so the report is read by those names (D-202).
const systemByFile = new Map();
const CODE_TRACES = resolve(dirname(fileURLToPath(import.meta.url)), "code-traces.mjs");
// The base of a pull request, --base REF, whose configuration says which rules of the report and of the
// baseline of survivors are in force (D-202); null without --base.
const baseOf = flag("--base") < 0 ? null : baseAt(process.argv[flag("--base") + 1]);
// The configuration at a base, as its text there, {} where it has none; refused with 2 when the base is no commit.
function baseAt(ref) {
  if (!ref || ref.startsWith("--")) fail("--base needs a commit, the base of the pull request", 2);
  const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim();
  if (!top) fail("--base needs a Git repository", 2);
  if (spawnSync("git", ["-C", top, "cat-file", "-e", `${ref}^{commit}`], { env: gitEnv() }).status !== 0) fail(`--base: no commit ${ref}`, 2);
  return { ref, raw: configAt(top, ref, relative(top, cfg.file).split("\\").join("/")) ?? {} };
}
// The oracle (D-93): with "oracle" in the configuration, every derived, rule, invariant, hook and
// action row has a formal form in its section's folded behavior block, every name of a form is
// defined, and every check has a trace or a line that says why not; --run runs the traces.
// ont: rule.form-follows-rows, inv.form-per-row, inv.form-names-defined, inv.trace-per-check, inv.traces-pass
if (cfg.oracle) {
  // The oracle's limited scope (D-299): the rows and checks it names need their forms and traces, and no other does;
  // an ID of it that is no row and no check of this ontology is an error, so that the scope names what it limits to.
  // ont: inv.form-per-row, inv.trace-per-check
  const scope = cfg.oracleScope && new Set(cfg.oracleScope);
  if (scope) report("IDs of oracleScope that are no row and no check of the ontology", [...scope].filter((x) => !rows.some((r) => r.id === x) && !checks.some((c) => c.id === x)));
  const inScope = (id) => !scope || scope.has(id);
  const formsRead = readForms(md, rows);
  const f = checkForms(formsRead, rows, scope);
  report("formal forms that break the form of their block (rule.form-follows-rows)", f.problems);
  report("rows without a formal form", f.missing);
  report("formal forms of rows outside oracleScope", f.outside);
  report("names in formal forms that are not defined", f.badNames);
  const checksMd = cfg.checks ? read(cfg.checks.file) : "";
  const tracesRead = readTraces(checksMd);
  const t = checkTraces(tracesRead, checks, checksMd, rows, scope);
  report("traces or Not traced lines of checks outside oracleScope", t.outside);
  report("traces that break the form of their block", t.problems);
  report("checks with no trace and no Not traced line", t.untraced);
  report("traces or Not traced lines that name no check of the catalogue", t.unknown);
  report("checks with both a trace and a Not traced line", t.both);
  report("checks on a Not traced line that the oracle can run (only a check of a section of views, a check of review or run or one that covers the error outcome may go untraced)", t.notAllowed);
  if (flag("--run") > 0) {
    const failed = [];
    let passed = 0;
    for (const c of checks.filter((x) => inScope(x.id))) {
      const tr = tracesRead.traces.get(c.id);
      if (!tr) {
        console.log(`RUN ${c.id} · skip · ${t.skipped.get(c.id) ?? "no trace"}`);
        continue;
      }
      const r = runTrace(rows, formsRead, tracesRead.sample, tr);
      if (r.ok) passed++;
      else failed.push(`${c.id}: ${r.error}`);
      console.log(`RUN ${c.id} · ${r.ok ? "ok" : `fail · ${r.error}`}`);
    }
    console.log(`RUN ${passed} passed · ${failed.length} failed · ${t.skipped.size} not traced`);
    report("traces that do not hold on the oracle", failed);
  }
  // The tests of systemTests, as their files register them: read by loading the files with the registry
  // open, so that a test counts only when it is one, not when its name appears in a comment.
  const reg = registry();
  reg.open = true;
  reg.tests = [];
  globalThis.__ontCheck = await import("./code-traces.mjs");
  for (const f of cfg.systemTests) {
    if (!existsSync(f)) { report("files of systemTests that do not exist", [relative(cfg.base, f)]); continue; }
    const before = reg.tests.length;
    await import(pathToFileURL(f).href);
    // Each case the file registers, by its identity, the file, the title and the kind the tool registered it as
    // (D-216): check for a trace, custom for a test with a function of the project's, compare for the
    // comparison with the oracle.
    systemByFile.set(resolve(f), reg.tests.slice(before).map((x) => ({ file: resolve(f), title: x.name, kind: x.kind })));
  }
  reg.open = false;
  // Two cases of one title in one file of systemTests (D-216): its report gives the two the same name, so neither
  // can be told for the other, and the check refuses them, named. The cases are facts of the run, never of the
  // text of the file: by the registrations of code-traces.mjs, two of one title; and, where the check runs
  // (--run), by the entries of the TAP report of the run of each file, two entries of a test of one full title,
  // the names of the suites around it and its own, at the top of the file or inside a suite at any depth, of any
  // kind, a trace, a test with a function of the project's, a plain test or a test of node:test written directly,
  // registered or not, in a constant or not (D-241). A comment that repeats a title is no entry of a run.
  // ont: rule.trace-runs-on-code, derived.report-proven
  const heldTwice = new Map(
    [...systemByFile].map(([f, cases]) => {
      const n = new Map();
      for (const x of cases) n.set(x.title, (n.get(x.title) ?? 0) + 1);
      return [f, new Set([...n].filter(([, c]) => c > 1).map(([t]) => t))];
    }),
  );
  const discoveryFailed = [];
  if (flag("--run") > 0 && systemByFile.size) {
    // Each file run for its cases alone (D-216): the tool's own tests with no body, the file's other tests as they are.
    const env = { ...process.env, ONT_CASES_ONLY: "1" };
    delete env.NODE_TEST_CONTEXT;
    // Each file runs in the directory the check runs from, as the run of the suites runs it (--run-suites) and as the
    // check loads it above, so that a path it reads relative to that directory reads alike in all three (D-216).
    // The file is given this copy of the tool as globalThis.__ontCheck, as when the check loads it above, so that its
    // run gives its cases wherever the project keeps its copy of the tool, not only beside it at the path it imports.
    const handTool = `--import=data:text/javascript,${encodeURIComponent(`globalThis.__ontCheck = await import(${JSON.stringify(new URL("./code-traces.mjs", import.meta.url).href)});`)}`;
    const ran = await Promise.all(
      [...systemByFile.keys()].map(
        (f) =>
          new Promise((done) => {
            const child = spawn(process.execPath, [handTool, "--test", "--test-reporter=tap", relative(process.cwd(), f) || f], { env });
            let out = "";
            child.stdout.on("data", (d) => (out += d));
            child.on("error", (e) => done([f, out, e.message]));
            child.on("close", (code, signal) => done([f, out, code ?? signal]));
          }),
      ),
    );
    // A run for the cases that fails is an error that names its file, never a file with no cases (the verdicts on
    // the merge of main of task enforcement-tests-evidence-rest): a code that is not 0, no TAP report, or one that
    // cannot be read.
    for (const [f, out, code] of ran) {
      const read = reportTests(out, f, process.cwd());
      if (code !== 0 || !read.report) {
        discoveryFailed.push(`${relative(cfg.base, f)}: the run ${code !== 0 ? `ended with ${code}` : "ended with 0"}${read.report ? "" : ", and it gave no TAP report that can be read"}`);
        continue;
      }
      // The run sees every case the registrations give, by its full title, so it replaces them for its file.
      heldTwice.set(f, new Set());
      const n = new Map();
      for (const c of read.tests) {
        const full = [...(c.suites ?? []), c.name].join(" > ");
        n.set(full, (n.get(full) ?? 0) + 1);
      }
      for (const [t, c] of n) if (c > 1) heldTwice.get(f).add(t);
    }
  }
  report("files of systemTests whose run for their cases failed, so that their cases are not known (rule.trace-runs-on-code)", discoveryFailed);
  report(
    "tests of systemTests registered twice under one title in their file (rule.trace-runs-on-code)",
    [...heldTwice].flatMap(([f, ts]) => [...ts].map((t) => `${relative(cfg.base, f)}: ${t}`)),
  );
  const registered = reg.tests;
  // D-103: with the oracle on and an action built, a file of systemTests registers the comparison with the
  // oracle, compareTest("[check.formal-form.code-compared] …"); what it compares is the reviewer's check.
  // ont: inv.code-compared
  report(
    "implemented actions, and no test of systemTests registers the comparison with the oracle, compareTest(\"[check.formal-form.code-compared] …\") (rule.code-compared-with-oracle)",
    [...implemented].some((x) => x.startsWith("action.") && inScope(x)) && !registered.some((t) => t.kind === "compare" && t.check === "check.formal-form.code-compared") ? ["no comparison is registered"] : [],
  );
  // D-101: every traced check whose concepts, and the actions its trace takes, are all built is run on the
  // code by a test of systemTests, checkTest("[check.id] …"), through the adapter, which runs every one of
  // those actions.
  // ont: inv.trace-run-on-code, rule.trace-runs-on-code
  const actionsOf = (tr) => [...new Set([...tr.given, ...tr.when, ...tr.then].flatMap((s) => s.text.match(/\baction\.[a-z0-9-]+/g) ?? []))];
  const traced = checks.filter((c) => tracesRead.traces.has(c.id) && fullyImplemented(c));
  const due = traced.filter((c) => actionsOf(tracesRead.traces.get(c.id)).every((a) => implemented.has(a)));
  report(
    "traced checks of implemented concepts whose trace takes an action not implemented yet",
    traced.filter((c) => !due.includes(c)).map((c) => `${c.id}: ${actionsOf(tracesRead.traces.get(c.id)).filter((a) => !implemented.has(a)).join(", ")}`),
    false,
  );
  if (due.length && !cfg.adapter) report("traced checks of implemented concepts, and no adapter to run them on the code (adapter in the configuration)", due.map((c) => c.id));
  if (cfg.adapter) {
    const adapter = await import(pathToFileURL(cfg.adapter).href);
    const runs = new Set(Object.keys(adapter.actions ?? {}));
    report("implemented actions that traces take and the adapter does not run", [...new Set(due.flatMap((c) => actionsOf(tracesRead.traces.get(c.id))))].filter((a) => !runs.has(a)).sort());
    // The tests that run traces on the code are those systemTests registers, apart from the suites, whose
    // tags say what a test implements.
    const named = new Set(registered.filter((t) => t.kind === "check").map((t) => t.check));
    dueOnCode = due.map((c) => c.id);
    report("traced checks of implemented concepts that no test runs on the code (checkTest)", due.filter((c) => !named.has(c.id)).map((c) => c.id));
  }
  // D-102: --mutate changes one line of a form at a time; a change no trace fails on survives, and a test of
  // a check that passes on a change its check's trace fails on is empty.
  // ont: derived.surviving-mutation, inv.no-empty-test, rule.test-fails-on-mutant
  if (flag("--mutate") > 0) {
    const results = mutate({ md, rows, sample: tracesRead.sample, traces: tracesRead.traces });
    const survivors = results.filter((m) => !m.killers.length);
    console.log(`MUTATE ${results.length} changes of the forms · ${results.length - survivors.length} failed by a trace · ${survivors.length} survive`);
    // The baseline of survivors (D-202): each survivor by the concept of its form and the change, read from
    // the base where it has one, else from the configuration; a survivor beyond it fails.
    // ont: concept.mutation-baseline, inv.no-new-survivor
    const mdLines = md.split("\n");
    const conceptAt = (line) => {
      for (let i = line - 1; i >= 0; i--) {
        if (/^```/.test(mdLines[i].trim())) break;
        const id = !/^\s/.test(mdLines[i]) && mdLines[i].match(/^([a-z]+\.[a-z0-9.-]*[a-z0-9])/)?.[1];
        if (id) return id;
      }
      return "(no concept)";
    };
    const keyOf = (m) => `${conceptAt(m.line)} · ${m.from} → ${m.to}`;
    const baseline = baseOf?.raw?.mutate?.survivors ?? cfg.mutate?.survivors ?? null;
    if (!baseline) report("changes of the forms that no trace fails on (a case the catalogue does not hold, or a change that alters nothing)", survivors.map((m) => `line ${m.line}: ${m.from} → ${m.to}`), false);
    else {
      const kept = new Set(baseline);
      const keys = new Set(survivors.map(keyOf));
      report(`changes of the forms that no trace fails on, in the baseline of survivors ${baseOf?.raw?.mutate?.survivors ? `of the base ${baseOf.ref}` : "of the configuration"}`, survivors.filter((m) => kept.has(keyOf(m))).map((m) => `line ${m.line}: ${keyOf(m)}`), false);
      report("MUTANT_SURVIVED · changes of the forms that no trace fails on, beyond the baseline of survivors (inv.no-new-survivor; a case the catalogue does not hold, or a change that alters nothing, which goes into mutate.survivors only with its reason)", survivors.filter((m) => !kept.has(keyOf(m))).map((m) => `line ${m.line}: ${keyOf(m)}`));
      report("changes of the baseline of survivors that a trace now fails on, or that the forms no longer give (take them out of mutate.survivors)", baseline.filter((k) => !keys.has(k)), false);
    }
    const empty = emptyTests({ results, tests: registered.filter((t) => t.kind === "check" || t.kind === "custom"), rows, sample: tracesRead.sample });
    report("tests of checks that pass on a change of the forms their check's trace fails on (empty tests)", empty.map((e) => `${e.name}: ${e.missed.slice(0, 3).join("; ")}${e.missed.length > 3 ? ` and ${e.missed.length - 3} more` : ""}`));
  }
} else {
  if (flag("--run") > 0) fail('--run needs "oracle": true in the configuration');
  if (flag("--mutate") > 0) fail('--mutate needs "oracle": true in the configuration');
}

// The obligations of the configuration, and of the configuration at the base, kept (derived.config-obligations,
// inv.required-classes-kept, D-202, D-203): one function gives the set of what a configuration obliges from the
// configuration whole; given --base, an obligation of the base missing from this one's set, however the edit
// took it away, an element, its section, the last suite or the whole key, is an error. A class a covered suite
// covered is SUITE_MISSING of the report (inv.report-classes-kept), from the same sets.
// ont: derived.config-obligations, inv.required-classes-kept
// Both sets of the configuration as loadConfig gives it, with its defaults and its single-suite key tests
// (D-203): the base's from its text at the base, loaded at the place of this one.
const obligationsNow = configObligations(cfg);
const obligationsAtBase = (() => {
  if (!baseOf || !Object.keys(baseOf.raw).length) return new Map();
  try {
    return configObligations(loadConfig(cfg.file, JSON.stringify(baseOf.raw)));
  } catch (e) {
    fail(`--base: the configuration at the base ${baseOf.ref} cannot be loaded: ${e.message}`, 2);
  }
})();
// The narrowings of the configuration (derived.config-narrowing, rule.narrowing-by-entry, D-262): where the
// configuration at the base sets narrowing, each narrowing from the base is CONFIG_NARROWED unless an entry
// added since the base to the log the base's configuration names, read by its patterns, is accepted, has a
// source and names it on its line Narrows:. An obligation lost stays the error of inv.required-classes-kept below,
// whatever entry names it: no entry waives one.
// ont: derived.config-narrowing, rule.narrowing-by-entry, field.decision.narrows
const narrowed = (() => {
  if (!baseOf || baseOf.raw.narrowing !== true) return null;
  const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout.trim();
  const cfgRel = relative(top, cfg.file).split("\\").join("/");
  let baseCfg;
  try {
    baseCfg = loadConfig(cfg.file, JSON.stringify(baseOf.raw));
  } catch (e) {
    fail(`--base: the configuration at the base ${baseOf.ref} cannot be loaded: ${e.message}`, 2);
  }
  const list = configNarrowings({ baseCfg, nowCfg: cfg, baseRaw: baseOf.raw, nowRaw: JSON.parse(read(cfg.file)) });
  // The entries of the log the base's configuration names, at the base and now, by the base's patterns.
  const allowed = new Set();
  const d = baseCfg.decisions;
  if (d?.file) {
    const rel = relative(top, d.file).split("\\").join("/");
    const then = spawnSync("git", ["-C", top, "show", `${baseOf.ref}:${rel}`], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 });
    const entriesOf = (text) => {
      const re = new RegExp(d.entry.source, "gm");
      const heads = [...text.matchAll(re)];
      return new Map(heads.map((m, i) => [m[1] ?? m[0], text.slice(m.index, heads[i + 1]?.index ?? text.length)]));
    };
    const accepted = (b) => new RegExp(d.accepted.source, "im").test(b);
    const before = then.status === 0 ? entriesOf(then.stdout) : new Map();
    const now = existsSync(d.file) ? entriesOf(read(d.file)) : new Map();
    for (const [id, body] of now) {
      if (!accepted(body) || (before.has(id) && accepted(before.get(id)))) continue;
      if (!new RegExp(d.sourceLine.source, "im").test(body)) continue;
      for (const n of narrowsOf(body)) if (n.config === cfgRel) allowed.add(n.key);
    }
  }
  return { cfgRel, list, allowed, refused: list.filter((n) => !allowed.has(n.key)) };
})();
if (narrowed) report(`CONFIG_NARROWED · narrowings of the configuration ${narrowed.cfgRel} from the base ${baseOf.ref} that no accepted entry with a source, added since the base, names on its line Narrows: as \`${narrowed.cfgRel}#<narrowing>\` (rule.narrowing-by-entry)`, narrowed.refused.map((n) => `${narrowed.cfgRel}#${n.key}: ${n.text}`));
const obligationsLost = [...obligationsAtBase].filter(([k]) => !obligationsNow.has(k)).map(([, o]) => o);
if (baseOf) report(`obligations the configuration at the base ${baseOf.ref} gives, and this one no longer does, however the edit took them away (inv.required-classes-kept)`, obligationsLost.filter((o) => o.kind !== "cover").map((o) => o.text));
// Judged checks named apart (inv.judged-named-apart, D-202): where the configuration sets testReport, a judged
// check is named only by a suite the report leaves out by name, the judged suite that runs apart.
// ont: inv.judged-named-apart
if (cfg.testReport && cfg.checks) {
  const left = new Set(cfg.testReport.exclude ?? []);
  report(
    "judged checks named by a suite the report covers, not by the judged suite it leaves out (inv.judged-named-apart)",
    cfg.testSuites.filter((t) => !left.has(t.name)).flatMap((t) => t.checks.filter((x) => checkById.get(x)?.proof === "judged").map((x) => `${x} (${t.name || "unnamed"} suite)`)),
  );
}

// The reports of a run of the tests (D-202): with --report DIR, the TAP report of the run of each file of
// each suite the report covers alone, DIR/<suite>/<path of the file in its suite>.tap, and of each file of
// systemTests, DIR/systemTests/<path>.tap, as --run-suites writes them. A test is of the file and the suite
// whose report holds it, never placed by its title, and proves only by its own state: a test that passed,
// with the tags of its name and of the tests around it when they passed too. In force where the
// configuration at the base, --base, or else this one, sets testReport; before that, what it would refuse is
// information, without the codes.
// ont: ent.test-report, field.test-report.exclude, edge.test-report.suites, derived.report-proven, inv.report-proves, inv.report-file-ran, inv.report-classes-kept, inv.report-given
if (flag("--report") > 0) {
  const given = process.argv[flag("--report") + 1];
  const dir = given && !given.startsWith("--") ? resolve(process.cwd(), given) : "";
  const inForce = baseOf ? Boolean(baseOf.raw.testReport) : Boolean(cfg.testReport);
  // The suites left out, given the base only those it leaves out too (leftOut, D-232): a suite the base does not leave
  // out is covered, its files read here as --run-suites with that base writes them, and the checks it names proven
  // only by its own reports.
  const left = leftOut(cfg, baseOf?.raw);
  const covered = cfg.testSuites.filter((t) => !left.has(t.name));
  const gate = (code, label, items) => (inForce ? report(`${code} · ${label}`, items) : report(`not yet in force, the configuration at the base sets no testReport: ${label}`, items, false));
  // The checks run apart (field.test-report.exclude, D-231): those a suite the report leaves out names, by the configuration
  // alone, and given the base only those its configuration runs apart too, so that no pull request takes a check out
  // of the report by its own configuration. The report does not prove them; a test with their tag must be somewhere.
  const apartOf = (o) => new Set([...o.values()].filter((x) => x.kind === "judged").map((x) => x.check));
  const apart = baseOf && Object.keys(baseOf.raw).length ? new Set([...apartOf(obligationsNow)].filter((x) => apartOf(obligationsAtBase).has(x))) : apartOf(obligationsNow);
  const autoAll = obligationsNow.has("auto") || obligationsAtBase.has("auto") ? checks.filter((c) => c.proof === "auto" && fullyImplemented(c)).map((c) => c.id) : [];
  const autoNeed = autoAll.filter((x) => !apart.has(x));
  const apartNeed = autoAll.filter((x) => apart.has(x));
  const apartBy = (x) => cfg.testSuites.filter((t) => left.has(t.name) && t.checks.includes(x)).map((t) => t.name || "unnamed").join(" and ");
  const classNeed = covered.map((t) => ({ t, ids: t.cover.length ? [...implemented].filter((x) => coverOf(t).test(x)).sort() : [], checks: t.checks.filter((x) => checkById.has(x) && fullyImplemented(checkById.get(x))) }));
  const filesOf = new Map(covered.map((t) => [t.name, new Set(listFiles(t.dir, t.match).map((x) => resolve(x)))]));
  const allCovered = new Set(covered.flatMap((t) => [...filesOf.get(t.name)]));
  const systemFiles = new Set(cfg.systemTests.map((x) => resolve(x)));
  const SYSTEM = "systemTests";
  const slash = (x) => x.split("\\").join("/");
  const isDir = Boolean(dir) && existsSync(dir) && statSync(dir).isDirectory();
  const shown = (f) => relative(process.cwd(), f) || ".";
  const suiteDir = (t) => join(dir, t.name || "unnamed");
  const tapOf = (t, f) => join(suiteDir(t), `${slash(relative(t.dir, f))}.tap`);
  const systemTap = (f) => join(dir, SYSTEM, `${slash(relative(cfg.base, f))}.tap`);
  const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim() || "";
  // The tests that the records of fixes of the pull request name (field.fixes-record.tests, D-202): those of
  // the records the base, or else main, does not hold, each by its file and the part of its name the record
  // gives, as round.mjs fixes writes it. The records are this configuration's, or else those of the
  // configuration at the top of the repository, which names this one under external: each configuration
  // proves the tests of its own files, and the one that holds the records names a test of a file of no
  // configuration's suites.
  const recordsCfg = (() => {
    if (cfg.taskRecords) return cfg;
    const rootFile = top && join(top, "ont.config.json");
    if (!rootFile || resolve(rootFile) === resolve(cfg.file) || !existsSync(rootFile)) return null;
    try {
      const root = loadConfig(rootFile);
      return root.taskRecords ? root : null;
    } catch {
      return null;
    }
  })();
  const fixTests = (() => {
    if (!recordsCfg || !top) return [];
    const main = mainRef(recordsCfg, top);
    const ref = baseOf?.ref ?? (main && spawnSync("git", ["-C", top, "merge-base", "HEAD", main], { env: gitEnv() }).status === 0 ? main : null);
    const recDir = slash(relative(top, recordsCfg.taskRecords.dir));
    return (existsSync(recordsCfg.taskRecords.dir) ? parseTaskRecords(recordsCfg.taskRecords.dir, { latinOnly: recordsCfg.records.latinOnly }).fixes ?? [] : [])
      .filter((f) => !ref || spawnSync("git", ["-C", top, "cat-file", "-e", `${ref}:${recDir}/${f.file}`], { env: gitEnv() }).status !== 0)
      .flatMap((f) => f.tests.map((t) => ({ ...t, path: resolve(top, t.file), record: f.file })));
  })();
  // The files the reports of the other configurations cover, those this one names under external.
  const elsewhere = new Set(
    cfg === recordsCfg
      ? (cfg.external ?? []).flatMap((e) => {
          const f = join(dirname(e.ontology), "ont.config.json");
          if (!existsSync(f) || resolve(f) === resolve(cfg.file)) return [];
          try {
            const o = loadConfig(f);
            const out = new Set(o.testReport?.exclude ?? []);
            return [...o.testSuites.filter((t) => !out.has(t.name)).flatMap((t) => listFiles(t.dir, t.match).map((x) => resolve(x))), ...o.systemTests.map((x) => resolve(x))];
          } catch {
            return [];
          }
        })
      : [],
  );
  const ownFix = fixTests.filter((t) => allCovered.has(t.path) || systemFiles.has(t.path) || (cfg === recordsCfg && !elsewhere.has(t.path)));
  const need = autoNeed.length || apartNeed.length || dueOnCode.length || classNeed.some((x) => x.ids.length || x.checks.length) || ownFix.length;
  if (!need) console.log("REPORT nothing implemented needs a test: no report is needed");
  else if (!isDir) gate("REPORT_MISSING", "no report of the run of the tests, though implemented concepts need a test (inv.report-given)", [!dir ? "no directory of reports is given: --report names none (set it, such as ONT_REPORT in the workflow)" : !existsSync(dir) ? `${shown(dir)} is not there` : `${shown(dir)} is no directory of reports, one directory for each suite`]);
  else {
    // The reports given (inv.report-given, D-202), read first: the directory of each covered suite's run,
    // whether or not the suite has a file yet, the TAP report of each file of the suite in it, and those of
    // systemTests where a trace is due, each file decided by reportGiven: no file, or a file that is no TAP
    // report of node --test, is missing. While one is missing, no proof of a test is read.
    const absent = [];
    for (const t of covered) {
      if (!existsSync(suiteDir(t))) absent.push(`${shown(suiteDir(t))} is not there: the reports of the run of the ${t.name || "unnamed"} suite`);
      else
        for (const f of filesOf.get(t.name)) {
          const g = reportGiven(tapOf(t, f));
          if (!g.given) absent.push(`${shown(tapOf(t, f))} ${g.why}: the report of the run of ${relative(cfg.base, f)} in the ${t.name || "unnamed"} suite`);
        }
    }
    if (dueOnCode.length) {
      if (!existsSync(join(dir, SYSTEM))) absent.push(`${shown(join(dir, SYSTEM))} is not there: the reports of the run of the files of systemTests`);
      else
        for (const f of systemFiles) {
          const g = reportGiven(systemTap(f));
          if (!g.given) absent.push(`${shown(systemTap(f))} ${g.why}: the report of the run of ${relative(cfg.base, f)} of systemTests`);
        }
    }
    gate("REPORT_MISSING", "reports of the runs of the suites that are not given, though implemented concepts need a test (inv.report-given)", absent);
    if (absent.length) {
      console.log("REPORT the proof of the tests is not read while a report is missing");
    } else {
    // The tests of the report of one file of one suite: only a report reportGiven takes as given, a TAP report
    // of node --test, which REPORT_MISSING read first (D-202); one with no test but the file itself is empty.
    const empty = [];
    // The tests of one file's report, by the one reader of lib.mjs (D-202), which drops the case of the file
    // itself; the result goes whole to fixTestState.
    const testsOfFile = (tap, f, label) => {
      const g = reportGiven(tap);
      if (!g.given) return { report: false, tests: [], passing: [] };
      const given = reportTests(g.text, f, process.cwd(), { registered: systemByFile.get(resolve(f)), classes: [...classes, "check"] });
      if (!given.tests.length) empty.push(`${relative(cfg.base, f)} (${label})`);
      return given;
    };
    // The reports by suite and file (D-202): a second suite running the same file has reports of its own.
    const bySuite = new Map(covered.map((t) => [t.name, new Map([...filesOf.get(t.name)].map((f) => [f, testsOfFile(tapOf(t, f), f, `${t.name || "unnamed"} suite`)]))]));
    const systemByTap = new Map();
    if (existsSync(join(dir, SYSTEM))) for (const f of systemFiles) systemByTap.set(f, testsOfFile(systemTap(f), f, SYSTEM));
    const all = [...[...bySuite.values()].flatMap((m) => [...m.values()]), ...systemByTap.values()].flatMap((g) => g.tests);
    console.log(`REPORT ${all.length} tests · ${all.filter((c) => c.state === "pass").length} passed · ${all.filter((c) => c.state === "fail").length} failed · ${all.filter((c) => c.state === "skip" || c.state === "todo").length} skipped or todo`);
    // A test proves by its own state only: passed, with the tags of its name, and of the tests around it
    // when they passed too; a test whose parent failed takes none of the parent's.
    const CLASSES = [...classes, "check"];
    const tagsOf = (c) => c.tags;
    const tagsInSuite = (t) => [...bySuite.get(t.name).values()].flatMap((g) => g.passing.flatMap(tagsOf));
    // An automatic check is proven in the reports of any suite the report covers (item 2); a class, and a check
    // a suite names, only in that suite's own reports (D-202), so that a second suite running the same file
    // proves nothing for the first.
    const passedAll = new Set(covered.flatMap(tagsInSuite));
    const unproven = autoNeed.filter((x) => !passedAll.has(x)).map((x) => `${x}: no test with its tag ran and passed`);
    unproven.push(...apartNeed.filter((x) => !passedAll.has(x) && !checksTested.has(x)).map((x) => `${x}: run apart by the ${apartBy(x)} suite, and no test of any suite has its tag`));
    for (const { t, ids, checks: named } of classNeed) {
      const tags = tagsInSuite(t);
      // A suite that proves by checks (field.test-suite.proof-by-checks, D-202): its classes only by a passing
      // test tagged with a check of the concept, never by the concept's own tag.
      const proven = new Set([...(t.proofByChecks ? [] : tags.filter((x) => !x.startsWith("check."))), ...tags.filter((x) => x.startsWith("check.")).flatMap((x) => checkById.get(x)?.concepts ?? [])]);
      unproven.push(...ids.filter((x) => !proven.has(x)).map((x) => (t.proofByChecks ? `${x}: no test of the ${t.name || "unnamed"} suite tagged with a check of it ran and passed; the suite proves by checks, never by the concept's own tag` : `${x}: no test of the ${t.name || "unnamed"} suite that names it, or a check of it, ran and passed`)));
      unproven.push(...named.filter((x) => !tags.includes(x)).map((x) => `${x}: named by the ${t.name || "unnamed"} suite, and no test of it with its tag ran and passed`));
    }
    // A trace on the code runs by a test that a file of systemTests registers through the tool as that trace,
    // of kind check (D-216): read by the names and the kinds that file registers, in the report of its own run;
    // a test of kind custom with the same tag, the project's own function, never stands for the trace.
    const ranOnCode = new Set([...systemByTap.values()].flatMap((g) => g.passing.filter((c) => c.registered?.kind === "check").map((c) => c.name.match(/^\[(check\.[a-z0-9.-]+)\]/)?.[1])).filter(Boolean));
    unproven.push(...dueOnCode.filter((x) => !ranOnCode.has(x)).map((x) => `${x}: no test of systemTests that runs its trace on the code ran and passed`));
    // The test of a fix, by the record's own rule (D-202): in the report of its own file, in each
    // covered suite whose files hold it, or of systemTests, a test that passed, whose name, or the name of a
    // passed test around it, holds the part of a name the record gives, its file holding that part.
    for (const t of ownFix) {
      const reports = [...covered.filter((x) => filesOf.get(x.name).has(t.path)).map((x) => bySuite.get(x.name).get(t.path)), ...(systemByTap.has(t.path) ? [systemByTap.get(t.path)] : [])];
      if (!allCovered.has(t.path) && !systemFiles.has(t.path)) unproven.push(`${t.file} · ${t.test}: the test of a fix of ${t.record}, in a file of no suite a report of any configuration covers, nor of systemTests`);
      else if (!existsSync(t.path) || !read(t.path).includes(t.test)) unproven.push(`${t.file} · ${t.test}: the test of a fix of ${t.record}, whose file does not hold that name`);
      else if (!reports.length || reports.some((g) => fixTestState(g, t.test) !== "pass")) unproven.push(`${t.file} · ${t.test}: the test of a fix of ${t.record}, which did not run and pass in the report of its file`);
    }
    gate("TEST_UNPROVEN", "what a test must prove and no test of the report ran and passed: a tag in a file, a skipped test, a todo, a failed one, or one of a run of no covered suite proves nothing; a passing child is proven by its own tags, and a parent that failed passes none of its tags down (inv.report-proves)", unproven);
    gate("SUITE_EMPTY", "files of a suite the report covers with no test in the report of their run (inv.report-file-ran)", empty);
    }
  }
  if (baseOf) gate("SUITE_MISSING", `classes a covered suite of the configuration at the base ${baseOf.ref} covers, and no suite the report covers covers now (inv.report-classes-kept)`, obligationsLost.filter((o) => o.kind === "cover").map((o) => `${o.item}, covered at the base by the ${o.suite} suite`));

}

// --goal <goal> (D-298): the end of a goal read from the tree of the commit the check runs on, HEAD, never the
// working copy or a later main: its records of rounds and of tasks, and its configuration, which gives the goal's
// tasks and, under goalEnd, whether they are read by their records and the probes of gates it expects. Each lack is
// a line, and the run fails while one is there: the commit off the first-parent line of origin/main; a task not done
// by its records, where they are read; an expected probe no record of a gate proof of its own meets; two expected
// probes of one gate no field tells apart; a record that cannot be read.
// A task whose gate the goal holds by the tests of its attack and its usual path alone, under gatesByTests, expects no
// probe and is named as information; one the goal does not list is a lack (the owner's answer 1400 b).
// ont: action.check-goal, derived.goal-done, field.goal-end.task-records, field.goal-end.proofs, field.goal-end.gates-by-tests, edge.goal-end.gate-proofs, field.gate-proof.codes
if (flag("--goal") > 0) {
  const goal = process.argv[flag("--goal") + 1];
  if (!goal || goal.startsWith("--")) fail("--goal needs the name of a goal of the configuration", 2);
  if (!cfg.reviewRounds || !cfg.taskRecords) fail("--goal needs reviewRounds and taskRecords in the configuration: the records it reads", 2);
  const top = spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim();
  if (!top) fail("--goal needs a Git repository", 2);
  const g = (...a) => spawnSync("git", ["-C", top, ...a], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 });
  const head = g("rev-parse", "HEAD").stdout.trim();
  const short = (c) => String(c ?? "").slice(0, 12);
  const lacks = [];
  // Main is origin's alone: a local branch main may be behind or ahead of it.
  const ref = mainRef(cfg, top);
  const main = ref?.startsWith("origin/") ? ref : null;
  if (!main) lacks.push(`no origin/main to compare with: --goal reads main as origin has it, never a local main${ref ? ` (${ref} is local)` : ""}`);
  else if (!g("rev-list", "--first-parent", main).stdout.split("\n").includes(head)) lacks.push(`the commit ${short(head)} is not on the first-parent line of ${main}: --goal runs on a commit of main`);
  // The configuration of the commit: the goal's tasks, whether they are read by their records, the probes expected.
  const cfgPath = relative(top, cfg.file).split("\\").join("/");
  const rawAt = configAt(top, head, cfgPath);
  if (!rawAt) lacks.push(`the configuration ${cfgPath} cannot be read in the tree of ${short(head)}`);
  const tasksAt = rawAt?.goals?.[goal];
  if (rawAt && !Array.isArray(tasksAt)) lacks.push(`the configuration in the tree of ${short(head)} lists no goal ${goal} under goals`);
  let end = { taskRecords: true, gatesByTests: [], proofs: {} };
  try {
    end = rawAt ? (loadConfig(cfg.file, JSON.stringify({ ...rawAt, goalEnd: { [goal]: rawAt.goalEnd?.[goal] ?? {} } })).goalEnd[goal] ?? end) : end;
  } catch (e) {
    lacks.push(`the configuration in the tree of ${short(head)}: ${e.message}`);
  }
  const tasks = Array.isArray(tasksAt) ? tasksAt : [];
  // The configuration at a commit, read once: a pass counts only on a base where its gate is already in force.
  const atCommit = new Map();
  const rawOf = (c) => (atCommit.has(c) ? atCommit.get(c) : (atCommit.set(c, c ? configAt(top, c, cfgPath) : null), atCommit.get(c)));
  const tmp = mkdtempSync(join(tmpdir(), "ont-goal-"));
  try {
    const rel = (d) => relative(top, d).split("\\").join("/");
    for (const path of [rel(cfg.reviewRounds.dir), rel(cfg.taskRecords.dir), LIMITATIONS_FILE, LATER_DIR.replace(/\/$/, "")])
      for (const f of g("ls-tree", "-r", "-z", "--name-only", head, "--", path).stdout.split("\0").filter(Boolean)) {
        mkdirSync(dirname(join(tmp, f)), { recursive: true });
        writeFileSync(join(tmp, f), g("show", `${head}:${f}`).stdout);
      }
    const at = (d) => (existsSync(join(tmp, rel(d))) ? join(tmp, rel(d)) : join(tmp, "absent"));
    const inputs = readTaskInputs(cfg, { roundsDir: at(cfg.reviewRounds.dir), tasksDir: at(cfg.taskRecords.dir), root: tmp, top });
    const { rounds, records } = inputs;
    for (const m of [...inputs.malformed, ...(records.malformed ?? [])]) lacks.push(`a record of the tree of ${short(head)} cannot be read: ${m}`);
    // The tasks, by their records where the goal reads them so (field.goal-end.task-records).
    if (!end.taskRecords && tasks.length) console.log(`info · the tasks of the goal ${goal} are not read by their records (goalEnd.${goal}.taskRecords is false): ${tasks.join(", ")}`);
    for (const task of end.taskRecords ? tasks : []) {
      const next = taskNext({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task, gatesFrom: cfg.reviewRounds.gatesFrom, head, tickets: records.tickets, acceptTasks: records.acceptTasks });
      const view = taskView({ rounds, done: records.done, approvals: records.approvals, task });
      const approved = approvedHash(rounds, task, null, records.approvals);
      const last = view.results.at(-1);
      const done = view.done.at(-1);
      const merged = Boolean(main && done) && g("merge-base", "--is-ancestor", done.commit, main).status === 0;
      const lack = goalTaskLack({ task, next, approved, last, done, merged, main });
      if (lack) lacks.push(lack);
    }
    // The probes of gates the goal expects (field.goal-end.proofs, derived.goal-done), each met by one record of its own.
    const isAncestor = (a, b) => Boolean(a && b) && g("merge-base", "--is-ancestor", a, b).status === 0;
    if (end.gatesByTests.length) console.log(`info · the gates of these tasks of the goal ${goal} are held by the tests of their attack and their usual path, with no records of gate proofs expected (goalEnd.${goal}.gatesByTests): ${end.gatesByTests.join(", ")}`);
    for (const task of end.gatesByTests) if (!tasks.includes(task)) lacks.push(`${task}: a gate held by its tests of a task the goal ${goal} does not list`);
    for (const [task, ps] of Object.entries(end.proofs)) {
      if (!tasks.includes(task)) lacks.push(`${task}: probes expected of a task the goal ${goal} does not list`);
      lacks.push(...goalProofLacks({ task, expected: ps, proofs: records.gateProofs ?? [], done: records.done ?? [], rawAt: rawOf, isAncestor, head }));
    }
    console.log(`GOAL ${goal} · ${tasks.length} tasks${end.taskRecords ? " read by their records" : ", not read by their records"} · ${Object.values(end.proofs).reduce((n, ps) => n + ps.length, 0)} probes expected of ${Object.keys(end.proofs).length} gates`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  report(`the goal ${goal} is not done at ${short(head)}: what it lacks (derived.goal-done)`, lacks);
  if (!lacks.length) console.log(`GOAL ${goal}: done at ${head}`);
}

// --gates (D-250): what the records of stages and gates hold. With a list of the audit's keys, its keys; without
// one, the obligations of the ontology; with neither a list nor a heading, one line. Where the configuration at the
// base, --base, or else this one, sets gatesRequired, what it names is a refusal with the code AUDIT_KEY_OPEN and
// exit 1 (rule.gates-required, D-298); before that, information with no code and exit 0, so that the pull request
// that brings the key passes on its base.
// ont: action.check-gates, rule.gates-required
if (flag("--gates") > 0) {
  const required = baseOf ? baseOf.raw.gatesRequired === true : cfg.gatesRequired === true;
  const say = (label, items) => (required ? report(`AUDIT_KEY_OPEN · ${label}`, items) : report(label, items, false));
  if (!cfg.headings.gates && !cfg.auditKeys) {
    console.log("info · no obligations listed: the configuration names neither a list of the audit's keys (auditKeys) nor a heading of stages and gates (headings.gates)");
  } else if (gateRecords.read) {
    const at = (r) => `${relative(cfg.base, cfg.ontology)}:${r.line}`;
    const of = groupBy(gateRecords.rows, (r) => r.key);
    const obligations = Object.keys(ONT).filter((x) => OBLIGATION_CLASSES.includes(x.split(".")[0]));
    const listed = gateRecords.keys;
    const keys = listed ? [...listed.keys()] : obligations;
    const what = listed ? "keys of the audit" : "obligations of the ontology";
    const none = keys.filter((k) => !of.has(k));
    const twice = keys.filter((k) => (of.get(k)?.length ?? 0) > 1);
    say(`${what} with no record`, none);
    say(`${what} with two records or more`, twice.map((k) => `${k}: ${of.get(k).map(at).join(", ")}`));
    const known = new Set([...keys, ...obligations]);
    say(listed ? "records of a key neither in the list of the audit's keys nor an obligation of the ontology" : "records of a key that is no obligation of the ontology", [...of].filter(([k]) => !known.has(k)).map(([k, rs]) => `${k}: ${rs.map(at).join(", ")}`));
    const waits = groupBy([...of].filter(([k]) => keys.includes(k)).flatMap(([k, rs]) => rs.filter((r) => r.hold.form === "waits").slice(0, 1).map((r) => [k, r.hold.task])), ([, t]) => t);
    say("records that wait for the gate of their task", [...waits].map(([t, ks]) => `${t} (${ks.length}): ${ks.map(([k]) => k).join(", ")}`));
    const waiting = [...waits.values()].reduce((n, ks) => n + ks.length, 0);
    console.log(`GATES · ${keys.length} ${listed ? "keys" : "obligations"} · ${none.length} with no record · ${twice.length} with two records or more · ${waiting} waiting${waiting ? `: ${[...waits].map(([t, ks]) => `${t} ${ks.length}`).join(", ")}` : ""}`);
    if (!required) console.log(`info · --gates is information: ${baseOf ? `the configuration at the base ${baseOf.ref}` : "the configuration"} does not set gatesRequired (rule.gates-required)`);
  }
}

if (errors.length) {
  console.log(`DRIFT: ${errors.length}`);
  process.exit(1);
}
console.log("ONT_OK");
if (gapTicket && sliceOpen) process.exit(1);
