import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const require = createRequire(import.meta.url);
const prismaCli = require.resolve("prisma/build/index.js");
const args = process.argv.slice(2);
const env = { ...process.env };

if (args[0] === "validate" || args[0] === "generate") {
  const localSchemaUrl = "postgresql://127.0.0.1:5432/polaris?schema=public";
  env.DATABASE_URL ||= localSchemaUrl;
  env.DIRECT_URL ||= env.DATABASE_URL;
}

const result = spawnSync(
  process.execPath,
  [prismaCli, ...args],
  { env, stdio: "inherit" },
);

if (result.error) {
  console.error(`Could not start Prisma: ${result.error.message}`);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
