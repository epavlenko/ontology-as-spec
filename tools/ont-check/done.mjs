#!/usr/bin/env node
// The executor's record of done (D-152): runs the commands of done of the task's statement on the
// commit, in a temporary worktree, and writes the record only under an approval in force for the
// statement's version and when every command passed.
//   node tools/ont-check/done.mjs <task> --statement FILE [--config ont.config.json] [--commit REF] [--evidence FILE]
// The commands are the statement's lines "Done-when:", run from the directory of the configuration.
// --evidence FILE: what the statement asks the record to name besides the commands, such as each row of
// the catalogue the task changed; each line of the file that is not blank goes under a line "Evidence:"
// after the checks, and where the configuration sets records.latinOnly the file holds only English text
// and paths of the repository, or nothing is written (field.task-result.evidence, D-166).
// After the narrow round that follows a confirmed condition, the record of done ends the range of fixes
// (rule.fixes-held-by-tests, D-164): its commit is the end fixesRange gives, and it comes after the
// commit the narrow round reviewed.
// Before any command runs, the gate of rule.commit-finished-work (D-280): no record while the working tree
// holds a change that is no record of the process, or, for a statement that names its own paths, while a
// commit of the task, a merge by what its resolution changed, changes a path outside its lines Paths: and
// Gate-paths:, or, where main's configuration sets taskRecords.pathsFrom, while a statement first approved
// after the commit that brought the key in names no line Paths:; the code DONE_NOT_COMMITTED names it, on a
// line of diagnostics, ERROR · DONE_NOT_COMMITTED · …, which the writer of gate proofs reads. An entry of the project's log in force that overrides the rule lifts both.
// ont: rule.commit-finished-work, field.task-statement.paths, field.task-statement.paths-from, rule.departure-by-entry
// ont: rule.records-by-tool, field.process-record.seal, action.record-done, ent.task-result, field.task-result.evidence, inv.acceptance-after-done, rule.work-under-approval, rule.fixes-held-by-tests
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { fixTestState, loadConfig, overridesInForce, reportTests } from "./lib.mjs";
import { isGatePath, isRecordPath, mainRef, recordDirs, workCommit } from "./merge-gate.mjs";
import { outsideRecord } from "./manual-runs.mjs";
import { TASK_NAME, evidenceNamed, filesAtCommit } from "./review-rounds.mjs";
import { sealed, timeAfter } from "./seal.mjs";
import { keyStart } from "./releases.mjs";
import { sourcesWrong } from "./sources.mjs";
import { REPORTING_CODES, approvalEvents, approvedHash, fixesRange, gitEnv, readStatement, readTaskInputs, reportingFrom, runAtCommit, spendOf, taskNext } from "./tasks.mjs";

