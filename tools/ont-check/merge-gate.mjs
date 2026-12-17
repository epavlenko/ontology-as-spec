#!/usr/bin/env node
// The merge gate on the server (D-158): the guard that main's workflow ont-gate-guard runs on a pull
// request, the confirmation before a merge that the head is past the reviewed commit by records alone,
// and the ruleset of main to send to GitHub.
//   node tools/ont-check/merge-gate.mjs guard --base <commit> --head <commit> [--config ont.config.json]
//   node tools/ont-check/merge-gate.mjs records-only --reviewed <commit> --head <commit> [--base <commit>] [--config ont.config.json]
//   node tools/ont-check/merge-gate.mjs ruleset [--tags] [--config ont.config.json]
//   node tools/ont-check/merge-gate.mjs switch-on [--repo <owner>/<repo>] [--config ont.config.json]
//   node tools/ont-check/merge-gate.mjs rules --repo <owner>/<repo> [--fields token|all] [--bypass] [--config ont.config.json]
//   node tools/ont-check/merge-gate.mjs rules --repo <owner>/<repo> [--fields token|all] [--config ont.config.json]
//   node tools/ont-check/merge-gate.mjs gate-touched --base <commit> --head <commit> [--config ont.config.json]
// guard reads the pull request only as data: the paths of the diff from the merge base of --base and
// --head to --head, and the records of rounds and tasks at --head, read from Git's objects into a
// temporary directory outside the working tree. It runs nothing of the pull request and changes neither
// the working tree nor the index. A change of a gate path (mergeGate.paths) passes only when records of a
// gate change added by the pull request, for the version of their task's statement approved in force at
// the head, name the path and are bound to the commit they name: their paths change up to it, the record
// is added by its child, and outside reviews/ the head is that commit merged with main.
// records-only passes when --reviewed is in --head, --head contains --base, and outside reviews/ the tree
// of --head is the tree of --reviewed merged with --base as Git merges them (D-165). After the narrow round
// that follows a confirmed condition, the commit it compares with is the one of the record of done that
// ends the range of fixes, which the records at --head give by tasks.mjs fixesRange, the one function that
// reads the range; without that record, --reviewed (rule.fixes-held-by-tests).
// Both fail closed: a Git command that fails is an error, never a diff or a history without changes.
// ruleset prints the ruleset of the rule file (mergeGate.rules) as the GitHub API takes it.
// switch-on prints the steps that switch the gate on after the merge of the task that brings it, in their
// order, each with its calls of gh api, from the rule file (rule.gate-switched-on, D-163).
// The guard also holds the records of the process (D-167): a record the base holds is never changed or
// removed, a record the pull request adds is at the head as the commit that added it wrote it, and, where
// the configuration at the base sets records.sealsFrom, a record it adds whose time is after the start of
// seals has a valid seal. It prints one code for each rule a pull request breaks (field.process-record.refusal-code).
// Where the configuration at the base sets mergeGate.taskState, the guard holds the merge by the state of the
// task too (rule.merge-by-task-state, D-260): a pull request that changes a path that is no record of the
// process is a change of a task, named by the records of done and of gate changes it adds, whose next action
// at the head, by tasks.mjs taskNext on the records at the head, is the merge, whose head outside the
// records is the commit that ended the task merged with main, none of whose commits outside the records was
// made before the task's first approval, and whose publication the owner allowed, by a record of the base or
// of the pull request for the task or for a goal the configuration at the base lists it under; a pull
// request of records alone needs a permission to publish on the base (rule.records-only-pr); and a gate path
// changes only within the gate paths of the approval in force (inv.gate-path-in-approval).
// rules reads the ruleset of main, and with --fields all the settings of Actions, through gh api (the command
// ONT_GH_CMD names, gh by default), and compares them with the rule file (inv.rules-match-file, D-260):
// RULES_DRIFT for a difference, RULES_UNREAD for a field of the token's that it could not read.
// gate-touched says whether the diff of a pull request, from the merge base of --base and --head to --head, touches a
// gate path of mergeGate.paths of the configuration at --base, by isGatePath, the guard's own function
// (field.merge-gate.full-check, D-231): GATE_PATHS_TOUCHED with the paths, or GATE_PATHS_UNTOUCHED; the full check
// of CI starts the audit pass on it. It fails closed with 2 and no answer on a base or a head that is no commit, no
// common commit, or a configuration at the base it cannot read.
// ont: ent.merge-gate, field.merge-gate.guard, field.merge-gate.gate-paths, field.merge-gate.rule-file, edge.merge-gate.changes
// ont: inv.record-sealed, inv.records-immutable, field.process-record.seals-from, field.process-record.refusal-code
// ont: rule.ci-from-main, inv.gate-change-approved, rule.merge-what-was-checked, rule.main-through-gate, rule.gate-switched-on, rule.fixes-held-by-tests
// ont: field.merge-gate.full-check
// ont: field.merge-gate.task-state, edge.publish-permission.guard, rule.merge-by-task-state, rule.records-only-pr, derived.pr-task, inv.gate-path-in-approval, inv.rules-match-file, action.compare-rules
// ont: rule.template-guard-from-base
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { OUTSIDE_EXIT, OUTSIDE_LINE, gitEnv, loadConfig, outsideOf, parseGlossary, parseRetired } from "./lib.mjs";
import { CLASS_SEP, CODE_CHECK, NEVER_CARRIED, originOf, parseRuns, reasonOf, runHeld, runShownWhy } from "./manual-runs.mjs";
import { LATER_DIR, LIMITATIONS_FILE, parseRounds, ticketOf } from "./review-rounds.mjs";
import { RELEASE_RUN_FILE, RELEASE_SCOPE, START_VERSION, appendEntry, compareVersions, fileAt, parseReleasesFile, protocolChecks, releaseCommitOf, releaseFileName, releaseHold, releaseRunsAt, releaseScope, repoPath, runProofWrong } from "./releases.mjs";
import { recordTime, sealState, sealsStart } from "./seal.mjs";
import { CRITIQUE_CHECK } from "./review.mjs";
import { CAUSE_ROUND_CHECK, FINDINGS_CHECK, unjudgedFindings, approvalEvents, causeFailures, approvalInForce, approvedHash, fixesRange, parseTaskRecords, readTaskInputs, reviewedCommit, roundWindow, taskNext } from "./tasks.mjs";

// The directory of the records of the process: commits that change only files under it change no gate.
export const RECORDS_DIR = "reviews/";

// The codes the guard prints, one for each rule a pull request breaks (field.process-record.refusal-code):
// a gate path changed without an approval; a record added after the start of seals without a seal, or with
// one that is not its text's; a record of the base, or one the pull request added earlier, changed; and
// one removed. A gate proof of a refusal names the gate whose code alone is in the guard's output.
// Where the configuration at the base sets mergeGate.taskState, the codes of the merge by the state of the
// task (D-260): a change of a task no record of done names, or whose records name two tasks; a task whose
// next action at the head is not the merge; a head outside the records that is not the commit that ended the
// task merged with main; a commit of the work made before the task's first approval; no permission to
// publish; a gate path outside the gate paths of the approval in force. And the codes of the comparison of
// the rules of main on GitHub with the rule file: a difference, and a field the token's reading did not give.
export const TASK_CODES = ["TASK_UNNAMED", "TASK_NOT_DONE", "TASK_HEAD_UNREVIEWED", "WORK_BEFORE_APPROVAL", "MERGE_UNPERMITTED", "GATE_PATH_OUTSIDE_APPROVAL"];
export const RULES_CODES = ["RULES_DRIFT", "RULES_UNREAD"];
// Where the configuration at the base sets mergeGate.releases, the codes of the pull requests of the records of
// a release and of judged runs (rule.release-record-pr, rule.judged-records-pr, D-260): an entry or a record
// that is not one appended release; a file that is not of the release; no permission of that very release; the
// verification of a product release not passed; npm test or the check failed on the verified commit of an
// entry; no fresh record of a judged run, or a check of run due, at its commit or at the base; records of judged
// runs that are not one run of every judged check; no tool's record of the run of its checks on the commit it
// releases (D-261); a judged check of a view whose record names no screen (rule.screens-kept).
export const RELEASE_CODES = ["RELEASE_ENTRY_WRONG", "RELEASE_PR_FOREIGN", "RELEASE_UNPERMITTED", "RELEASE_UNVERIFIED", "RELEASE_TESTS_FAILED", "RELEASE_RUN_UNPROVEN", "RELEASE_JUDGED_MISSING", "RELEASE_SCREEN_MISSING", "RELEASE_RUN_DUE", "JUDGED_RECORDS_WRONG"];
// The order of the gates of a pull request of a release record (D-260), by the codes each gives: its
// composition, its entry and the verified commit on main's first-parent history, the proof of the run, the
// verdicts of --review with the blind walk, the judged evidence with its screens, the runs due, and the owner's
// permission last. Each gate that fails is reported, in this order, whatever the later ones say.
// ont: rule.release-record-pr, rule.release-run-proven, rule.walk-before-release
const RELEASE_ORDER = ["RELEASE_PR_FOREIGN", "RELEASE_ENTRY_WRONG", "RELEASE_RUN_UNPROVEN", "RELEASE_TESTS_FAILED", "VERDICT_MISSING", "VERDICT_FAILED", "VERDICT_UNREASONED", "VERDICT_NOT_OF_CHANGE", "RELEASE_UNVERIFIED", "RELEASE_JUDGED_MISSING", "RELEASE_SCREEN_MISSING", "RELEASE_RUN_DUE", "RELEASE_UNPERMITTED"];
// The checks whose verdict only a pass satisfies on a release record: the reviewer verified the release of a
// product (rule.intact-is-not-run), and the blind walk before any release (rule.walk-before-release).
export const WALK_CHECK = "check.divergence.walk-blind";
const PASS_ONLY = ["check.product-release.verified-by-reviewer", WALK_CHECK];
export const GUARD_CODES = ["GATE_PATH_UNAPPROVED", "CONCEPT_UNRETIRED", "SEAL_MISSING", "SEAL_WRONG", "RECORD_CHANGED", "RECORD_REMOVED", ...TASK_CODES, "VERDICT_MISSING", "VERDICT_FAILED", "VERDICT_UNREASONED", "VERDICT_RUN_UNSHOWN", "VERDICT_SKIPPED", "VERDICT_NOT_OF_CHANGE", "ISSUE_MISSING", "FIX_UNTESTED", ...RELEASE_CODES, ...RULES_CODES];

// The checks a rule file may require and the event it may allow, by what the configuration turns on
// (rule.template-guard-from-base, D-296): ont-check where the configuration names the workflow of the full check
// under ci.workflow; ont-gate-guard, and an Actions policy that allows pull_request_target, only where it turns the
// guard on with gate paths, the merge by the state of the task or the gate of verdicts under mergeGate; and each of
// them required wherever it is on. A rule file of the templates copied into a project that leaves the guard off
// would otherwise require a check that never runs, and allow an event nothing needs.
export const FULL_CHECK = "ont-check";
export const GUARD_CHECK = "ont-gate-guard";
export function ruleFileProblems(cfg, rules) {
  const required = (rules?.ruleset?.rules ?? []).find((r) => r.type === "required_status_checks")?.parameters?.required_status_checks?.map((c) => c.context) ?? [];
  const guardOn = Boolean(cfg.mergeGate && ((cfg.mergeGate.paths ?? []).length || cfg.mergeGate.taskState || cfg.mergeGate.verdicts));
  const fullOn = Boolean(cfg.ci?.workflow);
  const on = [...(fullOn ? [FULL_CHECK] : []), ...(guardOn ? [GUARD_CHECK] : [])];
  const targets = (rules?.actions?.policies ?? []).filter((p) => (p.rules ?? []).some((r) => r.type === "restrict_action_events" && (r.parameters?.allowed_events ?? []).includes("pull_request_target")));
  return [
    ...required.filter((c) => !on.includes(c)).map((c) => `the rule file requires ${c}, which the configuration does not turn on (${c === GUARD_CHECK ? "no gate paths, taskState or verdicts under mergeGate" : c === FULL_CHECK ? "no ci.workflow" : "no check of the approach has that name"})`),
    ...(guardOn && !required.includes(GUARD_CHECK) ? [`the configuration turns the guard on and the rule file does not require ${GUARD_CHECK}`] : []),
    ...(fullOn && !required.includes(FULL_CHECK) ? [`the configuration names the workflow of the full check and the rule file does not require ${FULL_CHECK}`] : []),
    ...(!guardOn ? targets.map((p) => `the Actions policy ${p.name} allows pull_request_target, which only the guard needs, and the configuration does not turn it on`) : []),
  ];
}

// Whether a path of the repository is a gate path: a pattern ending in "/" names everything under it,
// and "*" any name within one part of a path; any other pattern names that path alone.
export function isGatePath(path, patterns) {
  return patterns.some((p) => {
    if (p.endsWith("/")) return path.startsWith(p);
    const re = new RegExp(`^${p.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")}$`);
    return re.test(path);
  });
}

const git = (top, ...args) => spawnSync("git", ["-C", top, ...args], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 });
const out = (r) => (r.status === 0 ? r.stdout : null);
const isCommit = (top, c) => /^[0-9a-f]{7,40}$/.test(c ?? "") && git(top, "cat-file", "-e", `${c}^{commit}`).status === 0;
const full = (top, c) => out(git(top, "rev-parse", "--verify", "--quiet", `${c}^{commit}`))?.trim() ?? null;
const lines0 = (text) => (text ?? "").split("\0").filter(Boolean);

// A Git command that failed. The guard and records-only fail closed on it: no caller reads a failure as a
// diff or a history without changes (rule.merge-what-was-checked, inv.gate-change-approved).
export class GitError extends Error {}
const failed = (args, r) => new GitError(`git ${args.join(" ")} failed: ${(r.stderr || r.error?.message || `exit ${r.status}`).trim().split("\n")[0]}`);
function must(top, ...args) {
  const r = git(top, ...args);
  if (r.status !== 0) throw failed(args, r);
  return r.stdout;
}
// Whether a is an ancestor of b: Git answers 0 or 1, and anything else is an error.
function isAncestor(top, a, b) {
  const args = ["merge-base", "--is-ancestor", a, b];
  const r = git(top, ...args);
  if (r.status === 0 || r.status === 1) return r.status === 0;
  throw failed(args, r);
}
// The merge base of two commits, or null when they have none.
function mergeBase(top, a, b) {
  const args = ["merge-base", a, b];
  const r = git(top, ...args);
  if (r.status === 0) return r.stdout.trim();
  if (r.status === 1 && !r.stderr.trim()) return null;
  throw failed(args, r);
}
// The paths whose content differs between two commits or trees.
const changedBetween = (top, a, b) => lines0(must(top, "diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--name-only", "-z", a, b));
const outside = (paths) => paths.filter((f) => !f.startsWith(RECORDS_DIR));
// Whether a commit's tree holds a path, read from Git's objects.
const holds = (top, commit, path) => must(top, "ls-tree", "--name-only", "-z", commit, "--", path) !== "";

// The tree of `commit` merged with `base` as Git merges them, with the paths that conflict; without a
// base, the commit's own tree.
export function mergedTree(top, commit, base = null) {
  if (!base) return { tree: must(top, "rev-parse", "--verify", `${commit}^{tree}`).trim(), conflicts: [] };
  const args = ["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", commit, base];
  const r = git(top, ...args);
  if (r.status !== 0 && r.status !== 1) throw failed(args, r);
  const [tree, ...conflicts] = lines0(r.stdout);
  if (!/^[0-9a-f]{40,64}$/.test(tree ?? "")) throw failed(args, r);
  return { tree, conflicts: r.status === 1 ? [...new Set(conflicts)] : [] };
}

// What the head holds outside the records that `commit` merged with `base` does not: the paths that
// conflict outside reviews/, and the paths outside reviews/ whose content differs. Both empty when the
// head is past `commit` by records and by a clean merge of base alone, whatever the history between.
export function pastByRecords(top, { commit, head, base = null }) {
  const m = mergedTree(top, commit, base);
  const conflicts = outside(m.conflicts);
  return { conflicts, differ: conflicts.length ? [] : outside(changedBetween(top, m.tree, head)) };
}

