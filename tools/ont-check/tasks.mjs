// A task's statement, its approval, its record of done and its spend (D-152, D-209). The
// statement is a file, often outside the repository, named by its SHA-256; the records of done and of
// the executor's spend are files in the directory the configuration names under taskRecords.
// ont: ent.owner-approval, inv.owner-approval-sourced, field.owner-approval.task, field.owner-approval.by, field.owner-approval.source, field.owner-approval.time, edge.owner-approval.statement, ent.task-statement, field.task-statement.file, field.task-statement.done-when, rule.spend-reported, derived.approval, derived.statement-state, derived.spend-line, derived.task-next, rule.work-under-approval, ent.task-result, field.task-result.task, field.task-result.commit, field.task-result.goal, field.task-result.checks, field.task-result.time, edge.task-result.statement, inv.acceptance-after-done, rule.acceptance-against-approved, ent.task-spend, field.task-spend.contribution, field.task-spend.start, field.task-spend.end, field.task-spend.tokens-new, field.task-spend.tokens-cached, field.task-spend.tokens-out, edge.task-spend.task, inv.contributions-apart, inv.named-commits-resolve
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { commitResolves, gitEnv, listFiles, read, readOwnData, unresolvedCommits } from "./lib.mjs";
import { evalForm, ofType, readFormSet, readOneForm } from "./oracle.mjs";
import { CAUSE_CHECK, outsideRecord } from "./manual-runs.mjs";
import { pendingBriefs } from "./briefs.mjs";
import { logSpend, snapshotSpend, spendLines } from "./spend.mjs";
import { GOAL_REVIEW, ONE_REVIEW, LATER_DIR, SHA256, TASK_NAME, acceptTasksOf, checkTransition, blockAt, blockLines, blockedSay, byTime, dueWhy, endsStep, gateSay, isClean, isLegacy, nextRound, notFixableIn, ofChange, outcomesOf, stepCount, parseContribution, parseRounds, realTime } from "./review-rounds.mjs";

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// The records of rounds of a project, as the check, --task, --rounds and done.mjs all read them: by one
// function, with the configuration's records.latinOnly and the root of the repository, in which a filed
// finding's file is looked up (D-152), and reviewRounds.gatesFrom, from which a round of the review of the
// result gives its Statement-hash: (every round without the key). top is that root, or "" outside a Git
// repository.
// at: where the guard of the merge gate reads the records of a commit as data (D-260): the directories of
// rounds and of task records copied from Git's objects, the root a filed finding is looked up in, and the
// clone in which the commits records name resolve; by default the configuration's, in the working tree.
// Each round carries the kind of its task's statement as it was written, on its line Approval-rule:
// (derived.statement-kind, D-220), which parseRounds reads, so every reader of rounds, the guard among them,
// reads one kind, and the configuration's goals as they are later change none.
export function readRoundRecords(cfg, at = null) {
  const top = at?.top ?? spawnSync("git", ["-C", cfg.base, "rev-parse", "--show-toplevel"], { encoding: "utf8", env: gitEnv() }).stdout?.trim() ?? "";
  const parsed = parseRounds(at?.roundsDir ?? cfg.reviewRounds.dir, { latinOnly: cfg.records.latinOnly, root: at?.root ?? (top || null), hashFrom: cfg.reviewRounds.gatesFrom ?? "" });
  return { ...parsed, top };
}
// The kind of the statement of a task a round of its review is written under (derived.statement-kind,
// D-220): a goal's, whose ID is a key of the configuration's goals when round.mjs record writes it.
// ont: derived.statement-kind
export const goalKind = (cfg, task) => Boolean(cfg.goals && typeof cfg.goals === "object" && Object.hasOwn(cfg.goals, task));

// The lines of a statement the tool reads; the rest of it is for people and the reviewer.
// ont: field.task-statement.gate-paths, field.task-statement.paths
export function readStatement(file) {
  const text = readFileSync(file);
  const lines = text.toString("utf8").split("\n");
  const value = (name) => lines.map((l) => l.match(new RegExp(`^${name}:\\s*(.*?)\\s*$`))).filter(Boolean).map((m) => m[1]);
  // The lines Budget- of an older statement are history: read by no reader and refused by none (D-209).
  const wrong = [];
  // The goal the task is part of, its unit of spend where spend is counted from the logs (D-169).
  const goal = value("Goal")[0] ?? null;
  if (goal !== null && !TASK_NAME.test(goal)) wrong.push(`Goal: ${goal} is not lower-case letters, digits and hyphens`);
  // The gate paths the task may change (field.task-statement.gate-paths, D-260): the lines Gate-paths:, each
  // one or more paths in the syntax of mergeGate.paths, apart by commas or spaces; none without the line.
  const gatePaths = gatePathsOf(value("Gate-paths").join(" "));
  // The paths of the task's own work (field.task-statement.paths, D-280): the lines Paths:, in the same
  // syntax; null without the line, which done.mjs refuses for a statement approved after the start of own paths.
  const own = value("Paths");
  const paths = own.length ? gatePathsOf(own.join(" ")) : null;
  return { file, hash: sha256(text), doneWhen: value("Done-when").filter(Boolean), wrong, goal, gatePaths, paths, text: text.toString("utf8") };
}

// The gate paths of a line, apart by commas or spaces, as a statement, a brief, a round and an approval
// write them (D-260); a record carries them on one line Gate-paths:, apart by ", ".
export const gatePathsOf = (line) => [...new Set(String(line ?? "").split(/[\s,]+/).map((p) => p.replace(/^`|`$/g, "")).filter(Boolean))];
export const gatePathsLine = (paths) => (paths?.length ? [`Gate-paths: ${paths.join(", ")}`] : []);

// The state of spend of a task from the session logs (D-169), by spend.mjs logSpend, with the records the
// check reads; null where the configuration does not set spend.fromLogs. Where the environment gives no
// logs, as in CI, the latest snapshot of spend of the task whose Task-statement-hash: is the version that
// applies, with the inputs that are missing: a reader with no logs compares what the writer saw, never a
// snapshot of another version (field.spend-snapshot.version, D-175, D-209). version is the version of the
// statement that applies (D-174): round.mjs record gives its brief's; given none, the version in force
// (versionInForce, D-175). The unit is the goal the task's line Goal: names, by goalLineOf, or else the task
// itself (D-179). No limit and no statement of a goal is read (D-209).
// ont: derived.spend-line, derived.log-spend, field.spend-snapshot.version
export function spendOf({ cfg, task, statement = null, version, inputs = null, env = process.env }) {
  if (cfg.spend?.fromLogs !== true) return null;
  const { rounds, records } = inputs ?? readTaskInputs(cfg);
  const pending = pendingBriefs(cfg.base);
  const v = version !== undefined ? version : versionInForce({ rounds, approvals: records.approvals, task, statement, pending });
  const goalLine = goalLineOf({ task, statement, version: v, pending, done: records.done, snapshots: records.snapshots });
  const sp = logSpend({ cfg, task, goalLine, rounds, pending, version: v ?? null, env });
  if (sp?.missing?.length && !sp.errors?.length) {
    const snap = (records.snapshots ?? []).filter((x) => x.task === task && v && x.version === v).sort(byTimeFile).at(-1);
    if (snap) return { ...snapshotSpend(snap), missing: sp.missing };
  }
  return sp;
}

// The task's line Goal:, { line, of }, from which goalOf of spend.mjs gives the unit of its spend
// (field.task-statement.goal, D-179): the statement's where a file is given, its line or none. With no file,
// as CI and round.mjs record read, that of the records of version, the version that applies, chosen by the
// version they name, never by their lines Budget- (D-209): its kept brief of the version, or else its latest
// record of done of it, or else its latest snapshot of spend of it, whose Unit: is the goal where it is not
// the task; the record's line decides, and so does its absence, the task's own unit, whatever an older
// version named. Only where no record of the version is there, as for a version whose only record is the
// owner's approval, the latest by time of the task's records of another version that carries a line; line
// null where none does, and the task is its own unit.
export function goalLineOf({ task, statement = null, version = null, pending = [], done = [], snapshots = [] }) {
  if (statement) return { line: statement.goal ?? null, of: "the statement" };
  const briefOf = (b) => ({ line: b.brief.Goal ?? null, time: b.briefTime ?? "", of: `the kept brief of ${task}, ${b.step}` });
  const doneOf = (d) => ({ line: d.goal ?? null, time: d.time, of: `the record of done ${d.file}` });
  const snapOf = (x) => ({ line: x.unit && x.unit !== task ? x.unit : null, time: x.time, of: `the snapshot of spend ${x.file}` });
  const briefs = pending.filter((b) => b.task === task && b.brief);
  const dones = done.filter((d) => d.task === task).sort(byTimeFile);
  const snaps = snapshots.filter((x) => x.task === task).sort(byTimeFile);
  if (version) {
    const own =
      briefs.filter((b) => b.brief["Statement-hash"] === version).map(briefOf).at(-1) ??
      dones.filter((d) => d.statementHash === version).map(doneOf).at(-1) ??
      snaps.filter((x) => x.version === version).map(snapOf).at(-1);
    if (own) return { line: own.line, of: own.of };
  }
  const last = [...briefs.map(briefOf), ...dones.map(doneOf), ...snaps.map(snapOf)].filter((x) => x.line).sort((a, b) => a.time.localeCompare(b.time)).at(-1);
  return last ? { line: last.line, of: last.of } : { line: null, of: "no record" };
}

// The version of a task's statement that applies where the reader reads the task as it stands
// (derived.spend-line, D-174): the version of the approval in force; with none, the file given, the
// version under review; with neither, the version of the task's kept brief, the round under way, or else
// the version its latest round names. null for a task whose records name no version.
export function versionInForce({ rounds = [], approvals = [], task, statement = null, pending = [] }) {
  const approved = approvedHash(rounds, task, null, approvals);
  if (approved) return approved;
  if (statement?.hash) return statement.hash;
  const kept = pending.find((b) => b.task === task && b.brief?.["Statement-hash"]);
  if (kept) return kept.brief["Statement-hash"];
  return rounds.filter((r) => r.task === task && r.statementHash).sort((a, b) => a.time.localeCompare(b.time)).at(-1)?.statementHash ?? null;
}

const byTimeFile = (a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file);

// Every record a task's next action reads, as the check, --task, --rounds and done.mjs all read them, by
// this one function (D-152): the records of rounds by readRoundRecords, the records of done, of spend and
// of approval, and both through resolveRecords, so that a commit a record names and the repository lacks
// counts the same for each. records.done holds only the records of done whose commit resolves.
// A late record (lateRecords) is given to no reader: it is in malformed, which blocks every task.
// at: as readRoundRecords takes it, for the guard of the merge gate, which reads the records at the head of a
// pull request through this same function (D-260).
export function readTaskInputs(cfg, at = null) {
  const { rounds: parsedRounds0, malformed: unreadable, top } = readRoundRecords(cfg, at);
  const parsed = cfg.taskRecords ? parseTaskRecords(at?.tasksDir ?? cfg.taskRecords.dir, { latinOnly: cfg.records.latinOnly }) : { spend: [], done: [], approvals: [], publications: [], gateChanges: [], gateProofs: [], snapshots: [], fixes: [], malformed: [] };
  // The tests of the findings that records of fixes give (D-168), before any reader sees the rounds.
  const withTests = applyFixes(parsedRounds0, parsed.fixes);
  // A record of corrections names a round of the review of its task's statement and the version that round
  // read, and follows no approval of the owner's after that round; one that does not cannot be read, and
  // blocks every task (field.statement-correction.round, D-219, D-220).
  const correctionWrong = (a) => {
    const r = withTests.find((x) => x.file === a.round);
    if (!r || r.task !== a.task || r.step !== "statement-review") return `${a.file}: ${a.round} is not a round of the review of the statement of ${a.task}`;
    if (r.statementHash !== a.readHash) return `${a.file}: the version read, ${a.readHash.slice(0, 12)}, is not ${r.statementHash?.slice(0, 12) ?? "none"}, the version ${a.round} read`;
    // The owner's approval of a version between the round and the record ends what followed the round (D-220).
    const approval = ownerApprovals(parsed.approvals, a.task).find((o) => o.time >= r.time && o.time <= a.time);
    if (approval) return `${a.file}: a record of corrections of ${a.round} made after the owner's approval ${approval.file} of a version after that round, which approves that version itself`;
    return null;
  };
  const badCorrections = parsed.approvals.filter((a) => a.kind === "corrected").map((a) => [a, correctionWrong(a)]).filter(([, w]) => w);
  if (badCorrections.length) {
    parsed.approvals = parsed.approvals.filter((a) => !badCorrections.some(([b]) => b === a));
    unreadable.push(...badCorrections.map(([, w]) => w));
  }
  const late = lateRecords({ rounds: withTests, done: parsed.done, approvals: parsed.approvals, gatesFrom: cfg.reviewRounds.gatesFrom ?? null });
  const kept = (x) => !late.some((l) => l.record === x);
  const malformed = [...unreadable, ...late.map((l) => l.text)];
  const resolved = resolveRecords(top, { done: parsed.done.filter(kept), rounds: withTests.filter(kept), approvals: parsed.approvals });
  // A record of done made since the start of the gate of verdicts is read by the rule of the new result
  // (derived.step-end, D-187); one made before it is read as before.
  const from = verdictsStart(top, cfg);
  const done = resolved.done.map((d) => ({ ...d, sinceVerdicts: from !== null && d.time >= from }));
  return { rounds: resolved.rounds, malformed, top, resolved, records: { ...parsed, done, tickets: readTickets(at?.root ?? (top || null)), acceptTasks: acceptTasksOf(cfg), malformed: [...parsed.malformed, ...resolved.malformed] } };
}

// The tickets for later of a repository (rule.findings-filed): the files under issues/ at its root, each with
// its text, which the outcome merge as is reads a class in (D-211). The guard reads them at the head.
export function readTickets(root) {
  const dir = root ? join(root, LATER_DIR) : null;
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => ({ file: `${LATER_DIR}${f}`, text: readFileSync(join(dir, f), "utf8") }));
}

// The start of the gate of verdicts (D-187), as the start of seals (D-181): the time of the oldest commit
// of the first-parent history of HEAD, among those that change the configuration, from which on every one
// sets mergeGate.verdicts; null where HEAD's configuration does not set it, or outside Git. The rules of
// D-187 over records that were made before, the new result among them, read those records as before.
// ont: derived.step-end, field.merge-gate.verdicts
export function verdictsStart(top, cfg) {
  if (!top || !cfg?.file) return null;
  const path = relative(top, cfg.file).split("\\").join("/");
  if (path.startsWith("..")) return null;
  const git = (...a) => spawnSync("git", ["-C", top, ...a], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 26 });
  const keyAt = (c) => {
    const r = git("show", `${c}:${path}`);
    if (r.status !== 0) return false;
    try {
      return JSON.parse(r.stdout)?.mergeGate?.verdicts === true;
    } catch {
      return false;
    }
  };
  if (!keyAt("HEAD")) return null;
  const log = git("log", "--first-parent", "--format=%H %cI", "HEAD", "--", path);
  if (log.status !== 0) return null;
  let start = null;
  for (const line of log.stdout.split("\n").filter(Boolean)) {
    const [c, time] = line.split(" ");
    if (!keyAt(c)) break;
    start = new Date(time).toISOString().replace(/\.\d{3}Z$/, "Z");
  }
  return start;
}

// The late records of every task (D-152): a round of the review of the result, with its verdict of
// acceptance, or a record of done, that names another version of the statement than the one last
// approved when it ended, or none, and ends after that version's approval. No reader handles one: it is
// a record that cannot be read, which blocks every task until the executor moves or removes it. A
// legacy record (isLegacy), before gatesFrom, is never late: it reads as it did.
export function lateRecords({ rounds, done = [], approvals = [], gatesFrom = null }) {
  const v = (h) => (h ? `version ${h.slice(0, 12)}` : "no version");
  return [...rounds.filter((r) => r.step === "result-review"), ...done].flatMap((record) => {
    if (isLegacy(record, gatesFrom)) return [];
    const w = taskView({ rounds, approvals, task: record.task, before: record.time }).window;
    if (!w || record.statementHash === w.hash || record.time <= w.from) return [];
    return [{ record, text: `${record.file}: a late record: it names ${v(record.statementHash)}, after version ${w.hash.slice(0, 12)} was approved at ${w.from}; move it out of the records or remove it` }];
  });
}

