// Deterministic grading rules. No AI is involved in deciding pass/fail.
export type CheckResult = { name: string; pass: boolean; detail: string };

// latency includes ~2.5s of x402 settlement on Hedera
export const LIMITS = { latencyMs: 5000, tempToleranceC: 2.0, windToleranceKmh: 10 };

type Weather = { temperatureC?: unknown; windKmh?: unknown; observedAt?: unknown };

/** Independent reference: the auditor measures the same place itself (Open-Meteo current conditions). */
export async function referenceWeather(lat: number, lon: number) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m&timezone=Asia%2FTokyo`;
  const d = (await (await fetch(url)).json()) as { current: { temperature_2m: number; wind_speed_10m: number } };
  return { temperatureC: d.current.temperature_2m, windKmh: d.current.wind_speed_10m };
}

export function gradeWeather(
  status: number,
  body: Weather | undefined,
  latencyMs: number,
  ref: { temperatureC: number; windKmh: number },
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
