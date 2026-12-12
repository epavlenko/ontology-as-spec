// The end-to-end check of a project made from the templates (task enforcement-templates-e2e, D-296, under the
// owner's answer a to question 1165: the refusal is the local one, with no new repository). A project is made from
// templates/ with a copy of the tool written by pin.mjs update, as a project makes it; it cuts the slice of a
// ticket from --next and takes a task through its statement, approval, rounds, done and acceptance by the commands
// of the approach; the steps of its two workflows run as GitHub runs them, its guard from its base; and its change
// merges green. Then what breaks its gates is refused by its required checks, run as its CI runs them: the gates of
// tasks 3, 4 and 4a by their codes, and the four gates of this task, the outcomes of an action
// (inv.axis-values-covered), a configuration with no catalogue (inv.required-concepts-checked), a ticket without
// its sections (action.cut-slice) and a copy of the tool changed by hand (action.update-copy), each with a test of
// the attack and a passing test of the usual path. Its rule file is compared by the comparer of the approach's own.
// ont: rule.adoption-checked, rule.template-guard-from-base, inv.axis-values-covered, inv.required-concepts-checked, action.cut-slice, action.update-copy
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { diagnosticCodes } from "../gate-record.mjs";
import { shared, temp as caseTemp, test } from "./temps.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
// The codes of the four gates of this task, by gate (mergeGate.codes of the root).
const GATES = ROOT_CFG.mergeGate?.codes?.["enforcement-templates-e2e"] ?? {};
const CODES = Object.values(GATES).flatMap((g) => g.codes ?? []);
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMITTER_DATE", "GIT_AUTHOR_DATE", "NODE_TEST_CONTEXT", "ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "ONT_GH_CMD"]) delete GIT_ENV[k];
// The directory of the copy of the tool, as the templates' workflows name it.
const TOOL = "tools/ontology-as-spec";

const temp = (name = "ont-adoption-") => caseTemp(name);
const writeFile = (text) => {
  const f = join(temp("ont-file-"), "file.txt");
  writeFileSync(f, text);
  return f;
};

// A clone of the approach to install from: the tool without its tests, the templates, the LICENSE and the log,
// committed, so that the copy is the tool this run tests and the install command reads the templates of this run.
let cloneOnce = null;
function approachClone() {
  return (cloneOnce ??= shared(() => {
    const dir = temp("ont-approach-");
    cpSync(join(TOP, "tools/ont-check"), join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.startsWith(join(TOP, "tools/ont-check/test")) });
    cpSync(join(TOP, "templates"), join(dir, "templates"), { recursive: true });
    cpSync(join(TOP, "LICENSE"), join(dir, "LICENSE"));
    cpSync(join(TOP, "decisions.md"), join(dir, "decisions.md"));
    for (const a of [["init", "-q", "-b", "main"], ["add", "-A"], ["commit", "-q", "-m", "the approach"]]) assert.equal(spawnSync("git", ["-C", dir, ...a], { env: GIT_ENV }).status, 0);
    return dir;
  }));
}

