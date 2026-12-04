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
// A record of a judged run, which names a commit of this repository's history: copies of the example leave it
// out, as the records of releases, so that such records on main break no copy (D-261).
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));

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
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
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
// past audit the tool's tests replay, and the data of this test's own closed lists.
const TEXT_ROOTS = [
  "README.md", "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "ontology.md", "checks.md", "ont.config.json", "package.json",
  ".github", ".githooks", "docs", "example", "templates", "skills", "contracts", "tools/ont-check",
];
const TEXT_SKIP = new Set(["example/decisions.md", "templates/decisions.md", "tools/ont-check/test/audit-selection.json", "tools/ont-check/test/review-run-places.json"]);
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
// The words of a source (D-242): read by its tokens, never line by line, so that no form of a string
// or a comment escapes the reader. Each comment, a run of line comments joined and a block comment whole,
// and each string, a template literal whole across its lines with each ${…} as written, a string a
// backslash continues, and strings a + joins read as one, a value between them kept as ${…}; in a test
// file its comments and the titles of its tests, since its other strings are the data it feeds the tool.
// Each is [the line it starts on, its text, its spaces made one].
// The words of a JavaScript source, read by its tokens: each comment, a run of line comments joined,
// and each string, a template literal whole across its lines and strings a + joins read as one.
const KEYWORD_BEFORE_REGEX = new Set(["return", "typeof", "case", "in", "of", "new", "delete", "void", "throw", "else", "yield", "await", "do", "instanceof"]);
const unescape = (s) => s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r?\n|.)/g, (_, c) => {
  if (c === "n" || c === "t" || c === "r" || /^\r?\n$/.test(c)) return c.length > 1 || c === "\n" ? "" : " ";
  if (c[0] === "u" && c.length > 1) return String.fromCodePoint(parseInt(c.replace(/[u{}]/g, ""), 16));
  if (c[0] === "x" && c.length === 3) return String.fromCharCode(parseInt(c.slice(1), 16));
  return c;
});
const jsTokens = (src) => {
  const toks = [];
  let i = 0;
  let line = 1;
  const n = src.length;
  const adv = (to) => {
    for (let k = i; k < to; k++) if (src[k] === "\n") line++;
    i = to;
  };
  const prevSig = () => {
    for (let k = toks.length - 1; k >= 0; k--) if (toks[k].type !== "comment") return toks[k];
    return null;
  };
  if (src.startsWith("#!")) adv(src.indexOf("\n") < 0 ? n : src.indexOf("\n"));
  while (i < n) {
    const c = src[i];
    const start = line;
    if (/\s/.test(c)) { adv(i + 1); continue; }
    if (c === "/" && src[i + 1] === "/") {
      const e = src.indexOf("\n", i);
      const to = e < 0 ? n : e;
      toks.push({ type: "comment", block: false, value: src.slice(i + 2, to), line: start, end: start });
      adv(to);
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const e = src.indexOf("*/", i + 2);
      const to = e < 0 ? n : e + 2;
      const value = src.slice(i + 2, e < 0 ? n : e);
      adv(to);
      toks.push({ type: "comment", block: true, value, line: start, end: line });
      continue;
    }
    if (c === '"' || c === "'") {
      let k = i + 1;
      while (k < n && src[k] !== c) k += src[k] === "\\" ? 2 : 1;
      const raw = src.slice(i + 1, k);
      adv(Math.min(k + 1, n));
      toks.push({ type: "string", value: unescape(raw), line: start });
      continue;
    }
    if (c === "`") {
      // A template literal: its text whole, each ${…} kept as written, nested templates included.
      let k = i + 1;
      let out = "";
      while (k < n && src[k] !== "`") {
        if (src[k] === "\\") { out += unescape(src.slice(k, k + 2)); k += 2; continue; }
        if (src[k] === "$" && src[k + 1] === "{") {
          let depth = 0;
          let m = k + 1;
          for (; m < n; m++) {
            const ch = src[m];
            if (ch === "{") depth++;
            else if (ch === "}") { depth--; if (depth === 0) break; }
            else if (ch === "`" || ch === '"' || ch === "'") {
              const q = ch;
              m++;
              while (m < n && src[m] !== q) {
                if (src[m] === "\\") m++;
                else if (q === "`" && src[m] === "$" && src[m + 1] === "{") {
                  let d = 0;
                  for (; m < n; m++) { if (src[m] === "{") d++; else if (src[m] === "}") { d--; if (d === 0) break; } }
                }
                m++;
              }
            }
          }
          out += src.slice(k, m + 1);
          k = m + 1;
          continue;
        }
        out += src[k];
        k++;
      }
      adv(Math.min(k + 1, n));
      toks.push({ type: "string", template: true, value: out, line: start });
      continue;
    }
    if (c === "/") {
      const p = prevSig();
      const regex = !p || (p.type === "punct" && !/^[)\]}]$/.test(p.value)) || (p.type === "word" && KEYWORD_BEFORE_REGEX.has(p.value));
      if (regex) {
        let k = i + 1;
        let cls = false;
        while (k < n && src[k] !== "\n") {
          if (src[k] === "\\") { k += 2; continue; }
          if (src[k] === "[") cls = true;
          else if (src[k] === "]") cls = false;
          else if (src[k] === "/" && !cls) break;
          k++;
        }
        k++;
        while (k < n && /[a-z]/i.test(src[k])) k++;
        toks.push({ type: "regex", value: src.slice(i, k), line: start });
        adv(k);
        continue;
      }
    }
    if (/[\w$]/.test(c)) {
      let k = i;
      while (k < n && /[\w$]/.test(src[k])) k++;
      toks.push({ type: "word", value: src.slice(i, k), line: start });
      adv(k);
      continue;
    }
    toks.push({ type: "punct", value: c, line: start });
    adv(i + 1);
  }
  return toks;
};

