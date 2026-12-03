import {
  computeQuantMetrics,
  fetchYahooChart,
  normalizeNseSymbol,
  setCors,
} from '../../_lib/market.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const body = req.body || {};
  const symbol = normalizeNseSymbol(body.symbol || 'RELIANCE.NS');
  const setup = body.setup || 'orb';

  try {
    const [intraday, daily] = await Promise.all([
      fetchYahooChart(symbol, '1d', '5m'),
      fetchYahooChart(symbol, '3mo', '1d'),
    ]);

    const quant = computeQuantMetrics(intraday.bars, daily.bars, intraday.meta);

    let triggered = false;
    if (setup === 'orb') {
      triggered = quant.setups.some((s) => s.includes('ORB'));
    } else if (setup === 'breakout_20d') {
      triggered = quant.setups.some((s) => s.includes('20-Day'));
    } else if (setup === 'bull_flag') {
      triggered = quant.setups.some((s) => s.includes('Bull Flag'));
    } else if (setup === 'reclaim_ma20') {
      triggered = quant.setups.some((s) => s.includes('Reclaim'));
    } else if (setup === 'oversold_bounce') {
      triggered = quant.setups.some((s) => s.includes('Oversold'));
    }

    const status = triggered ? 'TRIGGERED' : 'WAITING';
    const lastBar = intraday.bars[intraday.bars.length - 1];

    return res.status(200).json({
      success: true,
      command: `entry.py check ${symbol} --setup ${setup} --json`,
      stdout: `[LIVE YAHOO] ${symbol} @ ₹${quant.lastPrice} (${quant.changePct >= 0 ? '+' : ''}${quant.changePct}%). ORB High: ₹${quant.orbHigh ?? 'N/A'}, RSI14: ${quant.rsi14 ?? 'N/A'}. Status: ${status}.`,
      stderr: '',
      data: {
        symbol,
        setup,
        status,
        entry: quant.lastPrice,
        price: quant.lastPrice,
        orb_high: quant.orbHigh,
        orb_low: quant.orbLow,
        rsi14: quant.rsi14,
        ema20: quant.ema20,
        atr14: quant.atr14,
        volume_ratio: quant.volumeRatio,
        active_setups: quant.setups,
        last_bar_time: lastBar
          ? new Date(lastBar.time * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
          : null,
      },
    });
  } catch (err) {
    return res.status(200).json({
      success: false,
      command: `entry.py check ${symbol} --setup ${setup} --json`,
      stdout: '',
      stderr: err.message,
      data: null,
    });
  }
}