// Records of done, of spend, of the owner's approval, of a gate change and of a gate proof, with what is
// wrong with each. opts.latinOnly is the configuration's records.latinOnly: where it is set, a record of
// a gate change or of a gate proof holds only English text and paths of the repository, as a record of a
// round does (D-151, D-158); a record of spend, of done or of approval is read as before, with no rule of
// language (D-162), but for the lines of the evidence of a record of done, held to it there (D-166).
// ont: field.task-result.evidence, rule.records-english-in-repo
// ont: ent.gate-change, field.gate-change.task, field.gate-change.item, field.gate-change.paths, field.gate-change.commit, field.gate-change.time, edge.gate-change.statement, inv.gate-records-well-formed
// ont: ent.gate-proof, field.gate-proof.kind, field.gate-proof.probe, field.gate-proof.result, field.gate-proof.refused-by, field.gate-proof.head, field.gate-proof.base, field.gate-proof.main-after, field.gate-proof.check, field.gate-proof.run, field.gate-proof.required, field.gate-proof.answer, field.gate-proof.merge, field.gate-proof.time, edge.gate-proof.gate
export function parseTaskRecords(dir, { latinOnly = false } = {}) {
  const spend = [];
  const done = [];
  const approvals = [];
  const publications = [];
  const gateChanges = [];
  const gateProofs = [];
  const snapshots = [];
  const fixes = [];
  const releaseRuns = [];
  const reporting = [];
  const malformed = [];
  for (const f of listFiles(dir, /\.md$/)) {
    const text = read(f);
    const field = (name) => text.match(new RegExp(`^${name}:[ \\t]*(.*?)\\s*$`, "m"))?.[1] ?? null;
    const name = basename(f);
    const kind = field("Record");
    const task = field("Task");
    if (kind === "spend") {
      const contribution = parseContribution(field("Contribution"));
      const [start, end] = [field("Start"), field("End")];
      const counts = ["Tokens-new", "Tokens-cached", "Tokens-out"].map((k) => [k, field(k)]);
      const wrong = [
        !task && "no task",
        task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
        !contribution && `contribution ${field("Contribution") ?? "(none)"} is not "provider · ID"`,
        !realTime(start) && `start ${start ?? "(none)"} is not a UTC time to the second`,
        !realTime(end) && `end ${end ?? "(none)"} is not a UTC time to the second`,
        realTime(start) && realTime(end) && start > end && `start ${start} is after its end ${end}`,
        ...counts.filter(([, v]) => v !== null && !/^\d+$/.test(v)).map(([k, v]) => `${k.toLowerCase()} ${v} is not a whole number`),
      ].filter(Boolean);
      if (wrong.length) malformed.push(`${name}: ${wrong.join("; ")}`);
      else {
        const n = (k) => (field(k) === null ? null : Number(field(k)));
        spend.push({ file: name, task, contribution, start, end, tokens: { new: n("Tokens-new"), cached: n("Tokens-cached"), out: n("Tokens-out") } });
      }
    } else if (kind === "done") {
      const checks = (blockLines(text, "Checks") ?? []).map((l) => {
        const [command, result] = l.replace(/^-\s*/, "").split(" · ").map((x) => x.trim());
        return { command, result };
      });
      const [commit, hash, time] = [field("Commit"), field("Statement-hash"), field("Time")];
      // What the statement asks the record to name besides the commands, under Evidence: (D-166).
      const evidenceAt = blockAt(text, "Evidence");
      const evidence = (evidenceAt ?? []).map((b) => b.line.replace(/^-\s*/, "").trim());
      // The tests of the records of fixes of the range, each run alone by done.mjs, "- file · name · passed"
      // (field.task-result.fix-tests, D-187).
      // ont: field.task-result.fix-tests
      const fixTests = (blockLines(text, "Fix-tests") ?? []).map((l) => {
        const parts = l.replace(/^-\s*/, "").split(" · ").map((x) => x.trim());
        return { file: parts[0], test: parts.slice(1, -1).join(" · "), result: parts.at(-1) };
      });
      // Its lines Budget-, of a record written before D-209, are history: read and refused by none.
      const wrong = [
        ...fixTests.filter((t) => !t.file || !t.test || t.result !== "passed").map((t) => `the test of a fix "${[t.file, t.test].filter(Boolean).join(" · ")}" is not "file · name · passed"`),
        !task && "no task",
        task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
        !/^[0-9a-f]{40}$/.test(commit ?? "") && `commit ${commit ?? "(none)"} is not a full commit`,
        !SHA256.test(hash ?? "") && `statement hash ${hash ?? "(none)"} is not a SHA-256`,
        !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
        !checks.length && "no checks",
        ...checks.filter((c) => !c.command || !["pass", "fail"].includes(c.result)).map((c) => `check ${c.command ?? ""} has no result pass or fail`),
        evidenceAt && !evidenceAt.length && "Evidence: has no line under it",
        // The evidence, new text no earlier record carries, holds English only where records do (D-166).
        ...(evidenceAt ?? []).flatMap((b) => outsideOf(b.line, latinOnly).map((p) => p.replace(/^line 1:/, `line ${b.n}:`))),
      ].filter(Boolean);
      if (wrong.length) malformed.push(`${name}: ${wrong.join("; ")}`);
      else {
        // The goal the statement names on Goal:, from which a reader given no file reads the unit of its
        // spend, held to the configuration's goals (goalLineOf, D-179); a record made before the line names none.
        const goal = field("Goal");
        if (goal !== null && !TASK_NAME.test(goal)) malformed.push(`${name}: goal ${goal} is not lower-case letters, digits and hyphens`);
        else done.push({ file: name, task, commit, statementHash: hash, time, checks, evidence, goal, fixTests });
      }
    } else if (kind === "approval" && field("Kind") === "publish") {
      // The owner's permission to publish the work of a goal or of a task (D-260): no version, a scope.
      const g = publicationOf(field);
      if (g.wrong.length) malformed.push(`${name}: ${g.wrong.join("; ")}`);
      else publications.push({ file: name, ...g.record });
    } else if (kind === "approval") {
      // The owner's approval of a version of a statement (D-121): valid only by the owner and with the
      // owner's words it rests on.
      const [hash, by, source, time] = [field("Statement-hash"), field("By"), field("Source"), field("Time")];
      // Its lines Budget-, of a record written before D-209, are history: read and refused by none. The
      // outcome of an answer to a gate, Outcome: merge as is, only on an answer to a gate (D-211).
      // ont: field.owner-approval.outcome
      const outcome = field("Outcome");
      const wrong = [
        outcome !== null && outcome !== "merge as is" && `outcome ${outcome} is not merge as is`,
        outcome !== null && field("Kind") !== "gate" && "an outcome on a record that is no answer to a gate",
        !task && "no task",
        task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
        !SHA256.test(hash ?? "") && `statement hash ${hash ?? "(none)"} is not a SHA-256`,
        by !== "owner" && `by ${by ?? "(none)"}, not by owner: only the owner's approval is recorded so`,
        !source && "no source: the owner's words or answer it rests on, with the date",
        !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
      ].filter(Boolean);
      if (wrong.length) malformed.push(`${name}: ${wrong.join("; ")}`);
      // The gate paths the version allows its task to change, as approve.mjs copies them (D-260).
      else approvals.push({ file: name, task, statementHash: hash, by, source, time, kind: field("Kind") ?? "approval", question: field("Question"), round: field("Round"), outcome, gatePaths: field("Gate-paths") === null ? null : gatePathsOf(field("Gate-paths")) });
    } else if (kind === "corrected") {
      // The executor's record of the corrections of a round of the review of a statement (D-219): the version
      // it approves, by the rule of one review; read with the owner's records, as an event of the approval.
      // ont: ent.statement-correction, field.statement-correction.task, field.statement-correction.round, field.statement-correction.read, field.statement-correction.fixed, field.statement-correction.gate-paths, field.statement-correction.time
      const [round, read, hash, time] = [field("Round"), field("Read-hash"), field("Statement-hash"), field("Time")];
      const fixedAt = blockLines(text, "Fixed");
      const fixed = (fixedAt ?? []).map((l) => l.replace(/^-\s*/, "").trim());
      const wrong = [
        !task && "no task",
        task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
        !round && "no round",
        round && !/^[^/\\]+\.md$/.test(round) && `round ${round} is not the file of a record of a round`,
        !SHA256.test(read ?? "") && `read hash ${read ?? "(none)"} is not a SHA-256`,
        !SHA256.test(hash ?? "") && `statement hash ${hash ?? "(none)"} is not a SHA-256`,
        !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
        fixedAt && !fixed.length && "Fixed: has no line under it",
        fixed.some((c) => !c) && "a line of Fixed: names no class",
      ].filter(Boolean);
      if (wrong.length) malformed.push(`${name}: ${wrong.join("; ")}`);
      else approvals.push({ file: name, task, statementHash: hash, time, kind: "corrected", round, readHash: read, fixed, gatePaths: field("Gate-paths") === null ? null : gatePathsOf(field("Gate-paths")) });
    } else if (kind === "spend-snapshot") {
      const g = snapshotOf(text, name);
      if (g.wrong.length) malformed.push(`${name}: ${g.wrong.join("; ")}`);
      else snapshots.push(g.record);
    } else if (kind === "fixes") {
      const g = fixesOf(text, name);
      if (g.wrong.length) malformed.push(`${name}: ${g.wrong.join("; ")}`);
      else fixes.push(g.record);
    } else if (kind === "gate-change") {
      const g = gateChangeOf(text, name, { latinOnly });
      if (g.wrong.length) malformed.push(`${name}: ${g.wrong.join("; ")}`);
      else gateChanges.push(g.record);
    } else if (kind === "gate-proof") {
      const g = gateProofOf(text, name, { latinOnly });
      if (g.wrong.length) malformed.push(`${name}: ${g.wrong.join("; ")}`);
      else gateProofs.push(g.record);
    } else if (kind === "release-run") {
      // The record of the run of a release's checks on its verified commit (ent.release-run, D-261), which
      // release.mjs <version> writes with its seal; the guard and the publication read it.
      // ont: ent.release-run, edge.release-run.release
      const [release, commit, time] = [field("Release"), field("Commit"), field("Time")];
      const checks = (blockLines(text, "Checks") ?? []).map((l) => l.replace(/^-\s*/, "").trim());
      const wrong = [
        !/^v\d+\.\d+\.\d+$/.test(release ?? "") && `release ${release ?? "(none)"} is not v<version>`,
        !FULL_COMMIT.test(commit ?? "") && `commit ${commit ?? "(none)"} is not a full commit`,
        !checks.length && "no checks",
        ...checks.filter((c) => !/^\S.* · (pass|fail)$/.test(c)).map((c) => `check ${c} is not "<command> · pass" or "· fail"`),
        !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
        realTime(time) && !new RegExp(`^${time.replace(/[-:]/g, "")}-release-run(?:-\\d+)?\\.md$`).test(name) && "the file is not named <time>-release-run.md",
      ].filter(Boolean);
      if (wrong.length) malformed.push(`${name}: ${wrong.join("; ")}`);
      else releaseRuns.push({ file: name, version: release.slice(1), commit, checks, time });
    } else if (Object.hasOwn(REPORTING_FIELDS, kind ?? "")) {
      const g = reportingOf(text, name, kind, { latinOnly });
      if (g.wrong.length) malformed.push(`${name}: ${g.wrong.join("; ")}`);
      else reporting.push(g.record);
    } else malformed.push(`${name}: Record ${kind ?? "(none)"} is not spend, spend-snapshot, done, approval, corrected, fixes, gate-change, gate-proof, release-run, ${Object.keys(REPORTING_FIELDS).join(", ")}`);
  }
  return { spend, done, approvals, publications, gateChanges, gateProofs, snapshots, fixes, releaseRuns, reporting, malformed };
}

// The records of Reporting back (docs/parts/agent-workflow.md:110, :111, D-291), which task-record.mjs writes
// with their seals: the start of a long unattended run by the executor's sessions, its handoff to another
// executor with the place of its decision trail on the ticket, a pause by the owner's or the goal's word, the
// resume note left on the ticket with its four fields, and the resume. Each field is required; Executor:, From:
// and To: list the sessions of an executor, ONT_EXECUTOR_SESSIONS; a ticket and a trail are named in words, never
// by a path outside the repository. The file is <time>-<task>-<kind>.md.
// ont: ent.reporting-record, field.reporting-record.kind, field.reporting-record.executor, field.reporting-record.ticket, field.reporting-record.note, edge.reporting-record.task
export const REPORTING_FIELDS = {
  unattended: ["Executor", "Ticket"],
  handoff: ["Branch", "From", "To", "Ticket", "Trail"],
  pause: ["By", "Source"],
  "resume-note": ["Ticket", "Branch", "Done", "Open", "First"],
  resume: ["By"],
};
export const sessionsOf = (v) => String(v ?? "").split(/[\s,]+/).filter(Boolean);
export function reportingOf(text, name, kind, { latinOnly = false } = {}) {
  const f = (k) => lineOf(text, k);
  const [task, time] = [f("Task"), f("Time")];
  const values = Object.fromEntries(REPORTING_FIELDS[kind].map((k) => [k, f(k)]));
  const wrong = [
    !task && "no task",
    task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
    task && TASK_NAME.test(task) && !new RegExp(`^\\d{8}T\\d{6}Z-${task}-${kind}(?:-\\d+)?\\.md$`).test(name) && `the file is not named <time>-${task}-${kind}.md`,
    ...Object.entries(values).filter(([, v]) => !v).map(([k]) => `no ${k.toLowerCase()}`),
    ...["Ticket", "Trail"].filter((k) => /^(\/|~|[A-Za-z]:\\)/.test(values[k] ?? "")).map((k) => `${k.toLowerCase()} ${values[k]} is a path outside the repository: name it in words`),
    !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
    ...outsideOf(text, latinOnly),
  ].filter(Boolean);
  const record = { file: name, kind, task, time, ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k.toLowerCase(), v])) };
  for (const k of ["executor", "from", "to"]) if (record[k] !== undefined) record[k] = sessionsOf(record[k]);
  return { wrong, record };
}

// The long unattended run of a task that waits for its handoff, or null (D-291): the records of the task in
// their order; a run of the executor of the run outstanding, which shares a session with it, takes its place;
// a run of another executor before a handoff leaves the earlier run outstanding, never replaces it; a handoff
// hands the run outstanding, and a later run of the executor it hands to, already started, becomes the one
// outstanding. So a new run never erases a handoff that was due.
export function outstandingRun(records, task) {
  const share = (x, y) => x.some((s) => y.includes(s));
  const of = (records ?? []).filter((r) => r.task === task && (r.kind === "unattended" || r.kind === "handoff")).sort((a, b) => a.time.localeCompare(b.time));
  let run = null;
  let since = [];
  for (const r of of) {
    if (r.kind === "unattended") {
      if (!run || share(r.executor, run.executor)) [run, since] = [r, []];
      else since.push(r);
    } else if (run) [run, since] = [since.filter((x) => share(x.executor, r.to ?? [])).at(-1) ?? null, []];
  }
  return run;
}

// The codes of the own diagnostics of the gates of Reporting back (D-291), under mergeGate.codes of the root,
// key enforcement-gates-reporting, printed by the writers as "ERROR · <code> · …".
export const REPORTING_CODES = { evidence: "EVIDENCE_UNNAMED", acceptance: "ACCEPTANCE_EVIDENCE", handoff: "HANDOFF_UNRECORDED", note: "RESUME_NOTE_MISSING", paused: "TASK_PAUSED" };

// The branch of Reporting back of a task (derived.task-next, D-291), or null: paused, the last pause of the task
// with no resume after it, which needs its resume note while it has none and waits for the resume after it;
// handoff, the long unattended run outstanding (outstandingRun), when the sessions of the executor of this step
// share none with its executor's or are not given: the work was handed back to another executor, or the step
// does not say who it is. Each gives the code of its own diagnostic.
export function reportingNext({ reporting = null, task }) {
  if (!reporting) return null;
  const of = (k) => (reporting.records ?? []).filter((r) => r.task === task && r.kind === k).sort((a, b) => a.time.localeCompare(b.time));
  const after = (k, t) => of(k).filter((r) => r.time > t);
  const pause = of("pause").at(-1);
  if (pause && !after("resume", pause.time).length) {
    const note = after("resume-note", pause.time).at(-1);
    return note
      ? { branch: "paused", kind: "question", code: REPORTING_CODES.paused, say: `the task is paused by ${pause.file}, ${pause.by}; its resume note ${note.file} is on the ticket ${note.ticket}: it waits for the resume, task-record.mjs ${task} resume --by <who resumes it>` }
      : { branch: "paused", kind: "correct", code: REPORTING_CODES.note, say: `the task is paused by ${pause.file}, ${pause.by}, with no resume note: leave it on the ticket of the task, the branch, what is done and verified, what is open and the first action on resume, and record it with task-record.mjs ${task} resume-note --ticket <ticket> --branch <branch> --done <...> --open <...> --first <...>` };
  }
  const run = outstandingRun(reporting.records, task);
  const now = reporting.sessions ?? [];
  if (run && !now.some((s) => run.executor.includes(s)))
    return {
      branch: "handoff",
      kind: "correct",
      code: REPORTING_CODES.handoff,
      say: now.length
        ? `the long unattended run ${run.file} of sessions ${run.executor.join(", ")} is handed to another executor, sessions ${now.join(", ")}, with no record of the handoff: attach its decision trail to the ticket ${run.ticket} and record it with task-record.mjs ${task} handoff --ticket <ticket> --branch <branch> --trail <where the trail is, in words>`
        : `the long unattended run ${run.file} of sessions ${run.executor.join(", ")} waits for its handoff and this step names no session of its executor: give ONT_EXECUTOR_SESSIONS, its executor's to go on, or another's after the record of the handoff, task-record.mjs ${task} handoff --ticket <ticket> --branch <branch> --trail <where the trail is, in words>`,
    };
  return null;
}
// The records of reporting and the sessions of the executor of this step, as the readers pass them.
export const reportingFrom = (records, env = process.env) => ({ records: records.reporting ?? [], sessions: sessionsOf(env.ONT_EXECUTOR_SESSIONS) });

