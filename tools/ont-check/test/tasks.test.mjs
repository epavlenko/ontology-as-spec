// A task's statement and its approval, acceptance after done (D-152) and the task's budget (D-108).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { nextRound, parseRounds } from "../review-rounds.mjs";
import { acceptanceProblems, approvedHash, fixesRange, gitEnv, overlaps, parseTaskRecords, readRoundRecords, readStatement, readTaskInputs, resolveRecords, sha256, stepNext, taskBranches, taskIds, taskNext, taskSpend, taskState } from "../tasks.mjs";
import { loadConfig } from "../lib.mjs";
import { shared, temp, test } from "./temps.mjs";
// A record of a judged run, which names a commit of this repository's history: copies of the example leave it
// out, as the records of releases, so that such records on main break no copy (D-261).
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));

const TOOLS = fileURLToPath(new URL("../", import.meta.url));
const EXAMPLE = fileURLToPath(new URL("../../../example/", import.meta.url));
// Version A of a statement: its one command of done is the one the records of done here ran.
const A_TEXT = "version A\nDone-when: npm test\n";
const A = sha256(A_TEXT);
// Version B of a statement, a file with its command of done as A has.
const B = sha256("version B\nDone-when: npm test\n");
// A time after every record done.mjs writes now, which it stamps with the clock: a later approval of
// another version at a fixture's time would make those records late (D-152).
const FUTURE = (h) => `2099-01-01T${String(h).padStart(2, "0")}:00:00Z`;
const T = (h, m = 0) => `2026-11-20T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`;
// A repository whose three commits the records here name: every commit a record names resolves in the
// project's repository (inv.named-commits-resolve, D-143), and the check runs in it.
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
const REPO = shared(() => temp("task-repo-"));
const inRepo = (...a) => spawnSync("git", ["-C", REPO, ...a], { encoding: "utf8", env: GIT_ENV }).stdout.trim();
inRepo("init", "-q", "-b", "main");
const [CB, CA, CC] = ["b", "a", "c"].map((m) => (inRepo("commit", "-q", "--allow-empty", "-m", m), inRepo("rev-parse", "HEAD")));
const finding = (i, test = "t.test.mjs", prefix = "class", fix = "fixable") => `- ${prefix} ${i} · important · change · ${fix}${test ? ` · ${test}` : ""}`;

// The findings of a round of the rule of one review by the reviewer's kind (D-219).
const KIND_LINE = { fix: (c) => `- ${c} · important · change · fixable`, question: (c) => `- ${c} · important · change · not fixable`, suggestion: (c) => `- ${c} · nit · change · suggestion` };
// A record of a round: its fields, then its findings, then its verdict of acceptance.
const roundText = ({ task = "t", step = "statement-review", number = 1, narrow, prefix = "class", fix = "fixable", start, time, hash, found = 0, tokens, contribution, acceptance, overspend, untested, commits, condition, rule, kinds = [], extra = [] }) =>
  [
    `Task: ${task}`,
    `Step: ${step}`,
    ...(narrow ? ["Narrow: true"] : []),
    `Number: ${number}`,
    ...(start ? [`Start: ${start}`] : []),
    `Time: ${time}`,
    `By: a model (a provider)`,
    ...(commits ? [`Commits: ${commits}`] : []),
    ...(contribution ? [`Contribution: ${contribution}`] : []),
    ...(hash ? [`Statement-hash: ${hash}`] : []),
    ...(tokens ? [`Tokens-new: ${tokens[0]}`, `Tokens-cached: ${tokens[1]}`, `Tokens-out: ${tokens[2]}`] : []),
    ...(overspend ? [`Overspend: ${overspend}`] : []),
    ...(condition ? ["Condition: holds"] : []),
    ...(rule ? [`Approval-rule: ${rule === "goal" ? "full-and-narrow" : "one-review"}`] : []),
    ...(found || extra.length || kinds.length ? ["Findings:", ...Array.from({ length: found }, (_, i) => finding(i, untested || fix !== "fixable" ? null : "t.test.mjs", prefix, fix)), ...kinds.map(([k, c]) => KIND_LINE[k](c)), ...extra] : []),
    ...(acceptance === undefined ? [] : acceptance === "clean" ? ["Acceptance: clean"] : ["Acceptance:", ...acceptance]),
    "",
  ].join("\n");
const spendText = ({ task = "t", contribution = "a provider · run-1", start, end, tokens = [0, 0, 0] }) =>
  [`Record: spend`, `Task: ${task}`, `Contribution: ${contribution}`, `Start: ${start}`, `End: ${end}`, `Tokens-new: ${tokens[0]}`, `Tokens-cached: ${tokens[1]}`, `Tokens-out: ${tokens[2]}`, ""].join("\n");
const doneText = ({ task = "t", hash = A, time, result = "pass", commit = CA, command = "npm test", budget }) =>
  [`Record: done`, `Task: ${task}`, `Commit: ${commit}`, `Statement-hash: ${hash}`, ...(budget ? [`Budget-new-input: ${budget[0]}`, `Budget-output: ${budget[1]}`, ...(budget[2] === undefined ? [] : [`Budget-reserve: ${budget[2]}`])] : []), `Time: ${time}`, `Checks:`, `- ${command} · ${result}`, ""].join("\n");

// Writes the records into two directories and reads them as the check does.
const approvalText = ({ task = "t", hash = A, by = "owner", source = '"1007 a", the owner, 2026-11-20', time, kind, round }) =>
  [`Record: approval`, ...(kind ? [`Kind: ${kind}`] : []), `Task: ${task}`, `Statement-hash: ${hash}`, ...(round ? [`Round: ${round}`] : []), ...(by === null ? [] : [`By: ${by}`]), ...(source === null ? [] : [`Source: ${source}`]), `Time: ${time}`, ""].join("\n");
// A record of corrections (ent.statement-correction, D-219): of the round, the version it read and the one it approves.
const correctedText = ({ task = "t", round, read, hash = A, time, fixed = [] }) =>
  [`Record: corrected`, `Task: ${task}`, `Round: ${round}`, `Read-hash: ${read}`, `Statement-hash: ${hash}`, ...(fixed.length ? ["Fixed:", ...fixed.map((c) => `- ${c}`)] : []), `Time: ${time}`, ""].join("\n");
// Versions a round of the rule of one review read before its fixes were made.
const A0 = sha256("version A before its fixes\nDone-when: npm test\n");
const B0 = sha256("version B before its fixes\nDone-when: npm test\n");
// A round of the rule of one review of a statement, by its kinds of findings.
const oneReview = (extra) => ({ step: "statement-review", rule: true, ...extra });
function scenario({ rounds = [], spend = [], done = [], approvals = [], corrected = [], goals = [] }) {
  const dir = temp("task-");
  mkdirSync(join(dir, "rounds"));
  mkdirSync(join(dir, "tasks"));
  // The kind of each statement, carried by its rounds as round.mjs record writes it from the goals (D-220).
  rounds.forEach((r, i) => writeFileSync(join(dir, "rounds", `r${i}.md`), roundText(r.rule && goals.includes(r.task ?? "t") ? { ...r, rule: "goal" } : r)));
  spend.forEach((s, i) => writeFileSync(join(dir, "tasks", `s${i}.md`), spendText(s)));
  done.forEach((d, i) => writeFileSync(join(dir, "tasks", `d${i}.md`), doneText(d)));
  approvals.forEach((a, i) => writeFileSync(join(dir, "tasks", `a${i}.md`), approvalText(a)));
  corrected.forEach((c, i) => writeFileSync(join(dir, "tasks", `c${i}.md`), correctedText(c)));
  const r = parseRounds(join(dir, "rounds"));
  const t = parseTaskRecords(join(dir, "tasks"));
  return { dir, ...r, records: t };
}
const state = (sc, { statement = null } = {}) =>
  taskState({ rounds: sc.rounds, spend: sc.records.spend, done: sc.records.done, approvals: sc.records.approvals, task: "t", statement }).lines.join("\n");
const fileOf = (hash) => ({ hash, doneWhen: ["npm test"], wrong: [] });
const approvedA = { step: "statement-review", number: 1, time: T(9), hash: A };

test("[check.task-statement.needs-review] a task with no round of the review of its statement needs one", () => {
  assert.match(state(scenario({})), /NEXT t: it needs a review of the statement/);
});

test("[check.task-statement.approved] a clean round of the version in the file lets work start", () => {
  const out = state(scenario({ rounds: [approvedA] }), { statement: fileOf(A) });
  assert.match(out, /statement: approved, version [0-9a-f]{12}\n/);
  assert.match(out, /NEXT t: the executor works under version [0-9a-f]{12}, then records done/);
  // Without the file the version cannot be compared, and no work is allowed.
  assert.match(state(scenario({ rounds: [approvedA] })), /work is not allowed[\s\S]*NEXT t: give --statement <file>/);
});

test("[check.review-round.contribution-needs-start] a contribution without a start, a start after the time, a contribution with no ID and an acceptance of a statement are refused", () => {
  const sc = scenario({
    rounds: [
      { ...approvedA, contribution: "openai · s1" },
      { ...approvedA, number: 2, contribution: "openai · s2", start: T(10), time: T(9) },
      { ...approvedA, number: 3, contribution: "openai", start: T(8) },
      { ...approvedA, number: 4, acceptance: "clean" },
    ],
  });
  const m = sc.malformed.join("\n");
  assert.match(m, /r0\.md: a contribution without a start/);
  assert.match(m, /r1\.md: start 2026-11-20T10:00:00Z is after its time/);
  assert.match(m, /r2\.md: contribution openai is not "provider · ID"/);
  assert.match(m, /r3\.md: an acceptance on a review that is not of the result/);
  assert.equal(sc.rounds.length, 0);
});

const limits = (newInput, output, reserve = null) => ({ newInput, output, reserve });

// The commit a round of the result reviewed is the one the records of done name, "a" forty times.
const finalRound = (extra = {}) => ({ step: "result-review", number: 1, time: T(12), hash: A, acceptance: "clean", commits: `${CB.slice(0, 7)}..${CA.slice(0, 7)}`, ...extra });

test("[check.task-result.clean-needs-acceptance] a round of the result clean on merging with no verdict of acceptance does not end the step, at any spend, in --task and in --rounds", () => {
  const rounds = [{ ...approvedA, tokens: [600, 0, 10] }, finalRound({ acceptance: undefined, tokens: [600, 0, 10] })];
  const sc = scenario({ rounds, done: [{ time: T(11) }] });
  const rr = sc.rounds.filter((r) => r.step === "result-review");
  assert.equal(nextRound(rr).next, "acceptance");
  assert.match(nextRound(rr).say, /gives no verdict of acceptance yet: a round that gives it follows/);
  // --task, at a spend past the limits older statements gave: the same next action (D-209).
  const spent = state(sc, { statement: fileOf(A) });
  assert.match(spent, /NEXT t: the last round is clean on merging and gives no verdict of acceptance yet/);
  assert.doesNotMatch(spent, /NEXT t: done|ended clean|question/);
  // --rounds, through the check, with the old keys of a budget, which change nothing.
  const past = checkWith(sc, { budget: { newInput: 1000, output: 1000 } }, ["--rounds"]);
  assert.match(past.stdout, /NEXT t: the last round is clean on merging and gives no verdict of acceptance yet/);
  assert.match(past.stdout, /ROUNDS t · statement-review: 1 full, 0 narrow\n/);
  // The state of the result in --rounds is --task's, never clean while its acceptance is absent.
  for (const out of [spent, past.stdout]) {
    assert.match(out, /TASK t · result: the last round of its review, r1\.md, is clean on merging, with no verdict of acceptance\n/);
    assert.doesNotMatch(out, /result-review.*clean|step ended clean|NEXT t: done/);
  }
  assert.equal(past.stdout.split("\n").filter((l) => l.startsWith("NEXT t:")).length, 1);
  // With a clean verdict of acceptance the step ends clean, at any spend.
  const accepted = scenario({ rounds: [{ ...approvedA, tokens: [600, 0, 10] }, finalRound({ tokens: [600, 0, 10] })], done: [{ time: T(11) }] });
  assert.match(checkWith(accepted, { budget: { newInput: 1000, output: 1000 } }, ["--rounds"]).stdout, /NEXT t: done/);
  [sc, accepted].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
});

test("[check.task-result.acceptance-not-clean] a verdict of acceptance that finds an item not done makes the round not clean", () => {
  const sc = scenario({
    rounds: [approvedA, finalRound({ acceptance: ["- item not done · important · change · fixable · t.test.mjs"] })],
    done: [{ time: T(11) }],
  });
  assert.deepEqual(acceptanceProblems(sc.rounds, sc.records.done), []);
  assert.match(state(sc, { statement: fileOf(A) }), /NEXT t: narrow round 1, on the fixes of the last round/);
  // The same round with acceptance clean ends the task.
  const clean = scenario({ rounds: [approvedA, finalRound()], done: [{ time: T(11) }] });
  assert.match(state(clean, { statement: fileOf(A) }), /NEXT t: done/);
});

