// Core logic for PreSwap Check.
// Fetches Solana token data from the CoinGecko Onchain API (Analyst plan)
// and turns it into plain-language risk checks. No data is fabricated:
// anything the API does not return is reported as "not available".
//
// Endpoints used (docs.coingecko.com):
//   GET /onchain/networks/solana/tokens/{address}/info        (security, holders summary)
//   GET /onchain/networks/solana/tokens/{address}?include=top_pools
//   GET /onchain/networks/solana/tokens/{address}/top_holders (Analyst+)
//   GET /onchain/networks/solana/tokens/{address}/trades      (Analyst+)

const BASE = "https://pro-api.coingecko.com/api/v3";
const NETWORK = "solana";
// Base58, 32-44 chars — Solana mint addresses.
const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function cg(path, apiKey) {
  const res = await fetch(BASE + path, {
    headers: { "x-cg-pro-api-key": apiKey, accept: "application/json" },
  });
  if (!res.ok) {
    const err = new Error(`CoinGecko API ${res.status} for ${path.split("?")[0]}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const num = v => (v == null || v === "" ? null : Number(v));
const usd = n =>
  n == null ? "not available" :
  "$" + n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : 0 });

function ageText(iso) {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  const days = ms / 86400000;
  if (days < 1) return { days, text: `${Math.max(1, Math.round(days * 24))} hours old` };
  if (days < 60) return { days, text: `${Math.round(days)} days old` };
  if (days < 730) return { days, text: `${(days / 30.4).toFixed(1)} months old` };
  return { days, text: `${(days / 365).toFixed(1)} years old` };
}

export async function checkToken(address, apiKey) {
  if (!ADDRESS_RE.test(address || "")) {
    const e = new Error("That does not look like a Solana token address (base58, 32–44 characters). Paste the token's mint address, not a wallet or pool address.");
    e.status = 400;
    throw e;
  }
  if (!apiKey) {
    const e = new Error("Server is missing COINGECKO_API_KEY.");
    e.status = 500;
    throw e;
  }

  const enc = encodeURIComponent(address);
  const [infoR, dataR, poolsR, holdersR, tradesR] = await Promise.allSettled([
    cg(`/onchain/networks/${NETWORK}/tokens/${enc}/info`, apiKey),
    cg(`/onchain/networks/${NETWORK}/tokens/${enc}`, apiKey),
    cg(`/onchain/networks/${NETWORK}/tokens/${enc}/pools`, apiKey),
    cg(`/onchain/networks/${NETWORK}/tokens/${enc}/top_holders?holders=10`, apiKey),
    cg(`/onchain/networks/${NETWORK}/tokens/${enc}/trades?trading_period=1d&per_page=300`, apiKey),
  ]);

  // Token Data is the anchor: if the token itself is unknown, say so plainly.
  if (dataR.status === "rejected" && infoR.status === "rejected") {
    const s = dataR.reason?.status;
    const e = new Error(
      s === 404
        ? "CoinGecko has no on-chain data for this address. It may not be a Solana token mint address, or the token may have no trading pools yet."
        : "Could not fetch token data from CoinGecko right now. Please try again in a moment."
    );
    e.status = s === 404 ? 404 : 502;
    throw e;
  }

  const info = infoR.status === "fulfilled" ? infoR.value?.data?.attributes ?? {} : {};
  const token = dataR.status === "fulfilled" ? dataR.value?.data?.attributes ?? {} : {};
  const pools = (poolsR.status === "fulfilled" ? poolsR.value?.data ?? [] : [])
    .map(x => x.attributes ?? {});
  const topHolders = holdersR.status === "fulfilled"
    ? (holdersR.value?.data?.attributes?.holders ?? []).map(h => ({
        rank: h.rank,
        address: h.address,
        label: h.label ?? null,
        percentage: num(h.percentage),
        valueUsd: num(h.value),
      }))
    : [];
  const trades = tradesR.status === "fulfilled"
    ? (tradesR.value?.data ?? []).map(t => t.attributes ?? {})
    : null;

  const checks = [];
  const add = (level, title, value, explanation, penalty) =>
    checks.push({ level, title, value, explanation, penalty });

  // 1. Liquidity ------------------------------------------------------------
  const totalLiq = num(token.total_reserve_in_usd) ??
    (pools.length ? pools.reduce((s, p) => s + (num(p.reserve_in_usd) ?? 0), 0) : null);
  if (totalLiq == null) {
    add("na", "Liquidity", "not available",
      "CoinGecko did not return pool liquidity for this token, so we cannot judge how easily you could sell.", 3);
  } else if (totalLiq >= 500_000) {
    add("good", "Liquidity", `${usd(totalLiq)} across pools`,
      "Deep liquidity. Normal-sized swaps should fill without moving the price much, and there is real money on the other side of the trade.", 0);
  } else if (totalLiq >= 50_000) {
    add("warn", "Liquidity", `${usd(totalLiq)} across pools`,
      "Moderate liquidity. Small swaps are fine, but a large buy or sell will move the price, and liquidity this size can be pulled quickly.", 10);
  } else if (totalLiq >= 5_000) {
    add("bad", "Liquidity", `${usd(totalLiq)} across pools`,
      "Thin liquidity. Even a modest sell can crash the price, and whoever controls the pool can drain it in one transaction (a rug pull).", 22);
  } else {
    add("bad", "Liquidity", `${usd(totalLiq)} across pools`,
      "Almost no liquidity. You may not be able to sell at any reasonable price. Treat this as extremely high risk.", 30);
  }

  // 2. Pool age -------------------------------------------------------------
  const poolAges = pools.map(p => ageText(p.pool_created_at)).filter(Boolean);
  const oldest = poolAges.length ? poolAges.reduce((a, b) => (b.days > a.days ? b : a)) : null;
  if (!oldest) {
    add("na", "Pool age", "not available",
      "No pool creation date was returned, so we cannot tell how long this token has actually been trading.", 3);
  } else if (oldest.days >= 180) {
    add("good", "Pool age", `oldest of the top ${pools.length} pools is ${oldest.text}`,
      "This token has been trading for a long time. Longevity does not prove safety, but most rug pulls happen in the first days.", 0);
  } else if (oldest.days >= 30) {
    add("warn", "Pool age", `oldest of the top ${pools.length} pools is ${oldest.text}`,
      "Relatively new. The token has survived its first weeks, but it has not been through a full market cycle yet.", 8);
  } else if (oldest.days >= 3) {
    add("warn", "Pool age", `oldest of the top ${pools.length} pools is ${oldest.text}`,
      "Very new token. Most scam and abandoned tokens die within days of launch — you are in that window.", 14);
  } else {
    add("bad", "Pool age", `oldest of the top ${pools.length} pools is ${oldest.text}`,
      "Brand-new pool. There is no track record at all; price and liquidity can vanish at any moment.", 22);
  }

  // 3. Mint authority -------------------------------------------------------
  const mint = info.mint_authority;
  if (infoR.status === "rejected" || mint === undefined) {
    add("na", "Mint authority", "not available",
      "CoinGecko did not return mint-authority data for this token.", 3);
  } else if (mint === "no") {
    add("good", "Mint authority", "renounced (\"no\")",
      "Nobody can create new tokens. The supply cannot be inflated to dilute holders.", 0);
  } else if (totalLiq != null && totalLiq >= 5_000_000) {
    add("warn", "Mint authority", `still active (${String(mint)})`,
      "The mint authority has not been renounced. For a large, established token this is often the issuer itself (regulated stablecoins work this way), but it still means supply is controlled by one party — know who that is.", 8);
  } else {
    add("bad", "Mint authority", `still active (${String(mint)})`,
      "Someone still holds the power to mint unlimited new tokens. They could inflate the supply and crush the price at any time.", 25);
  }

  // 4. Freeze authority -----------------------------------------------------
  const freeze = info.freeze_authority;
  if (infoR.status === "rejected" || freeze === undefined) {
    add("na", "Freeze authority", "not available",
      "CoinGecko did not return freeze-authority data for this token.", 3);
  } else if (freeze === "no") {
    add("good", "Freeze authority", "renounced (\"no\")",
      "Nobody can freeze your token account. You cannot be locked out of selling by the token creator.", 0);
  } else if (totalLiq != null && totalLiq >= 5_000_000) {
    add("warn", "Freeze authority", `still active (${String(freeze)})`,
      "The freeze authority has not been renounced. Large issuers (e.g. regulated stablecoins) keep this for compliance, but technically your account could be frozen by that party.", 8);
  } else {
    add("bad", "Freeze authority", `still active (${String(freeze)})`,
      "Someone can freeze token accounts. If yours is frozen, you cannot sell — a classic honeypot ingredient.", 25);
  }

  // 5. Honeypot -------------------------------------------------------------
  const honeypot = info.is_honeypot;
  if (honeypot === true) {
    add("bad", "Honeypot check", "flagged as honeypot",
      "CoinGecko flags this token as a honeypot: buying works, selling may be blocked. Do not swap into it.", 40);
  } else if (honeypot === false) {
    add("good", "Honeypot check", "not flagged",
      "No honeypot flag from CoinGecko. That is one basic trap ruled out, not a guarantee.", 0);
  } else {
    add("na", "Honeypot check", "unknown",
      "CoinGecko could not determine honeypot status for this token.", 3);
  }

  // 6. Holder concentration -------------------------------------------------
  const dist = info.holders?.distribution_percentage ?? {};
  const top10FromDist = num(dist.top_10);
  const top10FromList = topHolders.length
    ? topHolders.reduce((s, h) => s + (h.percentage ?? 0), 0) : null;
  const top10 = top10FromDist ?? top10FromList;
  const top1 = topHolders.length ? topHolders[0].percentage : null;
  const devPct = num(info.developer_holding_percentage);
  if (top10 == null) {
    add("na", "Holder concentration", "not available",
      "Holder distribution data (beta on CoinGecko) is not available for this token yet.", 3);
  } else {
    const detail = `top 10 wallets hold ${top10.toFixed(1)}% of supply` +
      (top1 != null ? `, largest single wallet ${top1.toFixed(1)}%` : "") +
      (devPct != null ? `, developer wallet ${devPct.toFixed(1)}%` : "") +
      ". Note: exchange and pool wallets are included in these figures.";
    if (top10 >= 70) {
      add("bad", "Holder concentration", detail,
        "A handful of wallets control most of the supply. If one of them sells, the price can collapse before you can react.", 22);
    } else if (top10 >= 50) {
      add("warn", "Holder concentration", detail,
        "Supply is fairly concentrated. Large holders selling is a real downside risk; check whether the big wallets are exchanges or pools.", 12);
    } else if (top10 >= 30) {
      add("warn", "Holder concentration", detail,
        "Moderate concentration — normal for smaller tokens, but still worth knowing before you buy.", 6);
    } else {
      add("good", "Holder concentration", detail,
        "Supply is spread across many wallets, so no single seller can easily crash the price.", 0);
    }
  }

  // 7. Sell pressure (last 24h) --------------------------------------------
  let buyVol = null, sellVol = null, tradeCount = 0, pressureBasis = "";
  const poolTx = pools.map(p => p.transactions?.h24).filter(Boolean);
  if (poolTx.length) {
    const buys = poolTx.reduce((s, t) => s + (num(t.buys) ?? 0), 0);
    const sells = poolTx.reduce((s, t) => s + (num(t.sells) ?? 0), 0);
    if (buys + sells > 0) {
      buyVol = buys; sellVol = sells; tradeCount = buys + sells;
      pressureBasis = `24h across top ${poolTx.length} pools: ${buys.toLocaleString("en-US")} buys vs ${sells.toLocaleString("en-US")} sells (trade count)`;
    }
  }
  if (buyVol == null && trades && trades.length) {
    buyVol = 0; sellVol = 0; tradeCount = trades.length;
    for (const t of trades) {
      const v = num(t.volume_in_usd) ?? 0;
      if (t.kind === "buy") buyVol += v;
      else if (t.kind === "sell") sellVol += v;
    }
    pressureBasis = `last ${tradeCount} trades (up to 24h): buys ${usd(buyVol)} vs sells ${usd(sellVol)} (volume)`;
  }
  if (buyVol == null || buyVol + sellVol === 0) {
    add("na", "Recent sell pressure", "not available",
      "No recent trade data was returned, so current buy/sell balance cannot be judged.", 3);
  } else {
    const sellShare = (sellVol / (buyVol + sellVol)) * 100;
    const detail = `${pressureBasis} — sells are ${sellShare.toFixed(0)}%`;
    if (sellShare >= 70) {
      add("bad", "Recent sell pressure", detail,
        "Sellers dominate right now. People who already hold this token are exiting much faster than new buyers arrive.", 18);
    } else if (sellShare >= 58) {
      add("warn", "Recent sell pressure", detail,
        "Noticeably more selling than buying recently. Could be profit-taking or the start of an exit — either way, momentum is against a new buyer.", 10);
    } else if (sellShare <= 35) {
      add("warn", "Recent sell pressure", detail,
        "Buying strongly dominates. That can mean genuine demand — or a coordinated pump that later buyers end up funding. Be careful chasing green candles.", 6);
    } else {
      add("good", "Recent sell pressure", detail,
        "Buys and sells are reasonably balanced. No obvious stampede for the exit.", 0);
    }
  }

  // 8. GT Score -------------------------------------------------------------
  const gt = num(info.gt_score);
  if (gt == null) {
    add("na", "GeckoTerminal trust score", "not available",
      "No GT Score was returned for this token.", 0);
  } else if (gt >= 70) {
    add("good", "GeckoTerminal trust score", `${gt.toFixed(0)} / 100`,
      "CoinGecko's GeckoTerminal trust score (pool, transaction, creation, info and holder signals) is in the healthy range.", 0);
  } else if (gt >= 45) {
    add("warn", "GeckoTerminal trust score", `${gt.toFixed(0)} / 100`,
      "CoinGecko's GeckoTerminal trust score is middling — some trust signals are weak.", 8);
  } else {
    add("bad", "GeckoTerminal trust score", `${gt.toFixed(0)} / 100`,
      "CoinGecko's GeckoTerminal trust score is low. Several trust signals (pool, transactions, holders) look poor.", 16);
  }

  const score = Math.max(0, Math.min(100,
    100 - checks.reduce((s, c) => s + c.penalty, 0)));
  const bad = checks.filter(c => c.level === "bad");
  const warn = checks.filter(c => c.level === "warn");
  const verdict =
    score >= 80 ? "Looks comparatively clean" :
    score >= 60 ? "Some flags — proceed carefully" :
    score >= 40 ? "High risk" : "Very high risk — likely a trap";
  const summary =
    (bad.length
      ? `Red flags: ${bad.map(c => c.title.toLowerCase()).join(", ")}. `
      : "No outright red flags found. ") +
    (warn.length
      ? `Worth knowing: ${warn.map(c => c.title.toLowerCase()).join(", ")}. `
      : "") +
    "Score starts at 100 and deducts points per flag; the reasoning for every deduction is listed below.";

  return {
    token: {
      address,
      name: token.name ?? info.name ?? null,
      symbol: token.symbol ?? info.symbol ?? null,
      imageUrl: token.image_url ?? info.image_url ?? null,
    },
    score,
    verdict,
    summary,
    stats: {
      priceUsd: num(token.price_usd),
      marketCapUsd: num(token.market_cap_usd),
      fdvUsd: num(token.fdv_usd),
      totalLiquidityUsd: totalLiq,
      volume24hUsd: num(token.volume_usd?.h24),
      holdersCount: num(info.holders?.count),
    },
    checks: checks.map(({ penalty, ...rest }) => rest),
    topHolders,
    dataSources: [
      "CoinGecko Onchain API: token info, token data + top pools, top holders, trades",
    ],
    checkedAt: new Date().toISOString(),
  };
}
