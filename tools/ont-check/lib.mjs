// Shared parsing for the check and the generators. One parser for all of them: if a generator and
// the check read the ontology differently, a broken document passes unnoticed.
import { spawnSync } from "node:child_process";
import fs, { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { createHash } from "node:crypto";
import { basename, dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const read = (path) => readFileSync(path, "utf8");
// The checker's own data files beside this module, read by their own names alone through the functions of
// node:fs as they were before the boundary of the reads is set (derived.change-list, D-191): the boundary
// makes no exception for any path, and no reader of a project's file can reach these through it.
const UNCONFINED = { readFileSync: fs.readFileSync, existsSync: fs.existsSync };
export const OWN_DATA = ["approach.json", "copy.json", "upstream.json", "html-entities.json"];
export const ownDataFile = (name) => {
  if (!OWN_DATA.includes(name)) throw new Error(`${name} is no data file of the checker`);
  return fileURLToPath(new URL(`./${name}`, import.meta.url));
};
// The text of one of the checker's own data files, or null when it was not copied with the tool.
export const readOwnData = (name) => {
  const file = ownDataFile(name);
  return UNCONFINED.existsSync(file) ? UNCONFINED.readFileSync(file, "utf8") : null;
};
// The variables Git reads as local to one repository, which it sets for a hook and which would point a
// git command in another clone, worktree or directory at the hook's repository, its index, its objects
// or its configuration: the list `git rev-parse --local-env-vars` gives
// (https://git-scm.com/docs/git-rev-parse#Documentation/git-rev-parse.txt---local-env-vars), and the
// pairs GIT_CONFIG_KEY_<n> and GIT_CONFIG_VALUE_<n> that GIT_CONFIG_COUNT counts.
export const GIT_LOCAL_VARS = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
];
let localVars = null;
const gitLocalVars = () => {
  if (!localVars) {
    // The list above first, so that the query itself runs through gitEnv, with PATH alone, as every
    // command of Git the tool runs does; Git's own list is added to it.
    localVars = new Set(GIT_LOCAL_VARS);
    const r = spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8", env: gitEnv({ PATH: process.env.PATH ?? "" }) });
    if (r.status === 0) for (const v of r.stdout.split("\n").filter(Boolean)) localVars.add(v);
  }
  return localVars;
};
const withoutLocal = (env) =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !gitLocalVars().has(k) && !/^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(k)));
// The environment of every command of Git the tool runs: in a repository given by its directory,
// without those variables; in the hook's own repository, given its work tree, with the hook's variables
// kept and the work tree named. Both with local replacements off, so that a commit is the content its
// SHA names, never another commit's that a refs/replace of one clone puts there (D-137).
export const gitEnv = (env = process.env, workTree = null) => ({ ...(workTree ? { ...env, GIT_WORK_TREE: workTree } : withoutLocal(env)), GIT_NO_REPLACE_OBJECTS: "1" });

// Whether a commit a record names is an object of the repository (inv.named-commits-resolve, D-145):
// git cat-file -e <commit>^{commit}, with the environment that is safe in a hook. The one test every
// record that names a commit is tested by; what a missing one does follows from the record (D-145).
// ont: inv.named-commits-resolve
export const commitResolves = (repo, commit) =>
  Boolean(repo && commit && /^[0-9a-f]{4,40}$/.test(commit)) && spawnSync("git", ["-C", repo, "cat-file", "-e", `${commit}^{commit}`], { env: gitEnv() }).status === 0;
// The problems of records whose commits do not resolve: each record with the commits it names.
export const unresolvedCommits = (repo, records, commitsOf, what = "") =>
  records.flatMap((r) =>
    commitsOf(r)
      .filter((c) => !commitResolves(repo, c))
      .map((c) => `${r.file}: ${what ? `${what} ` : ""}commit ${c} is not in the repository${repo ? "" : " (the project is not in a Git repository)"}`),
  );

// An entry is accepted when one of its lines matches this pattern. A log in another language sets
// decisions.accepted in the config.
export const DEFAULT_ACCEPTED = "^- Date:.*Status:\\s*accepted\\b";
// An entry that replaces older ones names them on a line of its own; group 1 holds the list.
export const DEFAULT_SUPERSEDES = "^- Supersedes:\\s*(.+)$";
// Where a decision was stated: a call with the time of the passage, a message, the owner's answer.
export const DEFAULT_SOURCE = "^- Source:[ \\t]*(\\S.*)$";
// A deferral names what must happen before the deferred thing is taken up again; group 1 holds it.
export const DEFAULT_RETURN_WHEN = "^- Return when:[ \\t]*(\\S.*)$";
// A process entry is about how agents work; it may extend or override rules of the approach, named in
// group 1 of its Extends or Overrides lines. An empty line matches too, so that the check reports it.
export const DEFAULT_PROCESS_LAYER = "^- Layer:[ \\t]*process\\b";
export const DEFAULT_EXTENDS = "^- Extends:[ \\t]*(.*)$";
export const DEFAULT_OVERRIDES = "^- Overrides:[ \\t]*(.*)$";

// The proofs of a check (D-154): auto and judged are automatic; review and run have no test. The
// earlier proof manual is read as before, with the checks of review, until a decision retires it.
// ont: field.check.proof, rule.tool-before-files
export const PROOFS = ["auto", "judged", "review", "run"];
export const OLD_PROOF = "manual";
export const untested = (proof) => proof === "review" || proof === "run" || proof === OLD_PROOF;
// The copy's own information (D-155): copy.json next to the tool, written by pin.mjs update, names the
// commit of the approach the copy came from; the public repository of the approach is linked at it.
// ont: field.tool-copy.copy-info
export const APPROACH_REPO = "https://github.com/epavlenko/ontology-as-spec";
export const COPY_INFO_FILE = ownDataFile("copy.json");
export const loadCopyInfo = () => {
  const text = readOwnData("copy.json");
  return text === null ? null : JSON.parse(text);
};
// The approach's own concept IDs travel with the tool, in approach.json next to this file, so that a
// project's check resolves the rules of the approach that its agent instructions and process entries
// name. Null when the file was not copied.
export const APPROACH_FILE = ownDataFile("approach.json");
// The checks of review and of run of the approach, with their proof (D-155); an approach.json written
// before them, whose manualChecks have no proof, reads them as manual.
// ont: concept.approach-ids
export const readApproach = (text) => {
  const { ids, retired, checks, manualChecks = [], sources = null, adoption = null } = JSON.parse(text);
  return {
    // The forms of the register of sources and the fields of their facts, or null in a copy that carries none (D-308).
    sources,
    // The form of the problem of an adoption and the fields of its facts, or null in a copy that carries none (D-310).
    adoption,
    ids: new Set(ids),
    retired: new Map(Object.entries(retired)),
    classes: [...new Set(ids.map((x) => x.split(".")[0]))],
    checks: checks ?? manualChecks.map((c) => ({ ...c, proof: OLD_PROOF })),
  };
};
export const loadApproach = () => {
  const text = readOwnData("approach.json");
  return text === null ? null : readApproach(text);
};
// The checks of review and of run of the approach travel with it too, so that --review in a project can
// hand them to a reviewer for the kinds of artifact a change touches (D-155); each check of run carries
// the path and the anchor of its guide's section and the hash of its text (D-156), from guides.
// The rule derived.task-next as its behavior block writes it, and the fields of ent.task-state it reads with their
// types (D-299): they travel with the tool in approach.json, since a project's ontology has no such block, and
// taskNext evaluates that form on the facts its code computes. Null where the ontology has no such form.
// parseGlossary keeps it on its map of IDs under a key of its own, which no listing of IDs reads, so that
// every writer and reader of approach.json renders it from the same ontology.
// ont: derived.task-next, ent.task-state
export const TASK_NEXT_RULE = Symbol("derived.task-next");
export const taskNextRule = (md, rows) => {
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "```behavior") continue;
    for (i++; i < lines.length && lines[i].trim() !== "```"; i++) {
      if (!lines[i].startsWith("derived.task-next(")) continue;
      const form = [lines[i].trimEnd()];
      for (i++; i < lines.length && /^\s+\S/.test(lines[i]); i++) form.push(lines[i].trimEnd());
      const fields = Object.fromEntries(rows.filter((r) => r.id.startsWith("field.task-state.")).map((r) => [r.id.slice("field.task-state.".length), r.type]));
      return { form: form.join("\n"), fields };
    }
  }
  return null;
};
// The forms of derived.approval and of the derived values it calls, in the order of their behavior block (D-305): they
// travel with the tool in approach.json, as derived.task-next does, and the tool evaluates them on the collections its
// reader of records gives. Null where the ontology has no form of derived.approval.
// ont: derived.approval, derived.last-approval-event, derived.event-hash, derived.full-before, derived.finding-holds, derived.round-approves
export const APPROVAL_RULE = Symbol("derived.approval");
export const APPROVAL_IDS = ["derived.approval", "derived.last-approval-event", "derived.event-hash", "derived.full-before", "derived.finding-holds", "derived.round-approves", "derived.window-last-approved", "derived.window-break", "derived.window-start"];
export const approvalRule = (md) => {
  const lines = md.split("\n");
  const got = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "```behavior") continue;
    for (i++; i < lines.length && lines[i].trim() !== "```"; ) {
      const id = lines[i].match(/^([a-z]+\.[a-z0-9-]+)\(/)?.[1];
      if (!APPROVAL_IDS.includes(id)) { i++; continue; }
      const form = [lines[i].trimEnd()];
      for (i++; i < lines.length && /^\s+\S/.test(lines[i]); i++) form.push(lines[i].trimEnd());
      got.push(form.join("\n"));
    }
  }
  return got.some((f) => f.startsWith("derived.approval(")) ? { forms: got.join("\n") } : null;
};
// The forms of the register of sources (D-307, D-308), the derived values of the behavior block of its section in their
// order, and the fields of the three entities of facts they read with their types: they travel with the tool in
// approach.json under the key sources, as the approval's do, and ont-check evaluates them on the facts its reader of
// the register computes. Null where the ontology has no form of derived.statement-problem.
// ont: derived.statement-problem, derived.source-problem, derived.source-note, derived.source-processed, derived.sources-refusal, ent.source-state, ent.source-statement-state, ent.sources-line
export const SOURCES_RULE = Symbol("derived.statement-problem");
export const SOURCES_IDS = ["derived.statement-problem", "derived.source-problem", "derived.source-note", "derived.source-processed", "derived.sources-refusal"];
export const SOURCES_FACTS = ["source-state", "source-statement-state", "sources-line"];
export const sourcesRule = (md, rows) => {
  const lines = md.split("\n");
  const got = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "```behavior") continue;
    for (i++; i < lines.length && lines[i].trim() !== "```"; ) {
      const id = lines[i].match(/^([a-z]+\.[a-z0-9-]+)\(/)?.[1];
      if (!SOURCES_IDS.includes(id)) { i++; continue; }
      const form = [lines[i].trimEnd()];
      for (i++; i < lines.length && /^\s+\S/.test(lines[i]); i++) form.push(lines[i].trimEnd());
      got.push(form.join("\n"));
    }
  }
  if (!got.some((f) => f.startsWith("derived.statement-problem("))) return null;
  const fields = Object.fromEntries(SOURCES_FACTS.map((e) => [e, Object.fromEntries(rows.filter((r) => r.id.startsWith(`field.${e}.`) || r.id.startsWith(`edge.${e}.`)).map((r) => [r.id.slice(r.id.indexOf(".", r.id.indexOf(".") + 1) + 1), r.type]))]));
  return { forms: got.join("\n"), fields };
};
// The form of the problem of an adoption (D-310), from the behavior block, and the fields of ent.adoption-state it
// reads with their types: it travels with the tool in approach.json under the key adoption, as the forms of the register
// of sources do, and ont-check evaluates it on the facts it computes from the configuration. Null where the ontology has
// no form of derived.adoption-problem.
// ont: derived.adoption-problem, ent.adoption-state
export const ADOPTION_RULE = Symbol("derived.adoption-problem");
export const adoptionRule = (md, rows) => {
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "```behavior") continue;
    for (i++; i < lines.length && lines[i].trim() !== "```"; i++) {
      if (!lines[i].startsWith("derived.adoption-problem(")) continue;
      const form = [lines[i].trimEnd()];
      for (i++; i < lines.length && /^\s+\S/.test(lines[i]); i++) form.push(lines[i].trimEnd());
      const fields = Object.fromEntries(rows.filter((r) => r.id.startsWith("field.adoption-state.")).map((r) => [r.id.slice("field.adoption-state.".length), r.type]));
      return { form: form.join("\n"), fields };
    }
  }
  return null;
};
export const renderApproach = (ONT, retired, checks = [], guides = new Map(), taskNext = ONT[TASK_NEXT_RULE] ?? null, approval = ONT[APPROVAL_RULE] ?? null, sources = ONT[SOURCES_RULE] ?? null, adoption = ONT[ADOPTION_RULE] ?? null) =>
  `${JSON.stringify(
    {
      about: "Concept IDs, retired IDs and the checks of review and of run of the Ontology as Specification approach, generated by gen-approach.mjs from its ontology, catalogue and run guide. Copy it with the tool.",
      ids: Object.keys(ONT).sort(),
      retired: Object.fromEntries([...retired].sort(([a], [b]) => a.localeCompare(b))),
      checks: checks
        .filter((c) => untested(c.proof))
        .map(({ id, heading, concepts, given, when, then, proof }) => ({
          id,
          section: heading,
          concepts,
          given,
          when,
          then,
          proof,
          ...(proof === "run" && guides.has(id) ? { guide: guides.get(id) } : {}),
        })),
      ...(taskNext ? { taskNext } : {}),
      ...(approval ? { approval } : {}),
      ...(sources ? { sources } : {}),
      ...(adoption ? { adoption } : {}),
    },
    null,
    2,
  )}\n`;
