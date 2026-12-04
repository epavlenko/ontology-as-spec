// The checks to review for a change (D-155): the checks of review and of run of the project whose
// concepts the change touches, a check of run also when a changed section of its run guide names it,
// and the checks of review and of run of the approach for the kinds of artifact it touches, with its
// checks of run whose guide changed when the copy of approach.json changes. A check still manual is
// listed with the checks of review. A reviewer that did not write the change gives each of them a
// verdict (skills/change-review). A brief kept in the working copy that carries Cause:, of a round
// briefed after stagnation, lists the check of the analysis of the cause whatever the change touches, the
// project's where its catalogue has it and else the approach's, since the skill asks for its verdict (D-184).
// A project the configuration names under external with its own configuration beside its ontology, as the
// example and the templates in the approach, has its changed files read by that configuration too, and some
// checks are listed by name for the part of an artifact they concern (D-202).
// ont: derived.review-checks, field.agent-rules.text-checks
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readlinkSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { pendingBriefs } from "./briefs.mjs";
import { parseAnchors } from "./docs.mjs";
import { APPROACH_FILE, TEXT_KEY, backtickIds, codeNames, gitEnv, loadConfig, parseChecks, parseGlossary, parseImplemented, parseObligationRecords, readApproach, untested } from "./lib.mjs";

