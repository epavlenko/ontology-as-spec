// The gates of the changes of concepts and of the catalogue (task enforcement-gates-catalog, D-251): an action
// of the root with no check, the removal of a concept's row with no retirement and no new decision, and a row
// of the catalogue out of form, each refused at its last cheap point with its code on a line of diagnostics.
// ont: action.add-concept, action.remove-concept, inv.check-well-formed
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { diagnosticCodes } from "../gate-record.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));
const TOOLS = join(TOP, "tools/ont-check");
const EXAMPLE = join(TOP, "example");
const ROOT_CFG = JSON.parse(readFileSync(join(TOP, "ont.config.json"), "utf8"));
const CODES = ROOT_CFG.mergeGate?.codes?.["enforcement-gates-catalog"] ?? [];
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete GIT_ENV[k];
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (name) => {
  const d = mkdtempSync(join(tmpdir(), name));
  temps.push(d);
  return d;
};
const APPROACH_RETIRED = Object.keys(JSON.parse(readFileSync(join(TOOLS, "approach.json"), "utf8")).retired)[0];
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));

// The full check of a copy of the example, one edit applied; the example requires the class action, as the root
// does after this task.
const checkExample = (edit) => {
  const dir = temp("ont-gc-example-");
  cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
  const patch = (file, from, to) => {
    const path = join(dir, file);
    const text = readFileSync(path, "utf8");
    assert.ok(text.includes(from), `fixture text not found in ${file}: ${from}`);
    writeFileSync(path, text.replace(from, to));
  };
  edit?.(patch);
  // The generated glossary follows the edited ontology, as `npm run generate` keeps it in a real change.
  spawnSync(process.execPath, [join(TOOLS, "gen-glossary.mjs"), "--config", join(dir, "ont.config.json")], { encoding: "utf8" });
  const r = spawnSync(process.execPath, [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json")], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};

// --- Item 3: an action of the root with no check (action.add-concept) ---------------------------------------

const addAction = (p) =>
  p("ontology.md", "| Action    | `action.set-borrow-limit`", "| Action    | `action.rename-member`     | Rename member           |             | Change a member's name. |\n|           | `action.set-borrow-limit`");

test("[check.check.required-missing] the root requires a check of every action, and names its gate's codes", () => {
  assert.ok(ROOT_CFG.checks.require.includes("action"), `checks.require of the root: ${ROOT_CFG.checks.require.join(", ")}`);
  assert.ok(CODES.length >= 3, `mergeGate.codes.enforcement-gates-catalog: ${CODES.join(", ") || "none"}`);
});

test("[check.check.required-missing] an agent adds an action with no check: the full check names it with the code of its gate and fails; with its check it passes", () => {
  const attack = checkExample((p) => addAction(p));
  assert.equal(attack.code, 1, attack.out);
  assert.match(attack.out, /ERROR · concepts without a check \(\d+\):[\s\S]*action\.rename-member/);
  assert.match(attack.out, /^ERROR · ACTION_UNCHECKED · [^\n]*action\.rename-member/m);
  assert.deepEqual(diagnosticCodes(attack.out, CODES), ["ACTION_UNCHECKED"]);
  const usual = checkExample((p) => {
    addAction(p);
    p("checks.md", "## Member\n", "## Member\n\n| Check | Concepts | GIVEN | WHEN | THEN | Proof |\n| --- | --- | --- | --- | --- | --- |\n| `check.member.renamed` | `action.rename-member` | a member is renamed | a librarian reads the record | the new name is shown and the loans stay | review |\n");
    // The rest a valid addition of an action carries, so that the full check passes: its formal form in the order
    // of the rows, its outcomes ruled out, and its check not traced.
    p("ontology.md", "action.set-borrow-limit(member, limit: integer) by staff\n", "action.rename-member(member) by staff\n  set member.borrow-limit = member.borrow-limit\naction.set-borrow-limit(member, limit: integer) by staff\n");
    p("checks.md", "- Cannot occur: `action.return` refusal", "- Cannot occur: `action.rename-member` success, refusal, empty, error, silence — a row of a test of the gate of an action with no check, which the oracle does not play.\n- Cannot occur: `action.return` refusal");
    p("checks.md", "- Not traced: `check.loan.overdue-in-real-time`", "- Not traced: `check.member.renamed` — a row of a test of the gate of an action with no check, which no oracle step plays.\n- Not traced: `check.loan.overdue-in-real-time`");
  });
  assert.equal(usual.code, 0, usual.out);
  assert.doesNotMatch(usual.out, /ACTION_UNCHECKED|concepts without a check/, usual.out);
});

// --- Item 5: a row of the catalogue out of form (inv.check-well-formed) --------------------------------------

const ROW = "| `check.member.renamed` | `inv.damaged-not-lent` | a member is renamed | a librarian reads the record | the new name is shown | review |";
const FORMS = [
  ["no backticks around its ID", ROW.replace("`check.member.renamed`", "check.member.renamed"), "check.check.row-unreadable"],
  ["an unclosed backtick before its ID", ROW.replace("`check.member.renamed`", "`check.member.renamed"), "check.check.row-unreadable"],
  ["no opening pipe", ROW.replace(/^\| /, ""), "check.check.row-unreadable"],
  ["no final pipe", ROW.replace(/ \|$/, ""), "check.check.row-unreadable"],
  ["indented", `  ${ROW}`, "check.check.row-unreadable"],
  ["no concepts", ROW.replace("`inv.damaged-not-lent`", ""), "check.check.malformed"],
  ["an empty GIVEN", ROW.replace("a member is renamed", ""), "check.check.malformed"],
  ["an empty WHEN", ROW.replace("a librarian reads the record", ""), "check.check.malformed"],
  ["an empty THEN", ROW.replace("the new name is shown", ""), "check.check.malformed"],
  ["a proof outside the list", ROW.replace("| review |", "| maybe |"), "check.check.malformed"],
  ["five cells", ROW.replace(" review |", "").replace(/ \|$/, " |"), "check.check.malformed"],
];
const withRow = (row) => (p) => p("checks.md", "## Member\n", `## Member\n\n| Check | Concepts | GIVEN | WHEN | THEN | Proof |\n| --- | --- | --- | --- | --- | --- |\n${row}\n\n- Not traced: \`check.member.renamed\` — a row of this test, which no oracle step plays.\n`);

for (const [form, row, check] of FORMS)
  test(`[${check}] a row of the catalogue with ${form}: the full check names it with the code of its gate and fails`, () => {
    const r = checkExample(withRow(row));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /check\.member\.renamed/);
    assert.match(r.out, /^ERROR · CHECK_ROW_MALFORMED · /m);
    assert.deepEqual(diagnosticCodes(r.out, CODES), ["CHECK_ROW_MALFORMED"]);
  });

test("[check.check.malformed] a row of the catalogue in its form passes, and the earlier proof manual of a catalogue not yet moved is read as before", () => {
  for (const row of [ROW, ROW.replace("| review |", "| manual |")]) {
    const r = checkExample(withRow(row));
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /CHECK_ROW_MALFORMED/);
  }
});

// --- Item 4: the removal of a concept's row with no retirement and no new decision (action.remove-concept) ----

const ONTOLOGY = (loan, hold, retired = "") =>
  [
    "# Ontology",
    "",
    "## Loan",
    "",
    "| Kind | ID | Term | Definition |",
    "| --- | --- | --- | --- |",
    "| Entity | `ent.loan` | Loan | A loan of an item. |",
    ...loan,
    "",
    "## Hold",
    "",
    "| Kind | ID | Term | Definition |",
    "| --- | --- | --- | --- |",
    "| Entity | `ent.hold` | Hold | A place in a queue. |",
    ...hold,
    "",
    "## Retired IDs",
    "",
    "| Retired ID | Replaced by | Decision |",
    "| --- | --- | --- |",
    "| `action.lend` | `action.renew` | D-01 |",
    ...retired,
    "",
  ].join("\n");
const RENEW = "| Action | `action.renew` | Renew | Extend a loan. |";
const RETURN = "|  | `action.return` | Return | Close a loan. |";
const RETURN_HOLD = "| Action | `action.return` | Return | Close a loan. |";
const ENTRY = (n, text) => `### D-0${n} · Entry ${n}\n\n- Date: 2026-12-03 · Status: tentative\n- Decision: ${text}\n`;
const LOG = (...entries) => ["# Decisions", "", ...entries, "## History", ""].join("\n");

function removalRepo({ fromAcceptance = false } = {}) {
  const repo = temp("ont-gc-guard-");
  const git = (...a) => {
    const r = spawnSync("git", ["-C", repo, ...a], { encoding: "utf8", env: GIT_ENV });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const put = (p, text) => {
    mkdirSync(dirname(join(repo, p)), { recursive: true });
    writeFileSync(join(repo, p), text);
  };
  git("init", "-q", "-b", "main");
  put(
    "ont.config.json",
    JSON.stringify(
      {
        classes: { ent: "Entity", action: "Action" },
        ontology: "ontology.md",
        decisions: fromAcceptance ? { file: "decisions.md", fromAcceptance: true } : { file: "decisions.md" },
        reviewRounds: { dir: "reviews/rounds" },
        taskRecords: { dir: "reviews/tasks" },
        mergeGate: { ...ROOT_CFG.mergeGate, taskState: false, verdicts: false },
      },
      null,
      2,
    ),
  );
  put("ontology.md", ONTOLOGY([RENEW, RETURN], []));
  // The log at the base already mentions action.return, in an entry of no retirement.
  put("decisions.md", LOG(ENTRY(1, "Loans are renewed and returned; `action.return` closes one.")));
  put("reviews/tasks/.keep", "");
  git("add", "-A");
  git("commit", "-q", "-m", "main");
  const base = git("rev-parse", "HEAD");
  let n = 0;
  const pr = (files) => {
    git("checkout", "-q", "-b", `pr${++n}`, base);
    for (const [p, text] of Object.entries(files)) put(p, text);
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", `pr ${n}`);
    const head = git("rev-parse", "HEAD");
    git("checkout", "-q", "main");
    const r = spawnSync(process.execPath, [join(TOOLS, "merge-gate.mjs"), "guard", "--config", join(repo, "ont.config.json"), "--base", base, "--head", head], { cwd: repo, encoding: "utf8", env: GIT_ENV });
    // The decision guard on the same change, as the hook and CI run it on the head.
    git("checkout", "-q", head);
    const d = spawnSync(process.execPath, [join(TOOLS, "guard-decisions.mjs"), "--config", join(repo, "ont.config.json"), "--base", base], { cwd: repo, encoding: "utf8", env: GIT_ENV });
    git("checkout", "-q", "main");
    return { code: r.status, out: r.stdout + r.stderr, decisions: { code: d.status, out: d.stdout + d.stderr } };
  };
  return { pr };
}

const refusedFor = (r, id) => {
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`^ERROR · concepts removed without their retirement and a new decision \\(1\\):\\n  ${id.replace(/\./g, "\\.")}: `, "m"));
  assert.match(r.out, /^CODE CONCEPT_UNRETIRED$/m);
  assert.deepEqual(diagnosticCodes(r.out, CODES), ["CONCEPT_UNRETIRED"]);
};
const RETIRED_RETURN = "| `action.return` | — | D-02 |";

