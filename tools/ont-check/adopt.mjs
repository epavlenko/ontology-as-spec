#!/usr/bin/env node
// The install command of the approach's checks in a project (action.install-checks, D-310), run from a clone of the
// approach:
//   node path/to/ontology-as-spec/tools/ont-check/adopt.mjs --dir <project> [--tool tools/ontology-as-spec] [--config ont.config.json] [--test "npm test"] [--ref REF]
// It copies the tool into the project by pin.mjs update (action.update-copy); puts the workflows of the full check and
// of the guard and the rule file of the templates, with the project's environment in the workflows, the directory of
// its copy, its configuration, its pin and its test command; adds each key of the template configuration the
// project's lacks, among ci, mergeGate, verdicts, narrowing, reviewRounds, taskRecords and records, keeping every key
// and value the project gives; and prints the steps of merge-gate.mjs switch-on, changing nothing on GitHub. A second
// run changes nothing. It also puts the pre-commit hook of the templates with the project's copy and configuration,
// adds the script prepare of the templates to the project's package.json (writing one that holds only it where the
// project has none), and sets core.hooksPath to .githooks where the project is a Git repository
// (rule.template-pre-commit). When a workflow of the project, its rule file, its pre-commit hook or its prepare
// differs from what it would write, or its core.hooksPath names another directory, it stops before its first write,
// names each, and changes nothing (all or nothing).
// ont: action.install-checks, rule.template-pre-commit, action.update-copy, field.merge-gate.ci-workflow, field.merge-gate.guard, field.merge-gate.rule-file, rule.gate-switched-on
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { githubRepo, switchOnSteps } from "./merge-gate.mjs";
import { gitEnv } from "./lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = join(HERE, "..", "..", "templates");
// The keys of the template configuration the command adds where the project's configuration lacks them (D-310).
export const ADDED_KEYS = ["ci", "mergeGate", "verdicts", "narrowing", "reviewRounds", "taskRecords", "records"];
export const WORKFLOWS = [".github/workflows/ont-check.yml", ".github/workflows/ont-gate-guard.yml"];
export const RULE_FILE = ".github/merge-gate.json";
export const HOOK = ".githooks/pre-commit";
export const HOOKS_PATH = ".githooks";
const TEMPLATE_TOOL = "tools/ontology-as-spec";

const slash = (p) => p.split("\\").join("/");
const json = (x) => `${JSON.stringify(x, null, 2)}\n`;

// A workflow of the templates with the project's values of env written in: each line of the top-level env whose
// key the values give, as the templates ask a project to write them.
export function withEnv(text, values) {
  const lines = text.split("\n");
  const start = lines.indexOf("env:");
  if (start < 0) throw new Error("the template workflow has no top-level env");
  for (let i = start + 1; i < lines.length && /^\s+\S/.test(lines[i]); i++) {
    const m = lines[i].match(/^(\s+)([A-Z_]+):/);
    if (m && Object.hasOwn(values, m[2])) lines[i] = `${m[1]}${m[2]}: ${values[m[2]]}`;
  }
  return lines.join("\n");
}

// The pre-commit hook of the templates with the project's values written into the variables at its top, each as a
// shell literal, so that a path holds its spaces and its characters as they are.
const shellLiteral = (v) => `'${String(v).split("'").join("'\\''")}'`;
export function withVars(text, values) {
  return text
    .split("\n")
    .map((l) => {
      const m = l.match(/^([A-Z_]+)=/);
      return m && Object.hasOwn(values, m[1]) ? `${m[1]}=${shellLiteral(values[m[1]])}` : l;
    })
    .join("\n");
}

// core.hooksPath of the project: null where it is no Git repository, "" where the setting is not given.
function hooksPath(dir) {
  const top = spawnSync("git", ["-C", dir, "rev-parse", "--git-dir"], { encoding: "utf8", env: gitEnv() });
  if (top.status !== 0) return null;
  const r = spawnSync("git", ["-C", dir, "config", "--get", "core.hooksPath"], { encoding: "utf8", env: gitEnv() });
  return r.status === 0 ? r.stdout.trim() : "";
}

