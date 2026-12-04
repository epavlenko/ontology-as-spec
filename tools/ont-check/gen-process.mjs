// Writes the page of the whole process for people (ent.process-page): from the ontology and the configuration,
// each stage with the obligations on it and their gate or mark as their records give them, every transition of
// the next action of a task, of a step and of a round, each a branch with its outcome, its condition, where it
// leads and what holds its bypass, the records of the process with the actions that write them, the codes of the
// gates of the tasks, the rules of the server the rule file holds, and the inputs of other tasks the base may not
// hold yet, such as the rows of prose, where they are present. Nothing on it is written by hand: a change of
// the ontology, of the configuration or of the lists of transitions the code takes changes the page. It is not kept
// in the repository. It is written on demand with --out, or by --refresh, which the protocol's hooks run after each
// usual path that moves main, at the place a clone names in its own Git configuration (ont.processOut), from the
// files of HEAD when the working tree holds the same, as the tree is; --stale says why the page at that place does
// not show main, its body compared with what the generator writes from main. Its footer is the tree's.
// Usage: node tools/ont-check/gen-process.mjs [--config ont.config.json] --out process.html
//        node tools/ont-check/gen-process.mjs --refresh   # on main, at ont.processOut, from the root ont.config.json of HEAD
//        node tools/ont-check/gen-process.mjs --stale     # why the page at ont.processOut is stale, or nothing
// ont: ent.process-page, field.process-page.place, field.process-page.built-from, edge.process-page.obligations, derived.process-stale
// ont: concept.transition, inv.transitions-listed, rule.tree-refreshed-after-merge
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT_CONFIG, WORDS, asked, dateOf, footer, fromCommit, git, isMarkDate, markOf, pageHash, placeAt, placeOf, readMark, readRegular, refreshPage, workingTree, writeHtml } from "./gen-tree.mjs";
import { MARK_KINDS, OBLIGATION_CLASSES, STAGES, gitEnv, loadConfig, parseGlossary, parseObligationRecords } from "./lib.mjs";
import { ROUND_TRANSITIONS } from "./review-rounds.mjs";
import { STEP_TRANSITIONS, TASK_TRANSITIONS } from "./tasks.mjs";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const cls = (id) => id.split(".")[0];

