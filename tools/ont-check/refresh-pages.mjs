// What the protocol's hooks run after a usual path that moves main in a clone with a place (rule.tree-refreshed-after-merge):
// the tree at ont.treeOut and the page of the process at ont.processOut, each by its generator's refresh, which writes
// the page from the new commit of main, says nothing when the page there already is that, and refuses any other page
// with the gate's line before it writes it again. It imports nothing of the tool before it has looked for the
// generators and every file they import: a missing one is named with the command that restores it, and that page
// is not written. An error of a generator is printed and undoes nothing of the command of Git, which is done.
// Usage, by the hooks only: node tools/ont-check/refresh-pages.mjs <hook>
// ont: rule.tree-refreshed-after-merge, field.ontology-tree.place, field.process-page.place
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// Each page: its generator, the key of its place in the clone's own Git configuration, and its name.
export const PAGES = [
  { gen: "gen-tree.mjs", key: "ont.treeOut", name: "ontology tree" },
  { gen: "gen-process.mjs", key: "ont.processOut", name: "process page" },
];
// What each hook ended, for the line that says the command is done whatever happened here.
const DONE = { "post-merge": "the merge", "post-commit": "the commit", "reference-transaction": "the command" };

// The files a module imports, by their relative paths, and theirs, walked from the file; the missing ones apart.
export function importsOf(file) {
  const seen = new Set();
  const missing = [];
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    if (!existsSync(f)) return missing.push(f);
    for (const m of readFileSync(f, "utf8").matchAll(/^import\s+(?:[^"';]*?\s+from\s+)?"(\.{1,2}\/[^"]+)";?/gm)) walk(resolve(dirname(f), m[1]));
  };
  walk(file);
  return { files: [...seen], missing };
}

// The environment of every command of Git the tool runs, local replacements off, as lib.mjs gives it; written here,
// since the runner imports nothing of the tool before it has looked for its files.
const gitEnv = (env = process.env) => ({ ...env, GIT_NO_REPLACE_OBJECTS: "1" });
const placeSet = (top, key) => {
  try {
    return execFileSync("git", ["config", "--local", "--get", key], { cwd: top, env: gitEnv(), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() !== "";
  } catch {
    return false;
  }
};

export async function refreshPages(hook, top = process.cwd()) {
  const done = DONE[hook] ?? "the command";
  for (const page of PAGES.filter((p) => placeSet(top, p.key))) {
    const gen = join(HERE, page.gen);
    const rel = (f) => relative(top, f);
    const { missing } = importsOf(gen);
    if (missing.length) {
      for (const f of missing)
        console.error(`${hook}: the ${page.name} was not written: ${rel(f)} is missing from the working tree; restore it with git restore --source=HEAD --worktree -- ${rel(f)}, which leaves the index as it is, then run node ${rel(gen)} --refresh`);
      continue;
    }
    try {
      const { refresh } = await import(pathToFileURL(gen).href);
      for (const line of refresh(top)) console.log(line);
    } catch (e) {
      console.error(`${page.name}: not written: ${e.message}`);
      console.error(`${hook}: the ${page.name} was not written; ${done} itself is done`);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await refreshPages(process.argv[2] ?? "hook");
