import {
  DEFAULT_NIFTY50_SYMBOLS,
  computeQuantMetrics,
  fetchYahooChart,
  normalizeNseSymbol,
  setCors,
} from '../_lib/market.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const body = req.body || {};
  const mode = body.mode || 'daily';
  const targetList = body.target_list || 'nifty50';
  const limit = Math.min(Number(body.limit || 15), 25);

  let symbols = DEFAULT_NIFTY50_SYMBOLS.slice(0, limit);
  if (targetList === 'custom' && body.custom_symbols) {
    symbols = String(body.custom_symbols)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map(normalizeNseSymbol)
      .slice(0, limit);
  }

  const range = mode === 'orb' ? '1d' : '3mo';
  const interval = mode === 'orb' ? '5m' : '1d';

  const settled = await Promise.allSettled(
    symbols.map(async (sym) => {
      const chart = await fetchYahooChart(sym, range, interval);
      const quant =
        mode === 'orb'
          ? computeQuantMetrics(chart.bars, [], chart.meta)
          : computeQuantMetrics([], chart.bars, chart.meta);

      const setupLabel =
        quant.setups.length > 0
          ? quant.setups.join(' + ')
          : Math.abs(quant.changePct) >= 1.5
          ? 'High Relative Move'
          : 'Active Watch';

      return {
        ticker: chart.symbol,
        name: quant.longName || chart.symbol,
        setup: setupLabel,
        pattern: setupLabel,
        has_trigger: quant.setups.length > 0,
        price: quant.lastPrice,
        change_pct: quant.changePct,
        orb_high: quant.orbHigh,
        orb_low: quant.orbLow,
        rsi14: quant.rsi14,
        ema20: quant.ema20,
        volume: quant.latestVolume,
        volume_ratio: quant.volumeRatio,
      };
    })
  );

  const hits = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && r.value.price > 0) {
      hits.push(r.value);
    }
  }

  // Sort triggered setups first, then by absolute % move
  hits.sort((a, b) => {
    if (a.has_trigger !== b.has_trigger) return a.has_trigger ? -1 : 1;
    return Math.abs(b.change_pct) - Math.abs(a.change_pct);
  });

  return res.status(200).json({
    success: true,
    command: `scan.py ${mode} --list ${targetList} --count ${symbols.length} --json`,
    stdout: `Scanned ${symbols.length} NSE symbols via live Yahoo Finance (${mode.toUpperCase()}). Returned ${hits.length} quote(s).`,
    stderr: '',
    watchlist: hits,
    returncode: 0,
  });
}
