// A pass or a fail of a check of run shows its run (task enforcement-review-run-wording, items 7 and 8; D-240):
// its way, on the working product, in the mockup or blind, and the place of the evidence of the run outside the
// repository, a URL of the web or words with the check's ID and the date. The table of attacks and usual paths, by
// the kind of the check × the verdict × the way × the evidence × the point that holds it, the writer of the
// reviewer's table, --run-record and the guard of the merge, × the time of the record, before the configuration at
// the base lists VERDICT_RUN_UNSHOWN, read as before, and after it.
// ont: inv.run-verdict-shows-run, field.manual-run.way, rule.unreachable-reported, rule.manual-evidence-kept, rule.verdicts-hold-merge
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
// Read whole, so that on a tool without the rule each test fails on its own rather than the file at its import.
const { parseRuns, recordVerdicts, runShownWhy, WAYS } = await import("../manual-runs.mjs");
import { sealed } from "../seal.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const RULES = JSON.parse(readFileSync(join(TOP, ".github/merge-gate.json"), "utf8"));
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["ONT_CLAUDE_LOGS", "ONT_CODEX_LOGS", "ONT_EXECUTOR_SESSIONS", "ONT_GOAL_STATEMENT", "NODE_TEST_CONTEXT"]) delete GIT_ENV[k];
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name) => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
const writeFile = (text) => {
  const f = join(temp("ont-file-"), "file.txt");
  writeFileSync(f, text);
  return f;
};

// ── The writer of the reviewer's table ───────────────────────────────────────────────────────────────

const RUN = { id: "check.a.run", concepts: ["derived.x"], given: "g", when: "w", then: "t", proof: "run" };
const REVIEW = { ...RUN, id: "check.a.review", proof: "review" };
const EARLIER = { ...RUN, id: "check.a.earlier", proof: ["man", "ual"].join("") };
const URL_OF = "https://example.org/runs/check.a.run-2026-12-03";
const NAMED = "the run log of check.a.run, 2026-12-03, kept in the team's drive";
const NOW = new Date("2026-12-03T10:00:00Z");
// One row of a table, its check alone listed; the records it would carry are given.
const table = (check, row, runs = []) =>
  recordVerdicts({ text: `By: a reviewer (another provider)\n\n| Check | Verdict | Evidence | Performer | Way |\n| - | - | - | - | - |\n${row}\n`, listed: new Map([[check.id, check]]), runs, stamp: () => "abcd1234", commit: "abc1234", now: NOW, changedSince: () => [] });
const row = (check, verdict, evidence, way = "", performer = "") => `| ${check.id} | ${verdict} | ${evidence.replaceAll("|", "\\|")} | ${performer} | ${way} |`;
const carried = (file, fields) => ({ file, check: RUN.id, stamp: "abcd1234", commit: "abc1234", verdict: "pass", performer: "agent", time: "2026-12-01T10:00:00Z", origin: "review", ...fields });

