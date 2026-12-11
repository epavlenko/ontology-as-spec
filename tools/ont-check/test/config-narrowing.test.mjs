// The narrowing of a configuration of task enforcement-config-release (D-262): what a change takes from the
// cover of the check between the base and the head, by the class of each key the loader reads, and the rule
// that a narrowing passes only with an entry of the log that names it. The class test of item 2 (a) of its
// statement: each key of CONFIG_KEYS in its class, a key without one red by its name, and the cases of allowing
// and switching on of item 6.
// ont: derived.config-narrowing, rule.narrowing-by-entry, field.decision.narrows
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gateProofOf } from "../tasks.mjs";
import * as gateRecord from "../gate-record.mjs";
import { answerWrong } from "../approve.mjs";
import { loadConfig } from "../lib.mjs";
import * as lib from "../lib.mjs";
import { compareRules, rulesLines, switchOnSteps } from "../merge-gate.mjs";
import { appendEntry } from "../releases.mjs";
import { sealed } from "../seal.mjs";
import { shared, temp as caseTemp, test } from "./temps.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const RULES = JSON.parse(readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMITTER_DATE", "GIT_AUTHOR_DATE", "NODE_TEST_CONTEXT", "ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "ONT_REGISTRY_CMD", "ONT_GH_CMD", "JUDGE", "JUDGE_VERDICTS", "JUDGE_SCREENS", "JUDGE_RECORDS", "BASE"]) delete GIT_ENV[k];
const temp = (name = "ont-config-release-") => caseTemp(name);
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
const ENGLISH = shared(() => writeFile("yes"));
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


// ── Narrowing of a configuration (item 5) ───────────────────────────────────────────────────────────────

// A copy of the templates with the tool at its root, in a repository whose main sets narrowing.
function templatesRepo({ narrowing = true } = {}) {
  const dir = temp("ont-narrow-");
  cpSync(join(TOP, "templates"), dir, { recursive: true });
  cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
  const p = helpers(dir);
  p.config((c) => {
    if (narrowing) c.narrowing = true;
    else delete c.narrowing;
  });
  p.git("init", "-q", "-b", "main");
  p.commit("main");
  p.git("checkout", "-q", "-b", "work");
  return p;
}
const entryOf = ({ id = "D-02", status = "accepted", source = true, narrows = "" }) =>
  `### ${id} · The settings narrowed\n\n- Date: 2026-11-30 · Status: ${status}\n${source ? "- Source: the owner's answer of 2026-11-30 to question 70, \"a\".\n" : ""}- Decision: the check is taken off.\n${narrows ? `- Narrows: ${narrows}\n` : ""}- Why: a reason.\n- Rejected: nothing.\n- Concepts: \`action.close\`.\n\n`;
const withEntry = (p, e) => p.put("decisions.md", p.read("decisions.md").replace("## Tentative", `${e}## Tentative`));
const narrowedBy = (p) => {
  const r = p.tool("ont-check.mjs", ["--base", "main"]);
  return { ...r, codes: checkCodes(r.out) };
};

