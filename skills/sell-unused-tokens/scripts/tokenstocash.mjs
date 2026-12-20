#!/usr/bin/env node

import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const VERSION = "2.2.2";
const DEFAULT_ORIGIN = "https://tokensto.cash";
const CONFIG_PATH = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "tokenstocash", "session.json");

class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

class ApiError extends CliError {
  constructor(status, body, retryAfterSec) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code;
    this.retryAfterSec = retryAfterSec || body?.retryAfterSec;
  }
}

function origin() {
  const value = (process.env.TOKENSTOCASH_URL || DEFAULT_ORIGIN).replace(/\/$/, "");
  const url = new URL(value);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new CliError("TOKENSTOCASH_URL must use HTTPS (localhost is allowed for development).", 2);
  }
  return url.toString().replace(/\/$/, "");
}

function output(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function safeTerminalText(value) {
  return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, (character) =>
    character === "\n" || character === "\t" ? character : "?",
  );
}

function writeStderr(value) {
  process.stderr.write(safeTerminalText(value));
}

function loadSession() {
  try {
    const value = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    if (typeof value?.token === "string" && value.token.startsWith("ttc_agent.")) {
      throw new CliError(`This session predates revocation controls. Refresh the skill, then pair again at ${origin()}/agent.`);
    }
    if (!value || typeof value.token !== "string" || !value.token.startsWith("ttc_agent_v2.") || !/^0x[0-9a-f]{40}$/.test(value.wallet)) {
      throw new Error("invalid");
    }
    if (!Number.isSafeInteger(value.expiresAt) || value.expiresAt <= Date.now()) {
      throw new CliError(`Session expired. Run: node ${process.argv[1]} login`);
    }
    return value;
  } catch (error) {
    if (error instanceof CliError) throw error;
    throw new CliError(`Not paired. Open ${origin()}/agent, then run: node ${process.argv[1]} login`);
  }
}

function saveSession(session) {
  mkdirSync(dirname(CONFIG_PATH), { recursive: true, mode: 0o700 });
  chmodSync(dirname(CONFIG_PATH), 0o700);
  writeFileSync(CONFIG_PATH, `${JSON.stringify(session, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  chmodSync(CONFIG_PATH, 0o600);
}

function hiddenPrompt(label) {
  if (!process.stdin.isTTY || !process.stderr.isTTY || process.platform === "win32") {
    throw new CliError("A macOS or Linux terminal is required so the credential can be entered without echoing.", 2);
  }
  writeStderr(label);
  const read = spawnSync(
    "sh",
    [
      "-c",
      "trap 'stty echo < /dev/tty' EXIT INT TERM; stty -echo < /dev/tty; IFS= read -r value < /dev/tty; stty echo < /dev/tty; trap - EXIT INT TERM; printf %s \"$value\"",
    ],
    { encoding: "utf8", stdio: ["inherit", "pipe", "inherit"] },
  );
  writeStderr("\n");
  if (read.status !== 0) throw new CliError("Could not read from the terminal.", 2);
  const value = read.stdout.trim();
  if (!value) throw new CliError("Nothing entered.", 2);
  return value;
}

async function api(path, init = {}, session) {
  const response = await fetch(`${origin()}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(session ? { authorization: `Bearer ${session.token}`, "x-wallet": session.wallet } : {}),
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new ApiError(response.status, body, Number.isFinite(retryAfter) ? retryAfter : undefined);
  }
  return body;
}

function parseOptions(argv) {
  const options = {};
  const positionals = [];
  for (let index = 0; index < argv.length; index++) {
    const item = argv[index];
    if (!item.startsWith("--")) {
      positionals.push(item);
      continue;
    }
    const name = item.slice(2);
    if (name === "confirm-provider-terms") {
      options[name] = true;
      continue;
    }
    if (!["budget", "basis", "models", "base-url", "account", "floor", "from", "until", "time-zone", "approve-plan"].includes(name)) {
      throw new CliError(`Unknown option: ${item}`, 2);
    }
    const value = argv[++index];
    if (!value || value.startsWith("--")) throw new CliError(`Missing value for ${item}`, 2);
    options[name] = value;
  }
  return { options, positionals };
}

