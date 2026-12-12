// The register of sources (D-306, D-307, D-308): the reader of its one file, which gives its sources and their
// statements and every section, line or row out of its form, and the facts of each source and statement that the
// forms of the section Source register read. The rules of the outcomes and of a source's problems are those forms,
// which approach.json carries under the key sources; this module computes facts and evaluates the forms on them,
// and holds no copy of a rule.
// ont: ent.source-register, edge.source-register.sources, inv.source-register-readable, ent.source, field.source.number, field.source.title, field.source.copy, field.source.hash, field.source.received, field.source.from, field.source.written-by, edge.source.recognized-by
// ont: ent.source-statement, field.source-statement.number, field.source-statement.quote, field.source-statement.place, field.source-statement.outcome, field.source-statement.target, field.source-statement.reason, edge.source-statement.source
// ont: ent.source-state, field.source-state.entry, field.source-state.copy, field.source-state.statements, field.source-state.mark, field.source-state.reader-wrote, field.source-state.mark-current, edge.source-state.source, edge.source-state.named-by
// ont: ent.source-mark, field.source-mark.reader, field.source-mark.time, field.source-mark.section-hash, edge.source-mark.source, field.task-statement.requirement-sources, field.source-register.from, derived.source-processed, derived.sources-refusal
// ont: ent.sources-line, field.sources-line.required, field.sources-line.line, field.sources-line.reason-given, field.sources-line.unknown, edge.sources-line.statement
// ont: ent.source-statement-state, field.source-statement-state.outcome, field.source-statement-state.target-kind, field.source-statement-state.target, field.source-statement-state.reason-given, field.source-statement-state.quote, edge.source-statement-state.source, edge.source-statement-state.statement
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { decisionEntries, listFiles, loadApproach, parseChecks, parseGlossary, parseRetired, withinBoundary } from "./lib.mjs";
import { evalForm, readFormSet } from "./oracle.mjs";
import { sealState } from "./seal.mjs";

// The lines of a source's section (D-307, D-308): each required once, but Recognized by:, at most once.
export const SOURCE_LINES = ["Copy", "SHA-256", "Received", "From", "Written by", "Recognized by"];
const REQUIRED_LINES = SOURCE_LINES.filter((l) => l !== "Recognized by");
// The columns of the table of statements, in their order.
export const STATEMENT_COLUMNS = ["ID", "Quote", "Place", "Outcome", "Target", "Reason"];
export const UNREADABLE = "SOURCE_REGISTER_UNREADABLE";
export const MALFORMED = "SOURCE_REGISTER_MALFORMED";

const HEADING = /^##(?!#)\s*(.*?)\s*#*\s*$/;
const SOURCE_HEADING = /^(S-(\d+))(?:\s*(?:·|—|:)\s*|\s+-\s+|\s+)(\S.*)$/;
const LINE = new RegExp(`^(?:[-*][ \\t]+)?(${SOURCE_LINES.map((l) => l.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")).join("|")}):[ \\t]*(.*?)\\s*$`);
const STATEMENT_ID = /^S-(\d+)\.(\d+)$/;