// records-only: whether the head is past the reviewed commit by records alone, merged with the base. allow: the
// files of the tickets later the owner's answer with the outcome merge as is takes after that commit, the
// same the guard takes (D-211, D-213).
export function recordsOnly({ top, reviewed, head, base = null, allow = new Set() }) {
  try {
    if (!isAncestor(top, reviewed, head)) return { errors: [`the reviewed commit ${reviewed} is not in the head ${head}: the head is not past what was reviewed`] };
    if (base && !isAncestor(top, base, head)) return { errors: [`the head ${full(top, head)} does not contain the base ${full(top, base)}: update the branch with main and confirm again`] };
    const past = pastByRecords(top, { commit: reviewed, head, base });
    const p = { ...past, differ: past.differ.filter((x) => !allow.has(x)) };
    if (p.conflicts.length) return { errors: [`the reviewed commit and the base conflict outside ${RECORDS_DIR}: ${p.conflicts.join(", ")}; their resolution is a change no reviewer read, so it needs a review of its own`] };
    if (p.differ.length) {
      const commits = must(top, "rev-list", head, `^${reviewed}`, ...(base ? [`^${base}`] : []), "--", ...p.differ).split("\n").filter(Boolean);
      return {
        errors: [
          `outside ${RECORDS_DIR} the head is not the reviewed commit${base ? " merged with the base" : ""}: ${p.differ.join(", ")}`,
          ...(commits.length ? ["the commits of the branch that change them:", ...commits.map((c) => `  ${c}`)] : ["the merge of the base changes them: its resolution is a change no reviewer read"]),
        ],
      };
    }
    return { errors: [] };
  } catch (e) {
    if (e instanceof GitError) return { errors: [e.message] };
    throw e;
  }
}

// Copies the files under a directory of the repository at a commit into a temporary directory, from Git's
// objects, so that they are read as data and never written into the working tree.
function filesAt(top, commit, dir, into) {
  const listed = lines0(must(top, "ls-tree", "-r", "-z", "--full-tree", "--name-only", commit, "--", dir));
  for (const path of listed) {
    const args = ["cat-file", "blob", `${commit}:${path}`];
    const blob = spawnSync("git", ["-C", top, ...args], { env: gitEnv(), maxBuffer: 1 << 28 });
    if (blob.status !== 0) throw failed(args, { ...blob, stderr: String(blob.stderr ?? "") });
    const to = join(into, path);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, blob.stdout);
  }
  return join(into, dir);
}

// Why a record of a gate change the pull request adds approves nothing, or [] when it is bound to the
// commit it names (inv.gate-change-approved, field.gate-change.commit): the commit is in the head and not
// in the base, it is the last commit of the pull request that changes a path outside reviews/, by its own
// diff from its first parent, with none after it but a merge doing so, never a later commit of records
// alone, each path the record lists changes between the main it was based on and it, the record is
// added by a commit whose one parent it is, and outside reviews/ the head is that commit merged with the
// main the head contains.
// ticketsAfter: the tickets for later the owner's answer with the outcome merge as is takes after the commit
// its round reviewed (D-211); a later commit that changes only them is no work after the gate change.
function unbound(top, { g, file, b, h, mb, children, ticketsAfter = new Set() }) {
  const short = g.commit.slice(0, 12);
  if (!isCommit(top, g.commit) || !isAncestor(top, g.commit, h)) return [`commit ${short} is not in the head`];
  if (isAncestor(top, g.commit, b)) return [`commit ${short} is already in the base, not a commit of the pull request`];
  const why = [];
  const own = mergeBase(top, g.commit, b);
  const made = new Set(own ? changedBetween(top, own, g.commit) : []);
  for (const p of g.paths) if (!made.has(p)) why.push(`${p} does not change between the merge base and commit ${short}`);
  const commit = full(top, g.commit);
  const parents = must(top, "rev-list", "--parents", "-n", "1", commit).trim().split(" ").slice(1);
  const ownDiff = parents.length ? changedBetween(top, parents[0], commit) : lines0(must(top, "ls-tree", "-r", "-z", "--name-only", commit));
  if (!outside(ownDiff).length) why.push(`commit ${short} changes nothing outside ${RECORDS_DIR}: the record names a commit of records alone, not the last commit of the pull request outside ${RECORDS_DIR}`);
  const laterOutside = must(top, "rev-list", "--no-merges", h, `^${commit}`, `^${b}`)
    .split("\n")
    .filter(Boolean)
    .filter((c) => outside(changedBetween(top, `${c}^`, c)).some((p) => !ticketsAfter.has(p)));
  if (laterOutside.length) why.push(`commit ${short} is not the last commit of the pull request outside ${RECORDS_DIR}: ${laterOutside.map((c) => c.slice(0, 12)).join(", ")} after it change paths outside ${RECORDS_DIR}`);
  if (holds(top, commit, file) || !(children.get(commit) ?? []).some((c) => holds(top, c, file))) why.push(`the record is not added by the commit right after commit ${short}, whose one parent it is`);
  const after = pastByRecords(top, { commit, head: h, base: mb });
  if (after.conflicts.length) why.push(`commit ${short} and main conflict outside ${RECORDS_DIR}: ${after.conflicts.join(", ")}`);
  const differ = after.differ.filter((p) => !ticketsAfter.has(p));
  if (differ.length) why.push(`outside ${RECORDS_DIR} the head is not commit ${short} merged with main: ${differ.join(", ")}`);
  return why;
}

// The records of rounds and of tasks at a commit, read from Git's objects into tmp as data, never from the
// working tree; a Git command that fails throws GitError. The files a filed finding may name, the
// limitations and the tickets for later (rule.findings-filed), are copied from the same commit, and tmp is
// the root they are looked up in, so that a round is clean for the guard as it is for --task.
function recordsAt({ cfg, top, head, tmp }) {
  const rel = (d) => relative(top, d).split("\\").join("/");
  const roundsDir = cfg.reviewRounds ? filesAt(top, head, rel(cfg.reviewRounds.dir), tmp) : null;
  const tasksDir = cfg.taskRecords ? filesAt(top, head, rel(cfg.taskRecords.dir), tmp) : null;
  if (roundsDir) for (const filed of [LIMITATIONS_FILE, LATER_DIR.replace(/\/$/, "")]) filesAt(top, head, filed, tmp);
  const rounds = roundsDir && existsSync(roundsDir) ? parseRounds(roundsDir, { latinOnly: cfg.records.latinOnly, root: tmp, hashFrom: cfg.reviewRounds.gatesFrom ?? "" }).rounds : [];
  const records = tasksDir && existsSync(tasksDir) ? parseTaskRecords(tasksDir, { latinOnly: cfg.records.latinOnly }) : { gateChanges: [], approvals: [], publications: [], done: [], malformed: [] };
  // Every record a task's next action reads, as --task reads them, by the one function, at the head (D-260).
  const inputs = () => readTaskInputs(cfg, { roundsDir: roundsDir && existsSync(roundsDir) ? roundsDir : join(tmp, "absent"), tasksDir: tasksDir && existsSync(tasksDir) ? tasksDir : join(tmp, "absent"), root: tmp, top });
  return { rounds, records, inputs, root: tmp, recordsPath: cfg.taskRecords ? rel(cfg.taskRecords.dir) : null };
}

