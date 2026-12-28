#!/usr/bin/env node
// Spend from the session logs (D-169): counted again from the logs each time it is asked, with no base,
// mark or cursor kept, only where the configuration sets spend.fromLogs. --task, --rounds, round.mjs and
// done.mjs ask it first; it is a line of the report, never a stop (rule.spend-reported, D-209).
//   node tools/ont-check/spend.mjs <task> --statement FILE [--config ont.config.json]
// The inputs come from the environment and never from the repository: the directories of the logs,
// ONT_CLAUDE_LOGS, ONT_CODEX_LOGS and ONT_GROK_LOGS, each one or more directories separated as PATH separates them; the
// sessions of the executor of the unit, ONT_EXECUTOR_SESSIONS, IDs separated by commas or white space. The
// statement of a goal is no input (D-209).
// The unit of spend is the goal the task's line Goal: names, read from the statement given or else from
// the task's records of the version that applies that copy it, or else the task itself; goals is the composition of a goal, which
// a line must name the task in, and by which a goal's own commands count it whole (D-179). The unit starts at its first
// brief of a round, or, for the rounds before the writers, at its first record of a round of the review of
// its statement; the logs are read whole and the events after the start counted. An event is a message of Claude, once by its ID, or a
// record token_count of Codex, whose part is the difference of its running totals with the record before it
// in the same session, or a record turn_completed of Grok, once by its session and its prompt; each gives new
// input, cached input and output. The spend of the unit is the events
// after its start in the executor's sessions and in the sessions whose first message names the unit or one
// of its tasks; the spend of a task of a goal is only the sessions whose first message names that task; the
// spend of a round is the reviewer's sessions, of a provider its By: names and none of the executor's, each from
// the message that holds its brief up to the next brief (D-314).
// ont: derived.agent-provider, derived.log-spend, field.task-statement.goal, field.spend-snapshot.unit, derived.spend-line, rule.spend-reported, inv.contributions-apart
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const ENV = { claude: "ONT_CLAUDE_LOGS", codex: "ONT_CODEX_LOGS", grok: "ONT_GROK_LOGS", executor: "ONT_EXECUTOR_SESSIONS" };

// The providers of agents the tool tells apart, by the words their agents go by, and the provider of a session
// by its kind of log (derived.agent-provider, D-292, D-314): the one list the guard of verdicts and the writer
// of rounds read.
// ont: derived.agent-provider
export const PROVIDERS = [
  ["Anthropic", /anthropic|claude/i],
  ["OpenAI", /openai|codex|\bgpt/i],
  ["Google", /google|gemini/i],
  ["xAI", /\bxai\b|grok/i],
];
export const providersOf = (text) => PROVIDERS.filter(([, re]) => re.test(text ?? "")).map(([p]) => p);
export const SESSION_PROVIDER = { claude: "Anthropic", codex: "OpenAI", grok: "xAI" };
const ms = (t) => (t ? Date.parse(t) : NaN);

// The files of logs under the directories, each a .jsonl file, or each a file the name given, those last
// changed before since left out: a file not written to after the start holds no event after it.
function logFiles(dirs, since, only = null) {
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (only ? e.name === only : e.name.endsWith(".jsonl")) {
        // A file that cannot be read, such as a link to a file removed, holds no event.
        let mtime;
        try {
          mtime = statSync(p).mtimeMs;
        } catch {
          continue;
        }
        if (since !== null && mtime < since) continue;
        out.push(p);
      }
    }
  };
  for (const d of dirs) walk(d);
  return out.sort();
}
const lines = (file) => {
  const out = [];
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return out;
  }
  for (const l of text.split("\n")) {
    if (!l.trim()) continue;
    try {
      out.push(JSON.parse(l));
    } catch {
      // A line cut by a session still writing is not an event.
    }
  }
  return out;
};
const textOf = (content) =>
  typeof content === "string" ? content : Array.isArray(content) ? content.filter((c) => c && (c.type === "text" || c.type === "input_text") && typeof c.text === "string").map((c) => c.text).join("\n") : "";
