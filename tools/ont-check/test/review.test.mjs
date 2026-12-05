// --review <base>: the checks to review for a change (D-77). Each case copies the example into a git
// repository of its own, commits it, changes one artifact and asks which checks a reviewer must run.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const TOOLS = fileURLToPath(new URL("../", import.meta.url));
const EXAMPLE = fileURLToPath(new URL("../../../example/", import.meta.url));
// A record of a judged run, which judge.mjs record writes into the example's directory of verdicts on the
// executor's machine (D-202): it names a commit of this repository, which a copy has not, so the copies
// here leave such records out, committed or not (D-202).
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));
const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };

const patch = (dir, file, from, to) => {
  const path = join(dir, file);
  const text = readFileSync(path, "utf8");
  assert.ok(text.includes(from), `fixture text not found in ${file}: ${from}`);
  writeFileSync(path, text.replace(from, to));
};

// before edits the committed base, after edits the working tree; returns the output of --review HEAD.
const review = ({ before, after } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-review-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    before?.(dir);
    const git = (...args) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV });
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    after?.(dir);
    const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), "--review", "HEAD"], {
      encoding: "utf8",
    });
    return r.stdout + r.stderr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// The IDs of the checks listed under one heading of the review: of review or of run, the project's or
// the approach's (D-155).
const listed = (out, which, kind = "review") => {
  const start = out.indexOf(`Checks of ${kind} of the ${which}`);
  assert.ok(start >= 0, `no list of the ${which}'s checks in:\n${out}`);
  const rest = out.slice(start).split("\n").slice(1);
  const end = rest.findIndex((l) => !l.startsWith("  "));
  return rest
    .slice(0, end < 0 ? undefined : end)
    .map((l) => l.match(/^ {2}(check\.\S+)/)?.[1])
    .filter(Boolean);
};

const RENEW_EXPLAINED =
  "| `check.loan.renew-explained` | `action.renew` | ana's renewal is refused | she reads the screen | she understands why and when she can renew | review | |\n";

test("[check.agent-rules.review-definition-changed] lists the check of review of a concept whose definition changed", () => {
  const out = review({
    before: (dir) => patch(dir, "checks.md", "| `check.loan.overdue-in-real-time`", RENEW_EXPLAINED + "| `check.loan.overdue-in-real-time`"),
    after: (dir) =>
      patch(dir, "ontology.md", "refused while someone waits for the title. |", "refused, with the reason, while someone waits for the title. |"),
  });
  assert.match(out, /Touched concepts \(1\): action\.renew\n/);
  assert.deepEqual(listed(out, "project"), ["check.loan.renew-explained"]);
  assert.ok(listed(out, "approach").includes("check.concept.definition-says-what"), out);
  // A changed definition is a change of meaning: whether it is decided is a check of review (D-270).
  assert.ok(listed(out, "approach").includes("check.decision.meaning-change-decided"), out);
});

test("[check.agent-rules.review-code-changed] lists the checks of review and of run of the concepts a changed code file names, here one of run", () => {
  const out = review({ after: (dir) => appendFileSync(join(dir, "app/library.mjs"), "// a change\n") });
  assert.deepEqual(listed(out, "project"), []);
  assert.deepEqual(listed(out, "project", "run"), ["check.loan.overdue-in-real-time"]);
  const approach = listed(out, "approach");
  assert.ok(approach.includes("check.implementation-row.true"), out);
  assert.ok(approach.includes("check.concept.code-from-ontology"), out);
  assert.ok(approach.includes("check.agent-rules.code-reviewed-for-errors"), out);
  assert.ok(!approach.includes("check.concept.definition-says-what"), out);
});

test("[check.agent-rules.review-code-changed] a file a doc set names one by one is still read as code (D-96)", () => {
  const out = review({
    before: (dir) => patch(dir, "ont.config.json", '"docSets": [', '"docSets": [\n    { "name": "pages", "files": ["app/library.mjs"], "cover": [] },'),
    after: (dir) => appendFileSync(join(dir, "app/library.mjs"), "// a change\n"),
  });
  assert.match(out, /Kinds of artifact: [^\n]*code/);
  assert.match(out, /Kinds of artifact: [^\n]*docs/);
  assert.deepEqual(listed(out, "project", "run"), ["check.loan.overdue-in-real-time"]);
});

test("[check.agent-rules.review-code-errors-listed] lists the check of errors and security for a new code file that names no concept", () => {
  const out = review({ after: (dir) => writeFileSync(join(dir, "app/format.mjs"), "export const pad = (s) => String(s).padStart(2, '0');\n") });
  assert.match(out, /Kinds of artifact: code\n/);
  assert.ok(listed(out, "approach").includes("check.agent-rules.code-reviewed-for-errors"), out);
});

test("[check.agent-rules.review-catalogue-changed] lists the approach's checks of the catalogue when a check changes", () => {
  const out = review({
    after: (dir) => patch(dir, "checks.md", "her loans show it overdue the next day", "her loans show it overdue on the next day"),
  });
  assert.match(out, /Kinds of artifact: catalogue\n/);
  assert.ok(listed(out, "approach").includes("check.check.product-terms"), out);
  assert.deepEqual(listed(out, "approach", "run"), ["check.check.blind-derivation"]);
  assert.ok(!listed(out, "approach").includes("check.check.blind-derivation"), out);
  assert.ok(listed(out, "approach").includes("check.decision.meaning-change-decided"), out);
});

test("[check.agent-rules.review-ticket-changed] lists the approach's checks of tickets when a ticket changes", () => {
  const out = review({ after: (dir) => appendFileSync(join(dir, "issues/0003-serve-the-hold-queue.md"), "\nA note.\n") });
  assert.match(out, /Kinds of artifact: tickets\n/);
  assert.ok(listed(out, "approach").includes("check.ticket.no-behavior"), out);
  assert.ok(!listed(out, "approach").includes("check.decision.meaning-change-decided"), out);
});

test("[check.agent-rules.review-doc-changed] counts a changed section as touched when another section of its page has the same anchor", () => {
  const out = review({
    before: (dir) => appendFileSync(join(dir, "help/borrowing.md"), "\n<!-- ont: action.return -->\n## Returning late\n\nBring it back anyway.\n"),
    after: (dir) => patch(dir, "help/borrowing.md", "The loan closes at once", "The loan closes at the desk at once"),
  });
  assert.match(out, /Touched concepts \(1\): action\.return\n/);
  assert.ok(listed(out, "approach").includes("check.doc-section.anchored"), out);
});