// The sections of a run guide: for each check its anchor names, the page, the anchor of the heading
// that follows it, as GitHub writes it, and the SHA-256 of the section's text, from that heading to the
// next anchor. Pages are read in order; the first section that names a check is its section.
export const headingAnchor = (heading) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
export const guideSections = (pages, base, parse) => {
  const out = new Map();
  for (const f of pages) {
    const text = read(f);
    const anchors = parse(text);
    anchors.forEach((a, i) => {
      const rest = text.slice(a.index + a.raw.length, anchors[i + 1]?.index);
      const heading = rest.match(/^[ \t]*\n?[ \t]*#{2,3}[ \t]+(.+?)[ \t#]*$/m)?.[1];
      const body = rest.trim();
      for (const { id } of a.refs)
        if (id.startsWith("check.") && !out.has(id))
          out.set(id, {
            path: relative(base, f).split("\\").join("/"),
            anchor: heading ? headingAnchor(heading) : "",
            hash: createHash("sha256").update(body).digest("hex").slice(0, 12),
          });
    });
  }
  return out;
};

// Every key of the configuration the loader reads, and nothing else (D-96): the loader reads the
// configuration only through guardConfig, which refuses a key not listed here, and a test checks that
// the tool's README describes each one. A list's items are written "docSets[].files"; "classes" is an
// object whose keys are the project's own.
// ont: inv.tool-options-documented
export const CONFIG_KEYS = [
  "classes", "scoped", "ontology", "root", "agentInstructions", "glossaryOut", "mockup", "notYetShown", "oracle", "oracleScope", "adapter", "systemTests",
  "headings.implementation", "headings.retired", "headings.otherWords", "headings.divergences", "headings.history", "headings.gates", "auditKeys", "gatesRequired", "goalEnd",
  "decisions.file", "decisions.entry", "decisions.ref", "decisions.accepted", "decisions.supersedes", "decisions.source",
  "decisions.returnWhen", "decisions.processLayer", "decisions.extends", "decisions.overrides", "decisions.fromAcceptance",
  "sources.file", "sources.from", "code[].dir", "code[].match", "reviewPaths[].dir", "reviewPaths[].concepts",
  "manualRuns.dir", "manualRuns.require", "verdicts.dir", "verdicts.require", "records.latinOnly", "records.sealsFrom", "text.latinOnly", "text.latinExcept[].file", "text.latinExcept[].context", "text.latinExcept[].reason", "agentPaths.outside", "review.textChecks", "spend.fromLogs", "goals", "statements.todoHeadings", "reviewRounds.dir", "reviewRounds.gatesFrom", "taskRecords.dir", "taskRecords.pathsFrom", "mergeGate.paths", "mergeGate.rules", "mergeGate.codes", "mergeGate.taskState", "mergeGate.verdicts", "mergeGate.releases", "mergeGate.products", "narrowing", "ci.workflow", "budget.newInput", "budget.output", "budget.reserve", "protocolReleases.file", "protocolReleases.evidence", "releases.dir", "releases.pin", "releases.tool", "releases.evidence", "codeNames.require", "codeNames.owner", "approachIds.out", "approachIds.events",
  "contracts.out", "contracts.classes", "contracts.propertyCase", "map.file", "map.idColumn", "features.dir", "features.cover",
  "tests.dir", "tests.match", "tests.cover", "tests.checks",
  "testSuites[].name", "testSuites[].dir", "testSuites[].match", "testSuites[].cover", "testSuites[].checks", "testSuites[].screens", "testSuites[].proofByChecks", "testReport.exclude", "mutate.survivors",
  "checks.file", "checks.require", "checks.axes[].name", "checks.axes[].values", "checks.axes[].each", "checks.cannotOccur",
  "tickets.dir", "tickets.match",
  "docSets[].name", "docSets[].dir", "docSets[].match", "docSets[].files", "docSets[].cover", "docSets[].checks", "docSets[].scope",
  "references[].out", "references[].title", "references[].intro", "references[].classes", "references[].implementedOnly",
  "references[].ids", "references[].kinds", "references[].types", "references[].checks",
  "external[].ontology", "external[].checks",
];
// A key and every key above it: "checks.axes[].name" lets the loader read checks, checks.axes and the
// name of each of its items.
const KEY_PATHS = new Set(
  CONFIG_KEYS.flatMap((k) => k.split(".").map((_, i, a) => a.slice(0, i + 1).join("."))).flatMap((k) => [k, k.replace(/\[\]$/, "")]),
);
const FREE_KEYS = new Set(["classes", "goals", "goalEnd", "mergeGate.codes", "testSuites[].screens"]);
// The configuration as the loader may read it: an object or a list of it refuses a key that CONFIG_KEYS
// does not list, by whatever way the key is reached — a property, its descriptor, `in`, or the list of
// keys, which shows only the listed ones; values are returned as they are, objects in them guarded too.
export function guardConfig(value, path = "") {
  if (value === null || typeof value !== "object" || FREE_KEYS.has(path)) return value;
  const index = (prop) => typeof prop === "string" && /^\d+$/.test(prop);
  // The path of a key of this object or list, or null for what is not a key (a symbol, a method of a list).
  const keyOf = (target, prop) => {
    if (typeof prop === "symbol") return null;
    if (Array.isArray(target)) return index(prop) ? `${path}[]` : null;
    const key = path ? `${path}.${prop}` : prop;
    if (!KEY_PATHS.has(key)) throw new Error(`configuration key ${key} is read by the loader but not listed in CONFIG_KEYS (D-96)`);
    return key;
  };
  return new Proxy(value, {
    get(target, prop, receiver) {
      const key = keyOf(target, prop);
      return key === null ? Reflect.get(target, prop, receiver) : guardConfig(target[prop], key);
    },
    has(target, prop) {
      keyOf(target, prop);
      return Reflect.has(target, prop);
    },
    getOwnPropertyDescriptor(target, prop) {
      const key = keyOf(target, prop);
      const d = Reflect.getOwnPropertyDescriptor(target, prop);
      return d && key !== null && "value" in d ? { ...d, value: guardConfig(d.value, key) } : d;
    },
    ownKeys(target) {
      if (Array.isArray(target)) return Reflect.ownKeys(target);
      return Reflect.ownKeys(target).filter((k) => typeof k === "symbol" || KEY_PATHS.has(path ? `${path}.${k}` : k));
    },
  });
}

// Loads ont.config.json and resolves every path against the config file's directory. text, when given,
// is the configuration to use instead of the file's content, such as its staged version.
// The gates within a task's codes under mergeGate.codes (field.gate-proof.within, D-260): a list of codes is one
// gate of the task, named by none; an object gives its gates in their order, each { codes, names }, names being
// what the gate's own diagnostic names, such as the ID of the check of the blind walk.
// ont: field.gate-proof.within
export function gatesOfCodes(v) {
  if (Array.isArray(v)) return [{ gate: null, codes: [...v], names: null }];
  return Object.entries(v ?? {}).map(([gate, g]) => ({ gate, codes: [...(Array.isArray(g) ? g : (g?.codes ?? []))], names: Array.isArray(g) ? null : (g?.names ?? null) }));
}

export function loadConfig(configPath, text) {
  const file = resolve(configPath);
  const base = dirname(file);
  const raw = guardConfig(JSON.parse(text ?? read(file)));
  const at = (p) => (p ? resolve(base, p) : null);
  // Headings in another language are set in the config. Known divergences are found by the start of
  // their heading line, so "### Known divergences between code and ontology" matches the default.
  // Every key is named here, not spread from the config, so that the README test sees each one (D-96);
  // a key given as null, such as an implementation heading before code exists, stays null.
  const headings = {
    implementation: raw.headings?.implementation === undefined ? "## Implementation status" : raw.headings.implementation,
    retired: raw.headings?.retired === undefined ? "## Retired IDs" : raw.headings.retired,
    otherWords: raw.headings?.otherWords === undefined ? "## Other words" : raw.headings.otherWords,
    divergences: raw.headings?.divergences === undefined ? "### Known divergences" : raw.headings.divergences,
    history: raw.headings?.history === undefined ? "## Revision history" : raw.headings.history,
    // The heading of the records of stages and gates, one row per key (D-250); none unless the configuration names it.
    gates: raw.headings?.gates ?? null,
  };
  // classes: an array of class names, or an object { class: "Kind label" }. The order is the order
  // of kinds inside every definition table; labels, when given, are checked in the Kind column.
  const classes = Array.isArray(raw.classes) ? raw.classes : Object.keys(raw.classes);
  return {
    file,
    base,
    root: at(raw.root ?? "."),
    classes,
    kinds: Array.isArray(raw.classes) ? null : raw.classes,
    scoped: raw.scoped ?? [],
    headings,
    ontology: at(raw.ontology),
    // The list of the keys of an audit of the repository's obligations, read by the records of stages and gates
    // and by --gates (D-250); never derived from the records.
    // ont: ent.audit-key
    auditKeys: at(raw.auditKeys),
    decisions: raw.decisions && {
      file: at(raw.decisions.file),
      entry: new RegExp(raw.decisions.entry ?? "^### (D-\\d+) · .+$", "gm"),
      ref: new RegExp(raw.decisions.ref ?? "\\bD-\\d+\\b", "g"),
      accepted: new RegExp(raw.decisions.accepted ?? DEFAULT_ACCEPTED, "im"),
      supersedes: new RegExp(raw.decisions.supersedes ?? DEFAULT_SUPERSEDES, "im"),
      sourceLine: new RegExp(raw.decisions.source ?? DEFAULT_SOURCE, "im"),
      returnWhen: new RegExp(raw.decisions.returnWhen ?? DEFAULT_RETURN_WHEN, "im"),
      processLayer: new RegExp(raw.decisions.processLayer ?? DEFAULT_PROCESS_LAYER, "im"),
      extends: new RegExp(raw.decisions.extends ?? DEFAULT_EXTENDS, "im"),
      overrides: new RegExp(raw.decisions.overrides ?? DEFAULT_OVERRIDES, "im"),
      // The guard compares an accepted entry with its acceptance from the oldest commit that sets this
      // (rule.guard-from-acceptance, D-270).
      fromAcceptance: raw.decisions.fromAcceptance === true,
    },
    // Files of the agents' instructions, such as AGENTS.md, whose IDs and entries the check resolves.
    agentInstructions: (raw.agentInstructions ?? []).map(at),
    // Directories of code whose "ont:" names the check reads, besides the files of the implementation table.
    code: (raw.code ?? []).map((c) => ({ dir: at(c.dir), match: new RegExp(c.match ?? ".") })),
    // When set, an implemented concept that the files of its row do not name fails the check (D-66).
    // Directories of data whose changed files touch the concepts named, for --review (D-80).
    reviewPaths: (raw.reviewPaths ?? []).map((p) => ({ dir: at(p.dir), concepts: p.concepts ?? [] })),
    // Verdict records, one file per verdict, and whether every check of review or run of implemented
    // concepts needs a current record (D-157); kept as cfg.manualRuns, the name of its IDs.
    // Whether records of runs and rounds hold Latin letters only: a project's rule of language, such as
    // this repository's English only (D-03, D-151), not the approach's.
    // sealsFrom: where it is set at the base of a pull request, the guard requires a seal of every record
    // of the process written after the commit that brought the key into main (D-167).
    records: { latinOnly: raw.records?.latinOnly === true, sealsFrom: raw.records?.sealsFrom === true },
    // The text of the repository in letters of the Latin script, by the paths named and with the exceptions named,
    // each a context of a line of a file with its reason (rule.english-only, D-290).
    text: {
      latinOnly: (raw.text?.latinOnly ?? []).map(at),
      latinExcept: (raw.text?.latinExcept ?? []).map((e) => ({ file: at(e.file), context: String(e.context ?? ""), reason: String(e.reason ?? "") })),
    },
    // The paths the agent rules name exist, but those under the prefixes named outside the project (inv.agent-rule-paths-exist, D-290).
    agentPaths: raw.agentPaths ? { outside: [...(raw.agentPaths.outside ?? [])] } : null,
    // The checks of review --review lists for every change of text (field.agent-rules.text-checks, D-290).
    review: { textChecks: [...(raw.review?.textChecks ?? [])] },
    // Spend counted from the session logs, and the goals with their tasks, the units of spend (D-169).
    spend: { fromLogs: raw.spend?.fromLogs === true },
    goals: (() => {
      const g = raw.goals ?? {};
      for (const [k, v] of Object.entries(g)) if (!Array.isArray(v) || v.some((t) => typeof t !== "string")) throw new Error(`goals.${k} is not a list of tasks (D-169)`);
      return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, [...v]]));
    })(),
    // --gates is a refusal where the configuration at the base, or else this one, sets it (rule.gates-required, D-298).
    gatesRequired: raw.gatesRequired === true,
    // The end of each goal (ent.goal-end, D-298): whether its tasks are read by their records, and the probes of
    // gates it expects by task, each an object of its kind, check, gate within, code, probe or head, and about.
    // ont: ent.goal-end, field.goal-end.task-records, field.goal-end.proofs, field.goal-end.gates-by-tests
    goalEnd: (() => {
      const g = raw.goalEnd ?? {};
      const PROBE_KEYS = ["kind", "check", "within", "code", "probe", "head", "about"];
      for (const [goal, e] of Object.entries(g)) {
        if (!e || typeof e !== "object" || Array.isArray(e)) throw new Error(`goalEnd.${goal} is not an object of taskRecords, proofs and gatesByTests (D-298)`);
        for (const k of Object.keys(e)) if (!["taskRecords", "proofs", "gatesByTests"].includes(k)) throw new Error(`goalEnd.${goal}.${k} is none of taskRecords, proofs and gatesByTests (D-298)`);
        if (e.taskRecords !== undefined && typeof e.taskRecords !== "boolean") throw new Error(`goalEnd.${goal}.taskRecords is not true or false (D-298)`);
        // A task whose gate is held by its tests alone is listed by name, and never also expects probes (answer 1400 b).
        if (e.gatesByTests !== undefined && (!Array.isArray(e.gatesByTests) || e.gatesByTests.some((t) => typeof t !== "string" || !t))) throw new Error(`goalEnd.${goal}.gatesByTests is not a list of tasks (D-298)`);
        for (const t of e.gatesByTests ?? []) if (Object.hasOwn(e.proofs ?? {}, t)) throw new Error(`goalEnd.${goal}: ${t} is under both gatesByTests and proofs (D-298)`);
        for (const [task, ps] of Object.entries(e.proofs ?? {})) {
          if (!Array.isArray(ps)) throw new Error(`goalEnd.${goal}.proofs.${task} is not a list of probes (D-298)`);
          for (const p of ps) {
            if (!p || typeof p !== "object" || !["refusal", "pass"].includes(p.kind) || typeof p.check !== "string" || !p.check) throw new Error(`goalEnd.${goal}.proofs.${task}: a probe without its kind, refusal or pass, or its check (D-298)`);
            for (const k of Object.keys(p)) if (!PROBE_KEYS.includes(k)) throw new Error(`goalEnd.${goal}.proofs.${task}: ${k} is no field of a probe (${PROBE_KEYS.join(", ")}) (D-298)`);
          }
        }
      }
      return Object.fromEntries(Object.entries(g).map(([goal, e]) => [goal, { taskRecords: e.taskRecords !== false, gatesByTests: [...(e.gatesByTests ?? [])], proofs: Object.fromEntries(Object.entries(e.proofs ?? {}).map(([t, ps]) => [t, ps.map((p) => ({ ...p }))])) }]));
    })(),
    // The headings of the section What to do of a task's statement, whose numbered items a record of a gate
    // change names (D-170); "What to do" by default.
    statements: { todoHeadings: [...(raw.statements?.todoHeadings ?? ["What to do"])] },
    // The key was manualRuns; it is read as verdicts, and both at once are an error (D-157).
    manualRuns: (() => {
      if (raw.manualRuns && raw.verdicts) throw new Error("the configuration sets both manualRuns and verdicts: keep verdicts, the name of manualRuns since D-157");
      const v = raw.verdicts ?? raw.manualRuns;
      return v && { dir: at(v.dir), require: v.require === true };
    })(),
    // The keys of an earlier version the configuration still uses, each with the key to write instead.
    oldKeys: raw.manualRuns ? [["manualRuns", "verdicts"]] : [],
    // Records of the rounds of review, one file per round (D-99).
    // gatesFrom: the UTC time from which a round's finding `not fixable` carries the meaning of D-152.
    reviewRounds: raw.reviewRounds && {
      dir: at(raw.reviewRounds.dir),
      gatesFrom: (() => {
        const t = raw.reviewRounds.gatesFrom ?? null;
        const real = typeof t === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(t) && new Date(t).toISOString().replace(".000Z", "Z") === t;
        if (t !== null && !real) throw new Error(`reviewRounds.gatesFrom ${JSON.stringify(t)} is not a UTC time to the second, such as 2026-11-21T09:35:15Z (D-152)`);
        return t;
      })(),
    },
    // Records of a task's done and of the executor's spend, one file each (D-107, D-108).
    // pathsFrom: where the configuration of main sets it, a statement first approved after the commit of main that
    // brought the key in names its own paths, or done.mjs refuses it (field.task-statement.paths-from, D-280).
    taskRecords: raw.taskRecords && { dir: at(raw.taskRecords.dir), pathsFrom: raw.taskRecords.pathsFrom === true },
    // The merge gate on the server (D-158): the gate paths, which the guard holds, as paths from the root of
    // the repository, and the rule file of the ruleset of main and the permissions of Actions.
    // ont: field.merge-gate.gate-paths, field.merge-gate.rule-file, field.merge-gate.ci-workflow
    // codes: for each task whose gate a gate proof probes, the codes of the guard that refuse by its rules
    // (D-170), all of them; gates: the gates within it, in their order, where the configuration gives them as
    // an object of gates, each with its codes and what its own diagnostic names (field.gate-proof.within, D-260). taskState: the guard holds the merge by the state of the task where the configuration at the
    // base of a pull request sets it (D-260); the guard reads it from the base, never from here.
    // ont: field.merge-gate.task-state
    mergeGate: raw.mergeGate && { paths: [...(raw.mergeGate.paths ?? [])], rules: at(raw.mergeGate.rules), codes: Object.fromEntries(Object.entries(raw.mergeGate.codes ?? {}).map(([k, v]) => [k, gatesOfCodes(v).flatMap((g) => g.codes)])), gates: Object.fromEntries(Object.entries(raw.mergeGate.codes ?? {}).map(([k, v]) => [k, gatesOfCodes(v)])), taskState: raw.mergeGate.taskState === true, verdicts: raw.mergeGate.verdicts === true, releases: raw.mergeGate.releases === true, products: [...(raw.mergeGate.products ?? [])].map(at) },
    // The workflow file of the project's full check in CI (D-158); a configuration without it is reported.
    ci: raw.ci && { workflow: at(raw.ci.workflow) },
    // Where it is set at the base of a pull request, a narrowing of this configuration needs an accepted
    // entry that names it (rule.narrowing-by-entry, D-262); the check reads it from the base.
    narrowing: raw.narrowing === true,
    // The approach's own releases (D-260): the file of their entries, in the approach's repository only.
    protocolReleases: raw.protocolReleases && { file: at(raw.protocolReleases.file ?? "releases.md"), evidence: [...(raw.protocolReleases.evidence ?? [])].map(at) },
    // A product's releases and deployments, one file each, and the pin of the protocol whose hash a
    // release records (D-111).
    releases: raw.releases && { dir: at(raw.releases.dir), pin: at(raw.releases.pin), evidence: raw.releases.evidence === true },
    // The keys budget.newInput, budget.output and budget.reserve are retired (D-209): a task has no limit,
    // reserve or stop by tokens; each given gives a line of information on the error stream, so that no
    // output a command prints for a machine changes, and the command goes on.
    // ont: rule.spend-reported
    ...(() => {
      for (const k of ["newInput", "output", "reserve"])
        if (raw.budget && Object.hasOwn(raw.budget, k)) process.stderr.write(`info · the configuration key budget.${k} is retired (D-209): spend has no limit, and the key changes nothing\n`);
      return {};
    })(),
    // When owner is set, a file of the code directories that names no defined concept fails the check (D-75).
    codeNames: { require: raw.codeNames?.require === true, owner: raw.codeNames?.owner === true },
    // Set only in the approach's own repository: where gen-approach.mjs writes the approach's IDs.
    // events: the checks of review are listed by the events of a diff too (D-292), where the configuration of the
    // checked tree sets it, so that a change checked before it, by its own configuration, is read as before.
    approachIds: raw.approachIds && { out: at(raw.approachIds.out), events: raw.approachIds.events === true },
    glossaryOut: at(raw.glossaryOut),
    contracts: raw.contracts && {
      out: at(raw.contracts.out),
      classes: raw.contracts.classes ?? ["field", "edge"],
      propertyCase: raw.contracts.propertyCase ?? "camel",
    },
    mockup: (raw.mockup ?? []).map(at),
    map: raw.map && { file: at(raw.map.file), idColumn: raw.map.idColumn ?? 2 },
    features: raw.features && {
      dir: at(raw.features.dir),
      cover: raw.features.cover ?? [],
    },
    // Test suites: each names the classes whose implemented concepts it must prove. The older
    // single "tests" key is a suite without a name.
    testSuites: [
      ...(raw.tests ? [{ name: "", dir: raw.tests.dir, match: raw.tests.match, cover: raw.tests.cover, checks: raw.tests.checks }] : []),
      ...(raw.testSuites ?? []),
    ].map(
      (t) => ({
        name: t.name ?? "",
        // "." and the empty path are the configuration's directory, as release.mjs reads them (D-146).
        dir: resolve(base, t.dir || "."),
        match: new RegExp(t.match ?? "\\.test\\.[a-z]+$"),
        cover: t.cover ?? [],
        // Checks the suite must implement, such as the checks it runs with a judge (D-60).
        checks: t.checks ?? [],
        // The state of the screen of each judged check of a view the suite names (D-202).
        // ont: field.test-suite.screens
        screens: t.screens ?? {},
        // A suite whose classes are proven only by a check of their concept (D-202).
        // ont: field.test-suite.proof-by-checks
        proofByChecks: t.proofByChecks === true,
      }),
    ),
    checks: raw.checks && {
      file: at(raw.checks.file),
      require: raw.checks.require ?? DEFAULT_REQUIRE,
      // Axes the catalogue must cover (D-62): "outcome" for the outcome axis of every action, or
      // { "name", "values", "each" } for an axis of the project's own.
      axes: (raw.checks.axes ?? []).map((a) => (a === "outcome" ? OUTCOME_AXIS : { name: a.name, values: a.values, each: a.each ?? [] })),
      cannotOccur: raw.checks.cannotOccur ?? "^- Cannot occur:",
    },
    tickets: raw.tickets && {
      dir: at(raw.tickets.dir),
      match: new RegExp(raw.tickets.match ?? "\\.md$"),
    },
    // The register of sources (D-306, D-308): its one file, relative to the configuration, and the time from which a
    // version of a task's statement names its sources (D-307); null where the configuration names no register.
    // ont: field.source-register.file, field.source-register.from
    sources: raw.sources?.file
      ? {
          file: at(raw.sources.file),
          // from: the UTC time from which a version of a statement first reviewed names its sources (D-307, D-309).
          from: (() => {
            const t = raw.sources.from ?? null;
            if (t !== null && !(typeof t === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(t) && !Number.isNaN(Date.parse(t))))
              throw new Error(`sources.from ${JSON.stringify(t)} is not a UTC time to the second, such as 2026-12-11T09:00:00Z (D-309)`);
            return t;
          })(),
        }
      : null,
    // Documentation: sets of hand-written pages anchored to concepts, and generated reference pages.
    docSets: (raw.docSets ?? []).map((d) => ({
      name: d.name ?? "",
      dir: at(d.dir),
      // A set of pages named one by one, such as a README and the agent instructions, instead of every
      // page under a directory; a README named here is read like any page (D-96).
      files: d.files ? d.files.map(at) : null,
      match: new RegExp(d.match ?? "\\.md$"),
      cover: d.cover ?? [],
      // Proofs whose checks the set must name, ["run"] for a run guide (D-156); the earlier ["manual"]
      // asks for the checks of run and for those still manual, and the check says to write run.
      checks: (d.checks ?? []).flatMap((p) => (p === OLD_PROOF ? ["run", OLD_PROOF] : [p])).filter((p, i, a) => a.indexOf(p) === i),
      oldChecks: (d.checks ?? []).includes(OLD_PROOF),
      scope: d.scope ?? "implemented",
    })),
    references: (raw.references ?? []).map((r) => ({
      out: at(r.out),
      title: r.title,
      intro: r.intro,
      classes: r.classes,
      implementedOnly: r.implementedOnly,
      ids: r.ids,
      kinds: r.kinds,
      types: r.types,
      checks: r.checks,
    })),
    // Other ontologies whose IDs may appear here as examples, such as a worked example inside the
    // repository of a method: their IDs and checks are known, but they are not this ontology's.
    external: (raw.external ?? []).map((e) => ({ ontology: at(e.ontology), checks: at(e.checks) })),
    notYetShown: raw.notYetShown ?? [],
    // The oracle (D-93): formal forms in behavior blocks of the ontology, traces in the catalogue.
    oracle: Boolean(raw.oracle),
    // The oracle's limited scope (D-299): the IDs of the rows whose formal forms, and of the checks whose traces,
    // the oracle requires; every other row and check stays prose. Absent, the oracle's scope is the whole ontology.
    // ont: inv.form-per-row, inv.trace-per-check
    oracleScope: raw.oracleScope === undefined ? null : (() => {
      if (!Array.isArray(raw.oracleScope) || raw.oracleScope.some((x) => typeof x !== "string" || !x)) throw new Error("oracleScope is not a list of IDs of rows and checks (D-299)");
      return [...raw.oracleScope];
    })(),
    // The code adapter and the files of tests written against a system (D-101, D-102).
    adapter: at(raw.adapter),
    systemTests: (raw.systemTests ?? []).map(at),
    // The report of a run of the tests (D-202): where it is set, at the base of a pull request or here,
    // ont-check --report DIR [--base REF] reads the TAP report of node --test of the run of each file of each suite,
    // alone, of every suite but those it leaves out by name, given the base only those the base leaves out too
    // (leftOut, D-232), and of each file of systemTests.
    // ont: ent.test-report, field.test-report.exclude
    testReport: raw.testReport && { exclude: [...(raw.testReport.exclude ?? [])] },
    // The baseline of survivors of --mutate (D-202), "<concept> · <from> → <to>" each.
    // ont: concept.mutation-baseline
    mutate: raw.mutate && { survivors: raw.mutate.survivors ? [...raw.mutate.survivors] : null },
  };
}

