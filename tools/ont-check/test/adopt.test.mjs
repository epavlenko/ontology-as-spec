// The install command of the approach's checks (action.install-checks, D-310): adopt.mjs run from this clone on an
// empty project, on a project with its own configuration and its own directory of the copy, twice, and on a project
// whose workflow differs from the template's.
// ont: action.install-checks
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { temp, test } from "./temps.mjs";

const TOOLS = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOP = join(TOOLS, "..", "..");
const project = () => {
  const d = temp("ont-adopt-");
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

// The hooks the command puts (rule.template-pre-commit): the pre-commit hook of the templates, executable, with the
// project's copy and configuration in its variables; the script prepare of the templates; core.hooksPath.
const PREPARE = JSON.parse(readFileSync(join(TOP, "templates/package.json"), "utf8")).scripts.prepare;
const git = (dir, ...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.org", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.org" } });
const hooked = (dir, tool, config) => {
  const hook = read(dir, ".githooks/pre-commit");
  assert.match(hook, new RegExp(`^ONT_TOOL='${tool}'$`, "m"));
  assert.match(hook, new RegExp(`^ONT_CONFIG='${config.replace(/\./g, "\\.")}'$`, "m"));
  assert.equal(hook.replace(/^ONT_(TOOL|CONFIG)=.*$/gm, ""), read(TOP, "templates/.githooks/pre-commit").replace(/^ONT_(TOOL|CONFIG)=.*$/gm, ""), "the hook is the template's but for its two values");
  assert.ok(statSync(join(dir, ".githooks/pre-commit")).mode & 0o100, "the hook is executable");
  assert.equal(json(dir, "package.json").scripts.prepare, PREPARE);
  assert.equal(git(dir, "config", "--get", "core.hooksPath").stdout.trim(), ".githooks");
};
const fromTemplates = () => {
  const dir = project();
  cpSync(join(TOP, "templates"), dir, { recursive: true, filter: (src) => !src.startsWith(join(TOP, "templates/.github")) && !src.startsWith(join(TOP, "templates/.githooks")) });
  return dir;
};

test("[check.tool-copy.install-hooks] an empty project and a project made from the templates get the hook, the script prepare and core.hooksPath, and a second run changes nothing", () => {
  const empty = project();
  assert.equal(adopt(empty, "--tool", "tools/ont-check", "--config", "spec/ont.config.json").code, 0);
  hooked(empty, "tools/ont-check", "spec/ont.config.json");
  assert.deepEqual(json(empty, "package.json"), { scripts: { prepare: PREPARE } }, "a project with no package.json gets one that holds only prepare");
  const own = project();
  writeFileSync(join(own, "package.json"), `${JSON.stringify({ name: "own", scripts: { test: "node --test" } }, null, 2)}\n`);
  assert.equal(adopt(own).code, 0);
  hooked(own, "tools/ontology-as-spec", "ont.config.json");
  assert.deepEqual(json(own, "package.json"), { name: "own", scripts: { test: "node --test", prepare: PREPARE } }, "every key the project gives is kept");
  const made = fromTemplates();
  const r = adopt(made);
  assert.equal(r.code, 0, r.out);
  hooked(made, "tools/ontology-as-spec", "ont.config.json");
  for (const dir of [empty, own, made]) {
    const args = dir === empty ? ["--tool", "tools/ont-check", "--config", "spec/ont.config.json"] : [];
    const before = files(dir);
    const again = adopt(dir, ...args);
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /INSTALLED nothing new/);
    assert.deepEqual(files(dir), before, "a second run changes nothing");
    assert.equal(git(dir, "config", "--get", "core.hooksPath").stdout.trim(), ".githooks");
  }
});

