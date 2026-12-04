// The gates of task enforcement-config-release (D-260, D-261, D-262): the order of a release's entry and its
// tag, the tag ruleset and the publication workflow, the evidence a release consumes, the narrowing of a
// configuration (in config-narrowing.test.mjs), the gates of the six rows of item 7 and the proofs of item 11. Each attack of its
// statement is a test here, on repositories whose records the tool's writers wrote and GitHub's answers through
// a command in place of gh, and so is each usual path.
// ont: rule.release-record-pr, rule.judged-records-pr, field.merge-gate.releases, field.merge-gate.tag-ruleset, field.merge-gate.release-workflow, derived.rules-in-force, action.start-publication, action.publish-release
// ont: action.record-gate-proof, rule.release-run-proven, rule.walk-before-release, rule.screens-kept
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { gateProofOf } from "../tasks.mjs";
import * as gateRecord from "../gate-record.mjs";
import { answerWrong } from "../approve.mjs";
import { loadConfig } from "../lib.mjs";
import * as lib from "../lib.mjs";
import { compareRules, rulesLines, switchOnSteps } from "../merge-gate.mjs";
import { appendEntry } from "../releases.mjs";
import { sealed } from "../seal.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const RULES = JSON.parse(readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMITTER_DATE", "GIT_AUTHOR_DATE", "NODE_TEST_CONTEXT", "ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "ONT_GH_CMD", "JUDGE", "JUDGE_VERDICTS", "JUDGE_SCREENS", "JUDGE_RECORDS", "BASE"]) delete GIT_ENV[k];
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name = "ont-config-release-") => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
const writeFile = (text, name = "file.txt") => {
  const f = join(temp("ont-file-"), name);
  writeFileSync(f, text);
  return f;
};

// The helpers of a repository at dir: files, Git, commits, the tool and the guard by their commands.
function helpers(dir, cfgPath = "ont.config.json") {
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const read = (p) => readFileSync(join(dir, p), "utf8");
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg = "step") => {
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "--no-verify", "-m", msg);
    return git("rev-parse", "HEAD");
  };
  const config = (fn, path = cfgPath) => {
    const c = JSON.parse(read(path));
    fn(c);
    put(path, `${JSON.stringify(c, null, 2)}\n`);
  };
  const tool = (script, args, env = {}, cfg = cfgPath) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check", script), ...args, "--config", join(dir, cfg)], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const gate = (base = git("rev-parse", "main"), head = git("rev-parse", "HEAD")) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/merge-gate.mjs"), "guard", "--base", base, "--head", head, "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: r.stdout, codes: [...r.stdout.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]) };
  };
  return { dir, put, read, git, commit, config, tool, gate };
}
// The codes on the lines of diagnostics of ont-check: "ERROR · <code> · …".
const checkCodes = (out) => [...out.matchAll(/^ERROR · ([A-Z][A-Z0-9_]*) · /gm)].map((m) => m[1]);

