# PreSwap Check

**Paste a Solana token address before you swap — get a plain-language risk report in seconds.**

Most token-safety tools dump raw numbers on you. PreSwap Check answers the question a normal
user actually has — *"is this token going to rug me?"* — with eight checks, each explained in
plain words, and a 0–100 score whose every deduction is justified on screen. No wallet
connection, nothing to sign, no account.

Built for the **Long Tail Hackathon** (Superteam × CoinGecko), Consumer Apps track.

![Sample report: BONK](docs/screenshots/02-bonk-check.png)
![Sample report: USDC](docs/screenshots/03-usdc-check.png)

*Sample reports generated from live CoinGecko API data (2026-12-12).*

## What it checks

| Check | Why it matters |
|---|---|
| **Liquidity** | Thin liquidity means you cannot sell without crashing the price — and the pool can be drained in one transaction. |
| **Pool age** | Most rug pulls and abandoned tokens die within days of launch. |
| **Mint authority** | If not renounced, someone can inflate supply and dilute holders at any time. |
| **Freeze authority** | If not renounced, someone can freeze your account so you cannot sell (honeypot ingredient). |
| **Honeypot flag** | CoinGecko's own honeypot detection. |
| **Holder concentration** | If the top 10 wallets hold most of the supply, one seller can collapse the price. |
| **Recent sell pressure** | 24h buys vs sells across the top pools — are holders stampeding for the exit? |
| **GeckoTerminal trust score** | CoinGecko's composite trust signal (pool, transactions, creation, info, holders). |

Scoring is transparent: start at 100, deduct per flag (the exact penalty logic is in
[`src/check.js`](src/check.js)), and show the reasoning for every deduction. Data the API does
not return is shown as **"not available"** — never guessed or fabricated. Authority checks are
context-aware: a regulated stablecoin keeping mint/freeze authority is flagged differently from
a two-day-old memecoin doing the same.

## How it uses CoinGecko

All data comes from the **CoinGecko Onchain API** (Analyst plan), `network = solana`, mint
address as the path parameter. One check = five calls:

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/tokens/{address}/info` | mint/freeze authority, honeypot flag, GT Score, holder distribution, developer holding |
| `GET /onchain/networks/solana/tokens/{address}` | price, market cap, FDV, 24h volume, total liquidity (`total_reserve_in_usd`) |
| `GET /onchain/networks/solana/tokens/{address}/pools` | pool age (`pool_created_at`), 24h buys/sells per pool |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | top-10 holder list with % of supply (Analyst+) |
| `GET /onchain/networks/solana/tokens/{address}/trades` | recent buy/sell volume fallback (Analyst+) |

Authentication is the `x-cg-pro-api-key` header against `https://pro-api.coingecko.com/api/v3`.
The key lives **only** in a server-side environment variable / Worker secret; the browser talks
to a small proxy (`/api/check`) and never sees the key.

Attribution: the page footer carries *"On-chain data powered by GeckoTerminal via the CoinGecko
Onchain API"* with links, per CoinGecko's attribution guide.

## How it uses Solana

The input is a Solana **mint address**. Everything the report shows — pools, liquidity, holders,
trades, authorities — is Solana on-chain state indexed by CoinGecko/GeckoTerminal. Deliberately
**no wallet connection and no signing**: a safety check should never ask for the very permissions
that get people drained. Results are deep-linkable (`/?address=<mint>`), so a report can be
shared in a chat before anyone swaps.

## Run locally

Requires Node.js ≥ 18. No dependencies.

```bash
cp .env.example .env   # then put your CoinGecko API key in .env
node server.js         # http://localhost:8787
```

Try it: USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
BONK `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`.

## Deploy

**Cloudflare Workers (recommended, free tier):**

```bash
npx wrangler login
npx wrangler secret put COINGECKO_API_KEY
npx wrangler deploy
```

`wrangler.toml` serves `public/` as static assets and routes `/api/check` to `worker.js`.

**Vercel (alternative):** import the repo, set `COINGECKO_API_KEY` in project environment
variables, deploy. `api/check.js` is the serverless proxy; `public/` is served statically.

## Architecture

```
public/index.html   static UI (no build step, no framework)
src/check.js        shared core: CoinGecko calls + scoring + plain-language explanations
server.js           local dev server (Node, zero deps)
worker.js           Cloudflare Workers entry (proxy + static assets)
api/check.js        Vercel serverless entry (same core)
```

## Honest limitations

- Holder data is **beta** on CoinGecko and includes exchange/pool wallets, so concentration
  figures are an upper bound — the UI says so.
- Pool age is the oldest of the **top 20 pools** by activity, not necessarily the token's first pool.
- A clean report is not a guarantee of safety, and a flagged token is not automatically a scam.
  This is a risk snapshot, not financial advice.
