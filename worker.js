// Cloudflare Workers entry point.
// The API key lives in a Worker secret (never in code or the frontend):
//   npx wrangler secret put COINGECKO_API_KEY
// Static assets in ./public are served via the [assets] binding in wrangler.toml.
import { checkToken } from "./src/check.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/check") {
      try {
        const data = await checkToken(url.searchParams.get("address") || "",
                                      env.COINGECKO_API_KEY);
        return Response.json(data, {
          headers: { "cache-control": "public, max-age=60" },
        });
      } catch (e) {
        return Response.json({ error: e.message }, { status: e.status || 500 });
      }
    }
    return env.ASSETS.fetch(request);
  },
};
