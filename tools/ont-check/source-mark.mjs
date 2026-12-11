#!/usr/bin/env node
// The writer of the processed mark of a source of the register (action.mark-source, D-306, D-309).
//   node tools/ont-check/source-mark.mjs <S-n> --reader <name> [--config ont.config.json]
// A reader who wrote none of the source's statements compares them with its copy, then runs the writer. It reads
// the register as the check does and refuses, writing nothing, with the refusal derived.sources-refusal gives a
// required line naming that source alone on the facts of the source with the mark it would write, sealed, current
// and by that reader: SOURCES_EMPTY for a source with no statements, SOURCES_READER_WROTE for a reader its line
// Written by: names, SOURCES_UNPROCESSED for a source or a statement with a problem. It refuses too a register it
// cannot read or that is out of form, a source the register does not hold, and a copy of the tool whose
// approach.json carries no forms of the register. The mark is one file in the directory source-marks/ beside the
// register, its seal on its first line (rule.records-by-tool, D-167), naming the source, the reader, the time and
// the SHA-256 of the source's section as the reader read it.
// ont: action.mark-source, ent.source-mark, field.source-mark.reader, field.source-mark.time, field.source-mark.section-hash, edge.source-mark.source, rule.records-by-tool
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./lib.mjs";
import { timeAfter, writeSealed } from "./seal.mjs";
import { markRefusal, marksDir, readMarks, sectionHash } from "./sources.mjs";

export function main(argv) {
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const refuse = (why, code = null) => (console.log(`ERROR · ${code ? `${code} · ` : ""}no mark written: ${why}`), 1);
  const id = argv[0];
  if (!/^S-\d+$/.test(id ?? "")) return refuse("give the source first: source-mark.mjs <S-n> --reader <name>");
  const reader = (value("--reader") ?? "").trim();
  if (!reader || reader.startsWith("--") || /[\r\n,]/.test(reader)) return refuse("give the reader who compared the statements with the copy with --reader <name>, one name with no comma");
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (!cfg.sources) return refuse("the configuration names no register of sources (sources.file)");
  const got = markRefusal(cfg, id, reader);
  if (got.why) return refuse(got.why);
  if (got.refusal) return refuse(`${id} would not be processed with this mark: ${got.refusal}`, got.refusal);
  const dir = marksDir(cfg);
  const time = timeAfter(...readMarks(dir).map((m) => m.time));
  const body = [`Record: source-mark`, `Source: ${id}`, `Reader: ${reader}`, `Time: ${time}`, `Section-SHA-256: ${sectionHash(got.source)}`, ""].join("\n");
  const name = writeSealed(dir, (i) => `${time.replace(/[-:]/g, "")}-${id}-mark${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED ${relative(cfg.base, `${dir}/${name}`)}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