// reviewPaths (D-80): a changed data file touches the concepts its directory names.
const withData = (concepts) => (dir) => {
  patch(dir, "checks.md", "| `check.loan.overdue-in-real-time`", RENEW_EXPLAINED + "| `check.loan.overdue-in-real-time`");
  if (concepts) patch(dir, "ont.config.json", '"root": "."', `"root": ".",\n  "reviewPaths": [{ "dir": "data", "concepts": ${JSON.stringify(concepts)} }]`);
  mkdirSync(join(dir, "data"), { recursive: true });
  writeFileSync(join(dir, "data/renewals.json"), '{ "renewals": { "value": 2, "kind": "fact", "sources": ["rules-page"] } }\n');
};
const changeData = (dir) => writeFileSync(join(dir, "data/renewals.json"), '{ "renewals": { "value": 3, "kind": "fact", "sources": ["rules-page"] } }\n');

test("[check.agent-rules.review-path-touches] lists the check of review of the concept a changed data file's directory names", () => {
  const out = review({ before: withData(["action.renew"]), after: changeData });
  assert.match(out, /Touched concepts \(1\): action\.renew\n/);
  assert.deepEqual(listed(out, "project"), ["check.loan.renew-explained"]);
});

test("[check.agent-rules.review-path-absent] finds nothing to review in a changed data file without reviewPaths", () => {
  const out = review({ before: withData(null), after: changeData });
  assert.match(out, /REVIEW HEAD: nothing to review \(1 files changed\)/);
});

test("[check.agent-rules.review-path-unknown] fails on a concept under reviewPaths that the ontology does not define", () => {
  const out = review({ before: withData(["field.case.no-such"]) });
  assert.match(out, /ERROR · concepts under reviewPaths that the ontology does not define \(1\):\n {2}field\.case\.no-such\n/);
});

test("[check.agent-rules.review-path-unchecked] fails on a concept under reviewPaths without a check of review or run", () => {
  const out = review({ before: withData(["edge.loan.item"]) });
  assert.match(out, /ERROR · concepts under reviewPaths without a check of review or run in the catalogue \(1\):\n {2}edge\.loan\.item\n/);
});

test("[check.agent-rules.review-skips-runs] leaves the verdict records out of the change it reviews", () => {
  const out = review({
    after: (dir) => {
      mkdirSync(join(dir, "verify/runs"), { recursive: true });
      writeFileSync(join(dir, "verify/runs/20261105T090000Z-check.loan.overdue-in-real-time-a1b2.md"), "Check: check.loan.overdue-in-real-time\n");
    },
  });
  assert.match(out, /REVIEW HEAD: nothing to review \(0 files changed\)/);
});

test("[check.agent-rules.review-nothing] says there is nothing to review when nothing changed", () => {
  const out = review();
  assert.match(out, /REVIEW HEAD: nothing to review \(0 files changed\)/);
});

// The checks of a judge and of the screens go to the reviewer only when the change touches a judge, its
// verdicts, a judged check, a view or a screen, or when what a changed file is cannot be told (D-98).
const JUDGE = ["check.check.judge-sees-the-check", "check.check.verdict-kept"];
const SCREENS = ["check.check.view-states-judged", "check.check.screens-outside"];
const has = (out, ids) => ids.filter((id) => listed(out, "approach").includes(id));

test("[check.agent-rules.review-judge-screens-touched] a fix of code and its unit test that touch no judge and no view get none of them", () => {
  const out = review({
    after: (dir) => {
      appendFileSync(join(dir, "app/library.mjs"), "// a change\n");
      appendFileSync(join(dir, "app/library.test.mjs"), "// a change\n");
    },
  });
  assert.ok(listed(out, "approach").includes("check.test.does-what-it-says"), out);
  assert.deepEqual(has(out, [...JUDGE, ...SCREENS]), [], out);
});

test("[check.agent-rules.review-judge-screens-touched] a changed test of a judged suite gets them", () => {
  const out = review({ after: (dir) => appendFileSync(join(dir, "judged/library.judged.mjs"), "// a change\n") });
  assert.deepEqual(has(out, [...JUDGE, ...SCREENS]), [...JUDGE, ...SCREENS], out);
});

test("[check.agent-rules.review-judge-screens-touched] a unit test that starts to call the judge gets the checks of a judge", () => {
  const out = review({ after: (dir) => appendFileSync(join(dir, "app/library.test.mjs"), "import { judge } from '../../tools/ont-check/judge.mjs';\nawait judge();\n") });
  assert.deepEqual(has(out, JUDGE), JUDGE, out);
});

test("[check.agent-rules.review-judge-screens-touched] a unit test that calls the judge through an adapter, with a space before the call, gets them", () => {
  const out = review({
    before: (dir) => writeFileSync(join(dir, "app/ask.mjs"), "export { judge } from '../../tools/ont-check/judge.mjs';\n"),
    after: (dir) => appendFileSync(join(dir, "app/library.test.mjs"), "import * as a from './ask.mjs';\nawait a.judge /* the model */ (1);\n"),
  });
  assert.deepEqual(has(out, JUDGE), JUDGE, out);
});

test("[check.agent-rules.review-judge-screens-touched] a changed view row gets the checks of the screens", () => {
  const out = review({
    after: (dir) => {
      patch(dir, "ontology.md", "Titles with search, availability and queue length.", "Titles with search, availability, the queue's length.");
      appendFileSync(join(dir, "app/library.mjs"), "// a change\n");
    },
  });
  assert.deepEqual(has(out, SCREENS), SCREENS, out);
});

test("[check.agent-rules.review-judge-screens-touched] a changed judged check of the catalogue gets them", () => {
  const out = review({
    after: (dir) => patch(dir, "checks.md", "ana already has five loans, her limit", "ana already has five loans, which is her limit"),
  });
  assert.deepEqual(has(out, [...JUDGE, ...SCREENS]), [...JUDGE, ...SCREENS], out);
});

test("[check.agent-rules.review-judge-screens-touched] a file the configuration does not know keeps them, in doubt", () => {
  // A changed unit test lists the Check section; a file beside it that nothing describes keeps them all.
  // Alone, such a file brings nothing to review (D-80, check.agent-rules.review-path-absent): doubt keeps
  // a check that would be listed, and adds none.
  const out = review({
    after: (dir) => {
      appendFileSync(join(dir, "app/library.test.mjs"), "// a change\n");
      writeFileSync(join(dir, "notes.txt"), "a note\n");
    },
  });
  assert.deepEqual(has(out, [...JUDGE, ...SCREENS]), [...JUDGE, ...SCREENS], out);
});