// The code of the gate of rule.commit-finished-work (D-280).
const NOT_COMMITTED = "DONE_NOT_COMMITTED";
const argv = process.argv.slice(2);
const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
// A refusal of a gate gives its code first, "ERROR · <code> · …", the line the writer of gate proofs reads (D-202, D-291).
const refuse = (why, code = null) => {
  console.log(`ERROR · ${code ? `${code} · ` : ""}no record of done written: ${why}`);
  process.exit(1);
};
// The refusal of the gate of rule.commit-finished-work, on a line of diagnostics, ERROR · <code> · …, which
// the writer of gate proofs reads its code by (D-280).
const refuseGate = (why) => refuse(why, NOT_COMMITTED);
const task = argv[0];
if (!task || task.startsWith("--")) refuse("give the task first: done.mjs <task> --statement FILE");
// The task names the record's file, so it is only what TASK_NAME allows (D-115): never a path.
if (!TASK_NAME.test(task)) refuse(`the task ${JSON.stringify(task)} is not lower-case letters, digits and hyphens`);
const cfg = loadConfig(value("--config") ?? "ont.config.json");
if (!cfg.reviewRounds || !cfg.taskRecords) refuse("the configuration names no reviewRounds or no taskRecords");
const file = value("--statement");
if (!file) refuse("give the statement with --statement FILE");
const statement = readStatement(file);
// The records of rounds are read as the check reads them; one that cannot be read blocks every task, so
// that an approval it would have withdrawn is never taken for one in force (D-152).
// Every record is read as the check reads it, by readTaskInputs, the commits records name resolved too.
const inputs = readTaskInputs(cfg);
const { rounds, malformed, records } = inputs;
// The line Requirement-sources: refused by the forms of the register, as a wrong line Goal: is (D-309).
if (cfg.sources) statement.wrong.push(...sourcesWrong(cfg, statement, { rounds }));
// The owner's approvals count as the check counts them (D-121).
const { approvals } = records;
// The spend first, from the session logs where the configuration counts it so (D-169): without the inputs
// no record of done is written; spend refuses nothing (rule.spend-reported, D-209). A project without
// spend.fromLogs writes done as before.
const spendNow = spendOf({ cfg, task, statement, inputs });
if (spendNow?.errors?.length) refuse(spendNow.errors.join("; "));
if (spendNow?.missing?.length) refuse(`the spend cannot be counted: the environment does not give ${spendNow.missing.join("; ")}`);
// The task's one next action, as --task gives it (derived.task-next, D-152), asked for new work, before
// any refusal of done.mjs's own, so that it refuses with the action --task and --rounds give: an
// unreadable record, a statement with no command of done, an open gate, the question of the outcomes after
// the ceiling of rounds (D-210), a statement under review or changed. Done is recorded
// only when it is a step of the work on the result; a task done already does not stand for new work.
const next = taskNext({ rounds, spend: records.spend, done: records.done, approvals, task, statement, malformed, needFile: true, gatesFrom: cfg.reviewRounds.gatesFrom, forWork: true, tickets: records.tickets, acceptTasks: records.acceptTasks, reporting: reportingFrom(records) });
// Done is recorded only on an action of kind work, never by the name of a branch (D-152).
if (next.kind === "correct" && malformed.length) refuse(`${next.say}: ${malformed.join("; ")}`);
if (next.kind !== "work") refuse(`the task's next action is not work on the result: ${next.say}`, next.code);
// Safety nets after the action, which refuses both first: a statement with no command of done, and a line
// of it the tool cannot read.
if (!statement.doneWhen.length) refuse("the statement has no line Done-when: with a command of done");
if (statement.wrong?.length) refuse(`the statement's ${statement.wrong.join("; ")}`);
// A safety net after the action: done is recorded only under an approval in force for the file's version.
const approved = approvedHash(rounds, task, null, approvals);
if (approved !== statement.hash)
  refuse(
    approved
      ? `the approval in force is for version ${approved.slice(0, 12)}, the file is ${statement.hash.slice(0, 12)}`
      : "no approval is in force for the statement: its last round of review approves no version, by the rule its kind of statement and the round follow, and no record of corrections or approval of the owner follows it (derived.approval, D-219)",
  );
// The evidence, read and held to the rule of language before any command runs (D-166).
const evidenceFile = value("--evidence");
let evidence = [];
if (argv.includes("--evidence")) {
  if (!evidenceFile || evidenceFile.startsWith("--")) refuse("give the evidence with --evidence FILE");
  let text;
  try {
    text = readFileSync(evidenceFile, "utf8");
  } catch (e) {
    refuse(`the evidence ${evidenceFile} cannot be read: ${e.code ?? e.message}`);
  }
  const outside = cfg.records.latinOnly ? outsideRecord(text, 1, { latinOnly: true }) : [];
  if (outside.length) refuse(`the evidence ${evidenceFile} holds what a record here may not: ${outside.join("; ")}`);
  evidence = text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => (/^-\s/.test(l) ? l : `- ${l}`));
  if (!evidence.length) refuse(`the evidence ${evidenceFile} has no line that is not blank`);
}
const git = (...a) => spawnSync("git", ["-C", cfg.base, ...a], { encoding: "utf8", env: gitEnv() });
const top = git("rev-parse", "--show-toplevel").stdout.trim();
// The commit of done: --commit, or the commit that ended the work at HEAD, under any commits of records
// alone, the one the writer of verdicts and the guard name too (derived.change-verdict, D-187).
const commit = value("--commit") ? git("rev-parse", "--verify", `${value("--commit")}^{commit}`).stdout.trim() : workCommit(cfg) ?? "";
if (!commit) refuse(`no commit ${value("--commit") ?? "HEAD"}`);
// Each claim names its evidence or a label (docs/parts/agent-workflow.md:109, D-291); a path is evidence when it
// is a file of the repository at the commit of done.
const isRepoFile = filesAtCommit({ run: (...a) => spawnSync("git", ["-C", cfg.base, ...a], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 26 }), top, base: cfg.base, commit });
const bare = evidence.filter((l) => !evidenceNamed(l, isRepoFile));
if (bare.length) refuse(`a line of evidence names no file of the repository at ${commit.slice(0, 7)}, check of the catalogue, command with its result or label measured, inferred or guessed: ${bare.join("; ")}`, REPORTING_CODES.evidence);
// The range of fixes ends at the commit done is recorded on, by the one function that gives it: a record of
// done after the narrow round is of a commit after the one that round reviewed.
const range = fixesRange({ rounds, done: records.done, approvals, task, head: commit, statement });
if (range?.from && !range.done && git("merge-base", "--is-ancestor", range.from, commit).status !== 0)
  refuse(`after the narrow round ${range.narrow.file}, done is recorded on the last commit of its fixes, after the commit it reviewed, ${range.from}; ${commit.slice(0, 7)} is not after it`);