const WRITER_ATTACKS = [
  ["a pass with no way, its evidence the reading of the code", RUN, "pass", "read the code: the change touches no element", "", /no way of its run/],
  ["a pass on the working product, its evidence the reading of the code", RUN, "pass", "read the code of the change", "product", /reading of the code, the diff or the repository/],
  ["a pass in the mockup, its evidence a part not touched", RUN, "pass", "not touched by this change", "mockup", /reading of the code, the diff or the repository, or of a part not touched/],
  ["a pass with no way and the place of its evidence named", RUN, "pass", URL_OF, "", /no way of its run/],
  ["a pass with a way that is none of the three", RUN, "pass", URL_OF, "screen", /way screen is not one of product, mockup, blind/],
  ["a pass blind with empty evidence", RUN, "pass", "", "blind", /no evidence of its run/],
  ["a pass on the working product, its evidence a path of the repository", RUN, "pass", "docs/run-guide.md", "product", /a path of the repository/],
  ["a pass on the working product, its evidence a place named neither by the check nor by the date", RUN, "pass", "the run log, kept outside", "product", /names no place of the evidence of its run/],
  ["a fail with no way, its evidence the reading of the diff", RUN, "fail", "[a label not true] read the diff", "", /no way of its run/],
  ["a fail in the mockup, its evidence a path of the repository", RUN, "fail", "[a label not true] reviews/runs/x.md", "mockup", /a path of the repository/],
  ["a not-run with a way", RUN, "not run", "no product to run", "product", /a way is given on a pass or a fail of a check of run only/],
  ["a pass of a check of review with a way", REVIEW, "pass", "read the change", "product", /a way is given on a pass or a fail of a check of run only/],
  ["a pass of a check of the earlier proof, held as a check of run, read from the change", EARLIER, "pass", "read the change", "", /no way of its run/],
  ["a fail of a check of the earlier proof, held as a check of run, in the mockup, its evidence a part not touched", EARLIER, "fail", "[a label not true] not touched by this change", "mockup", /part not touched/],
];
for (const [name, check, verdict, evidence, way, why] of WRITER_ATTACKS)
  test(`[check.merge-gate.verdict-run-unshown] the writer of the table refuses ${name}, naming why, and writes no record`, () => {
    const r = table(check, row(check, verdict, evidence, way));
    assert.equal(r.records.length, 0, JSON.stringify(r));
    assert.ok(r.problems.some((p) => p.startsWith(`${check.id}: `) && why.test(p)), r.problems.join("\n"));
  });

const WRITER_USUAL = [
  ["a pass on the working product, its evidence a URL of the web", RUN, "pass", URL_OF, "product", "product"],
  ["a pass in the mockup, its evidence named by the check and the date", RUN, "pass", NAMED, "mockup", "mockup"],
  ["a pass blind, its evidence named by the check and the compact time", RUN, "pass", "the reader's answers to check.a.run, 20261203T100000Z, kept outside", "blind", "blind"],
  ["a fail on the working product with its class and the place of its evidence", RUN, "fail", `[a label not true] ${URL_OF}`, "product", "product"],
  ["a pass by a person on the working product, the person and the place named", RUN, "pass", `Ann, a librarian, ${URL_OF}`, "product", "product", "person"],
  ["a not-run with its reason", RUN, "not run", "no product to run", "", null],
  ["a not-applicable with its reason from the guide", RUN, "not applicable", "its guide's section says the check does not apply to a change of no labelled element", "", null],
  ["a pass of a check of review read from the change", REVIEW, "pass", "read the change", "", null],
  ["a fail of a check of review read from the change", REVIEW, "fail", "[a label not true] read the change", "", null],
  ["a pass of a check of the earlier proof on the working product, its evidence a URL of the web", EARLIER, "pass", URL_OF, "product", "product"],
];
for (const [name, check, verdict, evidence, way, written, performer = ""] of WRITER_USUAL)
  test(`[check.merge-gate.verdict-run-unshown] the writer of the table writes ${name}`, () => {
    const r = table(check, row(check, verdict, evidence, way, performer));
    assert.deepEqual(r.problems, []);
    assert.equal(r.records.length, 1);
    if (written) assert.match(r.records[0].text, new RegExp(`\\nWay: ${written}\\n`));
    else assert.doesNotMatch(r.records[0].text, /\nWay:/);
  });

test("[check.merge-gate.verdict-run-unshown] the writer of the table holds the rule whatever the configuration lists: it takes no switch, and refuses a pass of a check of run read from the code", () => {
  const unswitched = recordVerdicts({ text: `By: a reviewer (another provider)\n\n| Check | Verdict | Evidence | Performer | Way |\n| - | - | - | - | - |\n${row(RUN, "pass", "read the code: the change touches no element")}\n`, listed: new Map([[RUN.id, RUN]]), runs: [], stamp: () => "abcd1234", commit: "abc1234", now: NOW, changedSince: () => [], runShown: false });
  assert.equal(unswitched.records.length, 0);
  assert.match(unswitched.problems.join("\n"), /no way of its run/);
});