// What records-only compares the head with (rule.fixes-held-by-tests, D-165): after the narrow round whose
// commit is the reviewed one, whose verdict of acceptance holds, the commit of the record of done that ends
// its range of fixes, read from the records at the head; otherwise the reviewed commit itself. allow: the
// tickets later of a task whose next action at the head is the merge by the owner's answer with the outcome
// merge as is, at the round that reviewed that commit, as the guard reads them (D-211, D-213).
export function comparedWith({ cfg, top, reviewed, head }) {
  if (!cfg.reviewRounds || !cfg.taskRecords) return { commit: reviewed, range: null, allow: new Set() };
  const tmp = mkdtempSync(join(tmpdir(), "ont-records-only-"));
  try {
    const at = recordsAt({ cfg, top, head, tmp });
    if (at.errors) return { errors: at.errors };
    const r = full(top, reviewed);
    const tasks = [...new Set(at.rounds.map((x) => x.task))];
    const range = tasks
      .map((task) => fixesRange({ rounds: at.rounds, done: at.records.done ?? [], approvals: at.records.approvals ?? [], task, head }))
      .find((x) => x?.done && x.acceptance === "held" && x.from && full(top, x.from) === r);
    const inputs = at.inputs();
    const allow = new Set(
      tasks.flatMap((task) => {
        const next = taskNext({ rounds: inputs.rounds, spend: inputs.records.spend, done: inputs.records.done, approvals: inputs.records.approvals, task, statement: null, malformed: inputs.malformed, needFile: false, gatesFrom: cfg.reviewRounds.gatesFrom ?? null, head, tickets: inputs.records.tickets, acceptTasks: inputs.records.acceptTasks });
        const c = next.branch === "done" && next.result?.accepted ? reviewedCommit(next.view.results.at(-1)) : null;
        return c && full(top, c) === r ? next.result.tickets : [];
      }),
    );
    if (!range) return { commit: reviewed, range: null, allow };
    const end = full(top, range.done.commit);
    if (!end) return { errors: [`the record of done ${range.done.file} names commit ${range.done.commit}, which is not a commit of this clone`] };
    if (!isAncestor(top, r, end)) return { errors: [`the record of done ${range.done.file} is of commit ${end}, which does not contain the reviewed commit ${r}`] };
    return { commit: end, range, allow: new Set() };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// The directories of the records of the process, from the root of the repository, each ending in "/": the
// rounds, the task records and the verdicts the configuration names (D-167).
export const recordDirs = (cfg, top) =>
  [cfg.reviewRounds?.dir, cfg.taskRecords?.dir, cfg.manualRuns?.dir].filter(Boolean).map((d) => `${relative(top, d).split("\\").join("/")}/`);
// The commit that ended the work at ref, which the record of done, the brief, the writer of verdicts and the
// guard all name (field.task-result.commit, derived.change-verdict, D-187, D-260): ref, or, while ref is no
// commit of the work, the one under it that is. A commit is no commit of the work when its own changes are
// records of the process alone: against its one parent, or, for a merge, against each parent the branch did
// not get from main, a parent main holds being one it got from there; a merge of main that brings records
// alone is none, and the walk goes on down the first parent main does not hold. A merge with no such parent,
// or with no main to tell them by, is the work. main is the clone's main branch, or the base of a pull
// request the guard gives. The full commit, or null outside Git.
// ont: field.task-result.commit, derived.change-verdict
export function workCommit(cfg, ref = "HEAD", base = null) {
  const g = (...a) => spawnSync("git", ["-C", cfg.base, ...a], { encoding: "utf8", env: gitEnv() });
  const top = g("rev-parse", "--show-toplevel").stdout?.trim();
  let c = top && g("rev-parse", "--verify", "--quiet", `${ref}^{commit}`).stdout?.trim();
  if (!c) return null;
  const dirs = recordDirs(cfg, top);
  let main;
  for (;;) {
    const parents = g("rev-list", "--parents", "-n", "1", c).stdout.trim().split(" ").slice(1);
    if (!parents.length) break;
    let own = parents;
    if (parents.length > 1) {
      if (main === undefined) main = base ?? mainRef(cfg, top);
      own = main ? parents.filter((p) => !isAncestor(top, p, main)) : [];
      if (!own.length) break;
    }
    if (own.some((p) => g("diff", "--no-renames", "--name-only", p, c).stdout.split("\n").filter(Boolean).some((x) => !isRecordPath(x, dirs)))) break;
    c = own[0];
  }
  return c;
}
// Whether a path is a record of the process: a Markdown file under one of those directories, never README.md.
export const isRecordPath = (p, dirs) => dirs.some((d) => p.startsWith(d)) && p.endsWith(".md") && !p.endsWith("/README.md");
const blobId = (top, commit, path) => out(git(top, "rev-parse", "--verify", "--quiet", `${commit}:${path}`))?.trim() ?? null;

// What the pull request from b to h, with merge base mb, does to the records of the process that a rule of
// D-167 refuses, each with its code (inv.records-immutable, inv.record-sealed): a record of the base
// changed or removed; a record added by a commit of the pull request that is not at the head as that commit
// wrote it, or is gone; and, where the configuration at b sets records.sealsFrom, a record the pull request
// adds whose Time: is after the start of seals with no seal, or with one that is not its text's. The seal is
// computed by this code, main's, never the pull request's.
export function recordProblems({ cfg, top, b, h, mb }) {
  const dirs = recordDirs(cfg, top);
  if (!dirs.length) return [];
  const problems = [];
  const status = lines0(must(top, "diff", "--no-renames", "--name-status", "-z", mb, h, "--", ...dirs));
  const added = [];
  for (let i = 0; i < status.length; i += 2) {
    const [st, path] = [status[i], status[i + 1]];
    if (!isRecordPath(path, dirs)) continue;
    if (st === "M" || st === "T") problems.push({ code: "RECORD_CHANGED", path, why: "a record of the base is changed: a record is never edited, a new one is written" });
    else if (st === "D") problems.push({ code: "RECORD_REMOVED", path, why: "a record of the base is removed" });
    else if (st === "A") added.push(path);
  }
  // Every record a commit of the pull request added, with the first commit that added it.
  const firstAdd = new Map();
  let commit = null;
  for (const line of must(top, "log", "--no-renames", "--diff-filter=A", "--format=@%H", "--name-only", h, `^${b}`, "--", ...dirs).split("\n")) {
    if (line.startsWith("@")) commit = line.slice(1);
    else if (line && isRecordPath(line, dirs)) firstAdd.set(line, commit);
  }
  for (const [path, c] of firstAdd) {
    const now = blobId(top, h, path);
    if (!now) problems.push({ code: "RECORD_REMOVED", path, why: `added by commit ${c.slice(0, 12)} of the pull request and removed since` });
    else if (now !== blobId(top, c, path)) problems.push({ code: "RECORD_CHANGED", path, why: `not as commit ${c.slice(0, 12)} of the pull request added it: a record is never edited, a new one is written` });
  }
  const cfgPath = relative(top, cfg.file).split("\\").join("/");
  const start = sealsStart(top, b, cfgPath);
  if (start)
    for (const path of added) {
      const text = must(top, "cat-file", "blob", `${h}:${path}`);
      const time = recordTime(text);
      if (time && time <= start) continue;
      const s = sealState(text);
      if (s.state === "missing") problems.push({ code: "SEAL_MISSING", path, why: `written after seals start (${start}) with no seal: records of the process are written by the tool's writers` });
      else if (s.state === "wrong") problems.push({ code: "SEAL_WRONG", path, why: `${s.why}` });
    }
  return problems;
}

// The branch of main the rule file names in its ruleset, main when none is named, as the clone has it:
// origin's first, or else its own; null when the clone has neither.
export function mainRef(cfg, top) {
  let branch = "main";
  try {
    const include = JSON.parse(readFileSync(cfg.mergeGate?.rules ?? "", "utf8"))?.ruleset?.conditions?.ref_name?.include ?? [];
    const named = include.find((r) => /^refs\/heads\/[^*~]+$/.test(r));
    if (named) branch = named.slice("refs/heads/".length);
  } catch {}
  return [`origin/${branch}`, branch].find((ref) => out(git(top, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`))) ?? null;
}

// The notes of the full check and of pre-commit on the records of the working tree (D-167): information
// only, never an error, so that the refusal of a merge for a seal is the guard's alone. A record of HEAD
// changed or removed in the working tree, and, where the configuration at the base of the pull request sets
// records.sealsFrom, a record with a time after the start of seals whose seal is missing or wrong. The base
// is the one the guard reads, pull_request.base.sha, the tip of main, never HEAD, so that a branch that
// brings the key is told of no refusal the guard would not give (D-181).
export function localRecordNotes(cfg) {
  const top = out(git(cfg.base, "rev-parse", "--show-toplevel"))?.trim();
  if (!top || !out(git(top, "rev-parse", "--verify", "--quiet", "HEAD"))) return [];
  const dirs = recordDirs(cfg, top);
  if (!dirs.length) return [];
  const notes = [];
  const st = git(top, "status", "--porcelain", "--no-renames", "-z", "--", ...dirs);
  for (const entry of lines0(st.stdout)) {
    const [code, path] = [entry.slice(0, 2), entry.slice(3)];
    if (!isRecordPath(path, dirs)) continue;
    if (/M/.test(code)) notes.push(`${path}: a record of HEAD is changed in the working tree (the guard refuses it, RECORD_CHANGED)`);
    if (/D/.test(code)) notes.push(`${path}: a record of HEAD is removed in the working tree (the guard refuses it, RECORD_REMOVED)`);
  }
  const cfgPath = relative(top, cfg.file).split("\\").join("/");
  const main = mainRef(cfg, top);
  const base = main && out(git(top, "merge-base", "HEAD", main)) ? main : null;
  if (!base) {
    if (sealsStart(top, "HEAD", cfgPath)) notes.push(`no base of the pull request is found, ${main ? `HEAD and ${main} have no common commit` : "the clone has no main branch"}: which records the guard refuses for their seals is not said`);
    return notes;
  }
  const start = sealsStart(top, base, cfgPath);
  if (start)
    for (const dir of dirs) {
      const listed = lines0(git(top, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", dir).stdout).filter((p) => isRecordPath(p, dirs));
      for (const path of listed) {
        // A record main holds is not one the pull request adds: the guard reads only those for a seal.
        if (blobId(top, base, path)) continue;
        let text;
        try {
          text = readFileSync(join(top, path), "utf8");
        } catch {
          continue;
        }
        const time = recordTime(text);
        if (time && time <= start) continue;
        const s = sealState(text);
        if (s.state !== "valid") notes.push(`${path}: ${s.why}, after seals start (${start}); the guard refuses it (${s.state === "missing" ? "SEAL_MISSING" : "SEAL_WRONG"})`);
      }
    }
  return notes;
}

// The configuration at a commit, read from Git's objects as data, or null where it has none or it is not
// JSON: the base's decides which rules the guard holds and which goals a task is part of (D-260).
export function configAt(top, commit, cfgPath) {
  const r = git(top, "show", `${commit}:${cfgPath}`);
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
}

// The task of a pull request (derived.pr-task, D-260): the one task its records of done and of gate changes
// it adds name, from the records at the head; the description of the pull request is never read. null with
// why, when it adds no record of done, or its records name more than one task.
export function prTask({ done = [], gateChanges = [] }) {
  const tasks = [...new Set([...done, ...gateChanges].map((x) => x.task))].sort();
  if (!done.length) return { task: null, why: "it adds no record of done: the task of a pull request is named by the records of done it adds" };
  if (tasks.length > 1) return { task: null, why: `its records of done and of gate changes name more than one task: ${tasks.join(", ")}` };
  return { task: tasks[0], why: null };
}

// What the merge by the state of the task refuses in the pull request from b to h, with merge base mb, each
// with its code (rule.merge-by-task-state, rule.records-only-pr, D-260), where the configuration at the base,
// baseCfg, sets mergeGate.taskState: changed is its paths, at the records at the head, read by recordsAt.
// The repository of the run on GitHub, by its event, the file GITHUB_EVENT_PATH names: its top-level repository,
// the base repository of a pull request, never the head's; { why } when there is no event or it cannot be read
// (rule.order-permission-held, D-314).
// ont: rule.order-permission-held
export function runRepository(path = process.env.GITHUB_EVENT_PATH) {
  if (!path) return { why: "the run has no event of GitHub, GITHUB_EVENT_PATH, which says whether the repository is private" };
  let e;
  try {
    e = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    return { why: `the event of the run, ${path}, cannot be read: ${err.message.split("\n")[0]}` };
  }
  const r = e?.repository;
  if (!r || typeof r.full_name !== "string" || typeof r.private !== "boolean") return { why: "the event of the run holds no repository with its full_name and private" };
  return { fullName: r.full_name, private: r.private };
}
// Why a permission of the origin order does not count on this run, or null (rule.order-permission-held).
export function orderPermissionWhy(x, run) {
  if (run.why) return run.why;
  if (run.fullName.toLowerCase() !== String(x.repository ?? "").toLowerCase()) return `it is of the repository ${x.repository}, and the run is of ${run.fullName}`;
  if (run.private !== true) return `the repository ${run.fullName} is public`;
  return null;
}
const ofQuestion = (x) => (x.origin ?? "question") !== "order";

function taskStateProblems({ cfg, top, b, h, mb, changed, at, baseCfg, tmp, out = {}, run = runRepository() }) {
  const dirs = recordDirs(cfg, top);
  const taskPaths = changed.filter((p) => !isRecordPath(p, dirs));
  const recordsPath = at.recordsPath;
  const addedBy = (list) => list.filter((x) => recordsPath && changed.includes(`${recordsPath}/${x.file}`));
  // The permissions to publish the base holds, read from Git's objects as data.
  const baseAll = recordsPath ? parseTaskRecords(filesAt(top, b, recordsPath, join(tmp, "base")), { latinOnly: cfg.records.latinOnly }).publications : [];
  // A permission of the origin order covers its own task alone: no release, judged records or pull request of
  // records alone (rule.order-permission-held, D-314).
  const basePubs = baseAll.filter(ofQuestion);
  const problems = [];
  // A pull request that changes nothing publishes nothing.
  if (!changed.length) return problems;
  // The pull requests of the records of a release and of judged runs, where the base sets mergeGate.releases
  // (D-260): never a change of a task.
  if (baseCfg.mergeGate?.releases === true && taskPaths.length) {
    const routed = releaseRoute({ cfg, top, b, h, mb, changed, taskPaths, at, baseCfg, basePubs, tmp, dirs });
    if (routed) return routed;
  }
  if (!taskPaths.length) {
    // A pull request of records alone: no chain, and a permission to publish of any goal or task on the base.
    if (!basePubs.length) problems.push({ code: "MERGE_UNPERMITTED", why: `a pull request of records alone passes on a permission to publish of the owner that the base holds, of a goal or of a task, and the base holds none${baseAll.length ? ", a permission of his order covering its own task alone" : ""}` });
    return problems;
  }
  const named = prTask({ done: addedBy(at.records.done), gateChanges: addedBy(at.records.gateChanges) });
  if (!named.task) {
    problems.push({ code: "TASK_UNNAMED", why: `it changes paths that are no record of the process, ${taskPaths.slice(0, 5).join(", ")}${taskPaths.length > 5 ? ", …" : ""}, so it is a change of a task, and ${named.why}` });
    return problems;
  }
  const task = named.task;
  // The chain: the task's next action at the head, by the function --task asks, with the records at the
  // head, no statement's file, and spend by the snapshots, as CI reads it.
  const inputs = at.inputs();
  const { rounds, records, malformed } = inputs;
  const gatesFrom = baseCfg.reviewRounds?.gatesFrom ?? cfg.reviewRounds?.gatesFrom ?? null;
  // Spend stops nothing here (rule.spend-reported, D-209).
  const next = taskNext({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task, statement: null, malformed, needFile: false, gatesFrom, head: h, tickets: records.tickets, acceptTasks: records.acceptTasks });
  if (next.branch !== "done") problems.push({ code: "TASK_NOT_DONE", why: `the next action of ${task} at the head is not the merge: NEXT ${task}: ${next.say}` });
  else {
    // The head is what was checked: outside the records, the commit the end of the step names, the one the
    // last clean round reviewed, or after the narrow round with findings the commit of the record of done
    // that ends the range of fixes, merged with the main the head contains.
    const end = next.result?.fixes?.done ? next.result.fixes.done.commit : reviewedCommit(next.view.results.at(-1));
    const c = end && full(top, end);
    if (!c) problems.push({ code: "TASK_HEAD_UNREVIEWED", why: `the commit that ended ${task}, ${end ?? "(none)"}, is not a commit of this clone` });
    else if (!isAncestor(top, c, h)) problems.push({ code: "TASK_HEAD_UNREVIEWED", why: `the commit that ended ${task}, ${c.slice(0, 12)}, is not in the head` });
    else {
      const p = pastByRecords(top, { commit: c, head: h, base: mb });
      if (p.conflicts.length) problems.push({ code: "TASK_HEAD_UNREVIEWED", why: `the commit that ended ${task}, ${c.slice(0, 12)}, and main conflict outside ${RECORDS_DIR}: ${p.conflicts.join(", ")}` });
      // After the owner's answer with the outcome merge as is, only the files of its tickets for later may
      // follow the commit the round reviewed (D-211).
      else if (p.differ.some((x) => !(next.result?.accepted && next.result.tickets.includes(x)))) problems.push({ code: "TASK_HEAD_UNREVIEWED", why: `outside ${RECORDS_DIR} the head is not ${c.slice(0, 12)}, the commit that ended ${task}, merged with main: ${p.differ.join(", ")}` });
      // The checked commit, for the gate of verdicts (D-187).
      else Object.assign(out, { task, next, end: c });
    }
  }
  // No commit of the work before the task's first approval, by the committer's time. The files a filed
  // finding of a round of the review of its statement names, the limitations and the tickets, are written
  // before the approval by the rounds that file them, and are no work (D-260).
  const first = approvalEvents(rounds, task, records.approvals).find((e) => e.hash);
  if (first) {
    const filed = new Set(rounds.filter((r) => r.task === task && r.step === "statement-review").flatMap((r) => r.findings.filter((x) => x.filed && x.file).map((x) => x.file)));
    const early = [];
    for (const line of must(top, "log", "--no-merges", "--format=%H %ct", h, `^${b}`).split("\n").filter(Boolean)) {
      const [commit, ct] = line.split(" ");
      const when = new Date(Number(ct) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
      if (when >= first.time) continue;
      const parents = must(top, "rev-list", "--parents", "-n", "1", commit).trim().split(" ").slice(1);
      const own = parents.length ? changedBetween(top, parents[0], commit) : lines0(must(top, "ls-tree", "-r", "-z", "--name-only", commit));
      if (own.some((p) => !isRecordPath(p, dirs) && !filed.has(p))) early.push(`${commit.slice(0, 12)} at ${when}`);
    }
    if (early.length) problems.push({ code: "WORK_BEFORE_APPROVAL", why: `commits outside the records were made before the first approval of ${task}, ${first.file} at ${first.time}: ${early.join(", ")}` });
  }
  // The permission to publish: on the base or added by the pull request, of the task or of a goal the
  // configuration at the base lists it under.
  const goals = Object.entries(baseCfg.goals ?? {}).filter(([, ts]) => Array.isArray(ts) && ts.includes(task)).map(([g]) => g);
  const added = addedBy(at.records.publications ?? []);
  const pubs = [...basePubs, ...added.filter(ofQuestion)];
  const orders = [...baseAll, ...added].filter((x) => !ofQuestion(x) && x.scope === task);
  const orderWhy = orders.map((x) => [x, orderPermissionWhy(x, run)]);
  if (!pubs.some((x) => x.scope === task || goals.includes(x.scope)) && !orderWhy.some(([, why]) => !why))
    problems.push({ code: "MERGE_UNPERMITTED", why: `no permission of the owner to publish ${task}${goals.length ? ` or its goal ${goals.join(", ")}` : ""} is on the base or added by the pull request${orderWhy.length ? `; the permission of his order does not count: ${orderWhy.map(([x, why]) => `${x.file}: ${why}`).join("; ")}` : ""}` });
  return problems;
}

// ── The records of a release and of judged runs (rule.release-record-pr, rule.judged-records-pr, D-260) ──
// The places the configuration at the base gives: releases.md of the approach, and for each product
// mergeGate.products names, its directory of releases, its directory of verdicts and the judged checks of its
// suites, each read at the base.
// ont: field.merge-gate.releases, rule.release-record-pr, rule.judged-records-pr
function releasePlaces(top, b, cfgPath, baseCfg) {
  const base = dirname(cfgPath) === "." ? "" : dirname(cfgPath);
  const at = (from, p) => repoPath(from, p);
  const protocol = baseCfg.protocolReleases ? at(base, baseCfg.protocolReleases.file ?? "releases.md") : null;
  const products = (baseCfg.mergeGate?.products ?? []).flatMap((p) => {
    const rel = at(base, p);
    const raw = rel && configAt(top, b, rel);
    if (!raw) return [];
    const dir = dirname(rel) === "." ? "" : dirname(rel);
    const suites = [...(raw.tests ? [raw.tests] : []), ...(raw.testSuites ?? [])];
    return [{ config: rel, releases: raw.releases?.dir ? at(dir, raw.releases.dir) : null, verdicts: raw.verdicts?.dir ?? raw.manualRuns?.dir ? at(dir, raw.verdicts?.dir ?? raw.manualRuns?.dir) : null, judged: suites.flatMap((s) => s.checks ?? []) }];
  });
  return { protocol, products };
}
const under = (p, dir) => Boolean(dir) && p.startsWith(`${dir}/`);

// The route of a pull request that changes, outside the records, a record of a release, or else a record of
// a judged run, whatever else it changes: its problems, [] when it passes, or null when it changes neither,
// and goes the way of a task. Any other path is foreign to it, so that no change of a task carries a record
// of a release or of a judged run past its rule (D-260).
function releaseRoute({ cfg, top, b, h, mb, changed, taskPaths, at, baseCfg, basePubs, tmp, dirs }) {
  const cfgPath = relative(top, cfg.file).split("\\").join("/");
  const places = releasePlaces(top, b, cfgPath, baseCfg);
  const ofRelease = (p) => p === places.protocol || places.products.some((x) => under(p, x.releases));
  const ofJudged = (p) => places.products.some((x) => under(p, x.verdicts));
  const kind = taskPaths.some(ofRelease) ? "release" : taskPaths.some(ofJudged) ? "judged" : null;
  if (!kind) return null;
  const problems = [];
  // The paths outside the records that are no part of a pull request of this kind.
  const strangers = taskPaths.filter((p) => !(kind === "release" ? ofRelease(p) : ofJudged(p)));
  const recordsPath = at.recordsPath;
  const added = (x) => recordsPath && changed.includes(`${recordsPath}/${x.file}`);
  const pubsAdded = (at.records.publications ?? []).filter(added).filter(ofQuestion);
  const runsRel = cfg.manualRuns ? relative(top, cfg.manualRuns.dir).split("\\").join("/") : null;
  // The records of the root the pull request changes, other than its permission and, for a release, its verdicts.
  const records = changed.filter((p) => isRecordPath(p, dirs));
  const own = new Set(pubsAdded.map((x) => `${recordsPath}/${x.file}`));
  const verdictFiles = kind === "release" ? records.filter((p) => under(p, runsRel)) : [];
  // The records of the run of an entry's checks the pull request adds, which the gate of the run reads (D-261).
  const runFiles = kind === "release" && recordsPath ? records.filter((p) => under(p, recordsPath) && RELEASE_RUN_FILE.test(p.split("/").at(-1)) && !out(git(top, "rev-parse", "--verify", "--quiet", `${mb}:${p}`))) : [];
  const foreign = [...strangers, ...records.filter((p) => !own.has(p) && !verdictFiles.includes(p) && !runFiles.includes(p))];
  const permitted = (scope) => [...basePubs, ...pubsAdded].some((x) => (scope ? x.scope === scope : RELEASE_SCOPE.test(x.scope ?? "")));
  if (kind === "judged") {
    const wrong = [];
    const ofPub = pubsAdded.filter((x) => !RELEASE_SCOPE.test(x.scope ?? ""));
    if (pubsAdded.length > 1 || ofPub.length) foreign.push(...pubsAdded.filter((x) => pubsAdded.length > 1 || !RELEASE_SCOPE.test(x.scope ?? "")).map((x) => `${recordsPath}/${x.file}`));
    for (const product of places.products) {
      const files = taskPaths.filter((p) => under(p, product.verdicts));
      if (!files.length) continue;
      const read = files.map((p) => {
        const before = out(git(top, "rev-parse", "--verify", "--quiet", `${mb}:${p}`));
        const text = out(git(top, "cat-file", "blob", `${h}:${p}`));
        const field = (k) => text?.match(new RegExp(`^${k}:[ \\t]*(.*?)\\s*$`, "m"))?.[1] ?? null;
        return { p, before, text, check: field("Check"), commit: field("Commit"), origin: field("Origin"), verdict: field("Verdict") };
      });
      for (const r of read) {
        if (r.before) wrong.push(`${r.p}: a record the base holds is changed`);
        else if (!r.text) wrong.push(`${r.p}: removed`);
        else if (r.origin !== "judged" || r.verdict !== "pass") wrong.push(`${r.p}: not a record of a judged run that passed, Origin: judged`);
        else if (sealState(r.text).state !== "valid") wrong.push(`${r.p}: no valid seal: records of judged runs are written by judge.mjs record`);
      }
      const commits = new Set(read.map((r) => r.commit).filter(Boolean));
      if (commits.size > 1) wrong.push(`records of ${commits.size} commits of runs, not of one run: ${[...commits].map((c) => c.slice(0, 12)).join(", ")}`);
      for (const c of product.judged) {
        const n = read.filter((r) => r.check === c).length;
        if (n !== 1) wrong.push(`${c}: ${n} records, not one`);
      }
      for (const r of read) if (r.check && !product.judged.includes(r.check)) wrong.push(`${r.p}: ${r.check} is no judged check of ${product.config}`);
    }
    if (wrong.length) problems.push({ code: "JUDGED_RECORDS_WRONG", why: `the records of judged runs are not one run of every judged check, each with its seal: ${wrong.join("; ")}` });
    if (foreign.length) problems.push({ code: "RELEASE_PR_FOREIGN", why: `a pull request of records of judged runs holds only them and at most one permission of a release: ${foreign.join(", ")}` });
    // The permission of a release still to come: one of a version greater than every release of its kind the base
    // holds, an entry of releases.md or a record of a product's release, so that the permission of a release made
    // already admits no records of a later run (rule.judged-records-pr, D-260).
    const lsTree = (dir) => (dir ? (out(git(top, "ls-tree", "--name-only", `${b}:${dir}`)) ?? "").split("\n").filter(Boolean) : []);
    const made = {
      protocol: [START_VERSION, ...(places.protocol ? parseReleasesFile(fileAt(top, b, places.protocol) ?? "").entries.map((e) => e.version) : [])],
      product: places.products.flatMap((x) => lsTree(x.releases).map((f) => f.replace(/\.md$/, "")).filter((v) => /^\d+\.\d+\.\d+$/.test(v))),
    };
    const toCome = (scope) => {
      const m = /^(product-)?release-(\d+)-(\d+)-(\d+)$/.exec(scope ?? "");
      if (!m) return false;
      const v = `${m[2]}.${m[3]}.${m[4]}`;
      return (m[1] ? made.product : made.protocol).every((x) => compareVersions(v, x) > 0);
    };
    if (![...basePubs, ...pubsAdded].some((x) => toCome(x.scope))) problems.push({ code: "RELEASE_UNPERMITTED", why: "no permission of the owner to publish a release still to come, release-<version> or product-release-<version> greater than every release of its kind on the base, is on the base or added by the pull request: a permission of a goal, or of a release made already, publishes no later run" });
    return problems;
  }
  // A release: one entry appended to releases.md, or one record of a product's release added.
  const wrong = [];
  const releases = [];
  if (taskPaths.includes(places.protocol)) {
    const before = fileAt(top, mb, places.protocol);
    const after = fileAt(top, h, places.protocol) ?? "";
    const [pb, pa] = [parseReleasesFile(before ?? ""), parseReleasesFile(after)];
    const e = pa.entries.at(-1);
    if (pa.malformed.length) wrong.push(`entries that cannot be read: ${pa.malformed.join("; ")}`);
    else if (!e || pa.entries.length !== pb.entries.length + 1 || after !== appendEntry(before, e)) wrong.push(`${places.protocol} does not append exactly one entry to the base's, as the release action appends it, every entry and the text before them kept`);
    else {
      const known = [START_VERSION, ...pb.entries.map((x) => x.version)];
      if (known.some((v) => compareVersions(e.version, v) <= 0)) wrong.push(`v${e.version} is not greater than every release, ${known.sort(compareVersions).at(-1)}`);
      const line = must(top, "rev-list", "--first-parent", b).split("\n");
      if (!line.includes(e.verified)) wrong.push(`the verified commit ${e.verified.slice(0, 12)} of v${e.version} is not on the first-parent history of the base, main`);
      // Its release commit, which the publication tags, is in the pull request (inv.release-tagged, D-260).
      else if (!releaseCommitOf(top, h, e, places.protocol)) wrong.push(`v${e.version} has no release commit in the pull request, the child of its verified commit ${e.verified.slice(0, 12)} that adds only its entry, which the publication tags: release.mjs ${e.version} makes it`);
      releases.push({ version: e.version, scope: releaseScope(e.version), verified: e.verified });
    }
  }
  for (const product of places.products) {
    const files = taskPaths.filter((p) => under(p, product.releases));
    if (!files.length) continue;
    for (const p of files) {
      const name = p.split("/").at(-1);
      const was = out(git(top, "rev-parse", "--verify", "--quiet", `${mb}:${p}`));
      const text = out(git(top, "cat-file", "blob", `${h}:${p}`));
      const version = text?.match(/^Version:[ \t]*(\S+)\s*$/m)?.[1];
      if (was) wrong.push(`${p}: a record the base holds is changed or removed`);
      else if (!text || !version || name !== releaseFileName(version)) wrong.push(`${p}: not a record of a release named by its version`);
      else releases.push({ version, scope: releaseScope(version, true), commit: text.match(/^Commit:[ \t]*([0-9a-f]{40})\s*$/m)?.[1] ?? null, config: product.config, path: p, sealed: sealState(text).state === "valid" });
    }
  }
  if (releases.length > 1) wrong.push(`${releases.length} releases, ${releases.map((x) => x.scope).join(", ")}: a pull request of a release record holds one`);
  if (wrong.length) problems.push({ code: "RELEASE_ENTRY_WRONG", why: wrong.join("; ") });
  // The proof of the run (rule.release-run-proven, D-261): for an entry, the tool's sealed record of the run of
  // npm test, test:audit and the check on its verified commit, which the pull request adds or the base holds; for a
  // record of a product's release, the seal release.mjs --product puts on it after its checks ran. A run again
  // below is no such proof, and the record's Tool: and its integrity prove the version of the tool, never a run.
  for (const r of releases) {
    if (r.verified) {
      const why = runProofWrong([...releaseRunsAt(top, b, recordsPath), ...releaseRunsAt(top, h, recordsPath)], { version: r.version, verified: r.verified });
      if (why) problems.push({ code: "RELEASE_RUN_UNPROVEN", why: `v${r.version}: ${why}` });
    } else if (!r.sealed) problems.push({ code: "RELEASE_RUN_UNPROVEN", why: `${r.path}: no valid seal of release.mjs --product, which puts it on the record after the checks its commit's configuration requires ran there: a record by hand proves no run, however intact` });
  }
  // npm test and the check pass on the verified commit of an entry that holds, run here, with main's code, by
  // the function the publication runs them with: the pull request itself refuses a release whose verified
  // commit fails (D-260). The commit is main's, merged through this gate, so its code is no pull request's.
  if (!wrong.length)
    for (const { version, verified } of releases.filter((x) => x.verified)) {
      const run = protocolChecks({ top, commit: verified });
      const failed = run.error ? [{ command: "the checks", output: run.error }] : run.results.filter((x) => x.result !== "pass");
      for (const f of failed) problems.push({ code: "RELEASE_TESTS_FAILED", why: `v${version}: ${f.command} failed on the verified commit ${verified.slice(0, 12)}: ${f.output.trim().split("\n").slice(-3).join(" / ")}` });
    }
  // What holds a release where it is admitted (rule.release-needs-evidence, D-261), by the one function of every
  // such point: its evidence at its commit, and the checks of run due at the base, main's tip.
  if (!wrong.length)
    for (const r of releases) {
      const configs = r.verified ? (baseCfg.protocolReleases?.evidence ?? []).map((x) => repoPath(dirname(cfgPath) === "." ? "" : dirname(cfgPath), x)) : r.commit ? [r.config] : [];
      if (!configs.length) continue;
      const ev = releaseHold({ top, commit: r.verified ?? r.commit, configs, judged: r.verified ? () => true : () => false, tip: b });
      const what = `${r.scope} of ${(r.verified ?? r.commit).slice(0, 12)}`;
      if (ev.missing.length) problems.push({ code: "RELEASE_JUDGED_MISSING", why: `${what}: ${ev.missing.join("; ")}` });
      if (ev.screens?.length) problems.push({ code: "RELEASE_SCREEN_MISSING", why: `${what}: a judged check of a view counts only by a record that names its screen: ${ev.screens.join("; ")}` });
      if (ev.due.length || ev.dueNow.length) problems.push({ code: "RELEASE_RUN_DUE", why: `${what}: checks of run due ${[...ev.due.map((x) => `at its commit: ${x}`), ...ev.dueNow].join("; ")}` });
    }
  const scope = releases.length === 1 ? releases[0].scope : null;
  // At most one permission, of this very release; any other record is foreign.
  const others = pubsAdded.filter((x) => x.scope !== scope || pubsAdded.filter((y) => y.scope === scope).indexOf(x) > 0);
  foreign.push(...others.map((x) => `${recordsPath}/${x.file}`));
  if (scope && !permitted(scope)) problems.push({ code: "RELEASE_UNPERMITTED", why: `no permission of the owner to publish ${scope} is on the base or added by the pull request: a permission of a goal, or of another version, publishes no release` });
  // The verdicts of the change, on the commit that adds the record: each check --review lists, at most one each.
  if (cfg.manualRuns) {
    const work = workCommit(cfg, h, b);
    const from = mergeBase(top, b, work);
    const list = from ? changeList({ cfg, top, commit: work, from, tmp: join(tmp, "release-lists") }) : [];
    const runsDir = filesAt(top, h, runsRel, join(tmp, "release-runs"));
    const { runs } = existsSync(runsDir) ? parseRuns(runsDir, { has: () => true }, { latinOnly: cfg.records.latinOnly }) : { runs: [] };
    const resolve = (c) => (/^[0-9a-f]{7,40}$/.test(String(c ?? "")) ? full(top, c) : null);
    const ofPr = runs.filter((r) => verdictFiles.includes(`${runsRel}/${r.file}`));
    const listed = new Map(list.map((x) => [x.id, x]));
    for (const r of ofPr) {
      if (!listed.has(r.check) || resolve(r.commit) !== work || ofPr.filter((x) => x.check === r.check).length > 1) foreign.push(`${runsRel}/${r.file} (a verdict ${!listed.has(r.check) ? "of a check the list does not name" : resolve(r.commit) !== work ? `of another commit than ${work.slice(0, 12)}, the one that adds the record` : "more than one of its check"})`);
    }
    for (const x of list) {
      const v = changeVerdict({ top, runs: ofPr, id: x.id, stamp: x.stamp, commit: work, dirs, resolve });
      if (PASS_ONLY.includes(x.id)) {
        const rule = x.id === WALK_CHECK ? "a release is merged only after a blind walk that passed (rule.walk-before-release)" : "a release is merged only when its reviewer verified it, a pass (rule.intact-is-not-run)";
        if (!v.current) problems.push({ code: "VERDICT_MISSING", why: `${x.id}: no verdict on ${work.slice(0, 12)}, the commit that adds the record of the release` });
        else if (v.current.verdict === "fail") problems.push({ code: "VERDICT_FAILED", why: `${x.id}: ${v.current.file} fails the release` });
        else if (v.current.verdict !== "pass") problems.push({ code: "RELEASE_UNVERIFIED", why: `${x.id}: ${v.current.file} is a ${v.current.verdict}: ${rule}` });
        continue;
      }
      const p = verdictWhy(x.id, v, { commit: work, stamp: x.stamp, rounds: [], fixes: [], passed: new Set(), root: at.root, runs: ofPr });
      if (p) problems.push(p);
    }
  }
  if (foreign.length) problems.push({ code: "RELEASE_PR_FOREIGN", why: `a pull request of a release record holds only the record, at most one permission of that release, the record of the run of its checks and the verdicts of its change: ${[...new Set(foreign)].join(", ")}` });
  // In the order of the gates, each kept whatever the later ones say (D-260).
  const rank = (c) => (RELEASE_ORDER.includes(c) ? RELEASE_ORDER.indexOf(c) : RELEASE_ORDER.length);
  return problems.map((p, i) => [p, i]).sort((a, b) => rank(a[0].code) - rank(b[0].code) || a[1] - b[1]).map(([p]) => p);
}

// ── The gate of verdicts (rule.verdicts-hold-merge, D-187) ─────────────────────────────────────────────
// The codes of the gate of verdicts, where the configuration at the base sets mergeGate.verdicts: a check of
// the list of the change with no verdict of the change; one whose verdict is a fail not decided, without a
// class or carried; a not-run or a not-applicable without its reason; the check of errors in code given on
// another commit than the checked one; after a narrow round with findings, no issue of verdicts or an
// incomplete one; and a finding with no decision, or whose test the record of done does not show passed.
// ont: field.merge-gate.verdicts, rule.verdicts-hold-merge, derived.change-list, derived.change-verdict, rule.one-issue-after-narrow, rule.round-verdicts
export const VERDICT_CODES = ["VERDICT_MISSING", "VERDICT_FAILED", "VERDICT_UNREASONED", "VERDICT_RUN_UNSHOWN", "VERDICT_SKIPPED", "VERDICT_NOT_OF_CHANGE", "ISSUE_MISSING", "FIX_UNTESTED"];
const TOOL_DIR = dirname(fileURLToPath(import.meta.url));

// The list of the change (derived.change-list): the checks `--review <from>` of the configuration gives at
// commit, each with its stamp there, computed by this code, the base's, in a working tree of its own made
// from Git's objects outside the clone's working tree, with no hook run and no brief kept; the check reads
// the files there as data and ends before it would import anything of the project. A failure is an error.
export function changeList({ cfg, top, commit, from, tmp }) {
  const key = `${commit}|${from}`;
  const memo = (changeList.memo ??= new Map());
  if (memo.has(key)) return memo.get(key);
  const wt = join(tmp, `list-${memo.size}`);
  mkdirSync(tmp, { recursive: true });
  must(top, "-c", "core.hooksPath=/dev/null", "worktree", "add", "--quiet", "--detach", wt, commit);
  try {
    const cfgRel = relative(top, cfg.file).split("\\").join("/");
    // The checker of the base reads only the files of the checked tree (D-187, D-188, D-190). Early, before
    // it runs: the configuration's own path, before it is read, every path it names, and every link of the
    // tree resolve inside it by their real paths. The hold is the read itself: the checker runs with
    // --confine, so that each file it reads, whatever named it, passes the boundary of lib.mjs, and a
    // read outside ends the run with no list.
    const outside = pathsOutside(join(wt, cfgRel), wt);
    if (outside.length) throw new GitError(`the configuration at ${commit.slice(0, 12)} names paths outside its tree, by itself, by a path it names or by a link of the tree, which the guard does not read: ${outside.join(", ")}`);
    const r = spawnSync(process.execPath, [join(TOOL_DIR, "ont-check.mjs"), "--config", join(wt, cfgRel), "--review", from, "--json", "--confine", wt], { cwd: wt, encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 });
    const refused = `${r.stderr ?? ""}`.split("\n").find((l) => l.startsWith(`${OUTSIDE_LINE} `));
    if (refused || r.status === OUTSIDE_EXIT) throw new GitError(`the checker at ${commit.slice(0, 12)} would read a path outside its tree, which the guard refuses, and gives no list: ${refused ? refused.slice(OUTSIDE_LINE.length + 1) : "(no path named)"}`);
    const line = (r.stdout ?? "").split("\n").find((l) => l.startsWith("REVIEW_JSON "));
    if (!line) throw new GitError(`the list of the change at ${commit.slice(0, 12)} from ${from.slice(0, 12)} cannot be computed: ${`${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-3).join(" / ")}`);
    const json = JSON.parse(line.slice("REVIEW_JSON ".length));
    // The list, with the current stamp of the check of findings that matter beside it, which the verdict of
    // the findings of the last round is held at, listed or not (rule.findings-mislead).
    const list = Object.assign(json.checks, { findingsStamp: json.findingsStamp ?? null });
    memo.set(key, list);
    return list;
  } finally {
    git(top, "worktree", "remove", "--force", wt);
    git(top, "worktree", "prune");
  }
}

// What of a tree at root would take the checker out of it, each named once (D-188): every link in the tree
// whose real path, or for a link that resolves to nothing its target, is outside root, at any depth, so that
// no file a directory of the configuration holds is read from outside; the configuration's file, checked
// before it is read; and, once it is inside, each path the configuration names, as the loader resolves it,
// by "..", by an absolute path or by a link. A configuration that cannot be loaded is one whose paths cannot
// be told, and is named whole. The links are found by lstat, without following any.
export function pathsOutside(cfgFile, root) {
  // The test of the boundary the checker's reads pass, the same function (D-190).
  const leaves = (p) => Boolean(outsideOf(root)(p));
  const found = new Set();
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (dir === root && e.name === ".git") continue;
      const p = join(dir, e.name);
      if (e.isSymbolicLink()) {
        if (leaves(p)) found.add(`${relative(root, p)} (a link)`);
      } else if (e.isDirectory()) walk(p);
    }
  };
  walk(root);
  if (leaves(cfgFile)) found.add(cfgFile);
  if (found.size) return [...found].sort();
  let loaded;
  try {
    loaded = loadConfig(cfgFile);
  } catch (e) {
    return [`${relative(root, cfgFile)} (${String(e.message ?? e).split("\n")[0]})`];
  }
  const named = (v) => {
    if (typeof v === "string") {
      if (v.startsWith("/") && leaves(v)) found.add(v);
    } else if (Array.isArray(v)) v.forEach(named);
    else if (v && typeof v === "object" && !(v instanceof RegExp)) Object.values(v).forEach(named);
  };
  named(loaded);
  return [...found].sort();
}

// The verdict of the change of a check (derived.change-verdict): its latest record, of any verdict, on the
// commit at the stamp, or a record of a run outside a review at the stamp on a commit from which nothing
// outside the records changed up to it; the records the pull request gave the check on another commit, for
// the code of a verdict not of the change.
// A carry of a check that is never carried, which the writer refuses, is no verdict of it (D-192).
function changeVerdict({ top, runs, id, stamp, commit, dirs, resolve }) {
  const own = runs.filter((r) => r.check === id && !(r.carried && NEVER_CARRIED.has(id)));
  const on = own.filter((r) => r.stamp === stamp && (r.origin !== "run" ? resolve(r.commit) === commit : runFresh(top, r.commit, commit, dirs, resolve)));
  const current = on.sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file)).at(-1) ?? null;
  return { current, elsewhere: own.filter((r) => r.origin !== "run" && resolve(r.commit) !== commit) };
}
const runFresh = (top, from, to, dirs, resolve) => {
  const c = resolve(from);
  if (!c || !isAncestor(top, c, to)) return false;
  return !changedBetween(top, c, to).some((p) => !isRecordPath(p, dirs));
};

// What a fail's class is decided by (rule.verdicts-hold-merge): filed by a round of the task's result,
// limitation or later; or named with a test in a record of fixes of the range, which counts only when the
// record of done that ended the range shows the test passed. null when nothing decides it.
// A filing of a record of fixes counts only as a filing of a round does (rule.findings-filed): a limitation in
// docs/limitations.md, one for later in a file under issues/, and that file, at the head, holds the class
// word for word; root is the head's files the guard copied from Git's objects.
const filedHolds = (x, cls, root) => {
  const dest = x.fix === "limitation" ? x.file === LIMITATIONS_FILE : x.fix === "later" && String(x.file ?? "").startsWith(LATER_DIR);
  if (!dest || !root || x.file.split("/").includes("..")) return false;
  const path = join(root, x.file);
  if (outsideOf(root)(path)) return false;
  return existsSync(path) && readFileSync(path, "utf8").includes(cls);
};
function classDecision(cls, { rounds, fixes, passed, root = null, ticketed = () => false }) {
  const found = (r) => [...r.findings, ...(r.acceptance?.findings ?? [])];
  if (ticketed(cls)) return "filed";
  if (rounds.some((r) => found(r).some((x) => x.cls === cls && x.filed))) return "filed";
  if (fixes.some((f) => (f.filed ?? []).some((x) => x.cls === cls && filedHolds(x, cls, root)))) return "filed";
  const tests = fixes.flatMap((f) => f.tests).filter((t) => t.cls === cls);
  if (!tests.length) return null;
  return tests.some((t) => passed.has(`${t.file} · ${t.test}`)) ? "tested" : "untested";
}

// The providers of agents a text names, by the words a provider's agents go by (D-292).
const PROVIDERS = [
  ["Anthropic", /anthropic|claude/i],
  ["OpenAI", /openai|codex|\bgpt/i],
  ["Google", /google|gemini/i],
];
export const providersOf = (text) => PROVIDERS.filter(([, re]) => re.test(text ?? "")).map(([p]) => p);
// The reviewer of a change of a rule is not its writer (action.critique-change, skills/change-review, D-292): the
// writers of the change are the providers its commits outside the records name, by their author and their
// Co-Authored-By: trailers, from the base of the list to the checked commit, the first of them the executor's;
// a verdict of the check of the critique holds only when its By: names a provider, the first commit names
// one, and no commit of the change names the reviewer's: the executor's provider is VERDICT_MISSING, any later
// commit of the reviewer's provider, an edit of the reviewer before its verdict, VERDICT_NOT_OF_CHANGE. A By:
// line or a trailer written falsely is not caught (answer 1036 a).
// ont: action.critique-change, rule.reviewed-before-merge
function independence({ top, from, end, dirs, v }) {
  if (!v.current || v.current.verdict !== "pass") return null;
  const by = providersOf(v.current.by);
  const commits = must(top, "log", "--no-merges", "--reverse", "--format=%H%x00%an <%ae>%x00%B%x1e", `${from}..${end}`)
    .split("\x1e")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [commit, author, body] = x.split("\0");
      const trailers = (body ?? "").split("\n").filter((l) => /^Co-Authored-By:/i.test(l)).join("\n");
      return { commit, providers: providersOf(`${author}\n${trailers}`) };
    })
    .filter((c) => {
      const parent = out(git(top, "rev-parse", "--verify", "--quiet", `${c.commit}^`))?.trim();
      return !parent || changedBetween(top, parent, c.commit).some((p) => !isRecordPath(p, dirs));
    });
  const first = commits[0]?.providers ?? [];
  const id = CRITIQUE_CHECK;
  if (!by.length) return { code: "VERDICT_MISSING", why: `${id}: ${v.current.file} names on its By: line no provider of an agent, so the reviewer's independence from the writer cannot be told` };
  if (!first.length) return { code: "VERDICT_MISSING", why: `${id}: the first commit of the change outside the records names no provider of its executor by its author or a Co-Authored-By: trailer, so the reviewer's independence cannot be told` };
  if (by.some((x) => first.includes(x))) return { code: "VERDICT_MISSING", why: `${id}: ${v.current.file} is given by ${by.join(", ")}, the provider of the executor of the change: no verdict of a reviewer of another provider` };
  const edit = commits.find((c) => c.providers.some((x) => by.includes(x)));
  if (edit) return { code: "VERDICT_NOT_OF_CHANGE", why: `${id}: ${v.current.file} is given by ${by.join(", ")}, whose provider made the commit ${edit.commit.slice(0, 12)} of the change: the reviewer edited what it judged` };
  return null;
}

// Whether a verdict of the change holds, with its code when it does not. A check of review of the text the
// configuration names under review.textChecks takes only a pass: a not run or a not applicable of it, whatever
// its reason, is VERDICT_SKIPPED, and a fail of it is VERDICT_FAILED whatever decides its class
// (field.agent-rules.text-checks, D-290).
// ont: field.agent-rules.text-checks
export function verdictWhy(id, v, ctx) {
  if (!v.current) {
    if (id === CODE_CHECK && v.elsewhere.length) return { code: "VERDICT_NOT_OF_CHANGE", why: `${id}: its records of the pull request, ${v.elsewhere.map((r) => `${r.file} on ${r.commit}`).join(", ")}, are not on the checked commit ${ctx.commit.slice(0, 12)}` };
    return { code: "VERDICT_MISSING", why: `${id}: no record of a verdict on the checked commit ${ctx.commit.slice(0, 12)} at its stamp ${ctx.stamp}` };
  }
  const r = v.current;
  // A pass or a fail of a check of run that does not show its run (inv.run-verdict-shows-run, D-240).
  const unshown = (r.verdict === "pass" || r.verdict === "fail") && ctx.shown ? ctx.shown(id, r) : null;
  if (unshown) return { code: "VERDICT_RUN_UNSHOWN", why: unshown };
  if (r.verdict === "pass") return null;
  // A carry's citation is no reason: the reason is the carried record's own (D-192).
  if ((r.verdict === "not-run" || r.verdict === "not-applicable") && ctx.strict?.has(id)) return { code: "VERDICT_SKIPPED", why: `${id}: ${r.file} is a ${r.verdict}, and a check of review of the text takes only a pass on a change of text` };
  if (r.verdict === "not-run" || r.verdict === "not-applicable") return reasonOf(r, ctx.runs ?? []) ? null : { code: "VERDICT_UNREASONED", why: `${id}: ${r.file} is a ${r.verdict} without its reason${r.carried ? `, carried from ${r.carried}, which gives none of its own` : ""}` };
  if (r.carried) return { code: "VERDICT_FAILED", why: `${id}: ${r.file} carries the fail ${r.carried}, and a carried fail needs a new pass` };
  // A fail of a check of review of the text is never decided by its class: no round, ticket or test of a fix
  // files it away, only a pass holds the merge.
  if (ctx.strict?.has(id)) return { code: "VERDICT_FAILED", why: `${id}: ${r.file} is a fail, and a check of review of the text takes only a pass, whatever filed or tested its class` };
  const classes = r.class ? r.class.split(CLASS_SEP).map((x) => x.trim()).filter(Boolean) : [];
  if (!classes.length) return { code: "VERDICT_FAILED", why: `${id}: ${r.file} is a fail without a class of its findings` };
  const open = classes.map((c) => [c, classDecision(c, ctx)]).filter(([, d]) => d !== "filed" && d !== "tested");
  if (!open.length) return null;
  const untested = open.filter(([, d]) => d === "untested");
  if (untested.length === open.length) return { code: "FIX_UNTESTED", why: `${id}: ${r.file} fails with ${untested.map(([c]) => `"${c}"`).join(", ")}, whose test the record of done that ended the range does not show passed` };
  return { code: "VERDICT_FAILED", why: `${id}: ${r.file} fails with ${open.map(([c]) => `"${c}"`).join(", ")}, which no round filed and no record of fixes holds with a test` };
}

// What the gate of verdicts refuses in a change of a task whose next action at the head is the merge
// (rule.verdicts-hold-merge, rule.one-issue-after-narrow, rule.round-verdicts, D-187): each check of the list
// of the change without a verdict of the change that holds, with its code.
function verdictProblems({ cfg, top, b, h, at, task, next, end, tmp, runShown = false, textChecks = [] }) {
  if (!cfg.manualRuns) return [{ code: "VERDICT_MISSING", why: `the configuration ${cfg.file} names no directory of verdicts` }];
  const dirs = recordDirs(cfg, top);
  const rel = relative(top, cfg.manualRuns.dir).split("\\").join("/");
  const memo = new Map();
  const resolve = (c) => {
    const k = String(c ?? "");
    if (!memo.has(k)) memo.set(k, /^[0-9a-f]{7,40}$/.test(k) ? full(top, k) : null);
    return memo.get(k);
  };
  const inputs = at.inputs();
  const runsDir = filesAt(top, h, rel, join(tmp, "runs"));
  const { runs } = existsSync(runsDir) ? parseRuns(runsDir, { has: () => true }, { latinOnly: cfg.records.latinOnly }) : { runs: [] };
  const range = next.result?.fixes?.done ? next.result.fixes : null;
  const fixes = range ? (inputs.records.fixes ?? []).filter((f) => f.task === task && f.round === range.narrow.file) : [];
  const passed = new Set(range ? (range.done.fixTests ?? []).filter((t) => t.result === "passed").map((t) => `${t.file} · ${t.test}`) : []);
  // A class is filed only by the round that ended the step, by the one function of the end of a step, or,
  // when the record of done of a range ended it, by the narrow round of that range, the last of the window,
  // for the verdicts of the result it checked; or decided in the records of fixes of its range. A filing of
  // an earlier round waives no later fail, and a fail of the one issue is decided only in the records of
  // fixes (D-187, D-188).
  const w = roundWindow({ rounds: inputs.rounds, done: inputs.records.done, approvals: inputs.records.approvals, task });
  const closing = w.end?.kind === "round" ? w.end.round : (w.end?.narrow ?? null);
  // After the owner's answer with the outcome merge as is, a fail of a class left is decided by its ticket
  // for later (D-211).
  const accepted = next.result?.accepted ? new Set(next.result.classes) : null;
  // Only a class the answer put off, a finding left of the round it names, is decided by a ticket; a fail of
  // any other class stays a fail, whatever ticket holds its words (D-213).
  const ticketed = (cls) => Boolean(accepted?.has(cls)) && Boolean(ticketOf(inputs.records.tickets ?? [], cls));
  // Where the configuration at the base lists VERDICT_RUN_UNSHOWN, a pass or a fail of a check of run of the
  // list, of a record the pull request adds, shows its run; a carry by the record it rests on, and one the
  // base holds without a way is read as before, as is every record the base holds (inv.run-verdict-shows-run,
  // inv.records-immutable, D-240).
  // ont: inv.run-verdict-shows-run
  const proofs = new Map();
  const baseRuns = runShown ? filesAt(top, b, rel, join(tmp, "base-runs")) : null;
  const atBase = new Set(baseRuns && existsSync(baseRuns) ? readdirSync(baseRuns) : []);
  const shown = (id, r) => {
    const check = { id, proof: proofs.get(id) };
    if (!runHeld(check) || atBase.has(r.file)) return null;
    const o = originOf(r, runs);
    if (o !== r && !o.way && atBase.has(o.file)) return null;
    const why = runShownWhy({ check, verdict: r.verdict, way: o.way, evidence: o.evidence });
    return why && `${id}: ${r.file}${o !== r ? `, carrying ${o.file},` : ""} does not show its run: ${why}`;
  };
    // The checks of review of the text, which take only a pass, by the configuration at the base (D-290).
  const strict = new Set(textChecks);
  const ctxOf = (commit, stamp, ofIssue = false) => ({ commit, stamp, rounds: closing && !ofIssue ? [closing] : [], fixes, passed, root: at.root, runs, ticketed, strict, shown: runShown ? shown : null });
  const problems = [];
  // A check held on a commit; on the issue, a missing record is an incomplete issue and a class not
  // decided a finding with no decision.
  const fails = new Set();
  // The base of the list of the change, from which the commits of its writers are read.
  let from = null;
  const hold = (id, stamp, commit, ofIssue = false, proof = undefined) => {
    if (proof !== undefined) proofs.set(id, proof);
    // The issue is held only by verdicts given on its own diff, whose Base: is the narrow round's commit; a
    // record of a run outside a review names no base, and holds no issue.
    const of = ofIssue ? runs.filter((r) => r.base && resolve(r.base) === resolve(range.from)) : runs;
    const v = changeVerdict({ top, runs: of, id, stamp, commit, dirs, resolve });
    if (v.current?.verdict === "fail") fails.add(commit);
    const p = verdictWhy(id, v, ctxOf(commit, stamp, ofIssue)) ?? (id === CRITIQUE_CHECK && from ? independence({ top, from, end: commit, dirs, v }) : null);
    if (!p) return;
    if (ofIssue && p.code === "VERDICT_MISSING") p.code = "ISSUE_MISSING";
    if (ofIssue && p.code === "VERDICT_FAILED" && v.current?.class && !v.current.carried) p.code = "FIX_UNTESTED";
    problems.push(p);
  };
  hold.failsOn = (c) => fails.has(c);
  hold.root = at.root;
  // The one issue the latest record of fixes of the range names, for a pass of the analysis given there.
  const named = fixes.filter((f) => f.issue).sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file)).at(-1);
  const ofIssue = (x) => Boolean(range && named && resolve(x.commit) && resolve(x.commit) === resolve(named.issue) && x.base && resolve(x.base) === resolve(range.from));
  problems.push(...roundVerdictProblems({ w, runs, ctx: ctxOf(end, null), ofIssue }));
  from = mergeBase(top, b, end);
  if (!from) return [{ code: "VERDICT_MISSING", why: `the checked commit ${end.slice(0, 12)} and the base have no common commit` }];
  const list = changeList({ cfg, top, commit: end, from, tmp: join(tmp, "lists") });
  problems.push(...findingsProblems({ w, runs, stamp: list.findingsStamp ?? null, resolve }));
  if (!range) {
    for (const x of list) hold(x.id, x.stamp, end, false, x.proof);
    return problems;
  }
  return problems.concat(issueProblems({ cfg, top, b, list, range, fixes, end, tmp, hold, resolve }));
}

// The verdicts of the record of a round in the window of the step the merged result ended (rule.round-verdicts,
// D-187): from the end of the step before it up to the round, or the record of done, that ended it. Each round
// of it whose brief named the checks of the record of a round has a verdict of each, given after its brief and
// before it; a fail holds the merge unless its classes are decided as a fail of the change is, by the round
// that ended the step or the records of fixes (ctx), never by a filing of an earlier round of the window; and
// a fail of the analysis of the cause only when the latest verdict of that check after it in the window, of
// a round or of the one issue, is a pass on a corrected analysis, of a round whose Cause: is another, or of
// the one issue, whose record names the hash of the corrected analysis: a later fail, a not-run, or an issue
// without that check leaves it failed. A round with no Round-checks:, recorded before the rule, is read as
// before.
// The rounds of the window of the step the merged result ended: after the end of the step before it, up to
// the round, or the record of done, that ended it.
function stepWindow(w) {
  const before = w.ends.at(-2);
  return w.all.filter((r) => (!before || r.time > before.time) && (!w.end || r.time <= w.end.time));
}
// The findings of the last narrow round of the window, which no next round judges, held by a verdict of
// findings that matter of that round, on its diff at the stamp of the check the list of the change gives
// (rule.findings-mislead, D-292).
function findingsProblems({ w, runs, stamp, resolve }) {
  const left = unjudgedFindings(stepWindow(w), runs, { stamp, resolve });
  if (!left) return [];
  if (left.verdict?.verdict === "fail") return [{ code: "VERDICT_FAILED", why: `${FINDINGS_CHECK}: ${left.verdict.file} fails the findings of the last round ${left.file}` }];
  return [{ code: "VERDICT_MISSING", why: `${FINDINGS_CHECK}: no verdict on the findings of the last round ${left.file}, given after it on its diff, Base: the commit it reviewed${stamp ? `, at the stamp ${stamp}` : ""}${left.verdict ? `: the latest, ${left.verdict.file}, is a ${left.verdict.verdict}, which judges nothing` : ""}` }];
}
function roundVerdictProblems({ w, runs, ctx, ofIssue = () => false }) {
  const closing = w.end;
  const win = stepWindow(w);
  const until = closing?.time ?? "9999";
  const problems = [];
  const causes = causeFailures(runs, win, { ofIssue, until });
  for (const r of win) {
    for (const id of r.roundChecks ?? []) {
      const given = runs.filter((x) => x.check === id && !(x.carried && NEVER_CARRIED.has(id)) && r.briefTime && x.time >= r.briefTime && x.time <= r.time).sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file));
      const v = given.at(-1);
      if (!v) {
        problems.push({ code: "VERDICT_MISSING", why: `${id}: no verdict of the record of a round for ${r.file}, given after its brief` });
        continue;
      }
      if (v.verdict === "pass") continue;
      if (v.verdict === "not-run" || v.verdict === "not-applicable") {
        if (!reasonOf(v, runs)) problems.push({ code: "VERDICT_UNREASONED", why: `${id}: ${v.file}, for ${r.file}, is a ${v.verdict} without its reason${v.carried ? `, carried from ${v.carried}, which gives none of its own` : ""}` });
        continue;
      }
      if (id === CAUSE_ROUND_CHECK) {
        // Decided by the one derivation the writer of the brief reads too, causeFailures (D-190).
        const f = causes.find((x) => x.round === r);
        if (f) problems.push({ code: "VERDICT_FAILED", why: `${id}: ${f.run.file} failed the analysis of the cause of ${r.file}, and no later pass in the window was given on a corrected analysis${f.last ? `: the latest verdict of the check after it, ${f.last.file}, is ${f.last.verdict === "pass" ? "a pass on no corrected analysis" : `a ${f.last.verdict}`}` : ""}` });
        continue;
      }
      const p = verdictWhy(id, { current: v, elsewhere: [] }, ctx);
      if (p) problems.push({ ...p, why: `${p.why} (a verdict of the record of a round, for ${r.file})` });
    }
  }
  return problems;
}

// After a narrow round with findings (rule.one-issue-after-narrow, D-187): the one issue of verdicts, named
// by the latest record of fixes of the narrow round that names one, at a commit of the range; each check of
// its list, on its own diff from the narrow round's commit, has its record on that commit; each check of the
// final list is held by the issue when it lists it, else by the record of the result the narrow round
// checked, else by the range with no verdict; each finding of the issue and of the usual path of the narrow
// round is decided by a test the record of done shows passed, or filed; an issue with no findings is
// followed by done on its own commit.
function issueProblems({ cfg, top, b, list, range, fixes, end, tmp, hold, resolve }) {
  const narrow = resolve(range.from);
  if (!narrow) return [{ code: "ISSUE_MISSING", why: `the commit of the narrow round ${range.narrow.file}, ${range.from}, is not a commit of this clone` }];
  const named = fixes.filter((f) => f.issue).sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file)).at(-1);
  if (!named) return [{ code: "ISSUE_MISSING", why: `no record of fixes of ${range.narrow.file} names the one issue of verdicts: round.mjs fixes --issue <commit>` }];
  const issue = resolve(named.issue);
  if (!issue || issue === narrow || !isAncestor(top, narrow, issue) || !isAncestor(top, issue, end))
    return [{ code: "ISSUE_MISSING", why: `the issue ${named.issue} that ${named.file} names is not a commit of the range of fixes after ${range.narrow.file}` }];
  const problems = [];
  const issueList = changeList({ cfg, top, commit: issue, from: narrow, tmp: join(tmp, "lists") });
  for (const x of issueList) hold(x.id, x.stamp, issue, true, x.proof);
  const inIssue = new Set(issueList.map((x) => x.id));
  const nb = mergeBase(top, b, narrow);
  const narrowList = nb ? new Map(changeList({ cfg, top, commit: narrow, from: nb, tmp: join(tmp, "lists") }).map((x) => [x.id, x])) : new Map();
  // (a) the issue's; (b) the narrow round's result's; (c) the range's, with no verdict.
  for (const x of list) {
    if (inIssue.has(x.id)) continue;
    const n = narrowList.get(x.id);
    if (n) hold(x.id, n.stamp, narrow, false, x.proof);
  }
  // The findings to decide: the rows of the issue's table of findings and the findings of the usual path
  // of the narrow round; the classes of the issue's fails are decided where its records are held.
  const fromIssue = (named.issueFindings ?? []).map((cls) => ({ cls, of: `the issue at ${issue.slice(0, 12)}` }));
  const fromRound = [...range.narrow.findings, ...(range.narrow.acceptance?.findings ?? [])].filter((x) => x.ofChange && x.fixable).map((x) => ({ cls: x.cls, of: range.narrow.file }));
  const ctx = { rounds: [], fixes, root: hold.root, passed: new Set((range.done.fixTests ?? []).filter((t) => t.result === "passed").map((t) => `${t.file} · ${t.test}`)) };
  for (const f of [...fromIssue, ...fromRound]) {
    const d = classDecision(f.cls, ctx);
    if (d !== "filed" && d !== "tested") problems.push({ code: "FIX_UNTESTED", why: `"${f.cls}" of ${f.of}: ${d === "untested" ? "the record of done that ended the range does not show its test passed" : "no record of fixes decides it with a test or a filing"}` });
  }
  // An issue that found nothing: done on its own commit.
  const doneAt = resolve(range.done.commit);
  const sameOutsideRecords = doneAt && (doneAt === issue || (isAncestor(top, issue, doneAt) && !changedBetween(top, issue, doneAt).some((p) => !isRecordPath(p, recordDirs(cfg, top)))));
  if (!fromIssue.length && !hold.failsOn(issue) && !sameOutsideRecords)
    problems.push({ code: "ISSUE_MISSING", why: `the issue at ${issue.slice(0, 12)} found nothing, and the record of done ${range.done.file} is on another commit, ${range.done.commit}` });
  return problems;
}

