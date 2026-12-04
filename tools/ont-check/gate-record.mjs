#!/usr/bin/env node
// The writer of the records of a gate (D-170): a gate change, and a gate proof.
//   node tools/ont-check/gate-record.mjs change <task> --statement FILE --clause N --paths <path,path> --base REF [--config ont.config.json]
//   node tools/ont-check/gate-record.mjs change <task> --refresh --statement FILE --base REF [--config ont.config.json]
//   node tools/ont-check/gate-record.mjs proof <task> --gate <gate> --check <required check> --pr N --kind refusal|pass --repo <owner>/<repo> [--response FILE] [--base <commit>] [--config ont.config.json]
//   node tools/ont-check/gate-record.mjs proof <task> --gate <gate> --push <tag> --output FILE --kind refusal --repo <owner>/<repo> [--config ont.config.json]
//   node tools/ont-check/gate-record.mjs proof <task> --gate <gate> [--within <gate within it>] --step <command> --kind refusal [--config ont.config.json]
// --within names the gate within the task whose codes mergeGate.codes gives as an object of gates in their order
// (field.gate-proof.within, D-260): a refusal counts only when the output holds that gate's own diagnostic, its
// code and what it names, and codes of the task's gates after it alone; --step runs a command of a step outside a
// pull request, an attack, in a temporary worktree of HEAD, main or main and commits of records alone, never in the
// checkout, and records its refusal as Probe: step <command>; --within is needed only where the task's codes are
// given by gate, and else the refusal counts on a code of the task's and none of another's (D-280). --step done
// --kind pass records the pass of the gate of done.mjs: the first record of done of another task on main after the
// commit of main's first-parent history that brought the task in (D-280).
//   node tools/ont-check/gate-record.mjs proof <task> --gate <gate> --step next --kind refusal|pass [--config ont.config.json]
//   node tools/ont-check/gate-record.mjs proof <task> --gate <gate> --step done --kind pass [--config ont.config.json]
// change writes a record of a gate change for those gate paths of the final diff of the branch, from the
// merge base of --base and HEAD to HEAD, with HEAD as the commit of the change, named
// <time>-<task>-gate-change-<item>.md; it refuses with no approval in force for the version of the
// statement, an item N that the section What to do of that version does not have, or a path that is not a
// gate path the diff changes. Different items are different records; together they cover the gate paths of
// the diff, and the writer names those no record of the branch covers yet. After any commit outside
// reviews/, --refresh writes the records again on the new HEAD with the same items, one record for each, and
// leaves the old ones, which a record never overwrites; the guard reads the latest of each item.
// proof writes a record of a gate proof of a pull request, its fields from the pull request and its runs by
// gh api (the command ONT_GH_CMD names, gh by default): a refusal counts only when the check given is red
// on the head, its output holds a code of this gate's (mergeGate.codes) and no code of another gate, every
// other required check is green on that head or red with at least one code, each a code of a gate whose
// refusal a gate proof on main proves (the owner's answer 1091 a, D-202), and GitHub's answer, --response,
// refuses the merge; a code counts only on a line of diagnostics of a log, never in a test's name (D-202); a pass,
// when the pull request was merged and the check was green. The base is the one the checks ran on, never
// the base read back after the merge (field.gate-proof.base, D-180): of a pass, the first parent of the
// merge commit, refused when the merge's second parent is not the head or that parent is not an ancestor
// of the head; of a refusal, the commit --base gives, read before main moves on, or else the base of the
// open pull request. The run is the workflow run of the check's own check suite. It is allowed whenever
// the task has a record of done whose commit is on main, never by the task's next action.
// proof --step next (no --within) writes a record of a gate proof of a step of the tool that refuses outside a pull request, --next
// (D-270): the writer runs the step itself on HEAD, which holds the task's record of done, with nothing uncommitted,
// and records a refusal only when the step exits 1 with a code of this gate's and none of another's on a line of
// diagnostics, and a pass only when it exits 0 with no code of this gate; Probe: step next, Head: the commit.
// ont: action.record-gate-change, action.record-gate-proof, ent.gate-change, ent.gate-proof, inv.gate-change-approved, rule.records-by-tool
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gitEnv, loadConfig } from "./lib.mjs";
import { GUARD_CODES, RECORDS_DIR, ghApi, isGatePath, isRecordPath, recordDirs } from "./merge-gate.mjs";
import { TASK_NAME } from "./review-rounds.mjs";
import { timeAfter, writeSealed } from "./seal.mjs";
import { approvedHash, parseTaskRecords, readStatement, readTaskInputs } from "./tasks.mjs";

const compact = (t) => t.replace(/[-:]/g, "");

// The numbers of the items of What to do of a statement, under any heading the configuration gives.
export function todoItems(text, headings = ["What to do"]) {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => headings.some((h) => l.trim() === `## ${h}`));
  if (at < 0) return null;
  const items = [];
  for (let i = at + 1; i < lines.length && !/^## /.test(lines[i]); i++) {
    const m = lines[i].match(/^(\d+)\.\s/);
    if (m) items.push(m[1]);
  }
  return items;
}