// The three lists of transitions the page shows, each with the concept whose branches it holds, as the code takes
// them (inv.transitions-listed).
export const TRANSITION_LISTS = [
  { of: "derived.task-next", title: "The next action of a task", list: TASK_TRANSITIONS },
  { of: "derived.step", title: "A step of a task before the machine of rounds", list: STEP_TRANSITIONS },
  { of: "derived.next-round", title: "The next round of a step", list: ROUND_TRANSITIONS },
];
// The inputs of other tasks that the base may not hold yet (ent.process-page): each a file at its path from the
// directory of the configuration, with the task that brings it. Absent, the page is built without it; present, the
// page shows it, its rows as they are.
export const OPTIONAL_INPUTS = [{ task: "enforcement-prose", path: "tools/ont-check/test/prose-rows.json", title: "Rows of prose and their gates" }];
// An optional input on the page: a list of rows as a table of their fields, an object as its entries, anything else
// as its text.
const cell = (v) => esc(typeof v === "string" ? v : JSON.stringify(v));
const inputHtml = ({ task, path, title }, value) => {
  const rows = Array.isArray(value) ? value : value && typeof value === "object" ? Object.entries(value).map(([key, v]) => ({ key, value: v })) : [{ value }];
  const keys = [...new Set(rows.flatMap((r) => (r && typeof r === "object" && !Array.isArray(r) ? Object.keys(r) : ["value"])))];
  const row = (r) => (r && typeof r === "object" && !Array.isArray(r) ? r : { value: r });
  return `<section data-input="${esc(path)}"><h3>${esc(title)} <small><code>${esc(path)}</code> · ${esc(task)} · ${rows.length}</small></h3><table class="tr"><tr>${keys.map((k) => `<th>${esc(k)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${keys.map((k) => `<td>${row(r)[k] === undefined ? "" : cell(row(r)[k])}</td>`).join("")}</tr>`).join("")}</table></section>`;
};
// The key of a transition on the page.
export const transitionKey = (of, t) => `${of}|${t.branch}|${t.outcome}`;

// What holds the bypass of a transition, in words: the codes, each with the task whose gate it is as the
// configuration's mergeGate.codes gives it, and the rulesets of the rule file that hold it, each by its name; or
// the mark with its reason. A code no task of the configuration has, or a ruleset the rule file does not hold, is
// said so; a mark outside the closed list is refused.
export const holdsText = (holds, codes, rules) => {
  if (holds?.mark) {
    if (!MARK_KINDS.includes(holds.mark)) throw new Error(`a transition is held by the mark "${holds.mark}", which is not of the closed list`);
    return `mark ${holds.mark}: ${holds.reason}`;
  }
  const of = (c) => Object.entries(codes).find(([, cs]) => cs.includes(c))?.[0];
  const ruleOf = (k) => `rule ${rules?.[k]?.name ?? `${k} (not in the rule file)`}`;
  return `gate ${[...(holds?.codes ?? []).map((c) => `${c} (${of(c) ?? "no gate of this configuration"})`), ...(holds?.rules ?? []).map(ruleOf)].join(", ")}`;
};

// The code the page is made of (field.process-page.built-from): this file and every module it imports, one by one,
// the lists of transitions of tasks.mjs and review-rounds.mjs among them, each with the bytes it holds now. The page
// shows what that code says, so it is of a commit only when this code is the commit's too.
export function codeFiles(entry = fileURLToPath(import.meta.url)) {
  const seen = new Map();
  const walk = (file) => {
    if (seen.has(file)) return;
    const bytes = readFileSync(file);
    seen.set(file, bytes);
    for (const m of bytes.toString("utf8").matchAll(/^import\s+(?:[^"';]*?\s+from\s+)?"(\.{1,2}\/[^"]+)";?/gm)) walk(resolve(dirname(file), m[1]));
  };
  walk(entry);
  return [...seen].map(([path, bytes]) => ({ path, bytes }));
}
// The files of the code that the commit head of the repository at top does not hold as they are: each by its path
// in the repository, or as it is when it lies outside it, which no commit holds.
export function codeDiffers(top, head, files = codeFiles()) {
  const out = [];
  for (const { path, bytes } of files) {
    const rel = relative(top, path);
    if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
      out.push(path);
      continue;
    }
    const at = rel.split(sep).join("/");
    const r = spawnSync("git", ["-C", top, "cat-file", "blob", `${head}:${at}`], { env: gitEnv(), maxBuffer: 1 << 28 });
    if (r.status !== 0 || !Buffer.from(r.stdout).equals(bytes)) out.push(at);
  }
  return out;
}

// The whole page from the texts of one source, the configuration, its ontology and its rule file, each read once.
// lists: the lists of transitions, the code's by default; a test gives others to see the page follow them. In the
// working tree the code of the page is an input too, so that a page on demand whose code is not the commit's is
// marked +working-tree.
// optional: the inputs of other tasks the page shows when present, OPTIONAL_INPUTS by default.
export function buildProcess(configPath, source = workingTree(), lists = TRANSITION_LISTS, optional = OPTIONAL_INPUTS) {
  if (source.start !== "") for (const f of codeFiles()) source.inputs.push({ path: f.path, bytes: f.bytes, linked: false });
  const configAt = source.at(source.start, configPath);
  const configText = source.read(configAt);
  const cfg = loadConfig(source.file(configAt), configText);
  const raw = JSON.parse(configText);
  const ontologyAt = source.at(source.dir(configAt), raw.ontology);
  const md = source.read(ontologyAt);
  const rulesAt = raw.mergeGate?.rules ? source.at(source.dir(configAt), raw.mergeGate.rules) : null;
  const rules = rulesAt ? JSON.parse(source.read(rulesAt)) : null;
  const { ONT, rows } = parseGlossary(md);
  const name = (id) => ONT[id]?.name ?? id;
  const tip = (id) => `${id} — ${ONT[id]?.def ?? ""}`;
  const codes = cfg.mergeGate?.codes ?? {};

  // The stages with their obligations: every record of stages and gates at its stage, with its gate or mark and
  // what holds it (field.concept.stage, field.concept.hold); an obligation of the ontology with no record stands
  // apart, under no stage.
  const records = cfg.headings.gates && md.includes(cfg.headings.gates) ? parseObligationRecords(md, cfg.headings.gates) : [];
  const problems = records.filter((r) => !STAGES.includes(r.stage)).map((r) => `${r.key}: the stage ${r.stage} is not one of the stages of field.concept.stage`);
  if (problems.length) throw new Error(`the page of the process names what the ontology does not hold:\n  ${problems.join("\n  ")}`);
  const obligations = rows.filter((r) => OBLIGATION_CLASSES.includes(cls(r.id)));
  const unrecorded = obligations.filter((r) => !records.some((g) => g.key === r.id));
  const item = (key, stage, hold, holder) =>
    `<li class="ob" data-key="${esc(key)}" data-stage="${esc(stage)}" data-hold="${esc(hold)}"${ONT[key] ? ` title="${esc(tip(key))}"` : ""}><span class="p">${esc(ONT[key] ? name(key) : key)}</span> <code>${esc(key)}</code> <i>${esc(hold)}</i>${holder ? ` <small>${esc(holder)}</small>` : ""}</li>`;
  const stageHtml = [
    ...STAGES.map((stage) => {
      const of = records.filter((g) => g.stage === stage);
      return `<li><details${of.length ? " open" : ""}><summary><b data-stage="${esc(stage)}">${esc(stage)}</b> <small>${of.length}</small></summary>${of.length ? `<ul>${of.map((g) => item(g.key, stage, g.hold.text, g.holder)).join("")}</ul>` : ""}</details></li>`;
    }),
    ...(unrecorded.length ? [`<li><details open><summary><b data-stage="">no record of stages and gates</b> <small>${unrecorded.length}</small></summary><ul>${unrecorded.map((r) => item(r.id, "", "", "")).join("")}</ul></details></li>`] : []),
  ];

  // The transitions, each pair of a branch and an outcome with its condition, its destination and its gate or mark,
  // from the lists the code takes (inv.transitions-listed).
  const transHtml = lists.map(({ of, title, list }) => {
    const trs = list.map((t) => {
      const held = holdsText(t.holds, codes, rules);
      return `<tr data-transition="${esc(transitionKey(of, t))}" data-to="${esc(t.to)}" data-holds="${esc(held)}"><td>${esc(t.branch)}</td><td>${esc(t.outcome)}</td><td>${esc(t.when)}</td><td>${esc(t.to)}</td><td>${esc(held)}</td></tr>`;
    });
    return `<h4>${esc(title)} <small><code>${esc(of)}</code> · ${list.length}</small></h4><table class="tr" data-of="${esc(of)}"><tr><th>Branch</th><th>Outcome</th><th>When</th><th>Leads to</th><th>Held by</th></tr>${trs.join("")}</table>`;
  });

  // The records of the process and their writers: the actions of the ontology that record, `action.record-…`, under
  // the entity of the table they sit in.
  const writers = rows.filter((r) => /^action\.record-/.test(r.id));
  const bySection = new Map();
  for (const w of writers) bySection.set(w.table, [...(bySection.get(w.table) ?? []), w]);
  const recordHtml = [...bySection.entries()].map(([table, ws]) => {
    const ent = rows.find((r) => r.table === table && cls(r.id) === "ent");
    const head = ent ? `<b data-record="${ent.id}" title="${esc(tip(ent.id))}">${esc(name(ent.id))}</b>` : `<b data-record="${esc(ws[0].heading)}">${esc(ws[0].heading)}</b>`;
    return `<li>${head}: ${ws.map((w) => `<span class="p" data-writer="${w.id}" title="${esc(tip(w.id))}">${esc(name(w.id))}</span>`).join(" ")}</li>`;
  });

  // The codes of the gates of the tasks, mergeGate.codes.
  const codeHtml = Object.entries(codes).map(([task, cs]) => `<li data-task="${esc(task)}"><b>${esc(task)}</b>: ${cs.map((c) => `<code data-code="${esc(c)}">${esc(c)}</code>`).join(" ")}</li>`);

  // The rules of the server the rule file holds: for each ruleset, its target, its refs, its rules and the checks
  // it requires.
  const rulesets = rules ? Object.entries(rules).filter(([, v]) => v && typeof v === "object" && Array.isArray(v.rules)) : [];
  const serverHtml = rulesets.map(([key, r]) => {
    const required = r.rules.find((x) => x.type === "required_status_checks")?.parameters?.required_status_checks?.map((c) => c.context) ?? [];
    const refs = r.conditions?.ref_name?.include ?? [];
    return `<li data-ruleset="${esc(key)}"><b>${esc(r.name ?? key)}</b> <small>${esc(r.target ?? "")} ${refs.map((x) => esc(x)).join(", ")}</small>: ${r.rules.map((x) => `<span class="p">${esc(x.type)}</span>`).join(" ")}${required.length ? ` · required ${required.map((c) => `<code data-required="${esc(c)}">${esc(c)}</code>`).join(" ")}` : ""}</li>`;
  });

  // The inputs of other tasks, each where it is present, read as any input is.
  const present = optional.map((o) => ({ ...o, at: source.at(source.dir(configAt), o.path) })).filter((o) => source.has(o.at));
  const optionalHtml = present.map((o) => {
    const text = source.read(o.at);
    let value;
    try {
      value = JSON.parse(text);
    } catch (e) {
      throw new Error(`${o.path}, the input of ${o.task}, is not JSON: ${e.message}`);
    }
    return inputHtml(o, value);
  });

  const title = (md.match(/^# (.+)$/m) ?? [, "Ontology"])[1];
  const html = [
    `<section><h3>Stages <small>${STAGES.length} · ${records.length} records of stages and gates${unrecorded.length ? ` · ${unrecorded.length} obligations with none` : ""}</small></h3><ul class="tree">${stageHtml.join("")}</ul></section>`,
    `<section><h3>Transitions <small>${lists.reduce((n, x) => n + x.list.length, 0)}</small></h3>${transHtml.join("")}</section>`,
    `<section><h3>Records and their writers <small>${writers.length}</small></h3><ul>${recordHtml.join("")}</ul></section>`,
    `<section><h3>Codes of the gates of the tasks <small>${Object.keys(codes).length}</small></h3><ul>${codeHtml.join("")}</ul></section>`,
    `<section><h3>Rules of the server <small>${rulesets.length}</small></h3><ul>${serverHtml.join("")}</ul></section>`,
    ...optionalHtml,
  ];
  return { title: `${title} — the process`, html, inputs: source.inputs, files: [ontologyAt, ...(rulesAt ? [rulesAt] : []), ...present.map((o) => o.at)], configAt };
}

const STYLE = `:root{--fg:#1f2328;--muted:#656d76;--line:#d0d7de;--accent:#0969da}
@media (prefers-color-scheme:dark){:root{--fg:#e6edf3;--muted:#9198a1;--line:#3d444d;--accent:#4493f8}body{background:#0d1117}}
body{font-family:system-ui,sans-serif;color:var(--fg);font-size:13px;max-width:1200px;margin:auto;padding:16px}
h3{margin:0 0 6px;font-size:15px}h4{margin:12px 0 4px;font-size:13px}section{margin-bottom:24px}small{color:var(--muted);font-size:11px;font-weight:400}
ul.tree{list-style:none;padding-left:4px}ul.tree ul{list-style:none;padding-left:16px}summary{cursor:pointer}summary b{color:var(--accent)}
li.ob{padding:2px 0}li.ob i{font-style:normal;color:var(--muted)}.p{display:inline-block;margin:0 5px 2px 0;padding:0 7px;border:1px solid var(--line);border-radius:10px;font-size:12px}
table.tr{border-collapse:collapse;width:100%;font-size:12px}table.tr td,table.tr th{border:1px solid var(--line);padding:3px 6px;vertical-align:top;text-align:left}
footer.built{margin-top:24px;color:var(--muted);font-size:11px}`;

// The page with its footer, the tree's, last: the same form, read by the same reader (field.process-page.built-from).
export function renderProcess(built, mark) {
  const before = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(built.title)}</title><style>${STYLE}</style></head><body>
<h2>${esc(built.title)}</h2>
${built.html.join("\n")}
`;
  return `${before}${mark ? footer(mark, (k) => esc(WORDS[k]), pageHash(Buffer.from(before, "utf8"), mark)) : ""}</body></html>
`;
}

const SELF = fileURLToPath(import.meta.url);
const KEY = "ont.processOut";

// What the hooks run for the process page (rule.tree-refreshed-after-merge): its refresh at ont.processOut, by the
// tree's one refresh, the code of the page held to the commit as its inputs are.
export function refresh(cwd) {
  return refreshPage(cwd, {
    key: KEY,
    name: "process page",
    self: SELF,
    build: (source) => buildProcess(ROOT_CONFIG, source),
    render: renderProcess,
    differ: (top, head) => codeDiffers(top, head),
    says: () => "the process",
  });
}

// Why the page at the clone's place does not show main (derived.process-stale): nothing when it does, or when no
// place is set; it never fails. Beyond its mark, its body is compared with what the generator writes from main's
// commit under the same mark, so that a page whose body is not main's is named even when its mark is.
export function stale(cwd) {
  const top = git(cwd, ["rev-parse", "--show-toplevel"]);
  const place = top === null ? null : placeOf(top, KEY);
  if (!place) return [];
  const at = `PROCESS_STALE ${place}:`;
  const named = placeAt(place);
  if (named.why) return [`${at} ${named.why}`];
  let page;
  try {
    page = readRegular(named.at, { noFollow: true }).bytes;
  } catch (e) {
    if (e.kind) return [`${at} the place is ${e.kind}, not a regular file`];
    return [e.code === "ENOENT" ? `${at} the file does not exist` : `${at} the file cannot be read (${e.code ?? e.message})`];
  }
  const mark = readMark(page);
  if (!mark) return [`${at} the page carries no mark of what it was built from`];
  const main = git(top, ["rev-parse", "--verify", "--quiet", "refs/heads/main"]);
  const out = [];
  const outsideGit = mark.commit === "no-commit";
  if (mark.commit === null) out.push(`${at} the mark names no commit`);
  else if (outsideGit) out.push(`${at} built outside Git (no-commit)`);
  else if (mark.commit.endsWith("+working-tree")) out.push(`${at} built from files that differ from commit ${mark.commit.replace(/\+working-tree$/, "")} (+working-tree)`);
  if (mark.config === null && !outsideGit) out.push(`${at} the mark names no configuration`);
  else if (mark.config !== null && mark.config !== ROOT_CONFIG) out.push(`${at} built from another configuration, ${mark.config}, not the ${ROOT_CONFIG} at the root`);
  if (mark.date === null || !isMarkDate(mark.date)) out.push(`${at} the mark carries no date of the form 2026-11-20T09:30:00Z`);
  const sha = mark.commit?.replace(/\+working-tree$/, "");
  if (main === null) out.push(`${at} the repository has no branch main`);
  else if (sha && !outsideGit && sha !== main) out.push(`${at} built from ${sha}, but main is ${main}`);
  // The body: what the generator writes from main's commit under the page's own mark.
  if (!out.length) {
    try {
      const again = renderProcess(buildProcess(ROOT_CONFIG, fromCommit(top, main)), mark);
      if (!Buffer.from(again, "utf8").equals(page)) out.push(`${at} its body is not what the generator writes from main ${main}`);
    } catch (e) {
      out.push(`${at} the page of main cannot be built to compare: ${e.message}`);
    }
  }
  if (out.length) out.push(`  rewrite it on main with node ${relative(top, SELF)} --refresh`);
  return out;
}

const isMain = (() => {
  const arg = process.argv[1];
  if (!arg) return false;
  try {
    return realpathSync(arg) === SELF;
  } catch {
    return resolve(arg) === SELF;
  }
})();
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const modes = ["--out", "--refresh", "--stale"].filter((m) => args.includes(m));
  if (modes.length > 1) throw new Error(`${modes.join(" and ")} cannot be given together`);
  if ((args.includes("--refresh") || args.includes("--stale")) && args.includes("--config")) throw new Error("--refresh and --stale take the ont.config.json at the root");
  if (args.includes("--refresh")) {
    try {
      for (const line of refresh(process.cwd())) console.log(line);
    } catch (e) {
      console.error(`process page: not written: ${e.message}`);
      process.exit(1);
    }
  } else if (args.includes("--stale")) {
    try {
      for (const line of stale(process.cwd())) console.log(line);
    } catch (e) {
      console.log(`PROCESS_STALE: the report could not be made: ${e.message}`);
    }
  } else {
    const out = opt("--out");
    if (!out) throw new Error("--out is not set: the file to write the page to");
    try {
      const built = buildProcess(opt("--config") ?? ROOT_CONFIG);
      const mark = markOf(built);
      const { at, why } = placeAt(asked(process.cwd(), out));
      if (why) throw new Error(`${out}: ${why}`);
      writeHtml(at, renderProcess(built, { commit: mark.commit, config: mark.config, date: dateOf(new Date()) }));
      console.log(`${out}: the process, built from ${mark.commit}`);
    } catch (e) {
      console.error(`process page: not written: ${e.message}`);
      process.exit(1);
    }
  }
}
