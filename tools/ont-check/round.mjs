#!/usr/bin/env node
// The writer of the records of rounds (D-183), in two steps, and of the tests of their fixes.
//   node tools/ont-check/round.mjs brief <task> --step statement|result --statement FILE [--cause FILE] [--config ont.config.json]
//   node tools/ont-check/round.mjs record <task> --from REPLY --triage FILE [--step statement|result] [--statement FILE] [--config ont.config.json]
//   node tools/ont-check/round.mjs fixes <task> --round FILE --from FILE [--config ont.config.json]
// brief refuses unless the task's next action, as --task gives it, is a round of that step: for the
// statement, while the file is the version the last round with findings read, it is not corrected yet, and
// while the next is the record of corrections, whatever version the file is (derived.statement-next); for
// the result, it needs a record of done newer than the step's last round on a commit whose tree differs,
// the records of that step's own rounds aside, from the commit of the record of done that round checked,
// except for a round that gives the verdict of acceptance alone, on the same result, when the last round
// has none or one the tool refuses. When the next action names stagnation, it needs --cause FILE, the
// analysis of the cause (D-182), whose SHA-256 the brief carries on Cause: and whose text it prints after the
// lines; --cause is refused elsewhere (D-183). It writes the brief into ont-briefs/ of the Git directory and
// prints its lines, which the executor puts at the top of the reviewer's brief. It refuses a statement with no
// command of done, and asked again on the same version it prints the kept brief and writes nothing (D-313).
// record takes the brief, used once, and the reviewer's reply, whose first lines are the brief's word for
// word, Cause: among them, which it copies into the record, then By:, for a round of the result Condition: and Acceptance: clean, or refused with its findings
// under it, and the table of the findings on merging, as skills/change-review asks for them (D-172); the
// unit of spend of the round's record and its snapshot is that of the brief's version, which its line Goal:,
// written by brief from the statement, carries (D-172, D-174); no limit is written (D-209);
// it refuses a reply that differs from the brief, or no brief, and a
// finding without the executor's triage, "class · usual path: <step>", "class · not fixable", "class ·
// limitation" or "class · later: issues/NNNN.md", a filed finding whose file does not hold its class, and a
// finding of acceptance filed. Where spend is counted from the logs, it finds the reviewer's session by the
// brief, refusing when none holds it, when none that holds it is of a provider the reply's By: names and none
// of the executor's, or when the reviewer's is broken (D-314), and writes a snapshot of spend with the round, which names it.
// fixes writes a record of the tests that hold the fixes of a round's findings, by class.
//   node tools/ont-check/round.mjs corrected <task> --round FILE --statement FILE [--fixed FILE] [--config ont.config.json]
// corrected writes the record of corrections (D-219): after the one review of a task's statement, or the
// narrow round of a goal's, that approves nothing, the version the file is, with the classes of the fixes
// made, one a line in --fixed; it approves that version. Record writes Approval-rule: on every round of a
// statement, one-review on a task's and full-and-narrow on a goal's, by the configuration's goals when it
// writes it; its findings carry the reviewer's kind: a fix, a suggestion or a question.
// ont: derived.agent-provider, action.record-correction, derived.statement-next, field.review-round.approval-rule, field.review-round.gate-paths, field.task-statement.gate-paths, field.review-round.brief-time, field.review-round.done, field.review-round.spend-record, action.brief-round, action.record-round, action.record-fixes, ent.round-brief, ent.fixes-record, field.review-round.cause, rule.records-by-tool, rule.executor-triage, rule.findings-filed
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { briefText, keptBrief, readBrief, removeBrief, writeBrief } from "./briefs.mjs";
import { gitEnv, loadConfig } from "./lib.mjs";
import { CLASS_SEP, NEVER_CARRIED, latestRecordTime, outsideRecord, parseRuns } from "./manual-runs.mjs";
import { APPROVAL_RULES, CAUSE, GOAL_REVIEW, LATER_DIR, LIMITATIONS_FILE, ONE_REVIEW, TASK_NAME, evidenceNamed, filesAtCommit, isClean } from "./review-rounds.mjs";
import { timeAfter, writeSealed } from "./seal.mjs";
import { roundSpend, snapshotLines } from "./spend.mjs";
import { CAUSE_ROUND_CHECK, ROUND_CHECKS, answeredRounds, corrections, failedCause, fullBefore, goalKind, hasFindings, holdingFixes, oneReview, openWindow, ownerApprovals, questionsOf, readStatement, readTaskInputs, reportingFrom, reviewedCommit, roundApproves, sha256, spendOf, stepNext, taskNext } from "./tasks.mjs";

const STEP = { statement: "statement-review", result: "result-review" };
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const compact = (t) => t.replace(/[-:]/g, "");