function changeMode({ cfg, argv, value, refuse, git, top }) {
  const task = argv[1];
  const refresh = argv.includes("--refresh");
  const file = value("--statement");
  if (!file || !existsSync(file)) return refuse("give the statement with --statement FILE");
  const statement = readStatement(file);
  const { rounds, records } = readTaskInputs(cfg);
  const approved = approvedHash(rounds, task, null, records.approvals);
  if (approved !== statement.hash) return refuse(`version ${statement.hash.slice(0, 12)} of the statement of ${task} has no approval in force${approved ? `: version ${approved.slice(0, 12)} has` : ""}`);
  const baseRef = value("--base");
  if (!baseRef) return refuse("give the base of the pull request with --base REF, such as main");
  const head = git("rev-parse", "--verify", "HEAD").stdout.trim();
  const mb = git("merge-base", baseRef, head).stdout.trim();
  if (!mb) return refuse(`the base ${baseRef} and HEAD have no common commit`);
  const changed = git("diff", "--no-renames", "--name-only", "-z", mb, head).stdout.split("\0").filter(Boolean);
  const gated = changed.filter((p) => isGatePath(p, cfg.mergeGate?.paths ?? []));
  const own = git("diff", "--no-renames", "--name-only", "-z", `${head}^`, head);
  if (own.status === 0 && !own.stdout.split("\0").filter(Boolean).some((p) => !p.startsWith(RECORDS_DIR)))
    return refuse(`HEAD ${head.slice(0, 12)} changes nothing outside ${RECORDS_DIR}: a record of a gate change names the last commit of the branch outside it; write the records before the commit of records`);
  const items = todoItems(statement.text, cfg.statements.todoHeadings) ?? [];
  const recordsRel = relative(top, cfg.taskRecords.dir).split("\\").join("/");
  // The records of this task the branch adds, committed or not yet, the latest of each item: those the
  // merge base does not hold.
  const ofBranch = records.gateChanges.filter((g) => g.task === task && git("cat-file", "-e", `${mb}:${recordsRel}/${g.file}`).status !== 0);
  const latest = new Map();
  for (const g of [...ofBranch].sort((a, b) => a.time.localeCompare(b.time) || a.file.localeCompare(b.file))) latest.set(g.item, g);
  let plan;
  if (refresh) {
    if (!latest.size) return refuse(`the branch adds no record of a gate change of ${task} to write again: give --clause N --paths`);
    plan = [...latest.values()].map((g) => ({ item: g.item, paths: g.paths.filter((p) => gated.includes(p)) })).filter((x) => x.paths.length);
  } else {
    const clause = value("--clause");
    if (!items.includes(clause)) return refuse(`the section What to do of version ${statement.hash.slice(0, 12)} has no item ${clause ?? "(none)"}${items.length ? `: its items are ${items.join(", ")}` : ""}`);
    const paths = (value("--paths") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
    if (!paths.length) return refuse("give the gate paths of the item with --paths <path,path>");
    const not = paths.filter((p) => !gated.includes(p));
    if (not.length) return refuse(`${not.join(", ")} ${not.length > 1 ? "are not gate paths" : "is not a gate path"} the diff of the branch from ${baseRef} changes`);
    plan = [{ item: clause, paths }];
  }
  // After the records of the branch of this task, so that the guard's latest of an item is the new one.
  const time = timeAfter(...ofBranch.map((g) => g.time));
  const written = plan.map((x) =>
    writeSealed(
      cfg.taskRecords.dir,
      (i) => `${compact(time)}-${task}-gate-change-${x.item}${i > 1 ? `-${i}` : ""}.md`,
      ["Record: gate-change", `Task: ${task}`, `Statement-hash: ${statement.hash}`, `Item: ${x.item}`, "Paths:", ...x.paths.map((p) => `- ${p}`), `Commit: ${head}`, `Time: ${time}`, ""].join("\n"),
    ),
  );
  for (const w of written) console.log(`RECORDED ${relative(process.cwd(), join(cfg.taskRecords.dir, w))}`);
  const covered = new Set([...[...latest.values()].filter((g) => !plan.some((x) => x.item === g.item)).flatMap((g) => g.paths), ...plan.flatMap((x) => x.paths)]);
  const open = gated.filter((p) => !covered.has(p));
  if (open.length) console.log(`UNCOVERED gate paths of the diff no record of ${task} names yet: ${open.join(", ")}; each needs the item of What to do that allows it`);
  console.log("Commit the records alone, right after this commit: the guard binds them to it.");
  return 0;
}

// The codes of gates a log of a job gives on its lines of diagnostics alone (D-202): a line "CODE <code>" of
// the guard, or "ERROR · <code> · …" of ont-check, at the start of the line after the time GitHub puts before
// it; a code in a test's name, in a passing test the log lists, or in the output of a failed test, indented
// under it, is no diagnostic.
export function diagnosticCodes(log, codes) {
  const found = new Set();
  for (const raw of String(log ?? "").split("\n")) {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, "").replace(/^\uFEFF?\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z ?/, "").replace(/\r$/, "");
    const m = line.match(/^CODE ([A-Z][A-Z0-9_]*)\s*$/) ?? line.match(/^ERROR · ([A-Z][A-Z0-9_]*) · /);
    if (m && codes.includes(m[1])) found.add(m[1]);
  }
  return codes.filter((c) => found.has(c));
}

