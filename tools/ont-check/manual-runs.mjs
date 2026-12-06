// Verdict records (D-157): one file per verdict on a check of review or run, in the directory the
// configuration names under verdicts (earlier manualRuns). A record says which check got the verdict,
// when, on which commit, with which stamp and verdict, who gave it, who carried the check out, and where
// the evidence is; the evidence itself stays outside the repository (rule.manual-evidence-kept).
// ont: ent.manual-run, rule.records-english-in-repo, edge.manual-run.check, field.manual-run.time, field.manual-run.commit, field.manual-run.stamp, field.manual-run.verdict, field.manual-run.by, field.manual-run.performer, field.manual-run.evidence, derived.current-run
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { listFiles, OLD_PROOF, read } from "./lib.mjs";
import { stampOf } from "./docs.mjs";
import { sealed } from "./seal.mjs";

// Who wrote a verdict record (D-171): the reviewer, by --review --record, or the run of a check of run
// outside a review, by --run-record; a record without the line is the reviewer's, as before. A judged run
// of a judged check, written by judge.mjs record from the report of test:judged, is judged (D-202).
// ont: field.manual-run.origin
export const ORIGINS = ["review", "run", "judged"];

export const VERDICTS = ["pass", "fail", "not-run", "not-applicable"];
// Who carried a check out (D-157), given on a pass or a fail only.
export const PERFORMERS = ["code", "model", "agent", "person"];
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
// A time is real when it reads back as itself: 2026-99-99T99:99:99Z has the shape and is no time.
const realTime = (t) => TIME.test(t ?? "") && !Number.isNaN(Date.parse(t)) && new Date(t).toISOString().replace(".000Z", "Z") === t;
const NAME = /^(\d{8}T\d{6}Z)-(check\.[a-z0-9.-]+)-[a-z0-9]{4}\.md$/;
const compact = (t) => (t ?? "").replace(/[-:]/g, "");

// The time of the latest record of the process kept, of a round, of a task or of a verdict, by its name, which
// begins with its time, among those not after now: the writer of verdicts and the writer of a brief wait until
// the second has passed it, so that no two tables of verdicts share a name and no verdict or brief ties in order
// with a record before it (D-194). A record dated after the clock is not of this clock, and is not waited for.
export function latestRecordTime(cfg, now = new Date()) {
  const at = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  return (
    [cfg.reviewRounds?.dir, cfg.taskRecords?.dir, cfg.manualRuns?.dir]
      .filter((d) => d && existsSync(d))
      .flatMap((d) => readdirSync(d))
      .map((f) => f.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-/))
      .filter(Boolean)
      .map((m) => `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`)
      .filter((t) => t <= at)
      .sort()
      .at(-1) ?? null
  );
}