// The check on a copy of the example, with the records of rounds and of a task in its configuration.
function checkWith(sc, extra = {}, args = []) {
  const cfgDir = temp("task-cfg-", REPO);
  cpSync(EXAMPLE, cfgDir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
  const cfgPath = join(cfgDir, "ont.config.json");
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  // A project with records of rounds and tasks names its CI workflow and turns its merge gate on (D-310).
  writeFileSync(join(cfgDir, "ci.yml"), "on: pull_request\n");
  writeFileSync(cfgPath, JSON.stringify({ ...cfg, ci: { workflow: "ci.yml" }, mergeGate: { paths: [] }, reviewRounds: { dir: join(sc.dir, "rounds") }, taskRecords: { dir: join(sc.dir, "tasks") }, ...extra }));
  const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", cfgPath, ...args], { encoding: "utf8" });
  rmSync(cfgDir, { recursive: true, force: true });
  return r;
}

test("[check.task-result.acceptance-refused] acceptance with no record of done, before it, after a failed check or for another version is refused", () => {
  const approve = (task) => ({ ...approvedA, task });
  const accept = (task, hash = A) => finalRound({ task, hash });
  const sc = scenario({
    rounds: ["a", "b", "c", "d", "e"].flatMap((t) => [approve(t), accept(t)]).map((r, i) => (i === 9 ? { ...r, hash: B } : r)),
    done: [
      { task: "b", time: T(13) },
      { task: "c", time: T(11), result: "fail" },
      { task: "d", time: T(11) },
      { task: "e", time: T(11) },
    ],
  });
  const p = acceptanceProblems(sc.rounds, sc.records.done).join("\n");
  assert.match(p, /acceptance of a refused: there is no record of done/);
  assert.match(p, /acceptance of b refused: it was given before the record of done was made/);
  assert.match(p, /acceptance of c refused: the record of done d1\.md has a check that failed/);
  assert.match(p, /acceptance of e refused: it names another version of the statement/);
  assert.doesNotMatch(p, /acceptance of d /);
  // Through the check, e's round, which names B after A's approval, is late: a record that cannot be
  // read, never compared with a record of done (D-152).
  const r = checkWith(sc);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /verdicts of acceptance refused \(3\)/);
  assert.match(r.stdout, /r9\.md: a late record: it names version [0-9a-f]{12}, after version [0-9a-f]{12} was approved/);
  assert.doesNotMatch(r.stdout, /acceptance of e refused/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-result.acceptance-bound] an acceptance is refused for a done of another commit, for an approval given after the done, for an approval withdrawn before it, and for a statement file of another version", () => {
  // The record of done is of commit "c…", the round reviewed "a…".
  const other = scenario({ rounds: [approvedA, finalRound()], done: [{ time: T(11), commit: CC }] });
  assert.deepEqual(acceptanceProblems(other.rounds, other.records.done), [`r1.md: acceptance of t refused: the record of done d0.md is of commit ${CC.slice(0, 7)}, not of the commit the round reviewed, ${CA.slice(0, 7)}`]);
  assert.match(state(other, { statement: fileOf(A) }), new RegExp(`NEXT t: the verdict of acceptance of r1\\.md is refused: the record of done d0\\.md is of commit ${CC.slice(0, 7)}`));
  assert.doesNotMatch(state(other, { statement: fileOf(A) }), /NEXT t: done/);
  // A round with no commit it reviewed.
  const none = scenario({ rounds: [approvedA, finalRound({ commits: null })], done: [{ time: T(11) }] });
  assert.match(acceptanceProblems(none.rounds, none.records.done).join("\n"), /names no commit it reviewed/);
  // Done at 11 and accepted at 12, under a round of the statement with findings at 10; A approved only at 13.
  const late = scenario({
    rounds: [
      { step: "statement-review", number: 1, time: T(10), hash: A, found: 1 },
      finalRound(),
      { step: "statement-review", number: 1, narrow: true, time: T(13), hash: A },
    ],
    done: [{ time: T(11) }],
  });
  assert.deepEqual(acceptanceProblems(late.rounds, late.records.done), ["r1.md: acceptance of t refused: the record of done d0.md was made with no approval in force for its version of the statement"]);
  // Approved at 9 and done at 11, the approval withdrawn by a round with findings at 11:30, accepted at 12.
  const withdrawn = scenario({ rounds: [approvedA, { step: "statement-review", number: 2, time: T(11, 30), hash: A, found: 1 }, finalRound()], done: [{ time: T(11) }] });
  assert.match(acceptanceProblems(withdrawn.rounds, withdrawn.records.done).join("\n"), /refused: no approval is in force for that version of the statement/);
  // Done at 11 under the record of corrections of version A at 10, the one review of version B with a fix at
  // 11:30, accepted at 12: the record of corrections is withdrawn before the acceptance (D-219).
  const corrected = scenario({
    rounds: [oneReview({ number: 1, time: T(9), hash: A0, kinds: [["fix", "a gap"]] }), oneReview({ number: 2, time: T(11, 30), hash: B, kinds: [["fix", "a slip"]] }), finalRound()],
    corrected: [{ round: "r0.md", read: A0, hash: A, time: T(10), fixed: ["a gap"] }],
    done: [{ time: T(11) }],
  });
  assert.match(acceptanceProblems(corrected.rounds, corrected.records.done, corrected.records.approvals).join("\n"), /r2\.md: acceptance of t refused: no approval is in force for that version of the statement/);
  assert.doesNotMatch(state(corrected, { statement: fileOf(A) }), /NEXT t: done/);
  rmSync(corrected.dir, { recursive: true, force: true });
  // Everything bound, but the statement's file is now version B.
  const bound = scenario({ rounds: [approvedA, finalRound()], done: [{ time: T(11) }] });
  assert.deepEqual(acceptanceProblems(bound.rounds, bound.records.done), []);
  assert.match(state(bound, { statement: fileOf(A) }), /NEXT t: done: the last round and its acceptance are clean/);
  const st = taskState({ rounds: bound.rounds, spend: [], done: bound.records.done, task: "t", statement: fileOf(B) });
  assert.doesNotMatch(st.lines.join("\n"), /NEXT t: done/);
  [other, none, late, withdrawn, bound].forEach((sc) => rmSync(sc.dir, { recursive: true, force: true }));
});

test("[check.task-spend.overlap] one session recorded over intervals that overlap is an error, and a record that begins after it ends is not summed", () => {
  const sc = scenario({
    rounds: [
      { ...approvedA, contribution: "openai · s1", start: T(10, 15), time: T(10, 45), tokens: [100, 0, 10] },
      { ...approvedA, number: 2, contribution: "openai · s9", start: T(12), time: T(11), tokens: [5000, 0, 10] },
    ],
    spend: [
      { contribution: "openai · s1", start: T(10), end: T(10, 30), tokens: [100, 0, 10] },
      { contribution: "openai · s2", start: T(12), end: T(11), tokens: [7000, 0, 10] },
      // Touching intervals of one session do not overlap.
      { contribution: "openai · s1", start: T(10, 45), end: T(11), tokens: [1, 0, 1] },
    ],
  });
  assert.equal(overlaps(sc.rounds, sc.records.spend).length, 1);
  assert.match(overlaps(sc.rounds, sc.records.spend)[0], /r0\.md .* and s0\.md .*: one contribution, openai · s1, over intervals that overlap/);
  assert.match(sc.malformed.join("\n"), /r1\.md: start .* is after its time/);
  assert.match(sc.records.malformed.join("\n"), /s1\.md: start .* is after its end/);
  // The overlapping pair is not summed twice: the spend is not summed at all (D-118), and nothing stops (D-209).
  const b = taskSpend({ rounds: sc.rounds, spend: sc.records.spend, task: "t" });
  assert.equal(b.used, null);
  assert.equal(b.conflict.length, 1);
  const r = checkWith(sc, {}, ["--task", "t"]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /contributions recorded twice over intervals that overlap \(1\)/);
  assert.match(r.stdout, /task records that cannot be read \(1\)/);
  assert.match(r.stdout, /records that cannot be read, of rounds by their grammar and late records of another version \(1\)/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-spend.overlap-not-summed] two records of one session with equal start and end in one second overlap, and an overlap refuses the sum, its line naming the pair, with no question", () => {
  const sc = scenario({
    rounds: [{ ...approvedA, tokens: [0, 0, 0] }],
    spend: [
      { contribution: "openai · s1", start: T(10), end: T(10), tokens: [400, 0, 10] },
      { contribution: "openai · s1", start: T(10), end: T(10), tokens: [400, 0, 10] },
    ],
  });
  assert.equal(overlaps(sc.rounds, sc.records.spend).length, 1);
  const out = state(sc, { statement: fileOf(A) });
  assert.match(out, /SPEND t: the spend cannot be summed, 1 pair of records of one contribution overlap: s0\.md .* and s1\.md .*/);
  assert.match(out, /NEXT t: the executor works/);
  assert.doesNotMatch(out, /question/);
  assert.doesNotMatch(out, /new input 800|new input 400/);
  // One record of the session alone is summed once.
  const one = scenario({ rounds: [{ ...approvedA, tokens: [0, 0, 0] }], spend: [{ contribution: "openai · s1", start: T(10), end: T(10), tokens: [400, 0, 10] }] });
  assert.match(state(one, { statement: fileOf(A) }), /SPEND t: from the records: new input 400, output 10; known for 2 of 2 contributions/);
  assert.match(state(one, { statement: fileOf(A) }), /NEXT t: the executor works/);
  [sc, one].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
});

test("[check.task-result.done-commands] an acceptance is refused when the record of done ran other commands than the statement's commands of done", () => {
  const text = "version C\nDone-when: false\n";
  const C = sha256(text);
  const sc = scenario({ rounds: [{ ...approvedA, hash: C }, finalRound({ hash: C })], done: [{ time: T(11), hash: C, command: "true" }] });
  writeFileSync(join(sc.dir, "statement.md"), text);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "statement.md")]);
  assert.match(r.stdout, /NEXT t: the verdict of acceptance of r1\.md is refused: the commands of the record of done d0\.md, "true", are not the statement's commands of done, "false"/);
  assert.doesNotMatch(r.stdout, /NEXT t: done/);
  // The same record against a statement whose command of done is the one it ran is done.
  const same = scenario({ rounds: [approvedA, finalRound()], done: [{ time: T(11) }] });
  writeFileSync(join(same.dir, "statement.md"), A_TEXT);
  assert.match(checkWith(same, {}, ["--task", "t", "--statement", join(same.dir, "statement.md")]).stdout, /NEXT t: done: the last round and its acceptance are clean/);
  [sc, same].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
});

test("[check.task-result.rounds-agree] with no record of done, --rounds and --task both refuse the verdict of acceptance and neither calls the step clean", () => {
  const sc = scenario({ rounds: [approvedA, finalRound()] });
  const rounds = checkWith(sc, {}, ["--rounds"]);
  assert.equal(rounds.status, 1, rounds.stdout);
  assert.match(rounds.stdout, /verdicts of acceptance refused \(1\):\n  r1\.md: acceptance of t refused: there is no record of done/);
  assert.match(rounds.stdout, /NEXT t: the verdict of acceptance of r1\.md is refused: there is no record of done; the result needs a verdict of acceptance that holds/);
  assert.doesNotMatch(rounds.stdout, /result-review: .* next: the step ended clean/);
  assert.match(state(sc, { statement: fileOf(A) }), /NEXT t: the verdict of acceptance of r1\.md is refused: there is no record of done/);
  // With the old keys of a budget, the same: spend stops nothing (D-209).
  const past = checkWith(sc, { budget: { newInput: 0, output: 0 } }, ["--rounds"]);
  assert.match(past.stdout, /NEXT t: the verdict of acceptance of r1\.md is refused: there is no record of done/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-spend.overlap-across-tasks] records of one session that overlap across two tasks are summed for neither, the line of spend of each naming the pair, as the check finds them, with no question", () => {
  const sc = scenario({
    rounds: [{ ...approvedA, tokens: [0, 0, 0] }, { ...approvedA, task: "u", tokens: [0, 0, 0] }],
    spend: [
      { task: "t", contribution: "openai · s1", start: T(10), end: T(11), tokens: [100, 0, 10] },
      { task: "u", contribution: "openai · s1", start: T(10, 30), end: T(11, 30), tokens: [100, 0, 10] },
    ],
  });
  for (const task of ["t", "u"]) {
    const st = taskState({ rounds: sc.rounds, spend: sc.records.spend, done: [], task, statement: fileOf(A) });
    const out = st.lines.join("\n");
    assert.match(out, new RegExp(`SPEND ${task}: the spend cannot be summed, 1 pair of records of one contribution overlap: s0\\.md .*task t\\) and s1\\.md .*task u\\): one contribution, openai · s1`));
    assert.doesNotMatch(out, /question/);
    assert.doesNotMatch(out, /new input 100|new input 200/);
  }
  const r = checkWith(sc, {}, ["--task", "t", "--rounds"]);
  assert.match(r.stdout, /contributions recorded twice over intervals that overlap \(1\)/);
  assert.match(r.stdout, /SPEND t: the spend cannot be summed/);
  // One action line each from --rounds and --task, neither a question.
  const next = r.stdout.split("\n").filter((l) => l.startsWith("NEXT t:"));
  assert.equal(next.length, 2, r.stdout);
  for (const l of next) assert.doesNotMatch(l, /question/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-statement.question-alone] a finding not fixable makes the question the one next action, and the owner's approval of a new version lifts it", () => {
  const rounds = [approvedA, { step: "result-review", number: 1, time: T(12), hash: A, found: 1, fix: "not fixable" }];
  const out = state(scenario({ rounds }), { statement: fileOf(A) });
  assert.match(out, /statement: approved, version [0-9a-f]{12}\n/);
  assert.match(out, /NEXT t: a question to the owner: a finding cannot be fixed without changing what the owner decided/);
  assert.doesNotMatch(out, /work may|narrow round|full round|records done/);
  // The owner answers with version B, approved: the question is lifted, and the next round of the
  // result takes the next free number.
  const sc = scenario({ rounds, approvals: [{ hash: B, time: T(13) }] });
  const after = state(sc, { statement: fileOf(B) });
  assert.match(after, /statement: approved by the owner \(a0\.md\), version [0-9a-f]{12}\n/);
  assert.match(after, /NEXT t: the executor works under version [0-9a-f]{12}, then records done with done\.mjs/);
  assert.doesNotMatch(after, /question/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.review-round.malformed-blocks] a record of rounds that cannot be read, by its language, with no task or of another task, blocks every task in --task, --rounds and done.mjs", () => {
  // Each a later round of the statement with findings that the reader drops: read, it would withdraw
  // the approval of the round before; dropped, it must leave none in force.
  const kinds = {
    language: (hash) => roundText({ step: "statement-review", number: 2, time: T(10), hash, found: 1 }).replace("class 0", "\u043a\u043b\u0430\u0441\u0441 0"),
    "no task": (hash) => roundText({ step: "statement-review", number: 2, time: T(10), hash, found: 1 }).replace("Task: t\n", ""),
    "another task": (hash) => roundText({ task: "u", step: "final", number: 1, time: T(10), hash, found: 1 }),
    // An important finding indented under Findings:, which a lenient reader would pass over, approving
    // the version with no finding read.
    "indented finding": (hash) => roundText({ step: "statement-review", number: 2, time: T(10), hash, found: 1 }).replace("\n- class 0", "\n  - class 0"),
    "unknown line": (hash) => roundText({ step: "statement-review", number: 2, time: T(10), hash, found: 1 }).replace("Findings:", "Verdict: fix first\nFindings:"),
  };
  const latin = { records: { latinOnly: true } };
  for (const [kind, text] of Object.entries(kinds)) {
    const sc = scenario({ rounds: [approvedA] });
    writeFileSync(join(sc.dir, "rounds", "r1.md"), text(A));
    writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
    for (const args of [["--task", "t", "--statement", join(sc.dir, "statement.md")], ["--rounds"]]) {
      const r = checkWith(sc, latin, args);
      assert.equal(r.status, 1, `${kind} ${args[0]}: ${r.stdout}`);
      const lines = r.stdout.split("\n").filter((l) => /^NEXT/.test(l));
      assert.ok(lines.length > 0, `${kind} ${args[0]}: ${r.stdout}`);
      for (const l of lines) assert.match(l, /correct the records that cannot be read first: the one next action \(r1\.md\)/, `${kind} ${args[0]}`);
      assert.doesNotMatch(r.stdout, /^TASK|approved/m, `${kind} ${args[0]}`);
    }
    rmSync(sc.dir, { recursive: true, force: true });
    // done.mjs refuses, by the same reader with the configuration's records.latinOnly.
    const { repo, done, clean } = doneRepo("t");
    try {
      assert.equal(done("t").status, 0, kind);
      const cfg = JSON.parse(readFileSync(join(repo, "ont.config.json"), "utf8"));
      writeFileSync(join(repo, "ont.config.json"), JSON.stringify({ ...cfg, records: { latinOnly: true } }));
      writeFileSync(join(repo, "rounds", "2.md"), text(sha256("x")).replace("Task: t\n", kind === "no task" ? "" : "Task: t\n"));
      const r = done("t");
      assert.equal(r.status, 1, `${kind}: ${r.stdout}`);
      assert.match(r.stdout, /no record of done written: correct the records that cannot be read first/, kind);
    } finally {
      clean();
    }
  }
});