// A cell: a bar written \| is a bar, and a whole cell in backticks loses them and the white space inside them (D-308).
const bare = (v) => (/^`[^`]*`$/.test(v) ? v.slice(1, -1).trim() : v);
const cellsOf = (line) => {
  const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return body
    .replace(/\\\|/g, "\u0000")
    .split("|")
    .map((c) => bare(c.replace(/\u0000/g, "|").trim()));
};
// A quote without the quotation marks that open and close it (D-308).
const unquoted = (q) => (/^"[\s\S]*"$/.test(q) || /^“[\s\S]*”$/.test(q) ? q.slice(1, -1).trim() : q);
// Runs of white space made one space, so that a quote wrapped differently in its copy is found (D-308).
const words = (s) => s.replace(/\s+/g, " ").trim();

// The register's text read into its sources, with each section, line or row out of form (inv.source-register-readable).
export function parseRegister(text) {
  const lines = text.split(/\r?\n/);
  const sources = [];
  const malformed = [];
  const out = (n, why) => malformed.push({ line: n + 1, why });
  let current = null;
  let fence = false;
  // The table being read: its header's line, and whether its header is the six columns.
  let table = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = l.match(HEADING);
    if (h) {
      table = null;
      if (current) current.end = i;
      const m = h[1].match(SOURCE_HEADING);
      if (!m) {
        out(i, `the heading "${h[1]}" of level two names no source, S-<n> and its title`);
        current = null;
        continue;
      }
      current = { id: m[1], n: Number(m[2]), title: m[3].trim(), line: i + 1, fields: {}, statements: [], tableSeen: false };
      if (sources.some((s) => s.id === current.id)) out(i, `the source ${current.id} is given twice`);
      sources.push(current);
      continue;
    }
    if (!current) continue;
    if (/^\s*\|/.test(l)) {
      if (current.tableSeen && !table) continue;
      if (!table) {
        current.tableSeen = true;
        const head = cellsOf(l);
        const ok = head.length === STATEMENT_COLUMNS.length && head.every((c, k) => c.toLowerCase() === STATEMENT_COLUMNS[k].toLowerCase());
        if (!ok) out(i, `the table of ${current.id} has the columns ${head.join(", ")}, not ${STATEMENT_COLUMNS.join(", ")}`);
        table = { ok, header: i, width: head.length };
        continue;
      }
      if (i === table.header + 1 && /^\s*\|?\s*:?-{3,}/.test(l)) continue;
      if (!table.ok) continue;
      const cells = cellsOf(l);
      if (cells.length !== table.width) {
        out(i, `a row of ${current.id} has ${cells.length} cells, not ${table.width}`);
        continue;
      }
      const [id, quote, place, outcome, target, reason] = cells;
      const m = id.match(STATEMENT_ID);
      if (!m || Number(m[1]) !== current.n) {
        out(i, `the row ${id || "(no ID)"} is not a statement S-${current.n}.<m> of ${current.id}`);
        continue;
      }
      if (sources.some((s) => s.statements.some((x) => x.id === id))) {
        out(i, `the statement ${id} is given twice`);
        continue;
      }
      // A quote is empty when nothing stays of it once its quotation marks and white space are taken off.
      const said = unquoted(quote);
      if (!words(said) || !place) {
        out(i, `the statement ${id} has no ${!words(said) ? "quote" : "place"}`);
        continue;
      }
      current.statements.push({ id, line: i + 1, quote: said, place, outcome, target, reason });
      continue;
    }
    if (table) table = null;
    const f = l.match(LINE);
    if (!f) continue;
    if (current.fields[f[1]]) out(i, `the line ${f[1]}: of ${current.id} is given twice`);
    else current.fields[f[1]] = { value: bare(f[2]), line: i + 1 };
  }
  if (current) current.end = lines.length;
  // The section of each source, the lines from its heading to the next heading of level two outside a fence, or to
  // the end, the blank lines at its end left out (D-309).
  for (const s of sources) {
    const own = lines.slice(s.line - 1, s.end);
    while (own.length && !own.at(-1).trim()) own.pop();
    s.section = own.join("\n");
  }
  for (const s of sources)
    for (const k of REQUIRED_LINES) if (!s.fields[k]?.value) malformed.push({ line: s.line, why: `the source ${s.id} has no line ${k}:` });
  malformed.sort((a, b) => a.line - b.line);
  return { sources, malformed };
}

// The path of a copy: relative to the directory of the configuration, absolute, or from the home directory (D-308).
export const copyPath = (value, base) => (value.startsWith("~/") ? join(homedir(), value.slice(2)) : isAbsolute(value) ? value : resolve(base, value));

// The kind of a target by its form, in the order of D-308.
export function targetKind(target, { ticketName = () => false } = {}) {
  const t = target.trim();
  if (!t) return null;
  if (/^D-\d+$/.test(t)) return "entry";
  if (STATEMENT_ID.test(t)) return "statement";
  if (/^question \d+$/.test(t)) return "question";
  if (/^#\d+$/.test(t) || ticketName(t)) return "ticket";
  if (/^check\.[a-z0-9-]+\.[a-z0-9.-]+$/.test(t)) return "check";
  if (/^[a-z]+\.[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(t)) return "row";
  return "other";
}

// What the facts need to know of a project (D-308): the IDs of its ontology and the retired ones, the checks of its
// catalogue, its tickets, each with its file and the number of its heading, the state of an entry of its decision
// log, and a reader of a copy, which gives its bytes, or null where the copy cannot be read here, under the boundary
// of --confine too.
export function projectContext(cfg, { rows, retired, checks, tickets }) {
  const log = cfg.decisions ? decisionEntries(cfg, readFileSync(cfg.decisions.file, "utf8")) : null;
  const slash = (p) => p.split(/[\\/]/).join("/");
  const ticketsDir = cfg.tickets ? slash(relative(cfg.base, cfg.tickets.dir)) : null;
  return {
    rows,
    retired,
    checks,
    ticket: (t) => {
      const n = t.match(/^#(\d+)$/)?.[1];
      if (n) return tickets.some((x) => x.number !== null && Number(x.number) === Number(n));
      return tickets.some((x) => slash(relative(cfg.base, x.file)) === t || slash(x.file).split("/").at(-1) === t);
    },
    ticketName: (t) => {
      if (!cfg.tickets) return false;
      const within = !t.includes("/") || ticketsDir === "" ? t : t.startsWith(`${ticketsDir}/`) ? t.slice(ticketsDir.length + 1) : null;
      return within !== null && cfg.tickets.match.test(within);
    },
    entry: (id) => {
      const e = log?.log.find((x) => x.id === id);
      if (!e) return "missing";
      if (log.supersededBy.has(id)) return "superseded";
      return cfg.decisions.accepted.test(e.body) ? "live" : "tentative";
    },
    readCopy: (value) => {
      const path = copyPath(value, cfg.base);
      if (!withinBoundary(path)) return null;
      try {
        return readFileSync(path);
      } catch {
        return null;
      }
    },
  };
}

// The processed marks (ent.source-mark, D-309): one file each in the directory source-marks/ beside the register,
// its seal on its first line and then its lines Record:, Source:, Reader:, Time: and Section-SHA-256:.
export const MARKS_DIR = "source-marks";
export const marksDir = (cfg) => join(dirname(cfg.sources.file), MARKS_DIR);
// The SHA-256 of a source's section as parseRegister gives it, its lines joined by line feeds (D-309).
export const sectionHash = (source) => createHash("sha256").update(source.section ?? "", "utf8").digest("hex");
// The marks of a directory, each with whether its seal holds; a file that names no source is not a mark.
export function readMarks(dir) {
  let names;
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".md"));
  } catch {
    return [];
  }
  return names
    .map((file) => {
      const text = readFileSync(join(dir, file), "utf8");
      const field = (k) => text.match(new RegExp(`^${k}:[ \\t]*(.*?)\\s*$`, "m"))?.[1] ?? null;
      return { file, source: field("Source"), reader: field("Reader"), time: field("Time") ?? "", sectionHash: field("Section-SHA-256"), sealed: sealState(text).state === "valid" };
    })
    .filter((m) => m.source);
}
// The last mark of a source: the latest by its line Time:, a later file name deciding a tie (D-309).
export const lastMark = (marks, id) =>
  marks
    .filter((m) => m.source === id)
    .sort((a, b) => (a.time === b.time ? a.file.localeCompare(b.file) : a.time < b.time ? -1 : 1))
    .at(-1) ?? null;
// Whether a reader is one of those a source's line Written by: names, apart by commas, in any case of their letters.
export const readerWrote = (reader, source) => {
  const r = (reader ?? "").trim().toLowerCase();
  return Boolean(r) && (source.fields["Written by"]?.value ?? "").split(",").some((w) => w.trim().toLowerCase() === r);
};

// The line Requirement-sources: of a statement's text (field.task-statement.requirement-sources, D-309): absent, or
// empty; none, with a reason when a dash and text follow it; or the IDs it names, apart by commas or spaces.
export function readSourcesLine(text) {
  const v = text
    .split("\n")
    .map((l) => l.match(/^Requirement-sources:\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => m[1])
    .join(" ")
    .trim();
  if (!v) return { line: "absent", ids: [], reasonGiven: false };
  const none = v.match(/^none\b\s*(.*)$/);
  if (none) return { line: "none", ids: [], reasonGiven: /^[—–-]\s*\S/.test(none[1]) };
  return { line: "sources", ids: v.split(/[\s,]+/).filter(Boolean), reasonGiven: false };
}

// The facts of the line of the statement given (ent.sources-line, D-309): required where the configuration names a
// register and the version was first reviewed at or after sources.from, or has no round of review yet, or every
// version where there is no such time.
export function sourcesLineFacts(cfg, statement, { rounds = [], register }) {
  const read = readSourcesLine(statement.text ?? "");
  const first = rounds.filter((r) => r.step === "statement-review" && r.statementHash === statement.hash && r.time).map((r) => r.time).sort()[0] ?? null;
  const from = cfg.sources?.from ?? null;
  const required = Boolean(cfg.sources) && (!from || first === null || first >= from);
  const known = new Set(register.sources.map((s) => s.id));
  const unknownIds = read.ids.filter((x) => !known.has(x));
  return { id: "sources-line:given", required, line: read.line, "reason-given": read.reasonGiven, unknown: unknownIds.length, statement: statement.file ?? null, ids: read.ids, unknownIds };
}

// The facts of the register (ent.source-state, ent.source-statement-state), from what the caller knows of the
// project: the IDs of the ontology and the retired ones, the checks of the catalogue, the tickets, the state of an
// entry of the decision log, and a reader of a copy that gives its bytes or null where it cannot be read here;
// with the processed marks, and the facts of the line of a statement, which names its sources (D-309).
export function registerFacts(register, ctx, { marks = [], line = null } = {}) {
  const { rows, retired, checks, ticket, ticketName, entry, readCopy } = ctx;
  const statementIds = new Set(register.sources.flatMap((s) => s.statements.map((x) => x.id)));
  const found = (kind, t) => {
    if (kind === "row") return rows.has(t) ? "live" : retired.has(t) ? "retired" : "missing";
    if (kind === "check") return checks.has(t) ? "live" : retired.has(t) ? "retired" : "missing";
    if (kind === "ticket") return ticket(t) ? "live" : "missing";
    if (kind === "entry") return entry(t);
    if (kind === "statement") return statementIds.has(t) ? "live" : "missing";
    if (kind === "question") return "outside";
    // A target of no kind the tool can look up is nothing it found (field.source-statement-state.target).
    return "missing";
  };
  const sourceStates = [];
  const statementStates = [];
  for (const s of register.sources) {
    const bytes = readCopy(s.fields.Copy.value);
    const copy = bytes === null ? "unreadable" : createHash("sha256").update(bytes).digest("hex") === s.fields["SHA-256"].value.toLowerCase() ? "match" : "differs";
    const text = bytes === null ? null : words(bytes.toString("utf8"));
    const recognized = s.fields["Recognized by"]?.value.match(/\bD-\d+\b/)?.[0] ?? null;
    const state = recognized === null ? "missing" : entry(recognized);
    const id = `source-state:${s.id}`;
    const m = lastMark(marks, s.id);
    sourceStates.push({
      id,
      entry: state === "tentative" ? "live" : state,
      copy,
      statements: s.statements.length,
      mark: m === null ? "none" : m.sealed ? "sealed" : "unsealed",
      "reader-wrote": m !== null && readerWrote(m.reader, s),
      "mark-current": m !== null && m.sectionHash === sectionHash(s),
      source: s.id,
      "named-by": line && line.ids.includes(s.id) ? line.id : null,
      of: s,
    });
    for (const x of s.statements) {
      const kind = targetKind(x.target, { ticketName });
      statementStates.push({
        id: `source-statement-state:${x.id}`,
        outcome: x.outcome || null,
        "target-kind": kind,
        target: kind === null ? null : found(kind, x.target.trim()),
        "reason-given": Boolean(x.reason),
        quote: text === null ? "unreadable" : text.includes(words(x.quote)) ? "found" : "absent",
        source: id,
        statement: x.id,
        of: x,
      });
    }
  }
  return { "source-states": sourceStates, "source-statement-states": statementStates };
}

// The problems and notes the forms give on the facts: each statement's derived.statement-problem, each source's
// derived.source-problem and derived.source-note, with where they stand. Forms is the text approach.json carries.
export function registerReport(facts, forms) {
  const set = readFormSet(forms);
  const call = (id, x) => evalForm(set.get(id), [x], { state: facts, forms: set });
  const errors = [];
  const notes = [];
  for (const s of facts["source-states"]) {
    const problem = call("derived.source-problem", s);
    if (problem) errors.push({ line: s.of.line, id: s.of.id, code: problem });
    const note = call("derived.source-note", s);
    if (note) notes.push({ line: s.of.line, id: s.of.id, code: note });
  }
  for (const x of facts["source-statement-states"]) {
    const problem = call("derived.statement-problem", x);
    if (problem) errors.push({ line: x.of.line, id: x.of.id, code: problem });
  }
  errors.sort((a, b) => a.line - b.line);
  return { errors, notes };
}

// The register of a configuration read whole: null where it names none (field.source-register.file); else the
// file's errors, out of form or of its forms, and its notes, each "<file>:<line> · <ID> · <code>" or the one
// error of a file that cannot be read.
export function checkRegister(cfg, ctx, { forms, rel }) {
  if (!cfg.sources) return null;
  let text;
  try {
    text = readFileSync(cfg.sources.file, "utf8");
  } catch (e) {
    return { unreadable: `${rel(cfg.sources.file)} · ${UNREADABLE} · ${e.code === "ENOENT" ? "no such file" : e.code ?? e.message}`, errors: [], notes: [], malformed: [] };
  }
  const register = parseRegister(text);
  const file = rel(cfg.sources.file);
  const malformed = register.malformed.map((m) => `${file}:${m.line} · ${MALFORMED} · ${m.why}`);
  if (!forms) return { unreadable: null, malformed, errors: [], notes: [], noForms: true };
  const sound = { sources: register.sources.filter((s) => SOURCE_LINES.filter((k) => k !== "Recognized by").every((k) => s.fields[k]?.value)) };
  const facts = registerFacts(sound, ctx, { marks: readMarks(marksDir(cfg)) });
  const { errors, notes } = registerReport(facts, forms);
  return {
    unreadable: null,
    malformed,
    errors: errors.map((e) => `${file}:${e.line} · ${e.id} · ${e.code}`),
    notes: notes.map((e) => `${file}:${e.line} · ${e.id} · ${e.code}`),
    facts,
  };
}

// What the facts need to know of a project, read from its configuration alone, for a tool that has not read the
// ontology, the catalogue and the tickets already: approve.mjs, done.mjs and the writer of the mark (D-309).
export function contextOf(cfg) {
  const md = readFileSync(cfg.ontology, "utf8");
  const rows = new Set(Object.keys(parseGlossary(md).ONT));
  const retired = parseRetired(md, cfg.headings.retired);
  const checks = new Set(cfg.checks ? parseChecks(readFileSync(cfg.checks.file, "utf8")).map((c) => c.id) : []);
  const tickets = cfg.tickets ? listFiles(cfg.tickets.dir, cfg.tickets.match).map((file) => ({ file, number: readFileSync(file, "utf8").match(/^# #(\d+)\b/m)?.[1] ?? null })) : [];
  return projectContext(cfg, { rows, retired, checks, tickets });
}

// The register of a configuration read for its facts: the sources in form, or why it cannot be read.
export function readRegister(cfg) {
  let text;
  try {
    text = readFileSync(cfg.sources.file, "utf8");
  } catch (e) {
    return { why: `the register of sources cannot be read (${UNREADABLE})` };
  }
  const register = parseRegister(text);
  return { register: { sources: register.sources.filter((s) => REQUIRED_LINES.every((k) => s.fields[k]?.value)) }, malformed: register.malformed };
}

// The refusal of the forms, derived.sources-refusal, of a line on the facts, with what it names: the IDs that are
// no source for SOURCES_UNKNOWN, and for a code of the sources the line names, each source a line naming it alone is
// refused for by the same code; null where it does not refuse.
function refusalOf(set, facts, line) {
  const call = (l, state) => evalForm(set.get("derived.sources-refusal"), [l], { state, forms: set });
  const code = call(line, facts);
  if (!code) return null;
  if (code === "SOURCES_UNKNOWN") return { code, names: line.unknownIds };
  const named = facts["source-states"].filter((s) => s["named-by"] === line.id);
  const alone = named.filter((s) => {
    const one = { ...line, id: "sources-line:alone", ids: [s.source], unknown: 0, unknownIds: [] };
    const states = facts["source-states"].map((x) => ({ ...x, "named-by": x === s ? one.id : null }));
    return call(one, { ...facts, "source-states": states }) === code;
  });
  return { code, names: alone.map((s) => s.source) };
}

// The refusal of the version of a statement given by its line Requirement-sources: (derived.sources-refusal, D-309),
// as errors of the statement's lines, which --task reports and approve.mjs and done.mjs refuse, as they refuse a wrong
// line Goal:; none where the configuration names no register.
export function sourcesWrong(cfg, statement, { rounds = [], ctx = null, approach = loadApproach() } = {}) {
  if (!cfg.sources || !statement) return [];
  const forms = approach?.sources?.forms ?? null;
  if (!forms) return ["Requirement-sources: approach.json next to the tool carries no forms of the register of sources: copy it with the tool"];
  const got = readRegister(cfg);
  if (got.why) return [`Requirement-sources: ${got.why}`];
  const line = sourcesLineFacts(cfg, statement, { rounds, register: got.register });
  if (!line.required) return [];
  const facts = registerFacts(got.register, ctx ?? contextOf(cfg), { marks: readMarks(marksDir(cfg)), line });
  const r = refusalOf(readFormSet(forms), facts, line);
  return r ? [`Requirement-sources: ${r.code}${r.names.length ? ` · ${r.names.join(", ")}` : ""}`] : [];
}

// The refusal of the writer of the mark (action.mark-source, D-309): the refusal of a required line naming the source
// alone, on the facts of the source with the mark the writer would write, sealed, current and by the reader given.
export function markRefusal(cfg, id, reader, { ctx = null, approach = loadApproach() } = {}) {
  const forms = approach?.sources?.forms ?? null;
  if (!forms) return { why: "approach.json next to the tool carries no forms of the register of sources: copy it with the tool" };
  const got = readRegister(cfg);
  if (got.why) return { why: got.why };
  if (got.malformed.length) return { why: `the register of sources is out of form (${MALFORMED}): ${got.malformed.map((m) => `line ${m.line}: ${m.why}`).join("; ")}` };
  const source = got.register.sources.find((s) => s.id === id);
  if (!source) return { why: `${id} is no source of the register` };
  const line = { id: "sources-line:given", required: true, line: "sources", "reason-given": false, unknown: 0, statement: null, ids: [id], unknownIds: [] };
  const mark = { file: "~", source: id, reader, time: "~", sectionHash: sectionHash(source), sealed: true };
  const facts = registerFacts(got.register, ctx ?? contextOf(cfg), { marks: [mark], line });
  const r = refusalOf(readFormSet(forms), facts, line);
  return { source, refusal: r?.code ?? null };
}
