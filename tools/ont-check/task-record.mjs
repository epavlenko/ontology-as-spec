#!/usr/bin/env node
// The writer of the records of Reporting back (docs/parts/agent-workflow.md:110, :111, D-291), each sealed in
// the directory of task records:
//   node tools/ont-check/task-record.mjs <task> unattended --ticket <ticket> [--config ont.config.json]
//   node tools/ont-check/task-record.mjs <task> handoff --ticket <ticket> --branch <branch> --trail <where, in words>
//   node tools/ont-check/task-record.mjs <task> pause --by <the owner or the thread of the goal> --source <their word>
//   node tools/ont-check/task-record.mjs <task> resume-note --ticket <ticket> --branch <branch> --done <...> --open <...> --first <...>
//   node tools/ont-check/task-record.mjs <task> resume --by <who resumes it>
// The executor is named by its sessions, ONT_EXECUTOR_SESSIONS: a long unattended run records them, and a
// handoff records the run's as From: and this step's as To:. A handoff needs a long unattended run of the task
// with none after it; a resume note needs a pause with no resume after it; a resume needs a note after the pause.
// The decision trail and the resume note live on the ticket, outside the repository; the record names them in
// words, never by a path outside it.
// ont: action.record-reporting, ent.reporting-record, field.reporting-record.kind, field.reporting-record.executor, field.reporting-record.ticket, field.reporting-record.note, edge.reporting-record.task, rule.records-by-tool
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./lib.mjs";
import { TASK_NAME } from "./review-rounds.mjs";
import { timeAfter, writeSealed } from "./seal.mjs";
import { REPORTING_CODES, REPORTING_FIELDS, outstandingRun, readTaskInputs, reportingOf, sessionsOf } from "./tasks.mjs";

const FLAGS = { Ticket: "--ticket", Branch: "--branch", Trail: "--trail", By: "--by", Source: "--source", Done: "--done", Open: "--open", First: "--first" };

export function main(argv) {
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const refuse = (why, code = null) => {
    console.log(`ERROR · ${code ? `${code} · ` : ""}no record written: ${why}`);
    return 1;
  };
  const [task, kind] = argv;
  if (!TASK_NAME.test(task ?? "")) return refuse("give the task first, lower-case letters, digits and hyphens: task-record.mjs <task> <kind>");
  if (!Object.hasOwn(REPORTING_FIELDS, kind ?? "")) return refuse(`give the kind of the record: ${Object.keys(REPORTING_FIELDS).join(", ")}`);
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (!cfg.taskRecords) return refuse("the configuration names no taskRecords");
  const { records } = readTaskInputs(cfg);
  const of = (k) => (records.reporting ?? []).filter((r) => r.task === task && r.kind === k).sort((a, b) => a.time.localeCompare(b.time));
  const sessions = sessionsOf(process.env.ONT_EXECUTOR_SESSIONS);
  const fields = {};
  for (const k of REPORTING_FIELDS[kind]) {
    if (k === "Executor") fields[k] = sessions.join(", ");
    else if (k === "From") fields[k] = outstandingRun(records.reporting, task)?.executor.join(", ");
    else if (k === "To") fields[k] = sessions.join(", ");
    else fields[k] = value(FLAGS[k])?.replace(/\s+/g, " ").trim();
    if (!fields[k]) return refuse(k === "Executor" || k === "To" ? "ONT_EXECUTOR_SESSIONS gives no session of the executor" : k === "From" ? "no long unattended run of the task waits for its handoff" : `give ${FLAGS[k]}`, kind === "resume-note" ? REPORTING_CODES.note : kind === "handoff" && FLAGS[k] ? REPORTING_CODES.handoff : null);
  }
  // A new long run of another executor while a run waits for its handoff is refused: the handoff is recorded
  // first, so that no later run erases it (D-291).
  const outstanding = outstandingRun(records.reporting, task);
  if (kind === "unattended" && outstanding && !sessions.some((s) => outstanding.executor.includes(s)))
    return refuse(`the long unattended run ${outstanding.file} of sessions ${outstanding.executor.join(", ")} waits for its handoff: record it first, task-record.mjs ${task} handoff --ticket <ticket> --branch <branch> --trail <where the trail is, in words>`, REPORTING_CODES.handoff);
  const last = (k) => of(k).at(-1);
  const pause = last("pause");
  const paused = pause && !of("resume").some((r) => r.time > pause.time);
  if (kind === "resume-note" && !paused) return refuse("the task is not paused: a resume note follows a pause");
  if (kind === "resume" && !(paused && of("resume-note").some((n) => n.time > pause.time))) return refuse("no resume note follows the last pause of the task: leave it on the ticket and record it first", REPORTING_CODES.note);
  if (kind === "pause" && paused) return refuse(`the task is paused already by ${pause.file}`);
  const time = timeAfter(...(records.reporting ?? []).filter((r) => r.task === task).map((r) => r.time));
  const body = [`Record: ${kind}`, `Task: ${task}`, ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`), `Time: ${time}`, ""].join("\n");
  const name = (i) => `${time.replace(/[-:]/g, "")}-${task}-${kind}${i > 1 ? `-${i}` : ""}.md`;
  const wrong = reportingOf(body, name(1), kind, { latinOnly: cfg.records.latinOnly }).wrong;
  if (wrong.length) return refuse(wrong.join("; "));
  const file = writeSealed(cfg.taskRecords.dir, name, body);
  console.log(`RECORDED ${relative(process.cwd(), join(cfg.taskRecords.dir, file))}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