// The round brief may give (D-183): the step's next action, by the branches of derived.task-next, read
// for that step; refused with why, or { narrow, number, done, cause } of the round it allows, cause true
// when the next action is the analysis of the cause after stagnation (D-182), which needs --cause.
export function briefAllowed({ cfg, task, step, statement, inputs, head, git }) {
  const { rounds, malformed, records } = inputs;
  // The next action by the one call --task makes, with the same inputs, so the round --task names is the
  // round brief writes; spend refuses no brief (rule.spend-reported, D-209), and the question of the
  // outcomes after the ceiling of rounds refuses it until the owner's answer gives one round (D-210).
  const args = { rounds, spend: records.spend, done: records.done, approvals: records.approvals, task, statement, malformed, needFile: true, gatesFrom: cfg.reviewRounds.gatesFrom, head, tickets: records.tickets, acceptTasks: records.acceptTasks, reporting: reportingFrom(records) };
  const next = taskNext(args);
  const refuse = (why, code = null) => ({ refused: why, code });
  if (["question", "correct", "done"].includes(next.kind)) return refuse(`the task's next action is not a round: ${next.say}`, next.code);
  const of = rounds.filter((r) => r.task === task && r.step === step).sort((a, b) => a.time.localeCompare(b.time));
  const nextOf = (narrow) => Math.max(0, ...of.filter((r) => r.narrow === narrow).map((r) => r.number)) + 1;
  if (step === "statement-review") {
    if (!["no review", "under review", "changed"].includes(next.branch)) return refuse(`the task's next action is not a round of the review of its statement: ${next.say}`);
    // After a round of the rule of one review that approves nothing, the round derived.statement-next names,
    // by the one function --task asks (D-219, D-220): after a goal's full round its narrow round, on the
    // version with the fixes, or on the same version after a clean full round or the owner's answer to its
    // gate; after a task's one review or a goal's narrow round the record of corrections, and no round,
    // whatever version the file is: a changed hash cannot tell the corrected version from one changed beyond
    // the fixes, so the corrections are recorded first and a change after them is a new version.
    const lastRound = of.at(-1);
    if (next.branch === "under review" && oneReview(lastRound)) {
      const after = stepNext({ rounds, done: records.done, approvals: records.approvals, task, step, statement, gatesFrom: cfg.reviewRounds.gatesFrom, head, tickets: records.tickets, acceptTasks: records.acceptTasks });
      if (after.next !== "narrow") return refuse(`no round of the statement after ${lastRound.file}: ${after.say}`);
      const same = lastRound.statementHash === statement.hash;
      if (same && !isClean(lastRound) && !answeredRounds(records.approvals, task).has(lastRound.file)) return refuse(`the statement is version ${statement.hash.slice(0, 12)}, the version the full round ${lastRound.file} found findings in: make its fixes first, then brief its narrow round (derived.statement-next)`);
      return { narrow: true, number: after.number, next };
    }
    // A statement not corrected since the last round with findings is not reviewed again.
    const found = of.filter((r) => !isClean(r)).at(-1);
    if (found && found.statementHash === statement.hash) return refuse(`the statement is version ${statement.hash.slice(0, 12)}, the version ${found.file} found findings in: correct it first`);
    if (next.branch !== "under review") return { narrow: false, number: nextOf(false), next };
    const r = stepNext({ rounds, done: records.done, approvals: records.approvals, task, step, statement, gatesFrom: cfg.reviewRounds.gatesFrom, head, tickets: records.tickets, acceptTasks: records.acceptTasks });
    if (!["full", "narrow", CAUSE].includes(r.next)) return refuse(`the next action of the review of the statement is not a round: ${r.say}`);
    return { narrow: r.next === CAUSE ? r.narrow : r.next === "narrow", number: r.number, cause: r.next === CAUSE, next };
  }
  if (next.branch !== "step" || next.kind !== "work") return refuse(`the task's next action is not a round of the review of its result: ${next.say}`);
  const view = next.view;
  const result = next.result;
  // The first round of the result of the version in force, once its record of done is there, of the kind
  // the ceiling counted over the rounds before it allows (D-210, D-213).
  if (view.window && !view.results.length) {
    const d = view.done.at(-1);
    const narrow = Boolean(result?.firstOfVersion) && result.next === "narrow";
    return d ? { narrow, number: result?.firstOfVersion ? result.number : nextOf(false), done: d, next } : refuse(`no record of done of version ${view.window.hash.slice(0, 12)} yet: ${next.say}`);
  }
  const last = view.results.at(-1) ?? of.at(-1);
  // A round for the verdict of acceptance alone, on the same result (D-183).
  if (["acceptance", "refused"].includes(result?.next)) {
    const d = view.done.find((x) => last && x.commit.startsWith(reviewedCommit(last) ?? "\0")) ?? view.done.at(-1);
    if (!d) return refuse(`no record of done to give the verdict of acceptance for: ${next.say}`);
    return { narrow: Boolean(last?.narrow), number: nextOf(Boolean(last?.narrow)), done: d, acceptanceOnly: true, next };
  }
  if (!["full", "narrow", CAUSE].includes(result?.next)) return refuse(`the next action of the review of the result is not a round: ${next.say}`);
  // A new result: a record of done after the last round, on a commit whose tree differs, the records of the
  // rounds of this step aside, from the commit of the record of done that round checked.
  const checked = view.done.find((x) => last && x.commit.startsWith(reviewedCommit(last) ?? "\0"));
  const roundsRel = relative(git.top, cfg.reviewRounds.dir).split("\\").join("/");
  const tasksRel = cfg.taskRecords ? relative(git.top, cfg.taskRecords.dir).split("\\").join("/") : null;
  // The records of the rounds of this step, their snapshots of spend and the task's records of done are no
  // new result: a commit that holds only them gives none (D-183).
  const own = new Set([
    ...of.flatMap((r) => [`${roundsRel}/${r.file}`, ...(r.spendRecord && tasksRel ? [`${tasksRel}/${r.spendRecord}`] : [])]),
    ...(tasksRel ? records.done.filter((d) => d.task === task).map((d) => `${tasksRel}/${d.file}`) : []),
  ]);
  const differs = (d) => {
    if (!checked) return true;
    const diff = git.run("diff", "--no-renames", "--name-only", checked.commit, d.commit);
    return diff.status !== 0 || diff.stdout.split("\n").filter(Boolean).some((p) => !own.has(p));
  };
  const fresh = view.done.filter((d) => last && d.time > last.time && differs(d)).at(-1);
  if (!fresh)
    return refuse(
      `no record of done newer than the last round ${last?.file ?? "(none)"} on a commit whose tree differs from ${checked ? `${checked.commit.slice(0, 12)}, the commit of ${checked.file} it checked,` : "the commit it checked"} outside the records of the rounds of this step: fix the findings, commit, record done with done.mjs, then brief the round`,
    );
  // After a stagnating C the one narrow round, after the branch stagnation a full one (derived.next-round).
  return { narrow: result.next === CAUSE ? result.narrow : result.next === "narrow", number: result.number, done: fresh, cause: result.next === CAUSE, next };
}