// The owner's permission to publish (ent.publish-permission, D-260): Record: approval with Kind: publish, the
// scope, a goal of the configuration's goals or a task, By: owner, the question of the registry, the source and
// the time; it names no version of a statement and approves none.
// ont: ent.publish-permission, field.publish-permission.scope, field.publish-permission.question, field.publish-permission.by, field.publish-permission.source, field.publish-permission.time
// Of the origin order (D-314), the owner's order of one task under his standing rule: no Question:, the two
// messages, Site: none and the repository whose conditions were checked; a record with no Origin: is of the
// origin question, as every record written before. Order-message: lists one message or several of one
// conversation, comma-separated, and Binding: says what bound them to the task, the approved statement or the
// registry (D-315).
// ont: field.publish-permission.origin, field.publish-permission.rule-message, field.publish-permission.order-message, field.publish-permission.site, field.publish-permission.repository, field.publish-permission.binding
export const ORIGINS = ["question", "order"];
export const BINDINGS = ["statement", "registry"];
export const MESSAGE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
export const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export function publicationOf(field) {
  const [scope, by, question, source, time] = ["Scope", "By", "Question", "Source", "Time"].map(field);
  const origin = field("Origin") ?? "question";
  const [rule, order, site, repository, binding] = ["Rule-message", "Order-message", "Site", "Repository", "Binding"].map(field);
  const orders = order === null ? [] : order.split(",").map((o) => o.trim());
  const ofOrder = origin === "order";
  const wrong = [
    !ORIGINS.includes(origin) && `origin ${origin} is neither question nor order`,
    !scope && "no scope: the goal or the task whose work it allows to publish",
    scope && !TASK_NAME.test(scope) && `scope ${scope} is not lower-case letters, digits and hyphens`,
    field("Statement-hash") !== null && "a permission to publish names no version of a statement",
    field("Task") !== null && "a permission to publish names its scope on Scope:, not a task on Task:",
    by !== "owner" && `by ${by ?? "(none)"}, not by owner: only the owner allows to publish`,
    !ofOrder && !/^\d+$/.test(question ?? "") && `question ${question ?? "(none)"} is not the number of a question of the registry`,
    !ofOrder && [rule, order, site, repository, binding].some((x) => x !== null) && "a permission of the origin question names no messages, site, repository or binding",
    ofOrder && question !== null && "a permission of the origin order carries no question: it claims no answer the owner did not give",
    ofOrder && !MESSAGE_ID.test(rule ?? "") && `rule message ${rule ?? "(none)"} is not the ID of a message`,
    ofOrder && (orders.length === 0 || orders.some((o) => !MESSAGE_ID.test(o))) && `order message ${order ?? "(none)"} is not the ID of a message, or several of them separated by commas`,
    ofOrder && rule && orders.includes(rule) && "the rule message and the order message are the same message",
    ofOrder && new Set(orders).size !== orders.length && "an order message is given twice",
    ofOrder && !BINDINGS.includes(binding ?? "") && `binding ${binding ?? "(none)"} is neither statement nor registry`,
    ofOrder && site !== "none" && `site ${site ?? "(none)"} is not none`,
    ofOrder && !REPOSITORY.test(repository ?? "") && `repository ${repository ?? "(none)"} is not <owner>/<repo>`,
    ofOrder && scope && /^(?:product-)?release-\d+-\d+-\d+$/.test(scope) && `a permission of the origin order covers one task, never the release ${scope}`,
    !source && "no source: the owner's answer it rests on, with the date",
    !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
  ].filter(Boolean);
  return { wrong, record: { kind: "publish", origin, scope, by, question, source, time, ...(ofOrder ? { ruleMessage: rule, orderMessage: order, orderMessages: orders, binding, site, repository } : {}) } };
}

// A snapshot of spend (D-169): the three sums of a unit of spend, of its task and of one round, from the
// session logs at the time a writer ran, with the version of the statement that applied to its writer,
// Task-statement-hash: (field.spend-snapshot.version, D-209); the lines of limits and reserves of a snapshot
// written before D-209 are history, read and refused by none; round.mjs record writes it with the round, which
// names it on Spend-record:. The file is <time>-<task>-spend-snapshot.md.
// ont: ent.spend-snapshot, field.spend-snapshot.unit, field.spend-snapshot.sums, field.spend-snapshot.version, field.spend-snapshot.round, edge.spend-snapshot.task, edge.spend-snapshot.round
export const SNAPSHOT_SUMS = ["Unit", "Task", "Round"];
export const SNAPSHOT_COUNTS = ["new", "cached", "out"];
export function snapshotOf(text, name) {
  const f = (k) => lineOf(text, k);
  const [task, unit, round, time, start] = ["Task", "Unit", "Round", "Time", "Unit-start"].map(f);
  const sums = Object.fromEntries(SNAPSHOT_SUMS.map((s) => [s.toLowerCase(), Object.fromEntries(SNAPSHOT_COUNTS.map((c) => [c, f(`${s}-${c}`)]))]));
  const version = f("Task-statement-hash");
  const wrong = [
    !task && "no task",
    task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
    !unit && "no unit",
    unit && !TASK_NAME.test(unit) && `unit ${unit} is not lower-case letters, digits and hyphens`,
    !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
    start !== null && start !== "none" && !realTime(start) && `unit start ${start} is not a UTC time to the second or none`,
    ...Object.entries(sums).flatMap(([s, c]) => Object.entries(c).filter(([, v]) => v !== null && !/^\d+$/.test(v)).map(([k, v]) => `${s} ${k} ${v} is not a whole number`)),
    ...Object.values(sums.unit).some((v) => v === null) ? ["the sums of the unit are not all given"] : [],
    version !== null && version !== "none" && !SHA256.test(version) && `the task's statement hash ${version} is not a SHA-256 or none`,
  ].filter(Boolean);
  const n = (v) => (v === null ? null : Number(v));
  return {
    wrong,
    record: {
      file: name, task, unit, round: round === "none" ? null : round, time, start: start === "none" ? null : start,
      sums: Object.fromEntries(Object.entries(sums).map(([s, c]) => [s, c.new === null ? null : { new: n(c.new), cached: n(c.cached), out: n(c.out) }])),
      version: version === null || version === "none" ? null : version,
    },
  };
}

// A record of fixes has a closed grammar, the one its writers emit (rule.records-by-tool, D-186): an
// optional first line Seal:, then lines of fields of a known set, each at most once, Record:, Task:, Round:,
// Time: and Issue:, then blocks of a known set, each at most once, its name alone on a line and one line
// "- …" or more under it, a space or a tab after the marker: Tests:, "- class · file · name", and those the
// writer of task enforcement-verdicts-tests adds, Issue-findings:, "- class", and Filed:, "- class ·
// limitation or later · file"; blank lines only at its end. Any other line, a heading, a section of notes,
// an unknown field, a block given twice, a value on a block's own line, a line of another form, is refused,
// Issue: or not; a record holds valid tests, a valid issue or both, never neither.
// ont: ent.fixes-record, field.fixes-record.round, field.fixes-record.tests, field.fixes-record.issue, edge.fixes-record.round
const FIXES_FIELDS = ["Record", "Task", "Round", "Time", "Issue"];
const FIXES_BLOCKS = { Tests: 3, "Issue-findings": 1, Filed: 3 };
export function fixesOf(text, name) {
  const lines = text.replace(/\n+$/, "").split("\n");
  const wrong = [];
  const fields = {};
  const blocks = {};
  let i = /^Seal:/.test(lines[0] ?? "") ? 1 : 0;
  for (; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z][A-Za-z-]*):[ \t]*(.*?)\s*$/);
    if (!m || !FIXES_FIELDS.includes(m[1])) break;
    if (m[1] in fields) wrong.push(`line ${i + 1}: ${m[1]}: given more than once`);
    else fields[m[1]] = m[2];
  }
  let open = null;
  for (; i < lines.length; i++) {
    const l = lines[i];
    const head = l.match(/^([A-Za-z][A-Za-z-]*):(.*)$/);
    if (head && head[1] in FIXES_BLOCKS && !head[2].trim()) {
      if (head[1] in blocks) wrong.push(`line ${i + 1}: ${head[1]}: given more than once`);
      open = head[1];
      blocks[open] = blocks[open] ?? [];
    } else if (open && /^-[ \t]/.test(l)) {
      const parts = l.replace(/^-[ \t]+/, "").split(" · ").map((x) => x.trim());
      if (parts.length !== FIXES_BLOCKS[open] || parts.some((x) => !x)) wrong.push(`line ${i + 1}: "${l.trim()}" under ${open}: is not ${open === "Tests" ? '"- class · file · name"' : open === "Filed" ? '"- class · limitation or later · file"' : '"- class"'}`);
      else blocks[open].push(parts);
    } else wrong.push(`line ${i + 1}: "${l.trim()}" is not a line of a record of fixes: a field of ${FIXES_FIELDS.join(", ")}, a block ${Object.keys(FIXES_BLOCKS).join(", ")} or a line "- …" under one`);
  }
  for (const [b, entries] of Object.entries(blocks)) if (!entries.length) wrong.push(`${b}: has no line under it`);
  const { Task: task = null, Round: round = null, Time: time = null, Issue: issue = null } = fields;
  const tests = (blocks.Tests ?? []).map(([cls, file, test]) => ({ cls, file, test }));
  // The blocks the writer of this task adds, read by the same grammar: the classes of the table of findings of
  // the one issue, and the rare findings filed (field.fixes-record.issue, D-187).
  const issueFindings = (blocks["Issue-findings"] ?? []).map(([cls]) => cls);
  const filed = (blocks.Filed ?? []).map(([cls, fix, file]) => ({ cls, fix, file }));
  wrong.push(
    ...[
      fields.Record !== "fixes" && `Record: ${fields.Record ?? "(none)"} is not fixes`,
      !task && "no task",
      task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
      !round && "no round: the file of the round whose findings it tests",
      round && !/^[^/\\]+\.md$/.test(round) && `round ${round} is not the file name of a record of a round`,
      !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
      !tests.length && issue === null && "no line under Tests:",
      issue !== null && !/^[0-9a-fA-F]{7,40}$/.test(issue) && `issue ${issue || "(none)"} is not a commit of seven to forty hexadecimal characters`,
      ...tests.filter((t) => !repoPath(t.file)).map((t) => `${t.file} is not a path of the repository`),
      // The blocks of the one issue come only with Issue:, as their writer emits them, and a filing is a
      // limitation or for later (D-186).
      ...["Issue-findings", "Filed"].filter((b) => b in blocks && issue === null).map((b) => `${b}: is given without Issue:`),
      ...(blocks.Filed ?? []).filter(([, fix]) => !["limitation", "later"].includes(fix)).map(([cls, fix]) => `the filed line of ${cls} is ${fix}, not limitation or later`),
      ...filed.filter((f) => !["limitation", "later"].includes(f.fix) || !repoPath(f.file)).map((f) => `the filed line "${[f.cls, f.fix, f.file].join(" · ")}" is not "class · limitation or later · file"`),
    ].filter(Boolean),
  );
  return { wrong, record: { file: name, task, round, time, tests, issue, issueFindings, filed } };
}

// The rounds with the tests the records of fixes give (D-168): a finding fixable with no test of its own
// takes the test of the latest record of fixes of its round that names its class, as "file · name".
export function applyFixes(rounds, fixes = []) {
  if (!fixes.length) return rounds;
  return rounds.map((r) => {
    const of = fixes.filter((f) => f.round === r.file && f.task === r.task).sort((a, b) => a.time.localeCompare(b.time));
    if (!of.length) return r;
    const testOf = (cls) => of.flatMap((f) => f.tests).filter((t) => t.cls === cls).at(-1);
    const fill = (x) => (x.fixable && !x.test && testOf(x.cls) ? { ...x, test: `${testOf(x.cls).file} · ${testOf(x.cls).test}` } : x);
    return { ...r, findings: r.findings.map(fill), acceptance: r.acceptance && { findings: r.acceptance.findings.map(fill) } };
  });
}

const FULL_COMMIT = /^[0-9a-f]{40}$/;
const lineOf = (text, name) => text.match(new RegExp(`^${name}:[ \\t]*(.*?)\\s*$`, "m"))?.[1] ?? null;
// A path of the repository as a record names it: relative, with "/" between parts, no part "." or "..".
const repoPath = (p) => Boolean(p) && !p.startsWith("/") && !p.includes("\\") && p.split("/").every((part) => part && part !== "." && part !== "..");
// The text of a record outside the repository's language or tree, where the configuration asks for it.
const outsideOf = (text, latinOnly) => (latinOnly ? outsideRecord(text, 1, { latinOnly }) : []);

// A record of a gate change (D-158): a pull request's change of gate paths, the work of a task under the
// approved version of its statement, named by the item of What to do that allows it, the paths and the
// commit that made it; the file is <time>-<task>-gate-change.md.
export function gateChangeOf(text, name, { latinOnly = false } = {}) {
  const [task, hash, item, commit, time] = ["Task", "Statement-hash", "Item", "Commit", "Time"].map((k) => lineOf(text, k));
  const paths = (blockLines(text, "Paths") ?? []).map((l) => l.replace(/^-\s*/, "").replace(/^`(.*)`$/, "$1").trim());
  const wrong = [
    !task && "no task",
    task && !TASK_NAME.test(task) && `task ${task} is not lower-case letters, digits and hyphens`,
    task && TASK_NAME.test(task) && !new RegExp(`^\\d{8}T\\d{6}Z-${task}-gate-change(?:-[0-9]+){0,2}\\.md$`).test(name) && `the file is not named <time>-${task}-gate-change.md or <time>-${task}-gate-change-<item>.md`,
    !SHA256.test(hash ?? "") && `statement hash ${hash ?? "(none)"} is not a SHA-256`,
    !item && "no item of What to do that allows the change",
    !FULL_COMMIT.test(commit ?? "") && `commit ${commit ?? "(none)"} is not a full commit`,
    !paths.length && "no paths",
    ...paths.filter((p) => !repoPath(p)).map((p) => `path ${p || "(empty)"} is not a path of the repository`),
    !realTime(time) && `time ${time ?? "(none)"} is not a UTC time to the second`,
    ...outsideOf(text, latinOnly),
  ].filter(Boolean);
  return { wrong, record: { file: name, task, statementHash: hash, item, paths, commit, time } };
}

// The lack of one task of a goal read by its records at the end of the goal (derived.goal-done, D-298), or null: its
// next action not done, no approved version, its result accepted under another version, no record of done, or the
// commit of that record not merged into main, the first of them that holds. merged says whether the commit of done
// is an ancestor of main, the ref origin has, or null where there is none.
// ont: derived.goal-done
export function goalTaskLack({ task, next, approved, last, done, merged, main }) {
  const short = (c) => String(c ?? "").slice(0, 12);
  if (next?.branch !== "done") return `${task}: the next action is not done: ${next?.say ?? "no record of it"}`;
  if (!approved) return `${task}: no version of its statement is approved`;
  if (last?.statementHash && last.statementHash !== approved) return `${task}: its result was accepted under version ${short(last.statementHash)}, not the approved ${short(approved)} (${last.file})`;
  if (!done) return `${task}: no record of done of the approved version`;
  if (!main || !merged) return `${task}: the commit ${short(done.commit)} of ${done.file} is not merged into ${main ?? "origin/main"}`;
  return null;
}

