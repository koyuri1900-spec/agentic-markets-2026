// Sellers the auditor knows about. On 12/5 this list will be read from ENS text records instead.
export type Seller = { id: string; name: string; capability: "weather"; url: string };

export const SELLERS: Seller[] = [
  { id: "weather", name: "weather.agentmarket.eth", capability: "weather", url: process.env.WEATHER_URL ?? "http://localhost:4101/weather" },
  { id: "bad", name: "bad.agentmarket.eth", capability: "weather", url: process.env.BAD_URL ?? "http://localhost:4103/weather" },
];
