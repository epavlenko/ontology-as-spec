import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const GUARD = fileURLToPath(new URL("../guard-decisions.mjs", import.meta.url));
const EXAMPLE = fileURLToPath(new URL("../../../example/", import.meta.url));

// Each case commits the example to a throwaway repository, changes the decision log one way and
// runs the guard against that commit, on the working tree and on the staged version. prepare(dir)
// may change the copy before the base commit.
const run = (edit, prepare = () => {}) => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
    prepare(dir);
    git("init", "-q");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "base");
    const path = join(dir, "decisions.md");
    const text = readFileSync(path, "utf8");
    const changed = edit(text);
    assert.notEqual(changed, text, "the edit changed nothing");
    writeFileSync(path, changed);
    git("add", "decisions.md");
    const guard = (...extra) => {
      const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json"), ...extra], {
        cwd: dir,
        encoding: "utf8",
      });
      return { code: r.status, out: r.stdout + r.stderr };
    };
    return [guard(), guard("--staged")];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const allowed = [
  ["[check.decision.free-sections] a new accepted entry", (t) => t.replace("## Tentative", "### D-17 · A new rule\n\n- Date: 2026-10-21 · Status: accepted\n- Source: the owner's answer of 2026-10-21\n- Decision: x.\n\n## Tentative")],
  ["[check.decision.free-sections] an edit of a tentative entry", (t) => t.replace("a week may be needed", "two weeks may be needed")],
  ["[check.decision.free-sections] a new open question", (t) => t.replace("## Open questions\n", "## Open questions\n\n- Another question?\n")],
];
for (const [name, edit] of allowed)
  test(name.replace(/^(\[[^\]]+\]) /, "$1 allows "), () => {
    for (const r of run(edit)) {
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /GUARD_OK/);
    }
  });

