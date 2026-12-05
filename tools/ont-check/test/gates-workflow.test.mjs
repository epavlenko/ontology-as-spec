// The gates of the close of a slice (task enforcement-gates-workflow, D-295): `--gap <ticket>` prints SLICE_DONE
// only when the ticket's control test is named and passed in the run of its file, and each ticket its Depends on
// names is itself a slice done, through the chain. The cases cross the state of the control test with the state of
// what the ticket depends on, for tickets in the form of the approach's, of the example's and of the template.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const TOOLS = fileURLToPath(new URL("../", import.meta.url));
const EXAMPLE = fileURLToPath(new URL("../../../example/", import.meta.url));
const TEMPLATES = fileURLToPath(new URL("../../../templates/", import.meta.url));
const judgedRecord = (src) => src.endsWith(".md") && src.includes(join("verify", "runs")) && /^Origin: judged$/m.test(readFileSync(src, "utf8"));

// A file of tests outside every suite of the example, whose tests the control test of a ticket names.
const CONTROL = `import assert from "node:assert/strict";
import { test } from "node:test";
test("the control test passes", () => {});
test("the control test fails", () => assert.fail("a wrong ground"));
test("the control test is skipped", { skip: true }, () => {});
test("the control test is todo", { todo: true }, () => {});
test("a twin of the control test", () => {});
test("a twin of the control test, broken", () => assert.fail("a wrong ground"));
`;

// A ticket in the example's form. Its slice is built and tested by default: renewal, as the cases of the
// existing checks of tickets have it.
const ticket = ({ n, ids = "`action.renew`, `inv.no-renew-when-held`", checks = "`check.loan.renew-while-held`", control = "the control test passes", depends = "Nothing open." }) =>
  `# #${n} Slice ${n}\n\n## Slice\n\nIDs: ${ids}.\n\nChecks: ${checks}.\n\n${control === null ? "" : `Control test: \`control/control.test.mjs · ${control}\`\n\n`}Why now: a case of the gates of the close of a slice.\n\n## Out of scope\n\nNothing.\n\n## Depends on\n\n${depends}\n\n## Pre-authorized\n\nNothing.\n\n## Done when\n\n\`--gap\` prints SLICE_DONE.\n`;
const name = (n) => `issues/00${n}-slice-${n}.md`;

// Copies the example, writes the file of control tests and the tickets given, and runs --gap with one of them.
const gap = (tickets, which, edit = null, config = null) => {
  const dir = mkdtempSync(join(tmpdir(), "gates-workflow-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) && !judgedRecord(src) });
    mkdirSync(join(dir, "control"), { recursive: true });
    writeFileSync(join(dir, "control", "control.test.mjs"), CONTROL);
    for (const t of tickets) writeFileSync(join(dir, t.file ?? name(t.n)), t.text ?? ticket(t));
    edit?.(dir);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(dir, config ?? "ont.config.json"), "--gap", join(dir, which)], { encoding: "utf8", env });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const done = (r) => {
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /GAP · nothing open\nSLICE_DONE/);
  assert.doesNotMatch(r.out, /SLICE_CONTROL_TEST|SLICE_ORDER/);
};
const open = (r, code, line, count = 1) => {
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`GAP · ${code === "SLICE_CONTROL_TEST" ? "control test" : "depends on"} · ${code}\\n`));
  assert.ok(r.out.includes(line), `no line «${line}» in:\n${r.out}`);
  assert.match(r.out, new RegExp(`SLICE_OPEN: ${count}\\n`));
  assert.doesNotMatch(r.out, /\nSLICE_DONE/);
};

// The usual path (a): an agent ends a slice and runs --gap with its ticket. One row for each state of its control test.
const CONTROL_ROWS = [
  { state: "not named", control: null, line: "  names no control test" },
  { state: "named and passed", control: "the control test passes", line: null },
  { state: "failed", control: "the control test fails", line: "  control/control.test.mjs · the control test fails: failed" },
  { state: "not found in the run of its file", control: "a test nobody wrote", line: "  control/control.test.mjs · a test nobody wrote: not found in the run of its file" },
  { state: "skipped", control: "the control test is skipped", line: "  control/control.test.mjs · the control test is skipped: skipped" },
  { state: "marked todo", control: "the control test is todo", line: "  control/control.test.mjs · the control test is todo: marked todo" },
  { state: "a part of a name two tests hold, one passed and one failed", control: "a twin of the control test", line: "  control/control.test.mjs · a twin of the control test: 2 tests hold that part of a name" },
];
for (const row of CONTROL_ROWS)
  test(`[check.ticket.control-test] a built slice whose control test is ${row.state}: ${row.line ? "SLICE_OPEN under SLICE_CONTROL_TEST" : "SLICE_DONE"}`, () => {
    const r = gap([{ n: 10, control: row.control }], name(10));
    if (row.line) open(r, "SLICE_CONTROL_TEST", row.line);
    else done(r);
  });

