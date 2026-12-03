import { fetchYahooChart, normalizeNseSymbol, setCors } from '../../_lib/market.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const body = req.body || {};
  const symbol = normalizeNseSymbol(body.symbol || 'RELIANCE.NS');
  const replays = Math.min(Math.max(Number(body.replays || 2000), 100), 10000);

  try {
    const chart = await fetchYahooChart(symbol, '60d', '5m');
    const bars = chart.bars;
    if (bars.length < 40) {
      throw new Error(`Insufficient 5m history (${bars.length} bars) for ${symbol}`);
    }

    const entry = Number(body.entry_price || chart.meta?.regularMarketPrice || bars[bars.length - 1].close);
    const stop = Number(body.stop_price || Math.round(entry * 0.993 * 100) / 100);
    const target = Number(body.target_price || Math.round((entry + (entry - stop) * 2) * 100) / 100);
    const risk = Math.max(0.01, Math.abs(entry - stop));
    const rewardR = Math.abs(target - entry) / risk;

    // Group 5m bars into IST date sessions and extract relative step ratios
    const sessions = new Map();
    for (let i = 1; i < bars.length; i++) {
      const prev = bars[i - 1];
      const cur = bars[i];
      if (prev.close <= 0) continue;
      // Only group intra-session transitions (< 20 min gap)
      if (cur.time - prev.time <= 1200) {
        const dayKey = new Date(cur.time * 1000).toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        });
        if (!sessions.has(dayKey)) sessions.set(dayKey, []);
        sessions.get(dayKey).push({
          o: cur.open / prev.close,
          h: cur.high / prev.close,
          l: cur.low / prev.close,
          c: cur.close / prev.close,
        });
      }
    }

    const allSteps = Array.from(sessions.values()).flat();
    if (allSteps.length < 30) {
      throw new Error(`Insufficient intraday step transitions for ${symbol}`);
    }

    // Typical remaining bars in NSE session (~30 bars = 2.5 hrs)
    const horizonBars = 30;
    let targetFirst = 0;
    let stopFirst = 0;
    let openAtClose = 0;
    const finalRs = [];

    for (let r = 0; r < replays; r++) {
      let px = entry;
      let outcome = 'open';
      let outcomeR = 0;

      for (let step = 0; step < horizonBars; step++) {
        const sample = allSteps[Math.floor(Math.random() * allSteps.length)];
        const barHigh = px * sample.h;
        const barLow = px * sample.l;
        px = px * sample.c;

        // Conservative stop-first rule
        if (barLow <= stop) {
          outcome = 'stop';
          outcomeR = -1;
          break;
        }
        if (barHigh >= target) {
          outcome = 'target';
          outcomeR = rewardR;
          break;
        }
      }

      if (outcome === 'target') targetFirst++;
      else if (outcome === 'stop') stopFirst++;
      else {
        openAtClose++;
        outcomeR = (px - entry) / risk;
      }
      finalRs.push(outcomeR);
    }

    finalRs.sort((a, b) => a - b);
    const targetPct = Math.round((targetFirst / replays) * 1000) / 10;
    const stopPct = Math.round((stopFirst / replays) * 1000) / 10;
    const openPct = Math.round((openAtClose / replays) * 1000) / 10;
    const avgR = Math.round((finalRs.reduce((a, b) => a + b, 0) / replays) * 100) / 100;

    const decided = targetFirst + stopFirst;
    const winShare = decided > 0 ? targetFirst / decided : 0.5;
    const breakevenShare = 1 / (1 + rewardR);
    const edgeDiff = (winShare - breakevenShare) * 100;

    let verdict = 'Close to break-even';
    if (edgeDiff >= 15) verdict = 'Strongly toward target (Empirical Edge)';
    else if (edgeDiff >= 5) verdict = 'Leans toward target';
    else if (edgeDiff <= -15) verdict = 'Strongly toward stop (Avoid Setup)';
    else if (edgeDiff <= -5) verdict = 'Leans toward stop';

    return res.status(200).json({
      success: true,
      command: `timemachine.py run --symbol ${symbol} --replays ${replays} --json`,
      stdout: `[LIVE 60D YAHOO BOOTSTRAP] Sampled ${allSteps.length} 5m bar transitions across ${sessions.size} NSE sessions. Target First: ${targetPct}%, Stop First: ${stopPct}%, Avg R: ${avgR}R.`,
      stderr: '',
      simulation: {
        symbol,
        replays,
        sessions_sampled: sessions.size,
        bars_in_pool: allSteps.length,
        entry,
        stop,
        target,
        target_pct: targetPct,
        stop_pct: stopPct,
        open_pct: openPct,
        avg_r: avgR,
        verdict,
      },
    });
  } catch (err) {
    return res.status(200).json({
      success: false,
      command: `timemachine.py run --symbol ${symbol} --replays ${replays} --json`,
      stdout: '',
      stderr: err.message,
      simulation: null,
    });
  }
}
