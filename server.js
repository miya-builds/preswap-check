// Local development server (no dependencies, Node >= 18).
// Usage:  COINGECKO_API_KEY=... node server.js   (or put it in .env)
// Then open http://localhost:8787
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { checkToken } from "./src/check.js";

// Minimal .env loader for local dev only.
try {
  const env = await readFile(new URL("./.env", import.meta.url), "utf8");
  for (const line of env.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch { /* no .env — rely on real environment */ }

const indexHtml = await readFile(new URL("./public/index.html", import.meta.url), "utf8");
const port = Number(process.env.PORT || 8787);

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/check") {
    try {
      const data = await checkToken(url.searchParams.get("address") || "",
                                    process.env.COINGECKO_API_KEY);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    } catch (e) {
      res.writeHead(e.status || 500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(indexHtml);
}).listen(port, () => console.log(`PreSwap Check running at http://localhost:${port}`));
