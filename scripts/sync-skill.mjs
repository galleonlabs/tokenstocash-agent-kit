// Replaces skills/sell-unused-tokens with the published bundle, byte for byte.
// Anything else in that folder is deleted.
// Usage: node scripts/sync-skill.mjs [--check]
//   --check  change nothing; exit 1 when this checkout differs from the live bundle
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const name = "sell-unused-tokens";
const origin = "https://tokensto.cash";
const bundle = new URL("/.well-known/agent-skills/", origin);
const folder = fileURLToPath(new URL(`../skills/${name}`, import.meta.url));
const [option, ...rest] = process.argv.slice(2);
const check = option === "--check";
if (rest.length || (option && !check)) throw new Error("Usage: node scripts/sync-skill.mjs [--check]");

async function download(path) {
  const response = await fetch(new URL(path, bundle), { signal: AbortSignal.timeout(30_000) });
  if (!response.ok || new URL(response.url).origin !== origin) {
    throw new Error(`Download failed for ${path} (HTTP ${response.status} from ${response.url})`);
  }
  return Buffer.from(await response.arrayBuffer());
}

// The published file list becomes local paths, so accept plain relative names only.
function isSafePath(file) {
  return typeof file === "string" && /^[\w.-]+(?:\/[\w.-]+)*$/.test(file) &&
    !file.split("/").some((part) => part === "." || part === "..");
}

const index = JSON.parse(await download("index.json"));
const files = index.skills?.find((skill) => skill.name === name)?.files;
if (!Array.isArray(files) || !files.includes("SKILL.md") || !files.every(isSafePath)) {
  throw new Error(`The published index has no usable file list for ${name}.`);
}

const published = new Map(await Promise.all(files.map(async (file) => [file, await download(`${name}/${file}`)])));
const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch((error) => {
  if (error.code === "ENOENT") return []; // first run
  throw error;
});
const local = new Map(entries.filter((entry) => !entry.isDirectory())
  .map((entry) => [relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"), entry]));

const cli = "scripts/tokenstocash.mjs";
const removed = [...local.keys()].filter((file) => !published.has(file));
const changed = [];
for (const [file, bytes] of published) {
  // A symbolic link counts as a difference even when it points at the same bytes.
  const same = local.get(file)?.isFile() && (await readFile(join(folder, file))).equals(bytes);
  if (!same || (file === cli && process.platform !== "win32" && !((await stat(join(folder, file))).mode & 0o100))) {
    changed.push(file);
  }
}

if (!changed.length && !removed.length) {
  console.log(`${name}: ${published.size} files match the live bundle byte for byte.`);
} else if (check) {
  for (const file of changed) console.error(`differs from the live bundle: ${file}`);
  for (const file of removed) console.error(`not in the live bundle: ${file}`);
  console.error("Run node scripts/sync-skill.mjs and commit the result.");
  process.exitCode = 1;
} else {
  await rm(folder, { recursive: true, force: true });
  for (const [file, bytes] of published) {
    await mkdir(dirname(join(folder, file)), { recursive: true });
    await writeFile(join(folder, file), bytes, { mode: file === cli ? 0o755 : 0o644 });
  }
  for (const file of changed) console.log(`updated ${file}`);
  for (const file of removed) console.log(`removed ${file}`);
}
