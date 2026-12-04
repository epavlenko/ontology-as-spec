// Guards the decision log: an accepted entry is never edited or removed. Compares every entry that
// was accepted in an earlier commit with the current version of the log and fails if any changed.
// New entries, tentative entries and the other sections (open questions, history) may change freely.
// Usage: node tools/ont-check/guard-decisions.mjs [--config ont.config.json]... [--file decisions.md]...
//          [--base REF] [--staged]
// --base   the commit to compare with; default HEAD
// --staged compare the staged configuration, log and ontology (for a pre-commit hook) instead of the working tree
// Exit code 1 on any change. Prints GUARD_OK when every accepted entry is intact, and GUARD_OFF when
// there is no commit yet to compare with: before the first commit nothing is protected. Accepted entries
// that are not in the commit yet are listed as information, since they are protected only once committed.
// Once the log names a source on a Source line, every entry accepted after the first source must name one.
// A definition changed since the base must be named by a new or changed decision entry or a new history line.
// From the oldest commit of the first-parent history of HEAD whose configuration sets decisions.fromAcceptance, each
// accepted entry is compared with its text in the first commit that accepted it, whatever the base, and an entry
// the log gains that names no concept by ID is refused with DECISION_UNNAMED (D-270). Every file is read whole at a
// commit; a file a commit holds that cannot be read, a tree that cannot be read, and a shallow history while the
// rule of acceptance is on, refuse with BASE_UNREADABLE (rule.guard-reads-base).
// ont: inv.accepted-never-edited, field.decision.source, inv.sourced-since-first, rule.guard-from-acceptance, rule.guard-reads-base, inv.entry-names-concept
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { APPROACH_FILE, backtickIds, DEFAULT_ACCEPTED, DEFAULT_SOURCE, gitEnv, loadConfig, parseGlossary, parseRetired, read, readApproach, section } from "./lib.mjs";

const argv = process.argv.slice(2);
const values = (flag) => argv.flatMap((a, i) => (argv[i - 1] === flag ? [a] : []));
const named = values("--base").at(-1);
const base = named ?? "HEAD";
const staged = argv.includes("--staged");
const DEFAULT_ENTRY = "^### (D-\\d+) · .+$";

