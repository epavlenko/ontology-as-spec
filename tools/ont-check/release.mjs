#!/usr/bin/env node
// Releases of the protocol and of a product (D-260, D-111, D-261).
//   node tools/ont-check/release.mjs <version>    in the approach's repository: prepares a release of the protocol
//   node tools/ont-check/release.mjs --publish [--remote <remote>]    on main: checks and tags the pending releases
//   node tools/ont-check/release.mjs --publish --checks-only    the publication workflow's job of checks, with no key: tags nothing
//   node tools/ont-check/release.mjs --publish --tag-only --checked <commit> [--remote <remote>]    its job of the tag, with the
//     key, on the commit the checks ran on: runs no test and no check
//   node tools/ont-check/release.mjs --dispatch --repo <owner>/<repo>    the executor: compares the tag ruleset, then starts the publication
//   node tools/ont-check/release.mjs --resume     makes no tag, and says who does
//   node tools/ont-check/release.mjs --product <version> [--config ont.config.json] [--commit REF]
//   node tools/ont-check/release.mjs --verify <version> [--config ont.config.json]
// A release of the protocol needs a clean work tree; it runs npm test, the audit pass npm run --silent test:audit
// (field.test-suite.audit-command, D-230), the check and the evidence of the release on HEAD, and on green makes the release commit, which adds only the entry of releases.md, and puts
// the branch release/v<version> on it for its pull request; it moves no branch of the clone and makes no tag.
// The pull request merges under the owner's permission of the release, and the publication workflow alone
// tags it: --publish checks the entry, the permission, the evidence at the verified commit and the tests and
// the check again there, and that no check of run is due at main's tip, then tags the release commit and pushes
// the tag; the workflow runs the checks with no credential, --checks-only, and only its job of the tag, after
// them on the same commit, holds the deploy key, --tag-only. --dispatch starts that workflow
// after reading the tag ruleset on GitHub with its bypass actors. --product runs the project's check and test
// suites from the configuration of the commit in a temporary worktree and writes the record of the release
// only when all pass and its evidence holds; --verify runs them again and compares the results with the record.
// ont: field.test-suite.audit-command
// ont: action.release-protocol, action.release-product, action.verify-release, inv.release-tagged, rule.intact-is-not-run
// ont: action.publish-release, action.start-publication, rule.release-needs-evidence, derived.release-evidence, field.product-release.evidence, inv.traces-pass
// The run of a release is proven by the tool's record of it (D-261): <version> writes the record of the run of
// npm test, test:audit and the check on the verified commit, sealed, on the branch after the release commit, or,
// when the evidence refuses the release after the run, into the directory of records of the process, where it
// stays; --publish needs it on main; --product writes its record sealed, and --verify needs that seal where the
// rule of evidence holds the record.
// ont: ent.release-run, edge.release-run.release, rule.release-run-proven, field.product-release.seal, rule.screens-kept
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./lib.mjs";
import { compareRules, mainRef, rulesInForce, rulesLines } from "./merge-gate.mjs";
import {
  RELEASES_FILE,
  RUN_COMMANDS,
  checksEnv,
  releaseRunText,
  releaseRunsAt,
  releaseRunsIn,
  runProofWrong,
  protocolChecks,
  appendEntry,
  SEMVER,
  START_VERSION,
  changesBetween,
  compareVersions,
  entriesHeldByEvidence,
  evidenceLines,
  git,
  keyStart,
  RELEASABLE,
  inHistory,
  parseProductRecords,
  pinAt,
  productReleaseProblems,
  protocolEvidenceConfigs,
  protocolReleaseProblems,
  releaseCommitOf,
  releaseHold,
  releaseFileName,
  releaseRecordProblems,
  releaseScope,
  runMatchesRecord,
  parseReleasesFile,
  previousVerified,
  recordsHeldByEvidence,
  releaseCommitProblems,
  releaseRecordText,
  releaseTags,
  runReleaseChecks,
} from "./releases.mjs";
import { sealState, sealed, timeAfter } from "./seal.mjs";
import { gitEnv, parseTaskRecords } from "./tasks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
const refuse = (why) => {
  console.log(`ERROR · ${why}`);
  process.exit(1);
};
const today = () => new Date().toISOString().slice(0, 10);
const tail = (out) => out.split("\n").slice(-15).join("\n");
// The tree of a commit with one file at the root of the repository replaced by a blob.
const treeWith = (top, commit, name, blob) => {
  const entries = git(top, "ls-tree", "-z", commit).out.split("\0").filter(Boolean).filter((l) => l.split("\t")[1] !== name);
  const r = spawnSync("git", ["-C", top, "mktree", "-z"], { input: [...entries, `100644 blob ${blob}\t${name}`].map((l) => `${l}\0`).join(""), encoding: "utf8", env: gitEnv() });
  return r.status === 0 ? r.stdout.trim() : null;
};