test("[check.merge-gate.verdict-run-unshown] a carry of a check of run is decided by the record it carries: one that shows its run, or one written before the rule without a way, is written with the way it carries; one with a way whose evidence is a reading is refused", () => {
  const shown = carried("r1.md", { way: "mockup", evidence: NAMED });
  const before = carried("r0.md", { evidence: "read the code" });
  const reading = carried("r2.md", { way: "product", evidence: "read the code" });
  const ok = table(RUN, row(RUN, "carried", "r1.md · docs/a.md"), [shown]);
  assert.deepEqual(ok.problems, []);
  assert.match(ok.records[0].text, /\nWay: mockup\n[^]*\nCarried: r1\.md\n/);
  const old = table(RUN, row(RUN, "carried", "r0.md · docs/a.md"), [before]);
  assert.deepEqual(old.problems, []);
  assert.doesNotMatch(old.records[0].text, /\nWay:/);
  const bad = table(RUN, row(RUN, "carried", "r2.md · docs/a.md"), [reading]);
  assert.equal(bad.records.length, 0);
  assert.match(bad.problems.join("\n"), /carries r2\.md, whose run is not shown: its evidence speaks of a reading of the code/);
});

test("[check.merge-gate.verdict-run-unshown] one function decides the form for every point: the ways, and each record of the table read back", () => {
  assert.deepEqual(WAYS, ["product", "mockup", "blind"]);
  assert.equal(runShownWhy({ check: RUN, verdict: "pass", way: "product", evidence: URL_OF }), null);
  assert.equal(runShownWhy({ check: REVIEW, verdict: "pass", evidence: "read the change" }), null);
  assert.equal(runShownWhy({ check: RUN, verdict: "not-run", evidence: "no product" }), null);
  assert.match(runShownWhy({ check: RUN, verdict: "pass", way: "product", evidence: "not touched by the fixes of round 2" }), /part not touched/);
  // A record a writer wrote with a way is read back with it; a way that is none of the three cannot be read.
  const dir = temp("ont-way-");
  const r = table(RUN, row(RUN, "pass", URL_OF, "blind"));
  writeFileSync(join(dir, r.records[0].file), r.records[0].text);
  writeFileSync(join(dir, "20261203T100001Z-check.a.run-abcd.md"), "Check: check.a.run\nTime: 2026-12-03T10:00:01Z\nCommit: abc1234\nStamp: abcd1234\nVerdict: pass\nBy: a reviewer\nWay: screen\n");
  const back = parseRuns(dir, new Set([RUN.id]));
  assert.equal(back.runs.length, 1);
  assert.equal(back.runs[0].way, "blind");
  assert.match(back.malformed.join("\n"), /way screen is not one of product, mockup, blind/);
});

// ── --run-record ─────────────────────────────────────────────────────────────────────────────────────

