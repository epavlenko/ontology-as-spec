import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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

// Each case copies the example, breaks one thing and expects the check to name exactly that.
const run = (edit, ...args) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-check-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const patch = (file, from, to) => {
      const path = join(dir, file);
      const text = readFileSync(path, "utf8");
      assert.ok(text.includes(from), `fixture text not found in ${file}: ${from}`);
      writeFileSync(path, text.replace(from, to));
    };
    edit?.(patch, dir);
    const r = spawnSync(
      "node",
      [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), ...args.map((a) => a.replace("$DIR", dir))],
      { encoding: "utf8" },
    );
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("the example is consistent", () => {
  const r = run();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /ONT_OK/);
});

test("[check.concept.piece-apart] a view that names nothing it shows is a piece apart, with what its note mentions", () => {
  const r = run((p) => p("ontology.md", "| shows `ent.member`, `ent.loan`, `ent.hold` | A member's", "| | A member's"));
  assert.equal(r.code, 1, r.out);
  assert.match(
    r.out,
    /ERROR · pieces of the ontology linked by ID to nothing else \([^)]*\) \(1\):\n  view\.member\.loans \(its text mentions ent\.hold, ent\.loan, ent\.member\)\n/,
  );
});

test("[check.concept.mention-not-link] an entity named only in a note of another table is a piece apart", () => {
  const r = run((p) => {
    p(
      "ontology.md",
      "## Screens",
      "## Shelf\n\n| Kind | ID | Term | Definition |\n| --- | --- | --- | --- |\n| Entity | `ent.shelf` | Shelf | Where items stand in the library. |\n\n## Screens",
    );
    p("ontology.md", "- `view.catalog` lists each `ent.title`", "- `view.catalog` lists each `ent.title` by its `ent.shelf`");
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ERROR · pieces of the ontology linked by ID to nothing else \([^)]*\) \(1\):\n  ent\.shelf\n/);
});

test("[check.concept.shows-unknown] a view shows an ID that is no entity, and a rule names what it shows", () => {
  const view = run((p) => p("ontology.md", "| shows `ent.member`, `ent.loan`, `ent.hold` |", "| shows `ent.member`, `ent.loan`, `rule.loan-period` |"));
  assert.equal(view.code, 1, view.out);
  assert.match(view.out, /ERROR · type cells that make no link \([^)]*\) \(1\):\n  view\.member\.loans: rule\.loan-period is not an entity of the glossary\n/);
  const rule = run((p) =>
    p("ontology.md", "| Rule      | `rule.loan-period`       | Loan period          |                  |", "| Rule      | `rule.loan-period`       | Loan period          | shows `ent.loan` |"),
  );
  assert.equal(rule.code, 1, rule.out);
  assert.match(rule.out, /ERROR · type cells that make no link \([^)]*\) \(1\):\n  rule\.loan-period: only a view names what it shows\n/);
  assert.match(rule.out, /rule\.loan-period: only field and edge rows carry a type, and a view its shows/);
});

test("[check.concept.shows-unknown] a ref on a row that is no field or relation joins nothing, with contracts or without", () => {
  // An entity whose only tie would be a ref in its own Type cell stays a piece apart.
  const shelf = (p) =>
    p(
      "ontology.md",
      "## Screens",
      "## Shelf\n\n| Kind | ID | Term | Type | Definition |\n| --- | --- | --- | --- | --- |\n| Entity | `ent.shelf` | Shelf | ref `ent.item` | Where items stand in the library. |\n\n## Screens",
    );
  const entity = run(shelf);
  assert.equal(entity.code, 1, entity.out);
  assert.match(entity.out, /ERROR · type cells that make no link \([^)]*\) \(1\):\n  ent\.shelf: only a field or relation refers to an entity\n/);
  assert.match(entity.out, /ERROR · pieces of the ontology linked by ID to nothing else \([^)]*\) \(1\):\n  ent\.shelf \(its text mentions ent\.item\)\n/);
  assert.match(entity.out, /ent\.shelf: an entity carries no type/);
  // A rule with a ref, in a project without contracts, is named too.
  const rule = run((p, dir) => {
    p("ontology.md", "| Rule      | `rule.loan-period`       | Loan period          |                  |", "| Rule      | `rule.loan-period`       | Loan period          | ref `ent.item`   |");
    const path = join(dir, "ont.config.json");
    const config = JSON.parse(readFileSync(path, "utf8"));
    delete config.contracts;
    writeFileSync(path, JSON.stringify(config, null, 2));
  });
  assert.equal(rule.code, 1, rule.out);
  assert.match(rule.out, /ERROR · type cells that make no link \([^)]*\) \(1\):\n  rule\.loan-period: only a field or relation refers to an entity\n/);
  // A rule whose class the contracts are told to type still joins nothing by its ref.
  const typedRule = run((p, dir) => {
    p("ontology.md", "| Rule      | `rule.loan-period`       | Loan period          |                  |", "| Rule      | `rule.loan-period`       | Loan period          | ref `ent.item`   |");
    const path = join(dir, "ont.config.json");
    const config = JSON.parse(readFileSync(path, "utf8"));
    config.contracts.classes = ["field", "edge", "rule"];
    writeFileSync(path, JSON.stringify(config, null, 2));
  });
  assert.equal(typedRule.code, 1, typedRule.out);
  assert.match(typedRule.out, /ERROR · type cells that make no link \([^)]*\) \(1\):\n  rule\.loan-period: only a field or relation refers to an entity\n/);
  // A view whose type is not shows, and a rule with any other type, are named too.
  const junk = run((p) => {
    p("ontology.md", "| shows `ent.member`, `ent.loan`, `ent.hold` |", "| showsjunk `ent.member` |");
    p("ontology.md", "| Rule      | `rule.loan-period`       | Loan period          |                  |", "| Rule      | `rule.loan-period`       | Loan period          | text             |");
  });
  assert.equal(junk.code, 1, junk.out);
  assert.match(junk.out, /  rule\.loan-period: only a field, a relation or a view has a type\n/);
  assert.match(junk.out, /  view\.member\.loans: a view's type names what it shows, as shows and entities\n/);
  // A field that names what it shows, without contracts, is named as well.
  const field = run((p, dir) => {
    p("ontology.md", "| `field.loan.due-date`    | Due date             | date             |", "| `field.loan.due-date`    | Due date             | shows `ent.loan` |");
    const path = join(dir, "ont.config.json");
    const config = JSON.parse(readFileSync(path, "utf8"));
    delete config.contracts;
    writeFileSync(path, JSON.stringify(config, null, 2));
  });
  assert.equal(field.code, 1, field.out);
  assert.match(field.out, /ERROR · type cells that make no link \([^)]*\) \(1\):\n  field\.loan\.due-date: only a view names what it shows\n/);
});

test("[check.concept.shows-unknown] the contract generator refuses a view that shows no entity of the glossary", () => {
  const dir = mkdtempSync(join(tmpdir(), "ont-check-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const onto = join(dir, "ontology.md");
    writeFileSync(onto, readFileSync(onto, "utf8").replace("| shows `ent.member`, `ent.loan`, `ent.hold` |", "| shows `ent.member`, `ent.shelf` |"));
    const r = spawnSync("node", [join(TOOLS, "gen-contracts.mjs"), "--config", join(dir, "ont.config.json")], { encoding: "utf8" });
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stdout + r.stderr, /view\.member\.loans: ent\.shelf is not an entity of the glossary/);
    writeFileSync(onto, readFileSync(onto, "utf8").replace("| shows `ent.member`, `ent.shelf` |", "| shows |"));
    const empty = spawnSync("node", [join(TOOLS, "gen-contracts.mjs"), "--config", join(dir, "ont.config.json")], { encoding: "utf8" });
    assert.notEqual(empty.status, 0, empty.stdout);
    assert.match(empty.stdout + empty.stderr, /view\.member\.loans: shows names no entity/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.concept.untried] lists a concept with no mockup element, ticket or code as information", () => {
  const r = run((p) => p("ontology.md", "| `edge.item.copy-of`     | `app/library.mjs` |                                           |\n", ""));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /info · concepts with no mockup element, ticket or implementation yet \(8\):\n(?:  .*\n)*  edge\.item\.copy-of\n/);
});

test("accepts the older single tests key as one unnamed suite", () => {
  // A project on the older key has no suite that names judged checks, so the example's judged checks go too.
  const r = run((p) => {
    p(
      "ont.config.json",
      /"testSuites": \[[\s\S]*?\n  \],/.exec(readFileSync(join(EXAMPLE, "ont.config.json"), "utf8"))[0],
      '"tests": { "dir": ".", "match": "\\\\.test\\\\.mjs$", "cover": ["inv", "rule", "derived", "action"] },',
    );
    const catalogue = readFileSync(join(EXAMPLE, "checks.md"), "utf8");
    for (const row of catalogue.match(/^\| `check\.[^`]+` +\|.*\| judged +\|.*\n/gm)) {
      p("checks.md", row, "");
      // The example's oracle lists a screen check it does not trace; the line goes with the check.
      const id = row.match(/`(check\.[^`]+)`/)[1];
      const line = catalogue.match(new RegExp(`^- Not traced: \`${id.replace(/\./g, "\\.")}\`.*\n`, "m"));
      if (line) p("checks.md", line[0], "");
      const trace = catalogue.match(new RegExp(`^${id.replace(/\./g, "\\.")}\n(?: {2}.*\n)+`, "m"));
      if (trace) p("checks.md", trace[0], "");
      // A check gone from the catalogue is no longer run on the code either.
      const onCode = `checkTest("[${id}] its trace on the code");\n`;
      if (readFileSync(join(EXAMPLE, "traces/traces.test.mjs"), "utf8").includes(onCode)) p("traces/traces.test.mjs", onCode, "");
    }
  });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, / tested \d+ /);
});

test("[check.check.section-key] a section heading in another language carries its key in a code span", () => {
  const rename = (p, dir) => {
    p("ontology.md", "\n## Loan\n", "\n## Préstamo `loan`\n");
    p("checks.md", "\n## Loan\n", "\n## Préstamo `loan`\n");
    spawnSync("node", [join(TOOLS, "gen-reference.mjs"), "--config", join(dir, "ont.config.json")]);
  };
  const ok = run(rename);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /ONT_OK/);
  const gap = run((p, dir) => {
    rename(p, dir);
    p("app/library.test.mjs", "[check.loan.renew-twice] ", "[rule.renewal] ");
  }, "--gap");
  assert.doesNotMatch(gap.out, /checks outside their section/);
  assert.match(gap.out, /GAP · Préstamo `loan`\n(?:  .*\n)*?  check\.loan\.renew-twice  no test yet/);
});

test("[check.check.section-key-unmatched] --gap still counts a waiting check whose key names no ontology section", () => {
  const r = run(
    (p, dir) => {
      p("ontology.md", "\n## Hold\n", "\n## Reserva\n");
      p("checks.md", "\n## Hold\n", "\n## Reserva `hold`\n");
      writeFileSync(
        join(dir, "issues", "0005-reserved-items-at-the-desk.md"),
        "# #5 Reserved items at the desk\n\n## Slice\n\nIDs: `action.checkout`.\n\nChecks: `check.hold.reserved-for-holder-only`.\n\nControl test: `app/library.test.mjs · an item cannot be on two loans`\n\n## Depends on\n\nNothing open.\n",
      );
    },
    "--gap",
    "$DIR/issues/0005-reserved-items-at-the-desk.md",
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /GAP · checks under no ontology section\n {2}check\.hold\.reserved-for-holder-only {2}waits for concept\.reservation/);
  assert.match(r.out, /SLICE_OPEN: 1/);
});