// Sections of the approach's catalogue whose checks of review and run concern each kind of artifact.
export const KIND_SECTIONS = {
  ontology: ["Concept"],
  decisions: ["Decision"],
  catalogue: ["Check"],
  code: ["Implementation row"],
  mockup: ["Mockup element", "Map row"],
  tests: ["Test", "Check"],
  docs: ["Doc section"],
  tickets: ["Ticket"],
  "agent rules": ["Agent rules"],
  // A record of a product's release goes to its section, whose check of run says its reviewer verified it
  // (rule.intact-is-not-run, issue 12, D-261).
  releases: ["Product release"],
};
// Checks of the Concept section that concern the code rather than the rows (D-73).
// The check of errors and security in code goes with every change of code too (D-81).
const CODE_CONCEPT_CHECKS = ["check.concept.code-from-ontology", "check.concept.ontology-changed-first", "check.agent-rules.code-reviewed-for-errors"];
// Checks of the Check section that concern a judge or the screens (D-98): listed only when the change
// touches a judge, its verdicts, a judged check, a view or a screen, or when what a file is cannot be told.
const JUDGE_CHECKS = ["check.check.judge-sees-the-check", "check.check.verdict-kept"];
const SCREEN_CHECKS = ["check.check.view-states-judged", "check.check.screens-outside"];
const SCREEN_FILE = /\.(?:png|jpe?g|gif|webp|svg)$/i;
// Checks listed by name for the part of an artifact they concern, beside the sections of its kinds (D-202): a
// change of the implementation table of an ontology, of its known divergences, of an ontology, where a rule may
// need its reason, a value its entry and a target may be dropped, of a ticket, which may put work off, of a
// section of the page of profiles (the page whose anchors name ent.profile), and, where the oracle is on, of the
// ontology, of the adapter, or of code or a test that names the oracle or its comparison, with the review of the
// writes of a form (D-202).
const IMPLEMENTATION_TABLE_CHECKS = ["check.implementation-row.true", "check.implementation-row.updated-with-code"];
const DIVERGENCE_CHECKS = ["check.divergence.only-contradictions", "check.divergence.becomes-work"];
const ONTOLOGY_DECISION_CHECKS = ["check.decision.cited-where-arbitrary", "check.decision.deferral-returns", "check.decision.number-by-role"];
const TICKET_DECISION_CHECKS = ["check.decision.deferral-returns"];
// A change of meaning, of a definition row, of a note under a table of the glossary or of a row of the catalogue, of
// the project or of a project under external: the check that one resting on a choice has its entry, so that the gate
// of verdicts holds a change of meaning made with only a line of the history (inv.meaning-change-decided, D-270).
export const MEANING_CHECKS = ["check.decision.meaning-change-decided"];
const glossaryNotes = (md) => {
  try {
    return JSON.stringify([...parseGlossary(md).notes]);
  } catch {
    return md;
  }
};
const PROFILE_CHECKS = ["check.profile.requires-checkable"];
const MOCKUP_TARGET_CHECKS = ["check.mockup-element.one-plain-mockup"];
const VALUE_CHECKS = ["check.agent-rules.value-checked-against-source"];
const ORACLE_CHECKS = ["check.formal-form.code-compared", "check.formal-form.not-the-product", "check.formal-form.writes-reviewed"];
// A change of a release record, an entry of the protocol's releases.md or a record of a product's release, lists
// the check of the blind walk, required before a release and recorded by its verdict (rule.walk-before-release,
// D-260).
const WALK_CHECKS = ["check.divergence.walk-blind"];
const CODE_FILE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|sh)$/;
// The check whose verdict the reviewer of a round briefed after stagnation gives on the analysis (D-184).
export const CAUSE_CHECK = "check.review-round.redesign-after-stagnation";
// The checks of review the repository of the approach lists by the step a change takes, an event of its diff,
// beside the concepts it touches (D-291): a new mechanism, a deferral, a question for the owner, a value with
// its source, and a change of a task, whose reviewer is not its writer.
// ont: rule.mechanism-decided, rule.deferral-returns, rule.question-as-tentative, rule.run-settles-question, rule.value-checked-against-source, rule.start-from-ids, action.critique-change
export const MECHANISM_CHECK = "check.merge-gate.mechanism-decided";
const DEFERRAL_CHECK = "check.decision.deferral-returns";
const QUESTION_CHECK = "check.decision.question-as-tentative";
const RUN_CHECK = "check.decision.run-settles-question";
export const CRITIQUE_CHECK = "check.agent-rules.critique-change";
export const TASK_CHECKS = ["check.agent-rules.start-from-ids", CRITIQUE_CHECK];
const DEFER_HEADING = /\b(?:out of scope|limitations?|deferred|put off)\b/i;
const QUESTION_HEADING = /\bopen questions?\b/i;
const SOURCED = /^\s*(?:[-*]\s*)?Source:|\]\(https?:\/\/|<https?:\/\//;
const RULE_CLASSES = /^(?:rule|inv|action)\./;
// The code of a source file as its tokens, its comments taken out and each string literal replaced by "S<n>",
// with the strings by n (D-291, result rounds 1 and 2): a diagnostic is read from the code alone, so that a
// comment, or a string that only shows an example, adds none; and from its tokens, joined by one space, so that
// spaces, line breaks or comments between them change none. A token is a run of letters, digits, _ and $, a
// string, a regular expression literal of JavaScript, whole, or any other character. Comments are // and /* */
// in a file of JavaScript and its kin, # in one of Python, Ruby or the shell.
const HASH_COMMENTS = /\.(?:py|rb|sh)$/;
export function sourceCode(text, file = "") {
  const hash = HASH_COMMENTS.test(file);
  const strings = [];
  const tokens = [];
  let i = 0;
  // The last character of the code before a slash, which tells a regular expression from a division.
  let prev = "";
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (!hash && c === "/" && next === "/") {
      while (i < n && text[i] !== "\n") i++;
      continue;
    }
    if (!hash && c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    if (hash && c === "#") {
      while (i < n && text[i] !== "\n") i++;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const triple = hash && text.startsWith(c.repeat(3), i);
      const close = triple ? c.repeat(3) : c;
      let j = i + close.length;
      let body = "";
      while (j < n && !text.startsWith(close, j) && (c === "`" || triple || text[j] !== "\n")) {
        if (text[j] === "\\" && j + 1 < n) {
          body += text.slice(j, j + 2);
          j += 2;
        } else body += text[j++];
      }
      strings.push(body);
      tokens.push(`"S${strings.length - 1}"`);
      i = j + close.length;
      prev = '"';
      continue;
    }
    if (!hash && c === "/" && (prev === "" || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev))) {
      let j = i + 1;
      let inClass = false;
      while (j < n && text[j] !== "\n") {
        if (text[j] === "\\") j += 2;
        else {
          if (text[j] === "[") inClass = true;
          else if (text[j] === "]") inClass = false;
          else if (text[j] === "/" && !inClass) break;
          j++;
        }
      }
      if (text[j] === "/") {
        j++;
        while (j < n && /[a-z]/i.test(text[j])) j++;
        tokens.push(text.slice(i, j));
        i = j;
        prev = "/";
        continue;
      }
    }
    const word = text.slice(i).match(/^[\w$]+/)?.[0];
    const token = word ?? c;
    tokens.push(token);
    prev = token.at(-1);
    i += token.length;
  }
  return { code: tokens.join(" "), strings };
}
// The diagnostics a file of the checker prints or maps to a check, read from its code (sourceCode): the label of
// a report, the pattern of a label mapped to its checks, and a code, each matched on the tokens of the code.
// A comment, a space or a string that only shows one changes none of them.
const diagnostics = (t, file = "") => {
  const { code, strings } = sourceCode(t, file);
  return new Set([
    ...[...code.matchAll(/(?<![^ ])report \( "S(\d+)"/g)].map((m) => `report ${strings[Number(m[1])]}`),
    ...[...code.matchAll(/(?<![^ ])\[ \/\^(.+?)\$\/[a-z]* , \[/g)].map((m) => `map ${m[1]}`),
    ...[...code.matchAll(/(?<![^ ])code : "S(\d+)"/g)].map((m) => strings[Number(m[1])]).filter((x) => /^[A-Z][A-Z0-9_]+$/.test(x)).map((x) => `code ${x}`),
  ]);
};
// Each line of a markdown text that is no heading, with the headings above it, nearest last.
const headed = (text) => {
  const stack = [];
  const out = [];
  for (const l of text.split("\n")) {
    const h = l.match(/^(#+)\s+(.*)$/);
    if (h) {
      while (stack.length && stack.at(-1).level >= h[1].length) stack.pop();
      stack.push({ level: h[1].length, text: h[2] });
    } else if (l.trim()) out.push({ line: l.trim(), chain: stack.map((x) => x.text) });
  }
  return out;
};
// Whether text after has a line under a heading the test takes that text before has not there.
const addedUnder = (was, is, take) => {
  const old = new Set(headed(was).filter((x) => take(x.chain)).map((x) => x.line));
  return headed(is).some((x) => take(x.chain) && !old.has(x.line));
};
// The entries of a decision log by their number, each with its text.
const entries = (text, pattern) => {
  const re = new RegExp(pattern.source, "gm");
  const at = [...text.matchAll(re)];
  return new Map(at.map((m, i) => [m[1], text.slice(m.index, at[i + 1]?.index)]));
};

const git = (cwd, ...args) => {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 26 });
  return r.status === 0 ? r.stdout : null;
};
const lines = (s) => (s ?? "").split("\n").filter(Boolean);
const isLink = (f) => {
  try {
    return lstatSync(f).isSymbolicLink();
  } catch {
    return false;
  }
};
const inDir = (f, d) => f === d || f.startsWith(d + sep);
// The text under a heading of a markdown file, up to the next heading of its level or above.
const under = (text, heading) => {
  const ls = text.split("\n");
  const at = heading ? ls.findIndex((l) => l.startsWith(heading)) : -1;
  if (at < 0) return "";
  const level = heading.match(/^#+/)?.[0].length ?? 6;
  const end = ls.findIndex((l, i) => i > at && new RegExp(`^#{1,${level}} `).test(l));
  return ls.slice(at, end < 0 ? undefined : end).join("\n");
};

// What a section explaining a concept relies on, as in the stamps of doc sections (D-23): its term,
// type, definition and the notes of its section that name it. A concept whose signature differs, or
// that is new or gone, is touched.
const signatures = (md, classes) => {
  const sig = new Map();
  if (!md) return sig;
  const { ONT, rows, notes } = parseGlossary(md);
  for (const r of rows) {
    const said = (notes.get(r.heading) ?? []).filter((l) => l.includes(`\`${r.id}\``));
    sig.set(r.id, [ONT[r.id].name, r.type ?? "", ONT[r.id].def, ...said].join("|"));
  }
  return sig;
};
const changedKeys = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));

// The sections of a doc page by their anchor: the text from one anchor to the next. Two sections of a
// page may explain the same concepts, so each key also counts which of them it is.
const docSections = (text) => {
  const anchors = parseAnchors(text);
  const seen = new Map();
  return new Map(
    anchors.map((a, i) => {
      const ids = a.refs.map((r) => r.id).sort().join(",");
      seen.set(ids, (seen.get(ids) ?? 0) + 1);
      return [`${ids}#${seen.get(ids)}`, text.slice(a.index + a.raw.length, anchors[i + 1]?.index).trim()];
    }),
  );
};

// The words of a line, for the place of an obligation whose text changed on the base since the audit.
const words = (l) => new Set(l.toLowerCase().match(/[a-z0-9]+/g) ?? []);
const likeness = (a, b) => {
  const [x, y] = [words(a), words(b)];
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both || 1);
};
// The line of a text that is an obligation's, by its text: the same line, or else the most like it, at least
// two thirds of their words shared; null when the text holds none.
export function obligationPlace(text, obligation) {
  const ls = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (ls.includes(obligation)) return obligation;
  const best = ls.map((l) => [l, likeness(l, obligation)]).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 2 / 3 ? best[0] : null;
}

export function reviewChange({ cfg, base, checks, approachChecks, implRows, ids, approachFile = APPROACH_FILE, briefs = pendingBriefs(cfg.base), within = null }) {
  const top = git(cfg.base, "rev-parse", "--show-toplevel")?.trim();
  if (!top) return { error: "--review needs a git repository" };
  if (git(top, "rev-parse", "--verify", "--quiet", `${base}^{commit}`) === null) return { error: `--review: no commit ${base}` };
  const changed = [
    ...new Set([...lines(git(top, "diff", "--name-only", base, "--")), ...lines(git(top, "ls-files", "--others", "--exclude-standard"))]),
  ]
    .map((f) => resolve(top, f))
    // The verdict records are the review's own result, not part of the change it reviews (D-82); so are the
    // records of the task, of done, fixes and gate changes, which no reviewer reads as the change (D-187).
    .filter((f) => !(cfg.manualRuns && inDir(f, cfg.manualRuns.dir)) && !(cfg.reviewRounds && inDir(f, cfg.reviewRounds.dir)) && !(cfg.taskRecords && inDir(f, cfg.taskRecords.dir)))
    // A project read for another, by its own configuration, reads only its own files.
    .filter((f) => !within || inDir(f, within));
  const before = (f) => git(top, "show", `${base}:${relative(top, f).split(sep).join("/")}`) ?? "";
  // A link of the tree is read as Git keeps it, its target's name, never followed out of the tree (D-187).
  const now = (f) => (!existsSync(f) && !isLink(f) ? "" : isLink(f) ? readlinkSync(f) : readFileSync(f, "utf8"));
  const diffLines = (f) =>
    lines(git(top, "diff", base, "--", relative(top, f)))
      .filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l))
      .join("\n");
  const touched = new Set();
  const kinds = new Set();
  const add = (xs) => xs.forEach((x) => touched.add(x));
  const own = new Set([cfg.ontology, cfg.checks?.file, cfg.decisions?.file, cfg.map?.file].filter(Boolean));
  let judged = false;
  // The approach's checks of run whose guide's hash the change of the copy of approach.json changes.
  const guideChanged = new Set();
  // The IDs a changed section of a run guide names: a check of run is listed by them, and not by a
  // section of an ordinary doc set that is anchored to it.
  const inGuide = new Set();
  let screens = false;
  let doubt = false;
  // The checks listed by name for the part of an artifact the change touches (D-202).
  const named = new Set();
  const nameAll = (xs) => xs.forEach((x) => named.add(x));
  // The repository of the approach, the one whose configuration generates its IDs, read by its own
  // configuration (D-291).
  // Only where its configuration sets approachIds.events: a tree checked before the selection by events, by its
  // own configuration, lists what it listed then.
  const approachRoot = Boolean(cfg.approachIds?.events) && !within;
  // The concepts a changed sentence of the agents' instructions names.
  const sentence = new Set();
  // The obligations of the prose that a record of stages and gates holds by checks, by the file of their key
  // (D-291, result round 1): the key, file:line#n, names a row of the file at the commit of the audit that the
  // list of the audit's keys names, so its text is read there, and its place in the snapshot of the base is
  // found by that text, never by the line of the key. The records are those of the base and of the head, so
  // that records written at the head alone still find an obligation the base holds.
  const obligations = new Map();
  // The checks the records of the obligations removed or changed name, the project's own among them.
  const held = new Set();
  if (approachRoot && cfg.headings?.gates) {
    const rel = (f) => relative(top, f).split(sep).join("/");
    const rows = [before(cfg.ontology), now(cfg.ontology)].flatMap((t) => {
      try {
        return t.includes(cfg.headings.gates) ? parseObligationRecords(t, cfg.headings.gates) : [];
      } catch {
        return [];
      }
    });
    let audit = null;
    for (const t of cfg.auditKeys ? [now(cfg.auditKeys), before(cfg.auditKeys)] : []) {
      try {
        audit ??= JSON.parse(t).audit ?? null;
      } catch {}
    }
    const all = [...checks, ...(approachChecks ?? [])];
    for (const r of rows) {
      if (r.hold.form !== "gate" || !TEXT_KEY.test(r.key) || !audit) continue;
      const [, file, line] = r.key.match(/^(.*):(\d+)#\d+$/);
      const path = rel(resolve(cfg.root, file));
      const text = (git(top, "show", `${audit}:${path}`) ?? "").split("\n")[Number(line) - 1]?.trim();
      // The checks of review or run that hold it; a test holds it by its own run, never by a verdict.
      const holders = [...r.holder.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((id) => all.some((c) => c.id === id && untested(c.proof)));
      if (!text || !holders.length) continue;
      const of = obligations.get(path) ?? [];
      if (!of.some((o) => o.text === text && o.holders.join() === holders.join())) of.push({ key: r.key, text, holders });
      obligations.set(path, of);
    }
  }
  for (const f of changed) {
    const known =
      own.has(f) ||
      cfg.mockup.includes(f) ||
      cfg.agentInstructions.includes(f) ||
      cfg.docSets.some((d) => (d.files ? d.files.includes(f) : inDir(f, d.dir))) ||
      (cfg.tickets && inDir(f, cfg.tickets.dir)) ||
      cfg.testSuites.some((s) => inDir(f, s.dir)) ||
      cfg.reviewPaths.some((p) => inDir(f, p.dir)) ||
      cfg.code.some((c) => inDir(f, c.dir)) ||
      Boolean(cfg.releases && inDir(f, cfg.releases.dir));
    // A judge is touched by a judged suite, by judge.mjs itself, or by any file of code whose old or new
    // text names a judge at all, called, imported or passed on; in doubt the checks stay.
    const usesJudge = (t) => CODE_FILE.test(f) && /\bjudge\b/i.test(t);
    if (
      cfg.testSuites.some((s) => s.checks.length && inDir(f, s.dir) && s.match.test(relative(s.dir, f))) ||
      /(^|[\/])judge\.mjs$/.test(f) ||
      usesJudge(now(f)) ||
      usesJudge(before(f))
    )
      judged = true;
    if (SCREEN_FILE.test(f)) screens = true;
    // A file that is no artifact the configuration knows, and names no concept, may still be anything.
    if (!known && !SCREEN_FILE.test(f) && !implRows.some(([, files]) => files.includes(relative(cfg.root, f))) && !codeNames(now(f)).length && !codeNames(before(f)).length)
      doubt = true;
    if (f === resolve(approachFile)) {
      const read = (t) => {
        try {
          return t ? readApproach(t).checks : [];
        } catch {
          return [];
        }
      };
      const was = new Map(read(before(f)).map((c) => [c.id, c]));
      for (const c of read(now(f))) if (c.proof === "run" && (was.get(c.id)?.proof !== "run" || was.get(c.id)?.guide?.hash !== c.guide?.hash)) guideChanged.add(c.id);
    }
    // Where the oracle is on, the adapter, or code or a test whose old or new text names the oracle or its comparison.
    if (cfg.oracle && (f === cfg.adapter || (CODE_FILE.test(f) && [before(f), now(f)].some((t) => /\b(?:Oracle|compareTest)\b|oracle\.mjs/.test(t))))) nameAll(ORACLE_CHECKS);
    if (f === cfg.ontology) {
      kinds.add("ontology");
      const defs = changedKeys(signatures(before(f)), signatures(now(f)));
      add(defs);
      nameAll(ONTOLOGY_DECISION_CHECKS);
      if (defs.length || glossaryNotes(before(f)) !== glossaryNotes(now(f))) nameAll(MEANING_CHECKS);
      if (cfg.oracle) nameAll(ORACLE_CHECKS);
      // A project with a mockup: the check that it shows the target, which a changed ontology can leave behind
      // (rule.mockup-shows-target, D-202).
      if (cfg.mockup?.length) nameAll(MOCKUP_TARGET_CHECKS);
      const [was, is] = [before(f), now(f)];
      const div = (t) => under(t, cfg.headings.divergences);
      const lines = (t) => div(t).split("\n").filter((l) => /^- /.test(l)).join("\n");
      if (lines(was) !== lines(is)) nameAll(DIVERGENCE_CHECKS);
      const table = (t) => under(t, cfg.headings.implementation).replace(div(t), "");
      if (table(was) !== table(is)) nameAll(IMPLEMENTATION_TABLE_CHECKS);
    } else if (f === cfg.checks?.file) {
      kinds.add("catalogue");
      const [a, b] = [before(f), now(f)].map((t) => new Map(parseChecks(t).map((c) => [c.id, c])));
      for (const id of changedKeys(new Map([...a].map(([k, c]) => [k, JSON.stringify(c)])), new Map([...b].map(([k, c]) => [k, JSON.stringify(c)])))) {
        add([...(a.get(id)?.concepts ?? []), ...(b.get(id)?.concepts ?? [])]);
        nameAll(MEANING_CHECKS);
        if (a.get(id)?.proof === "judged" || b.get(id)?.proof === "judged") judged = true;
      }
    } else if (f === cfg.decisions?.file) kinds.add("decisions");
    if (cfg.mockup.includes(f) || f === cfg.map?.file) {
      kinds.add("mockup");
      screens = true;
      add(ids(diffLines(f)));
    }
    if (cfg.agentInstructions.includes(f)) kinds.add("agent rules");
    // ont: derived.review-checks, rule.intact-is-not-run, rule.walk-before-release
    if (cfg.releases && inDir(f, cfg.releases.dir) && /^\d+\.\d+\.\d+\.md$/.test(relative(cfg.releases.dir, f))) kinds.add("releases"), nameAll(WALK_CHECKS);
    if (cfg.protocolReleases?.file && f === resolve(cfg.protocolReleases.file)) nameAll(WALK_CHECKS);
    if (cfg.tickets && inDir(f, cfg.tickets.dir) && cfg.tickets.match.test(relative(cfg.tickets.dir, f))) {
      kinds.add("tickets");
      for (const t of [before(f), now(f)]) add(ids(t.match(/^(?:Ontology )?IDs:(.*)$/m)?.[1] ?? ""));
      nameAll(TICKET_DECISION_CHECKS);
    }
    if (cfg.testSuites.some((s) => inDir(f, s.dir) && s.match.test(relative(s.dir, f)))) kinds.add("tests");
    // Data files carry no ont: names; reviewPaths says which concepts a change of them touches (D-80).
    // A changed file of sourced values lists the check of a value against its source too (D-202).
    for (const p of cfg.reviewPaths) if (inDir(f, p.dir)) add(p.concepts), nameAll(VALUE_CHECKS);
    // A page a set names one by one may also be code or agent instructions, so it is read as those too (D-96).
    const sets = cfg.docSets.filter((d) => (d.files ? d.files.includes(f) : inDir(f, d.dir)));
    const docDir = sets.some((d) => !d.files);
    if (sets.length) {
      kinds.add("docs");
      // A run guide is a set whose proofs include run, the earlier manual included (D-156).
      const guide = sets.some((d) => d.checks.includes("run"));
      const [a, b] = [docSections(before(f)), docSections(now(f))];
      const keys = changedKeys(a, b);
      for (const key of keys) {
        const of = key.split("#")[0].split(",").filter(Boolean);
        add(of);
        if (guide) of.forEach((x) => inGuide.add(x));
      }
      // A section of the page of profiles, each of whose sections is a profile (edge.profile.section).
      if (keys.length && [before(f), now(f)].some((t) => parseAnchors(t).some((x) => x.refs.some((r) => r.id === "ent.profile")))) nameAll(PROFILE_CHECKS);
    }
    // In the repository of the approach, the events of the diff that select a check by the step they take
    // (D-291). The old side is the snapshot of the base of the review, read from Git's objects of that commit;
    // the new side the checked tree.
    if (approachRoot) {
      const [was, is] = [before(f), now(f)];
      const rel = relative(top, f).split(sep).join("/");
      const fresh = git(top, "cat-file", "-e", `${base}:${rel}`) === null;
      const added = (fresh ? is.split("\n").map((l) => `+${l}`) : diffLines(f).split("\n").filter((l) => l.startsWith("+"))).join("\n");
      // A new mechanism: a check added to the catalogue, a definition row added to the ontology, a file of
      // code added anywhere, a diagnostic added to a file of code that was there.
      if (f === cfg.checks?.file && parseChecks(is).some((c) => !parseChecks(was).some((x) => x.id === c.id))) nameAll([MECHANISM_CHECK]);
      if (f === cfg.ontology && [...signatures(is).keys()].some((k) => !signatures(was).has(k))) nameAll([MECHANISM_CHECK]);
      if (CODE_FILE.test(f) && fresh && (existsSync(f) || isLink(f))) nameAll([MECHANISM_CHECK]);
      else if (CODE_FILE.test(f) && [...diagnostics(is, f)].some((d) => !diagnostics(was, f).has(d))) nameAll([MECHANISM_CHECK]);
      // The sentence of an obligation: a line of the agents' instructions, removed from the base or added,
      // touches the concepts it names, so the checks of their rules are listed.
      if (cfg.agentInstructions.includes(f)) ids(diffLines(f)).forEach((x) => sentence.add(x));
      // An obligation a record holds, found in the snapshot of the base by its text, removed or changed: the
      // checks its record names, and the concepts its line names on either side (D-291, result round 1).
      for (const o of obligations.get(rel) ?? []) {
        const place = obligationPlace(was, o.text);
        if (!place || is.split("\n").some((l) => l.trim() === place)) continue;
        nameAll(o.holders);
        o.holders.forEach((x) => held.add(x));
        ids(place).forEach((x) => sentence.add(x));
      }
      // A rule of the approach changed: its definition row or a row of the catalogue (action.critique-change).
      if (f === cfg.ontology && changedKeys(signatures(was), signatures(is)).some((k) => RULE_CLASSES.test(k))) nameAll([CRITIQUE_CHECK]);
      if (f === cfg.checks?.file && was !== is) nameAll([CRITIQUE_CHECK]);
      if (/\.md$/.test(f)) {
        // Work put off: a line under a heading of what is out of scope or limited, at any level above it.
        if (addedUnder(was, is, (chain) => chain.some((h) => DEFER_HEADING.test(h)))) nameAll([DEFERRAL_CHECK]);
        // A question for the owner: a line under open questions, the heading nearest to it.
        if (addedUnder(was, is, (chain) => QUESTION_HEADING.test(chain.at(-1) ?? ""))) nameAll([QUESTION_CHECK, RUN_CHECK]);
      }
      // A new tentative entry of the log: a question with its options, waiting for the owner.
      if (f === cfg.decisions?.file) {
        const old = entries(was, cfg.decisions.entry);
        const accepted = new RegExp(cfg.decisions.accepted.source, "im");
        if ([...entries(is, cfg.decisions.entry)].some(([n, t]) => !old.has(n) && !accepted.test(t))) nameAll([QUESTION_CHECK, RUN_CHECK]);
      }
      // A value with its source, where no reviewPaths names the files of sourced values.
      if (!cfg.reviewPaths.length && added.split("\n").some((l) => SOURCED.test(l.slice(1)))) nameAll(VALUE_CHECKS);
    }
    if (own.has(f) || docDir) continue;
    const rel = relative(cfg.root, f);
    const rows = implRows.filter(([, files]) => files.includes(rel));
    const names = [...new Set([...codeNames(before(f)), ...codeNames(now(f))])];
    const inCode = cfg.code.some((c) => inDir(f, c.dir) && c.match.test(relative(c.dir, f)));
    // A file of code that no artifact of the configuration is and that names no concept is code still,
    // whose owner a reviewer looks for (rule.code-names-concepts, D-202).
    const ownerless = !known && CODE_FILE.test(f);
    if (rows.length || names.length || inCode || ownerless) {
      kinds.add("code");
      add(rows.map(([id]) => id));
      add(names);
    }
  }
  // A change of a task: under mergeGate.taskState, a change of any file that is no record (D-260); its
  // reviewer judges that the task started from the IDs it touches and that the reviewer did not write it (D-291).
  if (approachRoot && cfg.mergeGate?.taskState && changed.length) nameAll(TASK_CHECKS);
  // A changed sentence of an obligation lists the checks of review of the rules it names (D-291).
  add([...sentence]);
  nameAll((approachChecks ?? []).filter((c) => c.concepts.some((x) => sentence.has(x))).map((c) => c.id));
  // A changed section of a run guide lists the checks of run its anchor names.
  // In the repository of the approach the check of a mechanism decided first is listed only by its events, in the
  // project's own catalogue as in the approach's, never by a concept the change touches (D-291, result round 2).
  const byConcepts = (c) => (approachRoot && c.id === MECHANISM_CHECK ? named.has(c.id) : c.concepts.some((x) => touched.has(x)));
  const project = checks.filter((c) => untested(c.proof) && (byConcepts(c) || held.has(c.id) || (c.proof === "run" && inGuide.has(c.id))));
  const sections = new Set([...kinds].flatMap((k) => KIND_SECTIONS[k]));
  const taken = new Set(project.map((c) => c.id));
  if ([...touched].some((x) => x.startsWith("view."))) screens = true;
  const relevant = (c) =>
    (!JUDGE_CHECKS.includes(c.id) || judged || doubt) && (!SCREEN_CHECKS.includes(c.id) || screens || judged || doubt);
  const approach = (approachChecks ?? []).filter(
    (c) =>
      !taken.has(c.id) &&
      relevant(c) &&
      // The check of a mechanism decided first is listed only by its events, never with its section (D-291).
      ((sections.has(c.section) && c.id !== MECHANISM_CHECK) ||
        guideChanged.has(c.id) ||
        (kinds.has("code") && CODE_CONCEPT_CHECKS.includes(c.id)) ||
        (JUDGE_CHECKS.includes(c.id) && judged) ||
        (SCREEN_CHECKS.includes(c.id) && (screens || judged)) ||
        named.has(c.id)),
  );
  // A project the configuration names under external, whose configuration sits beside its ontology: its
  // changed files list the approach's checks for the kinds of artifact they are in it, by its configuration,
  // as its own --review would; its own catalogue's checks are its own (D-202).
  if (!within)
    for (const e of cfg.external ?? []) {
      const file = join(dirname(e.ontology), "ont.config.json");
      if (resolve(file) === resolve(cfg.file) || !existsSync(file)) continue;
      let sub;
      try {
        const nc = loadConfig(file);
        const md = existsSync(nc.ontology) ? readFileSync(nc.ontology, "utf8") : "";
        sub = reviewChange({ cfg: nc, base, checks: [], approachChecks, implRows: parseImplemented(md, nc.headings.implementation), ids: (t) => backtickIds(t, nc.classes), approachFile, briefs: [], within: dirname(file) });
      } catch {
        continue;
      }
      if (sub.error) continue;
      sub.kinds.forEach((k) => kinds.add(k));
      for (const c of sub.approach) if (!taken.has(c.id) && !approach.some((x) => x.id === c.id)) approach.push(c);
    }
  // A round briefed after stagnation: its brief, kept until the round is recorded, carries Cause: (D-184).
  const cause = [...new Set(briefs.filter((b) => b.brief?.Cause).map((b) => b.task))].sort();
  if (cause.length && !project.some((c) => c.id === CAUSE_CHECK) && !approach.some((c) => c.id === CAUSE_CHECK)) {
    const own = checks.find((c) => c.id === CAUSE_CHECK && untested(c.proof));
    const theirs = (approachChecks ?? []).find((c) => c.id === CAUSE_CHECK);
    if (own) project.push(own);
    else if (theirs) approach.push(theirs);
  }
  // A round whose brief names the checks of the record of a round lists them, whatever the change touches
  // (rule.round-verdicts, D-187).
  for (const id of [...new Set(briefs.flatMap((b) => String(b.brief?.["Round-checks"] ?? "").split(/[\s,]+/).filter(Boolean)))]) {
    if (project.some((c) => c.id === id) || approach.some((c) => c.id === id)) continue;
    const own = checks.find((c) => c.id === id && untested(c.proof));
    const theirs = (approachChecks ?? []).find((c) => c.id === id);
    if (own) project.push(own);
    else if (theirs) approach.push(theirs);
  }
  // The checks of review of the text (field.agent-rules.text-checks, D-290): where the configuration names them,
  // every change of a file of text, one that holds no zero byte before or now, lists each, the project's or
  // else the approach's, whatever the change touches; a project read for another lists none of them.
  const text = (t) => t !== "" && !t.includes("\0");
  if (!within && changed.some((f) => text(now(f)) || text(before(f))))
    for (const id of cfg.review?.textChecks ?? []) {
      if (project.some((c) => c.id === id) || approach.some((c) => c.id === id)) continue;
      const own = checks.find((c) => c.id === id && untested(c.proof));
      const theirs = (approachChecks ?? []).find((c) => c.id === id);
      if (own) project.push(own);
      else if (theirs) approach.push(theirs);
    }
  return { changed, touched: [...touched].sort(), kinds: [...kinds], project, approach, cause };
}

// Two lists (D-155): the checks of review, a check still manual among them, and the checks of run,
// each with the place of its guide's section that guide(c, ofApproach) gives.
export const renderReview = (r, base, root, stamp = () => "", guide = () => null) => {
  const show = (c) => `  ${c.id} [${c.concepts.join(", ")}] stamp ${stamp(c)}${c.proof === "manual" ? " (proof manual, read as review)" : ""}\n    GIVEN ${c.given} · WHEN ${c.when} · THEN ${c.then}`;
  const showRun = (ofApproach) => (c) => {
    const g = guide(c, ofApproach);
    return `${show(c)}${ofApproach ? `\n    (${c.section})` : ""}\n    guide: ${g ?? "none: the run guides name no section for it"}`;
  };
  if (!r.project.length && !r.approach.length) return `REVIEW ${base}: nothing to review (${r.changed.length} files changed)`;
  const cause = r.cause?.length
    ? [`After stagnation: the brief kept for ${r.cause.join(", ")} carries Cause:, so ${CAUSE_CHECK} is listed for the verdict on the analysis of the cause; record the verdicts before round.mjs record, which removes the brief`]
    : [];
  const isRun = (c) => c.proof === "run";
  const [pr, pv, ar, av] = [r.project.filter(isRun), r.project.filter((c) => !isRun(c)), r.approach.filter(isRun), r.approach.filter((c) => !isRun(c))];
  return [
    `REVIEW ${base}: ${r.changed.length} files changed: ${r.changed.map((f) => relative(root, f)).join(", ")}`,
    `Touched concepts (${r.touched.length}): ${r.touched.join(", ") || "none"}`,
    `Kinds of artifact: ${r.kinds.join(", ") || "none"}`,
    ...cause,
    `Checks of review of the project whose concepts the change touches (${pv.length}):`,
    ...pv.map(show),
    `Checks of review of the approach for these kinds of artifact (${av.length}):`,
    ...av.map((c) => `${show(c)}\n    (${c.section})`),
    `Checks of run of the project that the change touches, to carry out by their guide (${pr.length}):`,
    ...pr.map(showRun(false)),
    `Checks of run of the approach for these kinds of artifact, to carry out by their guide (${ar.length}):`,
    ...ar.map(showRun(true)),
    "Give each check a verdict: pass, fail, not run (applicable but could not be run, with the reason) or not applicable (with the reason). A check of run is carried out by its guide, or given not run with the reason.",
  ].join("\n");
};