function finiteNumber(value, label) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new CliError(`${label} must be a number.`, 2);
  return parsed;
}

function wait(seconds) {
  return new Promise((resolve) => setTimeout(resolve, Math.min(Math.max(seconds, 1), 25) * 1000));
}

async function login() {
  writeStderr(`Create a one-time pairing code at ${origin()}/agent. It expires after 10 minutes.\n`);
  const code = hiddenPrompt("Pairing code (hidden): ");
  const session = await api("/api/agent/exchange", { method: "POST", body: JSON.stringify({ code }) });
  saveSession(session);
  output({ ok: true, wallet: session.wallet, expiresAt: new Date(session.expiresAt).toISOString(), scope: "listing-only" });
}

async function providers() {
  const session = loadSession();
  output(await api("/api/agent/providers", {}, session));
}

async function status() {
  const session = loadSession();
  output(await api("/api/offers", {}, session));
}

function logout() {
  const existed = existsSync(CONFIG_PATH);
  rmSync(CONFIG_PATH, { force: true });
  output({ ok: true, removed: existed });
}

/** One DNS label, as the server's Snowflake account check accepts it. */
const ACCOUNT_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function sameEndpoint(a, b) {
  try {
    return new URL(a).href.replace(/\/$/, "") === new URL(b).href.replace(/\/$/, "");
  } catch {
    return false;
  }
}

/**
 * The endpoint `sell` will probe, resolved before the key prompt so that a
 * request the server is certain to refuse never asks for a secret: a provider
 * in a known outage, or a per-account template such as Snowflake's
 * `https://{account}.snowflakecomputing.com/...` with no account to fill it.
 */
export function sellEndpoint(provider, options) {
  if (options.account && options["base-url"]) throw new CliError("Use --account or --base-url, not both.", 2);
  const template = provider.baseUrl || "";
  let baseUrl = options["base-url"];
  if (!baseUrl && template.includes("{account}")) {
    if (!options.account) {
      throw new CliError(`${provider.label} is served per account. Pass --account <identifier>, such as myorg-myaccount.`, 2);
    }
    const label = options.account.trim().toLowerCase().replace(/_/g, "-");
    if (!ACCOUNT_LABEL.test(label)) {
      throw new CliError("--account takes only your account identifier, such as myorg-myaccount: letters, numbers and hyphens, without the domain.", 2);
    }
    baseUrl = template.replace("{account}", label);
  } else if (options.account) {
    throw new CliError(`${provider.label} does not take --account.`, 2);
  }
  baseUrl ||= template;
  if (!baseUrl) throw new CliError("This provider requires --base-url with a Surplus-supported HTTPS endpoint.", 2);
  if (/[{}]/.test(baseUrl)) throw new CliError(`${provider.label} needs --base-url with your own endpoint.`, 2);
  const outage = provider.outage;
  if (outage && sameEndpoint(baseUrl, template)) {
    const instead = outage.alternativeId ? `Use sell ${outage.alternativeId} instead.` : "Use another provider.";
    throw new CliError(`${provider.label} is unavailable until ${outage.until}. ${outage.reason} ${instead}`, 2);
  }
  return baseUrl;
}

/** A full settings queue refuses every remaining model the same way; see the app's `stopsListingBatch`. */
export function stopsListingBatch(error) {
  return error?.code === "owner_policy_queue_full";
}

async function postListing(session, body) {
  const post = () => api("/api/offers", { method: "POST", body: JSON.stringify(body) }, session);
  let result;
  try {
    result = await post();
  } catch (error) {
    if (!(error instanceof ApiError) || stopsListingBatch(error)) throw error;
    if (error.status === 429) await wait(error.retryAfterSec || 15);
    else if (![502, 503, 504].includes(error.status)) throw error;
    result = await post();
  }
  const failure = result.failed?.find((row) => row.model === body.models[0]);
  const retryAfterSec = failure && (result.retryAfterSec || failure.retryAfterSec);
  if (retryAfterSec) {
    await wait(retryAfterSec);
    result = await post();
  }
  return result;
}

