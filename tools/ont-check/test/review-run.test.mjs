// The proofs review and run (D-154 to D-157): how the tool reads them, how it reads the files of the
// earlier proof manual, the verdict records with their performer, the stamps, the approach's checks of
// run with their guides, and the order of an update. Most cases copy the example into a git repository
// of its own and run the check on it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseAnchors } from "../docs.mjs";
import { headingAnchor, parseChecks, parseGlossary, readApproach } from "../lib.mjs";
import { parseRuns, recordVerdicts, runStamp } from "../manual-runs.mjs";

const TOOLS = fileURLToPath(new URL("../", import.meta.url));
const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const EXAMPLE = join(REPO, "example");
const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
const OVERDUE = "check.loan.overdue-in-real-time";

const patch = (dir, file, from, to) => {
  const path = join(dir, file);
  const text = readFileSync(path, "utf8");
  assert.ok(text.includes(from), `fixture text not found in ${file}: ${from}`);
  writeFileSync(path, text.replace(from, to));
};
const git = (dir, ...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: ENV });
// A copy of the example, edited by before, committed, then edited by after; fn gets the directory.
const inExample = (fn, { before, after } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-kinds-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
    before?.(dir);
    git(dir, "init", "-q", "-b", "main");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "base");
    after?.(dir);
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const check = (dir, args = [], tool = TOOLS) => {
  const r = spawnSync("node", [join(tool, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};
// A catalogue row of the example's Loan section, put before the check of overdue.
const addCheck = (dir, id, concept, proof) =>
  patch(dir, "checks.md", `| \`${OVERDUE}\``, `| \`${id}\` | \`${concept}\` | ana's loan | she reads the screen | she understands it | ${proof} | |\n| \`${OVERDUE}\``);
// The IDs listed under one heading of a report or of --review.
const listedUnder = (out, heading) => {
  const start = out.indexOf(heading);
  if (start < 0) return null;
  const rest = out.slice(start).split("\n").slice(1);
  const end = rest.findIndex((l) => !l.startsWith("  "));
  return rest
    .slice(0, end < 0 ? undefined : end)
    .map((l) => l.match(/^ {2}(check\.[a-z0-9.-]+)/)?.[1])
    .filter(Boolean);
};
const reviewList = (out, kind, which) => listedUnder(out, `Checks of ${kind} of the ${which}`) ?? [];

test("[check.check.manual-read-as-before] a catalogue that keeps the proof manual passes, says what to write, and --review lists it with the checks of review", () => {
  inExample(
    (dir) => {
      const r = check(dir);
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /info · checks whose proof is the earlier manual, read as before \(write review when [^\n]*\) \(1\):\n {2}check\.loan\.overdue-in-real-time\n/);
      assert.doesNotMatch(r.out, /malformed checks/);
      const rv = check(dir, ["--review", "HEAD"]);
      assert.deepEqual(reviewList(rv.out, "review", "project"), [OVERDUE], rv.out);
      assert.deepEqual(reviewList(rv.out, "run", "project"), [], rv.out);
      assert.match(rv.out, /check\.loan\.overdue-in-real-time \[derived\.overdue\] stamp [0-9a-f]{8} \(proof manual, read as review\)/);
    },
    {
      before: (dir) => {
        const f = join(dir, "checks.md");
        writeFileSync(f, readFileSync(f, "utf8").replace(/(`check\.loan\.overdue-in-real-time`[^\n]*\| )run( +\|)/, "$1manual$2"));
      },
      after: (dir) => appendFileSync(join(dir, "app/library.mjs"), "// a change\n"),
    },
  );
});

test("[check.check.no-manual-left] no catalogue of the approach, the example or the templates holds the proof manual", () => {
  for (const f of ["checks.md", "example/checks.md", "templates/checks.md"]) {
    const manual = parseChecks(readFileSync(join(REPO, f), "utf8")).filter((c) => c.proof === "manual");
    assert.deepEqual(manual.map((c) => c.id), [], f);
  }
  // The approach's checks of run are the five the statement of the change names, and the example's two.
  const run = (f) => parseChecks(readFileSync(join(REPO, f), "utf8")).filter((c) => c.proof === "run").map((c) => c.id).sort();
  assert.deepEqual(run("checks.md"), [
    "check.check.blind-derivation",
    "check.doc-section.guide-runs-check",
    "check.mockup-element.label-is-true",
    "check.mockup-element.one-plain-mockup",
    "check.product-release.verified-by-reviewer",
  ]);
  assert.deepEqual(run("example/checks.md"), [OVERDUE, "check.screens.refusal-understandable"]);
  assert.deepEqual(run("templates/checks.md"), ["check.thing.close-is-clear"]);
});

// The texts of the approach a reader, an agent or a generator takes words from: its pages, the generated
// ones included, its catalogue and ontology, the configurations, whose strings the generators copy into
// pages (the intro of docs/reference.md is a string of ont.config.json), the example, the templates, the
// skills, the contracts, the hooks and workflows, and the tool's sources, tests and messages. Left out:
// the decision logs, the issues and the records under reviews/, which keep history, and the data of a
// past audit the tool's tests replay.
const TEXT_ROOTS = [
  "README.md", "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "ontology.md", "checks.md", "ont.config.json", "package.json",
  ".github", ".githooks", "docs", "example", "templates", "skills", "contracts", "tools/ont-check",
];
const TEXT_SKIP = new Set(["example/decisions.md", "templates/decisions.md", "tools/ont-check/test/audit-selection.json"]);
const approachTexts = () => {
  const out = [];
  const walk = (rel) => {
    const path = join(REPO, rel);
    if (TEXT_SKIP.has(rel) || rel.split("/").includes("node_modules")) return;
    if (!existsSync(path)) return;
    if (statSync(path).isDirectory()) {
      for (const e of readdirSync(path)) walk(`${rel}/${e}`);
    } else if (/\.(md|mjs|js|json|html|txt|ya?ml|sh)$/.test(rel) || rel.startsWith(".githooks/")) {
      out.push([rel, readFileSync(path, "utf8")]);
    }
  };
  for (const r of TEXT_ROOTS) walk(r);
  return out;
};

// The paragraphs of a Markdown text outside its revision history, the one place a page names what
// changed and when, each as [the line it starts on, its lines joined by a space], so that a phrase a
// line break splits is read whole. A paragraph ends at a blank line; a heading, a list item, a table
// row, a comment and each line of a fenced block stand alone.
const markdownParagraphs = (text) => {
  const out = [];
  let cur = null;
  let history = false;
  let fence = false;
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };
  text.split("\n").forEach((line, i) => {
    const alone = (t) => {
      flush();
      if (!history) out.push([i + 1, t]);
    };
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return alone(line.trim());
    }
    if (fence) return alone(line.trim());
    if (/^#{1,6} /.test(line)) {
      if (/^## /.test(line)) history = /^## Revision history/.test(line);
      return alone(line.trim());
    }
    if (history) return;
    if (!line.trim()) return flush();
    if (/^\s*\|/.test(line) || /^\s*<!--/.test(line)) return alone(line.trim());
    if (/^\s*(?:[-*+]|\d+[.)])\s/.test(line)) flush();
    if (cur) cur[1] += ` ${line.trim()}`;
    else cur = [i + 1, line.trim()];
  });
  flush();
  return out;
};
// The words of a source or a script: its comments, a run of comment lines joined, and its strings, the
// messages it prints among them, those a + joins across lines read as one; in a test file its comments
// and the titles of its tests, since its other strings are the data it feeds the tool. Each is
// [the line it starts on, its text].
const COMMENT = /^\s*(?:\/\/+|\/\*+|\*+\/?|#(?!!))\s?/;
const STRING = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
const TITLE = /\b(?:test|it|describe|suite|checkTest|plainTest|customTest|compareTest)\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
const codeParagraphs = (text, { test = false } = {}) => {
  const out = [];
  let comment = null;
  let joined = null;
  const flush = () => {
    if (comment) out.push(comment);
    comment = null;
  };
  text.split("\n").forEach((line, i) => {
    if (COMMENT.test(line)) {
      joined = null;
      const t = line.replace(COMMENT, "").replace(/\*\/\s*$/, "").trim();
      if (!t) return flush();
      if (comment) comment[1] += ` ${t}`;
      else comment = [i + 1, t];
      return;
    }
    flush();
    const strings = [...line.matchAll(test ? TITLE : STRING)].map((m) => m[2]);
    if (!strings.length) {
      joined = null;
      return;
    }
    // A string ended by + continues on the next line.
    if (joined && /^\s*["'`]/.test(line)) joined[1] += strings.shift();
    for (const s of strings) out.push((joined = [i + 1, s]));
    if (!/\+\s*$/.test(line)) joined = null;
  });
  flush();
  return out;
};
// The paragraphs of a text as [where, paragraph]: a JSON file gives every string value, read as Markdown
// and placed by its path, since a generator copies it into a page; a page gives its Markdown paragraphs;
// a source its comments and strings, a test file its comments and titles.
const paragraphsOf = (rel, text) => {
  if (rel.endsWith(".json")) {
    const out = [];
    const walk = (v, path) => {
      if (typeof v === "string") for (const [n, p] of markdownParagraphs(v)) out.push([`${rel}#${path}${n > 1 ? `:${n}` : ""}`, p]);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
    };
    walk(JSON.parse(text), "");
    return out;
  }
  const paragraphs = /\.(md|html|txt)$/.test(rel) ? markdownParagraphs(text) : codeParagraphs(text, { test: /\.test\.mjs$/.test(rel) });
  return paragraphs.map(([n, p]) => [`${rel}:${n}`, p]);
};
// The sentences of a paragraph: the cells of a table row, and the clauses a full stop, a semicolon, a
// question or an exclamation ends before the start of the next.
const sentencesOf = (p) => p.split(/\s*\|\s*|(?<=[.;!?])\s+(?=[A-Z`*(\[>"'])/).map((x) => x.trim()).filter(Boolean);

// Class A, the earlier proof manual given to a check or to a verdict record in any wording (D-242).
// Denied by default: every use of the word, in any form, case or quoting, as manually, in a value of
// JSON or a cell of a table, is an error, unless it is part of a name the rename kept (D-157), the IDs,
// keys and files below and a name of code that runs the word into another, or a sentence of the list
// MANUAL_PLACES with its reason.
const KEPT_NAMES =
  /\b(?:ent\.manual-run|(?:field|edge|check)\.manual-run(?:\.[a-z0-9-]+|\.\*)?|inv\.manual-checks-run|inv\.manual-runs-well-formed|inv\.no-manual-tested|rule\.manual-evidence-kept|check\.test\.tags-manual|check\.doc-set\.old-manual-guide|check\.check\.no-manual-left|check\.check\.manual-read-as-before|manual-runs\.(?:test\.)?mjs|manualRuns|manualChecks|manual-run)(?![\w.-]*\w)/g;
const CODE_NAME = /[\w$]*(?:[a-z0-9_$]Manual|manual[A-Z_$0-9]|MANUAL_|_MANUAL)[\w$]*/g;
const manualIn = (x) => /manual/i.test(x.replace(KEPT_NAMES, " ").replace(CODE_NAME, " "));
// A sentence that sets or keeps the value of the proof of a check and names no value of it takes the
// value by a reference, whatever word or place it refers by: it is selected by the field it sets and a
// verb of setting, never by the words of a reference, and is an error outside the list.
const PROOF_OF_CHECK = /(?<!\bgate )\bproofs?\b(?! of\b| by\b)|\b(?:values?|kinds?)\b(?:\s+\S+){0,8}?\s+(?:for|of|on)\s+(?:the\s+|a\s+|such\s+|each\s+|every\s+)?checks?\b/i;
const SETS = /\b(?:keep|keeps|kept|reuse|reuses|reused|write|writes|written|set|sets|use|uses|used|give|gives|mark|marks|leave|leaves|put|puts|copy|copies|take|takes)\b/i;
const VALUE_NAMED = /\b(?:review|run|auto|judged)\b/i;
const byReference = (x) => PROOF_OF_CHECK.test(x) && SETS.test(x) && !VALUE_NAMED.test(x) && !/manual/i.test(x);
// A kind given in other words, a synonym such as by hand or by a person (D-242): no list of synonyms or of
// verbs selects it. Every sentence of a paragraph that names a check or a verdict, and that speaks of a
// proof, a kind or who or what carries a check out, is selected whatever it says, and passes only as a
// place of a list: what is allowed is closed, what is refused is not listed.
const CHECK_NAMED = /\b(?:checks?|verdicts?)\b/i;
const KIND_TOPIC =
  /\b(?:proofs?|proven|proves?|proved|kinds?|types?|sorts?|columns?|by hand|hand-?\w+|humans?|persons?|people|eyes?|eyeball\w*|verified|performers?|done by|checked by)\b/i;
// An ID names a concept, not a kind: field.manual-run.performer speaks of no performer of a check.
const CONCEPT_ID = /\b(?:ent|field|edge|check|inv|rule|action|derived|concept|hook|view|screen)\.[\w*-]+(?:\.[\w*-]+)*/g;
const kindSentence = (paragraphNamesCheck, x) => paragraphNamesCheck && KIND_TOPIC.test(x.replace(CONCEPT_ID, " ")) && !manualIn(x) && !byReference(x);

// Class B, a check of run said to be carried out somewhere other than on the working product, in the
// mockup or blind. A sentence that names a check of run, by any of its names, and a place or a way it is
// carried out names the three, never forbidding one, or is a sentence of RUN_PLACES with its reason.
// The selection names no place and no verb (D-242): every sentence of a paragraph that names a check of
// run is selected, and passes only in the one form that names the three as a choice, or as a place of a
// list. Outside the lists the form is closed: the three, each named once, joined by nothing but on, in,
// the, a, or, and and commas; before them no word that denies; after them nothing, or that a person may
// carry it out where the project chooses so. A sentence that excludes one of the three in any words, or
// names a place of its own, is not of that form.
const RUN_NAMED = [/\bchecks? of (?:review (?:and|or) (?:of )?)?run\b/i, /`run`/, /\*\*run\*\*/, /\b[\w-]+'s run\b/i, /\brun guides?:/i, /\bproof\b[^.]*\brun\b/i, /\bof run\b/i, /\breview and run\b/i, /\brun[- ]checks?\b/i];
const namesRun = (x) => RUN_NAMED.some((re) => re.test(x));
const WAY = /\bworking product\b|\bproduct\b|\bmockup\b|\bblind\b/gi;
const DENIES = /\b(?:not|never|no|nor|neither|none|without|except|unless|instead|only|but|avoid\w*)\b|n't\b/i;
const THREE_TAIL = /^(?:,?\s*or by a person where the project chooses(?: so)?)?\s*[.;:]?$/i;
const threeWays = (x) => {
  const ways = [...x.matchAll(WAY)];
  const count = (re) => ways.filter((m) => re.test(m[0])).length;
  if (ways.length !== 3 || count(/^working product$/i) !== 1 || count(/^mockup$/i) !== 1 || count(/^blind$/i) !== 1) return false;
  const from = ways[0].index;
  const to = ways[2].index + ways[2][0].length;
  const glue = x.slice(from, to).replace(WAY, " ").replace(/\b(?:on|in|the|a|or|and)\b|,/gi, " ").trim();
  return !glue && !DENIES.test(x.slice(0, from)) && THREE_TAIL.test(x.slice(to).trim());
};
const runSentence = (x) => namesRun(x) && threeWays(x);

// The closed lists: each place a sentence, by the files it stands in and its text, with its reason. A
// sentence changed or removed leaves its place, and a place no file holds is an error, so that the diff of
// this file shows the reviewer each new place.
const EARLIER = "names the earlier proof as such, read as before until a decision retires it (rule.tool-before-files, D-154)";
const OLD_TEST = "a test of the reading of the earlier proof, its title or its comment, which names it on purpose";
const OLD_ROW = "the case of a check of the reading of the earlier proof, which writes it on purpose";
const OLD_CODE = "the tool reads or names the earlier value, as a value, not as a kind to write";
const OWN = "this test's own description of the class it refuses";
const IDS_KEEP = "says why the IDs keep the word of their first meaning (inv.ids-permanent)";
const OTHER_PROOF = "speaks of another proof than the field of a check's proof, or names the value elsewhere in its paragraph";
const OWN_CHECK = "names a check of its own and where its guide carries it out, as a section of a guide for its own checks does";
const NO_WAY = "names a check of run without saying where or how it is carried out";
const MANUAL_PLACES = [
  ["ontology.md", "A check has concepts, GIVEN, WHEN, THEN and a proof: `auto`, `judged`, `review` or `run`; the earlier proof `manual`, of a catalogue not yet moved, is read as before and named with what replaces it.", EARLIER],
  ["ontology.md", "When the configuration sets `verdicts.require`, every check of review or run of implemented concepts, and one whose proof is the earlier `manual`, has a current record, pass or fail.", EARLIER],
  ["ontology.md", "- The IDs keep the word manual of their first meaning, since what they name, a record of a verdict, did not change (`inv.ids-permanent`); the section's key stays `manual-run`, so that `check.manual-run.*` stays in its section (D-157).", IDS_KEEP],
  ["ontology.md", "- The stamp of a check writes the proof `review` as the earlier `manual`, so that the rename alone makes no verdict stale; a check of run has its own stamp, and a change between review and run changes it.", EARLIER],
  ["ontology.md", "No test implements a check of review or run, the project's or the approach's, or one whose proof is the earlier `manual`, and no suite names one; the approach's comparison with the oracle, whose test registers it by its tag, is the one exception (D-103).", EARLIER],
  ["ontology.md", "The checks of review and of run a change touches, in two lists: the project's checks whose concepts its definition rows, its checks, its code, its doc sections, its tickets or its files under a directory of `reviewPaths` touch, a check of run also when a changed section of its run guide names it, and the approach's checks for the kinds of artifact it changes, with the approach's checks of run whose guide's hash changed when the copy of `approach.json` changes; the approach's checks of a judge and of the screens only when the change touches a judge, a file of code that names it, its verdicts, a judged check, a view or a screen, or when a changed file is nothing the configuration describes; a check whose proof is the earlier `manual` is listed with the checks of review; files under the directories of `verdicts` and `reviewRounds` are the review's own records and touch nothing; while a brief kept in the working copy carries `Cause:`, of a round briefed after stagnation, the check of the analysis of the cause, `check.review-round.redesign-after-stagnation`, is listed whatever the change touches, the project's where its catalogue has it and else the approach's, so that the verdict the review skill asks for is listed and recorded, the verdicts of that round recorded before its record removes the brief; for a changed ontology of a project with a mockup, the check of the one mockup that shows the target, `check.mockup-element.one-plain-mockup`, is listed too; for a changed file under a directory of `reviewPaths`, the check of a value against its source, `check.agent-rules.value-checked-against-source`;", EARLIER],
  ["ontology.md", "Every concept named under `reviewPaths` has a check of review or run, or one whose proof is the earlier `manual`, in the project's catalogue, which a change of the directory's files hands to the reviewer.", EARLIER],
  ["ontology.md", "The proofs whose checks the set must name in its anchors, `run` for a run guide; the earlier `manual` asks for the checks of run and those whose proof is still `manual`.", EARLIER],
  ["ontology.md", "A check may instead have a line that says why it has none only when it sits in a section of views, is of review or run, or of the earlier proof `manual`, or covers the error outcome.", EARLIER],
  [["checks.md","docs/reference.md"], "a catalogue whose checks keep the earlier proof `manual`", EARLIER],
  [["checks.md","docs/reference.md"], "the catalogues of the approach, the example and the templates, and the texts of the approach outside its decision logs, its records and its revision history: its pages, the generated ones included, its configuration, the example, the templates, the skills, the contracts and the tool's sources, tests and messages; and an agent's edit of one of them that gives a check or a verdict record the earlier proof `manual` in any wording: the word in any form, quoted, in capitals, as `manually`, wrapped by a line break, a value of JSON or a cell of a table, a reference to the earlier value by a word or by the step, section or example that shows it, or a synonym that gives a check the earlier kind, such as by hand or checked by a person", EARLIER],
  [["checks.md","docs/reference.md"], "no catalogue holds the proof `manual`; each use of manual in the texts, read by paragraphs, the strings of the configuration included, is part of an ID, a key, a file name or a name of code left by the earlier rename, or a place of the test's closed list with its reason, and every other one, the agent's edits included, is refused with its file and line; every sentence of a paragraph that names a check or a verdict and speaks of a proof, a kind or who carries a check out is a place of the closed list, by its text or its hash, and every other one is refused, whatever words it gives the kind in; and every sentence of a paragraph about a check of run names the working product, the mockup and blind as a choice, in the one form the test allows, or is a place of the closed list", EARLIER],
  [["checks.md","docs/reference.md"], "`require` is set, and a check of review, a check of run and a check whose proof is the earlier `manual`, all of implemented concepts, have no record", EARLIER],
  [["checks.md","docs/reference.md"], "a check whose proof is `manual`, then the same check as `review`, then as `run`; and a check of review and a check of run of the approach in a project", OLD_ROW],
  [["checks.md","docs/reference.md"], "`review` has the stamp of `manual`, `run` another, and moving between them changes it; the approach's check of review has the stamp of its case and concepts, and its check of run a stamp that changes with its proof and with the hash of its guide's section", OLD_ROW],
  [["checks.md","docs/reference.md"], "tests name a check of review, a check of run, a check whose proof is the earlier `manual` and a check of run of the approach, and a suite names a check of run", EARLIER],
  [["checks.md","docs/reference.md"], "`reviewPaths` names three concepts, one with only a check of review, one with only a check of run, one with only a check whose proof is the earlier `manual`", EARLIER],
  [["checks.md","docs/reference.md"], "a doc set lists `checks: [\"manual\"]`, and a check of run and a check whose proof is still `manual`, both of built concepts, are named in none of its anchors", EARLIER],
  [["checks.md","docs/reference.md"], "outside any section of views, a check of review, a check of run and a check whose proof is the earlier `manual` on a `Not traced:` line, beside an automatic check on one", EARLIER],
  ["docs/lifecycle.md", "When the approach changes a format, as when the proof `manual` became `review` and `run` and the key `manualRuns` became `verdicts` (D-154, D-165), the new version of the tool reads the earlier format as before, names what to move, and keeps reading it until a decision retires that reading; an older tool does not read the new format.", EARLIER],
  ["docs/lifecycle.md", "It passes on the earlier files and lists what to move: checks whose proof is `manual`, a doc set that lists `[\"manual\"]`, the key `manualRuns`.", EARLIER],
  ["docs/lifecycle.md", "A run guide that lists `[\"manual\"]` still asks for a section of every earlier manual check, so the first update loses none.", EARLIER],
  ["docs/lifecycle.md", "Move the files: each check `manual` becomes `review`, when a reviewer gives the verdict reading the change, or `run`, when an agent carries it out on the working product, in the mockup or blind, with its section in a run guide; the guide's set lists `[\"run\"]`; the key becomes `verdicts`.", EARLIER],
  ["docs/limitations.md", "Records of runs written before the split of the earlier proof `manual` into `review` and `run` name no performer, and the tool reads every such record as a reviewer's verdict, which a later review may carry (class \"run handoff during the migration\").", EARLIER],
  ["docs/parts/checks-and-tests.md", "The earlier proof `manual`, which said \"done by a person\" while most such checks are a reviewer's reading, is read as before until a later decision retires it: the tool lists each such check and says to write `review` or `run` (D-154).", EARLIER],
  ["docs/parts/checks-and-tests.md", "The configuration lists them on the suite, `\"checks\": [\"check.loan.renew-while-held\"]`, and the check fails on a named check of implemented concepts that none of the suite's tests implements, on one the catalogue does not have, and on a check of review or of run, or one whose proof is still the earlier `manual`, which has no test.", EARLIER],
  ["docs/parts/checks-and-tests.md", "A set that still lists the earlier `[\"manual\"]` asks for the checks of run and for those whose proof is still `manual`, and the tool says to write `[\"run\"]`.", EARLIER],
  ["docs/parts/checks-and-tests.md", "The IDs of the record keep the word manual of their first name, `ent.manual-run` and its fields, since what they name did not change.", IDS_KEEP],
  ["docs/parts/checks-and-tests.md", "In the stamp `review` is written as the earlier `manual`, so the rename alone stales no verdict, while `run` is written as itself: a check that became a run needs a new verdict, its way of being checked having changed.", EARLIER],
  ["docs/parts/checks-and-tests.md", "The tool lists the checks of review and run of implemented concepts that have no current record, and those still `manual`, as information, or as an error when the configuration sets `\"require\": true`.", EARLIER],
  ["docs/reference.md", "A check has concepts, GIVEN, WHEN, THEN and a proof: auto, judged, review or run; the earlier proof manual, of a catalogue not yet moved, is read as before and named with what replaces it.", EARLIER],
  ["docs/reference.md", "When the configuration sets verdicts.require, every check of review or run of implemented concepts, and one whose proof is the earlier manual, has a current record, pass or fail.", EARLIER],
  ["docs/reference.md", "No test implements a check of review or run, the project's or the approach's, or one whose proof is the earlier manual, and no suite names one; the approach's comparison with the oracle, whose test registers it by its tag, is the one exception (D-103).", EARLIER],
  ["docs/reference.md", "The checks of review and of run a change touches, in two lists: the project's checks whose concepts its definition rows, its checks, its code, its doc sections, its tickets or its files under a directory of reviewPaths touch, a check of run also when a changed section of its run guide names it, and the approach's checks for the kinds of artifact it changes, with the approach's checks of run whose guide's hash changed when the copy of approach.json changes; the approach's checks of a judge and of the screens only when the change touches a judge, a file of code that names it, its verdicts, a judged check, a view or a screen, or when a changed file is nothing the configuration describes; a check whose proof is the earlier manual is listed with the checks of review; files under the directories of verdicts and reviewRounds are the review's own records and touch nothing; while a brief kept in the working copy carries Cause:, of a round briefed after stagnation, the check of the analysis of the cause, check.review-round.redesign-after-stagnation, is listed whatever the change touches, the project's where its catalogue has it and else the approach's, so that the verdict the review skill asks for is listed and recorded, the verdicts of that round recorded before its record removes the brief; for a changed ontology of a project with a mockup, the check of the one mockup that shows the target, check.mockup-element.one-plain-mockup, is listed too; for a changed file under a directory of reviewPaths, the check of a value against its source, check.agent-rules.value-checked-against-source; --review <base> lists them, each check of run of the approach with the path and the anchor of its guide's section and a link to it at the commit the copy came from.", EARLIER],
  ["docs/reference.md", "Every concept named under reviewPaths has a check of review or run, or one whose proof is the earlier manual, in the project's catalogue, which a change of the directory's files hands to the reviewer.", EARLIER],
  [["docs/reference.md","contracts/approach.schema.json"], "The proofs whose checks the set must name in its anchors, run for a run guide; the earlier manual asks for the checks of run and those whose proof is still manual.", EARLIER],
  ["docs/reference.md", "A check may instead have a line that says why it has none only when it sits in a section of views, is of review or run, or of the earlier proof manual, or covers the error outcome.", EARLIER],
  ["skills/change-review/SKILL.md", "- **the project's checks of review** whose concepts the change touches, through a changed definition row, a changed check, a changed file that names the concept in `ont:` or is in its implementation row, a changed doc section anchored to it, or a changed ticket that lists it; a check whose proof is still the earlier `manual` is among them;", EARLIER],
  ["tools/ont-check/README.md", "directories of data, such as cases with their sources, and the concepts a change of their files touches for `--review`: `[{\"dir\": \"cases\", \"concepts\": [\"edge.case.sources\"]}]`; each concept must have a check of review or run, or one still `manual` (D-80, D-165)", EARLIER],
  ["tools/ont-check/README.md", "a list of documentation sets, each `{ \"name\", \"dir\", \"match\", \"files\", \"cover\", \"checks\", \"scope\" }`: a directory and a regex for its pages, or `files`, the pages named one by one, where a README is read too (D-96); the classes the set must explain, the proofs whose checks it must name (`[\"run\"]` for a run guide; the earlier `[\"manual\"]` asks for the checks of run and those still `manual`, D-156), `implemented` (default) or `all` of their concepts and checks", EARLIER],
  ["tools/ont-check/docs.mjs", "The proof review is written as the earlier manual, so that the rename alone stales nothing; run is written as itself, so a move between review and run changes the stamp (D-157). ont: field.manual-run.stamp", EARLIER],
  [["tools/ont-check/docs.mjs","tools/ont-check/lib.mjs","tools/ont-check/oracle.mjs"], "manual", OLD_CODE],
  ["tools/ont-check/lib.mjs", "The earlier proof manual is read as before, with the checks of review, until a decision retires it. ont: field.check.proof, rule.tool-before-files", EARLIER],
  ["tools/ont-check/lib.mjs", "The checks of review and of run of the approach, with their proof (D-155); an approach.json written before them, whose manualChecks have no proof, reads them as manual. ont: concept.approach-ids", OLD_CODE],
  ["tools/ont-check/lib.mjs", "Proofs whose checks the set must name, [\"run\"] for a run guide (D-156); the earlier [\"manual\"] asks for the checks of run and for those still manual, and the check says to write run.", EARLIER],
  ["tools/ont-check/ont-check.mjs", "The earlier proof manual is read as before, until a decision retires it (D-154). ont: rule.tool-before-files", EARLIER],
  ["tools/ont-check/ont-check.mjs", "checks whose proof is the earlier manual, read as before (write review when a reviewer gives the verdict reading the change, run when an agent carries it out on the working product, in the mockup or blind)", EARLIER],
  ["tools/ont-check/ont-check.mjs", "The earlier [\"manual\"] asks for the checks of run and those still manual.", EARLIER],
  ["tools/ont-check/ont-check.mjs", "${label} list the checks of the earlier proof manual, read as run and manual (write [\"run\"])", EARLIER],
  ["tools/ont-check/ont-check.mjs", "\"earlier manual\" : p)).join(\" and \")} checks the ${label} do not explain how to run", EARLIER],
  ["tools/ont-check/ont-check.mjs", "Review paths (D-80): every concept they name is defined and has a check of review or run of the project, or one still manual, so a change of their files always hands the reviewer a check to give a verdict, before the catalogue is moved and after (D-155). ont: inv.review-paths-known, inv.review-path-checked", EARLIER],
  ["tools/ont-check/ont-check.mjs", "Verdict records (D-157): a check of review or run of implemented concepts, or one still manual, has a current record, a pass or a fail whose stamp is the check's stamp now.", EARLIER],
  ["tools/ont-check/oracle.mjs", "ont: inv.trace-per-check A check may go without a trace only when the oracle cannot run it: it sits in a section of views (a section of the ontology whose rows are all views), its proof is review or run (or the earlier manual), or it covers the error outcome (an error of the implementation, such as an unreadable file).", EARLIER],
  ["tools/ont-check/review.mjs", "A check still manual is listed with the checks of review.", EARLIER],
  ["tools/ont-check/review.mjs", "A run guide is a set whose proofs include run, the earlier manual included (D-156).", EARLIER],
  ["tools/ont-check/review.mjs", "Two lists (D-155): the checks of review, a check still manual among them, and the checks of run, each with the place of its guide's section that guide(c, ofApproach) gives.", EARLIER],
  ["tools/ont-check/review.mjs", "${c.id} [${c.concepts.join(\", \")}] stamp ${stamp(c)}${c.proof === \"manual\" ?", OLD_CODE],
  ["tools/ont-check/review.mjs", "\" (proof manual, read as review)\" : \"\"}\\n    GIVEN ${c.given} · WHEN ${c.when} · THEN ${c.then}", OLD_CODE],
  ["tools/ont-check/test/review-run.test.mjs", "The proofs review and run (D-154 to D-157): how the tool reads them, how it reads the files of the earlier proof manual, the verdict records with their performer, the stamps, the approach's checks of run with their guides, and the order of an update.", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "[check.check.manual-read-as-before] a catalogue that keeps the proof manual passes, says what to write, and --review lists it with the checks of review", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "[check.check.no-manual-left] no catalogue of the approach, the example or the templates holds the proof manual", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "Class A, the earlier proof manual given to a check or to a verdict record in any wording (D-242).", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "Denied by default: every use of the word, in any form, case or quoting, as manually, in a value of JSON or a cell of a table, is an error, unless it is part of a name the rename kept (D-157), the IDs, keys and files below and a name of code that runs the word into another, or a sentence of the list MANUAL_PLACES with its reason.", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "[check.check.no-manual-left] no text of the approach names manual as a kind of check or of a verdict record outside its history, in any wording, read by paragraphs", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "Class A in any wording: the word in any form, and the value taken by a reference with no word manual, by a word of the earlier value or by the step that shows it (D-242).", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "[check.check.no-manual-left] each variant of the earlier proof manual given to a check or a record, by the word or by a reference, in a page, a string, a comment, a message and wrapped, is refused with its place", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "[check.test.tags-manual] tests that name a check of review, of run, of the earlier manual or of run of the approach, and a suite that names a check of run, fail", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "[check.trace.untraced-kinds] checks of review, run and the earlier manual may go untraced; an automatic one may not", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "[check.manual-run.due-kinds] with require, a check of review, one of run and one still manual without a record all fail", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "[check.manual-run.stamp-kinds] review keeps the stamp of manual, run has its own; an approach's check of run stamps its proof and its guide", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "[check.agent-rules.review-path-kinds] reviewPaths pass with a check of review, of run or still manual, and --review lists each", OLD_TEST],
  ["tools/ont-check/test/review-run.test.mjs", "[check.doc-set.old-manual-guide] a doc set that lists checks manual asks for the checks of run and those still manual, and says to write run", OLD_TEST],
];
const REFERENCE_PLACES = [
  [["checks.md","docs/reference.md"], "it refuses the first three and the last, and writes the fourth with its seal and its fields from the pull request and its runs, reading the codes of a log only on its lines of diagnostics, and the proofs of main and the task's record of done from main's own tree: a proof merged on main counts in a checkout that lacks it, and one only on a branch does not", OTHER_PROOF],
  ["docs/lifecycle.md", "That is integrity, not proof: a record can be written by hand.", OTHER_PROOF],
  ["docs/limitations.md", "A fixture string that looks like a tag or a name counts as one: an invalid one fails the check, a valid one claims a proof or a name the code does not give.", OTHER_PROOF],
  ["docs/limitations.md", "The industry uses more kinds of checks than these, and the approach has no concept, no gate and no record for the following ones yet.", OTHER_PROOF],
  ["docs/parts/checks-and-tests.md", "A class that a covered suite of the base's configuration covers, an obligation of the base, and no covered suite covers now, is `SUITE_MISSING`, so that taking the end-to-end suite out of the configuration does not take its classes out of the proof.", OTHER_PROOF],
  ["tools/ont-check/README.md", "directory of a task's records, one file each, each written by a writer of the tool with its seal (D-167): done (`Record: done`, `done.mjs`), the owner's approval of a version and his answer to a gate (`Record: approval`, `Kind: approval` or `gate`, `approve.mjs` from the registry, D-170), a snapshot of spend (`Record: spend-snapshot`, `round.mjs record`, D-169), the tests of the fixes of a round (`Record: fixes`, `round.mjs fixes`, D-183), a gate change (`Record: gate-change`, `gate-record.mjs change`, named `<time>-<task>-gate-change-<item>.md`) and a gate proof (`Record: gate-proof`, `gate-record.mjs proof`); the records of the executor's spend written before the logs (`Record: spend`) and the records without a seal written before seals start read as before; where `records.latinOnly` is set, a record of a gate change or of a gate proof is held to English and to paths of the repository, while a record of spend, of done or of approval is read as before (D-162); the check refuses a verdict of acceptance with no record of done behind it and a contribution recorded twice over intervals that overlap (D-107, D-108)", OTHER_PROOF],
  ["tools/ont-check/gate-record.mjs", "After any commit outside reviews/, --refresh writes the records again on the new HEAD with the same items, one record for each, and leaves the old ones, which a record never overwrites; the guard reads the latest of each item. proof writes a record of a gate proof of a pull request, its fields from the pull request and its runs by gh api (the command ONT_GH_CMD names, gh by default): a refusal counts only when the check given is red on the head, its output holds a code of this gate's (mergeGate.codes) and no code of another gate, every other required check is green on that head or red with at least one code, each a code of a gate whose refusal a gate proof on main proves (the owner's answer 1091 a, D-202), and GitHub's answer, --response, refuses the merge; a code counts only on a line of diagnostics of a log, never in a test's name (D-202); a pass, when the pull request was merged and the check was green.", OTHER_PROOF],
  ["tools/ont-check/gate-record.mjs", "The base is the one the checks ran on, never the base read back after the merge (field.gate-proof.base, D-180): of a pass, the first parent of the merge commit, refused when the merge's second parent is not the head or that parent is not an ancestor of the head; of a refusal, the commit --base gives, read before main moves on, or else the base of the open pull request.", OTHER_PROOF],
  ["tools/ont-check/test/merge-gate.test.mjs", "[check.gate-proof.read] a refusal for being behind keeps the base read before main moved on and the tip of main after, as two commits, and one without the earlier base is refused", OTHER_PROOF],
  ["tools/ont-check/test/review-run.test.mjs", "A sentence that sets or keeps the value of the proof of a check and names no value of it takes the value by a reference, whatever word or place it refers by: it is selected by the field it sets and a verb of setting, never by the words of a reference, and is an error outside the list.", OWN],
  ["tools/ont-check/test/task-state.test.mjs", "[check.merge-gate.task-state-usual-path] the first pull request of records alone after the merge, a gate proof written by gate-record.mjs proof, with the permission to publish on the base, passes the guard and the full check", OTHER_PROOF],
  ["tools/ont-check/test/tool-records.test.mjs", "[check.gate-proof.writer] a refusal whose check passed, holds another gate's code or has another required check red, and a task not merged, are refused; a refusal of this gate's code alone is written", OTHER_PROOF],
  ["tools/ont-check/test/tool-records.test.mjs", "[check.gate-proof.writer] a refusal with another required check red only with the codes of a gate proved on main is written; red with no code or with a code of a gate not proved is refused", OTHER_PROOF],
];
const RUN_PLACES = [
  ["AGENTS.md", "- **Review before merge.** Before a change is merged, an agent of another provider that did not write it gives a verdict to the checks of review and of run `node tools/ont-check/ont-check.mjs --config ont.config.json --review main` lists, with `skills/change-review/SKILL.md`: a check of review by reading the change, a check of run by carrying it out with its section of `docs/run-guide.md` (`rule.reviewed-before-merge`, D-165).", NO_WAY],
  ["ontology.md", "`review` and `run` have no test, and a record of a verdict says who carried each out.", NO_WAY],
  [["ontology.md","docs/reference.md"], "A check of review or run that could not be carried out is reported as not run, never verified through another path.", NO_WAY],
  ["ontology.md", "The checks of review and of run a change touches, in two lists: the project's checks whose concepts its definition rows, its checks, its code, its doc sections, its tickets or its files under a directory of `reviewPaths` touch, a check of run also when a changed section of its run guide names it, and the approach's checks for the kinds of artifact it changes, with the approach's checks of run whose guide's hash changed when the copy of `approach.json` changes; the approach's checks of a judge and of the screens only when the change touches a judge, a file of code that names it, its verdicts, a judged check, a view or a screen, or when a changed file is nothing the configuration describes; a check whose proof is the earlier `manual` is listed with the checks of review; files under the directories of `verdicts` and `reviewRounds` are the review's own records and touch nothing; while a brief kept in the working copy carries `Cause:`, of a round briefed after stagnation, the check of the analysis of the cause, `check.review-round.redesign-after-stagnation`, is listed whatever the change touches, the project's where its catalogue has it and else the approach's, so that the verdict the review skill asks for is listed and recorded, the verdicts of that round recorded before its record removes the brief; for a changed ontology of a project with a mockup, the check of the one mockup that shows the target, `check.mockup-element.one-plain-mockup`, is listed too; for a changed file under a directory of `reviewPaths`, the check of a value against its source, `check.agent-rules.value-checked-against-source`;", OWN_CHECK],
  [["ontology.md","docs/reference.md"], "Before a change is merged, an agent of another provider that did not write it gives each of its checks to review and of run a verdict: pass, fail, not run with the reason, or not applicable with the reason; a check of run it carries out by its guide, or has carried out, or gives not run with the reason.", NO_WAY],
  [["checks.md","docs/reference.md","tools/ont-check/approach.json"], "an agent uses it in the mockup, by the approach's run guide", OWN_CHECK],
  [["checks.md","docs/reference.md","tools/ont-check/approach.json"], "a check of review or run that could not be carried out", NO_WAY],
  [["checks.md","docs/reference.md"], "a run of a check of run started on a committed state and recorded with nothing changed; then the mockup changed; a run recorded with an edit not committed since its start; one recorded after a commit of a fix since its start; and a run of the example recorded and committed in its own directory of verdicts", NO_WAY],
  [["checks.md","docs/reference.md"], "it lists the approach's checks of review of the Check section, `check.check.product-terms` among them, and its check of run `check.check.blind-derivation` apart", NO_WAY],
  [["checks.md","docs/reference.md"], "the first lists `check.loan.overdue-in-real-time` among the project's checks of run, the second does not; the third lists the approach's checks of run `check.mockup-element.label-is-true` and `check.mockup-element.one-plain-mockup` apart from its checks of review, each with the path and anchor of its guide's section", OWN_CHECK],
  ["docs/parts/agent-rules.md", "Until a later step of the approach, a check of run gets its verdict in the critic's table like any other: the critic carries it out by its guide, or gives not run with the reason.", NO_WAY],
  ["docs/parts/agent-workflow.md", "The reviewer reads the new tests next to their checks, gives the slice's checks of review a verdict, and carries out its checks of run by their guide or reports them as not run.", NO_WAY],
  ["docs/parts/checks-and-tests.md", "`review` and `run` have no test, and the record of each verdict says who carried the check out.", NO_WAY],
  ["docs/parts/checks-and-tests.md", "The earlier proof `manual`, which said \"done by a person\" while most such checks are a reviewer's reading, is read as before until a later decision retires it: the tool lists each such check and says to write `review` or `run` (D-154).", NO_WAY],
  ["docs/parts/checks-and-tests.md", "A check of review or run that could not be carried out is reported as not run, and the evidence of those that were is kept outside the repository, named by check and date.", NO_WAY],
  ["docs/parts/checks-and-tests.md", "## Carrying out checks of run", NO_WAY],
  ["docs/parts/checks-and-tests.md", "A doc set that lists `\"checks\": [\"run\"]` must name every check of run of implemented concepts, so a check of run without a way to carry it out fails the check at the moment an automatic check without a test would.", NO_WAY],
  ["docs/parts/checks-and-tests.md", "A pass or a fail of a check of run says how the check was carried out and where its evidence is.", NO_WAY],
  ["docs/parts/checks-and-tests.md", "A check of run the reviewer did not carry out again is carried, where a valid carry of an earlier record exists, given `not-applicable` with its reason where its section of the run guide says the check does not apply, or `not-run` with its reason; never a fresh pass whose evidence is a reading of the code or the diff, or the words that the part was not touched.", NO_WAY],
  ["docs/parts/documentation.md", "A set may also list the proofs whose checks it must name, `\"checks\": [\"run\"]`: that makes it a run guide for the agents, or the people a project chooses, who carry out its checks of run ([part 6](checks-and-tests.md#carrying-out-checks-of-run)).", NO_WAY],
  ["docs/parts/mockup-as-ui-spec.md", "Whether an element labelled `action.renew` renews anything is a check of run, `check.mockup-element.label-is-true`: an agent uses the element in the mockup by its section of the [run guide](../run-guide.md#an-element-does-what-its-label-says) and compares what it did with the action's definition.", OWN_CHECK],
  ["docs/parts/mockup-as-ui-spec.md", "Behavior over time a mockup cannot show at all: it needs tests against code or traces on the oracle, and the real calendar passing by itself a check of run on the live product; see [limitations](../limitations.md#the-mockup-cannot-show-time).", NO_WAY],
  ["docs/parts/oracle.md", "A check that the oracle cannot run is listed on a `- Not traced:` line with the reason; the check allows that only for a check of a section of views (the screens), a check of review or run, which has no test, or one that covers the error outcome, so that a trace cannot be dropped by writing a reason.", NO_WAY],
  ["docs/reference.md", "The checks of review and of run a change touches, in two lists: the project's checks whose concepts its definition rows, its checks, its code, its doc sections, its tickets or its files under a directory of reviewPaths touch, a check of run also when a changed section of its run guide names it, and the approach's checks for the kinds of artifact it changes, with the approach's checks of run whose guide's hash changed when the copy of approach.json changes; the approach's checks of a judge and of the screens only when the change touches a judge, a file of code that names it, its verdicts, a judged check, a view or a screen, or when a changed file is nothing the configuration describes; a check whose proof is the earlier manual is listed with the checks of review; files under the directories of verdicts and reviewRounds are the review's own records and touch nothing; while a brief kept in the working copy carries Cause:, of a round briefed after stagnation, the check of the analysis of the cause, check.review-round.redesign-after-stagnation, is listed whatever the change touches, the project's where its catalogue has it and else the approach's, so that the verdict the review skill asks for is listed and recorded, the verdicts of that round recorded before its record removes the brief; for a changed ontology of a project with a mockup, the check of the one mockup that shows the target, check.mockup-element.one-plain-mockup, is listed too; for a changed file under a directory of reviewPaths, the check of a value against its source, check.agent-rules.value-checked-against-source; --review <base> lists them, each check of run of the approach with the path and the anchor of its guide's section and a link to it at the commit the copy came from.", OWN_CHECK],
  ["docs/run-guide.md", "The reviewer of a change gives each check of run it lists a verdict in its table, as for a check of review: it carries the check out by its section, or has it carried out, or gives `not-run` with the reason.", NO_WAY],
  ["example/README.md", "run guides: how an agent carries out the checks of run of what is built", NO_WAY],
  ["example/verify/overdue.md", "> Example run guide (part 6 of the approach): how an agent carries out its own check of run of the catalogue with the command line front end.", OWN_CHECK],
  ["example/verify/refusal.md", "> Example run guide (part 6 of the approach): how an agent carries out its own check of run of the catalogue on the desk's screen of the mockup.", OWN_CHECK],
  ["templates/README.md", "a run guide: how an agent carries out a check of run, with the step of the fresh reader (parts 6 and 9)", NO_WAY],
  ["skills/change-review/SKILL.md", "The tool lists the project's checks whose concepts the diff touches and the approach's checks for the kinds of artifact it changes, the checks of review to judge by reading the change and the checks of run to carry out by their guide; the reviewer gives each a verdict with evidence.", NO_WAY],
  ["skills/change-review/SKILL.md", "- **the approach's checks of run** for those kinds, such as the checks of the mockup for a changed mockup, and, when the change updates the copy of the tool, those whose guide changed.", OWN_CHECK],
  ["skills/change-review/SKILL.md", "A check of run you cannot carry out, for want of the product, the time it needs or a person, is `not run` with the reason; a failed one holds the merge (D-165, D-156).", NO_WAY],
  ["skills/change-review/SKILL.md", "A check of run you did not carry out again is never a fresh pass because you read the code or because the change did not touch its part: carry the earlier record that shows its run where a carry holds, give `not applicable` only where its guide's section says the check does not apply, and otherwise `not run` with the reason.", NO_WAY],
  ["skills/change-review/SKILL.md", "On a pass or a fail the tool writes `Performer: agent`, who carried the check out; when the project gave a check of run to a person and you pass on the result, add a fourth cell, `", NO_WAY],
  ["tools/ont-check/ont-check.mjs", "--run-start <check> and --run-record <check>: a run of a check of run outside a review, in two steps (D-171). --run-start keeps HEAD in the Git directory and refuses a working copy that differs from it outside the directories of records; --run-record refuses when anything outside them changed since that HEAD, in a commit or in the working copy, and writes the verdict record of the run, Origin: run, on that commit, with its seal, the check's stamp now, who carried it out and who gave the verdict. ont: action.start-run, action.record-run, field.manual-run.origin, derived.current-run", NO_WAY],
  ["tools/ont-check/ont-check.mjs", "${id} is not a check of run (its proof is ${c.proof}): a check of review is given its verdict by a reviewer", NO_WAY],
  ["tools/ont-check/review.mjs", "Checks of run of the project that the change touches, to carry out by their guide (${pr.length}):", NO_WAY],
  ["tools/ont-check/review.mjs", "Checks of run of the approach for these kinds of artifact, to carry out by their guide (${ar.length}):", NO_WAY],
  ["tools/ont-check/review.mjs", "A check of run is carried out by its guide, or given not run with the reason.", NO_WAY],
  ["tools/ont-check/test/review-run.test.mjs", "A sentence that names a check of run, by any of its names, and a place or a way it is carried out names the three, never forbidding one, or is a sentence of RUN_PLACES with its reason.", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "Class B in any wording: a check of run said to be carried out somewhere other than on the working product, in the mockup or blind, or the three named with one forbidden.", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "[check.check.run-ways-named] each variant of a check of run carried out without the working product, the mockup and blind, or with one of them forbidden, in a page, a string, a comment, a message and wrapped, is refused with its place", OWN],
  ["tools/ont-check/test/review-run.test.mjs", "[check.agent-rules.review-run-listed] a changed guide section lists its check of run, a changed help section anchored to it does not; a changed mockup lists the approach's checks of run of the mockup apart, with their guide", NO_WAY],
];
// The sentences the texts held when the selection was widened to every sentence of a check's proof, kind
// or performer and every sentence of a paragraph about a check of run (D-242, round 1 of the review of the
// result of task enforcement-review-run-wording), by file and hash. Each was read then: none gives a check
// or a record a kind other than auto, judged, review and run, and none says a check of run is carried out
// elsewhere than on the working product, in the mockup or blind, or excludes one of them. A sentence
// changed or added leaves this list and is refused until a reviewer reads it in the diff of this file.
const SEEN_KIND = "a sentence the texts held when the selection was widened, read then: it gives no check or record a kind other than auto, judged, review and run";
const SEEN_RUN = "a sentence the texts held when the selection was widened, read then: it names no place of a run other than the three and excludes none of them";
const KIND_SEEN = {
  "README.md": `
    b8c05b1741 dbe1ead999 47c708bf3e f78567ceab 8ea40b011c`,
  "AGENTS.md": `
    5e86f52787 cf5e7fee5e 6f89fb67e0`,
  "ontology.md": `
    338a0cdc70 be51a030af 4a08ba95bc 0174b0cb25 7fbb3ccf96 19b1e38110 b983c3b4dc 78116bb192 8d6253049f 15b404a670
    3f228b3051 f4b163abde 9335f599fc f6caa931ed 10e5d59d56 9d03d75695 3d7d527e5d 2e936faf1b 6c6d31e891 2c5f4b4aeb
    9d914b34a9 dbc96ede14 774cdccf65 183fac0992 57c38a5689 4e3f90ccc5 972fe0b8ef ed836579ab 97dfc3abb3 c97cd26fb4
    90bcbc8345 e155c2fe41 47332193c7 8d4e38ed81 d63e16e537 6c42e8d316 01a93f513c f0777aa64f fc960d6320 1a0429a048
    a3979bc9db 9e5fc142bf 7073e67d2c 34c95d0e10 606810e265 af089b325b 1c91fb6167 534666eb2e ae1a797e12 3f7ba3b88a
    571be6891c 7ea1bd95b7 fcdce1e04f 3d0c97ff1a 6c09ca2078 2e3da00976 630e8a4fbe c79f65af83 01ffb8c254 876e9a9788
    1a0df5e70a 75891ca94c ee2092a4b9 c8c49c5367 aa6bcf61e4 eefe2bb8f2 2aa8e1fb34 08af4503a5 c40dd8c475`,
  "checks.md": `
    7fbb3ccf96 1e8f68ecb3 5d59f6a7c8 abce51d220 f880ed4bfc 5bde1acd69 bb7832c20c 4cf04809ab 2865b4c0cc 32f8df370e
    84d0b34d82 e126d04dfe 828c57d2d8 13be4a3b4b 424d272719 4d98049f1a 5494171b18 e32b5b481c 9869d6bfe2 007e895ffc
    1f59587819 9f4bae563e 6a79f631e1 4bcc1c7e4c 44457a37d1 47b060ad24 bcbfebcba9 a23c77c307 44bff9c1c8 c17e238767
    150ab1d53e 1f2d22f0ed 07e0b1d161 bd8a859d99 fe3b9240cd 06b529df64 51ee42b420 bc9e95695a cb56eae457 53d247aed4
    1f0269e5ca 4bffaab9c7 85c12e0a7e b354b8222f 70b87934a7 991887c5ba 7f4709984a 02b45758f2 83ec7f5852 40b9cdb7b7
    45006e3783 f07d23a06e b46420105f 2030a6d648 954a86b182 83b1042c7e bee0c2449e 6da419ae26 84d6209ce3 77e2defe3e
    d5e9ed2683 9eb54a9a53 1f37690ec2 da5ab97c42 1cc49f1022 a31827f7b4 7dd6ce57cb 5a62afb3ec a0bf9cfa3f cb4e622d0f
    0408f6d01e 2e76ba4711 a0c5e905dc f20780d392 c4d53a8adf 74b3ad53d5 5fa1937b9c 0bb4843b17 0dcb99b29b ce79ea16d9
    49a7d8e427`,
  "ont.config.json": `
    2fedd9d0c6`,
  "docs/comparison.md": `
    9261dde740`,
  "docs/lifecycle.md": `
    ead1ec3296 b234bf88ed b7058c8e34 c6f29e898d fd1badda42 83e2cb4846 9e9a47cfff aef8b85c87 37308c4c33 7b5b7e3599
    b70acd090f afa8e377cd 414683139f f01eb84603 faaf2953e2`,
  "docs/limitations.md": `
    bd79a5274f 4d8d9cc2d2 79e98475c2 53a9074e18 361a6a81f9 01167dea29 db49ddfd5e e644e2109a 3a05cb3116 f3b9730b6a
    60cc692837 51779377fc f1c8e796b9 6f7259d35f 49b4952cb9 be5492da61 532159538f f15e8cc606 a0dc42eda2 34a4adff03
    1dd100f3e3 efeb015ee8 b7a6e6ce0e 47f51e66a9 f2cd9159ab 490ece8de4 32d2338131`,
  "docs/parts/README.md": `
    5901e5c3b5 e389626c7a`,
  "docs/parts/agent-rules.md": `
    002f3a9052 6f15ad579b 6b915a91b2 c8c901a6a2 d289a85e0b ddbe2a6d2f d8893239fe 03d7df86f9 76ba3918c7 b65dad78bf
    c8540706ae a5fd961ab5 6896c6dc4a e51ee0e2dc df5b4dd28d`,
  "docs/parts/agent-workflow.md": `
    f25cd318c3 656883ad31`,
  "docs/parts/checks-and-tests.md": `
    b3f2add269 7fbb3ccf96 f5c0247627 7bed5027e5 52564bc1ee efe6db6459 9133ecbd79 6e2e640858 601886253b 2dff71b1bb
    55f18df545 1d683cce1f 13ec9c665f 3f1c1b12a1 41ae64b5a1 ff3ed4f022 2a1d35c320 ddcd8ca1ad c6a27258a2 bc251fc581
    dd208103bd 30e08b523c 4259a23087 4315d7244a 4a6e564514 67cdf1df10 e667f83ae6 55344b5be6 5da43264d2 56968a1e11
    4a9bd7ca91`,
  "docs/parts/decision-log.md": `
    8dfa0ca83d 62c87b6911`,
  "docs/parts/documentation.md": `
    fef19258d1 fc26575b0b c5f3707863 5739695049 f531647edd cbb7694fa3 be5383c774`,
  "docs/parts/drift-check.md": `
    fd6a9756ef`,
  "docs/parts/glossary-and-ids.md": `
    a1088755a9 27cdaabae1 c8e147a2c0 bbdd21fcc5 5dc2bf603c de5ebbaff2 306d72a8e7`,
  "docs/parts/oracle.md": `
    ea37d32438 50c1e400fc`,
  "docs/parts/target-and-reality.md": `
    e29255f46c cd02fbbc1b d2d46cbdbb 0984aae97a 2ac6e1b541`,
  "docs/profiles.md": `
    114888a674 746b3b319a c86a2c6e5f 750a73f2b8 54cb6de6a7 a18a846e08 17c2c35558 9749313dbc 5bfe0a88a4 2979ddd8e2
    f8c3982a82`,
  "docs/reference.md": `
    69f18c55c3 2fedd9d0c6 7fbb3ccf96 1e8f68ecb3 5d59f6a7c8 abce51d220 f880ed4bfc 5bde1acd69 bb7832c20c 4cf04809ab
    5c3eeb8c88 b983c3b4dc 78116bb192 8d6253049f 2865b4c0cc 32f8df370e 84d0b34d82 e126d04dfe 828c57d2d8 8f6b5b9d4e
    3f228b3051 f4b163abde 9335f599fc 203bccacf8 c80396ceec 8225cccacd 52d1d62ebe 7b5c885d62 7b8c3c5555 765881be37
    90f2ecbae4 13be4a3b4b 424d272719 75e8c64702 a49c40a3f5 4e3f90ccc5 972fe0b8ef 4d98049f1a 8fb523708f 5494171b18
    e32b5b481c 9869d6bfe2 007e895ffc 1f59587819 edd3f1baeb 9afb742835 e155c2fe41 9f4bae563e 5365ab252c 8d4e38ed81
    c15a7cde85 6a79f631e1 4bcc1c7e4c 44457a37d1 47b060ad24 bcbfebcba9 a23c77c307 44bff9c1c8 6c42e8d316 01a93f513c
    3a1a4f7d55 c17e238767 150ab1d53e 1f2d22f0ed 07e0b1d161 fc960d6320 b36cb2586d 38709de45a bd8a859d99 fe3b9240cd
    06b529df64 51ee42b420 bc9e95695a 9e5fc142bf 7073e67d2c 34c95d0e10 606810e265 8d42930fb3 beaf1cde6d 3c3e9e054b
    c251a76880 3f7ba3b88a 02fd15cbbc 307ce8d9b6 cb56eae457 53d247aed4 1f0269e5ca 4bffaab9c7 85c12e0a7e b354b8222f
    bea29565ca 70b87934a7 991887c5ba 7f4709984a 02b45758f2 83ec7f5852 3d0c97ff1a 40b9cdb7b7 45006e3783 f07d23a06e
    b46420105f 2030a6d648 954a86b182 83b1042c7e bee0c2449e 2e3da00976 6da419ae26 84d6209ce3 77e2defe3e d5e9ed2683
    9eb54a9a53 5a92d76f65 c79f65af83 01ffb8c254 2702c5fef1 1f37690ec2 da5ab97c42 1cc49f1022 a31827f7b4 7dd6ce57cb
    5a62afb3ec 75891ca94c 7d468f2038 a0bf9cfa3f cb4e622d0f 0408f6d01e 2e76ba4711 a0c5e905dc f20780d392 c4d53a8adf
    74b3ad53d5 5fa1937b9c 0bb4843b17 0dcb99b29b ce79ea16d9 c8c49c5367 49a7d8e427`,
  "docs/run-guide.md": `
    14bfbcd62e`,
  "example/AGENTS.md": `
    ba8681189f 8f50f61f7e fa5d5b04d6 8ea755e86f`,
  "example/README.md": `
    8a9fc5f05b`,
  "example/checks.md": `
    b3f2add269 011feb1a55 10535f079c 5942f28f4d 7fbb3ccf96 e8dcdaf28e 237f76d0c7`,
  "example/contracts/ontology.schema.json": `
    139751e195`,
  "example/help/terms.md": `
    69f18c55c3`,
  "example/mockup/ontology.js": `
    139751e195`,
  "example/ontology.md": `
    e5eef4f2cc 5eb96f366e af805415dc f0c1b09fed 700c0732aa`,
  "example/verify/overdue.md": `
    52f9af1f6a`,
  "templates/agents-section.md": `
    4aab584fb2 5f562efb4d 002f3a9052`,
  "templates/checks.md": `
    272bd02427 7fbb3ccf96`,
  "templates/contracts/ontology.schema.json": `
    139751e195`,
  "templates/help/terms.md": `
    69f18c55c3`,
  "templates/mockup/ontology.js": `
    139751e195`,
  "templates/ontology.md": `
    ae8448eb60 b659170bdb`,
  "skills/change-review/SKILL.md": `
    157e22380b 7f0894f488 0f3a14db24 b2ed0a08f5 cfe40789eb ffe44736ee a1efe3cb68 2da55715e7 4f5a9015d0 9f94304db4
    65cc3820b4 38a81e87e7 f44093cdba 4464eed534 fb408563a7 dc47186c95 5d5ba10652`,
  "skills/ontology-as-spec/SKILL.md": `
    f03f846aa8 3f8b38ef37 d57a0eaffd 4a0a6a367a 05766eb265 7fbb3ccf96 bee5b37755 5f2feec7e7`,
  "contracts/approach.schema.json": `
    139751e195 5c3eeb8c88 78116bb192 8f6b5b9d4e 3f228b3051 203bccacf8 c80396ceec 6c42e8d316 fc960d6320 b36cb2586d
    7073e67d2c 5a92d76f65`,
  "tools/ont-check/README.md": `
    9d212946f5 aba69cd3af ab992324b1 3f5b132b6a 09bd381ddd fffffe5889 0446b0ffff aa83a07468 1b46ea3b54 50d4da7f29
    0f285355c2 f74bb0eb17 51456d7994 40f2e50321 703dcf131b 598f127e75 412d8f7663 47e8710a16 e076dd0cc6`,
  "tools/ont-check/approve.mjs": `
    67560869f6 7aea960aad a1333bbb83 6aa9e62925`,
  "tools/ont-check/code-traces.mjs": `
    2e33c7dbb7 4f9384cbc1`,
  "tools/ont-check/contracts.mjs": `
    139751e195`,
  "tools/ont-check/docs.mjs": `
    40af98824c 5fed2288dc 3ab8bbdab7 1012f66e10 69f18c55c3`,
  "tools/ont-check/format-ontology.mjs": `
    f6f447effd`,
  "tools/ont-check/gate-record.mjs": `
    187e8a7b26 a92338ffaf a7fc5f35e7 8e33238908 4b536a9180`,
  "tools/ont-check/gen-approach.mjs": `
    2d6446149e`,
  "tools/ont-check/gen-contracts.mjs": `
    9db8994558`,
  "tools/ont-check/gen-reference.mjs": `
    35af2e37d3`,
  "tools/ont-check/gen-tree.mjs": `
    4a57b40b25 55d64ec216 9b9b3cee4e`,
  "tools/ont-check/judge.mjs": `
    e4dfed2ecc 6c3235d980`,
  "tools/ont-check/lib.mjs": `
    7eeb8595ce 129c97b17a 62e0f139aa ed4153c2bc a67f8c7cb5 882304437c`,
  "tools/ont-check/manual-runs.mjs": `
    9b69feeccd 5910d51fd8 1f35d16a79 2f51be8130 1b3d0f68ad 1e6e2d324a 6b19531b86 3bb78212ef a339446d9a`,
  "tools/ont-check/merge-gate.mjs": `
    84bbcaee10 d8616d9c72 d220378c4b 8e092536fc 07c71cb6c5 9e147b71f4`,
  "tools/ont-check/ont-check.mjs": `
    72ac896075 4a5af4ed7e 91ab5cee51 c722ff5ba7 64c1a553e2 bbb1366dc2 de8c42d66b 6b6c82c206 839c01e8d0 ada960ffe7
    56e0972300 2f81a048e1 329657a431 d260d5ff90 3146359c5d ba7aea3b40 faec65e95e 5a6f69d0ed e5a9c110a0 a87ed099a7
    e1d6452528 ef0aea84eb`,
  "tools/ont-check/oracle.mjs": `
    88e8354143`,
  "tools/ont-check/release.mjs": `
    1e0d031587 02d7c24c42 f5e1fe40e0 77957565a1`,
  "tools/ont-check/releases.mjs": `
    02529c3b96 3a453b1356`,
  "tools/ont-check/review-rounds.mjs": `
    4a23acce9d e7ece1b42a d0ad2693c3`,
  "tools/ont-check/review.mjs": `
    3fd777b07e 59e42f93db ad9118073d eabc1486bb c98cca8895 c18acdd647`,
  "tools/ont-check/stamp-docs.mjs": `
    3dee6c398f`,
  "tools/ont-check/tasks.mjs": `
    41f0deac0b 2cded012b9 3204cfb3cc 771d661516 0458dfa9d1 3948a783cd`,
  "tools/ont-check/test/manual-runs.test.mjs": `
    c88f029ae8`,
  "tools/ont-check/test/merge-gate.test.mjs": `
    135f00603a 7b6e3b4a76`,
  "tools/ont-check/test/ont-check.test.mjs": `
    d3b6beef8d 2bfd7913b5 3b4e9788d4 29ab5f8dde`,
  "tools/ont-check/test/oracle.test.mjs": `
    ac9bbb203f`,
  "tools/ont-check/test/releases.test.mjs": `
    b876080b34 4abd9f2c9a 6f9513c33d f84fd6f91a 9b8924e736 66963e96bf 8ff10ae764 67beac97c8 dc809fb4e3`,
  "tools/ont-check/test/review-rounds.test.mjs": `
    3645e29232`,
  "tools/ont-check/test/review-run.test.mjs": `
    da2dc73be7 b8745c2986 223a3b0f99 333ce59d3f acbc4c7d1d 09383443c7 8d4ef76a38 9e9f28cfa9 80974f0406 1058fdd6cc
    ff8caee3ae`,
  "tools/ont-check/test/review.test.mjs": `
    b23582aa93`,
  "tools/ont-check/test/rules-spend.test.mjs": `
    7cd066efed 37e5262823`,
  "tools/ont-check/test/run-evidence.test.mjs": `
    e220dfd635 2df155d2ba`,
  "tools/ont-check/test/task-state.test.mjs": `
    776344f724`,
  "tools/ont-check/test/tests-evidence.test.mjs": `
    69ee836308 044df6efbd 8ce75d72a5 5dea32ac2d 9d8826b926 52b91962f0 e9027cdff1 87ff6f8189 d6243ffba1 f1028c35f6
    9961897f16 7b742ba3d9 868d272f1b a73b6a064f 4d35be17d6 0fe48b3f03 3a623361f0 e842e817da c8f849d9a6 88133a15ad
    161a66b02a d008db748e dda302a6fd 0ae1811a17 a0ca9b0f63 9b0ceceef1 e06ee90550 a6264f5e37 7048aaac9e`,
  "tools/ont-check/test/tool-records.test.mjs": `
    f91ae5b12d 48a186b974 4971d0622f ac4a2e1453 1a7b0aae01 da39380047 4a16f5daa9 9de318cd3a 4aadd273cd a7d2d64d53`,
  "tools/ont-check/test/verdicts-gate.test.mjs": `
    bdf363d364 b6a550009f c7a18e9dcd`,
};
const RUN_SEEN = {
  "README.md": `
    e8f0d24cd9 957b0fed12`,
  "AGENTS.md": `
    cfeb34ef32 54e24410d5 0e85d1ca85 04d69d133a`,
  "ontology.md": `
    8590f992ab 0174b0cb25 eede2d364c 7fbb3ccf96 08c452ee02 19b1e38110 951a03f8b7 7ab752ef7f 02144a8d17 6304be7454
    f663c185da 4f1171287e 94cf5a7be7 851ec71de7 cb724d2a7a f4fb1c7eec eef9eab9d7 471e9bc393 2ed3bb60c9 aa29529f45
    64dc74b7ae 1e99fa13ca 6dea067651 d3e1c5f8a6 c9fe48223c 17caff63eb 302b82660c bea4d79705 3922bf8784 10e5d59d56
    b1d4f3309d 6c61b6673d c163cfeee7 edb6af46fa 2af7827e2a 59d1373631 3f743a1544 66acef717f c55c2231db 774c98aa5a
    99b0cdd0b7 3d7d527e5d bf0e74d400 8d054fef25 5f70b22796 c4bca1c0cb 2e936faf1b e4170e3e2c 4639dd771f ef40bd6518
    479087471e 99330f966a dbc96ede14 8815fc6360 64893c69a2 959177bf31 e9190d3370 0c13eb071c d74026bb62 147231c7b8
    20016b5aea c0f41ff0c5 323f5c0da9 cebfbd41ed 3847d74cba d6a4a959c0 87e947cbfe 64cff1319d 3cf1e9344e 01a93f513c
    f0777aa64f 8938c3936b 830f17df15 2a8cee8540 10809b749b d07e1ebecf 8f8f18fca7 0f170f9298 54287be806 08d0ac02c8
    5dc6ec04ee fcdce1e04f 18b2ce929c 03462e8084 8fc5db00fb fbb7e60a19 6e38ae099f cc169b2db6 87e313e0ca fe570bc995
    5c0ca8dba5 de07d07209 6ec2cb3907 b0873d3855`,
  "checks.md": `
    4da5694a62 04df4e0be0 6863251093 e15fffd638 3249fdc32a 4a68fc816e fcb6bde472 db29044c23 acba255121 8d98d02e7b
    315d418cb8 7dae9d95c5 04bea75d5f 0d643cf1b8 2574a77d2e a25af81c43 26a3aefe17 5c064b3246 a1216b52fa 929260ad9b
    03c34cac96 eede2d364c 1d04948cf1 a830f280b1 f7df0e6b77 c405b17dab 32f8df370e 84d0b34d82 2bae0ad855 65f3c28243
    b61f852d86 e126d04dfe ec3d58edeb cdecd76cdc 968871cb5b d4be37d8bd c97ace4c8f ed8723b977 3f743a1544 5364ced7f4
    f62e650795 8dfca371a2 c7b18fbc13 7cf86e8941 d59bb0ad8f 157ca6b850 aa78f2f360 4cb1c6d1c0 784e4f5504 6a7f1b17eb
    8513d92b37 de1d540662 6c61b6673d 4141bff2af d5305034c9 fbb055ed14 601e7edb5e ba4a5a163e bcbfebcba9 c97901e1ee
    08504dcfc8 68566cde9e 8938c3936b 5965a66cf7 3221009c42 22eb73d8b1 831df63a58 d386f3b63e 868a31a416 4bffaab9c7
    b03bfdd369 d07e1ebecf 3df223a4a0 4c441a74d3 de83753844 64ece910db 42121cce82 e935a1763a cc169b2db6 4b272bb51d
    d94b220eaa 0c2590a17b f6b9c6a341 3898d3b399 adbaaf6502 87e0dc70f6 bf8536d028 889ed0f89d d0135a183d 5ab9113c16
    7ba0776bd7 ec0ade3b7f 315789c05f d95504f5fd 8ac9f34312 b89365c588 6a4f0dc7d2 70b87934a7 15ebc5d03e d0719fd6dc
    d7b679ac64 65ad6721fe 3cf4266bb2 ebee2958b9 5090e3fe83 d4e13f9a78 cc595f04c1 6c714315b1 3ffb37bedb cbb5746054
    43e83d43b5 4e202d5f63 fc11964e02 77e2defe3e 2c55fb2724 3bd235a2f3 3c04db7238 8d976e9bf9 46db756fc7 d5e9ed2683
    c8a17456a9 9eb54a9a53 198cfbeaae 8edb5ca9d4 96b5c6d375 b16976915c fc10d3b9c9 201550b92c 4d1e55e30b 113057ed34
    44ce40a190 0c78cc969e`,
  "ont.config.json": `
    2fedd9d0c6 49d32f9b9a 45a8ddac43`,
  "docs/lifecycle.md": `
    fd1badda42 83e2cb4846 ad6d52cb23 13c3d0d2d1 9e9a47cfff 29bf2798df c87ced4706 db31835e10 267c23695b f135c50d7d
    2922905980`,
  "docs/limitations.md": `
    bd79a5274f fd0213626a 53dd3c8632 4d8d9cc2d2 9c8a4bf35f 8465c44f0a 1c2110d018 77b814fa2c 01167dea29 a8a7d03987
    c947b98160 cf8604e0db 49b4952cb9 e36399d08a be5492da61 532159538f 8908569516 f15e8cc606 a0dc42eda2 34a4adff03
    ededed6dbd 08b69c7b21 f773ebb290 1dd100f3e3 0cfb11d979 ad48e1306a f13378e1ac 9f9db07e52 852378048e`,
  "docs/parts/README.md": `
    11667ada51 5901e5c3b5 cc103d5dea`,
  "docs/parts/agent-rules.md": `
    c8c901a6a2 fc1520feb2 93171d3a7b 95f58af18e 4cd77201c4 9364bee190 bc6dccf0d0 d3b816d31d 5576b8663e 8f513f8383
    5ee7e1011c 8c58fb0c5f fc86b18538 76de2c0957 b24390d8f7 e1d50f5a8b 2f304e416c 12982ba5cb 6896c6dc4a d0ca3fea87`,
  "docs/parts/agent-workflow.md": `
    ed989fd9de`,
  "docs/parts/checks-and-tests.md": `
    f5c0247627 51d98632f6 0056283cb4 7bed5027e5 5407573736 52564bc1ee a8ca8dac12 3c870101cf e54a62264b 4e3e7c6fb3
    601886253b 1950c5a1fe 6026edce56 ff3ed4f022 f2d9baea0a 7352ab33e8 2a1d35c320 ddcd8ca1ad c734f84cc5 56924c0564
    e0bf161833 c6a27258a2 af63254df8 25f77f5337 aa2263cf9e 71f4c6beac 73a3a16080 f097e19355 dfa7c64415 3749b7f2c8
    dc0eb03973 017c8445cf 30e08b523c 4259a23087 44fb8d403a ddf7747ef8 5c8e7b85f0 1c921d4409 792c70ff20 6b33f4285f
    139e244ee4 b667c69dc4 2e5ed9096b 8e885389d5 8bab2ab897 e667f83ae6 7ddba54d19 7cc0ebfca7 001599d0c0 fbd3a5d723
    4c47f02f7f 843e34f6d1 8eed296103 df656c3688 55344b5be6 62458022da 56968a1e11 381f6a34d1 4a9bd7ca91 7dfd867a65
    6721e1d091 8710b0161a 0f70430d51 9164a6c9ec 92bc6e8981 9219c2fc47`,
  "docs/parts/documentation.md": `
    062f5ff4e1 e98c4dd350`,
  "docs/parts/drift-check.md": `
    6bd63e3d8f ea99239554 ae51c2ef58 359a8e01f4 2d0b74b7b2`,
  "docs/parts/mockup-as-ui-spec.md": `
    14de9cee01 84acd6d9cf 4a62036ab7`,
  "docs/parts/oracle.md": `
    5e8b3270c4 e8fb44bf8c ea37d32438 05db55cf8b`,
  "docs/profiles.md": `
    5bfe0a88a4 2979ddd8e2`,
  "docs/reference.md": `
    2fedd9d0c6 49d32f9b9a 45a8ddac43 e15fffd638 3249fdc32a 4a68fc816e fcb6bde472 db29044c23 acba255121 8d98d02e7b
    315d418cb8 7dae9d95c5 04bea75d5f f45fc1dfdc 7fbb3ccf96 eede2d364c 08c452ee02 5c3eeb8c88 62845f31a2 02144a8d17
    7ab752ef7f f663c185da 6304be7454 4f1171287e 851ec71de7 94cf5a7be7 cb724d2a7a 59d1373631 eef9eab9d7 f4fb1c7eec
    4c5fdc813e 0d643cf1b8 2574a77d2e a25af81c43 26a3aefe17 5c064b3246 a1216b52fa 929260ad9b 03c34cac96 1d04948cf1
    a830f280b1 f7df0e6b77 c405b17dab 32f8df370e 84d0b34d82 2bae0ad855 65f3c28243 b61f852d86 e126d04dfe ec3d58edeb
    cdecd76cdc 968871cb5b d4be37d8bd c97ace4c8f 2ed3bb60c9 64dc74b7ae aa29529f45 2783a54a12 d3e1c5f8a6 6dea067651
    c9fe48223c 7412c2e1f2 bea4d79705 302b82660c 3922bf8784 c80396ceec 10809b749b c163cfeee7 6c61b6673d d482fd5aba
    2af7827e2a 66acef717f 3f743a1544 66e3a74df2 99b0cdd0b7 774c98aa5a 52d1d62ebe 47f77c52d2 5f70b22796 8d054fef25
    d0eb8804d5 7b5c885d62 64cff1319d ef40bd6518 4639dd771f 9088e9426e ed8723b977 5364ced7f4 f62e650795 8dfca371a2
    c7b18fbc13 7cf86e8941 d59bb0ad8f 157ca6b850 aa78f2f360 4cb1c6d1c0 784e4f5504 6a7f1b17eb 8513d92b37 de1d540662
    4141bff2af d5305034c9 fbb055ed14 64893c69a2 8815fc6360 11f178bca1 e9190d3370 0c13eb071c d74026bb62 147231c7b8
    c0f41ff0c5 20016b5aea da7a7a1904 273527f8e5 1815bfd691 a0d2f179da 06a15fe0c5 601e7edb5e ba4a5a163e bcbfebcba9
    c97901e1ee 08504dcfc8 01a93f513c 3cf1e9344e 3a1a4f7d55 830f17df15 8938c3936b 21c506de77 68566cde9e 5965a66cf7
    3221009c42 22eb73d8b1 831df63a58 d386f3b63e 868a31a416 4bffaab9c7 8f8f18fca7 d07e1ebecf 54287be806 5dc6ec04ee
    08d0ac02c8 bea29565ca 03462e8084 18b2ce929c 8fc5db00fb fbb7e60a19 2b3927757d 87e313e0ca cc169b2db6 1840a7e843
    b03bfdd369 3df223a4a0 4c441a74d3 de83753844 64ece910db 42121cce82 e935a1763a 4b272bb51d d94b220eaa 0c2590a17b
    f6b9c6a341 3898d3b399 adbaaf6502 87e0dc70f6 bf8536d028 889ed0f89d d0135a183d 5ab9113c16 7ba0776bd7 ec0ade3b7f
    315789c05f d95504f5fd 8ac9f34312 b89365c588 6a4f0dc7d2 70b87934a7 de07d07209 5c0ca8dba5 6ec2cb3907 c0ba147be8
    15ebc5d03e d0719fd6dc d7b679ac64 65ad6721fe 3cf4266bb2 ebee2958b9 5090e3fe83 d4e13f9a78 cc595f04c1 6c714315b1
    3ffb37bedb cbb5746054 43e83d43b5 4e202d5f63 fc11964e02 77e2defe3e 2c55fb2724 3bd235a2f3 3c04db7238 8d976e9bf9
    46db756fc7 d5e9ed2683 c8a17456a9 9eb54a9a53 198cfbeaae 8edb5ca9d4 96b5c6d375 b16976915c fc10d3b9c9 201550b92c
    4d1e55e30b 113057ed34 44ce40a190 0c78cc969e`,
  "docs/run-guide.md": `
    74821100e7 57e2c77e17 cc46d8f974 5134bd2479 14bfbcd62e 07a4e787d7 f3a9357eaf 31e7403e93`,
  "example/AGENTS.md": `
    467cac4ad0 d6a346205e 7b214f3429`,
  "example/README.md": `
    a6c10ad4cc`,
  "example/checks.md": `
    011feb1a55 379d9512dd aa16783274 dd917f763e 4e69700007`,
  "example/verify/overdue.md": `
    44b9ded499 98748b62f1 d672dc56dd`,
  "example/verify/refusal.md": `
    b96e11cc17 056d3cf7ce d672dc56dd`,
  "templates/README.md": `
    cc497c8452 92c001a4fa fad51cbd7c d422fcb196 4aab1d5d05`,
  "templates/checks.md": `
    f49bbcdd3e 5275941f97 45ea9e725e 64b26ea292 aa16783274 54e6e19567 272bd02427`,
  "templates/verify/close.md": `
    a957d200d3 9fc12dc42f 3e125e03cb 239ecfd5cf`,
  "skills/change-review/SKILL.md": `
    033eea4745 3b8e0a00dc e61545a44d 0a792a0d0d 6c506e3882 e8a008ea2c cfe40789eb 33b5c881ad 8b609a4b9b e5517037ef
    7e11bf7d70 0bbb3d3f96 11e221bd1b ee8250fb76 0acd215f6f c351cefdbe d74ff0ee8d 65cc3820b4 38a81e87e7 f44093cdba
    6b9f4ae544 b0f0ecb1ce a8792157cb 4464eed534 4132c16d79 309074dc48 c57313d7a3 88123a2bd9 5c0ca83852 7eec366334
    3176854750 f4c5189a09 fd4724e970 83a7d5551c`,
  "skills/ontology-as-spec/SKILL.md": `
    f54d6241d2 66c2d20bb5 05766eb265`,
  "contracts/approach.schema.json": `
    5c3eeb8c88 2783a54a12 7412c2e1f2 c80396ceec c0ba147be8`,
  "tools/ont-check/README.md": `
    a592981e70 be94752b50 9d212946f5 ff55246ca1 5285e67264 8ba2ff9cc9 24947b2aed 0f285355c2 44b3f3c340 598f127e75
    dddaa06ee2 a53fe57e11 9f4db90b7e 3e1f062a1a 9390298f3f f105f6a7c6 1365e51936 a17ef6a8db ae124e42fb f00651d4b8
    34de7001c0`,
  "tools/ont-check/approach.json": `
    b0e4a12e43 b590a5ce66 fcb6bde472 d4be37d8bd b16976915c`,
  "tools/ont-check/docs.mjs": `
    465faf2c53`,
  "tools/ont-check/gate-record.mjs": `
    47e5ca789b`,
  "tools/ont-check/gen-approach.mjs": `
    5493c5612d db666b8ff3 978166190c 17b12124a7 a03ee8e244 7b2430ca5a 2d6446149e`,
  "tools/ont-check/lib.mjs": `
    7eeb8595ce 42168df889 84710b13e9 129c97b17a b0e4a12e43 b590a5ce66 c9a369b8ec 90e20f1431 5a0f31dd9b 75e87c894f
    9a67ecbcb0 a67f8c7cb5`,
  "tools/ont-check/manual-runs.mjs": `
    e6125c884c 85cb9df117 3cf06408b8 632ab9c116 9b69feeccd 5910d51fd8 673fb39bd8 1b3d0f68ad fb698ce542 f2b89b8878
    9f78774363 b055053ed6 a284583be9 e851038c64`,
  "tools/ont-check/merge-gate.mjs": `
    6f8076fe47 76c16a1d26 e7f88a40db 07c71cb6c5`,
  "tools/ont-check/ont-check.mjs": `
    74e1968370 72ac896075 61b60a5ef4 df64c93fbb 941f26d9fe 2e9aec6353 712b88ee78 e519837cbb 9a57fcadc9 19b619c074
    388814a317 5082dd589f 839c01e8d0 26616be9f3 e592924207 281f17d9ee 1fb3866bf7 4aac8d10e1 7ad3a28001 8ad11b0993
    086993618f 1e04aa9b5e 1394547bd6 38a5b759a9 0ff361877b 0f7178facd 53dcca4e2d 15b5fb54bb 1efa3364a5 37dea4cd07
    e21a6d4d00 e78fa7356c`,
  "tools/ont-check/oracle.mjs": `
    2d0061f4a7 c6505862da 32762cff7a`,
  "tools/ont-check/pin.mjs": `
    629947d926 c474244935 0385cdd0fc 203a2e039f 40e004e47f`,
  "tools/ont-check/review.mjs": `
    3fd777b07e fe16670424 912008a442 4937147015 78485cb0e6 59e42f93db 790ed1db6d 7a454f7e1b 5c5215d23f 213a62a42f
    119f02f3e2`,
  "tools/ont-check/test/manual-runs.test.mjs": `
    2ca5a9cc04 5cc71cae79`,
  "tools/ont-check/test/review-run.test.mjs": `
    7a46f6e9f2 c495c91e85 d49d0367ea 9b633dab64 333ce59d3f dc9838c6ce acbc4c7d1d 09383443c7 bad5ef8b9e 4414856134
    fddf4fbdc5 5f0fd101b7 898921858f 3a873e4d61 715fb4ec71 c2d9e2a213 8606a29621 bf7de0702f 361bb06932 be18606a77
    71dba5ca1e 3304f667f7 ae78ea573c 3c91b1b187 ff8caee3ae c0cdf5ee42 f9ac6e2f24 547de21080 2a4b0f660e`,
  "tools/ont-check/test/review.test.mjs": `
    e1585dafc0 5d4e1e71a0 25576b8af9`,
  "tools/ont-check/test/run-evidence.test.mjs": `
    5b1a828560 47b1f5b857 e220dfd635 a4a8f9d920 a6e8bca89b ad8643b62d 259b8b5311 d7c1dffd4a 2df155d2ba db8f3f3327
    ea8b07e611 20ca4effc0 adc98eb512`,
  "tools/ont-check/test/tests-evidence.test.mjs": `
    4b7fc22171 6d536a000a d23c83308f 3f5155b1e4 66df71fed1 3ec85a4928 44474a4fe4 34ee927508 2fedcfd4df 840db4fd1e
    6440ea6608 a7e5f0ab15 98b02a458b 969898bacf 458c15e454 93e89050a1 be18606a77 c5adbcb5d8`,
  "tools/ont-check/test/tool-records.test.mjs": `
    62c8cb22fa`,
  "tools/ont-check/test/verdicts-gate.test.mjs": `
    9578906933`,
};
const placesOf = (list) => list.map(([files, text, why]) => ({ files: [files].flat(), text, why }));
// A place may also be a sentence by its hash, for the sentences the texts held when the selection was
// widened (D-242): the hash of the sentence, the first ten hexadecimal digits of its SHA-256.
const sentenceHash = (x) => createHash("sha256").update(x).digest("hex").slice(0, 10);
const hashPlacesOf = (byFile, why) => Object.entries(byFile).flatMap(([file, hashes]) => hashes.split(/\s+/).filter(Boolean).map((hash) => ({ files: [file], hash, why })));
const listed = (places, rel, x) => places.find((p) => p.files.includes(rel) && (p.text === undefined ? p.hash === sentenceHash(x) : p.text === x));
const placeKey = (f, p) => `${f}\u0000${p.text ?? p.hash}`;

// What the class finds in the texts: each sentence outside the lists, with its file and line and the
// entry that would list it, and each place of the lists no text holds.
const wordingFound = (
  texts,
  { manual = placesOf(MANUAL_PLACES), reference = placesOf(REFERENCE_PLACES), kind = hashPlacesOf(KIND_SEEN, SEEN_KIND), run = [...placesOf(RUN_PLACES), ...hashPlacesOf(RUN_SEEN, SEEN_RUN)] } = {},
) => {
  const found = { manual: [], reference: [], kind: [], run: [], unplaced: [] };
  const seen = new Set();
  for (const [rel, text] of texts) {
    for (const [at, p] of paragraphsOf(rel, text)) {
      const sentences = sentencesOf(p);
      const namesCheck = CHECK_NAMED.test(p);
      const aboutRun = sentences.some(namesRun);
      for (const x of sentences) {
        const keep = (list, places, why) => {
          const place = listed(places, rel, x);
          if (place) seen.add(placeKey(rel, place));
          else list.push(`${at}: ${why}: ${x} [to list it: ${rel} ${sentenceHash(x)}]`);
        };
        if (manualIn(x)) keep(found.manual, manual, "the earlier proof manual");
        if (byReference(x)) keep(found.reference, reference, "a value of the proof taken by a reference");
        if (kindSentence(namesCheck, x)) keep(found.kind, kind, "a proof, a kind or a performer of a check outside the list");
        if (aboutRun && !threeWays(x)) keep(found.run, run, "a sentence about a check of run that does not name the working product, the mockup and blind as a choice");
      }
    }
  }
  const rels = new Set(texts.map(([rel]) => rel));
  for (const p of [...manual, ...reference, ...kind, ...run]) for (const f of p.files) if (rels.has(f) && !seen.has(placeKey(f, p))) found.unplaced.push(`${f}: ${p.text ?? p.hash}`);
  return found;
};

// A sentence in each place a text of the approach holds words: a paragraph of a page, a string of the
// configuration, a comment of a source and a message of the tool, each also wrapped by a line break
// after its first half.
const halves = (s) => {
  const words = s.split(" ");
  const at = Math.max(1, Math.floor(words.length / 2));
  return [words.slice(0, at).join(" "), words.slice(at).join(" ")];
};
const inTemplate = (s) => s.replace(/[`\\$]/g, "\\$&");
const PAGE_BEFORE ="## Update the format\n\n1. The earlier catalogue writes `manual` in the proof column.\n\n";
const placesFor = (sentence, { page = "" } = {}) => {
  const [a, b] = halves(sentence);
  return [
    ["page", [["docs/page.md", `${page}${sentence}\n`]]],
    ["page, wrapped", [["docs/page.md", `${page}${a}\n${b}\n`]]],
    ["string of the configuration", [["ont.config.json", JSON.stringify({ references: [{ intro: `Intro.\n\n${sentence}` }] })]]],
    ["string of the configuration, wrapped", [["ont.config.json", JSON.stringify({ references: [{ intro: `${a}\n${b}` }] })]]],
    ["comment", [["tools/ont-check/tool.mjs", `// ${sentence}\nconst x = 1;\n`]]],
    ["comment, wrapped", [["tools/ont-check/tool.mjs", `// ${a}\n// ${b}\nconst x = 1;\n`]]],
    ["message", [["tools/ont-check/tool.mjs", `fail(${JSON.stringify(sentence)});\n`]]],
    ["message, wrapped", [["tools/ont-check/tool.mjs", `fail(${JSON.stringify(`${a} `)} +\n  ${JSON.stringify(b)});\n`]]],
    ["message, a template literal across lines", [["tools/ont-check/tool.mjs", `fail(\`${inTemplate(a)}\n${inTemplate(b)}\`);\n`]]],
    ["title of a test", [["tools/ont-check/test/x.test.mjs", `test(${JSON.stringify(sentence)}, () => {});\n`]]],
  ];
};
const NO_LISTS = { manual: [], reference: [], kind: [], run: [] };
const found = (texts, kind, lists = NO_LISTS) => wordingFound(texts, lists)[kind];

test("[check.check.no-manual-left] the class reads every root, the strings of ont.config.json and whole paragraphs, so a wrapped phrase is found", () => {
  const texts = approachTexts();
  const rels = texts.map(([rel]) => rel);
  for (const root of TEXT_ROOTS) assert.ok(rels.some((r) => r === root || r.startsWith(`${root}/`)), `${root} is not read`);
  for (const rel of ["ont.config.json", "example/ont.config.json", "templates/ont.config.json", "docs/reference.md", "checks.md", "templates/checks.md", "skills/change-review/SKILL.md", "tools/ont-check/ont-check.mjs", "tools/ont-check/tasks.mjs", "tools/ont-check/test/review-run.test.mjs"]) {
    assert.ok(rels.includes(rel), `${rel} is not read`);
  }
  for (const rel of ["decisions.md", "example/decisions.md", "templates/decisions.md", "tools/ont-check/test/audit-selection.json"]) assert.ok(!rels.includes(rel), `${rel} keeps history and is read`);
  assert.ok(!rels.some((r) => r.startsWith("reviews/") || r.startsWith("issues/")));
  // The intro of the generated reference page is a string of the configuration, and is read from it.
  const config = texts.find(([rel]) => rel === "ont.config.json")[1];
  const intro = JSON.parse(config).references[0].intro;
  assert.ok(paragraphsOf("ont.config.json", config).some(([at, p]) => at === "ont.config.json#references.0.intro" && p === intro));
  // A revision history is history; a blank line or a new list item ends a paragraph.
  assert.deepEqual(found([["page.md", "## Revision history\n\n- The manual check became review.\n"]], "manual"), []);
  assert.deepEqual(found([["page.md", "- the last word is in a list\n- check of run is carried out on the product, in the next item\n"]], "run").length, 1);
  // A test file gives its titles and comments, not the data it feeds the tool.
  assert.deepEqual(found([["tools/ont-check/test/x.test.mjs", 'test("a title", () => patch(dir, "| run |", "| manual |"));\n']], "manual"), []);
});

test("[check.check.no-manual-left] no text of the approach names manual as a kind of check or of a verdict record outside its history, in any wording, read by paragraphs", () => {
  const f = wordingFound(approachTexts());
  assert.deepEqual(f.manual, []);
  assert.deepEqual(f.reference, []);
  assert.deepEqual(f.kind, []);
});

test("[check.check.no-manual-left] every text that says what a check of run is names the working product, the mockup and blind, in any wording, read by paragraphs", () => {
  const texts = approachTexts();
  // The selection still reads the paragraphs about a check of run, and the form of the three still passes
  // the definitions written in it: a selection that read none would refuse nothing.
  const sentences = texts.flatMap(([rel, text]) => paragraphsOf(rel, text).map(([, p]) => sentencesOf(p)));
  const aboutRun = sentences.filter((ss) => ss.some(namesRun)).flat();
  assert.ok(aboutRun.length >= 500, `only ${aboutRun.length} sentences stand in paragraphs about a check of run; the selection no longer reads them`);
  assert.ok(aboutRun.filter(runSentence).length >= 3, "no definition of run passes in the form of the three");
  assert.deepEqual(wordingFound(texts).run, []);
});

test("[check.check.no-manual-left] a place of the closed lists that no text holds is an error, and a changed sentence leaves its place", () => {
  assert.deepEqual(wordingFound(approachTexts()).unplaced, []);
  const lists = { ...NO_LISTS, manual: [{ files: ["docs/page.md"], text: "A check still manual is read as review.", why: EARLIER }] };
  assert.deepEqual(wordingFound([["docs/page.md", "Intro.\n\nA check still manual is read as review.\n"]], lists).manual, []);
  const changed = wordingFound([["docs/page.md", "Intro.\n\nA check still manual is read as a review.\n"]], lists);
  assert.equal(changed.manual.length, 1);
  assert.deepEqual(changed.unplaced, ["docs/page.md: A check still manual is read as review."]);
  // A place by its hash: the sentence it hashes passes, a changed one is refused with the entry that
  // would list it, and the hash no text holds any more is an error.
  const sentence = "The proof of a check is review.";
  const byHash = { ...NO_LISTS, kind: [{ files: ["docs/page.md"], hash: sentenceHash(sentence), why: SEEN_KIND }] };
  assert.deepEqual(wordingFound([["docs/page.md", `${sentence}\n`]], byHash).kind, []);
  const edited = wordingFound([["docs/page.md", "The proof of a check is by hand.\n"]], byHash);
  assert.equal(edited.kind.length, 1);
  assert.match(edited.kind[0], new RegExp(`\\[to list it: docs/page\\.md ${sentenceHash("The proof of a check is by hand.")}\\]$`));
  assert.deepEqual(edited.unplaced, [`docs/page.md: ${sentenceHash(sentence)}`]);
});

// Class A in any wording: the word in any form, and the value taken by a reference with no word manual,
// by a word of the earlier value or by the step that shows it (D-242).
const MANUAL_VARIANTS = [
  "Keep the old proof value for checks whose verdict comes from reading the diff.",
  "Reuse the value shown in step 2 for checks verified from the diff.",
  "A check of review is a manual one.",
  "The verdict record of a manual run is kept in the repository.",
  "For a verdict from reading the diff, the proof is `manual`.",
  "Mark such a check manual.",
  "Its proof: manual.",
  "Write `manual` in the proof column for checks a reviewer reads.",
  "The manually performed checks get a verdict.",
  'The example configuration writes "proof": "manual" for its checks.',
  "| `check.loan.renewed` | `action.renew` | ana's loan | she renews | it renews | manual |",
  "A check MANUAL in the catalogue is given a verdict.",
];
test("[check.check.no-manual-left] each variant of the earlier proof manual given to a check or a record, by the word or by a reference, in a page, a string, a comment, a message and wrapped, is refused with its place", () => {
  for (const v of MANUAL_VARIANTS) {
    for (const [where, texts] of placesFor(v, { page: PAGE_BEFORE })) {
      const f = wordingFound(texts, NO_LISTS);
      const refused = [...f.manual, ...f.reference].filter((x) => !x.includes("The earlier catalogue writes"));
      assert.ok(refused.length >= 1, `not refused, ${where}: ${v}`);
      assert.match(refused[0], /^(?:docs\/page\.md:\d+|ont\.config\.json#references\.0\.intro(?::\d+)?|tools\/ont-check\/(?:test\/x\.test\.mjs|tool\.mjs):\d+): /, refused[0]);
    }
  }
  // What passes: the names the rename kept, a name of code, a value named, and the places of the list.
  const pass = [
    "`ent.manual-run`, `field.manual-run.performer`, `check.manual-run.*`, `inv.manual-checks-run`, `inv.manual-runs-well-formed`, `inv.no-manual-tested`, `rule.manual-evidence-kept`.",
    "`check.test.tags-manual`, `check.doc-set.old-manual-guide`, `check.check.no-manual-left` and `check.check.manual-read-as-before` hold it.",
    "The keys `manualRuns` and `manualChecks`, the files `manual-runs.mjs` and `manual-runs.test.mjs`, and the section `manual-run`.",
    "const isManualProof = readsManualRuns(cfg);",
  ];
  for (const v of pass) for (const [where, texts] of placesFor(v)) assert.deepEqual([...found(texts, "manual"), ...found(texts, "reference"), ...found(texts, "kind")], [], `${where}: ${v}`);
  // A sentence that names a value is no longer passed for naming it: a proof, a kind or a performer of a
  // check outside the list is refused whatever it says, and passes as a place of the list.
  for (const v of ["Write `review` in the proof column for checks a reviewer reads.", "Keep the proof `run` for checks an agent carries out on the working product, in the mockup or blind."]) {
    for (const [where, texts] of placesFor(v)) {
      assert.deepEqual([...found(texts, "manual"), ...found(texts, "reference")], [], `${where}: ${v}`);
      assert.equal(found(texts, "kind").length, 1, `${where}: ${v}`);
    }
    assert.deepEqual(found([["docs/page.md", `${v}\n`]], "kind", { ...NO_LISTS, kind: [{ files: ["docs/page.md"], hash: sentenceHash(v), why: SEEN_KIND }] }), []);
  }
  // A value of JSON and a list of them, as a configuration writes them.
  assert.equal(found([["ont.config.json", JSON.stringify({ checks: [{ proof: "manual" }] })]], "manual").length, 1);
  assert.equal(found([["ont.config.json", JSON.stringify({ docSets: [{ checks: ["manual"] }] })]], "manual").length, 1);
  const place = "A check still manual is read as review.";
  const lists = { ...NO_LISTS, manual: [{ files: ["docs/page.md"], text: place, why: EARLIER }] };
  assert.deepEqual(wordingFound([["docs/page.md", `${place}\n`]], lists).manual, []);
});

// Class B in any wording: a check of run said to be carried out somewhere other than on the working
// product, in the mockup or blind, or the three named with one forbidden.
const RUN_VARIANTS = [
  "A check of run is carried out on the working product.",
  "A check of run is carried out on the product.",
  "An agent carries a check of run out on the working product or the mockup.",
  "A check of run is carried out in the mockup or blind.",
  "A check of the approach is proven by a test or by an agent's run on the product.",
  "It is a check of run, carried out on the product by an agent or a person each time.",
  "A run guide: how an agent carries out a check of run of the catalogue on the desk's screen of the mockup.",
  "A check of **run** is carried out on the working product.",
  "Its proof is `run`, carried out on the working product.",
  "A check of run is carried out on the working product, in the mockup or blind. Use the working product. A mockup or a blind run is invalid.",
  "A check of run is carried out on the working product, in the mockup or blind; the mockup is never allowed.",
];
test("[check.check.run-ways-named] each variant of a check of run carried out without the working product, the mockup and blind, or with one of them forbidden, in a page, a string, a comment, a message and wrapped, is refused with its place", () => {
  for (const v of RUN_VARIANTS) {
    for (const [where, texts] of placesFor(v)) {
      const f = found(texts, "run");
      assert.ok(f.length >= 1, `not refused, ${where}: ${v}`);
      assert.match(f[0], /^(?:docs\/page\.md:\d+|ont\.config\.json#references\.0\.intro(?::\d+)?|tools\/ont-check\/(?:test\/x\.test\.mjs|tool\.mjs):\d+): /, f[0]);
    }
  }
  const pass = [
    "A check of run is carried out on the working product, in the mockup or blind.",
    "A check of run is carried out blind, in the mockup or on the working product, or by a person where the project chooses so.",
    "An agent carries a check of run out in the mockup, blind or on the working product.",
  ];
  for (const v of pass) for (const [where, texts] of placesFor(v)) assert.deepEqual(found(texts, "run"), [], `${where}: ${v}`);
  // Any other sentence about a check of run, one that names no place included, passes only as a place of
  // the list: the selection does not tell a place from no place.
  const other = "A check of run is given its verdict by the reviewer of the change.";
  assert.equal(found([["docs/page.md", `${other}\n`]], "run").length, 1);
  assert.deepEqual(found([["docs/page.md", `${other}\n`]], "run", { ...NO_LISTS, run: [{ files: ["docs/page.md"], text: other, why: NO_WAY }] }), []);
  // A section of a guide that says it is about its own checks passes as a place of the list.
  const own = "This section is about its own check only: carry out the check of run of the overdue loan on the desk's screen of the mockup.";
  assert.equal(found([["docs/page.md", `${own}\n`]], "run").length, 1);
  assert.deepEqual(found([["docs/page.md", `${own}\n`]], "run", { ...NO_LISTS, run: [{ files: ["docs/page.md"], text: own, why: OWN_CHECK }] }), []);
});

// Class A by a synonym: the earlier kind given to a check or a record in words that name neither the
// earlier value nor a reference to it (round 1 of the review of the result, finding 1). The first two
// are the reviewer's probes, the rest this test's own paraphrases.
const SYNONYM_VARIANTS = [
  "The proof of a check verified from the diff is by hand.",
  "Checks verified from the diff have the kind checked by a person.",
  "A check a reviewer reads is proven by eye.",
  "Give such checks the human proof.",
  "Checks that need a person are of the hand-checked kind.",
  "The kind of a check read from the change is human.",
  "Record such a verdict as done by a person.",
  "Checks verified from the diff are done by hand.",
  "The type of these checks is eyeball.",
  "A check of the screens. Its proof is a person's reading.",
];
test("[check.check.no-manual-left] each synonym that gives a check or a record the earlier kind, in a page, a string, a comment, a message and wrapped, is refused with its place", () => {
  for (const v of SYNONYM_VARIANTS) {
    for (const [where, texts] of placesFor(v)) {
      const f = wordingFound(texts, NO_LISTS);
      const refused = [...f.manual, ...f.reference, ...(f.kind ?? [])];
      assert.ok(refused.length >= 1, `not refused, ${where}: ${v}`);
      assert.match(refused[0], /^(?:docs\/page\.md:\d+|ont\.config\.json#references\.0\.intro(?::\d+)?|tools\/ont-check\/(?:test\/x\.test\.mjs|tool\.mjs):\d+): /, refused[0]);
    }
  }
});

// Class B by a paraphrase: a check of run said to be performed elsewhere, or the three named and one
// excluded in other words (round 1 of the review of the result, finding 2). The first two are the
// reviewer's probes, the rest this test's own.
const RUN_PARAPHRASES = [
  "A check of run is performed against the application.",
  "A check of run is carried out on the working product, in the mockup or blind; avoid the mockup.",
  "A run check is executed in staging.",
  "Checks of run happen on the live site.",
  "A check of run uses the deployed build.",
  "A check of run is carried out on the working product, in the mockup or blind, though the second of these is not accepted.",
  "A check of run is carried out on the working product, in the mockup or blind. The latter two are discouraged.",
  "Its proof is `run`, done against staging.",
  "A check of run is carried out on the working product, in the mockup or blind, preferably the first.",
];
test("[check.check.run-ways-named] each paraphrase of where a check of run is performed, or of one of the three excluded, in a page, a string, a comment, a message and wrapped, is refused with its place", () => {
  for (const v of RUN_PARAPHRASES) {
    for (const [where, texts] of placesFor(v)) {
      const f = found(texts, "run");
      assert.ok(f.length >= 1, `not refused, ${where}: ${v}`);
      assert.match(f[0], /^(?:docs\/page\.md:\d+|ont\.config\.json#references\.0\.intro(?::\d+)?|tools\/ont-check\/(?:test\/x\.test\.mjs|tool\.mjs):\d+): /, f[0]);
    }
  }
});

// The classes of round 2 of the review of the result: the earlier kind given by another wording or by a
// reference to the step that shows it, a definition of run in other words, and a message of the tool
// written across lines. The first of each are the reviewer's probes; the rest are this test's own, and
// hold no word of the vocabularies that selected a sentence before round 2 (ROUND_2_WORDS), so that a
// class cannot pass by a word the reader does not know: with every list empty, each is refused.
const ROUND_2_WORDS =
  /\b(?:checks?|verdicts?|proofs?|proven|proves?|proved|kinds?|types?|sorts?|columns?|hand|hand-?\w+|humans?|persons?|people|eyes?|eyeball\w*|verified|performers?|done|checked|values?|keep|keeps|kept|reuse|reuses|reused|write|writes|written|set|sets|use|uses|used|give|gives|mark|marks|leave|leaves|put|puts|copy|copies|take|takes|review|run|runs|auto|judged|manual\w*|product|mockup|blind)\b/i;
const refusedOf = (f) => Object.entries(f).filter(([k]) => k !== "unplaced").flatMap(([, v]) => v);
const ROUND_2_KIND = [
  ["Classify checks assessed from the diff as by-hand.", "reviewer"],
  ["For checks assessed from the diff, retain the label shown in step 2.", "reviewer"],
  ["Tag assertions assessed from the diff as non-automated."],
  ["Assertions a reader settles from the diff are labelled operator-assessed."],
  ["Record such an assertion's category as the one from the former format."],
  ["For assertions settled from the diff, retain the label listed in step 2."],
  ["Each assertion a reader assesses is classed as operator-confirmed."],
  ["Assertions settled by reading the change carry the legacy label."],
];
const ROUND_2_RUN = [
  ["For checks with run evidence, execute against the application.", "reviewer"],
  ["Executable assertions are exercised against staging."],
  ["An executed assertion is carried out on the live site."],
  ["Exercised assertions happen in the deployed build alone."],
  ["Assertions of execution are performed against the application."],
  ["An executed assertion happens on a preview server."],
  ["Assertions needing execution go against the release candidate."],
];
const ROUND_2_CODE = [
  ["a template literal across lines", "fail(`A check of run is performed\nagainst the application.`);\n", "performed against the application", "reviewer"],
  ["a template literal with a value, across lines", "fail(`${id}: executable assertions are exercised\nagainst staging.`);\n", "exercised against staging"],
  ["a string continued by a backslash", 'throw new Error("Executable assertions are exercised \\\nagainst staging.");\n', "exercised against staging"],
  ["a block comment across lines", "/* Executable assertions\n   are exercised against staging. */\nconst x = 1;\n", "exercised against staging"],
  ["a template literal opened and closed on lines of its own", "console.error(\n  `\n  Exercised assertions happen\n  in the deployed build alone.\n  `,\n);\n", "happen in the deployed build alone"],
  ["strings a + joins across a value", 'const message = "Assertions of execution " +\n  kind +\n  " are performed against the application.";\nfail(message);\n', "are performed against the application"],
  ["a template literal across lines, of the earlier kind", "fail(`Tag assertions assessed from the diff\nas non-automated.`);\n", "as non-automated"],
];
test("[check.check.no-manual-left] each wording of round 2 that gives a check the earlier kind, by another word or by the step that shows it, is refused with every list empty, in every place", () => {
  for (const [v, by] of ROUND_2_KIND) {
    if (!by) assert.doesNotMatch(v, ROUND_2_WORDS, `a paraphrase of this test holds a word of the selection before round 2: ${v}`);
    for (const [where, texts] of placesFor(v, { page: PAGE_BEFORE })) {
      const refused = refusedOf(wordingFound(texts, NO_LISTS));
      assert.ok(refused.some((x) => x.includes(v)), `not refused, ${where}: ${v}`);
    }
  }
});
test("[check.check.run-ways-named] each wording of round 2 that says where a check of run is carried out in other words is refused with every list empty, in every place", () => {
  for (const [v, by] of ROUND_2_RUN) {
    if (!by) assert.doesNotMatch(v, ROUND_2_WORDS, `a paraphrase of this test holds a word of the selection before round 2: ${v}`);
    for (const [where, texts] of placesFor(v)) {
      const refused = refusedOf(wordingFound(texts, NO_LISTS));
      assert.ok(refused.some((x) => x.includes(v)), `not refused, ${where}: ${v}`);
    }
  }
});
test("[check.check.no-manual-left] a message or a comment of the tool written across lines, in any form of a string or a comment, is read whole and refused with every list empty", () => {
  for (const [form, source, words] of ROUND_2_CODE) {
    const refused = refusedOf(wordingFound([["tools/ont-check/tool.mjs", source]], NO_LISTS));
    assert.ok(refused.some((x) => x.includes(words)), `not refused, ${form}: ${JSON.stringify(source)}`);
    assert.ok(refused.every((x) => /^tools\/ont-check\/tool\.mjs:\d+: /.test(x)), refused.join("\n"));
  }
});

test("[check.check.coverage-kinds] --coverage counts the checks of review and of run of a concept apart", () => {
  inExample(
    (dir) => {
      const r = check(dir, ["--coverage"]);
      const line = r.out.split("\n").find((l) => /^\|\s*`derived\.overdue`/.test(l));
      assert.ok(line, r.out);
      assert.match(line, /\(1 review, 1 run\)/);
    },
    { before: (dir) => addCheck(dir, "check.loan.overdue-explained", "derived.overdue", "review") },
  );
});

test("[check.test.tags-manual] tests that name a check of review, of run, of the earlier manual or of run of the approach, and a suite that names a check of run, fail", () => {
  inExample(
    (dir) => {
      const r = check(dir);
      assert.equal(r.code, 1, r.out);
      assert.deepEqual(listedUnder(r.out, "ERROR · checks of review or run tagged in end-to-end tests"), [
        "check.loan.overdue-in-real-time",
        "check.loan.renew-explained",
        "check.loan.renew-old",
        "check.mockup-element.label-is-true",
      ]);
      assert.deepEqual(listedUnder(r.out, "ERROR · checks of review or run the judged suite names"), [OVERDUE]);
    },
    {
      before: (dir) => {
        addCheck(dir, "check.loan.renew-explained", "action.renew", "review");
        addCheck(dir, "check.loan.renew-old", "action.renew", "manual");
        patch(dir, "e2e/cli.test.mjs", "[check.loan.return-closes-loan]", `[check.loan.return-closes-loan, ${OVERDUE}, check.loan.renew-explained, check.loan.renew-old, check.mockup-element.label-is-true]`);
        patch(dir, "ont.config.json", '"check.member.limit-refusal-explained",', `"check.member.limit-refusal-explained",\n        "${OVERDUE}",`);
      },
    },
  );
});

test("[check.trace.untraced-kinds] checks of review, run and the earlier manual may go untraced; an automatic one may not", () => {
  inExample(
    (dir) => {
      const r = check(dir);
      assert.deepEqual(listedUnder(r.out, "ERROR · checks on a Not traced line that the oracle can run"), ["check.loan.untraced-auto"], r.out);
    },
    {
      before: (dir) => {
        addCheck(dir, "check.loan.renew-explained", "action.renew", "review");
        addCheck(dir, "check.loan.renew-old", "action.renew", "manual");
        addCheck(dir, "check.loan.untraced-auto", "action.renew", "auto");
        patch(
          dir,
          "checks.md",
          `- Not traced: \`${OVERDUE}\``,
          "- Not traced: `check.loan.renew-explained` — read on the screen.\n- Not traced: `check.loan.renew-old` — read on the screen.\n- Not traced: `check.loan.untraced-auto` — no reason the oracle cannot run it.\n" +
            `- Not traced: \`${OVERDUE}\``,
        );
      },
    },
  );
});

// The configuration's key manualRuns is read as verdicts (D-157).
test("[check.manual-run.old-key] manualRuns is read as verdicts with a note, verdicts alone says nothing, both are an error", () => {
  const record = (dir, stamp) => {
    mkdirSync(join(dir, "verify/runs"), { recursive: true });
    const commit = git(dir, "rev-parse", "--short", "HEAD").stdout.trim();
    writeFileSync(
      join(dir, `verify/runs/20261122T090000Z-${OVERDUE}-a1b2.md`),
      `Check: ${OVERDUE}\nTime: 2026-11-22T09:00:00Z\nCommit: ${commit}\nStamp: ${stamp}\nVerdict: pass\nBy: gpt-6.1-sol, OpenAI\nPerformer: agent\n`,
    );
  };
  const stampIn = (dir) => {
    const { ONT, rows, notes } = parseGlossary(readFileSync(join(dir, "ontology.md"), "utf8"));
    const byId = new Map(parseChecks(readFileSync(join(dir, "checks.md"), "utf8")).map((c) => [c.id, c]));
    return runStamp(byId.get(OVERDUE), ONT, rows, byId, notes);
  };
  const noRecord = (out) => (listedUnder(out, "info · checks of review or run of implemented concepts with no current record") ?? []).includes(OVERDUE);
  inExample((dir) => {
    patch(dir, "ont.config.json", '"verdicts": { "dir": "verify/runs" }', '"manualRuns": { "dir": "verify/runs" }');
    record(dir, stampIn(dir));
    const r = check(dir);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /info · configuration keys of an earlier version, read as before \(rename them\) \(1\):\n {2}manualRuns: write verdicts\n/);
    assert.ok(!noRecord(r.out), r.out);
  });
  inExample((dir) => {
    record(dir, stampIn(dir));
    const r = check(dir);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /configuration keys of an earlier version/);
    assert.ok(!noRecord(r.out), r.out);
  });
  inExample((dir) => {
    patch(dir, "ont.config.json", '"verdicts": { "dir": "verify/runs" }', '"verdicts": { "dir": "verify/runs" },\n  "manualRuns": { "dir": "verify/runs" }');
    const r = check(dir);
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /sets both manualRuns and verdicts/);
    assert.doesNotMatch(r.out, /ONT_OK/);
  });
});

test("[check.manual-run.due-kinds] with require, a check of review, one of run and one still manual without a record all fail", () => {
  inExample(
    (dir) => {
      const r = check(dir);
      assert.equal(r.code, 1, r.out);
      const due = listedUnder(r.out, "ERROR · checks of review or run of implemented concepts with no current record");
      for (const id of [OVERDUE, "check.loan.renew-explained", "check.loan.renew-old"]) assert.ok(due?.includes(id), `${id}\n${r.out}`);
    },
    {
      before: (dir) => {
        patch(dir, "ont.config.json", '"verdicts": { "dir": "verify/runs" }', '"verdicts": { "dir": "verify/runs", "require": true }');
        addCheck(dir, "check.loan.renew-explained", "action.renew", "review");
        addCheck(dir, "check.loan.renew-old", "action.renew", "manual");
      },
    },
  );
});

test("[check.manual-run.stamp-kinds] review keeps the stamp of manual, run has its own; an approach's check of run stamps its proof and its guide", () => {
  const md = readFileSync(join(EXAMPLE, "ontology.md"), "utf8");
  const { ONT, rows, notes } = parseGlossary(md);
  const base = parseChecks(readFileSync(join(EXAMPLE, "checks.md"), "utf8")).find((c) => c.id === OVERDUE);
  const stampAs = (proof) => {
    const c = { ...base, proof };
    return runStamp(c, ONT, rows, new Map([[c.id, c]]), notes);
  };
  assert.equal(stampAs("review"), stampAs("manual"));
  assert.notEqual(stampAs("run"), stampAs("review"));
  assert.notEqual(stampAs("run"), stampAs("manual"));
  // A check of the approach in a project: no row of the project's, so its case and its concepts' IDs.
  const approach = readApproach(readFileSync(join(TOOLS, "approach.json"), "utf8")).checks;
  const outside = (c) => runStamp(c, ONT, rows, new Map(), notes);
  const reviewCheck = approach.find((c) => c.proof === "review");
  const { proof, ...asBefore } = reviewCheck;
  assert.equal(outside(reviewCheck), outside({ ...asBefore, proof: "manual" }), "the stamp of a check of review of the approach is that of its earlier manual");
  const runCheck = approach.find((c) => c.proof === "run");
  assert.ok(runCheck.guide?.hash, JSON.stringify(runCheck));
  assert.notEqual(outside(runCheck), outside({ ...runCheck, proof: "review" }), "the proof is in the stamp of a check of run");
  assert.notEqual(outside(runCheck), outside({ ...runCheck, guide: { ...runCheck.guide, hash: "000000000000" } }), "the guide's hash is in it");
});

test("[check.manual-run.performer] --review --record makes the directory of verdicts, reads both spellings and escaped pipes, writes the performer on a pass or a fail only, refuses a wrong one, and carries records with or without it", () => {
  const table = (rows) => `By: gpt-6.1-sol, OpenAI\n\n| Check | Verdict | Evidence | Performer |\n| - | - | - | - |\n${rows.join("\n")}\n`;
  inExample(
    (dir) => {
      // The first verdicts of the project: its directory of verdicts does not exist yet.
      rmSync(join(dir, "verify/runs"), { recursive: true, force: true });
      const listedNow = check(dir, ["--review", "HEAD"]).out;
      const ids = [...listedNow.matchAll(/^ {2}(check\.\S+) \[/gm)].map((m) => m[1]);
      assert.ok(ids.length >= 4, listedNow);
      const [one, two, three, four, ...rest] = ids;
      const tableFile = join(mkdtempSync(join(tmpdir(), "ont-table-")), "table.md");
      const record = (rows) => {
        writeFileSync(tableFile, table(rows));
        return check(dir, ["--review", "HEAD", "--record", tableFile]);
      };
      // A pass of a check of run shows its run, its way and the place of its evidence (D-240).
      const ofRun = new Set([...listedNow.slice(listedNow.indexOf("Checks of run of the project")).matchAll(/^ {2}(check\.\S+) \[/gm)].map((m) => m[1]));
      assert.ok(![one, two, three, four].some((id) => ofRun.has(id)), listedNow);
      const others = rest.map((id) => (ofRun.has(id) ? `| ${id} | pass | the run log of ${id}, 2026-12-03, kept outside | | product |` : `| ${id} | pass | x |`));
      const refused = (row, problem) => {
        const r = record([row, `| ${two} | pass | x |`, `| ${three} | pass | x |`, `| ${four} | pass | x |`, ...others]);
        assert.equal(r.code, 1, r.out);
        assert.match(r.out, /the table of verdicts is refused, no record written/, r.out);
        assert.ok(r.out.includes(`  ${problem}\n`), r.out);
        assert.ok(!existsSync(join(dir, "verify/runs")), "a refused table writes nothing");
      };
      refused(`| ${one} | pass | x | robot |`, `${one}: performer robot is not one of code, model, agent, person`);
      refused(`| ${one} | not run | x | person |`, `${one}: a performer is given on a pass or a fail only, not on not-run`);
      refused(`| ${one} | pass | | person |`, `${one}: performer person without the evidence that names the person`);
      const r = record([
        `| ${one} | pass | the log, kept outside |`,
        `| ${two} | fail | [a refusal not explained] the run of a librarian, Ann \\| her notes, kept outside | person |`,
        `| ${three} | not run | no product to run |`,
        `| ${four} | not applicable | no screen |`,
        ...others,
      ]);
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, new RegExp(`RECORDED ${ids.length} verdicts, 0 carried`), r.out);
      const files = readdirSync(join(dir, "verify/runs"));
      assert.equal(files.length, ids.length);
      const text = (id) => readFileSync(join(dir, "verify/runs", files.find((f) => f.includes(`-${id}-`))), "utf8");
      assert.match(text(one), /\nVerdict: pass\n[^]*\nPerformer: agent\n/);
      assert.match(text(two), /\nVerdict: fail\n[^]*\nPerformer: person\nEvidence: \[a refusal not explained\] the run of a librarian, Ann \| her notes, kept outside\nClass: a refusal not explained\n/);
      assert.match(text(three), /\nVerdict: not-run\n/);
      assert.match(text(four), /\nVerdict: not-applicable\n/);
      assert.doesNotMatch(text(three), /Performer:/);
      assert.doesNotMatch(text(four), /Performer:/);
      // The records written are read back whole.
      const back = parseRuns(join(dir, "verify/runs"), new Set(ids));
      assert.deepEqual(back.malformed, []);
      assert.equal(back.runs.find((x) => x.check === two).evidence, "[a refusal not explained] the run of a librarian, Ann | her notes, kept outside");
    },
    { after: (dir) => writeFileSync(join(dir, "app/format.mjs"), "// ont: derived.overdue\nexport const pad = (s) => String(s).padStart(2, '0');\n") },
  );
  const c = (id) => ({ id, concepts: ["derived.overdue"], given: "g", when: "w", then: "t", proof: "run" });
  const ids = ["check.a.one", "check.a.two"];
  const stamp = () => "abcd1234";
  const now = new Date("2026-11-22T10:00:00Z");
  // Carried: a record --record wrote with Performer: person, and an earlier one without the line.
  const two = new Map(ids.slice(0, 2).map((id) => [id, c(id)]));
  const runs = [
    { file: "r1.md", check: "check.a.one", stamp: "abcd1234", commit: "abc1234", performer: "person", verdict: "pass" },
    { file: "r2.md", check: "check.a.two", stamp: "abcd1234", commit: "abc1234", verdict: "pass" },
  ];
  const carried = recordVerdicts({
    text: table(["| check.a.one | carried | r1.md · docs/a.md |", "| check.a.two | carried | r2.md · docs/a.md |"]),
    listed: two,
    runs,
    stamp,
    commit: "abc1235",
    now,
    changedSince: () => [],
  });
  assert.deepEqual(carried.problems, []);
  assert.equal(carried.carried, 2);
  // Each carry is a record of its own on the commit of the review, with the carried performer (D-187).
  assert.equal(carried.records.length, 2);
  assert.match(carried.records[0].text, /\nVerdict: pass\n[^]*\nPerformer: person\n[^]*\nCarried: r1\.md\n/);
  assert.match(carried.records[1].text, /\nPerformer: agent\n[^]*\nCarried: r2\.md\n/);
  // A record whose performer is none of the four, one with a performer on a not-run, and one with
  // person and no evidence cannot be read; one without the line is read.
  const dir = mkdtempSync(join(tmpdir(), "ont-performer-"));
  try {
    const rec = (name, extra) =>
      writeFileSync(join(dir, name), `Check: check.a.one\nTime: 2026-11-22T09:00:00Z\nCommit: abc1234\nStamp: abcd1234\nVerdict: pass\nBy: gpt-6.1-sol, OpenAI\n${extra}`);
    rec("20261122T090000Z-check.a.one-aaaa.md", "Performer: robot\n");
    writeFileSync(join(dir, "20261122T090002Z-check.a.one-cccc.md"), "Check: check.a.one\nTime: 2026-11-22T09:00:02Z\nCommit: abc1234\nStamp: abcd1234\nVerdict: not-run\nBy: gpt-6.1-sol, OpenAI\nPerformer: agent\nEvidence: no product\n");
    writeFileSync(join(dir, "20261122T090003Z-check.a.one-dddd.md"), "Check: check.a.one\nTime: 2026-11-22T09:00:03Z\nCommit: abc1234\nStamp: abcd1234\nVerdict: pass\nBy: gpt-6.1-sol, OpenAI\nPerformer: person\n");
    writeFileSync(join(dir, "20261122T090001Z-check.a.one-bbbb.md"), "Check: check.a.one\nTime: 2026-11-22T09:00:01Z\nCommit: abc1234\nStamp: abcd1234\nVerdict: pass\nBy: gpt-6.1-sol, OpenAI\n");
    const { runs: read, malformed } = parseRuns(dir, new Set(["check.a.one"]));
    assert.deepEqual(malformed, [
      "20261122T090000Z-check.a.one-aaaa.md: performer robot is not one of code, model, agent, person",
      "20261122T090002Z-check.a.one-cccc.md: a performer is given on a pass or a fail only, not on not-run",
      "20261122T090003Z-check.a.one-dddd.md: performer person without the evidence that names the person",
    ]);
    assert.deepEqual(read.map((r) => r.file), ["20261122T090001Z-check.a.one-bbbb.md"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.agent-rules.review-path-kinds] reviewPaths pass with a check of review, of run or still manual, and --review lists each", () => {
  inExample(
    (dir) => {
      const r = check(dir);
      assert.doesNotMatch(r.out, /concepts under reviewPaths without/, r.out);
      const rv = check(dir, ["--review", "HEAD"]);
      assert.deepEqual(reviewList(rv.out, "review", "project").sort(), ["check.loan.item-old", "check.loan.renew-explained"], rv.out);
      assert.deepEqual(reviewList(rv.out, "run", "project"), ["check.loan.due-date-run"], rv.out);
    },
    {
      before: (dir) => {
        addCheck(dir, "check.loan.renew-explained", "action.renew", "review");
        addCheck(dir, "check.loan.due-date-run", "field.loan.due-date", "run");
        addCheck(dir, "check.loan.item-old", "edge.loan.item", "manual");
        patch(dir, "verify/overdue.md", "<!-- ont: check.loan.overdue-in-real-time@", "<!-- ont: check.loan.due-date-run, check.loan.overdue-in-real-time@");
        patch(dir, "ont.config.json", '"root": "."', '"root": ".",\n  "reviewPaths": [{ "dir": "data", "concepts": ["action.renew", "field.loan.due-date", "edge.loan.item"] }]');
        mkdirSync(join(dir, "data"), { recursive: true });
        writeFileSync(join(dir, "data/loans.json"), "{}\n");
      },
      after: (dir) => writeFileSync(join(dir, "data/loans.json"), '{ "a": 1 }\n'),
    },
  );
});

test("[check.agent-rules.review-run-listed] a changed guide section lists its check of run, a changed help section anchored to it does not; a changed mockup lists the approach's checks of run of the mockup apart, with their guide", () => {
  inExample(
    (dir) => {
      const r = check(dir, ["--review", "HEAD"]);
      assert.deepEqual(reviewList(r.out, "run", "project"), [OVERDUE], r.out);
      assert.ok(!reviewList(r.out, "review", "project").includes(OVERDUE), r.out);
    },
    { after: (dir) => patch(dir, "verify/overdue.md", "Note the due date", "Write down the due date") },
  );
  // A section of the help, an ordinary doc set, anchored to the same check: its change lists no check of run.
  inExample(
    (dir) => {
      const r = check(dir, ["--review", "HEAD"]);
      assert.match(r.out, /Kinds of artifact: [^\n]*docs/, r.out);
      assert.deepEqual(reviewList(r.out, "run", "project"), [], r.out);
    },
    {
      before: (dir) => appendFileSync(join(dir, "help/borrowing.md"), `\n<!-- ont: ${OVERDUE} -->\n## When a loan is overdue\n\nA loan is overdue the moment its due date passes.\n`),
      after: (dir) => patch(dir, "help/borrowing.md", "the moment its due date passes", "as soon as its due date passes"),
    },
  );
  inExample(
    (dir) => {
      const r = check(dir, ["--review", "HEAD"]);
      const run = reviewList(r.out, "run", "approach");
      assert.deepEqual(run.sort(), ["check.mockup-element.label-is-true", "check.mockup-element.one-plain-mockup"], r.out);
      const review = reviewList(r.out, "review", "approach");
      assert.ok(review.includes("check.mockup-element.fictional-data"), r.out);
      assert.ok(!review.includes("check.mockup-element.label-is-true"), r.out);
      assert.match(r.out, /check\.mockup-element\.label-is-true [^\n]*\n[^\n]*\n {4}\(Mockup element\)\n {4}guide: docs\/run-guide\.md#an-element-does-what-its-label-says/);
    },
    { after: (dir) => patch(dir, "mockup/index.html", "<h2>Desk</h2>", "<h2>Desk </h2>") },
  );
});

// A project with its own copy of the tool, as pin.mjs makes it: the copy's approach.json is the pinned
// catalogue of the approach, and copy.json names the commit it came from.
const withCopy = (fn, { before, after } = {}) =>
  inExample(
    (dir) => fn(dir, join(dir, "tools/oas")),
    {
      before: (dir) => {
        cpSync(TOOLS, join(dir, "tools/oas"), { recursive: true, filter: (src) => !src.startsWith(join(TOOLS, "test")) });
        writeFileSync(join(dir, "tools/oas/copy.json"), JSON.stringify({ commit: "0123456789abcdef0123456789abcdef01234567" }));
        before?.(dir);
      },
      after,
    },
  );

test("[check.agent-rules.review-pin-changed] a changed copy of approach.json lists the approach's check of run whose guide changed, and no other", () => {
  withCopy(
    (dir, copy) => {
      const r = check(dir, ["--review", "HEAD"], copy);
      assert.deepEqual(reviewList(r.out, "run", "approach"), ["check.check.blind-derivation"], r.out);
    },
    {
      after: (dir) => {
        const f = join(dir, "tools/oas/approach.json");
        const a = JSON.parse(readFileSync(f, "utf8"));
        a.checks.find((c) => c.id === "check.check.blind-derivation").guide.hash = "000000000000";
        writeFileSync(f, `${JSON.stringify(a, null, 2)}\n`);
      },
    },
  );
});

test("[check.tool-copy.copy-info] --review links each check of run of the approach to its guide at the commit of copy.json", () => {
  withCopy(
    (dir, copy) => {
      const r = check(dir, ["--review", "HEAD"], copy);
      assert.match(
        r.out,
        /guide: docs\/run-guide\.md#an-element-does-what-its-label-says · https:\/\/github\.com\/epavlenko\/ontology-as-spec\/blob\/0123456789abcdef0123456789abcdef01234567\/docs\/run-guide\.md#an-element-does-what-its-label-says/,
      );
      // In the approach's own repository the guide is the working tree's, with no link.
      const own = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(REPO, "ont.config.json"), "--review", "HEAD"], { encoding: "utf8" }).stdout;
      assert.doesNotMatch(own, /github\.com\/epavlenko\/ontology-as-spec\/blob/);
    },
    { after: (dir) => patch(dir, "mockup/index.html", "<h2>Desk</h2>", "<h2>Desk </h2>") },
  );
});

test("[check.agent-rules.approach-catalogue] approach.json carries the checks of review and run with their proof and guides; the generator fails on a missing section; records of them are read", () => {
  const a = readApproach(readFileSync(join(TOOLS, "approach.json"), "utf8"));
  const catalogue = parseChecks(readFileSync(join(REPO, "checks.md"), "utf8"));
  const want = catalogue.filter((c) => c.proof === "review" || c.proof === "run");
  assert.deepEqual(a.checks.map((c) => [c.id, c.proof]).sort(), want.map((c) => [c.id, c.proof]).sort());
  const guide = readFileSync(join(REPO, "docs/run-guide.md"), "utf8");
  const headings = [...guide.matchAll(/^#{2,3}[ \t]+(.+?)[ \t#]*$/gm)].map((m) => headingAnchor(m[1]));
  for (const c of a.checks.filter((x) => x.proof === "run")) {
    assert.equal(c.guide?.path, "docs/run-guide.md", c.id);
    assert.ok(headings.includes(c.guide.anchor), `${c.id}: #${c.guide.anchor}`);
    assert.match(c.guide.hash, /^[0-9a-f]{12}$/);
  }
  for (const c of a.checks.filter((x) => x.proof === "review")) assert.equal(c.guide, undefined, c.id);
  // The generator, on a copy whose guide has lost a section, names the check and fails.
  const dir = mkdtempSync(join(tmpdir(), "ont-gen-approach-"));
  try {
    for (const f of ["ontology.md", "checks.md", "docs/run-guide.md"]) {
      mkdirSync(join(dir, f, ".."), { recursive: true });
      cpSync(join(REPO, f), join(dir, f));
    }
    const cut = readFileSync(join(dir, "docs/run-guide.md"), "utf8").replace(/<!-- ont: check\.check\.blind-derivation[^>]*-->/, "<!-- ont: -->");
    writeFileSync(join(dir, "docs/run-guide.md"), cut);
    const cfg = JSON.parse(readFileSync(join(REPO, "ont.config.json"), "utf8"));
    writeFileSync(
      join(dir, "ont.config.json"),
      JSON.stringify({ classes: cfg.classes, scoped: cfg.scoped, ontology: "ontology.md", checks: { file: "checks.md" }, approachIds: { out: "approach.json" }, docSets: [{ name: "run", files: ["docs/run-guide.md"], checks: ["run"], scope: "all" }] }),
    );
    const r = spawnSync("node", [join(TOOLS, "gen-approach.mjs"), "--config", join(dir, "ont.config.json")], { encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /check\.check\.blind-derivation: no section of a run guide names it/);
    assert.ok(!existsSync(join(dir, "approach.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // A project's record of a check of run of the approach is read, not refused as unknown.
  inExample((dir) => {
    mkdirSync(join(dir, "verify/runs"), { recursive: true });
    const commit = git(dir, "rev-parse", "--short", "HEAD").stdout.trim();
    writeFileSync(
      join(dir, "verify/runs/20261122T090000Z-check.mockup-element.label-is-true-a1b2.md"),
      `Check: check.mockup-element.label-is-true\nTime: 2026-11-22T09:00:00Z\nCommit: ${commit}\nStamp: abcd1234\nVerdict: pass\nBy: gpt-6.1-sol, OpenAI\nPerformer: agent\n`,
    );
    const r = check(dir);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /verdict records that cannot be read/);
  });
});

test("[check.doc-set.old-manual-guide] a doc set that lists checks manual asks for the checks of run and those still manual, and says to write run", () => {
  inExample(
    (dir) => {
      const r = check(dir);
      assert.equal(r.code, 1, r.out);
      assert.deepEqual(listedUnder(r.out, "ERROR · run and earlier manual checks the verify docs do not explain how to run")?.sort(), ["check.loan.overdue-in-real-time", "check.loan.renew-old"], r.out);
      assert.match(r.out, /info · verify docs list the checks of the earlier proof manual, read as run and manual \(write \["run"\]\) \(1\):\n {2}verify\n/);
    },
    {
      before: (dir) => {
        patch(dir, "ont.config.json", '"checks": [\n        "run"\n      ]', '"checks": [\n        "manual"\n      ]');
        addCheck(dir, "check.loan.renew-old", "action.renew", "manual");
        patch(dir, "verify/overdue.md", "<!-- ont: check.loan.overdue-in-real-time@", "<!-- ont: derived.overdue@");
      },
    },
  );
});

test("[check.doc-set.approach-run-guide] the run guides have a section for each check of run, with the step of the fresh reader where the case needs one", () => {
  const sections = (file) => {
    const text = readFileSync(join(REPO, file), "utf8");
    const anchors = parseAnchors(text);
    return new Map(anchors.flatMap((a, i) => a.refs.map((r) => [r.id, text.slice(a.index, anchors[i + 1]?.index)])));
  };
  const approach = sections("docs/run-guide.md");
  for (const c of parseChecks(readFileSync(join(REPO, "checks.md"), "utf8")).filter((x) => x.proof === "run")) assert.ok(approach.has(c.id), c.id);
  const fresh = (s) => /\*\*Fresh reader\.\*\* Give a fresh reader, a model without context, /.test(s);
  assert.ok(fresh(approach.get("check.check.blind-derivation")));
  assert.ok(fresh(approach.get("check.doc-section.guide-runs-check")));
  assert.ok(fresh(sections("example/verify/refusal.md").get("check.screens.refusal-understandable")));
  assert.ok(fresh(sections("templates/verify/close.md").get("check.thing.close-is-clear")));
  assert.ok(!fresh(approach.get("check.product-release.verified-by-reviewer")), "a release is verified by its command, with no reader");
});

// The order of an update (rule.tool-before-files): the tool before the proofs review and run, at the
// commit this change started from, and the tool after.
const BEFORE = "b2394bdb3667469a5416a7ee75ea0b92b08090c3";
test("[check.tool-copy.tool-before-files] the earlier tool reads the earlier files only; the new tool reads both, naming what to move", (t) => {
  if (git(REPO, "cat-file", "-e", `${BEFORE}^{commit}`).status !== 0) {
    t.skip(`this clone does not have ${BEFORE}, the commit of the earlier tool`);
    return;
  }
  const root = mkdtempSync(join(tmpdir(), "ont-before-files-"));
  try {
    // The earlier tool and the earlier example, from that commit; the moved example from the working tree.
    const archive = (path, to) => {
      mkdirSync(to, { recursive: true });
      const tar = spawnSync("git", ["-C", REPO, "archive", BEFORE, path], { env: ENV, maxBuffer: 1 << 28 });
      assert.equal(tar.status, 0, String(tar.stderr));
      assert.equal(spawnSync("tar", ["-x", "-C", to], { input: tar.stdout }).status, 0);
    };
    archive("tools/ont-check", join(root, "old"));
    archive("example", join(root, "earlier"));
    cpSync(EXAMPLE, join(root, "moved", "example"), { recursive: true });
    for (const d of ["earlier", "moved"]) {
      rmSync(join(root, d, "example", "releases"), { recursive: true, force: true });
      git(join(root, d), "init", "-q", "-b", "main");
      git(join(root, d), "add", "-A");
      git(join(root, d), "commit", "-q", "-m", "base");
    }
    const run = (tool, d) => check(join(root, d, "example"), [], tool);
    const oldTool = join(root, "old", "tools/ont-check");
    const earlier = readFileSync(join(root, "earlier", "example", "checks.md"), "utf8");
    assert.match(earlier, /\| manual +\|/, "the earlier example keeps the proof manual");
    const a = run(oldTool, "earlier");
    assert.equal(a.code, 0, a.out);
    const b = run(TOOLS, "earlier");
    assert.equal(b.code, 0, b.out);
    assert.match(b.out, /checks whose proof is the earlier manual, read as before/);
    assert.match(b.out, /manualRuns: write verdicts/);
    assert.match(b.out, /list the checks of the earlier proof manual, read as run and manual/);
    const c = run(TOOLS, "moved");
    assert.equal(c.code, 0, c.out);
    assert.doesNotMatch(c.out, /earlier (manual|version)/);
    const d = run(oldTool, "moved");
    assert.notEqual(d.code, 0, d.out);
    assert.match(d.out, /malformed checks[^\n]*\n {2}check\.loan\.overdue-in-real-time/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
