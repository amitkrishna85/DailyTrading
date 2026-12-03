import { fetchGoogleNewsIN, normalizeNseSymbol, setCors } from '../_lib/market.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let tickers = 'RELIANCE.NS,TCS.NS';
  if (req.body && req.body.tickers) {
    tickers = req.body.tickers;
  } else if (req.query && req.query.tickers) {
    tickers = req.query.tickers;
  }

  const tickerList = String(tickers)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(normalizeNseSymbol);

  const results = await Promise.allSettled(
    tickerList.map((t) => fetchGoogleNewsIN(t, 5))
  );

  const items = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      items.push(...r.value);
    }
  }

  return res.status(200).json({
    success: true,
    items,
    news: items,
  });
}