// The stamp of a record covers the check's case, its proof and the stamps of its concepts, so that a
// change to any makes the record no longer current, as a changed definition makes a doc section stale
// (D-23, D-157). A check of the approach in a project has no row here: a check of review keeps the stamp
// of its case and the IDs of its concepts, as before, and a check of run adds its proof and the hash of
// its guide's section, so that an edit of the guide stales its verdict once the copy is updated.
export const runStamp = (c, ONT, rows, checkById, notes) =>
  createHash("sha256")
    .update(
      [
        stampOf(c.id, ONT, rows, checkById, notes) ??
          (c.proof === "run" ? `${c.given}|${c.when}|${c.then}|run|${c.guide?.hash ?? ""}` : `${c.given}|${c.when}|${c.then}`),
        ...c.concepts.map((x) => stampOf(x, ONT, rows, checkById, notes) ?? x),
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 8);

// What a record may hold, since it sits in the repository (rule.records-english-in-repo, D-151): no path
// outside the repository, in every project; and, where the configuration sets records.latinOnly, as this
// repository does for its rule of English only (D-03), no letter of a script other than Latin. Each
// problem names its line, from 1, and the token that breaks the rule.
//
// By construction rather than by a pattern of what a path looks like: the line is cut into tokens, the
// target of a Markdown link whole, the rest at white space and at the marks of Markdown and quotes, an
// HTML end tag such as </svg> dropped first. A token is then one of: a URL of the web, http or https,
// which is allowed; a URL of any other scheme, file: or another, which names something on one machine
// and is outside; an absolute path, /x, ~/x, C:\x, C:/x or \\server; or a relative path, which must not
// leave the repository by "..". A token without a slash or a backslash is a word, a commit range such
// as main..HEAD included.
// ont: rule.records-english-in-repo
const NOT_LATIN = /[^\P{L}\p{Script=Latin}]/u;
// Strict, and simple on purpose (D-151): the check does not read Markdown or find where words end beyond
// one rule. A line loses its web URLs and its HTML end tags; then it is refused for
// - a prefix that names something on a machine, anywhere: /home/, /Users/, /root/, /tmp/, /var/, /etc/,
//   /mnt/, /opt/, ~/, C:\ or C:/ (any drive), \\server, file:, mailto:;
// - an absolute path or a URL of another scheme where no letter or digit stands before it, so that a
//   mark, a quote, an emoji or an underscore before a slash starts a path;
// - any ".." next to a slash: a path in a record is written as the repository's own, normalised.
// A false refusal, such as docs/../x for docs/x, or a path after a combining mark, is the cost, and is
// recorded in docs/limitations.md; a path let through would be the worse error.
const WEB_URL = /\bhttps?:\/\/[^\s<>`"'|,;()\[\]]+/gi;
const END_TAG = /<\/[A-Za-z][A-Za-z0-9-]*>/g;
const LOCAL_PREFIX = /(\/(?:home|Users|root|tmp|var|etc|mnt|opt)\/|~\/|[A-Za-z]:[\\/]|\\\\[^\s\\]|(?<![\p{L}\p{N}])(?:file|mailto):)/giu;
// A URL of another scheme has a slash or an @ anywhere after its colon, as app:x/y or app:x@y.
const ABSOLUTE = /(?<![\p{L}\p{N}.~-])(\/[^\s/]|(?!https?:)[a-z][a-z0-9+.-]*:[^\s:]*[\/@])/giu;
// The target of a Markdown link or autolink with a scheme other than http and https, such as (about:config), names
// a place on a machine whatever follows its colon.
// The same in an autolink, <about:config>.
const LINK_SCHEME = /\]\(\s*<?((?!https?:)[a-z][a-z0-9+.-]*:)/giu;
const AUTOLINK_SCHEME = /<((?!https?:)[a-z][a-z0-9+.-]*:)[^\s<>]*>/giu;
const UP = /(?:^|[^.])(\.\.[\\/]|[\\/]\.\.(?![^\s\\/.]))/gu;
const wordAt = (line, i) => line.slice(i).match(/^[^\s<>`"'|,;()\[\]*]+/)?.[0] ?? line.slice(i, i + 20);
export function outsideRecord(text, from = 1, { latinOnly = false } = {}) {
  const problems = [];
  text.split("\n").forEach((line, i) => {
    const at = `line ${i + from}`;
    const plain = line.replace(WEB_URL, " ").replace(END_TAG, " ");
    if (latinOnly) {
      const letter = plain.match(NOT_LATIN);
      if (letter) problems.push(`${at}: the letter ${letter[0]} is not English text`);
    }
    const named = new Set();
    const name = (start, what) => {
      // The word the match is in, from its start, to name it in the refusal.
      let s0 = start;
      while (s0 > 0 && !/[\s<>`"'|,;()\[\]*]/.test(plain[s0 - 1])) s0--;
      const w = wordAt(plain, s0).replace(/[.:!?]+$/, "");
      if (!named.has(w)) problems.push(`${at}: ${w} ${what}`), named.add(w);
    };
    for (const m of plain.matchAll(LOCAL_PREFIX)) name(m.index, "is a path outside the repository");
    for (const m of plain.matchAll(ABSOLUTE)) name(m.index, "is a path outside the repository");
    for (const m of line.matchAll(LINK_SCHEME)) name(m.index + m[0].length - m[1].length, "is a link outside the repository");
    for (const m of line.matchAll(AUTOLINK_SCHEME)) name(m.index + 1, "is a link outside the repository");
    for (const m of plain.matchAll(UP)) name(m.index + m[0].length - m[1].length, "leaves the repository, or may: write the path from the repository's root, without ..");
  });
  return problems;
}

// Every record of the directory, with what is wrong with it.
export const parseRuns = (dir, known, opts = {}) => parseRunTexts(listFiles(dir, /\.md$/).map((f) => ({ name: basename(f), text: read(f) })), known, opts);
// Every record given by its file's name and text, as a tree of Git holds them (D-202), with what is wrong
// with it.
export function parseRunTexts(entries, known, opts = {}) {
  const runs = [];
  const malformed = [];
  for (const { name: f, text } of entries) {
    const pairs = text
      .split("\n")
      .map((l) => l.match(/^(Seal|Check|Time|Commit|Base|Stamp|Verdict|By|Performer|Way|Evidence|Class|Carried|Origin):\s*(.*?)\s*$/))
      .filter(Boolean)
      .map((m) => [m[1].toLowerCase(), m[2].replace(/^`|`$/g, "")]);
    const fields = Object.fromEntries(pairs);
    const repeated = [...new Set(pairs.map(([k]) => k).filter((k, i, a) => a.indexOf(k) !== i))];
    const name = basename(f);
    const named = name.match(NAME);
    const wrong = [
      repeated.length && `${repeated.join(", ")} given more than once`,
      !known.has(fields.check) && `unknown check ${fields.check ?? "(none)"}`,
      !VERDICTS.includes(fields.verdict) && `verdict ${fields.verdict ?? "(none)"} is not one of ${VERDICTS.join(", ")}`,
      !realTime(fields.time) && `time ${fields.time ?? "(none)"} is not a UTC time to the second, such as 2026-11-05T14:30:00Z`,
      !fields.commit && "no commit",
      !fields.stamp && "no stamp",
      !fields.by && "no author",
      fields.performer !== undefined && !PERFORMERS.includes(fields.performer) && `performer ${fields.performer || "(none)"} is not one of ${PERFORMERS.join(", ")}`,
      // No one carried out a not-run or a not-applicable; a person who did is named in the evidence (D-157).
      // ont: inv.manual-runs-well-formed
      fields.performer !== undefined && VERDICTS.includes(fields.verdict) && fields.verdict !== "pass" && fields.verdict !== "fail" && `a performer is given on a pass or a fail only, not on ${fields.verdict}`,
      fields.performer === "person" && !fields.evidence && "performer person without the evidence that names the person",
      // The way of a run, on a pass or a fail only (D-240).
      // ont: field.manual-run.way
      fields.way !== undefined && !WAYS.includes(fields.way) && `way ${fields.way || "(none)"} is not one of ${WAYS.join(", ")}`,
      fields.way !== undefined && WAYS.includes(fields.way) && VERDICTS.includes(fields.verdict) && fields.verdict !== "pass" && fields.verdict !== "fail" && `a way is given on a pass or a fail only, not on ${fields.verdict}`,
      fields.origin !== undefined && !ORIGINS.includes(fields.origin) && `origin ${fields.origin || "(none)"} is not review, run or judged`,
      fields.origin === "judged" && !/^[0-9a-f]{40}$/.test(fields.commit ?? "") && `a record of a judged run names the commit ${fields.commit ?? "(none)"}, not a full commit: a judged run is made on a committed state`,
      fields.origin === "run" && !/^[0-9a-f]{7,40}$/.test(fields.commit ?? "") && `a record of a run outside a review names the commit ${fields.commit ?? "(none)"}, not a commit: a run is made on a committed state`,
      !named && "the name is not <UTC time>-<check>-<4 characters>.md, such as 20261105T143000Z-check.loan.overdue-in-real-time-k3f9.md",
      named && (named[2] !== fields.check || named[1] !== compact(fields.time)) && "the name does not match the record's check and time",
      ...outsideRecord(text, 1, opts),
    ].filter(Boolean);
    if (wrong.length) malformed.push(`${name}: ${wrong.join("; ")}`);
    // The screens a record of a judged run names, one line Screen: <view> · <state> · <capture> · <hash of its
    // output> for each view of its check (field.manual-run.screen, D-261).
    // ont: field.manual-run.screen
    else runs.push({ file: name, ...fields, origin: fields.origin ?? "review", screens: [...text.matchAll(/^Screen:[ \t]*(\S+) · (\S+) · (\S+) · ([0-9a-f]{64})\s*$/gm)].map((m) => ({ view: m[1], state: m[2], capture: m[3], output: m[4] })) });
  }
  const seen = new Map();
  const ambiguous = [];
  for (const r of runs) {
    const key = `${r.check}|${r.time}|${r.by}`;
    if (seen.has(key)) ambiguous.push(`${seen.get(key)} and ${r.file}: ${r.check} at ${r.time} by ${r.by}`);
    else seen.set(key, r.file);
  }
  return { runs, malformed, ambiguous };
}

// The current run of a check: its latest run, by time and then by file name, whose verdict is pass or
// fail and whose stamp is the check's stamp now, or one that held(run) says a range of fixes holds, its
// stamp changed by a fix of the range (rule.fixes-held-by-tests, D-165). not-run and not-applicable are
// not runs.
// ont: rule.fixes-held-by-tests
// A record of a run outside a review, Origin: run, is current only while fresh(run) holds: no file outside
// the directories of records of the process changed since its commit, in a commit or in the working copy
// (D-171), so that a change of the mockup or of the map, whatever the stamp says, makes it no longer current.
// The checks of run due (derived.run-due, D-202): each check of run whose latest record at its stamp now,
// carried records aside, is not-run, named with that record; the one function of the full check and of the
// evidence of a release (derived.release-evidence, D-261).
// ont: derived.run-due
export const runsDue = ({ runs, checks, stampFor }) =>
  checks
    .filter((c) => c.proof === "run")
    .map((c) => [c, runs.filter((r) => r.check === c.id && r.stamp === stampFor(c) && !r.carried).sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file)).at(-1)])
    .filter(([, r]) => r?.verdict === "not-run")
    .map(([c, r]) => `${c.id} (${r.file})`);
export const currentRun = (runs, id, stamp, held = () => false, fresh = () => true) =>
  runs
    .filter((r) => r.check === id && (r.stamp === stamp || held(r)) && (r.verdict === "pass" || r.verdict === "fail") && (r.origin !== "run" || fresh(r)))
    .sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file))
    .at(-1);

// The records of a review, from the reviewer's table of verdicts (D-100). A row reads
// | check.id | verdict | evidence |, or | check.id | verdict | evidence | performer | where the project gave
// the run to someone else than the agent (D-157), where the verdict is one of VERDICTS, written with a
// hyphen as a record writes it or with a space as the skill says it, `not run`, or `carried`; a pipe of
// Markdown escaped in a cell, \|, is part of the cell; and a carried
// verdict gives the file of the record it carries and, after " · ", the files the reviewer read for it,
// none of which may have changed since the record's commit (D-95); a `By:` line names the reviewer. A record is written for each new verdict and none for a carried one. The table is refused
// whole when a check is not listed, is given twice, a listed check has neither, a carried record is
// not of its check or not at its stamp now, carries a not-run or a not-applicable with no reason of its own,
// or the check of errors in code or of the analysis of the cause is carried.
// A fail names the classes of its findings, each in square brackets at the start of its evidence, which
// the record keeps on Class:, separated by " · "; a not-run and a not-applicable give their reason in the
// evidence; and a carry the table passes writes a record of its own on the commit of the review, with the
// carried record's verdict and class and the file it carries on Carried:, so that a verdict of an earlier
// result reaches that commit only by a carry checked here; and each record names on Base: the base of the
// diff it was given on, so that the one issue after the narrow round is held only by verdicts given on its
// own diff, from the narrow round's commit (D-187).
// ont: action.record-verdicts, field.manual-run.class, field.manual-run.carried, field.manual-run.base
export const CLASS_SEP = " · ";
export const classesOf = (evidence) => {
  const out = [];
  let rest = String(evidence ?? "");
  for (let m; (m = rest.match(/^\s*\[([^\]]+)\]/)); rest = rest.slice(m[0].length)) if (m[1].trim()) out.push(m[1].trim());
  return out;
};
export const CODE_CHECK = "check.agent-rules.code-reviewed-for-errors";
// The check of the analysis of the cause reads the analysis the round's Cause: names, a file outside the
// repository that neither a stamp nor the files of the tree cover; like the check of errors in code it is
// never carried, and its verdict is given in the round whose Cause: it decides (rule.round-verdicts, D-192).
export const CAUSE_CHECK = "check.review-round.redesign-after-stagnation";
export const NEVER_CARRIED = new Map([
  [CODE_CHECK, "the check of errors in code reads every new diff and is never carried"],
  [CAUSE_CHECK, "the check of the analysis of the cause reads the analysis its round's Cause: names, which no stamp and no file of the tree covers, and is never carried"],
]);
// The reason a record of a not-run or a not-applicable gives of its own: the evidence of a record given
// directly; for a carry, the reason of the record it carries, followed through carries, since a carry's own
// evidence is the citation of what it carries and of the files read, never a reason (D-192). Empty when none.
export function reasonOf(run, runs, depth = 0) {
  if (!run) return "";
  if (!run.carried) return String(run.evidence ?? "").trim();
  if (depth > 40) return "";
  return reasonOf(runs.find((x) => x.file === run.carried), runs, depth + 1);
}
const abstains = (v) => v === "not-run" || v === "not-applicable";

// How a check of run was carried out, on a pass or a fail of one (D-240): on the working product, in the
// mockup, or blind, by a fresh reader without context.
// ont: field.manual-run.way
export const WAYS = ["product", "mockup", "blind"];
// A check of run, and one of the earlier proof, which the rule holds as one of run (D-240).
export const runHeld = (check) => check?.proof === "run" || check?.proof === OLD_PROOF;
// Evidence that speaks of a reading of the code, the diff, the source or the repository, or of a part not
// touched: no run, whatever else it names (rule.unreachable-reported). The words are a second signal beside
// the form, the way and the place of the evidence, which hold it.
const READING = /\b(?:read|reading|re-read|reread)\b[^.;]*?\b(?:code|diff|source|repository|repo|change|changes|files?)\b|\bnot\s+touched\b|\buntouched\b/i;
// A path of the repository, relative, by a folder or by the extension of a file of text or code.
const REPO_PATH = /(?<![\w/:.~-])(?:[\w.-]+\/)+[\w.-]*\w|(?<![\w/.-])[\w-]+\.(?:md|mjs|cjs|js|json|ts|tsx|html|css|yml|yaml)\b/;
// The date of a run, by its day or by the compact UTC time of a record.
const RUN_DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{8}T\d{6}Z\b/;
const WEB = /\bhttps?:\/\/[^\s<>`"'|,;()\[\]]+/gi;
// Why a verdict does not show its run, or null (inv.run-verdict-shows-run, D-240): the one function the
// writer of the table, --run-record and the guard read. A way is given on a pass or a fail of a check of run
// only, and is one of WAYS; a pass or a fail of a check of run names its way, and its
// evidence, after the classes of a fail, names the place outside the repository where the evidence of the run
// is kept, a URL of the web or words with the check's ID and the date, and speaks of no reading and no part
// not touched (rule.manual-evidence-kept, rule.unreachable-reported). The writers hold it on every record they
// write; only the guard reads the configuration at the base, to read the records of a base before the rule as before.
// ont: inv.run-verdict-shows-run, rule.unreachable-reported, rule.manual-evidence-kept
export function runShownWhy({ check, verdict, way, evidence }) {
  const held = runHeld(check);
  const judged = verdict === "pass" || verdict === "fail";
  if (way) {
    if (!WAYS.includes(way)) return `way ${way} is not one of ${WAYS.join(", ")}`;
    if (!held || !judged) return "a way is given on a pass or a fail of a check of run only";
  }
  if (!held || !judged) return null;
  if (!way) return `a ${verdict} of a check of run with no way of its run: give one of ${WAYS.join(", ")}, for a run on the working product, in the mockup or blind; a check of run not carried out again is carried, or given not-run with its reason`;
  const text = String(evidence ?? "").replace(/^(?:\s*\[[^\]]*\])+/, "").trim();
  if (!text) return `a ${verdict} of a check of run with no evidence of its run: name where it is kept outside the repository`;
  if (READING.test(text)) return "its evidence speaks of a reading of the code, the diff or the repository, or of a part not touched, which is no run: carry a record that shows its run, or give not-run with its reason";
  const urls = text.match(WEB) ?? [];
  const rest = text.replace(WEB, " ");
  if (REPO_PATH.test(rest)) return "its evidence names a path of the repository, which is no place of the evidence of a run: name where it is kept outside the repository";
  if (!urls.length && !(rest.includes(check.id) && RUN_DATE.test(rest))) return "its evidence names no place of the evidence of its run outside the repository: a URL of the web, or words that hold the check's ID and the date of the run";
  return null;
}
// The record a carry rests on, followed through carries (D-240), as reasonOf follows the reason (D-192).
export function originOf(run, runs, depth = 0) {
  if (!run?.carried || depth > 40) return run;
  const of = runs.find((x) => x.file === run.carried);
  return of ? originOf(of, runs, depth + 1) : run;
}
// A cell of a row: anything but a pipe, an escaped one included; read without its escapes and backticks.
const CELL = String.raw`(?:\\.|[^|\\])*?`;
const cell = (x) => (x ?? "").replace(/\\\|/g, "|").replace(/^`|`$/g, "");
// runFresh(run) gives why a record of a run outside a review cannot be carried, or null (D-171): it is
// carried as a verdict of the reviewer only when its stamp is the check's, its commit is committed, and no
// file outside the directories of records changed between it and the head of the review, nor differs in
// the working copy; the files read are not asked for, since the rule is stricter than they are.
export function recordVerdicts({ text, listed, runs, base = null, stamp, commit, now, changedSince = () => [], runFresh = () => "the run cannot be compared", source = "the table", latinOnly = false, unlisted = () => "" }) {
  // The reviewer is named on the By: line itself; a value on the next line is no value (D-151).
  const by = text.match(/^By:[ \t]*(\S.*?)[ \t]*$/m)?.[1];
  const lines = text.split("\n");
  const rows = lines
    .map((l) => l.match(new RegExp(`^\\|\\s*\`?(check\\.[a-z0-9.-]+)\`?\\s*\\|\\s*([a-z]+(?:[ -][a-z]+)?)\\s*\\|\\s*(${CELL})\\s*\\|(?:\\s*(${CELL})\\s*\\|(?:\\s*(${CELL})\\s*\\|)?)?\\s*$`)))
    .filter(Boolean)
    // The fifth cell, after the performer, which may be empty, is the way of a run (D-240).
    .map((m) => ({ check: m[1], verdict: m[2].replace(" ", "-"), evidence: cell(m[3]), performer: cell(m[4]), way: cell(m[5]) }));
  const problems = [];
  if (!by) problems.push("no By: line naming the reviewer");
  // What the records would hold, the By: line and the rows, is read as a record is (D-151).
  lines.forEach((l, i) => {
    if (/^By:/.test(l) || /^\|\s*`?check\./.test(l)) problems.push(...outsideRecord(l, i + 1, { latinOnly }).map((p) => `${source}: ${p}`));
  });
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.check)) problems.push(`${r.check}: given twice`);
    seen.add(r.check);
    const c = listed.get(r.check);
    if (!c) {
      problems.push(`${r.check}: not a check the review lists${unlisted(r.check)}`);
      continue;
    }
    // Who carried the check out, on a pass or a fail only: no one carried out a not-run (D-157).
    if (r.performer && !PERFORMERS.includes(r.performer)) problems.push(`${r.check}: performer ${r.performer} is not one of ${PERFORMERS.join(", ")}`);
    else if (r.performer && r.verdict !== "pass" && r.verdict !== "fail") problems.push(`${r.check}: a performer is given on a pass or a fail only, not on ${r.verdict}`);
    else if (r.performer === "person" && !r.evidence) problems.push(`${r.check}: performer person without the evidence that names the person`);
    if (r.verdict === "carried") {
      const [file, read = ""] = r.evidence.split("·").map((x) => x.trim());
      const files = read.split(",").map((x) => x.trim()).filter(Boolean);
      const run = runs.find((x) => x.file === file);
      if (NEVER_CARRIED.has(r.check)) problems.push(`${r.check}: ${NEVER_CARRIED.get(r.check)}`);
      else if (!run) problems.push(`${r.check}: carries ${file || "(no record)"}, which is no record of a run`);
      else if (run.check !== r.check) problems.push(`${r.check}: carries ${file}, a record of ${run.check}`);
      // A carried abstention keeps the reason of the record it carries; one with none of its own is given
      // again, with its reason (D-192).
      else if (abstains(run.verdict) && !reasonOf(run, runs)) problems.push(`${r.check}: carries ${file}, a ${run.verdict} without its reason of its own, which a carry cannot give: give the verdict again with its reason`);
      else if (run.stamp !== stamp(c)) problems.push(`${r.check}: carries ${file}, given at stamp ${run.stamp}, and the check's stamp is now ${stamp(c)}`);
      // A carry shows its run by the record it rests on; one written without a way, before the rule, is read
      // as before (D-240).
      else if (r.way) problems.push(`${r.check}: a carry gives no way of its own: it has the way of the record it carries`);
      else if (originOf(run, runs).way && runShownWhy({ check: c, verdict: run.verdict, way: originOf(run, runs).way, evidence: originOf(run, runs).evidence })) problems.push(`${r.check}: carries ${file}, whose run is not shown: ${runShownWhy({ check: c, verdict: run.verdict, way: originOf(run, runs).way, evidence: originOf(run, runs).evidence })}`);
      else if (run.origin === "run") {
        const why = runFresh(run);
        if (why) problems.push(`${r.check}: carries ${file}, a run outside a review, and ${why}`);
      } else if (!files.length) problems.push(`${r.check}: carries ${file} without the files read for it`);
      // A verdict given on changes not yet committed read files no commit holds, so nothing can show they
      // are the same now; it is given again.
      else if (/\+working-tree$/.test(run.commit)) problems.push(`${r.check}: carries ${file}, given on uncommitted changes (${run.commit}), which no commit holds to compare with`);
      else {
        const changed = changedSince(run.commit, files);
        if (changed.length) problems.push(`${r.check}: carries ${file}, and ${changed.join(", ")} changed since its commit ${run.commit}`);
      }
    } else if (!VERDICTS.includes(r.verdict)) problems.push(`${r.check}: verdict ${r.verdict} is not one of ${[...VERDICTS, "carried"].join(", ")}`);
    else if (r.verdict === "fail" && !classesOf(r.evidence).length) problems.push(`${r.check}: a fail names no class of its findings: begin its evidence with each class in square brackets, such as [missing test]`);
    else if (abstains(r.verdict) && !r.evidence.trim()) problems.push(`${r.check}: a ${r.verdict} without its reason in the evidence`);
    if (r.verdict !== "carried" && VERDICTS.includes(r.verdict)) {
      const why = runShownWhy({ check: c, verdict: r.verdict, way: r.way, evidence: r.evidence });
      if (why) problems.push(`${r.check}: ${why}`);
    }
  }
  for (const id of listed.keys()) if (!seen.has(id)) problems.push(`${id}: listed, with neither a new verdict nor a carried one`);
  if (problems.length) return { problems, records: [], carried: 0 };
  const time = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  const records = rows.map((r) => {
    const tail = createHash("sha256").update(`${r.check}|${time}|${by}`).digest("hex").replace(/[^a-z]/g, "").slice(0, 4).padEnd(4, "x");
    // A carry: the verdict, the performer and the class of the record it carries (D-187).
    const of = r.verdict === "carried" ? runs.find((x) => x.file === r.evidence.split("·")[0].trim()) : null;
    const verdict = of ? of.verdict : r.verdict;
    const performer = of ? of.performer : r.performer;
    const way = of ? of.way : r.way;
    const cls = of ? (of.class ? of.class.split(CLASS_SEP) : []) : verdict === "fail" ? classesOf(r.evidence) : [];
    return {
      file: `${compact(time)}-${r.check}-${tail}.md`,
      // Written with its seal and Origin: review (D-167, D-171).
      text: sealed([`Check: ${r.check}`, `Time: ${time}`, `Commit: ${commit}`, ...(base ? [`Base: ${base}`] : []), `Stamp: ${stamp(listed.get(r.check))}`, `Verdict: ${verdict}`, `By: ${by}`, ...(verdict === "pass" || verdict === "fail" ? [`Performer: ${performer || "agent"}`] : []), ...(way && (verdict === "pass" || verdict === "fail") ? [`Way: ${way}`] : []), ...(r.evidence ? [`Evidence: ${r.evidence}`] : []), ...(cls.length ? [`Class: ${cls.join(CLASS_SEP)}`] : []), ...(of ? [`Carried: ${of.file}`] : []), "Origin: review", ""].join("\n")),
    };
  });
  return { problems, records, carried: rows.filter((r) => r.verdict === "carried").length };
}