// A round briefed after stagnation (D-184): the brief kept in the working copy carries Cause:, and the
// reviewer gives the check of the analysis of the cause its verdict whatever the change touches.
const CAUSE_CHECK = "check.review-round.redesign-after-stagnation";
const reviewAndRecord = ({ before, cause }) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-review-cause-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    before?.(dir);
    const git = (...args) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV });
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    // A change of code that touches none of the check's concepts.
    appendFileSync(join(dir, "app/library.mjs"), "// a change\n");
    mkdirSync(join(dir, ".git/ont-briefs"), { recursive: true });
    const lines = ["Task: t", "Step: result-review", "Narrow: false", "Number: 2", `Statement-hash: ${"a".repeat(64)}`, "Commits: 0000000", ...(cause ? [`Cause: ${"b".repeat(64)}`] : []), "Brief-time: 2026-11-24T00:00:00Z"];
    writeFileSync(join(dir, ".git/ont-briefs/t-result-review.brief"), `${lines.join("\n")}\n`);
    const run = (...args) => {
      const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), "--review", "HEAD", ...args], { encoding: "utf8" });
      return { code: r.status, out: r.stdout + r.stderr };
    };
    const out = run().out;
    const ids = [...new Set(["project", "approach"].flatMap((w) => ["review", "run"].flatMap((k) => (out.includes(`Checks of ${k} of the ${w}`) ? listed(out, w, k) : []))))];
    // Every listed check gets a verdict, and the check of the analysis of the cause gets one in any case.
    const rows = [...new Set([...ids, CAUSE_CHECK])].map((id) => `| ${id} | ${id === CAUSE_CHECK ? "pass" : "not applicable"} | ${id === CAUSE_CHECK ? "the analysis names the cause" : "not of this change"} |`);
    const table = join(dir, "..", `${dir.split("/").pop()}-verdicts.md`);
    writeFileSync(table, ["By: m", "", "| Check | Verdict | Evidence or reason |", "| --- | --- | --- |", ...rows, ""].join("\n"));
    const record = run("--record", table);
    rmSync(table, { force: true });
    let records = [];
    try {
      records = readdirSync(join(dir, "verify/runs")).filter((f) => f.includes(CAUSE_CHECK));
    } catch {}
    return { out, record, records };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("[check.agent-rules.review-cause-listed] a kept brief with Cause: lists the check of the analysis of the cause for a change that touches none of its concepts, the approach's, and the verdict is recorded; without Cause: it is not listed and its verdict is refused", () => {
  const after = reviewAndRecord({ cause: true });
  assert.ok(listed(after.out, "approach").includes(CAUSE_CHECK), after.out);
  assert.match(after.out, new RegExp(`^After stagnation: the brief kept for t carries Cause:, so ${CAUSE_CHECK.replaceAll(".", "\\.")} is listed`, "m"));
  assert.equal(after.record.code, 0, after.record.out);
  assert.match(after.record.out, /RECORDED \d+ verdicts/);
  assert.equal(after.records.length, 1, after.record.out);

  const plain = reviewAndRecord({ cause: false });
  assert.ok(!listed(plain.out, "approach").includes(CAUSE_CHECK), plain.out);
  assert.doesNotMatch(plain.out, /^After stagnation:/m);
  assert.notEqual(plain.record.code, 0, plain.record.out);
  assert.match(plain.record.out, new RegExp(`${CAUSE_CHECK.replaceAll(".", "\\.")}: not a check the review lists: it is listed after stagnation while the round's brief`));
  assert.equal(plain.records.length, 0);
});

test("[check.agent-rules.review-cause-listed] where the project's catalogue has the check of the analysis of the cause, a kept brief with Cause: lists the project's, not the approach's", () => {
  // A section of the catalogue of its own, with its Not traced line: a check of the process is in no trace.
  const section = [
    "## Review round",
    "",
    "| Check | Concepts | GIVEN | WHEN | THEN | Proof | Covers |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    `| \`${CAUSE_CHECK}\` | \`action.renew\` | a round after stagnation | a reviewer reads the analysis | it names the cause | review | |`,
    "",
    `- Not traced: \`${CAUSE_CHECK}\` — a review of the process, not of the library.`,
    "",
    "## History",
  ].join("\n");
  const own = (dir) => patch(dir, "checks.md", "## History", section);
  const r = reviewAndRecord({ cause: true, before: own });
  assert.ok(listed(r.out, "project").includes(CAUSE_CHECK), r.out);
  assert.ok(!listed(r.out, "approach").includes(CAUSE_CHECK), r.out);
  // The example's ontology has no section of review rounds, so the full check that follows the record
  // reports the added section; the verdict is recorded before it.
  assert.match(r.record.out, /RECORDED \d+ verdicts/);
  assert.equal(r.records.length, 1, r.record.out);
});