const RUN_CHECK = "check.loan.overdue-in-real-time";
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));
// A copy of the example, as a repository; where asked, its configuration lists VERDICT_RUN_UNSHOWN.
function exampleCopy({ listed = true } = {}) {
  const dir = temp("ont-example-");
  cpSync(join(TOP, "example"), dir, { recursive: true, filter: (src) => !src.startsWith(join(TOP, "example", "releases")) && !judgedRecord(src) });
  if (listed) {
    const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    cfg.mergeGate = { codes: { "enforcement-review-run-wording": ["VERDICT_RUN_UNSHOWN"] } };
    writeFileSync(join(dir, "ont.config.json"), JSON.stringify(cfg, null, 2));
  }
  const git = (...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV }).stdout.trim();
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "the copy");
  const check = (...args) => {
    const r = spawnSync(process.execPath, [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), ...args], { encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  return { dir, git, check };
}
const ofRuns = (e) => (existsSync(join(e.dir, "verify/runs")) ? readdirSync(join(e.dir, "verify/runs")) : []).filter((f) => f.includes(RUN_CHECK)).map((f) => readFileSync(join(e.dir, "verify/runs", f), "utf8")).filter((t) => /^Origin: run$/m.test(t));
const record = (e, args) => {
  assert.match(e.check("--run-start", RUN_CHECK).out, /started on/);
  return e.check("--run-record", RUN_CHECK, "--verdict", "pass", "--performer", "agent", "--by", "an agent (a provider)", ...args);
};
const RUN_RECORDS = [
  ["no way", ["--evidence", `the run log of ${RUN_CHECK}, 2026-12-03, kept outside`], /no way of its run/],
  ["a reading of the code on the working product", ["--way", "product", "--evidence", "read the code"], /reading of the code/],
  ["a part not touched, in the mockup", ["--way", "mockup", "--evidence", "not touched by this change"], /part not touched/],
  ["a path of the repository, blind", ["--way", "blind", "--evidence", "verify/overdue.md"], /a path of the repository/],
  ["a place named neither by the check nor by the date", ["--way", "product", "--evidence", "notes kept outside"], /names no place of the evidence of its run/],
  ["a way that is none of the three", ["--way", "screen", "--evidence", `https://example.org/runs/${RUN_CHECK}`], /way screen is not one of product, mockup, blind/],
];
for (const [name, args, why] of RUN_RECORDS)
  test(`[check.merge-gate.verdict-run-unshown] --run-record refuses a run with ${name}, naming why, and writes no record`, () => {
    const e = exampleCopy();
    const r = record(e, args);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /no record of the run written/);
    assert.match(r.out, why, r.out);
    assert.deepEqual(ofRuns(e), []);
  });
