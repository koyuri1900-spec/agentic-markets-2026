// Starts every local service in one process: weather seller, bad seller, auditor shop.
await import("../packages/provider-weather/src/index.ts");
await import("../packages/provider-weather/src/bad.ts");
await import("../packages/auditor/src/server.ts");
await import("./gateway.ts");