// The control test of ticket 0003 is the oracle's, whose file imports the tool by its place in this repository,
// which a copy does not hold: in a copy the ticket names a test of the copy that passes, so that only its slice is open.
const ownControl = (p, file = "issues/0003-serve-the-hold-queue.md") => p(file, "`app/oracle.test.mjs · the code agrees with the oracle`", "`app/library.test.mjs · a loan is due 21 days after checkout`");

test("[check.ticket.slice-open] --gap with a ticket reports the open slice and exits 1", () => {
  const r = run((p) => ownControl(p), "--gap", "$DIR/issues/0003-serve-the-hold-queue.md");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /concept\.reservation {2}target · checks: check\.hold\.reserve-on-return/);
  assert.match(r.out, /GAP · known divergences\n {2}- \*\*Hold\.\*\*/);
  assert.match(r.out, /SLICE_OPEN: 7/);
  assert.match(r.out, /ONT_OK/);
});

test("[check.ticket.slice-open] --gap exits 1 for an open slice whatever the ticket file is called", () => {
  const r = run(
    (p, dir) => {
      ownControl(p);
      renameSync(join(dir, "issues", "0003-serve-the-hold-queue.md"), join(dir, "issues", "0003-serve-the-hold-queue.txt"));
      p("ont.config.json", '"dir": "issues"', '"dir": "issues", "match": "\\\\.(md|txt)$"');
    },
    "--gap",
    "$DIR/issues/0003-serve-the-hold-queue.txt",
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /SLICE_OPEN: 7/);
});

// A ticket for two concepts the example has built and tested, with its control test passed and nothing it
// depends on, and a line to add under its known divergences: the cases of a slice that is done apart from one thing.
const renewal = (more = "") => (p, dir) =>
  writeFileSync(
    join(dir, "issues", "0001-renewal.md"),
    `# #1 Renewal\n\n## Slice\n\nIDs: \`action.renew\`, \`inv.no-renew-when-held\`.\n\nChecks: \`check.loan.renew-while-held\`.\n\nControl test: \`app/library.test.mjs · renewal is refused while someone waits for the title\`\n${more}\n## Out of scope\n\nNothing.\n\n## Depends on\n\nNothing open.\n\n## Pre-authorized\n\nNothing.\n`,
  );
const divergence = (line) => (p) =>
  p("ontology.md", "a new decision if the target changed.\n", `a new decision if the target changed.\n\n- ${line}`);

test("[check.ticket.slice-done] --gap with a ticket whose slice is built prints SLICE_DONE", () => {
  const r = run(renewal(), "--gap", "$DIR/issues/0001-renewal.md");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /GAP · nothing open\nSLICE_DONE/);
});

test("[check.ticket.own-divergence] a divergence that names only the slice's concepts keeps the ticket open", () => {
  const r = run(
    (p, dir) => {
      renewal()(p, dir);
      divergence("**Loan.** The desk can renew a loan while someone waits (`action.renew`, `inv.no-renew-when-held`).")(p);
    },
    "--gap",
    "$DIR/issues/0001-renewal.md",
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /GAP · known divergences\n {2}- \*\*Loan\.\*\* The desk can renew/);
  assert.match(r.out, /SLICE_OPEN: 1/);
});

test("[check.ticket.shared-divergence] a divergence that also names a concept outside the slice is shown apart, not counted", () => {
  const r = run(
    (p, dir) => {
      renewal()(p, dir);
      divergence("**Loan.** Renewal ignores holds placed at the desk (`action.renew`, `action.place-hold`).")(p);
    },
    "--gap",
    "$DIR/issues/0001-renewal.md",
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /GAP · known divergences partly outside the slice \(not counted\)\n {2}- \*\*Loan\.\*\* Renewal ignores/);
  assert.doesNotMatch(r.out, /GAP · known divergences\n/);
  assert.match(r.out, /SLICE_DONE/);
});

test("[check.ticket.check-waits] a listed check that needs a concept of another slice keeps the ticket open", () => {
  const r = run(
    (p, dir) =>
      writeFileSync(
        join(dir, "issues", "0005-reserved-items-at-the-desk.md"),
        "# #5 Reserved items at the desk\n\n## Slice\n\nIDs: `action.checkout`.\n\nChecks: `check.hold.reserved-for-holder-only`.\n\nControl test: `app/library.test.mjs · an item cannot be on two loans`\n\n## Depends on\n\nNothing open.\n",
      ),
    "--gap",
    "$DIR/issues/0005-reserved-items-at-the-desk.md",
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /GAP · Hold\n {2}check\.hold\.reserved-for-holder-only {2}waits for concept\.reservation/);
  assert.match(r.out, /SLICE_OPEN: 1/);
});

test("[check.ticket.checks-line-only] a check named outside the Checks line is not part of the slice", () => {
  const r = run(renewal("\n## Out of scope\n\n`check.hold.cancel` comes with a later slice.\n"), "--gap", "$DIR/issues/0001-renewal.md");
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /check\.hold\.cancel/);
  assert.match(r.out, /GAP · nothing open\nSLICE_DONE/);
});

test("reads the known divergences under the heading the config names", () => {
  const r = run(
    (p) => {
      ownControl(p, "issues/0004-suspend-instead-of-fines.md");
      p("ontology.md", "### Known divergences between code and ontology", "### Where the code contradicts the target");
      p("ont.config.json", '"retired": "## Retired IDs"', '"retired": "## Retired IDs",\n    "divergences": "### Where the code contradicts"');
    },
    "--gap",
    "$DIR/issues/0004-suspend-instead-of-fines.md",
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /GAP · known divergences\n {2}- \*\*Member\.\*\*/);
  assert.match(r.out, /SLICE_OPEN: 3/);
});

test("still reads the older verification map", () => {
  const r = run((p, dir) => {
    mkdirSync(join(dir, "features"));
    writeFileSync(join(dir, "features", "loans.md"), "# Loans\n\nNo IDs line here.\n");
    p("ont.config.json", '"checks": {', '"features": { "dir": "features", "cover": [] },\n  "checks": {');
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /scenario files without an `IDs:` line/);
});

// A new accepted entry for the example's log, inserted before its Tentative section.
const entry = (n, lines) =>
  `### D-${n} · Entry ${n}\n\n- Date: 2026-10-22 · Status: accepted\n${lines.map((l) => `- ${l}\n`).join("")}\n## Tentative`;

test("[check.decision.partial-supersession] lists an entry that replaces only part of another as information", () => {
  const r = run((p) =>
    p("decisions.md", "## Tentative", `${entry("17", ["Decision: supersedes the button part of D-04."])}\n\n${entry("18", ["Decision: D-02 no longer applies to holds on items."]).replace("\n\n## Tentative", "")}`),
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /info · entries replaced only in part and not yet superseded whole[^\n]*\n {2}D-17 → D-04\n {2}D-18 → D-02/);
});

test("[check.decision.partial-supersession] an entry superseded whole leaves the list of partial replacements", () => {
  const r = run((p) =>
    p("decisions.md", "## Tentative", `${entry("17", ["Decision: supersedes the button part of D-04."])}\n\n${entry("18", ["Supersedes: D-04", "Decision: renewal is shown differently."]).replace("\n\n## Tentative", "")}`),
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /entries replaced only in part/);
});

test("[check.decision.named-by] --decisions names the later entries that mention an entry", () => {
  const r = run((p) => p("decisions.md", "## Tentative", entry("17", ["Decision: adds a second reminder to the rule of D-04."])), "--decisions");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /\| D-04 +\| Renewal is refused while someone waits, and the member sees why +\| in force +\| D-07, D-08, D-17 +\|/);
  // The last entry ends at the next heading: the history after it, which lists D-01…D-05, names nothing.
  assert.match(r.out, /\| D-01 +\| A loan is 21 days with a fixed rule, not a per-title setting +\| in force +\| +\|/);
});

test("[check.implementation-row.grouped] concepts realised in the same files may share an implementation row", () => {
  const r = run((p) =>
    p(
      "ontology.md",
      "| `edge.loan.item`         | `app/library.mjs` |                                                   |\n| `edge.loan.member`       | `app/library.mjs` |                                                   |\n",
      "| `edge.loan.item`, `edge.loan.member` | `app/library.mjs` | |\n",
    ),
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, / implemented 25 /);
});

test("[check.concept.formatted] format-ontology.mjs writes the kind order and the Kind cells", () => {
  const dir = mkdtempSync(join(tmpdir(), "ont-format-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const cfg = join(dir, "ont.config.json");
    const node = (script) => spawnSync("node", [join(TOOLS, script), "--config", cfg], { encoding: "utf8" });
    const onto = join(dir, "ontology.md");
    const invariant = "|           | `inv.borrower-renews`    | Borrower renews      |                  | Only the member who borrowed the item renews its loan.                                                      |\n";
    const hook = "| Hook      | `hook.due-reminder`      | Due reminder         |                  | Two days before the due date the member is notified once, with renew if allowed.                            |\n";
    const text = readFileSync(onto, "utf8");
    assert.ok(text.includes(invariant + hook), "fixture rows not found");
    writeFileSync(
      onto,
      text
        .replace(invariant + hook, hook + invariant)
        .replace("|           | `field.loan.renewals`", "| Field     | `field.loan.renewals`"),
    );
    const broken = node("ont-check.mjs");
    assert.equal(broken.status, 1, broken.stdout);
    assert.match(broken.stdout, /definition rows out of kind order \(run format-ontology\.mjs\)/);
    assert.match(node("format-ontology.mjs").stdout, /formatted, 2 rows moved into kind order/);
    assert.equal(readFileSync(onto, "utf8"), text);
    const fixed = node("ont-check.mjs");
    assert.equal(fixed.status, 0, fixed.stdout);
    assert.match(node("format-ontology.mjs").stdout, /already formatted/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.decision.in-force-report] --decisions lists each entry as in force, tentative or superseded", () => {
  const r = run((p) => p("decisions.md", "## Tentative", entry("17", ["Supersedes: D-04", "Decision: renewal is shown differently."])), "--decisions");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /\| D-04 +\| Renewal is refused while someone waits, and the member sees why +\| superseded by D-17 +\|/);
  assert.match(r.out, /\| D-05 +\| A reserved item waits three days +\| tentative +\|/);
  assert.match(r.out, /\| D-17 +\| Entry 17 +\| in force +\|/);
});

test("[check.decision.tentative-supersedes-nothing] a tentative entry's Supersedes line takes effect when it is accepted", () => {
  const proposal = entry("17", ["Supersedes: D-04", "Decision: renewal is shown differently."]).replace("Status: accepted", "Status: tentative");
  const before = run((p) => p("decisions.md", "## Tentative", proposal), "--decisions");
  assert.equal(before.code, 0, before.out);
  assert.match(before.out, /\| D-04 +\| Renewal is refused while someone waits, and the member sees why +\| in force +\| D-07, D-08, D-17 +\|/);
  assert.match(before.out, /\| D-17 +\| Entry 17 +\| tentative +\|/);
  const after = run((p) => p("decisions.md", "## Tentative", proposal.replace("Status: tentative", "Status: accepted")), "--decisions");
  assert.match(after.out, /\| D-04 +\| Renewal is refused while someone waits, and the member sees why +\| superseded by D-17 +\|/);
  // A deferral that a tentative entry would supersede stays on the list of deferrals.
  const e = (n, lines) => entry(n, lines).replace("\n\n## Tentative", "");
  const deferral = run((p) =>
    p(
      "decisions.md",
      "## Tentative",
      [
        e("17", ["Return when: a second branch opens", "Decision: one branch for now."]),
        e("18", ["Supersedes: D-17", "Decision: a second branch now."]).replace("Status: accepted", "Status: tentative"),
        "## Tentative",
      ].join("\n\n"),
    ),
  );
  assert.match(deferral.out, /deferrals in force, each with the condition for taking it up again \(1\):\n {2}D-17: a second branch opens\n/);
});

// Checks a model judges run in the suites that name them (D-60).
const rowOf = (id) => new RegExp(`^\\| \`${id.replace(/\./g, "\\.")}\` .*$`, "m").exec(readFileSync(join(EXAMPLE, "checks.md"), "utf8"))[0];
const judgedRow = (id) => rowOf(id).replace(/\| auto( *)\|/, "| judged$1|");

test("[check.check.judged-untested] fails on a judged check of implemented concepts that no suite runs with a judge", () => {
  const r = run((p) => p("checks.md", rowOf("check.loan.renew-twice"), judgedRow("check.loan.renew-twice")));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /judged checks of implemented concepts that no test suite names[^\n]*\(1\):\n {2}check\.loan\.renew-twice\n/);
});