const configs = values("--config");
const files = values("--file");
if (!configs.length && !files.length) configs.push("ont.config.json");
// Inside a hook Git sets GIT_DIR and GIT_INDEX_FILE, and a git command run in a subdirectory then takes
// that directory for the top of the work tree: `git show :./decisions.md` in example/ would read the
// root's log. So every file is read through the top of its own repository, found without the hook's
// variables, by its path from that top. The hook's variables, and the index of the commit being made,
// are kept only for the hook's own repository, with its work tree named (lib.mjs, gitEnv).
const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};
const hookGitDir = process.env.GIT_DIR ? real(resolve(process.env.GIT_DIR)) : null;
const repoOf = (path) => {
  let dir = dirname(resolve(path));
  while (!existsSync(dir)) dir = dirname(dir);
  const top = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: dir, env: gitEnv(), encoding: "utf8" });
  if (top.status !== 0) return { top: null, cwd: dir, workTree: null };
  const root = top.stdout.trim();
  const gitDir = spawnSync("git", ["rev-parse", "--absolute-git-dir"], { cwd: root, env: gitEnv(), encoding: "utf8" }).stdout.trim();
  return { top: root, cwd: root, workTree: hookGitDir && real(gitDir) === hookGitDir ? root : null };
};
// A file at a commit may be larger than the default buffer of spawnSync, 1 MiB, as the approach's ontology is: the
// buffer is 256 MiB, or the bytes ONT_GUARD_MAX_BUFFER gives, so that a test can make a read fail (D-270).
const MAX_BUFFER = /^\d+$/.test(process.env.ONT_GUARD_MAX_BUFFER ?? "") ? Number(process.env.ONT_GUARD_MAX_BUFFER) : 1 << 28;
const gitIn = (repo, ...args) => spawnSync("git", args, { cwd: repo.cwd, env: gitEnv(process.env, repo.workTree), encoding: "utf8", maxBuffer: MAX_BUFFER });
// The codes of the guard's refusals (D-270): a file of a commit it cannot read, and an entry that names no concept.
const CODES = { unreadable: "BASE_UNREADABLE", unnamed: "DECISION_UNNAMED" };
const unreadable = [];
const refuseUnreadable = (line) => {
  if (!unreadable.includes(line)) unreadable.push(line);
};
// A file at a commit: its text; missing, only when the commit's tree is read and has no entry at the path,
// `git ls-tree` succeeding with no output; or unreadable, which refuses the run: a file the tree has whose read
// fails, for any reason, and a tree that cannot be read to tell, as in a clone without the base's objects.
function showAt(repo, rev, path) {
  const r = gitIn(repo, "show", `${rev}:${path}`);
  if (r.status === 0 && !r.error) return { status: 0, stdout: r.stdout };
  const tree = gitIn(repo, "ls-tree", "-z", rev, "--", path);
  if (tree.status === 0 && !tree.error && tree.stdout === "") return { status: 1, stdout: "" };
  const held = tree.status === 0 && !tree.error;
  const failed = held ? r : tree;
  const why = (failed.error?.message || failed.stderr || `exit ${failed.status}`).trim().split("\n")[0];
  refuseUnreadable(
    held
      ? `ERROR · ${CODES.unreadable} · ${path} at ${rev}: the commit holds it and it cannot be read (${why}), so nothing of it is compared`
      : `ERROR · ${CODES.unreadable} · ${path} at ${rev}: the tree of the commit cannot be read to tell whether it holds the file (${why}), so nothing of it is compared`,
  );
  return { status: 1, stdout: "", unreadable: true };
}
const inTop = (repo, path) => relative(repo.top, resolve(path)).split(sep).join("/");
// With --staged, the configuration is the staged one too, so that the guard checks what the commit holds.
const stagedText = (path) => {
  const repo = repoOf(path);
  if (!repo.top) return undefined;
  const r = gitIn(repo, "show", `:${inTop(repo, path)}`);
  return r.status === 0 ? r.stdout : undefined;
};
const targets = [
  ...configs.map((c) => {
    const cfg = loadConfig(c, staged ? stagedText(c) : undefined);
    if (!cfg.decisions) throw new Error(`${c}: no decisions file in the config`);
    const { file, entry, accepted, sourceLine } = cfg.decisions;
    return { file, entry: entry.source, accepted, sourceLine, ontology: cfg.ontology, retiredHeading: cfg.headings.retired, history: cfg.headings.history, classes: cfg.classes, config: cfg.file, fromAcceptance: cfg.decisions.fromAcceptance };
  }),
  ...files.map((f) => ({
    file: resolve(f),
    entry: DEFAULT_ENTRY,
    accepted: new RegExp(DEFAULT_ACCEPTED, "im"),
    sourceLine: new RegExp(DEFAULT_SOURCE, "im"),
  })),
];