// The guard: what the pull request from base to head changes among the gate paths, and which of those
// changes no record of a gate change approves, with the reason. A Git command that fails is an error.
// Whether the diff of a pull request touches a gate path of the configuration at its base (field.merge-gate.full-check,
// D-231): the paths from the merge base of the base and the head to the head, judged by isGatePath against
// mergeGate.paths of the configuration at the base, so that a pull request that takes a path out of the gate paths
// is judged by the base's. Fails closed: errors, never an answer, on a commit that is not there, no common commit,
// or a configuration at the base it cannot read.
export function gateTouched({ cfg, base, head }) {
  const top = out(git(cfg.base, "rev-parse", "--show-toplevel"))?.trim();
  if (!top) return { errors: ["not in a Git repository"] };
  const missing = [["base", base], ["head", head]].filter(([, c]) => !full(top, c ?? ""));
  if (missing.length) return { errors: missing.map(([k, c]) => `the ${k} ${c ?? "(none)"} is not a commit of this clone`) };
  const [b, h] = [full(top, base), full(top, head)];
  const mb = mergeBase(top, b, h);
  if (!mb) return { errors: [`the base ${b} and the head ${h} have no common commit`] };
  const at = relative(top, cfg.file).split("\\").join("/");
  const baseCfg = configAt(top, b, at);
  if (!baseCfg) return { errors: [`the configuration ${at} at the base ${b} cannot be read`] };
  const changed = changedBetween(top, mb, h);
  return { changed, touched: changed.filter((p) => isGatePath(p, baseCfg.mergeGate?.paths ?? [])) };
}

