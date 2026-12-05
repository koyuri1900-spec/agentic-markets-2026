// Deterministic grading rules. No AI is involved in deciding pass/fail.
export type CheckResult = { name: string; pass: boolean; detail: string };

// latency includes ~2.5s of x402 settlement on Hedera
// The reference is an official ground observation, while sellers may use weather models, so honest
// sellers can differ a little: the tolerances allow for that, but not for made-up numbers.
export const LIMITS = { latencyMs: 5000, tempToleranceC: 3.0, windToleranceKmh: 12 };

type Weather = { temperatureC?: unknown; windKmh?: unknown; observedAt?: unknown };

/** Independent reference: the official observation of the Japan Meteorological Agency (AMeDAS),
 *  from the station nearest to the requested point. Falls back to Open-Meteo only if JMA is unreachable. */
export type Reference = { temperatureC: number; windKmh: number; source: string; station?: string; observedAt?: string };

type Station = { kjName: string; enName: string; lat: [number, number]; lon: [number, number]; elems: string };
let stations: Record<string, Station> | undefined;
const JMA = "https://www.jma.go.jp/bosai/amedas";

async function nearestStation(lat: number, lon: number) {
  stations ??= (await (await fetch(`${JMA}/const/amedastable.json`)).json()) as Record<string, Station>;
  let best: [string, Station, number] | undefined;
  for (const [id, st] of Object.entries(stations)) {
    if (st.elems[0] !== "1" || st.elems[2] !== "1") continue; // needs temperature and wind
    const d = Math.hypot(st.lat[0] + st.lat[1] / 60 - lat, (st.lon[0] + st.lon[1] / 60 - lon) * Math.cos((lat * Math.PI) / 180));
    if (!best || d < best[2]) best = [id, st, d];
  }
  return best!;
}

export async function referenceWeather(lat: number, lon: number): Promise<Reference> {
  try {
    const [id, st] = await nearestStation(lat, lon);
    const latest = (await (await fetch(`${JMA}/data/latest_time.txt`)).text()).trim(); // e.g. 2026-12-06T00:40:00+09:00
    const stamp = latest.slice(0, 19).replace(/[-:T]/g, "");
    const obs = ((await (await fetch(`${JMA}/data/map/${stamp}.json`)).json()) as Record<string, { temp?: [number, number]; wind?: [number, number] }>)[id];
    if (!obs?.temp || !obs?.wind) throw new Error("no observation");
    return { temperatureC: obs.temp[0], windKmh: Math.round(obs.wind[0] * 3.6 * 10) / 10, source: "JMA AMeDAS (official observation)", station: `${st.enName} (${id})`, observedAt: latest };
  } catch {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m&timezone=Asia%2FTokyo`;
    const d = (await (await fetch(url)).json()) as { current: { temperature_2m: number; wind_speed_10m: number } };
    return { temperatureC: d.current.temperature_2m, windKmh: d.current.wind_speed_10m, source: "Open-Meteo (fallback: JMA unreachable)" };
  }
}

export function gradeWeather(
  status: number,
  body: Weather | undefined,
  latencyMs: number,
  ref: Reference,
  paid: boolean,
): CheckResult[] {
  const delivered = status === 200 && !!body && typeof body.temperatureC === "number" && typeof body.windKmh === "number";
  const out: CheckResult[] = [
    { name: "paid", pass: paid, detail: paid ? "payment settled on Hedera" : "no settlement" },
    { name: "delivered", pass: delivered, detail: delivered ? "valid weather JSON" : `missing data (status ${status})` },
    { name: "latency", pass: latencyMs <= LIMITS.latencyMs, detail: `${latencyMs} ms (limit ${LIMITS.latencyMs})` },
  ];
  if (delivered) {
    const dt = Math.abs((body!.temperatureC as number) - ref.temperatureC);
    const dw = Math.abs((body!.windKmh as number) - ref.windKmh);
    out.push({ name: "temperature", pass: dt <= LIMITS.tempToleranceC, detail: `seller ${body!.temperatureC} vs ref ${ref.temperatureC} (±${LIMITS.tempToleranceC})` });
    out.push({ name: "wind", pass: dw <= LIMITS.windToleranceKmh, detail: `seller ${body!.windKmh} vs ref ${ref.windKmh} (±${LIMITS.windToleranceKmh})` });
  } else {
    out.push({ name: "temperature", pass: false, detail: "not delivered" }, { name: "wind", pass: false, detail: "not delivered" });
  }
  return out;
}
