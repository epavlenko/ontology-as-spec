// Records of review rounds (D-99, D-152): one file per round of review of a task, in the directory the
// configuration names under reviewRounds, with what the round cost and found. From them the tool says
// what follows the last round of each step, and, once a step has ten applications, what it paid off.
// ont: ent.review-round, field.review-round.task, field.review-round.step, field.review-round.narrow, field.review-round.number, field.review-round.time, field.review-round.commits, field.review-round.by, field.review-round.tokens-new, field.review-round.tokens-cached, field.review-round.tokens-out, field.review-round.checks-listed, field.review-round.checks-given, field.review-round.checks-carried, field.review-round.findings, field.review-round.start, field.review-round.contribution, field.review-round.acceptance, field.review-round.condition, rule.spend-reported, field.review-round.gate-paths, field.review-round.cause, edge.review-round.runs, edge.review-round.statement, derived.next-round, derived.step-payoff, rule.rounds-converge, rule.findings-filed, rule.executor-triage, rule.ready-after-clean-round, inv.review-rounds-well-formed, rule.records-english-in-repo, rule.fixes-held-by-tests
import { realpathSync } from "node:fs";
import { basename, isAbsolute, join, normalize, relative, sep } from "node:path";
import { isFile, listFiles, read } from "./lib.mjs";
import { outsideRecord } from "./manual-runs.mjs";

export const STEPS = ["statement-review", "result-review"];
// The line Ceiling: of a record made before D-152 is read, as a whole number, and decides nothing.
// Seal:, Brief-time:, Done:, Spend-record: and Cause: are written by round.mjs record (D-167, D-183, D-169):
// Cause: is the SHA-256 of the analysis of the cause a round briefed after stagnation was given (D-182);
// Gate-paths:, the statement's gate paths on a round of its review, from the brief (D-260).
const FIELDS = ["Seal", "Task", "Step", "Narrow", "Number", "Ceiling", "Start", "Time", "Commits", "Done", "By", "Contribution", "Statement-hash", "Gate-paths", "Brief-time", "Tokens-new", "Tokens-cached", "Tokens-out", "Checks-listed", "Checks-given", "Checks-carried", "Runs", "Spend-record", "Overspend", "Condition", "Cause", "Round-checks", "Approval-rule"];
const COUNTS = ["number", "ceiling", "tokens-new", "tokens-cached", "tokens-out", "checks-listed", "checks-given", "checks-carried"];
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
// A time is real when it reads back as itself: 2026-99-99T99:99:99Z has the shape and is no time.
export const realTime = (t) => TIME.test(t ?? "") && !Number.isNaN(Date.parse(t)) && new Date(t).toISOString().replace(".000Z", "Z") === t;

// The values of the fourth field of a finding line (rule.findings-filed, D-152): fixable within the task,
// not fixable without changing what the owner decided, or filed: a rare history as a limitation when the
// approach does not do it by choice, and for later, a ticket, when it is a fault of the tool or outside the
// statement (D-153), each with the file it is filed in as its last field. On a round of the review of a
// statement with Approval-rule:, the reviewer's kind of the finding: fixable for a fix, not
// fixable for a question, and suggestion for a suggestion, which holds no approval, opens no gate and makes
// no round unclean (D-219).
// ont: field.review-round.findings, field.review-round.approval-rule, derived.statement-kind, derived.statement-next
export const FIXES = ["fixable", "not fixable", "limitation", "later", "suggestion"];
export const ONE_REVIEW = "one-review";
// The value of Approval-rule: on a round of the statement of a goal, whose kind the round carries
// (derived.statement-kind, D-220): every reader takes the kind from the round, never from the configuration.
export const GOAL_REVIEW = "full-and-narrow";
export const APPROVAL_RULES = [ONE_REVIEW, GOAL_REVIEW];
export const LIMITATIONS_FILE = "docs/limitations.md";
export const LATER_DIR = "issues/";
// A finding: "- class · important · change · fixable · path/to/test.mjs", the test once the fix is made;
// "- class · important · change · later · issues/0007-x.md", the file it is filed in.
export const parseFinding = (line) => {
  const [cls, weight, of, fix, last] = line.replace(/^-\s*/, "").split("·").map((x) => x.trim());
  const filed = fix === "limitation" || fix === "later";
  const wrong = [
    !cls && "no class",
    !["important", "nit"].includes(weight) && `weight ${weight ?? "(none)"} is not important or nit`,
    !["change", "before"].includes(of) && `${of ?? "(none)"} is not change or before`,
    !FIXES.includes(fix) && `${fix ?? "(none)"} is not fixable, not fixable, limitation, later or suggestion`,
    fix === "limitation" && last !== LIMITATIONS_FILE && `a limitation names ${last || "no file"}, not ${LIMITATIONS_FILE}`,
    fix === "later" && !(last ?? "").startsWith(LATER_DIR) && `a finding for later names ${last || "no file"}, not a file under ${LATER_DIR}`,
  ].filter(Boolean);
  return { cls, weight, ofChange: of === "change", fixable: fix === "fixable", suggestion: fix === "suggestion", filed: filed ? fix : null, file: filed ? last || null : null, test: filed || fix === "suggestion" ? null : last || null, wrong };
};

// What is wrong with the file a filed finding names (rule.findings-filed): it is a file of the repository,
// whose root is given, and holds the finding's class word for word.
const filedWrong = (x, root) => {
  if (!x.filed || !x.file || x.wrong.length) return null;
  if (!root) return `${x.file} cannot be looked up: the project is not in a Git repository`;
  const rel = normalize(x.file);
  if (isAbsolute(rel) || rel.split(sep).includes("..")) return `${x.file} is not a path of the repository`;
  const path = join(root, rel);
  if (!isFile(path)) return `${x.file} is not a file of the repository`;
  // The file read is the one the path resolves to, every symbolic link followed, and it is inside the
  // repository: a link that leads out of it holds nothing of the repository's.
  let real;
  try {
    const inside = relative(realpathSync(root), realpathSync(path));
    real = !inside.startsWith("..") && !isAbsolute(inside);
  } catch {
    real = false;
  }
  if (!real) return `${x.file} resolves to a file outside the repository`;
  if (!read(path).includes(x.cls)) return `${x.file} does not hold the class "${x.cls}"`;
  return null;
};