// The lacks of the expected probes of one gate's task at the end of a goal (derived.goal-done, D-298): two expected
// probes no field of a record tells apart, and each expected probe no record of a gate proof of its own meets, one
// record counting for one probe. rawAt(commit) is the configuration in the tree of a commit, or null;
// isAncestor(a, b) whether commit a is an ancestor of commit b; done the records of done of the tree.
// ont: derived.goal-done, field.goal-end.proofs, edge.goal-end.gate-proofs, field.gate-proof.codes
export function goalProofLacks({ task, expected, proofs, done = [], rawAt, isAncestor, head }) {
  const lacks = [];
  const short = (c) => String(c ?? "").slice(0, 12);
  const sig = (p) => JSON.stringify([p.kind, p.check, p.within ?? null, p.code ?? null, p.probe ?? null, p.head ?? null]);
  const what = (p) => [p.kind, p.within && `of the gate ${p.within}`, p.kind === "refusal" ? `refused by ${p.check}` : `through ${p.check}`, p.code && `with ${p.code}`, p.probe && `by ${p.probe}`, p.head && `on ${short(p.head)}`, p.about && `(${p.about})`].filter(Boolean).join(" ");
  const named = (line) => String(line ?? "").split(" · ")[0];
  // A gate in force on a base: its codes, or those of its gate within, under mergeGate.codes of the configuration
  // there, and for the gate of rule.gates-required, gatesRequired there too. Where that configuration names no code
  // of the task at all, as for the gates of the first tasks of goal enforcement, switched on by their merge before
  // mergeGate.codes named them, the gate is in force on a base the commit of a record of done of the task is an
  // ancestor of; so the merge that switches a gate on is still never its own proof.
  const inForceAt = (within, commit) => {
    const raw = rawAt(commit);
    const codes = raw?.mergeGate?.codes?.[task];
    if (!codes) return Boolean(commit) && done.some((d) => d.task === task && isAncestor(d.commit, commit));
    const gates = Array.isArray(codes) ? [{ gate: null, codes }] : Object.entries(codes).map(([k, v]) => ({ gate: k, codes: Array.isArray(v) ? v : (v?.codes ?? []) }));
    const of = within ? gates.find((x) => x.gate === within) : gates[0] && { codes: gates.flatMap((x) => x.codes) };
    if (!of?.codes.length) return false;
    return !of.codes.includes("AUDIT_KEY_OPEN") || raw.gatesRequired === true;
  };
  const checks = [...new Set(expected.map((p) => p.check))];
  // A probe of a step or of a push names its command or its rule in full, and the expected probe a part of it: the
  // record counts only for the longest check of its task's expected probes it names, so that a refusal of
  // "ont-check --next" never stands for one of "ont-check".
  const meets = (p) => (r) => {
    if (r.gate !== task || r.kind !== p.kind || (p.within ?? null) !== (r.within ?? null)) return false;
    if (p.probe && r.probe !== p.probe) return false;
    const longest = (line) => checks.filter((c) => String(line ?? "").includes(c)).sort((a, b) => b.length - a.length)[0];
    const by = (line) => (/^pr \d+$/.test(r.probe ?? "") ? named(line) === p.check : longest(line) === p.check);
    if (p.head && r.head !== p.head) return false;
    const pr = /^pr \d+$/.test(r.probe ?? "");
    if (p.kind === "refusal") {
      if (!by(r.refusedBy)) return false;
      // A refusal by a check that ran on the head counts only when the record names it required, so that a refusal
      // by a check that is not required does not count (decision 1343 of the goal's thread); a refusal by a rule of
      // the server, as the branch behind main, names no check of its own.
      if (pr && named(r.check) === p.check && named(r.required) !== p.check) return false;
      return !p.code || (r.codes ?? []).includes(p.code);
    }
    if (pr) return named(r.required) === p.check && /· success$/.test(r.required ?? "") && inForceAt(p.within, r.base);
    if (/^step /.test(r.probe ?? "")) return by(named(r.check)) && /· success$/.test(r.check ?? "") && inForceAt(p.within, r.head);
    return false;
  };
  const seen = new Set();
  for (const p of expected) {
    if (seen.has(sig(p))) lacks.push(`${task}: two expected probes that no field of a record tells apart: ${what(p)}`);
    seen.add(sig(p));
  }
  // One record counts for one probe: the records are assigned to the probes as a largest matching, by augmenting
  // paths, never the first record that meets each probe in turn, so that a refusal with several codes of its gate, or
  // a pass that meets several probes, never leaves a probe without a record while an assignment of all of them
  // exists, whatever the order of the records; a probe the largest matching leaves out is named.
  const left = proofs.filter((r) => r.gate === task);
  const fits = expected.map((p) => left.map(meets(p)));
  const holder = new Array(left.length).fill(-1);
  const take = (i, tried) => {
    for (let j = 0; j < left.length; j++) {
      if (!fits[i][j] || tried.has(j)) continue;
      tried.add(j);
      if (holder[j] < 0 || take(holder[j], tried)) {
        holder[j] = i;
        return true;
      }
    }
    return false;
  };
  expected.forEach((p, i) => {
    if (!take(i, new Set())) lacks.push(`${task}: no record of a gate proof in the tree of ${short(head)} for the probe ${what(p)}`);
  });
  return lacks;
}

// A record of a gate proof (D-158): a live probe of a gate on GitHub, a refusal or a pass, of a pull
// request or of a push; the file is <time>-<task>-gate-proof.md, by the task whose gate it probes. The
// result agrees with the kind: a refusal, of a pull request or of a push, was refused, and a pass is an
// ordinary merge through the gate, of a pull request, merged. A kind is one of the two by its own name,
// never by a name every object inherits, such as constructor. A refusal for being behind, whose
// Refused-by names the branch up to date with main, out of date or behind, keeps the base read before
// main moved on and the tip of main after, Main-after, as two commits: a base equal to the tip was read
// after main moved on. A probe of a step of the tool outside a pull request, `step <step>` with no `Within:` (D-270), is a refusal,
// refused, or a pass, passed: an ordinary run of the step; it names the commit it ran on and the step's result.
// A refusal names the codes of its gate its output held on a line Codes:, one written before has none (D-298).
// ont: field.gate-proof.codes
export const PROOF_KINDS = { refusal: "refused", pass: "merged" };
const STEP_KINDS = { refusal: "refused", pass: "passed" };
export function gateProofOf(text, name, { latinOnly = false } = {}) {
  const f = Object.fromEntries(["Gate", "Within", "Kind", "Probe", "Result", "Refused-by", "Head", "Base", "Main-after", "Check", "Run", "Required", "Answer", "Codes", "Merge", "Time"].map((k) => [k, lineOf(text, k)]));
  const pr = f.Probe?.match(/^pr (\d+)$/);
  const push = f.Probe?.match(/^push (\S+)$/);
  // A probe of a step outside a pull request: a step the writer names, such as next (D-270), or the command it ran
  // on a copy of main (D-260).
  // ont: field.gate-proof.within, field.gate-proof.probe
  const step = f.Probe?.match(/^step (\S.*)$/);
  const pair = (v) => /^\S.* · \S+$/.test(v ?? "");
  const runOk = /^\d+ · https:\/\/\S+$/.test(f.Run ?? "");
  const results = ["refused", "merged", "pushed", "passed"];
  const kind = Object.hasOwn(PROOF_KINDS, f.Kind ?? "") ? f.Kind : null;
  const probe = pr ? "pr" : push ? "push" : step ? "step" : null;
  const expected = kind ? (step ? STEP_KINDS : PROOF_KINDS)[kind] : null;
  const behind = f.Kind === "refusal" && /up to date|out of date|\bbehind\b/i.test(f["Refused-by"] ?? "");
  const wrong = [
    !f.Gate && "no gate: the task whose gate was probed",
    f.Gate && !TASK_NAME.test(f.Gate) && `gate ${f.Gate} is not lower-case letters, digits and hyphens`,
    f.Gate && TASK_NAME.test(f.Gate) && !new RegExp(`^\\d{8}T\\d{6}Z-${f.Gate}-gate-proof\\.md$`).test(name) && `the file is not named <time>-${f.Gate}-gate-proof.md`,
    !kind && `kind ${f.Kind ?? "(none)"} is not refusal or pass`,
    !probe && `probe ${f.Probe ?? "(none)"} is not "pr <number>", "push <ref>" or "step <step or command>"`,
    f.Within !== null && !TASK_NAME.test(f.Within) && `within ${f.Within} is not lower-case letters, digits and hyphens: the gate within the task`,
    step && f.Base && !FULL_COMMIT.test(f.Base) && `base ${f.Base} is not a full commit, the tip of main`,
    !results.includes(f.Result) && `result ${f.Result ?? "(none)"} is not refused, merged, pushed or passed`,
    expected && results.includes(f.Result) && f.Result !== expected && `result ${f.Result} disagrees with the kind ${kind}, whose result is ${expected}`,
    kind === "pass" && probe === "push" && "a pass is a merge of a pull request, not a push",
    f.Kind === "refusal" && !f["Refused-by"] && "a refusal names no check or rule that refused it",
    // The codes of the gate its output held (field.gate-proof.codes, D-298): a refusal's alone, each a code; a record
    // written before the line has none and is read as before.
    f.Codes !== null && f.Kind !== "refusal" && "Codes: are a refusal's: the codes of the gate the output held",
    f.Codes !== null && !/^[A-Z][A-Z0-9_]*(?:, [A-Z][A-Z0-9_]*)*$/.test(f.Codes) && `codes ${f.Codes} are not codes separated by ", "`,
    f.Kind === "refusal" && !f.Answer && (step ? "a refusal of a step has no line of diagnostics that refused it" : "a refusal has no answer of GitHub"),
    // A refusal of a step is read by the code of its gate, on its line of diagnostics (D-280).
    step && f.Kind === "refusal" && f.Answer && !/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/.test(f.Answer) && "a refusal of a step names no code of a gate in its answer",
    behind && !f["Main-after"] && "a refusal for being behind has no Main-after: the tip of main read after it moved on",
    f["Main-after"] && !behind && "Main-after is the tip of main of a refusal for being behind, and this record is none",
    f["Main-after"] && !FULL_COMMIT.test(f["Main-after"]) && `main-after ${f["Main-after"]} is not a full commit`,
    behind && f["Main-after"] && f.Base === f["Main-after"] && "the base is the tip of main after it moved on: it was read after main moved, not before",
    f.Kind === "pass" && !step && !FULL_COMMIT.test(f.Merge ?? "") && `a pass has no merge commit in full (${f.Merge ?? "none"})`,
    ...(step
      ? [
          !FULL_COMMIT.test(f.Head ?? "") && `head ${f.Head ?? "(none)"} is not the full commit of main the step ran on`,
          !pair(f.Check) && `check ${f.Check ?? "(none)"} is not "<command> · <result>"`,
          f.Merge && "a probe of a step has no merge",
        ]
      : []),
    ...(pr
      ? [
          !FULL_COMMIT.test(f.Head ?? "") && `head ${f.Head ?? "(none)"} is not a full commit`,
          !FULL_COMMIT.test(f.Base ?? "") && `base ${f.Base ?? "(none)"} is not a full commit`,
          !pair(f.Check) && `check ${f.Check ?? "(none)"} is not "<name> · <result>"`,
          !runOk && `run ${f.Run ?? "(none)"} is not "<number> · <address>"`,
          !pair(f.Required) && `required ${f.Required ?? "(none)"} is not "<name> · <result>"`,
        ]
      : []),
    !realTime(f.Time) && `time ${f.Time ?? "(none)"} is not a UTC time to the second`,
    ...outsideOf(text, latinOnly),
  ].filter(Boolean);
  const record = {
    file: name, gate: f.Gate, within: f.Within, kind: f.Kind, probe: f.Probe, result: f.Result, refusedBy: f["Refused-by"], head: f.Head, base: f.Base, mainAfter: f["Main-after"],
    check: f.Check, run: f.Run, required: f.Required, answer: f.Answer, codes: f.Codes === null ? null : f.Codes.split(", "), merge: f.Merge, time: f.Time,
  };
  return { wrong, record };
}

// The records whose commits do not resolve in the repository (inv.named-commits-resolve, D-145, D-148),
// by the one test of lib.mjs, sorted by what the record proves. Where its meaning rests on the commit, a
// missing one is an error: a record of done cannot be read and binds no acceptance, so the task is not
// done; the round that would end its task, as endingRound says, names a commit on Commits: that is not
// there, and its acceptance is refused for it by endingWhy, in the check, --task and --rounds alike.
// Every other round, and every verdict record, of a review, a run or a judged run, proves what it
// proves without the commit, which a clone made after a rewrite of the history may lack: information,
// "names a commit this clone does not have". The check, --task and --rounds read the records through
// this: the rounds it gives carry the commits of their line Commits: that the repository lacks, as
// missing.
const hexOf = (range) => (range ?? "").split("..").map((c) => c.trim()).filter((c) => /^[0-9a-f]{7,40}$/.test(c));
export const MISSING_COMMIT = "names a commit this clone does not have";
export function resolveRecords(top, { done = [], rounds = [], runs = [], approvals = [] }) {
  const lacks = (c) => !commitResolves(top, c);
  const where = top ? "" : " (the project is not in a Git repository)";
  const kept = done.filter((d) => commitResolves(top, d.commit));
  const marked = rounds.map((r) => ({ ...r, missing: hexOf(r.commits).filter(lacks) }));
  // The round that would end each task, by the records of done as they are written: a record of done
  // whose own commit is missing is an error of its own, and the round that accepts it is held to its
  // commits too, while --task and --rounds, which read only the records that resolve, refuse it.
  const ending = new Set([...new Set(marked.map((r) => r.task))].map((task) => endingRound({ rounds: marked, done, approvals, task })).filter(Boolean));
  const note = (r, commits) => commits.map((c) => `${r.file}: ${MISSING_COMMIT}, ${c}${where}`);
  const runCommit = (r) => [String(r.commit ?? "").replace(/\+working-tree$/, "")];
  return {
    done: kept,
    rounds: marked,
    malformed: unresolvedCommits(top, done, (d) => [d.commit]),
    problems: [...ending].flatMap((r) => r.missing.map((c) => `${r.file}: ${missingWhy(r.task, c)}${where}`)),
    notes: [...marked.filter((r) => !ending.has(r)).flatMap((r) => note(r, r.missing)), ...runs.flatMap((r) => note(r, runCommit(r).filter(lacks)))],
  };
}
const missingWhy = (task, c) => `the round gives the acceptance of the latest record of done of ${task}, and its line Commits: names commit ${c}, which is not in the repository`;

// The round whose clean verdict of acceptance would end a task (D-148): the last round by time of the
// review of its result, clean on merging and in its acceptance, whose acceptance holds for the latest
// record of done by every rule of acceptanceWhy; null when there is none. The question is answered here
// once: resolveRecords holds only this round to the commits of its line Commits:, and endingWhy, which
// --task, --rounds and the check ask through stepNext, refuses its acceptance when one is missing. A
// round with a finding on merging, or one followed by another round, ends nothing, whatever it names.
// Whether it ends its step is the one end of a step, endsStep (derived.next-round, D-153).
export function endingRound({ rounds, done = [], approvals = [], task, statement = null }) {
  const last = taskView({ rounds, done, approvals, task }).results.at(-1);
  return last && endsStep(last, (r) => !acceptanceWhy(r, rounds, done, statement, { approvals, latest: true })) ? last : null;
}
// Why the acceptance of the last round of the review of a task's result does not end the task, or null:
// acceptanceWhy for the latest record of done, then a commit of its line Commits: that the repository
// does not have, as resolveRecords marked it (D-148).
export function endingWhy(r, { rounds, done = [], approvals = [], statement = null }) {
  const why = acceptanceWhy(r, rounds, done, statement, { approvals, latest: true });
  if (why) return why;
  return r.missing?.length ? `its line Commits: names commit ${r.missing.join(", ")}, which is not in the repository` : null;
}

// Two records of one contribution whose intervals overlap, even in part, or that begin in the same
// second, as two equal intervals do, even of no length (inv.contributions-apart, D-118), of one task or
// of two, with the tasks each names. A record that begins after it ends is malformed and never reaches
// here. The check and every task's line of spend read these same pairs (D-124).
export function overlapPairs(rounds, spend) {
  const runs = [
    ...rounds.filter((r) => r.contribution && r.start).map((r) => ({ file: r.file, task: r.task, key: r.contribution.key, start: r.start, end: r.time })),
    ...spend.map((s) => ({ file: s.file, task: s.task, key: s.contribution.key, start: s.start, end: s.end })),
  ];
  const out = [];
  runs.forEach((a, i) =>
    runs.slice(i + 1).forEach((b) => {
      if (a.key === b.key && (a.start === b.start || (a.start < b.end && b.start < a.end)))
        out.push({
          tasks: [a.task, b.task],
          text: `${a.file} (${a.start}–${a.end}${a.task === b.task ? "" : `, task ${a.task}`}) and ${b.file} (${b.start}–${b.end}${a.task === b.task ? "" : `, task ${b.task}`}): one contribution, ${a.key}, over intervals that overlap`,
        });
    }),
  );
  return out;
}
export const overlaps = (rounds, spend) => overlapPairs(rounds, spend).map((p) => p.text);

