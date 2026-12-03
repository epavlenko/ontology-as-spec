// The narrowing of a configuration of task enforcement-config-release (D-262): what a change takes from the
// cover of the check between the base and the head, by the class of each key the loader reads, and the rule
// that a narrowing passes only with an entry of the log that names it. The class test of item 2 (a) of its
// statement: each key of CONFIG_KEYS in its class, a key without one red by its name, and the cases of allowing
// and switching on of item 6.
// ont: derived.config-narrowing, rule.narrowing-by-entry, field.decision.narrows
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
  // A class taken from checks.require, with an entry that names another narrowing.
  const required = templatesRepo();
  required.config((c) => (c.checks.require = c.checks.require.filter((x) => x !== "hook")));
  withEntry(required, entryOf({ narrows: "`ont.config.json#scoped`" }));
  r = narrowedBy(required);
  assert.ok(r.codes.includes("CONFIG_NARROWED"), r.out);
  assert.match(r.out, /ont\.config\.json#require hook: a check of every hook/);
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

test("[check.check.narrowed] the list of narrowings: a judged check named by a suite that is not judged, classes given as a list, a gate path removed, a gate key turned off, the evidence of a release taken away and decisions.accepted changed are each one", () => {
  const raw = JSON.parse(readFileSync(join(TOP, "example/ont.config.json"), "utf8"));
  const at = join(TOP, "example/ont.config.json");
  const load = (x) => loadConfig(at, JSON.stringify(x));
  const keys = (now) => lib.configNarrowings({ baseCfg: load(raw), nowCfg: load(now), baseRaw: raw, nowRaw: now }).map((n) => n.key);
  const judged = structuredClone(raw);
  const unit = judged.testSuites.find((s) => s.name === "unit");
  const j = judged.testSuites.find((s) => s.name === "judged");
  unit.checks = [...(unit.checks ?? []), j.checks[0]];
  j.checks = j.checks.slice(1);
  assert.ok(keys(judged).includes(`judged ${raw.testSuites.find((s) => s.name === "judged").checks[0]}`), keys(judged).join(", "));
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

