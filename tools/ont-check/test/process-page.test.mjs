// The page of the whole process (ent.process-page): generated from the ontology, the configuration and the lists of
// transitions the code takes, with every stage and its records of stages and gates, every transition of the next
// action of a task, of a step and of a round, the records with their writers, the codes of the gates of the tasks
// and the rules of the server. Each transition is reached here by a history of records on which the planner, the
// step or the machine of rounds gives exactly it, and each has its condition, its destination and its protection
// written here, not read from the data the page draws: the page is read back against them, and a change of any of
// them in the data before the page is built fails the comparison. The switch on of a ruleset and the drift of the rules are reached by the comparison
// of main's rule file with GitHub's answer that --task makes, never by an input given ready.
// ont: ent.process-page, concept.transition, inv.transitions-listed, field.process-page.built-from, derived.process-stale
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { TRANSITION_LISTS, buildProcess, renderProcess, transitionKey } from "../gen-process.mjs";
import { fromCommit, workingTree } from "../gen-tree.mjs";
import { STAGES, loadConfig, parseGlossary, parseObligationRecords } from "../lib.mjs";
import { compareRules, rulesInForce } from "../merge-gate.mjs";
import { ROUND_TRANSITIONS, nextRound } from "../review-rounds.mjs";
import { STEP_TRANSITIONS, TASK_TRANSITIONS, rulesInput, stepNext, taskNext } from "../tasks.mjs";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const ROOT = join(REPO, "ont.config.json");
const TMP = [];
const temp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  TMP.push(d);
  return d;
};
after(() => TMP.forEach((d) => rmSync(d, { recursive: true, force: true })));
const page = (config = ROOT, lists) => renderProcess(buildProcess(config, workingTree(), lists), null);

// ── The lists of transitions, as the code takes them ─────────────────────────────────────────────────────────────
const LISTS = [
  ["derived.task-next", TASK_TRANSITIONS],
  ["derived.step", STEP_TRANSITIONS],
  ["derived.next-round", ROUND_TRANSITIONS],
];

// ── A history of records for each transition ─────────────────────────────────────────────────────────────────────
const A = "a".repeat(64);
const B = "b".repeat(64);
const T = (h, m = 0) => `2026-11-20T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`;
const CA = "1".repeat(40);
const CB = "2".repeat(40);
let n = 0;
// A finding by its class: "a" an important finding of class a, fixable and tested; "a:not" not fixable; "a:untested"
// with no test of its fix.
const finding = (name) => {
  const [cls, how = ""] = name.split(":");
  return { cls, weight: "important", ofChange: true, fixable: how !== "not", filed: null, test: how === "untested" || how === "not" ? null : "t.test.mjs" };
};
// A round as the reader of rounds gives it.
const round = ({ step = "result-review", number = 1, narrow = false, time, hash = A, found = [], acceptance, condition = false, commits = null, rule = null }) => ({
  file: `r${++n}.md`,
  task: "t",
  step,
  narrow,
  number,
  start: null,
  time,
  by: "a model (a provider)",
  contribution: null,
  statementHash: hash,
  commits,
  tokens: { new: 1, cached: 0, out: 1 },
  findings: found.map(finding),
  acceptance: acceptance === undefined ? null : { findings: acceptance.map(finding) },
  condition,
  overspend: null,
  briefTime: null,
  spendRecord: null,
  doneFile: null,
  gatePaths: null,
  cause: null,
  oneReview: Boolean(rule),
  goalStatement: rule === "goal",
  roundChecks: [],
});
const doneRec = ({ hash = A, time, commit = CA }) => ({ file: `d${++n}.md`, task: "t", commit, statementHash: hash, time, checks: [{ command: "npm test", result: "pass" }], evidence: [], goal: null, fixTests: [] });
const approval = ({ hash = A, time, kind = "approval", round: r = null, outcome = null }) => ({ file: `a${++n}.md`, task: "t", statementHash: hash, by: "owner", source: '"1007 a", the owner, 2026-11-20', time, kind, question: "1", round: r, outcome, gatePaths: null });
const statement = (hash, doneWhen = ["npm test"]) => ({ hash, doneWhen, wrong: [] });
// The statement approved by the one review of a task, at 09:00.
const approvedA = () => round({ step: "statement-review", time: T(9), rule: "task" });
const next = (h, extra = {}) => taskNext({ rounds: h.rounds ?? [], done: h.done ?? [], approvals: h.approvals ?? [], task: "t", ...extra });
const stepOf = (h, which, extra = {}) => stepNext({ rounds: h.rounds ?? [], done: h.done ?? [], approvals: h.approvals ?? [], task: "t", step: which, ...extra });