// Files under dir (recursively) whose relative path matches the pattern, README.md excluded. A directory
// whose name matches is not a file to read.
export const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};
export const listFiles = (dir, match) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .map(String)
        .filter((f) => match.test(f) && !/(^|\/)README\.md$/.test(f))
        .sort()
        .map((f) => join(dir, f))
        .filter(isFile)
    : [];

// The pages of a doc set: those it names that exist, or every page under its directory but a README.
// ont: field.doc-set.files
export const docSetFiles = (d) => (d.files ? d.files.filter(isFile) : listFiles(d.dir, d.match));

// Tags in tests and ticket scenarios: [check.loan.renew-while-held] or [rule.renewal, field.loan.renewals].
export const tagIds = (text, classes) => {
  const id = `(?:${classes.join("|")})\\.[a-z0-9-]+(?:\\.[a-z0-9-]+)*`;
  return [...text.matchAll(new RegExp(`\\[(${id}(?:\\s*,\\s*${id})*)\\]`, "g"))].flatMap((m) =>
    m[1].split(",").map((x) => x.trim()),
  );
};

export const idPattern = (classes) =>
  new RegExp(`^(?:${classes.join("|")})\\.[a-z0-9-]+(?:\\.[a-z0-9-]+)*$`);

// IDs are written in backticks in Markdown: `field.loan.due-date`. Anything else is prose.
export const backtickIds = (text, classes) => {
  const isId = idPattern(classes);
  return [...text.matchAll(/`([a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+)`/g)]
    .map((m) => m[1])
    .filter((x) => isId.test(x));
};

