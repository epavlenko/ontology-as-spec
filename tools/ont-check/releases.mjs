// Releases (D-260, D-110, D-111). A release of the protocol is an entry of releases.md, pending until the
// publication workflow sets its annotated tag on its release commit, which is no error; a project learns of newer ones from its local clone of the approach. A
// release of a product is a record of the commit its checks passed on, with the hash of its pin, and a
// deployment puts a release into an environment.
// ont: derived.release-pending, derived.release-evidence, rule.release-needs-evidence, field.product-release.evidence
// ont: ent.release-run, edge.release-run.release, rule.release-run-proven, field.product-release.seal, rule.screens-kept
// ont: ent.protocol-release, field.protocol-release.version, field.protocol-release.verified, field.protocol-release.date, edge.protocol-release.changes, inv.release-tagged, derived.newer-releases, field.tool-copy.approach-clone, ent.product-release, field.product-release.version, field.product-release.commit, field.product-release.checks, field.product-release.tool, field.product-release.date, edge.product-release.pin, inv.product-release-intact, rule.intact-is-not-run, ent.deployment, field.deployment.environment, field.deployment.time, edge.deployment.release, derived.running-now, inv.deployment-of-release, inv.named-commits-resolve
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, posix, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { judgedRecordsOf } from "./judge.mjs";
import { commitResolves, listFiles, loadConfig, parseChecks, parseGlossary, read } from "./lib.mjs";
import { parseRuns, runStamp, runsDue } from "./manual-runs.mjs";
import { blockLines, realTime } from "./review-rounds.mjs";
import { sealState } from "./seal.mjs";
import { cleanEnv, gitEnv, runAtCommit, sha256 } from "./tasks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

// The environment of the checks of a release: the clean environment with no credential of the publication,
// the deploy key's command of SSH, an agent of SSH or a token, so that the code of the commit they run never
// holds what can push a tag (field.merge-gate.release-workflow, D-260).
export const CREDENTIALS = ["GIT_SSH_COMMAND", "GIT_SSH", "GIT_ASKPASS", "SSH_ASKPASS", "SSH_AUTH_SOCK", "RELEASE_KEY", "RELEASE_DEPLOY_KEY", "GH_TOKEN", "GITHUB_TOKEN"];
export const checksEnv = () => {
  const env = cleanEnv();
  for (const k of CREDENTIALS) delete env[k];
  return env;
};

// npm test, the audit pass npm run --silent test:audit and the check of the approach on a commit, in a temporary
// worktree of it, the check by the tool of that commit where this tool lives in the repository, by this tool
// otherwise: the checks of a release of the protocol, which the guard of its pull request and its publication run
// again alike, by this one function (rule.release-record-pr, action.publish-release, D-260, D-261); a package with
// no script test:audit fails it. { results } with each command's result, or { error } when the commit cannot be run.
export function protocolChecks({ top, commit }) {
  const rel = relative(top, HERE);
  const tool = isAbsolute(rel) || rel.startsWith("..") ? null : repoPath(rel.split(/[\\/]/).join("/"));
  if (tool !== null && !pathAt(top, commit, repoPath(tool, "ont-check.mjs"), "blob")) return { error: `the tool ${repoPath(tool, "ont-check.mjs")} is not at commit ${commit.slice(0, 12)}` };
  const run = (cmd, args) => (wt) => spawnSync(cmd, args(wt), { cwd: wt, env: checksEnv(), encoding: "utf8", maxBuffer: 1 << 28 });
  return runAtCommit({
    top,
    commit,
    commands: [
      Object.assign(run("npm", () => ["test"]), { label: "npm test" }),
      Object.assign(run("npm", () => ["run", "--silent", "test:audit"]), { label: "test:audit" }),
      Object.assign(run(process.execPath, (wt) => [join(tool === null ? HERE : join(wt, tool), "ont-check.mjs"), "--config", join(wt, "ont.config.json")]), { label: "ont-check" }),
    ],
  });
}

// The record of the run of the checks of a release of the protocol on its verified commit (ent.release-run,
// D-261): the commands in this order, each passed, written by release.mjs <version> with its seal after they
// passed there, before anything else of the release is decided.
export const RUN_COMMANDS = ["npm test", "test:audit", "ont-check"];
export const RELEASE_RUN_FILE = /^\d{8}T\d{6}Z-release-run(?:-\d+)?\.md$/;
export const releaseRunText = ({ version, commit, results, time }) =>
  ["Record: release-run", `Release: v${version}`, `Commit: ${commit}`, "Checks:", ...results.map((r) => `- ${r.command} · ${r.result}`), `Time: ${time}`, ""].join("\n");
// One record of a run, read from its text: its fields, its checks and the state of its seal.
export function parseReleaseRun(text, file = null) {
  const field = (k) => text.match(new RegExp(`^${k}:[ \\t]*(.*?)\\s*$`, "m"))?.[1] ?? null;
  const checks = (blockLines(text, "Checks") ?? []).map((l) => {
    const [command, result] = l.replace(/^-\s*/, "").split(" · ").map((x) => x.trim());
    return { command, result };
  });
  return { file, record: field("Record"), version: field("Release")?.replace(/^v/, "") ?? null, commit: field("Commit"), time: field("Time"), checks, seal: sealState(text) };
}
// What is wrong with a record of a run as the proof of a release, or null: of the record kind, with its seal,
// of this version and verified commit, each command of RUN_COMMANDS passed, in order and alone.
export function runRecordWrong(r, { version, verified }) {
  if (r.record !== "release-run") return `${r.file} is no record of a release run`;
  if (r.seal.state !== "valid") return `${r.file} has no valid seal (${r.seal.why ?? r.seal.state}): a record of a run is written by release.mjs <version>, never by hand`;
  if (r.version !== version) return `${r.file} is of v${r.version ?? "(none)"}, not v${version}`;
  if (r.commit !== verified) return `${r.file} is of the commit ${String(r.commit ?? "(none)").slice(0, 12)}, not the verified commit ${verified.slice(0, 12)}`;
  const got = r.checks.map((c) => `${c.command} · ${c.result}`).join(", ");
  if (got !== RUN_COMMANDS.map((c) => `${c} · pass`).join(", ")) return `${r.file} names ${got || "no check"}, not ${RUN_COMMANDS.join(", ")}, each passed`;
  return null;
}
// The proof of the run of an entry's checks among the records of runs given (rule.release-run-proven): null when
// one holds, else why none does, naming the nearest.
export function runProofWrong(runs, { version, verified }) {
  const own = runs.filter((r) => r.record === "release-run");
  if (own.some((r) => !runRecordWrong(r, { version, verified }))) return null;
  const near = own.filter((r) => r.version === version);
  const why = (near.length ? near : own).map((r) => runRecordWrong(r, { version, verified }));
  return `no record of the run of npm test, test:audit and the check on the verified commit ${verified.slice(0, 12)} of v${version} holds${why.length ? `: ${why.join("; ")}` : ": there is none"}; release.mjs ${version} writes it with its seal after they passed (D-261)`;
}
// The records of runs in a directory of records, on disk or at a commit of a repository.
export const releaseRunsIn = (dir) => (existsSync(dir) ? listFiles(dir, RELEASE_RUN_FILE).map((f) => parseReleaseRun(read(f), basename(f))) : []);
export function releaseRunsAt(top, ref, rel) {
  if (!rel) return [];
  const names = git(top, "ls-tree", "--name-only", `${ref}:${rel}`).out.split("\n").filter((n) => RELEASE_RUN_FILE.test(n));
  // The bytes of each blob, never trimmed, so that its seal reads the text it was written with.
  return names.map((n) => parseReleaseRun(blobAt(top, ref, `${rel}/${n}`).bytes?.toString("utf8") ?? "", n));
}

