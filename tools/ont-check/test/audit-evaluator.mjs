// The one evaluator of the runs of the gates of the audit table (D-217, D-273): every executor of the pass, the list of
// the root's --review and the guard, the full check of the root, the example and the templates, the report gates of
// the example and of the templates with the runs of their suites, the mutations of the example and the narrowed report
// of the approach's own suite, in each role of a command, the fixture's command and a gate under also, on the run
// without the edit, with it and on the usual path, judges its runs by calling these functions and nothing else. A
// module with no test of its own: the test of the form of the table, in npm test, and the audit pass both import it.
// ont: derived.review-checks, rule.verdicts-hold-merge, inv.report-proves, inv.no-new-survivor
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { reportTests } from "../lib.mjs";
import { TASK_CHECKS } from "../review.mjs";

const TOP = fileURLToPath(new URL("../../../", import.meta.url));

// The gates by their letters, as the table names them.
export const COMMANDS = { a: "the root's --review and the guard", b: "the required full ont-check", c: "ont-check --report", d: "ont-check --mutate" };
export const REPORT_CODES = ["TEST_UNPROVEN", "SUITE_EMPTY", "SUITE_MISSING", "REPORT_MISSING", "RUN_FAILED"];
export const MUTATION_LABELS = ["MUTANT_SURVIVED", "(empty tests)"];
// The automatic checks of the approach's catalogue, which a diagnostic of the full check names on its line CHECK.
let rootAuto = null;
export const rootAutoChecks = () =>
  (rootAuto ??= new Set(
    readFileSync(`${TOP}checks.md`, "utf8")
      .split("\n")
      .map((l) => l.match(/^\|\s*`(check\.[a-z0-9.-]+)`\s*\|.*\|\s*auto\s*\|/))
      .filter(Boolean)
      .map((m) => m[1]),
  ));

const lastError = (out) => `  ${(String(out ?? "").trim().split("\n").find((l) => /Error/.test(l)) ?? String(out ?? "").trim().split("\n").at(-1) ?? "").slice(0, 200)}`;

// The blocks of the errors of an output: the line ERROR, its items, and the CHECK lines after them.
export function blocksOf(out) {
  const lines = String(out ?? "").split("\n");
  return lines.flatMap((l, at) => {
    if (!l.startsWith("ERROR · ")) return [];
    let end = at + 1;
    while (end < lines.length && lines[end].startsWith("  ")) end++;
    let to = end;
    while (to < lines.length && lines[to].startsWith("CHECK ")) to++;
    return [{ head: l, items: lines.slice(at + 1, end), checks: lines.slice(end, to).map((x) => x.slice(6).trim()) }];
  });
}

// What a gate owns of the diagnostics of its runs: the full check every error; a report gate its codes; the mutations
// the survivors and the empty tests.
export const OWN = { b: () => true, c: (b) => REPORT_CODES.some((x) => b.head.includes(` ${x} `)), d: (b) => MUTATION_LABELS.some((x) => b.head.includes(x)) };

// The verdict of the runs of one gate, b, c or d (D-217, D-273), by their exit codes and their diagnostics together: a
// run that ends with 0 refuses nothing of its own; one that ends with another code refuses by its own diagnostics, and,
// selected first, when it has none of its own: with no diagnostic at all, or with a diagnostic of another gate that
// that gate does not give on the same content (`elsewhere`, the heads of the errors the gate that owns them gave), it
// is RUN_FAILED; with every diagnostic another gate's that that gate gives, the refusal is that gate's alone.
export function gateVerdict(gate, runs, { elsewhere = new Set() } = {}) {
  return runs.flatMap((r) => {
    const blocks = blocksOf(r.out);
    const own = blocks.filter(OWN[gate]);
    if (r.code === 0 || own.length) return own;
    if (!blocks.length) return [{ head: `ERROR · RUN_FAILED · the run of ${COMMANDS[gate]} ended with ${r.code} with no diagnostic it gives`, items: [lastError(r.out)], checks: [] }];
    const loose = blocks.filter((b) => !elsewhere.has(b.head));
    if (!loose.length) return [];
    return [{ head: `ERROR · RUN_FAILED · the run of ${COMMANDS[gate]} ended with ${r.code} with only diagnostics of another gate, which no run of that gate gave on the same content`, items: loose.map((b) => `  ${b.head.slice(8, 160)}`), checks: [] }];
  });
}