test("[check.ticket.control-test] a control test whose file is not there does not pass", () => {
  const r = gap([{ n: 10, text: ticket({ n: 10 }).replace("control/control.test.mjs", "control/gone.test.mjs") }], name(10));
  open(r, "SLICE_CONTROL_TEST", "  control/gone.test.mjs · the control test passes: its file is not there");
});

// The usual path (b): an agent starts and ends a slice that depends on others. One row for each state of what it depends on;
// the slice itself is built with its control test passed, apart from the row of the start.
const ORDER_ROWS = [
  { state: "nothing open", tickets: [{ n: 10 }], line: null },
  { state: "a ticket that is a slice done", tickets: [{ n: 10, depends: "#11 Slice 11." }, { n: 11 }], line: null },
  { state: "a ticket by its file name, a slice done", tickets: [{ n: 10, depends: "`0011-slice-11.md`." }, { n: 11 }], line: null },
  { state: "two tickets, both slices done", tickets: [{ n: 10, depends: "#11 and #12." }, { n: 11 }, { n: 12 }], line: null },
  { state: "a ticket open by its concepts", tickets: [{ n: 10, depends: "#5 Only the borrower renews a loan." }], line: "  waits for #5 (issues/0005-only-the-borrower-renews.md)" },
  { state: "a ticket built whose control test did not pass", tickets: [{ n: 10, depends: "#11." }, { n: 11, control: "the control test fails" }], line: "  waits for the control test of #11 (issues/0011-slice-11.md)" },
  { state: "a ticket built with no control test", tickets: [{ n: 10, depends: "#11." }, { n: 11, control: null }], line: "  waits for the control test of #11 (issues/0011-slice-11.md)" },
  { state: "a ticket with its control test passed whose own dependency is open (a chain)", tickets: [{ n: 10, depends: "#11." }, { n: 11, depends: "#12." }, { n: 12, control: "the control test fails" }], line: "  waits for #11 (issues/0011-slice-11.md), which waits for what it depends on" },
  { state: "two tickets, one of them open", tickets: [{ n: 10, depends: "#11, #12." }, { n: 11 }, { n: 12, control: null }], line: "  waits for the control test of #12 (issues/0012-slice-12.md)" },
  { state: "a ticket that is not there", tickets: [{ n: 10, depends: "#99 A slice nobody cut." }], line: "  names no ticket #99" },
  { state: "a section that names no ticket", tickets: [{ n: 10, depends: "Task enforcement-something." }], line: "  names no ticket: Task enforcement-something." },
  // Every ticket named must resolve and be done: a known ticket beside it never hides a name that resolves to none,
  // by number, by file name or mixed, and a known file name inside a longer one is not that file (finding 1, round 1).
  { state: "two file names, one done and one that is no ticket", tickets: [{ n: 10, depends: "`0011-slice-11.md`, `0099-missing.md`." }, { n: 11 }], line: "  names no ticket 0099-missing.md" },
  { state: "two bare file names, one done and one that is no ticket", tickets: [{ n: 10, depends: "0011-slice-11.md, 0099-missing.md." }, { n: 11 }], line: "  names no ticket 0099-missing.md" },
  { state: "a number done and a file name that is no ticket", tickets: [{ n: 10, depends: "#11 and `0099-missing.md`." }, { n: 11 }], line: "  names no ticket 0099-missing.md" },
  { state: "a file name done and a number that is no ticket", tickets: [{ n: 10, depends: "`0011-slice-11.md` and #99." }, { n: 11 }], line: "  names no ticket #99" },
  { state: "a file name that holds the name of a ticket done inside it", tickets: [{ n: 10, depends: "`old-0011-slice-11.md`." }, { n: 11 }], line: "  names no ticket old-0011-slice-11.md" },
  { state: "a ticket done by its path in the directory of tickets", tickets: [{ n: 10, depends: "`issues/0011-slice-11.md`." }, { n: 11 }], line: null },
  { state: "a ticket on a ring of two tickets beyond it", tickets: [{ n: 10, depends: "#11." }, { n: 11, depends: "#12." }, { n: 12, depends: "#11." }], line: "  waits for #11 (issues/0011-slice-11.md), on a ring of Depends on" },
  { state: "a ring of two tickets", tickets: [{ n: 10, depends: "#11." }, { n: 11, depends: "#10." }], line: "  waits for #11 (issues/0011-slice-11.md), on a ring of Depends on" },
];
for (const row of ORDER_ROWS)
  test(`[check.ticket.order] a built slice with its control test passed that depends on ${row.state}: ${row.line ? "SLICE_OPEN under SLICE_ORDER" : "SLICE_DONE"}`, () => {
    const r = gap(row.tickets, name(10));
    if (row.line) open(r, "SLICE_ORDER", row.line);
    else done(r);
  });