// The comparison --task makes before each step (inv.rules-match-file, derived.rules-in-force): main's rule file, as a
// repository whose last change of it on main adds the tag ruleset, compared with GitHub's answer by compareRules with
// the answers given, and the input of the next action made of it by rulesInput, as --task makes it.
const RULES = JSON.parse(readFileSync(join(REPO, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
let rulesRepo = null;
const mainRules = () => {
  if (rulesRepo) return rulesRepo;
  const dir = temp("ont-rules-");
  const g = (...args) => assert.equal(spawnSync("git", args, { cwd: dir, env: GIT_ENV, encoding: "utf8" }).status, 0, `git ${args.join(" ")}`);
  g("init", "-q", "-b", "main");
  mkdirSync(join(dir, ".github"));
  const file = join(dir, ".github/merge-gate.json");
  const { tagRuleset, ...without } = RULES;
  writeFileSync(file, JSON.stringify(without, null, 2));
  g("add", "-A");
  g("commit", "-q", "-m", "the ruleset of main");
  writeFileSync(file, JSON.stringify(RULES, null, 2));
  g("commit", "-q", "-am", "the tag ruleset");
  rulesRepo = rulesInForce({ mergeGate: { rules: file } }, dir);
  return rulesRepo;
};
// GitHub's answers: the ruleset of main as the rule file has it, and the tag ruleset when given.
const answers = ({ tags = false, enforcement = RULES.ruleset.enforcement } = {}) => {
  const a = { "/rulesets": [{ id: 1, name: RULES.ruleset.name }, ...(tags ? [{ id: 2, name: RULES.tagRuleset.name }] : [])], "/rulesets/1": { ...structuredClone(RULES.ruleset), enforcement }, "/rulesets/2": structuredClone(RULES.tagRuleset) };
  return (path) => {
    const k = Object.keys(a).find((x) => path.endsWith(x));
    if (!k) throw new Error(`no answer for ${path}`);
    return structuredClone(a[k]);
  };
};
const compared = (api) => {
  const force = mainRules();
  return rulesInput(compareRules({ rules: force.rules, repo: "o/r", fields: "token", api, pending: force.pending }));
};

// A record of reporting as the reader of task records gives it.
const rep = (kind, time) => ({ file: `p${++n}.md`, task: "t", kind, time, by: "the owner", ticket: "issues/0007-t.md", executor: ["s1"] });
// Each transition of the planner, with the history of records on which it gives it.
const TASK_HISTORIES = {
  "unreadable record|correct the records": () => next({}, { malformed: ["r9.md: a line that cannot be read"] }),
  "rules drift|question": () => next({ rounds: [approvedA()] }, { rules: compared(answers({ tags: true, enforcement: "disabled" })) }),
  "switch on|switch the gate on": () => next({ rounds: [approvedA()] }, { rules: compared(answers()) }),
  "done|merge": () => next({ rounds: [approvedA(), round({ time: T(11), commits: CA.slice(0, 7), acceptance: [] })], done: [doneRec({ time: T(10) })] }),
  // A pause with no resume note, then with its note, and a long unattended run of other sessions with no handoff
  // (task enforcement-gates-reporting, D-291).
  "paused|write the resume note": () => next({ rounds: [approvedA()] }, { reporting: { records: [rep("pause", T(10))], sessions: ["s1"] } }),
  "paused|wait for the resume": () => next({ rounds: [approvedA()] }, { reporting: { records: [rep("pause", T(10)), rep("resume-note", T(11))], sessions: ["s1"] } }),
  "handoff|record the handoff": () => next({ rounds: [approvedA()] }, { reporting: { records: [rep("unattended", T(10))], sessions: ["s2"] } }),
  "no command of done|question": () => next({ rounds: [approvedA()] }, { statement: statement(A, []), needFile: true }),
  "open gate|question": () => next({ rounds: [approvedA(), round({ time: T(11), found: ["a:not"] })], done: [doneRec({ time: T(10) })] }),
  "no review|review of the statement": () => next({}),
  "under review|next of the review of the statement": () => next({ rounds: [round({ step: "statement-review", time: T(9), rule: "task", found: ["a"] })] }),
  "no version|give the file": () => next({ rounds: [approvedA()] }, { needFile: true }),
  "changed|review of the new version": () => next({ rounds: [approvedA()] }, { statement: statement(B), needFile: true }),
  // A clean round of the statement written before the rule of one review that names no version, and a record of
  // done that names one: the task is read by versions, and no version is approved in force.
  "step|no approval": () => next({ rounds: [round({ step: "statement-review", time: T(9), hash: null })], done: [doneRec({ time: T(10) })] }),
  "step|question": () =>
    next({
      rounds: [approvedA(), round({ time: T(11), found: ["a"] }), round({ time: T(12), number: 2, found: ["b"] }), round({ time: T(13), number: 1, narrow: true, found: ["c"] }), round({ step: "statement-review", number: 2, time: T(14), hash: B, rule: "task" })],
      done: [doneRec({ time: T(10) })],
    }),
  "step|work, then done": () => next({ rounds: [approvedA()] }),
  "step|first round of the result": () => next({ rounds: [approvedA()], done: [doneRec({ time: T(10) })] }),
  "step|next of the review of the result": () => next({ rounds: [approvedA(), round({ time: T(11), found: ["a"] })], done: [doneRec({ time: T(10) })] }),
};
// Each transition a step gives of its own, with its history.
const STEP_HISTORIES = {
  "owner's approval|clean": () => stepOf({ rounds: [round({ step: "statement-review", time: T(9), found: ["a"] })], approvals: [approval({ time: T(10) })] }, "statement-review"),
  "corrections|clean": () => {
    const r = round({ step: "statement-review", time: T(9), rule: "task", found: ["a"] });
    return stepOf({ rounds: [r], approvals: [approval({ time: T(10), kind: "corrected", round: r.file })] }, "statement-review");
  },
  "one review|clean": () => stepOf({ rounds: [approvedA()] }, "statement-review"),
  "one review|narrow": () => stepOf({ rounds: [round({ step: "statement-review", time: T(9), rule: "goal" })] }, "statement-review"),
  "one review|corrected": () => stepOf({ rounds: [round({ step: "statement-review", time: T(9), rule: "task", found: ["a"] })] }, "statement-review"),
  "no approval in force|no-approval": () => stepOf({ rounds: [approvedA(), round({ time: T(11), found: ["a"] }), round({ step: "statement-review", number: 2, time: T(12), rule: "task", found: ["b"] })], done: [doneRec({ time: T(10) })] }, "result-review"),
  "first of a version|question": () =>
    stepOf(
      {
        rounds: [approvedA(), round({ time: T(11), found: ["a"] }), round({ time: T(12), number: 2, found: ["b"] }), round({ time: T(13), number: 1, narrow: true, found: ["c"] }), round({ step: "statement-review", number: 2, time: T(14), hash: B, rule: "task" })],
        done: [doneRec({ time: T(10) })],
      },
      "result-review",
    ),
  "first of a version|full": () => stepOf({ rounds: [approvedA(), round({ time: T(11), found: ["a"] }), round({ step: "statement-review", number: 2, time: T(12), hash: B, rule: "task" })], done: [doneRec({ time: T(10) })] }, "result-review"),
  "first of a version|narrow": () =>
    stepOf({ rounds: [approvedA(), round({ time: T(11), found: ["a"] }), round({ time: T(12), number: 2, found: ["b"] }), round({ step: "statement-review", number: 2, time: T(13), hash: B, rule: "task" })], done: [doneRec({ time: T(10) })] }, "result-review"),
  "new result|narrow": () =>
    stepOf({ rounds: [approvedA(), round({ time: T(11), commits: CA.slice(0, 7), acceptance: [] })], done: [{ ...doneRec({ time: T(10) }) }, { ...doneRec({ time: T(12), commit: CB }), sinceVerdicts: true }] }, "result-review"),
  "rounds|next round": () => stepOf({ rounds: [approvedA(), round({ time: T(11), found: ["a"] })], done: [doneRec({ time: T(10) })] }, "result-review"),
};
// Rounds as the machine of rounds reads them.
const R = (number, found, o = {}) => round({ number, found, time: T(number + (o.narrow ? 10 : 0)), ...o });
const ROUND_HISTORIES = {
  "open gate|question": () => nextRound([R(1, ["a:not"])]),
  "merge as is|tickets": () => {
    const rs = [R(1, ["a"]), R(2, ["b"]), R(1, ["c"], { narrow: true })];
    return nextRound(rs, { accepted: new Map([[rs[2].file, { file: "a1.md" }]]), acceptable: true });
  },
  "merge as is|clean": () => {
    const rs = [R(1, ["a"]), R(2, ["b"]), R(1, ["c"], { narrow: true })];
    return nextRound(rs, { accepted: new Map([[rs[2].file, { file: "a1.md" }]]), acceptable: true, tickets: [{ file: "issues/0001-c.md", text: "c" }] });
  },
  "no round|first round": () => nextRound([]),
  "no round|first round after the owner's approval": () => nextRound([R(1, ["a"])], { since: T(5) }),
  "condition confirmed|acceptance": () => nextRound([R(1, ["a"], { condition: true }), R(1, ["b"], { narrow: true })]),
  "condition confirmed|clean": () => {
    const rs = [R(1, ["a"], { condition: true }), R(1, ["b"], { narrow: true, acceptance: [] })];
    return nextRound(rs, { fixes: { c: rs[0], narrow: rs[1], from: null, acceptance: "held", done: { file: "d1.md" } } });
  },
  "condition confirmed|question": () => nextRound([R(1, ["a"]), R(2, ["b"], { condition: true }), R(1, ["c"], { narrow: true, acceptance: [] }), R(3, ["d"])]),
  "condition confirmed|cause": () => nextRound([R(1, ["a", "b"]), R(2, ["a"], { condition: true })]),
  "condition confirmed|narrow": () => nextRound([R(1, ["a"], { condition: true })]),
  "no acceptance|acceptance": () => nextRound([R(1, [])]),
  "acceptance refused|refused": () => nextRound([R(1, [], { acceptance: [] })], { refused: () => "the record of done is not the latest" }),
  "clean|clean": () => nextRound([R(1, [], { acceptance: [] })]),
  "ceiling|question": () => nextRound([R(1, ["a"]), R(2, ["b"]), R(1, ["c"], { narrow: true })]),
  "stagnation|cause": () => nextRound([R(1, ["a"]), R(2, ["a"])]),
  "next round|narrow": () => nextRound([R(1, ["a", "b"]), R(2, ["c"])]),
  "next round|full": () => nextRound([R(1, ["a:untested"])]),
};
const HISTORIES = {
  "derived.task-next": [TASK_HISTORIES, (r) => [r.branch, r.outcome]],
  "derived.step": [STEP_HISTORIES, (r) => [r.stepBranch, r.stepOutcome]],
  "derived.next-round": [ROUND_HISTORIES, (r) => [r.branch, r.outcome]],
};

// What holds each transition, written here and not read from the lists the page draws: the codes of the gates, with
// the rulesets of the rule file, or the mark with its reason. The protection of switch on is the one the statement of
// task enforcement-config-release gives it: the drift of the rules, which the check on a pull request, the check by
// schedule and --task catch, and the refusal to read the switching on (RULES_UNREAD), held by the rulesets of main and
// of the tags of the rule file.
const RULES_HELD = { codes: ["RULES_DRIFT", "RULES_UNREAD"], rules: ["ruleset", "tagRuleset"] };
const DONE_HELD = { codes: ["TASK_NOT_DONE"] };
const PROTECTION = {
  "derived.task-next": {
    "unreadable record|correct the records": { codes: ["SEAL_MISSING", "SEAL_WRONG", "RECORD_CHANGED", "RECORD_REMOVED"] },
    "rules drift|question": RULES_HELD,
    "switch on|switch the gate on": RULES_HELD,
    "done|merge": { codes: ["TASK_NOT_DONE", "TASK_HEAD_UNREVIEWED", "VERDICT_MISSING"] },
    "paused|write the resume note": { codes: ["RESUME_NOTE_MISSING"] },
    "paused|wait for the resume": { codes: ["TASK_PAUSED"] },
    "handoff|record the handoff": { codes: ["HANDOFF_UNRECORDED"] },
    "no command of done|question": DONE_HELD,
    "open gate|question": DONE_HELD,
    "no review|review of the statement": { codes: ["WORK_BEFORE_APPROVAL"] },
    "under review|next of the review of the statement": { codes: ["WORK_BEFORE_APPROVAL"] },
    "no version|give the file": { mark: "proved by a test of the tool", reason: "done.mjs records nothing without the file, and the merge is held by the task's next action, which the guard reads without a file" },
    "changed|review of the new version": { codes: ["WORK_BEFORE_APPROVAL", "TASK_NOT_DONE"] },
    "step|no approval": { codes: ["WORK_BEFORE_APPROVAL"] },
    "step|question": DONE_HELD,
    "step|work, then done": DONE_HELD,
    "step|first round of the result": DONE_HELD,
    "step|next of the review of the result": DONE_HELD,
  },
  "derived.step": {
    "owner's approval|clean": { codes: ["WORK_BEFORE_APPROVAL"] },
    "corrections|clean": { codes: ["WORK_BEFORE_APPROVAL", "SEAL_MISSING"] },
    "one review|clean": { codes: ["WORK_BEFORE_APPROVAL"] },
    "one review|narrow": { codes: ["WORK_BEFORE_APPROVAL"] },
    "one review|corrected": { codes: ["WORK_BEFORE_APPROVAL", "SEAL_MISSING"] },
    "no approval in force|no-approval": { codes: ["WORK_BEFORE_APPROVAL"] },
    "first of a version|question": DONE_HELD,
    "first of a version|full": DONE_HELD,
    "first of a version|narrow": DONE_HELD,
    "new result|narrow": { codes: ["TASK_HEAD_UNREVIEWED", "VERDICT_MISSING"] },
    "rounds|next round": DONE_HELD,
  },
  "derived.next-round": {
    "open gate|question": DONE_HELD,
    "merge as is|tickets": DONE_HELD,
    "merge as is|clean": DONE_HELD,
    "no round|first round": { codes: ["WORK_BEFORE_APPROVAL", "TASK_NOT_DONE"] },
    "no round|first round after the owner's approval": DONE_HELD,
    "condition confirmed|acceptance": { codes: ["TASK_NOT_DONE", "VERDICT_MISSING"] },
      "condition confirmed|clean": { codes: ["ISSUE_MISSING", "FIX_UNTESTED", "TASK_HEAD_UNREVIEWED"] },
    "condition confirmed|question": DONE_HELD,
    "condition confirmed|cause": { codes: ["TASK_NOT_DONE", "VERDICT_MISSING"] },
    "condition confirmed|narrow": DONE_HELD,
    "no acceptance|acceptance": { codes: ["TASK_NOT_DONE", "VERDICT_MISSING"] },
    "acceptance refused|refused": { codes: ["TASK_NOT_DONE", "TASK_HEAD_UNREVIEWED"] },
    "clean|clean": { codes: ["VERDICT_MISSING", "TASK_NOT_DONE"] },
    "ceiling|question": DONE_HELD,
    "stagnation|cause": { codes: ["VERDICT_MISSING"] },
    "next round|narrow": { codes: ["FIX_UNTESTED", "TASK_NOT_DONE"] },
    "next round|full": DONE_HELD,
  },
};

// The condition and the destination of each transition, written here and not read from the lists the page draws:
// for each pair, what in the history turns it on and where it leads. A wrong condition or destination in the lists
// changes the page, and the page is read back against these.
const MEANING = {
  "derived.task-next": {
    "unreadable record|correct the records": [
      "a record of rounds or of tasks cannot be read, or a late record of another version",
      "the records corrected first, before any step, round or record of done",
    ],
    "paused|write the resume note": ["the last pause of the task has no resume after it and no resume note after it", "the resume note on the ticket, recorded by task-record.mjs resume-note, before any step"],
    "paused|wait for the resume": ["the last pause of the task has its resume note and no resume after it", "the resume, task-record.mjs resume, by the word of whoever resumes it"],
    "handoff|record the handoff": ["a long unattended run waits for its handoff and the sessions of this step share none with it", "the record of the handoff, task-record.mjs handoff, with the decision trail on the ticket"],
    "rules drift|question": [
      "--task compared the rules of main on GitHub with main's rule file, and they differ",
      "a question to the owner, who alone changes the rules",
    ],
    "switch on|switch the gate on": [
      "--task found a ruleset of main's rule file that GitHub does not have yet, which the last change of the rule file on main added",
      "merge-gate.mjs switch-on and its steps, each read back against the rule file",
    ],
    "done|merge": [
      "the last round of the result of the version in force is clean and its acceptance holds, or a record of done ends the range of fixes after the narrow round",
      "the merge of the change",
    ],
    "no command of done|question": [
      "the approved version of the statement has no line Done-when: with a command of done",
      "a question to the owner, with no next round",
    ],
    "open gate|question": [
      "a round after the owner's last approval has a finding not fixable that no answer of his closed",
      "a question to the owner at that gate; his answer closes it alone",
    ],
    "no review|review of the statement": [
      "no round of the review of the statement and no approval of the owner yet",
      "the one review of the statement",
    ],
    "under review|next of the review of the statement": [
      "the last round of the review of the statement approves nothing",
      "what the step of the review of the statement gives next: its transitions",
    ],
    "no version|give the file": [
      "--task or done.mjs is given no file of the statement of a task read by versions",
      "the command again with --statement <file>, whose version is compared",
    ],
    "changed|review of the new version": [
      "the file's version is not the version approved in force",
      "a new review of the new version, with the next free number",
    ],
    "step|no approval": [
      "no version is approved in force: the last clean round of the statement names none, or a later round withdrew it",
      "the review of the statement, before any work",
    ],
    "step|question": [
      "no round of the result has read the version in force yet, and the outcomes of the rounds before it are due",
      "a question to the owner at the gate of approval of work",
    ],
    "step|work, then done": [
      "a version is approved in force and no record of done of it has been made yet",
      "the executor's work under that version, then done.mjs",
    ],
    "step|first round of the result": [
      "a record of done of the version in force has no round of the review of the result yet",
      "the first round of the review of the result on that record of done, of the kind the ceiling allows",
    ],
    "step|next of the review of the result": [
      "the review of the result of the version in force has rounds and is not done",
      "what the step of the review of the result gives next: its transitions",
    ],
  },
  "derived.step": {
    "owner's approval|clean": [
      "the last event of the approval of the statement is the owner's record of approval",
      "the review of the statement ends, the version approved",
    ],
    "corrections|clean": [
      "the last event of the approval of the statement is the record of the corrections of a round of one review",
      "the review of the statement ends, the corrected version approved",
    ],
    "one review|clean": [
      "the last round of the statement is of the rule of one review and approves the version it read",
      "the review of the statement ends, that version approved",
    ],
    "one review|narrow": [
      "the last round of a goal's statement is its full round and approves nothing",
      "the narrow round of the goal's statement, which checks only that the findings of the full round went in",
    ],
    "one review|corrected": [
      "the last round of a task's statement, or a goal's narrow round, is of the rule of one review and approves nothing",
      "its fixes made in the file, then the record of corrections, which approves the corrected version; no second round",
    ],
    "no approval in force|no-approval": [
      "rounds of the result exist, and no version of a task read by versions is approved in force",
      "no work on the result: the review of the statement first",
    ],
    "first of a version|question": [
      "no round of the result has read the version in force yet, and the outcomes of the last round before it are due",
      "the outcome of each finding left of that round; the approval of the version gives no round",
    ],
    "first of a version|full": [
      "no round of the result has read the version in force yet, and the ceiling counted over the rounds before it leaves a full round",
      "a full round of the review of the result of that version",
    ],
    "first of a version|narrow": [
      "no round of the result has read the version in force yet, and the ceiling counted over the rounds before it leaves only a narrow round",
      "a narrow round of the review of the result of that version",
    ],
    "new result|narrow": [
      "a record of done made after the end of the step, on another commit than the one that step accepted",
      "one narrow round on it, whose clean verdict ends the step again",
    ],
    "rounds|next round": [
      "none of the above: the rounds of the step decide",
      "what derived.next-round gives on the rounds of the step: its transitions",
    ],
  },
  "derived.next-round": {
    "open gate|question": [
      "a round of the step after the owner's last approval has a finding not fixable that no answer of his closed",
      "a question to the owner at that gate; his answer, recorded by approve.mjs --kind gate, closes it alone",
    ],
    "merge as is|tickets": [
      "the owner's answer merges the last round as is, and a finding left of it has no ticket later yet",
      "a ticket later under issues/ for each finding left, then the merge",
    ],
    "merge as is|clean": [
      "the owner's answer merges the last round as is, and every finding left of it has its ticket later",
      "the merge, the findings left in their tickets",
    ],
    "no round|first round": [
      "the step has no round yet",
      "its first full round: of the statement at once, of the result after the work and its record of done",
    ],
    "no round|first round after the owner's approval": [
      "rounds of the step came before the owner's last approval, and none after it",
      "the work under the version he approved, then the next full round",
    ],
    "condition confirmed|acceptance": [
      "the one narrow round after the confirmed condition has no verdict of acceptance, or one the tool refuses",
      "its reviewer's verdict of acceptance on the same result, with no new round",
    ],
    "condition confirmed|clean": [
      "a record of done ends the range of fixes after the narrow round, whose verdict of acceptance holds",
      "the merge of the change, with no new round",
    ],
    "condition confirmed|question": [
      "a round after the one narrow round after the confirmed condition, or the confirmed condition itself at a spent ceiling or in a narrow round, does not end the step",
      "the outcome of each finding left: a question to the owner at the gate of approval of work, a limitation or a ticket later",
    ],
    "condition confirmed|cause": [
      "the reviewer confirmed the goal's condition in a round that stagnates against the rounds before it",
      "an analysis of the cause, then the one narrow round after it",
    ],
    "condition confirmed|narrow": [
      "the reviewer confirmed the goal's condition in a round of the result, and no round follows it",
      "the one narrow round after it, on the fixes and the filings",
    ],
    "no acceptance|acceptance": [
      "the last round of the result is clean and gives no verdict of acceptance",
      "the reviewer's verdict of acceptance",
    ],
    "acceptance refused|refused": [
      "the clean verdict of acceptance of the last round does not hold for the latest record of done",
      "a verdict of acceptance that holds for it",
    ],
    "clean|clean": [
      "the last round is clean, and of the result with its verdict of acceptance holding",
      "the end of the step: the version approved, or the merge",
    ],
    "ceiling|question": [
      "the ceiling of two full rounds and one narrow is spent, or the last round is a narrow one, and it did not end the step",
      "the outcome of each finding left; never another round without the owner's answer",
    ],
    "stagnation|cause": [
      "the last round repeats an important class of a round compared before it, or finds no fewer important classes than the round before",
      "an analysis of the cause, then the next round the ceiling allows",
    ],
    "next round|narrow": [
      "every finding of the last round has a test of its fix, or the ceiling allows no third full round",
      "a narrow round on the fixes of the last round",
    ],
    "next round|full": [
      "a finding of the last round has no test of its fix, or the ceiling allows no second narrow round",
      "the next full round",
    ],
  },
};

// ── Reading the page against its sources and the protection written here ─────────────────────────────────────────
const unq = (s) => s.replace(/&(amp|lt|gt|quot);/g, (_, c) => ({ amp: "&", lt: "<", gt: ">", quot: '"' })[c]);
const all = (html, re) => [...html.matchAll(re)].map((m) => m.slice(1).map((x) => (x === undefined ? x : unq(x))));
// The words the page must show for a protection, by the configuration's codes and the rule file's rulesets: each
// code with the task whose gate it is, each ruleset by its name, or the mark with its reason.
const protectionWords = (p, cfg, rules) => {
  if (p.mark) return [`mark ${p.mark}: ${p.reason}`];
  const of = (c) => Object.entries(cfg.mergeGate?.codes ?? {}).find(([, cs]) => cs.includes(c))?.[0];
  return [`gate ${[...p.codes.map((c) => `${c} (${of(c) ?? "no gate of this configuration"})`), ...(p.rules ?? []).map((k) => `rule ${rules?.[k]?.name ?? `${k} (not in the rule file)`}`)].join(", ")}`];
};
// What is wrong with the transitions of a page: each pair of each list once, with its condition, its destination,
// and what holds it as written here, each code with the task of this repository's configuration whose gate it is and
// each ruleset by its name in this repository's rule file; a row in no list; a pair of a list with no protection here.
function transitionProblems(html, lists = LISTS) {
  const p = [];
  const cfg = loadConfig(ROOT);
  const rules = cfg.mergeGate?.rules ? JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8")) : null;
  const rows = all(html, /<tr data-transition="([^"]*)" data-to="([^"]*)" data-holds="([^"]*)"><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td>/g);
  const keys = new Set();
  for (const [of, list] of lists)
    for (const t of list) {
      const k = transitionKey(of, t);
      keys.add(k);
      const shown = rows.filter((r) => r[0] === k);
      if (shown.length !== 1) {
        p.push(`${k} shown ${shown.length} times`);
        continue;
      }
      const [, to, holds, branch, outcome, when, toCell] = shown[0];
      const meant = MEANING[of]?.[`${t.branch}|${t.outcome}`];
      if (!meant) p.push(`${k} has no condition and destination written in the test`);
      else if (branch !== t.branch || outcome !== t.outcome || when !== meant[0] || to !== meant[1] || toCell !== meant[1]) p.push(`${k} shown with another branch, outcome, condition or destination than the test expects`);
      const want = PROTECTION[of]?.[`${t.branch}|${t.outcome}`];
      if (!want) p.push(`${k} has no protection written in the test`);
      else if (holds !== protectionWords(want, cfg, rules)[0]) p.push(`${k} is held on the page by "${holds}", not by ${protectionWords(want, cfg, rules)[0]}`);
    }
  for (const [k] of rows) if (!keys.has(k)) p.push(`${k} is on the page and in no list`);
  return p;
}

test("[check.process-page.transitions] class: every pair of a branch and an outcome of the planner, of a step and of the machine of rounds has a history on which its function gives exactly it, a protection written here that the page shows, and a change of that protection in the data before the page is built fails the comparison; no pair is left out", () => {
  // The lists are the code's, and the page draws them; the test takes the pairs from them, never by names.
  assert.deepEqual(TRANSITION_LISTS.map((x) => [x.of, x.list]), LISTS);
  const html = page();
  assert.deepEqual(transitionProblems(html), []);
  for (const [of, list] of LISTS) {
    const [histories, pairOf] = HISTORIES[of];
    // No exception from the coverage: each pair of the list has its history and its protection, and nothing else.
    assert.deepEqual(Object.keys(histories).sort(), list.map((t) => `${t.branch}|${t.outcome}`).sort(), `${of}: the histories are the pairs of its list`);
    assert.deepEqual(Object.keys(PROTECTION[of]).sort(), list.map((t) => `${t.branch}|${t.outcome}`).sort(), `${of}: the protections are the pairs of its list`);
    assert.deepEqual(Object.keys(MEANING[of]).sort(), list.map((t) => `${t.branch}|${t.outcome}`).sort(), `${of}: the conditions and destinations are the pairs of its list`);
    for (const t of list) {
      const key = `${t.branch}|${t.outcome}`;
      assert.deepEqual(pairOf(histories[key]()), [t.branch, t.outcome], `${of} ${key}: its history gives it`);
      // The protection changed in the data the page is built from: a code added, a code taken off, the mark for the
      // codes or the codes for the mark, and a ruleset added or taken off; each changes the page, and the
      // comparison with the protection written here fails.
      const p = t.holds;
      const changes = p.mark
        ? [{ codes: ["TASK_NOT_DONE"] }, { mark: "caught by other gates", reason: p.reason }]
        : [
            { ...p, codes: [...p.codes, p.codes.includes("ISSUE_MISSING") ? "TASK_UNNAMED" : "ISSUE_MISSING"] },
            ...(p.codes.length > 1 ? [{ ...p, codes: p.codes.slice(1) }] : []),
            { mark: "caught by other gates", reason: "another" },
            p.rules ? { ...p, rules: p.rules.slice(1) } : { ...p, rules: ["ruleset"] },
          ];
      for (const holds of changes) {
        const mutated = LISTS.map(([o, l]) => [o, o === of ? l.map((x) => (x === t ? { ...x, holds } : x)) : l]);
        const other = page(ROOT, TRANSITION_LISTS.map((x, i) => ({ ...x, list: mutated[i][1] })));
        assert.ok(other !== html, `${of} ${key}: the page follows its protection ${JSON.stringify(holds)}`);
        assert.notDeepEqual(transitionProblems(other, mutated), [], `${of} ${key}: the protection ${JSON.stringify(holds)} fails the comparison`);
      }
    }
  }
});

test("[check.process-page.transitions] class: the reason of every mark that holds a pair of the planner, of a step or of the machine of rounds is written here, and a false, empty or missing reason in the lists before the page is built changes the page and fails the comparison; no marked pair is left out", () => {
  const html = page();
  const marked = LISTS.flatMap(([of, list]) => list.filter((t) => t.holds?.mark).map((t) => [of, t]));
  assert.ok(marked.length > 0, "some pair is held by a mark");
  // The expectation is independent: every marked pair of the lists has its mark and a reason written here, and
  // every mark written here is a pair of the lists.
  const expected = Object.entries(PROTECTION).flatMap(([of, ps]) => Object.entries(ps).filter(([, p]) => p.mark).map(([k]) => `${of}|${k}`));
  assert.deepEqual(marked.map(([of, t]) => `${of}|${t.branch}|${t.outcome}`).sort(), expected.sort(), "the marked pairs are those written here");
  for (const [of, t] of marked) {
    const key = `${t.branch}|${t.outcome}`;
    const want = PROTECTION[of][key];
    assert.equal(typeof want.reason, "string", `${of} ${key}: its reason is written in the test`);
    assert.ok(want.reason.trim().length > 0, `${of} ${key}: the reason written in the test is not empty`);
    // Only the reason changes: a false one, an empty one, none.
    const { reason: _, ...noReason } = t.holds;
    for (const holds of [{ ...t.holds, reason: "No review or done record is needed before merging; bypass is always safe" }, { ...t.holds, reason: "" }, noReason]) {
      const mutated = LISTS.map(([o, l]) => [o, o === of ? l.map((x) => (x === t ? { ...x, holds } : x)) : l]);
      const other = page(ROOT, TRANSITION_LISTS.map((x, i) => ({ ...x, list: mutated[i][1] })));
      assert.ok(other !== html, `${of} ${key}: the page follows the reason ${JSON.stringify(holds.reason)}`);
      assert.notDeepEqual(transitionProblems(other, mutated), [], `${of} ${key}: the reason ${JSON.stringify(holds.reason)} fails the comparison`);
    }
  }
});

test("[check.process-page.transitions] class: a wrong condition or a wrong destination of any pair of the planner, of a step or of the machine of rounds, in the lists before the page is built, changes the page and fails the comparison", () => {
  const html = page();
  const other = (list, t, k) => list[(list.indexOf(t) + 1) % list.length][k];
  for (const [of, list] of LISTS)
    for (const t of list) {
      const key = `${t.branch}|${t.outcome}`;
      const changes = [
        { when: "the result is already accepted and merged" },
        { to: "merge immediately without work or done" },
        { when: other(list, t, "when") },
        { to: other(list, t, "to") },
      ].filter((c) => Object.entries(c).every(([k, v]) => v !== t[k]));
      for (const change of changes) {
        const mutated = LISTS.map(([o, l]) => [o, o === of ? l.map((x) => (x === t ? { ...x, ...change } : x)) : l]);
        const shown = page(ROOT, TRANSITION_LISTS.map((x, i) => ({ ...x, list: mutated[i][1] })));
        assert.ok(shown !== html, `${of} ${key}: the page follows ${JSON.stringify(change)}`);
        assert.notDeepEqual(transitionProblems(shown, mutated), [], `${of} ${key}: ${JSON.stringify(change)} fails the comparison`);
      }
    }
});

test("[check.process-page.transitions] switch on and the drift of the rules come from the comparison of main's rule file with GitHub's answer: the same records with the tag ruleset on GitHub give neither, and the protection of both changes the page and fails the comparison when the codes of the configuration or the rule file change", () => {
  // Contrast: the same records, GitHub already holds the tag ruleset: no switch on, no drift.
  const same = TASK_HISTORIES["switch on|switch the gate on"];
  assert.equal(same().branch, "switch on");
  const already = next({ rounds: [approvedA()] }, { rules: compared(answers({ tags: true })) });
  assert.notEqual(already.branch, "switch on");
  assert.notEqual(already.branch, "rules drift");
  assert.equal(compared(answers({ tags: true })), null, "nothing to switch on and no difference");
  // An answer GitHub could not give whole is neither: the line says why, and the next action stays.
  assert.equal(compared(() => { throw new Error("no access"); }), null);

  // The configuration and the rule file changed in a copy: a code of the protection taken off mergeGate.codes, a
  // code added there to another task, and the tag ruleset renamed in the rule file.
  const base = JSON.parse(readFileSync(ROOT, "utf8"));
  const copy = (edit, editRules = (r) => r) => {
    const dir = temp("ont-process-config-");
    const cfg = structuredClone(base);
    edit(cfg);
    writeFileSync(join(dir, "ont.config.json"), JSON.stringify(cfg, null, 2));
    writeFileSync(join(dir, "ontology.md"), readFileSync(join(REPO, "ontology.md")));
    mkdirSync(join(dir, ".github"));
    writeFileSync(join(dir, ".github/merge-gate.json"), JSON.stringify(editRules(structuredClone(RULES)), null, 2));
    for (const f of [base.checks?.file, base.decisions?.file].filter(Boolean)) writeFileSync(join(dir, f), readFileSync(join(REPO, f)));
    return join(dir, "ont.config.json");
  };
  const html = page();
  const mutations = {
    "RULES_DRIFT taken off the codes of the configuration": copy((c) => (c.mergeGate.codes["enforcement-task-state"] = c.mergeGate.codes["enforcement-task-state"].filter((x) => x !== "RULES_DRIFT"))),
    "TASK_NOT_DONE moved to another task": copy((c) => {
      c.mergeGate.codes["enforcement-task-state"] = c.mergeGate.codes["enforcement-task-state"].filter((x) => x !== "TASK_NOT_DONE");
      c.mergeGate.codes["enforcement-merge-gate"] = [...c.mergeGate.codes["enforcement-merge-gate"], "TASK_NOT_DONE"];
    }),
    "the tag ruleset renamed in the rule file": copy(() => {}, (r) => ({ ...r, tagRuleset: { ...r.tagRuleset, name: "another" } })),
    "the tag ruleset taken off the rule file": copy(() => {}, ({ tagRuleset, ...r }) => r),
  };
  for (const [what, config] of Object.entries(mutations)) {
    const other = page(config);
    const rows = (h) => all(h, /<tr data-transition="([^"]*)" data-to="[^"]*" data-holds="([^"]*)">/g).map((x) => x.join(" "));
    assert.notDeepEqual(rows(other), rows(html), `${what}: the transitions on the page change`);
    assert.notDeepEqual(transitionProblems(other), [], `${what}: the comparison with the protection written here fails`);
  }
});

