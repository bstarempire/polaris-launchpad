import { spawn } from "node:child_process";
import net from "node:net";

const host = "127.0.0.1";
const preferred = Number(process.env.PORT || 3000);

function portAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, host);
  });
}

const port = await (async () => {
  for (let candidate = preferred; candidate < preferred + 20; candidate++) {
    if (await portAvailable(candidate)) return candidate;
  }
  throw new Error(`No available local port from ${preferred}`);
})();

const child = spawn(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "dev", "--", "-H", host, "-p", String(port)], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(port) },
  stdio: "inherit",
  shell: true,
});

process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
child.on("exit", (code) => process.exit(code ?? 0));