// The runs of the files of the suites that write the report a report gate reads (D-217, D-273), as CI's step test:ci
// runs them: each { file, text } its TAP report, or null when its run wrote none; a file with no report, no test or a
// failing test failed its run, the gate's RUN_FAILED, whatever the gate proves of its tags.
export function suiteRunsVerdict(root, files) {
  const failed = files.flatMap(({ file, text }) => {
    if (text === null || text === undefined) return [`${file}: no TAP report of its run`];
    const g = reportTests(text, file);
    if (!g.report) return [`${file}: no TAP report of its run`];
    if (!g.tests.length) return [`${file}: no test ran in its run`];
    return g.tests.some((x) => x.state === "fail") ? [`${file}: a test failed in its run`] : [];
  });
  return failed.length ? [{ head: `ERROR · RUN_FAILED · runs of the files of the suites of ${root} that failed (${failed.length}):`, items: failed.map((x) => `  ${x}`), checks: [] }] : [];
}

export const codesOf = (gate, blocks) => (gate === "b" ? [] : [...new Set(blocks.map((b) => [...REPORT_CODES, ...MUTATION_LABELS].find((x) => b.head.includes(gate === "d" ? x : ` ${x} `))).filter(Boolean))]);

// The verdict of the narrowed report of the approach's own suite (D-217), the one verdict of its run with the edit,
// without it and on the usual path: its healthy run ends with 0, or with 1 and every diagnostic one the narrowing gives
// on a check that no selected file tests, TEST_UNPROVEN or an automatic check without a test; a refusal is any other
// code, 2 among them, a code that is not 0 with no diagnostic, any other diagnostic, and a run of a selected file that
// did not load, had no test or ended with a code that is not 0, a tagged test failing in it or not.
export function narrowedVerdict(r, runs, tested = []) {
  const selected = new Set([...runs.flatMap((x) => x.tags), ...tested]);
  const outside = (l) => {
    const id = l.trim().match(/^(check\.[a-z0-9.-]+)(?::|$)/)?.[1];
    return Boolean(id) && !selected.has(id);
  };
  const narrowing = (b) => b.head.includes(" TEST_UNPROVEN ") || b.head.startsWith("ERROR · automatic checks of implemented concepts without a test ");
  const out = [];
  const failed = runs.filter((x) => x.failed || x.code !== 0).map((x) => x.failed ?? `${x.t}: the run ended with ${x.code}`);
  if (failed.length) out.push({ head: "ERROR · RUN_FAILED · runs of the selected files of the approach's own suite that did not load, had no test or failed", items: failed.map((x) => `  ${x}`), checks: [] });
  if (r.code === 0) return out;
  const blocks = blocksOf(r.out);
  const refused = blocks.map((b) => (narrowing(b) ? { ...b, items: b.items.filter((l) => !outside(l)) } : b)).filter((b) => b.items.length || !narrowing(b));
  out.push(...refused);
  if (r.code !== 1 || !blocks.length) out.push({ head: `ERROR · RUN_FAILED · the narrowed run of the report gate ended with ${r.code}${blocks.length ? "" : " with no diagnostic it gives"}`, items: [lastError(r.out)], checks: [] });
  return out;
}

