#!/usr/bin/env node
// The writer of the owner's approval of a version, of his answer to a gate (D-170) and of his permission to
// publish the work of a goal or of a task (D-260).
//   node tools/ont-check/approve.mjs <task> --statement FILE --question N --kind approval|gate [--round FILE] --english FILE [--config ont.config.json]
//   node tools/ont-check/approve.mjs --kind publish --scope <goal|task> --question N --english FILE [--config ont.config.json]
//   node tools/ont-check/approve.mjs --kind publish --scope <task> --rule-message <id> --order-message <id> [--order-message <id> ...] --repo <owner>/<repo> --statement FILE --english FILE [--config ont.config.json]
// The owner's answer is taken from the registry of questions by the command the environment names,
// ONT_REGISTRY_CMD, run with the number of the question; the repository names no such command. The command
// prints one object of JSON: { "number": N, "question": "<text>", "options": [{ "key": "a", "meaning":
// "approve" | "answer" | "reject" | "defer" }], "answer": { "by": "owner", "date": "YYYY-MM-DD", "option":
// "a" } }, with no answer while the owner has not answered. No record is written when the registry has no
// answer of the owner; when the text of the question does not name the task and, for an approval, the
// first 12 characters of the hash of the version, or, for a gate, the file of the round whose gate it
// closes, which --round gives and is required; or when the option chosen does not approve, for an
// approval, or does not answer, for a gate. Source: is the number of the question, the date of the answer,
// the option chosen and the English translation of the owner's words from --english, marked "translated
// from Russian"; the original stays in the registry. A record of a gate closes the gate of the round it
// names and approves no version (D-260). The record carries the statement's limits and reserve,
// Budget-new-input:, Budget-output: and Budget-reserve:, as done.mjs writes them, so that it is a record of
// the version it names for the limits by version (D-176), and an approval its gate paths, Gate-paths:, the
// lines of its statement, which the guard reads (D-260).
// A permission to publish names no statement: the question names its scope, a goal of the configuration's
// goals or a task, and the option chosen means publish; the record is Record: approval, Kind: publish,
// Scope:, By: owner, Question:, Source: and Time:, with no Statement-hash:. The registry is outside the
// repository and CI does not read it: this writer compares the answer with it when it writes, and the guard
// reads the record's seal, its kind and its scope (D-260).
// ont: action.record-approval, rule.spend-reported, field.owner-approval.kind, field.owner-approval.question, field.owner-approval.round, field.owner-approval.gate-paths, inv.owner-approval-sourced, rule.records-by-tool
// ont: action.record-publication, ent.publish-permission, field.publish-permission.scope, field.publish-permission.question, field.publish-permission.by, field.publish-permission.source, field.publish-permission.time, field.task-statement.gate-paths
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gitEnv, loadConfig } from "./lib.mjs";
import { outsideRecord } from "./manual-runs.mjs";
import { ACCEPT_GOAL, TASK_NAME, ceilingOf } from "./review-rounds.mjs";
import { RELEASE_SCOPE } from "./releases.mjs";
import { writeSealed } from "./seal.mjs";
import { MESSAGE_ID, REPOSITORY, approvalInForce, countedRounds, gatePathsLine, readStatement, readTaskInputs } from "./tasks.mjs";
import { ghApi } from "./merge-gate.mjs";
import { sourcesWrong } from "./sources.mjs";

export const REGISTRY_ENV = "ONT_REGISTRY_CMD";
const MEANS = { approval: ["approve"], gate: ["approve", "answer", "accept"], publish: ["publish"] };
export { ACCEPT_GOAL };

