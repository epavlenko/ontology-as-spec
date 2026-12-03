// The decision log's own forms, and where its references resolve (D-270): a heading off the pattern of an entry
// and a status off the line the pattern of acceptance reads fail the full check (inv.entry-form-read); a `D-nn`
// with no entry fails it in a ticket, a page of a doc set and a file of code it reads, the generated pages aside
// (inv.decision-references-resolve); every `Supersedes:` line is read (inv.supersedes-older). Each error names its
// check on a line CHECK. The variants of one path, an agent writing an entry or a reference by hand, are rows of
// one table.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const EXAMPLE = join(TOP, "example");
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));
const ENV = { ...process.env };
for (const k of ["ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "NODE_TEST_CONTEXT"]) delete ENV[k];

// The example copied, edited, and checked by the full check.
const run = (edit) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-forms-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const patch = (file, from, to) => {
      const path = join(dir, file);
      const text = readFileSync(path, "utf8");
      assert.ok(text.includes(from), `fixture text not found in ${file}: ${from}`);
      writeFileSync(path, text.replace(from, to));
    };
    const config = (change) => {
      const path = join(dir, "ont.config.json");
      const cfg = JSON.parse(readFileSync(path, "utf8"));
      change(cfg);
      writeFileSync(path, JSON.stringify(cfg, null, 2));
    };
    edit?.(patch, config, dir);
    const r = spawnSync(process.execPath, [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: ENV });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
// The block of one error: its label, its items and the CHECK lines after it.
const block = (out, label) => {
  const at = out.indexOf(`ERROR · ${label}`);
  if (at < 0) return null;
  const rest = out.slice(at).split("\n");
  const end = rest.findIndex((l, i) => i > 0 && !/^ {2}/.test(l) && !/^CHECK /.test(l));
  return rest.slice(0, end < 0 ? undefined : end).join("\n");
};

const ACCEPTED = "- Date: 2026-10-17 · Status: accepted\n- Decision: a hold is placed on a title";
const FORMS = "entries and headings of the decision log that its patterns do not read";
const REFS = "decision references without an entry in the log";
const SUPERSEDES = "Supersedes lines that name no older entry";

// [check, label of the error, the edit, what the block names]
const cases = [
  ["check.decision.form-unread", FORMS, (p) => p("decisions.md", "## Tentative", "### D-12: a second entry of the number\n\n- Date: 2026-10-18 · Status: accepted\n- Decision: x.\n\n## Tentative"), /the heading "### D-12: a second entry of the number" misses the pattern of an entry/],
  ["check.decision.form-unread", FORMS, (p) => p("decisions.md", "## Tentative", "### D-20 — an entry with another separator\n\n- Date: 2026-10-18 · Status: tentative\n- Decision: x.\n\n## Tentative"), /the heading "### D-20 — an entry with another separator" misses the pattern of an entry/],
  ["check.decision.form-unread", FORMS, (p) => p("decisions.md", ACCEPTED, "- Date: 2026-10-17\n- Status: accepted\n- Decision: a hold is placed on a title"), /D-\d+: a status accepted that the pattern of acceptance does not read/],
  ["check.decision.unknown-reference", REFS, (p) => p("issues/0003-serve-the-hold-queue.md", "## Slice\n", "## Slice\n\nAs D-99 decided.\n"), /D-99 in issues\/0003-serve-the-hold-queue\.md/],
  ["check.decision.unknown-reference", REFS, (p) => p("help/holds.md", "\n", "\n\nAs D-99 decided.\n"), /D-99 in help\/holds\.md/],
  ["check.decision.unknown-reference", REFS, (p) => p("app/library.mjs", "\n", "\n// As D-99 decided.\n"), /D-99 in app\/library\.mjs/],
  // A project without `code` has the files of its implementation table read.
  ["check.decision.unknown-reference", REFS, (p, config) => (config((c) => delete c.code), p("app/library.mjs", "\n", "\n// As D-99 decided.\n")), /D-99 in app\/library\.mjs/],
  ["check.decision.supersedes-older", SUPERSEDES, (p) => p("decisions.md", ACCEPTED, "- Date: 2026-10-17 · Status: accepted\n- Supersedes: D-01\n- Supersedes: D-99\n- Decision: a hold is placed on a title"), /names D-99, which has no entry/],
  ["check.decision.supersedes-older", SUPERSEDES, (p) => p("decisions.md", ACCEPTED, "- Date: 2026-10-17 · Status: accepted\n- Supersedes: D-01\n- Supersedes: D-13\n- Decision: a hold is placed on a title"), /names D-13, which is not older/],
];

for (const [check, label, edit, named] of cases)
  test(`[${check}] ${label}: ${named.source.slice(0, 60)}`, () => {
    const r = run(edit);
    assert.equal(r.code, 1, r.out);
    const b = block(r.out, label);
    assert.ok(b, `expected "${label}" in:\n${r.out}`);
    assert.match(b, named);
    assert.match(b, new RegExp(`^CHECK ${check.replace(/\./g, "\\.")}$`, "m"));
  });

// One class: an accepted mark on any line of an entry that the pattern of acceptance does not read, whatever the
// line starts with — another bullet, an indent, a date without its colon, the status without its colon or in the
// middle of another line. Each fails the full check, so that no entry visibly accepted is read as tentative.
const OFF_PATTERN = [
  ["a star bullet", "* Date: 2026-10-17 · Status: accepted"],
  ["a plus bullet", "+ Date: 2026-10-17 · Status: accepted"],
  ["an indented line", "  - Date: 2026-10-17 · Status: accepted"],
  ["a date without its colon", "- Date 2026-10-17 · Status: accepted"],
  ["a bullet without its space", "-Date: 2026-10-17 · Status: accepted"],
  ["a status without its colon", "- Date: 2026-10-17 · Status accepted"],
  ["a status in bold", "- Date: 2026-10-17 · **Status:** accepted"],
  ["a status in the middle of another line", "- Date: 2026-10-17\n- Decision: a hold is placed on a title · Status: accepted"],
  ["a status line of its own under a tentative date line", "- Date: 2026-10-17 · Status: tentative\nStatus: accepted"],
];
for (const [name, line] of OFF_PATTERN)
  test(`[check.decision.form-unread] an accepted mark the pattern of acceptance does not read: ${name}`, () => {
    const r = run((p) => p("decisions.md", ACCEPTED, line.includes("Decision:") ? line : `${line}\n- Decision: a hold is placed on a title`));
    assert.equal(r.code, 1, r.out);
    const b = block(r.out, FORMS);
    assert.ok(b, `expected "${FORMS}" in:\n${r.out}`);
    assert.match(b, /D-\d+: a status accepted that the pattern of acceptance does not read/);
    assert.match(b, /^CHECK check\.decision\.form-unread$/m);
  });

test("[check.decision.form-unread] an accepted mark quoted as code in an entry is no status", () => {
  const r = run((p) => p("decisions.md", "## Tentative", "### D-20 · An entry that quotes the mark\n\n- Date: 2026-10-18 · Status: tentative\n- Decision: the line `- Date: … · Status: accepted` marks an entry accepted.\n\n## Tentative"));
  assert.equal(block(r.out, FORMS), null, r.out);
});

test("[check.decision.form-unread] [check.decision.unknown-reference] the log in its form and a reference on a generated page pass", () => {
  // An entry in the form, and the generated reference page citing an entry the log lacks: it is no source.
  const r = run((p, config, dir) => {
    p("decisions.md", "## Tentative", "### D-20 · A new entry in the form\n\n- Date: 2026-10-18 · Status: tentative\n- Decision: x. Names `rule.renewal`.\n\n## Tentative");
    const terms = join(dir, "help/terms.md");
    assert.ok(existsSync(terms));
    writeFileSync(terms, `${readFileSync(terms, "utf8")}\nAs D-99 decided.\n`);
  });
  assert.equal(block(r.out, FORMS), null, r.out);
  assert.doesNotMatch(block(r.out, REFS) ?? "", /D-99/, r.out);
});

// The case of acceptance on the root's own configuration, which sets no `code`: a reference without an entry in a
// file of its implementation table, the guard of decisions, is named with that file.
test("[check.decision.unknown-reference] on the root's configuration, a reference without an entry in the guard of decisions is named with its file", () => {
  const dir = mkdtempSync(join(tmpdir(), "ont-forms-root-"));
  try {
    const listed = spawnSync("git", ["-C", TOP, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1 << 28 });
    assert.equal(listed.status, 0, listed.stderr);
    for (const f of listed.stdout.split("\0").filter(Boolean)) if (existsSync(join(TOP, f))) cpSync(join(TOP, f), join(dir, f), { recursive: true });
    const root = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    assert.equal(root.code, undefined, "the root sets no code");
    const guard = join(dir, "tools/ont-check/guard-decisions.mjs");
    writeFileSync(guard, readFileSync(guard, "utf8").replace("\nimport ", "\n// As D-9999 decided.\nimport "));
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/ont-check.mjs"), "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: ENV, maxBuffer: 1 << 28 });
    const b = block(r.stdout, REFS);
    assert.ok(b, r.stdout);
    // The reference added, alone: the same tree without it has none.
    assert.equal(b.split("\n").filter((l) => /^ {2}/.test(l)).join("\n"), "  D-9999 in tools/ont-check/guard-decisions.mjs", b);
    assert.match(b, /^CHECK check\.decision\.unknown-reference$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
