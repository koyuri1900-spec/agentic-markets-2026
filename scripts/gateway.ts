// One public entrance (port 4000) for the whole demo, so a single tunnel exposes everything:
//   /s/weather/...  -> weather seller (4101)
//   /s/bad/...      -> bad seller (4103)
//   everything else -> auditor shop and public page (4200)
import http from "node:http";

const ROUTES: [string, number][] = [["/s/weather", 4101], ["/s/bad", 4103]];
const PORT = Number(process.env.PORT ?? process.env.GATEWAY_PORT ?? 4000);

http
  .createServer((req, res) => {
    const url = req.url ?? "/";
    const hit = ROUTES.find(([p]) => url === p || url.startsWith(p + "/") || url.startsWith(p + "?"));
    const port = hit ? hit[1] : 4200;
    const path = hit ? url.slice(hit[0].length) || "/" : url;
    const up = http.request({ host: "127.0.0.1", port, path, method: req.method, headers: req.headers }, r => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    up.on("error", e => { res.writeHead(502).end(`upstream error: ${e.message}`); });
    req.pipe(up);
  })
  .listen(PORT, () => console.log(`gateway on http://localhost:${PORT}`));
