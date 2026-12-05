// The class of ticket #25, "a test file keeps every copy of the repository until it ends": each temporary
// directory a case of the approach's own tests makes is removed as soon as that case ends, never only in one
// after() at the end of its file. The helper of the scopes, temps.mjs, is run on a small file of its own; every
// other file of this directory is read, not run, since the files of the class are those too heavy to run whole.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = fileURLToPath(new URL("./", import.meta.url));
const HELPER = join(DIR, "temps.mjs");
const OWN = new Set(["temps.mjs", "test-copies.test.mjs"]);
const FILES = readdirSync(DIR)
  .filter((f) => f.endsWith(".mjs") && !OWN.has(f))
  .sort();
const read = (f) => readFileSync(join(DIR, f), "utf8");

// The top-level statements of a file, each with the line it starts on: a statement starts on a line with no
// indentation that does not close one.
function statements(text) {
  const out = [];
  text.split("\n").forEach((l, i) => {
    if (l && !/^[\s})\]]/.test(l) && !l.startsWith("//")) out.push({ line: i + 1, text: l });
    else if (out.length) out.at(-1).text += `\n${l}`;
  });
  return out;
}
const removesInCase = (s) => /\brmSync\(/.test(s) && (/\bfinally\b/.test(s) || /\bt\.after\(/.test(s));
// The name a top-level statement defines as a function, if it does.
const defined = (s) => s.match(/^(?:export )?(?:const|let) (\w+) = (?:async )?(?:\([^)]*\)|\w+) =>/)?.[1] ?? s.match(/^(?:export )?(?:async )?function (\w+)\(/)?.[1] ?? null;
const code = (s) => s.replace(/^\s*\/\/.*$/gm, "");

// The work done under shared() of temps.mjs, outside any case, by file: each a cache that several cases read, whose
// directories stay until the file ends.
const SHARED = {
  "adoption.test.mjs": ["the file of an answer \"yes\" every case reads", "the clone of the approach every adoption copies", "the project the templates make, once for each way it starts, each case copies"],
  "audit-rows.audit.mjs": ["the file of the statement every case reads", "the copy of the repository with an approved statement every copy of the pass starts from", "each run kept for its content, which other cases read, the directory of a report among them"],
  "config-narrowing.test.mjs": ["the file of an answer \"yes\" every case reads"],
  "config-release.test.mjs": ["the file of an answer \"yes\" every case reads", "the base of releases every copy of main starts from"],
  "decision-gates.test.mjs": ["the file of an answer \"yes\" every case reads", "the copy with an approved statement each case copies"],
  "gate-proof-off-pr.test.mjs": ["the merged task each case copies"],
  "gates.test.mjs": ["the trimmed copy of the root's tree, reset after each run"],
  "prose-gates.test.mjs": ["the copy of the root's tree every case of the review of text reads, made in before()"],
  "rules-spend.test.mjs": ["the file of an answer \"yes\" every case reads", "the copy with an approved statement each case copies", "the copy after two full rounds each case copies"],
  "run-evidence.test.mjs": ["the file of an answer \"yes\" every case reads", "the approved task, by whether its list holds the check of run, each case copies"],
  "statement-approval.test.mjs": ["the file of an answer \"yes\" every case reads", "the base with the permission to publish each case copies"],
  "task-state.test.mjs": ["the file of an answer \"yes\" every case reads", "the copy with an approved statement each case copies"],
  "tasks.test.mjs": ["the repository of three commits every record names"],
  "verdicts-gate.test.mjs": ["the file of an answer \"yes\" every case reads", "the copy with an approved statement, by its options, each case copies", "the copy after the narrow round, by its options, each case copies", "the clock module every run of a writer imports"],
};
// The makers of copies of the repository: a caller of one outside a case, in a run kept for its content, drops the
// copy itself when done.
const MAKERS = ["copyOfRoot", "toolTree", "chain"];

// What the reading of a test file finds against the class: each line a place where a directory of a case may live
// until the file ends.
function copyProblems(f, text) {
  const problems = [];
  {
    const all = statements(text).map((s) => ({ ...s, code: code(s.text), name: defined(s.text) }));
    // A helper that makes a directory by hand is held when each caller in its file removes it in finally or
    // t.after, or is such a helper itself.
    const held = (name, seen = new Set()) => {
      if (seen.has(name)) return true;
      seen.add(name);
      const callers = all.filter((s) => s.name !== name && new RegExp(`\\b${name}\\(`).test(s.code));
      return callers.every((c) => removesInCase(c.code) || (c.name && held(c.name, seen)));
    };
    for (const s of all) {
      // A list of directories removed by one after() of the file, or at the exit of its process, keeps every copy
      // of a run until the run ends.
      if (/^(after|process\.on)\(/.test(s.text) && /\brmSync\(/.test(s.code)) problems.push(`${f}:${s.line}: an after() of the file, or the exit of its process, removes its temporary directories, which then live until the file ends`);
      // Each directory made by hand is held by a name that a removal in finally or t.after of the statement names, or
      // the statement is a helper whose callers remove what it returns.
      const made = [...s.code.matchAll(/(?:(\w+) = )?mkdtempSync\(/g)];
      if (!made.length || (s.name && held(s.name))) continue;
      const removed = (v) => new RegExp(`\\brmSync\\(${v}\\b`).test(s.code) || [...s.code.matchAll(new RegExp(`(\\w+)\\.push\\(${v}\\)`, "g"))].some(([, list]) => new RegExp(`for \\(const (\\w+) of ${list}\\) rmSync\\(\\1\\b`).test(s.code));
      for (const [, v] of made) if (!v || !removesInCase(s.code) || !removed(v)) problems.push(`${f}:${s.line}: mkdtempSync outside temps.mjs, its directory${v ? ` ${v}` : ""} not removed by its case in finally or t.after`);
    }
    const used = all.reduce((n, s) => n + (s.code.match(/\bshared\(/g) ?? []).length, 0);
    if (used !== (SHARED[f]?.length ?? 0)) problems.push(`${f}: ${used} uses of shared(), ${SHARED[f]?.length ?? 0} named in SHARED of this test`);
    // A copy made outside a case, in a run kept for its content, is removed by the function that made it.
    if (used)
      for (const s of all) {
        if (MAKERS.includes(s.name) || /^(test|export \{)/.test(s.text)) continue;
        const calls = MAKERS.filter((m) => new RegExp(`\\b${m}\\(`).test(s.code));
        if (calls.length && !/\bdrop\b/.test(s.code)) problems.push(`${f}:${s.line}: calls ${calls.join(", ")} outside a case and does not drop the copy`);
      }
  }
  return problems;
}

test("each test file removes the temporary directory of a case when that case ends, not in one after() at the end of the file", () => {
  assert.deepEqual(FILES.flatMap((f) => copyProblems(f, read(f))), []);
});

// Files that keep their directories until they end, each under another name for the allocation or the cleanup than
// the one the reading knows: the reading refuses each, whatever the name its import gives (review of PR 45, round 2).
const UNSCOPED = {
  "aliases of mkdtempSync and after, the reviewer's specimen": `import { mkdtempSync as makeDir, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after as cleanup, test } from 'node:test';
const dirs = [];
const temp = () => {
  const d = makeDir(join(tmpdir(), 'probe-'));
  dirs.push(d);
  return d;
};
cleanup(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
test('copy', () => { temp(); });
`,
  "namespace imports of node:fs and node:test": `import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as nt from "node:test";
const dirs = [];
nt.after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});
nt.test("copy", () => { dirs.push(fs.mkdtempSync(join(tmpdir(), "probe-"))); });
`,
  "require of node:fs and node:test, under other names": `import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { mkdtempSync: makeDir, rmSync } = require("node:fs");
const { after: cleanup, test } = require("node:test");
const dirs = [];
cleanup(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
test("copy", () => { dirs.push(makeDir(join(tmpdir(), "probe-"))); });
`,
  "an alias of after alone": `import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after as cleanup, test } from "node:test";
const dirs = [];
cleanup(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
test("copy", () => {
  const d = mkdtempSync(join(tmpdir(), "probe-"));
  dirs.push(d);
});
`,
  "a property of node:fs by a computed name": `import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
const make = fs[["mk", "dtempSync"].join("")];
const dirs = [];
test("copy", () => { dirs.push(make(join(tmpdir(), "probe-"))); });
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
`,
  "a dynamic import of node:fs": `import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
const { mkdtempSync: makeDir } = await import("node:fs");
test("copy", () => { makeDir(join(tmpdir(), "probe-")); });
`,
};

test("the reading refuses a file that makes or removes its directories under a name other than mkdtempSync and after", () => {
  const admitted = Object.entries(UNSCOPED)
    .filter(([, text]) => !copyProblems("probe.test.mjs", text).length)
    .map(([name]) => name);
  assert.deepEqual(admitted, []);
});

test("temps.mjs removes the directory of each case and subtest when it ends, and a shared one when the file ends", () => {
  assert.ok(existsSync(HELPER), "tools/ont-check/test/temps.mjs, the helper of the scopes of the cases, is missing");
  const root = mkdtempSync(join(tmpdir(), "ont-test-copies-"));
  try {
    const tmp = join(root, "tmp");
    const log = join(root, "log.jsonl");
    const file = join(root, "scopes.test.mjs");
    writeFileSync(
      file,
      `import { appendFileSync, existsSync } from "node:fs";
import { shared, temp, test } from ${JSON.stringify(pathToFileURL(HELPER).href)};
const note = (x) => appendFileSync(${JSON.stringify(log)}, JSON.stringify(x) + "\\n");
const kept = shared(() => temp("kept-"));
let lazy = null;
const seen = {};
test("first", async () => {
  seen.first = temp("first-");
  lazy ??= await shared(async () => (await null, temp("lazy-")));
});
test("second", { concurrency: true }, async (t) => {
  note({ firstGone: !existsSync(seen.first), lazyKept: existsSync(lazy), keptKept: existsSync(kept) });
  seen.second = temp("second-");
  await Promise.all([1, 2, 3].map((i) => t.test("sub " + i, async () => { await null; seen["sub" + i] = temp("sub-"); })));
  note({ subsGone: [1, 2, 3].every((i) => !existsSync(seen["sub" + i])), secondKept: existsSync(seen.second) });
});
test("third", () => note({ secondGone: !existsSync(seen.second) }));
`,
    );
    mkdirSync(tmp);
    const env = { ...process.env, TMPDIR: tmp };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ["--test", file], { encoding: "utf8", env });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const notes = Object.assign({}, ...readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)));
    assert.deepEqual(notes, { firstGone: true, lazyKept: true, keptKept: true, subsGone: true, secondKept: true, secondGone: true });
    assert.deepEqual(readdirSync(tmp), [], "every directory, the shared ones too, is removed when the file ends");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// A case whose scope is not that of temps.mjs, or work outside any case not declared shared, is refused by temp itself,
// whatever the file imports: no reading of its imports could hold every way a file names node:test.
test("temps.mjs refuses a directory made outside a case unless the work is declared shared, whatever imports test", () => {
  assert.ok(existsSync(HELPER), "tools/ont-check/test/temps.mjs, the helper of the scopes of the cases, is missing");
  const helper = JSON.stringify(pathToFileURL(HELPER).href);
  const SPECIMENS = {
    "test by the default import of node:test": [false, `import test from "node:test";\nimport { temp } from ${helper};\ntest("first", () => { temp("probe-"); });\n`],
    "test by a namespace import of node:test": [false, `import * as nt from "node:test";\nimport { temp } from ${helper};\nnt.test("first", () => { temp("probe-"); });\n`],
    "test by a named import of node:test over several lines": [false, `import {\n  test,\n} from "node:test";\nimport { temp } from ${helper};\ntest("first", () => { temp("probe-"); });\n`],
    "a directory at the level of the module, not declared shared": [false, `import { temp, test } from ${helper};\nconst kept = temp("kept-");\ntest("first", () => {});\n`],
    "a directory in before() of node:test, not declared shared": [false, `import { before } from "node:test";\nimport { temp, test } from ${helper};\nlet kept = null;\nbefore(() => { kept = temp("kept-"); });\ntest("first", () => {});\n`],
    "a directory at the level of the module, declared shared": [true, `import { shared, temp, test } from ${helper};\nconst kept = shared(() => temp("kept-"));\ntest("first", () => { temp("case-"); });\n`],
    "a directory in before() of node:test, declared shared": [true, `import { before } from "node:test";\nimport { shared, temp, test } from ${helper};\nlet kept = null;\nbefore(() => { kept = shared(() => temp("kept-")); });\ntest("first", () => { temp("case-"); });\n`],
  };
  const root = mkdtempSync(join(tmpdir(), "ont-test-copies-"));
  try {
    const wrong = [];
    for (const [name, [passes, text]] of Object.entries(SPECIMENS)) {
      const dir = mkdtempSync(join(root, "specimen-"));
      const tmp = join(dir, "tmp");
      mkdirSync(tmp);
      const file = join(dir, "specimen.test.mjs");
      writeFileSync(file, text);
      const env = { ...process.env, TMPDIR: tmp };
      delete env.NODE_TEST_CONTEXT;
      const r = spawnSync(process.execPath, ["--test", file], { encoding: "utf8", env });
      const refused = r.status !== 0 && /outside a case of temps\.mjs/.test(r.stdout + r.stderr);
      if (passes ? r.status !== 0 : !refused) wrong.push(`${name}: ${passes ? "refused" : "not refused"}, status ${r.status}`);
      if (readdirSync(tmp).length) wrong.push(`${name}: directories left when the file ended: ${readdirSync(tmp).join(", ")}`);
    }
    assert.deepEqual(wrong, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// A copy of the whole repository committed in a new repository leaves its ten thousand files loose objects, and each
// commit of it starts git's automatic maintenance in the background, which still writes in the copy when its case
// removes it (ENOTEMPTY in CI of PR 45). The fixture that makes such a copy, listing the files of the repository and
// running git init on them, switches that maintenance off in the copy itself, where every git run on it reads it.
test("each fixture that commits a copy of the whole repository switches git's automatic maintenance off in it", () => {
  const problems = [];
  for (const f of FILES) {
    for (const s of statements(read(f)).map((x) => ({ ...x, code: code(x.text) }))) {
      const whole = /"ls-files"[^\n]*"--cached"|cpSync\(REPO, /.test(s.code);
      if (!whole || !/"init"/.test(s.code)) continue;
      for (const key of ['"gc.auto", "0"', '"maintenance.auto", "false"'])
        if (!s.code.includes(key)) problems.push(`${f}:${s.line}: a copy of the whole repository committed without ${key.replace(/"/g, "")} in its configuration`);
    }
  }
  assert.deepEqual(problems, []);
});

// The removal of a case's directory never fails the case, whatever the file system answers: the removal that fails
// is tried again, and what is still there is tried once more when the file ends.
test("temps.mjs does not fail a case whose directory cannot be removed when it ends", () => {
  assert.ok(existsSync(HELPER), "tools/ont-check/test/temps.mjs, the helper of the scopes of the cases, is missing");
  const root = mkdtempSync(join(tmpdir(), "ont-test-copies-"));
  const tmp = join(root, "tmp");
  try {
    mkdirSync(tmp);
    const file = join(root, "stuck.test.mjs");
    writeFileSync(
      file,
      `import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { temp, test } from ${JSON.stringify(pathToFileURL(HELPER).href)};
test("a directory whose removal fails", () => {
  const d = temp("stuck-");
  mkdirSync(join(d, "locked"));
  writeFileSync(join(d, "locked", "file"), "x");
  chmodSync(join(d, "locked"), 0o500);
});
test("the next case runs", () => {});
`,
    );
    const env = { ...process.env, TMPDIR: tmp };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ["--test", file], { encoding: "utf8", env });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^(# |\u2139 )pass 2$/m, "both cases ran and passed");
  } finally {
    for (const d of existsSync(tmp) ? readdirSync(tmp) : []) if (existsSync(join(tmp, d, "locked"))) chmodSync(join(tmp, d, "locked"), 0o700);
    rmSync(root, { recursive: true, force: true });
  }
});