const ofTask = (rounds, task, step) => byTime(rounds.filter((r) => r.task === task && (!step || r.step === step)));

// The owner's records of a task that approve a version and close every gate before them: his approvals,
// never his answers to a gate, each of which closes the gate of the round it names alone and approves no
// version (D-260). A record with no line Kind: is an approval. A record of corrections is the executor's,
// never the owner's: it approves a version and closes no gate (D-219).
export const ownerApprovals = (approvals, task) => approvals.filter((a) => a.task === task && a.kind !== "gate" && a.kind !== "corrected");
export const corrections = (approvals, task) => approvals.filter((a) => a.task === task && a.kind === "corrected");
export const answeredRounds = (approvals, task) => new Set(approvals.filter((a) => a.task === task && a.kind === "gate" && a.round).map((a) => a.round));
// The owner's latest answer to the gate of each round of a task, by time: of several answers to one gate the
// latest decides (D-211); and the rounds whose latest answer carries the outcome merge as is.
// ont: field.owner-approval.outcome
export function gateAnswers(approvals, task) {
  const latest = new Map();
  for (const a of approvals.filter((x) => x.task === task && x.kind === "gate" && x.round).sort(byTimeFile)) latest.set(a.round, a);
  return latest;
}
export const acceptedRounds = (approvals, task) => new Map([...gateAnswers(approvals, task)].filter(([, a]) => a.outcome === "merge as is"));
// The rounds of the review of a task's result over which its ceiling is counted (rule.rounds-converge,
// D-210): every round of the step, whatever version each read, after its last end before the last round, a
// round that ended it or a record of done that ended a range of fixes; the owner's approvals restart nothing.
export function ceilingRounds({ rounds, task, ends = [], held = () => true }) {
  const every = ofTask(rounds, task, "result-review");
  const last = every.at(-1);
  const times = [...ends.map((e) => e.time), ...every.filter((r) => r !== last && endsStep(r, held)).map((r) => r.time)].filter((t) => !last || t < last.time).sort();
  const from = times.at(-1) ?? null;
  return every.filter((r) => from === null || r.time > from);
}

// The rule derived.approval (D-219, D-260) is its forms in the ontology, which approach.json carries with the tool, as
// it does derived.task-next (D-305): the code below only reads the records of a task into the collections the forms
// read, review-rounds, round-findings and approval-events, in their order, and evaluates the forms on them; it holds
// no condition of the rule. Read once, at the first call.
// ont: derived.approval, derived.last-approval-event, derived.event-hash, derived.full-before, derived.finding-holds, derived.round-approves, ent.approval-event, ent.round-finding, ent.statement-correction, edge.statement-correction.statement
let approvalRead = null;
export const approvalForms = () => {
  if (approvalRead) return approvalRead;
  const text = readOwnData("approach.json");
  const rule = text === null ? null : JSON.parse(text).approval;
  if (!rule) throw new Error("approach.json next to the tool carries no rule derived.approval: copy it with the tool");
  return (approvalRead = readFormSet(rule.forms));
};
const callApproval = (id, args, state) => {
  const forms = approvalForms();
  return evalForm(forms.get(id), args, { state, forms });
};
// The reader of records (D-305): the rounds of the review of a task's statement, the round asked about among them, with
// their findings, and the events of approval of the task in their order; each record keeps the code's object it reads.
const ruleOf = (r) => (!r?.oneReview ? null : r.goalStatement ? GOAL_REVIEW : ONE_REVIEW);
function approvalState(rounds, task, approvals = [], also = null) {
  const st = ofTask(rounds, task, "statement-review");
  if (also && !st.includes(also)) st.push(also);
  const ids = new Map(st.map((r, i) => [r, `review-round:${i}`]));
  const reviewRounds = st.map((r) => ({ id: ids.get(r), task: r.task ?? null, step: r.step ?? null, narrow: Boolean(r.narrow), number: r.number ?? null, time: r.time ?? null, "approval-rule": r.step === "statement-review" ? ruleOf(r) : null, statement: r.statementHash || null, of: r }));
  const findings = st.flatMap((r) => [...r.findings, ...(r.acceptance?.findings ?? [])].map((x) => ({ round: ids.get(r), class: x.cls ?? null, "of-change": Boolean(x.ofChange), filed: Boolean(x.filed), suggestion: Boolean(x.suggestion), fixable: Boolean(x.fixable), of: x })));
  const events = [
    ...ofTask(rounds, task, "statement-review").map((r) => ({ kind: "round", time: r.time, hash: r.statementHash || null, round: ids.get(r), of: { round: r, file: r.file, gatePaths: r.gatePaths ?? null } })),
    ...ownerApprovals(approvals, task).map((a) => ({ kind: "approval", time: a.time, hash: a.statementHash || null, round: null, of: { approval: a, file: a.file, gatePaths: a.gatePaths ?? null } })),
    ...corrections(approvals, task).map((a) => ({ kind: "corrected", time: a.time, hash: a.statementHash || null, round: null, of: { correction: a, file: a.file, gatePaths: a.gatePaths ?? null } })),
  ]
    .map((e, i) => ({ ...e, i }))
    .sort((a, b) => a.time.localeCompare(b.time) || (a.kind === b.kind ? a.i - b.i : a.kind === "round" ? -1 : b.kind === "round" ? 1 : a.i - b.i))
    .map((e, seq) => ({ ...e, id: `approval-event:${seq}`, task, time: e.time ?? null, seq }));
  return { state: { "review-rounds": reviewRounds, "round-findings": findings.map((f, i) => ({ id: `round-finding:${i}`, ...f })), "approval-events": events }, ids };
}
// What each event is in the code: its kind, time, the version it approves by derived.event-hash, its record, its gate paths.
const eventOf = (e, state) => ({ kind: e.kind, time: e.time, hash: callApproval("derived.event-hash", [e], state), i: e.i, ...e.of });

// The rule of one review (D-219): a round of the review of a statement written since, with Approval-rule:
// one-review; a round without it reads as it did.
// ont: derived.approval, derived.statement-kind, field.review-round.approval-rule
export const oneReview = (r) => Boolean(r?.oneReview) && r.step === "statement-review";
// The full round of a goal's statement a narrow round follows (derived.full-before).
export function fullBefore(rounds, r) {
  const { state, ids } = approvalState(rounds, r.task, [], r);
  return callApproval("derived.full-before", [state["review-rounds"].find((x) => x.id === ids.get(r))], state)?.of ?? null;
}
// The findings of the change that hold the approval of a round (derived.finding-holds, D-219, D-220).
export function holdingFindings(rounds, r) {
  const { state, ids } = approvalState(rounds, r.task, [], r);
  return state["round-findings"].filter((f) => f.round === ids.get(r) && callApproval("derived.finding-holds", [f], state)).map((f) => f.of);
}
export const holdingFixes = (rounds, r) => [...new Set(holdingFindings(rounds, r).filter((x) => x.fixable).map((x) => x.cls))];
export const questionsOf = (rounds, r) => holdingFindings(rounds, r).filter((x) => !x.fixable);
// Whether a round of the review of a statement approves the version it read (derived.round-approves, D-219).
export function roundApproves(rounds, r) {
  const { state, ids } = approvalState(rounds, r.task, [], r);
  return callApproval("derived.round-approves", [state["review-rounds"].find((x) => x.id === ids.get(r))], state) === true;
}

// The events that give or withdraw an approval of a task's statement, in their order, each with the version it
// approves by derived.event-hash and the gate paths its version allows, its line Gate-paths:, or null (D-121, D-260).
export function approvalEvents(rounds, task, approvals = []) {
  const { state } = approvalState(rounds, task, approvals);
  return state["approval-events"].map((e) => eventOf(e, state));
}

// The hash of the version under the approval in force (derived.approval, D-121), at a time or now (D-117).
export function approvedHash(rounds, task, before = null, approvals = []) {
  return approvalInForce(rounds, task, before, approvals)?.hash ?? null;
}
// The event of the approval in force, with the gate paths it allows (D-260), or null.
export function approvalInForce(rounds, task, before = null, approvals = []) {
  const { state } = approvalState(rounds, task, approvals);
  const e = callApproval("derived.approval", [task, before], state);
  return e ? eventOf(e, state) : null;
}

// The task view (D-152): the one place every reader of a task takes its records of the result from, the
// branches of its next action, the acceptance, the round that ends it and the commits it
// is held to, the lines of --task and done.mjs through taskNext; none
// reads the task's rounds of the result or records of done whole. Its current version is the version of
// the approval in force, or, while a later round withdraws it, the version last approved; its window starts at the first of the events at the end of the history that
// approve that version, a clean round of the statement or a record of the owner's approval. A record is
// the view's by its own Statement-hash and its time both (inWindow), never by time alone: every other
// round of the result and record of done of the task is in others, of another version or of an earlier
// window, which --task lists as not read and which count only for the numbers of rounds and the spend.
// A record of another version after the start is late (lateRecords) and never reaches here, so the
// others are records of earlier windows. With no version ever approved, as for a task recorded before
// D-106, every record is read and window is null.
// With before, the view as it stood at that time, from the records before it.
export const inWindow = (rec, w) => Boolean(w) && rec.statementHash === w.hash && rec.time > w.from;
// ont: derived.window-last-approved, derived.window-break, derived.window-start
export function taskView({ rounds, done = [], approvals = [], task, before = null }) {
  const at = (x) => before === null || x.time < before;
  const results = ofTask(rounds, task, "result-review").filter(at);
  const records = done.filter((d) => d.task === task && at(d)).sort((a, b) => a.time.localeCompare(b.time));
  const { state } = approvalState(rounds, task, approvals);
  const evaluate = (id, ...args) => callApproval(id, args, state);
  const last = evaluate("derived.window-last-approved", task, before);
  if (!last) return { window: null, results, done: records, others: [] };
  const hash = evaluate("derived.event-hash", last);
  const previous = evaluate("derived.window-break", last, hash);
  const first = evaluate("derived.window-start", task, previous?.seq ?? -1);
  const window = { hash, from: first.time, inForce: Boolean(evaluate("derived.approval", task, before)) };
  const own = (x) => inWindow(x, window);
  return {
    window,
    results: results.filter(own),
    done: records.filter(own),
    others: [...results, ...records].filter((x) => !own(x) && x.statementHash).sort((a, b) => a.time.localeCompare(b.time)),
  };
}

// The commit a round reviewed: the commit of its line Commits:, or the last of its range.
export const reviewedCommit = (r) => {
  const c = (r.commits ?? "").split("..").at(-1).trim();
  return /^[0-9a-f]{7,40}$/.test(c) ? c : null;
};

// The range of fixes after the narrow round (rule.fixes-held-by-tests, D-164, D-165): the one function
// that --task, --rounds, done.mjs, --review, the check's current records and merge-gate.mjs records-only
// ask. It rests only on records that exist: in the rounds of the review of the result that the step
// compares, after a round C with Condition: holds, the last round, the narrow round, when it does not end
// the step; it starts after the commit that round reviewed, and ends at the commit of the first record of
// done of the window after it on another commit, every check of it passed and, where the statement's file
// is given, its commands the file's, or, while there is none, at head: the working copy's HEAD, for
// done.mjs the commit it records done on. The state of the narrow round's verdict of acceptance is read
// by the records as they were when it was given (inv.acceptance-after-done). null off the path.
// ont: rule.fixes-held-by-tests
export function fixesRange({ rounds, done = [], approvals = [], task, head = null, statement = null }) {
  const { all, held, view, answered } = resultWindow({ rounds, done, approvals, task });
  const last = all.at(-1);
  if (!last) return null;
  // The window of the last round: the rounds after the end of the step before it (derived.step-end).
  const before = stepEnds({ all, done: view.done, held, answered }).filter((e) => e.time < last.time).at(-1);
  const window = all.filter((r) => !before || r.time > before.time);
  const at = window.findIndex((r) => r.condition);
  if (at < 0 || at === window.length - 1) return null;
  if (endsStep(last, (r) => !endingWhy(r, { rounds, done, approvals, statement }))) return null;
  const from = reviewedCommit(last);
  const why = last.acceptance ? acceptanceWhy(last, rounds, done, null, { approvals }) : null;
  const ran = (d) => d.checks.every((c) => c.result === "pass") && (!statement || sameCommands(d, statement));
  const ends = from ? (view.done.find((d) => d.time > last.time && !d.commit.startsWith(from) && ran(d)) ?? null) : null;
  return { task, c: window[at], narrow: last, from, acceptance: !last.acceptance ? "missing" : why ? "refused" : "held", why, done: ends, end: ends ? ends.commit : head };
}
// The ends of the step of the review of a task's result, in their order (derived.step-end, D-187): the one
// function --task, done.mjs, the guard, the brief, the window of stagnation and the windows of the verdicts
// of the record of a round read, through stepNext, fixesRange and roundWindow. From the start of the
// window, or the end before, the step ends at the first of: a round that ended it, held by the records as
// they were when it was given (endsStep); or, after a round C with Condition: holds and the narrow round
// right after it that did not end it, the first record of done after that narrow round on another commit,
// every check of it passed, which ends the range of fixes, when no answer of the owner to the gate of that
// narrow round names it, answered: the record of done of the one round his answer gives ends nothing, so that
// round counts in the ceiling (D-212, D-215). The step's end is the last of them.
// ont: derived.step-end
export function stepEnds({ all, done = [], held = () => true, answered = new Set() }) {
  const ends = [];
  let from = null;
  for (;;) {
    const win = all.filter((r) => from === null || r.time > from);
    if (!win.length) break;
    const i = win.findIndex((r) => endsStep(r, held));
    const c = win.findIndex((r) => r.condition);
    let end = i >= 0 ? { kind: "round", time: win[i].time, commit: reviewedCommit(win[i]), file: win[i].file, round: win[i] } : null;
    if (c >= 0 && c + 1 < win.length && (i < 0 || i > c + 1)) {
      const n = win[c + 1];
      const f = answered.has(n.file) ? null : reviewedCommit(n);
      const d = f ? done.filter((x) => x.time > n.time && !x.commit.startsWith(f) && x.checks.every((k) => k.result === "pass")).sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file))[0] : null;
      if (d && (!end || d.time < end.time)) end = { kind: "done", time: d.time, commit: d.commit, file: d.file, done: d, narrow: n };
    }
    if (!end) break;
    ends.push(end);
    from = end.time;
  }
  return ends;
}
// Whether a commit a record names is the commit of an end, either given in full or abbreviated.
const sameCommit = (a, b) => Boolean(a && b) && (a.startsWith(b) || b.startsWith(a));
// The end of the step of a task's result and the window that is open after it, or that the last end closed
// (derived.step-end, rule.round-verdicts): the rounds after the end before the last one, up to that last end.
export function roundWindow({ rounds, done = [], approvals = [], task }) {
  const { all, held, view, answered } = resultWindow({ rounds, done, approvals, task });
  const ends = stepEnds({ all, done: view.done, held, answered });
  return { all, ends, end: ends.at(-1) ?? null, view };
}