// What a harness puts before the first message of a person or an agent is not that message: the
// instructions of a project and the environment, which begin so.
const injected = (t) => /^\s*(<[a-z_-]+>|# AGENTS\.md instructions)/i.test(t);

// A session of Claude: the file is the session, by its name, which also carries the session's own ID; an
// event is a message of the assistant, once by its ID, with the usage of its last line.
export function readClaude(file) {
  const ids = new Set([basename(file, ".jsonl")]);
  const messages = [];
  const byId = new Map();
  for (const o of lines(file)) {
    if (o.sessionId) ids.add(o.sessionId);
    if (o.type === "user" && !o.isMeta && o.message?.role === "user") {
      const text = textOf(o.message.content);
      if (text && !injected(text)) messages.push({ time: ms(o.timestamp), text });
    }
    const u = o.type === "assistant" && o.message?.id && o.message.usage;
    if (u) {
      const e = { key: `claude:${o.message.id}`, time: ms(o.timestamp), new: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), cached: u.cache_read_input_tokens ?? 0, out: u.output_tokens ?? 0 };
      const was = byId.get(e.key);
      if (!was || e.out >= was.out) byId.set(e.key, was ? { ...e, time: was.time } : e);
    }
  }
  return { file, provider: "claude", ids, messages, events: [...byId.values()] };
}

// A session of Codex: an event is a record token_count, whose part is the difference of its running totals
// with the record before it in the same session; new input is the input not read from the cache.
export function readCodex(file) {
  const ids = new Set([basename(file, ".jsonl")]);
  const messages = [];
  const events = [];
  let prev = { input: 0, cached: 0, out: 0 };
  lines(file).forEach((o, i) => {
    const p = o.payload ?? {};
    if (o.type === "session_meta" && p.id) ids.add(p.id);
    if (o.type === "response_item" && p.type === "message" && p.role === "user") {
      const text = textOf(p.content);
      if (text && !injected(text)) messages.push({ time: ms(o.timestamp), text });
    }
    const t = o.type === "event_msg" && p.type === "token_count" && p.info?.total_token_usage;
    if (t) {
      const now = { input: t.input_tokens ?? 0, cached: t.cached_input_tokens ?? 0, out: t.output_tokens ?? 0 };
      events.push({ key: `codex:${file}#${i}`, time: ms(o.timestamp), new: now.input - now.cached - (prev.input - prev.cached), cached: now.cached - prev.cached, out: now.out - prev.out });
      prev = now;
    }
  });
  return { file, provider: "codex", ids, messages, events };
}