// The configuration with the keys of the template it lacks, their paths made right for where the project keeps its
// configuration and its copy of the tool: the paths of files from the configuration's directory, the gate paths from
// the project's root. A key the project gives is kept as it is.
export function withKeys(cfg, template, { configRel, tool }) {
  const configDir = dirname(configRel);
  const fromConfig = (p) => slash(relative(configDir, p)) || ".";
  const out = { ...cfg };
  const added = [];
  for (const key of ADDED_KEYS) {
    if (Object.hasOwn(cfg, key) || !Object.hasOwn(template, key)) continue;
    let v = structuredClone(template[key]);
    if (key === "ci") v = { ...v, workflow: fromConfig(WORKFLOWS[0]) };
    if (key === "mergeGate") v = { ...v, rules: fromConfig(RULE_FILE), paths: v.paths.map((p) => (p === `${TEMPLATE_TOOL}/` ? `${slash(tool)}/` : p === "ont.config.json" ? slash(configRel) : p)) };
    out[key] = v;
    added.push(key);
  }
  return { cfg: out, added };
}

// The steps of switch-on as the project runs them: each command of the tool in them names the project's copy and its
// configuration, since the steps are written for the approach's own directory of the tool and its root configuration.
export function forProject(steps, { tool, config }) {
  const fix = (text) => text.replace(/node tools\/ont-check\/merge-gate\.mjs( [^|`\n\\]*?)?(\s*)(?=\||`|\\|$)/gm, (_, args = "", space) => `node ${slash(tool)}/merge-gate.mjs${args} --config ${slash(config)}${space}`);
  return steps.map((st) => ({ ...st, say: st.say.map(fix), run: st.run.map(fix) }));
}

// What the command would write, and what stops it: each file of the project that differs from it.
export function plan({ dir, tool, config, test }) {
  const configRel = slash(config);
  const env = { ONT_TOOL: slash(tool), ONT_CONFIG: configRel, ONT_PIN: `${slash(tool)}/upstream.json`, ONT_TEST: test };
  const writes = [];
  const conflicts = [];
  const file = (rel, text) => {
    const at = join(dir, rel);
    if (!existsSync(at)) return writes.push({ rel, text });
    if (!statSync(at).isFile()) return conflicts.push(`${rel} is not a file`);
    if (readFileSync(at, "utf8") !== text) conflicts.push(`${rel} differs from the template's with the project's values`);
  };
  for (const w of WORKFLOWS) {
    const text = readFileSync(join(TEMPLATES, w), "utf8");
    file(w, w.endsWith("ont-check.yml") ? withEnv(text, env) : withEnv(text, { ONT_TOOL: env.ONT_TOOL, ONT_CONFIG: env.ONT_CONFIG }));
  }
  file(RULE_FILE, readFileSync(join(TEMPLATES, RULE_FILE), "utf8"));
  // The hook is left as Git runs it, executable: written so, or made so where the project's is the template's but
  // lost its mode.
  const before = writes.length;
  file(HOOK, withVars(readFileSync(join(TEMPLATES, HOOK), "utf8"), { ONT_TOOL: env.ONT_TOOL, ONT_CONFIG: configRel }));
  if (writes.length > before) writes.at(-1).mode = 0o755;
  else if (existsSync(join(dir, HOOK)) && statSync(join(dir, HOOK)).isFile() && !(statSync(join(dir, HOOK)).mode & 0o100) && !conflicts.some((c) => c.startsWith(HOOK)))
    writes.push({ rel: HOOK, modeOnly: 0o755 });
  const prepare = JSON.parse(readFileSync(join(TEMPLATES, "package.json"), "utf8")).scripts.prepare;
  const pkgAt = join(dir, "package.json");
  if (!existsSync(pkgAt)) writes.push({ rel: "package.json", text: json({ scripts: { prepare } }), note: "written with the script prepare" });
  else {
    try {
      const pkg = JSON.parse(readFileSync(pkgAt, "utf8"));
      const given = pkg.scripts?.prepare;
      if (given === undefined) writes.push({ rel: "package.json", text: json({ ...pkg, scripts: { ...(pkg.scripts ?? {}), prepare } }), note: "added the script prepare" });
      else if (given !== prepare) conflicts.push(`package.json: its script prepare differs from the template's: ${given}`);
    } catch (e) {
      conflicts.push(`package.json cannot be read as JSON: ${e.message}`);
    }
  }
  const hp = hooksPath(dir);
  if (hp && hp !== HOOKS_PATH) conflicts.push(`core.hooksPath is ${hp}, not ${HOOKS_PATH}`);
  const cfgAt = join(dir, configRel);
  let cfg = {};
  if (existsSync(cfgAt)) {
    try {
      cfg = JSON.parse(readFileSync(cfgAt, "utf8"));
    } catch (e) {
      conflicts.push(`${configRel} cannot be read as JSON: ${e.message}`);
    }
  }
  const template = JSON.parse(readFileSync(join(TEMPLATES, "ont.config.json"), "utf8"));
  const { cfg: next, added } = withKeys(cfg, template, { configRel, tool });
  if (added.length) writes.push({ rel: configRel, text: json(next), added });
  return { writes, conflicts, env, setHooksPath: hp === "", repository: hp !== null };
}

function main(argv) {
  const value = (flag) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const dirArg = value("--dir");
  if (!dirArg) {
    console.log("ERROR · give the project's directory with --dir <project>");
    return 1;
  }
  const dir = resolve(dirArg);
  const tool = value("--tool") ?? TEMPLATE_TOOL;
  const config = value("--config") ?? "ont.config.json";
  const test = value("--test") ?? "npm test";
  for (const [flag, p] of [["--tool", tool], ["--config", config]])
    if (isAbsolute(p) || slash(p).split("/").includes("..")) {
      console.log(`ERROR · ${flag} is a path inside the project, from its root: ${p}`);
      return 1;
    }
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.log(`ERROR · the project's directory ${dirArg} does not exist`);
    return 1;
  }
  const p = plan({ dir, tool, config, test });
  // All or nothing: nothing is written while a file of the project differs from what the command would write.
  if (p.conflicts.length) {
    console.log("ERROR · INSTALL_STOPPED · files or settings of the project differ from the templates' with its values; nothing was changed (action.install-checks):");
    for (const c of p.conflicts) console.log(`  ${c}`);
    console.log("Bring each in line with the template by hand, or keep it and install the rest by hand.");
    return 1;
  }
  const pinArgs = [join(HERE, "pin.mjs"), "update", "--dir", tool, ...(value("--ref") ? ["--ref", value("--ref")] : [])];
  const pin = spawnSync(process.execPath, pinArgs, { cwd: dir, encoding: "utf8", env: gitEnv() });
  if (pin.status !== 0) {
    console.log(`ERROR · pin.mjs update failed; the workflows, the rule file and the configuration were not written:\n${pin.stdout}${pin.stderr}`);
    return 1;
  }
  process.stdout.write(pin.stdout);
  for (const w of p.writes) {
    if (w.modeOnly) {
      chmodSync(join(dir, w.rel), w.modeOnly);
      console.log(`${w.rel}: made executable`);
      continue;
    }
    mkdirSync(dirname(join(dir, w.rel)), { recursive: true });
    writeFileSync(join(dir, w.rel), w.text);
    if (w.mode) chmodSync(join(dir, w.rel), w.mode);
    console.log(w.added ? `${w.rel}: added ${w.added.join(", ")}` : `${w.rel}: ${w.note ?? "written"}`);
  }
  if (p.setHooksPath) {
    const r = spawnSync("git", ["-C", dir, "config", "core.hooksPath", HOOKS_PATH], { encoding: "utf8", env: gitEnv() });
    if (r.status !== 0) {
      console.log(`ERROR · git config core.hooksPath ${HOOKS_PATH} failed: ${r.stderr}`);
      return 1;
    }
    console.log(`core.hooksPath: set to ${HOOKS_PATH}`);
  }
  if (!p.repository) console.log(`core.hooksPath: the project is no Git repository; the script prepare sets it to ${HOOKS_PATH} on npm install in its clone.`);
  if (!p.writes.length && !p.setHooksPath) console.log("The workflows, the rule file, the configuration and the hooks are already the templates': nothing to write.");
  const rules = JSON.parse(readFileSync(join(dir, RULE_FILE), "utf8"));
  const steps = forProject(switchOnSteps(rules, { repo: githubRepo(dir) ?? "<owner>/<repo>", file: RULE_FILE }), { tool, config });
  const lines = ["", `After the merge of the pull request of this install, switch the gate on: these steps, in this order, from ${RULE_FILE} (rule.gate-switched-on); nothing was changed on GitHub.`];
  steps.forEach((st, i) => {
    lines.push("", `${i + 1}. ${st.title}.`);
    for (const l of st.say) lines.push(`   ${l}`);
    for (const r of st.run) lines.push(`   $ ${r}`);
  });
  console.log(lines.join("\n"));
  const done = [...p.writes.map((w) => w.rel), ...(p.setHooksPath ? ["core.hooksPath"] : [])];
  console.log(`INSTALLED ${done.length ? done.join(", ") : "nothing new"}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
