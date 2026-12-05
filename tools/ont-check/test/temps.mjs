// The temporary directories of the approach's own tests (ticket #25): a directory a case makes is removed as soon
// as that case ends, so that a run holds only the copies of the cases running at once, never every copy of its file.
// A file takes `test` and `temp` from here: `test`, and every `t.test` under it, runs its case in a scope of its own,
// and `temp` puts the directory it makes into the scope of the case running it, which the case's `t.after` removes.
// A directory a cache of the file keeps for several cases is made under `shared`, outside any case, and is removed
// when the file ends; a copy a cached run makes for itself is removed by that run with `drop`, when it is done.
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test as nodeTest } from "node:test";

const scope = new AsyncLocalStorage();
const fileLevel = [];
// A directory removed now. Git may still write in a repository of it after the command that started its work in the
// background has ended, its automatic maintenance among it: the removal then leaves part of the tree, or fails with
// ENOTEMPTY when git adds a file to a directory it is emptying. Neither fails the case whose copy it is: the removal is
// tried again for a while, and what is still there is tried once more when the file ends. The fixtures that commit a
// copy of the whole repository switch that maintenance off in it (gc.auto 0, maintenance.auto false), its cause.
const lingering = [];
const pause = new Int32Array(new SharedArrayBuffer(4));
const removed = (d) => {
  try {
    rmSync(d, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    // git still writing in it, or a part the file system refuses: tried again
  }
  return !existsSync(d);
};
const drop = (d) => {
  for (let i = 0; i < 20; i++) {
    if (removed(d)) return;
    Atomics.wait(pause, 0, 0, 100);
  }
  lingering.push(d);
};
after(() => {
  fileLevel.splice(0).forEach(drop);
  lingering.splice(0).forEach(removed);
});

// A directory of the case running, removed when it ends; under `shared`, one of the file. It is made in the system's
// temporary directory, or in the directory given. Outside both it is refused: a case of a test not taken from here, or
// work at the level of the module or in a hook of the file, would keep its directory until the file ends unnoticed.
const temp = (name = "ont-test-", at = tmpdir()) => {
  const dirs = scope.getStore();
  if (!dirs)
    throw new Error(
      `temp("${name}") outside a case of temps.mjs: take test from temps.mjs, or declare a directory that several cases share with shared(() => temp(...)), so that it is removed when the file ends`,
    );
  const d = mkdtempSync(join(at, name));
  dirs.push(d);
  return d;
};
// The work of fn declared shared, outside any case: the directories it makes, now or after an await, stay until the
// file ends.
const shared = (fn) => scope.run(fileLevel, fn);

// The case of a test or subtest in a scope of its own, its directories removed by its own t.after.
const inScope = (fn) =>
  typeof fn !== "function"
    ? fn
    : function (t, ...rest) {
        const dirs = [];
        t.after(() => dirs.splice(0).forEach(drop));
        const sub = t.test;
        t.test = (...a) => sub.apply(t, scoped(a));
        return scope.run(dirs, () => fn.call(this, t, ...rest));
      };
const scoped = (a) =>
  typeof a.at(-1) === "function" ? [...a.slice(0, -1), inScope(a.at(-1))] : a;
const test = (...a) => nodeTest(...scoped(a));
for (const k of ["skip", "todo", "only"])
  test[k] = (...a) => nodeTest[k](...scoped(a));

export { drop, shared, temp, test };