// Step histories, each read by --task, with the file of the version in force, and by --rounds: both
// give the next action of the review of the result by the one function stepNext, so they agree.
const B_TEXT = "version B\nDone-when: npm test\n";
const HISTORIES = {
  "a first finding": { rounds: [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1 }], file: A_TEXT, next: /narrow round 1, on the fixes/ },
  "a repeated class": { rounds: [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1 }, { step: "result-review", number: 2, time: T(11), hash: A, found: 1 }], file: A_TEXT, next: /the rounds stagnate \(repeated: class 0\)/ },
  "a finding not fixable": { rounds: [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1, fix: "not fixable" }], file: A_TEXT, next: /a question to the owner: a finding cannot be fixed/ },
  "no acceptance between": {
    rounds: [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1 }, finalRound({ number: 2, acceptance: undefined }), { step: "result-review", number: 3, time: T(13), hash: A, found: 1 }],
    done: [{ time: T(11) }],
    file: A_TEXT,
    next: /the rounds stagnate \(repeated: class 0\)/,
  },
  // The reported case: a clean acceptance of A, then version B approved by a clean round, then a first
  // finding on B. The acceptance of A held for A; judged against the file of B it would not.
  "acceptance of A, then B": {
    rounds: [
      approvedA,
      { step: "result-review", number: 1, time: T(10), hash: A, found: 1 },
      finalRound({ number: 2 }),
      { step: "statement-review", number: 2, time: T(13), hash: B },
      { step: "result-review", number: 3, time: T(14), hash: B, found: 1 },
    ],
    done: [{ time: T(11) }],
    file: B_TEXT,
    next: /narrow round 1, on the fixes/,
  },
  "a gate, then a clean acceptance": {
    rounds: [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1, fix: "not fixable" }, finalRound({ number: 2 })],
    done: [{ time: T(11) }],
    file: A_TEXT,
    next: /a question to the owner: a finding cannot be fixed/,
  },
  "approval withdrawn": {
    rounds: [{ step: "statement-review", number: 1, time: T(9), hash: A, found: 2 }, { step: "result-review", number: 1, time: T(12), hash: A, found: 1 }, { step: "statement-review", number: 2, time: T(13), hash: B, found: 1, prefix: "other" }],
    approvals: [{ hash: A, time: T(10) }],
    file: A_TEXT,
    // The next action is the statement's next round, not work on the result.
    next: /^(narrow|full) round \d/,
  },
};

test("[check.review-round.entry-points-agree] --task and --rounds give one next action for every task any record names, in every history", () => {
  const more = {
    ...HISTORIES,
    // Round 10 of round-rules: a task with no round, its spend past the limits older statements gave, and a
    // round of the result clean on merging with no verdict of acceptance; with a second task of spend only.
    "spend past old limits, no round": { rounds: [], spend: [{ start: T(10), end: T(11), tokens: [1000, 0, 10] }, { task: "u", contribution: "b · 1", start: T(10), end: T(11), tokens: [10, 0, 1] }], file: A_TEXT, budget: { newInput: 1000, output: 1000 }, next: /it needs a review of the statement/ },
    "no acceptance yet": { rounds: [approvedA, finalRound({ acceptance: undefined })], done: [{ time: T(11) }], file: A_TEXT, next: /gives no verdict of acceptance yet/ },
    "an approval of another task only": { rounds: [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1 }], approvals: [{ task: "u", time: T(9) }], file: A_TEXT, next: /narrow round 1, on the fixes/ },
    // The rule of one review (D-219): a task's one review with a fix, before and after its record of
    // corrections; a goal's full round, its narrow round with a fix not made, and its record of corrections.
    "one review with a fix": { rounds: [oneReview({ time: T(9), hash: A0, kinds: [["fix", "a gap"], ["suggestion", "a wording"]] })], file: A_TEXT, next: /record the corrected version with round\.mjs corrected t --round r0\.md/ },
    "one review with a fix, corrected": { rounds: [oneReview({ time: T(9), hash: A0, kinds: [["fix", "a gap"]] })], corrected: [{ round: "r0.md", read: A0, time: T(10), fixed: ["a gap"] }], file: A_TEXT, next: /the executor works under version/ },
    "a goal's full round with a fix": { goals: true, rounds: [oneReview({ time: T(8), hash: A0, kinds: [["fix", "a gap"]] })], file: A_TEXT, next: /narrow round 1 of the review of the statement/ },
    "a goal's narrow round, a fix not made, corrected": {
      goals: true,
      rounds: [oneReview({ time: T(8), hash: B0, kinds: [["fix", "a gap"]] }), oneReview({ narrow: true, time: T(9), hash: A0, kinds: [["fix", "a gap"]] })],
      corrected: [{ round: "r1.md", read: A0, time: T(10), fixed: ["a gap"] }],
      file: A_TEXT,
      next: /the executor works under version/,
    },
  };
  for (const [name, h] of Object.entries(more)) {
    const sc = scenario({ rounds: h.rounds, spend: h.spend ?? [], done: h.done ?? [], approvals: h.approvals ?? [], corrected: h.corrected ?? [], goals: h.goals ? ["t"] : [] });
    writeFileSync(join(sc.dir, "statement.md"), h.file);
    const tasks = taskIds({ rounds: sc.rounds, ...sc.records });
    // A goal's statement is the statement of a task that is a key of goals (derived.statement-kind).
    const extra = { ...(h.budget ? { budget: h.budget } : {}), ...(h.goals ? { goals: { t: ["t-part"] } } : {}) };
    const rounds = checkWith(sc, extra, ["--rounds"]).stdout;
    for (const t of tasks) {
      const r = checkWith(sc, extra, ["--task", t, "--statement", join(sc.dir, "statement.md")]).stdout;
      const of = (out) => [...out.matchAll(new RegExp(`^NEXT ${t}: (.*)$`, "gm"))].map((m) => m[1]);
      assert.equal(of(rounds).length, 1, `${name}, --rounds, ${t}:\n${rounds}`);
      assert.equal(of(r).length, 1, `${name}, --task, ${t}:\n${r}`);
      if (t === "t") assert.match(of(r)[0], h.next, `${name}, --task:\n${r}`);
      assert.equal(of(rounds)[0], of(r)[0], `${name}, ${t}: --task and --rounds disagree`);
    }
    // The same from the function all ask, given the file and given none.
    const one = (statement, needFile) => taskNext({ rounds: sc.rounds, done: sc.records.done, approvals: sc.records.approvals, task: "t", statement, needFile }).say;
    if (!h.spend) assert.equal(one(readStatement(join(sc.dir, "statement.md")), true), one(null, false), name);
    rmSync(sc.dir, { recursive: true, force: true });
  }
});

test("[check.task-statement.question-alone] a gate opened by a finding not fixable holds over a later clean acceptance, in --task, --rounds and done.mjs, until the owner's approval", () => {
  const rounds = [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1, fix: "not fixable" }, finalRound({ number: 2 })];
  const sc = scenario({ rounds, done: [{ time: T(11) }] });
  writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "statement.md"), "--rounds"]);
  assert.match(r.stdout, /NEXT t: a question to the owner: a finding cannot be fixed[^\n]*\(r1\.md\)/);
  // --rounds names the same one action.
  assert.equal(r.stdout.split("\n").filter((l) => /^NEXT t: a question to the owner: a finding cannot be fixed/.test(l)).length, 2, r.stdout);
  assert.doesNotMatch(r.stdout, /NEXT t: done|the task is done|step ended clean/);
  // The owner's approval after the gate closes it: the clean acceptance after it ends the task.
  const answered = scenario({ rounds: [...rounds.slice(0, 2), finalRound({ number: 2, time: T(13) })], done: [{ time: T(12, 30) }], approvals: [{ hash: A, time: T(12) }] });
  assert.match(state(answered, { statement: fileOf(A) }), /NEXT t: done/);
  [sc, answered].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
  // done.mjs refuses while the gate is open, and records done after the owner's approval.
  const { repo, done, clean } = doneRepo("t");
  try {
    // The round names the version it read: one after the approval that names none cannot be read (D-152).
    const hash = readRoundRecords({ base: repo, reviewRounds: { dir: join(repo, "rounds") }, records: { latinOnly: false } }).rounds.find((x) => x.step === "statement-review").statementHash;
    writeFileSync(join(repo, "rounds", "2.md"), roundText({ task: "t", step: "result-review", number: 1, time: T(10), hash, found: 1, fix: "not fixable" }));
    const refused = done("t");
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stdout, /no record of done written: the task's next action is not work on the result: a question to the owner: a finding cannot be fixed[^\n]*\(2\.md\)/);
    writeFileSync(join(repo, "tasks", "a.md"), approvalText({ hash, time: T(11) }));
    assert.equal(done("t").status, 0);
  } finally {
    clean();
  }
});

test("[check.task-statement.question-alone] with a gate open, an edited statement is not a new round: --task, --rounds and done.mjs all give the question", () => {
  const rounds = [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1, fix: "not fixable" }];
  const sc = scenario({ rounds });
  writeFileSync(join(sc.dir, "b.md"), B_TEXT);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "b.md"), "--rounds"]);
  const next = r.stdout.split("\n").filter((l) => l.startsWith("NEXT t:"));
  assert.equal(next.length, 2, r.stdout);
  for (const l of next) assert.match(l, /^NEXT t: a question to the owner: a finding cannot be fixed/);
  assert.doesNotMatch(r.stdout, /full round \d of the new version/);
  rmSync(sc.dir, { recursive: true, force: true });
  const { repo, outside, done, clean } = doneRepo("t");
  try {
    writeFileSync(join(repo, "rounds", "2.md"), roundText({ task: "t", step: "result-review", number: 1, time: T(10), found: 1, fix: "not fixable" }));
    const edited = join(outside, "s.md");
    writeFileSync(edited, readFileSync(edited, "utf8") + "\nAn edit.\n");
    const d = done("t");
    assert.equal(d.status, 1, d.stdout);
    assert.match(d.stdout, /no record of done written/);
  } finally {
    clean();
  }
});