// Semantic Versioning 2.0.0, three numbers (https://semver.org/spec/v2.0.0.html).
export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export const compareVersions = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};
// The tag made before releases were recorded: the starting point, read as 0.1.0, with no entry.
export const START_TAG = "v0.1";
export const START_VERSION = "0.1.0";
export const RELEASES_FILE = "releases.md";

export const git = (repo, ...args) => {
  const r = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
};
const isAncestor = (repo, a, b) => spawnSync("git", ["-C", repo, "merge-base", "--is-ancestor", a, b], { env: gitEnv() }).status === 0;

// The entries of releases.md, read strictly (D-140): each is its heading "## v0.2.0 · 2026-11-21", a
// blank line and one line "- Verified: <commit>", exactly as the release action writes it, and nothing
// else; a field given twice, a line of another kind or any other spacing makes the entry one that
// cannot be read, so that no reader takes the first of two values.
export const entryText = ({ version, date, verified }) => `## v${version} · ${date}\n\n- Verified: ${verified}\n`;
export function parseReleasesFile(text) {
  const entries = [];
  const malformed = [];
  const parts = text.split(/^(?=## )/m).filter((p) => p.startsWith("## "));
  for (const p of parts) {
    const [head, ...rest] = p.split("\n");
    const m = head.match(/^## v(\S+) · (\S+)$/);
    const lines = rest.filter((l) => l !== "");
    const given = lines.filter((l) => l.startsWith("- Verified:"));
    const verified = given.length === 1 ? (given[0].match(/^- Verified: (\S+)$/)?.[1] ?? null) : null;
    const wrong = [
      !m && `heading ${head} is not "## v<version> · <date>"`,
      m && !SEMVER.test(m[1]) && `version ${m[1]} is not three numbers of Semantic Versioning`,
      m && !/^\d{4}-\d{2}-\d{2}$/.test(m[2]) && `date ${m[2]} is not a date`,
      given.length === 0 && "no line - Verified:",
      given.length > 1 && `the line - Verified: is given ${given.length} times`,
      given.length === 1 && !/^[0-9a-f]{40}$/.test(verified ?? "") && `verified commit ${verified ?? given[0]} is not a full commit`,
      ...lines.filter((l) => !l.startsWith("- Verified:")).map((l) => `a line that is no field of an entry: ${JSON.stringify(l)}`),
    ].filter(Boolean);
    if (!wrong.length && p.replace(/\n+$/, "\n") !== entryText({ version: m[1], date: m[2], verified }))
      wrong.push("the entry is not written as the release action writes it: its heading, one blank line and its line - Verified:");
    if (wrong.length) malformed.push(`${head}: ${wrong.join("; ")}`);
    else entries.push({ version: m[1], date: m[2], verified });
  }
  return { entries, malformed };
}

export const RELEASES_HEAD =
  "# Releases\n\nOne entry per release of the approach, written by `tools/ont-check/release.mjs`: its version, its date and the commit its tests and check passed on. The release commit adds only its entry and carries the annotated tag `v<version>`. The changes of a release are the entries of the decision log between its verified commit and the one of the release before, or the commit of `v0.1`; they are derived, not written here.\n\n";
// The text of releases.md at a commit, byte for byte, or null when the commit has no such file: a
// directory of that name is no file (D-149).
export const fileAt = (repo, commit, rel = RELEASES_FILE) => blobAt(repo, commit, rel).bytes?.toString("utf8") ?? null;
// The log of releases with one entry appended (D-140): the text before it, or the heading of the file
// when there was none, kept byte for byte, then a blank line and the entry. The release action writes
// it and the test of a release commit compares with it, so the two cannot part.
export const appendEntry = (before, e) => `${(before ?? RELEASES_HEAD).replace(/\n*$/, "\n\n")}${entryText(e)}`;

// The entries of a decision log, with whether each is accepted and the concepts it names.
export function decisionEntries(text) {
  const out = [];
  const parts = text.split(/^(?=### D-\d+ · )/m).filter((p) => p.startsWith("### D-"));
  for (const p of parts) {
    const [, id, title] = p.match(/^### (D-\d+) · (.+)$/m);
    const concepts = [...(p.match(/^- Concepts:(.*)$/m)?.[1] ?? "").matchAll(/`([a-z]+\.[a-z0-9.-]+)`/g)].map((x) => x[1]);
    out.push({ id, title: title.trim(), accepted: /Status:\s*accepted/i.test(p), concepts });
  }
  return out;
}
const decisionsAt = (repo, commit, rel) => {
  if (!commit) return [];
  const text = fileAt(repo, commit, rel);
  return text === null ? [] : decisionEntries(text);
};
// The entries the log gained from one commit to another (edge.protocol-release.changes).
export function changesBetween(repo, from, to, rel = "decisions.md") {
  const before = new Set(decisionsAt(repo, from, rel).map((e) => e.id));
  return decisionsAt(repo, to, rel).filter((e) => !before.has(e.id));
}

// The tags of releases a clone has, by version: v0.1 as 0.1.0, every other tag v<semver>.
export function releaseTags(repo) {
  const r = git(repo, "tag", "-l", "v*");
  return (r.ok ? r.out.split("\n").filter(Boolean) : []).map((tag) => ({
    tag,
    version: tag === START_TAG ? START_VERSION : SEMVER.test(tag.slice(1)) ? tag.slice(1) : null,
  }));
}

// Where the changes of a release start: the verified commit of the release before it, or v0.1.
export function previousVerified(repo, entries, version) {
  const before = entries.filter((e) => compareVersions(e.version, version) < 0).sort((a, b) => compareVersions(a.version, b.version)).at(-1);
  if (before) return before.verified;
  const start = git(repo, "rev-parse", "--verify", "-q", `refs/tags/${START_TAG}^{commit}`);
  return start.ok ? start.out : null;
}

// What is wrong with a commit as the release commit of an entry (inv.release-tagged, D-260, D-126,
// D-140): its one parent is the entry's verified commit, it changes only releases.md, every entry of its
// log reads strictly, and its releases.md is byte for byte the verified commit's with exactly this entry
// appended, as appendEntry writes it: every earlier entry, and the text before them, left as it was; a
// log the release commit makes new holds only its heading and this entry. A
// commit that only adds the heading, adds the entry of another version, a second copy of an earlier one
// or a line to an earlier one is no release commit; the entries compared one by one only say which.
export function releaseCommitProblems(repo, commit, e, rel = RELEASES_FILE) {
  const parents = git(repo, "rev-list", "--parents", "-n", "1", commit).out.split(" ").slice(1);
  if (parents.length !== 1 || parents[0] !== e.verified)
    return [`the parent of the release commit ${commit.slice(0, 7)} is ${parents.map((p) => p.slice(0, 7)).join(" and ") || "none"}, not the verified commit ${e.verified.slice(0, 7)}`];
  const changed = git(repo, "diff", "--name-only", e.verified, commit).out.split("\n").filter(Boolean);
  if (changed.length !== 1 || changed[0] !== rel) return [`the release commit ${commit.slice(0, 7)} changes ${changed.join(", ") || "nothing"}, not only ${rel}`];
  const [beforeText, afterText] = [fileAt(repo, e.verified, rel), fileAt(repo, commit, rel) ?? ""];
  const [before, after] = [parseReleasesFile(beforeText ?? ""), parseReleasesFile(afterText)];
  if (after.malformed.length) return [`the release commit ${commit.slice(0, 7)} has entries that cannot be read: ${after.malformed.join("; ")}`];
  // A log new in the release commit has no entry before this one: its heading is the commit's own.
  const head = beforeText ?? afterText.slice(0, Math.max(0, afterText.search(/^## /m)));
  if (afterText === appendEntry(head, e)) return [];
  const [b, a] = [before.entries.map(entryText), after.entries.map(entryText)];
  const of = (x) => `the entry of v${x.version} verified on ${x.verified.slice(0, 7)}`;
  // The longest run of entries kept in their place from the start of the log.
  let kept = 0;
  while (kept < b.length && kept < a.length && a[kept] === b[kept]) kept++;
  if (kept < b.length) return [`the release commit ${commit.slice(0, 7)} changes or removes the entries of ${before.entries.slice(kept).map((x) => `v${x.version}`).join(", ")}`];
  const added = after.entries.slice(b.length);
  if (added.length === 1 && a.at(-1) === entryText(e))
    return [`the release commit ${commit.slice(0, 7)} changes ${rel} beyond appending ${of(e)}: the text before it is not the verified commit's byte for byte`];
  return [`the release commit ${commit.slice(0, 7)} adds ${added.map(of).join(", ") || "no entry"}, not exactly ${of(e)}`];
}

// The release commit of an entry in the history of from (inv.release-tagged, D-260): a commit whose one parent is the
// entry's verified commit and that adds only the entry, by releaseCommitProblems, or null. The guard of the pull
// request of an entry, the full check of a pending one and the publication all find it by this one function, so
// that no entry enters main that the publication cannot tag.
export function releaseCommitOf(repo, from, e, rel = RELEASES_FILE) {
  const children = git(repo, "rev-list", "--parents", from).out.split("\n").map((l) => l.split(" ")).filter(([, ...parents]) => parents.length === 1 && parents[0] === e.verified).map(([c]) => c);
  return children.find((c) => !releaseCommitProblems(repo, c, e, rel).length) ?? null;
}

// Whether a tag is a release (inv.release-tagged, D-122): the one function the check of the approach and
// the news of a project both ask. A tag is a release only when it is v and three numbers, annotated, and
// on the release commit of its entry: the entry given, as the check reads it from releases.md, or else
// the one the tag's commit has. Anything else is an invalid tag, with why.
export function releaseTag(repo, tag, rel = RELEASES_FILE, given = null) {
  const version = tag !== START_TAG && tag.startsWith("v") && SEMVER.test(tag.slice(1)) ? tag.slice(1) : null;
  if (!version) return { tag, version: null, entry: null, problems: [`tag ${tag} is not v and three numbers of Semantic Versioning`] };
  const ref = `refs/tags/${tag}`;
  const problems = [];
  if (git(repo, "cat-file", "-t", ref).out !== "tag") problems.push("the tag is not annotated");
  const commit = git(repo, "rev-parse", "-q", "--verify", `${ref}^{commit}`).out;
  const text = fileAt(repo, ref, rel);
  const entry = given ?? (text === null ? null : parseReleasesFile(text).entries.find((x) => x.version === version));
  if (!entry) problems.push(`its commit has no entry of ${version} in ${rel}`);
  else problems.push(...releaseCommitProblems(repo, commit, entry, rel));
  return { tag, version, commit, entry: problems.length ? null : entry, problems };
}

// What is wrong with the releases of the protocol in a repository (inv.release-tagged).
export function protocolReleaseProblems(repo, rel = RELEASES_FILE) {
  const path = join(repo, rel);
  const { entries, malformed } = existsSync(path) ? parseReleasesFile(read(path)) : { entries: [], malformed: [] };
  const problems = [...malformed];
  const pending = [];
  const unpublishable = [];
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.version)) problems.push(`v${e.version}: two entries`);
    seen.add(e.version);
    // The verified commit is one of the repository (inv.named-commits-resolve, D-145).
    if (!commitResolves(repo, e.verified)) {
      problems.push(`v${e.version}: the verified commit ${e.verified} is not in the repository`);
      continue;
    }
    // An entry with no tag is pending (derived.release-pending, D-260): it waits for the publication
    // workflow, which tags it, and is no error.
    if (!git(repo, "rev-parse", "--verify", "-q", `refs/tags/v${e.version}`).ok) {
      pending.push(e);
      // A pending entry the publication cannot tag, with no release commit in the history of HEAD, is an error.
      if (!releaseCommitOf(repo, "HEAD", e, rel)) unpublishable.push(`v${e.version}: no release commit in the history of HEAD, the child of the verified commit ${e.verified.slice(0, 7)} that adds only its entry, which the publication tags`);
      continue;
    }
    problems.push(...releaseTag(repo, `v${e.version}`, rel, e).problems.map((p) => `v${e.version}: ${p}`));
  }
  for (const t of releaseTags(repo))
    if (t.tag !== START_TAG && !entries.some((e) => `v${e.version}` === t.tag)) problems.push(`tag ${t.tag} has no entry in ${rel}`);
  return { entries, problems, pending, unpublishable };
}

// The scope of the owner's permission to publish a release (field.publish-permission.scope, D-260): of the
// protocol, release-<major>-<minor>-<patch>; of a product, product-release-<major>-<minor>-<patch>.
export const releaseScope = (version, product = false) => `${product ? "product-" : ""}release-${version.split(".").join("-")}`;
export const RELEASE_SCOPE = /^(?:product-)?release-\d+-\d+-\d+$/;

// The oldest commit of the first-parent history of from whose configuration at cfgRel satisfies has, every
// commit after it on that history doing so too, or null when the configuration at from does not: where a
// rule that starts by the configuration starts (D-261, D-262), as records.sealsFrom does (D-181).
export function keyStart(top, from, cfgRel, has) {
  const keyAt = (c) => {
    const b = blobAt(top, c, cfgRel);
    if (!b.bytes) return false;
    try {
      return Boolean(has(JSON.parse(b.bytes.toString("utf8"))));
    } catch {
      return false;
    }
  };
  if (!keyAt(from)) return null;
  let start = git(top, "rev-parse", "--verify", `${from}^{commit}`).out;
  for (const c of git(top, "log", "--first-parent", "--format=%H", from, "--", cfgRel).out.split("\n").filter(Boolean)) {
    if (!keyAt(c)) break;
    start = c;
  }
  return start;
}

// The checks of run due by the records of a configuration, its catalogue and its ontology (derived.run-due),
// by the one function of the full check.
export function runsDueOf(cfg) {
  if (!cfg.manualRuns || !cfg.checks || !cfg.ontology || !existsSync(cfg.checks.file)) return [];
  const { ONT, rows, notes } = parseGlossary(read(cfg.ontology));
  const checks = parseChecks(read(cfg.checks.file));
  const byId = new Map(checks.map((c) => [c.id, c]));
  const { runs } = existsSync(cfg.manualRuns.dir) ? parseRuns(cfg.manualRuns.dir, { has: () => true }) : { runs: [] };
  return runsDue({ runs, checks, stampFor: (c) => runStamp(c, ONT, rows, byId, notes) });
}

// The evidence of a release (derived.release-evidence, D-261), read from the tree of its commit in a
// temporary worktree, never from today's records: for each configuration given by its path from the top,
// each judged suite judged() asks for, the records of judged runs that test:judged-records accepts for the
// commit, by its function, with the clone of records the worktree itself, and what is missing; and the
// checks of run due by the records there.
export function releaseEvidence({ top, commit, configs, judged = () => true }) {
  const wt = join(mkdtempSync(join(tmpdir(), "ont-evidence-")), "tree");
  const add = git(top, "-c", "core.hooksPath=/dev/null", "worktree", "add", "--quiet", "--detach", wt, commit);
  if (!add.ok) return { records: [], missing: [`the tree of commit ${commit.slice(0, 12)} cannot be read: ${add.err}`], due: [], screens: [] };
  try {
    const records = [];
    const missing = [];
    const due = [];
    const screens = [];
    for (const rel of configs) {
      const file = join(wt, rel);
      if (!existsSync(file)) {
        missing.push(`${rel}: no configuration at commit ${commit.slice(0, 12)}`);
        continue;
      }
      const cfg = loadConfig(file);
      for (const s of cfg.testSuites.filter((x) => x.checks.length && judged(x, rel))) {
        const r = judgedRecordsOf({ cfg, dir: s.dir, env: { JUDGE_RECORDS: wt } });
        missing.push(...r.problems.map((p) => `${rel}, suite ${s.name || "tests"}: ${p}`));
        screens.push(...(r.screens ?? []).map((p) => `${rel}, suite ${s.name || "tests"}: ${p}`));
        records.push(...r.records.map((x) => ({ ...x, config: rel, suite: s.name || "tests" })));
      }
      due.push(...runsDueOf(cfg).map((x) => `${rel}: ${x}`));
    }
    return { records, missing, due, screens };
  } finally {
    git(top, "worktree", "remove", "--force", wt);
    git(top, "worktree", "prune");
    rmSync(join(wt, ".."), { recursive: true, force: true });
  }
}
// What holds a release where it is admitted or published (rule.release-needs-evidence, D-261), by this one
// function at every such point: the guard of the pull request of an entry or of a record, the full check of an
// entry given the base of its pull request, release.mjs <version>, --product, --publish, --checks-only and
// --tag-only. Its evidence at its commit, as releaseEvidence gives it, and, where tip is given and is not the
// commit, the checks of run due at tip, main's tip or the base of the pull request, as dueNow: a deferral merged
// after the commit holds a release not yet published, while a release published already, and the integrity of a
// written record, keep the evidence at their commit.
export function releaseHold({ top, commit, configs, judged = () => true, tip = null }) {
  const ev = releaseEvidence({ top, commit, configs, judged });
  const at = tip && git(top, "rev-parse", "--verify", "-q", `${tip}^{commit}`).out;
  const dueNow = at && at !== commit ? releaseEvidence({ top, commit: at, configs, judged: () => false }).due.map((x) => `at ${at.slice(0, 12)}: ${x}`) : [];
  return { ...ev, dueNow };
}
// The lines of the evidence on a record of a release (field.product-release.evidence).
export const evidenceLines = (ev) => [...ev.records.map((x) => `judged ${x.check} · ${x.file}`).sort(), "runs due · none"];
// The configurations of the approach whose evidence the release of the protocol reads, from the top.
export const protocolEvidenceConfigs = (cfg, top) => (cfg.protocolReleases?.evidence ?? []).map((p) => relative(top, p).split("\\").join("/"));
// The entries of releases.md the rule of evidence holds (rule.release-needs-evidence): every entry but those
// in the tree of the commit from which the configuration names protocolReleases.evidence; none without it.
export function entriesHeldByEvidence(top, cfgRel, rel, entries, from = "HEAD") {
  const start = keyStart(top, from, cfgRel, (raw) => (raw.protocolReleases?.evidence ?? []).length > 0);
  if (!start) return [];
  const before = parseReleasesFile(fileAt(top, start, rel) ?? "").entries.map((e) => e.version);
  return entries.filter((e) => !before.includes(e.version));
}

// For a project: the releases its approach clone knows that are newer than its pin (derived.newer-releases).
// Each entry is read from its tag, not from the clone's work tree, which may be on an older commit.
export function releaseNews({ clone, pinCommit, used = new Set(), decisionsRel = "decisions.md", releasesRel = RELEASES_FILE }) {
  if (!clone || !existsSync(clone) || !git(clone, "rev-parse", "--git-dir").ok)
    return ["no information about releases: ont.approachClone is not set or cannot be read (git config --local ont.approachClone <path>)"];
  if (!pinCommit || !git(clone, "cat-file", "-e", `${pinCommit}^{commit}`).ok)
    return [`the comparison is not possible: the commit of the pin ${pinCommit ? pinCommit.slice(0, 12) : "(none)"} is not in the approach clone`];
  const entries = [];
  // A tag whose commit is no release commit of its own entry is said, never skipped (D-260): the clone's
  // releases are then not known in full.
  const unread = [];
  for (const t of releaseTags(clone)) {
    if (t.tag === START_TAG) continue;
    const r = releaseTag(clone, t.tag, releasesRel);
    if (r.problems.length) unread.push(t.version ? `tag ${t.tag}: ${r.problems.join("; ")}` : r.problems.join("; "));
    else entries.push(r.entry);
  }
  const incomplete = unread.map((u) => `the releases of the approach clone are not known in full: ${u}; it is not counted`);
  const newer = entries.filter((e) => !isAncestor(clone, e.verified, pinCommit)).sort((a, b) => compareVersions(a.version, b.version));
  if (!newer.length)
    return [
      ...incomplete,
      incomplete.length
        ? "no newer version among the releases of the approach clone that can be read"
        : "no newer version among the releases the approach clone knows (to learn of new ones: git fetch --tags in the clone)",
    ];
  return [...incomplete, ...newer.map((e) => {
    const changes = changesBetween(clone, previousVerified(clone, entries, e.version), e.verified, decisionsRel);
    const rules = changes.filter((c) => c.accepted && c.concepts.some((x) => used.has(x)));
    return (
      `version ${e.version} was released (${e.date}); changes: ${changes.map((c) => c.id).join(", ") || "none"}` +
      `; of them, change this project's rules: ${rules.map((c) => `${c.id} (${c.concepts.filter((x) => used.has(x)).join(", ")})`).join(", ") || "none"}`
    );
  })];
}

// The checks a release of a product runs: the project's check and each test suite of the configuration
// at its commit.
export function requiredChecks(configText) {
  const raw = JSON.parse(configText);
  const suites = [...(raw.tests ? [{ name: "" }] : []), ...(raw.testSuites ?? [])];
  return ["ont-check", ...suites.map((s) => `suite ${s.name || "tests"}`)];
}

// The results a check of a release can have (D-261): a test suite whose every test passed is pass; one
// with tests skipped and none failed is skipped, with how many; one that ran no test is not run; any
// failure is fail. A release is written, and is intact, only with pass and skipped.
export const RESULTS = ["pass", "skipped", "not-run", "fail"];
export const RELEASABLE = new Set(["pass", "skipped"]);
// The result of a run of node --test with the TAP reporter, from its summary lines. The runner reports a
// file that defines no test as a test of its own, named by the file's path, which passed: those are not
// tests that ran.
export function suiteResult(run, files = []) {
  const out = `${run.stdout ?? ""}`;
  const count = (k) => Number(out.match(new RegExp(`^# ${k} (\\d+)$`, "m"))?.[1] ?? NaN);
  const [all, passed, skipped, todo] = ["tests", "pass", "skipped", "todo"].map(count);
  const names = new Set(files);
  const empty = out.split("\n").filter((l) => names.has(l.match(/^ok \d+ - (.*)$/)?.[1])).length;
  const [tests, pass] = [all - empty, passed - empty];
  if (run.status !== 0) return { result: "fail", detail: null };
  if (Number.isNaN(all)) return { result: "fail", detail: "no summary of the test runner" };
  if (tests === 0) return { result: "not-run", detail: "no test ran" };
  const left = skipped + todo;
  if (left > 0) return { result: "skipped", detail: `${left} of ${tests} tests skipped` };
  return pass === tests ? { result: "pass", detail: null } : { result: "fail", detail: `${pass} of ${tests} tests passed` };
}

// A check of a release that is a test suite; the project's check, ont-check, is not one, and is never
// skipped (D-127).
export const isSuite = (check) => /^suite \S/.test(check ?? "");
// The name of the file of a record of a release: its version and .md, and no other record's (D-127).
export const releaseFileName = (version) => `${version}.md`;

// How many tests of a suite were skipped, as a record says it (D-261, D-125).
export const SKIPPED = /^\d+ of \d+ tests skipped$/;

// Whether a run of the checks of a release gives what its record says (action.verify-release, D-125):
// the same checks in the same order, each with the same result, and a skipped one with the same counts;
// a check the record says was skipped may pass, where the run had what the release lacked.
export function runMatchesRecord(checks, results) {
  return (
    results.length === checks.length &&
    results.every((x, i) => {
      const c = checks[i];
      if (x.command !== c.check) return false;
      if (c.result === "skipped") return (isSuite(c.check) && x.result === "pass") || (x.result === "skipped" && x.detail === c.detail);
      return x.result === c.result;
    })
  );
}

// Records of releases and of deployments in the directory of releases. A record of a release is named
// by its version, <version>.md, and only it: a deployment's file has any other name, so that a release
// never meets a deployment's file (D-127). Records that cannot be read are kept with the version they
// give, for --verify.
export function parseProductRecords(dir) {
  const releases = [];
  const deployments = [];
  const malformed = [];
  const unread = [];
  for (const f of listFiles(dir, /\.md$/)) {
    const text = read(f);
    const name = basename(f);
    const field = (k) => text.match(new RegExp(`^${k}:[ \\t]*(.*?)\\s*$`, "m"))?.[1] ?? null;
    const named = name.slice(0, -3);
    if (field("Version") !== null) {
      const checks = (blockLines(text, "Checks") ?? []).map((l) => {
        const [check, result, detail] = l.replace(/^-\s*/, "").split(" · ").map((x) => x.trim());
        return { check, result, detail: detail ?? null };
      });
      // The evidence the release was written with (field.product-release.evidence, D-261), or null.
      const evidence = blockLines(text, "Evidence")?.map((l) => l.replace(/^-\s*/, "").trim()) ?? null;
      // Its seal, which release.mjs --product puts on it and the guard and --verify need where the rule of
      // evidence holds it (field.product-release.seal, D-261).
      const r = { file: name, version: field("Version"), commit: field("Commit"), pin: field("Pin"), tool: field("Tool"), date: field("Date"), checks, evidence, sealed: sealState(text).state === "valid" };
      const wrong = [
        !SEMVER.test(r.version) && `version ${r.version} is not three numbers of Semantic Versioning`,
        SEMVER.test(r.version) && name !== releaseFileName(r.version) && `a record of release ${r.version} is named ${releaseFileName(r.version)}, not ${name}`,
        !/^[0-9a-f]{40}$/.test(r.commit ?? "") && `commit ${r.commit ?? "(none)"} is not a full commit`,
        !/^[0-9a-f]{64}$/.test(r.pin ?? "") && `pin ${r.pin ?? "(none)"} is not a SHA-256`,
        !/^[0-9a-f]{40}$/.test(r.tool ?? "") && `tool ${r.tool ?? "(none)"} is not a full commit, the version of the tool`,
        !/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "") && `date ${r.date ?? "(none)"} is not a date`,
        !checks.length && "no checks",
        ...checks.filter((c) => !RESULTS.includes(c.result)).map((c) => `check ${c.check ?? ""} has the result ${c.result ?? "(none)"}, not one of ${RESULTS.join(", ")}`),
      ].filter(Boolean);
      if (wrong.length) {
        malformed.push(`${name}: ${wrong.join("; ")}`);
        unread.push({ file: name, version: r.version, why: wrong.join("; ") });
      } else releases.push(r);
    } else if (field("Release") !== null) {
      const d = { file: name, release: field("Release"), environment: field("Environment"), time: field("Time") };
      const wrong = [
        SEMVER.test(named) && `a deployment is named ${name}, the name of a record of release ${named}`,
        !d.environment && "no environment",
        !realTime(d.time) && `time ${d.time ?? "(none)"} is not a UTC time to the second`,
      ].filter(Boolean);
      if (wrong.length) {
        malformed.push(`${name}: ${wrong.join("; ")}`);
        if (SEMVER.test(named)) unread.push({ file: name, version: named, why: wrong.join("; ") });
      } else deployments.push(d);
    } else {
      malformed.push(`${name}: neither a release (Version:) nor a deployment (Release:)`);
      if (SEMVER.test(named)) unread.push({ file: name, version: named, why: "neither a release nor a deployment" });
    }
  }
  return { releases, deployments, malformed, unread };
}

export const inHistory = (top, commit) => commitResolves(top, commit) && isAncestor(top, commit, "HEAD");

// The pin of a release, by the configuration at its commit (edge.product-release.pin, D-125): the file
// its releases.pin names, from the repository's top; a later move of the pin leaves an old release as it
// was.
// Each file it reads, the configuration and the pin, is read by blobAt: a directory at the path is refused
// as no file, never hashed as Git's listing of a tree (D-149).
export function pinAt(top, cfgRel, commit) {
  const config = blobAt(top, commit, cfgRel);
  if (!config.bytes) return { error: `no configuration ${cfgRel} at commit ${commit.slice(0, 7)}${config.kind ? `: ${notFile(cfgRel, config.kind)}` : ""}` };
  let raw;
  try {
    raw = JSON.parse(config.bytes.toString("utf8"));
  } catch {
    return { error: `the configuration ${cfgRel} at commit ${commit.slice(0, 7)} is not JSON` };
  }
  if (!raw.releases?.pin) return { error: `the configuration ${cfgRel} at commit ${commit.slice(0, 7)} names no releases.pin` };
  const rel = repoPath(posix.dirname(cfgRel), raw.releases.pin);
  if (rel === "") return { error: `the pin ${raw.releases.pin} of the configuration at commit ${commit.slice(0, 7)} is the root of the repository, not a file` };
  if (rel === null) return { error: `the pin ${raw.releases.pin} of the configuration at commit ${commit.slice(0, 7)} is outside the repository` };
  const file = blobAt(top, commit, rel);
  if (!file.bytes) return { rel, error: file.kind ? `the pin ${notFile(rel, file.kind)} at commit ${commit.slice(0, 7)}` : `the pin ${rel} is not at commit ${commit.slice(0, 7)}` };
  return { rel, bytes: file.bytes, hash: sha256(file.bytes), config: config.bytes.toString("utf8"), raw };
}

// The version of the tool of a release (field.product-release.tool, D-141), as the release action
// writes it and the check compares it: the commit of the approach the pin at the release's commit names,
// or the release's commit itself when the pin names none, as the approach's own example has. It says
// which tool the commit carries, not that the tool ran (rule.intact-is-not-run).
export function toolVersionOf(pin, commit) {
  try {
    const named = JSON.parse(pin.bytes.toString("utf8")).commit;
    if (typeof named === "string" && /^[0-9a-f]{40}$/.test(named)) return named;
  } catch {}
  return commit;
}

// The path of a file or a directory in the repository's tree, from its top (D-146): the one function
// the pin, the tool and each suite are read through. A path given from the configuration's directory is
// joined to it and normalized; "." and the empty path are the root, which is "" here, the tree of the
// commit itself, and always exists at it. Null when the path leaves the repository.
export function repoPath(base, rel = "") {
  const p = posix.normalize(posix.join(base || ".", rel || "."));
  if (p === "." || p === "./") return "";
  if (p === ".." || p.startsWith("../")) return null;
  return p.replace(/\/$/, "");
}
// How a path of the tree is named to a reader: the root by name.
export const pathName = (p) => (p === "" ? "the root of the repository" : p);
// What a path of the tree is at a commit: "blob", a file, "tree", a directory, "commit", a submodule,
// or null when the commit has nothing there; the root, "", is the commit's own tree.
export const kindAt = (top, commit, path) => {
  if (path === null) return null;
  const r = spawnSync("git", ["-C", top, "cat-file", "-t", `${commit}:${path}`], { encoding: "utf8", env: gitEnv() });
  return r.status === 0 ? r.stdout.trim() : null;
};
// Whether a path of the tree is of the kind it is read as, a file (blob) or a directory (tree), at a
// commit (D-146, D-149): every path a release reads at a commit is tested by kind, through this or
// blobAt, never only by being there.
export const pathAt = (top, commit, path, kind) => kindAt(top, commit, path) === kind;
// The bytes of a file at a commit (D-149): { bytes } when the path is a file (blob) there, and otherwise
// { kind }, what is there instead, or null when nothing is. A directory is never read as a file: git show
// of a tree gives its listing, which would be hashed or parsed as the file's text.
export const blobAt = (top, commit, path) => {
  const kind = kindAt(top, commit, path);
  if (kind !== "blob") return { bytes: null, kind };
  const r = spawnSync("git", ["-C", top, "cat-file", "blob", `${commit}:${path}`], { env: gitEnv(), maxBuffer: 1 << 28 });
  return r.status === 0 ? { bytes: r.stdout, kind } : { bytes: null, kind: null };
};
const KIND = { tree: "a directory", commit: "a submodule" };
// How a path that is not a file is named to a reader.
export const notFile = (path, kind) => `${pathName(path)} is ${KIND[kind] ?? `a ${kind}`}, not a file`;
// Everything a run of the checks of a release needs, read from its commit and the configuration there
// (action.release-product, action.verify-release, D-142): the configuration, its pin, the tool in the
// directory releases.tool names, or else the pin's own directory, as a copy of the tool keeps its pin,
// and the directory of each test suite. What the commit lacks is said, never run into.
export function releaseSetup(top, cfgRel, commit) {
  const pin = pinAt(top, cfgRel, commit);
  if (pin.error) return { missing: [pin.error] };
  const base = posix.dirname(cfgRel);
  const toolDir = pin.raw.releases.tool ? repoPath(base, pin.raw.releases.tool) : repoPath(posix.dirname(pin.rel));
  const tool = toolDir === null ? null : repoPath(toolDir, "ont-check.mjs");
  const suites = [...(pin.raw.tests ? [{ name: "", ...pin.raw.tests }] : []), ...(pin.raw.testSuites ?? [])].map((s) => ({ ...s, path: repoPath(base, s.dir) }));
  const missing = [
    ...(!pathAt(top, commit, tool, "blob") ? [`the tool ${tool ?? posix.join(base, pin.raw.releases.tool ?? "", "ont-check.mjs")} is not at commit ${commit.slice(0, 7)}`] : []),
    ...suites.filter((s) => !pathAt(top, commit, s.path, "tree")).map((s) => `the directory ${s.path === null ? s.dir : pathName(s.path)} of suite ${s.name || "tests"} is not at commit ${commit.slice(0, 7)}`),
  ];
  return { missing, pin, toolDir, tool, toolVersion: toolVersionOf(pin, commit), suites };
}

// What is wrong with one record of a release (inv.product-release-intact, D-125): the one validation the
// check and release.mjs share, which refuses before writing any record the check would refuse.
// held: the record is one the rule of evidence holds, written since the configuration sets releases.evidence
// (rule.release-needs-evidence, D-261); its lines Evidence: are the evidence at its commit, which holds, given
// as evidence where the caller has read it already.
export function releaseRecordProblems({ top, cfgRel, r, held = false, evidence = null }) {
  if (!inHistory(top, r.commit)) return [`${r.file}: commit ${r.commit.slice(0, 7)} is not in the project's history`];
  const out = [];
  if (held) out.push(...evidenceProblems({ top, cfgRel, r, evidence }));
  const pin = pinAt(top, cfgRel, r.commit);
  if (pin.error) out.push(`${r.file}: ${pin.error}`);
  else if (pin.hash !== r.pin) out.push(`${r.file}: the pin's hash is not the hash of ${pin.rel} at commit ${r.commit.slice(0, 7)}`);
  if (!pin.error && r.tool !== toolVersionOf(pin, r.commit))
    out.push(`${r.file}: the tool ${r.tool} is not the version of the tool at commit ${r.commit.slice(0, 7)}, ${toolVersionOf(pin, r.commit)}: the commit its pin names, or the commit itself when the pin names none`);
  const config = blobAt(top, r.commit, cfgRel);
  let required = null;
  try {
    required = config.bytes ? requiredChecks(config.bytes.toString("utf8")) : null;
  } catch {}
  const given = r.checks.map((c) => c.check);
  if (!required) out.push(`${r.file}: no configuration ${cfgRel} at commit ${r.commit.slice(0, 7)} that can be read`);
  else if (required.join("|") !== given.join("|")) out.push(`${r.file}: the checks ${given.join(", ")} are not the ones the configuration at ${r.commit.slice(0, 7)} requires, ${required.join(", ")}`);
  const failed = r.checks.filter((c) => !RELEASABLE.has(c.result));
  if (failed.length) out.push(`${r.file}: checks not passed: ${failed.map((c) => `${c.check} · ${c.result ?? "(none)"}`).join(", ")}`);
  // Skipped, or not run, is a result of a test suite only: the project's check either passed or not
  // (D-127).
  const notSuite = r.checks.filter((c) => !isSuite(c.check) && c.result !== "pass" && c.result !== "fail");
  if (notSuite.length) out.push(`${r.file}: ${notSuite.map((c) => `${c.check} · ${c.result}`).join(", ")}: only a test suite is skipped or not run, the check passes or fails`);
  const uncounted = r.checks.filter((c) => c.result === "skipped" && !SKIPPED.test(c.detail ?? ""));
  if (uncounted.length) out.push(`${r.file}: skipped with no count: ${uncounted.map((c) => c.check).join(", ")}`);
  return out;
}

// The evidence of a record of a release the rule holds (field.product-release.evidence, rule.release-needs-evidence):
// read at its commit, for each judged suite its record says was skipped; a judged check missing or a check of
// run due, each with its code, and lines that are not the evidence there.
export function evidenceProblems({ top, cfgRel, r, evidence = null }) {
  const skipped = (s) => r.checks.find((c) => c.check === `suite ${s.name || "tests"}`)?.result === "skipped";
  const ev = evidence ?? releaseEvidence({ top, commit: r.commit, configs: [cfgRel], judged: skipped });
  const out = [];
  if (ev.missing.length) out.push(`${r.file}: RELEASE_JUDGED_MISSING · a judged suite is skipped and the commit ${r.commit.slice(0, 7)} has no fresh record of a judged run of each of its checks: ${ev.missing.join("; ")}`);
  if (ev.screens?.length) out.push(`${r.file}: RELEASE_SCREEN_MISSING · a judged check of a view counts only by a record that names its screen: ${ev.screens.join("; ")}`);
  if (ev.due.length) out.push(`${r.file}: RELEASE_RUN_DUE · checks of run due at the commit ${r.commit.slice(0, 7)}: ${ev.due.join(", ")}`);
  if (!ev.missing.length && !ev.due.length && !ev.screens?.length) {
    if (!r.evidence) out.push(`${r.file}: no lines Evidence:, which a record written since the configuration sets releases.evidence names`);
    else if ([...r.evidence].sort().join("|") !== evidenceLines(ev).sort().join("|")) out.push(`${r.file}: the lines Evidence: ${r.evidence.join("; ") || "(none)"} are not the evidence at its commit ${r.commit.slice(0, 7)}: ${evidenceLines(ev).join("; ")}`);
  }
  return out;
}
// The records of a product's releases the rule of evidence holds: every record but those in the directory of
// releases at the commit from which the configuration sets releases.evidence; none without it (D-261).
export function recordsHeldByEvidence(top, cfgRel, from = "HEAD") {
  const start = keyStart(top, from, cfgRel, (raw) => raw.releases?.evidence === true);
  if (!start) return () => false;
  const raw = JSON.parse(blobAt(top, start, cfgRel).bytes.toString("utf8"));
  const dir = repoPath(posix.dirname(cfgRel), raw.releases.dir ?? "");
  const old = new Set(dir === null ? [] : git(top, "ls-tree", "--name-only", start, "--", `${dir}/`).out.split("\n").filter(Boolean).map((p) => p.split("/").at(-1)));
  return (r) => !old.has(r.file);
}

// What is wrong with the records of releases and deployments (inv.product-release-intact,
// inv.deployment-of-release). Integrity only: it does not prove the checks were run (rule.intact-is-not-run).
export function productReleaseProblems({ top, cfgRel, releases, deployments }) {
  const out = [];
  const versions = new Map();
  const held = releases.length ? recordsHeldByEvidence(top, cfgRel) : () => false;
  for (const r of releases) {
    if (versions.has(r.version)) out.push(`${r.file}: version ${r.version} is also ${versions.get(r.version)}`);
    versions.set(r.version, r.file);
    out.push(...releaseRecordProblems({ top, cfgRel, r, held: held(r) }));
  }
  for (const d of deployments) if (!versions.has(d.release)) out.push(`${d.file}: a deployment of ${d.release}, which has no record of a release`);
  return out;
}

// For each environment, the release of its latest deployment by time (derived.running-now).
export function runningNow(deployments) {
  const now = new Map();
  for (const d of [...deployments].sort((a, b) => a.time.localeCompare(b.time))) now.set(d.environment, d);
  return now;
}

// Runs the checks of a release on the commit in a temporary worktree: the check of the configuration at
// the commit and each of its test suites, with the tool of that commit in the directory releaseSetup
// reads there (D-111, D-142). A commit that lacks any of them is not run: missing says what.
// traces: the release is one the rule of evidence holds, so that the check runs with --run where the
// configuration at the commit has an oracle or systemTests, a failing trace failing it (inv.traces-pass, D-261).
export function runReleaseChecks({ top, commit, cfgRel, traces = false }) {
  const setup = releaseSetup(top, cfgRel, commit);
  if (setup.missing.length) return { missing: setup.missing };
  const node = (args, cwd) => spawnSync(process.execPath, args, { cwd, env: checksEnv(), encoding: "utf8", maxBuffer: 1 << 28 });
  const run = traces && (setup.pin.raw.oracle || (setup.pin.raw.systemTests ?? []).length) ? ["--run"] : [];
  const check = Object.assign((wt) => node([join(wt, setup.toolDir, "ont-check.mjs"), "--config", join(wt, cfgRel), ...run], wt), { label: "ont-check" });
  const suites = setup.suites.map((s) =>
    Object.assign(
      (wt) => {
        const files = listFiles(join(wt, s.path), new RegExp(s.match ?? "\\.test\\.[a-z]+$"));
        if (!files.length) return { status: 0, stdout: "", stderr: `no test files in ${s.dir}`, result: "not-run", detail: "no test files" };
        const run = node(["--test", "--test-reporter=tap", ...files], join(wt, posix.dirname(cfgRel)));
        return { ...run, ...suiteResult(run, files) };
      },
      { label: `suite ${s.name || "tests"}` },
    ),
  );
  return { ...runAtCommit({ top, commit, commands: [check, ...suites] }), setup };
}

export const releaseRecordText = ({ version, commit, pin, tool, date, results, evidence = null }) =>
  [`Version: ${version}`, `Commit: ${commit}`, `Pin: ${pin}`, `Tool: ${tool}`, `Date: ${date}`, "Checks:", ...results.map((r) => `- ${r.command} · ${r.result}${r.detail ? ` · ${r.detail}` : ""}`), ...(evidence ? ["Evidence:", ...evidence.map((l) => `- ${l}`)] : []), ""].join("\n");