// A registry's command: prints the entry of the question it is given from a file of entries.
function registry(entries) {
  const d = temp("ont-registry-");
  writeFileSync(join(d, "entries.json"), JSON.stringify(entries));
  writeFileSync(join(d, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(d, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
  return `${process.execPath} ${join(d, "registry.mjs")}`;
}
const answered = (question, meaning = "publish") => ({ question, options: [{ key: "a", meaning }], answer: { by: "owner", date: "2026-11-30", option: "a" } });
const ENGLISH = writeFile("yes");
// The owner's permission to publish a scope, written by approve.mjs from the registry's answer.
function permit(p, scope, question = 60) {
  const cmd = registry({ [question]: answered(`Publish ${scope}?`) });
  const r = p.tool("approve.mjs", ["--kind", "publish", "--scope", scope, "--question", String(question), "--english", ENGLISH], { ONT_REGISTRY_CMD: cmd });
  assert.equal(r.code, 0, r.out);
}

// A command of gh api that answers by the end of the path asked, and keeps every call it was given; a value is
// printed as JSON, an object with error makes the call fail.
function ghStub(answers) {
  const d = temp("ont-gh-");
  const calls = join(d, "calls.txt");
  writeFileSync(join(d, "answers.json"), JSON.stringify(answers));
  writeFileSync(
    join(d, "gh.mjs"),
    `import { appendFileSync, readFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(calls)}, process.argv.slice(2).join(" ") + "\\n");\nconst a = JSON.parse(readFileSync(${JSON.stringify(join(d, "answers.json"))}, "utf8"));\nconst path = process.argv.slice(3).find((x) => x.startsWith("repos/")) ?? "";\nconst k = Object.keys(a).find((x) => path.endsWith(x));\nif (!k || a[k]?.error) { console.error(k ? a[k].error : "no answer for " + path); process.exit(1); }\nprocess.stdout.write(JSON.stringify(a[k]));\n`,
  );
  return { cmd: `${process.execPath} ${join(d, "gh.mjs")}`, calls: () => (existsSync(calls) ? readFileSync(calls, "utf8") : "") };
}
// GitHub's answers that are the rule file's, both rulesets and every field; edit changes them.
function githubAnswers(edit = () => {}, rules = RULES) {
  const ruleset = structuredClone({ id: 1, ...rules.ruleset });
  const tags = rules.tagRuleset ? structuredClone({ id: 2, ...rules.tagRuleset }) : null;
  const actions = structuredClone(rules.actions);
  const a = {
    "repos/o/r/rulesets": [{ id: 1, name: ruleset.name, enforcement: ruleset.enforcement }, ...(tags ? [{ id: 2, name: tags.name, enforcement: tags.enforcement }] : [])],
    "repos/o/r/rulesets/1": ruleset,
    ...(tags ? { "repos/o/r/rulesets/2": tags } : {}),
    "repos/o/r/actions/permissions": actions.permissions,
    "repos/o/r/actions/permissions/workflow": actions.workflow,
    "repos/o/r/actions/policies": { policies: actions.policies.map((p, i) => ({ id: 5 + i, name: p.name })) },
    ...Object.fromEntries(actions.policies.map((p, i) => [`repos/o/r/actions/policies/${5 + i}`, p])),
    "repos/o/r/actions/workflows/ont-release.yml/dispatches": {},
  };
  edit(a);
  return a;
}
const apiOf = (answers) => (path) => {
  const k = Object.keys(answers).find((x) => path.endsWith(x));
  if (!k || answers[k]?.error) throw new Error(k ? answers[k].error : `no answer for ${path}`);
  return structuredClone(answers[k]);
};

const logEntries = (text) => [...text.matchAll(/^### (D-\d+) [^\n]*\n([\s\S]*?)(?=^### D-\d+ |^## )/gm)].map((m) => ({ id: m[1], n: Number(m[1].slice(2)), body: m[2] }));
test("[check.decision.log-supersedes-whole] from D-260 on, an entry supersedes whole: its Supersedes: line comes right after its Date: line, every entry it says it adds to is named on no Supersedes: line of an older entry, and no sentence of it replaces a part of an entry, its parts or its rules while the rest stands, but of an entry it supersedes", () => {
  const log = logEntries(readFileSync(join(TOP, "decisions.md"), "utf8"));
  const supersededBy = new Map();
  for (const e of log) for (const line of e.body.match(/^- Supersedes:.*$/gm) ?? []) for (const d of line.match(/D-\d+/g) ?? []) supersededBy.set(d, [...(supersededBy.get(d) ?? []), e.n]);
  const PART = /\b(?:replac|supersed)\w*\b[^.;]*?\b(?:part|parts|rules?)\b|\bthe rest of (?:it|them|D-\d+) (?:stands|holds)\b|\bin (?:that|this) part\b/i;
  const problems = [];
  for (const e of log.filter((x) => x.n >= 260)) {
    const lines = e.body.split("\n");
    const date = lines.findIndex((l) => l.startsWith("- Date:"));
    const sup = lines.findIndex((l) => l.startsWith("- Supersedes:"));
    const own = new Set((lines[sup] ?? "").match(/D-\d+/g) ?? []);
    if (sup >= 0 && sup !== date + 1) problems.push(`${e.id}: its Supersedes: line is not right after its Date: line`);
    const course = lines.find((l) => /^- (?:Course|Decision):/.test(l)) ?? "";
    const adds = course.match(/adds to ([^;.]*?)(?:, and replaces|[;.]|$)/)?.[1] ?? "";
    for (const d of adds.match(/D-\d+/g) ?? []) {
      const by = (supersededBy.get(d) ?? []).filter((n) => n < e.n);
      if (by.length) problems.push(`${e.id} adds to ${d}, which D-${by.join(", D-")} superseded before it`);
    }
    for (const sentence of e.body.split(/(?<=[.;])\s+/)) {
      if (!PART.test(sentence)) continue;
      const named = sentence.match(/D-\d+/g) ?? [];
      if (!named.length || named.some((d) => d !== e.id && !own.has(d) && !/restat|whole/i.test(sentence))) problems.push(`${e.id} replaces in part: "${sentence.trim().slice(0, 160)}"`);
    }
  }
  // The entries whose rules these change, found by reading, which no pattern of words finds, each superseded:
  // superseded D-109 and D-114, the tag of every entry and release.mjs tagging it;
  // superseded D-185, every path outside the records a change of a task, and a difference of the rules a question;
  // superseded D-116, a release written with its judged suite skipped and no evidence of a run.
  const supersedes = (id) => new Set(log.find((e) => e.id === id)?.body.match(/^- Supersedes:.*$/m)?.[0].match(/D-\d+/g) ?? []);
  for (const [id, olds] of [["D-260", ["D-109", "D-114", "D-185"]], ["D-261", ["D-116"]]]) for (const d of olds) if (!supersedes(id).has(d)) problems.push(`${id} changes a rule of ${d} and does not supersede it`);
  assert.deepEqual(problems, []);
});

// ── The tag ruleset, the rules in force and the start of the publication (item 3) ──────────────────────

test("[check.merge-gate.tag-rules-compared] the tag ruleset is compared with every reading: another pattern of refs or no rule creation drifts; without its bypass actors the token's and the daily readings say so on a line naming it and pass, and --bypass is RULES_UNREAD; an actor more drifts with every field", () => {
  const run = (answers, fields, bypass = false) => compareRules({ rules: RULES, repo: "o/r", fields, api: apiOf(answers), bypass });
  for (const fields of ["token", "all"]) {
    const ok = run(githubAnswers(), fields);
    assert.deepEqual([ok.drift, ok.unread], [[], []], `${fields}: ${JSON.stringify(ok)}`);
    assert.ok(ok.read.includes("tagRuleset.conditions.ref_name.include"));
    const pattern = run(githubAnswers((a) => (a["repos/o/r/rulesets/2"].conditions.ref_name.include = ["refs/tags/*"])), fields);
    assert.ok(pattern.drift.some((x) => x.startsWith("tagRuleset.conditions.ref_name.include")), JSON.stringify(pattern.drift));
    const creation = run(githubAnswers((a) => (a["repos/o/r/rulesets/2"].rules = a["repos/o/r/rulesets/2"].rules.filter((x) => x.type !== "creation"))), fields);
    assert.ok(creation.drift.some((x) => x.startsWith("tagRuleset.rules")), JSON.stringify(creation.drift));
    // No bypass actors in the answer: a line of the reading's limit, naming the tag ruleset, and no refusal.
    const unread = run(githubAnswers((a) => delete a["repos/o/r/rulesets/2"].bypass_actors), fields);
    assert.deepEqual([unread.drift, unread.unread], [[], []], JSON.stringify(unread));
    const lines = rulesLines(unread, { repo: "o/r", fields }).join("\n");
    assert.match(lines, /info · [^\n]*bypass[ _]actors[^\n]*tag ruleset release tags/);
    assert.match(lines, /RULES_OK$/);
  }
  assert.ok(run(githubAnswers((a) => a["repos/o/r/rulesets/2"].bypass_actors.push({ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" })), "all").drift.some((x) => x.startsWith("tagRuleset.bypass_actors")));
  const strict = run(githubAnswers((a) => delete a["repos/o/r/rulesets/2"].bypass_actors), "all", true);
  assert.ok(strict.unread.some((x) => x.startsWith("tagRuleset.bypass_actors")), JSON.stringify(strict));
  assert.match(rulesLines(strict, { repo: "o/r", fields: "all" }).join("\n"), /CODE RULES_UNREAD/);
  // The command: --bypass exits 1 on an answer without them.
  const gh = ghStub(githubAnswers((a) => delete a["repos/o/r/rulesets/2"].bypass_actors));
  const r = spawnSync(process.execPath, [join(TOOLS, "merge-gate.mjs"), "rules", "--repo", "o/r", "--fields", "all", "--bypass", "--config", join(TOP, "ont.config.json")], { encoding: "utf8", env: { ...GIT_ENV, ONT_GH_CMD: gh.cmd } });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /CODE RULES_UNREAD/);
});

// A repository whose main holds the rule file of main alone, with an origin on GitHub, the given task's records
// absent: --task compares the rules of main on GitHub with the rule file in force.
function rulesRepo() {
  const dir = temp("ont-rules-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const p = helpers(dir);
  p.config((c) => Object.assign(c, { reviewRounds: { dir: "reviews/rounds" }, taskRecords: { dir: "reviews/tasks" }, mergeGate: { paths: [".github/"], rules: ".github/merge-gate.json" } }));
  const { tagRuleset, release, ...mainOnly } = RULES;
  p.put(".github/merge-gate.json", JSON.stringify(mainOnly, null, 2));
  for (const d of ["reviews/rounds", "reviews/tasks"]) p.put(`${d}/.keep`, "");
  p.git("init", "-q", "-b", "main");
  p.git("remote", "add", "origin", "https://github.com/o/r.git");
  p.commit("main");
  return p;
}
const taskNextOf = (p, gh) => {
  const r = p.tool("ont-check.mjs", ["--task", "t"], { ONT_GH_CMD: gh.cmd });
  return { out: r.out, next: r.out.match(/^NEXT t: (.*)$/m)?.[1] ?? "", rules: r.out.split("\n").filter((l) => l.startsWith("RULES t:")).join("\n") };
};

test("[check.merge-gate.rules-in-force] on the branch that adds the tag ruleset it waits for the merge; after the merge it is the step of switching it on; after that no difference; an actor more is the question of a rules drift, and no list a line naming the tag ruleset", () => {
  const p = rulesRepo();
  const withoutTags = ghStub(githubAnswers(() => {}, (({ tagRuleset, ...r }) => r)(RULES)));
  // The branch adds the tag ruleset: main's file is in force, and the step is the task's own.
  p.git("checkout", "-q", "-b", "task");
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  p.commit("the tag ruleset");
  let s = taskNextOf(p, withoutTags);
  assert.doesNotMatch(s.next, /differ|switch the gate on/, s.out);
  assert.match(s.rules, /adds release tags, which waits to be switched on after the merge/);
  // After the merge: the step of switching it on, never a question.
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--no-ff", "--no-edit", "task");
  s = taskNextOf(p, withoutTags);
  assert.match(s.next, /^switch the gate on: run merge-gate\.mjs switch-on[^\n]*: release tags$/, s.out);
  // Switched on: no line of a difference.
  s = taskNextOf(p, ghStub(githubAnswers()));
  assert.doesNotMatch(s.out, /differ from main's rule file|switch the gate on/, s.out);
  // An actor more in the tag ruleset: the question of a rules drift.
  s = taskNextOf(p, ghStub(githubAnswers((a) => a["repos/o/r/rulesets/2"].bypass_actors.push({ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }))));
  assert.match(s.next, /the rules of main on GitHub differ from the rule file: a question to the owner[^\n]*tagRuleset\.bypass_actors/, s.out);
  // No list of actors: a line naming the tag ruleset and that the publication refuses it.
  s = taskNextOf(p, ghStub(githubAnswers((a) => delete a["repos/o/r/rulesets/2"].bypass_actors)));
  assert.match(s.rules, /the bypass actors of the tag ruleset release tags were not read with this gh: the check before the publication refuses it/, s.out);
  // Any other difference after the merge is one: the ruleset of main missing too.
  s = taskNextOf(p, ghStub(githubAnswers((a) => (a["repos/o/r/rulesets"] = []))));
  assert.match(s.next, /differ from the rule file[^\n]*no ruleset named main on GitHub/, s.out);
});

test("[check.protocol-release.dispatch-reads-bypass] release.mjs --dispatch refuses an answer without the bypass actors of the tag ruleset, RULES_UNREAD, and one with an actor more, RULES_DRIFT, starting nothing; with the rule file's it starts ont-release on main", () => {
  const p = rulesRepo();
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  p.commit("the tag ruleset on main");
  const dispatch = (gh) => {
    const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/release.mjs"), "--dispatch", "--repo", "o/r"], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ONT_GH_CMD: gh.cmd } });
    return { code: r.status, out: `${r.stdout}${r.stderr}`, started: /-X POST repos\/o\/r\/actions\/workflows\/ont-release\.yml\/dispatches -f ref=main/.test(gh.calls()) };
  };
  const unread = dispatch(ghStub(githubAnswers((a) => delete a["repos/o/r/rulesets/2"].bypass_actors)));
  assert.equal(unread.code, 1, unread.out);
  assert.match(unread.out, /CODE RULES_UNREAD/);
  assert.equal(unread.started, false);
  const more = dispatch(ghStub(githubAnswers((a) => a["repos/o/r/rulesets/2"].bypass_actors.push({ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }))));
  assert.equal(more.code, 1, more.out);
  assert.match(more.out, /CODE RULES_DRIFT/);
  assert.equal(more.started, false);
  const ok = dispatch(ghStub(githubAnswers()));
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /^DISPATCHED ont-release\.yml on main of o\/r/m);
  assert.equal(ok.started, true);
});

test("[check.merge-gate.switch-on-tags] after the readback of the ruleset of main come the environment of the publication workflow with main as its branch, the deploy key and its secret, the tag ruleset created, its readback with --bypass, and the probe of a push of a tag", () => {
  const steps = switchOnSteps(RULES, { repo: "o/r" });
  const titles = steps.map((s) => s.title);
  const at = (re) => titles.findIndex((t) => re.test(t));
  const order = [/^Read the ruleset back/, /^Create the environment release/, /^Create the deploy key/, /^Create the tag ruleset release tags/, /^Read the tag ruleset back/, /^Make the probe of a push of a tag/, /^Make the three refusal probes/].map(at);
  assert.ok(order.every((x) => x >= 0), titles.join("\n"));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  const text = JSON.stringify(steps);
  assert.match(text, /environments\/release\/deployment-branch-policies -f name=main/);
  assert.match(text, /gh secret set RELEASE_DEPLOY_KEY --env release/);
  assert.match(text, /merge-gate\.mjs ruleset --tags \| gh api -X POST repos\/o\/r\/rulesets/);
  assert.match(text, /merge-gate\.mjs rules --repo o\/r --fields all --bypass/);
  // A rule file with no tag ruleset gives none of these steps.
  const { tagRuleset, ...mainOnly } = RULES;
  assert.equal(switchOnSteps(mainOnly).some((s) => /tag/.test(s.title) && !/three/.test(s.title)), false);
  // The ruleset printed for GitHub is the tag ruleset of the rule file.
  const r = spawnSync(process.execPath, [join(TOOLS, "merge-gate.mjs"), "ruleset", "--tags", "--config", join(TOP, "ont.config.json")], { encoding: "utf8", env: GIT_ENV });
  assert.deepEqual(JSON.parse(r.stdout), RULES.tagRuleset);
  assert.deepEqual(RULES.tagRuleset.conditions.ref_name.include, ["refs/tags/v*"]);
  assert.deepEqual(RULES.tagRuleset.rules.map((x) => x.type).sort(), ["creation", "deletion", "update"]);
  assert.deepEqual(RULES.tagRuleset.bypass_actors, [{ actor_id: null, actor_type: "DeployKey", bypass_mode: "always" }]);
});

test("[check.protocol-release.workflow] the publication workflow runs only on demand; its checks run in a job with no environment and no secret, and only the job of the tag, in the environment release, after them and on the commit they checked, reads the deploy key, running no test, no check and no npm", () => {
  const text = readFileSync(join(TOP, ".github/workflows/ont-release.yml"), "utf8");
  const on = text.slice(text.indexOf("\non:"), text.indexOf("\npermissions:"));
  assert.deepEqual(on.trim().split("\n").map((l) => l.trim()), ["on:", "workflow_dispatch:"]);
  assert.match(text, /^permissions:\n {2}contents: read$/m);
  // The jobs, each its text up to the next.
  const jobs = Object.fromEntries([...text.slice(text.indexOf("\njobs:")).matchAll(/^ {2}([\w-]+):\n((?: {4}.*\n?|\s*\n)*)/gm)].map((m) => [m[1], m[2]]));
  const withKey = Object.entries(jobs).filter(([, t]) => /secrets\./.test(t));
  assert.equal(withKey.length, 1, Object.keys(jobs).join(", "));
  const [tagJob, tag] = withKey[0];
  const others = Object.entries(jobs).filter(([n]) => n !== tagJob);
  assert.ok(others.length >= 1, "the checks run in a job of their own");
  for (const [n, t] of others) {
    assert.doesNotMatch(t, /secrets\.|environment:/, `${n} holds no secret and no environment`);
    if (/release\.mjs --publish/.test(t)) assert.match(t, /release\.mjs --publish --checks-only/, n);
  }
  const checks = others.find(([, t]) => /release\.mjs --publish --checks-only/.test(t));
  assert.ok(checks, "a job runs the checks of the publication");
  // The job of the tag: the environment, after the checks, on the commit they checked; no npm, no check.
  assert.match(tag, /^ {4}environment: release$/m);
  assert.match(tag, new RegExp(`^ {4}needs: ${checks[0]}$`, "m"));
  assert.match(tag, /ref: \$\{\{ needs\.[\w-]+\.outputs\.head \}\}/);
  assert.doesNotMatch(tag, /\bnpm\b|ont-check\.mjs|setup-node[\s\S]*cache/);
  const runs = [...tag.matchAll(/release\.mjs ([^\n]*)/g)].map((m) => m[1]);
  assert.ok(runs.length && runs.every((r) => /^--publish --tag-only --checked "\$HEAD" --remote "git@github\.com:\$REPO\.git"$/.test(r)), runs.join(" | "));
  // Main alone, before anything in each job.
  for (const t of [checks[1], tag]) {
    const steps = t.slice(t.indexOf("steps:"));
    const main = steps.indexOf('test "$REF" = refs/heads/main');
    assert.ok(main > 0 && main < steps.indexOf("uses:"), "the ref is refused before any other step");
    assert.match(steps, /persist-credentials: false/);
  }
  assert.ok(tag.indexOf("secrets.RELEASE_DEPLOY_KEY") > tag.indexOf('test "$REF" = refs/heads/main'));
  assert.equal(RULES.release.environment, "release");
  assert.deepEqual(RULES.release.branches, ["main"]);
  assert.equal(RULES.release.workflow, ".github/workflows/ont-release.yml");
});

// ── The proof of a refused push of a tag (item 10, its writer) ──────────────────────────────────────────

test("[check.gate-proof.tag-push] a push of a tag refused by the tag ruleset is recorded with its answer; an output that names no rule, a tag on GitHub after the push and a tag ruleset read without its bypass actors write no record", () => {
  const output = "remote: error: GH013: Repository rule violations found for refs/tags/v0.0.99.\nremote: - Cannot create ref due to creations being restricted.\nremote:   Rule set: release tags\n ! [remote rejected] v0.0.99 -> v0.0.99 (push declined due to repository rule violations)\n";
  const ruleset = { ...RULES.tagRuleset, id: 2 };
  assert.equal(gateRecord.pushProofWrong({ tag: "v0.0.99", output, rules: RULES, ruleset, onServer: false }), null);
  assert.match(gateRecord.pushProofWrong({ tag: "v0.0.99", output: " ! [rejected] v0.0.99 -> v0.0.99 (fetch first)\n", rules: RULES, ruleset, onServer: false }), /names a rule|does not name a rule/);
  assert.match(gateRecord.pushProofWrong({ tag: "v0.0.99", output, rules: RULES, ruleset, onServer: true }), /has the tag v0\.0\.99 after the push/);
  const { bypass_actors, ...noActors } = ruleset;
  assert.match(gateRecord.pushProofWrong({ tag: "v0.0.99", output, rules: RULES, ruleset: noActors, onServer: false }), /bypass actors of the tag ruleset release tags were not read/);
  // The writer on a repository whose main holds the task's record of done.
  const p = rulesRepo();
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  p.put("reviews/tasks/20261130T120000Z-t-done.md", sealed(`Record: done\nTask: t\nStatement-hash: ${"a".repeat(64)}\nCommit: ${p.git("rev-parse", "HEAD")}\nTime: 2026-11-30T12:00:00Z\nChecks:\n- true · pass\n`));
  p.commit("done of t");
  const write = (answers, out) => {
    const gh = ghStub(answers);
    return p.tool("gate-record.mjs", ["proof", "t", "--gate", "t", "--push", "v0.0.99", "--output", writeFile(out), "--kind", "refusal", "--repo", "o/r"], { ONT_GH_CMD: gh.cmd });
  };
  const ok = write(githubAnswers(), output);
  assert.equal(ok.code, 0, ok.out);
  const file = readdirSync(join(p.dir, "reviews/tasks")).find((f) => f.endsWith("-t-gate-proof.md"));
  const rec = gateProofOf(readFileSync(join(p.dir, "reviews/tasks", file), "utf8"), file, { latinOnly: true });
  assert.deepEqual(rec.wrong, []);
  assert.deepEqual([rec.record.kind, rec.record.probe, rec.record.result], ["refusal", "push refs/tags/v0.0.99", "refused"]);
  assert.match(rec.record.answer, /Repository rule violations found for refs\/tags\/v0\.0\.99/);
  const onServer = write(githubAnswers((a) => (a["repos/o/r/git/ref/tags/v0.0.99"] = { ref: "refs/tags/v0.0.99" })), output);
  assert.equal(onServer.code, 1, onServer.out);
  assert.match(onServer.out, /no record written: GitHub has the tag v0\.0\.99 after the push/);
});

// ── The pull requests of a release's records and of judged runs (items 2 and 4) ─────────────────────────

// main of a project that is the approach and a product at once, under the gate: the templates with the tool,
// the records of the process, the merge by the state of the task with the gate of verdicts, releases.md of the
// protocol, a directory of releases of its own and a product beside it, product/, whose records of judged runs
// the guard routes; goal g lists task t and main holds the owner's permission to publish g. With releases false,
// the base does not set mergeGate.releases, as before the task that brings it.
const JUDGED = ["check.a.one", "check.a.two"];
function releaseBase({ releases = true } = {}) {
  const dir = temp("ont-release-pr-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const p = helpers(dir);
  p.config((c) =>
    Object.assign(c, {
      reviewRounds: { dir: "reviews/rounds" },
      taskRecords: { dir: "reviews/tasks" },
      verdicts: { dir: "reviews/runs" },
      records: { latinOnly: true, sealsFrom: true },
      mergeGate: { paths: ROOT_CFG.mergeGate.paths, rules: ".github/merge-gate.json", taskState: true, verdicts: true, ...(releases ? { releases: true, products: ["ont.config.json", "product/ont.config.json"] } : {}) },
      protocolReleases: { file: "releases.md" },
      releases: { dir: "releases", pin: "pin.json" },
      spend: { fromLogs: false },
      goals: { g: ["t"] },
      statements: { todoHeadings: ["What to do"] },
    }),
  );
  p.put("pin.json", '{ "commit": null }\n');
  // npm test of the package passes, so that the guard's run of it on a verified commit does (D-260).
  p.put("package.json", JSON.stringify({ private: true, type: "module", scripts: { test: "node -e 0", "test:audit": "node -e 0" } }));
  p.put("product/ont.config.json", JSON.stringify({ releases: { dir: "releases" }, verdicts: { dir: "verify/runs" }, testSuites: [{ name: "judged", dir: "judged", match: "\\.judged\\.mjs$", cover: [], checks: JUDGED }] }, null, 2));
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs", "releases", "product/releases", "product/verify/runs"]) p.put(`${d}/.keep`, "");
  p.git("init", "-q", "-b", "main");
  p.commit("main");
  permit(p, "g", 50);
  p.commit("the permission to publish g");
  return p;
}
let releaseOnce = null;
// A copy of main of releaseBase, its history and working tree, on a branch of its own.
const fromBase = (opts = {}) => {
  const source = opts.releases === false ? releaseBase(opts) : (releaseOnce ??= releaseBase());
  const dir = temp("ont-release-copy-");
  cpSync(source.dir, dir, { recursive: true });
  const p = helpers(dir);
  p.git("checkout", "-q", "-B", "release", "main");
  return p;
};
const entryTo = (p, version, verified = p.git("rev-parse", "main")) => {
  const before = existsSync(join(p.dir, "releases.md")) ? p.read("releases.md") : null;
  p.put("releases.md", appendEntry(before, { version, date: "2026-11-30", verified }));
};
// The sealed record of the run of a release's checks on its verified commit, as release.mjs <version> writes it
// after the release commit, committed (ent.release-run, D-261).
const ranOn = (p, version, verified = p.git("rev-parse", "main")) => {
  runRecord(p, version, verified);
  return p.commit("the record of the run of its checks");
};
// The verdicts of the change from main to HEAD by the writer, `--review main --record`: each listed check a
// pass but those given. A pass or a fail of a check of run shows its run: its way, product, and by default the
// place of its evidence outside the repository (D-240).
function verdicts(p, given = {}) {
  const r = p.tool("ont-check.mjs", ["--review", "main", "--json"]);
  const checks = JSON.parse(r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks;
  const listed = checks.map((c) => c.id);
  if (!listed.length) return listed;
  const ofRun = new Set(checks.filter((c) => c.proof === "run").map((c) => c.id));
  // A check given null has no row: its verdict is missing.
  const rows = listed
    .filter((id) => given[id] !== null)
    .map((id) => {
      const verdict = given[id]?.[0] ?? "pass";
      if (!ofRun.has(id)) return `| ${id} | ${verdict} | ${given[id]?.[1] ?? "read the change, ran --verify"} |`;
      const shown = verdict === "pass" || verdict === "fail";
      return `| ${id} | ${verdict} | ${given[id]?.[1] ?? `the run log of ${id}, 2026-12-03, kept outside`} |${shown ? " | product |" : ""}`;
    });
  // With every listed check given null, there is no table to write.
  if (!rows.length) return listed;
  // The writer writes the verdicts whatever the full check after it says of the record by hand.
  const w = p.tool("ont-check.mjs", ["--review", "main", "--record", writeFile(`By: reviewer (other)\n\n${rows.join("\n")}\n`, "table.md")]);
  assert.match(w.out, new RegExp(`^RECORDED ${listed.length} verdicts`, "m"), w.out);
  return listed;
}

test("[check.merge-gate.release-record-pr] an entry appended to releases.md passes with the permission of its release on the base or in the pull request; a file beside it, the permission of the goal or of another version, an entry that changes an earlier one or whose verified commit is not on main's first-parent history are refused, never as a change of a task", () => {
  // The permission on the base.
  const onBase = fromBase();
  onBase.git("checkout", "-q", "main");
  permit(onBase, "release-0-2-0", 61);
  onBase.commit("the permission of the release");
  onBase.git("checkout", "-q", "-B", "release", "main");
  entryTo(onBase, "0.2.0");
  onBase.commit("Release v0.2.0");
  ranOn(onBase, "0.2.0");
  const listed = verdicts(onBase);
  if (listed.length) onBase.commit("the verdicts");
  let g = onBase.gate();
  assert.deepEqual(g.codes, [], g.out);
  // The permission in the pull request itself.
  const inPr = fromBase();
  entryTo(inPr, "0.2.0");
  inPr.commit("Release v0.2.0");
  ranOn(inPr, "0.2.0");
  permit(inPr, "release-0-2-0", 61);
  inPr.commit("its permission");
  // The list of --review for releases.md: where it names checks, their verdicts are needed, as of any change;
  // where it names none, the entry needs none.
  const without = inPr.gate();
  const listedPr = verdicts(inPr);
  assert.deepEqual(listedPr, listed);
  if (listedPr.length) {
    assert.ok(without.codes.includes("VERDICT_MISSING"), without.out);
    inPr.commit("the verdicts");
  } else assert.deepEqual(without.codes, [], without.out);
  g = inPr.gate();
  assert.deepEqual(g.codes, [], g.out);
  // The permission of the goal alone, of another version, or none.
  for (const scope of [null, "release-0-3-0"]) {
    const p = fromBase();
    entryTo(p, "0.2.0");
    p.commit("Release v0.2.0");
    if (scope) {
      permit(p, scope, 61);
      p.commit("a permission");
    }
    g = p.gate();
    assert.ok(g.codes.includes("RELEASE_UNPERMITTED"), `${scope}: ${g.out}`);
    assert.ok(!g.codes.includes("TASK_UNNAMED"), g.out);
    if (scope) assert.ok(g.codes.includes("RELEASE_PR_FOREIGN"), g.out);
  }
  // An entry that changes an earlier one: main holds v0.2.0, and the pull request changes its date.
  const earlier = fromBase();
  earlier.git("checkout", "-q", "main");
  entryTo(earlier, "0.2.0");
  earlier.commit("v0.2.0 on main");
  earlier.git("checkout", "-q", "-B", "release", "main");
  earlier.put("releases.md", earlier.read("releases.md").replace("## v0.2.0 · 2026-11-30", "## v0.2.0 · 2026-11-29"));
  entryTo(earlier, "0.3.0");
  earlier.commit("Release v0.3.0");
  permit(earlier, "release-0-3-0", 61);
  earlier.commit("its permission");
  g = earlier.gate();
  assert.ok(g.codes.includes("RELEASE_ENTRY_WRONG"), g.out);
  // A verified commit off main's first-parent history.
  const off = fromBase();
  off.git("checkout", "-q", "-b", "side", "main");
  off.put("docs/side.md", "a side line\n");
  const side = off.commit("a side commit");
  off.git("checkout", "-q", "release");
  entryTo(off, "0.2.0", side);
  off.commit("Release v0.2.0 of a side commit");
  permit(off, "release-0-2-0", 61);
  off.commit("its permission");
  g = off.gate();
  assert.ok(g.codes.includes("RELEASE_ENTRY_WRONG"), g.out);
  assert.match(g.out, /is not on the first-parent history of the base/);
  // The pull request that brings mergeGate.releases is not held by it: on such a base, a release is a task's change.
  const before = fromBase({ releases: false });
  entryTo(before, "0.2.0");
  before.commit("Release v0.2.0");
  g = before.gate();
  assert.ok(g.codes.includes("TASK_UNNAMED") && !g.codes.some((c) => c.startsWith("RELEASE_")), g.out);
});

// A record of a product's release with the seal release.mjs --product puts on it, which the guard reads as data;
// its integrity is the full check's (D-261).
const productRecord = (p, version = "1.0.0", dir = "releases") =>
  p.put(`${dir}/${version}.md`, sealed(`Version: ${version}\nCommit: ${p.git("rev-parse", "main")}\nPin: ${"0".repeat(64)}\nTool: ${p.git("rev-parse", "main")}\nDate: 2026-11-30\nChecks:\n- ont-check · pass\n`));

test("[check.merge-gate.release-record-pr] a record of a product's release passes with its permission and the pass of its verification; with a record of another version beside it, or the permission of the protocol's release of the same version, it is refused", () => {
  const ok = fromBase();
  productRecord(ok);
  ok.commit("Release 1.0.0 of the product");
  permit(ok, "product-release-1-0-0", 62);
  ok.commit("its permission");
  const listed = verdicts(ok);
  assert.ok(listed.includes("check.product-release.verified-by-reviewer"), listed.join(", "));
  ok.commit("the verdicts");
  let g = ok.gate();
  assert.deepEqual(g.codes, [], g.out);
  const two = fromBase();
  productRecord(two);
  productRecord(two, "1.0.1");
  two.commit("two releases");
  permit(two, "product-release-1-0-0", 62);
  two.commit("a permission");
  verdicts(two);
  two.commit("the verdicts");
  assert.ok(two.gate().codes.includes("RELEASE_ENTRY_WRONG"));
  const protocol = fromBase();
  productRecord(protocol);
  protocol.commit("Release 1.0.0 of the product");
  permit(protocol, "release-1-0-0", 62);
  protocol.commit("the permission of the protocol's release");
  verdicts(protocol);
  protocol.commit("the verdicts");
  g = protocol.gate();
  assert.ok(g.codes.includes("RELEASE_UNPERMITTED"), g.out);
});

test("[check.merge-gate.release-record-verdicts] a record of a product's release without the verdict of its verification is VERDICT_MISSING, with a fail VERDICT_FAILED, with a not-run RELEASE_UNVERIFIED, with a pass of another commit refused; a pass of the commit that adds it, by a last commit of records alone, passes", () => {
  const of = (given) => {
    const p = fromBase();
    productRecord(p);
    p.commit("Release 1.0.0 of the product");
    permit(p, "product-release-1-0-0", 62);
    p.commit("its permission");
    if (given !== undefined) {
      verdicts(p, given);
      p.commit("the verdicts");
    }
    return p;
  };
  const VR = "check.product-release.verified-by-reviewer";
  assert.ok(of(undefined).gate().codes.includes("VERDICT_MISSING"));
  assert.ok(of({ [VR]: ["fail", `[release not verified] --verify failed on the suite, the run log of ${VR}, 2026-12-03, kept outside`] }).gate().codes.includes("VERDICT_FAILED"));
  const notRun = of({ [VR]: ["not run", "no time to run --verify"] }).gate();
  assert.ok(notRun.codes.includes("RELEASE_UNVERIFIED"), notRun.out);
  // A pass of an earlier commit: the record changed after it.
  const stale = of({});
  stale.put("releases/1.0.0.md", stale.read("releases/1.0.0.md").replace("Date: 2026-11-30", "Date: 2026-11-29"));
  stale.commit("the record changed after its verdicts");
  const s = stale.gate();
  assert.ok(s.codes.includes("VERDICT_MISSING") && s.codes.includes("RELEASE_PR_FOREIGN"), s.out);
  assert.deepEqual(of({}).gate().codes, []);
  // The branch updated with a main that gained a record alone: the merge is no commit of the work, and the
  // verdicts of the commit that adds the record still hold it (derived.change-verdict).
  const updated = of({});
  updated.git("checkout", "-q", "main");
  permit(updated, "g", 64);
  updated.commit("a record on main");
  updated.git("checkout", "-q", "release");
  updated.git("merge", "-q", "--no-edit", "main");
  const u = updated.gate(updated.git("rev-parse", "main"));
  assert.deepEqual(u.codes, [], u.out);
});

// A record of a judged run as judge.mjs record writes it, sealed.
const judgedRecord = (p, check, commit, n = 0) =>
  p.put(`product/verify/runs/2026113012000${n}Z-${check}-abcd.md`, sealed(`Check: ${check}\nTime: 2026-11-30T12:00:0${n}Z\nCommit: ${commit}\nStamp: ${"1".repeat(16)}\nVerdict: pass\nBy: the judge of test:judged\nPerformer: model\nEvidence: the report of test:judged\nOrigin: judged\n`));

test("[check.merge-gate.judged-records-pr] a pull request of the records of one judged run of every judged check passes with the permission of a release on the base or in it; without one, with the permission of the goal, with another file, with a record of a check missing or of another commit, it is refused", () => {
  const run = (fn) => {
    const p = fromBase();
    const c = p.git("rev-parse", "main");
    fn(p, c);
    p.commit("the records of a judged run");
    return p.gate();
  };
  const all = (p, c) => JUDGED.forEach((x, i) => judgedRecord(p, x, c, i));
  let g = run((p, c) => {
    all(p, c);
    permit(p, "release-0-2-0", 63);
  });
  assert.deepEqual(g.codes, [], g.out);
  const onBase = fromBase();
  onBase.git("checkout", "-q", "main");
  permit(onBase, "product-release-1-0-0", 63);
  onBase.commit("a permission of a release on main");
  onBase.git("checkout", "-q", "-B", "release", "main");
  all(onBase, onBase.git("rev-parse", "main"));
  onBase.commit("the records");
  assert.deepEqual(onBase.gate().codes, []);
  g = run(all);
  assert.ok(g.codes.includes("RELEASE_UNPERMITTED"), g.out);
  g = run((p, c) => {
    judgedRecord(p, JUDGED[0], c);
    permit(p, "release-0-2-0", 63);
  });
  assert.ok(g.codes.includes("JUDGED_RECORDS_WRONG"), g.out);
  assert.match(g.out, /check\.a\.two: 0 records, not one/);
  g = run((p, c) => {
    judgedRecord(p, JUDGED[0], c, 0);
    judgedRecord(p, JUDGED[1], p.git("rev-parse", "main~1"), 1);
    permit(p, "release-0-2-0", 63);
  });
  assert.ok(g.codes.includes("JUDGED_RECORDS_WRONG"), g.out);
  g = run((p, c) => {
    all(p, c);
    permit(p, "g", 63);
  });
  assert.ok(g.codes.includes("RELEASE_UNPERMITTED") && g.codes.includes("RELEASE_PR_FOREIGN"), g.out);
});

test("[check.merge-gate.release-mixed] a pull request that changes a record of a release or of a judged run with any other file is held by the rule of its records, never as a change of a task: README.md beside an entry, a page and a record of done beside it, a page beside a record of a product release, README.md beside records of a judged run, and records of a judged run beside an entry are RELEASE_PR_FOREIGN", () => {
  const refused = (p, file) => {
    const g = p.gate();
    assert.ok(g.codes.includes("RELEASE_PR_FOREIGN"), g.out);
    assert.ok(!g.codes.some((c) => c.startsWith("TASK_") || c === "MERGE_UNPERMITTED" || c === "WORK_BEFORE_APPROVAL"), g.out);
    assert.match(g.out, new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  };
  // README.md beside an entry, with its permission.
  const beside = fromBase();
  entryTo(beside, "0.2.0");
  beside.put("README.md", "# A project\n\nchanged\n");
  beside.commit("Release v0.2.0 and a line");
  permit(beside, "release-0-2-0", 61);
  beside.commit("its permission");
  refused(beside, "README.md");
  // A page and a record of done of a task beside it: a change of a task that carries an entry.
  const task = fromBase();
  entryTo(task, "0.2.0");
  task.put("docs/page.md", "# A page\n\nA line of a task.\n");
  task.commit("a task's page and a release");
  task.put("reviews/tasks/20261130T120000Z-t-done.md", sealed("Record: done\nTask: t\nCommit: 0000000\nTime: 2026-11-30T12:00:00Z\n"));
  task.commit("a record of done");
  permit(task, "release-0-2-0", 61);
  task.commit("its permission");
  refused(task, "docs/page.md");
  // A page beside a record of a product release.
  const product = fromBase();
  productRecord(product);
  product.put("docs/page.md", "# A page\n");
  product.commit("Release 1.0.0 of the product and a page");
  permit(product, "product-release-1-0-0", 62);
  product.commit("its permission");
  refused(product, "docs/page.md");
  // README.md beside the records of a judged run.
  const judged = fromBase();
  JUDGED.forEach((x, i) => judgedRecord(judged, x, judged.git("rev-parse", "main"), i));
  judged.put("README.md", "changed\n");
  permit(judged, "release-0-2-0", 63);
  judged.commit("the records of a judged run and a line");
  refused(judged, "README.md");
  // Records of a judged run beside an entry: the entry's pull request holds no such record.
  const both = fromBase();
  entryTo(both, "0.2.0");
  JUDGED.forEach((x, i) => judgedRecord(both, x, both.git("rev-parse", "main"), i));
  both.commit("Release v0.2.0 with the records of a judged run");
  permit(both, "release-0-2-0", 61);
  both.commit("its permission");
  refused(both, "product/verify/runs/");
});

test("[check.merge-gate.release-tests-failed] the guard runs npm test and the check on the verified commit of an entry: a failing npm test, or a failing check, there is RELEASE_TESTS_FAILED, naming the command and the commit; a verified commit where both pass, under a main where npm test fails since, passes", () => {
  const entryOn = (edit) => {
    const p = fromBase();
    p.git("checkout", "-q", "main");
    permit(p, "release-0-2-0", 61);
    edit(p);
    const verified = p.commit("the verified commit");
    p.git("checkout", "-q", "-B", "release", "main");
    entryTo(p, "0.2.0", verified);
    p.commit("Release v0.2.0");
    ranOn(p, "0.2.0", verified);
    verdicts(p);
    p.commit("the verdicts");
    return { p, verified, g: p.gate() };
  };
  const tests = entryOn((p) => p.put("package.json", JSON.stringify({ private: true, type: "module", scripts: { test: "node -e process.exit(1)" } })));
  assert.ok(tests.g.codes.includes("RELEASE_TESTS_FAILED"), tests.g.out);
  assert.match(tests.g.out, new RegExp(`npm test failed on the verified commit ${tests.verified.slice(0, 12)}`));
  assert.ok(!tests.g.codes.some((c) => c.startsWith("TASK_")), tests.g.out);
  // An entry of the log the ontology names and the log does not hold: the check fails there.
  const check = entryOn((p) => p.put("ontology.md", `${p.read("ontology.md")}\nSee D-999.\n`));
  assert.ok(check.g.codes.includes("RELEASE_TESTS_FAILED"), check.g.out);
  assert.match(check.g.out, new RegExp(`ont-check failed on the verified commit ${check.verified.slice(0, 12)}`));
  // Both pass on the verified commit; main breaks npm test after it, which the entry does not name.
  const ok = entryOn(() => {});
  assert.deepEqual(ok.g.codes, [], ok.g.out);
  ok.p.git("checkout", "-q", "main");
  ok.p.put("package.json", JSON.stringify({ private: true, type: "module", scripts: { test: "node -e process.exit(1)" } }));
  ok.p.commit("main breaks npm test after the verified commit");
  ok.p.git("checkout", "-q", "release");
  ok.p.git("merge", "-q", "--no-edit", "main");
  const later = ok.p.gate();
  assert.ok(!later.codes.includes("RELEASE_TESTS_FAILED"), later.out);
});

test("[check.publish-permission.scope-exact] an answer authorizes exactly the scope, task or round it names, never one whose name is part of a longer one or a release of another kind: release-0-2-10, product-release-0-2-1 or v0.2.10 authorize no release-0-2-1, v0.2.1 no product-release-0-2-1, task-10 no task-1, statement-10 no statement-1; each named whole, or a protocol release by its tag, does", () => {
  const entry = (question, meaning) => ({ number: 70, question, options: [{ key: "a", meaning }], answer: { by: "owner", date: "2026-12-01", option: "a" } });
  const pub = (question, task) => answerWrong({ entry: entry(question, "publish"), task, hash: "", kind: "publish", round: null });
  const no = (why, label) => assert.ok(why, label);
  const yes = (why, label) => assert.equal(why, null, label);
  for (const [q, scope] of [
    ["Publish release-0-2-10?", "release-0-2-1"],
    ["Publish product-release-0-2-1?", "release-0-2-1"],
    ["Publish the tag v0.2.10?", "release-0-2-1"],
    ["Publish the tag v0.2.1?", "product-release-0-2-1"],
    ["Publish release-0-2-1-rc?", "release-0-2-1"],
    ["Publish xrelease-0-2-1?", "release-0-2-1"],
    ["Publish the work of goal-two?", "goal"],
  ])
    no(pub(q, scope), `${q} → ${scope}`);
  for (const [q, scope] of [
    ["Publish release-0-2-1?", "release-0-2-1"],
    ["Publish the tag v0.2.1?", "release-0-2-1"],
    ["Publish product-release-0-2-1, the product's?", "product-release-0-2-1"],
    ["Publish the work of goal (all of it)?", "goal"],
  ])
    yes(pub(q, scope), `${q} → ${scope}`);
  const hash = "a".repeat(64);
  no(answerWrong({ entry: entry(`Approve task-10, version ${hash.slice(0, 12)}?`, "approve"), task: "task-1", hash, kind: "approval", round: null }), "task-10 → task-1");
  yes(answerWrong({ entry: entry(`Approve task-1, version ${hash.slice(0, 12)}?`, "approve"), task: "task-1", hash, kind: "approval", round: null }), "task-1");
  no(answerWrong({ entry: entry("Close the gate of t statement-10?", "answer"), task: "t", hash, kind: "gate", round: "statement-1" }), "statement-10 → statement-1");
  yes(answerWrong({ entry: entry("Close the gate of t statement-1?", "answer"), task: "t", hash, kind: "gate", round: "statement-1" }), "statement-1");
});

test("[check.merge-gate.judged-records-pr] a pull request of judged records passes only with the permission of a release not yet on the base: the permission of a protocol release or a product release already recorded on the base is RELEASE_UNPERMITTED, that of the next one passes", () => {
  const run = (setup, scope) => {
    const p = fromBase();
    p.git("checkout", "-q", "main");
    setup(p);
    p.git("checkout", "-q", "-B", "release", "main");
    JUDGED.forEach((x, i) => judgedRecord(p, x, p.git("rev-parse", "main"), i));
    permit(p, scope, 65);
    p.commit("the records of a judged run and a permission");
    return p.gate();
  };
  const protocolOnBase = (p) => {
    entryTo(p, "0.2.0");
    p.commit("v0.2.0 on main");
  };
  const productOnBase = (p) => {
    productRecord(p, "1.0.0", "product/releases");
    p.commit("product 1.0.0 on main");
  };
  assert.ok(run(protocolOnBase, "release-0-2-0").codes.includes("RELEASE_UNPERMITTED"));
  assert.ok(run(productOnBase, "product-release-1-0-0").codes.includes("RELEASE_UNPERMITTED"));
  assert.deepEqual(run(protocolOnBase, "release-0-3-0").codes, []);
  assert.deepEqual(run(productOnBase, "product-release-1-1-0").codes, []);
});

// ── The evidence a release consumes, and the publication (items 2 to 4) ─────────────────────────────────

// A record of a judged run, which names a commit of this repository's history, stays out of every copy.
const judgedRecordOf = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));
// The templates at the root, with action.close implemented and tested and a directory of verdicts, so that its
// check of run can be put off; with example, a copy of the example beside it, without its records of judged runs
// and of releases; the tool; and a package whose npm test passes. Its main is the first commit.
const CLOSE_TEST = `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { close } from "../src/thing.mjs";\ntest("[check.thing.close] its owner closes an open thing", () => assert.equal(close({ state: "open" }).state, "closed"));\n`;
const RUN_CHECK = "check.thing.close-is-clear";
function evidenceRepo({ example = false, cfg = () => {} } = {}) {
  const dir = temp("ont-evidence-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  if (example) cpSync(join(TOP, "example"), join(dir, "example"), { recursive: true, filter: (src) => !judgedRecordOf(src) && !src.includes(join("example", "releases")) });
  const p = helpers(dir);
  if (example) p.config((c) => delete c.releases, "example/ont.config.json");
  p.put("ontology.md", p.read("ontology.md").replace("| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n", "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n| `action.close`, `field.thing.state` | `src/thing.mjs` | |\n"));
  p.put("src/thing.mjs", "// ont: action.close, field.thing.state\nexport const close = (thing) => ({ ...thing, state: \"closed\" });\n");
  p.put("e2e/close.test.mjs", CLOSE_TEST);
  p.put("package.json", JSON.stringify({ private: true, type: "module", scripts: { test: "node -e 0", "test:audit": "node -e 0" } }));
  p.config((c) => {
    Object.assign(c, { verdicts: { dir: "verify/runs" }, taskRecords: { dir: "reviews/tasks" }, records: { latinOnly: true } });
    cfg(c);
  });
  p.put("reviews/tasks/.keep", "");
  p.git("init", "-q", "-b", "main");
  p.commit("main");
  return p;
}
// A pass of a listed check by the writer's table: a check of run shows its run, its way, product, and the place of
// its evidence outside the repository (D-240); any other check is read.
const passRow = (c) => (c.proof === "run" ? `| ${c.id} | pass | the run log of ${c.id}, 2026-12-03, kept outside | | product |` : `| ${c.id} | pass | read the change |`);
// The check of run of action.close put off: a change of its definition, regenerated, and the writer's table of
// the change with the check given not run, then committed.
function putOff(p) {
  const from = p.git("rev-parse", "HEAD");
  p.put("ontology.md", p.read("ontology.md").replace("Close a thing. It cannot be reopened.", "Close a thing; it cannot be reopened."));
  for (const g of ["gen-glossary.mjs", "gen-contracts.mjs", "gen-reference.mjs"]) {
    const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check", g), "--config", join(p.dir, "ont.config.json")], { cwd: p.dir, encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  }
  p.commit("the definition of the action");
  const r = p.tool("ont-check.mjs", ["--review", from, "--json"]);
  const checks = JSON.parse(r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks;
  const listed = checks.map((c) => c.id);
  assert.ok(listed.includes(RUN_CHECK), listed.join(", "));
  const rows = checks.map((c) => (c.id === RUN_CHECK ? `| ${c.id} | not run | no product to run it on yet |` : passRow(c)));
  const w = p.tool("ont-check.mjs", ["--review", from, "--record", writeFile(`By: reviewer (other)\n\n${rows.join("\n")}\n`, "table.md")]);
  assert.match(w.out, /^RECORDED /m, w.out);
  return p.commit("the check of run put off");
}
// A judged run of the example's suite with a judge that passes everything, and its records by the writer.
function judgedRun(p) {
  const judge = join(temp("ont-judge-"), "judge.mjs");
  writeFileSync(judge, 'process.stdin.resume(); process.stdin.on("end", () => console.log("PASS the output shows it"));\n');
  const env = { JUDGE: `${process.execPath} ${judge}`, JUDGE_VERDICTS: temp("ont-verdicts-"), JUDGE_SCREENS: temp("ont-screens-") };
  const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), "--suite", "example/judged"], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  const w = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), "record", "--suite", "example/judged", "--config", "example/ont.config.json"], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
  assert.equal(w.status, 0, `${w.stdout}${w.stderr}`);
}
// The owner's permission of a scope, as approve.mjs writes it, sealed, committed (D-260).
let permits = 0;
const permitSealed = (p, scope) => {
  const time = `2026-11-30T11:${String(10 + (permits % 50)).padStart(2, "0")}:${String(permits++ % 60).padStart(2, "0")}Z`;
  p.put(`reviews/tasks/${time.replace(/[-:]/g, "")}-${scope}-publish.md`, sealed(`Record: approval\nKind: publish\nScope: ${scope}\nBy: owner\nQuestion: 70\nSource: question 70, answered 2026-11-30, option a, publish: "yes" (translated from Russian)\nTime: ${time}\n`));
  return p.commit(`the permission of ${scope}`);
};
const release = (p, ...a) => {
  const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/release.mjs"), ...a], { cwd: p.dir, encoding: "utf8", env: GIT_ENV });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const tagOf = (dir, tag) => spawnSync("git", ["-C", dir, "rev-parse", "-q", "--verify", `refs/tags/${tag}^{commit}`], { encoding: "utf8" }).stdout.trim();

test("[check.protocol-release.publish-tags] a pending entry with fresh records of judged runs of its verified commit, no check of run due and the owner's permission of its release is tagged by --publish on its release commit and pushed; the check then names no pending entry", () => {
  const p = evidenceRepo({ example: true, cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json", "example/ont.config.json"] }) });
  judgedRun(p);
  p.commit("the records of the judged run");
  const verified = p.git("rev-parse", "HEAD");
  const prep = release(p, "0.2.0");
  assert.equal(prep.code, 0, prep.out);
  p.git("merge", "-q", "--no-ff", "--no-edit", "release/v0.2.0");
  const merge = p.git("rev-parse", "HEAD");
  let c = p.tool("ont-check.mjs", []);
  assert.equal(c.code, 0, c.out);
  assert.match(c.out, /releases of the protocol pending publication[^\n]*\n {2}v0\.2\.0 · verified/);
  permitSealed(p, "release-0-2-0");
  const remote = temp("ont-remote-");
  spawnSync("git", ["init", "-q", "--bare", remote]);
  const r = release(p, "--publish", "--remote", remote);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^PUBLISHED v0\.2\.0: tagged the release commit/m);
  const tagged = tagOf(p.dir, "v0.2.0");
  // The branch of the pull request is the release commit and, after it, the record of the run of its checks
  // alone (ent.release-run, D-261); the tag is on the release commit.
  assert.equal(tagged, p.git("rev-parse", `${merge}^2^`));
  assert.match(p.git("diff", "--name-only", `${merge}^2^`, `${merge}^2`), /^reviews\/tasks\/\d{8}T\d{6}Z-release-run\.md$/);
  assert.equal(p.git("rev-parse", `${tagged}^`), verified);
  assert.equal(p.git("cat-file", "-t", "refs/tags/v0.2.0"), "tag");
  assert.equal(tagOf(remote, "v0.2.0"), tagged);
  c = p.tool("ont-check.mjs", []);
  assert.equal(c.code, 0, c.out);
  assert.doesNotMatch(c.out, /pending publication/);
  // A second run finds nothing pending.
  assert.match(release(p, "--publish").out, /^PUBLISHED nothing/m);
});

test("[check.protocol-release.publish-refuses] --publish refuses a pending entry with no permission, with the permission of the goal or of another version, with a check of run due, with no record of a judged run, and on a branch other than main; no tag is made", () => {
  const p = evidenceRepo({ example: true, cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json", "example/ont.config.json"] }) });
  // A pending entry whose verified commit has no record of a judged run.
  const bare = p.git("rev-parse", "HEAD");
  p.put("releases.md", appendEntry(null, { version: "0.2.0", date: "2026-11-30", verified: bare }));
  p.commit("Release v0.2.0");
  ranOn(p, "0.2.0", bare);
  const publish = () => release(p, "--publish");
  let r = publish();
  assert.match(r.out, /RELEASE_UNPERMITTED · v0\.2\.0: main's records hold no permission of the owner to publish release-0-2-0/);
  permitSealed(p, "g");
  permitSealed(p, "release-0-3-0");
  assert.match(publish().out, /RELEASE_UNPERMITTED/);
  permitSealed(p, "release-0-2-0");
  r = publish();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ERROR · RELEASE_JUDGED_MISSING · v0\.2\.0 at its verified commit/);
  // The full check refuses it with the same code, and only it.
  const c = p.tool("ont-check.mjs", []);
  assert.deepEqual(checkCodes(c.out), ["RELEASE_JUDGED_MISSING"], c.out);
  // A check of run put off before the verified commit.
  const q = evidenceRepo({ cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json"] }) });
  const due = putOff(q);
  q.put("releases.md", appendEntry(null, { version: "0.2.0", date: "2026-11-30", verified: due }));
  q.commit("Release v0.2.0");
  ranOn(q, "0.2.0", due);
  permitSealed(q, "release-0-2-0");
  r = release(q, "--publish");
  assert.match(r.out, new RegExp(`ERROR · RELEASE_RUN_DUE · v0\\.2\\.0 at its verified commit [^\\n]*${RUN_CHECK.replace(/\./g, "\\.")}`));
  assert.deepEqual(checkCodes(q.tool("ont-check.mjs", []).out), ["RELEASE_RUN_DUE"]);
  // On a branch other than main.
  q.git("checkout", "-q", "-b", "other");
  q.put("notes.md", "a branch\n");
  q.commit("a branch");
  assert.match(release(q, "--publish").out, /is not the tip of main[^\n]*: the publication runs on main alone; no tag/);
  assert.equal(tagOf(p.dir, "v0.2.0"), "");
  assert.equal(tagOf(q.dir, "v0.2.0"), "");
});

test("[check.protocol-release.publish-current-debt] --publish refuses a pending entry when a check of run falls due on main after its verified commit, RELEASE_RUN_DUE at main's tip, and tags nothing; a not-applicable with its reason given since clears it, and the entry is tagged; the check of main still names the entry pending, never an error", () => {
  const q = evidenceRepo({ cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json"] }) });
  const verified = q.git("rev-parse", "HEAD");
  const prep = release(q, "0.2.0");
  assert.equal(prep.code, 0, prep.out);
  q.git("merge", "-q", "--no-ff", "--no-edit", "release/v0.2.0");
  permitSealed(q, "release-0-2-0");
  // The check of run put off on main after the entry merged.
  const from = q.git("rev-parse", "HEAD");
  putOff(q);
  let r = release(q, "--publish");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`ERROR · RELEASE_RUN_DUE · v0\\.2\\.0 at main's tip [0-9a-f]{7}[^\\n]*${RUN_CHECK.replace(/\./g, "\\.")}`));
  assert.equal(tagOf(q.dir, "v0.2.0"), "");
  // Each step of the workflow alone refuses it too: the checks without the key, and the tag after them.
  assert.match(release(q, "--publish", "--checks-only").out, /RELEASE_RUN_DUE/);
  assert.match(release(q, "--publish", "--tag-only", "--checked", q.git("rev-parse", "HEAD")).out, /RELEASE_RUN_DUE/);
  assert.equal(tagOf(q.dir, "v0.2.0"), "");
  // The verified commit itself owes nothing: the full check names the entry pending.
  assert.match(q.tool("ont-check.mjs", []).out, /pending publication/);
  // A not-applicable with its reason clears the check of run.
  const checks = JSON.parse(q.tool("ont-check.mjs", ["--review", from, "--json"]).out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks;
  const rows = checks.map((c) => (c.id === RUN_CHECK ? `| ${c.id} | not applicable | the wording changed, not the behaviour |` : passRow(c)));
  const w = q.tool("ont-check.mjs", ["--review", from, "--record", writeFile(`By: reviewer (other)\n\n${rows.join("\n")}\n`, "table.md")]);
  assert.match(w.out, /^RECORDED /m, w.out);
  q.commit("the check of run not applicable");
  r = release(q, "--publish");
  assert.equal(r.code, 0, r.out);
  assert.equal(q.git("rev-parse", `${tagOf(q.dir, "v0.2.0")}^`), verified);
});

test("[check.protocol-release.publish-without-credentials] the checks of the publication see no credential: --publish and --checks-only run npm test with no deploy key, command of SSH, agent or token in its environment, and --checks-only tags nothing; --tag-only runs no test and no check, tags only the commit --checked names as HEAD, and refuses another", () => {
  const p = evidenceRepo({ cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json"] }) });
  const seen = join(temp("ont-seen-"), "env.json");
  p.put("package.json", JSON.stringify({ private: true, scripts: { test: `node -e "require('fs').writeFileSync(${JSON.stringify(seen).replace(/"/g, "'")}, JSON.stringify(process.env))"`, "test:audit": "node -e 0" } }));
  p.commit("npm test that keeps what it saw");
  const prep = release(p, "0.2.0");
  assert.equal(prep.code, 0, prep.out);
  rmSync(seen, { force: true });
  p.git("merge", "-q", "--no-ff", "--no-edit", "release/v0.2.0");
  permitSealed(p, "release-0-2-0");
  const head = p.git("rev-parse", "HEAD");
  const secret = { RELEASE_KEY: "a key", RELEASE_DEPLOY_KEY: "a key", GIT_SSH_COMMAND: "ssh -i /a/key", SSH_AUTH_SOCK: "/an/agent", GH_TOKEN: "a token", GITHUB_TOKEN: "a token" };
  const withEnv = (...a) => {
    const r = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/release.mjs"), ...a], { cwd: p.dir, encoding: "utf8", env: { ...GIT_ENV, ...secret } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  let r = withEnv("--publish", "--checks-only");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`^CHECKED v0\\.2\\.0 on ${head.slice(0, 7)}`, "m"));
  assert.equal(tagOf(p.dir, "v0.2.0"), "");
  const env = JSON.parse(readFileSync(seen, "utf8"));
  for (const k of Object.keys(secret)) assert.equal(env[k], undefined, k);
  // The tag alone: another commit named is refused; HEAD's is tagged with no run of npm test.
  rmSync(seen, { force: true });
  r = withEnv("--publish", "--tag-only", "--checked", p.git("rev-parse", "HEAD~1"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /is not the commit the checks ran on/);
  r = withEnv("--publish", "--tag-only");
  assert.equal(r.code, 1, r.out);
  r = withEnv("--publish", "--tag-only", "--checked", head);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^PUBLISHED v0\.2\.0/m);
  assert.ok(!existsSync(seen), "--tag-only ran npm test");
  // The whole --publish too keeps the credentials from npm test.
  const q = evidenceRepo({ cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json"] }) });
  q.put("package.json", p.read("package.json"));
  q.commit("npm test that keeps what it saw");
  assert.equal(release(q, "0.2.0").code, 0);
  q.git("merge", "-q", "--no-ff", "--no-edit", "release/v0.2.0");
  permitSealed(q, "release-0-2-0");
  rmSync(seen, { force: true });
  const all = spawnSync(process.execPath, [join(q.dir, "tools/ont-check/release.mjs"), "--publish"], { cwd: q.dir, encoding: "utf8", env: { ...GIT_ENV, ...secret } });
  assert.equal(all.status, 0, `${all.stdout}${all.stderr}`);
  const seenAll = JSON.parse(readFileSync(seen, "utf8"));
  for (const k of Object.keys(secret)) assert.equal(seenAll[k], undefined, k);
});

test("[check.merge-gate.judged-records-pr] from a main with no record: a judged run, its records by the writer, their pull request alone passes the guard and merges, and an entry verified on that main passes the check; the same entry without that pull request is refused with RELEASE_JUDGED_MISSING", () => {
  const p = evidenceRepo({
    example: true,
    cfg: (c) =>
      Object.assign(c, {
        protocolReleases: { file: "releases.md", evidence: ["example/ont.config.json"] },
        reviewRounds: { dir: "reviews/rounds" },
        records: { latinOnly: true, sealsFrom: true },
        mergeGate: { paths: [".github/", "tools/ont-check/"], rules: ".github/merge-gate.json", taskState: true, verdicts: true, releases: true, products: ["example/ont.config.json"] },
        goals: { g: ["t"] },
      }),
  });
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  p.put("reviews/rounds/.keep", "");
  p.commit("the gate");
  permitSealed(p, "release-0-2-0");
  const before = p.git("rev-parse", "HEAD");
  // The judged run on main, its records on a branch of records alone.
  p.git("checkout", "-q", "-b", "records");
  judgedRun(p);
  p.commit("the records of the judged run");
  const g = p.gate();
  assert.deepEqual(g.codes, [], g.out);
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--no-ff", "--no-edit", "records");
  // The pull request of the entry on this main: the check of the entry passes.
  const entryOn = (verified, branch) => {
    p.git("checkout", "-q", "-b", branch, verified);
    p.put("releases.md", appendEntry(null, { version: "0.2.0", date: "2026-11-30", verified }));
    p.commit("Release v0.2.0");
    const c = p.tool("ont-check.mjs", []);
    p.git("checkout", "-q", "main");
    return c;
  };
  const ok = entryOn(p.git("rev-parse", "main"), "entry");
  assert.deepEqual(checkCodes(ok.out), [], ok.out);
  const without = entryOn(before, "entry-before");
  assert.deepEqual(checkCodes(without.out), ["RELEASE_JUDGED_MISSING"], without.out);
});

// A product made of the templates, its releases with the rule of evidence, so that a check of run can be put off.
const productOf = () => {
  const p = evidenceRepo({ cfg: (c) => (c.releases = { dir: "releases", pin: "tools/ont-check/approach.json", evidence: true }) });
  return p;
};
const productRelease = (p, version, ...a) => release(p, "--product", version, "--config", join(p.dir, "ont.config.json"), ...a);

test("[check.product-release.evidence-snapshot] a release written with its evidence stays intact and verified after a check of run is put off and merged, since its evidence is read at its commit; a new release is refused with RELEASE_RUN_DUE; a record whose lines Evidence: are not the evidence at its commit is not intact; the example's record written before the rule is intact by the earlier rules", () => {
  const p = productOf();
  const r1 = productRelease(p, "1.0.0");
  assert.equal(r1.code, 0, r1.out);
  assert.match(p.read("releases/1.0.0.md"), /^Evidence:\n- runs due · none$/m);
  p.commit("the release 1.0.0");
  putOff(p);
  const c = p.tool("ont-check.mjs", []);
  assert.deepEqual(checkCodes(c.out), [], c.out);
  assert.doesNotMatch(c.out, /records of releases and deployments that do not hold/);
  const v = release(p, "--verify", "1.0.0", "--config", join(p.dir, "ont.config.json"));
  assert.equal(v.code, 0, v.out);
  const r2 = productRelease(p, "1.1.0");
  assert.equal(r2.code, 1, r2.out);
  assert.match(r2.out, new RegExp(`ERROR · RELEASE_RUN_DUE · release 1\\.1\\.0 at [0-9a-f]{7}: checks of run due: ont\\.config\\.json: ${RUN_CHECK.replace(/\./g, "\\.")}`));
  assert.ok(!existsSync(join(p.dir, "releases/1.1.0.md")));
  // A record by hand whose lines Evidence: name a record the commit does not hold.
  p.put("releases/1.0.0.md", p.read("releases/1.0.0.md").replace("- runs due · none", "- judged check.thing.close · 20261130T000000Z-check.thing.close-abcd.md\n- runs due · none"));
  const broken = p.tool("ont-check.mjs", []);
  assert.match(broken.out, /1\.0\.0\.md: the lines Evidence: [^\n]* are not the evidence at its commit/);
  // The example's record before the rule: intact by the earlier rules in this repository.
  const ex = spawnSync(process.execPath, ["-e", `import(${JSON.stringify(join(TOOLS, "releases.mjs"))}).then((m) => { const { releases, deployments } = m.parseProductRecords(${JSON.stringify(join(TOP, "example/releases"))}); console.log(JSON.stringify(m.productReleaseProblems({ top: ${JSON.stringify(TOP)}, cfgRel: "example/ont.config.json", releases, deployments }))); })`], { encoding: "utf8", env: GIT_ENV });
  assert.equal(ex.stdout.trim(), "[]", ex.stderr);
  assert.match(readFileSync(join(TOP, "example/releases/1.0.0.md"), "utf8"), /suite judged · skipped/);
});

// The example as a product beside the templates, its releases with the rule of evidence.
const exampleProduct = () => {
  const p = evidenceRepo({ example: true });
  p.config((c) => (c.releases = { dir: "releases", pin: "../tools/ont-check/approach.json", evidence: true }), "example/ont.config.json");
  p.commit("the example's releases under the rule");
  return p;
};
const exampleRelease = (p, ...a) => release(p, ...a, "--config", join(p.dir, "example/ont.config.json"));

test("[check.product-release.evidence-consumed] a release whose judged suite is skipped is refused with RELEASE_JUDGED_MISSING with no record of a judged run, with records of another commit and a change since, with one missing or with a broken seal; a check of run put off or carried refuses it with RELEASE_RUN_DUE, and a not-applicable with its reason clears it", async () => {
  const { releaseEvidence } = await import("../releases.mjs");
  const p = exampleProduct();
  const r = exampleRelease(p, "--product", "1.1.0");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ERROR · RELEASE_JUDGED_MISSING · release 1\.1\.0 at [0-9a-f]{7}: [^\n]*check\.member\.limit-refusal-explained: no record of a judged run/);
  assert.ok(!existsSync(join(p.dir, "example/releases/1.1.0.md")));
  // The evidence by the one function the release reads it with, at each commit.
  judgedRun(p);
  const fresh = p.commit("the records of the judged run");
  const at = (commit) => releaseEvidence({ top: p.dir, commit, configs: ["example/ont.config.json"] });
  assert.deepEqual(at(fresh).missing, []);
  assert.equal(at(fresh).records.length, 5);
  p.put("example/README.md", `${p.read("example/README.md")}\nchanged\n`);
  const later = p.commit("a change outside the records");
  assert.match(at(later).missing.join("\n"), /is of the commit [0-9a-f]{12}, and files outside the records changed from it/);
  const runs = join(p.dir, "example/verify/runs");
  const one = readdirSync(runs).find((f) => f.includes("check.screens.loans-empty"));
  const text = readFileSync(join(runs, one), "utf8");
  rmSync(join(runs, one));
  const missingOne = p.commit("one record removed");
  assert.match(at(missingOne).missing.join("\n"), /check\.screens\.loans-empty: no record of a judged run/);
  writeFileSync(join(runs, one), text.replace("Verdict: pass", "Verdict: pass "));
  const broken = p.commit("a broken seal");
  assert.match(at(broken).missing.join("\n"), /check\.screens\.loans-empty: [^\n]* has no valid seal/);
  // A check of run put off, carried, then not applicable, on a product of the templates.
  const q = productOf();
  const due = putOff(q);
  assert.match(productRelease(q, "1.0.0").out, /RELEASE_RUN_DUE · release 1\.0\.0[^\n]*check\.thing\.close-is-clear/);
  const notRun = readdirSync(join(q.dir, "verify/runs")).find((f) => f.includes(RUN_CHECK));
  // A change of the code of the action, which lists its check of run, carried from the record put off: the
  // ontology it read is unchanged since.
  q.put("src/thing.mjs", `${q.read("src/thing.mjs")}// closed things stay closed\n`);
  q.commit("a change of the code of the action");
  const table = (rows) => q.tool("ont-check.mjs", ["--review", due, "--record", writeFile(`By: reviewer (other)\n\n${rows}\n`, "table.md")]);
  const listed = (from) => JSON.parse(q.tool("ont-check.mjs", ["--review", from, "--json"]).out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks;
  const rowsOf = (from, verdict, evidence) => listed(from).map((c) => (c.id === RUN_CHECK ? `| ${c.id} | ${verdict} | ${evidence} |` : passRow(c))).join("\n");
  // A carry of the record put off, by the writer, on the change after it: the check stays due.
  const carried = table(rowsOf(due, "carried", `${notRun} · ontology.md`));
  assert.match(carried.out, /^RECORDED [^\n]*1 carried/m, carried.out);
  q.commit("the carry");
  assert.match(productRelease(q, "1.0.0").out, /RELEASE_RUN_DUE/);
  // A not-applicable with its reason, on the next change of the code, clears it.
  const head = q.git("rev-parse", "HEAD");
  q.put("src/thing.mjs", `${q.read("src/thing.mjs")}// and stay so\n`);
  q.commit("another change of the code of the action");
  assert.ok(listed(head).some((c) => c.id === RUN_CHECK), listed(head).map((c) => c.id).join(", "));
  const na = q.tool("ont-check.mjs", ["--review", head, "--record", writeFile(`By: reviewer (other)\n\n${rowsOf(head, "not applicable", "the product has no screen of closing yet")}\n`, "table.md")]);
  assert.match(na.out, /^RECORDED \d+ verdicts/m, na.out);
  q.commit("not applicable");
  const ok = productRelease(q, "1.0.0");
  assert.equal(ok.code, 0, ok.out);
});

test("[check.product-release.traces] the release of a commit that breaks a trace is refused and writes no record; --verify refuses an intact record of that commit, naming the failing trace, and verifies the record the action wrote on the commit before by running that commit", () => {
  const p = exampleProduct();
  judgedRun(p);
  const c1 = p.commit("C1 and the records of its judged run");
  const r1 = exampleRelease(p, "--product", "1.1.0");
  assert.equal(r1.code, 0, r1.out);
  assert.match(p.read("example/releases/1.1.0.md"), /^Evidence:\n(- judged check\.[a-z.-]+ · \S+\n){5}- runs due · none$/m);
  p.commit("the release of C1");
  // C2 breaks a trace: the formal form of the loan period says 22 days where its traces expect 21.
  p.put("example/ontology.md", p.read("example/ontology.md").replace("rule.loan-period = 21 days", "rule.loan-period = 22 days"));
  p.commit("C2 breaks a trace");
  judgedRun(p);
  const c2 = p.commit("the records of the judged run of C2");
  const r2 = exampleRelease(p, "--product", "1.2.0");
  assert.equal(r2.code, 1, r2.out);
  assert.match(r2.out, /^ERROR · ont-check failed[^\n]* on [0-9a-f]{7}; no record written/m);
  assert.match(r2.out, /traces that do not hold on the oracle[^\n]*\n {2}check\.loan\.due-in-21-days/);
  assert.ok(!existsSync(join(p.dir, "example/releases/1.2.0.md")));
  // A record of C2 made by the function the action writes with, whole: its checks as the run gives them on C1,
  // its evidence the evidence at C2.
  const own = p.read("example/releases/1.1.0.md");
  p.put("example/releases/1.2.0.md", own.replace("Version: 1.1.0", "Version: 1.2.0").replace(`Commit: ${c1}`, `Commit: ${c2}`).replace(`Tool: ${c1}`, `Tool: ${c2}`).replace(/^Evidence:[\s\S]*$/m, ""));
  const ev = spawnSync(process.execPath, ["-e", `import(${JSON.stringify(join(TOOLS, "releases.mjs"))}).then((m) => { const ev = m.releaseEvidence({ top: ${JSON.stringify(p.dir)}, commit: ${JSON.stringify(c2)}, configs: ["example/ont.config.json"], judged: (s) => s.name === "judged" }); console.log(JSON.stringify(m.evidenceLines(ev))); })`], { encoding: "utf8", env: GIT_ENV });
  const whole = `${p.read("example/releases/1.2.0.md").replace(/\n+$/, "\n")}Evidence:\n${JSON.parse(ev.stdout).map((l) => `- ${l}`).join("\n")}\n`;
  // Sealed again, as release.mjs --product seals what it writes (D-261).
  p.put("example/releases/1.2.0.md", sealed(whole.split("\n").slice(1).join("\n")));
  p.commit("a record of C2, whole");
  const v2 = exampleRelease(p, "--verify", "1.2.0");
  assert.equal(v2.code, 1, v2.out);
  assert.doesNotMatch(v2.out, /is not intact/);
  assert.match(v2.out, /release 1\.2\.0 is not verified on [0-9a-f]{7}: the run gave ont-check · fail/);
  assert.match(v2.out, /check\.loan\.due-in-21-days|traces that do not hold on the oracle/);
  const v1 = exampleRelease(p, "--verify", "1.1.0");
  assert.equal(v1.code, 0, v1.out);
  assert.match(v1.out, new RegExp(`^VERIFIED 1\\.1\\.0: [^\\n]* on ${c1.slice(0, 7)}`, "m"));
});

test("[check.product-release.review-route] --review lists the check of the verification of a release for a changed record of a product's release", () => {
  const p = evidenceRepo({ cfg: (c) => (c.releases = { dir: "releases", pin: "tools/ont-check/approach.json" }) });
  p.put("releases/1.0.0.md", "Version: 1.0.0\n");
  const r = p.tool("ont-check.mjs", ["--review", "main", "--json"]);
  const listed = JSON.parse(r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks.map((c) => c.id);
  assert.ok(listed.includes("check.product-release.verified-by-reviewer"), listed.join(", "));
  // Another file of the directory, a deployment's, is no record of a release.
  rmSync(join(p.dir, "releases/1.0.0.md"));
  p.put("releases/production-2026-11-30.md", "Release: 1.0.0\nEnvironment: production\nTime: 2026-11-30T10:00:00Z\n");
  const d = p.tool("ont-check.mjs", ["--review", "main", "--json"]);
  assert.ok(!JSON.parse(d.out.split("\n").find((l) => l.startsWith("REVIEW_JSON ")).slice(12)).checks.some((c) => c.id === "check.product-release.verified-by-reviewer"));
});

test("[check.merge-gate.release-commit-in-pr] an entry passes only with its release commit, the child of its verified commit that adds only the entry: the entry and its permission in one commit, and the entry on another parent than the commit it names, are RELEASE_ENTRY_WRONG; such an entry merged anyway fails the full check of main", () => {
  const refused = (p) => {
    const g = p.gate();
    assert.ok(g.codes.includes("RELEASE_ENTRY_WRONG"), g.out);
    assert.match(g.out, /no release commit/);
    return g;
  };
  // The entry and its permission in one commit, a child of the verified commit that changes two files.
  const together = fromBase();
  entryTo(together, "0.2.0");
  permit(together, "release-0-2-0", 61);
  together.commit("Release v0.2.0 with its permission");
  refused(together);
  // The entry on another parent: it names main's parent as its verified commit.
  const other = fromBase();
  other.git("checkout", "-q", "main");
  other.put("docs/more.md", "a line of main\n");
  other.commit("main moves on");
  other.git("checkout", "-q", "-B", "release", "main");
  entryTo(other, "0.2.0", other.git("rev-parse", "main~1"));
  other.commit("Release v0.2.0 of main's parent");
  permit(other, "release-0-2-0", 61);
  other.commit("its permission");
  refused(other);
  // Merged anyway: the full check of main names the entry that cannot be published.
  other.git("checkout", "-q", "main");
  other.git("merge", "-q", "--no-ff", "--no-edit", "release");
  const c = other.tool("ont-check.mjs", []);
  assert.ok(checkCodes(c.out).includes("RELEASE_ENTRY_WRONG"), c.out);
  assert.match(c.out, /v0\.2\.0[^\n]*no release commit/);
});

test("[check.protocol-release.admission-debt] one function holds a release by a check of run due on main after its commit, at every point that admits or publishes one: the guard of the pull request of a new entry, the full check given the base of that pull request, release.mjs --product of an earlier commit, and --publish, --checks-only and --tag-only; the full check of main without a base names an entry already merged pending, its tag held, never an error", () => {
  const p = evidenceRepo({
    cfg: (c) =>
      Object.assign(c, {
        protocolReleases: { file: "releases.md", evidence: ["ont.config.json"] },
        reviewRounds: { dir: "reviews/rounds" },
        records: { latinOnly: true, sealsFrom: true },
        mergeGate: { paths: [".github/", "tools/ont-check/"], rules: ".github/merge-gate.json", taskState: true, verdicts: true, releases: true, products: [] },
        goals: { g: ["t"] },
      }),
  });
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  p.put("reviews/rounds/.keep", "");
  p.commit("the gate");
  permitSealed(p, "release-0-2-0");
  const verified = p.git("rev-parse", "HEAD");
  // main owes a check of run after the verified commit.
  putOff(p);
  // The pull request of a new entry verified before the deferral, on its release commit, updated with main.
  p.git("checkout", "-q", "-b", "entry", verified);
  p.put("releases.md", appendEntry(null, { version: "0.2.0", date: "2026-12-01", verified }));
  p.commit("Release v0.2.0");
  ranOn(p, "0.2.0", verified);
  p.git("merge", "-q", "--no-edit", "main");
  const g = p.gate();
  assert.ok(g.codes.includes("RELEASE_RUN_DUE"), g.out);
  const withBase = p.tool("ont-check.mjs", ["--base", "main"]);
  assert.ok(checkCodes(withBase.out).includes("RELEASE_RUN_DUE"), withBase.out);
  // Merged anyway: on main, with no base, the entry is pending and its tag held, no error of it.
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--no-ff", "--no-edit", "entry");
  const onMain = p.tool("ont-check.mjs", []);
  assert.ok(!checkCodes(onMain.out).includes("RELEASE_RUN_DUE"), onMain.out);
  assert.match(onMain.out, /pending publication[\s\S]*v0\.2\.0/);
  assert.match(onMain.out, /tag held[^\n]*\n {2}v0\.2\.0/);
  for (const a of [["--publish"], ["--publish", "--checks-only"], ["--publish", "--tag-only", "--checked", p.git("rev-parse", "HEAD")]]) assert.match(release(p, ...a).out, /RELEASE_RUN_DUE/, a.join(" "));
  // A product's release of a commit before a deferral, written after it.
  const q = productOf();
  const before = q.git("rev-parse", "HEAD");
  putOff(q);
  const r = productRelease(q, "1.0.0", "--commit", before);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /RELEASE_RUN_DUE/);
});

test("[check.merge-gate.rules-in-force] a ruleset main's file has and GitHub lacks is the step of switching it on only while the merge that added it is main's tip: after a later commit on main, a record or a change of the rule file that keeps it, its removal on GitHub is the question of a rules drift", () => {
  const p = rulesRepo();
  const withoutTags = ghStub(githubAnswers(() => {}, (({ tagRuleset, ...r }) => r)(RULES)));
  p.git("checkout", "-q", "-b", "task");
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  p.commit("the tag ruleset");
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--no-ff", "--no-edit", "task");
  assert.match(taskNextOf(p, withoutTags).next, /^switch the gate on/);
  // A record merged after the switch-on, then the tag ruleset removed on GitHub.
  p.put("reviews/tasks/notes.md", "a record\n");
  p.commit("a record after the switch-on");
  let s = taskNextOf(p, withoutTags);
  assert.doesNotMatch(s.next, /switch the gate on/, s.out);
  assert.match(s.next, /the rules of main on GitHub differ from the rule file: a question to the owner[^\n]*release tags/, s.out);
  // A later change of the rule file that keeps the tag ruleset: its removal is a drift too.
  const q = rulesRepo();
  q.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  q.commit("the tag ruleset");
  q.put(".github/merge-gate.json", JSON.stringify({ ...RULES, note: "a later change" }, null, 2));
  q.commit("a later change of the rule file");
  s = taskNextOf(q, withoutTags);
  assert.doesNotMatch(s.next, /switch the gate on/, s.out);
});

test("[check.decision.log-supersedes-whole] no file of the tool, of the workflows, of the templates or of the pages cites an entry that an entry from D-260 on supersedes for a rule in force: each such citation points to the entry that restates the rule, and only a line that says the entry was superseded, restated or replaced names it, as history", () => {
  const log = logEntries(readFileSync(join(TOP, "decisions.md"), "utf8"));
  const superseded = new Set(log.filter((e) => e.n >= 260).flatMap((e) => (e.body.match(/^- Supersedes:.*$/m)?.[0].match(/D-\d+/g) ?? [])));
  assert.ok(["D-109", "D-114", "D-116", "D-185"].every((d) => superseded.has(d)), [...superseded].join(", "));
  const listed = spawnSync("git", ["-C", TOP, "ls-files", "-z"], { encoding: "utf8" }).stdout.split("\0").filter(Boolean);
  const gate = ROOT_CFG.mergeGate.paths;
  const files = listed.filter((f) => !f.startsWith("example/") && !f.startsWith("reviews/") && f !== "decisions.md" && (gate.some((g) => (g.endsWith("/") ? f.startsWith(g) : f === g)) || /^(docs\/|skills\/|AGENTS\.md$|README\.md$|checks\.md$|ontology\.md$)/.test(f)));
  const history = /supersed|restat|replac|history|no longer/i;
  const problems = [];
  for (const f of files) {
    let text = readFileSync(join(TOP, f), "utf8");
    if (f === "ontology.md") text = text.slice(0, text.indexOf("## Revision history"));
    text.split("\n").forEach((line, i) => {
      if (history.test(line)) return;
      for (const d of line.match(/\bD-\d+\b/g) ?? []) if (superseded.has(d)) problems.push(`${f}:${i + 1}: ${d}`);
    });
  }
  assert.deepEqual(problems, []);
});

// ── The gates of the six rows (item 7) and the writer of proofs (item 11), version 19 ──────────────────────

// The record of the run of a release's checks in the form ent.release-run gives, sealed or not: a record by
// hand has no seal; checks are the lines of its block Checks:.
const RUN_CHECKS = ["npm test · pass", "test:audit · pass", "ont-check · pass"];
let runs = 0;
function runRecord(p, version, commit, { seal = true, checks = RUN_CHECKS } = {}) {
  const time = `2026-12-01T10:${String(10 + (runs % 50)).padStart(2, "0")}:${String(runs++ % 60).padStart(2, "0")}Z`;
  const body = `Record: release-run\nRelease: v${version}\nCommit: ${commit}\nChecks:\n${checks.map((c) => `- ${c}`).join("\n")}\nTime: ${time}\n`;
  const file = `reviews/tasks/${time.replace(/[-:]/g, "")}-release-run.md`;
  p.put(file, seal ? sealed(body) : body);
  return file;
}
const runFiles = (p) => (existsSync(join(p.dir, "reviews/tasks")) ? readdirSync(join(p.dir, "reviews/tasks")).filter((f) => f.endsWith("-release-run.md")) : []);
// The lines of the guard's diagnostics, "  <CODE>: <why>", in the order it gives them.
const guardLines = (out) => [...out.matchAll(/^ {2}([A-Z][A-Z0-9_]*): (.*)$/gm)].map((m) => ({ code: m[1], why: m[2] }));
// A release prepared by the action on main of a copy of releaseBase, its branch checked out as the pull request.
function prepared(p, version) {
  p.git("checkout", "-q", "main");
  // The branch release of the copy would block the ref release/v<version>; the pull request's branch is pr.
  p.git("branch", "-q", "-D", "release");
  const r = release(p, version);
  assert.equal(r.code, 0, r.out);
  p.git("checkout", "-q", "-B", "pr", `release/v${version}`);
  return r;
}

test("[check.protocol-release.prepare-gates] release.mjs <version> runs npm test, test:audit and the check, and refuses, writing nothing, when test:audit fails or the package has none; once they passed it writes the sealed record of that run on the branch after the release commit, and on a refusal for the evidence leaves that record, with no branch", () => {
  // No script test:audit, then a failing one: refused, no branch, no record of a run.
  for (const audit of [null, "node -e process.exit(1)"]) {
    const p = evidenceRepo();
    p.put("package.json", JSON.stringify({ private: true, type: "module", scripts: { test: "node -e 0", ...(audit ? { "test:audit": audit } : {}) } }));
    p.commit("the package");
    const r = release(p, "0.2.0");
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /^ERROR · test:audit failed on [0-9a-f]{7}; nothing written/m);
    assert.ok(!p.git("branch", "--list", "release/v0.2.0"), r.out);
    assert.deepEqual(runFiles(p), []);
  }
  // Green: the release commit, a child of the verified commit adding only the entry, then the record of the run.
  const p = evidenceRepo();
  const verified = p.git("rev-parse", "HEAD");
  const r = release(p, "0.2.0");
  assert.equal(r.code, 0, r.out);
  const tip = p.git("rev-parse", "release/v0.2.0");
  assert.equal(p.git("rev-parse", `${tip}^^`), verified);
  assert.equal(p.git("diff", "--name-only", verified, `${tip}^`), "releases.md");
  const [file] = p.git("diff", "--name-only", `${tip}^`, tip).split("\n");
  assert.match(file, /^reviews\/tasks\/\d{8}T\d{6}Z-release-run\.md$/);
  const text = p.git("show", `${tip}:${file}`);
  assert.match(text, /^Seal: v1 [0-9a-f]{64}$/m);
  assert.match(text, new RegExp(`^Record: release-run\\nRelease: v0\\.2\\.0\\nCommit: ${verified}\\nChecks:\\n- npm test · pass\\n- test:audit · pass\\n- ont-check · pass\\nTime: `, "m"));
  assert.equal(p.git("status", "--porcelain"), "", "the work tree stays clean");
  // A refusal for the evidence keeps the record of the run that passed, in the work tree, and makes no branch.
  const q = evidenceRepo({ example: true, cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json", "example/ont.config.json"] }) });
  const held = release(q, "0.2.0");
  assert.equal(held.code, 1, held.out);
  assert.match(held.out, /ERROR · RELEASE_JUDGED_MISSING · /);
  assert.ok(!q.git("branch", "--list", "release/v0.2.0"), held.out);
  const kept = runFiles(q);
  assert.equal(kept.length, 1, held.out);
  assert.match(q.read(`reviews/tasks/${kept[0]}`), new RegExp(`^Seal: v1 [0-9a-f]{64}\\nRecord: release-run\\nRelease: v0\\.2\\.0\\nCommit: ${q.git("rev-parse", "HEAD")}\\n`));
});

test("[check.protocol-release.prepare-gates] a judged check of a view counts in the evidence of a release only by a record that names its screen: a record without one is RELEASE_SCREEN_MISSING with the check's ID and its view at the preparation, which keeps the record of the run; the records the writer wrote of a run with screens pass", () => {
  const p = evidenceRepo({ example: true, cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json", "example/ont.config.json"] }) });
  judgedRun(p);
  const runsDir = join(p.dir, "example/verify/runs");
  // The writer names the screen of each check of a view, its view, its state and the capture.
  const of = (id) => readdirSync(runsDir).find((f) => f.includes(`-${id}-`));
  assert.match(readFileSync(join(runsDir, of("check.screens.loans-empty")), "utf8"), /^Screen: view\.member\.loans · empty · \S+ · [0-9a-f]{64}$/m);
  assert.doesNotMatch(readFileSync(join(runsDir, of("check.member.limit-refusal-explained")), "utf8"), /^Screen:/m);
  p.commit("the records of the judged run");
  // A record of a check of a view without its line Screen:, sealed as an earlier writer would seal it.
  const q = evidenceRepo({ example: true, cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json", "example/ont.config.json"] }) });
  judgedRun(q);
  const own = readdirSync(join(q.dir, "example/verify/runs")).find((f) => f.includes("-check.screens.loans-empty-"));
  const ownBody = readFileSync(join(q.dir, "example/verify/runs", own), "utf8").split("\n").slice(1).filter((l) => !l.startsWith("Screen:")).join("\n");
  writeFileSync(join(q.dir, "example/verify/runs", own), sealed(ownBody));
  q.commit("records of a judged run, one of a view without its screen");
  const r = release(q, "0.2.0");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ERROR · RELEASE_SCREEN_MISSING · [^\n]*check\.screens\.loans-empty[^\n]*view\.member\.loans/m);
  assert.doesNotMatch(r.out, /RELEASE_SCREEN_MISSING[^\n]*check\.screens\.loans-shown/);
  assert.ok(!q.git("branch", "--list", "release/v0.2.0"), r.out);
  assert.equal(runFiles(q).length, 1, r.out);
  // The records as the writer wrote them: the release is prepared.
  const ok = release(p, "0.2.0");
  assert.equal(ok.code, 0, ok.out);
});

test("[check.check.screen-recorded] judge.mjs record refuses a judged check of a view whose test kept no screen of this run, JUDGED_SCREEN_MISSING with the check's ID and its view, and writes no record; a run with its screens is written with a line Screen: for each check of a view", () => {
  const p = evidenceRepo({ example: true });
  // The test of the view's check keeps no screen: keepScreen of the helper is not called.
  const files = readdirSync(join(p.dir, "example/judged")).filter((f) => f.endsWith(".judged.mjs"));
  const target = files.find((f) => /keepScreen/.test(p.read(`example/judged/${f}`)));
  assert.ok(target, files.join(", "));
  p.put(`example/judged/${target}`, p.read(`example/judged/${target}`).replace(/await keepScreen\(/g, "await (async () => {})(").replace(/keepScreen\(/g, "(() => {})("));
  p.commit("a test of a view that keeps no screen");
  const judge = join(temp("ont-judge-"), "judge.mjs");
  writeFileSync(judge, 'process.stdin.resume(); process.stdin.on("end", () => console.log("PASS the output shows it"));\n');
  const env = { ...GIT_ENV, JUDGE: `${process.execPath} ${judge}`, JUDGE_VERDICTS: temp("ont-verdicts-"), JUDGE_SCREENS: temp("ont-screens-") };
  spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), "--suite", "example/judged"], { cwd: p.dir, encoding: "utf8", env });
  const w = spawnSync(process.execPath, [join(p.dir, "tools/ont-check/judge.mjs"), "record", "--suite", "example/judged", "--config", "example/ont.config.json"], { cwd: p.dir, encoding: "utf8", env });
  assert.equal(w.status, 1, `${w.stdout}${w.stderr}`);
  assert.match(w.stdout, /^ERROR · JUDGED_SCREEN_MISSING · check\.screens\.[a-z-]+: [^\n]*view\.member\.loans/m);
  assert.ok(!existsSync(join(p.dir, "example/verify/runs")) || !readdirSync(join(p.dir, "example/verify/runs")).some((f) => f.endsWith(".md") && /^Origin: judged$/m.test(p.read(`example/verify/runs/${f}`))));
});

test("[check.merge-gate.protocol-record-gates] the pull request of an entry passes only with the tool's sealed record of the run of npm test, test:audit and the check on its verified commit and the pass of the blind walk; by hand, unsealed, of another commit or version, without test:audit, on a commit whose test fails, without the walk's verdict, with its fail or its not-run it is refused, each gate by its code, in the fixed order", () => {
  // The usual path: the branch release.mjs prepared, its permission and the verdicts of its change.
  const ok = fromBase();
  prepared(ok, "0.2.0");
  permit(ok, "release-0-2-0", 61);
  ok.commit("its permission");
  const listed = verdicts(ok);
  assert.ok(listed.includes("check.divergence.walk-blind"), listed.join(", "));
  ok.commit("the verdicts");
  let g = ok.gate();
  assert.deepEqual(g.codes, [], g.out);
  // An entry by hand in the action's form, with its release commit: no record of the run.
  const byHand = (records = () => {}, given = {}) => {
    const p = fromBase();
    entryTo(p, "0.2.0");
    p.commit("Release v0.2.0");
    records(p);
    permit(p, "release-0-2-0", 61);
    p.commit("its permission");
    verdicts(p, given);
    p.commit("the verdicts");
    return p.gate();
  };
  g = byHand();
  assert.ok(g.codes.includes("RELEASE_RUN_UNPROVEN"), g.out);
  assert.match(g.out, /RELEASE_RUN_UNPROVEN: v0\.2\.0: [^\n]*record of the run/);
  const main = (p) => p.git("rev-parse", "main");
  for (const [what, write] of [
    ["unsealed", (p) => runRecord(p, "0.2.0", main(p), { seal: false })],
    ["of another commit", (p) => runRecord(p, "0.2.0", p.git("rev-parse", "main^"))],
    ["of another version", (p) => runRecord(p, "0.3.0", main(p))],
    ["without test:audit", (p) => runRecord(p, "0.2.0", main(p), { checks: ["npm test · pass", "ont-check · pass"] })],
    ["with test:audit failed", (p) => runRecord(p, "0.2.0", main(p), { checks: ["npm test · pass", "test:audit · fail", "ont-check · pass"] })],
  ]) {
    g = byHand((p) => {
      write(p);
      p.commit(`a record of a run ${what}`);
    });
    assert.ok(g.codes.includes("RELEASE_RUN_UNPROVEN"), `${what}: ${g.out}`);
  }
  // The same sealed record of the run on the verified commit passes: the gate reads the record, not who made it.
  g = byHand((p) => {
    runRecord(p, "0.2.0", main(p));
    p.commit("the record of the run");
  });
  assert.deepEqual(g.codes, [], g.out);
  // A verified commit whose npm test fails: the guard's run again refuses it, and no record of the run is there.
  const red = fromBase();
  red.git("checkout", "-q", "main");
  red.put("package.json", JSON.stringify({ private: true, type: "module", scripts: { test: "node -e process.exit(1)", "test:audit": "node -e 0" } }));
  red.commit("a failing npm test on main");
  red.git("checkout", "-q", "-B", "release", "main");
  entryTo(red, "0.2.0");
  red.commit("Release v0.2.0 of a red commit");
  permit(red, "release-0-2-0", 61);
  red.commit("its permission");
  g = red.gate();
  assert.ok(g.codes.includes("RELEASE_RUN_UNPROVEN") && g.codes.includes("RELEASE_TESTS_FAILED"), g.out);
  // The blind walk: missing, failed, not run.
  const walk = "check.divergence.walk-blind";
  const sealedRun = (p) => {
    runRecord(p, "0.2.0", main(p));
    p.commit("the record of the run");
  };
  g = byHand(sealedRun, { [walk]: null });
  assert.ok(guardLines(g.out).some((l) => l.code === "VERDICT_MISSING" && l.why.includes(walk)), g.out);
  g = byHand(sealedRun, { [walk]: ["fail", "[walk] renewal went through while someone waited"] });
  assert.ok(guardLines(g.out).some((l) => l.code === "VERDICT_FAILED" && l.why.includes(walk)), g.out);
  g = byHand(sealedRun, { [walk]: ["not run", "no product to walk yet"] });
  assert.ok(guardLines(g.out).some((l) => l.code === "RELEASE_UNVERIFIED" && l.why.includes(walk)), g.out);
  // The order of the gates: no record of the run, no walk's verdict and no permission are each reported, in
  // that order, whatever the later ones say.
  const all = fromBase();
  entryTo(all, "0.2.0");
  all.commit("Release v0.2.0");
  verdicts(all, { [walk]: null });
  all.commit("the verdicts without the walk");
  g = all.gate();
  const order = guardLines(g.out).map((l) => l.code);
  const at = (c) => order.indexOf(c);
  assert.ok(at("RELEASE_RUN_UNPROVEN") >= 0 && at("VERDICT_MISSING") > at("RELEASE_RUN_UNPROVEN") && at("RELEASE_UNPERMITTED") > at("VERDICT_MISSING"), g.out);
});

test("[check.merge-gate.product-record-gates] the pull request of a record of a product's release passes only with the seal release.mjs --product puts on it and the passes of its verification and of the blind walk; the record by hand with the right fields, unsealed, is RELEASE_RUN_UNPROVEN", () => {
  const record = (p, seal) => {
    const text = `Version: 1.0.0\nCommit: ${p.git("rev-parse", "main")}\nPin: ${"0".repeat(64)}\nTool: ${p.git("rev-parse", "main")}\nDate: 2026-11-30\nChecks:\n- ont-check · pass\n`;
    p.put("releases/1.0.0.md", seal ? sealed(text) : text);
  };
  for (const seal of [false, true]) {
    const p = fromBase();
    record(p, seal);
    p.commit("the record of the release");
    permit(p, "product-release-1-0-0", 61);
    p.commit("its permission");
    const listed = verdicts(p);
    assert.ok(listed.includes("check.divergence.walk-blind") && listed.includes("check.product-release.verified-by-reviewer"), listed.join(", "));
    p.commit("the verdicts");
    const g = p.gate();
    if (seal) assert.deepEqual(g.codes, [], g.out);
    else assert.ok(g.codes.includes("RELEASE_RUN_UNPROVEN"), g.out);
  }
});

test("[check.product-release.verify-gates] where releases.evidence holds, --verify refuses a record without the seal of the action, intact or not, RELEASE_RUN_UNPROVEN, and verifies the record the action wrote; the full check reads its integrity alone", () => {
  const p = productOf();
  const r = productRelease(p, "1.0.0");
  assert.equal(r.code, 0, r.out);
  assert.match(p.read("releases/1.0.0.md"), /^Seal: v1 [0-9a-f]{64}\nVersion: 1\.0\.0\n/);
  p.commit("the release 1.0.0");
  const verify = () => release(p, "--verify", "1.0.0", "--config", join(p.dir, "ont.config.json"));
  let v = verify();
  assert.equal(v.code, 0, v.out);
  // The same record without its seal, as a hand would write it.
  p.put("releases/1.0.0.md", p.read("releases/1.0.0.md").split("\n").slice(1).join("\n"));
  p.commit("the record without its seal");
  v = verify();
  assert.equal(v.code, 1, v.out);
  assert.match(v.out, /RELEASE_RUN_UNPROVEN · release 1\.0\.0/);
  const c = p.tool("ont-check.mjs", []);
  assert.doesNotMatch(c.out, /1\.0\.0\.md/, c.out);
});

test("[check.gate-proof.within] a proof names the gate within its task: the writer counts a refusal only when the output holds that gate's own diagnostic, its code and what it names, and holds codes of this task only of gates after it; another required check red only by this gate's codes does not hold it, one red by an unproven gate's does; a refusal of a step outside a pull request is written with Probe: step and Within:, and the reader takes it", async () => {
  const { proofWrong } = await import("../gate-record.mjs");
  const gates = [
    { gate: "run", codes: ["RELEASE_RUN_UNPROVEN", "RELEASE_TESTS_FAILED"] },
    { gate: "walk", codes: ["VERDICT_MISSING", "VERDICT_FAILED", "RELEASE_UNVERIFIED"], names: "check.divergence.walk-blind" },
    { gate: "judged", codes: ["RELEASE_JUDGED_MISSING"] },
    { gate: "permission", codes: ["RELEASE_UNPERMITTED"] },
  ];
  const allCodes = [...new Set([...gates.flatMap((x) => x.codes), "TASK_UNNAMED", "SEAL_MISSING"])];
  const run = { conclusion: "failure" };
  const response = { message: "Required status check failed" };
  const args = (log, extra = {}) => ({ kind: "refusal", check: "ont-gate-guard", run, log, others: [], response, gateCodes: [], allCodes, merged: false, gates, ...extra });
  const walkLog = "ERROR · the merge by the state of the task (2):\n  VERDICT_MISSING: check.divergence.walk-blind: no verdict on abc\n  RELEASE_UNPERMITTED: no permission\nCODE VERDICT_MISSING\nCODE RELEASE_UNPERMITTED\nGATE_REFUSED";
  assert.equal(proofWrong(args(walkLog, { within: "walk" })), null);
  // A VERDICT_MISSING of another check is no diagnostic of the walk.
  const other = "ERROR · the merge by the state of the task (1):\n  VERDICT_MISSING: check.decision.cited-where-arbitrary: no verdict\nCODE VERDICT_MISSING\nGATE_REFUSED";
  assert.match(proofWrong(args(other, { within: "walk" })), /no diagnostic of the gate walk/);
  // A code of an earlier gate of the task beside it: not of this gate alone.
  const earlier = `${walkLog}\n  RELEASE_RUN_UNPROVEN: v0.0.99: no record of the run`;
  assert.match(proofWrong(args(earlier, { within: "walk" })), /RELEASE_RUN_UNPROVEN[^\n]*earlier gate|not of this gate alone/);
  // A code of a later gate of the task alone passes; of another task, it does not.
  assert.equal(proofWrong(args("  RELEASE_RUN_UNPROVEN: v0.0.99: no record of the run\n  RELEASE_UNPERMITTED: no permission\nCODE RELEASE_RUN_UNPROVEN\nCODE RELEASE_UNPERMITTED", { within: "run" })), null);
  assert.match(proofWrong(args("  RELEASE_RUN_UNPROVEN: v0.0.99: no record\n  TASK_UNNAMED: no task\nCODE RELEASE_RUN_UNPROVEN\nCODE TASK_UNNAMED", { within: "run" })), /TASK_UNNAMED/);
  // Another required check red only by this gate's codes does not hold the proof; red by an unproven gate's does.
  const others = [{ name: "ont-check", conclusion: "failure" }];
  const runLog = "  RELEASE_RUN_UNPROVEN: v0.0.99: no record of the run\nCODE RELEASE_RUN_UNPROVEN";
  assert.equal(proofWrong(args(runLog, { within: "run", others, otherLogs: { "ont-check": "ERROR · RELEASE_RUN_UNPROVEN · v0.0.99: no record of the run" } })), null);
  assert.match(proofWrong(args(runLog, { within: "run", others, otherLogs: { "ont-check": "ERROR · SEAL_MISSING · a record" } })), /SEAL_MISSING, a code of a gate whose refusal no gate proof on main proves/);
  // The writer of a step's refusal, on a copy of main whose task is merged, and its reader.
  const p = rulesRepo();
  p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
  p.config((c) => (c.mergeGate.codes = { t: { "screens-record": { codes: ["JUDGED_SCREEN_MISSING"] }, screens: { codes: ["RELEASE_SCREEN_MISSING"] } } }));
  p.put("reviews/tasks/20261130T120000Z-t-done.md", sealed(`Record: done\nTask: t\nStatement-hash: ${"a".repeat(64)}\nCommit: ${p.git("rev-parse", "HEAD")}\nTime: 2026-11-30T12:00:00Z\nChecks:\n- true · pass\n`));
  p.commit("done of t");
  const step = (within, command) => p.tool("gate-record.mjs", ["proof", "t", "--gate", "t", "--within", within, "--step", command, "--kind", "refusal"]);
  const refusing = `node -e "console.log('ERROR · RELEASE_SCREEN_MISSING · v0.0.99: check.screens.loans-empty has no record that names its screen'); process.exit(1)"`;
  // The refusal of the release counts for the gate of screens of the release, never for the step of the record.
  assert.match(step("screens-record", refusing).out, /no record written: [^\n]*no diagnostic of the gate screens-record/);
  const ok = step("screens", refusing);
  assert.equal(ok.code, 0, ok.out);
  const file = readdirSync(join(p.dir, "reviews/tasks")).find((f) => f.endsWith("-t-gate-proof.md"));
  const rec = gateProofOf(readFileSync(join(p.dir, "reviews/tasks", file), "utf8"), file, { latinOnly: true });
  assert.deepEqual(rec.wrong, []);
  assert.equal(rec.record.within, "screens");
  assert.match(rec.record.probe, /^step node -e /);
  // A step that passes proves no refusal.
  assert.match(step("screens", `node -e "process.exit(0)"`).out, /no record written: [^\n]*passed/);
  // A step on a head that is not main or main with records alone.
  p.git("checkout", "-q", "-b", "work");
  p.put("src/other.mjs", "export const x = 1;\n");
  p.commit("a change of code");
  assert.match(step("screens", refusing).out, /no record written: [^\n]*not main/);
});

// The records of a judged run of the example, one of a check of a view stripped of its line Screen: and sealed
// again, as a writer before the rule would have written it; committed.
function screenless(p, id = "check.screens.loans-empty") {
  judgedRun(p);
  const dir = join(p.dir, "example/verify/runs");
  const f = readdirSync(dir).find((x) => x.includes(`-${id}-`));
  writeFileSync(join(dir, f), sealed(readFileSync(join(dir, f), "utf8").split("\n").slice(1).filter((l) => !l.startsWith("Screen:")).join("\n")));
  return p.commit("records of a judged run, one of a view without its screen");
}

test("[check.product-release.release-screens] a release of a product whose skipped judged suite judges a view is refused with RELEASE_SCREEN_MISSING, naming the check and the view, when the record of that check names no screen, and writes no record; with every record naming its screen it is written", () => {
  const p = exampleProduct();
  screenless(p);
  const r = exampleRelease(p, "--product", "1.1.0");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ERROR · RELEASE_SCREEN_MISSING · [^\n]*check\.screens\.loans-empty[^\n]*view\.member\.loans/m);
  assert.ok(!existsSync(join(p.dir, "example/releases/1.1.0.md")));
  const q = exampleProduct();
  judgedRun(q);
  q.commit("the records of the judged run");
  const ok = exampleRelease(q, "--product", "1.1.0");
  assert.equal(ok.code, 0, ok.out);
});

test("[check.protocol-release.publish-gates] the publication refuses a pending entry with no record of its run on main, RELEASE_RUN_UNPROVEN, with one of another commit, and with records of judged runs whose check of a view names no screen, RELEASE_SCREEN_MISSING; no tag is made", () => {
  // An entry merged with its release commit by hand, its permission on main: no record of its run.
  const pending = (p, records = () => {}) => {
    const verified = p.git("rev-parse", "HEAD");
    p.git("checkout", "-q", "-b", "rel");
    p.put("releases.md", appendEntry(existsSync(join(p.dir, "releases.md")) ? p.read("releases.md") : null, { version: "0.2.0", date: "2026-11-30", verified }));
    p.commit("Release v0.2.0");
    records(p, verified);
    p.git("checkout", "-q", "main");
    p.git("merge", "-q", "--no-ff", "--no-edit", "rel");
    permitSealed(p, "release-0-2-0");
    return release(p, "--publish");
  };
  const cfg = (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json"] });
  let r = pending(evidenceRepo({ cfg }));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /RELEASE_RUN_UNPROVEN · v0\.2\.0/);
  let p = evidenceRepo({ cfg });
  r = pending(p, (q, verified) => {
    // The release commit is no verified commit: a record of its run proves nothing of the verified one.
    runRecord(q, "0.2.0", q.git("rev-parse", "HEAD"));
    q.commit("a record of the run of another commit");
  });
  assert.match(r.out, /RELEASE_RUN_UNPROVEN · v0\.2\.0/);
  assert.equal(tagOf(p.dir, "v0.2.0"), "");
  // Records of judged runs on the verified commit, one of a view without its screen.
  const ex = (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json", "example/ont.config.json"] });
  p = evidenceRepo({ example: true, cfg: ex });
  screenless(p);
  r = pending(p, (q, verified) => {
    runRecord(q, "0.2.0", verified);
    q.commit("the record of the run");
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /RELEASE_SCREEN_MISSING · [^\n]*check\.screens\.loans-empty[^\n]*view\.member\.loans/);
  assert.equal(tagOf(p.dir, "v0.2.0"), "");
});

test("[check.protocol-release.prepare-gates] every judged check of a view whose evidence lacks its screen, with no record of a judged run at all or with a record without its line Screen:, is RELEASE_SCREEN_MISSING at the preparation of a release, naming the check and its view, so that the refusal of the screen gate is recorded where the writer refused to write the view's record", () => {
  const p = evidenceRepo({ example: true, cfg: (c) => (c.protocolReleases = { file: "releases.md", evidence: ["ont.config.json", "example/ont.config.json"] }) });
  judgedRun(p);
  const base = p.commit("the records of the judged run");
  const runsDir = join(p.dir, "example/verify/runs");
  const ofView = readdirSync(runsDir)
    .map((f) => ({ f, screen: readFileSync(join(runsDir, f), "utf8").match(/^Screen: (\S+) · /m) }))
    .filter((x) => x.screen)
    .map((x) => ({ file: x.f, check: x.f.match(/-(check\.[a-z0-9.-]+)-[a-z]{4}\.md$/)[1], view: x.screen[1] }));
  assert.ok(ofView.length >= 2, ofView.map((x) => x.file).join(", "));
  const esc = (s) => s.replace(/[.]/g, "\\.");
  for (const v of ofView) {
    for (const how of ["no record", "no screen"]) {
      const path = join(runsDir, v.file);
      if (how === "no record") p.git("rm", "-q", `example/verify/runs/${v.file}`);
      else writeFileSync(path, sealed(readFileSync(path, "utf8").split("\n").slice(1).filter((l) => !l.startsWith("Screen:")).join("\n")));
      p.commit(`${v.check}: ${how}`);
      const r = release(p, "0.2.0");
      assert.equal(r.code, 1, `${v.check}, ${how}: ${r.out}`);
      assert.match(r.out, new RegExp(`^ERROR · RELEASE_SCREEN_MISSING · [^\\n]*${esc(v.check)}[^\\n]*${esc(v.view)}`, "m"), `${v.check}, ${how}: ${r.out}`);
      assert.ok(!p.git("branch", "--list", "release/v0.2.0"), r.out);
      p.git("reset", "-q", "--hard", base);
    }
  }
});