test("[check.task-statement.gates-from] a finding not fixable in a round before reviewRounds.gatesFrom opens no gate over the task; one at exactly that time does", () => {
  const rounds = (time) => [approvedA, { step: "result-review", number: 1, time, hash: A, found: 1, fix: "not fixable" }, finalRound({ number: 2 })];
  const next = (time, gatesFrom) => {
    const sc = scenario({ rounds: rounds(time), done: [{ time: T(11) }] });
    const n = taskNext({ rounds: sc.rounds, done: sc.records.done, approvals: [], task: "t", statement: fileOf(A), needFile: true, gatesFrom });
    rmSync(sc.dir, { recursive: true, force: true });
    return n.branch;
  };
  // Before the key: read as before D-152, a question at that round only; the clean acceptance after it ends the task.
  assert.equal(next(T(10), T(10, 1)), "done");
  // At exactly the key, and with no key, the gate holds.
  assert.equal(next(T(10), T(10)), "open gate");
  assert.equal(next(T(10), null), "open gate");
  // Before the key and the last round of its step, it is still the question at that round.
  const sc = scenario({ rounds: rounds(T(10)).slice(0, 2) });
  assert.match(taskNext({ rounds: sc.rounds, task: "t", statement: fileOf(A), needFile: true, gatesFrom: T(11) }).say, /a question to the owner: a finding cannot be fixed/);
  rmSync(sc.dir, { recursive: true, force: true });
  // The key is a UTC time to the second, or the configuration is refused.
  const dir = temp("gates-from-");
  try {
    writeFileSync(join(dir, "ont.config.json"), JSON.stringify({ classes: { ent: "Entity" }, ontology: "ontology.md", reviewRounds: { dir: "rounds", gatesFrom: "2026-11-21" } }));
    assert.throws(() => loadConfig(join(dir, "ont.config.json")), /reviewRounds\.gatesFrom "2026-11-21" is not a UTC time/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.task-statement.gates-from] the records of task releases-and-task read as on main: done, its old findings not fixable before this repository's gatesFrom", () => {
  const cfg = loadConfig(fileURLToPath(new URL("../../../ont.config.json", import.meta.url)));
  assert.equal(cfg.reviewRounds.gatesFrom, "2026-11-21T09:35:15Z");
  const { rounds, malformed } = readRoundRecords(cfg);
  assert.deepEqual(malformed, []);
  const records = parseTaskRecords(cfg.taskRecords.dir);
  const at = (gatesFrom) => taskNext({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task: "releases-and-task", gatesFrom });
  assert.equal(at(cfg.reviewRounds.gatesFrom).branch, "done");
  // Read by the meaning of D-152, with no key, its old findings would hold it.
  assert.equal(at(null).branch, "open gate");
});

test("[check.task-statement.task-next-documented] the ontology and the guide list the branches of a task's next action by the names and in the order of the when lines of its behavior block", () => {
  // The order of the branches is that of the form approach.json carries, generated from ontology.md (D-299).
  const TASK_BRANCHES = taskBranches();
  assert.equal(TASK_BRANCHES.length, 13);
  const ontology = readFileSync(fileURLToPath(new URL("../../../ontology.md", import.meta.url)), "utf8").split("\n").find((l) => /^\|\s*\|\s*`derived\.task-next`/.test(l));
  const guide = readFileSync(fileURLToPath(new URL("../../../docs/parts/agent-rules.md", import.meta.url)), "utf8").split("\n").find((l) => l.startsWith("`ont-check --task <task> --statement <file>` prints the state"));
  for (const [name, text] of [["ontology.md", ontology], ["agent-rules.md", guide]]) {
    assert.ok(text, name);
    const at = TASK_BRANCHES.map((b, i) => text.indexOf(`(${i + 1}) ${b}:`));
    assert.ok(at.every((x) => x >= 0), `${name}: ${TASK_BRANCHES.filter((b, i) => at[i] < 0).join(", ")} missing`);
    assert.deepEqual([...at].sort((a, b) => a - b), at, `${name}: out of order`);
    assert.equal(text.indexOf(`(${TASK_BRANCHES.length + 1})`), -1, `${name}: a branch the form does not give`);
  }
});

// The NEXT line of --task and of --rounds for task t in a repository of done.mjs, read by the functions
// the check and done.mjs read the records with.
const inputsOf = (repo) => {
  const cfg = loadConfig(join(repo, "ont.config.json"));
  return { cfg, ...readTaskInputs(cfg) };
};
const askTask = (repo, file) => {
  const { cfg, rounds, records, malformed } = inputsOf(repo);
  return taskState({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task: "t", statement: file ? readStatement(file) : null, malformed }).lines.at(-1);
};
const askRounds = (repo) => {
  const { cfg, rounds, records } = inputsOf(repo);
  return `NEXT t: ${taskNext({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task: "t", defaults: cfg.budget }).say}`;
};

test("[check.task-statement.done-of-version] a record of done made before the approval of its version was withdrawn and given again is not reused", () => {
  const rounds = [
    approvedA,
    // A round of the statement with findings withdraws A's approval, and a clean one gives it again.
    { step: "statement-review", number: 2, time: T(11), hash: A, found: 1 },
    { step: "statement-review", number: 3, time: T(12), hash: A },
    // An acceptance given after the second approval, of the record of done made before the withdrawal.
    finalRound({ time: T(13) }),
  ];
  const sc = scenario({ rounds, done: [{ time: T(10) }] });
  const n = taskNext({ rounds: sc.rounds, done: sc.records.done, approvals: [], task: "t", statement: fileOf(A), needFile: true });
  assert.notEqual(n.branch, "done");
  assert.match(acceptanceProblems(sc.rounds, sc.records.done).join("\n"), /r3\.md: acceptance of t refused: the record of done d0\.md was made before the approval in force when the acceptance was given/);
  // The window of A has no record of done of its own: the executor records done again under it.
  const w = taskNext({ rounds: sc.rounds.filter((x) => x.step === "statement-review"), done: sc.records.done, task: "t", statement: fileOf(A), needFile: true });
  assert.match(w.say, /^the executor works under version [0-9a-f]{12}, then records done with done\.mjs$/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-statement.done-of-version] after version A is accepted and a clean round approves version B, the task is not done: --task, --rounds and done.mjs all give work under B", () => {
  const rounds = [approvedA, finalRound(), { step: "statement-review", number: 2, time: T(13), hash: B }];
  const sc = scenario({ rounds, done: [{ time: T(11) }] });
  writeFileSync(join(sc.dir, "b.md"), B_TEXT);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "b.md"), "--rounds"]);
  const next = r.stdout.split("\n").filter((l) => l.startsWith("NEXT t:"));
  assert.equal(next.length, 2, r.stdout);
  for (const l of next) assert.match(l, /^NEXT t: the executor works under version [0-9a-f]{12}, then records done with done\.mjs$/);
  assert.equal(next[0], next[1]);
  assert.doesNotMatch(r.stdout, /NEXT t: done|the task is done/);
  // Before B's approval, A's acceptance ends the task.
  const before = scenario({ rounds: rounds.slice(0, 2), done: [{ time: T(11) }] });
  assert.equal(taskNext({ rounds: before.rounds, done: before.records.done, task: "t" }).branch, "done");
  [sc, before].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
  // done.mjs records done for B in that interval: the action is work on the result.
  const { repo, outside, done, clean } = doneRepo("t");
  try {
    const b = join(outside, "b.md");
    writeFileSync(b, "# B\n\nDone-when: true\n");
    assert.equal(done("t").status, 0);
    // The record of done is stamped with the clock: dated back before the rounds that follow it.
    const [first] = readdirSync(join(repo, "tasks"));
    writeFileSync(join(repo, "tasks", first), readFileSync(join(repo, "tasks", first), "utf8").replace(/^Time: .*$/m, `Time: ${T(22)}`));
    const recs = parseTaskRecords(join(repo, "tasks")).done;
    writeFileSync(join(repo, "rounds", "2.md"), roundText({ task: "t", step: "result-review", number: 1, time: T(23), hash: readStatement(join(outside, "s.md")).hash, acceptance: "clean", commits: recs[0].commit.slice(0, 7) }));
    writeFileSync(join(repo, "rounds", "3.md"), roundText({ task: "t", step: "statement-review", number: 2, time: T(23, 30), hash: readStatement(b).hash }));
    const forB = spawnSync("node", [join(TOOLS, "done.mjs"), "t", "--statement", b, "--config", join(repo, "ont.config.json")], { encoding: "utf8" });
    assert.equal(forB.status, 0, forB.stdout);
    // After the fresh record of done of B, the next action is the first round of the review of its
    // result, with the next free number, in --task and --rounds alike; a statement-less --task asks
    // for the file rather than calling the task done.
    const both = [askTask(repo, b), askRounds(repo)];
    for (const l of both) assert.match(l, /^NEXT t: the record of done \S+ of version [0-9a-f]{12} has no round of review yet: full round 2 of the review of the result$/);
    assert.equal(askTask(repo, null), "NEXT t: give --statement <file> to compare the version it names with the file");
  } finally {
    clean();
  }
});

// Version B approved by the owner after version A, its record of done and a clean acceptance of it
// (D-152); then a record of A made after B's approval, which is late: a record that cannot be read.
const ofB = { rounds: [approvedA], done: [{ time: T(11), hash: B }], approvals: [{ hash: B, time: T(10) }] };
const acceptB = (extra = {}) => finalRound({ hash: B, ...extra });
const nextLines = (r) => r.stdout.split("\n").filter((l) => l.startsWith("NEXT t:"));

test("[check.task-statement.late-record-blocks] a round of A, with a clean acceptance or a finding, or a record of done of A, after B's approval blocks the task in --task, --rounds and the check", () => {
  const kinds = {
    "clean acceptance": { rounds: [{ step: "result-review", number: 2, time: T(13), hash: A, acceptance: "clean", commits: CA.slice(0, 7) }], late: "r2.md" },
    finding: { rounds: [{ step: "result-review", number: 2, time: T(13), hash: A, found: 1, fix: "not fixable", prefix: "late" }], late: "r2.md" },
    "record of done": { done: [{ time: T(13), hash: A }], late: "d1.md" },
  };
  for (const [kind, extra] of Object.entries(kinds)) {
    const sc = scenario({ ...ofB, rounds: [...ofB.rounds, acceptB(), ...(extra.rounds ?? [])], done: [...ofB.done, ...(extra.done ?? [])] });
    writeFileSync(join(sc.dir, "b.md"), B_TEXT);
    const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "b.md"), "--rounds"]);
    assert.equal(r.status, 1, `${kind}: ${r.stdout}`);
    const next = nextLines(r);
    assert.equal(next.length, 2, `${kind}: ${r.stdout}`);
    for (const l of next) assert.equal(l, `NEXT t: correct the records that cannot be read first: the one next action (${extra.late})`, kind);
    assert.match(r.stdout, new RegExp(`${extra.late.replace(".", "\\.")}: a late record: it names version ${A.slice(0, 12)}, after version ${B.slice(0, 12)} was approved at ${T(10)}`), kind);
    // No reader handles it: no acceptance is compared with B's record of done, no gate is opened.
    assert.doesNotMatch(r.stdout, /acceptance of t refused|a question to the owner|^TASK/m, kind);
    rmSync(sc.dir, { recursive: true, force: true });
  }
});

test("[check.task-statement.late-record-blocks] done.mjs refuses while a late round or record of done of another version stands", () => {
  for (const kind of ["round", "done"]) {
    const { repo, done, clean } = doneRepo("t");
    try {
      const other = sha256("x");
      if (kind === "round") writeFileSync(join(repo, "rounds", "2.md"), roundText({ task: "t", step: "result-review", number: 1, time: T(10), hash: other, found: 1 }));
      else writeFileSync(join(repo, "tasks", "late.md"), doneText({ hash: other, time: T(10), commit: git(repo, "rev-parse", "HEAD") }));
      const r = done("t");
      assert.equal(r.status, 1, `${kind}: ${r.stdout}`);
      assert.match(r.stdout, new RegExp(`no record of done written: correct the records that cannot be read first: the one next action \\((2|late)\\.md\\): \\S+: a late record: it names version ${other.slice(0, 12)}`), kind);
    } finally {
      clean();
    }
  }
});

test("[check.task-statement.gate-across-versions] a gate opened by a round of A holds over a reviewer's clean approval of B and B's clean acceptance, in --task, --rounds and done.mjs, until the owner's approval", () => {
  const rounds = [approvedA, { step: "result-review", number: 1, time: T(10), hash: A, found: 1, fix: "not fixable" }, { step: "statement-review", number: 2, time: T(11), hash: B }, acceptB({ number: 2, time: T(13) })];
  const sc = scenario({ rounds, done: [{ time: T(12), hash: B }] });
  writeFileSync(join(sc.dir, "b.md"), B_TEXT);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "b.md"), "--rounds"]);
  const next = nextLines(r);
  assert.equal(next.length, 2, r.stdout);
  for (const l of next) assert.match(l, /^NEXT t: a question to the owner: a finding cannot be fixed[^\n]*\(r1\.md\)$/);
  // Only the owner's approval clears it: a clean acceptance after it ends the task.
  const answered = scenario({ rounds: [...rounds.slice(0, 3), acceptB({ number: 2, time: T(15) })], done: [{ time: T(12), hash: B }], approvals: [{ hash: B, time: T(14) }] });
  const a = checkWith(answered, {}, ["--rounds"]);
  assert.match(a.stdout, /^NEXT t: done: the last round and its acceptance are clean: merge \(rule\.ready-after-clean-round\)$/m, a.stdout);
  [sc, answered].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
  const { repo, outside, clean } = doneRepo("t");
  try {
    const s = readStatement(join(outside, "s.md")).hash;
    const b = join(outside, "b.md");
    writeFileSync(b, "# B\n\nDone-when: true\n");
    writeFileSync(join(repo, "rounds", "2.md"), roundText({ task: "t", step: "result-review", number: 1, time: T(10), hash: s, found: 1, fix: "not fixable" }));
    writeFileSync(join(repo, "rounds", "3.md"), roundText({ task: "t", step: "statement-review", number: 2, time: T(11), hash: readStatement(b).hash }));
    const forB = () => spawnSync("node", [join(TOOLS, "done.mjs"), "t", "--statement", b, "--config", join(repo, "ont.config.json")], { encoding: "utf8" });
    const refused = forB();
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stdout, /no record of done written: the task's next action is not work on the result: a question to the owner: a finding cannot be fixed[^\n]*\(2\.md\)/);
    writeFileSync(join(repo, "tasks", "a.md"), approvalText({ hash: readStatement(b).hash, time: T(12) }));
    const ok = forB();
    assert.equal(ok.status, 0, ok.stdout);
  } finally {
    clean();
  }
});

test("[check.review-round.result-names-version] a round of the result of another task with a blank Statement-hash:, or none, at or after gatesFrom cannot be read, and stays so after the owner's approval; one before gatesFrom reads", () => {
  const gated = (sc) => ({ reviewRounds: { dir: join(sc.dir, "rounds"), gatesFrom: T(11) } });
  for (const [kind, time, approvals] of [["blank", T(12), []], ["none", T(12), []], ["none", T(11), []], ["none", T(12), [{ task: "u", hash: A, time: T(13) }]]]) {
    const sc = scenario({ rounds: [approvedA], approvals });
    const text = roundText({ task: "u", step: "result-review", number: 1, time, found: 1 }).replace("Number: 1\n", `Number: 1\n${kind === "blank" ? "Statement-hash:\n" : ""}`);
    writeFileSync(join(sc.dir, "rounds", "r9.md"), text);
    writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
    const r = checkWith(sc, gated(sc), ["--task", "t", "--statement", join(sc.dir, "statement.md")]);
    const label = `${kind} at ${time}${approvals.length ? " with a later approval" : ""}`;
    assert.equal(r.status, 1, `${label}: ${r.stdout}`);
    assert.equal(nextLines(r).join("\n"), "NEXT t: correct the records that cannot be read first: the one next action (r9.md)", label);
    assert.match(r.stdout + r.stderr, kind === "blank" ? /r9\.md: statement hash is blank/ : /r9\.md: no line Statement-hash: on a round at or after reviewRounds\.gatesFrom/, label);
    rmSync(sc.dir, { recursive: true, force: true });
  }
  // Before gatesFrom the omission reads as it did.
  const sc = scenario({ rounds: [approvedA] });
  writeFileSync(join(sc.dir, "rounds", "r9.md"), roundText({ task: "u", step: "result-review", number: 1, time: T(10, 59), found: 1 }));
  writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
  const r = checkWith(sc, gated(sc), ["--task", "t", "--statement", join(sc.dir, "statement.md")]);
  assert.doesNotMatch(r.stdout, /r9\.md|correct the records/, r.stdout);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.review-round.stagnation-reset] only a round of the result whose acceptance held resets the comparison: one with no acceptance or a refused one does not", () => {
  const r1 = { step: "result-review", number: 1, time: T(10), hash: A, found: 1 };
  const r3 = { step: "result-review", number: 3, time: T(13), hash: A, found: 1 };
  const next = (middle, done) => {
    const sc = scenario({ rounds: [approvedA, r1, middle, r3], done });
    const n = stepNext({ rounds: sc.rounds, done: sc.records.done, approvals: [], task: "t", step: "result-review" });
    rmSync(sc.dir, { recursive: true, force: true });
    return n.next;
  };
  // The clean acceptance held for the record of done before it: the step ended, and class 0 again is the
  // first finding after it.
  assert.equal(next(finalRound({ number: 2 }), [{ time: T(11) }]), "narrow");
  // No record of done: the acceptance is refused, nothing ended, class 0 repeats.
  assert.equal(next(finalRound({ number: 2 }), []), "cause");
  // Clean on merging with no acceptance: nothing ended either.
  assert.equal(next(finalRound({ number: 2, acceptance: undefined }), [{ time: T(11) }]), "cause");
});