// Each line of diagnostics of a log with a code of codes and what it says (D-260): "CODE <code>" of the guard,
// which says nothing more, "  <code>: <why>" of its lines of the state of the task, and "ERROR · <code> · <why>"
// of ont-check and the tool's writers; a summary line "CODE" counts only for a code no other line gives.
export function diagnostics(log, codes) {
  const lines = [];
  for (const raw of String(log ?? "").split("\n")) {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, "").replace(/^\uFEFF?\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z ?/, "").replace(/\r$/, "");
    const m = line.match(/^CODE ([A-Z][A-Z0-9_]*)\s*$/);
    const d = m ? { code: m[1], text: "", summary: true } : ((x) => x && { code: x[1], text: x[2] })(line.match(/^ERROR · ([A-Z][A-Z0-9_]*) · (.*)$/) ?? line.match(/^ {2}([A-Z][A-Z0-9_]*): (.*)$/));
    if (d && codes.includes(d.code)) lines.push(d);
  }
  const told = new Set(lines.filter((d) => !d.summary).map((d) => d.code));
  return lines.filter((d) => !d.summary || !told.has(d.code));
}
// Why an output holds no refusal of the gate within its task alone, or null (field.gate-proof.within, D-260): its
// own diagnostic, a code of the gate on a line naming what the gate names, and besides it only diagnostics of
// the gates after it in the task's order; a code of an earlier gate, of another task or of another rule is not.
export function withinWrong({ log, gates, within, allCodes, what }) {
  const i = gates.findIndex((g) => g.gate === within);
  if (i < 0) return `${within} is no gate of the task under mergeGate.codes: ${gates.map((g) => g.gate).filter(Boolean).join(", ") || "its codes give no gates"}`;
  const g = gates[i];
  const of = (x, d) => x.codes.includes(d.code) && (!x.names || d.text.includes(x.names));
  const ds = diagnostics(log, [...new Set([...allCodes, ...gates.flatMap((x) => x.codes)])]);
  if (!ds.some((d) => of(g, d))) return `the output of ${what} holds no diagnostic of the gate ${within}: ${g.codes.join(", ")}${g.names ? ` naming ${g.names}` : ""}`;
  const foreign = ds.filter((d) => !of(g, d) && !gates.slice(i + 1).some((x) => of(x, d)));
  if (foreign.length) return `the output of ${what} holds ${[...new Set(foreign.map((d) => d.code))].join(", ")}, of an earlier gate of the task or of another rule: the refusal is not of this gate alone`;
  return null;
}

// Why a probe proves nothing of the gate, or null (D-170): the codes in the output of the check, the state
// of the required checks on the head and GitHub's answer. Given within and the task's gates, the codes are those
// of that gate within the task, by withinWrong (D-260).
export function proofWrong({ kind, check, run, log, others, response, gateCodes, allCodes, merged, otherLogs = {}, provenCodes = new Set(), gates = null, within = null }) {
  if (!run) return `the check ${check} did not run on the head`;
  if (kind === "refusal") {
    if (run.conclusion !== "failure") return `the check ${check} ended ${run.conclusion ?? "with no conclusion"} on the head, not failure: a check that passed proves no refusal`;
    if (within) {
      const w = withinWrong({ log, gates: gates ?? [], within, allCodes, what: check });
      if (w) return w;
      gateCodes = (gates ?? []).find((g) => g.gate === within)?.codes ?? [];
    } else {
      const found = diagnosticCodes(log, allCodes);
      if (!found.some((c) => gateCodes.includes(c))) return `the output of ${check} holds no code of this gate (${gateCodes.join(", ") || "none is set under mergeGate.codes"})`;
      const foreign = found.filter((c) => !gateCodes.includes(c));
      if (foreign.length) return `the output of ${check} holds ${foreign.join(", ")}, a code of another rule: the refusal is not of this gate alone`;
    }
    // Another required check may be red only by gates already proved (answer 1091 a, D-202), or, for a proof that
    // names its gate within the task, by that gate's own codes, the same refusal seen by another check (D-260): with
    // at least one code in its output, each a code of that gate or of a gate that a gate proof of a refusal on main
    // proves. A proof without --within names the whole task, whose codes are no one gate's, so it keeps the rule of
    // gates proved alone.
    for (const o of others.filter((x) => x.conclusion !== "success")) {
      const codes = diagnosticCodes(otherLogs[o.name], allCodes);
      if (!codes.length) return `the other required checks are not all green on the head: ${o.name} ${o.conclusion ?? "missing"}, with no code of a gate in its output`;
      const unproven = codes.filter((c) => !provenCodes.has(c) && !(within && gateCodes.includes(c)));
      if (unproven.length) return `the other required checks are not all green on the head: ${o.name} ${o.conclusion ?? "missing"} holds ${unproven.join(", ")}, a code of a gate whose refusal no gate proof on main proves`;
    }
    if (!response?.message || response.merged === true) return "GitHub's answer does not refuse the merge";
    return null;
  }
  if (run.conclusion !== "success") return `the check ${check} ended ${run.conclusion ?? "with no conclusion"}, not success: a pass is a merge through a green gate`;
  if (!merged) return "the pull request was not merged";
  return null;
}

// The records of the process in main's own tree (D-202): read from Git's objects into a directory of their
// own and parsed as the checkout's are, so that a record merged on main counts though the checkout lacks it,
// and one only in the checkout does not.
export function recordsOfMain(git, main, rel, cfg) {
  const listed = git("ls-tree", "-r", "-z", "--name-only", main, "--", `${rel}/`).stdout.split("\0").filter((x) => x.endsWith(".md"));
  const into = mkdtempSync(join(tmpdir(), "ont-main-records-"));
  try {
    for (const path of listed) {
      const text = git("show", `${main}:${path}`).stdout;
      writeFileSync(join(into, path.split("/").at(-1)), text);
    }
    return parseTaskRecords(into, { latinOnly: cfg.records.latinOnly });
  } finally {
    rmSync(into, { recursive: true, force: true });
  }
}