test("[check.test-suite.unimplemented-check] fails on a check a suite names and none of its tests implements", () => {
  const r = run((p) => p("ont.config.json", '"dir": "e2e",', '"dir": "e2e",\n      "checks": ["check.loan.renew-twice"],'));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /checks the end-to-end suite names, of implemented concepts, that none of its tests implements \(1\):\n {2}check\.loan\.renew-twice\n/);
});

test("[check.ticket.judged-check-waits] a listed judged check that needs a concept of another slice keeps the ticket open", () => {
  const r = run(
    (p, dir) => {
      p("checks.md", rowOf("check.hold.reserved-for-holder-only"), judgedRow("check.hold.reserved-for-holder-only"));
      writeFileSync(
        join(dir, "issues", "0005-reserved-items-at-the-desk.md"),
        "# #5 Reserved items at the desk\n\n## Slice\n\nIDs: `action.checkout`.\n\nChecks: `check.hold.reserved-for-holder-only`.\n\nControl test: `app/library.test.mjs · an item cannot be on two loans`\n\n## Depends on\n\nNothing open.\n",
      );
    },
    "--gap",
    "$DIR/issues/0005-reserved-items-at-the-desk.md",
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /check\.hold\.reserved-for-holder-only {2}waits for concept\.reservation/);
  assert.match(r.out, /SLICE_OPEN: 1/);
});

// A complete catalogue covers every outcome of every action, or rules one out (D-62).
test("[check.check.axis-value-uncovered] fails on an outcome of an action that no check covers and nothing rules out", () => {
  const without = (p) => {
    // The Cannot occur line of silence comes first in the file, then the two checks of the Loan section.
    p("checks.md", "`action.return`, `action.renew`, `action.place-hold`, `action.cancel-hold`", "`action.return`, `action.place-hold`, `action.cancel-hold`");
    p("checks.md", "`action.checkout`, `action.return`, `action.renew`, `action.place-hold`", "`action.checkout`, `action.return`, `action.place-hold`");
    p("checks.md", "`action.checkout`, `action.return`, `action.renew`", "`action.checkout`, `action.return`");
  };
  const r = run(without);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /axis values that no check covers and no Cannot occur line rules out \(1\):\n {2}action\.renew: empty, error, silence\n/);
  const ruled = run((p) => {
    without(p);
    p("checks.md", "\n## Member\n", "\n- Cannot occur: `action.renew` empty, error, silence — a fixture.\n\n## Member\n");
  });
  assert.equal(ruled.code, 0, ruled.out);
  const strange = run((p) => p("checks.md", "| success, refusal |", "| success, maybe |"));
  assert.equal(strange.code, 1, strange.out);
  assert.match(strange.out, /axis values that no configured axis has \(1\):\n {2}check\.member\.set-borrow-limit: maybe\n/);
});

test("[check.check.axis-value-uncovered] a Cannot occur line without concepts rules a value out for every action, and one without a reason rules nothing out", () => {
  const silence = "- Cannot occur: `action.checkout`, `action.return`, `action.renew`, `action.place-hold`, `action.cancel-hold`, `action.set-borrow-limit` silence — ";
  const everywhere = run((p) => p("checks.md", silence, "- Cannot occur: silence — "));
  assert.equal(everywhere.code, 0, everywhere.out);
  const unexplained = run((p) => p("checks.md", "- Cannot occur: `action.return` refusal — no rule refuses a return; an item that is not on loan is nothing to act on.", "- Cannot occur: `action.return` refusal"));
  assert.equal(unexplained.code, 1, unexplained.out);
  assert.match(unexplained.out, /Cannot occur lines without a value, or without a reason after a dash \(1\):\n {2}- Cannot occur: `action\.return` refusal\n/);
  assert.match(unexplained.out, /axis values that no check covers and no Cannot occur line rules out \(1\):\n {2}action\.return: refusal\n/);
});

// The ontology layer lists terms that name more than one concept (D-59).
test("[check.concept.term-shared] lists a term that two concepts share as information", () => {
  const r = run((p, dir) => {
    p("ontology.md", "| `rule.loan-period`       | Loan period          |", "| `rule.loan-period`       | Due date             |");
    for (const g of ["gen-glossary.mjs", "gen-reference.mjs"])
      spawnSync("node", [join(TOOLS, g), "--config", join(dir, "ont.config.json")]);
  });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /info · terms that name more than one concept[^\n]*\(1\):\n {2}Due date: field\.loan\.due-date, rule\.loan-period\n/);
});

// What each target waits for, and the next slice to build (D-58).
test("[check.ticket.gap-readiness] --gap says what each target waits for", () => {
  const r = run((p) => {
    p(
      "decisions.md",
      "## Tentative",
      [
        "### D-17 · Entry 17\n\n- Date: 2026-10-22 · Status: tentative\n- Decision: reminders by text message too, `hook.due-reminder`.",
        "### D-18 · Entry 18\n\n- Date: 2026-10-22 · Status: accepted\n- Return when: a second branch opens\n- Decision: the catalogue screen waits, `view.catalog`.",
        "## Tentative",
      ].join("\n\n"),
    );
    p("checks.md", /^\| `check\.screens\.refusal-understandable` +\| `view\.desk`, `action\.checkout` +\|/m.exec(readFileSync(join(EXAMPLE, "checks.md"), "utf8"))[0], "| `check.screens.refusal-understandable` | `view.desk`, `action.checkout`, `view.catalog` |");
  }, "--gap");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /\n {2}field\.loan\.returned-on {2}target, ready\n/);
  assert.match(r.out, /\n {2}action\.cancel-hold {2}target, waits for the owner \(D-10\) · checks: check\.hold\.cancel, /);
  assert.match(r.out, /\n {2}rule\.pickup-window {2}target, in ticket issues\/0003-serve-the-hold-queue\.md · /);
  assert.match(r.out, /\n {2}hook\.due-reminder {2}target, waits for the owner \(D-17\) · /);
  assert.match(r.out, /\n {2}view\.catalog {2}target, deferred until a second branch opens \(D-18\) · /);
  assert.match(r.out, /\n {2}view\.desk {2}target, waits for view\.catalog · /);
});

test("[check.ticket.next-slice] --next proposes the next slice, or says what the targets wait for", () => {
  // In the example, cancelling a hold waits for the owner (D-10) and for the reservation of ticket #3, so the Loan slice is next.
  const now = run(null, "--next");
  assert.equal(now.code, 0, now.out);
  assert.match(now.out, /NEXT · Loan\nIDs: `field\.loan\.returned-on`, `field\.loan\.reminded`, `hook\.due-reminder`\n/);
  // With D-10 accepted and the passing on of a reservation out of the check, cancelling a hold waits for nothing.
  const r = run((p) => {
    p("decisions.md", "reservation on\n\n- Date: 2026-11-19 · Status: tentative", "reservation on\n\n- Date: 2026-11-19 · Status: accepted");
    p("checks.md", /^\| `check\.hold\.cancel-passes-on` +\| `action\.cancel-hold`, `concept\.reservation`/m.exec(readFileSync(join(EXAMPLE, "checks.md"), "utf8"))[0], "| `check.hold.cancel-passes-on` | `action.cancel-hold`");
  }, "--next");
  assert.equal(r.code, 0, r.out);
  // A check that names both brings the cancel-hold action into the slice of the borrow limit.
  assert.match(r.out, /NEXT · Member\nIDs: `action\.set-borrow-limit`, `action\.cancel-hold`\nChecks: `check\.member\.set-borrow-limit`, `check\.member\.set-limit-unknown-member`, [^\n]*`check\.hold\.state-unreadable`\n/);
  const none = run(
    (p) =>
      p(
        "decisions.md",
        "## Tentative",
        "### D-17 · Entry 17\n\n- Date: 2026-10-22 · Status: accepted\n- Return when: a second branch opens\n- Decision: later: `action.set-borrow-limit`, `field.item.condition`, `hook.due-reminder`, `action.cancel-hold`, `view.catalog`, `view.title.page`, `view.desk`, `field.loan.returned-on`, `field.loan.reminded`, `field.hold.placed-at`, `field.hold.state`, `field.hold.reserved-on`, `edge.hold.reserved-item`.\n\n## Tentative",
      ),
    "--next",
  );
  assert.equal(none.code, 0, none.out);
  assert.match(none.out, /NEXT · nothing ready: 9 are in tickets; 13 are deferred until a second branch opens \(D-17\); 1 wait for the owner \(D-12, D-13\)\n/);
});

