import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const node = (args, cwd = root) => execFileSync(process.execPath, args, { cwd, encoding: "utf8" });
const npm = (args, cwd) => node([process.env.npm_execpath, ...args], cwd);

export function packedConsumer(tarball) {
  const consumer = mkdtempSync(join(tmpdir(), "graphiti-consumer-"));
  const cleanup = () => rmSync(consumer, { recursive: true });
  try {
    let files;
    if (tarball === undefined) {
      const [pack] = JSON.parse(npm(["pack", "--json", "--pack-destination", consumer]));
      tarball = join(consumer, pack.filename);
      files = pack.files;
    }
    writeFileSync(join(consumer, "package.json"), JSON.stringify({ name: "graphiti-smoke-consumer", private: true }));
    npm(["install", "--offline", "--ignore-scripts", "--engine-strict", "--no-audit", "--no-fund", "--no-package-lock",
      tarball], consumer);
    return { consumer, files, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}
