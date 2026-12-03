import { GoogleGenAI } from '@google/genai';
import {
  computeQuantMetrics,
  fetchGoogleNewsIN,
  fetchYahooChart,
  normalizeNseSymbol,
  setCors,
} from '../_lib/market.js';

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    signal: {
      type: 'string',
      enum: ['STRONG_BUY', 'BUY_SETUP', 'WAIT', 'AVOID'],
    },
    confidence: { type: 'number' },
    regime: {
      type: 'string',
      enum: ['TRENDING_UP', 'RANGE_BOUND', 'HIGH_VOLATILITY', 'BREAKDOWN'],
    },
    summary: { type: 'string' },
    entry_price: { type: 'number' },
    stop_loss: { type: 'number' },
    target_price: { type: 'number' },
    reward_risk: { type: 'number' },
    bull_factors: { type: 'array', items: { type: 'string' } },
    risk_factors: { type: 'array', items: { type: 'string' } },
    news_impact: { type: 'string' },
    action_checklist: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'signal',
    'confidence',
    'regime',
    'summary',
    'entry_price',
    'stop_loss',
    'target_price',
    'reward_risk',
    'bull_factors',
    'risk_factors',
    'news_impact',
    'action_checklist',
  ],
};

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const body = req.body || {};
  const symbol = normalizeNseSymbol(body.symbol || req.query?.symbol || 'RELIANCE.NS');
  const setupType = body.setupType || 'orb';
  const userConfig = body.config || {};

  // Fetch real live Yahoo Finance data & Google News India headlines in parallel
  const [intradayRes, dailyRes, newsRes] = await Promise.allSettled([
    fetchYahooChart(symbol, '1d', '5m'),
    fetchYahooChart(symbol, '3mo', '1d'),
    fetchGoogleNewsIN(symbol, 5),
  ]);

  const intradayData = intradayRes.status === 'fulfilled' ? intradayRes.value : { bars: [], meta: {} };
  const dailyData = dailyRes.status === 'fulfilled' ? dailyRes.value : { bars: [], meta: {} };
  const newsItems = newsRes.status === 'fulfilled' ? newsRes.value : [];

  const meta =
    Object.keys(intradayData.meta || {}).length > 0 ? intradayData.meta : dailyData.meta || {};
  const quant = computeQuantMetrics(intradayData.bars, dailyData.bars, meta);

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return res.status(200).json({
      success: true,
      ai_configured: false,
      model: 'gemini-4-hydrogen',
      symbol,
      quant,
      news: newsItems,
      analysis: null,
      message:
        'GEMINI_API_KEY is not set in Vercel Environment Variables. Live Yahoo Finance metrics are shown; add GEMINI_API_KEY to enable Gemini 4 Hydrogen AI analysis.',
    });
  }

  try {
    const recentIntraday = intradayData.bars.slice(-15);
    const recentDaily = dailyData.bars.slice(-10);
    const headlinesText =
      newsItems.length > 0
        ? newsItems.map((n, i) => `${i + 1}. [${n.tag}] ${n.title} (${n.source}, ${n.time})`).join('\n')
        : 'No recent news headlines retrieved.';

    const promptInput = `
Analyze the Indian NSE/BSE stock ${symbol} (${quant.longName || symbol}) for an intraday setup (${setupType.toUpperCase()}).

LIVE YAHOO FINANCE MARKET METRICS (INR ₹, IST):
- Current Price: ₹${quant.lastPrice}
- Previous Close: ₹${quant.prevClose} (${quant.changePct >= 0 ? '+' : ''}${quant.changePct}%)
- Day High / Low: ₹${quant.dayHigh ?? 'N/A'} / ₹${quant.dayLow ?? 'N/A'}
- 52-Week High / Low: ₹${quant.fiftyTwoWeekHigh ?? 'N/A'} / ₹${quant.fiftyTwoWeekLow ?? 'N/A'}
- 15-min Opening Range High / Low: ₹${quant.orbHigh ?? 'N/A'} / ₹${quant.orbLow ?? 'N/A'}
- 20-Day SMA / EMA: ₹${quant.sma20 ?? 'N/A'} / ₹${quant.ema20 ?? 'N/A'}
- Wilder RSI-14: ${quant.rsi14 ?? 'N/A'}
- ATR-14: ₹${quant.atr14 ?? 'N/A'}
- Volume Ratio vs 20d Avg: ${quant.volumeRatio ?? 'N/A'}x
- Rule-Based Detected Setups: ${quant.setups.length > 0 ? quant.setups.join(', ') : 'None triggered yet'}

RECENT 5-MINUTE INTRADAY BARS (latest ${recentIntraday.length}):
${JSON.stringify(recentIntraday)}

RECENT DAILY BARS (latest ${recentDaily.length}):
${JSON.stringify(recentDaily)}

RECENT NEWS HEADLINES:
${headlinesText}

TRADER RISK PARAMETERS (INR ₹, IST):
- Account Budget: ₹${userConfig.budget || 500000}
- Max Loss Per Trade: ₹${userConfig.max_loss_per_trade_usd || 5000}
- Min Reward:Risk Required: ${userConfig.min_reward_risk || 1.5}
- Trading Window: ${userConfig.no_entries_before || '09:20'} - ${userConfig.no_entries_after || '14:30'} IST (Flat by ${userConfig.flat_by || '15:15'} IST)

Provide a disciplined, quantitative intraday assessment. Use ONLY exact numbers from the data above and ₹ INR pricing. If R:R or setup quality is weak, recommend WAIT or AVOID rather than forcing a buy.
`.trim();

    const client = new GoogleGenAI({ apiKey });
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are a disciplined Indian Equities (NSE/BSE) intraday quantitative risk analyst. Always cite exact INR (₹) price levels from the provided Yahoo Finance bars, respect the trader risk rules and IST intraday flat-by schedule, and never invent price numbers.',
      input: promptInput,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
    });

    const rawText = (interaction.output_text || '{}')
      .replace(/^```json\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const analysis = JSON.parse(rawText);

    return res.status(200).json({
      success: true,
      ai_configured: true,
      model: 'gemini-4-hydrogen',
      symbol,
      quant,
      news: newsItems,
      analysis,
      usage: interaction.usage || null,
    });
  } catch (err) {
    console.error('Gemini AI analysis failed:', err);
    return res.status(200).json({
      success: false,
      ai_configured: true,
      model: 'gemini-4-hydrogen',
      symbol,
      quant,
      news: newsItems,
      analysis: null,
      error: err?.message || 'Gemini AI request failed',
    });
  }
}