// Whether a text names a name whole: neither a letter, a digit, a hyphen, an underscore nor a dot that goes on with
// a digit or a letter stands right before or after it (field.publish-permission.scope).
export const namesWhole = (text, name) => Boolean(name) && new RegExp(`(?<![\\w-]|\\.(?=\\w))${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-]|\\.\\w)`).test(text);
// Why the registry's answer gives no record, or null (D-170). For a permission to publish, task is its
// scope, and the option chosen means publish, never approve: the answer that starts the work of the same
// scope is no permission to publish it (D-260).
export function answerWrong({ entry, task, hash, kind, round }) {
  if (!entry || typeof entry !== "object") return "the registry gave no question";
  const q = String(entry.question ?? "");
  const a = entry.answer;
  if (!a || a.by !== "owner" || !a.option) return `the registry has no answer of the owner to question ${entry.number ?? "?"}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date ?? "")) return `the answer to question ${entry.number} has no date YYYY-MM-DD`;
  // A release is named by its scope or, a release of the protocol alone, by its tag, v<version>; a scope, a task,
  // a tag and a round are each named whole, never as part of a longer name, so that release-0-2-10 or
  // product-release-0-2-1 names no release-0-2-1 (field.publish-permission.scope, D-260).
  const tagOf = /^release-/.test(task) && RELEASE_SCOPE.test(task) ? `v${task.replace(/^release-/, "").split("-").join(".")}` : null;
  if (!namesWhole(q, task) && !(kind === "publish" && tagOf && namesWhole(q, tagOf))) return kind === "publish" ? `question ${entry.number} does not name the scope ${task}` : `question ${entry.number} does not name the task ${task}`;
  if (kind === "approval" && !namesWhole(q, hash.slice(0, 12))) return `question ${entry.number} does not name version ${hash.slice(0, 12)} of the statement: its answer is about another version, or none`;
  if (kind === "gate" && !namesWhole(q, round)) return `question ${entry.number} does not name the round ${round} whose gate it would close`;
  const option = (entry.options ?? []).find((o) => o.key === a.option);
  if (!option) return `the option ${a.option} chosen is not an option of question ${entry.number}`;
  if (option.meaning === "accept" && kind !== "gate") return `the option ${a.option} chosen is tagged [accept], merge as is, which answers only the gate of a round: it does not ${kind === "approval" ? "approve the version" : "allow to publish"} (D-211)`;
  if (!MEANS[kind].includes(option.meaning)) return `the option ${a.option} chosen means ${option.meaning ?? "nothing the tool reads"}: it does not ${kind === "approval" ? "approve the version" : kind === "publish" ? "allow to publish" : "answer the gate"}`;
  return null;
}

function main(argv) {
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const refuse = (why) => (console.log(`ERROR · no record written: ${why}`), 1);
  if (value("--kind") === "publish") return publish({ argv, value, refuse });
  const task = argv[0];
  if (!task || !TASK_NAME.test(task)) return refuse("give the task first: approve.mjs <task> --statement FILE --question N --kind approval|gate --english FILE");
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (!cfg.reviewRounds || !cfg.taskRecords) return refuse("the configuration names no reviewRounds or no taskRecords");
  const file = value("--statement");
  if (!file || !existsSync(file)) return refuse("give the statement with --statement FILE");
  const statement = readStatement(file);
  // The line Requirement-sources: refused by the forms of the register, as a wrong line Goal: is (D-309).
  if (cfg.sources) statement.wrong.push(...sourcesWrong(cfg, statement, { rounds: readTaskInputs(cfg).rounds }));
  if (statement.wrong.length) return refuse(`the statement's ${statement.wrong.join("; ")}`);
  const n = value("--question");
  if (!/^\d+$/.test(n ?? "")) return refuse("give the number of the question with --question N");
  const kind = value("--kind");
  if (!["approval", "gate"].includes(kind)) return refuse("give --kind approval, --kind gate or --kind publish");
  const roundArg = value("--round");
  if (kind === "gate" && !roundArg) return refuse("an answer to a gate names the round whose gate it closes: give --round FILE");
  const round = roundArg ? basename(roundArg) : null;
  const { rounds } = readTaskInputs(cfg);
  if (round && !rounds.some((r) => r.task === task && r.file === round)) return refuse(`--round ${round} is no record of a round of ${task}`);
  const english = englishOf(value("--english"));
  if (english.why) return refuse(english.why);
  const got = registryEntry(n);
  if (got.why) return refuse(got.why);
  const { entry } = got;
  const why = answerWrong({ entry: { number: Number(n), ...entry }, task, hash: statement.hash, kind, round });
  if (why) return refuse(why);
  // The outcome merge as is, within the owner's words alone (D-211, D-213): a task of the goal enforcement
  // while the configuration lists it there, at the gate of a round of the review of the result at which the
  // ceiling is spent, never before it, after a confirmed condition either.
  // ont: field.owner-approval.outcome
  const accept = entry.options.find((o) => o.key === entry.answer.option)?.meaning === "accept";
  if (accept) {
    const why = acceptWrong({ cfg, task, round, inputs: readTaskInputs(cfg) });
    if (why) return refuse(why);
  }
  const time = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const body = [
    "Record: approval",
    `Kind: ${kind}`,
    `Task: ${task}`,
    `Statement-hash: ${statement.hash}`,
    // The gate paths the version allows its task to change, from its lines Gate-paths: (D-260).
    ...(kind === "approval" ? gatePathsLine(statement.gatePaths) : []),
    "By: owner",
    `Question: ${n}`,
    ...(round ? [`Round: ${round}`] : []),
    ...(accept ? ["Outcome: merge as is"] : []),
    `Source: question ${n}, answered ${entry.answer.date}, option ${entry.answer.option}: "${english.text}" (translated from Russian)`,
    `Time: ${time}`,
    "",
  ].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${time.replace(/[-:]/g, "")}-${task}-${kind === "gate" ? "gate-answer" : "approval"}${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED the owner's ${kind === "gate" ? "answer to the gate of" : "approval of"} ${kind === "gate" ? round : `version ${statement.hash.slice(0, 12)}`} in ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

// Why the outcome merge as is is outside its scope for the gate of round, or null (D-211, D-213).
export function acceptWrong({ cfg, task, round, inputs }) {
  const goal = cfg.goals?.[ACCEPT_GOAL];
  if (!Array.isArray(goal)) return `the option tagged [accept], merge as is, holds within the goal ${ACCEPT_GOAL}, which the configuration no longer lists: the goal has ended (D-211)`;
  if (!goal.includes(task)) return `the option tagged [accept], merge as is, holds only for a task of the goal ${ACCEPT_GOAL}, and ${task} is not listed under it (D-211)`;
  const { rounds } = inputs;
  const r = rounds.find((x) => x.task === task && x.file === round);
  if (!r || r.step !== "result-review") return `the option tagged [accept], merge as is, answers only the gate of a round of the review of the result, and ${round} is not one (D-211)`;
  // The rounds the ceiling is counted over, as the records stood at that round, by the one range every reader
  // of the next round reads: a confirmed condition before it spends no ceiling (D-213, D-215).
  const window = countedRounds({ rounds, done: inputs.records?.done ?? [], approvals: inputs.records?.approvals ?? [], task, upTo: r.time });
  if (!ceilingOf(window).spent) return `the option tagged [accept], merge as is, holds only at the gate of a round at which the ceiling of the review of the result is spent, two full rounds and one narrow or more rounds than that, and at ${round} it is not (${ceilingOf(window).full} full, ${ceilingOf(window).narrow} narrow; D-210, D-211, D-213)`;
  return null;
}

// The English translation of the owner's words, from --english FILE, on one line, held to the rule of
// language of records, or why there is none.
function englishOf(file) {
  if (!file || !existsSync(file)) return { why: "give the English translation of the owner's words with --english FILE" };
  const text = readFileSync(file, "utf8").trim().replace(/\s+/g, " ");
  if (!text) return { why: `${file} is empty` };
  const outside = outsideRecord(text, 1, { latinOnly: true });
  if (outside.length || /"/.test(text)) return { why: `the translation holds what a record may not: ${[...outside, ...(/"/.test(text) ? ["a double quote"] : [])].join("; ")}` };
  return { text };
}

// The registry's entry of question n, by the command of ONT_REGISTRY_CMD, or why there is none.
function registryEntry(n) {
  const cmd = process.env[REGISTRY_ENV];
  if (!cmd) return { why: `the environment gives no ${REGISTRY_ENV}: the command that reads the owner's answer from the registry` };
  const r = spawnSync(`${cmd} ${n}`, { shell: true, encoding: "utf8" });
  if (r.status !== 0) return { why: `the registry's command failed: ${(r.stderr || `exit ${r.status}`).trim().split("\n")[0]}` };
  try {
    return { entry: JSON.parse(r.stdout) };
  } catch {
    return { why: "the registry's command did not print one object of JSON" };
  }
}

