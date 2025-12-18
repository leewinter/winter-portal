import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";

const functions = [
  { name: "events-publish", entry: "packages/functions/src/events/publish.ts" },
  { name: "events-list", entry: "packages/functions/src/events/list.ts" },
  { name: "events-dispatcher", entry: "packages/functions/src/events/dispatcher.ts" },
  { name: "auth-service", entry: "packages/functions/src/auth/server.ts" },
];

const outRoot = path.resolve("infra", "artifacts");

async function main() {
  await rm(outRoot, { recursive: true, force: true });
  for (const fn of functions) {
    const outDir = path.join(outRoot, fn.name);
    await mkdir(outDir, { recursive: true });
    await build({
      entryPoints: [path.resolve(fn.entry)],
      bundle: true,
      platform: "node",
      target: "node20",
      format: "cjs",
      outfile: path.join(outDir, "index.js"),
      sourcemap: false,
      logLevel: "info",
    });
  }
  console.log(`Bundled ${functions.length} Lambda functions to ${outRoot}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
