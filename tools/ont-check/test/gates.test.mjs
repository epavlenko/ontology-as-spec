// The gate of the records of stages and gates (rule.gates-required, D-298) and the end of a goal (derived.goal-done,
// D-298). --gates refuses with AUDIT_KEY_OPEN what it names where the configuration at the base, or else its own,
// sets gatesRequired, and names it as information before; the attack on a copy of the root removes, doubles and
// holds back records and is refused, while the root as it is refuses only the records that still wait. --goal reads
// the end of a goal from the records and the configuration of HEAD: each expected probe met by one record of its own.
// ont: rule.gates-required, action.check-gates, action.check-goal, derived.goal-done, field.goal-end.task-records, field.goal-end.proofs, field.gate-proof.codes
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { diagnosticCodes } from "../gate-record.mjs";
import { loadConfig, parseObligationRecords } from "../lib.mjs";
import { isGatePath } from "../merge-gate.mjs";
import { gateProofOf, goalProofLacks, goalTaskLack, parseTaskRecords } from "../tasks.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const EXAMPLE = join(TOP, "example");
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "NODE_TEST_CONTEXT"]) delete GIT_ENV[k];

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name) => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
const gitIn = (dir) => (...a) => {
  const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
  assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
const commitIn = (dir, msg = "step") => {
  const git = gitIn(dir);
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", msg);
  return git("rev-parse", "HEAD");
};
// The items of a block of the output under its label, or null when the label is not printed.
const block = (out, label) => {
  const at = out.indexOf(label);
  if (at < 0) return null;
  const lines = out.slice(at).split("\n").slice(1);
  const end = lines.findIndex((l) => !l.startsWith("  "));
  return lines.slice(0, end < 0 ? undefined : end).map((l) => l.trim());
};

// ---- The required --gates on a copy of the example --------------------------------------------------------------

const KEYS = [
  { key: "rule.loan-period", group: "G1", stage: "code", decision: "caught by other gates" },
  { key: "derived.overdue", group: "G3", stage: "any-time", decision: "not of this project" },
  { key: "action.checkout", group: "G4", stage: "merge", decision: "gate", task: "task-a" },
];
const RECORD = {
  "rule.loan-period": "| `rule.loan-period` | code | mark: caught by other gates | `check.item.one-open-loan` | the check of one open loan holds it |",
  "derived.overdue": "| `derived.overdue` | any-time | mark: not of this project | `ent.loan` | a loan is the library's |",
  "action.checkout": "| `action.checkout` | merge | gate | `check.item.one-open-loan` | the check of one open loan holds it |",
};
const ALL = Object.values(RECORD);
const WAITS = "| `action.checkout` | merge | waits for task-a | | the step: a checkout merged with no check |";
const OUTSIDE_ROW = "| `rule.gone` | code | mark: caught by other gates | `check.item.one-open-loan` | held |";
const HEAD = "## Stages and gates\n\nThe records of the fixture.\n\n| Key | Stage | Gate or mark | Held by | Reason |\n| --- | --- | --- | --- | --- |\n";

// A copy of the example with the heading of stages and gates, the list of keys or none, and its records. setting
// gives the configuration's gatesRequired, base, when given, the one of a commit made before, passed as --base.
const runGates = ({ rows = ALL, list = true, heading = true, setting, base }) => {
  const dir = temp("gates-required-");
  cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !src.includes(join("verify", "runs")) });
  const cfgPath = join(dir, "ont.config.json");
  const plain = JSON.parse(readFileSync(cfgPath, "utf8"));
  const cfgWith = (required) => {
    const c = { ...plain, headings: heading ? { ...plain.headings, gates: "## Stages and gates" } : plain.headings, goals: { g: ["task-a"] } };
    if (list) c.auditKeys = "audit-keys.json";
    if (required != null) c.gatesRequired = required;
    return JSON.stringify(c, null, 2);
  };
  if (list) writeFileSync(join(dir, "audit-keys.json"), JSON.stringify({ audit: "fixture", keys: KEYS }, null, 2));
  const ontology = join(dir, "ontology.md");
  if (heading) writeFileSync(ontology, readFileSync(ontology, "utf8").replace("## Retired IDs", `${HEAD}${rows.join("\n")}\n\n## Retired IDs`));
  const args = ["--gates"];
  if (base !== undefined) {
    writeFileSync(cfgPath, cfgWith(base));
    gitIn(dir)("init", "-q", "-b", "main");
    args.push("--base", commitIn(dir, "base"));
  }
  writeFileSync(cfgPath, cfgWith(setting));
  const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", cfgPath, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};

