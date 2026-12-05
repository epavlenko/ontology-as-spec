// The stage and the gate or mark of every obligation, one record of each key of the audit under the heading of
// stages and gates, the full check of their form, and --gates as information (D-250). Each case copies the
// example, gives it a heading of stages and gates, a list of keys, goals and a page of limitations, writes its
// records and runs the check or --gates; the root's records are read against its list of keys.
// ont: field.concept.stage, field.concept.hold, inv.obligation-record-formed, ent.audit-key, action.check-gates
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { MARK_KINDS, STAGES, loadConfig, parseObligationRecords, readAuditKeys } from "../lib.mjs";

const TOOLS = fileURLToPath(new URL("../", import.meta.url));
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const EXAMPLE = join(ROOT, "example");
// The tasks of goal enforcement that have written their gates: their keys hold the record gate, no wait.
const GATES_WRITTEN = new Set(["enforcement-review-selector-gates", "enforcement-review-run-wording"]);
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));

// The keys of the fixture: one ID of each class of obligations, a retired ID, a key of text, and a key whose
// decision is the fourth kind, each with its stage, its decision and, for a gate, its task.
const KEYS = [
  { key: "rule.loan-period", group: "G1", stage: "code", decision: "caught by other gates" },
  { key: "inv.within-limit", group: "G2", stage: "tests", decision: "a rare history in the limitations" },
  { key: "derived.overdue", group: "G3", stage: "any-time", decision: "not of this project" },
  { key: "action.checkout", group: "G4", stage: "merge", decision: "gate", task: "task-a" },
  { key: "rule.old-period", group: "G4", stage: "budget", decision: "not of this project" },
  { key: "AGENTS.md:3#1", group: "G6", stage: "any-time", decision: "caught by other gates" },
  { key: "inv.one-loan-per-item", group: "G2", stage: "code", decision: "proved by a test of the tool" },
];
// One record in its form for each key.
const RECORD = {
  "rule.loan-period": "| `rule.loan-period` | code | mark: caught by other gates | `check.item.one-open-loan` | the check of one open loan holds it |",
  "inv.within-limit": "| `inv.within-limit` | tests | mark: a rare history in the limitations | `limits.md#rare-histories` | no step of the usual work breaks it |",
  "derived.overdue": "| `derived.overdue` | any-time | mark: not of this project | `ent.loan` | a loan is the library's, not this project's |",
  "action.checkout": "| `action.checkout` | merge | waits for task-a | | the step: a checkout merged with no check of the limit |",
  "rule.old-period": "| `rule.old-period` | budget | mark: not of this project | `rule.old-period` | the rule was retired |",
  "AGENTS.md:3#1": "| `AGENTS.md:3#1` | any-time | mark: caught by other gates | `check.member.borrow-limit` | the check of the limit holds it |",
  "inv.one-loan-per-item": "| `inv.one-loan-per-item` | code | mark: proved by a test of the tool | `check.item.one-open-loan` | the test of the tool proves it |",
};
const ORDER = Object.keys(RECORD);
const HEAD = "## Stages and gates\n\nThe records of the fixture.\n\n| Key | Stage | Gate or mark | Held by | Reason |\n| --- | --- | --- | --- | --- |\n";

