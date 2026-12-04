import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const GUARD = fileURLToPath(new URL("../guard-decisions.mjs", import.meta.url));
const EXAMPLE = fileURLToPath(new URL("../../../example/", import.meta.url));

// The approach's own ontology is over 1 MiB, the default buffer of spawnSync: the guard reads the base's
// file through git, and a read cut short must never pass as GUARD_OK with nothing compared.
test("[check.decision.meaning-changed] an ontology over 1 MiB is read whole: a changed definition is named, the unchanged one passes", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-large-"));
  try {
    cpSync(EXAMPLE, dir, { recursive: true, filter: (src) => !src.startsWith(join(EXAMPLE, "releases")) });
    const onto = join(dir, "ontology.md");
    const padded = readFileSync(onto, "utf8").replace("## Revision history\n", `${"A line of notes that only makes the file large.\n".repeat(Math.ceil((1 << 20) / 48))}\n## Revision history\n`);
    assert.ok(Buffer.byteLength(padded) > 1 << 20);
    writeFileSync(onto, padded);
    for (const args of [["init", "-q"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "base"]])
      assert.equal(spawnSync("git", args, { cwd: dir }).status, 0);
    const guard = () => {
      const r = spawnSync("node", [GUARD, "--config", join(dir, "ont.config.json")], { cwd: dir, encoding: "utf8", env: { ...process.env, ONT_GUARD_MAX_BUFFER: "" } });
      return { code: r.status, out: r.stdout + r.stderr };
    };
    const same = guard();
    assert.equal(same.code, 0, same.out);
    assert.match(same.out, /^GUARD_OK$/m);
    assert.doesNotMatch(same.out, /no definition is compared/);
    const changed = padded.replace("Up to 2 renewals per loan, each adds 14 days", "Up to 3 renewals per loan, each adds 14 days");
    assert.notEqual(changed, padded);
    writeFileSync(onto, changed);
    const r = guard();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /definitions changed since HEAD with no decision entry or history line naming them \(1\): rule\.renewal/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