// done.mjs in a repository of its own, the statement outside it.
const git = (cwd, ...a) => {
  const r = spawnSync("git", ["-C", cwd, ...a], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};

test("[check.task-result.done-recorded] done.mjs records done only under an approval in force and when every command passes on the commit", () => {
  const repo = temp("done-repo-");
  const outside = temp("done-statement-");
  try {
    git(repo, "init", "-q", "-b", "main");
    mkdirSync(join(repo, "rounds"));
    mkdirSync(join(repo, "tasks"));
    writeFileSync(join(repo, "ont.config.json"), JSON.stringify({ classes: { ent: "Entity" }, ontology: "ontology.md", reviewRounds: { dir: "rounds" }, taskRecords: { dir: "tasks" } }));
    writeFileSync(join(repo, "committed.txt"), "x");
    writeFileSync(join(repo, ".gitignore"), "rounds/\ntasks/\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "first");
    const head = git(repo, "rev-parse", "HEAD");
    // A file of a later commit: the commands run on the commit done names, where it is not; it is committed,
    // since done refuses work not committed (D-280).
    writeFileSync(join(repo, "uncommitted.txt"), "y");
    git(repo, "add", "uncommitted.txt");
    git(repo, "commit", "-q", "-m", "later");
    const pass = join(outside, "pass.md");
    writeFileSync(pass, "# A statement\n\nDone-when: test -f committed.txt\nDone-when: test ! -f uncommitted.txt\n");
    const fail = join(outside, "fail.md");
    writeFileSync(fail, "# Another\n\nDone-when: test -f missing.txt\n");
    const loose = join(outside, "loose.md");
    writeFileSync(loose, "# Not reviewed\n\nDone-when: true\n");
    const approve = (file, number, time) => writeFileSync(join(repo, "rounds", `${number}.md`), roundText({ task: "t", step: "statement-review", number, time, hash: readStatement(file).hash }));
    const done = (file, more = []) => spawnSync("node", [join(TOOLS, "done.mjs"), "t", "--statement", file, "--config", join(repo, "ont.config.json"), ...more], { encoding: "utf8" });
    approve(pass, 1, T(9));
    const ok = done(pass, ["--commit", head]);
    assert.equal(ok.status, 0, ok.stdout);
    const files = readdirSync(join(repo, "tasks"));
    assert.equal(files.length, 1);
    const rec = readFileSync(join(repo, "tasks", files[0]), "utf8");
    assert.match(rec, new RegExp(`Commit: ${head}`));
    assert.match(rec, new RegExp(`Statement-hash: ${readStatement(pass).hash}\nTime: `));
    assert.doesNotMatch(rec, /Budget-/);
    assert.match(rec, /- test -f committed\.txt · pass\n- test ! -f uncommitted\.txt · pass/);
    assert.equal(parseTaskRecords(join(repo, "tasks")).done.length, 1);
    approve(fail, 2, FUTURE(1));
    const bad = done(fail);
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /no record of done written: 1 of 1 commands of done failed/);
    const unapproved = done(loose);
    assert.equal(unapproved.status, 1);
    assert.match(unapproved.stdout, /the task's next action is not work on the result: the statement changed after its approval/);
    assert.equal(readdirSync(join(repo, "tasks")).length, 1);
    // A statement of an older form whose budget line no reader can read is no refusal: its lines Budget-
    // are history (D-209); done.mjs on it is in rules-spend.test.mjs, check.task-statement.old-budget-history.
    const comma = join(outside, "comma.md");
    writeFileSync(comma, "# A comma\n\nDone-when: true\nBudget-new-input: 100\nBudget-reserve: 1,5\n");
    assert.deepEqual(readStatement(comma).wrong, []);
    assert.equal(readdirSync(join(repo, "tasks")).length, 1);
    for (const f of readdirSync(join(repo, "tasks"))) assert.doesNotMatch(readFileSync(join(repo, "tasks", f), "utf8"), /Budget-/);
    assert.equal(git(repo, "worktree", "list").split("\n").length, 1);
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("[check.task-result.evidence] done.mjs writes the evidence a statement asks the record of done to name, under Evidence:, read with the record; where records are English only a Cyrillic line is refused by both", () => {
  const outside = temp("done-evidence-");
  const repos = [];
  // A repository with an approved statement whose command of done passes, records English only or not.
  const project = (latinOnly) => {
    const repo = temp("done-repo-");
    repos.push(repo);
    git(repo, "init", "-q", "-b", "main");
    mkdirSync(join(repo, "rounds"));
    mkdirSync(join(repo, "tasks"));
    writeFileSync(join(repo, "ont.config.json"), JSON.stringify({ classes: { ent: "Entity" }, ontology: "ontology.md", reviewRounds: { dir: "rounds" }, taskRecords: { dir: "tasks" }, ...(latinOnly ? { records: { latinOnly: true } } : {}) }));
    writeFileSync(join(repo, ".gitignore"), "rounds/\ntasks/\n");
    // The file the evidence names, a file of the tree of the commit of done (D-291, narrow round 3).
    mkdirSync(join(repo, "tools/ont-check"), { recursive: true });
    writeFileSync(join(repo, "tools/ont-check/done.mjs"), "// the code\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "first");
    const statement = join(outside, `s-${repos.length}.md`);
    writeFileSync(statement, `# A statement ${repos.length}\n\nDone-when: true\n`);
    writeFileSync(join(repo, "rounds", "1.md"), roundText({ task: "t", step: "statement-review", number: 1, time: T(9), hash: readStatement(statement).hash }));
    const done = (evidence) => spawnSync("node", [join(TOOLS, "done.mjs"), "t", "--statement", statement, "--config", join(repo, "ont.config.json"), "--evidence", evidence], { encoding: "utf8" });
    return { repo, done, files: () => readdirSync(join(repo, "tasks")) };
  };
  const good = join(outside, "good.txt");
  writeFileSync(good, "check.task-result.evidence, a row changed in checks.md\n\n- the code at tools/ont-check/done.mjs\n");
  const cyrillic = join(outside, "cyrillic.txt");
  // Each line names its evidence or a label (D-291): the second, a label.
  writeFileSync(cyrillic, "check.task-result.evidence\ninferred: \u0440\u044f\u0434 \u043a\u0430\u0442\u0430\u043b\u043e\u0433\u0430\n");
  try {
    const english = project(true);
    // A Cyrillic line is refused, naming its letter and its line in the file, and nothing is written.
    const refused = english.done(cyrillic);
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stdout, /no record of done written: the evidence .*line 2: the letter \u0440 is not English text/);
    assert.deepEqual(english.files(), []);
    // A file of evidence that is not there is refused too.
    assert.match(english.done(join(outside, "missing.txt")).stdout, /no record of done written: the evidence .* cannot be read/);
    // English evidence is written under Evidence:, after the checks, one line each, and read with the record.
    const ok = english.done(good);
    assert.equal(ok.status, 0, ok.stdout);
    const [file] = english.files();
    const rec = readFileSync(join(english.repo, "tasks", file), "utf8");
    assert.match(rec, /\nChecks:\n- true · pass\nEvidence:\n- check\.task-result\.evidence, a row changed in checks\.md\n- the code at tools\/ont-check\/done\.mjs\n$/);
    const read = parseTaskRecords(join(english.repo, "tasks"), { latinOnly: true });
    assert.deepEqual(read.malformed, []);
    assert.deepEqual(read.done[0].evidence, ["check.task-result.evidence, a row changed in checks.md", "the code at tools/ont-check/done.mjs"]);
    // The reader refuses a record of done whose evidence holds a Cyrillic word where records are English
    // only, naming its line in the record, and reads it where they are not.
    const hand = rec.replace("- the code at", "- \u043a\u043e\u0434 at");
    const dir = join(outside, "hand");
    mkdirSync(dir);
    writeFileSync(join(dir, "20261123T100000Z-t-done.md"), hand);
    const line = hand.split("\n").findIndex((l) => l.startsWith("- \u043a\u043e\u0434")) + 1;
    const latin = parseTaskRecords(dir, { latinOnly: true });
    assert.equal(latin.done.length, 0);
    assert.match(latin.malformed.join("\n"), new RegExp(`20261123T100000Z-t-done\\.md: line ${line}: the letter \u043a is not English text`));
    assert.deepEqual(parseTaskRecords(dir).malformed, []);
    assert.equal(parseTaskRecords(dir).done[0].evidence[1], "\u043a\u043e\u0434 at tools/ont-check/done.mjs");
    // Where records are not English only, the Cyrillic evidence is written and read.
    const other = project(false);
    const free = other.done(cyrillic);
    assert.equal(free.status, 0, free.stdout);
    assert.deepEqual(parseTaskRecords(join(other.repo, "tasks")).done[0].evidence, ["check.task-result.evidence", "inferred: \u0440\u044f\u0434 \u043a\u0430\u0442\u0430\u043b\u043e\u0433\u0430"]);
    // A record of done made without it carries none.
    assert.deepEqual(parseTaskRecords(join(TOOLS, "../../reviews/tasks"), { latinOnly: true }).done.find((d) => d.task === "enforcement-merge-gate").evidence, []);
  } finally {
    for (const r of repos) rmSync(r, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

// A repository with an approved statement for a task, the statement outside it (done.mjs).
function doneRepo(task) {
  const repo = temp("done-repo-");
  const outside = temp("done-statement-");
  git(repo, "init", "-q", "-b", "main");
  mkdirSync(join(repo, "rounds"));
  mkdirSync(join(repo, "tasks"));
  writeFileSync(join(repo, "ont.config.json"), JSON.stringify({ classes: { ent: "Entity" }, ontology: "ontology.md", reviewRounds: { dir: "rounds" }, taskRecords: { dir: "tasks" } }));
  writeFileSync(join(repo, ".gitignore"), "rounds/\ntasks/\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "first");
  const statement = join(outside, "s.md");
  writeFileSync(statement, "# A statement\n\nDone-when: true\n");
  writeFileSync(join(repo, "rounds", "1.md"), roundText({ task, step: "statement-review", number: 1, time: T(9), hash: readStatement(statement).hash }));
  const done = (name, env = process.env) => spawnSync("node", [join(TOOLS, "done.mjs"), name, "--statement", statement, "--config", join(repo, "ont.config.json")], { encoding: "utf8", env });
  const clean = () => [repo, outside].forEach((d) => rmSync(d, { recursive: true, force: true }));
  return { repo, outside, done, clean };
}

test("[check.task-result.task-name] done.mjs refuses a task that is not lower-case letters, digits and hyphens, and the records refuse one", () => {
  const { repo, outside, done, clean } = doneRepo("Big Task");
  try {
    for (const name of ["Big Task", "../escape", "a/b"]) {
      const r = done(name);
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stdout, /no record of done written: the task .* is not lower-case letters, digits and hyphens/);
    }
    assert.deepEqual(readdirSync(join(repo, "tasks")), []);
    assert.deepEqual(readdirSync(outside), ["s.md"]);
    // A round or a record of done that names such a task is malformed.
    assert.match(parseRounds(join(repo, "rounds")).malformed.join("\n"), /task Big Task is not lower-case letters, digits and hyphens/);
    writeFileSync(join(repo, "tasks", "d.md"), doneText({ task: "../x", time: T(10) }));
    assert.match(parseTaskRecords(join(repo, "tasks")).malformed.join("\n"), /task \.\.\/x is not lower-case letters, digits and hyphens/);
  } finally {
    clean();
  }
});

test("[check.task-result.git-env-of-hook] the variables Git sets for a hook of another repository do not reach a git command in this one", () => {
  // Every variable Git names as local to a repository is dropped; the others stay. The one the tool sets
  // itself, local replacements off, is its own value, never the hook's (D-137).
  const local = spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  const given = Object.fromEntries([...local, "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0"].map((k) => [k, "x"]));
  const kept = gitEnv({ ...given, GIT_AUTHOR_NAME: "t", PATH: "/bin" });
  assert.deepEqual(Object.keys(kept).sort(), ["GIT_AUTHOR_NAME", "GIT_NO_REPLACE_OBJECTS", "PATH"]);
  assert.equal(kept.GIT_NO_REPLACE_OBJECTS, "1");
  // done.mjs run from a hook of another repository whose configuration makes a repository bare.
  const { repo, done, clean } = doneRepo("t");
  const other = temp("other-repo-");
  try {
    git(other, "init", "-q");
    const hook = { GIT_DIR: join(other, ".git"), GIT_INDEX_FILE: join(other, ".git", "index"), GIT_ALTERNATE_OBJECT_DIRECTORIES: join(other, ".git", "objects") };
    for (const extra of [{ GIT_CONFIG_PARAMETERS: "'core.bare'='true'" }, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.bare", GIT_CONFIG_VALUE_0: "true" }]) {
      const r = done("t", { ...process.env, ...hook, ...extra });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /^DONE t: 1 commands passed on [0-9a-f]{7}/);
    }
    assert.equal(readdirSync(join(repo, "tasks")).length >= 1, true);
  } finally {
    clean();
    rmSync(other, { recursive: true, force: true });
  }
});

// Round 3 of the review of the result of task releases-and-task (D-121, D-128).
const withFindings = { step: "statement-review", number: 1, time: T(9), hash: A, found: 2 };

test("[check.owner-approval.needs-source] a record of the owner's approval without a source, or by anyone but the owner, is refused and approves nothing", () => {
  const sc = scenario({ rounds: [withFindings], approvals: [{ time: T(10), source: null }, { time: T(10, 30), by: "an agent" }] });
  assert.equal(sc.records.approvals.length, 0);
  assert.match(sc.records.malformed.join("\n"), /a0\.md: no source: the owner's words or answer it rests on, with the date/);
  assert.match(sc.records.malformed.join("\n"), /a1\.md: by an agent, not by owner/);
  assert.match(state(sc, { statement: fileOf(A) }), /result: work is not allowed/);
  writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "statement.md")]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /task records that cannot be read \(2\)/);
  assert.match(r.stdout, /TASK t · result: work is not allowed/);
  assert.doesNotMatch(r.stdout, /ONT_OK/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-result.latest-done] a record of done of a newer commit after the acceptance leaves the task not done, in --task and in --rounds", () => {
  const sc = scenario({ rounds: [approvedA, finalRound()], done: [{ time: T(11) }, { time: T(13), commit: CC }] });
  const out = state(sc, { statement: fileOf(A) });
  assert.doesNotMatch(out, /the task is done|NEXT t: done/);
  assert.match(out, new RegExp(`NEXT t: the verdict of acceptance of r1\\.md is refused: the record of done d1\\.md, of commit ${CC.slice(0, 7)}, was made after it and has no acceptance of its own`));
  assert.match(out, new RegExp(`TASK t · done: recorded in d1\\.md, commit ${CC.slice(0, 7)}, .*no round of the review of the result has followed it yet`));
  const r = checkWith(sc, {}, ["--rounds"]);
  assert.match(r.stdout, /NEXT t: the verdict of acceptance of r1\.md is refused: the record of done d1\.md/);
  assert.doesNotMatch(r.stdout, /result-review: .* next: the step ended clean/);
  // The general check does not refuse the acceptance of the earlier record: a newer result waits for its round.
  assert.doesNotMatch(r.stdout, /verdicts of acceptance refused/);
  rmSync(sc.dir, { recursive: true, force: true });
});

// Round 4 of the review of the result of task releases-and-task (D-143, D-144).
test("[check.task-result.commits-resolve] a record of done and a round that name a commit the repository does not have bind no acceptance, and the check fails", () => {
  const ghost = "1".repeat(40);
  const sc = scenario({ rounds: [approvedA, finalRound({ commits: `${CB.slice(0, 7)}..${ghost.slice(0, 7)}` })], done: [{ time: T(11), commit: ghost }] });
  writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "statement.md")]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, new RegExp(`task records that cannot be read \\(1\\):\n  d0\\.md: commit ${ghost} is not in the repository`));
  assert.match(r.stdout, /ERROR · rounds that give the acceptance of a task whose commits are not in the repository \(1\):\n  r1\.md: the round gives the acceptance of the latest record of done of t, and its line Commits: names commit 1111111, which is not in the repository/);
  assert.doesNotMatch(r.stdout, /the task is done|NEXT t: done/);
  assert.doesNotMatch(r.stdout, /ONT_OK/);
  // The same records with a commit of the repository: the task is done.
  const real = scenario({ rounds: [approvedA, finalRound()], done: [{ time: T(11) }] });
  writeFileSync(join(real.dir, "statement.md"), A_TEXT);
  const ok = checkWith(real, {}, ["--task", "t", "--statement", join(real.dir, "statement.md")]);
  assert.equal(ok.status, 0, ok.stdout);
  assert.match(ok.stdout, /NEXT t: done: the last round and its acceptance are clean/);
  for (const d of [sc.dir, real.dir]) rmSync(d, { recursive: true, force: true });
});

// Round 5 of the review of the result of task releases-and-task (D-145, D-147).
test("[check.task-result.missing-commit-information] in a real git clone, old records that name a commit the clone does not have are information and the check passes; a record of done of such a commit leaves the task not done", () => {
  const top = temp("task-clone-");
  const at = (dir, ...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
  const src = join(top, "src");
  mkdirSync(src);
  at(src, "init", "-q", "-b", "main");
  cpSync(EXAMPLE, join(src, "example"), { recursive: true, filter: (p) => !p.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(p) });
  const cfgPath = join(src, "example", "ont.config.json");
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  writeFileSync(join(src, "example", "ci.yml"), "on: pull_request\n");
  writeFileSync(cfgPath, JSON.stringify({ ...cfg, ci: { workflow: "ci.yml" }, mergeGate: { paths: [] }, reviewRounds: { dir: "../reviews/rounds" }, taskRecords: { dir: "../reviews/tasks" } }));
  at(src, "add", "-A");
  at(src, "commit", "-q", "-m", "base");
  const base = at(src, "rev-parse", "HEAD").stdout.trim();
  // A commit on a branch that is deleted, as a rewrite of the history leaves it: the source still has
  // the object, a clone does not.
  at(src, "checkout", "-q", "-b", "side");
  at(src, "commit", "-q", "--allow-empty", "-m", "lost");
  const lost = at(src, "rev-parse", "HEAD").stdout.trim();
  at(src, "checkout", "-q", "main");
  at(src, "branch", "-q", "-D", "side");
  // An old round of another task, with a finding and no acceptance, and a verdict record, both of the lost commit.
  mkdirSync(join(src, "reviews", "rounds"), { recursive: true });
  mkdirSync(join(src, "reviews", "tasks"), { recursive: true });
  mkdirSync(join(src, "example", "verify", "runs"), { recursive: true });
  writeFileSync(join(src, "reviews", "rounds", "old-1.md"), roundText({ task: "old", step: "result-review", number: 1, time: T(8), hash: A, found: 1, commits: `${base.slice(0, 7)}..${lost.slice(0, 7)}` }));
  writeFileSync(
    join(src, "example", "verify", "runs", "20261105T090000Z-check.loan.overdue-in-real-time-a1b2.md"),
    `# Verdict record\n\nCheck: check.loan.overdue-in-real-time\nCommit: ${lost.slice(0, 7)}\nBy: a model, a provider\nTime: 2026-11-05T09:00:00Z\nStamp: 0000\nVerdict: pass\n`,
  );
  at(src, "add", "-A");
  at(src, "commit", "-q", "-m", "records");
  const clone = join(top, "clone");
  assert.equal(spawnSync("git", ["clone", "-q", "--no-local", src, clone], { encoding: "utf8", env: GIT_ENV }).status, 0);
  assert.notEqual(at(clone, "cat-file", "-e", `${lost}^{commit}`).status, 0, "the clone does not have the lost commit");
  const check = (...args) => spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(clone, "example", "ont.config.json"), ...args], { encoding: "utf8" });
  const ok = check();
  assert.equal(ok.status, 0, ok.stdout);
  assert.match(ok.stdout, new RegExp(`info · rounds of review whose commits this clone does not have [^\\n]*\\(1\\):\\n  old-1\\.md: names a commit this clone does not have, ${lost.slice(0, 7)}`));
  assert.match(ok.stdout, new RegExp(`info · verdict records whose commit this clone does not have [^\\n]*\\(1\\):\\n  20261105T090000Z-check\\.loan\\.overdue-in-real-time-a1b2\\.md: names a commit this clone does not have, ${lost.slice(0, 7)}`));
  assert.match(ok.stdout, /ONT_OK/);
  // A record of done of the lost commit, and the round that accepts it: the task is not done, and the check fails.
  writeFileSync(join(clone, "reviews", "rounds", "t-1.md"), roundText(approvedA));
  mkdirSync(join(clone, "reviews", "tasks"), { recursive: true });
  writeFileSync(join(clone, "reviews", "tasks", "d-1.md"), doneText({ time: T(11), commit: lost }));
  writeFileSync(join(clone, "reviews", "rounds", "t-2.md"), roundText(finalRound({ commits: `${base.slice(0, 7)}..${lost.slice(0, 7)}` })));
  writeFileSync(join(top, "statement.md"), A_TEXT);
  const done = check("--task", "t", "--statement", join(top, "statement.md"));
  assert.equal(done.status, 1, done.stdout);
  assert.match(done.stdout, new RegExp(`ERROR · task records that cannot be read \\(1\\):\n  d-1\\.md: commit ${lost} is not in the repository`));
  assert.match(done.stdout, /ERROR · rounds that give the acceptance of a task whose commits are not in the repository \(1\):\n  t-2\.md:/);
  assert.doesNotMatch(done.stdout, /the task is done|NEXT t: done/);
  assert.doesNotMatch(done.stdout, /ONT_OK/);
  rmSync(top, { recursive: true, force: true });
});

// Round 6 of the review of the result of task releases-and-task (D-148).
test("[check.task-result.ending-round-one-function] a commit missing from Commits: of the round that would end the task refuses its acceptance in the check, --task and --rounds alike; a round that ends nothing is only information", () => {
  const ghost = "1".repeat(7);
  const run = (sc) => {
    writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
    return checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "statement.md"), "--rounds"]);
  };
  // The last round, clean on merging and in its acceptance, whose range starts at a commit the repository lacks.
  const clean = scenario({ rounds: [approvedA, finalRound({ commits: `${ghost}..${CA.slice(0, 7)}` })], done: [{ time: T(11) }] });
  const c = run(clean);
  assert.equal(c.status, 1, c.stdout);
  assert.match(c.stdout, /ERROR · rounds that give the acceptance of a task whose commits are not in the repository \(1\):\n  r1\.md: the round gives the acceptance of the latest record of done of t, and its line Commits: names commit 1111111, which is not in the repository/);
  assert.match(c.stdout, /NEXT t: the verdict of acceptance of r1\.md is refused: its line Commits: names commit 1111111, which is not in the repository/);
  assert.match(c.stdout, /NEXT t: the verdict of acceptance of r1\.md is refused: its line Commits: names commit 1111111/);
  assert.doesNotMatch(c.stdout, /the task is done|NEXT t: done|result-review: [^\n]*the step ended clean|ONT_OK/);
  // The same round with a finding on merging and a clean acceptance ends nothing: its missing commit is information.
  const found = scenario({ rounds: [approvedA, finalRound({ commits: `${ghost}..${CA.slice(0, 7)}`, found: 1 })], done: [{ time: T(11) }] });
  const f = run(found);
  assert.equal(f.status, 0, f.stdout);
  assert.doesNotMatch(f.stdout, /rounds that give the acceptance of a task whose commits are not in the repository/);
  assert.match(f.stdout, /info · rounds of review whose commits this clone does not have [^\n]*\(1\):\n  r1\.md: names a commit this clone does not have, 1111111/);
  assert.doesNotMatch(f.stdout, /the task is done|NEXT t: done/);
  assert.match(f.stdout, /ONT_OK/);
  // A clean round followed by a later clean round that names commits the repository has: the first ends nothing, the task is done.
  const later = scenario({ rounds: [approvedA, finalRound({ commits: `${ghost}..${CA.slice(0, 7)}` }), finalRound({ number: 2, time: T(13) })], done: [{ time: T(11) }] });
  const l = run(later);
  assert.equal(l.status, 0, l.stdout);
  assert.match(l.stdout, /info · rounds of review whose commits this clone does not have [^\n]*\(1\):\n  r1\.md: names a commit this clone does not have, 1111111/);
  assert.match(l.stdout, /NEXT t: done: the last round and its acceptance are clean/);
  assert.match(l.stdout, /NEXT t: done/);
  assert.match(l.stdout, /ONT_OK/);
  for (const d of [clean.dir, found.dir, later.dir]) rmSync(d, { recursive: true, force: true });
});