// The checks of the record of a round (rule.round-verdicts, D-187), whose verdicts the reviewer of the next
// round gives on the rounds before it in the open window of the step.
// The check that each finding says whom it would mislead or which check it would break joins them, so that the
// reviewer of the next round judges the findings of the round before it (rule.findings-mislead, D-292).
export const FINDINGS_CHECK = "check.agent-rules.findings-that-matter";
export const ROUND_CHECKS = ["check.review-round.filed-right", "check.review-round.whole-class", FINDINGS_CHECK];
export const CAUSE_ROUND_CHECK = CAUSE_CHECK;
// The open window of a step of a task (rule.round-verdicts): its rounds after the end of the step, by
// stepEnds for the result, by the last clean round for the statement, and after the owner's last approval;
// from is the time it opens at, or null.
export function openWindow({ rounds, done = [], approvals = [], task, step }) {
  if (step === "result-review") {
    const w = roundWindow({ rounds, done, approvals, task });
    const from = w.end?.time ?? null;
    return { rounds: w.all.filter((r) => from === null || r.time > from), from };
  }
  const since = ownerApprovals(approvals, task).map((a) => a.time).sort().at(-1) ?? null;
  const of = ofTask(rounds, task, "statement-review").filter((r) => since === null || r.time > since);
  const end = of.filter((r) => endsStep(r)).at(-1);
  const from = [since, end?.time].filter(Boolean).sort().at(-1) ?? null;
  return { rounds: of.filter((r) => from === null || r.time > from), from };
}
// A round with a finding of the change, filed or not, which the next round's verdicts of the record of a
// round look back at.
export const hasFindings = (r) => [...r.findings, ...(r.acceptance?.findings ?? [])].some((x) => x.ofChange);
// The findings of the last round of a window, which no next round judges: a narrow round of the result with
// findings, the last round of the window, gets the verdict of the check of findings that matter after its
// record, given before the merge, on a verdict of the one issue or on its own (rule.findings-mislead, D-292).
// A record is of that round only when it was given on the round's own diff: after the round, Base: the
// commit the round reviewed, at the check's current stamp when it is known, and never a carry, which was
// given on another diff; the latest such record decides, and only a pass judges the findings. A record of
// another round, base or stamp, or a fail or a not-run, judges nothing of them.
// The round whose findings wait for that verdict, with the latest record of it (verdict: a fail or a not-run,
// or null), or null.
// ont: rule.findings-mislead
export function unjudgedFindings(win, runs, { stamp = null, resolve = null } = {}) {
  const last = win.filter((r) => r.step === "result-review").sort((a, b) => a.time.localeCompare(b.time)).at(-1);
  if (!last || !last.narrow || !hasFindings(last)) return null;
  const reviewed = reviewedCommit(last);
  const same = (a, b) => {
    if (!a || !b) return false;
    if (resolve) return Boolean(resolve(a)) && resolve(a) === resolve(b);
    const [x, y] = [String(a), String(b)];
    return Math.min(x.length, y.length) >= 7 && (x.startsWith(y) || y.startsWith(x));
  };
  const of = runs
    .filter((x) => x.check === FINDINGS_CHECK && x.time > last.time && !x.carried && same(x.base, reviewed) && (!stamp || x.stamp === stamp))
    .sort((a, b) => a.time.localeCompare(b.time) || String(a.file).localeCompare(String(b.file)));
  const verdict = of.at(-1) ?? null;
  return verdict?.verdict === "pass" ? null : { ...last, verdict };
}
// The failed analyses of the cause a window leaves pending, by the one derivation both the writer of the next
// brief and the guard read (rule.round-verdicts, D-187, D-188, D-190). A fail counts when it is the latest
// verdict of the check given for its round, between that round's brief and its record, the round asking for
// it on Round-checks:, so that a verdict of another task, or one given before the rule, is read as before and
// asks nothing. The latest verdict of the check after the fail decides it, of any kind, given for a round of
// the window or, outside a round, of the one issue (ofIssue), up to until: only a pass on a corrected
// analysis decides it, of a round whose Cause: is another than the failed round's, or of the issue, whose
// evidence names the hash of another analysis; a later fail, a not-run or a not-applicable leaves it failed.
// Only a verdict given is read, never a carry, which the writer refuses for this check: a carried pass was
// given on another analysis than the Cause: of the round it would reach, so it decides nothing (D-191, D-192).
// A verdict is of a round only when that round's brief named an analysis, on Cause:: a verdict of the check in
// a round with no Cause:, listed by its diff alone, read no analysis, and neither clears nor reopens a failed
// one (D-193).
// Each pending fail with its round, the latest verdict after it, and the hash of the analysis it failed.
export function causeFailures(runs, windowRounds = [], { ofIssue = () => false, until = "9999" } = {}) {
  const spanOf = (x) => windowRounds.find((r) => r.cause && r.briefTime && x.time >= r.briefTime && x.time <= r.time);
  const of = runs
    .filter((x) => x.check === CAUSE_ROUND_CHECK && !x.carried && x.time <= until && (spanOf(x) || ofIssue(x)))
    .sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file));
  const pending = [];
  for (const r of windowRounds.filter((r) => r.briefTime && (r.roundChecks ?? []).includes(CAUSE_ROUND_CHECK))) {
    const v = of.filter((x) => spanOf(x) === r).at(-1);
    if (v?.verdict !== "fail") continue;
    const last = of.filter((x) => x.time > v.time).at(-1) ?? null;
    const at = last && spanOf(last);
    const corrected = last?.verdict === "pass" && (at ? Boolean(at.cause) && at.cause !== r.cause : [...String(last.evidence ?? "").matchAll(/\b[0-9a-f]{64}\b/g)].some((m) => m[0] !== r.cause));
    if (!corrected) pending.push({ run: v, round: r, last, analysis: r.cause ?? null });
  }
  return pending;
}
// The latest pending fail of the analysis of the cause in the window, by causeFailures, with the hash of the
// analysis it failed, which the next brief may not give again; null when none is pending.
export function failedCause(runs, windowRounds = [], opts = {}) {
  const f = causeFailures(runs, windowRounds, opts).sort((a, b) => a.run.time.localeCompare(b.run.time) || a.run.file.localeCompare(b.run.file)).at(-1);
  return f ? { ...f.run, analysis: f.analysis } : null;
}

// Whether a record of done ran exactly the statement's commands of done, in their order (D-123).
const sameCommands = (d, statement) => {
  const ran = d.checks.map((c) => c.command);
  const want = statement.doneWhen ?? [];
  return ran.length === want.length && ran.every((c, i) => c === want[i]);
};
// The rounds of the review of a task's result that its step compares (D-152): those of the task view
// after the owner's last approval and the start of the window, and whether an earlier round's acceptance
// held, by the records as they were when it was given. stepNext and fixesRange read them alike.
function resultWindow({ rounds, done = [], approvals = [], task }) {
  const ownerSince = ownerApprovals(approvals, task).map((a) => a.time).sort().at(-1) ?? null;
  const view = taskView({ rounds, done, approvals, task });
  const since = view.window ? [ownerSince, view.window.from].filter(Boolean).sort().at(-1) : ownerSince;
  const all = byTime(view.results).filter((r) => since === null || r.time > since);
  return { all, held: (r) => !acceptanceWhy(r, rounds, done, null, { approvals }), view, answered: answeredRounds(approvals, task) };
}
// The rounds the ceiling of the review of a task's result is counted over (rule.rounds-converge, D-215): the
// one range stepNext, and through it --task, --rounds, round.mjs brief and done.mjs, and approve.mjs read,
// every round of the step after its last end by stepEnds, whatever version each read; with upTo, as the
// records stood at that time.
export function countedRounds({ rounds, done = [], approvals = [], task, upTo = null }) {
  const at = (x) => upTo === null || x.time <= upTo;
  const [r, d, a] = [rounds.filter(at), done.filter(at), approvals.filter(at)];
  const { all, held, view, answered } = resultWindow({ rounds: r, done: d, approvals: a, task });
  return ceilingRounds({ rounds: r, task, ends: stepEnds({ all, done: view.done, held, answered }), held });
}
// Whether a verdict record given on commit is held by a range of fixes (rule.fixes-held-by-tests, D-165):
// its commit, with no "+working-tree", comes after the commit the narrow round reviewed and is in the
// range's end, and, once a record of done ends the range, the working tree holds that end's files outside
// the directories of records given, so that a stamp changed since was changed by a fix of the range. A Git
// command that fails holds nothing.
export function heldByFixes(top, range, commit, recordDirs = []) {
  const c = String(commit ?? "").replace(/\+working-tree$/, "");
  if (!top || !range?.from || !range.end || !/^[0-9a-f]{7,40}$/.test(c)) return false;
  const git = (...a) => spawnSync("git", ["-C", top, ...a], { encoding: "utf8", env: gitEnv() });
  const ancestor = (a, b) => git("merge-base", "--is-ancestor", a, b).status === 0;
  const full = (x) => git("rev-parse", "--verify", "--quiet", `${x}^{commit}`).stdout.trim();
  if (!full(c) || full(c) === full(range.from) || !ancestor(range.from, c) || !ancestor(c, range.end)) return false;
  if (!range.done) return true;
  const diff = git("diff", "--no-renames", "--name-only", "-z", range.end, "--", ".", ...recordDirs.map((d) => `:!${d}`));
  return diff.status === 0 && diff.stdout === "";
}

// Why a verdict of acceptance is refused, or null (inv.acceptance-after-done, D-117): it follows the
// record of done, which follows the approval in force; the acceptance, the record and that approval
// name one version of the statement, the approval is still in force when the acceptance is given, the
// record's commit is the one the round reviewed, and, when the statement's file is given, its version
// is the file's and the record's commands are exactly its commands of done (D-123).
// With latest, as the state of a task reads it, the acceptance must be of the latest record of done: a
// record of done made after it, of a newer result, has no acceptance of its own yet (D-128).
export function acceptanceWhy(r, rounds, done, statement = null, { approvals = [], latest = false } = {}) {
  // The records of done are read through the task view (D-152): the record an acceptance is of is the
  // latest of the view as it stood when it was given, and, with latest, it must be the latest of the view
  // now; a record of another version or of an earlier window stands for neither. Only where the view has
  // none is the latest record before the acceptance named, so that the refusal says why.
  const records = done.filter((d) => d.task === r.task).sort((a, b) => a.time.localeCompare(b.time));
  const then = taskView({ rounds, done, approvals, task: r.task, before: r.time });
  const before = (then.window && then.done.at(-1)) || records.filter((d) => d.time < r.time).at(-1);
  const reviewed = reviewedCommit(r);
  if (!records.length) return "there is no record of done";
  if (!before) return "it was given before the record of done was made";
  const now = taskView({ rounds, done, approvals, task: r.task });
  const newest = now.window ? now.done.at(-1) : records.at(-1);
  if (latest && newest && newest !== before) return `the record of done ${newest.file}, of commit ${newest.commit.slice(0, 7)}, was made after it and has no acceptance of its own`;
  if (latest && !newest) return `the record of done ${before.file} is not of the version approved now`;
  if (before.checks.some((c) => c.result !== "pass")) return `the record of done ${before.file} has a check that failed`;
  if (r.statementHash !== before.statementHash) return `it names another version of the statement than the record of done ${before.file}`;
  if (approvedHash(rounds, r.task, before.time, approvals) !== before.statementHash) return `the record of done ${before.file} was made with no approval in force for its version of the statement`;
  if (approvedHash(rounds, r.task, r.time, approvals) !== before.statementHash) return "no approval is in force for that version of the statement";
  // The record of done and the acceptance are of one window of that version: a record made before its
  // approval was withdrawn and given again is not this window's (D-152).
  if (!inWindow(before, then.window)) return `the record of done ${before.file} was made before the approval in force when the acceptance was given, which a later round withdrew and gave again`;
  if (!reviewed) return "the round names no commit it reviewed (Commits:)";
  if (!before.commit.startsWith(reviewed)) return `the record of done ${before.file} is of commit ${before.commit.slice(0, 7)}, not of the commit the round reviewed, ${reviewed.slice(0, 7)}`;
  if (statement?.hash && statement.hash !== before.statementHash) return `the statement's file is version ${statement.hash.slice(0, 12)}, not the version ${before.statementHash.slice(0, 12)} the record of done names`;
  const ran = before.checks.map((c) => c.command);
  const want = statement ? (statement.doneWhen ?? []) : null;
  if (want && (ran.length !== want.length || ran.some((c, i) => c !== want[i])))
    return `the commands of the record of done ${before.file}, ${ran.map((c) => `"${c}"`).join(", ")}, are not the statement's commands of done, ${want.map((c) => `"${c}"`).join(", ") || "none"}`;
  return null;
}

// Why each verdict of acceptance is refused (inv.acceptance-after-done).
export function acceptanceProblems(rounds, done, approvals = []) {
  const out = [];
  for (const r of rounds.filter((x) => x.acceptance)) {
    const why = acceptanceWhy(r, rounds, done, null, { approvals });
    if (why) out.push(`${r.file}: acceptance of ${r.task} refused: ${why}`);
  }
  return out;
}

// The latest record of done of a task, whatever follows it.
export const latestDone = (done, task) => done.filter((d) => d.task === task).sort((a, b) => a.time.localeCompare(b.time)).at(-1) ?? null;

// A task's spend from its records of rounds and of spend (derived.spend-line, D-209): the new input and the
// output summed, cached tokens not summed, with how many contributions give them; no limit. Records of one
// contribution that overlap would count it twice: the spend is not summed at all, and conflict names each
// pair of every task's records that involves this task (D-118, D-124); the check fails on them.
export function taskSpend({ rounds, spend, task }) {
  const parts = [...rounds.filter((r) => r.task === task), ...spend.filter((s) => s.task === task)];
  const conflict = overlapPairs(rounds, spend)
    .filter((p) => p.tasks.includes(task))
    .map((p) => p.text);
  if (conflict.length) return { used: null, conflict, known: 0, parts: parts.length };
  const sum = (k) => parts.reduce((a, p) => a + (p.tokens[k] ?? 0), 0);
  const known = parts.filter((p) => p.tokens.new !== null && p.tokens.out !== null).length;
  return { used: { newInput: sum("new"), output: sum("out") }, conflict: [], known, parts: parts.length };
}
// Numbers are written one way wherever the tool writes or compares them (D-144).
export const num = (n) => String(n);
// The line of spend from the records (derived.spend-line, D-209).
export const recordSpendLine = (task, b) =>
  b.conflict.length
    ? `SPEND ${task}: the spend cannot be summed, ${b.conflict.length} pair${b.conflict.length > 1 ? "s" : ""} of records of one contribution overlap: ${b.conflict.join("; ")}`
    : `SPEND ${task}: from the records: new input ${num(b.used.newInput)}, output ${num(b.used.output)}; known for ${b.known} of ${b.parts} contributions`;