// The reviewer's reply (D-183, D-172), as skills/change-review asks for it: its first lines are the brief's
// word for word; then By:, and for a round of the result Condition: and Acceptance: clean or Acceptance:
// refused with its reason, the findings of acceptance under it as lines "- class · weight · origin"; the
// findings on merging as the rows of the table of findings, | class | weight | origin | path | fixability
// | evidence |, of which the writer reads the first three cells, the rest the reviewer's advice, the
// executor's triage deciding; a row of three cells is read the same. Acceptance: pass and fail, the names
// before, are read as clean and refused.
const ACCEPT = { clean: "pass", pass: "pass", refused: "fail", fail: "fail" };
const ORIGIN = { change: "change", "of this change": "change", before: "before", "there before": "before" };
// The reviewer's kind of a finding of a statement in the column Fixability, fix, suggestion or question,
// which the executor's triage carries (D-219); fixable and not fixable read the same.
const KIND = { fix: "fixable", fixable: "fixable", suggestion: "suggestion", question: "not fixable", "not fixable": "not fixable" };
const cellsOf = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
export function parseReply(text, brief, step, isFile = null) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const want = briefText(brief).split("\n");
  const wrong = [];
  for (let i = 0; i < want.length; i++) if (lines[i] !== want[i]) wrong.push(`line ${i + 1} of the reply is ${JSON.stringify(lines[i] ?? "(none)")}, and the brief's is ${JSON.stringify(want[i])}`);
  if (wrong.length) return { wrong: [`the reply does not begin with the brief's lines word for word: ${wrong.slice(0, 3).join("; ")}`] };
  const rest = lines.slice(want.length);
  const field = (k) => rest.map((l) => l.match(new RegExp(`^${k}:[ \\t]*(.*?)\\s*$`))).filter(Boolean).map((m) => m[1]);
  const by = field("By")[0];
  if (!by) wrong.push("the reply has no line By: naming the reviewer");
  let condition = null;
  let acceptance = null;
  const acceptFindings = [];
  const acceptEvidence = [];
  if (step === "result-review") {
    condition = field("Condition")[0] ?? null;
    if (!["holds", "not yet"].includes(condition)) wrong.push(`Condition: ${condition ?? "(none)"} is not holds or not yet`);
    const at = rest.findIndex((l) => /^Acceptance:/.test(l));
    const given = at < 0 ? null : rest[at].replace(/^Acceptance:\s*/, "").trim();
    // The word, with the reason a refusal may give after it: "refused. why", "refused: why".
    const word = given?.match(/^([a-z]+)\b[.:,;]?/)?.[1] ?? given;
    acceptance = ACCEPT[word] ?? null;
    if (!acceptance) wrong.push(`Acceptance: ${given ?? "(none)"} is not clean or refused`);
    else if (acceptance === "pass" && !/^[a-z]+\.?$/.test(given)) wrong.push(`Acceptance: ${given} gives more than clean`);
    for (let i = at + 1; at >= 0 && i < rest.length && /^- /.test(rest[i]); i++) {
      const [cls, weight, of, ...ev] = rest[i].replace(/^-\s*/, "").split("·").map((x) => x.trim());
      acceptFindings.push({ cls: cls?.replace(/^`|`$/g, ""), weight, of: ORIGIN[of ?? "change"] ?? of, evidence: ev.join(" · ") });
    }
    // The evidence of acceptance (docs/parts/agent-workflow.md:109, D-291): a verdict clean, or a confirmed
    // condition, names the commit the reviewer checked and what he ran, the executor's run on that commit or a
    // place read; a finding of a refused acceptance names its evidence or a label after its origin.
    // ont: field.review-round.acceptance-evidence
    if (acceptance === "pass" || condition === "holds") {
      const ev = evidenceOfAcceptance(rest, String(brief.Commits ?? "").split(/\s+/)[0]);
      if (ev.wrong) wrong.push(`ACCEPTANCE_EVIDENCE · ${ev.wrong}`);
      else acceptEvidence.push(...ev.lines);
    }
    for (const f of acceptFindings) if (acceptance === "fail" && !evidenceNamed(f.evidence, isFile)) wrong.push(`ACCEPTANCE_EVIDENCE · the finding of acceptance ${f.cls} names no evidence or label after its origin: "- <class> · <weight> · <origin> · <path:line, check, command with its result, or measured, inferred or guessed: …>"`);
    if (acceptance === "fail" && !acceptFindings.length) wrong.push("Acceptance: refused with no finding under it: give a line \"- <class> · important or nit · change or before\" under it for each item not met");
    if (acceptance === "pass" && acceptFindings.length) wrong.push("Acceptance: clean with findings under it");
  } else if (field("Acceptance").length || field("Condition").length) wrong.push("a reply to a round of the statement gives no Acceptance: and no Condition:");
  // The rows of the table of findings: a weight in the second cell and an origin in the third; the header,
  // its rule and the rows of the table of verdicts have neither.
  const findings = rest
    .filter((l) => /^\s*\|/.test(l))
    .map(cellsOf)
    .filter((c) => c.length >= 3 && ["important", "nit"].includes(c[1].toLowerCase()) && ORIGIN[c[2].toLowerCase()])
    .map((c) => ({ cls: c[0].replace(/^`|`$/g, ""), weight: c[1].toLowerCase(), of: ORIGIN[c[2].toLowerCase()], kind: KIND[(c[4] ?? "").toLowerCase()] ?? null }));
  for (const f of [...findings, ...acceptFindings]) {
    if (!f.cls) wrong.push("a finding with no class");
    if (!["important", "nit"].includes(f.weight)) wrong.push(`the finding ${f.cls}: weight ${f.weight ?? "(none)"} is not important or nit`);
    if (!["change", "before"].includes(f.of)) wrong.push(`the finding ${f.cls}: ${f.of} is not change or before`);
    if (/·/.test(f.cls ?? "")) wrong.push(`the finding ${f.cls}: a class holds no ·`);
  }
  return { wrong, by, condition, acceptance, findings, acceptFindings, acceptEvidence };
}

// The block Evidence: of a reply (D-291): "- commit <hex>", the commit of the brief, and at least one of
// "- ran <command> · <result>", the reviewer's own; "- run <the executor's run> · <result> on <hex>", on the
// same commit; "- read <path>:<line>". Gives its lines, or why it does not hold.
export function evidenceOfAcceptance(rest, commit) {
  const at = rest.findIndex((l) => /^Evidence:\s*$/.test(l));
  const lines = [];
  for (let i = at + 1; at >= 0 && i < rest.length && /^- /.test(rest[i]); i++) lines.push(rest[i].replace(/^-\s*/, "").trim());
  const same = (hex) => Boolean(hex) && Boolean(commit) && commit.startsWith(hex);
  const say = `give a block Evidence: under the verdict with "- commit <the commit of the brief>" and one of "- ran <command> · <result>", "- run <the executor's run> · <result> on <the same commit>" or "- read <path>:<line>"`;
  if (!lines.length) return { wrong: `the acceptance names no evidence: ${say}` };
  if (!lines.some((l) => same(l.match(/^commit ([0-9a-f]{7,40})$/)?.[1]))) return { wrong: `the evidence names no commit of the brief, ${commit.slice(0, 12)}: ${say}` };
  const shown = lines.some((l) => /^ran \S.* · \S+$/.test(l) || same(l.match(/^run \S.* · \S+ on ([0-9a-f]{7,40})$/)?.[1]) || /^read \S+:\d+$/.test(l));
  return shown ? { lines } : { wrong: `the evidence names no command the reviewer ran, no run of the executor on the same commit and no place read: ${say}` };
}