const refused = [
  ["[check.decision.accepted-edited] an edit of an accepted entry", "accepted entries edited", (t) => t.replace("members remember one number", "members like one number")],
  ["[check.decision.accepted-edited] a removed accepted entry", "accepted entries removed", (t) => t.replace(/### D-04 ·[\s\S]*?(?=## Tentative)/, "")],
];
for (const [name, label, edit] of refused)
  test(name.replace(/^(\[[^\]]+\]) /, "$1 refuses "), () => {
    for (const r of run(edit)) {
      assert.equal(r.code, 1, r.out);
      assert.ok(r.out.includes(label), `expected "${label}" in:\n${r.out}`);
    }
  });

// A local replacement makes Git read the base commit as another one, here one that holds the edit: the
// guard reads the base by its own SHA all the same, and refuses the edit (D-137).
test("[check.decision.accepted-edited] refuses an edit that a local replacement of the base would hide", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  const git = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const guard = (...extra) => {
    const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json"), ...extra], { cwd: dir, encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  try {
    cpSync(EXAMPLE, dir, { recursive: true });
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "base");
    const base = git("rev-parse", "HEAD");
    const path = join(dir, "decisions.md");
    const edited = readFileSync(path, "utf8").replace("members remember one number", "members like one number");
    git("checkout", "-q", "-b", "side");
    writeFileSync(path, edited);
    git("commit", "-q", "-am", "the edit, committed elsewhere");
    const side = git("rev-parse", "HEAD");
    git("checkout", "-q", "-");
    writeFileSync(path, edited);
    git("replace", base, side);
    assert.match(git("show", `${base}:decisions.md`), /members like one number/, "the replacement is in force");
    // Each run names the entry and its first changed line, as the check says, not only a refusal.
    for (const [since, r] of [
      [base, guard("--base", base)],
      ["HEAD", guard()],
    ]) {
      assert.equal(r.code, 1, r.out);
      assert.ok(r.out.includes(`ERROR · decisions.md: accepted entries edited since ${since} (1):\n  D-01, first change: - Why: members like one number. `), r.out);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Before the first commit there is nothing to compare with: the guard says it is off and passes, while
// a base that was named and is missing stays an error.
test("[check.decision.guard-off] says GUARD_OFF before the first commit", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
    assert.equal(spawnSync("git", ["init", "-q"], { cwd: dir }).status, 0);
    const guard = (...extra) => {
      const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json"), ...extra], { cwd: dir, encoding: "utf8" });
      return { code: r.status, out: r.stdout + r.stderr };
    };
    const off = guard();
    assert.equal(off.code, 0, off.out);
    assert.match(off.out, /no commit yet; accepted entries are not protected until the first commit\nGUARD_OFF/);
    const named = guard("--base", "HEAD");
    assert.equal(named.code, 1, named.out);
    assert.match(named.out, /commit HEAD not found/);
    assert.doesNotMatch(named.out, /Write a new entry/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.decision.uncommitted-named] names accepted entries that are not committed yet", () => {
  const [plain, staged] = run((t) => t.replace("## Tentative", "### D-17 · A new rule\n\n- Date: 2026-10-21 · Status: accepted\n- Source: the owner's answer of 2026-10-21\n- Decision: x.\n\n## Tentative"));
  assert.equal(plain.code, 0, plain.out);
  assert.match(plain.out, /accepted entries not in HEAD yet, protected once committed \(1\): D-17/);
  assert.match(plain.out, /GUARD_OK/);
  assert.doesNotMatch(staged.out, /not in HEAD yet/);
});

// The example's log names sources from D-07 on. A case about a log that names none removes them first.
const unsourced = (dir) => {
  const log = join(dir, "decisions.md");
  writeFileSync(log, readFileSync(log, "utf8").replace(/^- Source: .*\n/gm, ""));
};

// Once a log names a source, every entry accepted since the base names its own: a new one, and a
// tentative one accepted now. A log that names no source is not asked for one.
const sourced = (dir) => {
  const log = join(dir, "decisions.md");
  const entry = "### D-17 · A sourced rule\n\n- Date: 2026-10-26 · Status: accepted\n- Source: the owner's message of 2026-10-26\n- Decision: x.\n\n";
  writeFileSync(log, readFileSync(log, "utf8").replace("## Tentative", `${entry}## Tentative`));
};
const another = (source) => (t) =>
  t.replace("## Tentative", `### D-18 · Another rule\n\n- Date: 2026-10-26 · Status: accepted\n${source}- Decision: y.\n\n## Tentative`);
test("[check.decision.unsourced-acceptance] refuses an entry accepted without a source once the log names sources", () => {
  for (const r of run(another(""), sourced)) {
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /entries accepted since HEAD without a source, while the log names sources \(1\): D-18/);
    assert.match(r.out, /Name on a Source line where each was decided/);
  }
  for (const r of run((t) => t.replace("Status: tentative", "Status: accepted"), sourced)) {
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /without a source, while the log names sources \(1\): D-05/);
  }
  for (const r of run(another("- Source: the owner's answer of 2026-10-26\n"), sourced)) assert.equal(r.code, 0, r.out);
  for (const r of run(another(""), unsourced)) assert.equal(r.code, 0, r.out);
});

// When the first source comes after the base, the guard cannot tell which entries were accepted before
// it, and asks a source only of the entries numbered after it.
test("[check.decision.unsourced-acceptance] asks a source only after the first one when the log adopts sources", () => {
  const src = "- Source: the owner's message of 2026-10-26\n";
  const two = (a, b) => (t) =>
    t.replace(
      "## Tentative",
      `### D-17 · One\n\n- Date: 2026-10-26 · Status: accepted\n${a}- Decision: x.\n\n### D-18 · Two\n\n- Date: 2026-10-26 · Status: accepted\n${b}- Decision: y.\n\n## Tentative`,
    );
  for (const r of run(two("", src), unsourced)) assert.equal(r.code, 0, r.out);
  for (const r of run(two(src, ""), unsourced)) {
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /without a source, while the log names sources \(1\): D-18/);
  }
});