test("[check.ticket.next-slice] --next says what the gap still holds when no target is left", () => {
  const dir = mkdtempSync(join(tmpdir(), "ont-check-"));
  try {
    const write = (file, lines) => writeFileSync(join(dir, file), lines.join("\n"));
    write("ont.config.json", [JSON.stringify({ classes: { ent: "Entity", action: "Action" }, ontology: "ontology.md", checks: { file: "checks.md", require: ["action"] }, decisions: { file: "decisions.md" } })]);
    const log = (deferral) => [
      "# Decisions", "",
      ...(deferral ? ["### D-01 · One language for now", "", "- Date: 2026-10-28 · Status: accepted", "- Return when: a second language is requested", "- Decision: the item list stays in one language.", ""] : []),
    ];
    write("app.mjs", ["// ont: ent.item, action.lend", ""]);
    const ontology = (divergence) => [
      "# Ontology", "", "## Item", "",
      "| Kind   | ID            | Term | Definition    |",
      "| ------ | ------------- | ---- | ------------- |",
      "| Entity | `ent.item`    | Item | A thing lent. |",
      "| Action | `action.lend` | Lend | Lend an item. |", "",
      "## Implementation status", "",
      "| Concept                   | Files     | Note |",
      "| ------------------------- | --------- | ---- |",
      "| `ent.item`, `action.lend` | `app.mjs` |      |", "",
      "### Known divergences", "", ...(divergence ? ["- `action.lend` lends for 14 days, not 21."] : []), "",
    ];
    const catalogue = (proof) => [
      "## Item", "",
      "| Check | Concepts | GIVEN | WHEN | THEN | Proof |",
      "| ----- | -------- | ----- | ---- | ---- | ----- |",
      `| \`check.item.lend\` | \`action.lend\` | an item on the shelf | a member borrows it | it is lent | ${proof} |`, "",
    ];
    const next = () => spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), "--next"], { encoding: "utf8" }).stdout;
    write("ontology.md", ontology(true));
    write("checks.md", catalogue("auto"));
    write("decisions.md", log(true));
    assert.match(next(), /NEXT · no target concept left, but the gap still holds 1 known divergence and 1 automatic check without a test \(--gap lists them\); deferred: D-01\n/);
    write("ontology.md", ontology(false));
    write("checks.md", catalogue("manual"));
    assert.match(next(), /NEXT · nothing left to build except what is deferred: D-01\n/);
    write("decisions.md", log(false));
    assert.match(next(), /NEXT · nothing left to build\n/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Code names the concepts it implements in ont: comments (D-57).
test("[check.implementation-row.code-name-unknown] fails on an ID named in code that the ontology does not define", () => {
  // A property path such as action.type is code, not a name: only ont: comments are read.
  const r = run((p) =>
    p("app/library.mjs", "// ont: derived.overdue\n", "// ont: derived.overdue, derived.overdew\nconst kindOf = (action) => action.type;\n"),
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /IDs named in code that the ontology does not define \(1\):\n {2}app\/library\.mjs: derived\.overdew\n/);
});

test("[check.implementation-row.code-name-unknown] fails on a name whose class the ontology does not have", () => {
  const r = run((p) => p("app/library.mjs", "// ont: derived.overdue\n", "// ont: derived.overdue, deriveds.overdue\n"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /IDs named in code that the ontology does not define \(1\):\n {2}app\/library\.mjs: deriveds\.overdue\n/);
});

test("[check.implementation-row.code-name-unknown] does not read examples in a Markdown file, only its anchors", () => {
  const fence = "`".repeat(3);
  const example = "<!-- on" + "t: derived.overdew -->";
  const page = (anchor) => (p, dir) => {
    p("ontology.md", "| `derived.overdue`        | `app/library.mjs` |", "| `derived.overdue`        | `app/library.mjs`, `app/overdue.md` |");
    p("app/library.mjs", "// ont: derived.overdue\n", "");
    // Examples in inline code, in fences of backticks and of tildes, in an indented fence and in an
    // indented block; the page's own anchors name a concept and a check of the catalogue.
    writeFileSync(
      join(dir, "app", "overdue.md"),
      ["# Overdue", "", "<!-- ont: derived.overdue -->", "", "A name reads `// on" + "t: derived.overdew`.", "", fence, example, fence, "", "~~~js", example, "~~~", "", "   " + fence, example, "   " + fence, "", "    " + example, "", "## Right after a heading", "    " + example, "", "- a list item", "    continued in a line of its own", "", anchor, ""].join("\n"),
    );
  };
  const r = run(page("<!-- ont: check.loan.overdue-in-real-time -->"));
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /do not name/);
  const typo = run(page("<!-- ont: check.loan.overdue-in-real-tim -->"));
  assert.equal(typo.code, 1, typo.out);
  assert.match(typo.out, /IDs named in code that the ontology does not define \(1\):\n {2}app\/overdue\.md: check\.loan\.overdue-in-real-tim\n/);
});

test("[check.implementation-row.code-name-unknown] reads the code directories under code, nested ones too", () => {
  // The default pattern matches every path, and a directory is not read as a file.
  const r = run((p, dir) => {
    p("ont.config.json", '"agentInstructions": ["AGENTS.md"],', '"agentInstructions": ["AGENTS.md"],\n  "code": [{ "dir": "app" }],');
    mkdirSync(join(dir, "app", "nested"));
    writeFileSync(join(dir, "app", "nested", "util.mjs"), "// ont: derived.overdew\n");
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /IDs named in code that the ontology does not define \(1\):\n {2}app\/nested\/util\.mjs: derived\.overdew\n/);
});

test("[check.implementation-row.code-name-retired] fails on a retired ID named in code", () => {
  const r = run((p) => p("app/library.mjs", "// ont: derived.overdue\n", "// ont: derived.overdue, field.due-date\n"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /retired IDs named in code \(1\):\n {2}app\/library\.mjs: field\.due-date, now field\.loan\.due-date\n/);
});

test("[check.implementation-row.unnamed-in-code] lists an implemented concept its files do not name, and --coverage shows where each is named", () => {
  const r = run((p) => p("app/library.mjs", "// ont: derived.queue-position\n", ""), "--coverage");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /info · implemented concepts that the files of their row do not name \(1\):\n {2}derived\.queue-position\n/);
  assert.match(r.out, /\| `derived\.overdue` +\|[^\n]*\| app\/library\.mjs +\|/);
  assert.match(r.out, / named in code 24 /);
});

test("[check.implementation-row.unnamed-required] fails on an implemented concept its files do not name when the configuration requires names", () => {
  const r = run((p) => {
    p("ont.config.json", '"codeNames": { "owner": true }', '"codeNames": { "owner": true, "require": true }');
    p("app/library.mjs", "// ont: derived.queue-position\n", "");
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ERROR · implemented concepts that the files of their row do not name \(1\):\n {2}derived\.queue-position\n/);
});

// A file of the code directories names a concept it serves; the example sets codeNames.owner (D-75).
const addFile = (name, text) => (p, dir) => writeFileSync(join(dir, name), text);
test("[check.implementation-row.ownerless-required] fails on a code file without an ont: name when the configuration requires owners", () => {
  const r = run(addFile("app/format.mjs", "export const pad = (s) => String(s).padStart(2, '0');\n"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ERROR · code files that name no concept of the ontology \(1\):\n {2}app\/format\.mjs\n/);
});

test("[check.implementation-row.ownerless-required] fails on a code file whose ont: name defines nothing", () => {
  const r = run(addFile("app/format.mjs", "// ont: field.loan.due-on\nexport const pad = (s) => s;\n"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /ERROR · code files that name no concept of the ontology \(1\):\n {2}app\/format\.mjs\n/);
  assert.match(r.out, /IDs named in code that the ontology does not define \(1\):\n {2}app\/format\.mjs: field\.loan\.due-on\n/);
});

test("[check.implementation-row.ownerless-required] passes a code file that names a concept", () => {
  const r = run(addFile("app/format.mjs", "// ont: field.loan.due-date\nexport const pad = (s) => s;\n"));
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /code files that name no concept/);
});

test("[check.implementation-row.ownerless-required] skips a file the code directory's match leaves out", () => {
  const r = run(addFile("app/format.test.mjs", "export {};\n"));
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /code files that name no concept/);
});

test("[check.implementation-row.ownerless-file] lists a code file without an ont: name when the configuration does not require owners", () => {
  const r = run((p, dir) => {
    p("ont.config.json", '  "codeNames": { "owner": true },\n', "");
    addFile("app/format.mjs", "export const pad = (s) => s;\n")(p, dir);
  });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /info · code files that name no concept of the ontology \(1\):\n {2}app\/format\.mjs\n/);
});

// Agent instructions name rules of the approach and entries of the project's log (D-53).
test("[check.agent-rules.unknown-id] fails on an ID in the agent instructions that nothing defines", () => {
  // A file name such as `action.yml` looks like an ID of the approach's classes and is not one.
  const r = run((p) => p("AGENTS.md", "(`rule.start-from-ids`)", "(`rule.start-from-ids`, `rule.start-from-idz`, `action.yml`)"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /IDs in the agent instructions that neither the ontology nor the approach defines \(1\):\n {2}AGENTS\.md: rule\.start-from-idz\n/);
});

test("[check.agent-rules.retired-id] fails on an ID in the agent instructions that the project or the approach retired", () => {
  const r = run((p) => p("AGENTS.md", "(`rule.start-from-ids`)", "(`rule.start-from-ids`, `field.due-date`, `rule.target-not-tuning`)"));
  assert.equal(r.code, 1, r.out);
  assert.match(
    r.out,
    /retired IDs in the agent instructions \(2\):\n {2}AGENTS\.md: field\.due-date, now field\.loan\.due-date\n {2}AGENTS\.md: rule\.target-not-tuning, now rule\.number-by-role\n/,
  );
});

test("[check.agent-rules.retired-id] a retired ID of the project stays retired where the approach has the same ID", () => {
  const r = run((p) => {
    p(
      "ontology.md",
      "| `edge.waits-for`       | `edge.hold.waits-for`       | D-06     |",
      "| `edge.waits-for`       | `edge.hold.waits-for`       | D-06     |\n| `ent.ticket` | — | D-06 |",
    );
    p("AGENTS.md", "(`rule.start-from-ids`)", "(`rule.start-from-ids`, `ent.ticket`)");
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /retired IDs in the agent instructions \(1\):\n {2}AGENTS\.md: ent\.ticket, now removed\n/);
});

test("[check.agent-rules.unknown-entry] fails on an entry the agent instructions cite that is missing or superseded", () => {
  const r = run((p) => {
    p("AGENTS.md", "(`rule.start-from-ids`)", "(`rule.start-from-ids`, D-63, D-04)");
    p("decisions.md", "## Tentative", entry("17", ["Supersedes: D-04", "Decision: renewal is shown differently."]));
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /decision entries the agent instructions cite that the log does not have \(1\):\n {2}AGENTS\.md: D-63\n/);
  assert.match(r.out, /superseded decision entries the agent instructions cite \(cite the entry in force\) \(1\):\n {2}AGENTS\.md: D-04, superseded by D-17\n/);
});

test("[check.agent-rules.skills-checked] the approach checks the instructions of its skills, and a skill that cites a superseded entry fails the check", () => {
  const approach = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ont.config.json", import.meta.url)), "utf8"));
  for (const f of ["skills/ontology-as-spec/SKILL.md", "skills/change-review/SKILL.md"]) assert.ok(approach.agentInstructions.includes(f), f);
  const r = run((p, dir) => {
    p("ont.config.json", '"agentInstructions": ["AGENTS.md"],', '"agentInstructions": ["AGENTS.md", "skills/review/SKILL.md"],');
    mkdirSync(join(dir, "skills/review"), { recursive: true });
    writeFileSync(join(dir, "skills/review/SKILL.md"), "# Review\n\nThere is no ceiling of rounds (D-04).\n");
    p("decisions.md", "## Tentative", entry("17", ["Supersedes: D-04", "Decision: renewal is shown differently."]));
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /superseded decision entries the agent instructions cite \(cite the entry in force\) \(1\):\n {2}skills\/review\/SKILL\.md: D-04, superseded by D-17\n/);
});

test("[check.decision.departure-malformed] fails on an entry that extends or overrides the approach wrongly", () => {
  const ok = run((p) =>
    p("decisions.md", "## Tentative", entry("17", ["Layer: process", "Overrides: `rule.commit-finished-work`", "Decision: agents leave commits to the owner."])),
  );
  assert.equal(ok.code, 0, ok.out);
  const e = (n, lines) => entry(n, lines).replace("\n\n## Tentative", "");
  const bad = run((p) =>
    p(
      "decisions.md",
      "## Tentative",
      [
        e("17", ["Layer: process", "Overrides: `rule.commit-unfinished-work`", "Decision: x."]),
        e("18", ["Extends: `rule.commit-finished-work`", "Decision: y."]),
        "## Tentative",
      ].join("\n\n"),
    ),
  );
  assert.equal(bad.code, 1, bad.out);
  assert.match(
    bad.out,
    /process entries that extend or override the approach wrongly \(2\):\n {2}D-17: rule\.commit-unfinished-work is not a concept of the approach\n {2}D-18: no Layer: process line\n/,
  );
});

test("[check.decision.departure-malformed] checks every Extends and Overrides line; a superseded entry may name a retired rule", () => {
  const e = (n, lines) => entry(n, lines).replace("\n\n## Tentative", "");
  const r = run((p) =>
    p(
      "decisions.md",
      "## Tentative",
      [
        e("17", ["Layer: process", "Overrides: `rule.number-by-role`", "Overrides: `rule.target-not-tuning`", "Decision: x."]),
        e("18", ["Layer: product", "Overrides:", "Decision: y."]),
        "## Tentative",
      ].join("\n\n"),
    ),
  );
  assert.equal(r.code, 1, r.out);
  assert.match(
    r.out,
    /wrongly \(3\):\n {2}D-17: rule\.target-not-tuning is retired, now rule\.number-by-role\n {2}D-18: no Layer: process line\n {2}D-18: an Extends or Overrides line that names no rule of the approach\n/,
  );
  const history = run((p) =>
    p(
      "decisions.md",
      "## Tentative",
      [
        e("17", ["Layer: process", "Overrides: `rule.target-not-tuning`", "Decision: x."]),
        e("18", ["Supersedes: D-17", "Layer: process", "Overrides: `rule.number-by-role`", "Decision: y."]),
        "## Tentative",
      ].join("\n\n"),
    ),
  );
  assert.equal(history.code, 0, history.out);
});

test("[check.agent-rules.approach-ids-stale] the approach IDs next to the tool match the approach's ontology", () => {
  const dir = mkdtempSync(join(tmpdir(), "ont-approach-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const cfg = join(dir, "ont.config.json");
    writeFileSync(cfg, readFileSync(cfg, "utf8").replace('"root":', '"approachIds": { "out": "approach-ids.json" },\n  "root":'));
    writeFileSync(join(dir, "approach-ids.json"), "{}\n");
    const node = (script) => spawnSync("node", [join(TOOLS, script), "--config", cfg], { encoding: "utf8" });
    const stale = node("ont-check.mjs");
    assert.equal(stale.status, 1, stale.stdout);
    assert.match(stale.stdout, /generated approach IDs differ from the ontology \(run gen-approach\.mjs\) \(1\):\n {2}approach-ids\.json\n/);
    assert.match(node("gen-approach.mjs").stdout, /approach-ids\.json: 48 IDs/);
    const fresh = node("ont-check.mjs");
    assert.equal(fresh.status, 0, fresh.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.decision.waiting-listed] lists a tentative entry as waiting for the owner's answer", () => {
  const r = run();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /info · tentative entries, waiting for the owner's answer \(6\):\n {2}D-05 · A reserved item waits three days\n {2}D-09 · /);
  const accepted = run((p) => {
    for (let i = 0; i < 6; i++) p("decisions.md", "Status: tentative", "Status: accepted");
  });
  assert.equal(accepted.code, 0, accepted.out);
  assert.doesNotMatch(accepted.out, /waiting for the owner's answer/);
});

test("[check.decision.deferrals-listed] lists the deferrals in force with their conditions", () => {
  const e = (n, lines) => entry(n, lines).replace("\n\n## Tentative", "");
  const r = run((p) =>
    p(
      "decisions.md",
      "## Tentative",
      [
        e("17", ["Return when: a second branch opens", "Decision: one branch for now."]),
        e("18", ["Return when: members ask for text messages", "Decision: reminders by e-mail only."]),
        e("19", ["Supersedes: D-18", "Decision: reminders by e-mail and text message."]),
        e("20", ["Return when: a third branch opens", "Decision: no mobile app."]).replace("Status: accepted", "Status: tentative"),
        "## Tentative",
      ].join("\n\n"),
    ),
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /info · deferrals in force, each with the condition for taking it up again \(1\):\n {2}D-17: a second branch opens\n/);
  // A tentative deferral is not in force: it waits with the other tentative entries.
  assert.match(r.out, /waiting for the owner's answer \(7\):\n {2}D-20 · Entry 20\n {2}D-05 · /);
});

test("[check.doc-section.reread-after-change] a changed definition marks the sections to reread, and stamping clears it", () => {
  const dir = mkdtempSync(join(tmpdir(), "ont-docs-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const cfg = join(dir, "ont.config.json");
    const node = (script, ...args) =>
      spawnSync("node", [join(TOOLS, script), "--config", cfg, ...args], { encoding: "utf8" });
    const onto = join(dir, "ontology.md");
    writeFileSync(onto, readFileSync(onto, "utf8").replace("Close the loan and record the item's condition.", "Close the loan, record the item's condition and serve the queue."));
    for (const g of ["gen-glossary.mjs", "gen-reference.mjs", "gen-contracts.mjs"]) node(g);
    const before = node("ont-check.mjs");
    assert.equal(before.status, 0, before.stdout);
    assert.match(before.stdout, /help docs sections anchored to a definition changed since review[^\n]*\n {2}help\/borrowing\.md: action\.return/);
    // An example of an anchor in inline code is kept as it is written, stale stamp and all.
    const page = join(dir, "help", "borrowing.md");
    const example = "A stale anchor reads `<!-- ont: action.return@000000 -->`.\n";
    writeFileSync(page, readFileSync(page, "utf8") + example);
    node("stamp-docs.mjs");
    assert.ok(readFileSync(page, "utf8").endsWith(example));
    const after = node("ont-check.mjs");
    assert.equal(after.status, 0, after.stdout);
    assert.doesNotMatch(after.stdout, /changed since review/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[check.doc-section.undeclared] names a section without an anchor, and not a heading in a code block", () => {
  const f = "`".repeat(3);
  const r = run((p) =>
    p(
      "help/borrowing.md",
      "<!-- ont: action.return@",
      `## Opening hours\n\nThe desk is open every day.\n\n  ## Indented\n\nText.\n\n###\tTabbed\n\nText.\n\nUnderlined\n----------\n\nText.\n\n- a list item\n---\n\n${f}md\n## An example heading\n${f}\n\n<!-- ont: action.return@`,
    ),
  );
  assert.equal(r.code, 1, r.out);
  assert.match(
    r.out,
    /ERROR · help docs sections that declare nothing [^\n]*\(4\):\n {2}help\/borrowing\.md:\d+ {2}## Opening hours\n {2}help\/borrowing\.md:\d+ {2}## Indented\n {2}help\/borrowing\.md:\d+ {2}###\tTabbed\n {2}help\/borrowing\.md:\d+ {2}Underlined\n/,
  );
  assert.doesNotMatch(r.out, /An example heading|a list item/);
});

test("[check.doc-section.undeclared] front matter at the top of a page is not a section (D-96)", async () => {
  const { undeclaredSections } = await import("../docs.mjs");
  const named = (text) => undeclaredSections(text).map((s) => s.heading);
  assert.deepEqual(named("---\nname: a skill\ndescription: what it does\n---\n\n# Skill\n<!-- ont: -->\n## Step\n"), []);
  // Only a block that starts on the first line is front matter; later, the same lines are a heading.
  assert.deepEqual(named("Intro\n\n---\nname: x\n---\n"), ["name: x"]);
  // A section after the front matter still declares what it explains.
  assert.deepEqual(named("---\nname: x\n---\n## Step\n"), ["## Step"]);
});

test("[check.doc-section.undeclared] reads sections as CommonMark does: other headings, the seven kinds of HTML block, anchors on several lines", async () => {
  const { undeclaredSections } = await import("../docs.mjs");
  const named = (text) => undeclaredSections(text).map((s) => s.heading);
  // A heading of another level ends the paragraph before it, and borrows no anchor.
  assert.deepEqual(named("<!-- ont: -->\n# Page\nUnderlined\n----------\n"), ["Underlined"]);
  // A rule of dashes after a heading is a rule, not an underline; so is one after a heading of the first
  // level underlined with equals signs, and one after another rule.
  assert.deepEqual(named("# Page\n---\n"), []);
  assert.deepEqual(named("Title\n===\n---\n"), []);
  assert.deepEqual(named("Title\n===\n<custom>\n## hidden\n"), []);
  assert.deepEqual(named("***\n---\n"), []);
  // A line that starts with a bar is a paragraph like any other.
  assert.deepEqual(named("| Plain heading\n---\n"), ["| Plain heading"]);
  // Nothing inside an HTML block is a section, whichever of the seven kinds it is, and each ends where
  // its kind ends: a closing tag, the end of a comment or other markup, or a blank line.
  for (const block of [
    "<!-- a note\n## hidden\n-->",
    "<script>\n\n## hidden\n</script>",
    "<?x\n## hidden\n?>",
    "<!DOCTYPE\n## hidden\n>",
    "<![CDATA[\n## hidden\n]]>",
    "<div>\n## hidden\n</div>",
    "<custom-tag>\n## hidden",
  ])
    assert.deepEqual(named(`${block}\n\n## after\n`), ["## after"], block);
  // A block tag interrupts a paragraph; another tag does not, and inline HTML starts no block at all.
  assert.deepEqual(named("Intro\n<div>\n## hidden\n</div>\n"), []);
  assert.deepEqual(named("Intro\n<custom-tag>\n## shown\n"), ["## shown"]);
  assert.deepEqual(named("<em>hello</em>\n## shown\n"), ["## shown"]);
  assert.deepEqual(named("<pre>x</pre>\n## shown\n"), ["## shown"]);
  // An opening tag of the first kind's names starts no block of the seventh, and a comment may close
  // where it opens.
  for (const tag of ["script", "pre", "style", "TEXTAREA"]) assert.deepEqual(named(`<${tag}/>\n## shown\n`), ["## shown"], tag);
  assert.deepEqual(named("<!--->\n## shown\n"), ["## shown"]);
  // A fence inside an HTML block is its content: it hides nothing inside it and opens nothing after it.
  const f = "`".repeat(3);
  assert.deepEqual(named(`<script>\n${f}\n${f}\n## hidden\n</script>\n`), []);
  assert.deepEqual(named(`<script>\n${f}\n</script>\n## shown\n`), ["## shown"]);
  // An anchor written on several lines declares the section under it.
  assert.deepEqual(named("<!-- ont: action.renew,\n  action.return -->\n## Renewing\n"), []);
  assert.deepEqual(named("Intro.\n\n## Plain\n"), ["## Plain"]);
  // Blank lines may stand between an anchor and its heading; text may not.
  assert.deepEqual(named("<!-- ont: -->\n\n## Heading\n"), []);
  assert.deepEqual(named("<!-- ont: -->\n\nText.\n\n## Heading\n"), ["## Heading"]);
});

test("[check.doc-section.declared-empty] accepts a section with an empty anchor, which stamping leaves empty", () => {
  const dir = mkdtempSync(join(tmpdir(), "ont-docs-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const cfg = join(dir, "ont.config.json");
    const node = (script) => spawnSync("node", [join(TOOLS, script), "--config", cfg], { encoding: "utf8" });
    const page = join(dir, "help", "borrowing.md");
    const section = "<!-- ont: -->\n## Opening hours\n\nThe desk is open every day.\n";
    writeFileSync(page, readFileSync(page, "utf8") + "\n" + section);
    const before = node("ont-check.mjs");
    assert.equal(before.status, 0, before.stdout + before.stderr);
    assert.doesNotMatch(before.stdout, /declare nothing|changed since review/);
    node("stamp-docs.mjs");
    assert.ok(readFileSync(page, "utf8").endsWith(section));
    const after = node("ont-check.mjs");
    assert.equal(after.status, 0, after.stdout + after.stderr);
    assert.doesNotMatch(after.stdout, /declare nothing|changed since review/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("finds code blocks in Markdown as CommonMark does, apart from block quotes", async () => {
  const { markdownRuns, withoutExamples } = await import("../lib.mjs");
  const f = "`".repeat(3);
  const a = "<!-- on" + "t: x.a -->";
  // Each case holds the example a; it is code where the value is true.
  const cases = {
    [`${f}\n${a}\n${f}\n`]: true,
    [`~~~\n${a}\n~~~\n`]: true,
    [`   ${f}\n${a}\n   ${f}\n`]: true,
    [`${f}${f[0]}\n${f}\n${a}\n${f}${f[0]}\n`]: true,
    [`- ${f}html\n  ${a}\n  ${f}\n`]: true,
    [`- ${f}js\n  ${a}\n- next\n`]: true,
    [`para\n\n    ${a}\n`]: true,
    [`## H\n    ${a}\n`]: true,
    [`1. Step\n\n   - sub\n\n         ${a}\n`]: true,
    [`text \`${a}\` more\n`]: true,
    [`${f}\r\n${a}\r\n${f}\r\n`]: true,
    [`para\n    ${a}\n`]: false,
    [`- item\n\n    ${a}\n`]: false,
    [`- item\nlazy\n\n    ${a}\n`]: false,
    [`> ${f}\n> ${a}\n> ${f}\n`]: false,
  };
  for (const [md, code] of Object.entries(cases)) {
    const page = `${md}\n<!-- on` + `t: x.b -->\n`;
    assert.equal(markdownRuns(page).map((r) => r.text).join(""), page);
    assert.equal(!withoutExamples(page).includes(a), code, md);
    assert.ok(withoutExamples(page).includes("x.b -->"), md);
  }
});

test("anchors inside code are examples, not anchors", () => {
  const r = run((p) => {
    p("help/holds.md", "# Waiting for a title\n", "# Waiting for a title\n\n```markdown\n<!-- ont: action.unknown -->\n```\n\nAn inline `<!-- ont: action.unknown -->` too.\n");
    // A fence that opens in a list item closes in it, and the page's own anchors after it still count.
    p("help/borrowing.md", "# Borrowing and returning\n", "# Borrowing and returning\n\n- ```html\n  <!-- ont: action.unknown -->\n  ```\n");
  });
  assert.equal(r.code, 0, r.out);
});

test("[check.doc-section.reread-after-note-change] a changed note marks the sections that rely on it", () => {
  const r = run((p) =>
    p("ontology.md", "- `action.return` triggers `hook.hold-ready` when someone waits for the title.", "- `action.return` triggers `hook.hold-ready` when someone waits for the title, and prints who it is for."),
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /help docs sections anchored to a definition changed since review[^\n]*\n {2}help\/borrowing\.md: action\.return/);
});

const cases = [
  ["[check.concept.unknown-id] an ID in the ontology text missing from the glossary", "IDs in the ontology text but not in the glossary",
    (p) => p("ontology.md", "- `concept.suspension` starts", "- `concept.suspended` starts")],
  ["[check.mockup-element.tooltips-stale] a hand edit of the generated glossary", "generated glossary differs",
    (p) => p("mockup/ontology.js", "\"Member\"", "\"Patron\"")],
  ["[check.concept.unknown-id] a data-ont with an unknown ID", "data-ont in the mockup but not in the glossary",
    (p) => p("mockup/index.html", 'data-ont="view.desk"', 'data-ont="view.counter"')],
  ["[check.mockup-element.map-and-mockup-differ] a mockup element missing from the map", "data-ont in the mockup but not in the map",
    (p) => p("mockup/ontology-map.md", "| `field.member.borrow-limit`   |", "|                               |")],
  ["[check.mockup-element.map-and-mockup-differ] a map row for an element the mockup lost", "IDs in the map but not in the mockup",
    (p) => p("mockup/index.html", 'data-ont="hook.due-reminder"', "")],
  ["[check.decision.unknown-reference] a decision reference without an entry", "decision references without an entry",
    (p) => p("ontology.md", "(D-03)", "(D-19)")],
  ["[check.decision.duplicate-number] a duplicated decision entry", "duplicate entries in the decision log",
    (p) => p("decisions.md", "### D-02 ·", "### D-01 ·")],
  ["[check.concept.unknown-id] an unknown ID in the decision log", "IDs in the decision log but not in the glossary",
    (p) => p("decisions.md", "`field.due-date`, `action.checkout`", "`field.due-on`, `action.checkout`")],
  ["[check.implementation-row.missing-file] a missing implementation file", "files from the implementation table not found",
    (p) => p("ontology.md", "| `action.checkout`        | `app/cli.mjs` ", "| `action.checkout`        | `app/desk.mjs`")],
  ["[check.mockup-element.dynamic-without-template] a dynamic class without a template", "class declared dynamic but the mockup has no data-ont template",
    (p) => p("mockup/index.html", 'data-ont="derived.${s}"', 'data-ont="derived.overdue"')],
  ["[check.concept.dead-row] a glossary row nobody refers to", "glossary concepts nobody refers to",
    (p) => p("ontology.md", "\n\nEach note says what the screen shows", "\n|      | `view.history`      | History    | Past loans of a member. |\n\nEach note says what the screen shows")],
  ["[check.concept.out-of-order] definition rows out of kind order", "definition rows out of kind order",
    (p) => p("ontology.md", "| Hook      | `hook.due-reminder`  ", "| Rule      | `rule.due-reminder`  ")],
  ["[check.concept.wrong-kind-label] a Kind cell that names the wrong kind", "Kind cells that do not match the row's class",
    (p) => p("ontology.md", "| Rule      | `rule.loan-period`", "| Rules     | `rule.loan-period`")],
  ["[check.concept.field-elsewhere] a field in another entity's table", "fields or relations outside their entity's table",
    (p) => p("ontology.md", "| Field     | `field.member.borrow-limit`", "| Field     | `field.loan.borrow-limit`")],
  ["[check.contract.untyped-field] a field without a type", "types that cannot become a contract",
    (p) => p("ontology.md", "| date             |", "|                  |")],
  ["[check.contract.bad-type] a type outside the vocabulary", "types that cannot become a contract",
    (p) => p("ontology.md", "| integer 0..2     |", "| int 0..2         |")],
  ["[check.contract.bad-type] a reference to something that is not an entity", "types that cannot become a contract",
    (p) => p("ontology.md", "| ref `ent.item`   |", "| ref `ent.items`  |")],
  ["[check.contract.stale] a hand edit of the generated contracts", "generated contracts differ",
    (p) => p("contracts/ontology.schema.json", '"maximum": 2', '"maximum": 3')],
  ["[check.contract.stale] a contract the ontology changed under", "generated contracts differ",
    (p) => p("ontology.md", "| integer 0..2     |", "| integer 0..3     |")],
  ["[check.retired-id.used-outside-log] a retired ID used in the mockup", "retired IDs still in use outside the decision log",
    (p) => p("mockup/index.html", 'data-ont="field.loan.due-date"', 'data-ont="field.due-date"')],
  ["[check.retired-id.still-defined] a retired ID that is still defined", "retired IDs still defined in the glossary",
    (p) => p("ontology.md", "| `edge.copy-of`         |", "| `edge.item.copy-of`    |")],
  ["[check.test-suite.uncovered-concept] an implemented invariant no test names", "implemented concepts without a test in the unit suite",
    (p) => {
      p("app/library.test.mjs", "[check.item.one-open-loan] ", "");
      p("app/library.test.mjs", "[check.loan.checkout-first-reason] ", "");
    }],
  ["[check.concept.unknown-id] a test tag with an unknown ID", "IDs in unit tests but not in the glossary",
    (p) => p("app/library.test.mjs", "[field.loan.renewals, field.member.borrow-limit]", "[field.loan.renewal-" + "count]")],
  ["[check.test.proves-unbuilt] a test that proves a concept the table does not list", "IDs in unit tests but not in the implementation table",
    (p) => p("app/library.test.mjs", "[field.loan.renewals, field.member.borrow-limit]", "[field.loan.renewals, field.item.condition]")],
  ["[check.test-suite.uncovered-concept] an implemented action with no end-to-end test", "implemented concepts without a test in the end-to-end suite",
    (p) => {
      p("e2e/cli.test.mjs", "[check.loan.renew-while-held] ", "");
      p("e2e/cli.test.mjs", "[check.loan.state-unreadable] ", "");
    }],
  ["[check.test-suite.duplicate-name] two test suites with the same name", "test suites with the same name",
    (p) => p("ont.config.json", '"name": "end-to-end"', '"name": "unit"')],
  ["[check.test-suite.empty] a test suite whose directory has no tests", "no end-to-end test files found",
    (p) => p("ont.config.json", '"dir": "e2e"', '"dir": "e2e-missing"')],
  ["[check.check.duplicate] a check listed twice", "duplicate checks in the catalogue",
    (p) => p("checks.md", "| `check.hold.cancel`", "| `check.hold.cancel` | `action.cancel-hold` | a | b | c | auto |\n| `check.hold.cancel`")],
  ["[check.check.wrong-section] a check under another entity's section", "checks outside their section",
    (p) => p("checks.md", "| `check.hold.cancel`  ", "| `check.loan.cancel`  ")],
  ["[check.check.malformed] a check without a valid proof", "malformed checks",
    (p, dir) => {
      const f = join(dir, "checks.md");
      writeFileSync(f, readFileSync(f, "utf8").replace(/(`check\.hold\.cancel`[^\n]*\| )auto( *\|)/, "$1maybe$2"));
    }],
  ["[check.concept.unknown-id] a check naming an unknown concept", "IDs in the check catalogue but not in the glossary",
    (p) => p("checks.md", "`inv.queue-order`  ", "`inv.queue-orders` ")],
  ["[check.check.required-missing] an invariant without a check", "concepts without a check",
    (p) => p("checks.md", "`inv.queue-order`  ", "`derived.available`")],
  ["[check.check.untested] an automatic check of implemented concepts without a test", "automatic checks of implemented concepts without a test",
    (p) => p("app/library.test.mjs", "[check.loan.renew-twice] ", "[rule.renewal] ")],
  ["[check.test.unknown-check] a test tag naming a check not in the catalogue", "checks in unit tests but not in the catalogue",
    (p) => p("app/library.test.mjs", "[check.loan.renew-twice]", "[check.loan.renew-" + "thrice]")],
  ["[check.test.tags-manual] a test implementing a check of run", "checks of review or run tagged in end-to-end tests",
    (p) => p("e2e/cli.test.mjs", "[check.loan.return-closes-loan]", "[check.loan.return-closes-loan, check.loan.overdue-in-real-time]")],
  ["[check.test.proves-unbuilt] a test implementing a check of concepts not built", "checks in unit tests whose concepts are not all implemented",
    (p) => p("app/library.test.mjs", "[check.loan.renew-twice]", "[check.loan.renew-twice, check.hold.cancel]")],
  ["[check.ticket.unknown-check] a ticket listing a check not in the catalogue", "checks in tickets but not in the catalogue",
    (p) => p("issues/0003-serve-the-hold-queue.md", "`check.hold.served-in-order`", "`check.hold.served-first`")],
  ["[check.ticket.unrelated-check] a ticket listing a check that names none of its IDs", "ticket checks that name none of the ticket's IDs",
    (p) => p("issues/0003-serve-the-hold-queue.md", "`check.hold.served-in-order`", "`check.loan.renew-twice`")],
  ["an older ticket scenario without THEN", "ticket scenarios without an ID tag or GIVEN … WHEN … THEN",
    (p) => p("issues/0003-serve-the-hold-queue.md", "## Out of scope", "## Scenarios\n\n- [inv.queue-order] GIVEN two holds WHEN a copy comes back\n\n## Out of scope")],
  ["[check.concept.unknown-id] a doc anchor naming an unknown concept", "IDs in help docs anchors but not in the glossary",
    (p) => p("help/holds.md", "<!-- ont: action.place-hold@", "<!-- ont: action.place-holds, action.place-hold@")],
  ["[check.doc-section.not-an-id] a doc anchor that is not an ID", "anchors in help docs that are not IDs",
    (p) => p("help/holds.md", "<!-- ont: action.place-hold@", "<!-- ont: Place hold, action.place-hold@")],
  ["[check.doc-set.unexplained] an implemented action the help does not explain", "implemented concepts the help docs do not explain",
    (p) => p("help/borrowing.md", "<!-- ont: action.return@", "<!-- ont: ent.loan@")],
  ["[check.retired-id.used-outside-log] a retired ID in a doc anchor", "retired IDs still in use outside the decision log",
    (p) => p("help/borrowing.md", "field.loan.due-date@", "field.due-date@")],
  ["[check.reference-page.stale] a hand edit of a generated reference page", "generated reference differs",
    (p) => p("help/terms.md", "Every word the library app uses", "Every term the library app uses")],
  ["[check.concept.duplicate-row] a second definition row with the same ID", "Duplicate ID in the glossary",
    (p) => p("ontology.md", "| Action    | `action.checkout`", "|           | `hook.due-reminder` | Again | x |\n| Action    | `action.checkout`")],
  ["[check.concept.unknown-class] a definition row of a class the config does not list", "glossary IDs of a class not listed in the config",
    (p) => p("ontology.md", "| Entity | `ent.title` |", "|        | `type.title` | Type | x |\n| Entity | `ent.title` |")],
  ["[check.retired-id.unknown-replacement] a retired ID replaced by an undefined one", "retired IDs replaced by an ID not in the glossary",
    (p) => p("ontology.md", "| `field.loan.due-date`       | D-06", "| `field.loan.due-on`         | D-06")],
  ["[check.divergence.no-concept] a known divergence that names no concept", "known divergences that name no concept by ID",
    divergence("**Loan.** The desk sees no reason when a renewal is refused.")],
  ["[check.check.section-key-unmatched] a catalogue section whose key names no ontology section", "catalogue sections whose key names no ontology section",
    (p) => { p("ontology.md", "\n## Hold\n", "\n## Reserva\n"); p("checks.md", "\n## Hold\n", "\n## Reserva `hold`\n"); }],
  ["[check.check.section-key-shared] two ontology sections with one key", "ontology sections that share a key",
    (p) => p("ontology.md", "\n## Item\n", "\n## Item `loan`\n")],
  ["[check.check.section-key-malformed] a heading whose code span is not a key", "section headings whose code span is not one key",
    (p) => { p("ontology.md", "\n## Loan\n", "\n## Loan `Loan V2`\n"); p("checks.md", "\n## Loan\n", "\n## Loan `Loan V2`\n"); }],
  ["[check.doc-set.unguided-check] a check of run of built concepts that no run guide names", "run checks the verify docs do not explain how to run",
    (p) => p("verify/overdue.md", "<!-- ont: check.loan.overdue-in-real-time@", "<!-- ont: derived.overdue@")],
  ["[check.ticket.no-ids] a ticket without an IDs line", "tickets without an `IDs:` line",
    (p) => p("issues/0003-serve-the-hold-queue.md", "IDs: `hook.hold-ready`", "Concepts: `hook.hold-ready`")],
  ["[check.doc-set.duplicate-name] two doc sets with the same name", "doc sets with the same name",
    (p) => p("ont.config.json", '"docSets": [', '"docSets": [\n    { "name": "help", "dir": "help", "cover": [] },')],
  ["[check.decision.supersedes-older] a Supersedes line naming no entry", "Supersedes lines that name no older entry",
    (p) => p("decisions.md", "## Tentative", entry("17", ["Supersedes: D-19", "Decision: x."]))],
  ["[check.decision.supersedes-older] a Supersedes line naming a newer entry", "Supersedes lines that name no older entry",
    (p) => p("decisions.md", "- Date: 2026-10-17 · Status: accepted\n- Decision: a hold is placed on a title", "- Date: 2026-10-17 · Status: accepted\n- Supersedes: D-04\n- Decision: a hold is placed on a title")],
];

// Each case name starts with the check from the approach's catalogue (checks.md) that it implements.
for (const [name, label, edit] of cases)
  test(name.replace(/^(\[[^\]]+\]) /, "$1 fails on "), () => {
    const r = run(edit);
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(label), `expected "${label}" in:\n${r.out}`);
  });

test("[check.doc-set.named-pages] a set of named pages reads a README and names a missing page", () => {
  // A README under a directory set is skipped as an index; a set that names it reads it.
  const r = run((p) => {
    p("ont.config.json", '"docSets": [', '"docSets": [\n    { "name": "pages", "files": ["help/README.md", "gone.md"], "cover": [] },');
    p("help/README.md", "# Help for members\n", "# Help for members\n\n## Extra\n");
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /pages docs sections that declare nothing[^\n]*\n  help\/README\.md:3  ## Extra/);
  assert.match(r.out, /pages docs pages named in the configuration that do not exist \(1\):\n  gone\.md/);
});

// The tree of the ontology (D-105): written from a copy of the example, read back as text.
const tree = (edit, labels) => {
  const dir = mkdtempSync(join(tmpdir(), "ont-tree-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    const patch = (file, from, to) => {
      const path = join(dir, file);
      const text = readFileSync(path, "utf8");
      assert.ok(text.includes(from), `fixture text not found in ${file}: ${from}`);
      writeFileSync(path, text.replace(from, to));
    };
    edit?.(patch, dir);
    const args = [join(TOOLS, "gen-tree.mjs"), "--config", join(dir, "ont.config.json"), "--out", join(dir, "tree.html")];
    if (labels) {
      writeFileSync(join(dir, "labels.json"), JSON.stringify(labels));
      args.push("--labels", join(dir, "labels.json"));
    }
    const r = spawnSync("node", args, { encoding: "utf8" });
    const html = r.status === 0 ? readFileSync(join(dir, "tree.html"), "utf8") : "";
    return { code: r.status, out: r.stdout + r.stderr, html, md: readFileSync(join(dir, "ontology.md"), "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const branches = (html) => html.split('<li><details open>').slice(1);

test("[check.ontology-tree.complete] every definition row is in the tree once, in the branch of its table", async () => {
  const { parseGlossary } = await import(join(TOOLS, "lib.mjs"));
  const t = tree();
  assert.equal(t.code, 0, t.out);
  const ext = tree((p, dir) => {
    p("ont.config.json", '"ontology": "ontology.md",', '"ontology": "ontology.md",\n  "external": [{ "ontology": "shelf.md" }],');
    writeFileSync(
      join(dir, "shelf.md"),
      "# Shelf — ontology\n\n## Shelf\n\n| Kind | ID | Term | Definition |\n| --- | --- | --- | --- |\n| Entity | `ent.shelf` | Shelf | Where items stand. |\n| Kind of shelf | `type.shelf.open` | Open shelf | A shelf members reach themselves. |\n| Rule | `rule.shelf-order` | Shelf order | Items stand by call number. |\n",
    );
  });
  assert.equal(ext.code, 0, ext.out);
  const shelf = branches(ext.html).at(-1);
  assert.deepEqual([...shelf.matchAll(/<span class="g">([A-Za-z]+) <small>(\d+)<\/small>/g)].map((m) => `${m[1]} ${m[2]}`), ["Rule 1", "type 1"]);
  assert.match(shelf, /data-ont="type\.shelf\.open"[^>]*>Open shelf<\/span>/);
  const { rows } = parseGlossary(t.md);
  const shown = [...t.html.matchAll(/data-ont="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...shown].sort(), rows.map((r) => r.id).sort());
  const tables = [...new Set(rows.map((r) => r.table))];
  const bs = branches(t.html);
  assert.equal(bs.length, tables.length);
  for (const r of rows) assert.ok(bs[tables.indexOf(r.table)].includes(`data-ont="${r.id}"`), `${r.id} is not in the branch of its table`);
});

test("[check.ontology-tree.structure] tables in order, kinds in order with counts, terms shown, references and views named", () => {
  const t = tree((p) => {
    p("ontology.md", "| ref `ent.member`                           | The member waiting", "| refs `ent.member`                           | The member waiting");
    p("ontology.md", "| Concept   | `concept.suspension`", "| Field | `field.member.favourite` | Favourite title | ref `ent.title` | The title the member reads most. |\n| Concept   | `concept.suspension`");
  });
  assert.equal(t.code, 0, t.out);
  const bs = branches(t.html);
  assert.deepEqual(bs.map((b) => b.match(/<summary><b[^>]*>([^<]+)<\/b>/)[1]), ["Member", "Title", "Item", "Loan", "Hold", "Screens"]);
  const loan = bs[3];
  assert.match(loan, /<summary><b data-ont="ent\.loan"[^>]*>Loan<\/b> <small>16<\/small>/);
  assert.deepEqual([...loan.matchAll(/<span class="g">([A-Za-z]+) <small>(\d+)<\/small>/g)].map((m) => `${m[1]} ${m[2]}`), [
    "Field 4", "Relation 2", "Derived 1", "Rule 2", "Invariant 2", "Hook 1", "Action 3",
  ]);
  assert.match(loan, /<span class="p" data-ont="field\.loan\.due-date" title="field\.loan\.due-date — [^"]+">Due date<\/span>/);
  assert.match(loan, /data-ont="edge\.loan\.member"[^>]*>Borrower <i>→ Member<\/i><\/span>/);
  assert.match(loan, /<span class="p held" data-ont="rule\.loan-period"/);
  assert.match(bs[0], /data-ont="field\.member\.favourite"[^>]*>Favourite title <i>→ Title<\/i><\/span>/);
  assert.match(bs[4], /data-ont="edge\.hold\.member"[^>]*>Holder <i>→ Member \(many\)<\/i><\/span>/);
  assert.match(bs[1], /<div class="empty">only the entity itself, no other rows<\/div>/);
  assert.match(bs[5], /data-ont="view\.desk"[^>]*>Desk <i>shows: Member, Item, Loan<\/i><\/span>/);
  const text = t.html.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(text, /\b(ent|field|edge|derived|concept|rule|inv|hook|action|view)\.[a-z]/, "an ID is shown as text");
});

test("[check.ontology-tree.labels] a labels file replaces terms, kinds and headings, and a key the tree does not show is refused", () => {
  const t = tree(null, { "ent.loan": "Lending", field: "Fields", Screens: "Screen list", "edge.loan.member": "Borrowed by", "expand-all": "Open all", many: "several" });
  assert.equal(t.code, 0, t.out);
  assert.match(t.html, />Open all<\/button>/);
  assert.doesNotMatch(t.html, /several/, "the example has no refs, and the word is accepted all the same");
  assert.match(t.html, /<b data-ont="ent\.loan"[^>]*>Lending<\/b> <span class="en">Loan<\/span>/);
  assert.match(t.html, /<span class="g">Fields <small>4<\/small>/);
  assert.match(t.html, /<summary><b class="v">Screen list<\/b>/);
  assert.match(t.html, /data-ont="edge\.loan\.member"[^>]*>Borrowed by <i>→ Member<\/i>/);
  assert.match(t.html, /data-ont="edge\.loan\.item"[^>]*>Lent item <i>→ Item<\/i>/);
  for (const key of ["ent.shelf", "Loan", "ent"]) {
    const bad = tree(null, { "ent.loan": "Lending", [key]: "Unused" });
    assert.equal(bad.code, 1, bad.out);
    assert.match(bad.out, new RegExp(`labels name what the tree does not show: ${key.replace(".", "\\.")}\n`));
    assert.equal(bad.html, "");
  }
});

test("[check.ontology-tree.unknown-target] a reference or a view that names what the glossary does not define is refused", () => {
  const ok = tree();
  assert.equal(ok.code, 0, ok.out);
  const ref = tree((p) => p("ontology.md", "| ref `ent.member`                           | The member waiting", "| ref `ent.absent`                           | The member waiting"));
  assert.equal(ref.code, 1, ref.out);
  assert.match(ref.out, /the tree names what the glossary does not define:\n  edge\.hold\.member: ent\.absent is not an entity of the glossary\n/);
  assert.equal(ref.html, "");
  const view = tree((p) => p("ontology.md", "| shows `ent.member`, `ent.item`, `ent.loan` |", "| shows `ent.absent` |"));
  assert.equal(view.code, 1, view.out);
  assert.match(view.out, /  view\.desk: ent\.absent is not an entity of the glossary\n/);
  assert.equal(view.html, "");
});

// Other words (D-91): the example lists "queue entry" for ent.hold and uses it nowhere.
const OTHER_WORDS = /ERROR · other words used where the term belongs \(write the term instead\) \((\d+)\):\n((?:  .*\n)*)/;

test("[check.other-word.used] a listed word in a ticket, a help page or the mockup's text is named with the term", () => {
  const ok = run();
  assert.equal(ok.code, 0, ok.out);
  assert.doesNotMatch(ok.out, /other words/);
  const r = run((p) => {
    p("issues/0004-suspend-instead-of-fines.md", "## Out of scope\n", "## Out of scope\n\n- Moving a queue entry to another title.\n");
    p("help/holds.md", "You wait for the title, not for a particular copy.", "You wait for the title, not for a particular copy. Your Queue  entry keeps its place.");
    p("mockup/index.html", ">Place hold</button>", ">Place hold (new queue entry)</button>");
    p(
      "mockup/index.html",
      "<script>\n",
      '<script>\nconst u = `<p>&#10;&#1114112; x</p>`; const q = /"/; const w = `<p>A queue&#32;entry</p>`;\nconst v = `<p>a queue\nentry</p>`;\nconst t2 = `<p>queue&Tab;entry</p>`;\nconst t3 = `<p>${"{"}queue&#000000032;entry, queue&ThinSpace;entry</p>`;\n',
    );
    p("help/borrowing.md", "Bring the item to the desk.", "Bring the item to the desk. A ``code`` span, then a queue entry.");
  });
  assert.equal(r.code, 1, r.out);
  const m = r.out.match(OTHER_WORDS);
  assert.ok(m, r.out);
  assert.equal(m[1], "9");
  assert.equal(m[2].split("\n").filter((l) => l.includes("mockup/index.html:36 ")).length, 2);
  assert.match(m[2], /mockup\/index\.html:35  "queue entry" → Hold \(ent\.hold\)\n/);
  assert.match(m[2], /mockup\/index\.html:32  "queue entry" → Hold \(ent\.hold\)\n/);
  assert.match(m[2], /mockup\/index\.html:33  "queue entry" → Hold \(ent\.hold\)\n/);
  assert.match(m[2], /help\/borrowing\.md:6  "queue entry" → Hold \(ent\.hold\)\n/);
  assert.match(m[2], /issues\/0004-suspend-instead-of-fines\.md:\d+  "queue entry" → Hold \(ent\.hold\)\n/);
  assert.match(m[2], /help\/holds\.md:6  "queue entry" → Hold \(ent\.hold\)\n/);
  assert.match(m[2], /mockup\/index\.html:79  "queue entry" → Hold \(ent\.hold\)\n/);
});

test("[check.other-word.cited] a listed word in code, a quote, a comment, an attribute, the log or the ontology is not a use", () => {
  const r = run((p) => {
    p(
      "help/holds.md",
      "You wait for the title, not for a particular copy.",
      'You wait for the title, not for a particular copy. Do not say "queue entry" or `queue entry`, nor queue\n\nentry.\n\n> A queue entry, as one member put it.\n\n<!-- queue entry -->\n\n```\nqueue entry\n```\n',
    );
    p("mockup/index.html", '<button class="act" data-ont="action.place-hold">', '<button class="act" title="queue entry" data-ont="action.place-hold">');
    p(
      "mockup/index.html",
      "<script>\n",
      '<script>\n// a queue entry is a hold\nconst api = "queue entry"; const r = /[/*]/;\nconst h = `<p title="a > queue entry">${t["queue entry"]}</p>`;\nconst a = `<p>ok</p>`; // queue entry\nconst b = `<p>ok</p>`;\nconst c = `<p>${f ? { label: "queue entry" }.label : "ok"}</p>`;\n// <p>queue entry</p>\n/* <p>queue entry</p> */\n',
    );
    p("help/borrowing.md", "Bring the item to the desk.", "Bring the item to the desk. In ``queue entry`` and in «a\nqueue entry\nquoted».");
    p("decisions.md", "## Open questions", "## Open questions\n\nIs a queue entry a hold?\n");
    p("ontology.md", "\n## Screens\n", "\nA hold is sometimes called a queue entry.\n\n## Screens\n");
  });
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /other words/, r.out);
});

test("[check.other-word.none-listed] without listed words, no text is searched", () => {
  const r = run((p) => {
    p("ontology.md", "| queue entry | `ent.hold` |\n", "");
    p("help/holds.md", "You wait for the title, not for a particular copy.", "You wait for the title, not for a particular copy. Your queue entry keeps its place.");
  });
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /other words/);
});

test("[check.other-word.unresolved] a word for an unknown or retired ID, a term, or a word listed twice fails", () => {
  const ok = run();
  assert.equal(ok.code, 0, ok.out);
  assert.doesNotMatch(ok.out, /other words that do not resolve/);
  const r = run((p) =>
    p(
      "ontology.md",
      "| queue entry | `ent.hold` |\n",
      "| queue entry | `ent.hold` |\n| Queue entry | `ent.loan` |\n| shelf | `ent.shelf` |\n| due | `field.due-date` |\n| renewals | `field.loan.renewals` |\n",
    ),
  );
  assert.equal(r.code, 1, r.out);
  assert.match(
    r.out,
    /ERROR · other words that do not resolve \(a defined concept, not a term, listed once\) \(4\):\n  "Queue entry": listed twice\n  "shelf" → ent\.shelf: not in the glossary\n  "due" → field\.due-date: retired, now field\.loan\.due-date\n  "renewals": the term of field\.loan\.renewals\n/,
  );
});

test("[check.other-word.used] the text of a mockup's script is read as JavaScript reads it", () => {
  const script = [
    "const r = /[/*]/;",
    "const a = `<p>queue entry</p>`;",
    "/* a comment */",
    'const s = "/*";',
    "const b = `<p>${/{/.test(x)}queue entry</p>`;",
    "// ${unfinished",
    "const c = `<ol>${q.map((n) => `<li>queue entry ${n}</li>`).join(\"\")}</ol>`;",
    'const d = "<p>" + "queue entry" + "</p>";',
    "const e = `<p>queue&#32entry, queue&nbsp entry</p>`;",
    "const f = 1 +// <p>queue entry</p>",
    "  2;",
    'const g = `<p>${t["queue entry"]}${k ? { label: "queue entry" }.label : "ok"}</p>`;',
    'const api = "queue entry";',
    "if (ok) /[/*]/.test(x); const h = `<p>queue entry</p>`; /* a comment */",
    "let n = 1; n++ / 2; const i = `<p>queue entry</p>`;",
    'const j = "a\\',
    'b";',
    "const k = `<p>queue&nbspentry;</p>`;",
    "obj.if() / 2; const l = `<p>queue entry</p>`;",
    "obj.while() / 2; const m = `<p>queue entry</p>`;",
  ];
  const r = run((p) => p("mockup/index.html", "<script>\n", `<script>\n${script.join("\n")}\n`));
  assert.equal(r.code, 1, r.out);
  const m = r.out.match(OTHER_WORDS);
  assert.ok(m, r.out);
  const lines = [...m[2].matchAll(/mockup\/index\.html:(\d+) /g)].map((x) => Number(x[1]) - 31);
  assert.deepEqual(lines, [2, 5, 7, 9, 9, 14, 15, 18, 19, 20]);
});

// Round 3 of the review of the result of task releases-and-task (D-129).
test("[check.tool-copy.error-fails-run] every ERROR of a flag or of the configuration it needs fails the run, with no ONT_OK", () => {
  const TEMPLATES = fileURLToPath(new URL("../../../templates/", import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), "ont-check-flags-"));
  try {
    cpSync(TEMPLATES, dir, { recursive: true });
    // A configuration without the records of a task, which the templates name since D-296, so that --task and
    // --rounds have none to read.
    const cfg = JSON.parse(readFileSync(join(dir, "ont.config.json"), "utf8"));
    for (const k of ["reviewRounds", "taskRecords", "verdicts", "records", "mergeGate"]) delete cfg[k];
    writeFileSync(join(dir, "ont.config.json"), JSON.stringify(cfg, null, 2));
    const check = (...args) => spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(dir, "ont.config.json"), ...args], { encoding: "utf8" });
    const plain = check();
    assert.equal(plain.status, 0, plain.stdout);
    writeFileSync(join(dir, "notes.md"), "no ticket\n");
    const cases = [
      [["--task", "t"], /ERROR · --rounds and --task need reviewRounds in the configuration/],
      [["--rounds"], /ERROR · --rounds and --task need reviewRounds in the configuration/],
      [["--releases"], /ERROR · --releases needs releases in the configuration/],
      [["--run"], /ERROR · --run needs "oracle": true in the configuration/],
      [["--mutate"], /ERROR · --mutate needs "oracle": true in the configuration/],
      [["--record", "table.md"], /ERROR · --record needs --review <base>/],
      [["--statement", "notes.md"], /ERROR · --statement needs --task <task>/],
      [["--gap", join(dir, "notes.md")], /ERROR · --gap: .* is not a ticket the config knows/],
    ];
    for (const [args, message] of cases) {
      const r = check(...args);
      assert.match(r.stdout, message, args.join(" "));
      assert.notEqual(r.status, 0, `${args.join(" ")}: ${r.stdout}`);
      assert.doesNotMatch(r.stdout, /ONT_OK/, args.join(" "));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // Every ERROR of the check is printed by fail or by report, the two functions that count it. The line of
  // the code of a gate (D-251, task enforcement-gates-catalog) is printed by report too, only for a fatal error
  // that report counts on its next line, so it is no ERROR of its own: the test holds that it stays inside
  // report, under its fatal branch, before the error is counted.
  const source = readFileSync(join(TOOLS, "ont-check.mjs"), "utf8");
  const printed = source.split("\n").filter((l) => /console\.log\(.*ERROR/.test(l));
  const gateLine = 'if (held.length) console.log(`ERROR · ${code} · ${what}: ${held.join(", ")}`);';
  assert.deepEqual(printed.map((l) => l.trim()), ["console.log(`ERROR · ${message}`);", 'console.log(`${fatal ? "ERROR" : "info"} · ${label} (${items.length}):\\n  ${shown.join("\\n  ")}`);', gateLine]);
  const body = source.slice(source.indexOf("const report = (label, items, fatal = true, limit = Infinity) => {"));
  const end = body.indexOf("\n};\n");
  assert.ok(end > 0 && body.slice(0, end).includes(gateLine), "the line of the code of a gate is printed inside report");
  const fatalBranch = body.slice(body.indexOf("if (fatal)\n    for (const [re, code, what, of] of GATE_CODES)"), end);
  assert.ok(fatalBranch.includes(gateLine) && fatalBranch.indexOf(gateLine) < fatalBranch.indexOf("if (fatal) errors.push(label);"), "the line of the code of a gate is printed under the fatal branch, before the error is counted");
});