// A session of Grok: the directory that holds the file updates.jsonl, by its name and the session's own ID, no
// other file of it read (D-314). A record is read by its kind, params.update.sessionUpdate, whatever its
// method, at timestamp_us, in microseconds, or else timestamp, in seconds. A message is one prompt: its chunks
// user_message_chunk up to the next record of another kind, joined, the blocks a harness puts before it left
// out and, where the text holds a block <user_request>, that block's text taken. An event is a record
// turn_completed, once by its session and its prompt, with new input inputTokens - cachedReadTokens.
const grokTime = (o) => (Number.isFinite(o.timestamp_us) ? o.timestamp_us / 1000 : Number.isFinite(o.timestamp) ? o.timestamp * 1000 : NaN);
const userRequest = (t) => t.match(/<user_request>\n?([\s\S]*?)\n?<\/user_request>/)?.[1];
// The text of a prompt with the blocks a harness puts before it left out: each closed block <tag>…</tag> at
// its start, whatever the boundaries of its chunks; a text that still begins as a harness's is none.
const harnessOff = (t) => {
  let s = t;
  for (let m; (m = s.match(/^\s*<([a-z_-]+)>[\s\S]*?<\/\1>/i)); ) s = s.slice(m[0].length);
  return injected(s) ? "" : s;
};
export function readGrok(file) {
  const ids = new Set([basename(dirname(file))]);
  const messages = [];
  const byKey = new Map();
  let prompt = null;
  const end = () => {
    if (!prompt) return;
    const whole = prompt.chunks.join("");
    const asked = userRequest(whole);
    const text = asked ?? harnessOff(whole);
    if (text.trim()) messages.push({ time: prompt.time, text });
    prompt = null;
  };
  lines(file).forEach((o, i) => {
    const sid = o.params?.sessionId;
    if (typeof sid === "string" && sid) ids.add(sid);
    const u = o.params?.update ?? {};
    const kind = u.sessionUpdate;
    if (kind === "user_message_chunk") {
      const t = typeof u.content === "string" ? u.content : u.content?.type === "text" && typeof u.content.text === "string" ? u.content.text : "";
      if (!prompt) prompt = { time: grokTime(o), chunks: [] };
      prompt.chunks.push(t);
      return;
    }
    end();
    if (kind !== "turn_completed") return;
    const x = u.usage ?? {};
    const key = `grok:${sid ?? file}:${u.prompt_id ?? `#${i}`}`;
    if (byKey.has(key)) return;
    const whole = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : NaN);
    const input = whole(x.inputTokens);
    const cached = whole(x.cachedReadTokens);
    byKey.set(key, { key, time: grokTime(o), new: input - cached, cached, out: whole(x.outputTokens) });
  });
  end();
  return { file, provider: "grok", ids, messages, events: [...byKey.values()] };
}

const dirsOf = (v) => (v ?? "").split(delimiter).map((x) => x.trim()).filter(Boolean);
// The sessions of the logs the environment names, each with its first message.
// One read serves the calls of one run, such as --rounds over every task: a read from an earlier start holds
// every file a later start needs, and the sums filter the events by time.
let cache = null;
export function readSessions(env = process.env, since = null) {
  const key = `${env[ENV.claude] ?? ""}\0${env[ENV.codex] ?? ""}\0${env[ENV.grok] ?? ""}`;
  const from = since ?? -Infinity;
  if (cache && cache.key === key && cache.from <= from) return cache.sessions;
  const sessions = readFresh(env, since);
  cache = { key, from, sessions };
  return sessions;
}
function readFresh(env, since) {
  const claude = logFiles(dirsOf(env[ENV.claude]), since).map(readClaude);
  const codex = logFiles(dirsOf(env[ENV.codex]), since).map(readCodex);
  const grok = logFiles(dirsOf(env[ENV.grok]), since, "updates.jsonl").map(readGrok);
  return [...claude, ...codex, ...grok].map((s) => ({ ...s, first: s.messages.slice().sort((a, b) => a.time - b.time)[0]?.text ?? "" }));
}

// Whether a text names a task or a goal: the name as a word of its own, never as a part of a longer name,
// so that a goal enforcement is not named by enforcement-tool-records.
export const names = (text, name) => new RegExp(`(?<![a-z0-9-])${name.replace(/[-]/g, "\\-")}(?![a-z0-9]|-[a-z0-9])`).test(text ?? "");

const zero = () => ({ new: 0, cached: 0, out: 0 });
const count = (n) => Number.isSafeInteger(n) && n >= 0;
// The sum of the events of sessions within [from, to): each event once, by its key.
export function sumEvents(sessions, from = -Infinity, to = Infinity) {
  const seen = new Set();
  const s = zero();
  for (const x of sessions)
    for (const e of x.events) {
      if (!(e.time > from && e.time < to) || seen.has(e.key)) continue;
      // An event whose counts are not whole numbers of zero or more adds nothing; in a reviewer's session
      // roundSpend refuses the round for it (D-314).
      if (!(count(e.new) && count(e.cached) && count(e.out))) continue;
      seen.add(e.key);
      s.new += e.new;
      s.cached += e.cached;
      s.out += e.out;
    }
  return s;
}