test("[check.task-result.latest-done] with spend recorded, the state of the result says a clean acceptance of an earlier record of done is refused, never clean, in --task and in --rounds; spend stops nothing (D-209)", () => {
  const sc = scenario({ rounds: [approvedA, finalRound()], done: [{ time: T(11) }, { time: T(13), commit: CC }], spend: [{ start: T(13, 10), end: T(13, 20), tokens: [1000, 0, 0] }] });
  const refused = new RegExp(`TASK t · result: the last round of its review, r1\\.md, is clean on merging, its verdict of acceptance is refused: the record of done d1\\.md, of commit ${CC.slice(0, 7)}, was made after it`);
  const out = state(sc, { statement: fileOf(A) });
  assert.doesNotMatch(out, /budget|NEXT t: done/);
  assert.match(out, refused);
  assert.doesNotMatch(out, /its acceptance is clean/);
  const r = checkWith(sc, { budget: limits(1000, 1000) }, ["--rounds"]);
  assert.doesNotMatch(r.stdout, /budget is exhausted|NEXT t: done/);
  assert.match(r.stdout, refused);
  assert.doesNotMatch(r.stdout, /its acceptance is clean/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-statement.gates-from] a round of the result at gatesFrom that names a version, with no approval history, is not legacy: --task, --rounds and done.mjs give no round of the result", () => {
  const sc = scenario({ rounds: [{ step: "result-review", number: 1, time: T(12), hash: A, found: 1 }] });
  writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
  const gated = { reviewRounds: { dir: join(sc.dir, "rounds"), gatesFrom: T(11) } };
  for (const args of [["--task", "t", "--statement", join(sc.dir, "statement.md")], ["--rounds"]]) {
    const r = checkWith(sc, gated, args);
    assert.equal(nextLines(r).join("\n"), "NEXT t: it needs a review of the statement", `${args[0]}: ${r.stdout}`);
    assert.match(r.stdout, /TASK t · result: work is not allowed/, args[0]);
    assert.doesNotMatch(r.stdout, /narrow round|full round \d+ of the review of the result/, args[0]);
  }
  rmSync(sc.dir, { recursive: true, force: true });
  const { repo, outside, done, clean } = doneRepo("t");
  try {
    const cfg = JSON.parse(readFileSync(join(repo, "ont.config.json"), "utf8"));
    writeFileSync(join(repo, "ont.config.json"), JSON.stringify({ ...cfg, reviewRounds: { dir: "rounds", gatesFrom: T(11) } }));
    rmSync(join(repo, "rounds", "1.md"));
    writeFileSync(join(repo, "rounds", "2.md"), roundText({ task: "t", step: "result-review", number: 1, time: T(12), hash: readStatement(join(outside, "s.md")).hash, found: 1 }));
    const r = done("t");
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /no record of done written: the task's next action is not work on the result: it needs a review of the statement/);
    assert.doesNotMatch(r.stdout, /round of the review of the result/);
  } finally {
    clean();
  }
});

test("[check.review-round.result-names-version] a round of the result with no Statement-hash: before gatesFrom, after the owner's approval of its task, is legacy: it is not late and blocks no task", () => {
  const sc = scenario({ rounds: [{ step: "result-review", number: 1, time: T(10, 30), found: 1 }], approvals: [{ time: T(10) }] });
  writeFileSync(join(sc.dir, "statement.md"), A_TEXT);
  const gated = { reviewRounds: { dir: join(sc.dir, "rounds"), gatesFrom: T(11) } };
  for (const args of [["--task", "t", "--statement", join(sc.dir, "statement.md")], ["--rounds"]]) {
    const r = checkWith(sc, gated, args);
    assert.doesNotMatch(r.stdout + r.stderr, /r0\.md: a late record|correct the records/, `${args[0]}: ${r.stdout}`);
    assert.equal(nextLines(r).length, 1, `${args[0]}: ${r.stdout}`);
  }
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-statement.gates-from] a task whose records all predate gatesFrom and name versions keeps the statement's branches: the real releases-and-task asks for the file, and for a full round when the file changed", () => {
  const cfg = loadConfig(fileURLToPath(new URL("../../../ont.config.json", import.meta.url)));
  const { rounds } = readRoundRecords(cfg);
  const records = parseTaskRecords(cfg.taskRecords.dir);
  const at = (statement, needFile) => taskState({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task: "releases-and-task", statement, gatesFrom: cfg.reviewRounds.gatesFrom, needFile }).next;
  assert.equal(at(null, true).branch, "no version");
  assert.equal(at(null, true).say, "give --statement <file> to compare the version it names with the file");
  assert.equal(at(fileOf(B), true).branch, "changed");
  assert.match(at(fileOf(B), true).say, /^the statement changed after its approval: next is a new review of the new version, full round \d+, the one review of a task's statement or the full round of a goal's \(D-219\)$/);
  // --rounds, given no file, compares no version: the task is done, as on main.
  assert.equal(at(null, false).branch, "done");
});