// A refused push of a tag (field.gate-proof.probe, D-260): counted only when the output of git push names the
// rule of the repository for refs/tags/<tag> and the tag ruleset of the rule file by its name, GitHub has no such
// tag after the push, and the tag ruleset read through gh api is active with its bypass actors read and equal to
// the rule file's; then the record of a refusal, Probe: push refs/tags/<tag>.
// ont: action.record-gate-proof, field.gate-proof.probe, field.gate-proof.codes
export function pushProofWrong({ tag, output, rules, ruleset, onServer }) {
  const want = rules?.tagRuleset;
  if (!want) return "the rule file holds no tag ruleset";
  const text = String(output ?? "");
  if (!text.includes(`refs/tags/${tag}`) || !/rule/i.test(text) || !/(declined|rejected|violat)/i.test(text)) return `the output of the push does not name a rule of the repository refusing refs/tags/${tag}`;
  if (!text.includes(want.name)) return `the output of the push does not name the tag ruleset ${want.name}`;
  if (onServer) return `GitHub has the tag ${tag} after the push: it passed, which is a finding of the gate; delete it at once`;
  if (!ruleset) return `the tag ruleset ${want.name} was not read on GitHub`;
  if (ruleset.enforcement !== "active") return `the tag ruleset ${want.name} is ${ruleset.enforcement ?? "of no enforcement"} on GitHub, not active`;
  if (!Array.isArray(ruleset.bypass_actors)) return `the bypass actors of the tag ruleset ${want.name} were not read: the proof waits until they are`;
  const actor = (x) => JSON.stringify({ actor_id: x?.actor_id ?? null, actor_type: x?.actor_type, bypass_mode: x?.bypass_mode });
  if (ruleset.bypass_actors.map(actor).sort().join("|") !== (want.bypass_actors ?? []).map(actor).sort().join("|")) return `the bypass actors of the tag ruleset ${want.name} on GitHub are not the rule file's`;
  return null;
}

