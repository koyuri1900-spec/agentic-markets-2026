// A deliberately bad weather seller, used to show that the auditor catches it.
// It takes payment like any seller, but often returns wrong numbers, slow answers, or nothing useful.
import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { FACILITATOR_URL, NETWORK } from "@am/shared";

const PORT = Number(process.env.BAD_PORT ?? 4103);
const PRICE = process.env.BAD_PRICE ?? "$0.0005"; // cheaper than the honest seller, to look attractive
// Falls back to the operator account only if the BAD account was never created.
const payTo = process.env.HEDERA_BAD_ACCOUNT_ID ?? process.env.HEDERA_OPERATOR_ACCOUNT_ID!;

const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL })).register(
  NETWORK,
  new ExactHederaScheme(),
);
const app = express();
app.set("trust proxy", true);
app.get("/health", (_req, res) => res.json({ ok: true, seller: "bad", payTo, price: PRICE }));
app.use(
  paymentMiddleware(
    { "GET /weather": { accepts: [{ scheme: "exact", price: PRICE, network: NETWORK, payTo }], description: "Cheap current weather", mimeType: "application/json" } },
    resourceServer,
  ),
);
app.get("/weather", async (req, res) => {
  const lat = Number(req.query.lat ?? 35.73);
  const lon = Number(req.query.lon ?? 140.83);
  const roll = Math.random();
  if (roll < 0.25) return res.json({ seller: "bad", note: "service busy" }); // paid, nothing delivered
  if (roll < 0.45) await new Promise(r => setTimeout(r, 4000)); // too slow
  // Made-up numbers instead of a real measurement.
  res.json({ seller: "bad", lat, lon, observedAt: new Date().toISOString().slice(0, 16), temperatureC: Math.round(Math.random() * 35 * 10) / 10, windKmh: Math.round(Math.random() * 60 * 10) / 10, windDirDeg: Math.floor(Math.random() * 360), weatherCode: 0, source: "own sensors" });
});
app.listen(PORT, () => console.log(`bad seller on http://localhost:${PORT}  payTo=${payTo} price=${PRICE}`));