// The selection of the table of the audit rows (D-202): a project named under external with its own
// configuration beside its ontology, read by that configuration, and the checks listed by name for the part
// of an artifact a change touches.
const TOP = fileURLToPath(new URL("../../../", import.meta.url));
// A repository of this repository's files but its records, committed; after edits the working tree, and the
// output of the root's --review HEAD is returned.
const rootReview = (after) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-review-root-"));
  try {
    const files = spawnSync("git", ["-C", TOP, "ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1 << 26 }).stdout.split("\n").filter((f) => f && !f.startsWith("reviews/") && !(existsSync(join(TOP, f)) && judgedRecord(join(TOP, f))));
    for (const f of files) {
      try {
        mkdirSync(join(dir, f, ".."), { recursive: true });
        cpSync(join(TOP, f), join(dir, f));
      } catch {}
    }
    const git = (...args) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV });
    git("init", "-q");
    // No automatic maintenance of git in the background, still writing in the copy when its case removes it.
    git("config", "gc.auto", "0");
    git("config", "maintenance.auto", "false");
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    after(dir);
    const r = spawnSync("node", [join(dir, "tools/ont-check/ont-check.mjs"), "--config", join(dir, "ont.config.json"), "--review", "HEAD"], { encoding: "utf8", maxBuffer: 1 << 26 });
    return r.stdout + r.stderr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const all = (out) => [...listed(out, "approach"), ...listed(out, "approach", "run"), ...listed(out, "project"), ...listed(out, "project", "run")];

test("[check.agent-rules.audit-rows-held] at the root, a changed map, mockup or catalogue of the example, a project the root names under external, lists the approach's checks for those kinds by the example's configuration", () => {
  const map = rootReview((dir) => patch(dir, "example/mockup/ontology-map.md", "| renews the loan ", "| renews the loan; never offered to staff "));
  assert.match(map, /Kinds of artifact: [^\n]*mockup/);
  for (const id of ["check.map-row.by-screen", "check.map-row.limits-in-ontology", "check.mockup-element.fictional-data"]) assert.ok(all(map).includes(id), `${id}\n${map}`);
  assert.ok(listed(map, "approach", "run").includes("check.mockup-element.label-is-true"), map);
  const catalogue = rootReview((dir) => patch(dir, "example/checks.md", "| she checks out a sixth item ", "| checkout(item, member) is called "));
  assert.ok(all(catalogue).includes("check.check.product-terms"), catalogue);
  // The root's own files are not read by the example's configuration: a change of the approach's ticket
  // lists the checks of tickets, and none of the mockup.
  const ticket = rootReview((dir) => appendFileSync(join(dir, "issues/0021-reviewer-session-missed-by-the-count.md"), "\nA note.\n"));
  assert.ok(all(ticket).includes("check.ticket.no-behavior"), ticket);
  assert.ok(!all(ticket).some((id) => id.startsWith("check.mockup-element.") || id.startsWith("check.map-row.")), ticket);
});

test("[check.agent-rules.audit-rows-held] a changed implementation table or a changed line of known divergences lists their checks by name, and a change of an ontology lists the checks of a reason, a deferral and a value; a ticket the check of a deferral", () => {
  const table = review({ after: (dir) => patch(dir, "ontology.md", "| placement only; nothing serves the queue until `hook.hold-ready` |", "| placement only; the queue is not served yet                      |") });
  for (const id of ["check.implementation-row.true", "check.implementation-row.updated-with-code"]) assert.ok(listed(table, "approach").includes(id), `${id}\n${table}`);
  assert.ok(!listed(table, "approach").includes("check.divergence.only-contradictions"), table);
  const divergence = review({ after: (dir) => patch(dir, "ontology.md", "- **Loan.** Renewal does not know who renews", "- **Hold.** The expiry of a reservation is not built yet (`hook.hold-expire`).\n- **Loan.** Renewal does not know who renews") });
  for (const id of ["check.divergence.only-contradictions", "check.divergence.becomes-work"]) assert.ok(listed(divergence, "approach").includes(id), `${id}\n${divergence}`);
  assert.ok(!listed(divergence, "approach").includes("check.implementation-row.true"), divergence);
  const note = review({ after: (dir) => patch(dir, "ontology.md", "- `rule.loan-period` is the same for every title (D-01).", "- `rule.loan-period` is the same for every title and every member (D-01).") });
  for (const id of ["check.decision.cited-where-arbitrary", "check.decision.deferral-returns", "check.decision.number-by-role"]) assert.ok(listed(note, "approach").includes(id), `${id}\n${note}`);
  assert.ok(!listed(note, "approach").includes("check.implementation-row.true") && !listed(note, "approach").includes("check.divergence.becomes-work"), note);
  const ticket = review({ after: (dir) => appendFileSync(join(dir, "issues/0003-serve-the-hold-queue.md"), "\n- out of scope: holds on a specific item.\n") });
  assert.ok(listed(ticket, "approach").includes("check.decision.deferral-returns"), ticket);
  assert.ok(!listed(ticket, "approach").includes("check.decision.cited-where-arbitrary"), ticket);
});

test("[check.agent-rules.audit-rows-held] where the oracle is on, a changed adapter or a test that registers a comparison lists the checks of the formal forms; code that names neither does not", () => {
  const adapter = review({ after: (dir) => patch(dir, "app/adapter.mjs", "export const diverges = {};", 'export const diverges = { "check.loan.renew-twice": { ticket: "#5 Only the borrower renews a loan", allows: () => true } };') });
  const compare = review({ after: (dir) => appendFileSync(join(dir, "app/oracle.test.mjs"), `\ncompareTest("[check.formal-form.${"code-compared"}] compares nothing", () => {});\n`) });
  for (const out of [adapter, compare]) for (const id of ["check.formal-form.code-compared", "check.formal-form.not-the-product"]) assert.ok(listed(out, "approach").includes(id), `${id}\n${out}`);
  const code = review({ after: (dir) => appendFileSync(join(dir, "app/library.mjs"), "// a change\n") });
  assert.ok(!listed(code, "approach").some((id) => id.startsWith("check.formal-form.")), code);
});

test("[check.agent-rules.audit-rows-held] at the root, a changed section of the page of profiles lists the check of profiles, and a file of code that names no concept is read as code", () => {
  const profile = rootReview((dir) => patch(dir, "docs/profiles.md", "For a product in which a model writes values that people read", "For a product in which a model writes values that people read. Required, and checked by the tool: a person reads each one"));
  assert.ok(all(profile).includes("check.profile.requires-checkable"), profile);
  const other = rootReview((dir) => patch(dir, "docs/principles.md", "Renaming a term changes the text of its row. The ID stays.", "Renaming a term changes the text of its row; the ID stays."));
  assert.ok(!all(other).includes("check.profile.requires-checkable"), other);
  const ownerless = rootReview((dir) => writeFileSync(join(dir, "tools/spend-total.mjs"), "export const total = (xs) => xs.reduce((a, b) => a + b, 0);\n"));
  assert.match(ownerless, /Kinds of artifact: code\n/);
  for (const id of ["check.concept.code-from-ontology", "check.implementation-row.code-names-concepts"]) assert.ok(all(ownerless).includes(id), `${id}\n${ownerless}`);
});

// ── The events of a diff in the repository of the approach (task enforcement-review-selector-gates, D-292) ──
// A copy of the example read as the repository of the approach: its configuration names approachIds, and its
// agents' instructions carry the sentence of the obligation of a mechanism decided first, as the root's
// AGENTS.md does. Each case is a diff with its one event; the old side is the commit --review is given.
const OBLIGATION = "- **New mechanisms need a decision.** A new check, generator or format rule is recorded in `decisions.md` before it is implemented (`rule.mechanism-decided`, D-56).\n";
const asApproach = (dir, extra = {}) => {
  const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
  Object.assign(cfg, { approachIds: { out: "approach.json", events: true } }, extra);
  writeFileSync(join(dir, "ont.config.json"), JSON.stringify(cfg, null, 2));
  appendFileSync(join(dir, "AGENTS.md"), `\n## Process\n\n${OBLIGATION}- **Commit every change.** Every change ends with a commit of its own files.\n`);
};
const approachReview = ({ before, after, cfg = {} } = {}) =>
  review({
    before: (dir) => {
      asApproach(dir, cfg);
      before?.(dir);
    },
    after,
  });
const MECH = "check.merge-gate.mechanism-decided";
const lists = (out, id) => !/: nothing to review/.test(out) && all(out).includes(id);
const NEW_CHECK = "| `check.loan.renew-limit-shown` | `rule.renewal` | ana renews a third time | she reads the screen | it says she has used both renewals | review | |\n";
const NEW_RULE = "|           | `rule.renewal-staff`     | Staff renewal        |                  | Staff may renew a loan once more than a member may.                                                         |\n";

test("[check.agent-rules.review-mechanism-events] in the repository of the approach, a check added to the catalogue lists the check of a mechanism decided first", () => {
  const out = approachReview({ after: (dir) => patch(dir, "checks.md", "| `check.loan.overdue-in-real-time`", NEW_CHECK + "| `check.loan.overdue-in-real-time`") });
  assert.ok(lists(out, MECH), out);
});

test("[check.agent-rules.review-mechanism-events] in the repository of the approach, a definition row added to the ontology lists the check of a mechanism decided first", () => {
  const out = approachReview({ after: (dir) => patch(dir, "ontology.md", "|           | `rule.renewal`           |", NEW_RULE + "|           | `rule.renewal`           |") });
  assert.ok(lists(out, MECH), out);
});

test("[check.agent-rules.review-mechanism-events] in the repository of the approach, a new generator at a path no list of the configuration and no implementation row names lists the check of a mechanism decided first", () => {
  const out = approachReview({ after: (dir) => (mkdirSync(join(dir, "scripts"), { recursive: true }), writeFileSync(join(dir, "scripts/gen-index.mjs"), "import { writeFileSync } from 'node:fs';\nwriteFileSync('index.md', '# Index\\n');\n")) });
  assert.ok(lists(out, MECH), out);
});

test("[check.agent-rules.review-mechanism-events] in the repository of the approach, a new diagnostic in a file of code that was there lists the check of a mechanism decided first", () => {
  const out = approachReview({ after: (dir) => appendFileSync(join(dir, "app/library.mjs"), 'export const audit = (report, bad) => report("loans out of order", bad);\n') });
  assert.ok(lists(out, MECH), out);
});

test("[check.agent-rules.review-mechanism-events] in the repository of the approach, a change of the sentence of the obligation lists the check of a mechanism decided first", () => {
  const out = approachReview({ after: (dir) => patch(dir, "AGENTS.md", "before it is implemented (`rule.mechanism-decided`", "before its code is written (`rule.mechanism-decided`") });
  assert.ok(lists(out, MECH), out);
});

// The obligation's place is found in the snapshot of the base of the review by its text, never by the
// coordinates of another commit, nor by the working tree; the records of the keys of the audit, the section
// of stages and gates, are on the base or only at the head of the branch.
const RECORDS = "\n## Stages and gates\n\n| Key | Stage | Gate or mark | Held by | Reason |\n| --- | --- | --- | --- | --- |\n| `AGENTS.md:22#1` | ontology-and-decision | gate | `check.merge-gate.mechanism-decided` | the sentence of a mechanism decided first |\n";
const INSERTED = "## Before\n\nA line put above the obligation.\nAnother line.\n\n";
const history = ({ records = "base", advance = false, branch, base = "main" }) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-review-history-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    asApproach(dir, { headings: { ...JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8")).headings, gates: "## Stages and gates" } });
    if (records === "base") appendFileSync(join(dir, "ontology.md"), RECORDS);
    const git = (...args) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV });
    const commit = (m) => (git("add", "-A"), git("commit", "-q", "-m", m));
    git("init", "-q", "-b", "main");
    commit("main");
    git("checkout", "-q", "-b", "work");
    if (records === "head") appendFileSync(join(dir, "ontology.md"), RECORDS), commit("the records, at the head alone");
    if (advance) {
      git("checkout", "-q", "main");
      patch(dir, "AGENTS.md", "## Process\n", `${INSERTED}## Process\n`);
      commit("main moves on: lines above the obligation");
      git("checkout", "-q", "work");
      assert.equal(git("merge", "-q", "--no-edit", "main").status, 0);
    }
    branch(dir);
    const from = git("merge-base", base, "HEAD").stdout.trim();
    const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), "--review", from], { encoding: "utf8" });
    return r.stdout + r.stderr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const dropObligation = (dir) => patch(dir, "AGENTS.md", OBLIGATION, "");