const KIND_SAY = { fixable: "fix", "not fixable": "question", suggestion: "suggestion" };
// The executor's triage (rule.executor-triage, D-183): one line for each finding, "class · usual path:
// <step>", "class · not fixable", "class · limitation", "class · later: issues/NNNN.md" or, on a round of the
// statement, "class · suggestion" (D-219). A class is matched
// to the reply's whatever its case, as a reviewer begins a row of a table with a capital, and recorded as
// the triage spells it (D-172).
export function parseTriage(text) {
  const out = new Map();
  const wrong = [];
  text.split("\n").forEach((l, i) => {
    if (!l.trim()) return;
    const at = l.lastIndexOf(" · ");
    const [cls, what] = at < 0 ? [l.trim(), ""] : [l.slice(0, at).replace(/^-\s*/, "").trim(), l.slice(at + 3).trim()];
    let t = null;
    if (/^usual path:\s*\S/.test(what)) t = { fix: "fixable", step: what.replace(/^usual path:\s*/, "") };
    else if (what === "not fixable") t = { fix: "not fixable" };
    else if (what === "suggestion") t = { fix: "suggestion" };
    else if (what === "limitation") t = { fix: "limitation", file: LIMITATIONS_FILE };
    else if (/^later:\s*\S/.test(what)) t = { fix: "later", file: what.replace(/^later:\s*/, "") };
    if (!t) wrong.push(`line ${i + 1} of the triage, ${JSON.stringify(l)}, is not "class · usual path: <step>", "class · not fixable", "class · limitation", "class · later: ${LATER_DIR}NNNN.md" or "class · suggestion"`);
    else if (out.has(cls.toLowerCase())) wrong.push(`the triage gives the class ${cls} twice`);
    else out.set(cls.toLowerCase(), { ...t, cls });
  });
  return { triage: out, wrong };
}