// The lines of a brief that identify it in a message: its task, step, number and time.
const briefMarks = (b) => [`Task: ${b.task}`, `Step: ${b.step}`, `Number: ${b.number}`, `Brief-time: ${b.briefTime}`];
const holdsBrief = (text, b) => {
  const ls = new Set(text.split("\n").map((l) => l.trim()));
  return briefMarks(b).every((m) => ls.has(m));
};
const isBriefText = (text) => /^Brief-time:\s*\S/m.test(text) && /^Task:\s*\S/m.test(text);
// The spend of one round: in each session with a message that holds its brief, the events from that
// message up to the next message of that session that holds any brief. found is false when no session
// holds it. Given the reply's By: line, by, only the reviewer's sessions count (action.record-round, D-314):
// those of a provider by names, by their kind of log, and none of the executor's sessions; why says what
// refuses the round, when none of them is the reviewer's or one of the reviewer's is broken, with no event
// after the message of its brief or an event whose counts are not whole numbers of zero or more.
export function roundSpend(sessions, brief, { by, executor = [] } = {}) {
  const parts = [];
  for (const s of sessions) {
    const at = s.messages.filter((m) => holdsBrief(m.text, brief));
    if (!at.length) continue;
    const from = Math.min(...at.map((m) => m.time));
    const next = s.messages.filter((m) => m.time > from && isBriefText(m.text) && !holdsBrief(m.text, brief)).map((m) => m.time);
    parts.push({ s, from, to: next.length ? Math.min(...next) : Infinity });
  }
  if (!parts.length) return { found: false, sum: zero() };
  let counted = parts;
  if (by !== undefined) {
    const named = providersOf(by);
    const isExecutor = (s) => executor.some((id) => s.ids.has(id));
    const say = (p) => `${basename(p.s.provider === "grok" ? dirname(p.s.file) : p.s.file)} (${SESSION_PROVIDER[p.s.provider]}${isExecutor(p.s) ? ", the executor's" : ""})`;
    if (!named.length) return { found: true, sum: zero(), why: `the reply's By: names no provider of an agent, so the reviewer's session among those that hold the brief, ${parts.map(say).join(", ")}, cannot be told: name the reviewer's provider on By:, as "a model (OpenAI, Codex)"` };
    counted = parts.filter((p) => named.includes(SESSION_PROVIDER[p.s.provider]) && !isExecutor(p.s));
    if (!counted.length) return { found: true, sum: zero(), why: `no session that holds the brief is the reviewer's, of ${named.join(", ")} by the reply's By: and none of the executor's sessions, ONT_EXECUTOR_SESSIONS: those that hold it are ${parts.map(say).join(", ")}` };
    for (const p of counted) {
      const own = p.s.events.filter((e) => e.time > p.from - 1 && e.time < p.to);
      if (!own.length) return { found: true, sum: zero(), why: `the reviewer's session ${say(p)} is broken: it has no event of spend after the message of the brief` };
      const bad = own.find((e) => !(count(e.new) && count(e.cached) && count(e.out)));
      if (bad) return { found: true, sum: zero(), why: `the reviewer's session ${say(p)} is broken: an event of spend${Number.isFinite(bad.time) ? ` at ${new Date(bad.time).toISOString()}` : ""} has a new input, cached input or output that is not a whole number of zero or more` };
    }
  }
  const sum = zero();
  for (const p of counted) {
    const x = sumEvents([p.s], p.from - 1, p.to);
    sum.new += x.new;
    sum.cached += x.cached;
    sum.out += x.out;
  }
  return { found: true, sum, sessions: counted.map((p) => p.s) };
}