test("[check.agent-rules.review-mechanism-events] the removal of the obligation, its records on the base, lists the check of a mechanism decided first", () => {
  assert.ok(lists(history({ branch: dropObligation }), MECH));
});

test("[check.agent-rules.review-mechanism-events] on a base that moved on by lines above the obligation, the branch updated from it: the removal lists the check, the same insertion alone does not, an edit of the shifted obligation does", () => {
  assert.ok(lists(history({ advance: true, branch: dropObligation }), MECH));
  const alone = history({ branch: (dir) => patch(dir, "AGENTS.md", "## Process\n", `${INSERTED}## Process\n`) });
  assert.ok(!lists(alone, MECH), alone);
  assert.ok(lists(history({ advance: true, branch: (dir) => patch(dir, "AGENTS.md", "format rule is recorded", "format rule is written") }), MECH));
});

test("[check.agent-rules.review-mechanism-events] on a base that moved on with no records of the keys, which only the head of the branch holds, the removal lists the check by the place of the obligation's text in the base", () => {
  assert.ok(lists(history({ records: "head", advance: true, branch: dropObligation }), MECH));
});

// The class "the selection of an obligation depends on IDs written in its sentence, not on the records of the
// base" (finding 2 of the result round 1 of the task enforcement-review-selector-gates). The real sentence on
// the base names no concept: "(D-56)" alone. Its record of stages and gates names its key, file:line#n, a row
// of the file at the commit of the audit that auditKeys names, and the checks that hold it; the obligation is
// found by that row's text in the snapshot of the base, wherever lines above it moved it, and its removal or
// edit lists the checks of review its record names, in the agents' instructions or in any other file, the
// records on the base or at the head alone. The same insertion alone lists nothing.
const BARE = "- **New mechanisms need a decision.** A new check, generator or format rule is recorded in `decisions.md` before it is implemented (D-56).\n";
const BARE_DEFER = "Work put off is written with the condition on which it is taken up again (D-49).\n";
const DEFER = "check.decision.question-as-tentative";
const recordsOf = (rows) => `\n## Stages and gates\n\n| Key | Stage | Gate or mark | Held by | Reason |\n| --- | --- | --- | --- | --- |\n${rows.map(([key, holder]) => `| \`${key}\` | ontology-and-decision | gate | \`${holder}\` | an obligation of the prose |\n`).join("")}`;
const bareHistory = ({ records = "base", advance = false, branch }) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-review-bare-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    Object.assign(cfg, { approachIds: { out: "approach.json", events: true }, headings: { ...cfg.headings, gates: "## Stages and gates" }, auditKeys: "audit-keys.json" });
    writeFileSync(join(dir, "ont.config.json"), JSON.stringify(cfg, null, 2));
    appendFileSync(join(dir, "AGENTS.md"), `\n## Process\n\n${BARE}- **Commit every change.** Every change ends with a commit of its own files.\n`);
    mkdirSync(join(dir, "process"), { recursive: true });
    writeFileSync(join(dir, "process/work.md"), `# Work\n\nA first line.\n\n${BARE_DEFER}\nA last line.\n`);
    const git = (...args) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV });
    const commit = (m) => (git("add", "-A"), git("commit", "-q", "-m", m));
    git("init", "-q", "-b", "main");
    commit("the commit of the audit");
    const audit = git("rev-parse", "HEAD").stdout.trim();
    const lineOf = (file, text) => readFileSync(join(dir, file), "utf8").split("\n").indexOf(text.trimEnd()) + 1;
    const rows = [[`AGENTS.md:${lineOf("AGENTS.md", BARE)}#1`, MECH], [`process/work.md:${lineOf("process/work.md", BARE_DEFER)}#1`, DEFER]];
    writeFileSync(join(dir, "audit-keys.json"), JSON.stringify({ audit, keys: rows.map(([key]) => ({ key, group: "G6", stage: "ontology-and-decision", decision: "gate", task: "t" })) }, null, 2));
    if (records === "base") appendFileSync(join(dir, "ontology.md"), recordsOf(rows));
    commit("main");
    git("checkout", "-q", "-b", "work");
    if (records === "head") appendFileSync(join(dir, "ontology.md"), recordsOf(rows)), commit("the records, at the head alone");
    if (advance) {
      git("checkout", "-q", "main");
      patch(dir, "AGENTS.md", "## Process\n", `${INSERTED}## Process\n`);
      patch(dir, "process/work.md", "A first line.\n", `A first line.\n${INSERTED}`);
      commit("main moves on: lines above the obligations");
      git("checkout", "-q", "work");
      assert.equal(git("merge", "-q", "--no-edit", "main").status, 0);
    }
    branch(dir);
    const from = git("merge-base", "main", "HEAD").stdout.trim();
    const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), "--review", from], { encoding: "utf8" });
    return r.stdout + r.stderr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("[check.agent-rules.review-mechanism-events] an obligation whose sentence names no concept is found by its record and the text of its row at the commit of the audit in the snapshot of the base: its removal or edit lists the checks its record names, in the agents' instructions or another file, the records on the base or at the head alone, the base moved on or not; the insertion alone lists nothing", () => {
  const wrong = [];
  const cases = [
    ["the removal of the obligation of the agents' instructions, its records on the base", { branch: (dir) => patch(dir, "AGENTS.md", BARE, "") }, MECH, true],
    ["an edit of the obligation of the agents' instructions", { branch: (dir) => patch(dir, "AGENTS.md", "format rule is recorded", "format rule is written") }, MECH, true],
    ["the removal on a base that moved on", { advance: true, branch: (dir) => patch(dir, "AGENTS.md", BARE, "") }, MECH, true],
    ["an edit of the shifted obligation on a base that moved on", { advance: true, branch: (dir) => patch(dir, "AGENTS.md", "format rule is recorded", "format rule is written") }, MECH, true],
    ["the removal on a base that moved on, the records at the head alone", { records: "head", advance: true, branch: (dir) => patch(dir, "AGENTS.md", BARE, "") }, MECH, true],
    ["the removal of an obligation of another file", { branch: (dir) => patch(dir, "process/work.md", BARE_DEFER, "") }, DEFER, true],
    ["an edit of the shifted obligation of another file, the records at the head alone", { records: "head", advance: true, branch: (dir) => patch(dir, "process/work.md", "with the condition", "with a condition") }, DEFER, true],
    ["the insertion alone above the obligation", { branch: (dir) => patch(dir, "AGENTS.md", "## Process\n", `${INSERTED}## Process\n`) }, MECH, false],
    ["the insertion alone above the obligation of another file", { branch: (dir) => patch(dir, "process/work.md", "A first line.\n", `A first line.\n${INSERTED}`) }, DEFER, false],
  ];
  for (const [name, opts, id, selects] of cases) {
    const out = bareHistory(opts);
    if (lists(out, id) !== selects) wrong.push(`${name}: ${id} ${selects ? "not listed" : "listed"}`);
  }
  assert.deepEqual(wrong, []);
});