// [state, the rows, the label --gates names it under, the items it names]
const STATES = [
  ["a key with no record", ALL.slice(1), "keys of the audit with no record", ["rule.loan-period"]],
  ["a key with two records", [...ALL, RECORD["rule.loan-period"]], "keys of the audit with two records or more", [/^rule\.loan-period: ontology\.md:\d+, ontology\.md:\d+$/]],
  ["a key with three records", [...ALL, RECORD["rule.loan-period"], RECORD["rule.loan-period"]], "keys of the audit with two records or more", [/^rule\.loan-period: (ontology\.md:\d+, ){2}ontology\.md:\d+$/]],
  ["a record that waits for its task", [...ALL.slice(0, 2), WAITS], "records that wait for the gate of their task", ["task-a (1): action.checkout"]],
  ["a record of a key neither listed nor an obligation", [...ALL, OUTSIDE_ROW], "records of a key neither in the list of the audit's keys nor an obligation of the ontology", [/^rule\.gone: ontology\.md:\d+$/]],
];
// [where the key is set, the options, whether --gates is in force]
const SETTINGS = [
  ["the configuration sets it, no --base", { setting: true }, true],
  ["the base sets it, the configuration of the change drops it", { setting: undefined, base: true }, true],
  ["the base sets it, the configuration of the change sets it false", { setting: false, base: true }, true],
  ["the configuration of the change brings it, the base has none", { setting: true, base: null }, false],
  ["neither sets it, no --base", { setting: undefined }, false],
];
const same = (items, want) => items.length === want.length && want.every((w, i) => (typeof w === "string" ? items[i] === w : w.test(items[i])));

for (const [state, rows, label, want] of STATES)
  test(`[check.audit-key.gates-required] [check.audit-key.gates-not-in-force] ${state}: refused with AUDIT_KEY_OPEN where gatesRequired is in force, information before`, () => {
    for (const [where, opts, inForce] of SETTINGS) {
      const name = `${state}; ${where}`;
      const r = runGates({ rows, ...opts });
      if (inForce) {
        assert.equal(r.code, 1, `${name}\n${r.out}`);
        assert.ok(same(block(r.out, `ERROR · AUDIT_KEY_OPEN · ${label}`) ?? [], want), `${name}\n${r.out}`);
        assert.deepEqual(diagnosticCodes(r.out, ["AUDIT_KEY_OPEN"]), ["AUDIT_KEY_OPEN"], name);
        assert.match(r.out, /^DRIFT: /m, name);
        assert.doesNotMatch(r.out, /--gates is information/, name);
      } else {
        assert.equal(r.code, 0, `${name}\n${r.out}`);
        assert.ok(same(block(r.out, `info · ${label}`) ?? [], want), `${name}\n${r.out}`);
        assert.deepEqual(diagnosticCodes(r.out, ["AUDIT_KEY_OPEN"]), [], name);
        assert.match(r.out, /^info · --gates is information: .*does not set gatesRequired \(rule\.gates-required\)$/m, name);
        assert.match(r.out, /^ONT_OK$/m, name);
      }
    }
  });