// The verdict of the run of the list of the root's --review, the gate a on a copy: a run that gives no list refuses as
// the guard would, RUN_FAILED; a list that holds a check refuses with VERDICT_MISSING until its verdict; an empty list
// passes.
export function listVerdict(r) {
  const line = String(r.out ?? "").split("\n").find((l) => l.startsWith("REVIEW_JSON "));
  let list = null;
  try {
    list = line ? JSON.parse(line.slice(12)).checks : null;
  } catch {
    list = null;
  }
  if (!Array.isArray(list)) return { list: null, codes: ["RUN_FAILED"], ids: [], blocks: [{ head: `ERROR · RUN_FAILED · the run of the list of --review ended with ${r.code} with no list`, items: [lastError(r.out)], checks: [] }] };
  // The checks every change of a task lists, whatever it touches (D-292), hold no edit of their own: the list refuses
  // an edit for the checks it holds beyond them, while the guard still asks every check of it.
  const own = list.filter((c) => !TASK_CHECKS.includes(c.id));
  return { list, codes: own.length ? ["VERDICT_MISSING"] : [], ids: own.map((c) => c.id), blocks: [] };
}

// The verdict of a run of the guard: each code it prints on a line CODE refuses, with the lines that name it; a run that
// ends with a code that is not 0 with no code is RUN_FAILED; a clean run passes.
export function guardVerdict(r) {
  const out = String(r.out ?? "");
  const codes = [...new Set([...out.matchAll(/^CODE (\S+)$/gm)].map((m) => m[1]))];
  const blocks = codes.map((c) => ({ head: `ERROR · ${c} · the guard`, items: out.split("\n").filter((l) => l.includes(`${c}: `)).map((l) => `  ${l}`), checks: [] }));
  if (r.code !== 0 && !codes.length) blocks.push({ head: `ERROR · RUN_FAILED · the run of the guard ended with ${r.code} with no code`, items: [lastError(out)], checks: [] });
  // The checks a refusal names, `VERDICT_MISSING: <check>:`, as the list names them: on a line of its own, or, as the
  // guard prints them, on an item of its error, indented by two spaces under the line ERROR; never inside another text.
  const ids = [...new Set([...out.matchAll(/^(?: {2})?(?:VERDICT_MISSING|VERDICT_FAILED): (check\.[a-z0-9.-]+):/gm)].map((m) => m[1]))];
  return { codes: blocks.map((b) => b.head.split(" · ")[1]), ids, blocks };
}

// Whether the refusal of one gate holds a fixture's declared diagnostic for it (D-216, D-273): of a, the ID of the check
// on the list; of b, the ID of an automatic check of the approach on a line CHECK after the error and the ID or the
// item under it; of c and d, the code in the label of the error and what it names under it. A refusal with another
// diagnostic does not hold it; the answer is the problem, or null.
export function declaredProblem(g, diag, refusal) {
  if (!refusal) return `the fixture declares ${COMMANDS[g]}, which does not refuse its edit`;
  if (g === "a") return refusal.ids?.includes(diag) ? null : `the list of --review does not hold ${diag}: ${(refusal.ids ?? []).join(", ") || refusal.codes.join(", ")}`;
  const [label, item] = Array.isArray(diag) && diag.length === 2 ? diag : [];
  if (g === "b" && !rootAutoChecks().has(label)) return `the diagnostic of ${COMMANDS.b} names ${label}, not an automatic check of the approach's catalogue`;
  if (label && item && refusal.blocks.some((b) => (g === "b" ? b.checks.includes(label) : b.head.includes(label)) && b.items.some((l) => l.includes(item)))) return null;
  return `${COMMANDS[g]} does not refuse the edit with ${JSON.stringify(diag)}; it refuses it with ${shownOf(refusal)}`;
}
const shownOf = (r) => [...(r.codes ?? []), ...r.blocks.map((b) => `${b.head.slice(0, 100)} ${b.items.slice(0, 3).join(" ").trim()}${b.checks.length ? ` CHECK ${b.checks.join(" ")}` : ""}`), ...(r.ids ?? []).slice(0, 3)].join("; ");