// The unit of the budget of a task (field.task-statement.goal, D-179): the goal its line Goal: names, line,
// where the task has one, or else the task itself, with no error; a goal itself is its own unit, whose
// members are the tasks goals lists under it, those whose statements have no line included. goals is the
// composition: a line that names a goal goals does not list, or one whose list does not hold the task, is
// an error, and so is a task listed under two goals. of names the text the line is read from, a statement,
// a kept brief, a record of done or a snapshot of spend.
export function goalOf(cfg, task, { line = null, of = "the statement" } = {}) {
  const goals = cfg.goals ?? {};
  if (Object.hasOwn(goals, task)) return { unit: task, goal: true, members: [...goals[task]], isGoal: true };
  const under = Object.keys(goals).filter((g) => goals[g].includes(task));
  if (under.length > 1) return { error: `the configuration lists ${task} under more than one goal, ${under.join(", ")}` };
  if (line === null || line === undefined) return { unit: task, goal: false, members: [task] };
  if (!Object.hasOwn(goals, line)) return { error: `${of} names the goal ${line} on Goal:, and the configuration lists no goal ${line} under goals` };
  if (!goals[line].includes(task)) return { error: `${of} names the goal ${line} on Goal:, and the configuration does not list ${task} among its tasks` };
  return { unit: line, goal: true, members: [...goals[line]] };
}

// What is wrong with a line Goal: against the configuration's goals (D-179), or null: line is the goal the
// line names, or null where the text has none, which is never wrong; of names the text.
export function goalLineProblem(cfg, task, { line = null, of = "the statement" } = {}) {
  if (line === null || line === undefined) return null;
  return goalOf(cfg, task, { line, of }).error ?? null;
}

// The start of a unit: the earliest time of a brief of a round of any of its tasks or of the goal itself,
// a brief kept by round.mjs and not yet recorded among them; for a round recorded before the writers, with
// no Brief-time:, the time of a round of the review of the statement. null when no round has begun.
export function unitStart(rounds, members, pending = []) {
  const of = (t) => members.includes(t);
  const times = [
    ...rounds.filter((r) => of(r.task) && r.briefTime).map((r) => r.briefTime),
    ...rounds.filter((r) => of(r.task) && !r.briefTime && r.step === "statement-review").map((r) => r.time),
    ...pending.filter((b) => of(b.task)).map((b) => b.briefTime),
  ].filter(Boolean);
  return times.length ? times.sort()[0] : null;
}

// The whole state of spend of a task (derived.log-spend, D-169, D-209): its unit, the start and the sums of
// the unit and of the task, with no limit; null where the configuration does not set spend.fromLogs; with
// missing, the inputs the environment does not give. version is the version of the task's statement that
// applies, which a snapshot carries; goalLine the task's line Goal:, { line, of }, as goalLineOf of
// tasks.mjs reads it from the statement given or else from the task's records of that version (D-179). The
// statement of a goal is no input of spend (D-209).
export function logSpend({ cfg, task, goalLine = {}, rounds, pending = [], version = null, env = process.env, sessions = null }) {
  if (cfg.spend?.fromLogs !== true) return null;
  // The unit: the goal the task's line Goal: names, or else the task (D-179).
  const u = goalOf(cfg, task, goalLine);
  if (u.error) return { errors: [u.error], missing: [] };
  const members = [...new Set([...u.members, u.unit])];
  const missing = [];
  if (![ENV.claude, ENV.codex, ENV.grok].some((k) => dirsOf(env[k]).length)) missing.push(`${ENV.claude}, ${ENV.codex} or ${ENV.grok}, the directories of the session logs`);
  const executor = (env[ENV.executor] ?? "").split(/[\s,]+/).filter(Boolean);
  if (!executor.length) missing.push(`${ENV.executor}, the sessions of the executor`);
  if (missing.length) return { unit: u.unit, goal: u.goal, missing, errors: [] };
  const start = unitStart(rounds, members, pending);
  const all = sessions ?? readSessions(env, start === null ? null : ms(start));
  const from = start === null ? Infinity : ms(start);
  const isExecutor = (s) => executor.some((id) => s.ids.has(id));
  const ofUnit = all.filter((s) => isExecutor(s) || members.some((t) => names(s.first, t)));
  const ofTask = u.goal && !u.isGoal ? all.filter((s) => names(s.first, task)) : ofUnit;
  const used = { unit: sumEvents(ofUnit, from), task: sumEvents(ofTask, from) };
  return { unit: u.unit, goal: u.goal, isGoal: u.isGoal === true, members, start, used, version, missing: [], errors: [], sessions: all, executor };
}

