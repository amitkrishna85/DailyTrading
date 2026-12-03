import { fetchYahooChart, setCors } from '../_lib/market.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const { symbol = 'RELIANCE.NS', range = '1d', interval = '5m' } = req.query;
  try {
    const data = await fetchYahooChart(symbol, range, interval);
    const regularMarketPrice =
      data.meta?.regularMarketPrice ||
      (data.bars.length > 0 ? data.bars[data.bars.length - 1].close : null);

    return res.status(200).json({
      symbol: data.symbol,
      currency: data.meta?.currency || 'INR',
      regularMarketPrice,
      bars: data.bars,
      is_fallback: false,
    });
  } catch (err) {
    console.error('Yahoo Finance fetch error:', err.message);
    return res.status(200).json({
      symbol: String(symbol).toUpperCase(),
      currency: 'INR',
      is_fallback: true,
      error: err.message,
      bars: [],
    });
  }
}
