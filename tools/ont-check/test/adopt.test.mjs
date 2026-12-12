// The install command of the approach's checks (action.install-checks, D-310): adopt.mjs run from this clone on an
// empty project, on a project with its own configuration and its own directory of the copy, twice, and on a project
// whose workflow differs from the template's.
// ont: action.install-checks
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOP = join(TOOLS, "..", "..");
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const project = () => {
  const d = mkdtempSync(join(tmpdir(), "ont-adopt-"));
  dirs.push(d);
  assert.equal(spawnSync("git", ["-C", d, "init", "-q", "-b", "main"]).status, 0);
  return d;
};
const adopt = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(TOOLS, "adopt.mjs"), "--dir", dir, ...args], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const read = (dir, p) => readFileSync(join(dir, p), "utf8");
const json = (dir, p) => JSON.parse(read(dir, p));
// Every file of the project but Git's, with the hash of its content.
const files = (dir) => {
  const out = {};
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const at = join(d, name);
      if (relative(dir, at) === ".git") continue;
      if (statSync(at).isDirectory()) walk(at);
      else out[relative(dir, at)] = createHash("sha256").update(readFileSync(at)).digest("hex");
    }
  };
  walk(dir);
  return out;
};
const pinVerify = (dir, tool) => spawnSync(process.execPath, [join(dir, tool, "pin.mjs"), "verify", "--dir", tool], { cwd: dir, encoding: "utf8" });
const TEMPLATE = JSON.parse(readFileSync(join(TOP, "templates/ont.config.json"), "utf8"));
const KEYS = ["ci", "mergeGate", "verdicts", "narrowing", "reviewRounds", "taskRecords", "records"];
// Every command of the tool in the printed steps of switch-on: it names the project's copy, which holds the script,
// and the project's configuration; with run, the read-only one, ruleset, runs in the project, whose configuration is
// whole.
const toolCommands = (dir, out, tool, config, { run = false } = {}) => {
  const cmds = [...out.matchAll(/node (\S+\/merge-gate\.mjs)([^|`\n\\]*)/g)].map((m) => ({ script: m[1], args: m[2].trim() }));
  assert.ok(cmds.length > 0, "the steps name commands of the tool");
  for (const c of cmds) {
    assert.equal(c.script, `${tool}/merge-gate.mjs`, `a command of the steps names the project's copy: node ${c.script} ${c.args}`);
    assert.ok(existsSync(join(dir, c.script)), c.script);
    assert.match(c.args, new RegExp(`--config ${config.replace(/\./g, "\\.")}(\\s|$)`), `a command of the steps names the project's configuration: ${c.args}`);
  }
  if (!run) return;
  const ruleset = cmds.find((c) => /^ruleset --config/.test(c.args));
  const r = spawnSync(process.execPath, [join(dir, ruleset.script), ...ruleset.args.split(/\s+/)], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.equal(JSON.parse(r.stdout).name, "main");
};

test("[check.tool-copy.install-checks] an empty project gets the copy, the workflows and the rule file with its values, the keys of the template configuration, and the steps of switch-on, nothing changed on GitHub", () => {
  const dir = project();
  const r = adopt(dir);
  assert.equal(r.code, 0, r.out);
  assert.equal(pinVerify(dir, "tools/ontology-as-spec").status, 0, "the copy is the one pin.mjs update writes");
  const full = read(dir, ".github/workflows/ont-check.yml");
  assert.match(full, /^ {2}ONT_TOOL: tools\/ontology-as-spec$/m);
  assert.match(full, /^ {2}ONT_CONFIG: ont\.config\.json$/m);
  assert.match(full, /^ {2}ONT_PIN: tools\/ontology-as-spec\/upstream\.json$/m);
  assert.match(full, /^ {2}ONT_TEST: npm test$/m);
  assert.equal(read(dir, ".github/workflows/ont-gate-guard.yml"), read(TOP, "templates/.github/workflows/ont-gate-guard.yml"));
  assert.equal(read(dir, ".github/merge-gate.json"), read(TOP, "templates/.github/merge-gate.json"));
  const cfg = json(dir, "ont.config.json");
  for (const k of KEYS) assert.deepEqual(cfg[k], TEMPLATE[k], k);
  assert.match(r.out, /switch the gate on: these steps, in this order, from \.github\/merge-gate\.json/);
  assert.match(r.out, /nothing was changed on GitHub/);
  assert.match(r.out, /\$ gh api /);
  toolCommands(dir, r.out, "tools/ontology-as-spec", "ont.config.json");
});

test("[check.tool-copy.install-checks] a project with its own configuration and its own directory of the copy keeps every key it gives, gets the rest with its paths, and a second run changes nothing", () => {
  const dir = project();
  mkdirSync(join(dir, "spec"), { recursive: true });
  const own = { ontology: "ontology.md", reviewRounds: { dir: "records/rounds" }, narrowing: false, custom: { kept: true } };
  writeFileSync(join(dir, "spec/ont.config.json"), `${JSON.stringify(own, null, 2)}\n`);
  const r = adopt(dir, "--tool", "tools/ont-check", "--config", "spec/ont.config.json", "--test", "npm run check");
  assert.equal(r.code, 0, r.out);
  assert.equal(pinVerify(dir, "tools/ont-check").status, 0);
  const cfg = json(dir, "spec/ont.config.json");
  for (const k of Object.keys(own)) assert.deepEqual(cfg[k], own[k], `${k} is the project's`);
  assert.deepEqual(cfg.ci, { workflow: "../.github/workflows/ont-check.yml" });
  assert.deepEqual(cfg.mergeGate, { ...TEMPLATE.mergeGate, rules: "../.github/merge-gate.json", paths: [".github/", "tools/ont-check/", "spec/ont.config.json"] });
  for (const k of ["verdicts", "taskRecords", "records"]) assert.deepEqual(cfg[k], TEMPLATE[k], k);
  const full = read(dir, ".github/workflows/ont-check.yml");
  assert.match(full, /^ {2}ONT_TOOL: tools\/ont-check$/m);
  assert.match(full, /^ {2}ONT_CONFIG: spec\/ont\.config\.json$/m);
  assert.match(full, /^ {2}ONT_PIN: tools\/ont-check\/upstream\.json$/m);
  assert.match(full, /^ {2}ONT_TEST: npm run check$/m);
  assert.match(read(dir, ".github/workflows/ont-gate-guard.yml"), /^ {2}ONT_TOOL: tools\/ont-check\n {2}ONT_CONFIG: spec\/ont\.config\.json$/m);
  toolCommands(dir, r.out, "tools/ont-check", "spec/ont.config.json");
  const before = files(dir);
  const again = adopt(dir, "--tool", "tools/ont-check", "--config", "spec/ont.config.json", "--test", "npm run check");
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /INSTALLED nothing new/);
  assert.deepEqual(files(dir), before, "a second run changes nothing");
});

test("[check.tool-copy.install-checks] a workflow or a rule file of the project that differs from the template's stops the command before its first write, each named, and nothing changes", () => {
  for (const [path, text] of [
    [".github/workflows/ont-check.yml", "name: the project's own\non: push\n"],
    [".github/merge-gate.json", "{}\n"],
  ]) {
    const dir = project();
    writeFileSync(join(dir, "ont.config.json"), '{ "ontology": "ontology.md" }\n');
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
    const before = files(dir);
    const r = adopt(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /ERROR · INSTALL_STOPPED · /);
    assert.match(r.out, new RegExp(`${path.replace(/\./g, "\\.")} differs from the template's`));
    assert.deepEqual(files(dir), before, `${path}: nothing changes`);
    assert.ok(!existsSync(join(dir, "tools")), `${path}: no copy of the tool`);
  }
});

test("[check.tool-copy.install-checks] a project made from the templates without its CI and gate passes its check after the install", () => {
  const dir = project();
  cpSync(join(TOP, "templates"), dir, { recursive: true, filter: (src) => !src.startsWith(join(TOP, "templates/.github")) });
  const cfg = json(dir, "ont.config.json");
  for (const k of KEYS) delete cfg[k];
  writeFileSync(join(dir, "ont.config.json"), `${JSON.stringify(cfg, null, 2)}\n`);
  const r = adopt(dir);
  assert.equal(r.code, 0, r.out);
  const check = spawnSync(process.execPath, [join(dir, "tools/ontology-as-spec/ont-check.mjs"), "--config", "ont.config.json"], { cwd: dir, encoding: "utf8" });
  assert.equal(check.status, 0, check.stdout);
  assert.match(check.stdout, /ONT_OK/);  toolCommands(dir, r.out, "tools/ontology-as-spec", "ont.config.json", { run: true });
});