test("[check.tool-copy.install-hooks] a script prepare, a core.hooksPath or a pre-commit hook of the project that differs from the template's stops the command before its first write, each named, and nothing changes", () => {
  const cases = [
    ["prepare", (dir) => writeFileSync(join(dir, "package.json"), '{ "scripts": { "prepare": "husky" } }\n'), /package\.json: its script prepare differs/],
    ["core.hooksPath", (dir) => git(dir, "config", "core.hooksPath", ".husky"), /core\.hooksPath is \.husky, not \.githooks/],
    ["pre-commit", (dir) => {
      mkdirSync(join(dir, ".githooks"), { recursive: true });
      writeFileSync(join(dir, ".githooks/pre-commit"), "#!/bin/sh\nexit 0\n");
    }, /\.githooks\/pre-commit differs from the template's/],
  ];
  for (const [what, make, named] of cases) {
    const dir = project();
    make(dir);
    const before = files(dir);
    const hp = git(dir, "config", "--get", "core.hooksPath").stdout;
    const r = adopt(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /ERROR · INSTALL_STOPPED · /);
    assert.match(r.out, named, what);
    assert.deepEqual(files(dir), before, `${what}: nothing changes`);
    assert.equal(git(dir, "config", "--get", "core.hooksPath").stdout, hp, `${what}: core.hooksPath unchanged`);
  }
});

test("[check.tool-copy.install-hooks] in a project made from the templates and installed, the hook makes a commit that passes the check and refuses one whose content breaks it", () => {
  const dir = fromTemplates();
  assert.equal(adopt(dir).code, 0);
  assert.equal(git(dir, "add", "-A").status, 0);
  const first = git(dir, "commit", "-q", "-m", "the project");
  assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
  const head = git(dir, "rev-parse", "HEAD").stdout;
  writeFileSync(join(dir, "ontology.md"), `${read(dir, "ontology.md")}\nSee \`rule.no-such-rule\`.\n`);
  assert.equal(git(dir, "add", "ontology.md").status, 0);
  const broken = git(dir, "commit", "-q", "-m", "a broken ontology");
  assert.notEqual(broken.status, 0, "the hook refuses the commit");
  assert.match(`${broken.stdout}${broken.stderr}`, /rule\.no-such-rule/);
  assert.equal(git(dir, "rev-parse", "HEAD").stdout, head, "nothing is committed");
});

// What the hook checks is the content of the commit, its index, on every commit, the first of the project among them:
// a staged change that breaks the check is refused while the working copy no longer holds it.
test("[check.tool-copy.install-hooks] the hook checks the index of the commit, not the working copy, on the first commit of the project and on a later one", () => {
  const broken = (dir) => `${read(dir, "ontology.md")}\nSee \`rule.no-such-rule\`.\n`;
  for (const first of [true, false]) {
    const dir = fromTemplates();
    assert.equal(adopt(dir).code, 0);
    if (!first) {
      assert.equal(git(dir, "add", "-A").status, 0);
      assert.equal(git(dir, "commit", "-q", "-m", "the project").status, 0);
    }
    const good = read(dir, "ontology.md");
    writeFileSync(join(dir, "ontology.md"), broken(dir));
    assert.equal(git(dir, "add", "-A").status, 0);
    writeFileSync(join(dir, "ontology.md"), good);
    const head = git(dir, "rev-parse", "--verify", "--quiet", "HEAD").stdout;
    const r = git(dir, "commit", "-q", "-m", "a staged change that breaks the check");
    assert.notEqual(r.status, 0, `${first ? "the first commit" : "a later commit"}: the hook refuses what the index holds`);
    assert.match(`${r.stdout}${r.stderr}`, /rule\.no-such-rule/);
    assert.equal(git(dir, "rev-parse", "--verify", "--quiet", "HEAD").stdout, head, "nothing is committed");
  }
});

// The install leaves the hook as Git runs it: executable, whether it writes the hook or finds it already the
// template's, and with the values of the project as they are, whatever characters its paths hold.
test("[check.tool-copy.install-hooks] a hook the install finds already the template's is made executable, and a path with a space reaches the hook as it is", () => {
  const dir = fromTemplates();
  assert.equal(adopt(dir).code, 0);
  chmodSync(join(dir, ".githooks/pre-commit"), 0o644);
  const again = adopt(dir);
  assert.equal(again.code, 0, again.out);
  assert.ok(statSync(join(dir, ".githooks/pre-commit")).mode & 0o100, "a matching hook that lost its mode is made executable");
  const spaced = project();
  const r = adopt(spaced, "--config", "spec dir/ont.config.json");
  assert.equal(r.code, 0, r.out);
  const lines = read(spaced, ".githooks/pre-commit").split("\n").filter((l) => /^ONT_(TOOL|CONFIG)=/.test(l)).join("\n");
  const hook = spawnSync("sh", ["-c", `${lines}\nprintf '%s' "$ONT_CONFIG"`], { encoding: "utf8" });
  assert.equal(hook.status, 0, hook.stderr);
  assert.equal(hook.stdout, "spec dir/ont.config.json", "the hook's variable holds the path as it is");
});
