import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Brain,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Target,
  KeyRound,
  Newspaper
} from 'lucide-react';
import { UserConfig } from '../../types';

interface AITradeCopilotProps {
  symbol: string;
  setupType: string;
  config: UserConfig | null;
  onApplyLevels?: (entry: number, stop: number, target: number) => void;
}

export const AITradeCopilot: React.FC<AITradeCopilotProps> = ({
  symbol,
  setupType,
  config,
  onApplyLevels
}) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [aiResult, setAiResult] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setAiResult(null);
    setErrorMsg(null);
  }, [symbol]);

  const handleRunAI = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          setupType,
          config
        })
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setAiResult(data);
      if (data.error) {
        setErrorMsg(data.error);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to reach AI analysis endpoint');
    } finally {
      setLoading(false);
    }
  };

  const getSignalBadge = (signal?: string) => {
    switch (signal) {
      case 'STRONG_BUY':
        return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40';
      case 'BUY_SETUP':
        return 'bg-sky-500/20 text-sky-400 border-sky-500/40';
      case 'WAIT':
        return 'bg-amber-500/20 text-amber-400 border-amber-500/40';
      default:
        return 'bg-rose-500/20 text-rose-400 border-rose-500/40';
    }
  };

  const quant = aiResult?.quant;
  const analysis = aiResult?.analysis;

  return (
    <div className="rounded-xl bg-card border border-indigo-500/30 p-6 space-y-5 relative overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-tr from-indigo-500 to-sky-500 text-white shadow-md shadow-indigo-500/20">
            <Brain className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-base font-bold text-white">AI Trade Copilot</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                Gemini 4 Hydrogen
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Combines live Yahoo Finance OHLCV candles, RSI/EMA/ORB metrics, and NSE news catalysts for {symbol}.
            </p>
          </div>
        </div>

        <button
          onClick={handleRunAI}
          disabled={loading}
          className="flex items-center justify-center space-x-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-bold text-xs transition shadow-lg shadow-indigo-500/20 disabled:opacity-50"
        >
          {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{loading ? 'Analyzing Live Data...' : 'Analyze Setup with AI'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Live Quantitative Metrics Strip */}
      {quant && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 p-4 rounded-xl bg-slate-950 border border-border text-xs font-mono">
          <div>
            <span className="text-[10px] text-slate-500 block">Live Price</span>
            <span className="text-white font-bold">₹{quant.lastPrice}</span>
            <span className={`ml-1.5 text-[10px] ${quant.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {quant.changePct >= 0 ? '+' : ''}{quant.changePct}%
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">15m ORB High/Low</span>
            <span className="text-sky-400 font-bold">
              {quant.orbHigh ? `₹${quant.orbHigh}` : 'N/A'}
            </span>
            <span className="text-slate-500"> / {quant.orbLow ? `₹${quant.orbLow}` : 'N/A'}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">Wilder RSI-14</span>
            <span className={`font-bold ${
              quant.rsi14 > 70 ? 'text-rose-400' : quant.rsi14 < 35 ? 'text-emerald-400' : 'text-slate-200'
            }`}>
              {quant.rsi14 ?? 'N/A'}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">20-Day EMA</span>
            <span className="text-slate-200 font-bold">{quant.ema20 ? `₹${quant.ema20}` : 'N/A'}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">ATR-14</span>
            <span className="text-amber-400 font-bold">{quant.atr14 ? `₹${quant.atr14}` : 'N/A'}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">Vol Ratio</span>
            <span className="text-slate-200 font-bold">{quant.volumeRatio ? `${quant.volumeRatio}x` : 'N/A'}</span>
          </div>
        </div>
      )}

      {/* API Key Setup Notice when not configured */}
      {aiResult && aiResult.ai_configured === false && (
        <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-500/30 flex items-start space-x-3 text-xs">
          <KeyRound className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-amber-300">Gemini API Key Required for AI Thesis Generation</div>
            <p className="text-slate-300 leading-relaxed">
              Live Yahoo Finance indicators above are active. Add <code className="bg-slate-900 px-1.5 py-0.5 rounded font-mono text-amber-300">GEMINI_API_KEY</code> in your Vercel Project Settings (Environment Variables) and redeploy to generate full Gemini 4 Hydrogen trade verdicts.
            </p>
          </div>
        </div>
      )}

      {/* Gemini Structured Analysis Output */}
      {analysis && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-950 border border-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <span className={`px-3 py-1 rounded-full border text-xs font-mono font-bold ${getSignalBadge(analysis.signal)}`}>
                  {analysis.signal.replace('_', ' ')}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-border text-[11px] font-mono text-slate-300">
                  Confidence: <strong className="text-white">{analysis.confidence}%</strong>
                </span>
                <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-border text-[11px] font-mono text-indigo-300">
                  Regime: {analysis.regime}
                </span>
              </div>

              {onApplyLevels && analysis.entry_price > 0 && (
                <button
                  onClick={() => onApplyLevels(analysis.entry_price, analysis.stop_loss, analysis.target_price)}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-xs font-bold transition"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>Apply AI Levels to Exit Plan</span>
                </button>
              )}
            </div>

            <p className="text-xs text-slate-200 leading-relaxed">{analysis.summary}</p>

            {/* Suggested Levels */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-border/60 font-mono text-xs">
              <div>
                <span className="text-slate-500 text-[10px] block">AI Entry</span>
                <span className="text-sky-400 font-bold">₹{analysis.entry_price}</span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] block">AI Stop-Loss</span>
                <span className="text-rose-400 font-bold">₹{analysis.stop_loss}</span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] block">AI Target</span>
                <span className="text-emerald-400 font-bold">₹{analysis.target_price}</span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] block">Reward : Risk</span>
                <span className="text-white font-bold">{analysis.reward_risk}R</span>
              </div>
            </div>
          </div>

          {/* Bull vs Risk Factors */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-emerald-950/15 border border-emerald-500/20 space-y-2">
              <div className="font-bold text-emerald-400 flex items-center space-x-1.5">
                <TrendingUp className="w-4 h-4" />
                <span>Bullish Evidence</span>
              </div>
              <ul className="space-y-1 text-slate-300 list-disc list-inside">
                {(analysis.bull_factors || []).map((item: string, idx: number) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-rose-950/15 border border-rose-500/20 space-y-2">
              <div className="font-bold text-rose-400 flex items-center space-x-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>Risk & Invalidation Factors</span>
              </div>
              <ul className="space-y-1 text-slate-300 list-disc list-inside">
                {(analysis.risk_factors || []).map((item: string, idx: number) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* News Impact & Checklist */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-950 border border-border space-y-1.5">
              <div className="font-bold text-sky-400 flex items-center space-x-1.5">
                <Newspaper className="w-4 h-4" />
                <span>News & Catalyst Impact</span>
              </div>
              <p className="text-slate-300 leading-relaxed">{analysis.news_impact}</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-950 border border-border space-y-1.5">
              <div className="font-bold text-indigo-300 flex items-center space-x-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Pre-Trade Checklist</span>
              </div>
              <ul className="space-y-1 text-slate-300">
                {(analysis.action_checklist || []).map((step: string, idx: number) => (
                  <li key={idx}>• {step}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