// The record of corrections (action.record-correction, D-219), after the last round of the review of a
// statement of the rule of one review that approves nothing: the version the file is, which it approves.
// ont: action.record-correction, ent.statement-correction, field.statement-correction.round, field.statement-correction.read, field.statement-correction.fixed, field.statement-correction.gate-paths, edge.statement-correction.statement
function recordCorrected({ cfg, task, value, inputs, refuse }) {
  const { rounds, records } = inputs;
  const name = value("--round")?.split(/[\\/]/).at(-1);
  const r = rounds.find((x) => x.file === name);
  if (!r || r.task !== task || r.step !== "statement-review") return refuse(`--round ${value("--round") ?? "(none)"} is not a round of the review of the statement of ${task}`);
  if (!oneReview(r)) return refuse(`${r.file} was written before D-219, with no line Approval-rule: ${APPROVAL_RULES.join(" or ")}: it is followed as before, by derived.next-round`);
  const of = rounds.filter((x) => x.task === task && x.step === "statement-review").sort((a, b) => a.time.localeCompare(b.time));
  if (of.at(-1) !== r) return refuse(`${r.file} is not the last round of the review of the statement of ${task}: ${of.at(-1).file} is`);
  if (r.goalStatement && (!r.narrow || !fullBefore(rounds, r))) return refuse(`${r.file} is not a narrow round after a full one: after the full round of a goal's statement its narrow round follows (derived.statement-next)`);
  if (roundApproves(rounds, r)) return refuse(`${r.file} approves its version itself: it has no finding of the change but suggestions${r.goalStatement ? ", and no fix of the full round left" : ""}`);
  const file = value("--statement");
  if (!file || !existsSync(file)) return refuse("give the corrected statement with --statement FILE");
  const statement = readStatement(file);
  const fixedFile = value("--fixed");
  if (fixedFile && !existsSync(fixedFile)) return refuse(`--fixed ${fixedFile} is not a file`);
  const fixed = fixedFile ? [...new Set(readFileSync(fixedFile, "utf8").split("\n").map((l) => l.replace(/^-\s*/, "").trim()).filter(Boolean))] : [];
  const holding = holdingFixes(rounds, r);
  const wrong = [
    ...holding.filter((c) => !fixed.includes(c)).map((c) => `the fix ${c} of ${r.file} is not named on --fixed`),
    ...fixed.filter((c) => !holding.includes(c)).map((c) => `${c} on --fixed is not a fix of ${r.file} that holds its approval`),
  ];
  if (wrong.length) return refuse(wrong.join("; "));
  if (holding.length && statement.hash === r.statementHash) return refuse(`the statement ${file} is version ${statement.hash.slice(0, 12)}, the version the round read, and ${r.file} has fixes to make`);
  // A question that holds the round's approval is answered by the owner's answer to the gate of that round
  // alone (action.record-correction, D-219, D-220).
  const questions = questionsOf(rounds, r);
  if (questions.length && !answeredRounds(records.approvals, task).has(r.file)) return refuse(`the question ${questions.map((x) => x.cls).join(", ")} of ${r.file} has no answer of the owner to the gate of that round`);
  // The owner's approval of a version after the round approves that version itself and ends what followed
  // the round: no record of its corrections follows it, of the version he approved or of another (D-220).
  const approvedAfter = ownerApprovals(records.approvals, task).filter((a) => a.time >= r.time).at(-1);
  if (approvedAfter) return refuse(`the owner's approval ${approvedAfter.file} of version ${approvedAfter.statementHash.slice(0, 12)}, after ${r.file}, approves that version itself: no record of the corrections of the round follows it, and a change of the version he approved is a new version, whose one review follows`);
  const allowed = r.gatePaths ?? [];
  const wider = statement.gatePaths.filter((g) => !allowed.includes(g));
  if (wider.length) return refuse(`the gate paths of version ${statement.hash.slice(0, 12)}, ${wider.join(", ")}, go beyond those of ${r.file}, ${allowed.join(", ") || "none"}: widening them is no fix`);
  const already = corrections(records.approvals, task).find((a) => a.round === r.file);
  if (already) return refuse(`the corrections of ${r.file} are recorded already in ${already.file}`);
  const time = timeAfter(latestRecordTime(cfg), r.time, ...records.approvals.filter((a) => a.task === task).map((a) => a.time));
  const body = [
    "Record: corrected",
    `Task: ${task}`,
    `Round: ${r.file}`,
    `Read-hash: ${r.statementHash}`,
    `Statement-hash: ${statement.hash}`,
    ...(statement.gatePaths.length ? [`Gate-paths: ${statement.gatePaths.join(", ")}`] : []),
    ...(fixed.length ? ["Fixed:", ...fixed.map((c) => `- ${c}`)] : []),
    `Time: ${time}`,
    "",
  ].join("\n");
  const outside = cfg.records.latinOnly ? outsideRecord(body, 1, { latinOnly: true }) : [];
  if (outside.length) return refuse(`the record would hold what a record here may not: ${outside.join("; ")}`);
  const out = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${task}-corrected${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED the corrections of ${r.file}, approving version ${statement.hash.slice(0, 12)}, in ${relative(process.cwd(), join(cfg.taskRecords.dir, out))}`);
  return 0;
}

function main(argv) {
  const [mode, task] = argv;
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  // A refusal of a gate gives its code first, "ERROR · <code> · …", the line the writer of gate proofs reads (D-202, D-291).
  const refuse = (why, code = null) => (console.log(`ERROR · ${code ? `${code} · ` : ""}${mode === "brief" ? "no brief written" : "no record written"}: ${why}`), 1);
  if (!["brief", "record", "fixes", "corrected"].includes(mode)) return console.log(`ERROR · the mode ${mode ?? "(none)"} is not brief, record, fixes or corrected`), 1;
  if (!task || !TASK_NAME.test(task)) return refuse(`give the task after the mode, lower-case letters, digits and hyphens: round.mjs ${mode} <task>`);
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (!cfg.reviewRounds || !cfg.taskRecords) return refuse("the configuration names no reviewRounds or no taskRecords");
  const run = (...a) => spawnSync("git", ["-C", cfg.base, ...a], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 26 });
  const top = run("rev-parse", "--show-toplevel").stdout?.trim();
  if (!top) return refuse("not in a Git repository");
  const git = { top, run };
  const inputs = readTaskInputs(cfg);
  const { rounds, records } = inputs;
  if (mode === "corrected") return recordCorrected({ cfg, task, value, inputs, refuse });
  if (mode === "fixes") {
    const round = rounds.find((r) => r.task === task && r.file === value("--round")?.split("/").at(-1));
    if (!round) return refuse(`--round ${value("--round") ?? "(none)"} is no record of a round of ${task}`);
    const from = value("--from");
    // --issue <commit>: the one issue of verdicts after the narrow round (rule.one-issue-after-narrow,
    // D-187), with --findings <reply>, the reviewer's answer whose table of findings the record copies, and
    // --filed FILE, a line "class · limitation|later · file" for each rare one filed; the tests of --from
    // may then decide the classes of the issue's findings and fails too.
    // ont: field.fixes-record.issue, rule.one-issue-after-narrow
    const issueArg = value("--issue");
    let issue = null;
    if (argv.includes("--issue")) {
      issue = issueArg && run("rev-parse", "--verify", "--quiet", `${issueArg}^{commit}`).stdout?.trim();
      if (!issue) return refuse(`--issue ${issueArg ?? "(none)"} is not a commit`);
    }
    if (!issue && (!from || !existsSync(from))) return refuse("give the tests with --from FILE: one line \"class · file · test name\" for each finding fixed");
    if (from && !existsSync(from)) return refuse(`--from ${from} is not a file`);
    const classes = new Set([...round.findings, ...(round.acceptance?.findings ?? [])].filter((x) => x.fixable).map((x) => x.cls));
    // The classes of the fails of the verdicts of the record of a round given for this round, after its brief
    // and before its record, are decided by the tests of its fixes too (rule.round-verdicts, D-187).
    if (round.briefTime && cfg.manualRuns && existsSync(cfg.manualRuns.dir))
      for (const r of parseRuns(cfg.manualRuns.dir, { has: () => true }).runs)
        if (r.verdict === "fail" && r.class && r.time >= round.briefTime && r.time <= round.time) r.class.split(CLASS_SEP).forEach((c) => classes.add(c.trim()));
    // The classes of the issue a record of fixes of the round named before may be decided by a later one.
    for (const f of records.fixes ?? []) if (f.task === task && f.round === round.file) (f.issueFindings ?? []).forEach((c) => classes.add(c));
    const wrong = [];
    const issueFindings = [];
    const filed = [];
    if (issue) {
      const findingsFile = value("--findings");
      if (findingsFile && !existsSync(findingsFile)) return refuse(`--findings ${findingsFile} is not a file`);
      // The rows of the issue's table of findings of this change, by their first three columns.
      for (const l of findingsFile ? readFileSync(findingsFile, "utf8").split("\n") : []) {
        const m = l.match(/^\|\s*([^|]*?)\s*\|\s*(important|nit)\s*\|\s*(change|before)\s*\|/);
        if (m && m[3] === "change" && m[1] && !issueFindings.includes(m[1])) issueFindings.push(m[1]);
      }
      // The classes of the fails the records of the issue give.
      if (cfg.manualRuns && existsSync(cfg.manualRuns.dir))
        for (const r of parseRuns(cfg.manualRuns.dir, { has: () => true }).runs)
          // A fail of the issue: on its commit and given on its own diff, from the narrow round's commit.
          if (r.verdict === "fail" && r.class && r.base && run("rev-parse", "--verify", "--quiet", `${r.base}^{commit}`).stdout?.trim() === run("rev-parse", "--verify", "--quiet", `${reviewedCommit(round)}^{commit}`).stdout?.trim() && run("rev-parse", "--verify", "--quiet", `${r.commit}^{commit}`).stdout?.trim() === issue) r.class.split(CLASS_SEP).forEach((c) => classes.add(c.trim()));
      issueFindings.forEach((c) => classes.add(c));
      const filedFile = value("--filed");
      if (filedFile && !existsSync(filedFile)) return refuse(`--filed ${filedFile} is not a file`);
      for (const l of filedFile ? readFileSync(filedFile, "utf8").split("\n").map((x) => x.replace(/^-\s*/, "").trim()).filter(Boolean) : []) {
        const [cls, fix, file] = l.split(" · ").map((x) => x.trim());
        if (!cls || !["limitation", "later"].includes(fix) || !file) wrong.push(`${JSON.stringify(l)} is not "class · limitation or later · file"`);
        // The destinations of a filing, as for a round (rule.findings-filed).
        else if (fix === "limitation" ? file !== LIMITATIONS_FILE : !file.startsWith(LATER_DIR)) wrong.push(`${cls} is filed as ${fix} in ${file}, which is not ${fix === "limitation" ? LIMITATIONS_FILE : `a file under ${LATER_DIR}`}`);
        else if (!existsSync(join(top, file)) || !readFileSync(join(top, file), "utf8").includes(cls)) wrong.push(`${file} is not a file of the repository that holds the class ${JSON.stringify(cls)}`);
        filed.push(`- ${cls} · ${fix} · ${file}`);
      }
    }
    const lines = from ? readFileSync(from, "utf8").split("\n").map((l) => l.replace(/^-\s*/, "").trim()).filter(Boolean) : [];
    const tests = lines.map((l) => {
      const [cls, file, name] = l.split(" · ").map((x) => x.trim());
      if (!cls || !file || !name) wrong.push(`${JSON.stringify(l)} is not "class · file · test name"`);
      else if (!classes.has(cls)) wrong.push(`${cls} is not the class of a fixable finding of ${round.file}, word for word`);
      else if (!existsSync(join(top, file)) || !readFileSync(join(top, file), "utf8").includes(name)) wrong.push(`${file} is not a file of the repository that holds the test ${JSON.stringify(name)}`);
      return `- ${cls} · ${file} · ${name}`;
    });
    if (!tests.length && !issue) wrong.push(`${from} gives no test`);
    const outside = cfg.records.latinOnly ? outsideRecord([...tests, ...issueFindings, ...filed].join("\n"), 1, { latinOnly: true }) : [];
    if (wrong.length || outside.length) return refuse([...wrong, ...outside].join("; "));
    const time = now();
    const body = ["Record: fixes", `Task: ${task}`, `Round: ${round.file}`, `Time: ${time}`, ...(issue ? [`Issue: ${issue}`] : []), ...(tests.length ? ["Tests:", ...tests] : []), ...(issueFindings.length ? ["Issue-findings:", ...issueFindings.map((c) => `- ${c}`)] : []), ...(filed.length ? ["Filed:", ...filed] : []), ""].join("\n");
    const file = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${task}-fixes${i > 1 ? `-${i}` : ""}.md`, body);
    console.log(`RECORDED the tests of the fixes of ${round.file} in ${relative(process.cwd(), join(cfg.taskRecords.dir, file))}`);
    return 0;
  }
  if (mode === "brief") {
    const step = STEP[value("--step")];
    if (!step) return refuse("give --step statement or --step result");
    const file = value("--statement");
    if (!file || !existsSync(file)) return refuse("give the statement with --statement FILE");
    const statement = readStatement(file);
    // A statement whose result nothing can check is not reviewed, a task's or a goal's (action.brief-round, D-313).
    if (!statement.doneWhen.length) return refuse(`the statement ${file} has no line Done-when: with a command of done: write one before its review (field.task-statement.done-when)`);
    // The spend first, from the logs where the configuration counts it so (D-169), by the version in force,
    // as --task counts it (D-175): spend that cannot be counted refuses; spend itself refuses nothing (D-209).
    const sp = spendOf({ cfg, task, statement, inputs });
    if (sp?.errors?.length) return refuse(sp.errors.join("; "));
    if (sp?.missing?.length) return refuse(`the spend cannot be counted: the environment does not give ${sp.missing.join("; ")}`);
    const head = run("rev-parse", "--verify", "HEAD").stdout.trim() || null;
    const ok = briefAllowed({ cfg, task, step, statement, inputs, head, git });
    if (ok.refused) return refuse(ok.refused, ok.code);
    // The analysis of the cause after stagnation (D-182, D-183): required when the next action names it,
    // refused where it does not, so that no round carries an analysis of a stagnation there was not.
    const causeFile = value("--cause");
    // The verdicts of the record of a round (rule.round-verdicts, D-187): where the configuration sets
    // mergeGate.verdicts, a round whose open window holds an earlier round with findings names the checks
    // of the record of a round on Round-checks:, and a failed verdict of the analysis of the cause in the
    // window that no later pass decided asks the corrected analysis of each next round, with --cause.
    // ont: rule.round-verdicts
    const win = cfg.mergeGate?.verdicts ? openWindow({ rounds, done: records.done, approvals: records.approvals, task, step }) : null;
    const runs = win && cfg.manualRuns && existsSync(cfg.manualRuns.dir) ? parseRuns(cfg.manualRuns.dir, { has: () => true }).runs : [];
    const causeFailed = win ? failedCause(runs, win.rounds) : null;
    if (causeFailed && !causeFile) return refuse(`the verdict of the analysis of the cause ${causeFailed.file} failed in this step and no later pass decided it: give the corrected analysis with --cause FILE (rule.round-verdicts)`);
    if (ok.cause && !causeFile) return refuse(`the next action is the analysis of the cause: ${ok.next.say}; write it and give it with --cause FILE`);
    if (!ok.cause && !causeFailed && causeFile) return refuse(`--cause is given, and the next action names no stagnation: ${ok.next.say}`);
    if (causeFile && !existsSync(causeFile)) return refuse(`--cause ${causeFile} is not a file`);
    const cause = causeFile ? readFileSync(causeFile) : null;
    // The analysis that failed is not given again: the next brief carries a corrected one (rule.round-verdicts).
    if (causeFailed && cause && causeFailed.analysis && sha256(cause) === causeFailed.analysis) return refuse(`--cause ${causeFile} is the analysis whose verdict ${causeFailed.file} failed: give the corrected analysis (rule.round-verdicts)`);
    if (cause && !cause.toString("utf8").trim()) return refuse(`--cause ${causeFile} is empty: write the analysis of the cause in it`);
    const brief = {
      Task: task,
      Step: step,
      Narrow: String(ok.narrow),
      Number: String(ok.number),
      "Statement-hash": statement.hash,
      Goal: statement.goal ?? undefined,
      // The gate paths of the statement, on a round of its review, which record carries into the round, so
      // that a clean round approves them with the version (field.review-round.gate-paths, D-260).
      "Gate-paths": step === "statement-review" && statement.gatePaths.length ? statement.gatePaths.join(", ") : undefined,
      Commits: step === "result-review" ? ok.done.commit : head,
      Done: step === "result-review" ? ok.done.file : undefined,
      Cause: cause ? sha256(cause) : undefined,
      "Round-checks": win ? [...(win.rounds.some(hasFindings) ? ROUND_CHECKS : []), ...(cause ? [CAUSE_ROUND_CHECK] : [])].join(", ") || undefined : undefined,
      // After every record kept, so that no verdict given before the brief reads as given for its round (D-194).
      "Brief-time": timeAfter(latestRecordTime(cfg)),
    };
    // Asked again on the same version, the brief is the one given before, byte for byte, so that a reply to it
    // is recorded (action.brief-round, D-313).
    const given = keptBrief(cfg.base, brief);
    const at = given ? given.file : writeBrief(cfg.base, brief);
    console.log(given ? given.text : briefText(brief));
    // The analysis goes into the reviewer's brief after the lines, which alone the reply repeats.
    if (cause) console.log(`\n## The analysis of the cause (Cause: ${brief.Cause})\n\n${cause.toString("utf8").trimEnd()}\n`);
    console.log(`BRIEF ${task}: ${ok.narrow ? "narrow" : "full"} round ${ok.number} of the ${step === "result-review" ? "result" : "statement"}${ok.acceptanceOnly ? ", for the verdict of acceptance alone on the same result" : ""}${cause ? ", after the analysis of the cause printed above, which goes into the reviewer's brief too" : ""}; the lines above go first in the reviewer's brief, and its reply begins with them word for word (${given ? `given before, at ${given.brief["Brief-time"]}, on the same version, and kept as it was` : "kept"} in ${at})`);
    return 0;
  }
  // record
  const stepGiven = value("--step");
  const kept = stepGiven ? [readBrief(cfg.base, task, STEP[stepGiven])].filter(Boolean) : Object.values(STEP).map((s) => readBrief(cfg.base, task, s)).filter(Boolean);
  if (!kept.length) return refuse(`no brief of a round of ${task} is kept in this working copy: run round.mjs brief first, and give the reviewer its lines`);
  if (kept.length > 1) return refuse("briefs of both steps are kept: give --step statement or --step result");
  const { brief, file: briefFile } = kept[0];
  const step = brief.Step;
  const from = value("--from");
  if (!from || !existsSync(from)) return refuse("give the reviewer's reply with --from FILE");
  // A path in the evidence of a finding of acceptance is a file of the repository at the first commit the brief names.
  const briefCommit = String(brief.Commits ?? "").split(/\s+/)[0];
  const isRepoFile = filesAtCommit({ run, top, base: cfg.base, commit: briefCommit && run("rev-parse", "--verify", "--quiet", `${briefCommit}^{commit}`).stdout?.trim() });
  const reply = parseReply(readFileSync(from, "utf8"), brief, step, isRepoFile);
  // The verdicts of the record of a round its brief names, given for it after its brief (rule.round-verdicts).
  const asked = String(brief["Round-checks"] ?? "").split(/[\s,]+/).filter(Boolean);
  if (asked.length) {
    const given = cfg.manualRuns && existsSync(cfg.manualRuns.dir) ? parseRuns(cfg.manualRuns.dir, { has: () => true }).runs : [];
    // A carry of a check never carried, which the writer refuses, is no verdict given for the round (D-192).
    const missing = asked.filter((id) => !given.some((r) => r.check === id && !(r.carried && NEVER_CARRIED.has(id)) && r.time >= brief["Brief-time"]));
    if (missing.length) return refuse(`the round needs the verdicts of the record of a round, given for it after its brief at ${brief["Brief-time"]}: ${missing.join(", ")}; the reviewer gives them in the table of verdicts, recorded with ont-check --review --record (rule.round-verdicts)`);
  }
  if (reply.wrong.length) {
    // The code of a gate a line of the reply breaks goes first, the rest of the line after it (D-291).
    const coded = reply.wrong.find((w) => /^[A-Z][A-Z0-9_]* · /.test(w));
    return refuse(reply.wrong.map((w) => (w === coded ? w.replace(/^[A-Z][A-Z0-9_]* · /, "") : w)).join("; "), coded?.split(" · ")[0] ?? null);
  }
  const triageFile = value("--triage");
  const all = [...reply.findings.map((f) => ({ ...f, at: "merge" })), ...reply.acceptFindings.map((f) => ({ ...f, at: "acceptance" }))];
  if (all.length && (!triageFile || !existsSync(triageFile))) return refuse("give the executor's triage of every finding with --triage FILE");
  const { triage, wrong: badTriage } = triageFile && existsSync(triageFile) ? parseTriage(readFileSync(triageFile, "utf8")) : { triage: new Map(), wrong: [] };
  const wrong = [...badTriage];
  const tri = (f) => triage.get(f.cls.toLowerCase());
  for (const f of all) {
    const t = tri(f);
    // The kind of a finding of a statement is the reviewer's, a fix, a suggestion or a question, and a
    // question, which the owner alone answers, is never put off to a limitation or a ticket (D-219, D-220).
    if (step === "statement-review" && !f.kind) wrong.push(`the finding ${f.cls} has no kind of the reviewer in the column Fixability: fix, suggestion or question (D-219)`);
    else if (step === "statement-review" && f.kind === "not fixable" && (t?.fix === "limitation" || t?.fix === "later")) wrong.push(`the finding ${f.cls} is a question by the reviewer's column Fixability, and the triage files it as ${t.fix}: only the owner answers a question (D-219)`);
    else if (!t) wrong.push(`the finding ${f.cls} has no triage: usual path with its step, not fixable, limitation or later with its ticket`);
    else if (t.fix === "suggestion" && step !== "statement-review") wrong.push(`the finding ${f.cls} is triaged as a suggestion, which only a finding of the review of a statement is (D-219)`);
    else if (step === "statement-review" && f.kind && ["fixable", "not fixable", "suggestion"].includes(t.fix) && f.kind !== t.fix) wrong.push(`the finding ${f.cls} is a ${KIND_SAY[f.kind]} by the reviewer's column Fixability, and the triage makes it a ${KIND_SAY[t.fix]}: the kind of a finding of a statement is the reviewer's (D-219)`);
    else if (f.at === "acceptance" && (t.fix === "limitation" || t.fix === "later")) wrong.push(`the finding of acceptance ${f.cls} is filed as ${t.fix}: an item of the approved statement not met is not put off`);
    else if (t.file) {
      const path = join(top, t.file);
      if (!t.file.startsWith(t.fix === "later" ? LATER_DIR : LIMITATIONS_FILE) || !existsSync(path) || !readFileSync(path, "utf8").includes(t.cls)) wrong.push(`the finding ${t.cls} is filed in ${t.file}, which is not a file of the repository that holds its class word for word`);
    }
  }
  for (const [key, t] of triage) if (!all.some((f) => f.cls.toLowerCase() === key)) wrong.push(`the triage gives ${t.cls}, which is not a finding of the reply`);
  if (wrong.length) return refuse(wrong.join("; "));
  // Each finding by the class as the triage spells it.
  for (const f of [...reply.findings, ...reply.acceptFindings, ...all]) f.cls = tri(f).cls;
  // The spend of the round, from the reviewer's session that holds the brief (D-169). The round ends after
  // the record of done it reviews and after its brief, never in the same second.
  const time = timeAfter(brief["Brief-time"], records.done.find((d) => d.file === brief.Done)?.time);
  // The unit of spend is that of the brief's version, the round's, as the brief, which brief wrote from the
  // statement, carries its goal, whatever version is approved in force (D-172, D-174). A statement given is that version, or nothing is written.
  const statementFile = value("--statement");
  const given = statementFile && existsSync(statementFile) ? readStatement(statementFile) : null;
  if (given && given.hash !== brief["Statement-hash"]) return refuse(`the statement ${statementFile} is version ${given.hash.slice(0, 12)}, and the brief's is ${brief["Statement-hash"].slice(0, 12)}`);
  const sp = spendOf({ cfg, task, statement: given, version: brief["Statement-hash"], inputs });
  let roundSum = null;
  if (sp) {
    if (sp.errors?.length) return refuse(sp.errors.join("; "));
    if (sp.missing?.length) return refuse(`the spend cannot be counted: the environment does not give ${sp.missing.join("; ")}`);
    const b = { task, step, number: brief.Number, briefTime: brief["Brief-time"] };
    // Only the reviewer's sessions count: of a provider the reply's By: names, none of the executor's (D-314).
    const r = roundSpend(sp.sessions, b, { by: reply.by ?? "", executor: sp.executor ?? [] });
    if (!r.found) return refuse(`no session of the logs holds the brief of the round (${brief["Brief-time"]}): the reviewer's session is not in ${sp.unit}'s logs, or it was not given the brief's lines`);
    if (r.why) return refuse(`${r.why} (the brief of the round, ${brief["Brief-time"]})`);
    roundSum = r.sum;
  }
  const kind = step === "result-review" ? "result" : "statement";
  const narrow = brief.Narrow === "true";
  const name = `${compact(time)}-${task}-${kind}-${narrow ? "narrow-" : ""}${brief.Number}.md`;
  const line = (f) => {
    const t = tri(f);
    return `- ${f.cls} · ${f.weight} · ${f.of} · ${t.fix}${t.file ? ` · ${t.file}` : ""}`;
  };
  let snapshot = null;
  if (sp) {
    const body = snapshotLines({ task, sp, round: name, roundSum, time });
    snapshot = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${task}-spend-snapshot${i > 1 ? `-${i}` : ""}.md`, body);
  }
  const head = [
    `Task: ${task}`,
    `Step: ${step}`,
    `Narrow: ${narrow}`,
    `Number: ${brief.Number}`,
    `Time: ${time}`,
    `Commits: ${brief.Commits}`,
    ...(brief.Done ? [`Done: ${brief.Done}`] : []),
    `By: ${reply.by}`,
    `Statement-hash: ${brief["Statement-hash"]}`,
    ...(brief["Gate-paths"] ? [`Gate-paths: ${brief["Gate-paths"]}`] : []),
    `Brief-time: ${brief["Brief-time"]}`,
    ...(roundSum ? [`Tokens-new: ${roundSum.new}`, `Tokens-cached: ${roundSum.cached}`, `Tokens-out: ${roundSum.out}`] : []),
    ...(snapshot ? [`Spend-record: ${snapshot}`] : []),
    ...(reply.condition === "holds" ? ["Condition: holds"] : []),
    ...(brief.Cause ? [`Cause: ${brief.Cause}`] : []),
    ...(brief["Round-checks"] ? [`Round-checks: ${brief["Round-checks"]}`] : []),
    // Every round of a statement since D-219 follows the rule of one review, and carries the kind of its
    // statement, a goal's by the configuration's goals as they are now (derived.statement-kind, D-220).
    ...(step === "statement-review" ? [`Approval-rule: ${goalKind(cfg, task) ? GOAL_REVIEW : ONE_REVIEW}`] : []),
  ];
  // The step each fixable class breaks, once for the class, given both on merging and under acceptance.
  const fixableNotes = [...new Set(all.filter((f) => tri(f).fix === "fixable").map((f) => `- ${f.cls}: usual path, the step it breaks: ${tri(f).step}`))];
  const body = [
    ...head,
    ...(reply.findings.length ? ["Findings:", ...reply.findings.map(line)] : []),
    ...(step === "result-review" ? (reply.acceptance === "pass" ? ["Acceptance: clean"] : ["Acceptance:", ...reply.acceptFindings.map(line)]) : []),
    "",
    "## Notes",
    "",
    ...(fixableNotes.length ? fixableNotes : ["- Written by round.mjs record from the reviewer's reply and the executor's triage."]),
    // The evidence of acceptance the reply named, kept with the round (D-291).
    ...reply.acceptEvidence.map((l) => `- evidence of acceptance: ${l}`),
    ...reply.acceptFindings.map((f) => `- evidence of ${f.cls}: ${f.evidence}`),
    "",
  ].join("\n");
  const outside = cfg.records.latinOnly ? outsideRecord(body, 1, { latinOnly: true }) : [];
  if (outside.length) return refuse(`the round would hold what a record here may not: ${outside.join("; ")}`);
  const file = writeSealed(cfg.reviewRounds.dir, (i) => (i > 1 ? name.replace(/\.md$/, `-${i}.md`) : name), body);
  removeBrief(briefFile);
  console.log(`RECORDED ${relative(process.cwd(), join(cfg.reviewRounds.dir, file))}${snapshot ? ` and its snapshot of spend ${snapshot}` : ""}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