test("[check.merge-gate.verdict-run-unshown] --run-record writes a run on the working product, in the mockup and blind, each with its way and the place of its evidence", () => {
  const e = exampleCopy();
  for (const way of WAYS) {
    const r = record(e, ["--way", way, "--evidence", `https://example.org/runs/${RUN_CHECK}-${way}`]);
    assert.equal(r.code, 0, `${way}: ${r.out}`);
    assert.match(r.out, /RECORDED the run of check\.loan\.overdue-in-real-time/);
  }
  assert.deepEqual(ofRuns(e).map((t) => t.match(/^Way: (\S+)$/m)?.[1]).sort(), [...WAYS].sort());
});
test("[check.merge-gate.verdict-run-unshown] where the configuration does not list VERDICT_RUN_UNSHOWN, --run-record still refuses a run with no way and writes no record", () => {
  const e = exampleCopy({ listed: false });
  const r = record(e, ["--evidence", "notes kept outside"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no way of its run/, r.out);
  assert.deepEqual(ofRuns(e), []);
});

// ── The guard of the merge ───────────────────────────────────────────────────────────────────────────

function helpers(dir) {
  const put = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const add = (p, text) => put(p, `${readFileSync(join(dir, p), "utf8")}${text}`);
  const git = (...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg = "step") => {
    git("add", "-A");
    const r = spawnSync("git", ["-C", dir, "commit", "-q", "--allow-empty", "-m", msg], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, r.stderr);
    return git("rev-parse", "HEAD");
  };
  const tool = (script, args, env = {}) => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check", script), ...args, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...GIT_ENV, ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const gate = () => {
    const r = spawnSync(process.execPath, [join(dir, "tools/ont-check/merge-gate.mjs"), "guard", "--base", git("rev-parse", "main"), "--head", git("rev-parse", "HEAD"), "--config", join(dir, "ont.config.json")], { encoding: "utf8", env: GIT_ENV });
    return { code: r.status, out: `${r.stdout}${r.stderr}`, codes: [...r.stdout.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]) };
  };
  const list = () => {
    const r = tool("ont-check.mjs", ["--review", "main", "--json"]);
    const line = r.out.split("\n").find((l) => l.startsWith("REVIEW_JSON "));
    assert.ok(line, r.out);
    return JSON.parse(line.slice(12)).checks;
  };
  return { dir, put, add, git, commit, tool, gate, list };
}
function registry(entries) {
  const d = temp("ont-registry-");
  writeFileSync(join(d, "entries.json"), JSON.stringify(entries));
  writeFileSync(join(d, "registry.mjs"), `import { readFileSync } from "node:fs";\nconst e = JSON.parse(readFileSync(${JSON.stringify(join(d, "entries.json"))}, "utf8"))[process.argv[2]];\nif (!e) process.exit(1);\nconsole.log(JSON.stringify(e));\n`);
  return `${process.execPath} ${join(d, "registry.mjs")}`;
}
const ENGLISH = writeFile("yes");
const THE_RUN_CHECK = "check.thing.close-is-clear";
const TEMPLATE_RUN = new RegExp(THE_RUN_CHECK.replaceAll(".", "\\."));
const WEB = `https://example.org/runs/${THE_RUN_CHECK}`;
// The reviewer's table: a pass of each check of review read from the change, and the check of run as given.
const runRow = (way, evidence) => `| ${THE_RUN_CHECK} | pass | ${evidence} | | ${way} |`;
const briefLines = (out) => out.split("\n").filter((l) => /^(Task|Step|Narrow|Number|Statement-hash|Goal|Budget-new-input|Budget-output|Budget-reserve|Gate-paths|Commits|Done|Cause|Round-checks|Brief-time): /.test(l)).join("\n");
// A project of the templates whose base sets the gates of the task's state and of verdicts and, where asked,
// lists VERDICT_RUN_UNSHOWN; task t approved, and its work, a line of code of action.close, whose check of run
// the list of the change holds; done, the reviewer's table with the row of the check of run given, and a clean
// round of its result. Each test takes a copy of the approved state.
let approvedOnce = {};
function approvedTask(listed) {
  if (!approvedOnce[listed]) {
    const dir = temp("ont-run-evidence-");
    cpSync(join(TOP, "templates"), dir, { recursive: true });
    cpSync(TOOLS, join(dir, "tools/ont-check"), { recursive: true, filter: (src) => !src.includes(join("tools", "ont-check", "test")) });
    const p = helpers(dir);
    const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    Object.assign(cfg, {
      reviewRounds: { dir: "reviews/rounds" },
      taskRecords: { dir: "reviews/tasks" },
      verdicts: { dir: "reviews/runs" },
      records: { latinOnly: true, sealsFrom: true },
      mergeGate: { paths: ROOT_CFG.mergeGate.paths, codes: { t: ["TASK_UNNAMED"], ...(listed ? { "enforcement-review-run-wording": ["VERDICT_RUN_UNSHOWN"] } : {}) }, rules: ".github/merge-gate.json", taskState: true, verdicts: true },
      spend: { fromLogs: false },
      goals: { g: ["t"] },
      statements: { todoHeadings: ["What to do"] },
    });
    p.put("ont.config.json", JSON.stringify(cfg, null, 2));
    p.put(".github/merge-gate.json", JSON.stringify(RULES, null, 2));
    for (const d of ["reviews/rounds", "reviews/tasks", "reviews/runs"]) p.put(`${d}/.keep`, "");
    p.put("app/work.mjs", "// ont: ent.thing\nexport const work = 1;\n");
    p.git("init", "-q", "-b", "main");
    p.commit("main");
    const a = p.tool("approve.mjs", ["--kind", "publish", "--scope", "g", "--question", "50", "--english", ENGLISH], { ONT_REGISTRY_CMD: registry({ 50: { question: "Publish g?", options: [{ key: "a", meaning: "publish" }], answer: { by: "owner", date: "2026-12-03", option: "a" } } }) });
    assert.equal(a.code, 0, a.out);
    p.commit("the permission to publish");
    p.git("checkout", "-q", "-b", "task");
    const st = join(temp("ont-statement-"), "statement.md");
    writeFileSync(st, "# A statement\n\n## What to do\n\n1. one\n\nGate-paths: tools/ont-check/\nDone-when: true\nGoal: g\nBudget-new-input: 100000000\nBudget-output: 100000000\nBudget-reserve: 1.5\n");
    round(p, st, "statement", "By: m (p)\n");
    p.commit("a round of the statement");
    approvedOnce[listed] = { dir, st };
  }
  const dir = temp("ont-run-copy-");
  cpSync(approvedOnce[listed].dir, dir, { recursive: true });
  return { p: helpers(dir), st: approvedOnce[listed].st };
}
// A clean acceptance or a confirmed condition names its evidence (D-291): the commit of the brief, the last of its
// line Commits:, and the file of the work read at it.
const withEvidence = (brief, rest) => {
  if (!/^(Acceptance: (clean|pass)|Condition: holds)\s*$/m.test(rest) || /^Evidence:/m.test(rest)) return rest;
  const commit = (brief.match(/^Commits: (.+)$/m)?.[1] ?? "").trim().split(/\.{2,3}/).pop();
  return `${rest}\nEvidence:\n- commit ${commit}\n- read app/work.mjs:1`;
};
function round(p, st, step, rest) {
  const b = p.tool("round.mjs", ["brief", "t", "--step", step, "--statement", st]);
  assert.equal(b.code, 0, b.out);
  const r = p.tool("round.mjs", ["record", "t", "--from", writeFile(`${briefLines(b.out)}\n${withEvidence(b.out, rest)}\n`)]);
  assert.equal(r.code, 0, r.out);
}
function reviewedTask({ listed = true, run = runRow("product", WEB) } = {}) {
  const { p, st } = approvedTask(listed);
  p.add("app/work.mjs", "// ont: action.close\nexport const closing = 2;\n");
  const work = p.commit("the work");
  const d = p.tool("done.mjs", ["t", "--statement", st]);
  assert.equal(d.code, 0, d.out);
  p.commit("done");
  const checks = p.list();
  assert.ok(checks.some((c) => c.id === THE_RUN_CHECK && c.proof === "run"), JSON.stringify(checks));
  const rows = checks.map((c) => (c.id === THE_RUN_CHECK ? run : `| ${c.id} | pass | read the change |`));
  const v = p.tool("ont-check.mjs", ["--review", "main", "--record", writeFile(`By: a reviewer (another provider)\n\n${rows.join("\n")}\n`)]);
  p.commit("the verdicts");
  round(p, st, "result", "By: m (p)\n\nCondition: holds\nAcceptance: clean");
  p.commit("a round of the result");
  return { p, work, checks, recorded: v };
}
// A record of a pass of the check of run the pull request adds, with its seal, later than every other, on the
// commit of the work and at the check's stamp: a record a writer of the time before the rule wrote, or one
// written by hand.
const lateRecord = (p, work, checks, lines) => {
  const c = checks.find((x) => x.id === THE_RUN_CHECK);
  const body = [`Check: ${THE_RUN_CHECK}`, "Time: 2099-01-01T00:00:00Z", `Commit: ${work.slice(0, 7)}`, `Stamp: ${c.stamp}`, "Verdict: pass", "By: a reviewer (another provider)", "Performer: agent", ...lines, "Origin: review", ""].join("\n");
  p.put(`reviews/runs/20990101T000000Z-${THE_RUN_CHECK}-late.md`, sealed(body));
  p.commit("a later record of the check of run");
};

