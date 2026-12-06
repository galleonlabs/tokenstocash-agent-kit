import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const name = "sell-unused-tokens";
const folder = `skills/${name}`;
const origin = "https://tokensto.cash";
const bundle = new URL("/.well-known/agent-skills/", origin);

async function download(path) {
  const response = await fetch(new URL(path, bundle), { signal: AbortSignal.timeout(30_000) });
  if (!response.ok || new URL(response.url).origin !== origin) {
    throw new Error(`Download failed for ${path} (HTTP ${response.status})`);
  }
  return response;
}

const manifest = await (await download("index.json")).json();
const files = manifest.skills.find((skill) => skill.name === name)?.files;
const committedFiles = execFileSync("git", ["ls-tree", "-r", "--name-only", "-z", "HEAD", folder], {
  cwd: root,
  encoding: "utf8",
}).split("\0").filter(Boolean).sort();

if (committedFiles.length === 0 || !Array.isArray(files) ||
    files.length !== committedFiles.length ||
    files.some((file) => typeof file !== "string" || !/^[\w.-]+(?:\/[\w.-]+)*$/.test(file) ||
      file.split("/").some((part) => part === "." || part === "..")) ||
    files.map((file) => `${folder}/${file}`).sort().some((path, index) => path !== committedFiles[index])) {
  throw new Error(`Published ${name} file list differs from the committed copy.`);
}

const downloads = await Promise.all(files.map(async (file) => {
  const path = `${folder}/${file}`;
  const bytes = Buffer.from(await (await download(`${name}/${file}`)).arrayBuffer());
  const committed = execFileSync("git", ["show", `HEAD:${path}`], { cwd: root });
  if (!bytes.equals(committed)) {
    throw new Error(`Published bytes differ from the committed copy: ${path}`);
  }
  return { path: join(root, path), bytes };
}));

for (const { path, bytes } of downloads) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}
console.log(`Synced ${name}: ${downloads.length} files match the committed copy byte for byte.`);