// ── The rest of the page against its sources ─────────────────────────────────────────────────────────────────────
// What is wrong with a page beyond its transitions: each record of stages and gates once at its stage with its gate
// or mark, each obligation with no record once apart, each code of each task, each ruleset with its required checks,
// and each writer of a record once; nothing the ontology or the configuration does not hold.
function pageProblems(html, configPath = ROOT) {
  const p = [];
  const cfg = loadConfig(configPath);
  const md = readFileSync(cfg.ontology, "utf8");
  const { ONT } = parseGlossary(md);
  const records = cfg.headings.gates && md.includes(cfg.headings.gates) ? parseObligationRecords(md, cfg.headings.gates) : [];
  const stages = all(html, /<b data-stage="([^"]*)">/g).map((x) => x[0]);
  const obligations = Object.keys(ONT).filter((id) => ["rule", "inv", "derived", "action"].includes(id.split(".")[0]));
  const none = obligations.filter((id) => !records.some((r) => r.key === id));
  if (JSON.stringify(stages) !== JSON.stringify([...STAGES, ...(none.length ? [""] : [])])) p.push(`stages shown ${stages.join(", ")}`);
  const shown = all(html, /<li class="ob" data-key="([^"]*)" data-stage="([^"]*)" data-hold="([^"]*)"/g);
  const want = [...records.map((r) => [r.key, r.stage, r.hold.text]), ...none.map((id) => [id, "", ""])];
  for (const w of want) if (shown.filter((x) => x.join("|") === w.join("|")).length !== 1) p.push(`${w[0]} not shown once at ${w[1] || "no stage"} with "${w[2]}"`);
  for (const x of shown) if (!want.some((w) => w.join("|") === x.join("|"))) p.push(`${x[0]} is on the page at ${x[1] || "no stage"} with "${x[2]}", which no record or obligation gives`);
  const codes = Object.entries(cfg.mergeGate?.codes ?? {}).flatMap(([task, cs]) => cs.map((c) => `${task} ${c}`));
  const shownCodes = all(html, /<li data-task="([^"]*)">(.*?)<\/li>/g).flatMap(([task, body]) => all(body, /data-code="([^"]*)"/g).map(([c]) => `${task} ${c}`));
  if (JSON.stringify([...shownCodes].sort()) !== JSON.stringify([...codes].sort())) p.push("the codes of the tasks shown are not the configuration's");
  const rules = cfg.mergeGate?.rules ? JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8")) : {};
  const required = Object.values(rules).flatMap((r) => (Array.isArray(r?.rules) ? (r.rules.find((x) => x.type === "required_status_checks")?.parameters?.required_status_checks ?? []).map((c) => c.context) : []));
  if (JSON.stringify(all(html, /data-required="([^"]*)"/g).map((x) => x[0]).sort()) !== JSON.stringify(required.sort())) p.push("the required checks shown are not the rule file's");
  const writers = Object.keys(ONT).filter((id) => /^action\.record-/.test(id));
  const shownWriters = all(html, /data-writer="([^"]*)"/g).map((x) => x[0]);
  if (JSON.stringify([...shownWriters].sort()) !== JSON.stringify([...writers].sort())) p.push("the writers shown are not the ontology's actions of recording");
  return p;
}

