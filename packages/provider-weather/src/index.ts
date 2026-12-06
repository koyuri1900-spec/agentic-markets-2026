// Weather seller agent: sells current marine-weather data per request via x402 (USDC on Hedera testnet).
// Data source: Open-Meteo (free tier, non-commercial hackathon demo; attribution: open-meteo.com, CC BY 4.0).
import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { FACILITATOR_URL, NETWORK, need } from "@am/shared";

const PORT = Number(process.env.WEATHER_PORT ?? 4101);
const PRICE = process.env.WEATHER_PRICE ?? "$0.001";
const payTo = need("HEDERA_WEATHER_ACCOUNT_ID");

const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL })).register(
  NETWORK,
  new ExactHederaScheme(),
);

const app = express();
app.set("trust proxy", true);
app.get("/health", (_req, res) => res.json({ ok: true, seller: "weather", payTo, price: PRICE }));
app.use(
  paymentMiddleware(
    {
      "GET /weather": {
        accepts: [{ scheme: "exact", price: PRICE, network: NETWORK, payTo }],
        description: "Current temperature, wind and weather at a location (Open-Meteo)",
        mimeType: "application/json",
      },
    },
    resourceServer,
  ),
);

app.get("/weather", async (req, res) => {
  const lat = Number(req.query.lat ?? 35.73); // default: Choshi port
  const lon = Number(req.query.lon ?? 140.83);
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,wind_direction_10m,weather_code&timezone=Asia%2FTokyo`;
  const r = await fetch(url);
  if (!r.ok) return res.status(502).json({ error: "upstream unavailable" });
  const d = (await r.json()) as { current: Record<string, number | string> };
  res.json({ seller: "weather", lat, lon, observedAt: d.current.time, temperatureC: d.current.temperature_2m, windKmh: d.current.wind_speed_10m, windDirDeg: d.current.wind_direction_10m, weatherCode: d.current.weather_code, source: "open-meteo.com" });
});

app.listen(PORT, () => console.log(`weather seller on http://localhost:${PORT}  payTo=${payTo} price=${PRICE}`));
