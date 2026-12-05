// Runs the whole demo on this PC and publishes it to the internet:
// 1) starts every service at once (same as pnpm dev), so the page on this PC works immediately
// 2) opens a Cloudflare quick tunnel to the gateway (port 4000); retries every 2 minutes if Cloudflare refuses
// 3) if the public URL changed, saves it to .env and rewrites the ENS endpoints (pnpm ens:setup)
// Keep the window open; closing it stops everything.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const envPath = `${root}.env`;
const cloudflared = process.env.CLOUDFLARED ?? fileURLToPath(new URL("../../tools/cloudflared/cloudflared.exe", import.meta.url));

const dev = spawn("pnpm", ["dev"], { cwd: root, stdio: "inherit", shell: true });
let tunnel: ChildProcess | undefined;
const stop = () => { tunnel?.kill(); dev.kill(); process.exit(0); };
process.on("SIGINT", stop);
dev.on("exit", stop);
console.log("\n  Live page (this PC): http://localhost:4000/live.html\n");

function openTunnel(): Promise<string> {
  return new Promise((resolve, reject) => {
    const t = spawn(cloudflared, ["tunnel", "--no-autoupdate", "--url", "http://localhost:4000"], { stdio: ["ignore", "ignore", "pipe"] });
    let log = "";
    const timer = setTimeout(() => { t.kill(); reject(new Error("no URL within 60s")); }, 60_000);
    t.stderr!.on("data", (b: Buffer) => {
      log += b.toString();
      const m = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m) { clearTimeout(timer); tunnel = t; resolve(`${m[0]}/`); }
    });
    t.on("exit", c => { clearTimeout(timer); if (tunnel === t) { console.log("tunnel stopped; reopening in 2 minutes"); tunnel = undefined; setTimeout(publish, 120_000); } else reject(new Error(/429/.test(log) ? "Cloudflare is rate-limiting new tunnels (429)" : `cloudflared exited (${c})`)); });
  });
}

async function publish() {
  try {
    const url = await openTunnel();
    const env = readFileSync(envPath, "utf8");
    const old = env.match(/^PUBLIC_URL=(.*)$/m)?.[1]?.trim();
    if (old !== url) {
      writeFileSync(envPath, old === undefined ? `${env.trimEnd()}\nPUBLIC_URL=${url}\n` : env.replace(/^PUBLIC_URL=.*$/m, `PUBLIC_URL=${url}`));
      console.log("public URL changed: updating ENS endpoints (about 1 minute)...");
      const r = spawnSync("pnpm", ["--silent", "ens:setup"], { cwd: root, stdio: "inherit", shell: true });
      console.log(r.status === 0 ? "ENS updated." : "ENS update failed (retry later with: pnpm ens:setup)");
    }
    console.log(`\n  Live page (public): ${url}live.html\n`);
  } catch (e) {
    console.log(`public tunnel not available yet: ${(e as Error).message}. Retrying in 2 minutes. (The page on this PC works meanwhile.)`);
    setTimeout(publish, 120_000);
  }
}
publish();
