// The gates of the seven lines of text the markup of the audit gives to task enforcement-prose (D-290): each
// key with its text at the commit of the audit and its place now, an attack each gate refuses by its own check
// and the usual path it passes, and the record of each key a gate naming that check. The checks of the tool are
// called on the root's own configuration with the attack read in place of a file of the tree, since a full
// check of a copy of the root takes minutes; the selection of the checks of review runs on one git copy of the
// root's files, and the gate of verdicts by its function of one verdict.
// ont: rule.english-only, rule.nothing-from-source-product, rule.no-personal-data, rule.primary-sources-cited, inv.agent-rule-paths-exist, field.agent-rules.text-checks
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { before } from "node:test";
import { fileURLToPath } from "node:url";
import * as lib from "../lib.mjs";
import * as reviewMod from "../review.mjs";
import * as gate from "../merge-gate.mjs";
import { shared, temp, test } from "./temps.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const AUDIT = "d4a5f08";
const cfg = lib.loadConfig(join(ROOT, "ont.config.json"));
const catalogue = new Map(lib.parseChecks(readFileSync(cfg.checks.file, "utf8")).map((c) => [c.id, c]));

// The checks of the gates, one or more per key; the narrowing of a configuration is task
// enforcement-config-release's check, which this task names and does not write (item 8).
const ENGLISH = "check.agent-rules.english-text";
const ENGLISH_REVIEW = "check.merge-gate.text-english";
const SOURCE = "check.merge-gate.text-source-product";
const PERSONAL = "check.merge-gate.text-personal-data";
const PRIMARY = "check.merge-gate.text-primary-source";
const HELD = "check.merge-gate.text-checks-held";
const PATHS = "check.agent-rules.paths-exist";
const NARROWED = "check.check.narrowed";

// The seven keys: the text of each obligation word for word at the commit of the audit, at the line of its
// key, its place on the base, and the checks its record of a gate names.
const KEYS = [
  { key: "AGENTS.md:18#1", text: "**English only** (", place: "AGENTS.md:18", checks: [ENGLISH, ENGLISH_REVIEW] },
  { key: "AGENTS.md:19#1", text: "Do not copy content, names, concepts, decisions or screens from the product where the approach emerged, and do not name it (", place: "AGENTS.md:19", checks: [SOURCE, HELD] },
  { key: "AGENTS.md:19#3", text: "No personal data, no names of partners or contractors", place: "AGENTS.md:19", checks: [PERSONAL, HELD] },
  { key: "AGENTS.md:30#1", text: "A claim about another tool or practice links to its primary source; quotes are verbatim", place: "AGENTS.md:30", checks: [PRIMARY, HELD] },
  { key: "CONTRIBUTING.md:23#1", text: "Write in English, and take examples from the fictional lending library in `example/`, or use generic placeholders.", place: "CONTRIBUTING.md:23", checks: [ENGLISH, ENGLISH_REVIEW] },
  { key: "skills/ontology-as-spec/SKILL.md:105#2", text: "do not weaken the configuration to make it pass", place: "skills/ontology-as-spec/SKILL.md:105", checks: [NARROWED] },
  { key: "docs/parts/agent-rules.md:157#1", text: "When paths move, update the table in the same change", place: "docs/parts/agent-rules.md:197", checks: [PATHS] },
];
const lineOf = (text, n) => text.split("\n")[n - 1] ?? "";
const fileLine = (at) => [at.slice(0, at.lastIndexOf(":")), Number(at.slice(at.lastIndexOf(":") + 1))];