// The owner's permission to publish the work of a goal or of a task (ent.publish-permission, D-260), from
// the registry's answer, with no statement: the scope is a goal of the configuration's goals or a task one of
// them lists or a record names.
function publish({ argv, value, refuse }) {
  const cfg = loadConfig(value("--config") ?? "ont.config.json");
  if (!cfg.taskRecords) return refuse("the configuration names no taskRecords");
  if (argv.includes("--rule-message") || argv.includes("--order-message")) return publishByOrder({ cfg, argv, value, refuse });
  if (argv.includes("--statement")) return refuse("a permission to publish names no statement: give --scope <goal|task> alone");
  const scope = value("--scope");
  if (!TASK_NAME.test(scope ?? "")) return refuse("give the goal or the task whose work it allows to publish with --scope <goal|task>");
  const goals = cfg.goals ?? {};
  // A release, release-<major>-<minor>-<patch> of the protocol or product-release-… of a product, is a scope too
  // (field.publish-permission.scope, D-260): its permission allows that release alone.
  const known = RELEASE_SCOPE.test(scope) || Object.hasOwn(goals, scope) || Object.values(goals).some((ts) => (ts ?? []).includes(scope)) || (cfg.reviewRounds && readTaskInputs(cfg).rounds.some((r) => r.task === scope));
  if (!known) return refuse(`${scope} is neither a goal of the configuration's goals nor a task a goal lists or a record names, nor a release, release-<major>-<minor>-<patch> or product-release-<major>-<minor>-<patch>`);
  const n = value("--question");
  if (!/^\d+$/.test(n ?? "")) return refuse("give the number of the question with --question N");
  const english = englishOf(value("--english"));
  if (english.why) return refuse(english.why);
  const got = registryEntry(n);
  if (got.why) return refuse(got.why);
  const { entry } = got;
  const why = answerWrong({ entry: { number: Number(n), ...entry }, task: scope, hash: "", kind: "publish", round: null });
  if (why) return refuse(why);
  const time = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const body = [
    "Record: approval",
    "Kind: publish",
    `Scope: ${scope}`,
    "By: owner",
    `Question: ${n}`,
    `Source: question ${n}, answered ${entry.answer.date}, option ${entry.answer.option}: "${english.text}" (translated from Russian)`,
    `Time: ${time}`,
    "",
  ].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${time.replace(/[-:]/g, "")}-${scope}-publish${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED the owner's permission to publish the work of ${scope} in ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

// The owner's permission to publish one task by his order under his standing rule (D-314,
// field.publish-permission.origin): his two messages and the conditions of his rule, each confirmed when the
// record is written, by the registry's command, GitHub and the approved statement; no Question:, so that the
// record claims no answer of his. The registry's command, run with "message <id>", prints { "id", "by":
// "owner", "date": "YYYY-MM-DD", "rule": "merge-after-acceptance-no-public-site" or null }, the mark given
// only to a message that holds the owner's standing rule; run with "site <owner>/<repo>", it prints {
// "repo": "<owner>/<repo>", "publicSite": null or the address of an open site }, null only when no open
// public site is proved. The order of the dates of the rule and of the order is not checked: an order may come
// first. The order is one message or several of one conversation, --order-message once for each, in the order of
// their times; "message <id>" then also prints "time" (an ISO time) and "conversation" (an ID), whatever the
// medium, typed or a transcript of the owner's voice (D-315). When the approved version does not name every order
// message whole, the command run with "order <owner>/<repo> <task>" prints { "repository", "task",
// "statementHash": the full SHA-256 of the version, "messages": [the IDs, in order], "reviewer" }, the binding
// it keeps and checked against the source of the messages, with the verdict of the reviewer who found an
// unambiguous order of that task, never a phrase of consent alone; Binding: says statement or registry.
// ont: action.record-publication, field.publish-permission.origin, field.publish-permission.rule-message, field.publish-permission.order-message, field.publish-permission.site, field.publish-permission.repository, field.publish-permission.binding
export const STANDING_RULE = "merge-after-acceptance-no-public-site";
// The GitHub repository of a remote's address, <owner>/<repo>, or null.
export const repoOfRemote = (url) => String(url ?? "").trim().match(/github\.com[:/]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/)?.[1] ?? null;
function publishByOrder({ cfg, argv, value, refuse }) {
  const scope = value("--scope");
  if (!TASK_NAME.test(scope ?? "")) return refuse("give the task whose work it allows to publish with --scope <task>");
  if (argv.includes("--question")) return refuse("a permission of the origin order is no answer to a question: give --rule-message and --order-message, or --question alone");
  const goals = cfg.goals ?? {};
  if (RELEASE_SCOPE.test(scope)) return refuse(`a permission of the origin order covers one task, never the release ${scope}`);
  if (Object.hasOwn(goals, scope)) return refuse(`a permission of the origin order covers one task, never the goal ${scope}`);
  const inputs = cfg.reviewRounds ? readTaskInputs(cfg) : null;
  const known = Object.values(goals).some((ts) => (ts ?? []).includes(scope)) || inputs?.rounds.some((r) => r.task === scope);
  if (!known) return refuse(`${scope} is no task a goal of the configuration's goals lists or a record names`);
  const [rule, repo] = ["--rule-message", "--repo"].map(value);
  // The order is one message or several of one conversation, in the order of their times (D-315).
  const orders = argv.flatMap((a, i) => (a === "--order-message" ? [argv[i + 1] ?? ""] : []));
  if (!MESSAGE_ID.test(rule ?? "")) return refuse("give the ID of the owner's message that holds his standing rule with --rule-message <id>");
  if (orders.length === 0 || orders.some((o) => !MESSAGE_ID.test(o))) return refuse("give the ID of each of the owner's messages that order the task with --order-message <id>");
  if (orders.includes(rule)) return refuse("the rule message and the order message are the same message: the proof is two messages");
  if (new Set(orders).size !== orders.length) return refuse("an order message is given twice");
  if (!REPOSITORY.test(repo ?? "")) return refuse("give the repository whose task it is with --repo <owner>/<repo>");
  // The repository checked is the working copy's, so that another private repository with no site proves nothing.
  const remote = spawnSync("git", ["-C", dirname(cfg.file), "remote", "get-url", "origin"], { encoding: "utf8", env: gitEnv() });
  const own = remote.status === 0 ? repoOfRemote(remote.stdout) : null;
  if (!own) return refuse("the working copy has no remote origin on GitHub: the repository of the task is not known");
  if (own.toLowerCase() !== repo.toLowerCase()) return refuse(`--repo ${repo} is not the repository of the working copy, ${own}`);
  // The version of the task's statement approved in force names the order, which its reviewer compared it with.
  const file = value("--statement");
  if (!file || !existsSync(file)) return refuse("give the task's statement, the version approved in force, with --statement FILE");
  const statement = readStatement(file);
  const inForce = inputs ? approvalInForce(inputs.rounds, scope, null, inputs.records.approvals) : null;
  if (!inForce?.hash) return refuse(`no version of the statement of ${scope} is approved in force`);
  if (inForce.hash !== statement.hash) return refuse(`${file} is version ${statement.hash.slice(0, 12)}, not version ${inForce.hash.slice(0, 12)} of ${scope}, which is approved in force`);
  // The approved version names every order message whole, or the registry binds them to the task (D-315).
  const text = readFileSync(file, "utf8");
  const unnamed = orders.filter((o) => !namesWhole(text, o));
  let binding = "statement";
  if (unnamed.length > 0) {
    const got = registryEntry(`order '${repo.replace(/'/g, "")}' '${scope}'`);
    if (got.why) return refuse(`the approved statement of ${scope} does not name the order message ${unnamed.join(", ")}, and the registry gives no binding of the order: ${got.why}`);
    const b = got.entry;
    if (!b || typeof b !== "object") return refuse(`the approved statement of ${scope} does not name the order message ${unnamed.join(", ")}, and the registry gives no binding of the order`);
    if (String(b.repository ?? "").toLowerCase() !== repo.toLowerCase()) return refuse(`the registry's binding of the order is of the repository ${b.repository}, not ${repo}`);
    if (b.task !== scope) return refuse(`the registry's binding of the order is of the task ${b.task}, not ${scope}`);
    if (b.statementHash !== inForce.hash) return refuse(`the registry's binding of the order is of the version ${String(b.statementHash ?? "(none)").slice(0, 12)}, not the whole hash of version ${inForce.hash.slice(0, 12)} approved in force`);
    if (!Array.isArray(b.messages) || b.messages.join(",") !== orders.join(",")) return refuse(`the registry's binding of the order names the messages ${Array.isArray(b.messages) ? b.messages.join(", ") : "(none)"}, not ${orders.join(", ")} in that order`);
    if (typeof b.reviewer !== "string" || !b.reviewer.trim()) return refuse("the registry's binding of the order names no reviewer who compared the messages with the task");
    binding = "registry";
  }
  const english = englishOf(value("--english"));
  if (english.why) return refuse(english.why);
  const messages = { order: [] };
  for (const [what, id] of [["rule", rule], ...orders.map((o) => ["order", o])]) {
    const got = registryEntry(`message '${id.replace(/'/g, "")}'`);
    if (got.why) return refuse(got.why);
    const m = got.entry;
    if (!m || typeof m !== "object" || m.id !== id) return refuse(`the registry gave no message ${id}`);
    if (m.by !== "owner") return refuse(`the registry does not give message ${id} as the owner's`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date ?? "")) return refuse(`the registry gives message ${id} with no date YYYY-MM-DD`);
    if (what === "rule" && m.rule !== STANDING_RULE) return refuse(`the registry does not mark message ${id} as the owner's standing rule of the merge after acceptance in a project with no open public site`);
    if (what === "rule") messages.rule = m;
    else messages.order.push(m);
  }
  if (orders.length > 1) {
    const [first] = messages.order;
    if (messages.order.some((m) => typeof m.conversation !== "string" || !m.conversation || Number.isNaN(Date.parse(m.time ?? "")))) return refuse("the registry gives an order message with no conversation or no time: the messages of one order are of one conversation in the order of their times");
    if (messages.order.some((m) => m.conversation !== first.conversation)) return refuse("the order messages are of more than one conversation");
    if (messages.order.some((m, i) => i > 0 && !(Date.parse(m.time) > Date.parse(messages.order[i - 1].time)))) return refuse("the order messages are not given in the order of their times");
  }
  const site = registryEntry(`site '${repo.replace(/'/g, "")}'`);
  if (site.why) return refuse(site.why);
  if (!site.entry || typeof site.entry !== "object" || String(site.entry.repo ?? "").toLowerCase() !== repo.toLowerCase()) return refuse(`the registry gave no answer of site for ${repo}`);
  if (site.entry.publicSite !== null) return refuse(`the registry does not answer that ${repo} has no open public site${site.entry.publicSite ? `: ${site.entry.publicSite}` : ""}`);
  let gh;
  try {
    gh = ghApi(`repos/${repo}`);
  } catch (e) {
    return refuse(`GitHub did not answer whether ${repo} is private: ${e.message}`);
  }
  if (gh?.private !== true) return refuse(`GitHub does not answer that ${repo} is private`);
  const time = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const body = [
    "Record: approval",
    "Kind: publish",
    "Origin: order",
    `Scope: ${scope}`,
    "By: owner",
    `Rule-message: ${rule}`,
    `Order-message: ${orders.join(", ")}`,
    `Binding: ${binding}`,
    "Site: none",
    `Repository: ${repo}`,
    `Source: the owner's standing rule, message ${rule} of ${messages.rule.date}, and his order of the task, ${messages.order.length > 1 ? "messages" : "message"} ${messages.order.map((m) => `${m.id} of ${m.date}`).join(", ")}: "${english.text}" (translated)`,
    `Time: ${time}`,
    "",
  ].join("\n");
  const name = writeSealed(cfg.taskRecords.dir, (i) => `${time.replace(/[-:]/g, "")}-${scope}-publish${i > 1 ? `-${i}` : ""}.md`, body);
  console.log(`RECORDED the owner's permission to publish the work of ${scope} by his order in ${relative(process.cwd(), join(cfg.taskRecords.dir, name))}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