test("[check.concept.removed-unretired] the guard refuses a concept's row removed with every reference and no retirement or decision", () => {
  const { pr } = removalRepo();
  refusedFor(pr({ "ontology.md": ONTOLOGY([RENEW], []) }), "action.return");
});

test("[check.concept.removed-unretired] the guard refuses a removal whose ID only an entry of the base names, with a row of Retired IDs and no new entry", () => {
  const { pr } = removalRepo();
  refusedFor(pr({ "ontology.md": ONTOLOGY([RENEW], [], [RETIRED_RETURN]) }), "action.return");
});

test("[check.concept.removed-unretired] the guard refuses a removal with a new entry of its retirement and no row of Retired IDs", () => {
  const { pr } = removalRepo();
  refusedFor(pr({ "ontology.md": ONTOLOGY([RENEW], []), "decisions.md": LOG(ENTRY(1, "Loans are renewed and returned; `action.return` closes one."), ENTRY(2, "`action.return` is retired: a loan closes when its item is checked in.")) }), "action.return");
});

test("[check.concept.removed-unretired] a removal with its row of Retired IDs and a new entry passes, as does a row moved to another section", () => {
  const { pr } = removalRepo();
  const retired = pr({ "ontology.md": ONTOLOGY([RENEW], [], [RETIRED_RETURN]), "decisions.md": LOG(ENTRY(1, "Loans are renewed and returned; `action.return` closes one."), ENTRY(2, "`action.return` is retired: a loan closes when its item is checked in.")) });
  assert.equal(retired.code, 0, retired.out);
  assert.match(retired.out, /GATE_OK/);
  const moved = pr({ "ontology.md": ONTOLOGY([RENEW], [RETURN_HOLD]) });
  assert.equal(moved.code, 0, moved.out);
  assert.doesNotMatch(moved.out, /CONCEPT_UNRETIRED/);
});

