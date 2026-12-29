// Offline checks: the manifests agree, local links resolve and the bundled CLI starts.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const json = (path) => JSON.parse(read(path));

const { remotes, websiteUrl } = json("server.json");
assert.equal(remotes.length, 1, "server.json lists one remote");
const endpoint = remotes[0].url;
assert.equal(endpoint, `${websiteUrl}/mcp`, "server.json: the remote is the site's MCP endpoint");

// Claude Code reads .mcp.json and Grok Build (formerly Cursor) plugins read mcp.json, so both exist with one content.
const servers = json(".mcp.json").mcpServers;
assert.deepEqual(json("mcp.json").mcpServers, servers, "mcp.json matches .mcp.json");
assert.deepEqual(servers, { "tokensto-cash": { type: "http", url: endpoint } }, ".mcp.json points at the endpoint");

const plugin = json(".cursor-plugin/plugin.json");
for (const path of [plugin.logo, plugin.skills, plugin.mcpServers].filter(Boolean)) {
  assert.ok(existsSync(join(root, path)), `.cursor-plugin/plugin.json: ${path} exists`);
}

const readme = read("README.md");
const links = [...readme.matchAll(/\]\(([^)\s#?]+)|(?:href|src|srcset)="([^"#?]+)/g)]
  .map((match) => match[1] ?? match[2]).filter((link) => !/^[a-z]+:/i.test(link));
for (const link of links) assert.ok(existsSync(join(root, link)), `README.md: ${link} exists`);

const commands = [...readme.matchAll(/^\w+ mcp add .*?(\S+:\/\/\S+)$/gm)];
const snippets = [...readme.matchAll(/```json\n([\s\S]*?)```/g)].map(([, block]) => JSON.parse(block));
assert.equal(commands.length, 2, "README.md: one install command each for Claude Code and Codex, ending in its URL");
assert.equal(snippets.length, 2, "README.md: two JSON install snippets");
for (const [command, url] of commands) assert.equal(url, endpoint, `README.md: ${command}`);
for (const { mcpServers } of snippets) {
  assert.equal(mcpServers?.["tokensto-cash"]?.url, endpoint, "README.md: each JSON snippet points at the endpoint");
}

const skill = "skills/sell-unused-tokens";
const cli = (...args) => spawnSync(process.execPath, [join(root, skill, "scripts/tokenstocash.mjs"), ...args], { encoding: "utf8" });
const version = read(`${skill}/SKILL.md`).match(/^ {2}version: "([^"]+)"$/m)?.[1];
assert.equal(cli("--version").stdout.trim(), version, "the CLI reports the version in SKILL.md");
assert.equal(json("package.json").version, version, "package.json carries the CLI's version");
assert.ok(existsSync(join(root, json("package.json").bin.tokenstocash)), "package.json: the command exists");
const help = cli("--help");
assert.equal(help.status, 0, "the CLI prints its help");
const used = [...read(`${skill}/SKILL.md`).matchAll(/\bttc ([a-z]+)/g)];
assert.ok(used.length, "SKILL.md: CLI commands found");
for (const [, command] of used) {
  assert.ok(new RegExp(`^ {2}${command}\\b`, "m").test(help.stdout), `the CLI has the ${command} command that SKILL.md uses`);
}

console.log(`ok: 4 manifests, ${links.length} local README links, ${commands.length + snippets.length} install steps, seller CLI ${version}`);