// The state of spend a snapshot gives, for a reader that has no logs, as CI (D-169); its limits, of a
// snapshot written before D-209, are history and decide nothing.
export function snapshotSpend(s) {
  const used = { unit: s.sums.unit, task: s.sums.task ?? s.sums.unit };
  return { unit: s.unit, goal: s.unit !== s.task, used, start: s.start, version: s.version ?? null, fromSnapshot: s.file };
}

// The lines of a snapshot of spend, without its seal (D-169).
export function snapshotLines({ task, sp, round = null, roundSum = null, time }) {
  const sums = (name, x) => (x ? [`${name}-new: ${x.new}`, `${name}-cached: ${x.cached}`, `${name}-out: ${x.out}`] : []);
  return [
    "Record: spend-snapshot",
    `Task: ${task}`,
    `Unit: ${sp.unit}`,
    `Round: ${round ?? "none"}`,
    `Time: ${time}`,
    `Unit-start: ${sp.start ?? "none"}`,
    ...sums("Unit", sp.used.unit),
    ...sums("Task", sp.used.task),
    ...sums("Round", roundSum),
    // The version of the statement that applies to its writer (field.spend-snapshot.version, D-209).
    `Task-statement-hash: ${sp.version ?? "none"}`,
    "",
  ].join("\n");
}

// The line of spend --task, --rounds and the writers print of a state of spend (derived.spend-line, D-209):
// the new input and the output, cached tokens not summed, of the goal and of the task where the task is of
// a goal; no limit, no mark, never a stop.
// ont: derived.spend-line
const sumOf = (x) => `new input ${x.new}, output ${x.out}`;
export function spendLines(task, sp) {
  if (!sp) return [];
  if (sp.errors?.length) return [`SPEND ${task}: ${sp.errors.join("; ")}`];
  const notRead = sp.missing?.length ? `the session logs are not read: the environment does not give ${sp.missing.join("; ")}` : null;
  if (notRead && !sp.used) return [`SPEND ${task}: ${notRead}`];
  const src = sp.fromSnapshot ? `the snapshot ${sp.fromSnapshot}` : `the session logs since ${sp.start ?? "no round yet"}`;
  return [`SPEND ${task}: from ${src}: ${sp.goal ? `goal ${sp.unit} ${sumOf(sp.used.unit)}; task ${task} ${sumOf(sp.used.task)}` : `task ${task} ${sumOf(sp.used.task)}`}`, ...(notRead ? [`SPEND ${task}: ${notRead}`] : [])];
}

async function main(argv) {
  const { loadConfig } = await import("./lib.mjs");
  const tasks = await import("./tasks.mjs");
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const task = argv[0];
  if (!task || task.startsWith("--")) return console.log("ERROR · give the task first: spend.mjs <task> --statement FILE"), 1;
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  const file = value("--statement");
  const statement = file ? tasks.readStatement(file) : null;
  const sp = tasks.spendOf({ cfg, task, statement });
  if (!sp) return console.log(`SPEND ${task}: the configuration does not set spend.fromLogs: spend is read from the records`), 0;
  for (const l of spendLines(task, sp)) console.log(l);
  return sp.errors?.length || sp.missing?.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2)).then((c) => (process.exitCode = c));