test("[check.check.narrowed] with narrowing at the base, a removed scoped, a class taken from checks.require and decisions.file pointed at a copy are CONFIG_NARROWED, naming the configuration and the narrowing; an accepted entry with a source that names it lets it pass; a tentative entry or one with no source does not", () => {
  const scoped = templatesRepo();
  scoped.config((c) => delete c.scoped);
  let r = narrowedBy(scoped);
  assert.ok(r.codes.includes("CONFIG_NARROWED"), r.out);
  assert.match(r.out, /ont\.config\.json#scoped: scoped: set at the base/);
  assert.match(r.out, /^CHECK check\.check\.narrowed$/m);
  // The accepted entry with a source that names the narrowing on its line Narrows:.
  withEntry(scoped, entryOf({ narrows: "`ont.config.json#scoped`" }));
  r = narrowedBy(scoped);
  assert.ok(!r.codes.includes("CONFIG_NARROWED"), r.out);
  // Tentative, or with no source, it names none.
  const tentative = templatesRepo();
  tentative.config((c) => delete c.scoped);
  withEntry(tentative, entryOf({ status: "tentative", narrows: "`ont.config.json#scoped`" }));
  assert.ok(narrowedBy(tentative).codes.includes("CONFIG_NARROWED"));
  const unsourced = templatesRepo();
  unsourced.config((c) => delete c.scoped);
  withEntry(unsourced, entryOf({ source: false, narrows: "`ont.config.json#scoped`" }));
  assert.ok(narrowedBy(unsourced).codes.includes("CONFIG_NARROWED"));
  // A class taken from checks.require, with an entry that names another narrowing: the obligation lost is the
  // error of inv.required-classes-kept, never a narrowing an entry could allow.
  const required = templatesRepo();
  required.config((c) => (c.checks.require = c.checks.require.filter((x) => x !== "hook")));
  withEntry(required, entryOf({ narrows: "`ont.config.json#scoped`" }));
  r = narrowedBy(required);
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /obligations the configuration at the base main gives, and this one no longer does/);
  assert.match(r.out, /a check of every hook, under checks\.require/);
  // decisions.file pointed at a copy of the log, whose accepted entry is then edited.
  const log = templatesRepo();
  log.put("decisions-copy.md", log.read("decisions.md").replace("what was chosen, precisely enough to implement", "something else"));
  log.config((c) => (c.decisions.file = "decisions-copy.md"));
  r = narrowedBy(log);
  assert.ok(r.codes.includes("CONFIG_NARROWED"), r.out);
  assert.match(r.out, /ont\.config\.json#decisions\.file/);
});

test("[check.check.narrowed] a widening passes with no entry, and the pull request that brings narrowing is not held by it", () => {
  const widened = templatesRepo();
  widened.config((c) => (c.codeNames = { owner: true }));
  let r = narrowedBy(widened);
  assert.ok(!r.codes.includes("CONFIG_NARROWED"), r.out);
  // The base without the key: the narrowing is not refused by this gate.
  const bringing = templatesRepo({ narrowing: false });
  bringing.config((c) => {
    c.narrowing = true;
    delete c.scoped;
  });
  r = narrowedBy(bringing);
  assert.ok(!r.codes.includes("CONFIG_NARROWED"), r.out);
});

test("[check.check.narrowed] the list of narrowings: a judged check named by a suite that is not judged is a lost obligation and no narrowing; classes given as a list, a gate path removed, a gate key turned off, the evidence of a release taken away and decisions.accepted changed are each one", () => {
  const raw = JSON.parse(readFileSync(join(TOP, "example/ont.config.json"), "utf8"));
  const at = join(TOP, "example/ont.config.json");
  const load = (x) => loadConfig(at, JSON.stringify(x));
  const keys = (now) => lib.configNarrowings({ baseCfg: load(raw), nowCfg: load(now), baseRaw: raw, nowRaw: now }).map((n) => n.key);
  const judged = structuredClone(raw);
  const unit = judged.testSuites.find((s) => s.name === "unit");
  const j = judged.testSuites.find((s) => s.name === "judged");
  unit.checks = [...(unit.checks ?? []), j.checks[0]];
  j.checks = j.checks.slice(1);
  const judgedKey = `judged ${raw.testSuites.find((s) => s.name === "judged").checks[0]}`;
  assert.ok(!keys(judged).includes(judgedKey), keys(judged).join(", "));
  assert.ok(lib.configObligations(load(raw)).has(judgedKey) && !lib.configObligations(load(judged)).has(judgedKey));
  const listed = structuredClone(raw);
  listed.classes = Object.keys(raw.classes);
  assert.ok(keys(listed).includes("classes"));
  const evidence = structuredClone(raw);
  delete evidence.releases.evidence;
  assert.ok(keys(evidence).includes("releases.evidence"));
  const accepted = structuredClone(raw);
  accepted.decisions.accepted = "^- Status: done";
  assert.ok(keys(accepted).includes("decisions.accepted"));
  const root = ROOT_CFG;
  const rootAt = join(TOP, "ont.config.json");
  const rootKeys = (now) => lib.configNarrowings({ baseCfg: loadConfig(rootAt, JSON.stringify(root)), nowCfg: loadConfig(rootAt, JSON.stringify(now)), baseRaw: root, nowRaw: now }).map((n) => n.key);
  const gate = structuredClone(root);
  gate.mergeGate.paths = gate.mergeGate.paths.filter((x) => x !== ".github/");
  gate.mergeGate.releases = false;
  gate.protocolReleases.evidence = ["ont.config.json"];
  assert.deepEqual(rootKeys(gate).sort(), ["mergeGate.paths .github/", "mergeGate.releases", "protocolReleases.evidence example/ont.config.json"].sort());
  // A widening is none.
  const wider = structuredClone(raw);
  wider.checks.require = [...wider.checks.require, "derived"];
  assert.deepEqual(keys(wider), []);
});

test("[check.check.narrowed-scope] a list a key that turns a check on gives, shortened or changed, is a narrowing of each element of the base it does not keep: a code entry removed beside another, its pattern or its directory changed, a class taken from scoped, a reference page removed or its classes shortened; a code entry added beside the base's, a class added to scoped and a reference's intro reworded are none; the example's code taken out of cover is CONFIG_NARROWED until an accepted entry names it", () => {
  const raw = JSON.parse(readFileSync(join(TOP, "example/ont.config.json"), "utf8"));
  const at = join(TOP, "example/ont.config.json");
  const load = (x) => loadConfig(at, JSON.stringify(x));
  const keys = (edit) => {
    const now = structuredClone(raw);
    edit(now);
    return lib.configNarrowings({ baseCfg: load(raw), nowCfg: load(now), baseRaw: raw, nowRaw: now }).map((n) => n.key);
  };
  const code = raw.code[0];
  const codeKey = `code ${code.dir} ${code.match}`;
  // A second entry, so that code stays set: the first removed, its pattern narrowed, its directory moved down.
  assert.deepEqual(keys((c) => (c.code = [{ dir: "e2e", match: "\\.mjs$" }])), [codeKey]);
  assert.deepEqual(keys((c) => (c.code = [{ ...code, match: "^(?!.*\\.test\\.mjs$)loan.*\\.mjs$" }])), [codeKey]);
  assert.deepEqual(keys((c) => (c.code = [{ ...code, dir: `${code.dir}/lib` }])), [codeKey]);
  assert.deepEqual(keys((c) => (c.scoped = c.scoped.slice(1))), [`scoped ${raw.scoped[0]}`]);
  const ref = raw.references[0];
  assert.deepEqual(keys((c) => (c.references[0].classes = ref.classes.slice(1))), [`references ${ref.out}`]);
  assert.deepEqual(keys((c) => (c.references[0].implementedOnly = false)), []);
  assert.deepEqual(keys((c) => c.references.push({ ...ref, out: "help/more.md" }) && c.references.shift()), [`references ${ref.out}`]);
  // Widenings, and words that change no cover.
  assert.deepEqual(keys((c) => c.code.push({ dir: "e2e", match: "\\.mjs$" })), []);
  assert.deepEqual(keys((c) => (c.code = [{ ...code, dir: `./${code.dir}/` }])), []);
  assert.deepEqual(keys((c) => c.scoped.push("view")), []);
  assert.deepEqual(keys((c) => (c.references[0].intro = "Other words.")), []);
  // The example's own code taken out of cover by a pattern, on a pull request, with and without its entry.
  const p = templatesRepo();
  // A pattern with no "$", which a replacement string of the log's helper would read as a pattern of its own.
  p.config((c) => (c.code = [{ dir: "src", match: "\\.mjs" }]));
  p.put("src/thing.mjs", "// ont: ent.thing\nexport const thing = 1;\n");
  p.commit("code under the check");
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--ff-only", "work");
  p.git("checkout", "-q", "work");
  p.config((c) => (c.code = [{ dir: "src", match: "^none\\.mjs$" }]));
  let r = narrowedBy(p);
  assert.ok(r.codes.includes("CONFIG_NARROWED"), r.out);
  assert.match(r.out, /ont\.config\.json#code src \\\.mjs:/);
  withEntry(p, entryOf({ narrows: "`ont.config.json#code src \\.mjs`" }));
  r = narrowedBy(p);
  assert.ok(!r.codes.includes("CONFIG_NARROWED"), r.out);
});

// The entries of the log of this repository, each with its number and its text.
test("[check.check.narrowed-every-key] every key the loader reads is classed by what it bounds of the check's cover, and each class narrows as it says: a key that turns a check on removed, a gate key turned off, a value that names what is read changed, an element of a list not kept or one added to a list that leaves out; a key of the class none says why; a widening of a list is none", () => {
  const { CONFIG_KEYS, CONFIG_COVER, coverOf } = lib;
  assert.ok(CONFIG_COVER && coverOf, "lib.mjs gives the classes of the keys, CONFIG_COVER, and coverOf");
  assert.deepEqual(CONFIG_KEYS.filter((k) => !coverOf(k)), [], "every key of the loader has its class");
  for (const [path, c] of Object.entries(CONFIG_COVER)) if (c.kind === "none" || c.kind === "obligation") assert.ok(c.why, `${path}: a key of the class ${c.kind} says why`);
  const raw = JSON.parse(readFileSync(join(TOP, "example/ont.config.json"), "utf8"));
  const get = (o, path) => path.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
  const put = (o, path, v) => {
    const ks = path.split(".");
    let x = o;
    for (const k of ks.slice(0, -1)) x = x[k] && typeof x[k] === "object" ? x[k] : (x[k] = {});
    if (v === undefined) delete x[ks.at(-1)];
    else x[ks.at(-1)] = v;
  };
  const narrowed = (base, now) => lib.configNarrowings({ baseCfg: null, nowCfg: null, baseRaw: base, nowRaw: now }).map((n) => n.key);
  const of = (keys, path) => keys.filter((k) => k === path || k.startsWith(`${path} `) || k.startsWith(`${path}.`));
  const checked = [];
  for (const [path, c] of Object.entries(CONFIG_COVER)) {
    if (!["on", "gate", "value", "list", "grow"].includes(c.kind)) continue;
    const base = structuredClone(raw);
    const has = get(base, path);
    const synth = { on: "x", gate: true, value: "x", list: ["x-one", "x-two"], grow: [] }[c.kind];
    if (has === undefined || (c.kind === "gate" && has !== true) || (c.kind === "list" && !(Array.isArray(has) && has.length))) put(base, path, synth);
    const now = structuredClone(base);
    const cur = get(now, path);
    if (c.kind === "on") put(now, path, undefined);
    if (c.kind === "gate") put(now, path, false);
    if (c.kind === "value") put(now, path, `${JSON.stringify(cur)}-changed`);
    if (c.kind === "list") put(now, path, cur.slice(1));
    if (c.kind === "grow") put(now, path, [...(cur ?? []), "zz-left-out"]);
    assert.ok(of(narrowed(base, now), path).length, `${path} (${c.kind}): its narrowing is named`);
    if (c.kind === "list") {
      const wider = structuredClone(base);
      const list = get(wider, path);
      list.push(typeof list[0] === "object" && list[0] ? { ...list[0], ...(list[0].name ? { name: "zz-new" } : {}), ...(list[0].out ? { out: "zz-new.md" } : {}), ...(list[0].dir && !list[0].name ? { dir: "zz-new" } : {}) } : "zz-new");
      assert.deepEqual(of(narrowed(base, wider), path), [], `${path}: an element added is no narrowing`);
    }
    checked.push(path);
  }
  for (const path of ["code", "scoped", "references", "contracts.classes", "testSuites", "docSets", "systemTests", "notYetShown", "headings.divergences", "decisions.supersedes"]) assert.ok(checked.includes(path), `${path} is held`);
  // A key that turns a check on, given with its values, is a widening, whatever those values leave out or name.
  const off = structuredClone(raw);
  delete off.testReport;
  delete off.tickets;
  const on = structuredClone(off);
  on.testReport = { exclude: ["judged"] };
  on.tickets = { dir: "issues", match: "^x" };
  assert.deepEqual(narrowed(off, on), [], "testReport and tickets given anew");
  // The contract's classes of the example and of the templates, shortened, are a narrowing.
  for (const f of ["example/ont.config.json", "templates/ont.config.json"]) {
    const base = JSON.parse(readFileSync(join(TOP, f), "utf8"));
    assert.ok(base.contracts, `${f} sets contracts`);
    const now = structuredClone(base);
    now.contracts.classes = (base.contracts.classes ?? ["field", "edge"]).slice(0, 1);
    assert.ok(of(narrowed(base, now), "contracts.classes").length, f);
  }
});


// ── Classes of round 1 of the review of the result of e2b803e9 ───────────────────────────────────────────

// The class "Narrowing entry waives protected configuration obligations": an obligation of
// derived.config-obligations lost from the base stays the error of inv.required-classes-kept, whatever entry
// names it on its line Narrows:, for every kind of obligation, and the function of the narrowings does not list
// it (statement version 19, item 6). The kinds and their edits are written here, not read from the tool.
test("[check.check.narrowed] an obligation lost from the base, of every kind, a class of checks.require, the proof of the automatic checks, the gate of the report and a judged check, stays an error of inv.required-classes-kept with an accepted entry with a source that names it on its line Narrows:, and the narrowings of the configuration do not list it", () => {
  const LOST = /obligations the configuration at the base main gives, and this one no longer does/;
  const cases = [
    { kind: "require", key: "require hook", text: /a check of every hook, under checks\.require/, edit: (c) => (c.checks.require = c.checks.require.filter((x) => x !== "hook")) },
    { kind: "auto", key: "auto", text: /the proof of the automatic checks by the report of the run of the tests/, edit: (c) => delete c.testSuites, also: ["testSuites end-to-end"] },
    { kind: "report", key: "report", text: /the gate of the report, testReport/, edit: (c) => delete c.testReport },
    {
      kind: "judged",
      key: "judged check.thing.close-is-clear",
      text: /check\.thing\.close-is-clear, named by the judged suite, run apart/,
      base: (c) => {
        c.testSuites.push({ name: "judged", dir: "judged", match: "\\.judged\\.mjs$", cover: [], checks: ["check.thing.close-is-clear"] });
        c.testReport.exclude = ["judged"];
      },
      edit: (c) => (c.testSuites.find((t) => t.name === "judged").checks = []),
      also: ["testSuites judged"],
    },
  ];
  for (const k of cases) {
    const p = templatesRepo();
    if (k.base) {
      p.git("checkout", "-q", "main");
      p.config(k.base);
      p.commit("base with the obligation");
      p.git("checkout", "-q", "work");
      p.git("merge", "-q", "--ff-only", "main");
    }
    const baseRaw = JSON.parse(p.read("ont.config.json"));
    p.config(k.edit);
    const nowRaw = JSON.parse(p.read("ont.config.json"));
    const at = join(p.dir, "ont.config.json");
    const baseCfg = loadConfig(at, JSON.stringify(baseRaw));
    const nowCfg = loadConfig(at, JSON.stringify(nowRaw));
    assert.ok(lib.configObligations(baseCfg).has(k.key) && !lib.configObligations(nowCfg).has(k.key), `${k.kind}: the edit takes the obligation ${k.key} away`);
    const keys = lib.configNarrowings({ baseCfg, nowCfg, baseRaw, nowRaw }).map((n) => n.key);
    assert.ok(!keys.includes(k.key), `${k.kind}: the narrowings do not repeat the obligation ${k.key}: ${keys.join(", ")}`);
    withEntry(p, entryOf({ narrows: [k.key, ...(k.also ?? [])].map((x) => `\`ont.config.json#${x}\``).join(", ") }));
    const r = narrowedBy(p);
    assert.notEqual(r.code, 0, `${k.kind}: the check fails\n${r.out}`);
    assert.match(r.out, LOST, `${k.kind}: the lost obligation is an error with the entry that names it\n${r.out}`);
    assert.match(r.out, k.text, `${k.kind}\n${r.out}`);
  }
});

// The class "Configuration key classes miss real narrowings": the type of each key the loader reads, written here
// by reading loadConfig, not taken from CONFIG_COVER, and its weakening by that type: a flag read as `=== true`
// turned false, a truthy flag turned false, a path changed or removed, a list of paths with one element removed,
// a key that turns a check on removed, a value with a default changed, a list of elements with one removed, a
// list of what is left out with one added; each is a narrowing, and its widening is none. The type is also tied
// to the loader: a flag given as a list loads as false, a path changed loads otherwise, a list of paths
// shortened loads otherwise.
const LOADER_TYPES = {
  classes: "classes", scoped: ["list", ["ent", "field"]], ontology: ["value", "ontology.md"], root: ["value", "."],
  agentInstructions: "paths", glossaryOut: "path", mockup: "paths", notYetShown: "grow", oracle: "truthy", oracleScope: ["scope", ["derived.a", "check.a.one"]], adapter: "path", systemTests: "paths",
  "headings.implementation": "value", "headings.retired": "value", "headings.otherWords": "value", "headings.divergences": "value", "headings.history": "value",
  "headings.gates": "value", auditKeys: "path", gatesRequired: "flag", goalEnd: "none",
  "decisions.file": "value", "decisions.entry": "value", "decisions.ref": "value", "decisions.accepted": "value", "decisions.supersedes": "value",
  "decisions.source": "value", "decisions.returnWhen": "value", "decisions.processLayer": "value", "decisions.extends": "value", "decisions.overrides": "value",
  "decisions.fromAcceptance": "flag",
  code: ["list", [{ dir: "a", match: "x" }, { dir: "b", match: "y" }]], reviewPaths: ["list", [{ dir: "a", concepts: ["ent.a"] }, { dir: "b", concepts: ["ent.b"] }]],
  "manualRuns.dir": "value", "manualRuns.require": "flag", "verdicts.dir": "value", "verdicts.require": "flag",
  "records.latinOnly": "flag", "records.sealsFrom": "flag", "text.latinOnly": "paths", "text.latinExcept": "grow", agentPaths: ["on", { outside: [] }], "agentPaths.outside": "grow", "review.textChecks": ["list", ["check.a.one", "check.a.two"]], spend: "none", goals: "none", statements: "none",
  "reviewRounds.dir": "value", "reviewRounds.gatesFrom": ["value", "2026-11-21T09:35:15Z", "2026-11-22T09:35:15Z"], "taskRecords.dir": "value", "taskRecords.pathsFrom": "flag",
  "mergeGate.paths": ["list", ["a/", "b/"]], "mergeGate.rules": "value", "mergeGate.codes": "none", "mergeGate.taskState": "flag", "mergeGate.verdicts": "flag",
  "mergeGate.releases": "flag", "mergeGate.products": "paths", narrowing: "flag", "ci.workflow": "path", budget: "none",
  "protocolReleases.file": "value", "protocolReleases.evidence": "paths", "releases.dir": "value", "releases.pin": "value", "releases.tool": "value", "releases.evidence": "flag",
  "codeNames.require": "flag", "codeNames.owner": "flag", "approachIds.out": "path", "approachIds.events": "flag",
  contracts: ["on", { out: "c.json" }], "contracts.out": "value", "contracts.classes": ["list", ["field", "edge", "ent"]], "contracts.propertyCase": "none",
  map: ["on", { file: "m.md" }], "map.file": "value", "map.idColumn": ["value", 2, 3], features: ["on", { dir: "f" }], "features.dir": "value", "features.cover": ["list", ["action", "rule"]],
  tests: "obligation", "tests.dir": "value", "tests.match": "value",
  testSuites: ["list", [{ name: "a", dir: "a", cover: [] }, { name: "b", dir: "b", cover: [] }]], "testSuites[].cover": "obligation", "testSuites[].checks": "obligation",
  "testReport.exclude": "grow", "mutate.survivors": "none",
  "checks.file": "value", "checks.require": "obligation", "checks.axes": ["list", [{ name: "a", values: ["x"] }, { name: "b", values: ["y"] }]], "checks.cannotOccur": "value",
  tickets: ["on", { dir: "t" }], "tickets.dir": "value", "tickets.match": "value",
  sources: ["on", { file: "s.md" }], "sources.file": "value", "sources.from": ["value", "2026-12-11T00:00:00Z", "2026-12-12T00:00:00Z"],
  docSets: ["list", [{ name: "a", dir: "a" }, { name: "b", dir: "b" }]], references: ["list", [{ out: "a.md", classes: ["ent"] }, { out: "b.md", classes: ["ent"] }]],
  external: ["list", [{ ontology: "a.md", checks: "ac.md" }, { ontology: "b.md", checks: "bc.md" }]],
};
test("[check.check.narrowed-every-key] each key the loader reads narrows by the type the loader reads it as, written apart from the tool's table: a flag true turned false, a path changed or removed, one path of a list removed, a value changed, an element of a list removed, an element left out added; a widening of each is none; a key of none or of the obligations is that in the tool's table too", () => {
  const { CONFIG_KEYS, CONFIG_COVER, coverOf } = lib;
  // Every key of the loader has its type here, by the path the tool classes it under.
  const paths = [...new Set(CONFIG_KEYS.map((k) => coverOf(k)?.path ?? k))];
  assert.deepEqual(paths.filter((p) => !LOADER_TYPES[p]).sort(), [], "every key the loader reads has its type in this test");
  assert.deepEqual(Object.keys(LOADER_TYPES).filter((p) => !CONFIG_COVER[p]).sort(), [], "every type here names a key of the tool's table");
  const typeOf = (p) => (Array.isArray(LOADER_TYPES[p]) ? LOADER_TYPES[p][0] : LOADER_TYPES[p]);
  for (const p of Object.keys(LOADER_TYPES)) if (["none", "obligation", "classes"].includes(typeOf(p))) assert.equal(CONFIG_COVER[p].kind, typeOf(p), `${p}: ${typeOf(p)} in the tool's table too`);
  const raw = JSON.parse(readFileSync(join(TOP, "example/ont.config.json"), "utf8"));
  const at = join(TOP, "example/ont.config.json");
  const get = (o, path) => path.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
  const put = (o, path, v) => {
    const ks = path.split(".");
    let x = o;
    for (const k of ks.slice(0, -1)) x = x[k] && typeof x[k] === "object" ? x[k] : (x[k] = {});
    if (v === undefined) delete x[ks.at(-1)];
    else x[ks.at(-1)] = v;
  };
  const named = (base, now, path) => lib.configNarrowings({ baseCfg: null, nowCfg: null, baseRaw: base, nowRaw: now }).map((n) => n.key).filter((k) => k === path || k.startsWith(`${path} `) || k.startsWith(`${path}.`));
  const loaded = (x) => JSON.stringify(loadConfig(at, JSON.stringify(x)), (k, v) => (v instanceof RegExp ? v.source : v));
  const baseWith = (path, v) => {
    const b = structuredClone(raw);
    // manualRuns is the older name of verdicts; the loader refuses both at once.
    if (path.startsWith("manualRuns.")) delete b.verdicts;
    if (path === "testReport.exclude" && !b.testReport) b.testReport = {};
    put(b, path, v);
    return b;
  };
  const with_ = (b, path, v) => {
    const n = structuredClone(b);
    put(n, path, v);
    return n;
  };
  const missed = [];
  const wrongWidening = [];
  for (const path of Object.keys(LOADER_TYPES)) {
    const t = typeOf(path);
    const sample = Array.isArray(LOADER_TYPES[path]) ? LOADER_TYPES[path][1] : undefined;
    const weakenings = [];
    const widenings = [];
    if (t === "flag") {
      const b = baseWith(path, true);
      weakenings.push(["true to false", b, with_(b, path, false)], ["true removed", b, with_(b, path, undefined)]);
      widenings.push(["false to true", with_(b, path, false), b]);
      // Read as `=== true`: a list loads as false, so the key is no list.
      assert.equal(loaded(with_(b, path, ["x"])), loaded(with_(b, path, false)), `${path}: the loader reads it as a flag`);
      assert.notEqual(loaded(b), loaded(with_(b, path, false)), `${path}: the loader reads it`);
    } else if (t === "truthy") {
      const b = baseWith(path, true);
      weakenings.push(["true to false", b, with_(b, path, false)], ["removed", b, with_(b, path, undefined)]);
      widenings.push(["false to true", with_(b, path, false), b]);
      assert.notEqual(loaded(b), loaded(with_(b, path, false)), `${path}: the loader reads it`);
    } else if (t === "path") {
      const b = baseWith(path, "dir/one.mjs");
      weakenings.push(["changed", b, with_(b, path, "dir/two.mjs")], ["removed", b, with_(b, path, undefined)]);
      widenings.push(["given anew", with_(b, path, undefined), b]);
      assert.notEqual(loaded(b), loaded(with_(b, path, "dir/two.mjs")), `${path}: the loader reads the path`);
    } else if (t === "paths") {
      const b = baseWith(path, ["one.md", "two.md"]);
      weakenings.push(["one of two removed", b, with_(b, path, ["one.md"])], ["changed", b, with_(b, path, ["one.md", "three.md"])], ["removed", b, with_(b, path, undefined)]);
      widenings.push(["one added", b, with_(b, path, ["one.md", "two.md", "three.md"])]);
      assert.notEqual(loaded(b), loaded(with_(b, path, ["one.md"])), `${path}: the loader reads each path`);
    } else if (t === "on") {
      const b = baseWith(path, get(raw, path) ?? sample);
      weakenings.push(["removed", b, with_(b, path, undefined)]);
      widenings.push(["given anew", with_(b, path, undefined), b]);
    } else if (t === "value") {
      const [from, to] = Array.isArray(LOADER_TYPES[path]) ? [LOADER_TYPES[path][1], LOADER_TYPES[path][2] ?? `${LOADER_TYPES[path][1]}-changed`] : [get(raw, path) ?? "x-one", `${get(raw, path) ?? "x-one"}-changed`];
      const b = baseWith(path, from);
      weakenings.push(["changed", b, with_(b, path, to)]);
    } else if (t === "list") {
      const b = baseWith(path, sample);
      weakenings.push(["one of two removed", b, with_(b, path, sample.slice(1))], ["removed", b, with_(b, path, undefined)]);
      const more = typeof sample[0] === "string" ? [...sample, "zz-new"] : [...sample, { ...sample[0], ...(sample[0].name ? { name: "zz" } : {}), ...(sample[0].out ? { out: "zz.md" } : {}), ...(sample[0].ontology ? { ontology: "zz.md" } : {}), ...(!sample[0].name && sample[0].dir ? { dir: "zz" } : {}) }];
      widenings.push(["one added", b, with_(b, path, more)]);
    } else if (t === "scope") {
      // The oracle's scope (D-299): an ID of the base's scope not kept, and a scope given where the base ran the oracle on
      // the whole ontology, narrow it; an ID added, and the scope removed, widen it.
      const b = baseWith(path, sample);
      assert.ok(b.oracle, `${path}: the example turns the oracle on`);
      weakenings.push(["one of two removed", b, with_(b, path, sample.slice(1))], ["given over the whole ontology", with_(b, path, undefined), b]);
      widenings.push(["one added", b, with_(b, path, [...sample, "zz-new"])], ["removed", b, with_(b, path, undefined)]);
      assert.notEqual(loaded(b), loaded(with_(b, path, sample.slice(1))), `${path}: the loader reads each ID`);
    } else if (t === "grow") {
      const b = baseWith(path, []);
      weakenings.push(["one added", b, with_(b, path, ["zz-left-out"])]);
      widenings.push(["one taken out", with_(b, path, ["zz-left-out"]), b]);
    } else continue;
    for (const [how, b, n] of weakenings) if (!named(b, n, path).length) missed.push(`${path} (${t}) ${how}`);
    for (const [how, b, n] of widenings) if (named(b, n, path).length) wrongWidening.push(`${path} (${t}) ${how}: ${named(b, n, path).join(", ")}`);
  }
  assert.deepEqual(missed, [], "each weakening by the loader's type is a narrowing");
  assert.deepEqual(wrongWidening, [], "no widening is a narrowing");
});
