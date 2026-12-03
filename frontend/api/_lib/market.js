const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const DEFAULT_NIFTY50_SYMBOLS = [
  'RELIANCE.NS',
  'TCS.NS',
  'HDFCBANK.NS',
  'INFY.NS',
  'ICICIBANK.NS',
  'SBIN.NS',
  'BHARTIARTL.NS',
  'ITC.NS',
  'LT.NS',
  'KOTAKBANK.NS',
  'AXISBANK.NS',
  'MARUTI.NS',
  'SUNPHARMA.NS',
  'TITAN.NS',
  'HCLTECH.NS',
  'WIPRO.NS',
  'ASIANPAINT.NS',
  'BAJFINANCE.NS',
  'TATASTEEL.NS',
  'NTPC.NS',
];

export function setCors(res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

export function normalizeNseSymbol(sym = 'RELIANCE.NS') {
  let clean = String(sym).trim().toUpperCase();
  if (!clean) clean = 'RELIANCE.NS';
  if (!clean.endsWith('.NS') && !clean.endsWith('.BO') && !clean.startsWith('^')) {
    clean = `${clean}.NS`;
  }
  return clean;
}

export async function fetchYahooChart(symbol, range = '1d', interval = '5m') {
  const cleanSym = normalizeNseSymbol(symbol);
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let lastError = null;

  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(cleanSym)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
      const response = await fetch(url, {
        headers: {
          'User-Agent': CHROME_UA,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        lastError = new Error(`Yahoo ${host} returned HTTP ${response.status}`);
        continue;
      }

      const data = await response.json();
      const result = data?.chart?.result?.[0];
      if (!result) {
        lastError = new Error(`No chart result from Yahoo for ${cleanSym}`);
        continue;
      }

      const timestamps = result.timestamp || [];
      const quote = result.indicators?.quote?.[0] || {};
      const opens = quote.open || [];
      const highs = quote.high || [];
      const lows = quote.low || [];
      const closes = quote.close || [];
      const volumes = quote.volume || [];

      const rawBars = [];
      for (let i = 0; i < timestamps.length; i++) {
        const t = Number(timestamps[i]);
        const o = opens[i];
        const h = highs[i];
        const l = lows[i];
        const c = closes[i];
        const v = volumes[i] || 0;
        if (
          Number.isFinite(t) &&
          o !== null &&
          h !== null &&
          l !== null &&
          c !== null &&
          Number.isFinite(o) &&
          Number.isFinite(h) &&
          Number.isFinite(l) &&
          Number.isFinite(c)
        ) {
          rawBars.push({
            time: Math.floor(t),
            open: Math.round(o * 100) / 100,
            high: Math.round(h * 100) / 100,
            low: Math.round(l * 100) / 100,
            close: Math.round(c * 100) / 100,
            volume: Math.round(v || 0),
          });
        }
      }

      rawBars.sort((a, b) => a.time - b.time);
      const bars = rawBars.filter((b, idx, arr) => idx === 0 || b.time > arr[idx - 1].time);

      return {
        symbol: cleanSym,
        meta: result.meta || {},
        bars,
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error(`Failed to fetch Yahoo data for ${cleanSym}`);
}

export function calcSMA(values, period) {
  if (!values || values.length < period) return null;
  const slice = values.slice(-period);
  return Math.round((slice.reduce((a, b) => a + b, 0) / period) * 100) / 100;
}

export function calcEMA(values, period) {
  if (!values || values.length < period) return null;
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return Math.round(ema * 100) / 100;
}

export function calcRSI14(closes) {
  if (!closes || closes.length < 15) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= 14; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / 14;
  let avgLoss = losses / 14;
  for (let i = 15; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * 13 + g) / 14;
    avgLoss = (avgLoss * 13 + l) / 14;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Math.round((100 - 100 / (1 + rs)) * 100) / 100;
}

export function calcATR14(bars) {
  if (!bars || bars.length < 15) return null;
  const trs = [];
  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i];
    const prev = bars[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
    trs.push(tr);
  }
  let atr = trs.slice(0, 14).reduce((a, b) => a + b, 0) / 14;
  for (let i = 14; i < trs.length; i++) {
    atr = (atr * 13 + trs[i]) / 14;
  }
  return Math.round(atr * 100) / 100;
}

export function computeQuantMetrics(intradayBars = [], dailyBars = [], meta = {}) {
  const activeBars = dailyBars.length >= 15 ? dailyBars : intradayBars;
  const closes = activeBars.map((b) => b.close);
  const lastBar =
    intradayBars[intradayBars.length - 1] || dailyBars[dailyBars.length - 1] || null;

  const lastPrice = Number(meta.regularMarketPrice || lastBar?.close || 0);
  const prevClose = Number(
    meta.chartPreviousClose ||
      meta.previousClose ||
      (dailyBars.length >= 2 ? dailyBars[dailyBars.length - 2].close : lastPrice)
  );
  const changePct =
    prevClose > 0 ? Math.round(((lastPrice - prevClose) / prevClose) * 10000) / 100 : 0;

  const sma20 = calcSMA(closes, 20);
  const ema20 = calcEMA(closes, 20);
  const rsi14 = calcRSI14(closes);
  const atr14 = calcATR14(activeBars);

  const vols = dailyBars.map((b) => b.volume).filter((v) => v > 0);
  const avgVolume20 =
    vols.length >= 5
      ? Math.round(vols.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, vols.length))
      : null;
  const latestVolume = Number(meta.regularMarketVolume || lastBar?.volume || 0);
  const volumeRatio =
    avgVolume20 && avgVolume20 > 0
      ? Math.round((latestVolume / avgVolume20) * 100) / 100
      : null;

  // 15-minute Opening Range (first 3 bars of 5m session)
  let orbHigh = null;
  let orbLow = null;
  if (intradayBars.length >= 3) {
    const first3 = intradayBars.slice(0, 3);
    orbHigh = Math.max(...first3.map((b) => b.high));
    orbLow = Math.min(...first3.map((b) => b.low));
  } else if (meta.regularMarketDayHigh && meta.regularMarketDayLow) {
    orbHigh = Number(meta.regularMarketDayHigh);
    orbLow = Number(meta.regularMarketDayLow);
  }

  // Setup rules matching trader-scanner/scan.py
  const setups = [];
  if (orbHigh && lastBar && intradayBars.length > 3 && lastBar.close > orbHigh) {
    setups.push('ORB Breakout (15m)');
  }
  if (dailyBars.length >= 21) {
    const prev20HighClose = Math.max(...dailyBars.slice(-21, -1).map((b) => b.close));
    if (lastPrice > prev20HighClose) setups.push('20-Day Breakout');
  }
  if (dailyBars.length >= 16 && sma20) {
    const prevCloseDaily = dailyBars[dailyBars.length - 2]?.close;
    if (prevCloseDaily && prevCloseDaily < sma20 && lastPrice > sma20) {
      setups.push('20-EMA/SMA Reclaim');
    }
  }
  if (dailyBars.length >= 15) {
    const prior10 = dailyBars.slice(-15, -5);
    const last5 = dailyBars.slice(-5);
    if (prior10.length >= 2 && last5.length >= 2) {
      const priorGain = (prior10[prior10.length - 1].close - prior10[0].close) / prior10[0].close;
      const last5High = Math.max(...last5.map((b) => b.close));
      const last5Low = Math.min(...last5.map((b) => b.close));
      const range5 = (last5High - last5Low) / Math.max(1, last5Low);
      if (priorGain > 0.06 && range5 < 0.05) {
        setups.push('Bull Flag');
      }
    }
  }
  if (rsi14 !== null && rsi14 < 35) {
    setups.push('Oversold Bounce Candidate');
  }

  return {
    lastPrice: Math.round(lastPrice * 100) / 100,
    prevClose: Math.round(prevClose * 100) / 100,
    changePct,
    sma20,
    ema20,
    rsi14,
    atr14,
    avgVolume20,
    latestVolume,
    volumeRatio,
    orbHigh: orbHigh !== null ? Math.round(orbHigh * 100) / 100 : null,
    orbLow: orbLow !== null ? Math.round(orbLow * 100) / 100 : null,
    dayHigh: meta.regularMarketDayHigh ? Math.round(meta.regularMarketDayHigh * 100) / 100 : null,
    dayLow: meta.regularMarketDayLow ? Math.round(meta.regularMarketDayLow * 100) / 100 : null,
    fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh ? Math.round(meta.fiftyTwoWeekHigh * 100) / 100 : null,
    fiftyTwoWeekLow: meta.fiftyTwoWeekLow ? Math.round(meta.fiftyTwoWeekLow * 100) / 100 : null,
    longName: meta.longName || meta.shortName || null,
    setups,
  };
}

export function classifyHeadlineTag(title) {
  const lower = String(title || '').toLowerCase();
  if (
    lower.includes('result') ||
    lower.includes('profit') ||
    lower.includes('quarter') ||
    lower.includes('q1') ||
    lower.includes('q2') ||
    lower.includes('q3') ||
    lower.includes('q4') ||
    lower.includes('earning')
  ) {
    return 'Earnings';
  }
  if (
    lower.includes('target') ||
    lower.includes('buy') ||
    lower.includes('sell') ||
    lower.includes('broker') ||
    lower.includes('upgrade') ||
    lower.includes('downgrade')
  ) {
    return 'Analyst';
  }
  if (
    lower.includes('rbi') ||
    lower.includes('sebi') ||
    lower.includes('order') ||
    lower.includes('tax') ||
    lower.includes('notice') ||
    lower.includes('penalty')
  ) {
    return 'Regulatory';
  }
  if (
    lower.includes('deal') ||
    lower.includes('acquire') ||
    lower.includes('stake') ||
    lower.includes('merger') ||
    lower.includes('contract') ||
    lower.includes('invest')
  ) {
    return 'Deal';
  }
  if (
    lower.includes('surge') ||
    lower.includes('jump') ||
    lower.includes('fall') ||
    lower.includes('high') ||
    lower.includes('low') ||
    lower.includes('rally') ||
    lower.includes('crash')
  ) {
    return 'Momentum';
  }
  return 'Macro';
}

export async function fetchGoogleNewsIN(ticker, limit = 5) {
  const cleanSym = String(ticker).replace(/\.NS|\.BO/i, '');
  const items = [];
  try {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      `${cleanSym} share price NSE`
    )}&hl=en-IN&gl=IN&ceid=IN:en`;
    const rssResp = await fetch(rssUrl, {
      headers: { 'User-Agent': CHROME_UA },
      signal: AbortSignal.timeout(7000),
    });

    if (rssResp.ok) {
      const xmlText = await rssResp.text();
      const itemMatches = xmlText.match(/<item>[\s\S]*?<\/item>/g) || [];
      for (let i = 0; i < Math.min(itemMatches.length, limit); i++) {
        const itemXml = itemMatches[i];
        const titleMatch = itemXml.match(/<title>([\s\S]*?)<\/title>/);
        const linkMatch = itemXml.match(/<link>([\s\S]*?)<\/link>/);
        const pubDateMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
        const sourceMatch = itemXml.match(/<source[^>]*>([\s\S]*?)<\/source>/);

        if (titleMatch && linkMatch) {
          const title = titleMatch[1].replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1').trim();
          const link = linkMatch[1].trim();
          const pubDate = pubDateMatch ? pubDateMatch[1].trim() : '';
          const source = sourceMatch
            ? sourceMatch[1].replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1').trim()
            : 'Financial Press';
          items.push({
            ticker,
            title,
            headline: title,
            link,
            tag: classifyHeadlineTag(title),
            source,
            time: pubDate
              ? new Date(pubDate).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Today',
          });
        }
      }
    }
  } catch (err) {
    console.warn(`RSS fetch failed for ${ticker}:`, err.message);
  }
  return items;
}