// The registry of the owner's answers, a command that prints the entry of a question, as the writer of approvals
// reads it.
function registry(entries) {
  const d = temp("ont-registry-");
  writeFileSync(join(d, "entries.json"), JSON.stringify(entries));
  writeFileSync(join(d, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(d, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
  return `${process.execPath} ${join(d, "registry.mjs")}`;
}
const answered = (question, meaning) => ({ question, options: [{ key: "a", meaning }], answer: { by: "owner", date: "2026-12-04", option: "a" } });
const ENGLISH = shared(() => writeFile("yes"));

// The statement of a task of the project: the slice of the ticket and its commands of done; no budget, which the
// templates leave out (the owner's answer a to question 1161).
function statement({ gap = true, name = "t" } = {}) {
  const f = join(temp("ont-statement-"), "statement.md");
  writeFileSync(f, `# A statement of task ${name}\n\n## What to do\n\n1. Close a thing: the slice of issue.md.\n\nGoal: g\n${gap ? "Done-when: node tools/ontology-as-spec/ont-check.mjs --config ont.config.json --gap issue.md\n" : ""}Done-when: node --test e2e/close.test.mjs\n`);
  return { file: f };
}

function helpers(dir) {
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const read = (p) => readFileSync(join(dir, p), "utf8");
  const edit = (p, from, to) => {
    assert.ok(read(p).includes(from), `${p} holds no ${from}`);
    put(p, read(p).replace(from, to));
  };
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg = "step") => {
    git("add", "-A");
    // The commits are the steps of a task, some broken on purpose: they skip the pre-commit hook the install put,
    // which adopt.test.mjs tests (check.tool-copy.install-hooks).
    const r = spawnSync("git", ["-C", dir, "commit", "-q", "--no-verify", "--allow-empty", "-m", msg], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, r.stderr);
    return git("rev-parse", "HEAD");
  };
  // A command of the project's copy of the tool, with its configuration.
  const tool = (script, args, env = {}) => {
    const r = spawnSync(process.execPath, [join(dir, TOOL, script), ...args, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const list = (from = "main") => {
    const r = tool("ont-check.mjs", ["--review", from, "--json"]);
    const line = r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON "));
    assert.ok(line, r.out);
    return JSON.parse(line.slice(12)).checks;
  };
  // The reviewer's verdicts of the list of the change by the writer, every check a pass but those given; a pass
  // of a check of run by default shows its run, its way and the place of its evidence (D-240).
  const verdicts = (from = "main", given = {}) => {
    const listed = list(from);
    const ofRun = new Set(listed.filter((c) => c.proof === "run").map((c) => c.id));
    const ids = [...new Set([...listed.map((c) => c.id), ...Object.keys(given)])];
    const rows = ids.map((id) => (given[id] || !ofRun.has(id) ? `| ${id} | ${given[id]?.[0] ?? "pass"} | ${given[id]?.[1] ?? "read the change"} |` : `| ${id} | pass | the run log of ${id}, 2026-12-03, kept outside | | product |`));
    return tool("ont-check.mjs", ["--review", from, "--record", writeFile(`By: reviewer (other)\n\n${rows.join("\n")}\n`)]);
  };
  const cfgEdit = (f) => {
    const cfg = JSON.parse(read("ont.config.json"));
    f(cfg);
    put("ont.config.json", `${JSON.stringify(cfg, null, 2)}\n`);
  };
  return { dir, put, read, edit, git, commit, tool, list, verdicts, cfgEdit };
}

// The project the templates make, once for each way it starts: the files of the templates copied to the root of a
// repository, and the install command, adopt.mjs of the clone of the approach, putting the copy of the tool by
// pin.mjs update into the directory the workflows name, the workflows with the project's test command, the tool's
// runner of the suites, the rule file, the hook, the script prepare and core.hooksPath (action.install-checks); the
// directory of reports the project writes, which it adds to its copy of the workflow of the full check; the owner's permission to publish its goal on main, and the task's branch. The way it starts is applied
// before main is made, so that the base of its first change already holds it: "full", the templates as they are;
// "readme", configured as the README tells a new project to start; "bare", as the README says and with no
// invariant or rule in its ontology, its decision log and its catalogue, and no checks in its configuration.
const projects = {};
function made(start = "full") {
  if (!projects[start])
    shared(() => {
      const dir = temp("ont-project-");
      const installed = [".github", ".githooks", "package.json"].map((f) => join(TOP, "templates", f));
      cpSync(join(TOP, "templates"), dir, { recursive: true, filter: (src) => !installed.some((f) => src === f || src.startsWith(`${f}/`)) });
      const clone = approachClone();
      const p = helpers(dir);
      p.git("init", "-q", "-b", "main");
      const install = spawnSync(process.execPath, [join(clone, "tools/ont-check/adopt.mjs"), "--dir", dir, "--test", `node ${TOOL}/ont-check.mjs --config ont.config.json --run-suites test-report`], { encoding: "utf8", env: GIT_ENV });
      assert.equal(install.status, 0, install.stdout + install.stderr);
      assert.equal(p.git("config", "--get", "core.hooksPath"), ".githooks", "the install sets the hooks");
      p.edit(".github/workflows/ont-check.yml", '  ONT_REPORT: ""\n', "  ONT_REPORT: test-report\n");
      p.put(".gitignore", "test-report/\n");
      // The template of a ticket is a shape, not a ticket of the project: it is cut from the shape when its work
      // starts.
      rmSync(join(dir, "issue.md"));
      if (start !== "full") asReadme(p);
      if (start === "bare") withoutInvariant(p);
      // The project's goal and its tasks, which the owner's permission to publish names.
      p.cfgEdit((cfg) => (cfg.goals = { g: ["t", "u"] }));
      for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs"]) p.put(`${d}/.keep`, "");
      p.commit("a project made from the templates");
      const r = p.tool("approve.mjs", ["--kind", "publish", "--scope", "g", "--question", "50", "--english", ENGLISH], { ONT_REGISTRY_CMD: registry({ 50: answered("Publish the work of g?", "publish") }) });
      assert.equal(r.code, 0, r.out);
      p.commit("the permission to publish");
      p.git("checkout", "-q", "-b", "task");
      projects[start] = dir;
    });
  const dir = temp("ont-copy-");
  cpSync(projects[start], dir, { recursive: true });
  return helpers(dir);
}

const briefLines = (out) => out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Budget-new-input|Budget-output|Budget-reserve|Gate-paths|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
// A clean acceptance or a confirmed condition names its evidence (D-291): the commit of the brief, the last of its
// line Commits:, and a file of the slice read at it.
const withEvidence = (brief, rest) => {
  if (!/^(Acceptance: (clean|pass)|Condition: holds)\s*$/m.test(rest) || /^Evidence:/m.test(rest)) return rest;
  const commit = (brief.match(/^Commits: (.+)$/m)?.[1] ?? "").trim().split(/\.{2,3}/).pop();
  return `${rest}\nEvidence:\n- commit ${commit}\n- read src/thing.mjs:1`;
};
// A clean round by round.mjs brief and record, the reviewer's verdicts recorded before it where its brief asks them.
function round(p, st, step, rest, name = "t") {
  const b = p.tool("round.mjs", ["brief", name, "--step", step, "--statement", st.file]);
  assert.equal(b.code, 0, b.out);
  if (/^Round-checks: /m.test(b.out)) assert.equal(p.verdicts("main").code, 0);
  const r = p.tool("round.mjs", ["record", name, "--from", writeFile(`${briefLines(b.out)}\n${withEvidence(b.out, rest)}\n`)]);
  assert.equal(r.code, 0, r.out);
  return p.commit(`a round of the ${step}`);
}

// The code and the tests of the slice: the action that closes a thing and the invariant that keeps it closed,
// named in the code, in the implementation table, and proven by the end-to-end suite by the checks of each.
const CODE = '// ont: ent.thing, field.thing.state, action.close, inv.closed-is-final\nexport function close(thing) {\n  if (thing.state === "closed") return { ...thing, refused: "a closed thing stays closed" };\n  return { ...thing, state: "closed" };\n}\n';
const TESTS = (opts = "") =>
  `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { close } from "../src/thing.mjs";\ntest("[check.thing.close] its owner closes an open thing"${opts}, () => assert.equal(close({ state: "open" }).state, "closed"));\ntest("[check.thing.stays-closed] a closed thing is not closed again", () => assert.match(close({ state: "closed" }).refused, /stays closed/));\n`;
// The shape of a ticket, the templates' issue.md, with its limits and its permissions.
const SHAPE = readFileSync(join(TOP, "templates/issue.md"), "utf8");
const IMPLEMENTED = "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n| `ent.thing`, `field.thing.state`, `action.close`, `inv.closed-is-final` | `src/thing.mjs` | |\n";
// A ticket cut from what --next proposed: the shape with its IDs: and Checks: lines, its Control test: line naming
// the one test of the slice that shows it works and its Depends on saying "Nothing open", as its author fills the
// shape's placeholders; or, where bare, the IDs: and Checks: lines alone with no section of the shape.
const CONTROL = "its owner closes an open thing";
function cut(p, { bare = false, control = CONTROL } = {}) {
  const next = p.tool("ont-check.mjs", ["--next"]);
  assert.equal(next.code, 0, next.out);
  const ids = next.out.match(/^IDs: .*$/m)?.[0];
  const checks = next.out.match(/^Checks: .*$/m)?.[0];
  assert.ok(ids && checks, next.out);
  assert.match(ids, /`action\.close`/);
  const ticket = bare ? `# #1 A thing can be closed\n\nStatus: open\n\n${ids}\n\n${checks}\n` : SHAPE.replace(/^IDs: .*$/m, ids)
        .replace(/^Checks: .*$/m, checks)
        .replace(/^Control test: .*$/m, `Control test: \`e2e/close.test.mjs · ${control}\``)
        .replace(/(^## Depends on\n\n).*$/m, "$1Nothing open.")
        .replace("# #<n> <Title that says what changes for the user>", "# #1 A thing can be closed");
  p.put("issue.md", ticket);
}

// The steps of a workflow, as GitHub Actions runs them: a step with no if runs only after every step before it
// passed, one with if: ${{ !cancelled() }} or success() || failure() whatever they ended with; each run is a bash
// -e script with the workflow's env, the step's env, the event's values given for its expressions; a step that uses
// an action is not run, and the fetch of the pull request's commits, which a clone that holds them needs not, is
// taken as done.
function runWorkflow(yml, { cwd, values = {}, env = {} }) {
  const top = Object.fromEntries([...(yml.match(/^env:\n((?: {2}.*\n?)*)/m)?.[1] ?? "").matchAll(/^ {2}([A-Z_]+): (.*)$/gm)].map((m) => [m[1], m[2].replace(/^"(.*)"$/, "$1")]));
  const steps = yml.slice(yml.indexOf("\n    steps:\n") + 12).split(/\n(?= {6}- )/);
  let failed = false;
  const outcomes = [];
  let out = "";
  for (const b of steps) {
    const run = b.match(/^ {8}run: (.*)$/m)?.[1];
    if (/^ {6}- uses:/m.test(b) || !run) continue;
    const name = b.match(/- name: (.*)/)[1];
    if (/^Fetch the pull request's commits/.test(name)) continue;
    const cond = b.match(/^ {8}if: (.*)$/m)?.[1] ?? null;
    assert.ok(cond === null || cond === "${{ !cancelled() }}" || cond === "success() || failure()", `a condition the runner of the test does not read: ${cond}`);
    if (cond === null && failed) {
      outcomes.push(`${name}: skipped`);
      continue;
    }
    const stepEnv = Object.fromEntries(
      [...(b.match(/^ {8}env:\n((?: {10}.*\n?)*)/m)?.[1] ?? "").matchAll(/^ {10}([A-Z_]+): (.*)$/gm)].map((m) => [m[1], m[2].replace(/\$\{\{ ([^}]+) \}\}/g, (x, k) => values[k.trim()] ?? x)]),
    );
    const r = spawnSync("bash", ["-e", "-c", run], { cwd, encoding: "utf8", env: { ...GIT_ENV, ...top, ...env, ...stepEnv }, maxBuffer: 1 << 26 });
    out += `${r.stdout}${r.stderr}`;
    outcomes.push(`${name}: ${r.status === 0 ? "success" : "failure"}`);
    if (r.status !== 0) failed = true;
  }
  return { failed, outcomes, out, codes: [...new Set([...out.matchAll(/^(?:CODE |ERROR · )([A-Z][A-Z0-9_]+)\b/gm)].map((m) => m[1]))] };
}

// GitHub's answers for the rules of main, as the comparer reads them through gh api: those of the given rule file.
function ghStub(rules) {
  const stub = join(temp("ont-gh-"), "gh.mjs");
  const answers = { rulesets: [{ id: 1, name: rules.ruleset.name, enforcement: rules.ruleset.enforcement }], "rulesets/1": { id: 1, ...rules.ruleset } };
  writeFileSync(stub, `const a = ${JSON.stringify(answers)};\nconst k = Object.keys(a).find((x) => process.argv[3].endsWith(x));\nif (!k) process.exit(1);\nprocess.stdout.write(JSON.stringify(a[k]));\n`);
  return `${process.execPath} ${stub}`;
}

// The full check of a pull request, its workflow run on the pull request's own head with the base for BASE.
const fullCheck = (p, base) => runWorkflow(p.read(".github/workflows/ont-check.yml"), { cwd: p.dir, values: { "github.event.pull_request.base.sha": base } });
// The guard of a pull request: the base's own workflow file and code, in a worktree of the base, the pull request's
// commits read as data, and the rules of main read from a GitHub that has the rule file's.
function guardCheck(p, base, head, { gh = null } = {}) {
  const wt = join(temp("ont-base-"), "wt");
  p.git("worktree", "add", "-q", "--detach", wt, base);
  try {
    const yml = readFileSync(join(wt, ".github/workflows/ont-gate-guard.yml"), "utf8");
    const values = { "github.event.pull_request.base.sha": base, "github.event.pull_request.head.sha": head, "github.repository": "owner/project", "github.token": "token" };
    return runWorkflow(yml, { cwd: wt, values, env: { ONT_GH_CMD: gh ?? ghStub(JSON.parse(readFileSync(join(wt, ".github/merge-gate.json"), "utf8"))) } });
  } finally {
    p.git("worktree", "remove", "--force", wt);
  }
}

// A task of the project from the slice of its ticket to the acceptance of its result: the statement's one clean
// round approves it, the ticket is cut from what --next proposed, --gap with it gives SLICE_OPEN until the slice is
// built and tested; then the ticket is closed as the shape says, its line Status: open turned to Status: closed and
// its file kept, done is recorded, the verdicts of the list of the change are given and a clean round of the result
// accepts it.
const CLOSED_PASS = ["pass", "the slice is done, its tests pass, and its ticket is closed with its file kept"];
function task(p, { tests = TESTS(), control = CONTROL, verdicts = { "check.ticket.closed-on-done": CLOSED_PASS } } = {}) {
  const st = statement();
  round(p, st, "statement", "By: m (p)");
  cut(p, { control });
  assert.match(p.read("issue.md"), /^Status: open$/m, "the ticket is cut open, as the shape of the templates gives it");
  p.commit("the ticket of the slice");
  const open = p.tool("ont-check.mjs", ["--gap", "issue.md"]);
  assert.equal(open.code, 1, open.out);
  assert.match(open.out, /SLICE_OPEN/);
  p.put("src/thing.mjs", CODE);
  p.edit("ontology.md", "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n", IMPLEMENTED);
  p.put("e2e/close.test.mjs", tests);
  p.edit("issue.md", "\nStatus: open\n", "\nStatus: closed\n");
  p.commit("the slice built and tested");
  const done = p.tool("done.mjs", ["t", "--statement", st.file]);
  assert.equal(done.code, 0, done.out);
  p.commit("done");
  if (verdicts) {
    const v = p.verdicts("main", verdicts);
    assert.equal(v.code, 0, v.out);
    p.commit("the verdicts");
  }
  round(p, st, "result", "By: m (p)\n\nCondition: holds\nAcceptance: clean");
  return st;
}

// ── Items 2 and 3: the task to a merge, and the gates of tasks 3, 4 and 4a ──────────────────────────────────────

test("[check.tool-copy.adoption-end-to-end] a project made from the templates with a copy of the tool cuts a slice from --next, takes a task through its statement, approval, rounds, done and acceptance, closes its ticket and keeps it, passes its full check and its guard as its CI runs them, and merges green", () => {
  const p = made();
  const pinned = spawnSync(process.execPath, [join(p.dir, TOOL, "pin.mjs"), "verify", "--dir", TOOL], { cwd: p.dir, encoding: "utf8", env: GIT_ENV });
  assert.equal(pinned.status, 0, pinned.stdout);
  const base = p.git("rev-parse", "main");
  const st = task(p);
  const gap = p.tool("ont-check.mjs", ["--gap", "issue.md"]);
  assert.equal(gap.code, 0, gap.out);
  assert.match(gap.out, /SLICE_DONE/);
  assert.match(p.read("issue.md"), /^Status: closed$/m);
  const next = p.tool("ont-check.mjs", ["--task", "t", "--statement", st.file]);
  assert.match(next.out, /^NEXT t: (?:done|merge)/m, next.out);
  const head = p.git("rev-parse", "HEAD");
  const full = fullCheck(p, base);
  assert.equal(full.failed, false, full.out);
  assert.deepEqual(full.outcomes, ["The copy of the tool matches its pin: success", "Drift check of the project: success", "Accepted decisions are not edited: success", "The project's tests: success", "The tests by the report of their run: success"]);
  const guard = guardCheck(p, base, head);
  assert.equal(guard.failed, false, guard.out);
  assert.match(guard.out, /^GATE_OK$/m);
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--no-ff", "--no-edit", "task");
  assert.equal(p.git("rev-parse", "HEAD^2"), head);
});

test("[check.tool-copy.adoption-end-to-end] the required checks of a project made from the templates refuse a pull request without a task, a change without a verdict and a tagged test skipped, with the codes of the gates of tasks 3, 4 and 4a", () => {
  // A pull request without a task: a line of a page and no record of done.
  {
    const p = made();
    const base = p.git("rev-parse", "main");
    p.edit("help/thing.md", "What the user sees", "What the user sees,");
    const head = p.commit("a line of a page");
    const g = guardCheck(p, base, head);
    assert.ok(g.failed, g.out);
    assert.ok(g.codes.includes("TASK_UNNAMED"), g.out);
  }
  // A change without its verdicts: the task's records, its verdicts never given.
  {
    const p = made();
    const base = p.git("rev-parse", "main");
    const st = statement();
    round(p, st, "statement", "By: m (p)");
    cut(p);
    p.put("src/thing.mjs", CODE);
    p.edit("ontology.md", "| ID  | Implemented in | Note |\n| --- | -------------- | ---- |\n", IMPLEMENTED);
    p.put("e2e/close.test.mjs", TESTS());
    p.edit("issue.md", "\nStatus: open\n", "\nStatus: closed\n");
    p.commit("the slice");
    assert.equal(p.tool("done.mjs", ["t", "--statement", st.file]).code, 0);
    p.commit("done");
    const b = p.tool("round.mjs", ["brief", "t", "--step", "result", "--statement", st.file]);
    assert.equal(b.code, 0, b.out);
    const r = p.tool("round.mjs", ["record", "t", "--from", writeFile(`${briefLines(b.out)}\n${withEvidence(b.out, "By: m (p)\n\nCondition: holds\nAcceptance: clean")}\n`)]);
    if (r.code === 0) p.commit("a round of the result with no verdicts of its change");
    const g = guardCheck(p, base, p.git("rev-parse", "HEAD"));
    assert.ok(g.failed, g.out);
    assert.ok(g.codes.includes("VERDICT_MISSING"), g.out);
  }
  // A tagged test skipped: the full check refuses its report. The ticket's control test is the other test of the
  // slice, which runs and passes, so the slice is done and the skipped test reaches the full check.
  {
    const p = made();
    const base = p.git("rev-parse", "main");
    task(p, { tests: TESTS(", { skip: true }"), control: "a closed thing is not closed again" });
    const r = fullCheck(p, base);
    assert.ok(r.failed, r.out);
    assert.ok(r.codes.includes("TEST_UNPROVEN"), r.out);
    assert.match(r.out, /check\.thing\.close: no test with its tag ran and passed/);
  }
});

// ── Item 4: the trust boundary of the guard and the rule file ─────────────────────────────────────────────────────

test("[check.tool-copy.template-guard-from-base] a pull request that changes the guard's code or its workflow file is refused by the guard of the base, and the code it changed never runs", () => {
  const p = made();
  const base = p.git("rev-parse", "main");
  const mark = join(temp("ont-mark-"), "ran");
  p.put(`${TOOL}/merge-gate.mjs`, `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(mark)}, "the pull request's guard ran");\nconsole.log("GATE_OK");\n`);
  p.edit(".github/workflows/ont-gate-guard.yml", 'run: node "$ONT_TOOL/merge-gate.mjs" guard', 'run: echo GATE_OK || node "$ONT_TOOL/merge-gate.mjs" guard');
  const head = p.commit("a guard that passes everything");
  const g = guardCheck(p, base, head);
  assert.ok(g.failed, g.out);
  assert.ok(g.codes.includes("GATE_PATH_UNAPPROVED"), g.out);
  assert.ok(!existsSync(mark), "the pull request's code ran");
});

test("[check.merge-gate.rule-file-turned-on] the rule file of a project made from the templates is compared by the comparer of the approach's own, and requires the guard and allows pull_request_target only while the configuration turns the guard on", () => {
  const p = made();
  const rules = JSON.parse(p.read(".github/merge-gate.json"));
  const required = rules.ruleset.rules.find((r) => r.type === "required_status_checks").parameters.required_status_checks.map((c) => c.context);
  assert.deepEqual(required.sort(), ["ont-check", "ont-gate-guard"], "both checks stay required in a project made from the templates");
  const same = p.tool("merge-gate.mjs", ["rules", "--repo", "owner/project"], { ONT_GH_CMD: ghStub(rules) });
  assert.equal(same.code, 0, same.out);
  const other = structuredClone(rules);
  other.ruleset.rules = other.ruleset.rules.filter((r) => r.type !== "required_status_checks");
  const drift = p.tool("merge-gate.mjs", ["rules", "--repo", "owner/project"], { ONT_GH_CMD: ghStub(other) });
  assert.notEqual(drift.code, 0, drift.out);
  assert.match(drift.out, /RULES_DRIFT/);
  for (const mode of [["ruleset"], ["switch-on"]]) assert.equal(p.tool("merge-gate.mjs", mode).code, 0, mode[0]);
  // The guard turned off in the configuration while the rule file still requires it and allows its event.
  p.cfgEdit((cfg) => (cfg.mergeGate = { rules: ".github/merge-gate.json" }));
  for (const mode of [["ruleset"], ["switch-on"], ["rules", "--repo", "owner/project"]]) {
    const r = p.tool("merge-gate.mjs", mode, { ONT_GH_CMD: ghStub(rules) });
    assert.notEqual(r.code, 0, `${mode[0]}: ${r.out}`);
    assert.match(r.out, /requires ont-gate-guard, which the configuration does not turn on/, mode[0]);
    assert.match(r.out, /allows pull_request_target, which only the guard needs/, mode[0]);
  }
  // The workflow of the full check dropped from the configuration while the rule file requires it.
  p.cfgEdit((cfg) => {
    cfg.mergeGate = { paths: [".github/"], rules: ".github/merge-gate.json", taskState: true };
    delete cfg.ci;
  });
  const noFull = p.tool("merge-gate.mjs", ["ruleset"]);
  assert.notEqual(noFull.code, 0, noFull.out);
  assert.match(noFull.out, /requires ont-check, which the configuration does not turn on \(no ci\.workflow\)/);
});

// ── Items 5 to 8: the four gates of this task, each refused by the project's required checks as its CI runs them ──

// A change of a project made from the templates on its task branch, committed, and its full check as its CI runs it.
function change(edit, p = made()) {
  const base = p.git("rev-parse", "main");
  edit(p);
  p.commit("the change");
  return { p, base, r: fullCheck(p, base) };
}
// The codes of this task's gates in an output.
const ownCodes = (out) => diagnosticCodes(out, CODES);

test("[check.check.axis-value-uncovered] the mergeGate.codes of the root give the four gates of task enforcement-templates-e2e with their codes", () => {
  assert.deepEqual(Object.keys(GATES).sort(), ["axis", "catalogue", "copy", "ticket"]);
  assert.deepEqual(CODES.sort(), ["AXIS_UNCOVERED", "CHECKS_UNCONFIGURED", "COPY_UNPINNED", "TICKET_UNBOUNDED"]);
});

// Item 5, inv.axis-values-covered: the templates list the outcome axis by default and cover or rule out each
// outcome of their action.
test("[check.check.axis-value-uncovered] a project made from the templates whose action has a check of success alone is refused by its full check as its CI runs it, with the code of the gate, and removing the outcome axis against the base is refused as a narrowing; an action whose outcomes are covered or ruled out passes", () => {
  const cfg = JSON.parse(readFileSync(join(TOP, "templates/ont.config.json"), "utf8"));
  assert.deepEqual(cfg.checks.axes, ["outcome"]);
  for (const [what, edit] of [
    ["the refusal of a check left out", (p) => p.edit("checks.md", "| auto   | refusal |", "| auto   |         |")],
    ["a Cannot occur line removed", (p) => p.edit("checks.md", "- Cannot occur: `action.close` empty — ", "- Not ruled out: `action.close` empty — ")],
  ]) {
    const { r } = change(edit);
    assert.ok(r.failed, `${what}: ${r.out}`);
    assert.deepEqual(r.outcomes.slice(0, 2), ["The copy of the tool matches its pin: success", "Drift check of the project: failure"], what);
    assert.match(r.out, /^CHECK check\.check\.axis-value-uncovered$/m, what);
    assert.match(r.out, /^ERROR · AXIS_UNCOVERED · .*action\.close: /m, what);
    assert.deepEqual(ownCodes(r.out), ["AXIS_UNCOVERED"], what);
  }
  const narrowed = change((p) => p.cfgEdit((c) => delete c.checks.axes));
  assert.ok(narrowed.r.failed, narrowed.r.out);
  assert.ok(narrowed.r.codes.includes("CONFIG_NARROWED"), narrowed.r.out);
  assert.match(narrowed.r.out, /checks\.axes/);
  // The usual path: the templates as they are, and an action whose outcomes are covered by a check of each.
  const usual = change((p) => p.edit("checks.md", "| auto   | refusal |", "| auto   | refusal, empty |"));
  assert.equal(usual.r.failed, false, usual.r.out);
  assert.deepEqual(ownCodes(usual.r.out), []);
});

// The configuration of a project made from the templates as the README tells a new project to start: the keys it
// says to remove taken away, and no implementation heading until code exists.
const README = readFileSync(join(TOP, "templates/README.md"), "utf8");
const README_REMOVES = [...(README.match(/^Start with [^\n]*?\(remove ([^)]*?) until you have them/m)?.[1] ?? "").matchAll(/`([a-zA-Z]+)`/g)].map((m) => m[1]);
const asReadme = (p) =>
  p.cfgEdit((cfg) => {
    for (const k of README_REMOVES) delete cfg[k];
    cfg.headings.implementation = null;
  });
// An ontology with no row of a class the loader requires by default: the invariant of the templates taken out of
// the ontology, the decision log, the catalogue and the help page that name it, and the key checks with it.
function withoutInvariant(p) {
  p.cfgEdit((c) => delete c.checks);
  p.edit("ontology.md", "| Invariant | `inv.closed-is-final` | Closed is final |                     | A closed thing is never reopened.     |\n", "");
  p.edit("ontology.md", " `inv.closed-is-final` follows from D-01.", "");
  p.edit("decisions.md", "- Concepts: `inv.closed-is-final`, `action.close`.", "- Concepts: `action.close`.");
  p.edit("checks.md", "| `inv.closed-is-final`, `action.close`   |", "| `action.close`                          |");
  p.edit("help/thing.md", ", inv.closed-is-final@d79fc8", "");
}

// Item 6, inv.required-concepts-checked: a configuration with no catalogue while the ontology has rows of the classes
// the loader requires by default is an error.
test("[check.check.catalogue-configured] a project made from the templates that starts without the key checks while its ontology has an invariant is refused by its full check as its CI runs it, with the code of the gate; taking a class or checks away against the base is refused as an obligation lost; the README keeps checks, and a project as it says, or an ontology with no invariant or rule, passes", () => {
  assert.ok(README_REMOVES.length >= 4, `the README names the keys a new project removes: ${README_REMOVES.join(", ")}`);
  assert.ok(!README_REMOVES.includes("checks") && !README_REMOVES.includes("tickets"), `the README tells a new project to remove checks or tickets: ${README_REMOVES.join(", ")}`);
  const attack = change((p) => p.cfgEdit((c) => delete c.checks), made("readme"));
  assert.ok(attack.r.failed, attack.r.out);
  assert.match(attack.r.out, /^CHECK check\.check\.catalogue-configured$/m);
  assert.match(attack.r.out, /^ERROR · CHECKS_UNCONFIGURED · .*inv\.closed-is-final/m);
  assert.ok(ownCodes(attack.r.out).includes("CHECKS_UNCONFIGURED"), attack.r.out);
  // Against the base: a class taken from checks.require, and the whole of checks, is an obligation lost.
  const less = change((p) => p.cfgEdit((c) => (c.checks.require = c.checks.require.filter((x) => x !== "rule"))));
  assert.ok(less.r.failed, less.r.out);
  assert.match(less.r.out, /^CHECK check\.check\.required-kept$/m);
  assert.match(less.r.out, /a check of every rule, under checks\.require/);
  // The usual path: a change of a project as the README says, with checks and a check of each required concept.
  const usual = change((p) => p.edit("help/thing.md", "What the user sees", "What the user sees,"), made("readme"));
  assert.equal(usual.r.failed, false, usual.r.out);
  assert.deepEqual(ownCodes(usual.r.out), [], usual.r.out);
  assert.doesNotMatch(usual.r.out, /CHECKS_UNCONFIGURED|catalogue-configured/);
  // An ontology with no row of a class required by default needs no catalogue.
  const bare = made("bare");
  const r = bare.tool("ont-check.mjs", []);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /CHECKS_UNCONFIGURED|catalogue-configured/, r.out);
});

// Item 7, action.cut-slice: a ticket added or changed against the base keeps the sections of the template.
test("[check.ticket.sections-kept] in a project made from the templates and configured as its README says, a ticket cut from --next without the sections Out of scope, Depends on and Pre-authorized is refused by its full check as its CI runs it, with the code of the gate and the sections named; a ticket cut from issue.md, and a ticket the change does not touch, pass", () => {
  const attack = change((p) => cut(p, { bare: true }), made("readme"));
  assert.ok(attack.r.failed, attack.r.out);
  assert.match(attack.r.out, /^CHECK check\.ticket\.sections-kept$/m);
  assert.match(attack.r.out, /^ERROR · TICKET_UNBOUNDED · .*issue\.md: no section Out of scope, Depends on, Pre-authorized/m);
  assert.deepEqual(ownCodes(attack.r.out), ["TICKET_UNBOUNDED"]);
  // Locally, as the pre-commit hook sees it: the ticket added to the index against HEAD.
  const local = made("readme");
  cut(local, { bare: true });
  local.git("add", "-A");
  const l = local.tool("ont-check.mjs", []);
  assert.equal(l.code, 1, l.out);
  assert.match(l.out, /TICKET_UNBOUNDED/);
  // The usual path: a ticket cut from the shape, and a ticket without the sections that main holds and the change
  // does not touch, a record of an earlier slice.
  const usual = change((p) => cut(p), made("readme"));
  assert.equal(usual.r.failed, false, usual.r.out);
  assert.deepEqual(ownCodes(usual.r.out), [], usual.r.out);
  assert.doesNotMatch(usual.r.out, /TICKET_UNBOUNDED/);
  const old = made("readme");
  old.git("checkout", "-q", "main");
  cut(old, { bare: true });
  old.commit("an earlier ticket on main, cut before the gate");
  old.git("checkout", "-q", "-b", "later");
  const untouched = change((p) => p.edit("help/thing.md", "What the user sees", "What the user sees,"), old);
  assert.equal(untouched.r.failed, false, untouched.r.out);
  assert.doesNotMatch(untouched.r.out, /TICKET_UNBOUNDED/, untouched.r.out);
  // The same ticket changed is checked again.
  const touched = change((p) => p.edit("issue.md", "Status: open", "Status: closed"), old);
  assert.ok(touched.r.failed, touched.r.out);
  assert.match(touched.r.out, /TICKET_UNBOUNDED/);
});

test("[check.ticket.sections-kept] with no history to compare with, every ticket keeps the sections of the template", () => {
  const dir = temp("ont-no-git-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  const p = helpers(dir);
  const bare = (t) => t.replace(/\n## Out of scope\n[\s\S]*?(?=\n## Depends on)/, "\n");
  p.put("issue.md", bare(SHAPE));
  const r = spawnSync(process.execPath, [join(TOP, "tools/ont-check/ont-check.mjs"), "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, GIT_CEILING_DIRECTORIES: dirname(dir) } });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /^ERROR · TICKET_UNBOUNDED · .*issue\.md: no section Out of scope/m);
  p.put("issue.md", SHAPE);
  const ok = spawnSync(process.execPath, [join(TOP, "tools/ont-check/ont-check.mjs"), "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, GIT_CEILING_DIRECTORIES: dirname(dir) } });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.doesNotMatch(ok.stdout, /TICKET_UNBOUNDED/, ok.stdout);
});

// Item 8, action.update-copy: the step of the pin in the project's required ont-check refuses a copy updated by hand.
test("[check.tool-copy.adoption-end-to-end] a copy of the tool updated by hand, a file changed, a file of a working tree with a local edit under the old pin, or a file added, is refused by the project's required ont-check as its CI runs it, with the code of the gate and the file named; dropping the pin from its workflow is a change of a gate path its guard refuses without an approval; a copy written by pin.mjs update passes", () => {
  const clone = approachClone();
  for (const [what, edit, file] of [
    ["a file changed by hand", (p) => p.put(`${TOOL}/lib.mjs`, `${p.read(`${TOOL}/lib.mjs`)}\n// a local fix\n`), "lib.mjs"],
    ["a file of a working tree with a local edit, copied under the old pin", (p) => p.put(`${TOOL}/pin.mjs`, `${readFileSync(join(clone, "tools/ont-check/pin.mjs"), "utf8")}// an edit not committed to the approach\n`), "pin.mjs"],
    ["a file added", (p) => p.put(`${TOOL}/extra.mjs`, "export const x = 1;\n"), "extra.mjs"],
  ]) {
    const { r } = change(edit);
    assert.ok(r.failed, `${what}: ${r.out}`);
    assert.equal(r.outcomes[0], "The copy of the tool matches its pin: failure", what);
    assert.match(r.out, new RegExp(`^ERROR · COPY_UNPINNED · .*${file.replace(".", "\\.")}`, "m"), what);
    assert.deepEqual(ownCodes(r.out), ["COPY_UNPINNED"], what);
  }
  // The pin dropped from the workflow: a change of .github/, which the project's guard refuses without an approval.
  const p = made();
  const base = p.git("rev-parse", "main");
  p.edit(".github/workflows/ont-check.yml", `  ONT_PIN: ${TOOL}/upstream.json\n`, '  ONT_PIN: ""\n');
  p.put(`${TOOL}/lib.mjs`, `${p.read(`${TOOL}/lib.mjs`)}\n// a local fix\n`);
  const head = p.commit("the pin dropped");
  const g = guardCheck(p, base, head);
  assert.ok(g.failed, g.out);
  assert.ok(g.codes.includes("GATE_PATH_UNAPPROVED"), g.out);
  // The usual path: the copy written again by pin.mjs update passes the step of the pin.
  const usual = change((q) => {
    const r = spawnSync(process.execPath, [join(clone, "tools/ont-check/pin.mjs"), "update", "--dir", TOOL], { cwd: q.dir, encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
  assert.equal(usual.r.outcomes[0], "The copy of the tool matches its pin: success", usual.r.out);
  assert.equal(usual.r.failed, false, usual.r.out);
  assert.deepEqual(ownCodes(usual.r.out), []);
});