// The gates a fixture declares, its command and those under also, against the gates that refuse its edit (D-216): the
// same set, each declared gate refusing with its diagnostic; a gate that refuses the copy without the edit is a broken
// baseline; a fixture whose trigger names a path no trace takes is refused when a trace fails on its edit.
export function gateProblems(fx, gates, quote = "", baseline = {}) {
  const declared = new Map([[fx.command, fx.diagnostic], ...Object.entries(fx.also ?? {})]);
  const p = [];
  for (const g of Object.keys(baseline)) p.push(`a broken baseline: ${COMMANDS[g]} refuses the copy without the edit (${[...baseline[g].codes, ...baseline[g].blocks.map((b) => `${b.head.slice(0, 100)} ${b.items.slice(0, 2).join(" ").trim()}`)].join("; ")})`);
  for (const g of Object.keys(gates)) if (!declared.has(g)) p.push(`${COMMANDS[g]} refuses the edit, and the fixture does not declare it (${shownOf(gates[g])})`);
  for (const [g, diag] of declared) {
    const problem = declaredProblem(g, diag, gates[g]);
    if (problem) p.push(problem);
  }
  if (/no trace takes|untraced path/.test(quote) && gates.b?.blocks.some((b) => b.checks.includes("check.trace.fails"))) p.push("a trace reaches the edit of a fixture whose trigger names a path no trace takes");
  return p;
}

// The outcome of a cell of the class (D-273), from the refusals of one gate on one run: on the edit and on the usual path
// a refusal or a pass, without the edit a broken baseline or none.
export const outcomeOf = (run, refusal) => (run === "baseline" ? (refuses(refusal) ? "broken baseline" : "no broken baseline") : refuses(refusal) ? "refused" : "passes");

// The executors of the table, each judged by this one entry (D-273): the list of the root's --review and the guard, of
// the gate a; the full check of the root, the example and the templates, of b; the report gates of the example and of
// the templates with the runs of their suites, and the narrowed report of the approach's own suite, of c; the mutations
// of the example, of d. The input is the run, { code, out }, and what the executor reads beside it: the runs of the
// suites of a report gate (`suites`), the heads of the errors the full check gave on the same content (`elsewhere`), the
// runs of the selected files of the narrowed report and the checks they test (`selected`, `tested`). The answer is the
// refusal of the run, { codes, ids, blocks }, empty when it passes.
export const EXECUTORS = ["list", "guard", "b:root", "b:example", "b:templates", "c:example", "c:templates", "narrowed", "d"];
export const gateOfExecutor = (x) => (x === "list" || x === "guard" ? "a" : x === "narrowed" ? "c" : x[0]);
export function executorVerdict(executor, { run, suites = [], elsewhere = new Set(), selected = [], tested = [] } = {}) {
  if (executor === "list") return listVerdict(run);
  if (executor === "guard") return guardVerdict(run);
  if (executor.startsWith("b:")) return { codes: [], ids: [], blocks: gateVerdict("b", [run], { elsewhere }) };
  if (executor === "c:example" || executor === "c:templates") {
    const blocks = [...gateVerdict("c", [run], { elsewhere }), ...suiteRunsVerdict(executor.slice(2), suites)];
    return { codes: codesOf("c", blocks), ids: [], blocks };
  }
  if (executor === "narrowed") {
    const blocks = narrowedVerdict(run, selected, tested);
    return { codes: codesOf("c", blocks), ids: [], blocks };
  }
  if (executor === "d") {
    const blocks = gateVerdict("d", [run], { elsewhere });
    return { codes: codesOf("d", blocks), ids: [], blocks };
  }
  throw new Error(`no executor ${executor} of the audit table`);
}
export const refuses = (v) => Boolean(v && (v.codes?.length || v.blocks?.length));

// The evaluator as one object, so that the audit pass calls it through one binding, records each call, and a probe can
// replace it.
export const evaluator = { executorVerdict, blocksOf, gateVerdict, suiteRunsVerdict, narrowedVerdict, listVerdict, guardVerdict, declaredProblem, gateProblems, codesOf };