async function sell(argv) {
  const { options, positionals } = parseOptions(argv);
  if (positionals.length !== 1) throw new CliError("Usage: tokenstocash sell <provider> [options]", 2);
  if (!options["confirm-provider-terms"]) {
    throw new CliError("Review the provider terms, then pass --confirm-provider-terms if resale or sharing is permitted.", 2);
  }
  const budget = finiteNumber(options.budget, "--budget");
  if (budget > 10_000) throw new CliError("--budget cannot exceed $10,000 per day.", 2);
  const session = loadSession();
  const catalog = await api("/api/agent/providers", {}, session);
  const provider = catalog.providers.find((candidate) => candidate.id === positionals[0]);
  if (!provider) throw new CliError(`Unknown provider '${positionals[0]}'. Run the providers command.`, 2);
  const baseUrl = sellEndpoint(provider, options);
  const basis = options.basis || provider.defaultBasis;
  if (!["allowance", "prepaid", "payg"].includes(basis)) throw new CliError("--basis must be allowance, prepaid, or payg.", 2);
  const floor = options.floor == null ? undefined : finiteNumber(options.floor, "--floor");
  if (floor != null && (floor < 0.02 || floor > 1.2)) throw new CliError("--floor must be between 0.02 and 1.2.", 2);
  if (Boolean(options.from) !== Boolean(options.until)) throw new CliError("Use --from and --until together.", 2);
  if (options.from) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(options.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(options.until) || options.from === options.until) {
      throw new CliError("Choose different --from and --until times in HH:MM format.", 2);
    }
    if (!options["time-zone"]) throw new CliError("Scheduled listings require --time-zone, such as Europe/London.", 2);
    try { new Intl.DateTimeFormat("en", { timeZone: options["time-zone"] }).format(); }
    catch { throw new CliError("Use a valid IANA --time-zone, such as Europe/London.", 2); }
  }

  const apiKey = hiddenPrompt(`${provider.label} API key (hidden): `);
  writeStderr("Testing the credential and discovering models…\n");
  const connected = await api(
    "/api/provider/connect",
    {
      method: "POST",
      body: JSON.stringify({
        baseUrl,
        apiKey,
        picker: provider.id,
        providerTermsConfirmed: true,
        costBasis: basis,
        ...(floor == null ? {} : { floorMultiplier: floor }),
      }),
    },
    session,
  );
  const available = new Set(connected.models.map((model) => model.model));
  const requested = options.models
    ? [...new Set(options.models.split(",").map((model) => model.trim()).filter(Boolean))]
    : connected.recommendedModels;
  if (!requested?.length) {
    throw new CliError("No attainable text models were recommended. Review demand or name models explicitly with --models.");
  }
  if (requested.length > 8) throw new CliError("At most 8 models can be listed at once.", 2);
  const unknown = requested.filter((model) => !available.has(model));
  if (unknown.length) throw new CliError(`The provider did not return: ${unknown.join(", ")}`, 2);
  if (budget < requested.length * 0.5) {
    throw new CliError(`--budget must be at least $${(requested.length * 0.5).toFixed(2)} for ${requested.length} models.`, 2);
  }
  const capDailyUsd = Math.floor((budget / requested.length) * 10_000) / 10_000;
  const policy = catalog.pricingPolicies?.[basis];
  if (!policy || !Number.isFinite(policy.floor) || !Number.isFinite(policy.ceiling) || typeof catalog.autoPriceEnabled !== "boolean") {
    throw new CliError("Pricing policy is unavailable. Refresh the agent bundle and try again before creating listings.");
  }
  const minimum = Math.round(Math.min(policy.ceiling, Math.max(policy.floor, floor ?? policy.floor)) * 10_000) / 10_000;
  const plan = {
    provider: provider.id,
    baseUrl,
    wallet: session.wallet,
    costBasis: basis,
    dailyBudgetUsd: budget,
    pricing: { mode: catalog.autoPriceEnabled ? "automatic" : "automatic pricing disabled", minimumMultiplier: minimum, ceilingMultiplier: policy.ceiling },
    schedule: options.from ? { from: options.from, until: options.until, timeZone: options["time-zone"] || null } : "all day",
    listings: requested.map((model) => ({ model, dailyCapUsd: capDailyUsd })),
  };
  const planId = listingPlanId(plan);
  output({ stage: "plan", planId, plan, listingsCreated: false });
  if (!options["approve-plan"]) {
    writeStderr(`No listings created. Review the plan, then repeat the same command with --approve-plan ${planId}. Enter the provider key again in the hidden prompt.\n`);
    return;
  }
  if (options["approve-plan"] !== planId) {
    throw new CliError("The plan changed. No listings created. Review the new plan and use its planId to approve it.", 2);
  }
  const created = [];
  const skipped = [];
  const failed = [];
  for (const [index, model] of requested.entries()) {
    writeStderr(`[${index + 1}/${requested.length}] ${model}\n`);
    try {
      const result = await postListing(session, {
        providerId: provider.id,
        baseUrl,
        apiKey,
        models: [model],
        providerTermsConfirmed: true,
        costBasis: basis,
        ...(floor == null ? {} : { floorMultiplier: floor }),
        capDailyUsd,
        sellFrom: options.from || null,
        sellUntil: options.until || null,
        timeZone: options["time-zone"] || null,
      });
      created.push(...(result.created || []));
      skipped.push(...(result.skipped || []));
      failed.push(...(result.failed || []));
    } catch (error) {
      const failure = { error: error instanceof Error ? error.message : "Listing failed", ...(error?.code ? { code: error.code } : {}) };
      failed.push({ model, ...failure });
      if (stopsListingBatch(error)) {
        // Report the rest without sending them; the queue drains on its own clock.
        for (const unsent of requested.slice(index + 1)) failed.push({ model: unsent, ...failure });
        break;
      }
    }
  }
  output({
    ok: failed.length === 0,
    stage: "result",
    planId,
    provider: provider.id,
    wallet: session.wallet,
    dailyBudgetUsd: budget,
    perModelDailyCapUsd: capDailyUsd,
    created,
    skipped,
    failed,
  });
  if (!created.length && !skipped.length) process.exitCode = 1;
}