test("[check.task-statement.gates-from] before gatesFrom, an approval withdrawn by a later round of the statement with findings allows no work: --task and --rounds give the statement's next round, never a round of the result", () => {
  const rounds = [approvedA, { step: "result-review", number: 1, time: T(9, 30), hash: A, found: 1 }, { step: "statement-review", number: 2, time: T(10), hash: B, found: 1 }];
  const sc = scenario({ rounds });
  writeFileSync(join(sc.dir, "b.md"), B_TEXT);
  const gated = { reviewRounds: { dir: join(sc.dir, "rounds"), gatesFrom: T(11) } };
  const outs = [["--task", "t", "--statement", join(sc.dir, "b.md")], ["--rounds"]].map((args) => checkWith(sc, gated, args).stdout);
  for (const out of outs) {
    assert.match(out, /TASK t · result: work is not allowed/, out);
    assert.match(out, /TASK t · statement: the last round of its review, r2\.md, found findings of the change/, out);
  }
  // The one next action is the statement's, by the branch under review, the same in both.
  const next = taskNext({ rounds: sc.rounds, task: "t", statement: fileOf(B), needFile: true, gatesFrom: T(11) });
  assert.equal(next.branch, "under review");
  assert.equal(next.say, stepNext({ rounds: sc.rounds, task: "t", step: "statement-review", gatesFrom: T(11) }).say);
  for (const out of outs) assert.deepEqual(nextLines({ stdout: out }), [`NEXT t: ${next.say}`]);
  rmSync(sc.dir, { recursive: true, force: true });
});

// done.mjs, --task and --rounds in one repository of doneRepo: the NEXT lines of the two views, by the
// reader and the function the two commands use (readTaskInputs, taskState), and the refusal of done.mjs
// (D-152).
const threeViews = (repo, outside, done) => {
  const cfg = loadConfig(join(repo, "ont.config.json"));
  const { rounds, malformed, records } = readTaskInputs(cfg);
  const view = (statement, needFile) =>
    taskState({ rounds, spend: records.spend, done: records.done, approvals: records.approvals, task: "t", statement, malformed, gatesFrom: cfg.reviewRounds.gatesFrom ?? null, needFile }).lines.filter((l) => l.startsWith("NEXT t:"));
  return { task: view(readStatement(join(outside, "s.md")), true), rounds: view(null, false), done: done("t") };
};

test("[check.review-round.result-names-version] a clean round of the statement with no Statement-hash: at or after gatesFrom cannot be read: --task, --rounds and done.mjs ask to correct it", () => {
  const { repo, outside, done, clean } = doneRepo("t");
  try {
    const cfg = JSON.parse(readFileSync(join(repo, "ont.config.json"), "utf8"));
    writeFileSync(join(repo, "ont.config.json"), JSON.stringify({ ...cfg, reviewRounds: { dir: "rounds", gatesFrom: T(8) } }));
    writeFileSync(join(repo, "rounds", "1.md"), roundText({ task: "t", step: "statement-review", number: 1, time: T(9) }));
    const v = threeViews(repo, outside, done);
    assert.deepEqual(v.task, ["NEXT t: correct the records that cannot be read first: the one next action (1.md)"]);
    assert.deepEqual(v.rounds, v.task);
    assert.equal(v.done.status, 1, v.done.stdout);
    assert.match(v.done.stdout, /no record of done written: correct the records that cannot be read first: the one next action \(1\.md\): 1\.md: no line Statement-hash: on a round at or after reviewRounds\.gatesFrom/);
  } finally {
    clean();
  }
});

// The condition confirmed (D-153), read alike by --task, --rounds, the check and done.mjs, under version
// V of a statement whose command of done is true, so that done.mjs can run it: its approval, a record of
// done of commit a and rounds of its result that review that commit.
const V_TEXT = "version V\nDone-when: true\n";
const V = sha256(V_TEXT);
const approvedV = { step: "statement-review", number: 1, time: T(9), hash: V };
const doneV = { time: T(10), hash: V, command: "true" };
const resultV = (number, extra = {}) => ({ step: "result-review", number, time: T(10 + number + (extra.narrow ? 5 : 0)), hash: V, commits: CA.slice(0, 7), acceptance: "clean", ...extra });
const BEFORE = ["- old · important · before · fixable"];
// Every reader of one history: the NEXT lines of --task and --rounds, the errors of the check, and the
// exit of done.mjs, 0 when it ran the command of done on the commit and recorded done, 1 when it refused,
// with its output. done.mjs runs in a clone of the repository with a committed configuration naming the
// same records, so that its command runs for real in the worktree it makes at the commit.
function readers(h, budget = null, { skipDone = false, args = null } = {}) {
  const sc = scenario({ rounds: [approvedV, ...h.rounds], done: [doneV, ...(h.done ?? [])], approvals: h.approvals ?? [] });
  const file = join(sc.dir, "v.md");
  writeFileSync(file, V_TEXT);
  const extra = budget ? { budget } : {};
  const r = checkWith(sc, extra, args ?? ["--task", "t", "--statement", file, "--rounds"]);
  if (skipDone) {
    rmSync(sc.dir, { recursive: true, force: true });
    return { next: nextLines(r), out: r.stdout, status: r.status };
  }
  // A clone of the repository of commits a, b and c, which the records name, so that they resolve.
  const own = temp("done-own-");
  git(own, "clone", "-q", REPO, ".");
  writeFileSync(join(own, "ont.config.json"), JSON.stringify({ classes: { ent: "Entity" }, ontology: "ontology.md", reviewRounds: { dir: join(sc.dir, "rounds") }, taskRecords: { dir: join(sc.dir, "tasks") }, ...extra }));
  git(own, "add", ".");
  git(own, "commit", "-q", "-m", "config");
  const d = spawnSync("node", [join(TOOLS, "done.mjs"), "t", "--statement", file, "--config", join(own, "ont.config.json")], { encoding: "utf8" });
  rmSync(own, { recursive: true, force: true });
  rmSync(sc.dir, { recursive: true, force: true });
  return { next: nextLines(r), out: r.stdout, status: r.status, done: d.status, doneOut: d.stdout };
}
const ENDS = /^NEXT t: done/;
const NARROW = /^NEXT t: the reviewer confirmed the goal's condition in r\d+\.md: narrow round 1, the one round after it/;
// The narrow round after C that does not end the step, a finding of the usual path left: its outcome, the
// question to the owner, neither fixes nor a round (D-210).
const OUTCOMES = /^NEXT t: r2\.md is the one round after the confirmed condition in r1\.md and does not end the step: no round and no fixes follow \(D-210\); the outcome of each finding left of r2\.md: [^;]+: usual path, a question to the owner at the gate of approval of work/;
const AGAIN = (why) => new RegExp(`^NEXT t: r2\\.md, the one round after the confirmed condition in r1\\.md, ${why}: its reviewer gives it (again )?on the same result, recorded after it as the narrow round's; no new round \\(rule\\.fixes-held-by-tests\\)$`);
const NO_ACCEPTANCE = "has no verdict of acceptance";
const REFUSED = "has a verdict of acceptance the tool refuses \\(the record of done d0\\.md is of commit [0-9a-f]{7}, not of the commit the round reviewed, [0-9a-f]{7}\\)";
// A clean last round with its acceptance holding, a clean narrow round included: the merge.
const CLEAN_MERGE = /^NEXT t: done: the last round and its acceptance are clean: merge \(rule\.ready-after-clean-round\)$/;
const MERGE = /^NEXT t: done: the record of done d1\.md ends the range of fixes after r2\.md, whose verdict of acceptance holds: merge \(rule\.fixes-held-by-tests\)$/;
// The cases of the branch condition confirmed, each on its side of its boundary, with the case of
// derived.next-round its rounds fall under.
const CONDITION_CASES = {
  "C, nothing left, acceptance holds": { rounds: [resultV(1, { condition: true })], next: ENDS, doneMjs: 0 },
  "C, a finding there before only": { rounds: [resultV(1, { condition: true, extra: BEFORE })], next: ENDS, doneMjs: 0 },
  "C, a finding left": { rounds: [resultV(1, { condition: true, found: 1 })], next: NARROW, doneMjs: 0 },
  "C, a nit left": { rounds: [resultV(1, { condition: true, extra: ["- small · nit · change · fixable · t.test.mjs"] })], next: NARROW, doneMjs: 0 },
  "C, no acceptance": { rounds: [resultV(1, { condition: true, acceptance: undefined })], next: NARROW, doneMjs: 0 },
  "C, acceptance refused": { rounds: [resultV(1, { condition: true, commits: CB.slice(0, 7) })], next: NARROW, doneMjs: 0 },
  "after C, narrow, nothing left": { rounds: [resultV(1, { condition: true, found: 1 }), resultV(1, { narrow: true, extra: BEFORE })], next: ENDS, doneMjs: 0 },
  "after C, full, nothing left": { rounds: [resultV(1, { condition: true, found: 1 }), resultV(2)], next: ENDS, doneMjs: 0 },
  "after C, a finding left": { rounds: [resultV(1, { condition: true, found: 1 }), resultV(1, { narrow: true, found: 1, prefix: "other" })], next: OUTCOMES, doneMjs: 1 },
  "after C, no acceptance": { rounds: [resultV(1, { condition: true, found: 1 }), resultV(2, { acceptance: undefined })], next: AGAIN(NO_ACCEPTANCE), doneMjs: 0 },
  "after C, acceptance refused": { rounds: [resultV(1, { condition: true, found: 1 }), resultV(1, { narrow: true, commits: CB.slice(0, 7) })], next: AGAIN(REFUSED), doneMjs: 0 },
  "after C, Condition: holds again": { rounds: [resultV(1, { condition: true, found: 1 }), resultV(1, { narrow: true, condition: true, found: 1, prefix: "other" })], next: OUTCOMES, doneMjs: 1 },
};

test("[check.review-round.condition-branch] --task, --rounds, the check and done.mjs give each case of the condition confirmed alike", () => {
  for (const [name, h] of Object.entries(CONDITION_CASES)) {
    const r = readers(h);
    assert.equal(r.next.length, 2, `${name}: ${r.out}`);
    assert.equal(r.next[0], r.next[1], `${name}: --task and --rounds disagree`);
    assert.match(r.next[0], h.next, `${name}: ${r.out}`);
    assert.equal(r.done, h.doneMjs, `${name}, done.mjs: ${r.doneOut}`);
    // done.mjs records done after its command passed for real, or refuses with the same question.
    if (h.doneMjs === 0) assert.match(r.doneOut, /^DONE t: 1 commands passed on [0-9a-f]{7}/, name);
    else assert.match(r.doneOut, new RegExp(h.next.source.replace("^NEXT t: ", "")), name);
    // The check passes, but where the history holds a refused verdict of acceptance, which it reports.
    const refusedHere = name.includes("acceptance refused");
    assert.equal(r.status, refusedHere ? 1 : 0, `${name}, the check: ${r.out}`);
    if (refusedHere) assert.match(r.out, /verdicts of acceptance refused/, name);
    // An Overspend: line of a round written before D-209 is history: the check reads it as nothing.
    const last = h.rounds.length - 1;
    const marked = readers({ ...h, rounds: h.rounds.map((x, i) => (i === last ? { ...x, overspend: "new input 1 of 2, output 1 of 2" } : x)) }, null, { skipDone: true, args: [] });
    assert.doesNotMatch(marked.out, /overspend/i, name);
    assert.equal(marked.status, refusedHere ? 1 : 0, `${name}, the check with Overspend:: ${marked.out}`);
  }
});