const GUARD_ATTACKS = [
  ["no way and its evidence the reading of the code", ["Evidence: read the code"]],
  ["the working product and its evidence the reading of the code", ["Way: product", "Evidence: read the code"]],
  ["the mockup and its evidence a part not touched", ["Way: mockup", "Evidence: not touched by this change"]],
  ["blind and no evidence", ["Way: blind"]],
  ["the working product and its evidence a path of the repository", ["Way: product", "Evidence: docs/run-guide.md"]],
  ["the working product and its evidence a place named neither by the check nor by the date", ["Way: product", "Evidence: notes kept outside"]],
];
for (const [name, lines] of GUARD_ATTACKS)
  test(`[check.merge-gate.verdict-run-unshown] with the code listed at the base, the guard refuses a pass of a check of run the pull request adds with ${name}: VERDICT_RUN_UNSHOWN`, () => {
    const { p, work, checks, recorded } = reviewedTask();
    assert.equal(recorded.code, 0, recorded.out);
    lateRecord(p, work, checks, lines);
    const g = p.gate();
    assert.ok(g.codes.includes("VERDICT_RUN_UNSHOWN"), g.out);
    assert.match(g.out, new RegExp(`${TEMPLATE_RUN.source}: 20990101T000000Z-${TEMPLATE_RUN.source}-late\\.md`), g.out);
  });