// The domain of file names is the configuration's, not one extension (finding of round 2): with `tickets.match`
// admitting more than `.md`, each file name the section names, whatever its extension, resolves to the ticket whose
// file it is or is a ticket that is not there, and a known ticket beside it hides neither. A file the configuration
// does not admit is no ticket: in backticks its name is an explanation and is passed over (answer 1403 "a").
const MATCH = (dir) => {
  const f = join(dir, "ont.config.json");
  writeFileSync(f, readFileSync(f, "utf8").replace('"dir": "issues"', '"dir": "issues", "match": "\\\\.(md|txt)$"'));
};
const MATCH_ROWS = [
  { state: "a .txt ticket done beside a .md ticket done", tickets: [{ n: 10, depends: "`0011-slice-11.md`, `0012-slice-12.txt`." }, { n: 11 }, { n: 12, file: "issues/0012-slice-12.txt" }], line: null },
  { state: "a .txt ticket built with no control test beside a .md ticket done", tickets: [{ n: 10, depends: "`0011-slice-11.md`, `0012-slice-12.txt`." }, { n: 11 }, { n: 12, file: "issues/0012-slice-12.txt", control: null }], line: "  waits for the control test of #12 (issues/0012-slice-12.txt)" },
  { state: "a bare .txt name of a ticket open beside a number done", tickets: [{ n: 10, depends: "#11 and 0012-slice-12.txt." }, { n: 11 }, { n: 12, file: "issues/0012-slice-12.txt", control: "the control test fails" }], line: "  waits for the control test of #12 (issues/0012-slice-12.txt)" },
  { state: "an admitted extension that names no ticket beside a ticket done", tickets: [{ n: 10, depends: "#11 and `0099-missing.txt`." }, { n: 11 }], line: "  names no ticket 0099-missing.txt" },
  { state: "a file in backticks the configuration does not admit, an explanation, beside a ticket done", tickets: [{ n: 10, depends: "#11 and `0013-slice-13.rst`." }, { n: 11 }, { n: 13, file: "issues/0013-slice-13.rst" }], line: null },
  { state: "a ticket done and an abbreviation in its prose", tickets: [{ n: 10, depends: "#11, e.g. its parser, i.e. the reader." }, { n: 11 }], line: null },
];
for (const row of MATCH_ROWS)
  test(`[check.ticket.order] with tickets of more than one extension, a built slice that depends on ${row.state}: ${row.line ? "SLICE_OPEN under SLICE_ORDER" : "SLICE_DONE"}`, () => {
    const r = gap(row.tickets, name(10), MATCH);
    if (row.line) open(r, "SLICE_ORDER", row.line);
    else done(r);
  });