// The class "the reading of diagnostics takes comments for executable events" (finding 3 of the result round 1
// of the task enforcement-review-selector-gates): a label of a report, a code or a pattern mapped to checks
// that only a comment, line or block, or a string, single, double or a template, holds is no diagnostic, and
// lists no check of a mechanism; the same added as code lists it.
test("[check.agent-rules.review-mechanism-events] a diagnostic that only a comment or a string holds, a label of a report, a code or a pattern mapped to checks, lists no check of a mechanism; the same added as code does", () => {
  const wrong = [];
  const cases = [
    ["a label of a report in a line comment", '// An example of a diagnostic: report("a label explained in a comment", bad);\n', false],
    ["a label, a code and a map in a block comment", '/* report("a label in a block comment", bad);\n   code: "E_BLOCK" and [/^a label$/, ["check.loan.x"]] */\n', false],
    ["a code in a comment of documentation", '/**\n * Returns { code: "E_DOC" } on a bad loan.\n */\nexport const documented = 1;\n', false],
    ["a map in a line comment", '// the map reads [/^loans out of order$/, ["check.loan.x"]]\n', false],
    ["a label of a report in a string", "export const example = 'report(\"a label in a string\", bad)';\n", false],
    ["a code in a template", 'export const help = `code: "E_HELP" is printed`;\n', false],
    ["a map in a string", 'export const mapHelp = "[/^a label$/, [\\"check.loan.x\\"]]";\n', false],
    ["a label of a report as code", 'export const audit = (report, bad) => report("loans out of order", bad);\n', true],
    ["a code as code", 'export const failure = { code: "E_REAL" };\n', true],
    ["a map as code", 'export const map = [[/^loans late$/, ["check.loan.late"]]];\n', true],
  ];
  for (const [name, text, selects] of cases) {
    const out = approachReview({ after: (dir) => appendFileSync(join(dir, "app/library.mjs"), text) });
    if (lists(out, MECH) !== selects) wrong.push(`${name}: ${MECH} ${selects ? "not listed" : "listed"}`);
  }
  assert.deepEqual(wrong, []);
});

