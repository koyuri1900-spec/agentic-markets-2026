// Production entry (used on the hosting service): starts every service behind the one gateway,
// and lets the auditor work on its own — one audit round every AUDIT_EVERY_MIN minutes.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

await import("./dev.ts");

const every = Number(process.env.AUDIT_EVERY_MIN ?? 0);
if (every > 0) {
  const script = fileURLToPath(new URL("../packages/auditor/src/run-audit.ts", import.meta.url));
  const round = () => {
    const p = spawn(process.execPath, ["--import", "tsx", script, "1"], { env: process.env, stdio: "inherit" });
    p.on("exit", code => console.log(`[auto-audit] round finished (exit ${code})`));
  };
  setTimeout(round, 60_000); // first round shortly after start
  setInterval(round, every * 60_000);
  console.log(`[auto-audit] one round every ${every} min`);
}