// The domain of a file name is the configuration's in its letters too (finding of round 3): a ticket's file name may
// hold any letter, and in backticks a space, so each name of that domain — bare or in backticks, with or without its
// directory — resolves to its ticket. An open ticket named so is waited for beside a ticket done, and a ticket done
// named so is no refusal. The rows cross each form of a name with the two states of the ticket it names.
const NAME_FORMS = [
  { form: "Cyrillic letters, bare", file: "issues/0012-\u044d\u0442\u0430\u043f.txt", ref: "0012-\u044d\u0442\u0430\u043f.txt" },
  { form: "Cyrillic letters, in backticks", file: "issues/0012-\u044d\u0442\u0430\u043f.txt", ref: "`0012-\u044d\u0442\u0430\u043f.txt`" },
  { form: "Latin letters with marks, bare", file: "issues/0012-étape-über.md", ref: "0012-étape-über.md" },
  { form: "letters of no alphabet, in backticks", file: "issues/0012-\u6bb5\u968e.md", ref: "`0012-\u6bb5\u968e.md`" },
  { form: "letters of no alphabet, bare", file: "issues/0012-\u6bb5\u968e.md", ref: "0012-\u6bb5\u968e.md" },
  { form: "a space, in backticks", file: "issues/0012-stage two.txt", ref: "`0012-stage two.txt`" },
  { form: "a space and its directory, in backticks", file: "issues/0012-stage two.md", ref: "`issues/0012-stage two.md`" },
  { form: "a space and Cyrillic letters, in backticks", file: "issues/0012-\u044d\u0442\u0430\u043f \u0434\u0432\u0430.md", ref: "`0012-\u044d\u0442\u0430\u043f \u0434\u0432\u0430.md`" },
];
for (const f of NAME_FORMS) {
  test(`[check.ticket.order] a ticket open named by a file name with ${f.form}, beside a ticket done: SLICE_OPEN under SLICE_ORDER`, () => {
    const r = gap([{ n: 10, depends: `#11 and ${f.ref}.` }, { n: 11 }, { n: 12, file: f.file, control: null }], name(10), MATCH);
    open(r, "SLICE_ORDER", `  waits for the control test of #12 (${f.file})`);
  });
  test(`[check.ticket.order] a ticket done named by a file name with ${f.form}, beside a ticket done: SLICE_DONE`, () => {
    done(gap([{ n: 10, depends: `#11 and ${f.ref}.` }, { n: 11 }, { n: 12, file: f.file }], name(10), MATCH));
  });
}
test("[check.ticket.order] a file name with Cyrillic letters that names no ticket, beside a ticket done: SLICE_OPEN under SLICE_ORDER", () => {
  open(gap([{ n: 10, depends: "#11 and `0099-\u043d\u0435\u0442 \u0442\u0430\u043a\u043e\u0433\u043e.txt`." }, { n: 11 }], name(10), MATCH), "SLICE_ORDER", "  names no ticket 0099-\u043d\u0435\u0442 \u0442\u0430\u043a\u043e\u0433\u043e.txt");
});