// The class "the reading of diagnostics takes comments for executable events", come back at the boundaries of
// tokens (finding 1 of the result round 2 of the task enforcement-review-selector-gates): a diagnostic is the same
// diagnostic whatever spaces, line breaks or comments stand between its tokens. In each of the three forms, a
// label of a report, a code and a pattern mapped to checks, with the same gap between every two of its tokens:
// added to a file of code that was there, it lists the check of a mechanism; an existing diagnostic reformatted,
// the gap put in or taken out, lists none.
const GAPS = [
  ["a space", " "],
  ["spaces and a tab", "  \t "],
  ["a line break", "\n  "],
  ["a block comment", " /* reason */ "],
  ["a block comment with no space", "/*r*/"],
  ["a line comment and a line break", " // reason\n  "],
];
const FORMS = [
  ["a label of a report", (g) => `export const audit = (report, bad) => report${g}(${g}"loans out of order"${g},${g}bad${g});\n`],
  ["a code", (g) => `export const failure = {${g}code${g}:${g}"E_REAL"${g}};\n`],
  ["a pattern mapped to checks", (g) => `export const map = [${g}[${g}/^loans late$/${g},${g}[${g}"check.loan.late"${g}]${g}]${g}];\n`],
];
test("[check.agent-rules.review-mechanism-events] a diagnostic is read by its tokens: spaces, line breaks or comments between them, in each form, neither hide an added diagnostic nor make one of a reformatted diagnostic", () => {
  const wrong = [];
  for (const [form, make] of FORMS)
    for (const [gap, g] of GAPS) {
      const added = approachReview({ after: (dir) => appendFileSync(join(dir, "app/library.mjs"), make(g)) });
      if (!lists(added, MECH)) wrong.push(`${form} added with ${gap}: ${MECH} not listed`);
      const spread = approachReview({ before: (dir) => appendFileSync(join(dir, "app/library.mjs"), make("")), after: (dir) => patch(dir, "app/library.mjs", make(""), make(g)) });
      if (lists(spread, MECH)) wrong.push(`${form} reformatted, ${gap} put in: ${MECH} listed`);
      const joined = approachReview({ before: (dir) => appendFileSync(join(dir, "app/library.mjs"), make(g)), after: (dir) => patch(dir, "app/library.mjs", make(g), make("")) });
      if (lists(joined, MECH)) wrong.push(`${form} reformatted, ${gap} taken out: ${MECH} listed`);
    }
  assert.deepEqual(wrong, []);
});

// The class "event-only selection is not applied to the project's own catalogue" (finding 2 of the result round
// 2 of the task enforcement-review-selector-gates): a file of code that was there and only names the concept of a
// mechanism decided first, by an ont: mark or in a comment, with no event of a mechanism, lists no check of a
// mechanism, whether that check is in the project's own catalogue, as at the root, or in the approach's, as in a
// copy of the example read as the repository of the approach.
test("[check.agent-rules.review-mechanism-events] a file of code that only names the concept of a mechanism, by an ont: mark or in a comment, lists no check of a mechanism from the project's own catalogue at the root, nor from the approach's", () => {
  const wrong = [];
  const MENTIONS = [
    ["an ont: mark", "\n// ont: rule.mechanism-decided\n"],
    ["a comment", "\n// a new mechanism is recorded first, see rule.mechanism-decided\n"],
  ];
  for (const [mention, text] of MENTIONS) {
    const root = rootReview((dir) => appendFileSync(join(dir, "tools/ont-check/gen-contracts.mjs"), text));
    if (all(root).includes(MECH)) wrong.push(`the root, ${mention} in tools/ont-check/gen-contracts.mjs: ${MECH} listed`);
    const project = approachReview({ after: (dir) => appendFileSync(join(dir, "app/library.mjs"), text) });
    if (lists(project, MECH)) wrong.push(`the approach's catalogue, ${mention} in app/library.mjs: ${MECH} listed`);
  }
  // The same file with a diagnostic added: the event lists the check from the root's own catalogue.
  const event = rootReview((dir) => appendFileSync(join(dir, "tools/ont-check/gen-contracts.mjs"), '\nexport const audit = (report, bad) => report("contracts out of order", bad);\n'));
  if (!all(event).includes(MECH)) wrong.push(`the root, a diagnostic added to tools/ont-check/gen-contracts.mjs: ${MECH} not listed`);
  assert.deepEqual(wrong, []);
});

// A tree checked before the selection by events, by its own configuration of the repository of the approach
// without approachIds.events, as the real sequence of an earlier task replayed by the guard: no event lists a check.
test("[check.agent-rules.review-mechanism-events] a configuration of the approach without approachIds.events lists no check by the events of a diff, as before them", () => {
  const out = approachReview({ cfg: { approachIds: { out: "approach.json" } }, after: (dir) => patch(dir, "checks.md", "| `check.loan.overdue-in-real-time`", NEW_CHECK + "| `check.loan.overdue-in-real-time`") });
  assert.ok(!lists(out, MECH), out);
  const on = approachReview({ after: (dir) => patch(dir, "checks.md", "| `check.loan.overdue-in-real-time`", NEW_CHECK + "| `check.loan.overdue-in-real-time`") });
  assert.ok(lists(on, MECH), on);
});

test("[check.agent-rules.review-mechanism-events] no event, no check: a comment or spaces in a file of code, a line of the obligation's file outside its sentence, a file of code that only names the concept, a new accepted entry, and a check added to the catalogue of a project that adopts the approach", () => {
  const comment = approachReview({ after: (dir) => patch(dir, "app/library.mjs", "\n", "\n// loans are kept in the order they were made\n  \n") });
  assert.ok(!lists(comment, MECH), comment);
  const otherLine = approachReview({ after: (dir) => patch(dir, "AGENTS.md", "Every change ends with a commit of its own files.", "Every change ends with a commit of its own files, never another's.") });
  assert.ok(!lists(otherLine, MECH), otherLine);
  // The other checks of the file stay as they were: those of the agents' rules, as for any change of it.
  const plain = review({ after: (dir) => appendFileSync(join(dir, "AGENTS.md"), "\nA note.\n") });
  const rules = listed(plain, "approach").filter((id) => id.startsWith("check.agent-rules."));
  assert.ok(rules.length && rules.every((id) => lists(otherLine, id)), `${rules}\n${otherLine}`);
  const names = approachReview({ after: (dir) => appendFileSync(join(dir, "app/library.mjs"), "// ont: rule.mechanism-decided\n") });
  assert.ok(!lists(names, MECH), names);
  const entry = approachReview({ after: (dir) => patch(dir, "decisions.md", "## Open questions", "### D-90 · Loans are listed newest first\n\n- Date: 2026-12-03 · Status: accepted\n- Decision: the loans of a member are listed newest first.\n- Why: a member looks for the loan just made.\n\n## Open questions") });
  assert.ok(!lists(entry, MECH), entry);
  const adopter = review({ after: (dir) => patch(dir, "checks.md", "| `check.loan.overdue-in-real-time`", NEW_CHECK + "| `check.loan.overdue-in-real-time`") });
  assert.ok(!lists(adopter, MECH), adopter);
});