test("[check.audit-key.gates-required] every record in order passes where the key is in force and names nothing, and dropping the key is a narrowing", () => {
  for (const [where, opts] of SETTINGS.filter(([, , f]) => f)) {
    const r = runGates({ rows: ALL, ...opts });
    assert.match(r.out, /^GATES · 3 keys · 0 with no record · 0 with two records or more · 0 waiting$/m, where);
    assert.doesNotMatch(r.out, /AUDIT_KEY_OPEN|--gates is information/, where);
    // A change that drops the key its base sets is a narrowing of the configuration, refused on its own.
    if (opts.base === true && opts.setting !== true) {
      assert.equal(r.code, 1, `${where}\n${r.out}`);
      assert.deepEqual([...r.out.matchAll(/^ERROR · ([A-Z][A-Z0-9_]*) · /gm)].map((m) => m[1]), ["CONFIG_NARROWED"], `${where}\n${r.out}`);
      assert.match(r.out, /ont\.config\.json#gatesRequired/, where);
    } else {
      assert.equal(r.code, 0, `${where}\n${r.out}`);
      assert.match(r.out, /^ONT_OK$/m, where);
    }
  }
});

test("[check.audit-key.gates-required] [check.audit-key.gates-not-in-force] with a heading and no list, the obligations of the ontology; with neither, one line in either case", () => {
  const noList = (setting) => runGates({ list: false, rows: [RECORD["rule.loan-period"], RECORD["rule.loan-period"]], setting });
  const on = noList(true);
  assert.equal(on.code, 1, on.out);
  const missing = block(on.out, "ERROR · AUDIT_KEY_OPEN · obligations of the ontology with no record");
  assert.ok(missing?.includes("derived.overdue") && missing.includes("action.checkout") && !missing.includes("rule.loan-period"), on.out);
  assert.match(block(on.out, "ERROR · AUDIT_KEY_OPEN · obligations of the ontology with two records or more")?.[0] ?? "", /^rule\.loan-period: ontology\.md:\d+, ontology\.md:\d+$/);
  const off = noList(undefined);
  assert.equal(off.code, 0, off.out);
  assert.ok(block(off.out, "info · obligations of the ontology with no record")?.includes("derived.overdue"), off.out);
  for (const setting of [true, undefined]) {
    const neither = runGates({ list: false, heading: false, setting });
    assert.equal(neither.code, 0, neither.out);
    assert.equal(neither.out.split("\n").filter((l) => l.startsWith("info · no obligations listed")).length, 1, neither.out);
    assert.doesNotMatch(neither.out, /AUDIT_KEY_OPEN|^GATES ·/m);
  }
});

test("[check.audit-key.gates-not-in-force] gatesRequired is a boolean of the configuration, true only when it says true", () => {
  const cfgPath = join(EXAMPLE, "ont.config.json");
  const raw = JSON.parse(readFileSync(cfgPath, "utf8"));
  assert.equal(loadConfig(cfgPath, JSON.stringify({ ...raw, gatesRequired: true })).gatesRequired, true);
  for (const v of [false, undefined, "true", 1]) assert.equal(loadConfig(cfgPath, JSON.stringify({ ...raw, gatesRequired: v })).gatesRequired, false, String(v));
});

// ---- The attack on a copy of the root ---------------------------------------------------------------------------

const ROOT_KEYS = ["classes", "scoped", "ontology", "headings", "auditKeys", "root", "decisions", "checks", "goals", "external"];
const rootCfg = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const rootRecords = parseObligationRecords(readFileSync(join(TOP, "ontology.md"), "utf8"), rootCfg.headings.gates);
let rootOnce = null;
// A copy of the root's tree with its configuration trimmed to what --gates reads and gatesRequired as the root has it;
// change edits the ontology's text.
const runRoot = (change = (md) => md) => {
  if (!rootOnce) {
    rootOnce = temp("gates-root-");
    cpSync(TOP, rootOnce, { recursive: true, filter: (src) => !/[/\\](\.git|node_modules|reviews)$/.test(src) });
    const trimmed = Object.fromEntries(ROOT_KEYS.filter((k) => k in rootCfg).map((k) => [k, rootCfg[k]]));
    writeFileSync(join(rootOnce, "ont.config.json"), JSON.stringify({ ...trimmed, gatesRequired: rootCfg.gatesRequired }, null, 2));
  }
  const ontology = join(rootOnce, "ontology.md");
  const text = readFileSync(join(TOP, "ontology.md"), "utf8");
  writeFileSync(ontology, change(text));
  try {
    const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(rootOnce, "ont.config.json"), "--gates"], { encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    writeFileSync(ontology, text);
  }
};
const rowOf = (text, key) => text.split("\n").find((l) => l.startsWith(`| \`${key}\``) && l.split("|").length === 7 && /\| (gate|mark: |waits for )/.test(l));

test("[check.audit-key.gates-required-attack] the root sets gatesRequired, and its gate holds the workflow, the tool and the configuration as gate paths", () => {
  assert.equal(rootCfg.gatesRequired, true);
  assert.deepEqual(rootCfg.mergeGate.codes["enforcement-goal-check"], ["AUDIT_KEY_OPEN"]);
  for (const p of ["ont.config.json", "tools/ont-check/ont-check.mjs", ".github/workflows/ont-check.yml"]) assert.ok(isGatePath(p, rootCfg.mergeGate.paths), p);
  // The step of the full check runs --gates of both configurations on the base of the pull request, with no continue-on-error.
  const wf = readFileSync(join(TOP, ".github/workflows/ont-check.yml"), "utf8");
  const step = wf.slice(wf.indexOf("- name: The gate of the records of stages and gates"));
  const body = step.slice(0, step.indexOf("\n      - ", 1) < 0 ? undefined : step.indexOf("\n      - ", 1));
  assert.match(body, /BASE: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
  assert.match(body, /--config ont\.config\.json --gates --base "\$BASE"/);
  assert.match(body, /--config example\/ont\.config\.json --gates --base "\$BASE"/);
  assert.doesNotMatch(body, /continue-on-error/);
});

test("[check.audit-key.gates-required-attack] the root refuses only the records that still wait; a removed, doubled or held-back record is refused with AUDIT_KEY_OPEN", () => {
  const waiting = rootRecords.filter((r) => r.hold.form === "waits");
  const usual = runRoot();
  if (!waiting.length) {
    assert.equal(usual.code, 0, usual.out);
    assert.match(usual.out, /^ONT_OK$/m);
  } else {
    // Until the tasks they wait for are merged, those records alone are named.
    assert.equal(usual.code, 1, usual.out);
    assert.equal(usual.out.match(/^ERROR · /gm).length, 1, usual.out);
    const named = block(usual.out, "ERROR · AUDIT_KEY_OPEN · records that wait for the gate of their task");
    assert.deepEqual(named.flatMap((l) => l.split(": ")[1].split(", ")).sort(), waiting.map((r) => r.key).sort(), usual.out);
  }
  const gate = rootRecords.find((r) => r.hold.form === "gate" && r.key === "action.walk-blind");
  assert.ok(gate, "action.walk-blind is a gate");
  const row = rowOf(readFileSync(join(TOP, "ontology.md"), "utf8"), gate.key);
  assert.ok(row, gate.key);
  for (const [attack, change, label, item] of [
    ["a record removed", (md) => md.replace(`${row}\n`, ""), "keys of the audit with no record", gate.key],
    ["a record doubled", (md) => md.replace(`${row}\n`, `${row}\n${row}\n`), "keys of the audit with two records or more", gate.key],
    ["a gate turned back into a wait", (md) => md.replace(`${row}\n`, `| \`${gate.key}\` | ${gate.stage} | waits for enforcement-config-release | | held back |\n`), "records that wait for the gate of their task", "enforcement-config-release"],
  ]) {
    const r = runRoot(change);
    assert.equal(r.code, 1, `${attack}\n${r.out}`);
    const items = block(r.out, `ERROR · AUDIT_KEY_OPEN · ${label}`);
    assert.ok(items?.some((l) => l.includes(item)), `${attack}\n${r.out}`);
    assert.deepEqual(diagnosticCodes(r.out, ["AUDIT_KEY_OPEN"]), ["AUDIT_KEY_OPEN"], attack);
  }
});

// The attack by the same pull request: it removes a record and weakens its own check, so that ont-check of the pull
// request may pass; the guard of the merge refuses the change of a gate path no approval names, with its code.
test("[check.audit-key.gates-required-attack] a pull request that removes a record and weakens its own check in the same change is refused by the guard with GATE_PATH_UNAPPROVED", () => {
  const repo = temp("gates-same-pr-");
  const git = gitIn(repo);
  const put = (p, text) => {
    mkdirSync(dirname(join(repo, p)), { recursive: true });
    writeFileSync(join(repo, p), text);
  };
  git("init", "-q", "-b", "main");
  cpSync(TOOLS, join(repo, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const cfg = { classes: { ent: "Entity" }, ontology: "ontology.md", reviewRounds: { dir: "reviews/rounds" }, taskRecords: { dir: "reviews/tasks" }, records: { latinOnly: true }, mergeGate: rootCfg.mergeGate, gatesRequired: true };
  put("ont.config.json", JSON.stringify(cfg, null, 2));
  const wf = readFileSync(join(TOP, ".github/workflows/ont-check.yml"), "utf8");
  put(".github/workflows/ont-check.yml", wf);
  const row = "| `action.walk-blind` | release | gate | `check.release.walked-blind` | held |";
  put("ontology.md", `# Ontology\n\n## Stages and gates\n\n| Key | Stage | Gate or mark | Held by | Reason |\n| --- | --- | --- | --- | --- |\n${row}\n`);
  for (const d of ["reviews/rounds", "reviews/tasks"]) put(`${d}/.keep`, "");
  const base = commitIn(repo, "main");
  const guard = (weaken) => {
    git("checkout", "-q", "-B", "pr", base);
    put("ontology.md", readFileSync(join(repo, "ontology.md"), "utf8").replace(`${row}\n`, ""));
    weaken();
    const head = commitIn(repo, "the attack");
    git("checkout", "-q", "main");
    const r = spawnSync("node", [join(repo, "tools/ont-check/merge-gate.mjs"), "guard", "--config", join(repo, "ont.config.json"), "--base", base, "--head", head], { cwd: repo, encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  for (const [attack, weaken, path] of [
    ["gatesRequired dropped from the configuration", () => put("ont.config.json", JSON.stringify({ ...cfg, gatesRequired: undefined }, null, 2)), "ont.config.json"],
    ["the step of --gates removed from the workflow", () => put(".github/workflows/ont-check.yml", wf.replace(/ --gates --base "\$BASE"/g, "")), ".github/workflows/ont-check.yml"],
    ["--gates made to pass in the tool", () => put("tools/ont-check/ont-check.mjs", readFileSync(join(repo, "tools/ont-check/ont-check.mjs"), "utf8").replace("baseOf.raw.gatesRequired === true", "false")), "tools/ont-check/ont-check.mjs"],
  ]) {
    const r = guard(weaken);
    assert.equal(r.code, 1, `${attack}\n${r.out}`);
    assert.match(r.out, /^CODE GATE_PATH_UNAPPROVED$/m, attack);
    assert.match(r.out, new RegExp(`^  ${path.replace(/[.]/g, "\\.")}: no record of a gate change`, "m"), `${attack}\n${r.out}`);
    assert.match(r.out, /^GATE_REFUSED$/m, attack);
  }
  // The usual path: the record removed alone changes no gate path, so the guard lets it by and --gates holds it.
  const plain = guard(() => {});
  assert.match(plain.out, /changed 1 paths, 0 of them gate paths/, plain.out);
  assert.doesNotMatch(plain.out, /GATE_PATH_UNAPPROVED/, plain.out);
});

// ---- --goal on a copy of the templates --------------------------------------------------------------------------

const C = (c) => c.padEnd(40, "0");
// A record of a gate proof of the task t, by its fields.
const proofText = (f) =>
  ["Record: gate-proof", "Gate: t", ...Object.entries(f).map(([k, v]) => `${k}: ${v}`), `Time: ${f.Time ?? "2026-12-01T00:00:00Z"}`, ""].filter((l, i, a) => !(l.startsWith("Time:") && a.indexOf(l) !== i)).join("\n");
const prRefusal = (pr, head, base, extra = {}) => ({ Kind: "refusal", Probe: `pr ${pr}`, Result: "refused", "Refused-by": "ont-check", Head: head, Base: base, Check: "ont-check · failure", Run: `${pr} · https://example.org/runs/${pr}`, Required: "ont-check · failure", Answer: 'Required status check "ont-check" is failing.', Codes: "DECISION_UNNAMED", ...extra });
const prPass = (pr, head, base, merge, extra = {}) => ({ Kind: "pass", Probe: `pr ${pr}`, Result: "merged", Head: head, Base: base, Check: "ont-check · success", Run: `${pr} · https://example.org/runs/${pr}`, Required: "ont-check · success", Merge: merge, ...extra });
const stepRefusal = (head, extra = {}) => ({ Kind: "refusal", Probe: "step next", Result: "refused", "Refused-by": "ont-check --next", Head: head, Check: "ont-check --next · failure", Answer: "ERROR · DECISION_UNNAMED · D-02: names no concept", Codes: "DECISION_UNNAMED", ...extra });
const EXPECTED = [
  { kind: "refusal", check: "ont-check", code: "DECISION_UNNAMED", about: "the attack of a pull request" },
  { kind: "pass", check: "ont-check", about: "the next pull request" },
  { kind: "refusal", check: "ont-check --next", code: "DECISION_UNNAMED", about: "the attack of the step" },
];

// The templates with the tool in a repository: main's first commit holds the gate's codes, the second the records
// of gate proofs records(main) gives; goalEnd and taskRecords as given; origin/main at the last commit unless off.
function goalRepo({ records, expected = EXPECTED, taskRecords = false, codes = { t: ["DECISION_UNNAMED"] }, origin = true, offMain = false, tasks = ["t"], gatesByTests }) {
  const dir = temp("goal-end-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const cfgPath = join(dir, "ont.config.json");
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  const write = (c) => writeFileSync(cfgPath, JSON.stringify(c, null, 2));
  const base = { ...cfg, reviewRounds: { dir: "reviews/rounds" }, taskRecords: { dir: "reviews/tasks" }, goals: { g: tasks }, goalEnd: { g: { taskRecords, ...(gatesByTests ? { gatesByTests } : {}), proofs: { t: expected } } } };
  write({ ...base, mergeGate: { ...(cfg.mergeGate ?? {}), paths: ["tools/ont-check/"], codes: {} } });
  for (const d of ["reviews/rounds", "reviews/tasks"]) {
    mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, d, ".keep"), "");
  }
  const git = gitIn(dir);
  git("init", "-q", "-b", "main");
  const before = commitIn(dir, "before the gate");
  write({ ...base, mergeGate: { ...(cfg.mergeGate ?? {}), paths: ["tools/ont-check/"], codes } });
  const gateOn = commitIn(dir, "the gate's codes");
  const list = records({ before, gateOn });
  list.forEach((f, i) => {
    const p = join(dir, "reviews/tasks", `2026120${1 + Math.floor(i / 10)}T00000${i % 10}Z-t-gate-proof.md`);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, typeof f === "string" ? f : proofText(f));
  });
  const tip = commitIn(dir, "the records");
  if (origin) git("update-ref", "refs/remotes/origin/main", tip);
  if (offMain) {
    git("checkout", "-q", "-b", "side");
    commitIn(dir, "off main");
  }
  const r = spawnSync("node", [join(dir, "tools/ont-check/ont-check.mjs"), "--config", cfgPath, "--goal", "g"], { cwd: dir, encoding: "utf8", env: GIT_ENV });
  return { code: r.status, out: r.stdout + r.stderr, git };
}
const FULL = ({ before, gateOn }) => [prRefusal(5, C("a"), gateOn), prPass(6, C("b"), gateOn, gateOn), stepRefusal(gateOn)];
const LACKS = "ERROR · the goal g is not done at";
const lacks = (out) => block(out, LACKS) ?? [];

test("[check.goal-end.lacks-named] every expected probe met by a record of its own: the goal is done at HEAD", () => {
  const r = goalRepo({ records: FULL });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^GOAL g · 1 tasks, not read by their records · 3 probes expected of 1 gates$/m);
  assert.match(r.out, new RegExp(`^GOAL g: done at ${r.git("rev-parse", "HEAD")}$`, "m"));
  assert.match(r.out, /^info · the tasks of the goal g are not read by their records \(goalEnd\.g\.taskRecords is false\): t$/m);
});

test("[check.goal-end.lacks-named] each probe whose record is missing, or does not count, is named, and the goal is not done", () => {
  const one = (n) => ({ before, gateOn }) => FULL({ before, gateOn }).map((f, i) => (i === n ? null : f)).filter(Boolean);
  const swap = (n, change) => (c) => FULL(c).map((f, i) => (i === n ? change(f, c) : f));
  for (const [what, records, about] of [
    ["the refusal of the pull request missing", one(0), "the attack of a pull request"],
    ["the pass missing", one(1), "the next pull request"],
    ["the refusal of the step missing", one(2), "the attack of the step"],
    ["a refusal by another check", swap(0, (f) => ({ ...f, "Refused-by": "ont-gate-guard", Check: "ont-gate-guard · failure" })), "the attack of a pull request"],
    ["a refusal by a check that ran but was not required", swap(0, (f) => ({ ...f, Required: "ont-gate-guard · failure" })), "the attack of a pull request"],
    ["a refusal with another gate's code", swap(0, (f) => ({ ...f, Codes: "VERDICT_MISSING" })), "the attack of a pull request"],
    ["a refusal with no codes", swap(0, ({ Codes, ...f }) => f), "the attack of a pull request"],
    ["a pass on a base before the gate's codes", swap(1, (f, c) => ({ ...f, Base: c.before })), "the next pull request"],
    ["a pass through a check that failed", swap(1, (f) => ({ ...f, Required: "ont-check · failure", Check: "ont-check · failure" })), "the next pull request"],
    ["a record of another task", swap(2, (f) => proofText(f).replace("Gate: t", "Gate: u")), "the attack of the step"],
  ]) {
    const r = goalRepo({ records });
    assert.equal(r.code, 1, `${what}\n${r.out}`);
    assert.doesNotMatch(r.out, /^GOAL g: done/m, what);
    const named = lacks(r.out).filter((l) => l.startsWith("t: no record of a gate proof"));
    assert.equal(named.length, 1, `${what}\n${r.out}`);
    assert.ok(named[0].includes(`(${about})`), `${what}\n${named[0]}`);
  }
});

// A record of done of the task t on a commit, as done.mjs writes it.
const doneText = (commit) =>
  ["Record: done", "Task: t", `Commit: ${commit}`, `Statement-hash: ${"a".repeat(64)}`, "Time: 2026-11-30T00:00:00Z", "Checks:", "- npm test · pass", ""].join("\n");

// The class: a gate switched on before mergeGate.codes named it. The gates of the first tasks of a goal were in
// force by their merge, the commit of their record of done, while the configuration at the base of their pass
// named no code of theirs; a pass on such a base counts, and one on a base the merge of the gate's task is not in
// does not.
test("[check.goal-end.lacks-named] a pass counts on a base the gate's task was merged into by its record of done, though the configuration there names no code of it", () => {
  const none = {};
  const counted = goalRepo({ codes: none, records: ({ before, gateOn }) => [doneText(before), ...FULL({ before, gateOn })] });
  assert.equal(counted.code, 0, counted.out);
  const after = goalRepo({ codes: none, records: ({ before, gateOn }) => [doneText(gateOn), ...FULL({ before, gateOn }).map((f, i) => (i === 1 ? { ...f, Base: before } : f))] });
  assert.equal(after.code, 1, after.out);
  assert.deepEqual(lacks(after.out).filter((l) => l.startsWith("t: no record of a gate proof")).map((l) => l.includes("(the next pull request)")), [true], after.out);
  const neither = goalRepo({ codes: none, records: FULL });
  assert.deepEqual(lacks(neither.out).filter((l) => l.startsWith("t: no record of a gate proof")).map((l) => l.includes("(the next pull request)")), [true], neither.out);
});

// The class on the approach's own records: no expected probe of the goal enforcement that names its pull request
// is named missing while the tree holds a record of a gate proof of that gate, kind and pull request, required and
// passing through the check it names or refused by it with the code it expects; the configuration and the ancestry
// of each base are read from the repository, as --goal reads them.
test("[check.goal-end.lacks-named] on the root, no expected probe is named missing while a record of its gate, kind, pull request and check is in the tree", () => {
  const git = (...a) => spawnSync("git", ["-C", TOP, ...a], { encoding: "utf8", env: GIT_ENV, maxBuffer: 1 << 28 });
  const rawAt = (c) => {
    const r = git("show", `${c}:ont.config.json`);
    return r.status === 0 ? JSON.parse(r.stdout) : null;
  };
  const isAncestor = (a, b) => Boolean(a && b) && git("merge-base", "--is-ancestor", a, b).status === 0;
  const records = parseTaskRecords(join(TOP, rootCfg.taskRecords.dir), { latinOnly: rootCfg.records?.latinOnly === true });
  const named = (line) => String(line ?? "").split(" · ")[0];
  const held = (task, p) =>
    records.gateProofs.some(
      (x) =>
        x.gate === task &&
        x.kind === p.kind &&
        x.probe === p.probe &&
        (p.within ?? null) === (x.within ?? null) &&
        named(x.required) === p.check &&
        (p.kind === "pass" ? / · success$/.test(x.required ?? "") : named(x.refusedBy) === p.check && (!p.code || (x.codes ?? []).includes(p.code))),
    );
  const wrong = [];
  for (const [task, ps] of Object.entries(rootCfg.goalEnd.enforcement.proofs)) {
    const lacking = goalProofLacks({ task, expected: ps, proofs: records.gateProofs, done: records.done, rawAt, isAncestor, head: "HEAD" });
    for (const p of ps.filter((p) => /^pr \d+$/.test(p.probe ?? "") && held(task, p)))
      wrong.push(...lacking.filter((l) => l.startsWith(`${task}: no record of a gate proof`) && l.includes(` by ${p.probe} `)));
  }
  assert.deepEqual(wrong, []);
});

test("[check.goal-end.lacks-named] one record counts for one probe, and two probes no field tells apart are named", () => {
  const twice = [...EXPECTED, EXPECTED[0]];
  const r = goalRepo({ records: FULL, expected: twice });
  assert.equal(r.code, 1, r.out);
  assert.ok(lacks(r.out).some((l) => l.startsWith("t: two expected probes that no field of a record tells apart: refusal refused by ont-check with DECISION_UNNAMED")), r.out);
  assert.equal(lacks(r.out).filter((l) => l.startsWith("t: no record of a gate proof")).length, 1, r.out);
  // Older records without Codes are told apart by the probe they name.
  const legacy = [
    { kind: "refusal", check: "ont-check", probe: "pr 5" },
    { kind: "refusal", check: "ont-check", probe: "pr 7" },
  ];
  const old = ({ gateOn }) => [5, 7].map((n) => (({ Codes, ...f }) => f)(prRefusal(n, C(String(n)), gateOn)));
  const ok = goalRepo({ records: old, expected: legacy });
  assert.equal(ok.code, 0, ok.out);
  const short = goalRepo({ records: ({ gateOn }) => old({ gateOn }).slice(0, 1), expected: legacy });
  assert.ok(lacks(short.out).some((l) => l.includes("by pr 7")), short.out);
});

// The class: the records counted for the expected probes are a one-to-one assignment, never the first record that
// meets each probe in turn. A refusal may carry several codes of its gate, and one pass may meet several expected
// probes; whatever the order of the records, the goal is done where such an assignment of all probes exists, and
// otherwise as many probes are named missing as the largest assignment leaves out (round 1 of the result review).
test("[check.goal-end.lacks-named] the records are assigned to the expected probes one to one, whatever their order", () => {
  const most = (exp, recs, fits) => {
    // The largest assignment, by trying every one: small enough here.
    const go = (i, used) => (i === exp.length ? 0 : Math.max(go(i + 1, used), ...recs.map((r, j) => (!used.has(j) && fits(exp[i], r) ? 1 + go(i + 1, new Set([...used, j])) : 0))));
    return go(0, new Set());
  };
  const orders = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((o) => [x, ...o])));
  const two = [
    { kind: "refusal", check: "ont-check", code: "ACTION_UNCHECKED", about: "the first code" },
    { kind: "refusal", check: "ont-check", code: "CHECK_ROW_MALFORMED", about: "the second code" },
  ];
  const passes = [
    { kind: "pass", check: "ont-check", about: "any pass" },
    { kind: "pass", check: "ont-check", probe: "pr 6", about: "the pass of pr 6" },
  ];
  const refusal = (codes) => ({ make: (n, c) => prRefusal(n, C(String(n)), c.gateOn, { Codes: codes.join(", ") }), fits: (p) => codes.includes(p.code) });
  const pass = (n) => ({ make: (_, c) => prPass(n, C(String(n)), c.gateOn, c.gateOn), fits: (p) => !p.probe || p.probe === `pr ${n}` });
  for (const [what, expected, recs, missing] of [
    ["a refusal with both codes and one with the first", two, [refusal(["ACTION_UNCHECKED", "CHECK_ROW_MALFORMED"]), refusal(["ACTION_UNCHECKED"])], []],
    ["a refusal with both codes and one with the second", two, [refusal(["ACTION_UNCHECKED", "CHECK_ROW_MALFORMED"]), refusal(["CHECK_ROW_MALFORMED"])], []],
    ["two refusals with the first code alone", two, [refusal(["ACTION_UNCHECKED"]), refusal(["ACTION_UNCHECKED"])], ["the second code"]],
    ["one refusal with both codes for two probes", two, [refusal(["ACTION_UNCHECKED", "CHECK_ROW_MALFORMED"])], null],
    ["the pass of pr 6 and another pass", passes, [pass(6), pass(7)], []],
    ["two passes, neither of pr 6", passes, [pass(7), pass(8)], ["the pass of pr 6"]],
  ]) {
    const short = expected.length - most(expected, recs, (p, r) => r.fits(p));
    for (const order of orders(recs.map((r, i) => ({ ...r, n: 5 + i * 2 })))) {
      const r = goalRepo({ codes: { t: ["ACTION_UNCHECKED", "CHECK_ROW_MALFORMED"] }, expected, records: (c) => order.map((x) => x.make(x.n, c)) });
      const named = lacks(r.out).filter((l) => l.startsWith("t: no record of a gate proof"));
      assert.equal(named.length, short, `${what}\n${r.out}`);
      assert.equal(r.code, short ? 1 : 0, `${what}\n${r.out}`);
      for (const about of missing ?? []) assert.ok(named.some((l) => l.includes(`(${about})`)), `${what}\n${r.out}`);
    }
  }
});

test("[check.goal-end.lacks-named] the commit is a commit of origin/main's first-parent line, never a local main", () => {
  const off = goalRepo({ records: FULL, offMain: true });
  assert.equal(off.code, 1, off.out);
  assert.ok(lacks(off.out).some((l) => /^the commit [0-9a-f]{12} is not on the first-parent line of origin\/main/.test(l)), off.out);
  const local = goalRepo({ records: FULL, origin: false });
  assert.equal(local.code, 1, local.out);
  assert.ok(lacks(local.out).some((l) => l.startsWith("no origin/main to compare with") && l.includes("(main is local)")), local.out);
});

test("[check.goal-end.lacks-named] where the goal reads its tasks by their records, a task with no record of done is named", () => {
  const r = goalRepo({ records: FULL, taskRecords: true });
  assert.equal(r.code, 1, r.out);
  assert.ok(lacks(r.out).some((l) => l.startsWith("t: the next action is not done")), r.out);
  assert.match(r.out, /^GOAL g · 1 tasks read by their records/m);
});

// Where the goal reads its tasks by their records, each state of a task short of done, merged, is named on a line of
// its own, in the order --goal reads them.
test("[check.goal-end.lacks-named] a task not done, with no approved version, accepted under another version, with no record of done, or done on a commit outside origin/main is named", () => {
  const A = "a".repeat(64);
  const B = "b".repeat(64);
  const done = { file: "20261201T000000Z-t-done.md", commit: C("d") };
  const ok = { task: "t", next: { branch: "done" }, approved: A, last: { statementHash: A, file: "r.md" }, done, merged: true, main: "origin/main" };
  assert.equal(goalTaskLack(ok), null);
  for (const [what, change, re] of [
    ["the next action not done", { next: { branch: "result-review", say: "round 2 of the review of the result" } }, /^t: the next action is not done: round 2 of the review of the result$/],
    ["no record of the next action", { next: null }, /^t: the next action is not done: no record of it$/],
    ["no approved version", { approved: null }, /^t: no version of its statement is approved$/],
    ["accepted under another version", { last: { statementHash: B, file: "r.md" } }, /^t: its result was accepted under version bbbbbbbbbbbb, not the approved aaaaaaaaaaaa \(r\.md\)$/],
    ["no record of done", { done: null }, /^t: no record of done of the approved version$/],
    ["done on a commit outside origin/main", { merged: false }, /^t: the commit d00000000000 of 20261201T000000Z-t-done\.md is not merged into origin\/main$/],
    ["no origin/main", { main: null, merged: false }, /is not merged into origin\/main$/],
  ])
    assert.match(goalTaskLack({ ...ok, ...change }) ?? "", re, what);
});

test("[check.goal-end.lacks-named] a record of the tree that cannot be read is named", () => {
  const r = goalRepo({ records: (c) => [...FULL(c), proofText({ Kind: "refusal", Probe: "pr 9", Result: "refused" })] });
  assert.equal(r.code, 1, r.out);
  assert.ok(lacks(r.out).some((l) => l.startsWith("a record of the tree of") && l.includes("cannot be read")), r.out);
});

// The owner's answer 1400 b: a task whose gate the goal holds by the tests of its attack and its usual path alone is
// listed under gatesByTests, expects no probe and is named as information, never passed over in silence; one the goal
// does not list is a lack, and the probes of the other tasks are still read.
test("[check.goal-end.lacks-named] a task under gatesByTests expects no probe and is named, and one the goal does not list is a lack", () => {
  const ok = goalRepo({ records: FULL, tasks: ["t", "u"], gatesByTests: ["u"] });
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /^info · the gates of these tasks of the goal g are held by the tests of their attack and their usual path, with no records of gate proofs expected \(goalEnd\.g\.gatesByTests\): u$/m);
  const stray = goalRepo({ records: FULL, gatesByTests: ["u"] });
  assert.equal(stray.code, 1, stray.out);
  assert.ok(lacks(stray.out).includes("u: a gate held by its tests of a task the goal g does not list"), stray.out);
  const short = goalRepo({ records: (c) => FULL(c).slice(1), tasks: ["t", "u"], gatesByTests: ["u"] });
  assert.equal(short.code, 1, short.out);
  assert.ok(lacks(short.out).some((l) => l.startsWith("t: no record of a gate proof")), short.out);
});

test("[check.goal-end.lacks-named] goalEnd out of form is refused when the configuration is loaded", () => {
  const cfgPath = join(EXAMPLE, "ont.config.json");
  const raw = JSON.parse(readFileSync(cfgPath, "utf8"));
  const load = (goalEnd) => () => loadConfig(cfgPath, JSON.stringify({ ...raw, goalEnd }));
  assert.equal(load({ g: { proofs: {} } })().goalEnd.g.taskRecords, true);
  for (const [what, goalEnd] of [
    ["a kind outside refusal and pass", { g: { proofs: { t: [{ kind: "merge", check: "x" }] } } }],
    ["a probe with no check", { g: { proofs: { t: [{ kind: "pass" }] } } }],
    ["a field of no probe", { g: { proofs: { t: [{ kind: "pass", check: "x", note: "y" }] } } }],
    ["taskRecords not a boolean", { g: { taskRecords: "no", proofs: {} } }],
    ["a key of no end", { g: { tasks: [] } }],
    ["gatesByTests not a list", { g: { gatesByTests: "u", proofs: {} } }],
    ["gatesByTests with an empty name", { g: { gatesByTests: [""], proofs: {} } }],
    ["a task under both gatesByTests and proofs", { g: { gatesByTests: ["t"], proofs: { t: [{ kind: "pass", check: "x" }] } } }],
  ])
    assert.throws(load(goalEnd), /goalEnd/, what);
});

// ---- The line Codes: of a record of a refusal -------------------------------------------------------------------

test("[check.gate-proof.codes] a refusal names the codes of its gate on Codes:, read as a list; a pass or a malformed line is refused", () => {
  const name = "20261203T120000Z-t-gate-proof.md";
  const base = prRefusal(5, C("a"), C("b"));
  const read = (f) => gateProofOf(proofText(f), name);
  assert.deepEqual(read(base).wrong, []);
  assert.deepEqual(read(base).record.codes, ["DECISION_UNNAMED"]);
  assert.deepEqual(read({ ...base, Codes: "DECISION_UNNAMED, VERDICT_MISSING" }).record.codes, ["DECISION_UNNAMED", "VERDICT_MISSING"]);
  const { Codes, ...older } = base;
  assert.deepEqual(read(older).wrong, []);
  assert.equal(read(older).record.codes, null);
  for (const [what, f, re] of [
    ["codes on a pass", { ...prPass(6, C("a"), C("b"), C("c")), Codes: "DECISION_UNNAMED" }, /Codes: are a refusal's/],
    ["codes not separated by a comma and a space", { ...base, Codes: "DECISION_UNNAMED;VERDICT_MISSING" }, /are not codes separated by/],
    ["a code in lower case", { ...base, Codes: "decision_unnamed" }, /are not codes separated by/],
  ]) {
    const { wrong } = read(f);
    assert.ok(wrong.some((w) => re.test(w)), `${what}\n${wrong.join("\n")}`);
  }
});
