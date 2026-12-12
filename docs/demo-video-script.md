# Demo video script (≤ 3 minutes)

Format: screen recording of the live site + voiceover (English TTS or own voice).
Target length ~2:30. Record at 1080p, browser zoom ~110%.

## 0:00–0:20 — Hook
- Screen: PreSwap Check home.
- VO: "Every day, people swap into Solana tokens they've never checked — and some of those
  tokens are built so you can buy, but never sell. PreSwap Check tells you the risks before
  you swap, in plain words. No wallet connection, nothing to sign."

## 0:20–0:55 — A healthy token (BONK)
- Paste BONK mint address `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`, click Check.
- VO: "Paste the token's mint address. BONK scores 83: deep liquidity, a pool that's years
  old, mint and freeze authority renounced. Every check explains itself — no jargon wall."
- Scroll slowly through the checks and top-holders bars.

## 0:55–1:35 — Context matters (USDC)
- Paste USDC mint address, click Check.
- VO: "USDC is more interesting. It scores 75, and the report shows why: Circle keeps mint
  and freeze authority. For a regulated stablecoin that's normal — and the report says so,
  instead of screaming 'scam'. Context-aware flags, not blind rules."

## 1:35–2:10 — How it works
- Screen: README architecture / code briefly, then back to the report.
- VO: "Under the hood it's five CoinGecko Onchain API calls — token info for authorities and
  honeypot status, token data for liquidity, pools for age and 24-hour buy/sell pressure,
  top holders, and recent trades. The API key stays on the server; the browser only talks to
  a small proxy. Anything the API doesn't return is shown as 'not available' — never invented."

## 2:10–2:30 — Close
- Screen: shareable deep link `/?address=...` opening a fresh report.
- VO: "Reports are deep-linkable, so you can drop one in the group chat before anyone swaps.
  PreSwap Check: know the risks before you swap. On-chain data powered by GeckoTerminal via
  the CoinGecko Onchain API."

## Notes
- If a genuinely risky live token is available at recording time, swap the USDC segment for it
  (red flags demo better) — but verify the address first and don't accuse a real project by name
  beyond what the data shows.
- Keep the CoinGecko/GeckoTerminal attribution footer visible in at least one shot.
- Upload as unlisted/public YouTube or Loom; link goes into the Superteam Earn submission.