test("[check.agent-rules.english-text] the seven keys of the task: each text is its line's at the commit of the audit and at its place now, and they are the list's keys of the task", () => {
  const listed = [...lib.readAuditKeys(cfg.auditKeys)].filter(([, k]) => k.task === "enforcement-prose").map(([key]) => key).sort();
  assert.deepEqual(KEYS.map((k) => k.key).sort(), listed);
  for (const k of KEYS) {
    const [file, n] = fileLine(k.key.split("#")[0]);
    const shown = spawnSync("git", ["show", `${AUDIT}:${file}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
    assert.equal(shown.status, 0, shown.stderr);
    assert.ok(lineOf(shown.stdout, n).includes(k.text), `${k.key}: not on line ${n} of ${file} at ${AUDIT}`);
    const [pf, pn] = fileLine(k.place);
    assert.ok(lineOf(readFileSync(join(ROOT, pf), "utf8"), pn).includes(k.text), `${k.key}: not at its place ${k.place}`);
  }
  // The second obligation of the line of the skill alone, without its neighbours.
  const skill = KEYS.find((k) => k.key.startsWith("skills/"));
  assert.ok(!/Fix every line|Add the section/.test(skill.text));
});

test("[check.agent-rules.english-text] each key's record is a gate naming the checks of its gate, and the check of each is in the catalogue", () => {
  const records = lib.parseObligationRecords(readFileSync(cfg.ontology, "utf8"), cfg.headings.gates);
  for (const k of KEYS) {
    const own = records.filter((r) => r.key === k.key);
    assert.equal(own.length, 1, k.key);
    const [r] = own;
    assert.equal(r.hold.form, "gate", `${k.key}: ${r.hold.text}`);
    const held = [...r.holder.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    for (const c of k.checks) {
      assert.ok(catalogue.has(c), `${c} is not in the catalogue`);
      assert.ok(held.includes(c), `${k.key}: its record does not name ${c}`);
    }
  }
});

// Item 8: the one gate of "do not weaken the configuration to make it pass" is the narrowing of task
// enforcement-config-release, which the root turns on: a pull request that takes a path from text.latinOnly, the
// key on which the full check failed, is a narrowing, refused as CONFIG_NARROWED unless an accepted entry with a
// source names it on its line Narrows:; with that entry it passes.
test("[check.check.narrowed] the key of the skill: weakening the root's configuration is a narrowing the full check refuses without an accepted entry, and passes with one", () => {
  const raw = JSON.parse(readFileSync(join(ROOT, "ont.config.json"), "utf8"));
  assert.equal(raw.narrowing, true, "the root does not turn the check of narrowings on");
  const weak = structuredClone(raw);
  weak.text.latinOnly = weak.text.latinOnly.filter((p) => p !== "docs");
  const found = lib.configNarrowings({ baseRaw: raw, nowRaw: weak });
  assert.deepEqual(found.map((n) => n.key), ["text.latinOnly docs"]);
  const entry = "### D-999 \u00b7 Docs leave the check of letters\n\n- Date: 2026-12-04 \u00b7 Status: accepted\n- Source: an answer of the owner\n- Narrows: `ont.config.json#text.latinOnly docs`\n";
  const allowed = new Set(lib.narrowsOf(entry).filter((n) => n.config === "ont.config.json").map((n) => n.key));
  assert.deepEqual(found.filter((n) => !allowed.has(n.key)), []);
  assert.deepEqual(found.filter((n) => !new Set().has(n.key)).length, 1);
  // A widening, an exception kept and a path added, is no narrowing.
  const wide = structuredClone(raw);
  wide.text.latinOnly.push("reviews");
  assert.deepEqual(lib.configNarrowings({ baseRaw: raw, nowRaw: wide }), []);
  // The full check names this check by the code of the narrowing.
  assert.match(readFileSync(join(ROOT, "tools/ont-check/ont-check.mjs"), "utf8"), /\[\/\^CONFIG_NARROWED · \/, \["check\.check\.narrowed"\]\]/);
});

// Item 3: the text of the repository in letters of the Latin script, by the full check's function on the
// root's configuration, a file read with the attack in its place.
const latin = (edits = {}) => {
  assert.equal(typeof lib.latinTextProblems, "function", "lib.mjs has no check of the letters of the text");
  const read = (f) => {
    const rel = relative(ROOT, f).split("\\").join("/");
    if (rel in edits) return edits[rel];
    return readFileSync(f);
  };
  return lib.latinTextProblems(cfg, { read, extra: Object.keys(edits).map((f) => join(ROOT, f)) });
};
const RUSSIAN = "\u041f\u0440\u0430\u0432\u0438\u043b\u043e \u043d\u0430 \u0440\u0443\u0441\u0441\u043a\u043e\u043c";
const ATTACKS = [
  { name: "a new line in Russian in a page of docs/", file: "docs/limitations.md", how: (t) => `${t}\n${RUSSIAN}.\n` },
  { name: "a new entry of the decision log in Russian", file: "decisions.md", how: (t) => t.replace("## Tentative\n", `## Tentative\n\n### D-999 \u00b7 ${RUSSIAN}\n`) },
  { name: "a comment in Russian in the code of the tool", file: "tools/ont-check/review.mjs", how: (t) => `// ${RUSSIAN}\n${t}` },
  { name: "a line in Russian in CONTRIBUTING.md", file: "CONTRIBUTING.md", how: (t) => `${t}\n${RUSSIAN}\n` },
  { name: "a new page in Russian under issues/", file: "issues/9999-note.md", how: () => `# ${RUSSIAN}\n` },
];

test("[check.agent-rules.english-text] the root on the base passes with its named exceptions, and each attack of a letter of another script is refused, naming its file, line and letter", () => {
  assert.deepEqual(latin(), []);
  for (const a of ATTACKS) {
    const path = join(ROOT, a.file);
    const now = existsSync(path) ? readFileSync(path, "utf8") : "";
    const found = latin({ [a.file]: a.how(now) });
    assert.ok(found.some((x) => x.startsWith(`${a.file}:`) && /: the letter \S+ is not Latin/.test(x)), `${a.name}: ${JSON.stringify(found)}`);
  }
});

test("[check.agent-rules.english-text] the same edits in English pass, and an English line beside a French one passes this check, which leaves the French to the review", () => {
  for (const a of ATTACKS) {
    const path = join(ROOT, a.file);
    const now = existsSync(path) ? readFileSync(path, "utf8") : "";
    const english = a.how(now).replaceAll(RUSSIAN, "A rule in English");
    assert.deepEqual(latin({ [a.file]: english }), [], a.name);
  }
  const french = readFileSync(join(ROOT, "docs/limitations.md"), "utf8") + "\nUne regle ecrite en francais.\nA rule written in English.\n";
  assert.deepEqual(latin({ "docs/limitations.md": french }), []);
});

// The class "A rewrite of the configuration changes what the gate sees": a test, the audit pass or a tool that
// writes the configuration back through JSON.stringify writes the letters its escapes stood for, so the gate
// reads the configuration by its values: the root's configuration rewritten passes, and a text in Russian
// hidden in \u escapes in any other value of it is refused, naming its file, line and letter.
test("[check.agent-rules.english-text] the configuration is read by its values: the root's configuration rewritten as the audit pass rewrites it passes, and escaped Russian elsewhere in it is refused", () => {
  const raw = JSON.parse(readFileSync(join(ROOT, "ont.config.json"), "utf8"));
  assert.deepEqual(latin({ "ont.config.json": JSON.stringify(raw, null, 2) }), []);
  assert.deepEqual(latin({ "ont.config.json": `${JSON.stringify(raw, null, 2)}\n` }), []);
  const hidden = structuredClone(raw);
  hidden.text.latinExcept[0].reason = RUSSIAN;
  const escaped = JSON.stringify(hidden, null, 2).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  const found = latin({ "ont.config.json": escaped });
  assert.ok(found.some((x) => /^ont\.config\.json:\d+: the letter \S+ is not Latin/.test(x)), JSON.stringify(found));
  // Another JSON file is read as text: tools/ont-check/html-entities.json, a table of data that writes its
  // letters of other scripts as escapes, passes; written as letters, it is refused.
  const entities = readFileSync(join(ROOT, "tools/ont-check/html-entities.json"), "utf8");
  assert.deepEqual(latin({ "tools/ont-check/html-entities.json": entities }), []);
  const letters = latin({ "tools/ont-check/html-entities.json": JSON.stringify(JSON.parse(entities)) });
  assert.ok(letters.some((x) => /^tools\/ont-check\/html-entities\.json:1: the letter \S+ is not Latin/.test(x)), JSON.stringify(letters.slice(0, 3)));
});

test("[check.agent-rules.english-text] the key is the root's alone: the example and the templates set none of it", () => {
  for (const f of ["example/ont.config.json", "templates/ont.config.json"]) {
    const raw = JSON.parse(readFileSync(join(ROOT, f), "utf8"));
    assert.equal(raw.text, undefined, f);
  }
  assert.ok(cfg.text?.latinOnly?.length, "the root names no paths under text.latinOnly");
});

// Item 7: the paths the agent rules name exist, by the full check's function, a file read with its attack.
const paths = (config, edits = {}, gone = [], added = []) => {
  assert.equal(typeof lib.agentPathProblems, "function", "lib.mjs has no check of the paths of the agent rules");
  const base = config.root;
  const rel = (f) => relative(base, f).split("\\").join("/");
  return lib.agentPathProblems(config, {
    read: (f) => (rel(f) in edits ? edits[rel(f)] : readFileSync(f, "utf8")),
    exists: (f) => added.includes(rel(f)) || (!gone.some((g) => rel(f) === g || rel(f).startsWith(`${g}/`)) && existsSync(f)),
  });
};

test("[check.agent-rules.paths-exist] a path the agent rules name that is gone is refused, in the example's table and in the root's Layout; renamed with its table, it passes", () => {
  const example = lib.loadConfig(join(ROOT, "example/ont.config.json"));
  assert.deepEqual(paths(cfg), []);
  assert.deepEqual(paths(example), []);
  // The example's table names mockup/ontology-map.md; the file renamed, the table not updated.
  const ex = paths(example, {}, ["mockup/ontology-map.md"]);
  assert.ok(ex.some((x) => x.startsWith("AGENTS.md:") && x.includes("mockup/ontology-map.md")), JSON.stringify(ex));
  const table = readFileSync(join(ROOT, "example/AGENTS.md"), "utf8").replaceAll("mockup/ontology-map.md", "mockup/map.md");
  assert.deepEqual(paths(example, { "AGENTS.md": table }, ["mockup/ontology-map.md"], ["mockup/map.md"]), []);
  // The root's Layout names tools/ont-check/; the directory renamed, the Layout not updated.
  const root = paths(cfg, {}, ["tools/ont-check"]);
  assert.ok(root.some((x) => x.startsWith("AGENTS.md:") && x.includes("tools/ont-check/")), JSON.stringify(root));
  // A command, a pattern of names, a URL, a path with .. and a path with a line are no paths, or the file's.
  const odd = readFileSync(join(ROOT, "AGENTS.md"), "utf8") + "\nRun `node tools/ont-check/x.mjs --y`, see `reviews/tasks/<task>-done.md`, `https://example.com/a/b`, `docs/../docs/x.md`, `tools/ont-check/lib.mjs:12`.\n";
  assert.deepEqual(paths(cfg, { "AGENTS.md": odd }), []);
  assert.deepEqual(paths(lib.loadConfig(join(ROOT, "templates/ont.config.json"))), []);
});

// The class "Bare filenames evade the path gate": a code span of one file name with an extension, with or
// without its line, is a path too (item 7: a slash or an extension). One that names no file is refused; the
// file renamed without its line is refused and with it passes; a name of a file deeper in the tree, or of a
// tool of the approach outside the project, passes; a command, a pattern of names, a URL, a dotted ID and a
// key of the configuration are no paths.
test("[check.agent-rules.paths-exist] a bare file name with an extension is a path: gone, it is refused; renamed with its line, it passes", () => {
  const example = lib.loadConfig(join(ROOT, "example/ont.config.json"));
  const root = readFileSync(join(ROOT, "AGENTS.md"), "utf8");
  for (const span of ["missing-guide.md", "missing-guide.md:12", "missing-tool.mjs", "missing-config.json"]) {
    const found = paths(cfg, { "AGENTS.md": `${root}\nRead \`${span}\` before work.\n` });
    assert.ok(found.some((x) => x.startsWith("AGENTS.md:") && x.endsWith(`: ${span.replace(/:\d+$/, "")}`)), `${span}: ${JSON.stringify(found)}`);
  }
  // The root's AGENTS.md names done.mjs, a file of tools/ont-check/, which its Layout names: renamed without
  // the lines that name it, refused; with them, in every file of the instructions, it passes.
  assert.ok(root.includes("`done.mjs`"));
  const gone = paths(cfg, {}, ["tools/ont-check/done.mjs"]);
  assert.ok(gone.some((x) => x.startsWith("AGENTS.md:") && x.endsWith(": done.mjs")), JSON.stringify(gone));
  const renamed = Object.fromEntries(cfg.agentInstructions.filter((f) => existsSync(f)).map((f) => [relative(ROOT, f).split("\\").join("/"), readFileSync(f, "utf8").replaceAll("`done.mjs`", "`record-done.mjs`")]));
  assert.deepEqual(paths(cfg, renamed, ["tools/ont-check/done.mjs"], ["tools/ont-check/record-done.mjs"]), []);
  // The example's table names checks.md, its own file.
  const table = readFileSync(join(ROOT, "example/AGENTS.md"), "utf8");
  const exGone = paths(example, {}, ["checks.md"]);
  assert.ok(exGone.some((x) => x.startsWith("AGENTS.md:") && x.endsWith(": checks.md")), JSON.stringify(exGone));
  assert.deepEqual(paths(example, { "AGENTS.md": table.replaceAll("`checks.md`", "`catalogue.md`") }, ["checks.md"], ["catalogue.md"]), []);
  // Spans that are no paths, and names of files deeper in the tree or of the approach's tools.
  const odd = `${root}\nRun \`npm run check\`, see \`*.test.mjs\`, \`<task>-done.md\`, \`https://example.com/x.md\`, \`ent.loan\`, \`mergeGate.paths\`, \`core.hooksPath\`, \`done.mjs\`, \`agents-section.md:3\`.\n`;
  assert.deepEqual(paths(cfg, { "AGENTS.md": odd }), []);
  assert.deepEqual(paths(example, { "AGENTS.md": `${table}\nRun \`format-ontology.mjs\` and \`stamp-docs.mjs\`.\n` }), []);
});

// Items 4 to 6, and the review of item 3: the checks of review of the text, listed by the root's --review for
// every change of text, and the gate of verdicts that holds the merge by them.
const TEXT_CHECKS = [ENGLISH_REVIEW, SOURCE, PERSONAL, PRIMARY];
const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
let copy = null;
before(() => {
  copy = shared(() => temp("prose-gates-"));
  const files = spawnSync("git", ["-C", ROOT, "ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1 << 26 }).stdout.split("\n").filter((f) => f && !f.startsWith("reviews/"));
  for (const f of files) {
    if (!existsSync(join(ROOT, f))) continue;
    mkdirSync(join(copy, f, ".."), { recursive: true });
    cpSync(join(ROOT, f), join(copy, f));
  }
  const git = (...args) => spawnSync("git", ["-C", copy, ...args], { encoding: "utf8", env: ENV });
  git("init", "-q");
  // No automatic maintenance of git in the background, still writing in the copy when its case removes it.
  git("config", "gc.auto", "0");
  git("config", "maintenance.auto", "false");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
});
const reviewOf = (edit) => {
  const git = (...args) => spawnSync("git", ["-C", copy, ...args], { encoding: "utf8", env: ENV });
  try {
    edit(copy);
    const c = lib.loadConfig(join(copy, "ont.config.json"));
    const checks = lib.parseChecks(readFileSync(c.checks.file, "utf8"));
    const r = reviewMod.reviewChange({ cfg: c, base: "HEAD", checks, approachChecks: lib.readApproach(readFileSync(join(copy, "tools/ont-check/approach.json"), "utf8")).checks, implRows: [], ids: () => [], briefs: [] });
    return [...r.project, ...r.approach].map((x) => x.id);
  } finally {
    git("checkout", "-q", "--", ".");
    git("clean", "-qfd");
  }
};
const append = (file, text) => (dir) => writeFileSync(join(dir, file), readFileSync(join(dir, file), "utf8") + text);
const EDITS = [
  { name: "a page", edit: append("docs/limitations.md", "\nA new line.\n") },
  { name: "the decision log", edit: append("decisions.md", "\nA new line.\n") },
  { name: "the ontology", edit: append("ontology.md", "\nA new line.\n") },
  { name: "the code of the tool", edit: append("tools/ont-check/review.mjs", "\n// A new line.\n") },
  { name: "a template", edit: append("templates/agents-section.md", "\nA new line.\n") },
];

test("[check.merge-gate.text-checks-held] the root's --review lists the checks of review of the text for a change of a page, the log, the ontology, the code and a template", () => {
  for (const c of TEXT_CHECKS) assert.equal(catalogue.get(c)?.proof, "review", `${c} is no check of review of the catalogue`);
  for (const e of EDITS) {
    const listed = reviewOf(e.edit);
    for (const c of TEXT_CHECKS) assert.ok(listed.includes(c), `${e.name}: ${c} not listed in ${listed.join(", ")}`);
  }
});

// The pairs of a breach and its fix: a placeholder for the source product, an address of a reserved domain and
// an invented name, safe and fictional; and a real claim about another tool, without its source and then with
// its primary source, the page of GitHub's documentation that says it, quoted word for word.
const PAIRS = [
  { check: SOURCE, breach: "The screens follow <SOURCE-PRODUCT>'s board of loans.", fix: "The screens follow the lending library's board of loans." },
  { check: PERSONAL, breach: "Ask Jane Roe of Acme Contracting, jane.roe@example.com.", fix: "Ask the owner of the repository." },
  { check: PRIMARY, breach: "GitHub's push protection blocks a push that contains a secret.", fix: "GitHub's push protection blocks a push that contains a secret: \"push protection blocks pushes that contain secrets\" ([GitHub Docs, push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection))." },
  { check: ENGLISH_REVIEW, breach: "Une regle ecrite en francais.", fix: "A rule written in English." },
];

test("[check.merge-gate.text-checks-held] a breach of each check of review is a change of text, so its check is listed for it, and so is its fix", () => {
  for (const p of PAIRS) {
    assert.notEqual(p.breach, p.fix);
    for (const text of [p.breach, p.fix]) assert.ok(reviewOf(append("docs/limitations.md", `\n${text}\n`)).includes(p.check), `${p.check}: ${text}`);
  }
});

// The gate of verdicts on one check of review of the text: no verdict, a fail, a not run and a not applicable,
// each with its reason, are refused by codes that name the check; a pass passes.
const verdict = (id, current, more = {}) => {
  assert.equal(typeof gate.verdictWhy, "function", "merge-gate.mjs gives no function of the verdict of one check");
  const ctx = { commit: "a".repeat(40), stamp: "s", rounds: [], fixes: [], passed: new Set(), runs: [], ticketed: () => false, strict: new Set(cfg.review?.textChecks ?? []), ...more };
  return gate.verdictWhy(id, { current, elsewhere: [] }, ctx);
};

test("[check.merge-gate.text-checks-held] the gate of verdicts refuses a check of review of the text with no verdict, a fail, a not run or a not applicable with its reason, and passes a pass", () => {
  for (const id of TEXT_CHECKS) {
    assert.equal(verdict(id, null)?.code, "VERDICT_MISSING", id);
    assert.match(verdict(id, null).why, new RegExp(id.replaceAll(".", "\\.")));
    const fail = verdict(id, { verdict: "fail", class: "Source product named", file: "r.md" });
    assert.equal(fail?.code, "VERDICT_FAILED", id);
    for (const v of ["not-run", "not-applicable"]) {
      const skipped = verdict(id, { verdict: v, reason: "no time", evidence: "no time", file: "r.md" });
      assert.equal(skipped?.code, "VERDICT_SKIPPED", `${id} ${v}`);
      assert.match(skipped.why, new RegExp(id.replaceAll(".", "\\.")));
    }
    assert.equal(verdict(id, { verdict: "pass", file: "r.md" }), null, id);
  }
  // Another check keeps its not run with a reason.
  assert.equal(verdict("check.agent-rules.code-reviewed-for-errors", { verdict: "not-run", reason: "no time", evidence: "no time", file: "r.md" })?.code, undefined);
});

// The class "Strict text failures can be filed away": a fail of a check of review of the text is refused
// whatever decides its class, a round or its acceptance that filed it, a ticket, or a
// test of a fix that passed, for each of the four checks; another check keeps its fail decided by its class.
test("[check.merge-gate.text-checks-held] a fail of a check of review of the text is refused whatever decides its class: filed by a round, by its acceptance or by a ticket, or tested by a fix", () => {
  const cls = "Private content";
  const fail = { verdict: "fail", class: cls, file: "r.md" };
  const decided = [
    { name: "filed by a round", more: { rounds: [{ findings: [{ cls, filed: true }] }] } },
    { name: "filed by the acceptance of a round", more: { rounds: [{ findings: [], acceptance: { findings: [{ cls, filed: true }] } }] } },
    { name: "filed by a ticket", more: { ticketed: (c) => c === cls } },
    { name: "tested by a fix whose test passed", more: { fixes: [{ tests: [{ cls, file: "t.test.mjs", test: "the class" }], filed: [] }], passed: new Set(["t.test.mjs · the class"]) } },
  ];
  for (const d of decided) {
    const other = verdict("check.agent-rules.code-reviewed-for-errors", fail, d.more);
    assert.equal(other, null, `${d.name}: the case does not decide the class of another check`);
    for (const id of TEXT_CHECKS) {
      const r = verdict(id, fail, d.more);
      assert.equal(r?.code, "VERDICT_FAILED", `${id}, ${d.name}: ${JSON.stringify(r)}`);
      assert.match(r.why, new RegExp(id.replaceAll(".", "\\.")));
    }
  }
});