// The class of the names of tickets (finding of the narrow round after answers 1388 and 1389): a ticket's name is found
// in the section as the name of a ticket loaded, compared after Unicode normalization (NFC), never read by a grammar of
// names. So any name the loader admits — with combining marks, decomposed or composed on either side, of any script,
// with spaces or dots, with an extension or without — named beside other references, resolves to its ticket; an open
// one is waited for, and a done one is no refusal. A text that is the name of no ticket loaded is refused as before.
const ANY = (dir) => {
  const f = join(dir, "ont.config.json");
  writeFileSync(f, readFileSync(f, "utf8").replace('"dir": "issues"', '"dir": "issues", "match": "\\\\.(md|txt)$|^[^.]+$"'));
};
const CLASS_FORMS = [
  { form: "a decomposed accent (NFD), bare", file: "issues/0012-cafe\u0301.md", ref: "0012-cafe\u0301.md" },
  { form: "a composed accent in the file and a decomposed one in the text", file: "issues/0012-caf\u00e9.md", ref: "0012-cafe\u0301.md" },
  { form: "a decomposed accent in the file and a composed one in the text", file: "issues/0012-cafe\u0301.md", ref: "0012-caf\u00e9.md" },
  { form: "Devanagari vowel signs, bare", file: "issues/0012-\u0915\u0932\u093e.md", ref: "0012-\u0915\u0932\u093e.md" },
  { form: "Arabic with its vowel marks, bare", file: "issues/0012-\u0645\u064e\u0631\u0652\u062d\u064e\u0644\u064e\u0629.txt", ref: "0012-\u0645\u064e\u0631\u0652\u062d\u064e\u0644\u064e\u0629.txt" },
  { form: "Thai with its marks, bare", file: "issues/0012-\u0e02\u0e31\u0e49\u0e19.md", ref: "0012-\u0e02\u0e31\u0e49\u0e19.md" },
  { form: "decomposed Hangul, bare", file: "issues/0012-\u1100\u1161\u11a8.md", ref: "0012-\u1100\u1161\u11a8.md" },
  { form: "a space, bare", file: "issues/0012-stage two.md", ref: "0012-stage two.md" },
  { form: "dots, bare", file: "issues/0012.stage.two.txt", ref: "0012.stage.two.txt" },
  { form: "a decomposed accent, a space and its directory, in backticks", file: "issues/0012-cafe\u0301 deux.md", ref: "`issues/0012-cafe\u0301 deux.md`" },
  { form: "no extension, bare", file: "issues/0012-etape", ref: "0012-etape" },
  { form: "an emoji joined by ZWJ, bare", file: "issues/0012-\u{1F469}\u200D\u{1F4BB}.md", ref: "0012-\u{1F469}\u200D\u{1F4BB}.md" },
  { form: "Sundanese combining signs, bare", file: "issues/0012-\u1B9E\u1BA5\u1B94\u1BAA\u1B93.md", ref: "0012-\u1B9E\u1BA5\u1B94\u1BAA\u1B93.md" },
  { form: "dots, a decomposed accent and a space, bare", file: "issues/0012.e\u0301tape deux.txt", ref: "0012.e\u0301tape deux.txt" },
  { form: "dots, a decomposed accent and a space, in backticks", file: "issues/0012.e\u0301tape deux.txt", ref: "`0012.\u00e9tape deux.txt`" },
  { form: "Devanagari vowel signs and no extension, bare", file: "issues/0012-\u0915\u0932\u093e", ref: "0012-\u0915\u0932\u093e" },
];
for (const f of CLASS_FORMS) {
  test(`[check.ticket.order] the class of names: a ticket open named by ${f.form}, beside a ticket done: SLICE_OPEN under SLICE_ORDER`, () => {
    const r = gap([{ n: 10, depends: `#11 and ${f.ref}.` }, { n: 11 }, { n: 12, file: f.file, control: null }], name(10), ANY);
    open(r, "SLICE_ORDER", `  waits for the control test of #12 (${f.file})`);
  });
  test(`[check.ticket.order] the class of names: a ticket done named by ${f.form}, beside a ticket done: SLICE_DONE`, () => {
    done(gap([{ n: 10, depends: `0011-slice-11.md, ${f.ref}.` }, { n: 11 }, { n: 12, file: f.file }], name(10), ANY));
  });
}
test("[check.ticket.order] the class of names: a name with a decomposed accent that is no ticket, beside a ticket done: SLICE_OPEN under SLICE_ORDER", () => {
  open(gap([{ n: 10, depends: "#11 and 0099-cafe\u0301.md." }, { n: 11 }], name(10), ANY), "SLICE_ORDER", "  names no ticket 0099-caf");
});

