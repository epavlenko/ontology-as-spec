// The class of ticket #25, "a test file keeps every copy of the repository until it ends": each temporary
// directory a case of the approach's own tests makes is removed as soon as that case ends, never only in one
// after() at the end of its file. The helper of the scopes, temps.mjs, is run on a small file of its own; every
// other file of this directory is read, not run, since the files of the class are those too heavy to run whole.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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
  const lines = text.split("\n");
  const out = [];
  lines.forEach((l, i) => {
    if (l && !/^[\s})\]]/.test(l) && !l.startsWith("//"))
      out.push({ line: i + 1, text: l });
    else if (out.length) out.at(-1).text += `\n${l}`;
  });
  return out;
}
const removesInCase = (s) =>
  /\brmSync\(/.test(s) && (/\bfinally\b/.test(s) || /\bt\.after\(/.test(s));

// Directories shared by the cases of a file, removed when the file ends, each named with the reason it is shared.
// Made under shared() of temps.mjs, counted by file: caches that several cases read.
const SHARED = {};
// Made by hand in before() and removed in after(): one copy for the whole file that every case only reads.
const FILE_COPIES = {};
// The makers of copies of the repository, whose callers outside a case remove the copy themselves when done.
const MAKERS = ["copyOfRoot", "toolTree", "chain"];

// The name a top-level statement defines as a function, if it does.
const defined = (s) =>
  s.match(
    /^(?:export )?(?:const|let) (\w+) = (?:async )?(?:\([^)]*\)|\w+) =>/,
  )?.[1] ??
  s.match(/^(?:export )?(?:async )?function (\w+)\(/)?.[1] ??
  null;
const code = (s) => s.replace(/^\s*\/\/.*$/gm, "");

test("each test file removes the temporary directory of a case when that case ends, not in one after() at the end of the file", () => {
  const problems = [];
  for (const f of FILES) {
    const text = read(f);
    const all = statements(text).map((s) => ({
      ...s,
      code: code(s.text),
      name: defined(s.text),
    }));
    // A helper that makes a directory by hand is held when each caller in its file removes it in finally or
    // t.after, or is such a helper itself.
    const held = (name, seen = new Set()) => {
      if (seen.has(name)) return true;
      seen.add(name);
      const callers = all.filter(
        (s) => s.name !== name && new RegExp(`\\b${name}\\(`).test(s.code),
      );
      return callers.every(
        (c) => removesInCase(c.code) || (c.name && held(c.name, seen)),
      );
    };
    for (const s of all) {
      // A list of directories removed by one after() of the file, or at the exit of its process, keeps every copy
      // of a run until the run ends.
      if (
        /^(after|process\.on)\(/.test(s.text) &&
        /\brmSync\(/.test(s.code) &&
        !FILE_COPIES[f]
      )
        problems.push(
          `${f}:${s.line}: an after() of the file, or the exit of its process, removes its temporary directories, which then live until the file ends`,
        );
      if (!/\bmkdtempSync\(/.test(s.code) || removesInCase(s.code)) continue;
      if (/^before\(/.test(s.text) && FILE_COPIES[f]) continue;
      if (s.name && held(s.name)) continue;
      problems.push(
        `${f}:${s.line}: mkdtempSync outside temps.mjs, its directory not removed by its case in finally or t.after`,
      );
    }
    if (/from "\.\/temps\.mjs"/.test(text)) {
      // The scopes of the cases exist only when the cases are tests of temps.mjs.
      const fromNode =
        text.match(/import \{([^}]*)\} from "node:test"/)?.[1] ?? "";
      if (fromNode.split(",").some((b) => b.trim().split(/\s+/)[0] === "test"))
        problems.push(
          `${f}: takes temp from temps.mjs but test from node:test, so its cases have no scope of their own`,
        );
    }
    const used =
      all.reduce((n, s) => n + (s.code.match(/\bshared\(/g) ?? []).length, 0) -
      (/\bconst shared = /.test(text) ? 1 : 0);
    if (used !== (SHARED[f]?.length ?? 0))
      problems.push(
        `${f}: ${used} uses of shared(), ${SHARED[f]?.length ?? 0} named in SHARED of this test`,
      );
    // A copy made outside a case, in a run kept for its content, is removed by the function that made it.
    if (used)
      for (const s of all) {
        const calls = MAKERS.filter(
          (m) => m !== s.name && new RegExp(`\\b${m}\\(`).test(s.code),
        );
        if (
          calls.length &&
          !/^(test|export \{)/.test(s.text) &&
          !/\bdrop\(/.test(s.code)
        )
          problems.push(
            `${f}:${s.line}: calls ${calls.join(", ")} outside a case and does not drop the copy`,
          );
      }
  }
  assert.deepEqual(problems, []);
});

test("temps.mjs removes the directory of each case and subtest when it ends, and a shared one when the file ends", () => {
  assert.ok(
    existsSync(HELPER),
    "tools/ont-check/test/temps.mjs, the helper of the scopes of the cases, is missing",
  );
  const root = mkdtempSync(join(tmpdir(), "ont-test-copies-"));
  try {
    const tmp = join(root, "tmp");
    const log = join(root, "log.jsonl");
    const file = join(root, "scopes.test.mjs");
    writeFileSync(
      file,
      `import { appendFileSync, existsSync, mkdirSync } from "node:fs";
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
  const subs = [1, 2, 3].map((i) => t.test("sub " + i, async () => { await null; seen["sub" + i] = temp("sub-"); }));
  await Promise.all(subs);
  note({ subsGone: [1, 2, 3].every((i) => !existsSync(seen["sub" + i])), secondKept: existsSync(seen.second) });
});
test("third", () => note({ secondGone: !existsSync(seen.second) }));
`,
    );
    mkdirSync(tmp);
    const r = spawnSync(process.execPath, ["--test", file], {
      encoding: "utf8",
      env: { ...process.env, TMPDIR: tmp, NODE_TEST_CONTEXT: "" },
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const notes = Object.assign(
      {},
      ...readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l)),
    );
    assert.deepEqual(notes, {
      firstGone: true,
      lazyKept: true,
      keptKept: true,
      subsGone: true,
      secondKept: true,
      secondGone: true,
    });
    assert.deepEqual(
      readdirSync(tmp),
      [],
      "every directory, the shared ones too, is removed when the file ends",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