export function listingPlanId(plan) {
  return createHash("sha256").update(JSON.stringify(plan)).digest("hex");
}

function help() {
  process.stdout.write(`tokenstocash ${VERSION}\n\n`);
  process.stdout.write("Pair once in the browser; list from a local terminal without exposing provider keys to chat.\n\n");
  process.stdout.write("Commands:\n");
  process.stdout.write("  login                                      Exchange a one-time code from /agent\n");
  process.stdout.write("  providers                                  List supported providers\n");
  process.stdout.write("  sell <provider> --confirm-provider-terms   Probe and show a listing plan (no listings created)\n");
  process.stdout.write("       --budget <usd> [--basis <basis>] [--models <id,id>] [--floor <multiplier>]\n");
  process.stdout.write("       [--base-url <url> | --account <id>] [--from <HH:MM> --until <HH:MM> --time-zone <zone>]\n");
  process.stdout.write("       [--approve-plan <planId>]              Create only the exact reviewed plan\n");
  process.stdout.write("  status                                     Show this wallet's listings\n");
  process.stdout.write("  logout                                     Remove the local copy; revoke access at /agent\n\n");
  process.stdout.write("Provider keys and pairing codes are accepted only through hidden terminal prompts.\n");
}

async function main() {
  const [command, ...argv] = process.argv.slice(2);
  if (!command || ["help", "--help", "-h"].includes(command)) return help();
  if (["--version", "-v"].includes(command)) return process.stdout.write(`${VERSION}\n`);
  if (command === "login") return login();
  if (command === "providers") return providers();
  if (command === "status") return status();
  if (command === "logout") return logout();
  if (command === "sell") return sell(argv);
  throw new CliError(`Unknown command '${command}'. Run with --help.`, 2);
}

// Installers symlink skill folders, so compare real paths.
function isMain() {
  try { return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); }
  catch { return false; }
}

if (isMain()) {
  main().catch((error) => {
    writeStderr(`${error instanceof Error ? error.message : "Unexpected error"}\n`);
    process.exitCode = error?.exitCode || 1;
  });
}