// Code blocks and inline code in Markdown show anchors and names as examples; they are not the page's
// own. A code block is fenced by three or more backticks or tildes, at the start of a line or of a list
// item, and closed by a fence of the same character at least as long, indented by up to three spaces
// more than the fence's list item; or else it runs to the end of that item or of the page. Or it is
// indented by four spaces or a tab more than the list item it is in, where it does not continue a
// paragraph. Block quotes are not followed: a fence inside one is read as text. markdownRuns returns the
// text in runs, [{ code, text }], which joined give the text back.
export const markdownRuns = (md) => {
  const runs = [];
  // The open fence: its run of backticks or tildes, and the column where its list item's content starts,
  // 0 outside a list.
  let fence = null;
  // Whether an indented line starts or continues a code block here: at the start, and after a blank line,
  // a heading, a fenced block or an indented block; not after a line of text.
  let indentable = true;
  // The column where the content of the list item the text is in starts, 0 outside a list. A line
  // indented less ends the item after a blank line.
  let item = 0;
  let blank = true;
  for (const line of md.split(/(?<=\n)/)) {
    const body = line.replace(/\r?\n$/, "");
    const indent = body.match(/^ */)[0].length;
    if (fence?.column && body.trim() && indent < fence.column) fence = null;
    if (!fence && body.trim() && indent < item && blank) item = 0;
    const marker = fence ? null : body.match(/^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}(?=\S)/);
    if (marker) item = marker[0].length;
    let code = true;
    const open = fence ? null : body.match(/^( {0,3}(?:(?:[-+*]|\d{1,9}[.)]) {1,4})?)( {0,3})(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const m = body.match(/^( *)(`{3,}|~{3,})[ \t]*$/);
      if (m && m[1].length - fence.column <= 3 && m[2][0] === fence.run[0] && m[2].length >= fence.run.length) fence = null;
      indentable = true;
    } else if (open && !(open[3][0] === "`" && open[4].includes("`")))
      fence = { run: open[3], column: /[-+*.)] +$/.test(open[1]) ? open[1].length : 0 };
    else if (!body.trim()) {
      code = false;
      indentable = true;
    } else if (!(indentable && (indent >= item + 4 || (!item && /^\t/.test(body))))) {
      code = false;
      indentable = /^ {0,3}#{1,6}(?:[ \t]|$)/.test(body);
    }
    blank = !body.trim();
    if (runs.at(-1)?.code === code) runs.at(-1).text += line;
    else runs.push({ code, text: line });
  }
  return runs;
};
export const withoutExamples = (md) =>
  markdownRuns(md)
    .map((r) => (r.code ? "" : r.text.replace(/`[^`\n]*`/g, "")))
    .join("");

// Code names the concepts it implements in a comment, "// ont: rule.renewal, inv.within-limit", the
// form of a doc anchor without the HTML comment (D-57). The marker is read as text, without a parser
// per language, so any comment syntax works. Every name after it counts, whatever its class, so that
// a misspelled class fails like a misspelled name. A stamp after @ is dropped, so a doc anchor in a file
// of the implementation table names its concepts too; in Markdown, examples are not read.
// ont: derived.named-in-code, inv.code-names-resolve
const ID_REF = "[a-z][a-z0-9-]*(?:\\.[a-z0-9-]+)+(?:@[0-9a-f]+)?";
export const codeNames = (text, markdown = false) =>
  [...(markdown ? withoutExamples(text) : text).matchAll(new RegExp(`\\bont:[ \\t]*(${ID_REF}(?:[ \\t]*,[ \\t]*${ID_REF})*)`, "g"))]
    .flatMap((m) => m[1].split(","))
    .map((x) => x.trim().replace(/@.*$/, ""));

// A section runs from its heading to the next heading of the same or a higher level.
export function section(md, heading) {
  const start = md.indexOf(heading);
  if (start < 0) throw new Error(`Section "${heading}" not found`);
  const level = heading.match(/^#+/)[0].length;
  const next = new RegExp(`\\n#{1,${level}} `, "g");
  next.lastIndex = start + heading.length;
  const end = next.exec(md);
  return md.slice(start, end ? end.index : undefined);
}

// A definition row: | Kind | `id` | Term | Definition |, or | Kind | `id` | Term | Type | Definition |
// in tables that carry types. The Kind cell holds no backticks, which keeps implementation rows
// (| `id` | `path` | note |) and retired rows out.
const ID_CELL = /^`([a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+)`$/;

// The glossary is the set of definition rows, wherever they sit in the ontology: one row per
// concept, in tables grouped by entity. Returns { ONT: { id: { name, def } }, rows, notes } in
// document order; each row knows its table (a run of consecutive table lines), its section heading,
// its Kind and Type cells and its line. notes maps each section heading to the lines of text outside
// its tables: the notes that add detail to its concepts.
export function parseGlossary(md) {
  const ONT = {};
  const rows = [];
  const notes = new Map();
  let table = 0;
  let inTable = false;
  let heading = "";
  for (const line of md.split("\n")) {
    if (/^## /.test(line)) heading = line.slice(3).trim();
    const pipe = line.startsWith("|");
    if (pipe && !inTable) table += 1;
    inTable = pipe;
    if (!pipe && line.trim() && !/^#/.test(line)) notes.set(heading, [...(notes.get(heading) ?? []), line.trim()]);
    if (!/^\|.*\|\s*$/.test(line)) continue;
    const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
    if (cells.length < 4 || cells.length > 5 || cells[0].includes("`")) continue;
    const m = cells[1].match(ID_CELL);
    if (!m) continue;
    const [kind, , name] = cells;
    const [type, def] = cells.length === 5 ? [cells[3], cells[4]] : [null, cells[3]];
    const id = m[1];
    if (ONT[id]) throw new Error(`Duplicate ID in the glossary: ${id}`);
    ONT[id] = { name, def: def.replace(/`/g, "") };
    rows.push({ table, heading, kind, id, type: type?.replace(/`/g, "") ?? null, line });
  }
  if (!rows.length) throw new Error("The glossary is empty: no | Kind | `id` | Term | Definition | rows");
  Object.defineProperty(ONT, TASK_NEXT_RULE, { value: taskNextRule(md, rows) });
  Object.defineProperty(ONT, APPROVAL_RULE, { value: approvalRule(md) });
  Object.defineProperty(ONT, SOURCES_RULE, { value: sourcesRule(md, rows) });
  Object.defineProperty(ONT, ADOPTION_RULE, { value: adoptionRule(md, rows) });
  return { ONT, rows, notes };
}

// English only (D-03, D-290): the files under the paths text.latinOnly names, every file that is no binary one
// (it holds no zero byte) outside .git and node_modules, hold letters of the Latin script only, outside the links
// of the web and the contexts text.latinExcept names in their file. The configuration the check runs with is
// read by its values, not by its bytes: a writer that rewrites it through JSON.stringify turns its \u escapes
// into letters, so every key and string value of it is held, escaped or not, but the contexts of
// text.latinExcept and the headings of statements.todoHeadings, which name text in another language on purpose;
// a configuration that does not parse is read as text. That a text in Latin letters is English is the
// reviewer's, by the check of review of English text the root lists for every change of text.
// ont: rule.english-only
const NOT_LATIN = /[^\P{L}\p{Script=Latin}]/u;
const WEB_LINK = /\bhttps?:\/\/[^\s<>`"'|,;()\[\]]+/gi;
// A destination of a Markdown link in angle brackets is read whole, to its closing bracket.
const WEB_BRACKETED = /<https?:\/\/[^<>\s]*>/gi;
const UNWALKED = new Set([".git", "node_modules"]);
const ESCAPE = /\\u([0-9a-fA-F]{4})/g;
// The values of the configuration that name text in another language on purpose, by their path of keys.
const FOREIGN_ON_PURPOSE = [/^text\.latinExcept\.\d+\.context$/, /^statements\.todoHeadings\.\d+$/];
const configValueProblems = (text, rel, except) => {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const lines = text.split("\n").map((l) => l.replace(ESCAPE, (_, h) => String.fromCharCode(parseInt(h, 16))));
  const lineOf = (s, letter) => {
    const quoted = JSON.stringify(s).slice(1, -1);
    const at = lines.findIndex((l) => l.includes(quoted));
    return (at >= 0 ? at : Math.max(0, lines.findIndex((l) => l.includes(letter)))) + 1;
  };
  const out = [];
  const hold = (s) => {
    let v = s.replace(WEB_BRACKETED, " ").replace(WEB_LINK, " ");
    for (const e of except) v = v.split(e.context).join(" ");
    const m = v.match(NOT_LATIN);
    if (m) out.push(`${rel}:${lineOf(s, m[0])}: the letter ${m[0]} is not Latin`);
  };
  const walk = (v, path) => {
    if (typeof v === "string") {
      if (!FOREIGN_ON_PURPOSE.some((p) => p.test(path))) hold(v);
    } else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        hold(k);
        walk(x, path ? `${path}.${k}` : k);
      }
    }
  };
  walk(parsed, "");
  return out;
};
export function latinTextProblems(cfg, { read = (f) => readFileSync(f), extra = [] } = {}) {
  const files = new Set(extra);
  const walk = (p) => {
    if (!existsSync(p)) return;
    if (statSync(p).isDirectory()) {
      for (const e of readdirSync(p)) if (!UNWALKED.has(e)) walk(join(p, e));
    } else files.add(p);
  };
  (cfg.text?.latinOnly ?? []).forEach(walk);
  const out = [];
  for (const f of [...files].sort()) {
    const raw = read(f);
    const buf = typeof raw === "string" ? Buffer.from(raw, "utf8") : raw;
    if (buf.includes(0)) continue;
    const except = (cfg.text?.latinExcept ?? []).filter((e) => e.file === f && e.context);
    const rel = relative(cfg.base, f).split(sep).join("/");
    const byValues = f === cfg.file ? configValueProblems(buf.toString("utf8"), rel, except) : null;
    if (byValues) {
      out.push(...byValues);
      continue;
    }
    buf
      .toString("utf8")
      .split("\n")
      .forEach((l, i) => {
        let line = l.replace(WEB_BRACKETED, " ").replace(WEB_LINK, " ");
        for (const e of except) line = line.split(e.context).join(" ");
        const m = line.match(NOT_LATIN);
        if (m) out.push(`${rel}:${i + 1}: the letter ${m[0]} is not Latin`);
      });
  }
  return out;
}

// The paths the agent rules name exist (D-290): a code span of a file of agentInstructions that is a path of
// the repository, two parts or more joined by slashes, or one part ending with a slash, with no space, no
// scheme and no part "." or "..", a line number after a colon left aside, exists from the file's directory or
// from the root, unless it starts with a prefix agentPaths.outside names, a path of the approach outside the
// project. A span of one file name, with an extension some file of the root's tree has, is a path too: it
// exists in the file's directory, the root, a directory a file of the instructions names with its slash, or a
// directory of agentPaths.outside in the repository of the approach this tool runs from. The file of the releases of the
// protocol the configuration names, which its first release writes, exists before it. A command, a pattern of
// names, a URL and a dotted ID or key, whose last part is no extension of the tree, are no paths.
// ont: inv.agent-rule-paths-exist
const PATH_SPAN = /`([^`\n]+)`/g;
const A_PATH = /^(?:[A-Za-z0-9_.@-]+\/)+(?:[A-Za-z0-9_.@-]+)?$/;
const A_NAME = /^[A-Za-z0-9_@-][A-Za-z0-9_.@-]*\.([A-Za-z0-9]+)$/;
const SKIP_DIRS = new Set([".git", "node_modules"]);
const APPROACH_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const treeExtensions = (root) => {
  const out = new Set();
  const walk = (d) => {
    let entries = [];
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(join(d, e.name));
      } else if (e.name.lastIndexOf(".") > 0) out.add(e.name.slice(e.name.lastIndexOf(".") + 1));
    }
  };
  walk(root);
  return out;
};
export function agentPathProblems(cfg, { read = (f) => readFileSync(f, "utf8"), exists = existsSync, extensions = null } = {}) {
  if (!cfg.agentPaths) return [];
  const exts = extensions ?? treeExtensions(cfg.root);
  // The file of the releases of the protocol, which the first release writes, is no stale path before it.
  const named = new Set([cfg.protocolReleases?.file].filter(Boolean));
  const spans = cfg.agentInstructions.filter((f) => exists(f)).map((f) => ({
    f,
    lines: read(f).split("\n").map((l) => [...l.matchAll(PATH_SPAN)].map((m) => m[1].replace(/:\d+(?:[-\u2013]\d+)?$/, ""))),
  }));
  const isPath = (p) => A_PATH.test(p) && !p.split("/").some((x) => x === "." || x === "..");
  // The directories the instructions name with their slash, and those of the approach outside the project, in
  // the repository of the approach this tool runs from.
  const dirs = new Set();
  for (const { f, lines } of spans)
    for (const p of lines.flat())
      if (isPath(p) && p.endsWith("/")) for (const d of [dirname(f), cfg.root]) if (exists(join(d, p))) dirs.add(join(d, p));
  for (const o of cfg.agentPaths.outside) if (exists(join(APPROACH_ROOT, o))) dirs.add(join(APPROACH_ROOT, o));
  const out = [];
  for (const { f, lines } of spans) {
    const rel = relative(cfg.root, f).split(sep).join("/");
    lines.forEach((ps, i) => {
      for (const p of ps) {
        const name = !p.includes("/") && p.match(A_NAME);
        if (name ? !exts.has(name[1]) : !isPath(p)) continue;
        if (cfg.agentPaths.outside.some((o) => p.startsWith(o))) continue;
        const from = name ? [dirname(f), cfg.root, ...dirs] : [dirname(f), cfg.root];
        if (from.some((d) => named.has(join(d, p)) || exists(join(d, p)))) continue;
        out.push(`${rel}:${i + 1}: ${p}`);
      }
    });
  }
  return out;
}

// The check catalogue: | `check.section.name` | `id`, `id` | GIVEN | WHEN | THEN | auto, judged, review or run |,
// under one "## Section" per entity. A check states what must hold in product terms, for any
// implementation; tests implement it and carry its ID in their title.
export const slug = (heading) => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// The key of an ontology or catalogue section, which a check's ID names: the code span in the heading,
// so that a heading in any language can carry one (`## Préstamo \`loan\``), or else the Latin letters
// and digits of the heading. A key written in a heading is one span of lowercase letters, digits and
// hyphens; the check reports any other.
export const keySpans = (heading) => [...heading.matchAll(/`([^`]*)`/g)].map((m) => m[1]);
export const SECTION_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const sectionKey = (heading) => slug(keySpans(heading)[0] ?? heading);
// The classes a check of each is required of where checks.require is not set (inv.required-concepts-checked); with no
// key checks at all, the full check refuses rows of these classes (D-296).
export const DEFAULT_REQUIRE = ["inv", "rule"];

// Completeness axes (D-62): the forks along which behavior diverges. Every action has the outcome axis,
// which a configuration turns on by listing "outcome"; a project may add axes of its own. A value is
// written `axis: value`, or alone for the outcome axis.
// ont: concept.completeness-axis
export const OUTCOME_AXIS = { name: "outcome", values: ["success", "refusal", "empty", "error", "silence"], each: ["action"] };
export const axisValue = (v) => {
  const m = v.match(/^([^:]+):\s*(.+)$/);
  return m ? [m[1].trim(), m[2].trim()] : ["outcome", v.trim()];
};
// A line of the catalogue that rules values out, `- Cannot occur: `action.renew` silence — why`: the
// concepts it names, the values, and the reason after the dash. Without concepts it rules a value out
// for the whole catalogue.
export const parseCannotOccur = (md, prefix) =>
  [...md.matchAll(new RegExp(`${prefix}[ \\t]*(.*)$`, "gm"))].map((m) => {
    const dash = m[1].match(/\s+[—-]\s+/);
    const [head, reason] = dash ? [m[1].slice(0, dash.index), m[1].slice(dash.index + dash[0].length)] : [m[1], ""];
    const ids = [...head.matchAll(/`([^`]+)`/g)].map((x) => x[1]);
    const values = head.replace(/`[^`]+`,?/g, "").split(",").map((v) => v.trim()).filter(Boolean);
    return { ids, values, reason: reason.trim(), line: m[0] };
  });

export function parseChecks(md) {
  const checks = [];
  const unreadable = [];
  Object.defineProperty(checks, "unreadable", { value: unreadable });
  let heading = "";
  for (const line of md.split("\n")) {
    if (/^## /.test(line)) heading = line.slice(3).trim();
    // Every line that holds a pipe has its first cell read, whatever its layout: its opening pipe, its final
    // pipe and its indentation each present or missing (inv.check-row-readable, D-202).
    if (!line.includes("|")) continue;
    const opens = /^\|/.test(line);
    const closes = /\|\s*$/.test(line);
    const indented = /^\s/.test(line);
    const cells = line.trim().replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
    // A line with no pipe before it is a row only when its first cell looks like a check.
    if (!/^\s*\|/.test(line) && !/^(?:check\.|`)/.test(cells[0])) continue;
    const plain = opens && closes;
    const m = cells[0].match(/^`(check\.[a-z0-9-]+(?:\.[a-z0-9-]+)*)`$/);
    // A row that looks like a check, its first cell starting with check. or a backtick, and gives no ID of
    // a check in backticks, or that is indented, has no opening pipe or no final pipe, is named, never
    // skipped (D-202).
    if (!m || !plain) {
      const layout = [indented && "indented before its first pipe", !/^\s*\|/.test(line) && "with no opening pipe", !closes && "with no final pipe"].filter(Boolean);
      if (/^(?:check\.|`)/.test(cells[0])) unreadable.push(`${cells[0]} under "${heading}"${layout.length ? `, ${layout.join(", ")}` : ""}`);
      continue;
    }
    const [, concepts = "", given = "", when = "", then = "", proof = "", covers = ""] = cells;
    checks.push({
      id: m[1],
      heading,
      section: sectionKey(heading),
      concepts: [...concepts.matchAll(/`([^`]+)`/g)].map((x) => x[1]),
      given,
      when,
      then,
      proof,
      // An optional seventh cell names the axis values the check covers (D-62).
      covers: covers.split(",").map((v) => v.trim()).filter(Boolean),
      cells: cells.length,
    });
  }
  return checks;
}

// Implementation status: | `id` | `path`, `path` | note | under the implementation heading. Concepts
// realised in the same files may share a row: | `id`, `id` | `path` | |. Returns [id, files] pairs, one
// per concept; an empty list when the heading is unset or absent.
export function parseImplemented(md, heading) {
  if (!heading || !md.includes(heading)) return [];
  return [
    ...section(md, heading).matchAll(/^\|\s*(`[a-z][a-z0-9.-]+`(?:\s*,\s*`[a-z][a-z0-9.-]+`)*)\s*\|([^|]*)\|/gm),
  ].flatMap((r) => {
    const files = [...r[2].matchAll(/`([^`]+)`/g)].map((x) => x[1]);
    return [...r[1].matchAll(/`([^`]+)`/g)].map((x) => [x[1], files]);
  });
}

// Retired IDs: | `old.id` | `new.id` or — | D-nn |. An ID that had to change stays resolvable here,
// so append-only records such as the decision log never need editing.
export function parseRetired(md, heading) {
  if (!heading || !md.includes(heading)) return new Map();
  return new Map(
    [...section(md, heading).matchAll(/^\|\s*`([a-z][a-z0-9.-]+)`\s*\|([^|]*)\|/gm)].map((m) => [
      m[1],
      (m[2].match(/`([^`]+)`/) ?? [])[1] ?? null,
    ]),
  );
}

// The stages of field.concept.stage, in the order of the process (D-250).
// ont: field.concept.stage
export const STAGES = [
  "any-time", "ontology-and-decision", "code", "docs-and-generated", "checks-catalogue", "tests", "ticket", "statement", "statement-review",
  "approval", "budget", "owner-question", "result-review-and-verdicts", "done-record", "commit", "merge", "after-merge", "release-and-deploy",
];
// The kinds of a mark of field.concept.hold, the closed list of the rule of need (D-250).
// ont: field.concept.hold
export const MARK_KINDS = ["proved by a test of the tool", "caught by other gates", "a rare history in the limitations", "not of this project"];
// The classes of the obligations, which alone have a stage and a gate or mark.
export const OBLIGATION_CLASSES = ["rule", "inv", "derived", "action"];
// A key of a sentence of the prose: file:line#n, the n-th obligation of that line at the audit's commit.
export const TEXT_KEY = /^[^\s`#]+:\d+#\d+$/;
const OBLIGATION_ID = /^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/;

// The cell of the gate or mark of a record: `gate`, `mark: <kind>` or `waits for <task>`; anything else has no form.
export const holdOf = (cell) => {
  if (cell === "gate") return { form: "gate", text: cell };
  const mark = cell.match(/^mark:\s*(.*)$/);
  if (mark) return { form: "mark", kind: mark[1].trim(), text: cell };
  const wait = cell.match(/^waits for ([a-z0-9][a-z0-9.-]*)$/);
  if (wait) return { form: "waits", task: wait[1], text: cell };
  return { form: null, text: cell };
};

// The records of stages and gates: | `key` | stage | gate or mark | holder | reason |, the rows of the one table
// under the heading, with the line of each in the ontology. A heading the ontology does not hold is an error.
// ont: field.concept.stage, field.concept.hold, inv.obligation-record-formed
export function parseObligationRecords(md, heading) {
  if (!md.includes(heading)) throw new Error(`the section "${heading}" is not in the ontology`);
  const start = md.indexOf(heading);
  const first = md.slice(0, start).split("\n").length;
  const rows = [];
  section(md, heading).split("\n").forEach((line, i) => {
    if (!line.startsWith("|")) return;
    const cells = line.trim().replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c)) || cells[0] === "Key") return;
    rows.push({
      line: first + i,
      cells: cells.length,
      key: cells[0].match(/^`([^`]+)`$/)?.[1] ?? cells[0],
      stage: cells[1] ?? "",
      hold: holdOf(cells[2] ?? ""),
      holder: cells[3] ?? "",
      reason: cells[4] ?? "",
    });
  });
  return rows;
}

// The list of the audit's keys: { "keys": [{ key, group, stage, decision, task }] }, a Map by key. A list that does
// not read, a key out of its form or listed twice is an error that names the file (D-250).
// ont: ent.audit-key, field.audit-key.key, field.audit-key.group, field.audit-key.stage, field.audit-key.decision, field.audit-key.task
export function readAuditKeys(file) {
  const fail = (what) => {
    throw new Error(`the list of the audit's keys ${file}: ${what}`);
  };
  let doc;
  try {
    doc = JSON.parse(read(file));
  } catch (e) {
    fail(`does not read: ${e.message}`);
  }
  if (!Array.isArray(doc?.keys)) fail('no list "keys"');
  const keys = new Map();
  for (const k of doc.keys) {
    const name = typeof k?.key === "string" ? k.key : JSON.stringify(k?.key);
    if (typeof k?.key !== "string" || !(OBLIGATION_ID.test(k.key) || TEXT_KEY.test(k.key))) fail(`${name}: no ID and no key of text`);
    if (keys.has(k.key)) fail(`${k.key} is listed twice`);
    if (typeof k.group !== "string" || !k.group) fail(`${k.key}: no group`);
    if (!STAGES.includes(k.stage)) fail(`${k.key}: stage ${JSON.stringify(k.stage)} is not one of the stages of field.concept.stage`);
    if (k.decision !== "gate" && !MARK_KINDS.includes(k.decision)) fail(`${k.key}: decision ${JSON.stringify(k.decision)} is neither gate nor a kind of the closed list`);
    if (k.decision === "gate" && (typeof k.task !== "string" || !k.task)) fail(`${k.key}: the decision gate with no task`);
    if (k.decision !== "gate" && k.task !== undefined) fail(`${k.key}: a task for a decision that is no gate`);
    keys.set(k.key, { group: k.group, stage: k.stage, decision: k.decision, task: k.task ?? null });
  }
  return keys;
}

// Other words (D-91): words people may use for a concept that are not its term, one row each under the
// configured heading, | word | `id` |. No section, or an empty one, lists none.
export function parseOtherWords(md, heading) {
  if (!heading || !md.includes(heading)) return [];
  return [...section(md, heading).matchAll(/^\|[ \t]*([^|`\n]*?)[ \t]*\|[ \t]*`([a-z][a-z0-9.-]+)`[ \t]*\|/gm)]
    .filter((m) => m[1] && !/^:?-+:?$/.test(m[1]))
    .map((m) => ({ word: m[1], id: m[2] }));
}

// The text a reader of a page sees, with everything else blanked so that line numbers stay: in
// Markdown without code blocks, code spans, HTML comments, block quotes and quoted phrases; in HTML the
// text between tags, attributes left out, character references decoded, and in a script only the text
// between the tags of the markup it writes, since a mockup often builds its screens there, without the
// expressions it puts in. A word in a quote is cited, not used. A phrase may run over a line break, but
// not over a blank line.
const blankOut = (s) => s.replace(/[^\n]/g, " ");
const PARA = String.raw`(?:[^\n]|\n(?![ \t]*\n))`;
const QUOTED = new RegExp(String.raw`"(?:(?!")${PARA})*"|“(?:(?!”)${PARA})*”|«(?:(?!»)${PARA})*»`, "g");
const CODE_SPAN = new RegExp(String.raw`(\`+)(?!\`)(?:(?!\1)${PARA})*?(?<!\`)\1(?!\`)`, "g");
export const proseText = (md) =>
  markdownRuns(md)
    .map((r) => (r.code ? blankOut(r.text) : r.text))
    .join("")
    .replace(/<!--[\s\S]*?-->/g, blankOut)
    .replace(CODE_SPAN, blankOut)
    .replace(/^ {0,3}>.*$/gm, blankOut)
    .replace(QUOTED, blankOut);
const TAG = /<\/?[A-Za-z][^\s/>]*(?:[^>"']|"[^"]*"|'[^']*')*>/g;
// Character references, numeric and named, as the HTML standard reads them in text: a numeric one with
// or without its semicolon, a named one with it, and the legacy names the standard also reads without
// it, longest first. The names are copied from https://html.spec.whatwg.org/entities.json into
// html-entities.json; a name it does not have, or a number that is no character, is left as written.
// A reference never adds a line, so line numbers stay.
let ENTITIES = null;
const entities = () => {
  if (ENTITIES) return ENTITIES;
  const { names, legacy } = JSON.parse(readOwnData("html-entities.json"));
  const bare = Object.keys(legacy).sort((x, y) => y.length - x.length);
  ENTITIES = { names, legacy, pattern: new RegExp(String.raw`&(?:#(\d+);?|#[xX]([0-9a-fA-F]+);?|([A-Za-z][A-Za-z0-9]*);|(${bare.join("|")}))`, "g") };
  return ENTITIES;
};
const decode = (s) => {
  if (!s.includes("&")) return s;
  const { names, legacy, pattern } = entities();
  return s.replace(pattern, (m, d, h, n, old) => {
    let text;
    if (n) {
      text = names[n];
      // A name the standard does not have may start with a legacy one, read without its semicolon.
      const old = text === undefined && Object.keys(legacy).filter((x) => n.startsWith(x)).sort((x, y) => y.length - x.length)[0];
      if (old) text = legacy[old] + n.slice(old.length) + ";";
    }
    else if (old) text = legacy[old];
    else {
      const cp = parseInt(d ?? h, d ? 10 : 16);
      text = cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? undefined : String.fromCodePoint(cp);
    }
    return text === undefined ? m : text.replace(/[\r\n\t\f\v\u2028\u2029]/g, " ");
  });
};

// Text between tags. In a script it is the text between two tags of the markup one string or template
// holds, the code around them blanked first.
const between = (html, script) => {
  let out = "";
  let last = 0;
  let open = !script;
  for (const m of html.matchAll(TAG)) {
    const gap = html.slice(last, m.index);
    out += open && !(script && gap.includes(EDGE)) ? gap : blankOut(gap);
    out += blankOut(m[0]);
    last = m.index + m[0].length;
    open = true;
  }
  out += script ? blankOut(html.slice(last)) : html.slice(last);
  return out;
};

// A script read once, as JavaScript reads it: the text of its strings and templates is kept, and its
// code, comments and regular expressions are blanked, newlines kept. In the expressions a template puts
// in, ${…}, a string is a value, such as a key or a label to choose, and is blanked too; a template
// there is markup again and is kept.
// A slash starts a regular expression where an expression may start: after an operator or punctuation,
// a keyword such as return, or at the start; after a name, a number or a closing bracket it divides.
// The edge of a string or a template, so that text between tags counts only inside one of them: a
// string between two templates is not their text.
const EDGE = "\u0000";
const REGEX_AFTER = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await))\s*$/;
export const scriptText = (js) => {
  let out = "";
  let code = ""; // the code read so far on this level, to tell a regular expression from a division
  let inExpression = 0;
  let inTemplate = 0; // templates around the current point: only a top-level literal has edges
  let i = 0;
  const blank = (to) => {
    out += blankOut(js.slice(i, to));
    i = to;
  };
  const string = (q) => {
    const edge = inTemplate ? " " : EDGE;
    out += edge;
    i++;
    while (i < js.length && js[i] !== q && js[i] !== "\n") {
      if (js[i] === "\\") { out += blankOut(js.slice(i, i + 2)); i += 2; continue; }
      out += inExpression ? " " : js[i];
      i++;
    }
    if (i < js.length && js[i] === q) { out += edge; i++; }
  };
  const template = () => {
    const outer = inExpression;
    inExpression = 0;
    const edge = inTemplate ? " " : EDGE;
    inTemplate++;
    out += edge;
    i++;
    while (i < js.length && js[i] !== "`") {
      if (js[i] === "\\") { out += blankOut(js.slice(i, i + 2)); i += 2; continue; }
      if (js[i] === "$" && js[i + 1] === "{") {
        out += "  ";
        i += 2;
        inExpression++;
        const outer = inExpression;
        level("}");
        inExpression = outer - 1;
        if (js[i] === "}") { out += " "; i++; }
        continue;
      }
      out += js[i++];
    }
    if (js[i] === "`") { out += edge; i++; }
    inTemplate--;
    inExpression = outer;
  };
  const level = (close) => {
    const saved = code;
    code = "";
    let depth = 0;
    const parens = []; // for each open parenthesis, whether it holds the condition of if, while, for or with
    while (i < js.length) {
      const c = js[i];
      if (close && c === "}" && depth === 0) break;
      if (c === "/" && js[i + 1] === "/") { const e = js.indexOf("\n", i); blank(e < 0 ? js.length : e); continue; }
      if (c === "/" && js[i + 1] === "*") { const e = js.indexOf("*/", i + 2); blank(e < 0 ? js.length : e + 2); continue; }
      if (c === "'" || c === '"') { string(c); code += "0"; continue; }
      if (c === "`") { template(); code += "0"; continue; }
      if (c === "/" && REGEX_AFTER.test(code) && !/(?:\+\+|--)\s*$/.test(code)) {
        let j = i + 1;
        let cls = false;
        for (; j < js.length && js[j] !== "\n"; j++) {
          if (js[j] === "\\") j++;
          else if (js[j] === "[") cls = true;
          else if (js[j] === "]") cls = false;
          else if (js[j] === "/" && !cls) break;
        }
        j++;
        while (j < js.length && /[a-z]/i.test(js[j])) j++;
        blank(j);
        code += "0";
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") depth--;
      if (c === "(") parens.push(/(?<![\w$.])(?:if|while|for|with)\s*$/.test(code));
      // After the condition of if, while, for or with a statement starts, so a slash there starts a
      // regular expression, as after a semicolon.
      if (c === ")") code += parens.pop() ? ";" : ")";
      else if (!/\s/.test(c)) code += c;
      else if (!code.endsWith(" ")) code += " ";
      out += c === "\n" ? "\n" : " ";
      i++;
    }
    code = saved;
  };
  level(null);
  return out;
};
export const visibleText = (html) =>
  html
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, blankOut)
    .replace(/<!--[\s\S]*?-->/g, blankOut)
    .split(/(<script\b[^>]*>[\s\S]*?<\/script\s*>)/i)
    .map((part, i) =>
      i % 2
        ? (() => {
            const m = part.match(/^(<script\b[^>]*>)([\s\S]*?)(<\/script\s*>)$/i);
            return blankOut(m[1]) + between(scriptText(m[2]), true).replaceAll(EDGE, " ") + blankOut(m[3]);
          })()
        : between(part, false),
    )
    .join("")
    .split("\n")
    .map((l) => decode(l))
    .join("\n")
    .replace(QUOTED, blankOut);
// A word or phrase as a whole word, in any case: "queue entry" is not found in "queue entryway". The
// spaces of a phrase match white space with at most one line break, so a phrase does not run over a
// blank line.
const PHRASE_SPACE = String.raw`(?=\s)[^\S\n]*(?:\r?\n[^\S\n]*)?`;
export const wordPattern = (word) =>
  new RegExp(
    String.raw`(?<![\p{L}\p{N}_-])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, PHRASE_SPACE)}(?![\p{L}\p{N}_-])`,
    "giu",
  );

export const renderGlossary = (ONT, sourceName) =>
  `// Generated by tools/ont-check/gen-glossary.mjs from ${sourceName}. Do not edit by hand.
window.ONT = ${JSON.stringify(ONT, null, 1)};
`;

// The suites the report leaves out (field.test-report.exclude, D-232): those testReport.exclude of the configuration
// names, and given the configuration at the base of a pull request, as its text there, where it sets testReport, only
// those it leaves out too: a suite the base does not leave out, or does not have, is covered, so that --run-suites
// with that base runs it and the report reads it, and a pull request that brings a suite left out cannot take its
// checks out of the report it is judged by.
// ont: field.test-report.exclude, action.run-suites
export function leftOut(cfg, baseRaw = null) {
  const now = cfg.testReport?.exclude ?? [];
  if (!baseRaw?.testReport) return new Set(now);
  const then = new Set(baseRaw.testReport.exclude ?? []);
  return new Set(now.filter((x) => then.has(x)));
}

// The obligations of a configuration (derived.config-obligations, D-202, D-203): from the configuration as
// loadConfig gives it to the check, after its defaults, such as the requirement of inv and rule where
// checks.require is not set, and its single-suite key tests, for the base and this one alike, the set of what
// it obliges, each by a key and the words that name it: a check of each class under checks.require; each class
// a suite the report covers covers; the proof of the automatic checks by the report, where it has checks and a
// suite; the gate of the report, where it sets testReport; and each check a suite run apart, one
// testReport.exclude leaves out, names, such as the judged suite or the suite of the audit pass (D-231). A key the edit took away, an element, its section, the last suite or
// the whole key, is simply not in the set.
// ont: derived.config-obligations
export function configObligations(cfg) {
  const out = new Map();
  if (!cfg) return out;
  const suites = cfg.testSuites ?? [];
  const left = new Set(cfg.testReport?.exclude ?? []);
  const name = (t) => t.name || "unnamed";
  for (const x of cfg.checks?.require ?? []) out.set(`require ${x}`, { kind: "require", text: `a check of every ${x}, under checks.require` });
  for (const t of suites.filter((t) => !left.has(t.name))) for (const x of t.cover) if (!out.has(`cover ${x}`)) out.set(`cover ${x}`, { kind: "cover", item: x, suite: name(t), text: `${x}, covered by the ${name(t)} suite` });
  if (cfg.checks && suites.length) out.set("auto", { kind: "auto", text: "the proof of the automatic checks by the report of the run of the tests" });
  if (cfg.testReport) out.set("report", { kind: "report", text: "the gate of the report, testReport" });
  for (const t of suites.filter((t) => left.has(t.name))) for (const x of t.checks) out.set(`judged ${x}`, { kind: "judged", check: x, text: `${x}, named by the ${name(t)} suite, run apart` });
  return out;
}

// The narrowings of a configuration (derived.config-narrowing, D-262): what an edit takes away from the
// configuration at the base of a pull request to this one, each with the name an entry gives it on its line
// Narrows: and what it is, from the JSON of each, as it is written. The obligations of derived.config-obligations
// are not among them: inv.required-classes-kept holds each lost one, and no entry waives it.
// ont: derived.config-narrowing
const dirOf = (d) => posix.normalize(String(d ?? ".").split("\\").join("/")).replace(/\/+$/, "") || ".";
// What each key the loader reads bounds of the cover of the check (derived.config-narrowing, D-262), by its class:
// on, a key whose presence turns a check on, narrowed when it is removed; gate, a flag the loader reads as true
// that turns a check or a rule on, narrowed when it is not true; path, a file the check reads or writes where it is
// given, narrowed when it is changed or removed, given anew a widening; value, a path, a pattern or a name that says what is read, narrowed by any change,
// since what another one reads cannot be told; list, a list whose elements each the check covers, narrowed by each
// element of the base not kept, an element kept when the head has one of its name, out or ontology whose lists hold
// the base's, whose flags that widen the cover stay on, whose flags that narrow it stay off, and whose other values
// are the same, prose aside, or by the whole list removed; grow, a list of what is left out, narrowed by an element
// added; scope, the oracle's scope (D-299), narrowed by an ID not kept or by a scope given over the whole ontology; obligation, held by derived.config-obligations and never listed here, since no entry waives one; classes, held apart below; none, which bounds no cover,
// with why. Every key of CONFIG_KEYS has its class, found by its path, the list it is an item of, or the nearest key
// above it, and a test holds that, so that a key added later is classed or named.
// ont: derived.config-narrowing
export const CONFIG_COVER = {
  classes: { kind: "classes" },
  scoped: { kind: "list" },
  ontology: { kind: "value" },
  root: { kind: "value" },
  agentInstructions: { kind: "list" },
  glossaryOut: { kind: "path" },
  mockup: { kind: "list" },
  notYetShown: { kind: "grow" },
  oracle: { kind: "on" },
  oracleScope: { kind: "scope" },
  adapter: { kind: "path" },
  systemTests: { kind: "list" },
  "headings.implementation": { kind: "value" },
  "headings.retired": { kind: "value" },
  "headings.otherWords": { kind: "value" },
  "headings.divergences": { kind: "value" },
  "headings.history": { kind: "value" },
  "headings.gates": { kind: "value" },
  auditKeys: { kind: "path" },
  gatesRequired: { kind: "gate" },
  goalEnd: { kind: "none", why: "the probes the end of a goal expects, read from the commit --goal runs on" },
  "decisions.file": { kind: "value" },
  "decisions.entry": { kind: "value" },
  "decisions.ref": { kind: "value" },
  "decisions.accepted": { kind: "value" },
  "decisions.supersedes": { kind: "value" },
  "decisions.source": { kind: "value" },
  "decisions.returnWhen": { kind: "value" },
  "decisions.processLayer": { kind: "value" },
  "decisions.extends": { kind: "value" },
  "decisions.overrides": { kind: "value" },
  "decisions.fromAcceptance": { kind: "gate" },
  code: { kind: "list" },
  reviewPaths: { kind: "list" },
  "manualRuns.dir": { kind: "value" },
  "manualRuns.require": { kind: "gate" },
  "verdicts.dir": { kind: "value" },
  "verdicts.require": { kind: "gate" },
  "records.latinOnly": { kind: "gate" },
  "records.sealsFrom": { kind: "gate" },
  // The gates of the text of this repository (D-290): a path taken from text.latinOnly, an exception added, the
  // check of the paths of the agent rules turned off or a prefix added outside it, and a check of review of the
  // text taken from review.textChecks, each narrows.
  "text.latinOnly": { kind: "list" },
  "text.latinExcept": { kind: "grow" },
  agentPaths: { kind: "on" },
  "agentPaths.outside": { kind: "grow" },
  "review.textChecks": { kind: "list" },
  spend: { kind: "none", why: "how the spend of a task is read, no check of the product" },
  goals: { kind: "none", why: "which tasks a permission covers, read from the base by the guard" },
  statements: { kind: "none", why: "how the items of a statement are read, no check of the product" },
  "reviewRounds.dir": { kind: "value" },
  "reviewRounds.gatesFrom": { kind: "value" },
  "taskRecords.dir": { kind: "value" },
  "taskRecords.pathsFrom": { kind: "gate" },
  "mergeGate.paths": { kind: "list" },
  "mergeGate.rules": { kind: "value" },
  "mergeGate.codes": { kind: "none", why: "the names of the codes of each gate, which the writer of proofs reads" },
  "mergeGate.taskState": { kind: "gate" },
  "mergeGate.verdicts": { kind: "gate" },
  "mergeGate.releases": { kind: "gate" },
  "mergeGate.products": { kind: "list" },
  narrowing: { kind: "gate" },
  "ci.workflow": { kind: "path" },
  budget: { kind: "none", why: "the limits of the spend of a task, no check of the product" },
  "protocolReleases.file": { kind: "value" },
  "protocolReleases.evidence": { kind: "list" },
  "releases.dir": { kind: "value" },
  "releases.pin": { kind: "value" },
  "releases.tool": { kind: "value" },
  "releases.evidence": { kind: "gate" },
  "codeNames.require": { kind: "gate" },
  "codeNames.owner": { kind: "gate" },
  "approachIds.out": { kind: "path" },
  "approachIds.events": { kind: "gate" },
  contracts: { kind: "on" },
  "contracts.out": { kind: "value" },
  "contracts.classes": { kind: "list", default: ["field", "edge"] },
  "contracts.propertyCase": { kind: "none", why: "the case of the names of the properties the contract writes, not what it covers" },
  map: { kind: "on" },
  "map.file": { kind: "value" },
  "map.idColumn": { kind: "value" },
  features: { kind: "on" },
  "features.dir": { kind: "value" },
  "features.cover": { kind: "list" },
  tests: { kind: "obligation", why: "the suite of the key tests, its cover and its checks are obligations of derived.config-obligations" },
  "tests.dir": { kind: "value" },
  "tests.match": { kind: "value" },
  testSuites: { kind: "list", skip: ["cover", "checks"] },
  "testSuites[].cover": { kind: "obligation", why: "the classes a suite covers are obligations of derived.config-obligations" },
  "testSuites[].checks": { kind: "obligation", why: "the checks a suite names, judged ones among them, are obligations of derived.config-obligations" },
  "testReport.exclude": { kind: "grow" },
  "mutate.survivors": { kind: "none", why: "read from the base of the pull request (D-202), so an edit of the head moves nothing" },
  "checks.file": { kind: "value" },
  "checks.require": { kind: "obligation", why: "the classes a check of each must hold are obligations of derived.config-obligations" },
  "checks.axes": { kind: "list" },
  "checks.cannotOccur": { kind: "value" },
  tickets: { kind: "on" },
  "tickets.dir": { kind: "value" },
  "tickets.match": { kind: "value" },
  sources: { kind: "on" },
  "sources.file": { kind: "value" },
  "sources.from": { kind: "value" },
  docSets: { kind: "list" },
  references: { kind: "list" },
  external: { kind: "list" },
};
// The class of a key of CONFIG_KEYS: by its path, the list it is an item of, or the nearest key above it.
export function coverOf(key) {
  if (CONFIG_COVER[key]) return { path: key, ...CONFIG_COVER[key] };
  const item = key.match(/^(.*?)\[\]/)?.[1];
  if (item && CONFIG_COVER[item]) return { path: item, ...CONFIG_COVER[item] };
  const parts = key.split(".");
  for (let i = parts.length - 1; i > 0; i--) {
    const up = parts.slice(0, i).join(".");
    if (CONFIG_COVER[up]) return { path: up, ...CONFIG_COVER[up] };
  }
  return null;
}
// The fields of an element of a list that narrow the cover when turned on, and those that are prose.
const NARROWING_FLAGS = new Set(["implementedOnly", "proofByChecks"]);
const PROSE = new Set(["title", "intro"]);
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Whether the element b of the base is kept by an element of the list now.
function keptIn(b, now, skip = []) {
  if (!b || typeof b !== "object") return now.some((x) => sameJSON(x, b));
  const id = ["name", "out", "ontology"].find((f) => b[f] !== undefined);
  return now.some((x) => {
    if (!x || typeof x !== "object" || (id && x[id] !== b[id])) return false;
    for (const f of new Set([...Object.keys(b), ...Object.keys(x)])) {
      if (PROSE.has(f) || skip.includes(f)) continue;
      const [u, v] = [b[f], x[f]];
      if (NARROWING_FLAGS.has(f)) {
        if (v === true && u !== true) return false;
      } else if (typeof u === "boolean" || typeof v === "boolean") {
        if (u === true && v !== true) return false;
      } else if (Array.isArray(u)) {
        if (!Array.isArray(v) || !u.every((e) => v.some((w) => sameJSON(w, e)))) return false;
      } else if (u === undefined) {
        // A list absent at the base covers everything: one given now narrows it.
        if (Array.isArray(v)) return false;
      } else if (f === "dir" ? dirOf(u) !== dirOf(v) : !sameJSON(u, v)) return false;
    }
    return true;
  });
}
const labelOf = (path, b) => (b && typeof b === "object" ? (path === "code" ? `${dirOf(b.dir)} ${b.match ?? "."}` : String(b.name ?? b.out ?? b.ontology ?? b.dir ?? JSON.stringify(b))) : String(b));
export function configNarrowings({ baseCfg, nowCfg, baseRaw, nowRaw }) {
  const out = [];
  const at = (raw, key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), raw);
  const set = (v) => v !== undefined && v !== null && v !== false && !(Array.isArray(v) && !v.length) && !(typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
  for (const [k, c] of Object.entries(CONFIG_COVER)) {
    const [u, v] = [at(baseRaw, k), at(nowRaw, k)];
    if (c.kind === "on" && set(u) && !set(v)) out.push({ key: k, text: `${k}: set at the base, turning its check on, and not now` });
    if (c.kind === "gate" && u === true && v !== true) out.push({ key: k, text: `${k}: true at the base, and not now` });
    if (c.kind === "path" && set(u) && !sameJSON(u, v)) out.push({ key: k, text: `${k}: ${JSON.stringify(u)} at the base, ${JSON.stringify(v ?? null)} now, and what another one reads cannot be told` });
    // A value narrows where it was in force at the base, given or by default under a parent given there.
    const up = k.split(".").slice(0, -1).join(".");
    const inForce = up ? at(baseRaw, up) !== undefined : true;
    if (c.kind === "value" && inForce && (u !== undefined || v !== undefined) && !sameJSON(u, v)) out.push({ key: k, text: `${k}: ${JSON.stringify(u)} at the base, ${JSON.stringify(v ?? null)} now, and what another one reads cannot be told` });
    // A list of what is left out narrows where it was in force at the base: one given with a key that turns its
    // check on, as testReport.exclude with testReport, is part of a widening.
    if (c.kind === "grow" && inForce) for (const e of Array.isArray(v) ? v : []) if (!(Array.isArray(u) ? u : []).some((x) => sameJSON(x, e))) out.push({ key: `${k} ${labelOf(k, e)}`, text: `${k} ${labelOf(k, e)}: left out now, and not at the base` });
    if (c.kind === "list") {
      // A list with a default where its parent is given, contracts.classes, is that default when absent.
      const eff = (x, raw) => (x === undefined && c.default && up && at(raw, up) !== undefined ? c.default : x);
      const [bu, nv] = [eff(u, baseRaw), eff(v, nowRaw)];
      if (!Array.isArray(bu) || !bu.length) continue;
      if (!set(nv)) {
        out.push({ key: k, text: `${k}: set at the base, turning its check on, and not now` });
        continue;
      }
      for (const b of bu) if (!keptIn(b, Array.isArray(nv) ? nv : [], c.skip)) out.push({ key: `${k} ${labelOf(k, b)}`, text: `${k} ${labelOf(k, b)}: at the base, and not kept now; a widening adds an element beside it` });
    }
  }
  // The oracle's scope (D-299) narrows by an ID of the base's scope not kept, and by a scope given where the base ran
  // the oracle on the whole ontology; a scope removed, or an ID added, widens it.
  for (const [k, c] of Object.entries(CONFIG_COVER)) {
    if (c.kind !== "scope") continue;
    const [u, v] = [at(baseRaw, k), at(nowRaw, k)];
    if (!Array.isArray(v)) continue;
    if (!Array.isArray(u)) {
      if (set(baseRaw.oracle)) out.push({ key: k, text: `${k}: the oracle ran on the whole ontology at the base, and is limited now` });
      continue;
    }
    for (const e of u) if (!v.includes(e)) out.push({ key: `${k} ${e}`, text: `${k} ${e}: in the oracle's scope at the base, and not now` });
  }
  const objectOf = (c) => (c && typeof c === "object" && !Array.isArray(c) ? c : null);
  if (objectOf(baseRaw.classes) && !objectOf(nowRaw.classes)) out.push({ key: "classes", text: "classes: an object at the base, whose labels the check holds the kind cells to, and not now" });
  const baseClasses = objectOf(baseRaw.classes) ? Object.keys(baseRaw.classes) : Array.isArray(baseRaw.classes) ? baseRaw.classes : [];
  const nowClasses = new Set(objectOf(nowRaw.classes) ? Object.keys(nowRaw.classes) : Array.isArray(nowRaw.classes) ? nowRaw.classes : []);
  for (const c of baseClasses) if (!nowClasses.has(c)) out.push({ key: `classes.${c}`, text: `the class ${c}: at the base, and not now` });
  return out;
}
// The narrowings an entry allows (field.decision.narrows): each `<configuration>#<narrowing>` in backticks on
// its line Narrows:.
// ont: field.decision.narrows
export const narrowsOf = (body) => [...(body.match(/^- Narrows:(.*)$/m)?.[1] ?? "").matchAll(/`([^`#]+)#([^`]+)`/g)].map((m) => ({ config: m[1].trim(), key: m[2].trim() }));

// Whether the report of one file is given (inv.report-given, D-202): the one decider for each file of each
// suite and of systemTests. No file at its place, or a file that is no TAP report of node --test, such as
// its spec output, is no report, with why; only a TAP report goes on to the proof of tests, with its text.
// ont: inv.report-given
export function reportGiven(path) {
  if (!existsSync(path) || !statSync(path).isFile()) return { given: false, why: "is not there" };
  const text = readFileSync(path, "utf8");
  if (!readTestReport(text)) return { given: false, why: "is no TAP report of node --test" };
  return { given: true, text };
}

// The evidence of the tests of a report (D-202, D-216): the one reader of the evidence of a test that every
// reader of the tool calls, the report gate, its matcher of the traces run on the code, done.mjs, the reader and
// the writer of judged runs, the result of a suite of a release and the sweep of the audit table. From the text
// of a TAP report of node --test and the file or files it ran, its tests: the entries of kind test, the test
// node --test names after a file itself dropped, as it writes one for a file with no test or one that fails
// before any, and no entry of kind suite, which proves nothing by itself; each with its name, the names around
// it, its own state, whether each around it passed, the IDs its tags give, of its name and, when each around it
// passed, of theirs, and, where the file's registrations are given, the kind the tool registered it as, check
// for a trace, custom for a test with a function of the project's, compare, or null for none. { report: false }
// where the text is no report; a file with no test gives { report: true, tests: [] }.
// ont: derived.report-proven, field.task-result.fix-tests, inv.report-proves
// The form of a class name (D-216), letters, digits and hyphens after a first letter, as the IDs of the glossary
// are written: the reader of a tag given no classes reads every class of that form, so that the tags of a report
// are those the scanner of the sources reads for the classes of a configuration.
export const CLASS_NAME = "[a-z][a-z0-9-]*";
export const tagsIn = (text, classes = null) => tagIds(String(text), classes ?? [CLASS_NAME]);
export function reportTests(text, files, cwd = process.cwd(), { registered = null, classes = null } = {}) {
  const cases = typeof text === "string" ? readTestReport(text) : null;
  if (!cases) return { report: false, tests: [], passing: [] };
  const own = (c) =>
    !(c.suites ?? []).length &&
    [files].flat().some((file) => {
      const abs = resolve(cwd, file);
      return resolve(cwd, c.name) === abs || c.name === file || c.name === abs.split(/[\\/]/).at(-1);
    });
  // A registered case is its file, its title and its kind (D-216): an entry is labelled by the one registration of
  // its title at the top of its file, and by none where there is no such registration or more than one.
  // An entry of the report is labelled only when one registration and one entry of the report have its title, so
  // that a test of node:test written directly under a registered title, which the report gives the same name,
  // makes neither of the two the registered case (D-216).
  const regs = Array.isArray(registered) ? registered : [];
  const named = (t) => cases.filter((c) => !(c.suites ?? []).length && c.name === t).length;
  const caseOf = (c) => {
    if ((c.suites ?? []).length) return null;
    const of = regs.filter((x) => x.title === c.name);
    return of.length === 1 && named(c.name) === 1 ? of[0] : null;
  };
  const tests = cases.filter((c) => !own(c) && c.kind !== "suite").map((c) => ({ ...c, tags: tagsIn([c.name, ...(c.passedAround ? c.suites : [])].join(" "), classes), registered: caseOf(c) }));
  return { report: true, tests, passing: tests.filter((c) => c.state === "pass") };
}

// The state of the test a record of fixes names in what reportTests gives of the report of its file (D-187,
// D-202): the record gives a part of a test's name; the test is passed when a test whose own state is
// passed has the part in its name, or in the name of a test around it when each of those passed too;
// otherwise the state of a test that has the part in its name or around it, failed before skipped before
// todo, or absent when none has it or there is no report. The report gate and done.mjs read it alike.
// ont: derived.report-proven, field.task-result.fix-tests
export function fixTestState(given, part) {
  const cases = given?.report ? given.tests : [];
  const names = (c) => [c.name, ...(c.suites ?? [])];
  if (cases.some((c) => c.state === "pass" && [c.name, ...(c.passedAround ? c.suites ?? [] : [])].some((n) => n.includes(part)))) return "pass";
  const held = cases.filter((c) => names(c).some((n) => n.includes(part)));
  return ["fail", "skip", "todo"].find((x) => held.some((c) => c.state === x)) ?? (held.length ? "fail" : "absent");
}

// The state of the control test of a ticket in what reportTests gives of the run of its file (D-295): the part of a
// name the ticket gives selects the tests that hold it in their own name; the control test passed only when exactly
// one test holds it and its own state is passed. None is absent, two or more are many, whatever their states: unlike
// fixTestState, a passing twin never stands for a failing control test.
// ont: field.ticket.control-test
export function controlTestState(given, part) {
  const held = (given?.report ? given.tests : []).filter((c) => c.name.includes(part));
  if (!held.length) return { state: "absent", count: 0 };
  if (held.length > 1) return { state: "many", count: held.length };
  return { state: held[0].state, count: 1 };
}

// The report of the run of one file of tests (D-202): the TAP report that node --test writes with its
// built-in reporter, --test-reporter=tap. Each test, at any depth, with its name, the names of the tests
// around it, outermost first, its own state, pass, fail, skip or todo, and whether each test around it
// passed in its own state; TAP gives a parent's own state, which a JUnit report does not. A text that is no
// TAP document of node --test, by tapDocument, is no report, and null is returned. Node escapes # and \ in a name.
// ont: ent.test-report
// Whether a text is the TAP document node --test writes (inv.report-given, D-203): its first line that is not
// blank is TAP version, and its lines at the top level are TAP alone, comments, tests and one plan, the tests
// numbered from 1 in order and the plan after them counting them. A spec output, or other output that logs a
// TAP run inside it, is none; the lines of a subtest and of its YAML block are indented.
// ont: inv.report-given, ent.test-report
export function tapDocument(text) {
  if (typeof text !== "string") return false;
  const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
  const first = lines.findIndex((l) => l.trim() !== "");
  if (first < 0 || !/^TAP version \d+$/.test(lines[first])) return false;
  let tests = 0;
  let plan = null;
  for (const l of lines.slice(first + 1)) {
    if (l.trim() === "" || /^\s/.test(l) || l.startsWith("#")) continue;
    const t = l.match(/^(?:not )?ok (\d+)(?: - |$| #)/);
    if (t && plan === null && Number(t[1]) === tests + 1) {
      tests++;
      continue;
    }
    const p = l.match(/^1\.\.(\d+)$/);
    if (p && plan === null && Number(p[1]) === tests) {
      plan = tests;
      continue;
    }
    return false;
  }
  return plan !== null;
}
const unTap = (s) => s.replace(/\\([\\#nrtbfv])/g, (m, c) => ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v" })[c] ?? c);
export function readTestReport(tap) {
  if (!tapDocument(tap)) return null;
  const cases = [];
  const open = [];
  let yaml = null;
  for (const raw of tap.split("\n")) {
    const depth = raw.match(/^ */)[0].length;
    const line = raw.trim();
    // The YAML block of a test's details, between --- and ..., is no line of a test; its line type gives the
    // kind of the entry it follows, test or suite, as node --test writes it (D-216).
    if (yaml !== null) {
      if (line === "..." && depth <= yaml) yaml = null;
      else if (cases.length && depth === yaml) {
        const kind = line.match(/^type: '(test|suite)'$/)?.[1];
        if (kind) cases.at(-1).node.kind = kind;
      }
      continue;
    }
    if (line === "---") {
      yaml = depth;
      continue;
    }
    const sub = line.match(/^# Subtest: (.*)$/);
    if (sub) {
      while (open.length && open.at(-1).depth >= depth) open.pop();
      open.push({ depth, name: unTap(sub[1]), state: null });
      continue;
    }
    const m = line.match(/^(not )?ok \d+ - (.*)$/);
    if (!m) continue;
    while (open.length && open.at(-1).depth > depth) open.pop();
    const dir = m[2].match(/\s+#\s*(SKIP|TODO)\b.*$/i);
    const name = unTap(dir ? m[2].slice(0, dir.index) : m[2]);
    const state = m[1] ? "fail" : !dir ? "pass" : /^SKIP$/i.test(dir[1]) ? "skip" : "todo";
    const self = open.length && open.at(-1).depth === depth ? open.pop() : { depth, name, state: null };
    self.state = state;
    cases.push({ name, around: [...open], node: self });
  }
  // The tests around each, with their own states, known once the report has been read.
  return cases.map((c) => ({ name: c.name, suites: c.around.map((a) => a.name), passedAround: c.around.every((a) => a.state === "pass"), state: c.node.state, kind: c.node.kind ?? "test" }));
}

// ── The boundary of the reads of the checker the guard runs (derived.change-list, D-188, D-190, D-191) ─────
// Given --confine <root> to ont-check.mjs, which imports this module first: every read of a file in the run,
// of any reader of the checker and whatever named the path, the configuration, a listing of a directory, a
// row of the implementation table, a ticket or a link, goes through one function, readBoundary, which takes
// the real path and ends the run on one outside the checked tree, naming it, before anything is read. It
// makes no exception by path: the checker's own data files beside this module are read by readOwnData, by
// their names alone and not through the boundary, so a path of the tree that names one of them is refused
// like any other outside it. A read is refused by ending the process, so that no reader that catches an
// error goes on without the file.
// ont: derived.change-list
// The code exit of a run that tried to read outside its tree, and the line that names the path.
export const OUTSIDE_EXIT = 3;
export const OUTSIDE_LINE = "READ_OUTSIDE";

// The functions of node:fs as they were before the boundary, which it calls itself.
const orig = { realpathSync: fs.realpathSync, lstatSync: fs.lstatSync, readlinkSync: fs.readlinkSync, writeSync: fs.writeSync };

// The real path of p: its links resolved, a link that resolves to nothing by its target, and a path that does
// not exist by the real path of the nearest part of it that does, with the rest joined.
export function realPath(p, depth = 0) {
  const abs = resolve(p);
  try {
    return orig.realpathSync(abs);
  } catch {}
  try {
    if (depth < 40 && orig.lstatSync(abs).isSymbolicLink()) return realPath(resolve(dirname(abs), orig.readlinkSync(abs)), depth + 1);
  } catch {}
  const parent = dirname(abs);
  return parent === abs ? abs : join(realPath(parent, depth), basename(abs));
}

// The test of the boundary: for a root, a function that gives the real path of a path outside it, or null for
// one inside it.
export function outsideOf(root) {
  const base = realPath(root);
  return (p) => {
    const real = realPath(p);
    const rel = relative(base, real);
    return rel === ".." || rel.startsWith(`..${sep}`) || rel.startsWith(sep) || /^[A-Za-z]:/.test(rel) ? real : null;
  };
}

// The path a function of node:fs was given: a string, a Buffer or a file URL; a descriptor is null, since it
// was opened through the boundary.
const pathOf = (p) => (typeof p === "string" ? p : Buffer.isBuffer(p) ? p.toString() : p instanceof URL ? fileURLToPath(p) : null);

// The one function every read goes through once the boundary is set.
let boundary = null;
// Whether a path may be read under the boundary of --confine: always without one. The reader of the register of
// sources asks it before it opens a copy, so that a copy outside the checked tree is a copy it cannot read here
// rather than the end of the run (D-308).
// ont: derived.source-note
export const withinBoundary = (p) => !boundary || !boundary.outside(pathOf(p) ?? p);
export function readBoundary(p) {
  if (!boundary) return;
  const path = pathOf(p);
  if (path === null) return;
  const real = boundary.outside(path);
  if (!real) return;
  orig.writeSync(2, `${OUTSIDE_LINE} ${real}${real !== resolve(path) ? ` (named as ${path})` : ""}: the checker reads only the files of its tree, ${boundary.root}\n`);
  process.exit(OUTSIDE_EXIT);
}

// The functions of node:fs that read a file, list a directory or tell of a path, sync, with a callback and
// with a promise, whose first argument is the path; for a copy, the source too.
const READERS = ["access", "accessSync", "exists", "existsSync", "lstat", "lstatSync", "open", "openSync", "opendir", "opendirSync", "readdir", "readdirSync", "readFile", "readFileSync", "readlink", "readlinkSync", "realpath", "realpathSync", "stat", "statSync", "statfs", "statfsSync", "createReadStream", "watch", "watchFile", "cp", "cpSync", "copyFile", "copyFileSync", "glob", "globSync"];
const PROMISE_READERS = ["access", "lstat", "open", "opendir", "readdir", "readFile", "readlink", "realpath", "stat", "statfs", "cp", "copyFile", "glob"];

// Sets the boundary at root for the rest of the run.
export function confineReads(root) {
  boundary = { root: realPath(root), outside: outsideOf(root) };
  const wrap = (f) => {
    const g = function (p, ...rest) {
      readBoundary(p);
      return f.call(this, p, ...rest);
    };
    for (const k of Object.keys(f)) g[k] = typeof f[k] === "function" ? wrap(f[k]) : f[k];
    return g;
  };
  for (const k of READERS) if (typeof fs[k] === "function") fs[k] = wrap(fs[k]);
  for (const k of PROMISE_READERS) if (typeof fs.promises[k] === "function") fs.promises[k] = wrap(fs.promises[k]);
  syncBuiltinESMExports();
}

// Given --confine <root> to ont-check.mjs, the boundary is set as this module is evaluated: ont-check.mjs
// imports it first, so before any other module of the checker is.
const confineAt = process.argv.indexOf("--confine");
if (confineAt > 0 && basename(process.argv[1] ?? "") === "ont-check.mjs") {
  const root = process.argv[confineAt + 1];
  if (!root || root.startsWith("--") || !fs.existsSync(root)) {
    orig.writeSync(2, "--confine needs the root of the checked tree, a directory\n");
    process.exit(2);
  }
  confineReads(root);
}

// The entries of a decision log as the full check reads them, and as done.mjs reads a departure (D-280):
// each entry runs to the next heading of level 1 to 3, as in the guard, so that the last entry does not take
// in the open questions and the history after it. Supersession is written on a line of its own,
// "- Supersedes: D-05"; every entry named there exists and is older than the entry naming it, and the line
// takes effect when its entry is accepted (D-52): an entry that no accepted entry names there is in force.
// ont: edge.decision.supersedes, derived.in-force, inv.supersedes-older
export function decisionEntries(cfg, dec) {
  const heads = [...dec.matchAll(cfg.decisions.entry)];
  const entries = heads.map((m) => m[1]);
  const log = heads.map((m, i) => {
    const rest = dec.slice(m.index + m[0].length, heads[i + 1]?.index);
    const end = rest.search(/\n#{1,3} /);
    return {
      id: m[1],
      title: m[0].replace(/^#+\s*/, "").replace(m[1], "").replace(/^\s*[·:—-]?\s*/, ""),
      body: m[0] + (end < 0 ? rest : rest.slice(0, end)),
    };
  });
  const number = (id) => (/\d/.test(id) ? Number(id.replace(/\D+/g, "")) : null);
  const refIn = (text) => [...text.matchAll(new RegExp(cfg.decisions.ref.source, "g"))].map((m) => m[0]);
  const supersededBy = new Map();
  const badSupersedes = [];
  for (const e of log) {
    // Every Supersedes: line of the entry, not only its first (inv.supersedes-older, D-270).
    const every = new RegExp(cfg.decisions.supersedes.source, cfg.decisions.supersedes.flags.includes("g") ? cfg.decisions.supersedes.flags : `${cfg.decisions.supersedes.flags}g`);
    for (const old of [...new Set([...e.body.matchAll(every)].flatMap((line) => refIn(line[1])))]) {
      if (!entries.includes(old)) badSupersedes.push(`${e.id} names ${old}, which has no entry`);
      else if (number(old) !== null && number(e.id) !== null && number(old) >= number(e.id))
        badSupersedes.push(`${e.id} names ${old}, which is not older`);
      else if (cfg.decisions.accepted.test(e.body)) supersededBy.set(old, [...(supersededBy.get(old) ?? []), e.id]);
    }
  }
  return { entries, log, number, refIn, supersededBy, badSupersedes };
}

// A project departs from a rule of the approach only by a process entry (D-53): its Extends or Overrides
// lines, the IDs each names by anyIds, and what is wrong with it: no Layer: process line, a line that names
// no rule, a rule the approach has retired (allowed on a superseded entry, which is history), or an ID that
// is no concept of the approach. The full check and done.mjs read it by this one function (D-280).
// ont: field.decision.layer, edge.decision.extends, edge.decision.overrides, inv.departure-well-formed
export function departureOf(cfg, e, { approach, anyIds, history = false }) {
  const every = (re, text) => [...text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`))].map((m) => m[1] ?? "");
  const ext = every(cfg.decisions.extends, e.body);
  const over = every(cfg.decisions.overrides, e.body);
  const errors = [];
  if (!ext.length && !over.length) return { extends: [], overrides: [], errors };
  if (!cfg.decisions.processLayer.test(e.body)) errors.push(`${e.id}: no Layer: process line`);
  for (const line of [...ext, ...over]) {
    const named = anyIds(line);
    if (!named.length) errors.push(`${e.id}: an Extends or Overrides line that names no rule of the approach`);
    for (const x of named)
      if (approach?.retired.has(x)) {
        if (!history) errors.push(`${e.id}: ${x} is retired, now ${approach.retired.get(x) ?? "removed"}`);
      } else if (!approach?.ids.has(x)) errors.push(`${e.id}: ${x} is not a concept of the approach`);
  }
  return { extends: ext.flatMap(anyIds), overrides: over.flatMap(anyIds), errors };
}

// The entries of a project's log in force that override a rule of the approach (rule.departure-by-entry,
// D-280): accepted, superseded by no accepted entry, with Layer: process and an Overrides line that names
// the rule, and well formed; a superseded entry, an entry that extends the rule, a tentative one and one out
// of form lift nothing. [] where the configuration has no log or the log cannot be read.
// ont: rule.departure-by-entry, derived.in-force
export function overridesInForce(cfg, rule, approach = loadApproach()) {
  if (!cfg.decisions) return [];
  let dec;
  try {
    dec = readFileSync(cfg.decisions.file, "utf8");
  } catch {
    return [];
  }
  const { log, supersededBy } = decisionEntries(cfg, dec);
  const anyIds = (text) => backtickIds(text, approach?.classes ?? []);
  return log
    .filter((e) => cfg.decisions.accepted.test(e.body) && !supersededBy.has(e.id))
    .filter((e) => {
      const d = departureOf(cfg, e, { approach, anyIds });
      return !d.errors.length && d.overrides.includes(rule);
    })
    .map((e) => e.id);
}

// The shard I of N of the runs of --run-suites (action.run-suites, D-302): the runs go to N shards by size, the
// largest first, each to the shard with the fewest bytes so far, ties of size by file and of load to the lower
// shard, so that each run falls in exactly one shard; the runs of shard I keep their order.
// ont: action.run-suites
export function shardOf(runs, i, n) {
  const load = Array(n).fill(0);
  const to = new Map();
  for (const r of [...runs].sort((a, b) => b.size - a.size || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))) {
    const k = load.indexOf(Math.min(...load));
    load[k] += r.size;
    to.set(r, k);
  }
  return runs.filter((r) => to.get(r) === i - 1);
}