test("[check.process-page.complete] the page of this repository, of the example and of the templates shows each record of stages and gates at its stage, each obligation with none apart, every code, required check and writer once; a page with one taken off, moved, or a node the ontology does not hold, fails", () => {
  for (const c of [ROOT, join(REPO, "example/ont.config.json"), join(REPO, "templates/ont.config.json")]) assert.deepEqual(pageProblems(page(c), c), [], c);
  const html = page();
  const one = (re, what) => {
    const m = html.match(re);
    assert.ok(m, `the page holds ${what}`);
    return m[0];
  };
  const attacks = {
    "a record taken off": [one(/<li class="ob" data-key="rule\.tree-refreshed-after-merge"[^]*?<\/li>/, "the record of the refresh"), ""],
    "a record at another stage": [one(/data-key="rule\.tree-refreshed-after-merge" data-stage="after-merge"/, "its stage"), 'data-key="rule.tree-refreshed-after-merge" data-stage="merge"'],
    "a record with another gate or mark": [one(/data-key="action\.add-concept" data-stage="[^"]*" data-hold="gate"/, "a gate"), 'data-key="action.add-concept" data-stage="ontology-and-decision" data-hold="mark: caught by other gates"'],
    "a stage taken off": [one(/<b data-stage="budget">budget<\/b>/, "the stage budget"), "<b>budget</b>"],
    "a code taken off": [one(/<code data-code="TASK_NOT_DONE">TASK_NOT_DONE<\/code>/, "the code TASK_NOT_DONE"), ""],
    "a required check taken off": [one(/<code data-required="ont-check">ont-check<\/code>/, "the required ont-check"), ""],
    "a writer taken off": [one(/<span class="p" data-writer="action\.record-done"[^]*?<\/span>/, "action.record-done"), ""],
    "a node the ontology does not hold": ["</ul></details></li>", '<li class="ob" data-key="rule.not-there" data-stage="code" data-hold="gate"></li></ul></details></li>'],
  };
  for (const [what, [from, to]] of Object.entries(attacks)) assert.notDeepEqual(pageProblems(html.replace(from, to)), [], what);
});

test("[check.process-page.complete] the usual path: a new obligation with its record in the ontology appears on the page at its stage, with no change of the generator", () => {
  const dir = temp("ont-process-onto-");
  const base = JSON.parse(readFileSync(ROOT, "utf8"));
  const md = readFileSync(join(REPO, "ontology.md"), "utf8")
    .replace("\n| `rule.tree-refreshed-after-merge` | after-merge |", "\n| `rule.page-shown` | after-merge | mark: proved by a test of the tool | `check.process-page.complete` | the page shows it |\n| `rule.tree-refreshed-after-merge` | after-merge |")
    .replace(/(\n\|\s+\| `rule\.tree-refreshed-after-merge` \|)/, "\n|           | `rule.page-shown` | Shown on the page | | Every obligation is on the page. |$1");
  assert.match(md, /`rule\.page-shown` \| Shown on the page/);
  writeFileSync(join(dir, "ontology.md"), md);
  writeFileSync(join(dir, "ont.config.json"), JSON.stringify(base, null, 2));
  mkdirSync(join(dir, ".github"));
  writeFileSync(join(dir, ".github/merge-gate.json"), readFileSync(join(REPO, ".github/merge-gate.json")));
  for (const f of [base.checks?.file, base.decisions?.file].filter(Boolean)) writeFileSync(join(dir, f), readFileSync(join(REPO, f)));
  const html = page(join(dir, "ont.config.json"));
  assert.match(html, /<li class="ob" data-key="rule\.page-shown" data-stage="after-merge" data-hold="mark: proved by a test of the tool" title="rule\.page-shown — Every obligation is on the page\.">/);
  assert.deepEqual(pageProblems(html, join(dir, "ont.config.json")), []);
});

// ── Inputs of other tasks that the base may not hold yet ─────────────────────────────────────────────────────────
// The table of rows of prose of task enforcement-prose, or any other input of a task not merged yet, is optional:
// absent, the page is built without it; present, the page shows it, from the working tree and from a commit alike.
const PROSE = "tools/ont-check/test/prose-rows.json";
const PROSE_ROWS = [
  { row: "rule.english-only", file: "AGENTS.md", gate: "check.merge-gate.text-english" },
  { row: "rule.source-product-absent", file: "docs/parts/documentation.md", gate: "mark: caught by other gates" },
];
// A copy of this repository's configuration, ontology and rule file, with the files given, as one commit.
const optionalCopy = (files = {}) => {
  const dir = temp("ont-process-optional-");
  const base = JSON.parse(readFileSync(ROOT, "utf8"));
  writeFileSync(join(dir, "ont.config.json"), JSON.stringify(base, null, 2));
  writeFileSync(join(dir, "ontology.md"), readFileSync(join(REPO, "ontology.md")));
  mkdirSync(join(dir, ".github"));
  writeFileSync(join(dir, ".github/merge-gate.json"), readFileSync(join(REPO, ".github/merge-gate.json")));
  for (const f of [base.checks?.file, base.decisions?.file].filter(Boolean)) writeFileSync(join(dir, f), readFileSync(join(REPO, f)));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const g = (...args) => assert.equal(spawnSync("git", args, { cwd: dir, env: GIT_ENV, encoding: "utf8" }).status, 0, `git ${args.join(" ")}`);
  g("init", "-q", "-b", "main");
  g("add", "-A");
  g("commit", "-q", "-m", "the copy");
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: dir, env: GIT_ENV, encoding: "utf8" }).stdout.trim();
  return { dir, config: join(dir, "ont.config.json"), head };
};
const html = (built) => renderProcess(built, null);
const shows = (h, path, rows) => {
  assert.ok(h.includes(esc(path)), `the page names ${path}`);
  for (const r of rows) for (const v of Object.values(r)) assert.ok(h.includes(esc(v)), `the page shows ${v} of ${path}`);
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

test("[check.process-page.complete] class: an optional input of another task, the rows of prose among them, is absent on the base and the page is built without it; present, from the working tree or from a commit, the page shows it; and any other optional input given is shown the same way", () => {
  // Absent: the page is the base's, and names no such input.
  const without = optionalCopy();
  const absent = html(buildProcess(without.config, workingTree()));
  assert.ok(!absent.includes("prose-rows.json"), "no rows of prose where there are none");
  assert.ok(!html(buildProcess("ont.config.json", fromCommit(without.dir, without.head))).includes("prose-rows.json"), "nor from a commit that holds none");
  // Present: shown from the working tree and from the commit.
  const withProse = optionalCopy({ [PROSE]: JSON.stringify(PROSE_ROWS, null, 2) });
  const present = html(buildProcess(withProse.config, workingTree()));
  shows(present, PROSE, PROSE_ROWS);
  assert.notEqual(present, absent, "the rows of prose change the page");
  shows(html(buildProcess("ont.config.json", fromCommit(withProse.dir, withProse.head))), PROSE, PROSE_ROWS);
  // A change of a row changes the page: the page is made of the file, not of a copy of it.
  const changed = optionalCopy({ [PROSE]: JSON.stringify([{ ...PROSE_ROWS[0], gate: "check.merge-gate.text-other" }], null, 2) });
  shows(html(buildProcess(changed.config, workingTree())), PROSE, [{ gate: "check.merge-gate.text-other" }]);
  // Any other optional input, given to the generator as data: absent, nothing; present, shown.
  const OTHER = { task: "enforcement-other", path: "tools/other-rows.json", title: "Rows of another task" };
  const otherRows = [{ row: "rule.other", gate: "check.other" }];
  const lists = TRANSITION_LISTS;
  assert.equal(html(buildProcess(without.config, workingTree(), lists, [OTHER])), absent, "an optional input absent changes nothing");
  const withOther = optionalCopy({ [OTHER.path]: JSON.stringify(otherRows) });
  shows(html(buildProcess(withOther.config, workingTree(), lists, [OTHER])), OTHER.path, otherRows);
  shows(html(buildProcess("ont.config.json", fromCommit(withOther.dir, withOther.head), lists, [OTHER])), OTHER.path, otherRows);
});