const TITLE_CALL = new Set(["test", "it", "describe", "suite", "checkTest", "plainTest", "customTest", "compareTest"]);
const squash = (s) => s.replace(/\s+/g, " ").trim();
const jsParagraphs = (src, { test = false } = {}) => {
  const toks = jsTokens(src);
  const out = [];
  let run = null;
  const flush = () => {
    if (run && run[1]) out.push([run[0], squash(run[1])]);
    run = null;
  };
  let lastCommentEnd = -1;
  const sig = [];
  toks.forEach((t, idx) => {
    if (t.type !== "comment") {
      flush();
      sig.push(idx);
      return;
    }
    const lines = t.block ? t.value.split("\n").map((l) => l.replace(/^\s*\*+(?!\/)\s?/, "")) : [t.value.replace(/^\/+\s?/, "")];
    let at = t.line;
    if (t.block || run === null || t.line !== lastCommentEnd + 1) flush();
    for (const l of lines) {
      const x = l.trim();
      if (!x) flush();
      else if (run) run[1] += ` ${x}`;
      else run = [at, x];
      at++;
    }
    if (t.block) flush();
    lastCommentEnd = t.end;
  });
  flush();
  // Strings, a chain a + joins read as one, an operand between kept as ${…}.
  const S = toks.filter((t) => t.type !== "comment");
  const used = new Set();
  for (let k = 0; k < S.length; k++) {
    if (S[k].type !== "string" || used.has(k)) continue;
    if (test) {
      const callee = S[k - 2];
      if (!(S[k - 1]?.value === "(" && callee?.type === "word" && TITLE_CALL.has(callee.value))) continue;
    }
    let text = S[k].value;
    let m = k;
    while (S[m + 1]?.value === "+") {
      let j = m + 2;
      if (S[j]?.type === "string") { text += S[j].value; used.add(j); m = j; continue; }
      // An operand: words, dots and balanced brackets up to the next + or the end of the expression.
      let depth = 0;
      let operand = "";
      for (; j < S.length; j++) {
        const v = S[j].value;
        if (depth === 0 && (v === "+" || v === "," || v === ";" || v === ")" || v === "]" || v === "}" || v === ":" || v === "?")) break;
        if (v === "(" || v === "[" || v === "{") depth++;
        if (v === ")" || v === "]" || v === "}") depth--;
        if (S[j].type === "string") { operand = null; break; }
        operand += v;
      }
      if (operand === null || !operand) break;
      text += "${" + operand + "}";
      m = j - 1;
    }
    out.push([S[k].line, squash(text)]);
  }
  return out.filter(([, p]) => p).sort((a, b) => a[0] - b[0]);
};
// The words of a script or a workflow that is no JavaScript: each line of it whole.
const lineParagraphs = (text) => text.split("\n").map((l, i) => [i + 1, l.trim()]).filter(([, l]) => l);
// The paragraphs of a text as [where, paragraph]: a JSON file gives every string value, read as Markdown
// and placed by its path, since a generator copies it into a page; a page gives its Markdown paragraphs;
// a source its comments and strings, a test file its comments and titles, a script or a workflow its lines.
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
  const paragraphs = /\.(md|html|txt)$/.test(rel)
    ? markdownParagraphs(text)
    : /\.(mjs|js)$/.test(rel)
      ? jsParagraphs(text, { test: /\.test\.mjs$/.test(rel) })
      : lineParagraphs(text);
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
// Class B, and every other sentence (D-242): no sentence is selected, by a word, a phrase or a place.
// Every sentence of every text passes only as a place of a closed list, by its file and its text or the
// hash of its text, or in the one closed form that names the working product, the mockup and blind as a
// choice, closed over the whole sentence (narrow round 3 of the review of the result): its beginning, all
// before the first of the three, a place of the closed list of beginnings by its file and its words; then
// the three, each named once, joined by nothing but on, in, the, a, or, and and commas; after them
// nothing, or that a person may carry it out where the project chooses so. A beginning no list holds, one
// that gives a kind in other words or puts the three aside for another place included, is not of that form.
const WAY = /\bworking product\b|\bproduct\b|\bmockup\b|\bblind\b/gi;
const THREE_TAIL = /^(?:,?\s*or by a person where the project chooses(?: so)?)?\s*[.;:]?$/i;
// The beginning of a sentence in the form of the three, without the on, in, the or a that lead to the first of
// them, so that one beginning holds the three in any order; or null when its middle or its tail is of no such form.
const threeBeginning = (x) => {
  const ways = [...x.matchAll(WAY)];
  const count = (re) => ways.filter((m) => re.test(m[0])).length;
  if (ways.length !== 3 || count(/^working product$/i) !== 1 || count(/^mockup$/i) !== 1 || count(/^blind$/i) !== 1) return null;
  const from = ways[0].index;
  const to = ways[2].index + ways[2][0].length;
  const glue = x.slice(from, to).replace(WAY, " ").replace(/\b(?:on|in|the|a|or|and)\b|,/gi, " ").trim();
  return !glue && THREE_TAIL.test(x.slice(to).trim()) ? x.slice(0, from).replace(/(?:\b(?:on|in|the|a)\s+)+$/i, "") : null;
};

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
const THREE = "a beginning read when it entered the list: before the three as the one choice of where a check of run is carried out, it gives no check or record a kind other than auto, judged, review and run, and puts none of the three aside for another place";
// The closed lists are data apart, in review-run-places.json, each place with the name of its reason above, and the
// list by hashes: kept as code, the files they name would read as modules this test names, and the narrowed report
// would run it for an edit of each of them.
const PLACES = JSON.parse(readFileSync(new URL("./review-run-places.json", import.meta.url), "utf8"));
const WHY = { EARLIER, OLD_TEST, OLD_ROW, OLD_CODE, OWN, IDS_KEEP, OTHER_PROOF, OWN_CHECK, NO_WAY, THREE };
const withWhy = (list) => list.map(([files, text, why]) => [files, text, WHY[why]]);
const MANUAL_PLACES = withWhy(PLACES.manual);
const REFERENCE_PLACES = withWhy(PLACES.reference);
const RUN_PLACES = withWhy(PLACES.run);
const THREE_PLACES = withWhy(PLACES.three);
// The sentences the texts held when the selection was widened to every sentence of a check's proof, kind
// or performer and every sentence of a paragraph about a check of run (D-242, round 1 of the review of the
// result of task enforcement-review-run-wording), by file and hash. Each was read then: none gives a check
// or a record a kind other than auto, judged, review and run, and none says a check of run is carried out
// elsewhere than on the working product, in the mockup or blind, or excludes one of them. A sentence
// changed or added leaves this list and is refused until a reviewer reads it in the diff of this file.
const SEEN = "a sentence read when it entered the list: it gives no check or record a kind other than auto, judged, review and run, takes no value of the proof by a reference, and names no place of a run other than the three, excluding none of them";
const seenSentences = () => Object.fromEntries(Object.entries(PLACES.seen).map(([file, hashes]) => [file, hashes.join(" ")]));
const placesOf = (list) => list.map(([files, text, why]) => ({ files: [files].flat(), text, why }));
// A place may also be a sentence by its hash (D-242): the first ten hexadecimal digits of the SHA-256 of
// its text. A list by hashes is an object of files, each with its hashes, one to a line.
const sentenceHash = (x) => createHash("sha256").update(x).digest("hex").slice(0, 10);
const hashPlacesOf = (byFile, why) => Object.entries(byFile).flatMap(([file, hashes]) => hashes.split(/\s+/).filter(Boolean).map((hash) => ({ files: [file], hash, why })));
const placeKey = (f, p) => `${f}\u0000${p.text ?? p.hash}`;
const indexOf = (places) => {
  const index = new Map();
  for (const p of places) for (const f of p.files) index.set(p.text === undefined ? `${f}\u0000#${p.hash}` : `${f}\u0000=${p.text}`, p);
  return (rel, x) => index.get(`${rel}\u0000=${x}`) ?? index.get(`${rel}\u0000#${sentenceHash(x)}`);
};
const NO_LISTS = { manual: [], places: [], sentences: [], three: [] };
// The place of the closed list of beginnings that a sentence in the form of the three takes in a file, or none.
const threePlaceOf = (places) => {
  const place = indexOf(places);
  return (rel, x) => {
    const b = threeBeginning(x);
    return b === null ? undefined : place(rel, b);
  };
};