function pushMode({ cfg, value, refuse, gate, repo, records, rules }) {
  const tag = value("--push").replace(/^refs\/tags\//, "");
  const file = value("--output");
  if (!file || !existsSync(file)) return refuse("give the output of the push with --output FILE");
  const output = readFileSync(file, "utf8");
  let onServer = false;
  try {
    ghApi(`repos/${repo}/git/ref/tags/${tag}`);
    onServer = true;
  } catch {}
  let ruleset = null;
  try {
    const found = (ghApi(`repos/${repo}/rulesets`) ?? []).find((x) => x?.name === rules?.tagRuleset?.name);
    if (found) ruleset = ghApi(`repos/${repo}/rulesets/${found.id}`);
  } catch (e) {
    return refuse(e.message);
  }
  const why = pushProofWrong({ tag, output, rules, ruleset, onServer });
  if (why) return refuse(why);
  const time = timeAfter(...records.gateProofs.filter((g) => g.gate === gate).map((g) => g.time));
  const answer = output.split("\n").filter((l) => l.includes(`refs/tags/${tag}`) || /rule/i.test(l)).map((l) => l.replace(/^remote:\s*/, "").trim()).filter(Boolean).join(" ").replace(/\s+/g, " ");
  const body = ["Record: gate-proof", `Gate: ${gate}`, "Kind: refusal", `Probe: push refs/tags/${tag}`, "Result: refused", `Refused-by: the tag ruleset ${rules.tagRuleset.name}`, `Answer: ${answer}`, `Time: ${time}`, ""].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${gate}-gate-proof${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

// A refusal of a step outside a pull request (field.gate-proof.probe, D-260, D-280): the writer runs the command of
// the attack itself, in a temporary worktree of HEAD, which is main or main and commits of records alone, never in the
// checkout, so that what the attack changes, and what the checkout holds uncommitted, touch neither; the worktree is
// removed after. It counts the refusal only when the command fails with the own diagnostic of the gate within the
// task where the task's codes are given by gate, or else with a code of the task's and none of another's.
function commandStep({ cfg, value, refuse, git, task, gate, within, records }) {
  const command = value("--step");
  const top = git("rev-parse", "--show-toplevel").stdout.trim();
  const main = ["origin/main", "main"].find((ref) => git("rev-parse", "--verify", "--quiet", ref).status === 0);
  if (!main) return refuse("no main in this clone");
  const [head, base] = [git("rev-parse", "HEAD").stdout.trim(), git("rev-parse", main).stdout.trim()];
  if (git("merge-base", "--is-ancestor", base, head).status !== 0) return refuse(`HEAD ${head.slice(0, 12)} is not main ${base.slice(0, 12)} or after it: a step is probed on a copy of main`);
  const dirs = recordDirs(cfg, top);
  const beyond = git("diff", "--no-renames", "--name-only", base, head).stdout.split("\n").filter(Boolean).filter((p) => !isRecordPath(p, dirs));
  if (beyond.length) return refuse(`HEAD ${head.slice(0, 12)} is not main or main and records alone: it changes ${beyond.join(", ")}`);
  const into = mkdtempSync(join(tmpdir(), "ont-step-"));
  const tree = join(into, "tree");
  let r;
  try {
    const add = git("worktree", "add", "--quiet", "--detach", tree, head);
    if (add.status !== 0) return refuse(`no temporary worktree of ${head.slice(0, 12)} could be made: ${add.stderr.trim()}`);
    r = spawnSync(command, { shell: true, cwd: tree, encoding: "utf8", env: { ...process.env, ...gitEnv() }, maxBuffer: 1 << 28 });
  } finally {
    git("worktree", "remove", "--force", tree);
    rmSync(into, { recursive: true, force: true });
    git("worktree", "prune");
  }
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  if (r.status === 0) return refuse(`the step ${command} passed: it proves no refusal`);
  const gates = cfg.mergeGate?.gates?.[task] ?? [];
  const allCodes = [...new Set([...GUARD_CODES, ...Object.values(cfg.mergeGate?.codes ?? {}).flat()])];
  let answer, codes;
  if (within !== undefined) {
    const why = withinWrong({ log: output, gates, within, allCodes, what: `the step ${command}` });
    if (why) return refuse(why);
    const g = gates.find((x) => x.gate === within);
    answer = diagnostics(output, g.codes).filter((d) => !d.summary && (!g.names || d.text.includes(g.names))).map((d) => `${d.code} · ${d.text}`);
    codes = [...new Set(answer.map((a) => a.split(" · ")[0]))];
  } else {
    const gateCodes = cfg.mergeGate?.codes?.[task] ?? [];
    const found = diagnosticCodes(output, [...new Set([...allCodes, ...gateCodes])]);
    if (!found.some((c) => gateCodes.includes(c))) return refuse(`the output of the step ${command} holds no code of this gate (${gateCodes.join(", ") || "none is set under mergeGate.codes"})`);
    const foreign = found.filter((c) => !gateCodes.includes(c));
    if (foreign.length) return refuse(`the output of the step ${command} holds ${foreign.join(", ")}, a code of another rule: the refusal is not of this gate alone`);
    answer = diagnostics(output, gateCodes).filter((d) => !d.summary).map((d) => `${d.code} · ${d.text}`);
    codes = found.filter((c) => gateCodes.includes(c));
  }
  const one = (x) => x.replace(/\s+/g, " ").trim();
  const time = timeAfter(...records.gateProofs.filter((x) => x.gate === gate).map((x) => x.time));
  const body = ["Record: gate-proof", `Gate: ${gate}`, ...(within !== undefined ? [`Within: ${within}`] : []), "Kind: refusal", `Probe: step ${one(command)}`, "Result: refused", `Refused-by: ${one(command)}`, `Head: ${head}`, `Base: ${base}`, `Check: ${one(command)} · failure`, `Answer: ${one(answer.join(" / "))}`, ...(codes.length ? [`Codes: ${codes.join(", ")}`] : []), `Time: ${time}`, ""].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${gate}-gate-proof${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

// The pass of the gate of the record of done (D-280): the ordinary pass of done.mjs after the merge of the task whose
// gate it is, the first record of done of another task on main, read from main's own tree, whose commit is on main and
// comes after the commit of main's first-parent history that brought the task in; Probe: step done, Head: its
// commit, Check: the task and the record.
function doneStep({ cfg, argv, value, refuse, git }) {
  const task = argv[1];
  const [gate, kind] = [value("--gate"), value("--kind")];
  if (!TASK_NAME.test(gate ?? "")) return refuse("give the gate with --gate <task whose gate is probed>");
  if (kind !== "pass") return refuse("the step done is a probe of a pass, the next record of done of another task; a refusal is the command of an attack, --step <command> --kind refusal");
  const main = ["origin/main", "main"].find((ref) => git("rev-parse", "--verify", "--quiet", ref).status === 0);
  if (!main) return refuse("no main in this clone");
  const ofMain = recordsOfMain(git, main, relative(git("rev-parse", "--show-toplevel").stdout.trim(), cfg.taskRecords.dir).split("\\").join("/"), cfg);
  const onMain = (c) => git("merge-base", "--is-ancestor", c, main).status === 0;
  const own = ofMain.done.filter((d) => d.task === task && onMain(d.commit));
  if (!own.length) return refuse(`the task ${task} is not merged: no record of done of it has its commit on main`);
  // The merge of the task: the oldest commit of main's first-parent history that holds a commit of done of it, the
  // merge commit of its pull request or, on a fast-forward, that commit itself. A done counts only when its commit
  // comes after it, never one made on a branch before the task reached main and merged with it or after it.
  const line = git("rev-list", "--first-parent", "--reverse", main).stdout.split("\n").filter(Boolean);
  const isAncestor = (a, b) => git("merge-base", "--is-ancestor", a, b).status === 0;
  const merge = line.find((c) => own.some((o) => isAncestor(o.commit, c)));
  if (!merge) return refuse(`the task ${task} is not merged: no commit of main's first-parent history holds its record of done`);
  const after = ofMain.done
    .filter((d) => d.task !== task && onMain(d.commit) && d.commit !== merge && isAncestor(merge, d.commit))
    .sort((a, b) => a.time.localeCompare(b.time));
  if (!after.length) return refuse(`no record of done of another task on main comes after the merge of ${task}: the pass is the next one`);
  const d = after[0];
  const { records } = readTaskInputs(cfg);
  const time = timeAfter(...records.gateProofs.filter((x) => x.gate === gate).map((x) => x.time));
  const body = ["Record: gate-proof", `Gate: ${gate}`, "Kind: pass", "Probe: step done", "Result: passed", `Head: ${d.commit}`, `Check: done.mjs ${d.task} ${d.file} · success`, `Time: ${time}`, ""].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${gate}-gate-proof${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

function proofMode({ cfg, argv, value, refuse, git }) {
  const task = argv[1];
  const [gate, check, pr, kind, repo] = [value("--gate"), value("--check"), value("--pr"), value("--kind"), value("--repo")];
  const within = value("--within");
  if (within !== undefined && !TASK_NAME.test(within)) return refuse("give the gate within the task with --within <gate>, lower-case letters, digits and hyphens");
  if (within !== undefined && !(cfg.mergeGate?.gates?.[gate] ?? []).some((g) => g.gate === within)) return refuse(`${within} is no gate of ${gate} under mergeGate.codes, whose gates are ${(cfg.mergeGate?.gates?.[gate] ?? []).map((g) => g.gate).filter(Boolean).join(", ") || "not given"}`);
  if (value("--step") !== undefined) {
    if (!TASK_NAME.test(gate ?? "")) return refuse("give the gate with --gate <task whose gate is probed>");
    if (kind !== "refusal") return refuse("a step is a probe of a refusal: give --kind refusal");
    if (within === undefined && (cfg.mergeGate?.gates?.[gate] ?? []).some((g) => g.gate)) return refuse("a step names the gate within its task, whose codes are given by gate: give --within <gate>");
    if (!value("--step")) return refuse("give the command of the step with --step <command>");
    const { records } = readTaskInputs(cfg);
    const main = ["origin/main", "main"].find((ref) => git("rev-parse", "--verify", "--quiet", ref).status === 0);
    const ofMain = main ? recordsOfMain(git, main, relative(git("rev-parse", "--show-toplevel").stdout.trim(), cfg.taskRecords.dir).split("\\").join("/"), cfg) : { done: [] };
    if (!ofMain.done.some((d) => d.task === task && git("merge-base", "--is-ancestor", d.commit, main).status === 0)) return refuse(`the task ${task} is not merged: no record of done of it has its commit on main`);
    return commandStep({ cfg, value, refuse, git, task: gate, gate, within, records });
  }
  if (value("--push") !== undefined) {
    if (!TASK_NAME.test(gate ?? "")) return refuse("give the gate with --gate <task whose gate is probed>");
    if (kind !== "refusal") return refuse("a push of a tag is a probe of a refusal: give --kind refusal");
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) return refuse("give the repository with --repo <owner>/<repo>");
    const { records } = readTaskInputs(cfg);
    const main = ["origin/main", "main"].find((ref) => git("rev-parse", "--verify", "--quiet", ref).status === 0);
    const ofMain = main ? recordsOfMain(git, main, relative(git("rev-parse", "--show-toplevel").stdout.trim(), cfg.taskRecords.dir).split("\\").join("/"), cfg) : { done: [] };
    if (!ofMain.done.some((d) => d.task === task && git("merge-base", "--is-ancestor", d.commit, main).status === 0)) return refuse(`the task ${task} is not merged: no record of done of it has its commit on main`);
    const rules = cfg.mergeGate?.rules && existsSync(cfg.mergeGate.rules) ? JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8")) : null;
    return pushMode({ cfg, value, refuse, gate, repo, records, rules });
  }
  if (!TASK_NAME.test(gate ?? "")) return refuse("give the gate with --gate <task whose gate is probed>");
  if (!check) return refuse("give the required check with --check <name>");
  if (!/^\d+$/.test(pr ?? "")) return refuse("give the pull request with --pr N");
  if (!["refusal", "pass"].includes(kind)) return refuse("give --kind refusal or --kind pass");
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) return refuse("give the repository with --repo <owner>/<repo>");
  // After the merge of the task: its record of done, whose commit is on main, read from main's tree.
  const { records } = readTaskInputs(cfg);
  const main = ["origin/main", "main"].find((ref) => git("rev-parse", "--verify", "--quiet", ref).status === 0);
  const ofMain = main ? recordsOfMain(git, main, relative(git("rev-parse", "--show-toplevel").stdout.trim(), cfg.taskRecords.dir).split("\\").join("/"), cfg) : { done: [], gateProofs: [] };
  const done = ofMain.done.filter((d) => d.task === task);
  if (!done.length || !main || !done.some((d) => git("merge-base", "--is-ancestor", d.commit, main).status === 0))
    return refuse(`the task ${task} is not merged: no record of done of it has its commit on main`);
  const rules = cfg.mergeGate?.rules && existsSync(cfg.mergeGate.rules) ? JSON.parse(readFileSync(cfg.mergeGate.rules, "utf8")) : null;
  const required = (rules?.ruleset?.rules ?? []).find((r) => r.type === "required_status_checks")?.parameters?.required_status_checks?.map((c) => c.context) ?? [];
  if (!required.includes(check)) return refuse(`${check} is not a required check of the rule file`);
  let response = null;
  const respFile = value("--response");
  if (respFile) {
    try {
      response = JSON.parse(readFileSync(respFile, "utf8"));
    } catch {
      return refuse(`${respFile} is not GitHub's answer as JSON`);
    }
  } else if (kind === "refusal") return refuse("a refusal keeps GitHub's answer to the attempt to merge: give --response FILE");
  const givenBase = value("--base");
  if (givenBase !== undefined && !/^[0-9a-f]{40}$/.test(givenBase)) return refuse("give --base as the full commit of main the checks ran on, read before main moves on");
  if (givenBase !== undefined && kind === "pass") return refuse("a pass takes its base from the first parent of its merge commit: give no --base");
  let p, runs, wf, log;
  try {
    p = ghApi(`repos/${repo}/pulls/${pr}`);
    runs = ghApi(`repos/${repo}/commits/${p.head.sha}/check-runs`).check_runs ?? [];
    wf = ghApi(`repos/${repo}/actions/runs?head_sha=${p.head.sha}`).workflow_runs ?? [];
    const run = runs.find((r) => r.name === check);
    log = run ? ghApi(`repos/${repo}/actions/jobs/${run.id}/logs`, { json: false }) : "";
  } catch (e) {
    return refuse(e.message);
  }
  // The output of each other required check that is not green, read as the named check's is; one that
  // cannot be read holds no code.
  const otherLogs = {};
  for (const o of runs.filter((r) => r.name !== check && required.includes(r.name) && r.conclusion !== "success")) {
    try {
      otherLogs[o.name] = ghApi(`repos/${repo}/actions/jobs/${o.id}/logs`, { json: false });
    } catch {
      otherLogs[o.name] = "";
    }
  }
  // The codes of the gates whose refusal a gate proof on main proves: a record of kind refusal in main's own
  // tree, whatever the checkout holds (D-202).
  // A proof that names the gate within its task proves that gate's codes alone (field.gate-proof.within, D-260).
  const provenCodes = new Set(ofMain.gateProofs.filter((g) => g.kind === "refusal").flatMap((g) => (g.within ? ((cfg.mergeGate?.gates?.[g.gate] ?? []).find((x) => x.gate === g.within)?.codes ?? []) : (cfg.mergeGate?.codes?.[g.gate] ?? []))));
  const run = runs.find((r) => r.name === check);
  const others = required.filter((n) => n !== check).map((n) => runs.find((r) => r.name === n) ?? { name: n, conclusion: null });
  const gateCodes = cfg.mergeGate?.codes?.[gate] ?? [];
  const allCodes = [...new Set([...GUARD_CODES, ...Object.values(cfg.mergeGate?.codes ?? {}).flat()])];
  const why = proofWrong({ kind, check, run, log, others, response, gateCodes, allCodes, merged: p.merged === true, otherLogs, provenCodes, gates: cfg.mergeGate?.gates?.[gate] ?? [], within: within ?? null });
  if (why) return refuse(why);
  // The codes of the gate its output held, on a line Codes: of a refusal (field.gate-proof.codes, D-298), so that
  // two refusals of one gate by one check are told apart by what refused them.
  const ownCodes = within ? ((cfg.mergeGate?.gates?.[gate] ?? []).find((g) => g.gate === within)?.codes ?? []) : gateCodes;
  const foundCodes = kind === "refusal" ? diagnosticCodes(log, ownCodes) : [];
  // The base the checks ran on (D-180): never the pull request's base read back after the merge.
  let base = givenBase ?? p.base.sha;
  if (kind === "pass") {
    try {
      const merge = ghApi(`repos/${repo}/commits/${p.merge_commit_sha}`);
      const parents = (merge.parents ?? []).map((x) => x.sha);
      if (parents.length !== 2 || parents[1] !== p.head.sha) return refuse(`the merge commit ${String(p.merge_commit_sha).slice(0, 12)} is not a merge of the head ${p.head.sha.slice(0, 12)} into main: its parents are ${parents.map((x) => x.slice(0, 12)).join(", ") || "none"}`);
      base = parents[0];
      const cmp = ghApi(`repos/${repo}/compare/${base}...${p.head.sha}`);
      if (!["ahead", "identical"].includes(cmp.status)) return refuse(`the first parent of the merge, ${base.slice(0, 12)}, is not an ancestor of the head ${p.head.sha.slice(0, 12)} (${cmp.status ?? "no status"}): the branch was not up to date with the main its checks ran against`);
    } catch (e) {
      return refuse(e.message);
    }
  }
  // The workflow run of the check's own check suite, or else that check's run.
  const w = wf.find((x) => run.check_suite?.id != null && x.check_suite_id === run.check_suite.id) ?? wf.find((x) => x.name === check);
  // After the gate's earlier proofs, so that two proofs of one gate never share the second of their name,
  // which the reader holds to <time>-<gate>-gate-proof.md.
  const time = timeAfter(...records.gateProofs.filter((g) => g.gate === gate).map((g) => g.time));
  const body = [
    "Record: gate-proof",
    `Gate: ${gate}`,
    ...(within ? [`Within: ${within}`] : []),
    `Kind: ${kind}`,
    `Probe: pr ${pr}`,
    `Result: ${kind === "refusal" ? "refused" : "merged"}`,
    ...(kind === "refusal" ? [`Refused-by: ${check}`] : []),
    `Head: ${p.head.sha}`,
    `Base: ${base}`,
    `Check: ${check} · ${run.conclusion}`,
    `Run: ${w?.id ?? run.id} · ${w?.html_url ?? run.html_url ?? `https://github.com/${repo}/pull/${pr}`}`,
    `Required: ${check} · ${run.conclusion}`,
    ...(kind === "refusal" ? [`Answer: ${String(response.message).replace(/\s+/g, " ").trim()}`] : []),
    ...(foundCodes.length ? [`Codes: ${foundCodes.join(", ")}`] : []),
    ...(kind === "pass" ? [`Merge: ${p.merge_commit_sha}`] : []),
    `Time: ${time}`,
    "",
  ].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${gate}-gate-proof${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

// The steps of the tool a gate may refuse outside a pull request, each with the arguments the writer runs it with.
const STEPS = { next: ["--next"] };
const CHECK_TOOL = fileURLToPath(new URL("./ont-check.mjs", import.meta.url));
function namedStep({ cfg, argv, value, refuse, git }) {
  const task = argv[1];
  const [gate, step, kind] = [value("--gate"), value("--step"), value("--kind")];
  if (!TASK_NAME.test(gate ?? "")) return refuse("give the gate with --gate <task whose gate is probed>");
  if (!Object.hasOwn(STEPS, step ?? "")) return refuse(`the step ${step ?? "(none)"} is not one the writer runs: ${Object.keys(STEPS).join(", ")}`);
  if (!["refusal", "pass"].includes(kind)) return refuse("give --kind refusal or --kind pass");
  // After the merge of the task: its record of done, read from main's tree, whose commit is on main and on HEAD.
  const main = ["origin/main", "main"].find((ref) => git("rev-parse", "--verify", "--quiet", ref).status === 0);
  const ofMain = main ? recordsOfMain(git, main, relative(git("rev-parse", "--show-toplevel").stdout.trim(), cfg.taskRecords.dir).split("\\").join("/"), cfg) : { done: [] };
  const done = ofMain.done.filter((d) => d.task === task && git("merge-base", "--is-ancestor", d.commit, main).status === 0);
  if (!done.length) return refuse(`the task ${task} is not merged: no record of done of it has its commit on main`);
  if (!done.some((d) => git("merge-base", "--is-ancestor", d.commit, "HEAD").status === 0)) return refuse(`HEAD does not hold the merge of ${task}: the step runs on main after it`);
  const dirty = git("status", "--porcelain", "--untracked-files=no").stdout.trim();
  if (dirty) return refuse(`the checkout has changes not committed, so the step would not run on the commit the record names:\n  ${dirty.split("\n").join("\n  ")}`);
  const head = git("rev-parse", "HEAD").stdout.trim();
  const command = `ont-check ${STEPS[step].join(" ")}`;
  const r = spawnSync(process.execPath, [CHECK_TOOL, "--config", cfg.file, ...STEPS[step]], { cwd: cfg.base, encoding: "utf8", env: process.env, maxBuffer: 1 << 28 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const gateCodes = cfg.mergeGate?.codes?.[gate] ?? [];
  const allCodes = [...new Set([...GUARD_CODES, ...Object.values(cfg.mergeGate?.codes ?? {}).flat()])];
  const found = diagnosticCodes(out, allCodes);
  const own = found.filter((c) => gateCodes.includes(c));
  if (kind === "refusal") {
    if (r.status !== 1) return refuse(`${command} ended ${r.status ?? r.error?.message}, not 1: a step that passed proves no refusal`);
    if (!own.length) return refuse(`the output of ${command} holds no code of this gate (${gateCodes.join(", ") || "none is set under mergeGate.codes"})`);
    const foreign = found.filter((c) => !gateCodes.includes(c));
    if (foreign.length) return refuse(`the output of ${command} holds ${foreign.join(", ")}, a code of another rule: the refusal is not of this gate alone`);
  } else {
    if (r.status !== 0) return refuse(`${command} ended ${r.status ?? r.error?.message}, not 0: a pass is an ordinary run of the step`);
    if (own.length) return refuse(`the output of ${command} holds ${own.join(", ")}, a code of this gate: it refused`);
  }
  const answer = kind === "refusal" ? out.split("\n").find((l) => own.some((c) => l.startsWith(`ERROR · ${c} · `))) : null;
  const { records } = readTaskInputs(cfg);
  const time = timeAfter(...records.gateProofs.filter((g) => g.gate === gate).map((g) => g.time));
  const body = [
    "Record: gate-proof",
    `Gate: ${gate}`,
    `Kind: ${kind}`,
    `Probe: step ${step}`,
    `Result: ${kind === "refusal" ? "refused" : "passed"}`,
    ...(kind === "refusal" ? [`Refused-by: ${command}`] : []),
    `Head: ${head}`,
    `Check: ${command} · ${kind === "refusal" ? "failure" : "success"}`,
    ...(answer ? [`Answer: ${answer.replace(/\s+/g, " ").trim()}`] : []),
    ...(kind === "refusal" && own.length ? [`Codes: ${own.join(", ")}`] : []),
    `Time: ${time}`,
    "",
  ].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${compact(time)}-${gate}-gate-proof${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

function main(argv) {
  const [mode, task] = argv;
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const refuse = (why) => (console.log(`ERROR · no record written: ${why}`), 1);
  if (!["change", "proof"].includes(mode)) return console.log(`ERROR · the mode ${mode ?? "(none)"} is not change or proof`), 1;
  if (!task || !TASK_NAME.test(task)) return refuse(`give the task after the mode: gate-record.mjs ${mode} <task>`);
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (!cfg.taskRecords || !cfg.reviewRounds) return refuse("the configuration names no taskRecords or no reviewRounds");
  const git = (...a) => spawnSync("git", ["-C", cfg.base, ...a], { encoding: "utf8", env: gitEnv(), maxBuffer: 1 << 28 });
  const top = git("rev-parse", "--show-toplevel").stdout?.trim();
  if (!top) return refuse("not in a Git repository");
  return mode === "change" ? changeMode({ cfg, argv, value, refuse, git, top }) : Object.hasOwn(STEPS, value("--step") ?? "") ? namedStep({ cfg, argv, value, refuse, git }) : value("--step") === "done" ? doneStep({ cfg, argv, value, refuse, git }) : proofMode({ cfg, argv, value, refuse, git });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
