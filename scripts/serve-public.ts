// Runs the whole demo on this PC and publishes it to the internet:
// 1) opens a Cloudflare quick tunnel to the gateway (port 4000)
// 2) if the public URL changed, saves it to .env and rewrites the ENS endpoints (pnpm ens:setup)
// 3) starts every service (same as pnpm dev) with the new PUBLIC_URL
// Keep the window open; closing it stops everything.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const envPath = `${root}.env`;
const cloudflared = process.env.CLOUDFLARED ?? fileURLToPath(new URL("../../tools/cloudflared/cloudflared.exe", import.meta.url));

const tunnel = spawn(cloudflared, ["tunnel", "--no-autoupdate", "--url", "http://localhost:4000"], { stdio: ["ignore", "ignore", "pipe"] });
const url = await new Promise<string>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("tunnel did not start in 60s")), 60_000);
  tunnel.stderr.on("data", (b: Buffer) => {
    const m = b.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m) { clearTimeout(timer); resolve(`${m[0]}/`); }
  });
  tunnel.on("exit", c => reject(new Error(`cloudflared exited (${c})`)));
});
console.log(`public URL: ${url}`);

const env = readFileSync(envPath, "utf8");
const old = env.match(/^PUBLIC_URL=(.*)$/m)?.[1]?.trim();
if (old !== url) {
  writeFileSync(envPath, old === undefined ? `${env.trimEnd()}\nPUBLIC_URL=${url}\n` : env.replace(/^PUBLIC_URL=.*$/m, `PUBLIC_URL=${url}`));
  console.log("URL changed: updating ENS endpoints (about 1 minute)...");
  const r = spawnSync("pnpm", ["--silent", "ens:setup"], { cwd: root, stdio: "inherit", shell: true });
  console.log(r.status === 0 ? "ENS updated." : "ENS update failed (the demo still runs; retry with: pnpm ens:setup)");
}

const dev = spawn("pnpm", ["dev"], { cwd: root, stdio: "inherit", shell: true });
const stop = () => { tunnel.kill(); dev.kill(); process.exit(0); };
process.on("SIGINT", stop);
dev.on("exit", stop);
tunnel.on("exit", () => { console.log("tunnel stopped"); stop(); });
console.log(`\n  Live page (public): ${url}live.html\n  Live page (this PC): http://localhost:4000/live.html\n`);