// What the class finds in the texts (D-242): each sentence, of every text, that is neither a place of the
// lists nor of the one form of the three, with its file and line and the entry that would list it, and
// each place of the lists no text holds. A sentence that holds the earlier proof's word passes only as a
// place of MANUAL_PLACES, with its reason; any other, as a place of REFERENCE_PLACES or RUN_PLACES with its reason,
// or of the list by hashes, read when it entered the list, or in the form of the three after a beginning of
// THREE_PLACES.
const wordingFound = (
  texts,
  {
    manual = placesOf(MANUAL_PLACES),
    places = [...placesOf(REFERENCE_PLACES), ...placesOf(RUN_PLACES)],
    sentences = hashPlacesOf(seenSentences(), SEEN),
    three = placesOf(THREE_PLACES),
  } = {},
) => {
  const found = { manual: [], sentence: [], unplaced: [] };
  const seen = new Set();
  const manualPlace = indexOf(manual);
  const otherPlace = indexOf([...places, ...sentences]);
  const threePlace = threePlaceOf(three);
  for (const [rel, text] of texts) {
    for (const [at, p] of paragraphsOf(rel, text)) {
      for (const x of sentencesOf(p)) {
        const isManual = manualIn(x);
        const place = isManual ? manualPlace(rel, x) : (otherPlace(rel, x) ?? threePlace(rel, x));
        if (place) seen.add(placeKey(rel, place));
        else if (isManual) found.manual.push(`${at}: the earlier proof manual: ${x} [to list it in MANUAL_PLACES with its reason: ${rel}]`);
        else found.sentence.push(`${at}: a sentence outside the closed list: ${x} [to list it: ${rel} ${sentenceHash(x)}]`);
      }
    }
  }
  const rels = new Set(texts.map(([rel]) => rel));
  for (const p of [...manual, ...places, ...sentences, ...three]) for (const f of p.files) if (rels.has(f) && !seen.has(placeKey(f, p))) found.unplaced.push(`${f}: ${p.text ?? p.hash}`);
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
// The files placesFor writes, and the lists that hold one beginning of the form of the three in each of them.
const PLACE_FILES = ["docs/page.md", "ont.config.json", "tools/ont-check/tool.mjs", "tools/ont-check/test/x.test.mjs"];
const beginningListed = (sentence) => ({ ...NO_LISTS, three: [{ files: PLACE_FILES, text: threeBeginning(sentence), why: THREE }] });
const found = (texts, kind, lists = NO_LISTS) => wordingFound(texts, lists)[kind];
// What a place refuses but its own frame: the intro of the configuration and the step before a page.
const FRAME = /: (?:Intro\.|## Update the format|1\. The earlier catalogue writes)/;
const refusedIn = (texts, lists = NO_LISTS) => Object.entries(wordingFound(texts, lists)).filter(([k]) => k !== "unplaced").flatMap(([, v]) => v).filter((x) => !FRAME.test(x));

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
  assert.deepEqual(
    found([["page.md", "- the last word is in a list\n- check of run is carried out on the product, in the next item\n"]], "sentence").map((x) => x.split(":")[0] + ":" + x.split(":")[1]),
    ["page.md:1", "page.md:2"],
  );
  // A test file gives its titles and comments, not the data it feeds the tool.
  const test = found([["tools/ont-check/test/x.test.mjs", '// A comment.\ntest("a title", () => patch(dir, "| run |", "| manual |"));\n']], "sentence");
  assert.deepEqual(found([["tools/ont-check/test/x.test.mjs", 'test("a title", () => patch(dir, "| run |", "| manual |"));\n']], "manual"), []);
  assert.deepEqual(test.map((x) => x.split(": ")[2].replace(/ \[to list it$/, "")), ["A comment.", "a title"]);
});

// What the class finds in the texts of the approach, read once for the tests that ask.
let approachFound;
const foundInApproach = () => (approachFound ??= wordingFound(approachTexts()));
test("[check.check.no-manual-left] no text of the approach names manual as a kind of check or of a verdict record outside its history, in any wording, read by paragraphs", () => {
  const f = foundInApproach();
  assert.deepEqual(f.manual, []);
  assert.deepEqual(f.sentence, []);
});

test("[check.check.no-manual-left] every text that says what a check of run is names the working product, the mockup and blind, in any wording, read by paragraphs", () => {
  // No sentence is selected: every one of every text passes as a place of a list or in the form of the
  // three, and the definitions written in that form pass by it.
  const sentences = approachTexts().flatMap(([rel, text]) => paragraphsOf(rel, text).flatMap(([, p]) => sentencesOf(p)));
  assert.ok(sentences.length >= 20000, `only ${sentences.length} sentences are read`);
  const inForm = threePlaceOf(placesOf(THREE_PLACES));
  const inThree = approachTexts().flatMap(([rel, text]) => paragraphsOf(rel, text).flatMap(([, p]) => sentencesOf(p).filter((x) => inForm(rel, x))));
  assert.ok(inThree.length >= 3, "no definition of run passes in the form of the three");
  assert.deepEqual(foundInApproach().sentence, []);
});

// The narrowed report of the audit sweep runs a file of the suite when its code names an edited file as a module,
// by a string that ends with its name (D-216), so a list of places kept as code here would select this file for
// an edit of every file it lists, and a fixture's edit of such a file would then be judged by the closed list of
// the repository (the red CI of round 2 of the review of the result). The lists are data apart; the code names
// only the modules it imports, runs or edits in a copy and the files whose reading it asserts.
// The files of the example its cases edit in their copies, library.mjs, cli.test.mjs and adapter.mjs, are named as their code is,
// and manual-runs.test.mjs as a name the rename kept, in the text of a case.
const NAMED_AS_CODE = new Set(["docs.mjs", "lib.mjs", "manual-runs.mjs", "gen-approach.mjs", "ont-check.mjs", "tasks.mjs", "review-run.test.mjs", "library.mjs", "cli.test.mjs", "adapter.mjs", "manual-runs.test.mjs"]);
test("the code of the test of the words of review and run names as a module only what it imports, runs, edits in a copy or asserts it reads, never a file of its closed lists", () => {
  const files = new Set();
  const walk = (rel) => {
    const path = join(REPO, rel);
    if (rel.split("/").includes("node_modules")) return;
    if (statSync(path).isDirectory()) for (const e of readdirSync(path)) walk(`${rel}/${e}`);
    else if (/\.(mjs|js)$/.test(rel)) files.add(rel.split("/").at(-1));
  };
  for (const root of ["tools/ont-check", "example", "templates"]) walk(root);
  const source = readFileSync(fileURLToPath(import.meta.url), "utf8");
  const named = new Set();
  for (const t of jsTokens(source)) {
    if (t.type !== "string") continue;
    for (const f of files) if (new RegExp(`(?:^|[/"'\`])${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|["'\`])`).test(t.value)) named.add(f);
  }
  assert.deepEqual([...named].filter((f) => !NAMED_AS_CODE.has(f)).sort(), []);
});

test("[check.check.no-manual-left] a place of the closed lists that no text holds is an error, and a changed sentence leaves its place", () => {
  assert.deepEqual(foundInApproach().unplaced, []);
  const lists = { ...NO_LISTS, manual: [{ files: ["docs/page.md"], text: "A check still manual is read as review.", why: EARLIER }] };
  assert.deepEqual(wordingFound([["docs/page.md", "Intro.\n\nA check still manual is read as review.\n"]], lists).manual, []);
  const changed = wordingFound([["docs/page.md", "Intro.\n\nA check still manual is read as a review.\n"]], lists);
  assert.equal(changed.manual.length, 1);
  assert.deepEqual(changed.unplaced, ["docs/page.md: A check still manual is read as review."]);
  // A place by its hash: the sentence it hashes passes, a changed one is refused with the entry that
  // would list it, and the hash no text holds any more is an error.
  const sentence = "The proof of a check is review.";
  const byHash = { ...NO_LISTS, sentences: [{ files: ["docs/page.md"], hash: sentenceHash(sentence), why: SEEN }] };
  assert.deepEqual(wordingFound([["docs/page.md", `${sentence}\n`]], byHash).sentence, []);
  const edited = wordingFound([["docs/page.md", "The proof of a check is by hand.\n"]], byHash);
  assert.equal(edited.sentence.length, 1);
  assert.match(edited.sentence[0], new RegExp(`\\[to list it: docs/page\\.md ${sentenceHash("The proof of a check is by hand.")}\\]$`));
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
      const refused = refusedIn(texts);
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
  for (const v of pass) for (const [where, texts] of placesFor(v)) assert.deepEqual(found(texts, "manual"), [], `${where}: ${v}`);
  // A sentence that names a value is no longer passed for naming it: outside the lists it is refused
  // whatever it says, and passes as a place of the list; the form of the three passes after a beginning of its list.
  for (const v of ["Write `review` in the proof column for checks a reviewer reads.", "Keep the proof `review` for checks a reviewer reads in the diff."]) {
    for (const [where, texts] of placesFor(v)) {
      assert.deepEqual(found(texts, "manual"), [], `${where}: ${v}`);
      assert.deepEqual(refusedIn(texts).map((x) => x.split(": ").slice(2).join(": ").replace(/ \[to list it: .*$/, "")), [v], `${where}: ${v}`);
    }
    assert.deepEqual(found([["docs/page.md", `${v}\n`]], "sentence", { ...NO_LISTS, sentences: [{ files: ["docs/page.md"], hash: sentenceHash(v), why: SEEN }] }), []);
  }
  const three = "Keep the proof `run` for checks an agent carries out on the working product, in the mockup or blind.";
  for (const [where, texts] of placesFor(three)) assert.deepEqual(refusedIn(texts, beginningListed(three)), [], `${where}: ${three}`);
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
      const f = refusedIn(texts);
      assert.ok(f.length >= 1, `not refused, ${where}: ${v}`);
      assert.match(f[0], /^(?:docs\/page\.md:\d+|ont\.config\.json#references\.0\.intro(?::\d+)?|tools\/ont-check\/(?:test\/x\.test\.mjs|tool\.mjs):\d+): /, f[0]);
    }
  }
  const pass = [
    "A check of run is carried out on the working product, in the mockup or blind.",
    "A check of run is carried out blind, in the mockup or on the working product, or by a person where the project chooses so.",
    "An agent carries a check of run out in the mockup, blind or on the working product.",
  ];
  for (const v of pass) for (const [where, texts] of placesFor(v)) assert.deepEqual(refusedIn(texts, beginningListed(v)), [], `${where}: ${v}`);
  // Any other sentence about a check of run, one that names no place included, passes only as a place of
  // the list: the selection does not tell a place from no place.
  const other = "A check of run is given its verdict by the reviewer of the change.";
  assert.equal(found([["docs/page.md", `${other}\n`]], "sentence").length, 1);
  assert.deepEqual(found([["docs/page.md", `${other}\n`]], "sentence", { ...NO_LISTS, places: [{ files: ["docs/page.md"], text: other, why: NO_WAY }] }), []);
  // A section of a guide that says it is about its own checks passes as a place of the list.
  const own = "This section is about its own check only: carry out the check of run of the overdue loan on the desk's screen of the mockup.";
  assert.equal(found([["docs/page.md", `${own}\n`]], "sentence").length, 1);
  assert.deepEqual(found([["docs/page.md", `${own}\n`]], "sentence", { ...NO_LISTS, places: [{ files: ["docs/page.md"], text: own, why: OWN_CHECK }] }), []);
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
      const refused = refusedIn(texts);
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
      const f = refusedIn(texts);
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
      const refused = refusedIn(texts);
      assert.ok(refused.some((x) => x.includes(v)), `not refused, ${where}: ${v}`);
    }
  }
});
test("[check.check.run-ways-named] each wording of round 2 that says where a check of run is carried out in other words is refused with every list empty, in every place", () => {
  for (const [v, by] of ROUND_2_RUN) {
    if (!by) assert.doesNotMatch(v, ROUND_2_WORDS, `a paraphrase of this test holds a word of the selection before round 2: ${v}`);
    for (const [where, texts] of placesFor(v)) {
      const refused = refusedIn(texts);
      assert.ok(refused.some((x) => x.includes(v)), `not refused, ${where}: ${v}`);
    }
  }
});
test("[check.check.no-manual-left] a message or a comment of the tool written across lines, in any form of a string or a comment, is read whole and refused with every list empty", () => {
  for (const [form, source, words] of ROUND_2_CODE) {
    const refused = refusedIn([["tools/ont-check/tool.mjs", source]]);
    assert.ok(refused.some((x) => x.includes(words)), `not refused, ${form}: ${JSON.stringify(source)}`);
    assert.ok(refused.every((x) => /^tools\/ont-check\/tool\.mjs:\d+: /.test(x)), refused.join("\n"));
  }
});