// The tree of a commit with one file added at a path, built by mktree from the commit's own trees, which leaves
// the clone's index as it was.
const treeAdding = (top, commit, path, blob) => {
  const add = (tree, [head, ...rest]) => {
    const entries = tree ? git(top, "ls-tree", "-z", tree).out.split("\0").filter(Boolean) : [];
    const named = (l) => l.split("\t")[1] === head;
    let entry = `100644 blob ${blob}\t${head}`;
    if (rest.length) {
      const sub = entries.find((l) => named(l) && l.split(" ")[1] === "tree");
      const subTree = add(sub ? sub.split("\t")[0].split(" ")[2] : null, rest);
      if (!subTree) return null;
      entry = `040000 tree ${subTree}\t${head}`;
    }
    const r = spawnSync("git", ["-C", top, "mktree", "-z"], { input: [...entries.filter((l) => !named(l)), entry].map((l) => `${l}\0`).join(""), encoding: "utf8", env: gitEnv() });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  return add(`${commit}^{tree}`, path.split("/"));
};

// The refusal of a release by its evidence (rule.release-needs-evidence, D-261), with the code of each.
const evidenceRefusal = (ev, what) =>
  [
    ...(ev.missing.length ? [`RELEASE_JUDGED_MISSING · ${what}: a judged suite is skipped with no fresh record of a judged run of each of its checks: ${ev.missing.join("; ")}`] : []),
    ...(ev.screens?.length ? [`RELEASE_SCREEN_MISSING · ${what}: a judged check of a view counts only by a record of its run that names its screen: ${ev.screens.join("; ")}`] : []),
    ...(ev.due.length ? [`RELEASE_RUN_DUE · ${what}: checks of run due: ${ev.due.join(", ")}`] : []),
  ].join("\nERROR · ");
const heldBy = (ev) => ev.missing.length || ev.due.length || ev.screens?.length;

if (argv.includes("--product") || argv.includes("--verify")) product();
else protocol();

function protocol() {
  const top = git(process.cwd(), "rev-parse", "--show-toplevel").out;
  if (!top) refuse("not in a Git repository");
  const config = join(top, "ont.config.json");
  const path = join(top, RELEASES_FILE);
  const { entries } = existsSync(path) ? parseReleasesFile(readFileSync(path, "utf8")) : { entries: [] };
  // npm test, the audit pass and the check on HEAD, with no credential in their environment (D-260, D-261); a
  // package with no script test:audit is refused like one whose pass fails.
  const checks = (dir, tool) => [
    Object.assign(() => spawnSync("npm", ["test"], { cwd: dir, env: checksEnv(), encoding: "utf8", maxBuffer: 1 << 28 }), { label: "npm test" }),
    Object.assign(() => spawnSync("npm", ["run", "--silent", "test:audit"], { cwd: dir, env: checksEnv(), encoding: "utf8", maxBuffer: 1 << 28 }), { label: "test:audit" }),
    Object.assign(() => spawnSync(process.execPath, [join(tool, "ont-check.mjs"), "--config", join(dir, "ont.config.json")], { cwd: dir, env: checksEnv(), encoding: "utf8", maxBuffer: 1 << 28 }), { label: "ont-check" }),
  ];
  const cfg = existsSync(config) ? loadConfig(config) : null;

  // Only the publication workflow tags a release (D-260).
  if (argv.includes("--resume")) refuse("release.mjs makes no tag here: the publication workflow ont-release tags a pending release, by release.mjs --publish on main, once the owner allowed it (D-260)");

  if (argv.includes("--dispatch")) {
    // ont: action.start-publication
    const repo = value("--repo");
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) refuse("give the repository with --repo <owner>/<repo>");
    if (!cfg?.mergeGate?.rules) refuse("the configuration names no mergeGate.rules");
    const { rules } = rulesInForce(cfg, top);
    if (!rules.tagRuleset) refuse("main's rule file holds no tag ruleset: the publication is not started");
    const r = compareRules({ rules, repo, fields: "all", bypass: true });
    if (r.drift.length || r.unread.length) {
      console.log(rulesLines(r, { repo, fields: "all" }).join("\n"));
      refuse("the rules on GitHub are not the rule file's, or their bypass actors were not read: the publication workflow is not started");
    }
    const workflow = relative(join(top, ".github/workflows"), join(top, rules.release?.workflow ?? ".github/workflows/ont-release.yml"));
    const cmd = process.env.ONT_GH_CMD || "gh";
    const d = spawnSync(`${cmd} api -X POST 'repos/${repo}/actions/workflows/${workflow.replace(/'/g, "")}/dispatches' -f ref=main`, { shell: true, encoding: "utf8" });
    if (d.status !== 0) refuse(`the publication workflow was not started: ${(d.stderr || d.stdout || "").trim().split("\n")[0]}`);
    console.log(`DISPATCHED ${workflow} on main of ${repo}, after the tag ruleset and its bypass actors were read as the rule file has them`);
    return;
  }

  if (argv.includes("--publish")) {
    // ont: action.publish-release
    if (!cfg) refuse("no ont.config.json at the top of the repository");
    const main = cfg.mergeGate?.rules ? mainRef(cfg, top) : ["origin/main", "main"].find((ref) => git(top, "rev-parse", "--verify", "-q", `${ref}^{commit}`).ok);
    const head = git(top, "rev-parse", "HEAD").out;
    if (!main || git(top, "rev-parse", `${main}^{commit}`).out !== head) refuse(`HEAD ${head.slice(0, 7)} is not the tip of main${main ? `, ${main}` : ""}: the publication runs on main alone; no tag`);
    // The two jobs of the workflow: the checks with no key, then the tag with it, on the commit they checked.
    const checksOnly = argv.includes("--checks-only");
    const tagOnly = argv.includes("--tag-only");
    if (checksOnly && tagOnly) refuse("--checks-only and --tag-only are two jobs, not one");
    if (tagOnly) {
      const checked = value("--checked") && git(top, "rev-parse", "--verify", "-q", `${value("--checked")}^{commit}`).out;
      if (checked !== head) refuse(`--tag-only tags only after the checks: give the commit they ran on with --checked; ${value("--checked") ?? "none"} is not the commit the checks ran on, HEAD ${head.slice(0, 7)}; no tag`);
    }
    const rel = relative(top, cfg.protocolReleases?.file ?? path).split("\\").join("/");
    const { problems, pending } = protocolReleaseProblems(top, rel);
    if (problems.length) refuse(`the releases of the protocol do not hold: ${problems.join("; ")}; no tag`);
    if (!pending.length) return console.log("PUBLISHED nothing: no release of the protocol is pending");
    // The owner's permissions of releases in main's records, each with its seal (field.publish-permission.scope).
    const records = cfg.taskRecords && existsSync(cfg.taskRecords.dir) ? parseTaskRecords(cfg.taskRecords.dir, { latinOnly: cfg.records.latinOnly }) : { publications: [] };
    const held = new Set(entriesHeldByEvidence(top, "ont.config.json", rel, pending).map((e) => e.version));
    const recordsRel = cfg.taskRecords ? relative(top, cfg.taskRecords.dir).split("\\").join("/") : "reviews/tasks";
    // The checks of run due at main's tip, which a pending entry's tag waits for, though its verified commit
    // owed none: what main owes now holds every release not yet published (rule.release-needs-evidence, D-261).
    for (const e of [...pending].sort((a, b) => compareVersions(a.version, b.version))) {
      const scope = releaseScope(e.version);
      const permit = (records.publications ?? []).find((x) => x.scope === scope && (!x.file || sealState(readFileSync(join(cfg.taskRecords.dir, x.file), "utf8")).state === "valid"));
      if (!permit) refuse(`RELEASE_UNPERMITTED · v${e.version}: main's records hold no permission of the owner to publish ${scope}; a permission of a goal or of another version publishes no release; no tag`);
      const commit = releaseCommitOf(top, "HEAD", e, rel);
      if (!commit) refuse(`v${e.version}: no commit of main's history is its release commit, the child of the verified commit ${e.verified.slice(0, 7)} that adds only its entry; no tag`);
      // The tool's record of the run of its checks on its verified commit, in main's records (rule.release-run-proven).
      const unproven = runProofWrong(releaseRunsAt(top, "HEAD", recordsRel), { version: e.version, verified: e.verified });
      if (unproven) refuse(`RELEASE_RUN_UNPROVEN · v${e.version}: ${unproven}; no tag`);
      if (held.has(e.version)) {
        // What holds it: its evidence at the verified commit, and the checks of run due at main's tip (D-261).
        const ev = releaseHold({ top, commit: e.verified, configs: protocolEvidenceConfigs(cfg, top), tip: head });
        if (heldBy(ev)) refuse(`${evidenceRefusal(ev, `v${e.version} at its verified commit ${e.verified.slice(0, 7)}`)}\nno tag`);
        if (ev.dueNow.length) refuse(`${evidenceRefusal({ missing: [], due: ev.dueNow }, `v${e.version} at main's tip ${head.slice(0, 7)}, after its verified commit`)}\nno tag`);
      }
      // npm test and the check again on the verified commit, by the function the guard runs them with, with no
      // credential; the job of the tag runs none, after the job of the checks ran them on this commit.
      if (!tagOnly) {
        const run = protocolChecks({ top, commit: e.verified });
        if (run.error) refuse(`v${e.version} cannot be rerun on ${e.verified.slice(0, 7)}: ${run.error}; no tag`);
        const failed = run.results.filter((r) => r.result !== "pass");
        if (failed.length) refuse(`v${e.version}: on the verified commit ${e.verified.slice(0, 7)} ${failed.map((f) => f.command).join(" and ")} failed; no tag\n${tail(failed[0].output)}`);
      }
      if (checksOnly) {
        console.log(`CHECKED v${e.version} on ${head.slice(0, 7)}: its entry, its release commit ${commit.slice(0, 7)}, the owner's permission ${permit.file ?? scope}, its evidence and its checks on ${e.verified.slice(0, 7)} hold; no tag here`);
        continue;
      }
      const changes = changesBetween(top, previousVerified(top, entries, e.version), e.verified);
      const message = `v${e.version}\n\nChanges, entries of the decision log since the release before:\n${changes.map((c) => `- ${c.id} · ${c.title}`).join("\n") || "- none"}\n`;
      const made = git(top, "tag", "-a", `v${e.version}`, commit, "-m", message);
      if (!made.ok) refuse(`the tag v${e.version} was not made: ${made.err}`);
      const remote = value("--remote");
      if (remote) {
        const pushed = git(top, "push", remote, `refs/tags/v${e.version}`);
        if (!pushed.ok) refuse(`the tag v${e.version} was made and not pushed to ${remote}: ${pushed.err}`);
      }
      console.log(`PUBLISHED v${e.version}: tagged the release commit ${commit.slice(0, 7)}, after its evidence and its checks held again on ${e.verified.slice(0, 7)}, by the owner's permission ${permit.file ?? scope}${remote ? `; pushed to ${remote}` : ""}`);
    }
    return;
  }

  const version = argv[0]?.replace(/^v/, "");
  if (!version || !SEMVER.test(version)) refuse("give the version, three numbers of Semantic Versioning: release.mjs 0.2.0");
  if (git(top, "status", "--porcelain").out) refuse("the work tree is not clean; commit or remove the changes first");
  const known = [START_VERSION, ...releaseTags(top).map((t) => t.version).filter(Boolean), ...entries.map((e) => e.version)];
  const highest = known.sort(compareVersions).at(-1);
  if (compareVersions(version, highest) <= 0) refuse(`version ${version} is not greater than ${highest}`);
  const branch = `release/v${version}`;
  if (git(top, "rev-parse", "--verify", "-q", `refs/heads/${branch}`).ok) refuse(`the branch ${branch} exists already`);
  const verified = git(top, "rev-parse", "HEAD").out;
  const results = [];
  for (const c of checks(top, HERE)) {
    const r = c();
    if (r.status !== 0) refuse(`${c.label} failed on ${verified.slice(0, 7)}; nothing written\n${tail(`${r.stdout}${r.stderr}`)}`);
    results.push({ command: c.label, result: "pass" });
  }
  if (!cfg) refuse(`no ${relative(process.cwd(), config)}`);
  // The record of the run that passed, sealed (ent.release-run, D-261), written before anything else of the
  // release is decided: to the directory of records of the process, of the work tree or of the branch.
  const recordsDir = cfg.taskRecords?.dir ?? join(top, "reviews/tasks");
  const recordsRel = relative(top, recordsDir).split("\\").join("/");
  const earlier = [...releaseRunsIn(recordsDir), ...releaseRunsAt(top, "HEAD", recordsRel)].map((x) => x.time).filter(Boolean);
  const time = timeAfter(...earlier);
  const runName = `${time.replace(/[-:]/g, "")}-release-run.md`;
  const runText = sealed(releaseRunText({ version, commit: verified, results, time }));
  if (results.map((x) => x.command).join("|") !== RUN_COMMANDS.join("|")) refuse(`the run gave ${results.map((x) => x.command).join(", ")}, not ${RUN_COMMANDS.join(", ")}; nothing written`);
  // The evidence of the release at the verified commit, where the configuration names it (D-261); a refusal for
  // it keeps the record of the run, so that the run it proves is not run again for nothing.
  if (keyStart(top, "HEAD", "ont.config.json", (raw) => (raw.protocolReleases?.evidence ?? []).length > 0)) {
    const ev = releaseHold({ top, commit: verified, configs: protocolEvidenceConfigs(cfg, top), tip: "HEAD" });
    if (heldBy(ev)) {
      mkdirSync(recordsDir, { recursive: true });
      writeFileSync(join(recordsDir, runName), runText, { flag: "wx" });
      refuse(`${evidenceRefusal(ev, `v${version} at ${verified.slice(0, 7)}`)}\nno entry and no branch written; the record of the run of its checks is kept, ${relative(process.cwd(), join(recordsDir, runName))}`);
    }
  }
  const before = existsSync(path) ? readFileSync(path, "utf8") : null;
  const date = today();
  // The entry appended by the function the test of a release commit compares with (D-140), written as a blob
  // and a tree by Git's plumbing, which runs no hook and leaves the work tree as it was (D-260).
  const blob = spawnSync("git", ["-C", top, "hash-object", "-w", "--stdin"], { input: appendEntry(before, { version, date, verified }), encoding: "utf8", env: gitEnv() });
  const tree = blob.status === 0 && treeWith(top, verified, RELEASES_FILE, blob.stdout.trim());
  const made = tree && git(top, "commit-tree", tree, "-p", verified, "-m", `Release v${version}`);
  if (!made?.ok || !/^[0-9a-f]{40}$/.test(made.out)) refuse(`the release commit was not made: ${made?.err ?? blob.stderr ?? "no tree"}`);
  const commit = made.out;
  const wrong = releaseCommitProblems(top, commit, { version, date, verified });
  if (wrong.length) refuse(`the commit made is not the release commit: ${wrong.join("; ")}; no branch`);
  // After the release commit, a commit of the record of the run alone, by the same plumbing (D-261).
  const runBlob = spawnSync("git", ["-C", top, "hash-object", "-w", "--stdin"], { input: runText, encoding: "utf8", env: gitEnv() });
  const runTree = runBlob.status === 0 && treeAdding(top, commit, `${recordsRel}/${runName}`, runBlob.stdout.trim());
  const withRun = runTree && git(top, "commit-tree", runTree, "-p", commit, "-m", `The record of the run of the checks of v${version} on ${verified.slice(0, 12)}`);
  if (!withRun?.ok || !/^[0-9a-f]{40}$/.test(withRun.out)) refuse(`the commit of the record of the run was not made: ${withRun?.err ?? runBlob.stderr ?? "no tree"}; no branch`);
  // The branch of its pull request, made only where none of that name is (D-260); no branch of the clone moves.
  const put = git(top, "update-ref", "-m", `release v${version}`, `refs/heads/${branch}`, withRun.out, "");
  if (!put.ok) refuse(`the branch ${branch} was not made: ${put.err}`);
  console.log(`PREPARED v${version}: the release commit ${commit.slice(0, 7)}, a child of the verified ${verified.slice(0, 7)}, and after it the record of the run of ${RUN_COMMANDS.join(", ")} there, ${recordsRel}/${runName}, on the branch ${branch}. Push it and open its pull request; it merges with the owner's permission ${releaseScope(version)}, and the publication workflow tags it (D-260, D-261)`);
}

function product() {
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (!cfg.releases) refuse("the configuration names no releases: the directory of records and the pin");
  const top = git(cfg.base, "rev-parse", "--show-toplevel").out;
  const cfgRel = relative(top, cfg.file).split("\\").join("/");
  const { releases, unread } = parseProductRecords(cfg.releases.dir);
  // The checks run with the tool of the commit, where its configuration says it is (D-142); a commit
  // that lacks the tool, the pin or a suite's directory cannot be run, and says what it lacks.
  // traces: a release the rule of evidence holds runs the check with --run where its configuration has an
  // oracle or systemTests (inv.traces-pass, D-261).
  const run = (commit, cannot, traces = false) => {
    const res = runReleaseChecks({ top, commit, cfgRel, traces });
    if (res.missing) refuse(`${cannot}: ${res.missing.join("; ")}`);
    if (res.error) refuse(res.error);
    return res;
  };
  // What a run ran with: the tool of the commit, at its path there, and its version.
  const ranWith = (res, commit) => `with the tool ${res.setup.tool} of commit ${commit.slice(0, 7)}, version ${res.setup.toolVersion.slice(0, 12)}`;

  if (argv.includes("--verify")) {
    const version = value("--verify");
    const of = releases.filter((x) => x.version === version);
    const unreadOf = unread.filter((x) => x.version === version);
    if (!of.length && !unreadOf.length) refuse(`no record of release ${version}`);
    // The integrity of the whole version first, by the check's function over every record of it, and the
    // records of it that cannot be read: a run cannot vouch for a version whose records do not hold, or
    // that has two (D-261, D-127).
    const broken = [...unreadOf.map((x) => `${x.file}: ${x.why}`), ...productReleaseProblems({ top, cfgRel, releases: of, deployments: [] })];
    if (broken.length) refuse(`release ${version} is not intact, so it is not run:\n${broken.map((b) => `  ${b}`).join("\n")}`);
    const r = of[0];
    // A record the rule holds is verified by its evidence at its commit, in the integrity above, and runs its
    // traces (D-261); one written before the rule is verified by the earlier rules. It needs the seal of the
    // action, the proof that its checks ran, before anything runs: an intact record by hand proves none
    // (rule.release-run-proven, rule.intact-is-not-run).
    const heldNow = recordsHeldByEvidence(top, cfgRel)(r);
    if (heldNow && !r.sealed) refuse(`RELEASE_RUN_UNPROVEN · release ${version}: ${r.file} has no valid seal of release.mjs --product, which puts it on the record after the checks ran; intact, it proves the version of the tool, never a run, so it is not run`);
    const res = run(r.commit, `release ${version} cannot be rerun on ${r.commit.slice(0, 7)}`, heldNow);
    const got = res.results.map((x) => `${x.command} · ${x.result}${x.result === "skipped" ? ` · ${x.detail}` : ""}`);
    const want = r.checks.map((c) => `${c.check} · ${c.result}${c.result === "skipped" ? ` · ${c.detail}` : ""}`);
    // Each check gives the result its record says, a skipped one with the same counts; a check the record
    // says was skipped may pass now, where the run had what it lacked, such as a judge (D-125).
    const same = runMatchesRecord(r.checks, res.results);
    const failed = res.results.filter((x) => !RELEASABLE.has(x.result));
    if (failed.length || !same)
      refuse(`release ${version} is not verified on ${r.commit.slice(0, 7)}: the run gave ${got.join(", ")}; the record says ${want.join(", ")}${failed.length ? `\n${tail(failed[0].output)}` : ""}`);
    console.log(`VERIFIED ${version}: ${res.results.map((x) => `${x.command} · ${x.result}${x.detail ? ` (${x.detail})` : ""}`).join(", ")} on ${r.commit.slice(0, 7)}; ${ranWith(res, r.commit)}`);
    return;
  }

  const version = value("--product")?.replace(/^v/, "");
  if (!version || !SEMVER.test(version)) refuse("give the version, three numbers of Semantic Versioning: --product 1.0.0");
  if (releases.some((r) => r.version === version)) refuse(`release ${version} has a record already`);
  const other = unread.find((x) => x.version === version);
  if (other) refuse(`release ${version} has a record already that cannot be read, ${other.file}: ${other.why}`);
  const commit = git(cfg.base, "rev-parse", "--verify", `${value("--commit") ?? "HEAD"}^{commit}`).out;
  if (!commit) refuse(`no commit ${value("--commit") ?? "HEAD"}`);
  // The rules of the check, before anything runs: a commit of the history, the pin of its configuration
  // (D-125).
  if (!inHistory(top, commit)) refuse(`commit ${commit.slice(0, 7)} is not in the project's history, the history of HEAD; no record written`);
  const pin = pinAt(top, cfgRel, commit);
  if (pin.error) refuse(`${pin.error}; no record written`);
  // The rule of evidence holds every record written since the configuration sets releases.evidence (D-261).
  const held = Boolean(keyStart(top, "HEAD", cfgRel, (raw) => raw.releases?.evidence === true));
  const res = run(commit, `release ${version} cannot be run on ${commit.slice(0, 7)}; no record written`, held);
  // A release is written with checks that passed or were skipped, never with one that failed or ran no
  // test (D-261); the record says which were skipped.
  const failed = res.results.filter((x) => !RELEASABLE.has(x.result));
  if (failed.length) refuse(`${failed.map((f) => `${f.command} ${f.result === "fail" ? "failed" : "ran no test"}`).join(" and ")} on ${commit.slice(0, 7)}; no record written\n${tail(failed[0].output)}`);
  // The version of the tool by the function the check compares it with (D-141).
  const toolVersion = res.setup.toolVersion;
  // The evidence at the commit: the records of judged runs of each judged suite that was skipped, and no check
  // of run due (rule.release-needs-evidence, D-261).
  // What holds it: its evidence at the commit, and the checks of run due at HEAD, when the release is of an earlier
  // commit (D-261); the record names the evidence at its commit.
  const ev = held ? releaseHold({ top, commit, configs: [cfgRel], judged: (s) => res.results.find((x) => x.command === `suite ${s.name || "tests"}`)?.result === "skipped", tip: "HEAD" }) : null;
  if (ev && heldBy(ev)) refuse(`${evidenceRefusal(ev, `release ${version} at ${commit.slice(0, 7)}`)}\nno record written`);
  if (ev?.dueNow.length) refuse(`${evidenceRefusal({ missing: [], due: ev.dueNow }, `release ${version} of ${commit.slice(0, 7)}, at HEAD after it`)}\nno record written`);
  // The record is validated as the check validates it, by the same function, before it is written
  // (D-125): the action never writes a record the check refuses.
  const record = { version, commit, pin: pin.hash, tool: toolVersion, date: today(), results: res.results, evidence: ev ? evidenceLines(ev) : null };
  const checks = res.results.map((x) => ({ check: x.command, result: x.result, detail: x.detail }));
  const wrong = releaseRecordProblems({ top, cfgRel, r: { ...record, file: releaseFileName(version), checks }, held, evidence: ev });
  if (wrong.length) refuse(`the record would not hold: ${wrong.join("; ")}; no record written`);
  mkdirSync(cfg.releases.dir, { recursive: true });
  // A record is never written over a file: opened exclusively, so a file of that name, whatever it holds,
  // is left as it was (D-127).
  const file = join(cfg.releases.dir, releaseFileName(version));
  try {
    // Sealed: the tool's proof that these checks ran on the commit (field.product-release.seal, D-261).
    writeFileSync(file, sealed(releaseRecordText(record)), { flag: "wx" });
  } catch (e) {
    refuse(e.code === "EEXIST" ? `${relative(process.cwd(), resolve(file))} exists already; nothing written over it` : `the record was not written: ${e.message}`);
  }
  const skipped = res.results.filter((x) => x.result === "skipped");
  console.log(`RELEASED ${version}: ${res.results.map((x) => `${x.command} · ${x.result}`).join(", ")} on ${commit.slice(0, 7)}, ${ranWith(res, commit)}${skipped.length ? `; skipped, as the record says: ${skipped.map((x) => `${x.command} (${x.detail})`).join(", ")}` : ""}; recorded in ${relative(process.cwd(), resolve(file))}`);
}
