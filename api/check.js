// Vercel serverless function entry point (alternative to Cloudflare Workers).
// Set COINGECKO_API_KEY in the Vercel project's environment variables.
import { checkToken } from "../src/check.js";

export default async function handler(req, res) {
  try {
    const data = await checkToken(req.query.address || "",
                                  process.env.COINGECKO_API_KEY);
    res.setHeader("cache-control", "public, max-age=60");
    res.status(200).json(data);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
}