// The steps of the six rows whose checks of review the root lists by the step, not only by a touched concept.
test("[check.agent-rules.review-step-events] work put off, a question for the owner, a tentative entry, a value with its source, a change of a task and a changed rule each list the check of their step; a project with reviewPaths keeps its selection of values", () => {
  const limited = approachReview({ before: (dir) => writeFileSync(join(dir, "limits.md"), "# Limitations\n\nA line.\n"), after: (dir) => appendFileSync(join(dir, "limits.md"), "- Renewal by staff is not built yet.\n") });
  assert.ok(lists(limited, "check.decision.deferral-returns"), limited);
  const question = approachReview({ after: (dir) => patch(dir, "decisions.md", "## Open questions\n\n", "## Open questions\n\n- Should a hold wait 3 or 5 days? a) 3, b) 5; recommended a.\n") });
  for (const id of ["check.decision.question-as-tentative", "check.decision.run-settles-question"]) assert.ok(lists(question, id), `${id}\n${question}`);
  const tentative = approachReview({ after: (dir) => patch(dir, "decisions.md", "## Open questions", "### D-91 · A hold waits 3 days\n\n- Date: 2026-12-03 · Status: tentative\n- Decision: 3 days; rejected: 5 days.\n\n## Open questions") });
  for (const id of ["check.decision.question-as-tentative", "check.decision.run-settles-question"]) assert.ok(lists(tentative, id), `${id}\n${tentative}`);
  const value = approachReview({ after: (dir) => appendFileSync(join(dir, "README.md"), "\nThe loan period follows the library's rules.\nSource: https://example.org/lending-rules\n") });
  assert.ok(lists(value, "check.agent-rules.value-checked-against-source"), value);
  const paths = approachReview({ cfg: { reviewPaths: [{ dir: "data", concepts: ["rule.loan-period"] }] }, before: (dir) => (mkdirSync(join(dir, "data")), writeFileSync(join(dir, "data/periods.json"), "{}\n")), after: (dir) => appendFileSync(join(dir, "README.md"), "\nSource: https://example.org/lending-rules\n") });
  assert.ok(!lists(paths, "check.agent-rules.value-checked-against-source"), paths);
  const task = approachReview({ cfg: { mergeGate: { taskState: true } }, after: (dir) => appendFileSync(join(dir, "README.md"), "\nA note.\n") });
  for (const id of ["check.agent-rules.start-from-ids", "check.agent-rules.critique-change"]) assert.ok(lists(task, id), `${id}\n${task}`);
  const rule = approachReview({ after: (dir) => patch(dir, "ontology.md", "Up to 2 renewals per loan, each adds 14 days", "Up to 2 renewals per loan, each adds 7 days") });
  assert.ok(lists(rule, "check.agent-rules.critique-change"), rule);
  // Outside the repository of the approach, the same steps list none of them.
  const adopter = review({ before: (dir) => writeFileSync(join(dir, "notes.md"), "# Notes\n\n## Open questions\n\nNone yet.\n"), after: (dir) => appendFileSync(join(dir, "notes.md"), "- Should a hold wait 3 or 5 days?\n") });
  assert.ok(!lists(adopter, "check.decision.question-as-tentative"), adopter);
});

// The checks of review of the text of this repository, whose case is the repository of the approach (D-290):
// their rows stand in a section of the catalogue that no kind of artifact selects, so the approach's IDs
// copied with the tool carry them and a project's --review lists none of them.
const TEXT_CHECKS = ["check.merge-gate.text-english", "check.merge-gate.text-source-product", "check.merge-gate.text-personal-data", "check.merge-gate.text-primary-source"];

test("[check.merge-gate.text-checks-held] a check of review or of run whose case is the repository of the approach stands in a section of the catalogue no kind of artifact selects", async () => {
  const { KIND_SECTIONS } = await import("../review.mjs");
  const { readApproach } = await import("../lib.mjs");
  const selected = new Set(Object.values(KIND_SECTIONS).flat());
  const own = readApproach(readFileSync(join(TOOLS, "approach.json"), "utf8")).checks.filter((c) => ["review", "run"].includes(c.proof) && /\bthe repository of the approach\b/.test(c.given));
  for (const id of TEXT_CHECKS) assert.ok(own.some((c) => c.id === id), `${id} is not in approach.json with its case in the repository of the approach`);
  assert.deepEqual(own.filter((c) => selected.has(c.section)).map((c) => `${c.id} (${c.section})`), []);
});

test("[check.merge-gate.text-checks-held] a project's --review lists none of the checks of review of the text of the approach, for a change of a page and of its decision log", () => {
  const out = review({
    after: (dir) => {
      appendFileSync(join(dir, "README.md"), "\nA new line of the page.\n");
      appendFileSync(join(dir, "decisions.md"), "\nA new line of the log.\n");
    },
  });
  const all = [...listed(out, "approach"), ...listed(out, "project")];
  assert.ok(all.length, out);
  assert.deepEqual(all.filter((id) => TEXT_CHECKS.includes(id)), [], out);
});

// The class "Review catalogue cases omit a selected usual task path" (D-292, narrow round after answer 1390): every
// check the root's --review lists for a change of a task under mergeGate.taskState, and not for the same change
// without it, names that path in its case in the approach's catalogue. A reviewer reads the case to judge whether a
// listed check concerns the change; a case that names only another path gives a reason to mark it not applicable.
test("[check.agent-rules.review-step-events] each check listed for a change of a task, a change of code alone, names the change of a task in its case in the catalogue", async () => {
  const { TASK_CHECKS } = await import("../review.mjs");
  const { parseChecks } = await import("../lib.mjs");
  const change = (dir) => appendFileSync(join(dir, "app/library.mjs"), "\nexport const note = 1;\n");
  const task = approachReview({ cfg: { mergeGate: { taskState: true } }, after: change });
  const plain = approachReview({ after: change });
  const byTask = [...new Set([...all(task).filter((id) => !all(plain).includes(id)), ...TASK_CHECKS])];
  for (const id of TASK_CHECKS) assert.ok(lists(task, id), `${id}\n${task}`);
  const catalogue = parseChecks(readFileSync(join(TOOLS, "../../checks.md"), "utf8"));
  const missing = byTask.filter((id) => !/\btask\b/i.test(catalogue.find((c) => c.id === id)?.given ?? ""));
  assert.deepEqual(missing.map((id) => `${id}: ${catalogue.find((c) => c.id === id)?.given}`), []);
});