// Entries keyed by number: the text from the heading to the next heading of level 1 to 3.
const entries = (text, entry) => {
  const re = new RegExp(entry, "gm");
  const heads = [...text.matchAll(re)];
  return new Map(
    heads.map((m) => {
      const rest = text.slice(m.index + m[0].length);
      const end = rest.search(/\n#{1,3} /);
      const body = m[0] + (end < 0 ? rest : rest.slice(0, end));
      return [m[1], body.replace(/[ \t]+$/gm, "").trimEnd()];
    }),
  );
};

// The start of the rule of acceptance (rule.guard-from-acceptance, D-270): the oldest commit of the first-parent
// history of HEAD whose configuration sets decisions.fromAcceptance, read at each commit of that history that
// changes the configuration's file, so that a later commit that drops the key ends nothing; null when none sets it,
// or { unreadable } when a configuration of that history cannot be read.
function ruleStart(config) {
  if (!config) return null;
  const crepo = repoOf(config);
  if (!crepo.top) return null;
  const rel = inTop(crepo, config);
  const log = gitIn(crepo, "log", "--first-parent", "--format=%H", "HEAD", "--", rel);
  if (log.status !== 0 || log.error) return null;
  let start = null;
  for (const c of log.stdout.split("\n").filter(Boolean)) {
    const r = showAt(crepo, c, rel);
    if (r.unreadable) return { unreadable: true };
    if (r.status !== 0) continue;
    try {
      if (JSON.parse(r.stdout).decisions?.fromAcceptance === true) start = c;
    } catch {}
  }
  return start;
}
// The text each accepted entry was accepted with, from the start: its text in the first commit, on the history of
// HEAD from the start, in which it is accepted, or for an entry accepted at the start its text there; with the
// entries the log had at the start, which no later rule judges again; or { unreadable }.
function acceptedTexts(repo, path, start, entry, accepted) {
  const texts = new Map();
  let atStart = new Set();
  const take = (commit, first) => {
    const r = showAt(repo, commit, path);
    if (r.unreadable) return false;
    if (r.status !== 0) return true;
    const found = entries(r.stdout, entry);
    if (first) atStart = new Set(found.keys());
    for (const [id, body] of found) if (!texts.has(id) && accepted.test(body)) texts.set(id, { body, commit });
    return true;
  };
  if (!take(start, true)) return { unreadable: true };
  const later = gitIn(repo, "rev-list", "--reverse", "--topo-order", "--full-history", `${start}..HEAD`, "--", path);
  if (later.status !== 0 || later.error) {
    refuseUnreadable(`ERROR · ${CODES.unreadable} · ${path} at HEAD: the history from ${start.slice(0, 12)} cannot be read (${(later.error?.message || later.stderr || "").trim().split("\n")[0]}), so nothing of it is compared`);
    return { unreadable: true };
  }
  for (const c of later.stdout.split("\n").filter(Boolean)) if (!take(c, false)) return { unreadable: true };
  return { start, texts, atStart };
}
// The IDs of the concepts an entry may name: the project's, by its ontology now, and the approach's, each with
// the IDs it lists under Retired IDs, since an entry that retires a concept names it once its row is gone
// (inv.entry-names-concept, action.remove-concept, D-251).
let approachIds = null;
const knownIds = (ontology, retiredHeading) => {
  if (approachIds === null)
    try {
      const a = readApproach(read(APPROACH_FILE));
      approachIds = new Set([...a.ids, ...a.retired.keys()]);
    } catch {
      approachIds = new Set();
    }
  let own = new Set();
  try {
    if (ontology && existsSync(ontology)) {
      const md = read(ontology);
      own = new Set([...parseGlossary(md).rows.map((r) => r.id), ...parseRetired(md, retiredHeading).keys()]);
    }
  } catch {}
  return (x) => own.has(x) || approachIds.has(x);
};

const errors = [];
const off = [];
let violations = 0;
let unsourcedCount = 0;
let silentCount = 0;
for (const { file, entry, accepted, sourceLine, ontology, retiredHeading, history, classes, config, fromAcceptance } of targets) {
  const repo = repoOf(file);
  const git = (...args) => gitIn(repo, ...args);
  const path = repo.top ? inTop(repo, file) : basename(file);
  const name = relative(process.cwd(), file);
  if (!repo.top || git("rev-parse", "--verify", "--quiet", `${base}^{commit}`).status !== 0) {
    // Without a commit there is nothing to compare with. Failing here would be a failure without a
    // violation, so the guard says that it is off instead. A base that was named and is missing is an
    // error, as in CI with a wrong base.
    if (!named) {
      console.log(
        `GUARD_OFF · ${name}: ${repo.top ? "no commit yet" : "not a git repository"}; accepted entries are not protected until the first commit`,
      );
      off.push(name);
      continue;
    }
    console.log(`ERROR · ${name}: commit ${base} not found`);
    errors.push(name);
    continue;
  }
  const before = showAt(repo, base, path);
  // A log the base holds and the guard cannot read: nothing of it is compared, and the run is refused at its end.
  if (before.unreadable) continue;
  // The rule of acceptance, from its start; a shallow history cannot show the start or the acceptances.
  const startOf = ruleStart(config);
  if (startOf?.unreadable) continue;
  const shallow = gitIn(repo, "rev-parse", "--is-shallow-repository").stdout.trim() === "true";
  if (shallow && (startOf || fromAcceptance)) {
    refuseUnreadable(`ERROR · ${CODES.unreadable} · ${path} at ${git("rev-parse", "HEAD").stdout.trim()}: the history is shallow, so the commits that accepted its entries cannot be read; fetch the whole history`);
    continue;
  }
  const since = startOf ? acceptedTexts(repo, path, startOf, entry, accepted) : null;
  if (since?.unreadable) continue;
  // A log the base does not have yet protects nothing, but the entries it accepts still need sources.
  if (before.status !== 0) console.log(`info · ${name}: not in ${base}, no accepted entry to protect yet`);
  const now = staged ? git("show", `:${path}`).stdout : existsSync(file) ? read(file) : "";
  const old = before.status !== 0 ? new Map() : entries(before.stdout, entry);
  const cur = entries(now, entry);
  const changed = [];
  const removed = [];
  // From the start of the rule, each entry is compared with the text it was accepted with, wherever the edit was
  // made; with no start, with the base (D-131, D-270).
  const compared = since ? since.texts : new Map([...old].filter(([, body]) => accepted.test(body)).map(([id, body]) => [id, { body }]));
  for (const [id, { body, commit }] of compared) {
    if (!cur.has(id)) removed.push(`${id}${commit ? `, accepted in ${commit.slice(0, 12)}` : ""}`);
    else if (cur.get(id) !== body) {
      const a = body.split("\n");
      const b = cur.get(id).split("\n");
      const i = a.findIndex((l, n) => l !== b[n]);
      changed.push(`${id}, first change: ${(b[i < 0 ? a.length : i] ?? "(lines removed)").slice(0, 90)}${commit ? `, against its text accepted in ${commit.slice(0, 12)}` : ""}`);
    }
  }
  const against = since ? `their acceptance (from ${since.start.slice(0, 12)})` : base;
  for (const [label, items] of [
    [`accepted entries edited since ${against}`, changed],
    [`accepted entries removed since ${against}`, removed],
  ])
    if (items.length) {
      console.log(`ERROR · ${name}: ${label} (${items.length}):\n  ${items.join("\n  ")}`);
      errors.push(label);
      violations += items.length;
    }
  // An accepted entry the commit does not have yet is not protected until it is committed (D-42).
  const fresh = [...cur]
    .filter(([id, b]) => accepted.test(b) && !(old.has(id) && accepted.test(old.get(id))))
    .map(([id]) => id);
  if (fresh.length && !staged)
    console.log(`info · ${name}: accepted entries not in ${base} yet, protected once committed (${fresh.length}): ${fresh.join(", ")}`);
  // An entry the log gains since its base, and since the start of the rule, names a concept of its project or of
  // the approach by ID (inv.entry-names-concept, D-270): readiness ties an entry to a target only so. The entries the
  // log had at the start are not judged.
  if (since) {
    const known = knownIds(ontology, retiredHeading);
    for (const [id, body] of cur)
      if (!old.has(id) && !since.atStart.has(id) && !backtickIds(body, classes).some(known)) {
        console.log(`ERROR · ${CODES.unnamed} · ${id} in ${name}: it names no concept of its project or of the approach by ID, so no target can wait for it; name the concepts it decides on its Concepts line`);
        errors.push(CODES.unnamed);
      }
  }
  // Once the log names a source, every entry accepted after that names its own (D-47): where it was
  // decided, or the owner's answer that accepted it. If the base already named sources, that is every
  // entry accepted since the base. If the first source came later, the guard cannot tell which entries
  // were accepted before it, and asks only entries numbered after the first one with a source; those
  // before it were accepted earlier or are older entries, which cannot be edited to add one.
  const number = (id) => (/\d/.test(id) ? Number(id.replace(/\D+/g, "")) : null);
  const adopted = [...old.values()].some((b) => sourceLine.test(b));
  const first = Math.min(...[...cur].filter(([, b]) => sourceLine.test(b)).map(([id]) => number(id) ?? Infinity));
  const unsourced = fresh.filter(
    (id) => !sourceLine.test(cur.get(id)) && (adopted || (number(id) !== null && number(id) > first)),
  );
  if (unsourced.length) {
    console.log(`ERROR · ${name}: entries accepted since ${base} without a source, while the log names sources (${unsourced.length}): ${unsourced.join(", ")}`);
    errors.push("unsourced");
    unsourcedCount += unsourced.length;
  }
  // A definition whose term, type or definition changed since the base is named by a decision entry
  // added or changed since then, or by a line added to the revision history (D-59). New and removed
  // rows follow their own rules; the Kind cell and the alignment are formatting, not meaning.
  // The ontology at the base is found under its path now, else under the path the base's configuration
  // names, else under the path git finds it renamed from; when there is none, the guard says that it
  // compared no definition.
  // ont: derived.meaning-changed
  if (ontology) {
    const label = relative(process.cwd(), ontology);
    const orepo = repoOf(ontology);
    const root = orepo.top;
    const og = (...args) => gitIn(orepo, ...args);
    const inRepo = (p) => relative(root, p).split(sep).join("/");
    const show = (p) => showAt(orepo, base, p);
    const prior = () => {
      const now = inRepo(ontology);
      const paths = [now];
      const cfgThen = config ? show(inRepo(config)) : null;
      if (cfgThen?.status === 0)
        try {
          const then = JSON.parse(cfgThen.stdout).ontology;
          if (then) paths.push(inRepo(resolve(dirname(config), then)));
        } catch {}
      // -z keeps paths as they are: without it, git quotes a path with characters outside ASCII.
      const diff = og("diff", "--name-status", "-z", "-M", ...(staged ? ["--cached"] : []), base).stdout.split("\0");
      for (let i = 0; i < diff.length - 1; i += /^[RC]/.test(diff[i]) ? 3 : 2)
        if (diff[i].startsWith("R") && diff[i + 2] === now) paths.push(diff[i + 1]);
      for (const p of paths) {
        const r = show(p);
        if (r.unreadable) return undefined;
        if (r.status === 0) return r.stdout;
      }
      return null;
    };
    const was = root ? prior() : null;
    const shown = root && staged ? og("show", `:${inRepo(ontology)}`) : null;
    const is = !root ? null : staged ? (shown.status === 0 ? shown.stdout : null) : existsSync(ontology) ? read(ontology) : null;
    const missing = !root ? "not in a git repository" : was === null ? `not in ${base}` : is === null ? (staged ? "not staged" : "not found") : null;
    if (was === undefined) {
      // Unreadable at the base: refused at the end with BASE_UNREADABLE (rule.guard-reads-base).
    } else if (missing) console.log(`info · ${label}: ${missing}, so no definition is compared`);
    else {
      // A version whose glossary cannot be read has no definitions to compare; the check reports the current one.
      const meaning = (md, at) => {
        try {
          const { ONT, rows } = parseGlossary(md);
          const norm = (t) => (t ?? "").replace(/\s+/g, " ").trim();
          return new Map(rows.map((r) => [r.id, [ONT[r.id].name, r.type, ONT[r.id].def].map(norm).join(" | ")]));
        } catch (e) {
          console.log(`info · ${label}: the definitions ${at} cannot be read (${e.message}), so none is compared`);
          return new Map();
        }
      };
      const [before, after] = [meaning(was, `in ${base}`), meaning(is, staged ? "staged" : "now")];
      const historyLines = (md) => new Set(md.includes(history) ? section(md, history).split("\n").filter((l) => l.trim()) : []);
      const oldHistory = historyLines(was);
      const named = new Set([
        ...[...cur].filter(([id, b]) => old.get(id) !== b).flatMap(([, b]) => backtickIds(b, classes)),
        ...[...historyLines(is)].filter((l) => !oldHistory.has(l)).flatMap((l) => backtickIds(l, classes)),
      ]);
      const silent = [...after].filter(([id, m]) => before.has(id) && before.get(id) !== m && !named.has(id)).map(([id]) => id);
      if (silent.length) {
        console.log(`ERROR · ${label}: definitions changed since ${base} with no decision entry or history line naming them (${silent.length}): ${silent.join(", ")}`);
        errors.push("silent");
        silentCount += silent.length;
      }
    }
  }
  console.log(`${name}: ${[...old.values()].filter((b) => accepted.test(b)).length} accepted entries in ${base}`);
}

for (const line of unreadable) console.log(line);
errors.push(...unreadable);
if (errors.length) {
  if (violations) console.log("Write a new entry that supersedes the old one instead of editing it.");
  if (unsourcedCount) console.log("Name on a Source line where each was decided, or the owner's answer that accepted it.");
  if (silentCount) console.log("Add a line to the revision history that names each changed definition, or a decision entry when the change rests on a choice.");
  console.log(`DRIFT: ${errors.length}`);
  process.exit(1);
}
console.log(off.length ? "GUARD_OFF" : "GUARD_OK");