// The class of quoted references (finding of narrow round 4, bounded by the finding of narrow round 5): the text in
// backticks is a reference to a ticket only when the configuration's pattern of ticket names, `tickets.match`, admits
// it (a path inside the directory of tickets is matched from there), or when it is a file in that directory. Such a
// text is compared whole, after Unicode normalization (NFC), with the names of the tickets loaded: one that is not,
// whole, the name of a ticket names no ticket, even when the name of another ticket, a done one, stands inside it after
// or before a space, a plus, a parenthesis, a dot, a hyphen or an underscore, with an extension or without; the exact
// name resolves to its ticket. Any other text in backticks — a command, a flag, a path to code — is an explanation and
// is passed over, so a filled-in template is done once what it names is.
const WIDE = (dir) => {
  const f = join(dir, "ont.config.json");
  writeFileSync(f, readFileSync(f, "utf8").replace('"dir": "issues"', '"dir": "issues", "match": "."'));
};
const QUOTED_SIGNS = [" ", "+", "(", ".", "-", "_"];
for (const sign of QUOTED_SIGNS) {
  const before = `old${sign}0011-slice-11.md`;
  test(`[check.ticket.order] the class of quoted references: \`${before}\`, which holds the name of a ticket done after «${sign}»: SLICE_OPEN under SLICE_ORDER`, () => {
    open(gap([{ n: 10, depends: `\`${before}\`.` }, { n: 11 }], name(10)), "SLICE_ORDER", `  names no ticket ${before}`);
  });
  for (const span of [before, `0011-slice-11.md${sign}old`, `old${sign}0012-etape`]) {
    test(`[check.ticket.order] the class of quoted references: \`${span}\`, admitted by a pattern of every name, beside a ticket done: SLICE_OPEN under SLICE_ORDER`, () => {
      open(gap([{ n: 10, depends: `#11 and \`${span}\`.` }, { n: 11 }, { n: 12, file: "issues/0012-etape" }], name(10), WIDE), "SLICE_ORDER", `  names no ticket ${span}`);
    });
  }
}
test("[check.ticket.order] the class of quoted references: a name with no extension that the pattern admits, beside a ticket done: SLICE_OPEN under SLICE_ORDER", () => {
  open(gap([{ n: 10, depends: "#11 and `old 0012-etape`." }, { n: 11 }, { n: 12, file: "issues/0012-etape" }], name(10), ANY), "SLICE_ORDER", "  names no ticket old 0012-etape");
});
const TEMPLATE_DEPENDS = readFileSync(join(TEMPLATES, "issue.md"), "utf8").match(/## Depends on\n\n([^\n]+)/)[1].replace("#<n>", "#11");
const EXPLANATIONS = [
  { form: "the code of the template's Depends on, filled in,", depends: TEMPLATE_DEPENDS },
  { form: "a flag", depends: "#11 — verified with `--gap`." },
  { form: "a command", depends: "#11 — run `node` to check it." },
  { form: "a command with a space", depends: "#11 — `npm test` runs its tests." },
  { form: "a path to code", depends: "#11 — its parser is `tools/ont-check/ont-check.mjs`." },
  { form: "a file name of code", depends: "`0011-slice-11.md`, read by `ont-check.mjs`." },
];
for (const e of EXPLANATIONS)
  test(`[check.ticket.order] the class of quoted references: ${e.form} in backticks, which the pattern of ticket names does not admit, beside a ticket done: SLICE_DONE`, () => {
    done(gap([{ n: 10, depends: e.depends }, { n: 11 }], name(10)));
  });
test("[check.ticket.order] the class of quoted references: the exact name of a ticket done, in backticks, alone and with its directory: SLICE_DONE", () => {
  done(gap([{ n: 10, depends: "`0011-slice-11.md`." }, { n: 11 }], name(10)));
  done(gap([{ n: 10, depends: "`issues/0011-slice-11.md`." }, { n: 11 }], name(10)));
});
test("[check.ticket.order] the class of quoted references: the exact name of a ticket done with no extension, in backticks: SLICE_DONE", () => {
  done(gap([{ n: 10, depends: "#11 and `0012-etape`." }, { n: 11 }, { n: 12, file: "issues/0012-etape" }], name(10), ANY));
});
test("[check.ticket.order] the class of quoted references: the exact name of a ticket done, decomposed in the text, in backticks: SLICE_DONE", () => {
  done(gap([{ n: 10, depends: "`0012-cafe\u0301 deux.md`, `0011-slice-11.md`." }, { n: 11 }, { n: 12, file: "issues/0012-caf\u00e9 deux.md" }], name(10), ANY));
});

// The class of quoted references with the directory of tickets at the root of the configuration (finding of narrow
// round 6): the directory's path from there is empty, so every path in backticks is inside it and is matched whole by
// `tickets.match`, as the loader matches. A quoted path to a ticket loaded in a subdirectory is a reference, open or
// done; a path the pattern admits that is no ticket loaded names no ticket; a path to code the pattern does not admit is
// an explanation. The same cases with the directory `issues` keep their outcomes.
const ROOT_DIRS = [
  { form: "the root of the configuration, \".\"", dir: "." },
  { form: "the root of the configuration, \"./\"", dir: "./" },
  { form: "issues", dir: "issues" },
];
const ROOT_CASES = [
  { state: "a quoted path to a ticket loaded, built with no control test", depends: "#11 and `issues/0012-slice-12.md`.", tickets: [{ n: 11 }, { n: 12, control: null }], line: "  waits for the control test of #12 (issues/0012-slice-12.md)" },
  { state: "a quoted path to a ticket loaded whose control test failed", depends: "`issues/0012-slice-12.md` and #11.", tickets: [{ n: 11 }, { n: 12, control: "the control test fails" }], line: "  waits for the control test of #12 (issues/0012-slice-12.md)" },
  { state: "a quoted path to a ticket loaded, a slice done", depends: "#11 and `issues/0012-slice-12.md`.", tickets: [{ n: 11 }, { n: 12 }], line: null },
  { state: "a quoted path the pattern admits that is no ticket loaded", depends: "#11 and `issues/0099-missing.md`.", tickets: [{ n: 11 }], line: "  names no ticket issues/0099-missing.md" },
  { state: "a quoted path to code the pattern does not admit", depends: "#11 — its parser is `tools/ont-check/ont-check.mjs`.", tickets: [{ n: 11 }], line: null },
];
for (const d of ROOT_DIRS) {
  const pattern = d.dir === "issues" ? "\\\\.md$" : "^issues/.*\\\\.md$";
  const edit = (dir) => {
    const f = join(dir, "ont.config.json");
    writeFileSync(f, readFileSync(f, "utf8").replace('"dir": "issues"', `"dir": "${d.dir}", "match": "${pattern}"`));
  };
  for (const c of ROOT_CASES)
    test(`[check.ticket.order] the class of quoted references, the directory of tickets ${d.form}: ${c.state}: ${c.line ? "SLICE_OPEN under SLICE_ORDER" : "SLICE_DONE"}`, () => {
      const r = gap([{ n: 10, depends: c.depends }, ...c.tickets], name(10), edit);
      if (c.line) open(r, "SLICE_ORDER", c.line);
      else done(r);
    });
}

// The class of existing files in backticks (finding of narrow round 7, answers 1403 "a" and 1409 "a"): the text in
// backticks is a reference to a ticket only when `tickets.match` admits it; that a file of that name exists, of the
// project's code or in the directory of tickets, makes no reference of it. So a quoted existing file the pattern does
// not admit is an explanation, passed over, and a slice whose dependencies are done is closed; a quoted name the pattern
// admits that is no ticket loaded is refused; a quoted ticket loaded and open is waited for. With the directory of
// tickets at the root of the configuration and with `issues`.
const EXISTING_CASES = [
  { state: "a quoted existing file of the example's code", depends: "#11 — its implementation is `app/library.mjs`.", tickets: [{ n: 11 }], line: null },
  { state: "a quoted existing file inside the directory of tickets, by its path, that the pattern does not admit", depends: "#11 — parsed by `issues/parser.js`.", tickets: [{ n: 11 }], line: null },
  { state: "a quoted existing file inside the directory of tickets, by its name, that the pattern does not admit", depends: "#11 — parsed by `parser.js`.", tickets: [{ n: 11 }], line: null },
  { state: "a quoted name the pattern admits that is no ticket loaded", depends: "#11 and `issues/0099-missing.md`.", tickets: [{ n: 11 }], line: "  names no ticket issues/0099-missing.md" },
  { state: "a quoted ticket loaded and open", depends: "#11 and `issues/0012-slice-12.md`.", tickets: [{ n: 11 }, { n: 12, control: null }], line: "  waits for the control test of #12 (issues/0012-slice-12.md)" },
];
for (const d of ROOT_DIRS) {
  const pattern = d.dir === "issues" ? "\\\\.md$" : "^issues/.*\\\\.md$";
  const edit = (dir) => {
    const f = join(dir, "ont.config.json");
    writeFileSync(f, readFileSync(f, "utf8").replace('"dir": "issues"', `"dir": "${d.dir}", "match": "${pattern}"`));
    writeFileSync(join(dir, "issues", "parser.js"), "export const parse = (text) => text;\n");
  };
  for (const c of EXISTING_CASES)
    test(`[check.ticket.order] the class of existing files in backticks, the directory of tickets ${d.form}: ${c.state}: ${c.line ? "SLICE_OPEN under SLICE_ORDER" : "SLICE_DONE"}`, () => {
      const r = gap([{ n: 10, depends: c.depends }, ...c.tickets], name(10), edit);
      if (c.line) open(r, "SLICE_ORDER", c.line);
      else done(r);
    });
}

test("[check.ticket.order] at the start of a slice whose ground is open, --gap shows the wait beside the concepts to build", () => {
  const r = gap([{ n: 10, ids: "`inv.borrower-renews`", checks: "`check.loan.renew-only-borrower`", depends: "#11." }, { n: 11, control: "the control test fails" }], name(10));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /inv\.borrower-renews {2}target/);
  assert.match(r.out, /GAP · depends on · SLICE_ORDER\n {2}waits for the control test of #11 \(issues\/0011-slice-11\.md\)\n/);
  assert.match(r.out, /SLICE_OPEN: 3\n/);
});

test("[check.ticket.control-test] [check.ticket.order] both gates at once count apart", () => {
  const r = gap([{ n: 10, control: "the control test fails", depends: "#11." }, { n: 11, control: null }], name(10));
  open(r, "SLICE_CONTROL_TEST", "  control/control.test.mjs · the control test fails: failed", 2);
  open(r, "SLICE_ORDER", "  waits for the control test of #11 (issues/0011-slice-11.md)", 2);
});

// The kinds of tickets: the approach's form ("Nothing." or a task in prose), the example's own tickets, the template.
test("[check.ticket.order] a ticket in the approach's form whose Depends on says Nothing: is done with its control test passed", () => {
  const text = ticket({ n: 10, depends: "Nothing: D-11 is accepted." }).replace("# #10 Slice 10", "# #10 A finding filed of a task of the approach");
  done(gap([{ n: 10, text }], name(10)));
});

test("[check.ticket.control-test] the example's tickets name their control test, and a slice they do not build still waits for its concepts only", () => {
  for (const f of ["0003-serve-the-hold-queue.md", "0004-suspend-instead-of-fines.md", "0005-only-the-borrower-renews.md"])
    assert.match(readFileSync(join(EXAMPLE, "issues", f), "utf8"), /^Control test: `app\/[a-z.]+\.test\.mjs · [^`]+`$/m, f);
  // The example itself, not a copy: its control test imports the tool by its place in this repository. --gap writes nothing.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(EXAMPLE, "ont.config.json"), "--gap", join(EXAMPLE, "issues", "0004-suspend-instead-of-fines.md")], { encoding: "utf8", env });
  const r = { code: run.status, out: run.stdout + run.stderr };
  assert.equal(r.code, 1, r.out);
  assert.doesNotMatch(r.out, /SLICE_CONTROL_TEST|SLICE_ORDER/);
  assert.match(r.out, /SLICE_OPEN: 3\n/);
  // The ticket of the hold queue: its slice is not built yet in the example, so --gap shows it open by its concepts
  // alone, with its control test passed and nothing it depends on open (owner's answer 1388).
  const queue = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(EXAMPLE, "ont.config.json"), "--gap", join(EXAMPLE, "issues", "0003-serve-the-hold-queue.md")], { encoding: "utf8", env });
  assert.equal(queue.status, 1, queue.stdout + queue.stderr);
  assert.match(queue.stdout, /\nSLICE_OPEN: \d+\n/);
  assert.doesNotMatch(queue.stdout + queue.stderr, /SLICE_CONTROL_TEST|SLICE_ORDER/);
  const broken = gap([], "issues/0004-suspend-instead-of-fines.md", (dir) => {
    const f = join(dir, "issues", "0004-suspend-instead-of-fines.md");
    writeFileSync(f, readFileSync(f, "utf8").replace(/^(Control test: `[^·]+· )[^`]+`/m, "$1a test nobody wrote`"));
  });
  open(broken, "SLICE_CONTROL_TEST", "a test nobody wrote: not found in the run of its file", 4);
});

test("[check.ticket.control-test] [check.ticket.order] the template's ticket names a control test and its Depends on, both read by --gap", () => {
  const text = readFileSync(join(TEMPLATES, "issue.md"), "utf8");
  assert.match(text, /^Control test: `[^`]+ · [^`]+`$/m);
  assert.match(text, /## Depends on\n\n[^\n]*`--gap`/);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync("node", [join(TOOLS, "ont-check.mjs"), "--config", join(TEMPLATES, "ont.config.json"), "--gap", join(TEMPLATES, "issue.md")], { encoding: "utf8", env });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /GAP · control test · SLICE_CONTROL_TEST\n/);
  assert.match(r.stdout, /GAP · depends on · SLICE_ORDER\n {2}names no ticket/);
});