// A log the base does not have yet: nothing to protect, but its accepted entries still need sources.
test("[check.decision.unsourced-acceptance] checks the sources of a log that is not in the base", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
    const log = join(dir, "decisions.md");
    const text = readFileSync(log, "utf8");
    rmSync(log);
    for (const args of [["init", "-q"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "base"]])
      assert.equal(spawnSync("git", args, { cwd: dir }).status, 0);
    writeFileSync(
      log,
      text.replace(
        "## Tentative",
        "### D-17 · One\n\n- Date: 2026-10-26 · Status: accepted\n- Source: the owner's message of 2026-10-26\n- Decision: x.\n\n### D-18 · Two\n\n- Date: 2026-10-26 · Status: accepted\n- Decision: y.\n\n## Tentative",
      ),
    );
    const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /not in HEAD, no accepted entry to protect yet/);
    assert.match(r.stdout, /without a source, while the log names sources \(1\): D-18/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A definition changed since the base is named by a new decision entry or a new history line (D-59).
test("[check.decision.meaning-changed] fails on a definition changed with no decision entry or history line naming it", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
    for (const args of [["init", "-q"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "base"]])
      assert.equal(spawnSync("git", args, { cwd: dir }).status, 0);
    const onto = join(dir, "ontology.md");
    const log = join(dir, "decisions.md");
    const [text, entries] = [readFileSync(onto, "utf8"), readFileSync(log, "utf8")];
    const changed = text.replace("Up to 2 renewals per loan, each adds 14 days", "Up to 3 renewals per loan, each adds 14 days");
    assert.notEqual(changed, text);
    const guard = () => {
      const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8" });
      return { code: r.status, out: r.stdout + r.stderr };
    };
    writeFileSync(onto, changed);
    const silent = guard();
    assert.equal(silent.code, 1, silent.out);
    assert.match(silent.out, /definitions changed since HEAD with no decision entry or history line naming them \(1\): rule\.renewal/);
    writeFileSync(onto, changed.replace("## Revision history\n\n", "## Revision history\n\n- 2026-10-28: `rule.renewal`: three renewals.\n"));
    assert.equal(guard().code, 0);
    writeFileSync(onto, changed);
    writeFileSync(log, entries.replace("## Tentative", "### D-17 · Three renewals\n\n- Date: 2026-10-28 · Status: tentative\n- Decision: `rule.renewal` allows three.\n\n## Tentative"));
    assert.equal(guard().code, 0);
    // Formatting is not meaning: the Kind cell and the alignment may change freely.
    writeFileSync(log, entries);
    writeFileSync(onto, text.replace("| Rule      | `rule.loan-period`       |", "| Rule | `rule.loan-period` |"));
    assert.equal(guard().code, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.decision.meaning-changed] compares a renamed ontology with its old path, and says when it compares nothing", () => {
  const dirs = [];
  const repo = (files) => {
    const dir = mkdtempSync(join(tmpdir(), "guard-"));
    dirs.push(dir);
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
    for (const args of [["init", "-q"], ["add", ...files], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "base"]])
      assert.equal(spawnSync("git", args, { cwd: dir }).status, 0, args.join(" "));
    return dir;
  };
  const guard = (dir, ...extra) => {
    const config = extra[0]?.endsWith(".json") ? extra.shift() : "ont.config.json";
    const r = spawnSync("node", [GUARD, "--config", join(dir, config), ...extra], { cwd: dir, encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const point = (dir, path) => {
    const config = join(dir, "ont.config.json");
    writeFileSync(config, readFileSync(config, "utf8").replace(/"ontology": "[^"]*"/, `"ontology": "${path}"`));
  };
  const text = readFileSync(join(EXAMPLE, "ontology.md"), "utf8");
  const changed = text.replace("Up to 2 renewals per loan, each adds 14 days", "Up to 3 renewals per loan, each adds 14 days");
  try {
    // Renamed in the same change as a definition: the base's configuration names the old path.
    const dir = repo(["."]);
    rmSync(join(dir, "ontology.md"));
    writeFileSync(join(dir, "model.md"), changed);
    point(dir, "model.md");
    const worktree = guard(dir);
    assert.equal(spawnSync("git", ["add", "-A"], { cwd: dir }).status, 0);
    // With --staged the staged configuration counts, even when the working copy of it says otherwise.
    const staged = guard(dir, "--staged");
    writeFileSync(join(dir, "ont.config.json"), readFileSync(join(EXAMPLE, "ont.config.json"), "utf8"));
    for (const r of [worktree, staged, guard(dir, "--staged")]) {
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /model\.md: definitions changed since HEAD with no decision entry or history line naming them \(1\): rule\.renewal/);
    }
    point(dir, "model.md");
    // Moved with its configuration into a directory whose name git quotes: git's rename is followed all the same.
    const moved = repo(["."]);
    const cfg = JSON.parse(readFileSync(join(moved, "ont.config.json"), "utf8"));
    mkdirSync(join(moved, "\u043c\u043e\u0434\u0435\u043b\u044c"));
    writeFileSync(join(moved, "\u043c\u043e\u0434\u0435\u043b\u044c", "ont.config.json"), JSON.stringify({ ...cfg, decisions: { ...cfg.decisions, file: "../decisions.md" } }));
    writeFileSync(join(moved, "\u043c\u043e\u0434\u0435\u043b\u044c", "ontology.md"), changed);
    for (const f of ["ont.config.json", "ontology.md"]) rmSync(join(moved, f));
    assert.equal(spawnSync("git", ["add", "-A"], { cwd: moved }).status, 0);
    for (const r of [guard(moved, "\u043c\u043e\u0434\u0435\u043b\u044c/ont.config.json"), guard(moved, "\u043c\u043e\u0434\u0435\u043b\u044c/ont.config.json", "--staged")]) {
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /ontology\.md: definitions changed since HEAD with no decision entry or history line naming them \(1\): rule\.renewal/);
    }
    // An ontology outside any repository, or one the base does not have, is compared with nothing, and the guard says so.
    const outside = mkdtempSync(join(tmpdir(), "guard-outside-"));
    dirs.push(outside);
    writeFileSync(join(outside, "ontology.md"), changed);
    point(dir, `../${basename(outside)}/ontology.md`);
    const away = guard(dir);
    assert.equal(away.code, 0, away.out);
    assert.match(away.out, /info · \S*ontology\.md: not in a git repository, so no definition is compared/);
    const fresh = repo(["decisions.md", "ont.config.json"]);
    const none = guard(fresh);
    assert.equal(none.code, 0, none.out);
    assert.match(none.out, /info · ontology\.md: not in HEAD, so no definition is compared/);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

// A log in another language: the same edit is refused only once decisions.accepted matches its
// status line.
const localized = (setting) => (dir) => {
  const log = join(dir, "decisions.md");
  writeFileSync(log, readFileSync(log, "utf8").replaceAll("Status: accepted", "\u0421\u0442\u0430\u0442\u0443\u0441: \u043f\u0440\u0438\u043d\u044f\u0442\u043e"));
  const config = join(dir, "ont.config.json");
  const cfg = JSON.parse(readFileSync(config, "utf8"));
  if (setting) cfg.decisions.accepted = setting;
  writeFileSync(config, JSON.stringify(cfg));
};
const edit = (t) => t.replace("members remember one number", "members like one number");
test("reads the accepted status from decisions.accepted", () => {
  for (const r of run(edit, localized(null))) assert.equal(r.code, 0, r.out);
  for (const r of run(edit, localized("^- Date:.*\u0421\u0442\u0430\u0442\u0443\u0441:\\s*\u043f\u0440\u0438\u043d\u044f\u0442\u043e"))) {
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes("accepted entries edited"), r.out);
  }
});

// In a pre-commit hook of a linked worktree Git sets GIT_DIR and GIT_INDEX_FILE: a log in a subdirectory
// is still read from its own path, and the index of the commit being made is the one compared.
test("[check.decision.guard-in-hook] in a hook of a linked worktree the guard reads each log by its own path and the index of the commit", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-hook-"));
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
  const git = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8", env });
  const entry = (n) => `### D-0${n} · Entry ${n}\n\n- Date: 2026-11-20 · Status: accepted\n- Decision: rule ${n}.\n\n`;
  try {
    const repo = join(dir, "repo");
    mkdirSync(join(repo, "sub"), { recursive: true });
    writeFileSync(join(repo, "decisions.md"), `# Decisions\n\n${entry(1)}${entry(2)}${entry(3)}## Tentative\n`);
    writeFileSync(join(repo, "sub", "decisions.md"), `# Decisions\n\n${entry(1)}## Tentative\n`);
    mkdirSync(join(repo, "hooks"));
    const out = join(dir, "out.txt");
    writeFileSync(join(repo, "hooks", "pre-commit"), `#!/bin/sh\nnode "${GUARD}" --staged --file decisions.md --file sub/decisions.md > "${out}" 2>&1 || exit 1\n`, { mode: 0o755 });
    assert.equal(git(repo, "init", "-q", "-b", "main").status, 0);
    git(repo, "add", ".");
    assert.equal(git(repo, "commit", "-q", "--no-verify", "-m", "base").status, 0);
    const wt = join(dir, "wt");
    assert.equal(git(repo, "worktree", "add", "-q", "-b", "work", wt).status, 0);
    git(wt, "config", "core.hooksPath", "hooks");
    // An allowed change: the guard counts the entries of each log, not the root's three for both.
    writeFileSync(join(wt, "note.txt"), "x");
    git(wt, "add", "note.txt");
    const ok = git(wt, "commit", "-q", "-m", "a note");
    assert.equal(ok.status, 0, readFileSync(out, "utf8"));
    const said = readFileSync(out, "utf8");
    assert.match(said, /^decisions\.md: 3 accepted entries in HEAD$/m);
    assert.match(said, /^sub\/decisions\.md: 1 accepted entries in HEAD$/m);
    // An edit of the accepted entry of sub/decisions.md, committed by path, so with a temporary index.
    const sub = join(wt, "sub", "decisions.md");
    writeFileSync(sub, readFileSync(sub, "utf8").replace("rule 1.", "rule one."));
    const refused = git(wt, "commit", "-q", "-m", "an edit", "--", "sub/decisions.md");
    assert.notEqual(refused.status, 0, readFileSync(out, "utf8"));
    assert.match(readFileSync(out, "utf8"), /ERROR · sub\/decisions\.md: accepted entries edited since HEAD \(1\):\n  D-01/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// What the guard sees of an edit committed with the hook skipped depends on the base: with the commit
// that accepted the entry, the edit is refused; with a base from before the entry, as CI has for a pull
// request that both adds the entry and edits it, the entry is new and nothing is refused. The pages
// that tell of a commit made with --no-verify say so, rather than that CI always catches it.
test("[inv.accepted-never-edited] an entry accepted after the base and edited with the hook skipped is not seen with that base, and the pages say so", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  const git = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const guard = (base) => {
    const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json"), "--base", base], { cwd: dir, encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  try {
    cpSync(EXAMPLE, dir, { recursive: true });
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "base");
    const base = git("rev-parse", "HEAD");
    const path = join(dir, "decisions.md");
    const entry = "### D-17 · A new rule\n\n- Date: 2026-10-21 · Status: accepted\n- Source: the owner's answer of 2026-10-21\n- Decision: x.\n\n";
    writeFileSync(path, readFileSync(path, "utf8").replace("## Tentative", `${entry}## Tentative`));
    git("commit", "-q", "-am", "accept D-17");
    const accepted = git("rev-parse", "HEAD");
    writeFileSync(path, readFileSync(path, "utf8").replace("- Decision: x.", "- Decision: y."));
    git("commit", "-q", "--no-verify", "-am", "edit D-17");
    const seen = guard(accepted);
    assert.equal(seen.code, 1, seen.out);
    assert.ok(seen.out.includes("accepted entries edited"), seen.out);
    const unseen = guard(base);
    assert.equal(unseen.code, 0, unseen.out);
    assert.match(unseen.out, /GUARD_OK/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const repo = fileURLToPath(new URL("../../../", import.meta.url));
  for (const file of ["docs/limitations.md", "docs/parts/decision-log.md"]) {
    const paragraphs = readFileSync(join(repo, file), "utf8").split(/\n\n/).filter((p) => /--no-verify/.test(p) && /\bCI\b/.test(p));
    assert.ok(paragraphs.length, `${file} tells of --no-verify and CI`);
    for (const p of paragraphs) assert.match(p.replace(/\s+/g, " "), /an entry accepted after (?:that|the|its) base/, `${file}: CI with a base from before the entry does not see the edit`);
  }
  // The open question on the guard's point of comparison tells of the owner's choice for one restore,
  // not of a way to commit.
  const question = readFileSync(join(repo, "docs/limitations.md"), "utf8").match(/^- \*\*The guard's point of comparison\.\*\*.*$/m)?.[0] ?? "";
  assert.ok(question, "the open question on the guard");
  assert.doesNotMatch(question, /is itself committed with `--no-verify`/);
  assert.match(question, /one choice for one restore, not a rule/);
});

// A file the guard reads from a commit may be larger than the default buffer of spawnSync, 1 MiB, as the approach's
// ontology is: the guard reads it whole all the same, and refuses a changed accepted definition or entry, never
// passing with GUARD_OK because the read was cut short. Each of the ontology, the log and the configuration in turn.
test("[check.decision.accepted-edited] a file over 1 MiB at the base is read whole: the changed accepted text is refused, not passed", () => {
  const big = 1 << 20;
  const cases = [
    ["ontology.md", [], "ontology.md", (t) => t.replace("Up to 2 renewals per loan, each adds 14 days", "Up to 3 renewals per loan, each adds 14 days"), /definitions changed since HEAD with no decision entry or history line naming them \(1\): rule\.renewal/],
    ["decisions.md", [], "decisions.md", (t) => t.replace("members remember one number", "members like one number"), /accepted entries edited/],
    ["ont.config.json", ["--base", "HEAD"], "decisions.md", (t) => t.replace("members remember one number", "members like one number"), /accepted entries edited/],
  ];
  for (const [padded, args, edited, edit, refusal] of cases) {
    const dir = mkdtempSync(join(tmpdir(), "guard-big-"));
    try {
      cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
      const pad = join(dir, padded);
      const text = readFileSync(pad, "utf8");
      const grown =
        padded === "ontology.md"
          ? text.replace("## Revision history\n", `${"A line of notes that only makes the file large.\n".repeat(Math.ceil(big / 48))}\n## Revision history\n`)
          : padded === "decisions.md"
            ? text.replace("## Open questions\n", `## Open questions\n\n${"- A question that only makes the file large?\n".repeat(Math.ceil(big / 45))}`)
            : `${text}${" ".repeat(big)}\n`;
      writeFileSync(pad, grown);
      assert.ok(Buffer.byteLength(grown) > big, padded);
      const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: dir, encoding: "utf8" });
      for (const a of [["init", "-q"], ["add", "."], ["commit", "-q", "-m", "base"]]) assert.equal(git(...a).status, 0);
      const guard = () => {
        const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json"), ...args], { cwd: dir, encoding: "utf8" });
        return { code: r.status, out: r.stdout + r.stderr };
      };
      const same = guard();
      assert.equal(same.code, 0, `${padded}: ${same.out}`);
      const path = join(dir, edited);
      const before = readFileSync(path, "utf8");
      const after = edit(before);
      assert.notEqual(after, before, `${padded}: the edit changed nothing`);
      writeFileSync(path, after);
      const r = guard();
      assert.equal(r.code, 1, `${padded}: ${r.out}`);
      assert.match(r.out, refusal, `${padded}: ${r.out}`);
      assert.doesNotMatch(r.out, /GUARD_OK|not in HEAD/, `${padded}: ${r.out}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
