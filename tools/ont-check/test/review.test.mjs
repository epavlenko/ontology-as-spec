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