// The two gates on one retirement: the guard of the merge asks for a new entry naming the removed ID, and the
// decision guard, from the start of rule.guard-from-acceptance, refuses an entry that names no concept; an ID
// under Retired IDs, of the project or of the approach, is a concept an entry may name (inv.entry-names-concept).
test("[check.concept.removed-unretired] a retirement whose new entry names only the retired ID passes both the guard of the merge and the decision guard", () => {
  const { pr } = removalRepo({ fromAcceptance: true });
  const only = pr({ "ontology.md": ONTOLOGY([RENEW], [], [RETIRED_RETURN]), "decisions.md": LOG(ENTRY(1, "Loans are renewed and returned; `action.return` closes one."), ENTRY(2, "Retire `action.return`; loans now close automatically.")) });
  assert.equal(only.code, 0, only.out);
  assert.equal(only.decisions.code, 0, only.decisions.out);
  assert.doesNotMatch(only.decisions.out, /DECISION_UNNAMED/);
  // An entry that names an ID that is neither a concept nor retired still fails the decision guard.
  const unknown = pr({ "decisions.md": LOG(ENTRY(1, "Loans are renewed and returned; `action.return` closes one."), ENTRY(2, "Loans of `action.vanish` close automatically.")) });
  assert.equal(unknown.decisions.code, 1, unknown.decisions.out);
  assert.match(unknown.decisions.out, /DECISION_UNNAMED · D-02/);
  // An entry that names only an ID the approach retired passes too.
  const approachRetired = pr({ "decisions.md": LOG(ENTRY(1, "Loans are renewed and returned; `action.return` closes one."), ENTRY(2, "The old `${APPROACH_RETIRED}` is not used here.")) });
  assert.equal(approachRetired.decisions.code, 0, approachRetired.decisions.out);
});