test("[check.review-round.condition-gate] after C a finding not fixable is the open gate: it holds over the task, a reviewer's approval of a new version too, until the owner's approval; an open gate comes first; spend stops no end by C (D-209)", () => {
  // (e) A finding not fixable in the narrow round after C is the question to the owner.
  const failed = [resultV(1, { condition: true, found: 1 }), resultV(1, { narrow: true, found: 1, fix: "not fixable", prefix: "nf" })];
  // Where the outcomes of the narrow round are due, the gate names with it the outcome of every finding left
  // of that round (D-215).
  const GATE = /^NEXT t: a question to the owner: a finding cannot be fixed without changing what the owner decided; his answer to the gate of the round, recorded with approve\.mjs --kind gate --round, closes that gate alone, and the version keeps its approval or its lack of one \(r2\.md\)(; r2\.md is a narrow round of the review of the result and does not end the step \(1 full, 1 narrow\): no round and no fixes follow \(D-210\); the outcome of each finding left of r2\.md: nf 0: not fixable, the open gate; .*)?$/;
  const gate = readers({ rounds: failed });
  for (const l of gate.next) assert.match(l, GATE, gate.out);
  for (const l of gate.next) assert.match(l, /the outcome of each finding left of r2\.md: nf 0: not fixable, the open gate/, gate.out);
  assert.equal(gate.done, 1, gate.doneOut);
  assert.match(gate.doneOut, /a finding cannot be fixed/);
  const W_TEXT = "version W\nDone-when: true\n";
  const W = sha256(W_TEXT);
  // A clean round of the statement approves W, a record of done of W and a clean acceptance of it.
  const approvedW = { step: "statement-review", number: 2, time: T(20), hash: W };
  const reviewer = readers({ rounds: [...failed, approvedW, { ...resultV(3), time: T(22), hash: W }], done: [{ time: T(21), hash: W, command: "true" }] });
  for (const l of reviewer.next) assert.match(l, GATE, reviewer.out);
  assert.equal(reviewer.done, 1, reviewer.doneOut);
  // The owner's approval of V closes it: work goes on.
  const owner = readers({ rounds: failed, approvals: [{ hash: V, time: T(20) }] });
  for (const l of owner.next) assert.doesNotMatch(l, /a question to the owner/, owner.out);
  assert.equal(owner.done, 0, `${owner.out}\n${owner.doneOut}`);
  // A finding not fixable before C: its gate is named first.
  const first = readers({ rounds: [resultV(1, { found: 1, fix: "not fixable", prefix: "nf" }), resultV(2, { condition: true, found: 1 }), resultV(3, { found: 1, prefix: "other" })] });
  for (const l of first.next) assert.match(l, /^NEXT t: a question to the owner: a finding cannot be fixed/, first.out);
  // Both ends by C with spend recorded are ends: the merge, with no overspend and no question (D-209).
  for (const [name, rounds] of [
    ["C", [resultV(1, { condition: true, tokens: [500, 0, 10] })]],
    ["after C", [resultV(1, { condition: true, found: 1, tokens: [500, 0, 10] }), resultV(1, { narrow: true })]],
  ]) {
    const r = readers({ rounds }, { newInput: 100, output: 100 });
    for (const l of r.next) assert.match(l, CLEAN_MERGE, `${name}: ${r.out}`);
    assert.doesNotMatch(r.out, /overspend/i, name);
  }
  // A range of fixes recorded before D-210, closed by the record of done after the narrow round: the merge.
  const closed = readers({ rounds: [resultV(1, { condition: true, found: 1, tokens: [500, 0, 10] }), resultV(1, { narrow: true, found: 1, prefix: "other" })], done: [{ time: T(17), hash: V, command: "true", commit: CC }] }, null, { skipDone: true });
  assert.equal(closed.next.length, 2, closed.out);
  for (const l of closed.next) assert.match(l, MERGE, closed.out);
  // The round after C that does not end the step gives the outcomes at any spend, and done.mjs refuses.
  for (const tokens of [[500, 0, 10], [50, 0, 10]]) {
    const r = readers({ rounds: [resultV(1, { condition: true, found: 1, tokens }), resultV(1, { narrow: true, found: 1, prefix: "other" })] });
    for (const l of r.next) assert.match(l, OUTCOMES, r.out);
    assert.equal(r.done, 1, r.doneOut);
  }
});

// Every reader of the range of fixes gives it the same end before done (item 0 of the statement of task
// enforcement-after-condition): --task and --rounds, through taskState, the working copy's HEAD, as the
// verdicts do; once a record of done ends the range, its commit, whatever HEAD is.
test("[check.review-round.fixes-after-narrow] --task and --rounds end the range of fixes at the HEAD they are given before done, and at the record of done after it", () => {
  const C1 = resultV(1, { condition: true, found: 1 });
  const narrow = resultV(1, { narrow: true, found: 1, prefix: "other" });
  const of = (h, head, needFile) => {
    const sc = scenario({ rounds: [approvedV, ...h.rounds], done: [doneV, ...(h.done ?? [])] });
    rmSync(sc.dir, { recursive: true, force: true });
    const statement = needFile ? { hash: V, doneWhen: ["true"], wrong: [] } : null;
    // The one function every reader asks for the range (fixesRange); since D-210 the next action after the
    // narrow round with a finding is the outcomes, which carry no range, so the range is asked of it.
    return fixesRange({ rounds: sc.rounds, done: sc.records.done, approvals: sc.records.approvals, task: "t", statement: needFile ? statement : null, head });
  };
  for (const needFile of [true, false]) {
    const reader = needFile ? "--task" : "--rounds";
    const open = of({ rounds: [C1, narrow] }, CB, needFile);
    assert.equal(open?.from, CA.slice(0, 7), reader);
    assert.equal(open.done, null, reader);
    assert.equal(open.end, CB, `${reader}: the end before done is the HEAD given`);
    const ended = of({ rounds: [C1, narrow], done: [{ time: T(17), hash: V, command: "true", commit: CC }] }, CB, needFile);
    assert.equal(ended.end, ended.done.commit, `${reader}: the record of done ends the range`);
  }
});

// The path after the narrow round (rule.fixes-held-by-tests, D-182), items (a), (b), (v), (g) and (d) of item 3 of the
// statement of task enforcement-after-condition, its letters transliterated; (e) and (zh) are in condition-gate: what --task, --rounds, the check and done.mjs give.
// Since D-210 a narrow round after C with a finding left gives the outcomes, no fixes and no round; the owner's
// answer to its gate gives one round (rules-spend.test.mjs, check.review-round.ceiling-brief).
test("[check.review-round.fixes-after-narrow] after C and the narrow round with a finding, in either verdict, the outcomes, neither fixes nor a round, and done.mjs refuses; a clean one is the merge; with no verdict of acceptance that verdict first; a range of fixes recorded before D-210 ends in the merge", () => {
  const C1 = resultV(1, { condition: true, found: 1 });
  const ACCEPTANCE_FINDING = ["- item 3 not done · important · change · fixable · t.test.mjs"];
  for (const [name, h, next, doneMjs] of [
    // (a) Findings of the usual path in the narrow round, its acceptance holding: the outcomes (D-210).
    ["(a) findings of the usual path", { rounds: [C1, resultV(1, { narrow: true, found: 2, prefix: "other" })] }, OUTCOMES, 1],
    // (b) Only a finding of acceptance: the same.
    ["(b) only a finding of acceptance", { rounds: [C1, resultV(1, { narrow: true, acceptance: ACCEPTANCE_FINDING })] }, OUTCOMES, 1],
    // (v) A clean narrow round with a clean acceptance: done, and the next action is the merge at once, no
    // fixes, no issue of verdicts and no record of done before it.
    ["(v) a clean narrow round", { rounds: [C1, resultV(1, { narrow: true })] }, CLEAN_MERGE, 0],
    // (g) No verdict of acceptance: that verdict, never the merge.
    ["(g) no verdict of acceptance", { rounds: [C1, resultV(1, { narrow: true, found: 1, prefix: "other", acceptance: undefined })] }, AGAIN(NO_ACCEPTANCE), 0],
    // (d) A record of done on a later commit after the narrow round, recorded before D-210: done, the merge.
    ["(d) done after the narrow round", { rounds: [C1, resultV(1, { narrow: true, found: 1, prefix: "other" })], done: [{ time: T(17), hash: V, command: "true", commit: CC }] }, MERGE, 0],
  ]) {
    const r = readers(h);
    assert.equal(r.next.length, 2, `${name}: ${r.out}`);
    assert.equal(r.next[0], r.next[1], `${name}: --task and --rounds disagree`);
    assert.match(r.next[0], next, `${name}: ${r.out}`);
    assert.doesNotMatch(r.next[0], /(narrow|full) round \d|fix its findings/, name);
    if (next !== OUTCOMES) assert.doesNotMatch(r.next[0], /a question to the owner/, name);
    if (name.startsWith("(g)")) assert.doesNotMatch(r.next[0], /done:|merge/, name);
    if (name.startsWith("(v)")) assert.doesNotMatch(r.next[0], /fix|issue of verdicts|record done/, name);
    // The check passes: no verdict of acceptance is refused on the path.
    assert.equal(r.status, 0, `${name}, the check: ${r.out}`);
    assert.equal(r.done, doneMjs, `${name}, done.mjs: ${r.doneOut}`);
    if (doneMjs === 0) assert.match(r.doneOut, /^DONE t: 1 commands passed on [0-9a-f]{7}/, name);
    else assert.match(r.doneOut, /no round and no fixes follow \(D-210\)/, name);
  }
});

// ── The rule of one review of a statement (D-219) ──────────────────────────────────────────────────────

test("[check.task-statement.approved] the one review of a task's statement, clean or with suggestions alone, lets work start with no record of corrections, and an edit after it calls for the one review of the new version; the records of this repository read as before", () => {
  for (const [name, kinds] of [
    ["clean", []],
    ["suggestions alone", [["suggestion", "a wording"], ["suggestion", "an order"]]],
  ]) {
    const sc = scenario({ rounds: [oneReview({ time: T(9), hash: A, kinds })] });
    const out = state(sc, { statement: fileOf(A) });
    assert.match(out, /statement: approved, version [0-9a-f]{12}\n/, name);
    assert.match(out, /NEXT t: the executor works under version [0-9a-f]{12}, then records done/, name);
    const edited = state(sc, { statement: fileOf(B) });
    assert.match(edited, /NEXT t: the statement changed after its approval: next is a new review of the new version, full round 2/, name);
    assert.doesNotMatch(edited, /question/, name);
    rmSync(sc.dir, { recursive: true, force: true });
  }
  // The records of this repository: the clean narrow round 15 of enforcement-merge-gate, written before
  // D-219 after the owner's approval of another version, approves the version its record of done names.
  const cfg = loadConfig(fileURLToPath(new URL("../../../ont.config.json", import.meta.url)));
  const inputs = readTaskInputs(cfg);
  assert.deepEqual(inputs.malformed, []);
  const done = inputs.records.done.find((d) => d.file === "20261123T165847Z-enforcement-merge-gate-done.md");
  assert.ok(done && done.statementHash.startsWith("02c025cd3310"));
  assert.equal(approvedHash(inputs.rounds, "enforcement-merge-gate", done.time, inputs.records.approvals), done.statementHash);
  assert.equal(taskNext({ rounds: inputs.rounds, done: inputs.records.done, approvals: inputs.records.approvals, task: "enforcement-merge-gate", malformed: inputs.malformed, tickets: inputs.records.tickets, acceptTasks: inputs.records.acceptTasks }).branch, "done");
});

test("[check.task-statement.question-alone] a question of the one review of a task's statement is the one next action beside its fix; after the owner's answer to the gate of that round the next is its record of corrections", () => {
  const rounds = [oneReview({ time: T(9), hash: A0, kinds: [["question", "a scope"], ["fix", "a gap"]] })];
  const open = scenario({ rounds });
  const n = taskNext({ rounds: open.rounds, done: [], approvals: open.records.approvals, task: "t", statement: fileOf(A), needFile: true });
  assert.equal(n.kind, "question", n.say);
  assert.match(n.say, /a question to the owner/);
  assert.equal(n.approved, false);
  const answered = scenario({ rounds, approvals: [{ kind: "gate", round: "r0.md", hash: A0, time: T(10) }] });
  const a = taskNext({ rounds: answered.rounds, done: [], approvals: answered.records.approvals, task: "t", statement: fileOf(A), needFile: true });
  assert.equal(a.branch, "under review", a.say);
  assert.match(a.say, /make the fixes of r0\.md \(a gap\) in the file, then record the corrected version with round\.mjs corrected/);
  assert.equal(a.approved, false);
  [open, answered].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
});

test("[check.owner-approval.gate-answer-not-approval] the owner's approval of a version after the one review of a task's statement with findings approves it, and a later round of the statement with findings withdraws it", () => {
  const rounds = [oneReview({ time: T(9), hash: A0, kinds: [["fix", "a gap"]] })];
  const ok = scenario({ rounds, approvals: [{ hash: A, time: T(10) }] });
  assert.match(state(ok, { statement: fileOf(A) }), /statement: approved by the owner \(a0\.md\), version [0-9a-f]{12}\n[\s\S]*NEXT t: the executor works under version/);
  const withdrawn = scenario({ rounds: [...rounds, oneReview({ number: 2, time: T(11), hash: B, kinds: [["fix", "a slip"]] })], approvals: [{ hash: A, time: T(10) }] });
  const out = state(withdrawn, { statement: fileOf(B) });
  assert.match(out, /statement: the last round of its review, r1\.md, found findings of the change/);
  assert.match(out, /NEXT t: make the fixes of r1\.md \(a slip\)/);
  [ok, withdrawn].forEach((x) => rmSync(x.dir, { recursive: true, force: true }));
});

test("[check.task-statement.gate-across-versions] the question of the one review of a task's statement stands after the clean one review of its next version, and no work is allowed", () => {
  const sc = scenario({ rounds: [oneReview({ time: T(9), hash: A0, kinds: [["question", "a scope"]] }), oneReview({ number: 2, time: T(10), hash: A })] });
  const n = taskNext({ rounds: sc.rounds, done: [], approvals: [], task: "t", statement: fileOf(A), needFile: true });
  assert.equal(n.kind, "question", n.say);
  assert.match(n.say, /a question to the owner[^\n]*\(r0\.md\)/);
  assert.notEqual(n.kind, "work");
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.task-statement.done-of-version] after version A is accepted, B's one review with a fix and its record of corrections give work under B, in --task and --rounds alike, never done", () => {
  const rounds = [approvedA, finalRound(), oneReview({ number: 2, time: T(13), hash: B0, kinds: [["fix", "a gap"]] })];
  const sc = scenario({ rounds, done: [{ time: T(11) }], corrected: [{ round: "r2.md", read: B0, hash: B, time: T(14), fixed: ["a gap"] }] });
  writeFileSync(join(sc.dir, "b.md"), B_TEXT);
  const r = checkWith(sc, {}, ["--task", "t", "--statement", join(sc.dir, "b.md"), "--rounds"]);
  const next = r.stdout.split("\n").filter((l) => l.startsWith("NEXT t:"));
  assert.equal(next.length, 2, r.stdout);
  for (const l of next) assert.match(l, /^NEXT t: the executor works under version [0-9a-f]{12}, then records done with done\.mjs$/);
  assert.doesNotMatch(r.stdout, /NEXT t: done|the task is done/);
  rmSync(sc.dir, { recursive: true, force: true });
});

test("[check.statement-correction.refused] a record of corrections that names no round of the review of its task's statement, or a version read other than that round's, cannot be read and blocks every task", () => {
  for (const [name, c, why] of [
    ["no such round", { round: "r9.md", read: A0, time: T(10) }, /c0\.md: r9\.md is not a round of the review of the statement of t/],
    ["another version read", { round: "r0.md", read: B0, time: T(10) }, /c0\.md: the version read, [0-9a-f]{12}, is not [0-9a-f]{12}, the version r0\.md read/],
  ]) {
    const sc = scenario({ rounds: [oneReview({ time: T(9), hash: A0, kinds: [["fix", "a gap"]] })], corrected: [{ ...c, fixed: ["a gap"] }] });
    const r = checkWith(sc, {}, ["--rounds"]);
    assert.match(`${r.stdout}${r.stderr}`, why, `${name}: ${r.stdout}`);
    assert.match(r.stdout, /^NEXT t: /m, name);
    assert.doesNotMatch(r.stdout, /^NEXT t: (the executor works|make the fixes)/m, name);
    rmSync(sc.dir, { recursive: true, force: true });
  }
});
