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

// Claude Code reads .mcp.json and Cursor plugins read mcp.json, so both exist with one content.
const servers = json(".mcp.json").mcpServers;
assert.deepEqual(json("mcp.json").mcpServers, servers, "mcp.json matches .mcp.json");
assert.deepEqual(servers, { "tokensto-cash": { type: "http", url: endpoint } }, ".mcp.json points at the endpoint");

const plugin = json(".cursor-plugin/plugin.json");
for (const key of ["logo", "skills", "mcpServers"]) {
  assert.ok(existsSync(join(root, plugin[key])), `.cursor-plugin/plugin.json: ${key} exists`);
}

const readme = read("README.md");
const links = [...readme.matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g)].map((match) => match[1] ?? match[2]);
for (const link of links.filter((value) => !/^(?:https?:|mailto:|#)/.test(value))) {
  assert.ok(existsSync(join(root, link)), `README.md: ${link} exists`);
}
for (const [url] of readme.matchAll(/https:\/\/tokensto\.cash\/mcp[\w/.-]*/g)) {
  assert.equal(url, endpoint, `README.md: ${url} is the endpoint`);
}
for (const [, block] of readme.matchAll(/```json\n([\s\S]*?)```/g)) JSON.parse(block);

const skill = "skills/sell-unused-tokens";
const cli = (...args) => spawnSync(process.execPath, [join(root, skill, "scripts/tokenstocash.mjs"), ...args], { encoding: "utf8" });
const version = read(`${skill}/SKILL.md`).match(/^ {2}version: "([^"]+)"$/m)?.[1];
assert.equal(cli("--version").stdout.trim(), version, "the CLI reports the version in SKILL.md");
const help = cli("--help");
assert.equal(help.status, 0, "the CLI prints its help");
for (const [, command] of read(`${skill}/SKILL.md`).matchAll(/node "\$CLI" ([a-z]+)/g)) {
  assert.ok(new RegExp(`^ {2}${command}\\b`, "m").test(help.stdout), `the CLI has the ${command} command that SKILL.md uses`);
}

console.log(`ok: 4 manifests, ${links.length} README links and images, seller CLI ${version}`);