// The class of the narrow round 3 of the review of the result: a sentence that ends in the three named as a
// choice, and before them gives a check the earlier kind in other words or by a reference to a step, or puts
// the three aside for another place. The first three beginnings are the reviewer's probes, the rest this
// test's own. The form of the three is closed over the whole sentence: its beginning passes only as a place
// of a closed list, by its file and its words, so with every list empty no beginning passes, whatever it says.
const ROUND_3_BEGINNINGS = [
  "Checks assessed from the diff have the kind by-hand, while run checks execute ",
  "Checks assessed from the diff retain the label shown in step 2, while run checks execute ",
  "A check of run is performed against staging rather than ",
  "A check of run is performed against staging as opposed to ",
  "A check of run goes to the live site in place of running ",
  "Record a reviewer's verdict under the legacy label, and carry a check of run out ",
  "Assertions settled from the change are operator-confirmed, and executed ones happen ",
  "A check of run is carried out ",
  "",
];
const ROUND_3_WAYS = ["on the working product, in the mockup or blind.", "in the mockup, blind or on the working product, or by a person where the project chooses so."];
test("[check.check.run-ways-named] a sentence that ends in the three as a choice passes only by a beginning of the closed list: with every list empty, each beginning of round 3 is refused in every place", () => {
  for (const b of ROUND_3_BEGINNINGS) {
    for (const w of ROUND_3_WAYS) {
      const v = `${b}${w}`.replace(/^./, (c) => c.toUpperCase());
      for (const [where, texts] of placesFor(v)) assert.ok(refusedIn(texts).length >= 1, `not refused, ${where}: ${v}`);
    }
  }
});
test("[check.check.run-ways-named] a beginning of the closed list passes in its files only, word for word: each beginning that adds, drops, changes or follows a word of it is refused", () => {
  const listed = "A check of run is carried out ";
  const lists = { ...NO_LISTS, three: [{ files: PLACE_FILES, text: listed, why: THREE }] };
  const edits = [
    `Checks assessed from the diff have the kind by-hand, while ${listed.toLowerCase()}`,
    `Checks assessed from the diff retain the label shown in step 2, and ${listed.toLowerCase()}`,
    "A check of run is carried out against staging rather than ",
    "A check of run is carried out against staging instead of ",
    "A check of run is out ",
    "A check of run is sometimes carried out ",
    "A check of review is carried out ",
  ];
  for (const w of ROUND_3_WAYS) {
    for (const [where, texts] of placesFor(`${listed}${w}`)) assert.deepEqual(refusedIn(texts, lists), [], `${where}: ${listed}${w}`);
    for (const e of edits) {
      const v = `${e}${w}`.replace(/^./, (c) => c.toUpperCase());
      for (const [where, texts] of placesFor(v)) assert.ok(refusedIn(texts, lists).length >= 1, `not refused, ${where}: ${v}`);
    }
    // A beginning listed for another file does not pass in this one.
    const other = { ...NO_LISTS, three: [{ files: ["docs/other.md"], text: listed, why: THREE }] };
    assert.ok(refusedIn([["docs/page.md", `${listed}${w}\n`]], other).length >= 1, `passed by another file's beginning: ${listed}${w}`);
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
    // The earlier adapter cites D-101 of the approach's log, which the example's log lacks: since D-270 a reference
    // in code resolves in the project's own log, so the fixture drops it, as the adapter of the working tree does.
    const adapter = join(root, "earlier", "example", "app", "adapter.mjs");
    writeFileSync(adapter, readFileSync(adapter, "utf8").replace("(rule.trace-runs-on-code, D-101):", "(rule.trace-runs-on-code):"));
    cpSync(EXAMPLE, join(root, "moved", "example"), { recursive: true, filter: (src) => !judgedRecord(src) });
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