// The gate of rule.commit-finished-work (D-280), after the action and the approval, before the commands of
// done, so that no run is spent on work that is not committed. A record of the process not committed is the
// tool's own work, which the commit of records commits with the record of done; it is told by the one
// function the guard reads records by.
const dirs = recordDirs(cfg, top);
const loose = [];
const st = git("status", "--porcelain", "--no-renames", "--untracked-files=all", "-z");
if (st.status !== 0) refuseGate(`the working tree cannot be read: ${st.stderr.trim()}`);
for (const entry of st.stdout.split("\0").filter(Boolean)) {
  const path = entry.slice(3);
  if (!isRecordPath(path, dirs)) loose.push(path);
}
// Another agent's file in a commit of the task: every commit from the merge base with main to the commit of
// done, never the diff alone, since a file added by one commit and removed by the next reaches main too. A
// merge commit counts by what its resolution changed, the paths where it differs from every parent, so that a
// file changed in the merge alone is read and what it merely brings from main is not. Paths are read
// NUL-delimited, as Git writes them, never quoted.
const problems = loose.length ? [`the working tree holds changes not committed: ${loose.join(", ")}`] : [];
const foreign = [];
// The lines NOTE come after the line DONE, which a reader of the output finds first.
const notes = [];
const main = mainRef(cfg, top);
if (!statement.paths) {
  // A statement with no line Paths: keeps its approval only when it was first approved before the gate reached
  // main: where the configuration of main sets taskRecords.pathsFrom, the committer time of the commit of main's
  // first-parent history that brought the key in, the merge of the gate (field.task-statement.paths-from, D-280).
  const cfgRel = relative(top, cfg.file).split("\\").join("/");
  const keyCommit = main ? keyStart(top, main, cfgRel, (c) => c?.taskRecords?.pathsFrom === true) : null;
  const from = keyCommit ? new Date(git("show", "-s", "--format=%cI", keyCommit).stdout.trim()).toISOString().replace(/\.\d{3}Z$/, "Z") : null;
  const first = approvalEvents(rounds, task, approvals).find((e) => e.hash);
  if (from && first && first.time >= from)
    problems.push(`the statement names no line Paths:, and its first approval, ${first.file} at ${first.time}, is not before taskRecords.pathsFrom reached main at ${from} (${keyCommit.slice(0, 12)}): name the task's own paths on a line Paths: (field.task-statement.paths)`);
  else notes.push(`NOTE the statement names no line Paths:, so the commits of the task are not checked for another agent's files (field.task-statement.paths)`);
} else {
  const base = main ? git("merge-base", main, commit).stdout.trim() : "";
  if (!base) problems.push(`no merge base of ${commit.slice(0, 7)} with main is found, so the commits of the task cannot be read`);
  else {
    const own = [...statement.paths, ...statement.gatePaths];
    const lines0 = (r) => {
      if (r.status !== 0) refuseGate(`the commits of the task cannot be read: ${r.stderr.trim()}`);
      return r.stdout.split("\0").filter(Boolean);
    };
    const changedBetween = (a, b) => lines0(git("diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--name-only", "-z", a, b));
    const revs = git("rev-list", "--parents", `${base}..${commit}`);
    if (revs.status !== 0) refuseGate(`the commits of the task cannot be read: ${revs.stderr.trim()}`);
    const changed = new Set();
    for (const line of revs.stdout.split("\n").filter(Boolean)) {
      const [c, ...parents] = line.split(" ");
      let paths;
      if (!parents.length) paths = lines0(git("ls-tree", "-r", "-z", "--name-only", c));
      else if (parents.length === 1) paths = changedBetween(parents[0], c);
      else {
        const each = parents.map((p) => new Set(changedBetween(p, c)));
        paths = [...each[0]].filter((x) => each.every((s) => s.has(x)));
      }
      for (const p of paths) changed.add(p);
    }
    for (const path of changed) if (!isRecordPath(path, dirs) && !isGatePath(path, own)) foreign.push(path);
    if (foreign.length) problems.push(`a commit of the task changes paths outside the statement's Paths: and Gate-paths:: ${foreign.join(", ")}`);
  }
}
if (problems.length) {
  // A departure by an entry in force (rule.departure-by-entry): the record is written, and what it let
  // through is named.
  const over = overridesInForce(cfg, "rule.commit-finished-work");
  if (!over.length) refuseGate(`${problems.join("; ")} (rule.commit-finished-work): commit the task's own files, and only them, then record done`);
  notes.push(`NOTE rule.commit-finished-work is overridden by ${over.join(", ")}, so done is recorded: ${problems.join("; ")}`);
}
const run = runAtCommit({ top, commit, dir: relative(top, cfg.base), commands: statement.doneWhen });
if (run.error) refuse(run.error);
const failed = run.results.filter((r) => r.result !== "pass");
if (failed.length) {
  for (const f of failed) console.log(`FAIL ${f.command}\n${f.output.split("\n").slice(-15).join("\n")}`);
  refuse(`${failed.length} of ${run.results.length} commands of done failed on ${commit.slice(0, 7)}`);
}
// The tests of the fixes (field.task-result.fix-tests, D-187, D-202): where this record ends a range of fixes,
// each test a record of fixes of the narrow round names, by its file and the part of its name the record
// gives, as round.mjs fixes writes it, is decided from one run of its whole file alone on the commit, apart
// from the commands of done, with the TAP reporter, by the one reader of a report, reportTests of lib.mjs, and the one
// rule of the report gate, fixTestState: a test that passed with the part in its name, or in a passed parent's; one not found, skipped,
// marked todo or failed writes no record. A file several tests name runs once. The guard counts a decision
// by a test only by this block.
// ont: field.task-result.fix-tests, rule.one-issue-after-narrow
const fixTests = [];
if (range?.from && !range.done) {
  const named = (records.fixes ?? []).filter((f) => f.task === task && f.round === range.narrow.file).flatMap((f) => f.tests);
  const seen = new Set();
  const quote = (x) => `'${String(x).replaceAll("'", "'\\''")}'`;
  const tests = named.filter((t) => !seen.has(`${t.file} · ${t.test}`) && seen.add(`${t.file} · ${t.test}`));
  const files = [...new Set(tests.map((t) => t.file))];
  const ran = runAtCommit({ top, commit, dir: "", commands: files.map((f) => `node --test --test-reporter=tap ${quote(f)} 2>/dev/null`) });
  if (ran.error) refuse(ran.error);
  // The tests of each file's report, by the one reader of lib.mjs, which drops the case of the file itself;
  // the standard output alone is the TAP document, so that a warning on the standard error is no line of it (D-203).
  const casesOf = new Map(files.map((f, i) => [f, reportTests(ran.results[i]?.output ?? "", f, top)]));
  const not = [];
  for (const t of tests) {
    const state = fixTestState(casesOf.get(t.file), t.test);
    if (state === "absent") not.push(`${t.file} · ${t.test}: not found in a run of its file`);
    else if (state === "fail") not.push(`${t.file} · ${t.test}: failed`);
    else if (state !== "pass") not.push(`${t.file} · ${t.test}: ${state === "skip" ? "skipped" : "marked todo"}`);
    else fixTests.push(`- ${t.file} · ${t.test} · passed`);
  }
  if (not.length) refuse(`the tests of the fixes of ${range.narrow.file} did not all run and pass on ${commit.slice(0, 7)}: ${not.join("; ")}`);
}
// The records of gate changes written again on the commit of done (action.record-done, D-304): where the branch,
// from the merge base with main, has records of gate changes of the task and the latest of an item names another
// commit, gate-record.mjs change --refresh writes them again on that commit, the same items, before the record of
// done; with no such record none is written, so that the first record of an item still names it by --clause.
// ont: action.record-done, inv.gate-change-approved
{
  const recordsRel = relative(top, cfg.taskRecords.dir).split("\\").join("/");
  const mb = main ? git("merge-base", main, commit).stdout.trim() : "";
  const ofBranch = (records.gateChanges ?? []).filter((g) => g.task === task && (!mb || git("cat-file", "-e", `${mb}:${recordsRel}/${g.file}`).status !== 0));
  const latest = new Map();
  for (const g of [...ofBranch].sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file))) latest.set(g.item, g);
  const stale = [...latest.values()].filter((g) => !String(g.commit ?? "").startsWith(commit) && !commit.startsWith(String(g.commit ?? "-")));
  if (stale.length) {
    const head = git("rev-parse", "--verify", "HEAD").stdout.trim();
    if (head !== commit) refuse(`the records of gate changes of items ${stale.map((g) => g.item).join(", ")} name another commit, and done is recorded on ${commit.slice(0, 7)}, not HEAD ${head.slice(0, 7)}: run done.mjs on the last commit of the work`);
    const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "gate-record.mjs"), "change", task, "--refresh", "--statement", file, "--base", mb || main, "--config", cfg.file], { cwd: process.cwd(), encoding: "utf8", env: gitEnv() });
    const out = `${r.stdout}${r.stderr}`;
    if (r.status !== 0) refuse(`the records of gate changes were not written again: ${out.trim().split("\n").at(-1)}`);
    for (const l of out.split("\n").filter((x) => x.startsWith("RECORDED "))) notes.push(`GATE ${task}: ${l.slice(9)}, written again on ${commit.slice(0, 7)} (D-304)`);
    for (const l of out.split("\n").filter((x) => x.startsWith("UNCOVERED "))) notes.push(l);
  }
}
// After the approval in force and every round of the task, never in the same second (D-167).
const time = timeAfter(...approvals.filter((a) => a.task === task).map((a) => a.time), ...rounds.filter((r) => r.task === task).map((r) => r.time));
mkdirSync(cfg.taskRecords.dir, { recursive: true });
// The statement's goal goes into the record, the unit of spend the check and --rounds read, which read no
// statement (field.task-result.goal, D-172); no limit (D-209).
const text = [`Record: done`, `Task: ${task}`, `Commit: ${commit}`, `Statement-hash: ${statement.hash}`, ...(statement.goal ? [`Goal: ${statement.goal}`] : []), `Time: ${time}`, `Checks:`, ...run.results.map((r) => `- ${r.command} · ${r.result}`), ...(evidence.length ? ["Evidence:", ...evidence] : []), ...(fixTests.length ? ["Fix-tests:", ...fixTests] : []), ""].join("\n");
// A record is never written over another: two records of one second take the next free name.
let name;
for (let i = 1; ; i++) {
  name = `${time.replaceAll(/[-:]/g, "")}-${task}-done${i > 1 ? `-${i}` : ""}.md`;
  try {
    // With its seal (D-167).
    writeFileSync(join(cfg.taskRecords.dir, name), sealed(text), { flag: "wx" });
    break;
  } catch (e) {
    if (e.code !== "EEXIST") refuse(`the record was not written: ${e.message}`);
  }
}
console.log(`DONE ${task}: ${run.results.length} commands passed on ${commit.slice(0, 7)}; recorded in ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
if (range?.from && !range.done && range.acceptance === "held" && !commit.startsWith(range.from))
  console.log(`RANGE ${task}: this record of done ends the range of fixes after the narrow round ${range.narrow.file}, from ${range.from} to ${commit.slice(0, 12)} (rule.fixes-held-by-tests)`);
for (const n of notes) console.log(n);