// The next round of one step of a task, as --task and --rounds both give it (D-123): derived.next-round,
// with a clean verdict of acceptance that does not hold read as refused.
// A record of the owner's approval after the last round of the review of the statement ends that step
// (D-121); a verdict of acceptance holds only for the latest record of done (D-128).
// The owner's last record of approval for the task ends both steps (D-152): the rounds before it are not
// read by the branches of derived.next-round, so a question it answered is lifted.
// acceptTasks: the tasks the configuration lists under the goal enforcement, or null, within which alone the
// outcomes offer the option merge as is (D-211, D-213).
// The transitions a step gives of its own before derived.next-round (concept.transition, inv.transitions-listed):
// the ends of the review of a statement, no approval in force for the review of the result, the first round of a
// version, a new result after the end of the step, and the machine of rounds for the rest. stepNext gives no
// outcome this list does not hold.
// ont: concept.transition, inv.transitions-listed
export const STEP_TRANSITIONS = [
  { branch: "owner's approval", outcome: "clean", when: "the last event of the approval of the statement is the owner's record of approval", to: "the review of the statement ends, the version approved", holds: { codes: ["WORK_BEFORE_APPROVAL"] } },
  { branch: "corrections", outcome: "clean", when: "the last event of the approval of the statement is the record of the corrections of a round of one review", to: "the review of the statement ends, the corrected version approved", holds: { codes: ["WORK_BEFORE_APPROVAL", "SEAL_MISSING"] } },
  { branch: "one review", outcome: "clean", when: "the last round of the statement is of the rule of one review and approves the version it read", to: "the review of the statement ends, that version approved", holds: { codes: ["WORK_BEFORE_APPROVAL"] } },
  { branch: "one review", outcome: "narrow", when: "the last round of a goal's statement is its full round and approves nothing", to: "the narrow round of the goal's statement, which checks only that the findings of the full round went in", holds: { codes: ["WORK_BEFORE_APPROVAL"] } },
  { branch: "one review", outcome: "corrected", when: "the last round of a task's statement, or a goal's narrow round, is of the rule of one review and approves nothing", to: "its fixes made in the file, then the record of corrections, which approves the corrected version; no second round", holds: { codes: ["WORK_BEFORE_APPROVAL", "SEAL_MISSING"] } },
  { branch: "no approval in force", outcome: "no-approval", when: "rounds of the result exist, and no version of a task read by versions is approved in force", to: "no work on the result: the review of the statement first", holds: { codes: ["WORK_BEFORE_APPROVAL"] } },
  { branch: "first of a version", outcome: "question", when: "no round of the result has read the version in force yet, and the outcomes of the last round before it are due", to: "the outcome of each finding left of that round; the approval of the version gives no round", holds: { codes: ["TASK_NOT_DONE"] } },
  { branch: "first of a version", outcome: "full", when: "no round of the result has read the version in force yet, and the ceiling counted over the rounds before it leaves a full round", to: "a full round of the review of the result of that version", holds: { codes: ["TASK_NOT_DONE"] } },
  { branch: "first of a version", outcome: "narrow", when: "no round of the result has read the version in force yet, and the ceiling counted over the rounds before it leaves only a narrow round", to: "a narrow round of the review of the result of that version", holds: { codes: ["TASK_NOT_DONE"] } },
  { branch: "new result", outcome: "narrow", when: "a record of done made after the end of the step, on another commit than the one that step accepted", to: "one narrow round on it, whose clean verdict ends the step again", holds: { codes: ["TASK_HEAD_UNREVIEWED", "VERDICT_MISSING"] } },
  { branch: "rounds", outcome: "next round", when: "none of the above: the rounds of the step decide", to: "what derived.next-round gives on the rounds of the step: its transitions", holds: { codes: ["TASK_NOT_DONE"] } },
];
export function stepNext(args) {
  const r = stepNextOf(args);
  return { ...r, stepOutcome: checkTransition(STEP_TRANSITIONS, "the step", r.stepBranch, r.stepBranch === "rounds" ? "next round" : r.next) };
}
function stepNextOf({ rounds, done = [], approvals = [], task, step, statement = null, gatesFrom = null, head = null, tickets = [], acceptTasks = null }) {
  const all = ofTask(rounds, task, step);
  // The owner's last approval closes gates and starts the comparison of the statement's rounds; the
  // review of the result starts at its version window, which that approval may have opened (D-152).
  // His answer to a gate closes that gate alone, and starts no comparison (D-260).
  const ownerSince = ownerApprovals(approvals, task).map((a) => a.time).sort().at(-1) ?? null;
  const answered = answeredRounds(approvals, task);
  const view = taskView({ rounds, done, approvals, task });
  const window = step === "result-review" ? view.window : null;
  const since = window ? [ownerSince, window.from].filter(Boolean).sort().at(-1) : ownerSince;
  // The rounds of the review of the result are the window's, by version and time; the numbers go on over
  // every round of the step (D-152).
  const of = step === "result-review" ? view.results : all;
  // An open gate holds the whole task, both steps, until the owner's newer approval (D-152).
  const gates = openGatesBy({ rounds, done, approvals, task, gatesFrom });
  const held = (r) => !acceptanceWhy(r, rounds, done, null, { approvals });
  // The range of fixes after the narrow round, by the one function that reads it (D-164), its end before
  // done head, the working copy's HEAD, as for every other reader of it.
  const fixes = step === "result-review" ? fixesRange({ rounds, done, approvals, task, statement, head }) : null;
  // The ends of the step (derived.step-end, D-187): the window of the last round starts after the end before
  // it, and a record of done of the window made after the last end on another commit is a new result,
  // whose next action is one narrow round on it.
  const seen = step === "result-review" ? byTime(of).filter((r) => since === null || r.time > since) : [];
  const ends = step === "result-review" ? stepEnds({ all: seen, done: view.done, held, answered }) : [];
  const lastRound = seen.at(-1);
  const windowFrom = step !== "result-review" ? undefined : lastRound ? (ends.filter((e) => e.time < lastRound.time).at(-1)?.time ?? null) : null;
  // The ceiling of the review of the result, counted over every version since the last end (D-210), and the
  // owner's answers with the outcome merge as is, with the tickets for later they read (D-211).
  const ceiling = step === "result-review" ? countedRounds({ rounds, done, approvals, task }) : undefined;
  const accepted = step === "result-review" ? acceptedRounds(approvals, task) : new Map();
  const acceptable = (acceptTasks ?? []).includes(task);
  const go = () => ({ stepBranch: "rounds", ...nextRound(of, { numbered: all, since, gateSince: ownerSince, held, gate: gates.notFixable, answered, fixes, gatesFrom, windowFrom, ceiling, accepted, tickets, acceptable, refused: (r) => endingWhy(r, { rounds, done, approvals, statement }) }) });
  if (gates.notFixable.length) return go();
  if (step === "statement-review") {
    const last = approvalEvents(rounds, task, approvals).at(-1);
    if (last?.kind === "approval") return { next: "clean", stepBranch: "owner's approval", say: `the owner approved version ${last.hash.slice(0, 12)} (${last.file})` };
    if (last?.kind === "corrected") return { next: "clean", stepBranch: "corrections", say: `the corrections of ${last.correction.round} approve version ${last.hash.slice(0, 12)} (${last.file})` };
    // A round of the rule of one review approves its version or is followed by derived.statement-next,
    // never by the branches of derived.next-round (D-219).
    if (last?.kind === "round" && oneReview(last.round)) return { stepBranch: "one review", ...(last.hash ? { next: "clean", say: `${last.file} approves version ${last.hash.slice(0, 12)}` } : statementNext({ rounds, task, round: last.round })) };
  }
  // Work on the result goes on only under an approval in force, as --task says (rule.work-under-approval):
  // a later round of the statement with findings withdraws even the owner's approval. A task none of
  // whose records names a version reads as it did (byVersion).
  if (step === "result-review" && all.length && byVersion({ rounds, done, approvals, task }) && !approvedHash(rounds, task, null, approvals)) return { next: "no-approval", stepBranch: "no approval in force", say: NO_APPROVAL };
  // An earlier round's acceptance held when it held by the records as they were when it was given, for
  // the version the round read: no statement is given to it, so --task, with a file of a later version,
  // and --rounds, with none, find the same end of the step (D-152). Only the last round, which would end
  // the task now, is held to the file --task is given (D-123).
  // The first round of the result of a version whose window no round has read yet (D-210, D-213): the ceiling
  // is counted over the rounds of the step before it, whatever version each read, so an approval restarts no
  // count. While the outcomes of the last of them are due, the question stands, unless the owner's answer to
  // its gate or his approval of a version after it gives one round; the round is full only while the ceiling
  // leaves a full round.
  if (step === "result-review" && view.window && !view.results.length && ceiling.length) {
    const prior = ceiling.at(-1);
    if (!endsStep(prior, held)) {
      // The one count (D-215): the owner's answer to the gate of the prior round, or his approval of a version
      // after it, at the same second too, as a round comes before an approval that answers it (approvalEvents),
      // lifts its outcomes for one round, of the kind the ceiling allows (D-213).
      const count = stepCount(ceiling, prior, answered.has(prior.file) || ownerApprovals(approvals, task).some((a) => a.time >= prior.time) ? "approval" : null);
      const cap = count.cap;
      const v = view.window.hash.slice(0, 12);
      if (count.due) return { stepBranch: "first of a version", ...outcomesOf(prior, `${dueWhy(cap, prior)}, and the approval of version ${v} gives no round`, acceptable && cap.spent), branch: "ceiling" };
      const narrow = count.narrow(false);
      const number = Math.max(0, ...all.filter((r) => r.narrow === narrow).map((r) => r.number)) + 1;
      return { next: narrow ? "narrow" : "full", stepBranch: "first of a version", number, firstOfVersion: true, say: `${narrow ? "narrow" : "full"} round ${number} of the review of the result, the first of version ${v}, counted in the ceiling with the rounds before it (${cap.full} full, ${cap.narrow} narrow)` };
    }
  }
  const end = ends.at(-1);
  const fresh = end && !seen.some((r) => r.time > end.time) ? view.done.filter((d) => d.sinceVerdicts && d.time > end.time && !sameCommit(d.commit, end.commit)).sort((a, b) => a.time.localeCompare(b.time)).at(-1) : null;
  if (fresh && !gates.notFixable.length) {
    const number = Math.max(0, ...all.filter((r) => r.narrow).map((r) => r.number)) + 1;
    return { next: "narrow", stepBranch: "new result", number, branch: "next round", newResult: fresh, say: `the record of done ${fresh.file}, of commit ${fresh.commit.slice(0, 7)}, is a new result after the end of the step at ${end.file}: narrow round ${number}, one round on it, whose clean verdict ends the step (derived.step-end)` };
  }
  return go();
}

// What follows the last round of the review of a statement of the rule of one review that approves nothing
// (derived.statement-next, D-219), once no gate is open: on a task's statement, and after a goal's narrow
// round, the record of corrections, with no second round of the version; after a goal's full round, its
// narrow round, which checks only that the findings of the full round went in.
// ont: derived.statement-next, action.record-correction
export const CORRECTED_CMD = (task, round) => `round.mjs corrected ${task} --round ${round} --statement <file> --fixed <file>`;
export function statementNext({ rounds, task, round }) {
  if (round.goalStatement && !round.narrow) {
    const number = Math.max(0, ...ofTask(rounds, task, "statement-review").filter((r) => r.narrow).map((r) => r.number)) + 1;
    return { next: "narrow", number, say: `narrow round ${number} of the review of the statement, which checks only that the findings of the full round ${round.file} went in, on the version with its fixes, or the same version after a clean full round or the owner's answer to its gate (derived.statement-next)` };
  }
  const fixes = holdingFixes(rounds, round);
  const what = fixes.length ? `make the fixes of ${round.file} (${fixes.join(", ")}) in the file` : `take the owner's answer to the gate of ${round.file} into the file, or keep it`;
  return { next: "corrected", say: `${what}, then record the corrected version with ${CORRECTED_CMD(task, round.file)}, which approves it; no second round of the version (derived.statement-next)` };
}

// Whether a task is read by versions of its statement (D-152): the one test of it, which --task,
// --rounds and done.mjs read through taskNext and stepNext. A task is versioned once any record of it
// names a version of its statement, a round of either step with Statement-hash:, a record of done or a
// record of the owner's approval, or when it has no record yet; never by the time of its records, which
// decides only how each record is read (isLegacy). A task none of whose records names a version, as one
// recorded before D-106, skips the statement's branches and reads as it did.
export const byVersion = ({ rounds, done = [], approvals = [], task }) => {
  const own = [...rounds, ...done, ...approvals].filter((r) => r.task === task);
  return !own.length || own.some((r) => r.statementHash);
};

// The open gates of a task (D-152): the rounds of either step, after the owner's last record of approval
// for the task, with a finding `not fixable`. While one is open, the next action of --task and --rounds is
// the question to the owner and done.mjs refuses; only a newer approval of the owner closes it.
// A round whose time is before gatesFrom, the configuration's reviewRounds.gatesFrom, was written when
// `not fixable` meant not fixable within the task: it opens no gate, and is a question at that round only,
// when it is the last of its step (D-152). Without the key every round carries the meaning of D-152.
// The rounds are every round of the task, whatever version each names, never a window's: a reviewer's
// clean round that approves another version closes nothing.
// The round after the confirmed condition opens no gate of its own (D-164): its fixes are held by tests.
// The owner's approval closes the gates of every round before it; his answer to a gate closes the gate of
// the round it names alone, and the other gates stay open (D-260).
// A question of a new class on a goal's narrow round opens none (holdingFindings, D-220).
export const openGatesBy = ({ rounds, task, gatesFrom = null, approvals = [] }) => {
  const own = ofTask(rounds, task).filter((r) => !isLegacy(r, gatesFrom) && (!oneReview(r) || questionsOf(rounds, r).length || !ofChange(r).some((x) => !x.fixable)));
  const since = ownerApprovals(approvals, task).map((a) => a.time).sort().at(-1) ?? null;
  const answered = answeredRounds(approvals, task);
  return { notFixable: notFixableIn(own, since).filter((f) => !answered.has(f)) };
};
export const openGates = (args) => openGatesBy(args).notFixable;
// Every task any record names: a round, a record of spend, of done or of the owner's approval (D-152).
export const taskIds = ({ rounds = [], spend = [], done = [], approvals = [] }) => [...new Set([...rounds, ...spend, ...done, ...approvals].map((r) => r.task).filter(Boolean))].sort();
export const NO_APPROVAL = "work is not allowed: no approval in force for the statement";

// The one next action of a whole task (derived.task-next, D-152): the first that holds of its branches, in the
// order of the row, which ontology.md and docs/parts/agent-rules.md list by the same names and numbers. The rule
// itself is the behavior block of derived.task-next, which approach.json carries with the tool (D-299); the code
// computes only the facts it reads (ent.task-state) and the say of each branch and outcome. --task, --rounds,
// done.mjs and the check all ask it; every other line of --task and --rounds says a state only.
// ont: derived.task-next, ent.task-state
// Read once, at the first call, so that a command that asks no next action runs with any approach.json.
let taskNextRead = null;
export const taskNextRule = () => {
  if (taskNextRead) return taskNextRead;
  const text = readOwnData("approach.json");
  const rule = text === null ? null : JSON.parse(text).taskNext;
  if (!rule) throw new Error("approach.json next to the tool carries no rule derived.task-next: copy it with the tool");
  return (taskNextRead = { ...rule, form: readOneForm(rule.form) });
};
// The names of the branches of derived.task-next, in the order of the when lines of its form, each once; a line
// that gives null names no branch of its own.
export const taskBranches = (form = taskNextRule().form.e) => [...new Set(form.arms.filter((a) => typeof a.v.v === "string").map((a) => a.v.v.split(" · ")[0]))];
// The transitions of derived.task-next (concept.transition, inv.transitions-listed): each pair of a branch and an
// outcome it gives, with what in the records selects it, where it leads, and what holds its bypass: the codes of
// the gates that refuse it (holds.codes), with the rulesets of the rule file that hold it (holds.rules), or a mark
// of the closed list with its reason (holds.mark). taskNext gives no outcome a branch's list does not hold, and the
// page of the process shows these pairs as they are here.
// ont: concept.transition, inv.transitions-listed
const MERGE_HELD = { codes: ["TASK_NOT_DONE"] };
export const TASK_TRANSITIONS = [
  { branch: "unreadable record", outcome: "correct the records", when: "a record of rounds or of tasks cannot be read, or a late record of another version", to: "the records corrected first, before any step, round or record of done", holds: { codes: ["SEAL_MISSING", "SEAL_WRONG", "RECORD_CHANGED", "RECORD_REMOVED"] } },
  { branch: "rules drift", outcome: "question", when: "--task compared the rules of main on GitHub with main's rule file, and they differ", to: "a question to the owner, who alone changes the rules", holds: { codes: ["RULES_DRIFT", "RULES_UNREAD"], rules: ["ruleset", "tagRuleset"] } },
  { branch: "switch on", outcome: "switch the gate on", when: "--task found a ruleset of main's rule file that GitHub does not have yet, which the last change of the rule file on main added", to: "merge-gate.mjs switch-on and its steps, each read back against the rule file", holds: { codes: ["RULES_DRIFT", "RULES_UNREAD"], rules: ["ruleset", "tagRuleset"] } },
  { branch: "done", outcome: "merge", when: "the last round of the result of the version in force is clean and its acceptance holds, or a record of done ends the range of fixes after the narrow round", to: "the merge of the change", holds: { codes: ["TASK_NOT_DONE", "TASK_HEAD_UNREVIEWED", "VERDICT_MISSING"] } },
  { branch: "paused", outcome: "write the resume note", when: "the last pause of the task has no resume after it and no resume note after it", to: "the resume note on the ticket, recorded by task-record.mjs resume-note, before any step", holds: { codes: ["RESUME_NOTE_MISSING"] } },
  { branch: "paused", outcome: "wait for the resume", when: "the last pause of the task has its resume note and no resume after it", to: "the resume, task-record.mjs resume, by the word of whoever resumes it", holds: { codes: ["TASK_PAUSED"] } },
  { branch: "handoff", outcome: "record the handoff", when: "a long unattended run waits for its handoff and the sessions of this step share none with it", to: "the record of the handoff, task-record.mjs handoff, with the decision trail on the ticket", holds: { codes: ["HANDOFF_UNRECORDED"] } },
  { branch: "no command of done", outcome: "question", when: "the approved version of the statement has no line Done-when: with a command of done", to: "a question to the owner, with no next round", holds: MERGE_HELD },
  { branch: "open gate", outcome: "question", when: "a round after the owner's last approval has a finding not fixable that no answer of his closed", to: "a question to the owner at that gate; his answer closes it alone", holds: MERGE_HELD },
  { branch: "no review", outcome: "review of the statement", when: "no round of the review of the statement and no approval of the owner yet", to: "the one review of the statement", holds: { codes: ["WORK_BEFORE_APPROVAL"] } },
  { branch: "under review", outcome: "next of the review of the statement", when: "the last round of the review of the statement approves nothing", to: "what the step of the review of the statement gives next: its transitions", holds: { codes: ["WORK_BEFORE_APPROVAL"] } },
  { branch: "no version", outcome: "give the file", when: "--task or done.mjs is given no file of the statement of a task read by versions", to: "the command again with --statement <file>, whose version is compared", holds: { mark: "proved by a test of the tool", reason: "done.mjs records nothing without the file, and the merge is held by the task's next action, which the guard reads without a file" } },
  { branch: "changed", outcome: "review of the new version", when: "the file's version is not the version approved in force", to: "a new review of the new version, with the next free number", holds: { codes: ["WORK_BEFORE_APPROVAL", "TASK_NOT_DONE"] } },
  { branch: "step", outcome: "no approval", when: "no version is approved in force: the last clean round of the statement names none, or a later round withdrew it", to: "the review of the statement, before any work", holds: { codes: ["WORK_BEFORE_APPROVAL"] } },
  { branch: "step", outcome: "question", when: "no round of the result has read the version in force yet, and the outcomes of the rounds before it are due", to: "a question to the owner at the gate of approval of work", holds: MERGE_HELD },
  { branch: "step", outcome: "work, then done", when: "a version is approved in force and no record of done of it has been made yet", to: "the executor's work under that version, then done.mjs", holds: MERGE_HELD },
  { branch: "step", outcome: "first round of the result", when: "a record of done of the version in force has no round of the review of the result yet", to: "the first round of the review of the result on that record of done, of the kind the ceiling allows", holds: MERGE_HELD },
  { branch: "step", outcome: "next of the review of the result", when: "the review of the result of the version in force has rounds and is not done", to: "what the step of the review of the result gives next: its transitions", holds: MERGE_HELD },
];
export const NO_FILE = "give --statement <file> to compare the version it names with the file";
// The rules of main on GitHub differ from the rule file, as --task compares them before each step with the
// executor's gh (inv.rules-match-file, D-260): only the owner changes them (his answer 1036 a).
export const RULES_QUESTION = "the rules of main on GitHub differ from the rule file: a question to the owner, who alone changes them";
// A ruleset of main's rule file that GitHub does not have yet, which the last change of the rule file on main
// added: the step of switching it on, never a question (derived.rules-in-force, D-260).
// ont: derived.rules-in-force
export const SWITCH_ON_STEP = "switch the gate on: run merge-gate.mjs switch-on and take its steps, for the ruleset of main's rule file that GitHub does not have yet";
// The input rules of taskNext from a comparison of the rules of main on GitHub with main's rule file, as --task
// makes it (merge-gate.mjs compareRules, derived.rules-in-force, D-260): its differences, the question; with none and
// every field read, the rulesets pending, the step of switching them on; otherwise nothing.
// ont: derived.rules-in-force, inv.rules-match-file
export const rulesInput = (r) => (r.drift.length ? { drift: r.drift, switchOn: [] } : !r.unread.length && r.pending.length ? { drift: [], switchOn: r.pending } : null);
// head: the working copy's HEAD, or for done.mjs the commit it records done on, the end of the range of
// fixes before its record of done (rule.fixes-held-by-tests).
// needFile: the caller, --task or done.mjs, compares the version with a statement's file; --rounds and the
// check do not. gatesFrom: the configuration's reviewRounds.gatesFrom.
// forWork: done.mjs, which asks for new work on the result, so the branch done does not stand for it: a
// new record of done after the task is done meets every other branch (D-152).
// The next action after a clean last round whose acceptance holds, a clean narrow round after the confirmed
// condition included: the change is merged at once, with no fixes, no issue of verdicts and no new record
// of done (rule.ready-after-clean-round, D-164).
// ont: derived.task-next, rule.ready-after-clean-round
const CLEAN_DONE = "done: the last round and its acceptance are clean: merge (rule.ready-after-clean-round)";
// The action of the branch done: the merge (derived.task-next, rule.ready-after-clean-round); spend is no
// part of it (rule.spend-reported, D-209).
const doneSay = (result) => `done: ${result.fixes || result.accepted ? result.say : CLEAN_DONE.replace(/^done: /, "")}`;
// rules: what --task found comparing the rules of main on GitHub with main's rule file, { drift: [...], switchOn: [...] },
// or null where they were not compared (D-260). tickets: the tickets for later of the repository, which the outcome
// merge as is reads (D-211).
// The facts of a task that derived.task-next reads (ent.task-state, D-299), each as its field in ontology.md says
// it is taken, from what taskNext reads; with what the say of the branch chosen needs.
// ont: ent.task-state
export function taskFacts({ rounds, done = [], approvals = [], task, statement = null, malformed = [], needFile = false, gatesFrom = null, forWork = false, head = null, rules = null, tickets = [], acceptTasks = null, reporting = null }) {
  const events = approvalEvents(rounds, task, approvals);
  const last = events.at(-1);
  const approvedNow = approvedHash(rounds, task, null, approvals);
  const st = ofTask(rounds, task, "statement-review");
  const rr = ofTask(rounds, task, "result-review");
  // A task none of whose records names a version has no statement branches: its rounds read as they did.
  const versioned = byVersion({ rounds, done, approvals, task });
  const step = (name) => stepNext({ rounds, done, approvals, task, step: name, statement, gatesFrom, head, tickets, acceptTasks });
  const result = approvedNow ? step("result-review") : !versioned ? step(rr.length || !st.length ? "result-review" : "statement-review") : null;
  const gates = openGatesBy({ rounds, done, approvals, task, gatesFrom }).notFixable;
  // The current version window, which the facts of versions read: its rounds of the result and its record of
  // done (D-152).
  const view = taskView({ rounds, done, approvals, task });
  const window = view.window;
  const rep = reportingNext({ reporting, task });
  const facts = {
    "records-unreadable": malformed.length > 0,
    "rules-drift": Boolean(rules?.drift?.length),
    "rules-pending": Boolean(rules?.switchOn?.length),
    paused: rep?.branch === "paused",
    "resume-note": rep?.branch === "paused" && rep.kind === "question",
    handoff: rep?.branch === "handoff",
    "done-commands": Boolean(statement?.doneWhen?.length),
    "open-gates": gates.length,
    versioned: Boolean(versioned),
    "statement-reviewed": Boolean(last),
    // A round of the rule of one review that approves nothing, or an older round with findings (D-219).
    "under-review": last?.kind === "round" && (oneReview(last.round) ? !last.hash : !isClean(last.round)),
    "needs-file": Boolean(needFile),
    "file-version": statement?.hash ?? null,
    "approved-version": approvedNow ?? null,
    "window-version": window?.hash ?? null,
    "result-rounds": window ? view.results.length : rr.length,
    "done-records": view.done.length,
    "step-next": result?.next ?? null,
    "step-says": Boolean(result?.say),
    "for-work": Boolean(forWork),
  };
  return { facts, result, view, rep, gates, approvedNow, step, st, rr };
}