// The removal of a concept's row (action.remove-concept, D-251): each ID whose definition row the ontology of
// the merge base has and the head's has not, wherever the row stood, needs at the head a row of the retired IDs
// that names it, with its replacement or a dash, and an entry of the decision log the merge base has not, by its
// number, that names it in backticks; an entry of the base that names it, edited or not, records no retirement.
// A row moved to another section, or a term renamed with its ID kept, removes nothing. Read from Git's objects
// at both commits, so that the guard of main holds it; a configuration with no ontology or no log at the base
// or the head holds nothing.
// ont: action.remove-concept
export function removedUnretired({ cfg, top, mb, h }) {
  const at = (file, commit) => {
    if (!file) return null;
    const r = git(top, "show", `${commit}:${relative(top, file).split("\\").join("/")}`);
    return r.status === 0 ? r.stdout : null;
  };
  const [was, now] = [at(cfg.ontology, mb), at(cfg.ontology, h)];
  const [logWas, logNow] = [at(cfg.decisions?.file, mb), at(cfg.decisions?.file, h)];
  if (was === null || now === null || logNow === null) return [];
  const defined = (md) => {
    try {
      return new Set(Object.keys(parseGlossary(md).ONT));
    } catch {
      return new Set();
    }
  };
  const [before, after] = [defined(was), defined(now)];
  const removed = [...before].filter((x) => !after.has(x)).sort();
  if (!removed.length) return [];
  const retired = parseRetired(now, cfg.headings?.retired);
  const entries = (text) => {
    const heads = [...(text ?? "").matchAll(new RegExp(cfg.decisions.entry.source, "gm"))];
    return new Map(heads.map((m, i) => [m[1], text.slice(m.index, heads[i + 1]?.index ?? text.length).split(/\n#{1,2} /)[0]]));
  };
  const old = entries(logWas);
  const fresh = [...entries(logNow)].filter(([n]) => !old.has(n));
  return removed.flatMap((id) => {
    const lacks = [
      !retired.has(id) && "no row of the retired IDs names it",
      !fresh.some(([, body]) => body.includes(`\`${id}\``)) && "no entry of the decision log the merge base has not names it",
    ].filter(Boolean);
    return lacks.length ? [{ id, why: lacks.join("; ") }] : [];
  });
}

export function guard({ cfg, base, head }) {
  const top = out(git(cfg.base, "rev-parse", "--show-toplevel"))?.trim();
  if (!top) return { errors: ["not in a Git repository"] };
  if (!cfg.mergeGate) return { errors: [`the configuration ${cfg.file} names no mergeGate`] };
  const missing = [["base", base], ["head", head]].filter(([, c]) => !isCommit(top, c));
  if (missing.length) return { errors: missing.map(([k, c]) => `the ${k} ${c ?? "(none)"} is not a commit of this clone`) };
  const tmp = mkdtempSync(join(tmpdir(), "ont-gate-"));
  try {
    const [b, h] = [full(top, base), full(top, head)];
    const mb = mergeBase(top, b, h);
    if (!mb) return { errors: [`the base ${b} and the head ${h} have no common commit`] };
    const changed = changedBetween(top, mb, h);
    const gated = changed.filter((p) => isGatePath(p, cfg.mergeGate.paths));
    const records = recordProblems({ cfg, top, b, h, mb });
    const removed = removedUnretired({ cfg, top, mb, h });
    // The merge by the state of the task, only where the configuration at the base sets its key (D-260).
    const baseCfg = configAt(top, b, relative(top, cfg.file).split("\\").join("/"));
    const taskState = baseCfg?.mergeGate?.taskState === true;
    const at = taskState || gated.length ? recordsAt({ cfg, top, head: h, tmp: join(tmp, "head") }) : null;
    const ended = {};
    const task = taskState ? taskStateProblems({ cfg, top, b, h, mb, changed, at, baseCfg, tmp, out: ended }) : [];
    // The gate of verdicts, where the configuration at the base sets its key beside mergeGate.taskState,
    // on a change of a task whose next action at the head is the merge (rule.verdicts-hold-merge, D-187).
    const verdicts = taskState && baseCfg?.mergeGate?.verdicts === true;
    // A pass or a fail of a check of run shows its run, where the configuration at the base lists the code (D-240).
    const runShown = Object.values(baseCfg?.mergeGate?.codes ?? {}).flat().includes("VERDICT_RUN_UNSHOWN");
    if (verdicts && ended.end) task.push(...verdictProblems({ cfg, top, b, h, at, task: ended.task, next: ended.next, end: ended.end, tmp: join(tmp, "verdicts"), runShown, textChecks: Array.isArray(baseCfg?.review?.textChecks) ? baseCfg.review.textChecks : [] }));
    if (!gated.length) return { changed, gated, approved: [], refused: [], outside: [], notes: [], records, task, taskState, verdicts, removed };
    const { rounds, records: atHead, recordsPath } = at;
    // The commits of the pull request by their parents, so that the commit right after a named one is found.
    const children = new Map();
    for (const line of must(top, "rev-list", "--parents", h, `^${b}`).split("\n").filter(Boolean)) {
      const [c, ...parents] = line.split(" ");
      if (parents.length === 1) children.set(parents[0], [...(children.get(parents[0]) ?? []), c]);
    }
    const notes = [];
    const valid = [];
    // Of the records of a gate change the pull request adds, the latest by time for each task and item: an
    // earlier one, written before a later commit outside reviews/, is kept, never edited, and speaks no more.
    const added = atHead.gateChanges.filter((g) => changed.includes(`${recordsPath}/${g.file}`));
    const latest = added.filter((g) => !added.some((o) => o !== g && o.task === g.task && o.item === g.item && (o.time > g.time || (o.time === g.time && o.file > g.file))));
    for (const g of latest) {
      const file = `${recordsPath}/${g.file}`;
      const why = [];
      const approved = approvedHash(rounds, g.task, null, atHead.approvals);
      if (approved !== g.statementHash) why.push(`version ${g.statementHash.slice(0, 12)} of the statement of ${g.task} is not approved in force${approved ? ` (${approved.slice(0, 12)} is)` : ""}`);
      why.push(...unbound(top, { g, file, b, h, mb, children, ticketsAfter: g.task === ended.task && ended.next?.result?.accepted ? new Set(ended.next.result.tickets) : new Set() }));
      if (why.length) notes.push(`${g.file}: approves nothing: ${why.join("; ")}`);
      else valid.push(g);
    }
    const malformed = atHead.malformed.filter((m) => /gate-change/.test(m));
    notes.push(...malformed.map((m) => `${m} (cannot be read)`));
    const approved = [];
    const refused = [];
    // Under the key, a gate path the approval in force of the record's task does not list on Gate-paths: is
    // outside it, and an approval with no line lists none (inv.gate-path-in-approval, D-260).
    const outsideApproval = [];
    for (const p of gated) {
      const by = valid.filter((g) => g.paths.includes(p));
      if (by.length) approved.push({ path: p, by: by.map((g) => g.file) });
      else refused.push({ path: p, why: valid.length ? "no record of a gate change of the pull request names it" : "no record of a gate change of the pull request approves it" });
      if (taskState)
        for (const g of by) {
          const e = approvalInForce(rounds, g.task, null, atHead.approvals);
          if (!e?.gatePaths?.length || !isGatePath(p, e.gatePaths))
            outsideApproval.push({ path: p, why: `${e?.gatePaths?.length ? `not within the gate paths ${e.gatePaths.join(", ")}` : "no gate paths"} of the approval in force of ${g.task}${e ? `, ${e.file}` : ""}` });
        }
    }
    return { changed, gated, approved, refused, outside: outsideApproval, notes, records, task, taskState, verdicts, removed };
  } catch (e) {
    if (e instanceof GitError) return { errors: [e.message] };
    throw e;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// The steps that switch the gate on after the merge of the task that brings it, in their order, each with
// its calls of `gh api`, from the rule file (rule.gate-switched-on, D-163): the event policy that allows
// pull_request_target for the guard's workflow first, since GitHub blocks that event in a public
// repository without one, and the guard would not run on the pull request of records; that policy read
// back by its own call, whose response holds its conditions and rules where the list gives summaries, and
// the permissions of Actions; the pull request of records with both checks under their names and from
// their app; the ruleset created active; the ruleset read back and compared; the three refusal probes,
// the third's base and head read before main moves on and the tip of main after; their gate proofs, the
// first holding what the pull request of records showed, the third both commits of main; the probes'
// pull requests closed and their branches deleted. A rule file without a ruleset that requires checks of
// an app, or without a policy that allows pull_request_target, gives no steps but an error.
export function switchOnSteps(rules, { repo = "<owner>/<repo>", file = ".github/merge-gate.json" } = {}) {
  const ruleset = rules?.ruleset;
  const rule = (type) => ruleset?.rules?.find((r) => r.type === type)?.parameters;
  const required = rule("required_status_checks");
  const checks = required?.required_status_checks ?? [];
  if (!ruleset || !checks.length || checks.some((c) => !c.context || !Number.isInteger(c.integration_id))) throw new Error(`${file} holds no ruleset that requires checks by name and by app (integration_id)`);
  const policies = (rules.actions?.policies ?? []).filter((p) => (p.rules ?? []).some((r) => r.type === "restrict_action_events" && (r.parameters?.allowed_events ?? []).includes("pull_request_target")));
  if (!policies.length) throw new Error(`${file} holds no Actions policy that allows pull_request_target`);
  const perms = rules.actions?.permissions ?? {};
  const wf = rules.actions?.workflow ?? {};
  const names = checks.map((c) => c.context);
  const app = (c) => `${c.context} · success · app ${c.integration_id}`;
  const methods = rule("pull_request")?.allowed_merge_methods ?? [];
  // A body for gh api --input -, on one line in single quotes, so that the command is copied whole.
  const body = (x) => {
    const j = JSON.stringify(x);
    if (j.includes("'")) throw new Error(`a body of ${file} holds a single quote: ${j}`);
    return `echo '${j}'`;
  };
  const R = `repos/${repo}`;
  for (const p of policies) if (String(p.name).includes("'") || String(p.name).includes('"')) throw new Error(`a policy of ${file} has a quote in its name: ${p.name}`);
  const policyId = (p) => `gh api ${R}/actions/policies --jq '.policies[] | select(.name == "${p.name}") | .id'`;
  const policyGet = `gh api ${R}/actions/policies/<id> --jq '{name, enforcement, conditions, rules: [.rules[] | {type, parameters}]}'`;
  const mainTip = `gh api ${R}/commits/main --jq .sha`;
  const shaLines = `gh api ${R}/pulls/<n> --jq '[.head.sha, .base.sha] | @tsv'`;
  const checkRuns = `gh api ${R}/commits/<head>/check-runs --jq '.check_runs[] | [.name, .conclusion, .app.id] | @tsv'`;
  const merge = `gh api -X PUT ${R}/pulls/<n>/merge -f merge_method=merge -f sha=<head>`;
  return [
    {
      title: `Allow pull_request_target for the guard's workflow by the Actions policy, the event policy`,
      say: [
        `GitHub blocks pull_request_target in a public repository that has no event policy for it, so ${names.find((n) => /guard/.test(n)) ?? names[1] ?? names[0]} would not run. List the repository's policies; when one of the same name exists, update it, \`gh api -X PUT ${R}/actions/policies/<id> --input -\` with the same body; otherwise create it:`,
      ],
      run: [`gh api ${R}/actions/policies --jq '.policies[] | [.id, .name] | @tsv'`, ...policies.map((p) => `${body(p)} | gh api -X POST ${R}/actions/policies --input -`)],
    },
    {
      title: "Read the Actions settings back and compare them with the rule file",
      say: [
        "Each policy is read back by its own call, found by its name in the list: the list gives summaries, and only the call of the policy gives its conditions and its rules to compare.",
        ...policies.map((p) => `the policy "${p.name}": enforcement ${p.enforcement}, workflows ${(p.conditions?.workflow_path?.include ?? []).join(", ")}, excluded ${JSON.stringify(p.conditions?.workflow_path?.exclude ?? [])}, rules ${p.rules.map((r) => r.type).join(", ")}, events ${p.rules.flatMap((r) => r.parameters?.allowed_events ?? []).join(", ")}`),
        `the permissions: enabled ${perms.enabled}, allowed actions ${perms.allowed_actions}; the workflows' token: ${wf.default_workflow_permissions}, approving reviews ${wf.can_approve_pull_request_reviews}`,
        `A difference stops here: set it as ${file} says, \`gh api -X PUT ${R}/actions/permissions -F enabled=${perms.enabled} -f allowed_actions=${perms.allowed_actions}\`, \`gh api -X PUT ${R}/actions/permissions/workflow -f default_workflow_permissions=${wf.default_workflow_permissions} -F can_approve_pull_request_reviews=${wf.can_approve_pull_request_reviews}\`, and read it back again.`,
      ],
      run: [...policies.flatMap((p) => [policyId(p), policyGet]), `gh api ${R}/actions/permissions`, `gh api ${R}/actions/permissions/workflow`],
    },
    {
      title: "Open the preflight pull request of the task's records alone and wait for both checks",
      say: [
        "A branch from main with the task's records alone, its rounds and verdicts under reviews/, pushed, and its pull request into main:",
        `Wait until both checks have run on its head, then read them: each must be ${checks.map(app).join(", and ")}, under that name and from that app. Keep the pull request, its head and these lines for the first gate proof.`,
      ],
      run: [`gh api ${R}/pulls -f base=main -f head=<branch> -f title=<title> -f body=<body>`, shaLines, `gh pr checks <n> --watch`, checkRuns],
    },
    {
      title: "Create the ruleset active from the rule file",
      say: [`When a ruleset of the same name exists, update it, \`node tools/ont-check/merge-gate.mjs ruleset | gh api -X PUT ${R}/rulesets/<id> --input -\`; otherwise:`],
      run: [`node tools/ont-check/merge-gate.mjs ruleset | gh api -X POST ${R}/rulesets --input -`],
    },
    {
      title: "Read the ruleset back and compare it with the rule file",
      say: [
        `It must be: enforcement ${ruleset.enforcement} on ${(ruleset.conditions?.ref_name?.include ?? []).join(", ")}; a pull request required, merged by ${methods.join(", ")} alone; the required checks ${checks.map((c) => `${c.context} from app ${c.integration_id}`).join(" and ")}; strict, the branch up to date with main, ${required.strict_required_status_checks_policy}; no bypass, bypass actors ${JSON.stringify(ruleset.bypass_actors ?? [])}. A difference stops here.`,
        "The preflight pull request now lists both checks as required: keep that for the first gate proof as well.",
      ],
      run: [
        `gh api ${R}/rulesets --jq '.[] | select(.name == "${ruleset.name}") | .id'`,
        `gh api ${R}/rulesets/<id> --jq '{enforcement, conditions, bypass_actors, rules: [.rules[] | {type, parameters}]}'`,
        `gh api ${R}/rules/branches/main`,
        `gh pr checks <n> --required`,
      ],
    },
    ...tagSteps(rules, { R, repo, body }),
    {
      title: "Make the three refusal probes",
      say: [
        "For each, a branch from main, pushed, its pull request, both checks waited for, then the attempt to merge, keeping GitHub's answer:",
        "(1) a check broken on purpose outside the gate paths, such as a doc section that names an ID the ontology lacks: refused by ont-check, while ont-gate-guard passes;",
        "(2) a gate path changed with no record of a gate change, such as a comment in a workflow: refused by ont-gate-guard;",
        `(3) a change outside the gate paths with both checks green; before main moves on, read its head and its base, \`${shaLines}\`, and keep them: they are the commit its green checks ran on and the commit of main it was based on, and a lookup after main moved on may give a later base; then main moves on, by the merge of the preflight pull request through the gate after \`node tools/ont-check/merge-gate.mjs records-only --reviewed <main> --head <head> --base <main>\`, which is no proof of a pass; then read the tip of main, \`${mainTip}\`, which is not the base kept; then the attempt is refused for being behind, GitHub's answer naming the branch out of date and not a check.`,
      ],
      run: [`gh api ${R}/pulls -f base=main -f head=<branch> -f title=<title> -f body=<body>`, `gh pr checks <n> --watch`, shaLines, checkRuns, `gh api '${R}/actions/runs?head_sha=<head>' --jq '.workflow_runs[] | [.name, .id, .html_url, .conclusion] | @tsv'`, mainTip, merge],
    },
    {
      title: "Record a gate proof of each probe",
      say: [
        "One file reviews/tasks/<time>-<task>-gate-proof.md for each probe, in English with paths of the repository: Record: gate-proof, Gate, Kind: refusal, Probe: pr <n>, Result: refused, Refused-by, Head, Base, Check, Run, Required, Answer, Time.",
        "Head and Base are those read in step 6 before the attempt, never read again here: after main moved on, the base GitHub gives for the third probe may be later than the one its checks ran on.",
        `The first holds the preflight observation too, on a line of its own: Preflight: pr <n> · <head> · ${checks.map(app).join(" · ")} · required ${names.join(", ")} after the ruleset was created.`,
        "The third, refused for being behind, has Refused-by: the branch up to date with main, Base the base kept before main moved on, and Main-after the tip of main read after it moved, on lines of their own; a Base equal to Main-after was read too late.",
      ],
      run: [checkRuns],
    },
    {
      title: "Close the probes' pull requests and delete their branches",
      say: ["For each probe:"],
      run: [`gh api -X PATCH ${R}/pulls/<n> -f state=closed`, `gh api -X DELETE ${R}/git/refs/heads/<branch>`],
    },
  ];
}
// The steps of the tag ruleset and of the publication workflow (rule.gate-switched-on, D-260), after the
// readback of the ruleset of main: the environment whose deployment branch is main alone, the deploy key and its
// secret there, the tag ruleset created active, its readback with its bypass actors read, and the probe of a
// push of a tag. None where the rule file holds no tag ruleset.
// ont: field.merge-gate.tag-ruleset, field.merge-gate.release-workflow
function tagSteps(rules, { R, repo, body }) {
  const tags = rules?.tagRuleset;
  if (!tags) return [];
  const rel = rules.release ?? {};
  const env = rel.environment ?? "release";
  const secret = rel.secret ?? "RELEASE_DEPLOY_KEY";
  return [
    {
      title: `Create the environment ${env} of the publication workflow, with main alone as its deployment branch`,
      say: [`Its secret, the deploy key, is then given only to a run of ${rel.workflow ?? ".github/workflows/ont-release.yml"} on main.`],
      run: [`${body({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } })} | gh api -X PUT ${R}/environments/${env} --input -`, `gh api -X POST ${R}/environments/${env}/deployment-branch-policies -f name=main -f type=branch`, `gh api ${R}/environments/${env}/deployment-branch-policies --jq '.branch_policies[] | .name'`],
    },
    {
      title: "Create the deploy key of the publication workflow and keep its private key only as the secret of the environment",
      say: ["The key pair is made in a temporary directory, the public key added with write access, the private key set as the secret and then deleted."],
      run: [`ssh-keygen -q -t ed25519 -N '' -C ont-release -f <tmp>/ont-release`, `gh api -X POST ${R}/keys -f title=ont-release -f key="$(cat <tmp>/ont-release.pub)" -F read_only=false`, `gh secret set ${secret} --env ${env} --repo ${repo} < <tmp>/ont-release`, `rm -rf <tmp>`],
    },
    {
      title: `Create the tag ruleset ${tags.name} active from the rule file`,
      say: [`When a ruleset of the same name exists, update it, \`node tools/ont-check/merge-gate.mjs ruleset --tags | gh api -X PUT ${R}/rulesets/<id> --input -\`; otherwise:`],
      run: [`node tools/ont-check/merge-gate.mjs ruleset --tags | gh api -X POST ${R}/rulesets --input -`],
    },
    {
      title: "Read the tag ruleset back with its bypass actors and compare it with the rule file",
      say: [`It must end RULES_OK: ${(tags.conditions?.ref_name?.include ?? []).join(", ")}, rules ${tags.rules.map((r) => r.type).join(", ")}, bypassed by ${JSON.stringify(tags.bypass_actors ?? [])} alone. An answer without the bypass actors is RULES_UNREAD and stops here, as a difference does.`],
      run: [`gh api ${R}/rulesets --jq '.[] | select(.name == "${tags.name}") | .id'`, `gh api ${R}/rulesets/<id> --jq '{enforcement, target, conditions, bypass_actors, rules: [.rules[] | {type}]}'`, `node tools/ont-check/merge-gate.mjs rules --repo ${repo} --fields all --bypass`],
    },
    {
      title: "Make the probe of a push of a tag",
      say: ["An annotated tag v<probe> on a commit of main with no entry in releases.md, pushed with the executor's credentials, an administrator's: GitHub must refuse it by the tag ruleset; keep the output of the push. If it passes, delete the tag at once: that is a finding of the gate, not a proof.", "Then record it: node tools/ont-check/gate-record.mjs proof <task> --gate <task> --push <tag> --output <file of the push's output> --kind refusal --repo <owner>/<repo>."],
      run: [`git tag -a <tag> -m probe main`, `git push origin refs/tags/<tag> 2>&1 | tee <file>`, `gh api ${R}/git/ref/tags/<tag>`, `git ls-remote --tags origin <tag>`, `git tag -d <tag>`],
    },
  ];
}
export const SWITCH_ON_END = "The proof of a pass is the merge of the next task's pull request through the gate, after that task starts.";

// The answer of gh api for a path, as JSON or as text, by the command ONT_GH_CMD names, gh by default; a
// command that fails or prints no JSON throws.
export function ghApi(path, { json = true } = {}) {
  const cmd = process.env.ONT_GH_CMD || "gh";
  const r = spawnSync(`${cmd} api '${path.replace(/'/g, "")}'`, { shell: true, encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`gh api ${path} failed: ${(r.stderr || r.error?.message || `exit ${r.status}`).trim().split("\n")[0]}`);
  return json ? JSON.parse(r.stdout) : r.stdout;
}

// The comparison of the rules of main on GitHub with the rule file (inv.rules-match-file, action.compare-rules,
// D-260). fields "token": only what the read-only token of a workflow reads, the ruleset by its name, its
// enforcement, target and conditions, the types of its rules, every parameter of every rule the file names, among them the methods of merge of its rule of pull
// requests, and the checks its rule of status checks requires, by name and app, with its strictness; "all"
// adds the actors that bypass it, which GitHub gives only with the right to write, and the settings of
// Actions, its permissions, the workflows' token and its policies. drift: each difference; unread: each field
// of the token's that was not read, by a failed call or an answer without it; notRead: each field beyond the
// token's that was not read, said and not refused; read: each field compared.
export function compareRules({ rules, repo, fields = "token", api = ghApi, bypass = false, pending = [] }) {
  const out = { drift: [], unread: [], notRead: [], read: [], pending: [] };
  const want = rules?.ruleset;
  if (!want) return { ...out, unread: ["the rule file holds no ruleset"] };
  const call = (path, what, into) => {
    try {
      return api(path);
    } catch (e) {
      into.push(`${what}: ${e.message}`);
      return undefined;
    }
  };
  // Values compared as JSON with the keys of every object in order, as GitHub gives them in any order.
  const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
  const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  const sorted = (xs) => [...xs].map((x) => (typeof x === "string" ? x : JSON.stringify(canon(x)))).sort();
  // A field compared: unread where the answer lacks it, or gives null where the rule file has a value, never
  // taken for the file's value; a difference where it is not the file's.
  const compare = (name, have, wantValue, into = out.unread) => {
    if (have === undefined || (have === null && wantValue !== null)) return into.push(`${name}: ${have === null ? "null" : "not"} in GitHub's answer`);
    out.read.push(name);
    if (!same(have, wantValue)) out.drift.push(`${name}: ${JSON.stringify(have)} on GitHub, ${JSON.stringify(wantValue)} in the rule file`);
  };
  // A list compared in any order: unread where the answer gives no list where the rule file has one.
  const compareList = (name, have, wantList, into = out.unread, item = (x) => x) => {
    if (!Array.isArray(have)) return into.push(`${name}: ${have === null ? "null" : have === undefined ? "not" : "no list"} in GitHub's answer`);
    compare(name, sorted(have.map(item)), sorted((wantList ?? []).map(item)), into);
  };
  const actor = (x) => ({ actor_id: x?.actor_id ?? null, actor_type: x?.actor_type, bypass_mode: x?.bypass_mode });
  // Each ruleset of the rule file: the ruleset of main, its fields named as before, and the tag ruleset
  // (field.merge-gate.tag-ruleset, D-260), its fields named under tagRuleset. A ruleset pending, which the last
  // change of main's rule file added and GitHub does not have yet, is the step of switching it on, never a
  // difference (derived.rules-in-force).
  const sets = [[want, ""], ...(rules.tagRuleset ? [[rules.tagRuleset, "tagRuleset."]] : [])];
  const list = call(`repos/${repo}/rulesets`, "the rulesets of the repository", out.unread);
  if (list !== undefined) {
    if (!Array.isArray(list)) out.unread.push("the rulesets of the repository: the answer is not a list");
    else
      for (const [w, pre] of sets) {
        const found = list.filter((x) => x?.name === w.name);
        if (!found.length) {
          if (pending.includes(w.name)) out.pending.push(w.name);
          else out.drift.push(`no ruleset named ${w.name} on GitHub`);
          continue;
        }
        if (found.length > 1) out.drift.push(`${found.length} rulesets named ${w.name} on GitHub`);
        const have = call(`repos/${repo}/rulesets/${found[0].id}`, `the ruleset ${w.name}`, out.unread);
        if (have === undefined) continue;
        compare(`${pre}enforcement`, have.enforcement, w.enforcement);
        compare(`${pre}target`, have.target, w.target);
        for (const k of ["include", "exclude"]) if (w.conditions?.ref_name?.[k] !== undefined) compareList(`${pre}conditions.ref_name.${k}`, have.conditions?.ref_name?.[k], w.conditions.ref_name[k]);
        const hr = have.rules;
        compareList(`${pre}rules`, Array.isArray(hr) ? hr.map((x) => x?.type) : hr, w.rules.map((x) => x.type));
        // Every parameter of every rule the rule file names, of a rule GitHub has: a list in any order, a
        // required check by its name and app, and any other value as it is (D-260).
        if (Array.isArray(hr))
          for (const r of w.rules) {
            const h = hr.find((x) => x?.type === r.type);
            if (!h) continue;
            for (const [k, v] of Object.entries(r.parameters ?? {})) {
              const name = `${pre}${r.type}.${k}`;
              const hv = h.parameters?.[k];
              if (k === "required_status_checks") compareList(name, hv, v, out.unread, (c) => ({ context: c?.context, integration_id: c?.integration_id ?? null }));
              else if (Array.isArray(v)) compareList(name, hv, v);
              else compare(name, hv, v);
            }
          }
        // The actors that bypass: GitHub gives them only with the right to write. Of the tag ruleset they
        // decide only where they must be read, --bypass, at the readback of switch-on and before the
        // publication; elsewhere a line names the ruleset whose actors were not read (inv.rules-match-file).
        const strict = bypass && pre === "tagRuleset.";
        if (fields === "all" || strict) compareList(`${pre}bypass_actors`, have.bypass_actors, w.bypass_actors ?? [], strict ? out.unread : out.notRead, actor);
        else if (pre) out.notRead.push(`${pre}bypass_actors of the tag ruleset ${w.name}: a read-only token is not given them; the readback of switch-on and the check before the publication read them`);
        if (pre && fields === "all" && !strict && !Array.isArray(have.bypass_actors)) out.notRead.push(`the bypass actors of the tag ruleset ${w.name} were not read: the check before the publication refuses it until they are`);
      }
  }
  if (fields === "all" && rules.actions) {
    const a = rules.actions;
    const perms = call(`repos/${repo}/actions/permissions`, "the permissions of Actions", out.notRead);
    if (perms !== undefined) for (const k of Object.keys(a.permissions ?? {})) compare(`actions.permissions.${k}`, perms?.[k], a.permissions[k], out.notRead);
    const wf = call(`repos/${repo}/actions/permissions/workflow`, "the workflows' token", out.notRead);
    if (wf !== undefined) for (const k of Object.keys(a.workflow ?? {})) compare(`actions.workflow.${k}`, wf?.[k], a.workflow[k], out.notRead);
    if ((a.policies ?? []).length) {
      const pl = call(`repos/${repo}/actions/policies`, "the policies of Actions", out.notRead);
      if (pl !== undefined)
        for (const p of a.policies) {
          const f = (pl?.policies ?? []).find((x) => x?.name === p.name);
          if (!f) {
            out.drift.push(`no policy of Actions named ${p.name} on GitHub`);
            continue;
          }
          const hp = call(`repos/${repo}/actions/policies/${f.id}`, `the policy ${p.name}`, out.notRead);
          if (hp === undefined) continue;
          compare(`actions.policies[${p.name}].enforcement`, hp.enforcement, p.enforcement, out.notRead);
          compare(`actions.policies[${p.name}].conditions`, hp.conditions, p.conditions, out.notRead);
          compare(`actions.policies[${p.name}].rules`, hp.rules === undefined ? undefined : hp.rules.map((x) => ({ type: x.type, parameters: x.parameters })), p.rules.map((x) => ({ type: x.type, parameters: x.parameters })), out.notRead);
        }
    }
  }
  return out;
}

// The lines of a comparison: each field read, each one beyond the token's not read, as information, each
// difference and each field of the token's not read as an error with its code, and RULES_OK where none.
export function rulesLines(r, { repo, fields }) {
  const lines = [`RULES ${repo} · fields ${fields}: ${r.read.length} compared with the rule file`];
  for (const x of r.read) lines.push(`  read · ${x}`);
  for (const x of r.notRead) lines.push(`info · not read: ${x}`);
  for (const x of r.pending ?? []) lines.push(`info · the ruleset ${x} of main's rule file is not on GitHub yet: switch it on, merge-gate.mjs switch-on (derived.rules-in-force)`);
  if (r.drift.length) lines.push(`ERROR · the rules on GitHub differ from the rule file (${r.drift.length}):`, ...r.drift.map((x) => `  ${x}`));
  if (r.unread.length) lines.push(`ERROR · fields of the rules the token reads were not read (${r.unread.length}):`, ...r.unread.map((x) => `  ${x}`));
  if (r.drift.length) lines.push("CODE RULES_DRIFT");
  if (r.unread.length) lines.push("CODE RULES_UNREAD");
  lines.push(r.drift.length || r.unread.length ? "RULES_REFUSED" : "RULES_OK");
  return lines;
}

// The rule file the rules on GitHub are compared with (derived.rules-in-force, D-260): main's, at the tip of
// the main branch the rule file names, as the clone has it; with the rulesets the working copy adds, which wait
// for the merge, and those the last change of the rule file on main's first-parent history added, which wait
// to be switched on. With no main branch, or none that holds the file, the working copy's.
// ont: derived.rules-in-force
export function rulesInForce(cfg, top) {
  const own = JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8"));
  const rel = relative(top, cfg.mergeGate.rules).split("\\").join("/");
  const main = mainRef(cfg, top);
  const parse = (ref) => {
    const r = git(top, "show", `${ref}:${rel}`);
    try {
      return r.status === 0 ? JSON.parse(r.stdout) : null;
    } catch {
      return null;
    }
  };
  const atMain = main ? parse(main) : null;
  if (!atMain) return { rules: own, main: null, waiting: [], pending: [] };
  const names = (r) => Object.fromEntries(["ruleset", "tagRuleset"].filter((k) => r?.[k]?.name).map((k) => [k, r[k].name]));
  const [mine, ofMain] = [names(own), names(atMain)];
  const waiting = Object.entries(mine).filter(([k, n]) => ofMain[k] !== n).map(([, n]) => n);
  const last = out(git(top, "log", "--first-parent", "-n", "1", "--format=%H", main, "--", rel))?.trim();
  // Only while the commit that added it is main's tip: once main moves on, the step of switching it on is past,
  // and a ruleset GitHub lacks was removed, a drift (derived.rules-in-force, D-260).
  const tip = out(git(top, "rev-parse", `${main}^{commit}`))?.trim();
  const before = last && last === tip ? names(parse(`${last}^1`)) : null;
  const pending = before ? Object.entries(ofMain).filter(([k, n]) => before[k] !== n).map(([, n]) => n) : [];
  return { rules: atMain, main, waiting, pending };
}

// The repository on GitHub of the clone, owner/repo, from the address of its remote origin, or null.
export function githubRepo(top) {
  const url = out(git(top, "remote", "get-url", "origin"))?.trim() ?? "";
  const m = url.match(/github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

function main(argv) {
  const [mode] = argv;
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const say = (lines) => console.log(lines.join("\n"));
  let cfg;
  try {
    cfg = loadConfig(value("--config") ?? "ont.config.json");
  } catch (e) {
    say([`ERROR · ${e.message}`]);
    return 1;
  }
  if (mode === "guard") {
    const r = guard({ cfg, base: value("--base"), head: value("--head") });
    if (r.errors) return say(r.errors.map((e) => `ERROR · ${e}`)), 1;
    const lines = [`changed ${r.changed.length} paths, ${r.gated.length} of them gate paths`];
    for (const a of r.approved) lines.push(`  approved · ${a.path} · ${a.by.join(", ")}`);
    for (const n of r.notes) lines.push(`info · ${n}`);
    if (r.refused.length) {
      lines.push(`ERROR · gate paths changed without an approval (${r.refused.length}):`, ...r.refused.map((x) => `  ${x.path}: ${x.why}`));
      lines.push("A change of a gate path needs a record of a gate change in the pull request, for the approved version of its task's statement, naming the path and the commit after which only records follow (D-158).");
    }
    if (r.records.length) lines.push(`ERROR · records of the process the pull request writes by hand, edits or removes (${r.records.length}):`, ...r.records.map((x) => `  ${x.path}: ${x.why}`));
    if (r.outside?.length) lines.push(`ERROR · gate paths outside the gate paths the approval in force allows (${r.outside.length}):`, ...r.outside.map((x) => `  ${x.path}: ${x.why}`));
    if (r.task?.length) lines.push(`ERROR · the merge by the state of the task (${r.task.length}):`, ...r.task.map((x) => `  ${x.code}: ${x.why}`));
    if (r.removed?.length) lines.push(`ERROR · concepts removed without their retirement and a new decision (${r.removed.length}):`, ...r.removed.map((x) => `  ${x.id}: ${x.why}`));
    // One code for each rule broken, once, on a line of its own (field.process-record.refusal-code).
    const codes = [...(r.refused.length ? ["GATE_PATH_UNAPPROVED"] : []), ...new Set(r.records.map((x) => x.code)), ...(r.outside?.length ? ["GATE_PATH_OUTSIDE_APPROVAL"] : []), ...new Set((r.task ?? []).map((x) => x.code)), ...(r.removed?.length ? ["CONCEPT_UNRETIRED"] : [])];
    if (codes.length) {
      for (const c of GUARD_CODES.filter((c) => codes.includes(c))) lines.push(`CODE ${c}`);
      lines.push("GATE_REFUSED");
      return say(lines), 1;
    }
    lines.push("GATE_OK");
    return say(lines), 0;
  }
  if (mode === "records-only") {
    const top = out(git(cfg.base, "rev-parse", "--show-toplevel"))?.trim();
    const [reviewed, head, base] = [value("--reviewed"), value("--head"), value("--base")];
    const bad = [["reviewed", reviewed], ["head", head], ...(base !== undefined ? [["base", base]] : [])].filter(([, c]) => !top || !isCommit(top, c));
    if (bad.length) return say(bad.map(([k, c]) => `ERROR · the ${k} commit ${c ?? "(none)"} is not a commit of this clone`)), 1;
    let against;
    try {
      against = comparedWith({ cfg, top, reviewed, head });
      if (!against.errors && against.range && !isAncestor(top, reviewed, head)) return say([`ERROR · the reviewed commit ${reviewed} is not in the head ${head}: the head is not past what was reviewed`]), 1;
    } catch (e) {
      if (e instanceof GitError) return say([`ERROR · ${e.message}`]), 1;
      throw e;
    }
    if (against.errors) return say(against.errors.map((e) => `ERROR · ${e}`)), 1;
    const what = against.range ? `the commit of the record of done ${against.range.done.file}, which ends the range of fixes after the narrow round ${against.range.narrow.file} (rule.fixes-held-by-tests)` : "the reviewed commit";
    const r = recordsOnly({ top, reviewed: against.commit, head, base: base ?? null, allow: against.allow });
    if (r.errors.length) return say([`ERROR · ${r.errors[0].replace("the head is not the reviewed commit", `the head is not ${what}`)}`, ...r.errors.slice(1)]), 1;
    return say([`RECORDS_ONLY: outside ${RECORDS_DIR} the head is ${what}${base ? " merged with the base" : ""}; it is past it by records alone`]), 0;
  }
  if (mode === "ruleset") {
    if (!cfg.mergeGate?.rules) return say([`ERROR · the configuration ${cfg.file} names no mergeGate.rules`]), 1;
    try {
      const rules = JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8"));
      const which = argv.includes("--tags") ? "tagRuleset" : "ruleset";
      if (!rules[which]) throw new Error(`it holds no ${which}`);
      const wrong = ruleFileProblems(cfg, rules);
      if (wrong.length) return say(wrong.map((w) => `ERROR · ${w}`)), 1;
      return console.log(JSON.stringify(rules[which], null, 2)), 0;
    } catch (e) {
      return say([`ERROR · the rule file ${cfg.mergeGate.rules} cannot be read: ${e.message}`]), 1;
    }
  }
  if (mode === "switch-on") {
    if (!cfg.mergeGate?.rules) return say([`ERROR · the configuration ${cfg.file} names no mergeGate.rules`]), 1;
    const file = relative(cfg.base, cfg.mergeGate.rules).split("\\").join("/");
    try {
      const ruleFile = JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8"));
      const wrong = ruleFileProblems(cfg, ruleFile);
      if (wrong.length) return say(wrong.map((w) => `ERROR · ${w}`)), 1;
      const steps = switchOnSteps(ruleFile, { repo: value("--repo") ?? "<owner>/<repo>", file });
      const lines = [`Switch the gate on after the merge of the task that brings it: these steps, in this order, from ${file} (rule.gate-switched-on, D-163).`];
      steps.forEach((st, i) => {
        lines.push("", `${i + 1}. ${st.title}.`);
        for (const l of st.say) lines.push(`   ${l}`);
        for (const r of st.run) lines.push(`   $ ${r}`);
      });
      lines.push("", SWITCH_ON_END);
      return say(lines), 0;
    } catch (e) {
      return say([`ERROR · the rule file ${file} gives no steps: ${e.message}`]), 1;
    }
  }
  if (mode === "rules") {
    if (!cfg.mergeGate?.rules) return say([`ERROR · the configuration ${cfg.file} names no mergeGate.rules`]), 1;
    const repo = value("--repo");
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) return say(["ERROR · give the repository with --repo <owner>/<repo>"]), 1;
    const fields = value("--fields") ?? "token";
    if (!["token", "all"].includes(fields)) return say([`ERROR · --fields ${fields} is not token or all`]), 1;
    let rules;
    try {
      rules = JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8"));
    } catch (e) {
      return say([`ERROR · the rule file ${cfg.mergeGate.rules} cannot be read: ${e.message}`]), 1;
    }
    const wrong = ruleFileProblems(cfg, rules);
    if (wrong.length) return say(wrong.map((w) => `ERROR · ${w}`)), 1;
    const r = compareRules({ rules, repo, fields, bypass: argv.includes("--bypass") });
    say(rulesLines(r, { repo, fields }));
    return r.drift.length || r.unread.length ? 1 : 0;
  }
  if (mode === "gate-touched") {
    let r;
    try {
      r = gateTouched({ cfg, base: value("--base"), head: value("--head") });
    } catch (e) {
      if (e instanceof GitError) r = { errors: [e.message] };
      else throw e;
    }
    if (r.errors) return say(r.errors.map((e) => `ERROR · ${e}`)), 2;
    return say(r.touched.length ? [`GATE_PATHS_TOUCHED ${r.touched.length}`, ...r.touched.map((p) => `  ${p}`)] : ["GATE_PATHS_UNTOUCHED"]), 0;
  }
  say([`ERROR · the mode ${mode ?? "(none)"} is not guard, records-only, ruleset, switch-on, rules or gate-touched`]);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