// A copy of the example with the heading, the list, the goals and the page of limitations; rows are the lines of
// its table of records; config edits the configuration; edit changes anything else.
const run = ({ rows = ORDER.map((k) => RECORD[k]), config = (c) => c, list = KEYS, edit, args = [] } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "obligation-fields-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const cfgPath = join(dir, "ont.config.json");
    const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
    writeFileSync(cfgPath, JSON.stringify(config({ ...cfg, headings: { ...cfg.headings, gates: "## Stages and gates" }, auditKeys: "audit-keys.json", goals: { g: ["task-a", "task-b"] } }), null, 2));
    if (list !== null) writeFileSync(join(dir, "audit-keys.json"), typeof list === "string" ? list : JSON.stringify({ audit: "fixture", keys: list }, null, 2));
    writeFileSync(join(dir, "limits.md"), "# Limits\n\n## Rare histories\n\n- `inv.within-limit`: a limit is rarely broken by hand.\n\n## Other\n\nNothing.\n");
    const ontology = join(dir, "ontology.md");
    let md = readFileSync(ontology, "utf8");
    // A retired rule, a key of the list the ontology no longer defines.
    md = md.replace("| `field.due-date`       | `field.loan.due-date`       | D-06     |", "| `field.due-date`       | `field.loan.due-date`       | D-06     |\n| `rule.old-period` | `rule.loan-period` | D-06 |");
    if (rows !== null) md = md.replace("## Retired IDs", `${HEAD}${rows.join("\n")}\n\n## Retired IDs`);
    writeFileSync(ontology, md);
    edit?.(dir);
    const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", cfgPath, ...args], { encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
// The items of a block of the output under its label, or null when the label is not printed.
const block = (out, label) => {
  const at = out.indexOf(label);
  if (at < 0) return null;
  const lines = out.slice(at).split("\n").slice(1);
  return lines.slice(0, lines.findIndex((l) => !l.startsWith("  ")) < 0 ? undefined : lines.findIndex((l) => !l.startsWith("  "))).map((l) => l.trim());
};
const NONE = "info · keys of the audit with no record";
const TWICE = "info · keys of the audit with two records or more";
const OUTSIDE = "info · records of a key neither in the list of the audit's keys nor an obligation of the ontology";
const FORM = "ERROR · records of stages and gates out of form";

test("[check.concept.obligation-record-formed] every form of a record passes: a gate, each kind of a mark with its holder, a wait for its task", () => {
  const forms = [
    ...ORDER.map((k) => ({ name: k, rows: ORDER.map((x) => RECORD[x]) })),
    { name: "a gate with its checks for the decision gate", rows: ORDER.map((x) => (x === "action.checkout" ? "| `action.checkout` | merge | gate | `check.item.one-open-loan`, `check.member.borrow-limit` | |" : RECORD[x])) },
  ];
  for (const f of forms) {
    const r = run({ rows: f.rows });
    assert.equal(r.code, 0, `${f.name}\n${r.out}`);
    assert.match(r.out, /ONT_OK/, f.name);
    assert.doesNotMatch(r.out, /out of form/, f.name);
  }
  assert.equal(MARK_KINDS.length, 4);
  assert.deepEqual(MARK_KINDS, ["proved by a test of the tool", "caught by other gates", "a rare history in the limitations", "not of this project"]);
  assert.deepEqual(STAGES, ["any-time", "ontology-and-decision", "code", "docs-and-generated", "checks-catalogue", "tests", "ticket", "statement", "statement-review", "approval", "budget", "owner-question", "result-review-and-verdicts", "done-record", "commit", "merge", "after-merge", "release-and-deploy"]);
});

test("[check.concept.obligation-record-formed] each record out of form is named with its key and what is wrong, and the check fails", () => {
  const swap = (key, row) => ORDER.map((k) => (k === key ? row : RECORD[k]));
  const cases = [
    ["a stage not of the eighteen", swap("rule.loan-period", RECORD["rule.loan-period"].replace("| code |", "| coding |")), /rule\.loan-period \(ontology\.md:\d+\): stage "coding" is not one of the stages of field\.concept\.stage/],
    ["a stage other than its key's", swap("rule.loan-period", RECORD["rule.loan-period"].replace("| code |", "| tests |")), /rule\.loan-period \(ontology\.md:\d+\): stage "tests", the list of the audit's keys gives "code"/],
    ["a check the catalogue does not hold", swap("rule.loan-period", RECORD["rule.loan-period"].replace("`check.item.one-open-loan`", "`check.item.one-open-loan`, `check.item.nothing`")), /rule\.loan-period \(ontology\.md:\d+\): check\.item\.nothing is no check of the catalogue/],
    ["a gate whose check the catalogue does not hold", swap("action.checkout", "| `action.checkout` | merge | gate | `check.item.nothing` | |"), /action\.checkout \(ontology\.md:\d+\): check\.item\.nothing is no check of the catalogue/],
    ["a kind outside the closed list", swap("rule.loan-period", RECORD["rule.loan-period"].replace("mark: caught by other gates", "mark: held by habit")), /rule\.loan-period \(ontology\.md:\d+\): "mark: held by habit" is no kind of the closed list/],
    ["no form at all", swap("rule.loan-period", RECORD["rule.loan-period"].replace("mark: caught by other gates", "caught")), /rule\.loan-period \(ontology\.md:\d+\): "caught" is no gate, mark or wait/],
    ["a mark with no reason", swap("rule.loan-period", RECORD["rule.loan-period"].replace("| the check of one open loan holds it |", "| |")), /rule\.loan-period \(ontology\.md:\d+\): a mark with no reason/],
    ["a mark with no holder", swap("rule.loan-period", RECORD["rule.loan-period"].replace("`check.item.one-open-loan`", "")), /rule\.loan-period \(ontology\.md:\d+\): a mark with no holder/],
    ["a holder of no ID of the ontology", swap("derived.overdue", RECORD["derived.overdue"].replace("`ent.loan`", "`ent.nothing`")), /derived\.overdue \(ontology\.md:\d+\): ent\.nothing is neither defined nor retired/],
    ["a rare history whose section does not name its key", swap("inv.within-limit", RECORD["inv.within-limit"].replace("limits.md#rare-histories", "limits.md#other")), /inv\.within-limit \(ontology\.md:\d+\): limits\.md#other does not name the key/],
    ["a rare history with no such section", swap("inv.within-limit", RECORD["inv.within-limit"].replace("limits.md#rare-histories", "limits.md#nowhere")), /inv\.within-limit \(ontology\.md:\d+\): limits\.md#nowhere is no section of a page/],
    ["a wait with no step", swap("action.checkout", "| `action.checkout` | merge | waits for task-a | | |"), /action\.checkout \(ontology\.md:\d+\): a wait with no step of the attack/],
    ["a wait for a task no goal lists", swap("action.checkout", RECORD["action.checkout"].replace("task-a", "task-z")), /action\.checkout \(ontology\.md:\d+\): waits for task-z, which no goal lists/],
    ["a wait for another task than its key's", swap("action.checkout", RECORD["action.checkout"].replace("task-a", "task-b")), /action\.checkout \(ontology\.md:\d+\): waits for task-b, the list of the audit's keys gives task-a/],
    ["a mark for the decision gate", swap("action.checkout", "| `action.checkout` | merge | mark: caught by other gates | `check.item.one-open-loan` | held |"), /action\.checkout \(ontology\.md:\d+\): "mark: caught by other gates", the decision of the list is "gate"/],
    ["another kind than the decision", swap("rule.loan-period", RECORD["rule.loan-period"].replace("mark: caught by other gates", "mark: proved by a test of the tool")), /rule\.loan-period \(ontology\.md:\d+\): "mark: proved by a test of the tool", the decision of the list is "caught by other gates"/],
    ["a gate for a decision of a mark", swap("rule.loan-period", "| `rule.loan-period` | code | gate | `check.item.one-open-loan` | |"), /rule\.loan-period \(ontology\.md:\d+\): "gate", the decision of the list is "caught by other gates"/],
    ...[["ent.loan", "ent"], ["field.loan.due-date", "field"], ["edge.item.copy-of", "edge"], ["concept.suspension", "concept"], ["hook.due-reminder", "hook"], ["view.desk", "view"]].map(([id, cls]) => [
      `a record of a ${cls}`,
      [...ORDER.map((k) => RECORD[k]), `| \`${id}\` | any-time | mark: not of this project | \`ent.loan\` | reason |`],
      new RegExp(`${id.replace(/\./g, "\\.")} \\(ontology\\.md:\\d+\\): of class ${cls}, no obligation`),
    ]),
    ["a key of text the list does not hold", [...ORDER.map((k) => RECORD[k]), "| `AGENTS.md:9#1` | any-time | mark: caught by other gates | `check.item.one-open-loan` | reason |"], /AGENTS\.md:9#1 \(ontology\.md:\d+\): a key of text the list of the audit's keys does not hold/],
    ["a row of four cells", swap("rule.loan-period", "| `rule.loan-period` | code | mark: caught by other gates | `check.item.one-open-loan` |"), /rule\.loan-period \(ontology\.md:\d+\): a row of 4 cells, not 5/],
  ];
  for (const [name, rows, want] of cases) {
    const r = run({ rows });
    assert.equal(r.code, 1, `${name}\n${r.out}`);
    const items = block(r.out, FORM);
    assert.ok(items, `${name}\n${r.out}`);
    assert.equal(items.length, 1, `${name}: ${items.join("; ")}`);
    assert.match(items[0], want, name);
  }
});

test("[check.concept.obligation-record-formed] a key with no record, or with two, is no error of the full check", () => {
  for (const rows of [ORDER.filter((k) => k !== "rule.loan-period").map((k) => RECORD[k]), [...ORDER.map((k) => RECORD[k]), RECORD["rule.loan-period"]], []]) {
    const r = run({ rows });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /ONT_OK/);
  }
});

test("[check.concept.record-not-reference] a record holds no concept alive and is no use of a retired ID", () => {
  // A rule named only by its record is a concept nobody refers to.
  const quiet = run({
    rows: [...ORDER.map((k) => RECORD[k]), "| `rule.quiet` | any-time | mark: not of this project | `ent.loan` | reason |"],
    edit: (dir) => {
      const path = join(dir, "ontology.md");
      const md = readFileSync(path, "utf8");
      const row = md.split("\n").find((l) => l.includes("`rule.loan-period`") && /^\| Rule/.test(l));
      writeFileSync(path, md.replace(row, `${row}\n|           | \`rule.quiet\` | Quiet | | A rule nothing names. |`));
    },
  });
  assert.equal(quiet.code, 1, quiet.out);
  assert.ok(block(quiet.out, "ERROR · glossary concepts nobody refers to")?.includes("rule.quiet"), quiet.out);
  // The holder of a record names an entity; that is no reference either: the base run passes, with the retired
  // key's record and no use of a retired ID outside the log.
  const base = run();
  assert.equal(base.code, 0, base.out);
  assert.doesNotMatch(base.out, /retired IDs still in use outside the decision log/);
  // The same retired ID named in the text of the ontology is a use, so the record alone is not.
  const used = run({ edit: (dir) => writeFileSync(join(dir, "ontology.md"), readFileSync(join(dir, "ontology.md"), "utf8").replace("## Stages and gates\n\nThe records of the fixture.", "## Stages and gates\n\nThe records of the fixture.\n\n## Old\n\nOnce `rule.old-period`.")) });
  assert.equal(used.code, 1, used.out);
  assert.match(used.out, /retired IDs still in use outside the decision log[^\n]*\n {2}rule\.old-period/);
});

test("[check.audit-key.gates-listed] --gates names each key of every kind with no record and with two or three, and only those, and exits 0", () => {
  const kinds = ["rule.loan-period", "inv.within-limit", "derived.overdue", "action.checkout", "rule.old-period", "AGENTS.md:3#1"];
  const others = ORDER.filter((k) => !kinds.includes(k));
  for (const [count, place] of [[0, "-"], [1, "-"], [2, "next"], [2, "apart"], [3, "next"], [3, "apart"]]) {
    const rows = place === "next"
      ? [...kinds.flatMap((k) => Array(count).fill(RECORD[k])), ...others.map((k) => RECORD[k])]
      : [...kinds.map((k) => RECORD[k]), ...others.map((k) => RECORD[k]), ...kinds.flatMap((k) => Array(Math.max(count - 1, 0)).fill(RECORD[k]))].filter((_, i) => count > 0 || i >= kinds.length);
    const r = run({ rows, args: ["--gates"] });
    const name = `${count} records, ${place}`;
    assert.equal(r.code, 0, `${name}\n${r.out}`);
    assert.match(r.out, /ONT_OK/, name);
    const none = block(r.out, NONE) ?? [];
    const twice = block(r.out, TWICE) ?? [];
    if (count === 0) assert.deepEqual(none.sort(), [...kinds].sort(), name);
    else assert.deepEqual(none, [], name);
    if (count >= 2) {
      assert.deepEqual(twice.map((l) => l.split(": ")[0]).sort(), [...kinds].sort(), name);
      for (const l of twice) assert.equal(l.split(": ")[1].split(", ").length, count, `${name}: ${l}`);
      for (const l of twice) for (const at of l.split(": ")[1].split(", ")) assert.match(at, /^ontology\.md:\d+$/, l);
    } else assert.deepEqual(twice, [], name);
    assert.equal(block(r.out, OUTSIDE), null, name);
    const total = r.out.match(/^GATES · (\d+) keys · (\d+) with no record · (\d+) with two records or more · (\d+) waiting(.*)$/m);
    assert.ok(total, r.out);
    assert.deepEqual(total.slice(1, 5).map(Number), [KEYS.length, count === 0 ? kinds.length : 0, count >= 2 ? kinds.length : 0, count === 0 ? 0 : 1], name);
  }
});

test("[check.audit-key.gates-listed] --gates names a record outside the list, the waits by task, an ontology without a list, and a configuration with neither", () => {
  const outside = run({ rows: [...ORDER.map((k) => RECORD[k]), "| `rule.renewal` | code | mark: caught by other gates | `check.item.one-open-loan` | held |", "| `rule.gone` | code | mark: caught by other gates | `check.item.one-open-loan` | held |"], args: ["--gates"] });
  assert.equal(outside.code, 0, outside.out);
  // An obligation of the ontology may have a record the list does not ask for; a key neither listed nor defined is named.
  assert.deepEqual(block(outside.out, OUTSIDE), [`rule.gone: ontology.md:${outside.out.match(/rule\.gone: ontology\.md:(\d+)/)[1]}`]);
  assert.deepEqual(block(outside.out, "info · records that wait for the gate of their task"), ["task-a (1): action.checkout"]);
  assert.match(outside.out, /^GATES · 7 keys · 0 with no record · 0 with two records or more · 1 waiting: task-a 1$/m);
  // Without a list, the obligations of the ontology with no record or with two.
  const noList = run({ config: ({ auditKeys, ...c }) => c, list: null, rows: [RECORD["rule.loan-period"], RECORD["rule.loan-period"], RECORD["inv.within-limit"].replace("| tests |", "| tests |")], args: ["--gates"], edit: (dir) => writeFileSync(join(dir, "limits.md"), "# Limits\n\n## Rare histories\n\n- `inv.within-limit`: rare.\n") });
  assert.equal(noList.code, 0, noList.out);
  const missing = block(noList.out, "info · obligations of the ontology with no record");
  assert.ok(missing.includes("derived.overdue") && missing.includes("action.checkout") && !missing.includes("rule.loan-period") && !missing.includes("inv.within-limit"), noList.out);
  assert.match(block(noList.out, "info · obligations of the ontology with two records or more")[0], /^rule\.loan-period: ontology\.md:\d+, ontology\.md:\d+$/);
  assert.match(noList.out, /^GATES · \d+ obligations · \d+ with no record · 1 with two records or more · 0 waiting$/m);
  // With neither a list nor a heading, one line.
  const neither = run({ config: ({ auditKeys, headings: { gates, ...h }, ...c }) => ({ ...c, headings: h }), list: null, rows: null, args: ["--gates"] });
  assert.equal(neither.code, 0, neither.out);
  assert.equal(neither.out.split("\n").filter((l) => l.startsWith("info · no obligations listed")).length, 1, neither.out);
  assert.doesNotMatch(neither.out, /^GATES ·/m);
});

test("[check.audit-key.gates-listed] --gates fails on a list or a section it cannot read", () => {
  for (const [name, opts, want] of [
    ["a list that is no JSON", { list: "{ keys: [" }, /^the list of the audit's keys/],
    ["a list with no keys", { list: JSON.stringify({ audit: "x" }) }, /^the list of the audit's keys .*: no list "keys"/],
    ["a key with a stage not of the eighteen", { list: [{ ...KEYS[0], stage: "later" }] }, /^the list of the audit's keys .*: rule\.loan-period: stage "later"/],
    ["a key of a gate with no task", { list: [{ ...KEYS[3], task: undefined }] }, /^the list of the audit's keys .*: action\.checkout: the decision gate with no task/],
    ["a key listed twice", { list: [KEYS[0], KEYS[0]] }, /^the list of the audit's keys .*: rule\.loan-period is listed twice/],
    ["a missing list", { list: null }, /^the list of the audit's keys/],
    ["a heading the ontology does not hold", { rows: null }, /^the section "## Stages and gates" is not in the ontology/],
  ]) {
    const r = run({ ...opts, args: ["--gates"] });
    assert.equal(r.code, 1, `${name}\n${r.out}`);
    assert.ok(block(r.out, "ERROR · inputs of the records of stages and gates that do not read")?.some((l) => want.test(l)), `${name}\n${r.out}`);
    assert.doesNotMatch(r.out, /ONT_OK/, name);
  }
});

// The tasks of the goal that have written their gates (D-250), GATES_WRITTEN above: each key the list decides `gate`
// for such a task has its record `gate`, held by checks of the catalogue, and its reason names its test of the attack
// and its test of the usual path, each as `file` :: "title", a title the file holds; a key of another task still waits for it.
// The tasks whose records name those tests: task enforcement-review-selector-gates wrote its gates before this
// form and names its tests in its decision entry, D-292.
const GATES_NAMING_TESTS = new Set(["enforcement-review-run-wording"]);

test("[check.audit-key.gates-listed] the root: each of the 284 keys has one record, of its decision, and 40 wait by the tasks of their gates or are gates those tasks switched on", () => {
  const cfg = loadConfig(join(ROOT, "ont.config.json"));
  assert.equal(cfg.headings.gates, "## Stages and gates");
  const list = readAuditKeys(cfg.auditKeys);
  assert.equal(list.size, 284);
  // The keys whose gates a task of the goal switched on: their record is a gate with its holder, no longer a
  // wait. Each key is named by the task the list gives it, so a record turned into a gate by another task, or
  // a key of the list not turned, fails (task enforcement-gates-catalog, D-251; task enforcement-templates-e2e, D-296; task enforcement-process-page, D-297; task enforcement-prose, D-290; task enforcement-gates-done-commit, D-280; task enforcement-review-run-wording, D-240; task enforcement-gates-workflow, D-295; task enforcement-gates-reporting, D-291; tasks enforcement-config-release, D-260, D-261, and enforcement-decision-guard, D-270, whose records task enforcement-goal-check turned).
  const SWITCHED_ON = {
    "enforcement-gates-catalog": ["action.add-concept", "action.remove-concept", "inv.check-well-formed"],
    "enforcement-templates-e2e": ["inv.required-concepts-checked", "inv.axis-values-covered", "action.cut-slice", "action.update-copy"],
    "enforcement-process-page": ["rule.tree-refreshed-after-merge"],
    "enforcement-review-run-wording": ["rule.unreachable-reported", "rule.manual-evidence-kept"],
    "enforcement-gates-done-commit": ["rule.commit-finished-work"],
    "enforcement-prose": ["AGENTS.md:18#1", "AGENTS.md:19#1", "AGENTS.md:19#3", "AGENTS.md:30#1", "CONTRIBUTING.md:23#1", "docs/parts/agent-rules.md:157#1", "skills/ontology-as-spec/SKILL.md:105#2"],
    "enforcement-gates-workflow": ["docs/parts/agent-workflow.md:12#1", "docs/parts/agent-workflow.md:102#1"],
    "enforcement-gates-reporting": ["docs/parts/agent-workflow.md:109#1", "docs/parts/agent-workflow.md:110#1", "docs/parts/agent-workflow.md:111#1"],
    "enforcement-config-release": ["action.walk-blind", "rule.screens-kept", "action.release-protocol", "rule.intact-is-not-run", "action.release-product", "action.verify-release"],
    "enforcement-decision-guard": ["inv.meaning-change-decided", "docs/parts/agent-workflow.md:86#1"],
  };
  for (const [task, keys] of Object.entries(SWITCHED_ON)) for (const key of keys) assert.equal(list.get(key)?.task, task, key);
  const ids = [...list.keys()].filter((k) => !k.includes(":"));
  assert.equal(ids.length, 215);
  assert.deepEqual(Object.fromEntries(["G1", "G2", "G3", "G4", "G5", "G6"].map((g) => [g, [...list.values()].filter((k) => k.group === g).length])), { G1: 46, G2: 51, G3: 48, G4: 36, G5: 34, G6: 69 });
  const count = (d) => [...list.values()].filter((k) => k.decision === d).length;
  assert.deepEqual([count("caught by other gates"), count("gate"), count("a rare history in the limitations"), count("not of this project")], [192, 40, 25, 27]);
  const records = parseObligationRecords(readFileSync(cfg.ontology, "utf8"), cfg.headings.gates);
  const byKey = new Map();
  for (const r of records) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
  for (const [key, k] of list) {
    assert.equal(byKey.get(key)?.length, 1, key);
    const [r] = byKey.get(key);
    assert.equal(r.stage, k.stage, key);
    if (k.decision === "gate" && GATES_WRITTEN.has(k.task)) assert.equal(r.hold.form, "gate", key);
    else if (k.decision === "gate" && SWITCHED_ON[k.task]?.includes(key)) assert.deepEqual([r.hold.form, r.holder.length > 0], ["gate", true], key);
    else if (k.decision === "gate") assert.deepEqual([r.hold.form, r.hold.task], ["waits", k.task], key);
    else assert.deepEqual([r.hold.form, r.hold.kind], ["mark", k.decision], key);
  }
  // Besides the keys of the list, the obligations the ontology gained after the audit have a record each, and are
  // no key of the list: those tasks enforcement-test-time, enforcement-rules-approval and enforcement-gates-reporting
  // brought, and enforcement-goal-check (D-250, D-291, D-298).
  assert.deepEqual(records.map((r) => r.key).filter((k) => !list.has(k)).sort(), ["action.check-goal", "action.record-correction", "action.record-reporting", "action.run-apart", "derived.goal-done", "derived.statement-kind", "derived.statement-next", "rule.gates-required"]);
  assert.equal(records.length, 292);
  const waits = {};
  for (const r of records.filter((x) => x.hold.form === "waits")) waits[r.hold.task] = (waits[r.hold.task] ?? 0) + 1;
  assert.deepEqual(waits, {});
});

const testTitles = (file) => {
  const src = readFileSync(join(ROOT, file), "utf8");
  return [...src.matchAll(/\btest\(\s*(?:"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g)].map((m) =>
    m[1] !== undefined ? new RegExp(`^${JSON.parse(`"${m[1]}"`).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) : new RegExp(`^${m[2].split(/\$\{[^}]*\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`),
  );
};
test("[check.audit-key.gates-listed] the root: a key whose task wrote its gate has its record gate, held by checks of the catalogue, naming its test of the attack and of the usual path, each a test its file holds", () => {
  const cfg = loadConfig(join(ROOT, "ont.config.json"));
  const list = readAuditKeys(cfg.auditKeys);
  const records = parseObligationRecords(readFileSync(cfg.ontology, "utf8"), cfg.headings.gates);
  const catalogue = new Set([...readFileSync(join(ROOT, "checks.md"), "utf8").matchAll(/^\| `(check\.[^`]+)`/gm)].map((m) => m[1]));
  const written = [...list].filter(([, k]) => k.decision === "gate" && GATES_NAMING_TESTS.has(k.task)).map(([key, k]) => ({ ...k, key }));
  assert.ok(written.length >= 2, "no key of a written gate");
  for (const k of written) {
    const [r] = records.filter((x) => x.key === k.key);
    assert.equal(r?.hold.form, "gate", `${k.key}: ${r?.hold.text}`);
    const held = [...r.holder.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    assert.ok(held.length && held.every((c) => catalogue.has(c)), `${k.key}: ${r.holder}`);
    for (const kind of ["attack", "usual path"]) {
      const ref = r.reason.match(new RegExp(`${kind}: \`([^\`]+)\` :: "([^"]+)"`));
      assert.ok(ref, `${k.key}: the reason names no test of the ${kind}: ${r.reason}`);
      assert.ok(testTitles(ref[1]).some((t) => t.test(ref[2])), `${k.key}: ${ref[1]} holds no test "${ref[2]}"`);
    }
  }
});

// The marks of the accepted markup of the audit whose reason names a range of lines of checks.md at the commit
// the markup read: the record holds every check of that range, not some of them. The markup lives outside the
// repository, so its ranges are copied here, each with its row; a new range-backed mark is added to this list.
const MARKUP_COMMIT = "6c1bd46b";
const RANGE_MARKS = [{ row: 189, key: "inv.agent-rule-references-resolve", from: 494, to: 497 }];

test("[check.audit-key.gates-listed] a mark whose accepted reason names a range of checks holds every check of that range", () => {
  const shown = spawnSync("git", ["show", `${MARKUP_COMMIT}:checks.md`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  assert.equal(shown.status, 0, shown.stderr);
  const lines = shown.stdout.split("\n");
  const cfg = loadConfig(join(ROOT, "ont.config.json"));
  const records = parseObligationRecords(readFileSync(cfg.ontology, "utf8"), cfg.headings.gates);
  for (const m of RANGE_MARKS) {
    const range = lines.slice(m.from - 1, m.to).map((l) => l.match(/^\| `(check\.[^`]+)`/)?.[1]);
    assert.ok(range.every(Boolean), `row ${m.row}: lines ${m.from}–${m.to} at ${MARKUP_COMMIT} are not all rows of checks: ${range}`);
    const [r] = records.filter((x) => x.key === m.key);
    assert.ok(r, `row ${m.row}: no record of ${m.key}`);
    const held = [...r.holder.matchAll(/`([^`]+)`/g)].map((x) => x[1]);
    const missing = range.filter((c) => !held.includes(c));
    assert.deepEqual(missing, [], `row ${m.row}: the record of ${m.key} lacks checks of lines ${m.from}–${m.to}`);
  }
});