// The branch, the outcome and the kind derived.task-next gives on the facts, from its form (D-299), or null.
// A fact the code computes outside the type of its field in ent.task-state stops the tool rather than decide.
// ont: derived.task-next, ent.task-state
export function taskRule(facts, rule = taskNextRule()) {
  const known = Object.keys(rule.fields);
  const extra = Object.keys(facts).filter((k) => !known.includes(k));
  const wrong = known.filter((k) => !(k in facts) || !ofType(rule.fields[k], facts[k], { entities: {} }, {}));
  if (extra.length || wrong.length) throw new Error(`the facts of a task do not match ent.task-state: ${[...wrong.map((k) => `${k} = ${JSON.stringify(facts[k])}`), ...extra.map((k) => `${k} is no field`)].join("; ")}`);
  const got = evalForm(rule.form, [facts]);
  if (got === null) return null;
  const [branch, outcome, kind] = String(got).split(" · ");
  return { branch, outcome, kind };
}

// rules: what --task found comparing the rules of main on GitHub with main's rule file, { drift: [...], switchOn: [...] },
// or null where they were not compared (D-260). tickets: the tickets for later of the repository, which the outcome
// merge as is reads (D-211).
// ONT_TASK_NEXT_TRACE: a file to which each call appends its arguments, one JSON line, Sets and Maps marked, for the
// test of equality with the code before the rule became the form (pilot-task-next); nothing else reads it.
export const TRACE_SETS = (k, v) => (v instanceof Set ? { __set: [...v] } : v instanceof Map ? { __map: [...v] } : v);
export function taskNext(args) {
  if (process.env.ONT_TASK_NEXT_TRACE) appendFileSync(process.env.ONT_TASK_NEXT_TRACE, `${JSON.stringify(args, TRACE_SETS)}\n`);
  const { rounds, task, statement = null, malformed = [], needFile = false, rules = null } = args;
  const { facts, result, view, rep, gates, approvedNow, step, st, rr } = taskFacts(args);
  const chosen = taskRule(facts);
  if (!chosen) return undefined;
  const { branch: name, kind } = chosen;
  const window = view.window;
  const nextFull = Math.max(0, ...st.filter((r) => !r.narrow).map((r) => r.number)) + 1;
  const nextResult = Math.max(0, ...rr.filter((r) => !r.narrow).map((r) => r.number)) + 1;
  // The say of each branch and outcome the form chose; the rule is the form's alone.
  const stepSay = {
    "no approval": () => result?.say ?? NO_APPROVAL,
    question: () => result.say,
    // No round of the result has read the version in force yet: its first round, of the kind the ceiling
    // counted over the rounds before it allows (D-210, D-213).
    "first round of the result": () =>
      `the record of done ${view.done.at(-1).file} of version ${window.hash.slice(0, 12)} has no round of review yet: ${result.firstOfVersion ? `${result.next} round ${result.number}` : `full round ${nextResult}`} of the review of the result`,
    "work, then done": () => (window && !view.results.length ? `the executor works under version ${window.hash.slice(0, 12)}, then records done with done.mjs` : "the executor works, then records done with done.mjs"),
    "next of the review of the result": () => result.say,
  };
  const says = {
    "unreadable record": () => blockedSay(malformed),
    "rules drift": () => `${RULES_QUESTION} (${rules.drift.join("; ")})`,
    "switch on": () => `${SWITCH_ON_STEP}: ${rules.switchOn.join(", ")}`,
    // Where the outcomes of the last round of the result are due, the gate names the outcome of every finding
    // left of it too (D-215).
    "open gate": () => (result?.outcomes ? `${gateSay(gates)}; ${result.outcomes}` : gateSay(gates)),
    done: () => doneSay(result),
    paused: () => rep.say,
    handoff: () => rep.say,
    "no command of done": () => "the approved statement has no line Done-when: with a command of done: a question to the owner, with no next round",
    "no review": () => "it needs a review of the statement",
    "under review": () => step("statement-review").say,
    "no version": () => NO_FILE,
    changed: () => `the statement changed after its approval: next is a new review of the new version, full round ${nextFull}, the one review of a task's statement or the full round of a goal's (D-219)`,
    step: () => stepSay[chosen.outcome](),
  };
  const say = says[name]();
  if (!say) return undefined;
  // The form gives no pair of a branch and an outcome the transitions do not list (inv.transitions-listed).
  const outcome = checkTransition(TASK_TRANSITIONS, "derived.task-next", name, chosen.outcome);
  const fileOk = !statement || statement.hash === approvedNow;
  return { branch: name, outcome, kind, say, ...(name === "paused" || name === "handoff" ? { code: rep.code } : {}), approved: Boolean(approvedNow) && fileOk && Boolean(statement || !needFile), result, view };
}

// What a task is, its statement, its result, its record of done and its spend, as lines of state, and
// its one next action on a line of its own, NEXT; and the errors of its records that only --task can
// see (derived.statement-state, rule.spend-reported, derived.task-next). --rounds prints the same
// lines, given no file and needFile false (D-152).
export function taskState({ rounds, spend, done = [], approvals = [], task, statement, malformed = [], gatesFrom = null, needFile = true, head = null, spendNow = null, rules = null, tickets = [], acceptTasks = null, reporting = null }) {
  const next = taskNext({ rounds, spend, done, approvals, task, statement, malformed, needFile, gatesFrom, head, rules, tickets, acceptTasks, reporting });
  const say = (part, text) => `TASK ${task} · ${part}: ${text}`;
  const { view } = next;
  if (next.branch === "unreadable record") return { lines: [`NEXT ${task}: ${next.say}`], errors: [], approved: false, next };
  const errors = [];
  const last = approvalEvents(rounds, task, approvals).at(-1);
  const approvedNow = approvedHash(rounds, task, null, approvals);
  const by = last?.kind === "approval" ? ` by the owner (${last.file})` : last?.kind === "corrected" ? ` by the corrections of ${last.correction.round} (${last.file})` : "";
  const v = (h) => (h ? h.slice(0, 12) : "none");
  // The statement's state.
  const statementLine = !last
    ? "not reviewed yet"
    : last.kind === "round" && !isClean(last.round) && !last.hash
      ? `the last round of its review, ${last.file}, found findings of the change`
      : last.kind === "round" && oneReview(last.round) && !last.hash
        ? `the last round of its review, ${last.file}, is the full round of a goal's statement, clean, which approves nothing by itself`
      : !approvedNow
        ? `the last round of its review, ${last.file}, is clean and names no version`
        : !statement
          ? `approved${by}, version ${v(approvedNow)}; the file is not given, so its version is not compared`
          : statement.hash !== approvedNow
            ? `approved${by}, version ${v(approvedNow)}; the file is version ${v(statement.hash)}, changed since`
            : `approved${by}, version ${v(approvedNow)}${next.branch === "done" ? ": the task is done" : ""}`;
  // The result's state.
  // The rounds of the result and the records of done are the task view's (D-152); the others are listed
  // as not read.
  const end = view.results.at(-1);
  // The state of the acceptance is that of the latest record of done of the window (D-152): a clean
  // verdict that does not hold for it, as of an earlier record of done, is said refused, with why, by
  // endingWhy, which the next action reads too; never clean.
  const acceptanceLabel = (r) => {
    if (!r.acceptance) return ", with no verdict of acceptance";
    if (r.acceptance.findings.length) return ", its acceptance has findings";
    const why = endingWhy(r, { rounds, done, approvals, statement });
    return why ? `, its verdict of acceptance is refused: ${why}` : ", its acceptance is clean";
  };
  const resultLine = !next.approved && next.branch !== "done"
    ? NO_APPROVAL
    : !end
      ? "no round of its review yet"
    : next.branch === "done"
      ? next.result?.fixes ? `done: ${next.result.say}` : "done: the last round and its acceptance are clean"
      : `the last round of its review, ${end.file}, ${isClean(end) ? "is clean on merging" : "found findings of the change"}${acceptanceLabel(end)}`;
  // A goal a statement names that the configuration does not list, or a task it does not list in it, is an
  // error of --task (D-169).
  if (spendNow?.errors?.length) errors.push(...spendNow.errors);
  const lines = [say("statement", statementLine), say("result", resultLine)];
  errors.push(...(statement?.wrong ?? []).map((w) => `the statement's line ${w}`));
  const latest = view.done.at(-1) ?? null;
  if (latest)
    lines.push(
      say(
        "done",
        `recorded in ${latest.file}, commit ${latest.commit.slice(0, 7)}, version ${latest.statementHash.slice(0, 12)}, at ${latest.time}, ${latest.checks.length} commands ${latest.checks.every((c) => c.result === "pass") ? "passed" : "not all passed"}` +
          (end && end.time > latest.time ? `; reviewed after it in ${end.file}` : "; no round of the review of the result has followed it yet"),
      ),
    );
  if (view.others.length) lines.push(say("not read", `${view.others.map((x) => `${x.file}, of version ${v(x.statementHash)}`).join("; ")}: of an earlier approval than version ${v(view.window.hash)}`));
  // The line of spend, before each step and at any spend, never a stop (derived.spend-line, D-209): from
  // the logs, or a snapshot, where the configuration counts spend so, from the records otherwise.
  // ont: derived.spend-line, rule.spend-reported
  lines.push(...(spendNow ? spendLines(task, spendNow) : [recordSpendLine(task, taskSpend({ rounds, spend, task }))]));
  lines.push(`NEXT ${task}: ${next.say}`);
  return { lines, errors, approved: next.approved, next };
}

// The environment of a command run on a commit: without the variable a running test runner sets, which
// would make a test runner started by the command report to it instead of failing. The command is the
// project's, not a command of Git the tool runs, so it gets no GIT_NO_REPLACE_OBJECTS of the tool's
// (D-137 is about the tool's own commands): a test that makes a replacement sees it in force.
export const cleanEnv = () => {
  const env = gitEnv();
  delete env.GIT_NO_REPLACE_OBJECTS;
  delete env.NODE_TEST_CONTEXT;
  return env;
};

// The environment of a git command in another directory: without the variables local to the hook's
// repository (lib.mjs).
export { gitEnv };

// Runs each command in a temporary worktree at the commit, in the directory that matches dir there, and
// gives each result; the worktree is removed after (D-107).
export function runAtCommit({ top, commit, dir = "", commands }) {
  const tmp = mkdtempSync(join(tmpdir(), "ont-at-commit-"));
  const add = spawnSync("git", ["-C", top, "worktree", "add", "--detach", "--quiet", tmp, commit], { encoding: "utf8", env: gitEnv() });
  if (add.status !== 0) {
    rmSync(tmp, { recursive: true, force: true });
    return { error: `cannot make a worktree at ${commit}: ${add.stderr.trim()}` };
  }
  try {
    return {
      root: tmp,
      results: commands.map((c) => {
        const r = typeof c === "function" ? c(tmp) : spawnSync(c, { shell: true, cwd: join(tmp, dir), env: cleanEnv(), encoding: "utf8", maxBuffer: 1 << 28 });
        // A command may say its own result, as a test suite does when its tests were skipped (D-261).
        return { command: typeof c === "function" ? c.label : c, result: r.result ?? (r.status === 0 ? "pass" : "fail"), detail: r.detail ?? null, output: `${r.stdout ?? ""}${r.stderr ?? ""}` };
      }),
    };
  } finally {
    spawnSync("git", ["-C", top, "worktree", "remove", "--force", tmp], { env: gitEnv() });
    rmSync(tmp, { recursive: true, force: true });
  }
}