test("[check.merge-gate.verdict-run-unshown] where the base does not list the code, the guard reads a pass of a check of run with no way, its evidence the reading of the code, as before", () => {
  // The writers refuse such a record whatever the configuration lists: it is one written by hand.
  const { p, work, checks, recorded } = reviewedTask({ listed: false });
  assert.equal(recorded.code, 0, recorded.out);
  lateRecord(p, work, checks, ["Evidence: read the code"]);
  const g = p.gate();
  assert.deepEqual(g.codes, [], g.out);
  assert.match(g.out, /^GATE_OK$/m);
});

test("[check.merge-gate.verdict-run-unshown] with the code listed at the base, a record without a way the base holds is read as before, and so is a carry of it the pull request adds", () => {
  const { p, work, checks, recorded } = reviewedTask();
  assert.equal(recorded.code, 0, recorded.out);
  // The record moves to main, as one made before the merge of the task, and the task's branch takes main.
  lateRecord(p, work, checks, ["Evidence: read the code"]);
  const file = `reviews/runs/20990101T000000Z-${THE_RUN_CHECK}-late.md`;
  const text = readFileSync(join(p.dir, file), "utf8");
  p.git("checkout", "-q", "main");
  p.put(file, text);
  p.commit("a record of the time before the rule, on main");
  p.git("checkout", "-q", "task");
  p.git("merge", "-q", "--no-edit", "main");
  const g = p.gate();
  assert.ok(!g.codes.includes("VERDICT_RUN_UNSHOWN"), g.out);
});

for (const [way, evidence, said] of [
  ["product", WEB, "on the working product"],
  ["mockup", `the run log of ${THE_RUN_CHECK}, 2026-12-03, kept in the team's drive`, "in the mockup"],
  ["blind", `the reader's answers to ${THE_RUN_CHECK}, 20261203T100000Z, kept outside`, "blind"],
])
  test(`[check.merge-gate.verdict-run-unshown] with the code listed at the base, a pass of the check of run the reviewer's table gives ${said}, its evidence named, is written and passes the guard`, () => {
    const { p, recorded } = reviewedTask({ run: runRow(way, evidence) });
    assert.equal(recorded.code, 0, recorded.out);
    const g = p.gate();
    assert.deepEqual(g.codes, [], g.out);
    assert.match(g.out, /^GATE_OK$/m);
  });

test("[check.merge-gate.verdict-run-unshown] with the code listed, the reviewer's table that gives the check of run a pass read from the code is refused whole, naming why", () => {
  const { recorded } = reviewedTask({ run: runRow("", "read the code: the change touches no element") });
  assert.equal(recorded.code, 1, recorded.out);
  assert.match(recorded.out, new RegExp(`${TEMPLATE_RUN.source}: a pass of a check of run with no way of its run`));
});
