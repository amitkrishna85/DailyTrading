import { GoogleGenAI } from '@google/genai';
import {
  computeQuantMetrics,
  fetchGoogleNewsIN,
  fetchYahooChart,
  normalizeNseSymbol,
  setCors,
} from '../_lib/market.js';

const FUNDAMENTAL_SCHEMA = {
  type: 'object',
  properties: {
    company_summary: { type: 'string' },
    earnings_outlook: { type: 'string' },
    key_catalysts: { type: 'array', items: { type: 'string' } },
    key_risks: { type: 'array', items: { type: 'string' } },
    valuation_stance: { type: 'string' },
  },
  required: [
    'company_summary',
    'earnings_outlook',
    'key_catalysts',
    'key_risks',
    'valuation_stance',
  ],
};

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const body = req.body || {};
  const ticker = normalizeNseSymbol(body.ticker || 'RELIANCE.NS');

  try {
    const [yearlyRes, newsRes] = await Promise.allSettled([
      fetchYahooChart(ticker, '1y', '1d'),
      fetchGoogleNewsIN(ticker, 6),
    ]);

    const yearly = yearlyRes.status === 'fulfilled' ? yearlyRes.value : { bars: [], meta: {} };
    const news = newsRes.status === 'fulfilled' ? newsRes.value : [];
    const quant = computeQuantMetrics([], yearly.bars, yearly.meta);

    const bars = yearly.bars;
    const calcReturn = (lookback) => {
      if (bars.length <= lookback) return null;
      const past = bars[bars.length - 1 - lookback].close;
      const cur = bars[bars.length - 1].close;
      return past > 0 ? Math.round(((cur - past) / past) * 10000) / 100 : null;
    };

    const ret1m = calcReturn(21);
    const ret3m = calcReturn(63);
    const ret6m = calcReturn(126);
    const ret1y = bars.length > 2 ? Math.round(((bars[bars.length - 1].close - bars[0].close) / bars[0].close) * 10000) / 100 : null;

    const dist52wHigh =
      quant.fiftyTwoWeekHigh && quant.lastPrice
        ? Math.round(((quant.lastPrice - quant.fiftyTwoWeekHigh) / quant.fiftyTwoWeekHigh) * 10000) / 100
        : null;

    let aiSummary = null;
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (apiKey) {
      try {
        const client = new GoogleGenAI({ apiKey });
        const headlinesText =
          news.map((n, i) => `${i + 1}. [${n.tag}] ${n.title} (${n.source})`).join('\n') ||
          'No headlines found.';
        const interaction = await client.interactions.create({
          model: 'gemini-4-hydrogen',
          store: false,
          system_instruction:
            'You are an Indian Equities (NSE/BSE) fundamental and earnings analyst. Base your assessment strictly on the provided Yahoo Finance market performance data and news headlines, using ₹ INR only.',
          input: `Analyze ${ticker} (${quant.longName || ticker}):
- Current Price: ₹${quant.lastPrice}
- 52-Week Range: ₹${quant.fiftyTwoWeekLow ?? 'N/A'} - ₹${quant.fiftyTwoWeekHigh ?? 'N/A'} (${dist52wHigh ?? 'N/A'}% from 52W High)
- Returns: 1M=${ret1m ?? 'N/A'}%, 3M=${ret3m ?? 'N/A'}%, 6M=${ret6m ?? 'N/A'}%, 1Y=${ret1y ?? 'N/A'}%
- 20D SMA: ₹${quant.sma20 ?? 'N/A'}, RSI-14: ${quant.rsi14 ?? 'N/A'}, ATR-14: ₹${quant.atr14 ?? 'N/A'}
- Recent Headlines:\n${headlinesText}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: FUNDAMENTAL_SCHEMA,
          },
        });
        const cleanJson = (interaction.output_text || '{}')
          .replace(/^```json\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        aiSummary = JSON.parse(cleanJson);
      } catch (aiErr) {
        console.warn('Gemini fundamental commentary skipped:', aiErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      command: `facts.py ${ticker} --json`,
      stdout: `Fetched live 1Y Yahoo Finance metrics & ${news.length} news headlines for ${ticker}.`,
      stderr: '',
      facts: {
        ticker,
        company_name: quant.longName || ticker,
        exchange: yearly.meta?.fullExchangeName || 'NSE',
        currency: 'INR (₹)',
        live_quote: {
          price: quant.lastPrice,
          prev_close: quant.prevClose,
          change_pct: quant.changePct,
          day_high: quant.dayHigh,
          day_low: quant.dayLow,
          fifty_two_week_high: quant.fiftyTwoWeekHigh,
          fifty_two_week_low: quant.fiftyTwoWeekLow,
          distance_from_52w_high_pct: dist52wHigh,
        },
        performance_and_technicals: {
          return_1m_pct: ret1m,
          return_3m_pct: ret3m,
          return_6m_pct: ret6m,
          return_1y_pct: ret1y,
          sma_20: quant.sma20,
          ema_20: quant.ema20,
          rsi_14: quant.rsi14,
          atr_14: quant.atr14,
          avg_volume_20d: quant.avgVolume20,
          latest_volume: quant.latestVolume,
        },
        recent_headlines: news,
        ai_brief: aiSummary,
        ai_configured: Boolean(apiKey),
      },
    });
  } catch (err) {
    return res.status(200).json({
      success: false,
      command: `facts.py ${ticker} --json`,
      stdout: '',
      stderr: err.message,
      facts: null,
    });
  }
}