// A contribution, one run of a model: "provider · ID" (D-108).
export const parseContribution = (v) => {
  const [provider, id, ...rest] = (v ?? "").split("·").map((x) => x.trim());
  return provider && id && !rest.length ? { provider, id, key: `${provider} · ${id}` } : null;
};
export const SHA256 = /^[0-9a-f]{64}$/;
// A task's name: lower-case letters, digits and hyphens, since it names files of records (D-115).
export const TASK_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A claim names its evidence or a label (docs/parts/agent-workflow.md:109, D-291): a label measured, inferred
// or guessed first; or a path of the repository, with or without its line; an ID of a check of the catalogue,
// which names its test too; or a command with its result after " · ". A line with none of them is a claim with
// no evidence. A path of the repository is known by what it is, not by its shape: given isFile, a word of the
// line, its quotes and a line ":N" taken off, that is a file of the repository at the commit of the record, of
// any extension or none, at the root or nested (round 2 of the task: a list of extensions held its examples and
// not the class), or a test's file named alone, the name of a file of that tree. Where the lookup is given it
// alone decides a path: a word of a path's shape that is no file of the tree is no evidence (narrow round 3: the
// shapes kept as a second way let a missing or renamed file through). The shapes below decide only a call with
// no commit to look up: a nested path with an extension, or a file at the root whose extension is one of a file
// of a repository, so that "e.g." or "1.2" names no file.
// ont: field.task-result.evidence, field.review-round.acceptance-evidence
const ROOT_FILE = /(^|[\s`'"(])[\w-][\w.-]*\.(?:md|mjs|cjs|js|jsx|ts|tsx|json|ya?ml|toml|txt|sh|py|html|css|svg|csv)(?::\d+)?(?=$|[\s`'"),;:.])/;
export const EVIDENCE_LABEL = /^(measured|inferred|guessed)\b/i;
export const evidenceNamed = (line, isFile = null) => {
  const l = String(line ?? "").replace(/^-\s*/, "").trim();
  const other = EVIDENCE_LABEL.test(l) || /\bcheck\.[a-z0-9-]+\.[a-z0-9.-]+/.test(l) || / · (pass|passed|fail|failed|refused|success|failure|ok)$/i.test(l);
  if (isFile) return other || l.split(/\s+/).some((w) => {
    const p = w.replace(/^[`'"(]+/, "").replace(/[`'"),;.]+$/, "").replace(/:\d+(?:-\d+)?$/, "").replace(/^\.\//, "");
    return !!p && !p.startsWith("-") && (isFile(p) || (/\.test\.[a-z]+$/.test(p) && !p.includes("/") && !!isFile.named?.(p)));
  });
  return other || /(^|[\s`'"(])(?:[\w.-]+\/)+[\w.-]+\.[a-z0-9]+(?::\d+)?(?=$|[\s`'"),;:.])/i.test(l) || ROOT_FILE.test(l);
};
// The files of the repository at a commit, as a test of a path for evidenceNamed: a path relative to the top of
// the repository or to the base of the configuration, with no ".." and not absolute; null with no commit.
export const filesAtCommit = ({ run, top, base, commit }) => {
  if (!commit) return null;
  const r = run("ls-tree", "-r", "--full-tree", "--name-only", "-z", commit);
  if (r.status !== 0) return null;
  const files = new Set(r.stdout.split("\0").filter(Boolean));
  let sub = "";
  try {
    sub = relative(realpathSync(top), realpathSync(base)).split(sep).join("/");
  } catch {}
  const isFile = (p) => !isAbsolute(p) && !p.split("/").includes("..") && (files.has(p) || (!!sub && files.has(`${sub}/${p}`)));
  // A test's file named alone: the last part of the path of a file of the tree.
  const names = new Set([...files].map((f) => f.split("/").pop()));
  isFile.named = (n) => names.has(n);
  return isFile;
};
// The lines of a block: after a line "Name:" alone, the lines "- …" up to the first other line.
export const blockLines = (text, name) => blockAt(text, name)?.map((b) => b.line) ?? null;
// The same, with the number of each line in the file, from 1.
export const blockAt = (text, name) => {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => new RegExp(`^${name}:\\s*$`).test(l));
  if (at < 0) return null;
  const out = [];
  for (let i = at + 1; i < lines.length; i++) {
    if (/^-\s/.test(lines[i])) out.push({ line: lines[i], n: i + 1 });
    else if (lines[i].trim()) break;
  }
  return out;
};

// The grammar of a record of a round (D-152), written once as a table. A record is its head, then,
// after a line that is a Markdown heading of the form "## " (two hashes and a space), the reviewer's
// notes, which the tool does not read but holds to rule.records-english-in-repo. The head is, in order:
// fields, each known field at most once; at most one block "Findings:"; at most one verdict of
// acceptance, "Acceptance: clean" or a block "Acceptance:". A block is its name alone on a line and the
// finding lines directly under it, "- …"; a blank line closes it. Each kind of line is allowed only in
// the states its row names, and moves to the state its row gives; any other line of the head, any field
// or block given twice, and any line starting with # that is not such a heading, is an error with its
// number. The states: fields, findings (the block open), found (closed), acceptance (open), accepted.
export const HEADING = /^## /;
const FIELD_LINE = new RegExp(`^(${FIELDS.join("|")}):\\s*(.*?)\\s*$`);
export const GRAMMAR = [
  { kind: "blank", test: (l) => !l.trim(), in: ["fields", "findings", "found", "acceptance", "accepted"], to: { findings: "found", acceptance: "accepted" } },
  { kind: "field", test: (l) => FIELD_LINE.test(l), in: ["fields"] },
  { kind: "findings", test: (l) => /^Findings:\s*$/.test(l), in: ["fields"], to: "findings" },
  { kind: "acceptance", test: (l) => /^Acceptance:\s*$/.test(l), in: ["fields", "findings", "found"], to: "acceptance" },
  { kind: "accepted clean", test: (l) => /^Acceptance:[ \t]*clean\s*$/.test(l), in: ["fields", "findings", "found"], to: "accepted" },
  { kind: "finding", test: (l) => /^- \S/.test(l), in: ["findings", "acceptance"] },
];
// Reads a record by the grammar: its fields as [key, value] pairs, its findings and the lines of its
// acceptance, each with its line number, whether it has a verdict of acceptance and its value, and the
// errors, each naming its line.
export function readRecord(text) {
  const lines = text.split("\n");
  const end = lines.findIndex((l) => HEADING.test(l));
  const head = end < 0 ? lines : lines.slice(0, end);
  let state = "fields";
  const pairs = [];
  const findings = [];
  const accepted = [];
  let acceptance = null;
  const errors = [];
  const seen = new Set();
  head.forEach((l, i) => {
    const n = i + 1;
    const row = GRAMMAR.find((r) => r.test(l));
    if (!row) return errors.push(`line ${n}: ${/^#/.test(l) ? 'a line starting with # that is not a heading "## "' : 'not a field, a block\'s name or a finding line "- …" in a block'}`);
    const what = row.kind === "field" ? l.match(FIELD_LINE)[1] : row.kind === "accepted clean" ? "acceptance" : row.kind;
    if (row.kind !== "blank" && row.kind !== "finding") {
      if (seen.has(what)) return errors.push(`line ${n}: ${what} given more than once`);
      seen.add(what);
    }
    if (!row.in.includes(state)) return errors.push(`line ${n}: ${row.kind === "finding" ? "a finding line outside a block" : `${row.kind} out of order: fields, then Findings:, then Acceptance:`}`);
    if (row.kind === "field") pairs.push([what.toLowerCase(), l.match(FIELD_LINE)[2]]);
    if (row.kind === "finding") (state === "findings" ? findings : accepted).push({ line: l, n });
    if (row.kind === "acceptance") acceptance = "";
    if (row.kind === "accepted clean") acceptance = "clean";
    const to = typeof row.to === "string" ? row.to : row.to?.[state];
    if (to) state = to;
  });
  return { pairs, findings, accepted, acceptance, errors };
}

// Every record of the directory, with what is wrong with it. opts.latinOnly is the configuration's
// records.latinOnly; opts.root, the root of the repository, in which a filed finding's file is looked up.
// The check, --task, --rounds and done.mjs read the records only through readRoundRecords of tasks.mjs,
// which gives both from the configuration (D-152).
export function parseRounds(dir, opts = {}) {
  const rounds = [];
  const malformed = [];
  for (const f of listFiles(dir, /\.md$/)) {
    const text = read(f);
    // The record read by its grammar, the one reader of a round (D-152).
    const rec = readRecord(text);
    const fields = Object.fromEntries(rec.pairs.filter(([, v]) => v !== ""));
    const findingsAt = rec.findings.map((b) => ({ ...parseFinding(b.line), n: b.n }));
    const findings = findingsAt.map(({ n, ...x }) => x);
    // The verdict of acceptance (D-107, D-152): "Acceptance: clean", or "Acceptance:" and its finding lines.
    const acceptAt = rec.accepted.map((b) => ({ ...parseFinding(b.line), n: b.n }));
    const acceptance = rec.acceptance === null ? null : { value: rec.acceptance, findings: acceptAt.map(({ n, ...x }) => x) };
    const contribution = fields.contribution === undefined ? null : parseContribution(fields.contribution);
    const wrong = [
      ...rec.errors,
      !fields.task && "no task",
      fields.task && !TASK_NAME.test(fields.task) && `task ${fields.task} is not lower-case letters, digits and hyphens`,
      !STEPS.includes(fields.step) && `step ${fields.step ?? "(none)"} is not one of ${STEPS.join(", ")}`,
      fields.narrow && !["true", "false"].includes(fields.narrow) && `narrow ${fields.narrow} is not true or false`,
      !realTime(fields.time) && `time ${fields.time ?? "(none)"} is not a UTC time to the second`,
      fields.start !== undefined && !realTime(fields.start) && `start ${fields.start} is not a UTC time to the second`,
      fields["brief-time"] !== undefined && !realTime(fields["brief-time"]) && `brief time ${fields["brief-time"]} is not a UTC time to the second`,
      realTime(fields["brief-time"]) && realTime(fields.time) && fields["brief-time"] > fields.time && `brief time ${fields["brief-time"]} is after its time ${fields.time}`,
      fields.contribution !== undefined && !contribution && `contribution ${fields.contribution} is not "provider · ID"`,
      fields.contribution !== undefined && fields.start === undefined && "a contribution without a start",
      realTime(fields.start) && realTime(fields.time) && fields.start > fields.time && `start ${fields.start} is after its time ${fields.time}`,
      fields["statement-hash"] !== undefined && !SHA256.test(fields["statement-hash"]) && `statement hash ${fields["statement-hash"]} is not a SHA-256`,
      // The analysis of the cause the round was briefed with, by its hash (field.review-round.cause, D-183).
      rec.pairs.some(([k, v]) => k === "cause" && !SHA256.test(v.trim())) && `cause ${fields.cause ?? "(blank)"} is not a SHA-256`,
      // A blank line Statement-hash: names no version: a round so written would drop out of the review
      // of its version unseen (D-152).
      rec.pairs.some(([k, v]) => k === "statement-hash" && v.trim() === "") && "statement hash is blank: name the version of the statement the round read",
      // A round of either step at or after opts.hashFrom, the configuration's reviewRounds.gatesFrom (""
      // for every round without the key), names its version, by the record alone, so that no approval
      // before or after it and no other task hides the omission, and a task none of whose records names a
      // version is one whose records are all legacy; an older round reads as it did (D-152).
      opts.hashFrom !== undefined && !rec.pairs.some(([k]) => k === "statement-hash") && realTime(fields.time) && !isLegacy(fields, opts.hashFrom) && "no line Statement-hash: on a round at or after reviewRounds.gatesFrom: name the version of the statement it read",
      acceptance && fields.step !== "result-review" && "an acceptance on a review that is not of the result",
      fields["gate-paths"] !== undefined && fields.step !== "statement-review" && "gate paths on a review that is not of the statement",
      // The rule of one review (field.review-round.approval-rule, D-219): on a round of the statement alone,
      // one-review or full-and-narrow its values; a suggestion only on such a round.
      fields["approval-rule"] !== undefined && !APPROVAL_RULES.includes(fields["approval-rule"]) && `approval rule ${fields["approval-rule"] || "(blank)"} is not ${APPROVAL_RULES.join(" or ")}`,
      fields["approval-rule"] !== undefined && fields.step !== "statement-review" && "an approval rule on a review that is not of the statement",
      ...[...findingsAt, ...acceptAt].filter((x) => x.suggestion && !(fields.step === "statement-review" && APPROVAL_RULES.includes(fields["approval-rule"]))).map((x) => `line ${x.n}: a suggestion on a round that is not of the review of a statement with Approval-rule: ${APPROVAL_RULES.join(" or ")}`),
      // The goal's condition confirmed by the reviewer of the result (field.review-round.condition, D-153):
      // the executor carries only "holds" into the record.
      ...rec.pairs.filter(([k]) => k === "condition").flatMap(([, v]) => [v !== "holds" && `condition ${v || "(blank)"} is not holds`, fields.step !== "result-review" && "a condition on a review that is not of the result"]),
      acceptance && !(acceptance.value === "clean" || (acceptance.value === "" && acceptance.findings.length)) && "an acceptance that is neither clean nor a list of findings",
      !fields.by && "no author",
      ...COUNTS.filter((k) => fields[k] !== undefined && !/^\d+$/.test(fields[k])).map((k) => `${k} ${fields[k]} is not a whole number`),
      (fields.number === "0" || fields.ceiling === "0") && "a number or a ceiling starts at 1",
      fields.number === undefined && "no number",
      ...findingsAt.flatMap((x, i) => x.wrong.map((w) => `finding ${i + 1}, line ${x.n}: ${w}`)),
      ...findingsAt.map((x, i) => [x, i, filedWrong(x, opts.root)]).filter(([, , w]) => w).map(([x, i, w]) => `finding ${i + 1}, line ${x.n}: ${w}`),
      ...acceptAt.flatMap((x, i) => x.wrong.map((w) => `acceptance finding ${i + 1}, line ${x.n}: ${w}`)),
      // An item of the approved statement that is not met is not put off (rule.findings-filed).
      ...acceptAt.filter((x) => x.filed).map((x) => `acceptance finding ${acceptAt.indexOf(x) + 1}, line ${x.n}: ${x.filed} in a verdict of acceptance, where an item of the approved statement not met is not put off`),
      // Round-checks: a list of IDs of checks apart by ", ", never empty, with no empty item, each an ID the
      // catalogue reads, by the pattern of parseChecks in lib.mjs (D-186).
      ...rec.pairs.filter(([k]) => k === "round-checks").map(([, v]) => !/^check\.[a-z0-9-]+(?:\.[a-z0-9-]+)*(?:, check\.[a-z0-9-]+(?:\.[a-z0-9-]+)*)*$/.test(v) && `Round-checks: ${v || "(none)"} is not a list of IDs of checks apart by ", "`),
      ...outsideRecord(text, 1, opts),
    ].filter(Boolean);
    const name = basename(f);
    if (wrong.length) {
      malformed.push(`${name}: ${wrong.join("; ")}`);
      continue;
    }
    const n = (k) => (fields[k] === undefined ? null : Number(fields[k]));
    rounds.push({
      file: name,
      task: fields.task,
      step: fields.step,
      narrow: fields.narrow === "true",
      number: n("number"),
      start: fields.start ?? null,
      time: fields.time,
      by: fields.by,
      contribution,
      statementHash: fields["statement-hash"] ?? null,
      commits: fields.commits ?? null,
      tokens: { new: n("tokens-new"), cached: n("tokens-cached"), out: n("tokens-out") },
      findings,
      acceptance: acceptance && { findings: acceptance.findings },
      condition: fields.condition === "holds",
      overspend: fields.overspend ?? null,
      briefTime: fields["brief-time"] ?? null,
      spendRecord: fields["spend-record"] ?? null,
      doneFile: fields.done ?? null,
      // The gate paths of the version the round read, apart by ", " (field.review-round.gate-paths, D-260).
      gatePaths: fields["gate-paths"] === undefined ? null : [...new Set(fields["gate-paths"].split(/[\s,]+/).filter(Boolean))],
      cause: fields.cause ?? null,
      // The rule of one review, which a round of the statement written since D-219 carries (D-219), and the
      // kind of its statement, a goal's by full-and-narrow, as the round was written (D-220).
      oneReview: APPROVAL_RULES.includes(fields["approval-rule"]),
      goalStatement: fields["approval-rule"] === GOAL_REVIEW,
      // The checks of the record of a round its brief asked verdicts of (rule.round-verdicts, D-187), read as
      // the reader of main reads them, a list apart by ", " (field.review-round.round-checks).
      // ont: field.review-round.round-checks
      roundChecks: fields["round-checks"] ? fields["round-checks"].split(",").map((x) => x.trim()).filter(Boolean) : [],
    });
  }
  const seen = new Map();
  for (const r of rounds) {
    const key = `${r.task}|${r.step}|${r.narrow}|${r.number}`;
    if (seen.has(key)) malformed.push(`${seen.get(key)} and ${r.file}: both round ${r.number}${r.narrow ? " (narrow)" : ""} of ${r.step} of ${r.task}`);
    else seen.set(key, r.file);
  }
  return { rounds, malformed };
}

// Rounds in the order they ended; records without a time, as in a test, keep the full rounds before the
// narrow ones, by number.
export const byTime = (rounds) => [...rounds].sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.narrow - b.narrow || a.number - b.number);

// A round's findings are those of its verdict on merging and of its verdict of acceptance (D-107). Those
// of the change that are not filed decide (rule.findings-filed): a filed finding makes no round unclean.
const found = (r) => [...r.findings, ...(r.acceptance?.findings ?? [])];
// A suggestion of the review of a statement is neither (D-219).
export const ofChange = (r) => found(r).filter((x) => x.ofChange && !x.filed && !x.suggestion);
export const isClean = (r) => !ofChange(r).length;
const allTested = (r) => ofChange(r).every((x) => x.fixable && x.test);
// The important classes of a round, which alone are compared (D-152): two findings of one class count
// once, and a nit, a finding not fixable and a filed one count never.
const important = (r) => new Set(ofChange(r).filter((x) => x.weight === "important" && x.fixable).map((x) => x.cls));

// What follows the last round by time of a step of a task (derived.next-round, D-152), by its branches in
// order. A next round takes the next free number of its kind over every round of the step; the rounds
// compared are those after the last end of the step, its last clean round or the owner's last record of
// approval, whose time is since: rounds before the approval are not read by the branches at all.
// A step of the review of a result ends clean only with a clean verdict of acceptance in its last round
// (D-119); without one, what follows is the round that gives it.
export const NO_ACCEPTANCE = "the last round is clean on merging and gives no verdict of acceptance yet: a round that gives it follows, after done.mjs records done";
// Whether a round ended its step, the one definition of it (D-152): a clean round of the statement, or a
// clean round of the result whose verdict of acceptance held. held(round) judges an acceptance by the
// records as they were when it was given, against the version of the statement that round read, never
// against a statement given later; tasks.mjs stepNext gives it, the one function --task, --rounds and the
// check ask for the state of a step.
// A finding there before the change counts never, and a filed one never (rule.executor-triage). A clean
// round, the round C of the condition confirmed and the one round after it end their step alike, by this
// one test, which derived.next-round defines and every reader asks (D-153).
export const endsStep = (r, held = () => true) => isClean(r) && (r.step !== "result-review" || (Boolean(r.acceptance) && held(r)));

// Stagnation of the last round against the rounds compared before it, or null (D-152): an important
// class of it repeats one of an earlier round, or it has no fewer important classes than the round before.
const stagnates = (last, earlier) => {
  const now = important(last);
  if (!now.size || !earlier.length) return null;
  const repeated = [...now].filter((c) => earlier.some((r) => important(r).has(c)));
  if (!repeated.length && now.size < important(earlier.at(-1)).size) return null;
  return { now, repeated, say: repeated.length ? `repeated: ${repeated.join(", ")}` : `${now.size} important classes, no fewer than the round before` };
};
// What follows stagnation (derived.next-round, D-182): a short analysis of the cause, then the round named.
// It explains what the stagnation names: a repeated class, why the earlier fix did not hold and the one
// cause behind it; no fewer classes, why the round found no fewer. By it the design changes where the cause
// lies, the error is fixed otherwise and a rare case is filed (rule.findings-filed); round.mjs brief takes
// it with --cause (D-183).
export const CAUSE = "cause";
export const causeSay = (s, then) =>
  `the rounds stagnate (${s.say}): first a short analysis of the cause, ${s.repeated.length ? `why the earlier fix of ${s.repeated.join(", ")} did not hold and the one cause behind it` : "why the round found no fewer important classes"}; by it, change the design where the cause lies in it, otherwise fix the error, and file a rare case (rule.findings-filed); give the analysis to round.mjs brief with --cause FILE; then ${then}`;

// The round C of the rounds compared, the first with Condition: holds, and how many rounds follow it, or
// null (derived.next-round, D-153).
const conditionIn = (window) => {
  const at = window.findIndex((r) => r.condition);
  return at < 0 ? null : { c: window[at], after: window.length - 1 - at };
};
// What follows the one round after C that did not end its step (rule.fixes-held-by-tests, D-182): no
// round and no question. fixes is what tasks.mjs fixesRange gives, the one function that reads the range
// of fixes from the records: the round C, the narrow round, the state of its verdict of acceptance and the
// record of done that ends the range, if any. The verdict given again on the same result is no new round.
const RULE = "(rule.fixes-held-by-tests)";
export const afterNarrow = (f) => {
  const of = `${f.narrow.file}, the one round after the confirmed condition in ${f.c.file},`;
  if (f.acceptance === "missing") return { next: "acceptance", fixes: f, say: `${of} has no verdict of acceptance: its reviewer gives it on the same result, recorded after it as the narrow round's; no new round ${RULE}` };
  if (f.acceptance === "refused") return { next: "acceptance", fixes: f, say: `${of} has a verdict of acceptance the tool refuses (${f.why}): its reviewer gives it again on the same result, recorded after it as the narrow round's; no new round ${RULE}` };
  if (!f.done)
    return {
      next: "fixes",
      fixes: f,
      say: `the reviewer confirmed the goal's condition in ${f.c.file} and ${f.narrow.file} is the one round after it: fix its findings of the usual path with tests, get one issue of verdicts on the diff of the fixes (--review ${f.from ?? "<its commit>"} --record), fix the findings of the usual path of that issue with tests, then record done with done.mjs; no round and no question follow ${RULE}`,
    };
  return { next: "clean", fixes: f, say: `the record of done ${f.done.file} ends the range of fixes after ${f.narrow.file}, whose verdict of acceptance holds: merge ${RULE}` };
};
// The text of an open gate: the files of the rounds with a finding not fixable, the one text --task,
// --rounds and done.mjs give.
export const gateSay = (notFixable) => `${GATE} (${notFixable.join(", ")})`;

// The rounds of a step that hold an open gate: a finding of the change `not fixable`, not filed, in a round
// after the owner's last record of approval for the task, whose time is since (D-152). The owner's answer to
// the gate of that round closes it alone, and his newer approval of a version closes every gate before it; the
// answer approves no version, so the version keeps the approval it had, or its lack of one (D-260). tasks.mjs
// openGates gives them over both steps of a task.
export const notFixableIn = (rounds, since = null) => rounds.filter((r) => (since === null || r.time > since) && ofChange(r).some((x) => !x.fixable)).map((r) => r.file);
export const GATE = "a question to the owner: a finding cannot be fixed without changing what the owner decided; his answer to the gate of the round, recorded with approve.mjs --kind gate --round, closes that gate alone, and the version keeps its approval or its lack of one";

// The branches of derived.next-round, in their order (D-152): the first whose condition holds gives the
// next action. ontology.md lists them by these names in this order, which a test compares; the guide
// and the change-review skill do not restate them and point to it (D-153). The budget is no branch of a step: the next action of the task, tasks.mjs taskNext, is
// the one place that orders it (D-152).
// Whether a record is legacy (D-152): the one test of it, by the record's time alone, never by a version
// it names or an approval before it. A record of rounds, of done or of approval written before the
// configuration's reviewRounds.gatesFrom is legacy and keeps the reading it had: a round of the result
// may name no version, is never late, and a finding `not fixable` in it opens no gate. Every record at
// or after the time follows the rules of D-152. Without the key no record is legacy. Whether a task is
// read by versions is another question, never decided by the time (tasks.mjs byVersion).
export const isLegacy = (record, gatesFrom) => Boolean(gatesFrom) && record.time < gatesFrom;

export const BRANCHES = ["open gate", "merge as is", "no round", "condition confirmed", "no acceptance", "acceptance refused", "clean", "ceiling", "stagnation", "next round"];
// The transitions of derived.next-round (concept.transition, inv.transitions-listed): each pair of a branch and an
// outcome it gives, the value of next but for the first round after the owner's approval, with what in the rounds
// selects it, where it leads, and what holds its bypass: the codes of the gates that refuse it (holds.codes), or a
// mark of the closed list with its reason (holds.mark). nextRound gives no outcome a branch's list does not hold,
// and the page of the process shows these pairs as they are here.
// ont: concept.transition, inv.transitions-listed
const HELD = { codes: ["TASK_NOT_DONE"] };
export const ROUND_TRANSITIONS = [
  { branch: "open gate", outcome: "question", when: "a round of the step after the owner's last approval has a finding not fixable that no answer of his closed", to: "a question to the owner at that gate; his answer, recorded by approve.mjs --kind gate, closes it alone", holds: HELD },
  { branch: "merge as is", outcome: "tickets", when: "the owner's answer merges the last round as is, and a finding left of it has no ticket later yet", to: "a ticket later under issues/ for each finding left, then the merge", holds: HELD },
  { branch: "merge as is", outcome: "clean", when: "the owner's answer merges the last round as is, and every finding left of it has its ticket later", to: "the merge, the findings left in their tickets", holds: HELD },
  { branch: "no round", outcome: "first round", when: "the step has no round yet", to: "its first full round: of the statement at once, of the result after the work and its record of done", holds: { codes: ["WORK_BEFORE_APPROVAL", "TASK_NOT_DONE"] } },
  { branch: "no round", outcome: "first round after the owner's approval", when: "rounds of the step came before the owner's last approval, and none after it", to: "the work under the version he approved, then the next full round", holds: HELD },
  { branch: "condition confirmed", outcome: "acceptance", when: "the one narrow round after the confirmed condition has no verdict of acceptance, or one the tool refuses", to: "its reviewer's verdict of acceptance on the same result, with no new round", holds: { codes: ["TASK_NOT_DONE", "VERDICT_MISSING"] } },
  { branch: "condition confirmed", outcome: "clean", when: "a record of done ends the range of fixes after the narrow round, whose verdict of acceptance holds", to: "the merge of the change, with no new round", holds: { codes: ["ISSUE_MISSING", "FIX_UNTESTED", "TASK_HEAD_UNREVIEWED"] } },
  { branch: "condition confirmed", outcome: "question", when: "a round after the one narrow round after the confirmed condition, or the confirmed condition itself at a spent ceiling or in a narrow round, does not end the step", to: "the outcome of each finding left: a question to the owner at the gate of approval of work, a limitation or a ticket later", holds: HELD },
  { branch: "condition confirmed", outcome: "cause", when: "the reviewer confirmed the goal's condition in a round that stagnates against the rounds before it", to: "an analysis of the cause, then the one narrow round after it", holds: { codes: ["TASK_NOT_DONE", "VERDICT_MISSING"] } },
  { branch: "condition confirmed", outcome: "narrow", when: "the reviewer confirmed the goal's condition in a round of the result, and no round follows it", to: "the one narrow round after it, on the fixes and the filings", holds: HELD },
  { branch: "no acceptance", outcome: "acceptance", when: "the last round of the result is clean and gives no verdict of acceptance", to: "the reviewer's verdict of acceptance", holds: { codes: ["TASK_NOT_DONE", "VERDICT_MISSING"] } },
  { branch: "acceptance refused", outcome: "refused", when: "the clean verdict of acceptance of the last round does not hold for the latest record of done", to: "a verdict of acceptance that holds for it", holds: { codes: ["TASK_NOT_DONE", "TASK_HEAD_UNREVIEWED"] } },
  { branch: "clean", outcome: "clean", when: "the last round is clean, and of the result with its verdict of acceptance holding", to: "the end of the step: the version approved, or the merge", holds: { codes: ["VERDICT_MISSING", "TASK_NOT_DONE"] } },
  { branch: "ceiling", outcome: "question", when: "the ceiling of two full rounds and one narrow is spent, or the last round is a narrow one, and it did not end the step", to: "the outcome of each finding left; never another round without the owner's answer", holds: HELD },
  { branch: "stagnation", outcome: "cause", when: "the last round repeats an important class of a round compared before it, or finds no fewer important classes than the round before", to: "an analysis of the cause, then the next round the ceiling allows", holds: { codes: ["VERDICT_MISSING"] } },
  { branch: "next round", outcome: "narrow", when: "every finding of the last round has a test of its fix, or the ceiling allows no third full round", to: "a narrow round on the fixes of the last round", holds: { codes: ["FIX_UNTESTED", "TASK_NOT_DONE"] } },
  { branch: "next round", outcome: "full", when: "a finding of the last round has no test of its fix, or the ceiling allows no second narrow round", to: "the next full round", holds: HELD },
];
// An outcome a function gives that its list does not hold is an error, never a silent new transition
// (inv.transitions-listed).
export const checkTransition = (list, what, branch, outcome) => {
  if (!list.some((t) => t.branch === branch && t.outcome === outcome)) throw new Error(`${what}: the branch ${branch} gives the outcome ${outcome}, which its list of transitions does not hold (inv.transitions-listed)`);
  return outcome;
};

// The ceiling of the review of a result (rule.rounds-converge, D-210): two full rounds and one narrow, counted
// over the rounds of the step since its last end, whatever version each read. The one function every
// reader counts it by: spent once two full rounds and one narrow, or more than three rounds, were given;
// fullLeft and narrowLeft say which kind may still follow.
// ont: rule.rounds-converge
export const CEILING = { full: 2, narrow: 1 };
// The goal within which the owner allowed the outcome merge as is (D-211, his answer 1324): a task the
// configuration lists under it, while it lists it there; the writer of the answer and the outcomes offered
// read it alike (D-213).
export const ACCEPT_GOAL = "enforcement";
export const acceptTasksOf = (cfg) => (Array.isArray(cfg?.goals?.[ACCEPT_GOAL]) ? cfg.goals[ACCEPT_GOAL] : null);
export function ceilingOf(rounds) {
  const full = rounds.filter((r) => !r.narrow).length;
  const narrow = rounds.length - full;
  const fullLeft = full < CEILING.full;
  const narrowLeft = narrow < CEILING.narrow;
  return { full, narrow, fullLeft, narrowLeft, spent: (!fullLeft && !narrowLeft) || rounds.length > CEILING.full + CEILING.narrow };
}
// Whether the outcomes are due after the last round counted (D-210, D-213): the ceiling is spent, or the last
// round is a narrow one, any narrow round of the step, the one after a confirmed condition among them.
export const outcomesDue = (cap, last) => Boolean(cap) && (cap.spent || Boolean(last?.narrow));
// The one count of the rounds of the review of a result (rule.rounds-converge, D-215), which every reader of
// the next round reads, derived.next-round and the first round of a new version alike: over the rounds
// counted, every round of the step after its last end whatever version each read (tasks.mjs countedRounds),
// the ceiling at round at; whether its outcomes are due there, unless the owner lifts them for one round, lift:
// "answer", his answer to its gate, which gives the round of the kind wanted, with no ceiling for it (D-210),
// or "approval", the first round of a version after it, which his approval of that version, or his answer
// with it, gives of the kind the ceiling allows (D-213, D-214); and the
// kind of round it allows, narrow(wanted): the kind wanted while the ceiling leaves it, a full round only while
// fewer than two were given, a narrow one otherwise.
// ont: rule.rounds-converge, derived.next-round
export function stepCount(counted, at, lift = null) {
  const i = counted.indexOf(at);
  const cap = ceilingOf(i < 0 ? counted : counted.slice(0, i + 1));
  const allows = (wanted) => (wanted ? cap.narrowLeft || !cap.fullLeft : !cap.fullLeft);
  return { cap, lift, due: !lift && outcomesDue(cap, at), narrow: (wanted) => (lift === "answer" ? wanted : allows(wanted)) };
}
// Why the outcomes are due at a round, as every reader names it.
export const dueWhy = (cap, r) => (cap.spent ? `the ceiling of the review of the result is spent at ${r.file} (${cap.full} full, ${cap.narrow} narrow)` : `${r.file} is a narrow round of the review of the result and does not end the step (${cap.full} full, ${cap.narrow} narrow)`);
// The question of the outcomes after a round at the ceiling, or after a narrow round, that does not end the
// step (D-210, D-213): no round and no fixes follow; each finding left takes its outcome, a finding of the
// usual path the question to the owner at the gate of approval of work. accept: the option merge as is is
// offered, only for a task of the goal enforcement at a round at which the ceiling is spent (D-211, D-213).
export const OUTCOME_QUESTION = "a question to the owner at the gate of approval of work";
export function outcomesOf(r, why, accept = false) {
  const left = found(r).filter((x) => x.ofChange);
  const each = left.map((x) => (x.filed ? `${x.cls}: ${x.filed === "later" ? "a ticket later" : "a limitation"}, ${x.file}` : x.fixable ? `${x.cls}: usual path, ${OUTCOME_QUESTION}` : `${x.cls}: not fixable, the open gate`));
  return {
    next: "question",
    ceiling: true,
    left: left.filter((x) => !x.filed).map((x) => x.cls),
    say: `${why}: no round and no fixes follow (D-210); the outcome of each finding left of ${r.file}: ${each.join("; ")}; the owner's answer to the gate of ${r.file}, recorded with approve.mjs --kind gate --round, drops the item by a new version he approves${accept ? ", gives one more round, or, by an option tagged [accept], merges as is with the findings left in tickets later (D-211)" : " or gives one more round"}`,
  };
}
// The tickets of the outcome merge as is (D-211): a file under issues/ that holds the class word for word.
export const ticketOf = (tickets, cls) => tickets.find((t) => t.text.includes(cls))?.file ?? null;

// refused(round) says why the clean verdict of acceptance of the last round does not end the task now, or
// null (inv.acceptance-after-done): such a round does not end its step either (D-123). held(round) says
// whether an earlier round's acceptance held, for endsStep, which alone resets the comparison of rounds.
// gate is the files of the rounds of the task that hold an open gate of a finding not fixable; fixes, the
// range of fixes after the narrow round that tasks.mjs fixesRange gives (D-182).
// gatesFrom: a round before it carries the meaning `not fixable` had before D-152, a question at that
// round only, when it is the last.
// gateSince: the owner's last approval, from which a finding not fixable is a gate; since by default.
// answered: the files of the rounds whose gate the owner's answer closed, which hold no gate, the last round
// either (D-260).
// numbered: every round of the step, over which a next round takes the next free number of its kind.
// approved: the files of the rounds after which the owner approved a version, for a caller with rounds alone;
// stepNext reads none, as the window of the new version holds no round before that approval (D-215).
// windowFrom: the time of the end of the step before the last round, by tasks.mjs stepEnds (derived.step-end,
// D-187), from which the rounds are compared; without it, the last round that ended the step.
export function nextRound(stepRounds, { refused = () => null, held = () => true, since = null, gateSince = since, gate = [], answered = new Set(), fixes = null, gatesFrom = null, numbered = stepRounds, windowFrom, ceiling, accepted = new Map(), tickets = [], acceptable = false, approved = new Set() } = {}) {
  const every = byTime(stepRounds);
  const nextOf = (narrow) => Math.max(0, ...numbered.filter((r) => r.narrow === narrow).map((r) => r.number)) + 1;
  const [nextFull, nextNarrow] = [nextOf(false), nextOf(true)];
  const all = since === null ? every : every.filter((r) => r.time > since);
  const last = all.at(-1);
  const clean = last && isClean(last);
  const gated = gateSince === null ? every : every.filter((r) => r.time > gateSince);
  const gates = [...new Set([...gate, ...notFixableIn(gated.filter((r) => !isLegacy(r, gatesFrom))), ...(last ? notFixableIn([last]) : [])])].filter((f) => !answered.has(f));
  const why = clean && last.step === "result-review" && last.acceptance ? refused(last) : null;
  // Only the rounds after the last end of the step are compared, a round that ended it or the owner's
  // approval; the first round with findings after it is not stagnation.
  const window = !last ? [] : windowFrom !== undefined ? all.filter((r) => windowFrom === null || r.time > windowFrom) : all.slice(all.findLastIndex((r) => r !== last && endsStep(r, held)) + 1);
  // The last round ends the step by the one end of a step (D-153): held for the latest record of done.
  const ends = last && endsStep(last, (r) => !refused(r));
  const cond = last && last.step === "result-review" && !ends ? conditionIn(window) : null;
  // The ceiling of the review of a result (D-210), over the rounds the caller counts it by, or the window, by
  // the one count (D-215); the owner's answer to the gate of the last round, with no outcome, or his approval
  // of a version after it, lifts its outcomes for one round.
  const result = last && last.step === "result-review";
  const lift = !last ? null : approved.has(last.file) ? "approval" : answered.has(last.file) ? "answer" : null;
  const lifted = Boolean(lift);
  const count = result ? stepCount(ceiling ?? window, last, lift) : null;
  const cap = count?.cap ?? null;
  const due = Boolean(count?.due);
  // The option merge as is is offered only at a round at which the ceiling is spent, for a task of the goal
  // enforcement (D-211, D-213).
  const accept = Boolean(acceptable) && Boolean(cap?.spent);
  // The kind of a next round the ceiling allows.
  const kindOf = (narrow) => (count ? count.narrow(narrow) : narrow);
  // The outcomes of the last round, where they are due (D-210, D-213).
  const outcomes = (why = dueWhy(cap, last)) => outcomesOf(last, why, accept);
  const answer = last ? accepted.get(last.file) : null;
  const branch = {
    // Where the outcomes of the last round are due and it has findings left, the gate names with it the
    // outcome of every finding left of that round, the finding not fixable as the open gate (D-215).
    "open gate": () => {
      if (!gates.length) return null;
      const each = due && !ends && !clean ? outcomes().say : null;
      return { next: "question", gates, ...(each ? { outcomes: each } : {}), say: each ? `${gateSay(gates)}; ${each}` : gateSay(gates) };
    },
    // The owner's answer with the outcome merge as is (D-211): the findings left go to tickets later, then
    // the merge; the step ends at that round.
    "merge as is": () => {
      if (!answer || !result || ends) return null;
      const left = [...new Set(found(last).filter((x) => x.ofChange && !x.filed).map((x) => x.cls))];
      const missing = left.filter((c) => !ticketOf(tickets, c));
      const on = `the owner's answer ${answer.file} merges ${last.file} as is (D-211)`;
      if (missing.length) return { next: "tickets", missing, say: `${on}: file each finding left as a ticket later under issues/ that holds its class word for word, ${missing.map((c) => `"${c}"`).join(", ")}; then merge` };
      // The classes the answer put off: every finding of the change of that round, a filed one too, whose
      // fail in the verdicts its ticket decides, and no other (D-213).
      const classes = [...new Set(found(last).filter((x) => x.ofChange).map((x) => x.cls))];
      return { next: "clean", accepted: true, classes, tickets: [...new Set(left.map((c) => ticketOf(tickets, c)))], say: `${on}: the findings left are in their tickets later, ${[...new Set(left.map((c) => ticketOf(tickets, c)))].join(", ") || "none"}: merge` };
    },
    "no round": () => !last && (every.length ? { next: "first round", number: nextFull, say: `the owner approved a later version: work goes on under it, then full round ${nextFull}` } : { next: "first round" }),
    // After C one narrow round alone; when it does not end the step, its fixes held by tests, never a
    // question nor a round (D-182). The range is the one tasks.mjs fixesRange reads from the records; a
    // caller with rounds alone, and no records of done, gets it from the rounds.
    "condition confirmed": () => {
      if (!cond) return null;
      if (cond.after > 0) {
        const f = fixes?.narrow === last ? fixes : { c: cond.c, narrow: last, from: (last.commits ?? "").split("..").at(-1).trim() || null, acceptance: !last.acceptance ? "missing" : held(last) ? "held" : "refused", why: "refused by the records", done: null };
        // Its verdict of acceptance first, on the same result; a range of fixes recorded before D-210, which
        // a record of done ended and no answer of the owner names, reads as it did.
        if (cond.after === 1 && (f.acceptance !== "held" || (f.done && !lifted))) return afterNarrow(f);
        // The owner's answer to its gate gives one round, below; with none, the outcomes (D-210).
        if (lifted) return null;
        return outcomes(`${last.file} ${cond.after === 1 ? "is the one round after the confirmed condition" : "follows the one round after the confirmed condition"} in ${cond.c.file} and does not end the step`);
      }
      // C itself at a spent ceiling, or C a narrow round: the outcomes, never another round (D-215).
      if (due) return outcomes();
      const s = stagnates(last, window.slice(0, -1));
      const on = `the reviewer confirmed the goal's condition in ${last.file}`;
      return s
        ? { next: CAUSE, narrow: true, number: nextNarrow, classes: s.repeated, say: `${on}, and ${causeSay(s, `narrow round ${nextNarrow}, the one round after it`)}` }
        : { next: "narrow", number: nextNarrow, say: `${on}: narrow round ${nextNarrow}, the one round after it, on the fixes and the filings` };
    },
    "no acceptance": () => clean && last.step === "result-review" && !last.acceptance && { next: "acceptance", say: NO_ACCEPTANCE },
    "acceptance refused": () => why && { next: "refused", say: `the verdict of acceptance of ${last.file} is refused: ${why}; the result needs a verdict of acceptance that holds` },
    clean: () => clean && { next: "clean", say: "the step ended clean" },
    // The ceiling of the review of a result is spent, or the last round is a narrow one, and it did not end the
    // step (D-210, D-213): never another round without the owner's answer.
    ceiling: () => due && outcomes(),
    stagnation: () => {
      const s = stagnates(last, window.slice(0, -1));
      if (!s) return null;
      const narrow = kindOf(false);
      return { next: CAUSE, narrow, number: narrow ? nextNarrow : nextFull, classes: s.repeated, say: causeSay(s, narrow ? `narrow round ${nextNarrow}, the ceiling allowing no third full round` : `full round ${nextFull}`) };
    },
    "next round": () => {
      const narrow = kindOf(allTested(last));
      if (narrow) return { next: "narrow", number: nextNarrow, say: `narrow round ${nextNarrow}, ${allTested(last) ? "on the fixes of the last round" : "the ceiling allowing no third full round"}` };
      return { next: "full", number: nextFull, say: `full round ${nextFull}: ${allTested(last) ? "the ceiling allows no second narrow round" : "a finding of the last round has no test that holds its fix"}` };
    },
  };
  for (const name of BRANCHES) {
    const out = branch[name]();
    if (out) return { ...out, branch: name, outcome: checkTransition(ROUND_TRANSITIONS, "derived.next-round", name, name === "no round" && out.number ? "first round after the owner's approval" : out.next) };
  }
}

// A record of the directory of rounds that cannot be read, of any task or of none, or a late record of
// another version (tasks.mjs lateRecords), blocks every task:
// its correction is the one next action, for --task, --rounds and done.mjs alike (D-152), so that a
// record the reader drops leaves no older approval in force.
export const BLOCKED = "correct the records that cannot be read first: the one next action";
export const blockedSay = (malformed) => `${BLOCKED} (${malformed.map((m) => m.split(":")[0]).join(", ")})`;

// For each step with ten applications or more, one step of one task with its rounds taken together:
// the rounds, the tokens that are known and the findings of the change by weight (derived.step-payoff).
export const PAYOFF_AFTER = 10;
// The tokens of a round are read by its full identity, task, step, narrow or not, and number (D-169): a
// round of the review of the result and one of the statement with the same number never share their
// sums; tokensOf gives them, by default the round's own record, which round.mjs record writes from the logs.
export const roundKey = (r) => `${r.task}|${r.step}|${r.narrow ? "narrow" : "full"}|${r.number}`;
export function stepPayoff(rounds, { tokensOf = (r) => r.tokens } = {}) {
  const out = [];
  const byKey = new Map(rounds.map((r) => [roundKey(r), r]));
  for (const step of STEPS) {
    const of = [...byKey.values()].filter((r) => r.step === step).map((r) => ({ ...r, tokens: tokensOf(r) ?? { new: null, cached: null, out: null } }));
    const tasks = [...new Set(of.map((r) => r.task))];
    if (tasks.length < PAYOFF_AFTER) continue;
    // A sum of what is known, with how many rounds did not say: a count left out is never a zero.
    const sum = (k) => of.reduce((a, r) => a + (r.tokens[k] ?? 0), 0);
    const unknown = Object.fromEntries(["new", "cached", "out"].map((k) => [k, of.filter((r) => r.tokens[k] === null).length]));
    const found = of.flatMap(ofChange);
    const empty = tasks.filter((t) => !of.some((r) => r.task === t && ofChange(r).length)).length;
    out.push({
      step,
      applications: tasks.length,
      rounds: of.length,
      tokens: { new: sum("new"), cached: sum("cached"), out: sum("out"), unknown },
      important: found.filter((x) => x.weight === "important").length,
      nit: found.filter((x) => x.weight === "nit").length,
      empty,
    });
  }
  return out;
}

// --rounds keeps no logic of its own (D-152): for each task, every task any record names (tasks), the
// counts of its rounds by step, then the lines stateOf(task) gives, which the check takes from tasks.mjs
// taskState, the function --task prints, given no file: its lines of state and its one NEXT line, so the
// two cannot differ but by the file. A record that cannot be read blocks every task there too; with no
// task, the blocking line stands alone.
export function renderRounds(rounds, { tasks = [...new Set(rounds.map((r) => r.task))].sort(), stateOf = () => [], malformed = [], tokensOf } = {}) {
  const lines = [];
  for (const t of tasks) {
    for (const step of STEPS) {
      const of = rounds.filter((r) => r.task === t && r.step === step);
      if (!of.length) continue;
      const full = of.filter((r) => !r.narrow).length;
      lines.push(`ROUNDS ${t} · ${step}: ${full} full, ${of.length - full} narrow`);
    }
    lines.push(...stateOf(t));
  }
  if (malformed.length && !tasks.length) lines.push(`NEXT: ${blockedSay(malformed)}`);
  for (const p of stepPayoff(rounds, tokensOf ? { tokensOf } : {}))
    lines.push(
      `PAYOFF ${p.step}: ${p.applications} applications, ${p.rounds} rounds, tokens ` +
        ["new", "cached", "out"]
          .map((k) => `${p.tokens[k]} ${k}${p.tokens.unknown[k] ? ` (known for ${p.rounds - p.tokens.unknown[k]} of ${p.rounds} rounds)` : ""}`)
          .join(" · ") +
        `, findings of the change ${p.important} important · ${p.nit} nit, ${p.empty} applications found nothing`,
    );
  return lines.length ? lines.join("\n") : "ROUNDS: no records";
}
