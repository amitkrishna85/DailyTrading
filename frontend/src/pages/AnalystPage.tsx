import React, { useState } from 'react';
import { useUser } from '../context/UserContext';
import { LineChart, Search, RefreshCw, Sparkles, TrendingUp, AlertTriangle, ExternalLink } from 'lucide-react';

export const AnalystPage: React.FC = () => {
  const { activeUser, addRawLog } = useUser();
  const [ticker, setTicker] = useState<string>('RELIANCE.NS');
  const [quarters, setQuarters] = useState<number>(8);
  const [loading, setLoading] = useState<boolean>(false);
  const [factsData, setFactsData] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFetchFacts = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/analyst/facts?user=${encodeURIComponent(activeUser)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker, quarters })
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      addRawLog({ title: `Analyst: ${ticker}`, command: data.command, stdout: data.stdout, stderr: data.stderr });
      if (data.facts) {
        setFactsData(data.facts);
      } else {
        setErrorMsg(data.stderr || 'No market facts returned for this symbol.');
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to fetch financial facts.');
    } finally {
      setLoading(false);
    }
  };

  const quote = factsData?.live_quote;
  const perf = factsData?.performance_and_technicals;
  const aiBrief = factsData?.ai_brief;

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center space-x-2">
          <LineChart className="w-6 h-6 text-primary" />
          <span>Earnings & Fundamentals Analyst</span>
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Live NSE/BSE market performance, 52-week range, news catalysts, and Gemini 4 Hydrogen fundamental brief.
        </p>
      </div>

      {/* Query Bar */}
      <div className="p-6 rounded-xl bg-card border border-border flex flex-col md:flex-row gap-4 items-end">
        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Company Ticker</label>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              value={ticker}
              onChange={(e) => setTicker(e.target.value.toUpperCase())}
              placeholder="e.g. RELIANCE.NS, TCS.NS, INFY.NS"
              className="w-full bg-slate-950 border border-border rounded-lg pl-9 pr-3 py-2 text-sm text-slate-200 font-mono uppercase focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        <div className="w-44">
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Lookback</label>
          <select
            value={quarters}
            onChange={(e) => setQuarters(Number(e.target.value))}
            className="w-full bg-slate-950 border border-border rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-primary"
          >
            <option value={4}>Last 4 Quarters</option>
            <option value={8}>Last 8 Quarters</option>
            <option value={12}>Last 12 Quarters</option>
          </select>
        </div>

        <div>
          <button
            onClick={handleFetchFacts}
            disabled={loading}
            className="flex items-center space-x-2 px-5 py-2 rounded-lg bg-primary text-slate-950 font-bold text-sm hover:bg-sky-400 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Analyzing...' : 'Pull Live Analysis'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Results View */}
      {factsData ? (
        <div className="space-y-6">
          {/* Live Market Snapshot */}
          {quote ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-card border border-border">
                <div className="text-xs text-slate-400">Live Price ({factsData.ticker})</div>
                <div className="text-xl font-bold font-mono text-white mt-1">₹{quote.price}</div>
                <div className={`text-xs font-mono mt-0.5 ${quote.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {quote.change_pct >= 0 ? '+' : ''}{quote.change_pct}% vs prev close
                </div>
              </div>
              <div className="p-4 rounded-xl bg-card border border-border">
                <div className="text-xs text-slate-400">52-Week Range</div>
                <div className="text-sm font-bold font-mono text-white mt-1">
                  ₹{quote.fifty_two_week_low ?? 'N/A'} - ₹{quote.fifty_two_week_high ?? 'N/A'}
                </div>
                <div className="text-[11px] text-slate-400 font-mono mt-1">
                  {quote.distance_from_52w_high_pct !== null ? `${quote.distance_from_52w_high_pct}% from 52W High` : ''}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-card border border-border">
                <div className="text-xs text-slate-400">Multi-Period Returns</div>
                <div className="text-xs font-mono text-slate-200 mt-1 space-y-0.5">
                  <div>1M: <strong className={perf?.return_1m_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{perf?.return_1m_pct ?? 'N/A'}%</strong> | 3M: <strong className={perf?.return_3m_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{perf?.return_3m_pct ?? 'N/A'}%</strong></div>
                  <div>6M: <strong className={perf?.return_6m_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{perf?.return_6m_pct ?? 'N/A'}%</strong> | 1Y: <strong className={perf?.return_1y_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{perf?.return_1y_pct ?? 'N/A'}%</strong></div>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-card border border-border">
                <div className="text-xs text-slate-400">Trend & Volatility</div>
                <div className="text-xs font-mono text-slate-200 mt-1 space-y-0.5">
                  <div>20D EMA: <strong className="text-sky-400">₹{perf?.ema_20 ?? 'N/A'}</strong></div>
                  <div>RSI-14: <strong>{perf?.rsi_14 ?? 'N/A'}</strong> | ATR-14: <strong>₹{perf?.atr_14 ?? 'N/A'}</strong></div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-card border border-border">
              <pre className="p-4 rounded-lg bg-slate-950 border border-border text-xs font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap">
                {JSON.stringify(factsData, null, 2)}
              </pre>
            </div>
          )}

          {/* Gemini AI Fundamental Brief */}
          {aiBrief && (
            <div className="p-6 rounded-xl bg-card border border-indigo-500/30 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-white font-bold text-sm">
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                  <span>Gemini 4 Hydrogen Fundamental & Earnings Brief</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  {aiBrief.valuation_stance}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{aiBrief.company_summary}</p>
              <div className="p-3 rounded-lg bg-slate-950 border border-border text-xs text-slate-300">
                <strong className="text-sky-400">Outlook: </strong>{aiBrief.earnings_outlook}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-lg bg-emerald-950/15 border border-emerald-500/20 space-y-1.5">
                  <div className="font-bold text-emerald-400 flex items-center space-x-1.5">
                    <TrendingUp className="w-4 h-4" />
                    <span>Key Catalysts</span>
                  </div>
                  <ul className="list-disc list-inside text-slate-300 space-y-1">
                    {(aiBrief.key_catalysts || []).map((c: string, i: number) => <li key={i}>{c}</li>)}
                  </ul>
                </div>
                <div className="p-4 rounded-lg bg-rose-950/15 border border-rose-500/20 space-y-1.5">
                  <div className="font-bold text-rose-400 flex items-center space-x-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Key Risks</span>
                  </div>
                  <ul className="list-disc list-inside text-slate-300 space-y-1">
                    {(aiBrief.key_risks || []).map((r: string, i: number) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Recent Headlines */}
          {Array.isArray(factsData.recent_headlines) && factsData.recent_headlines.length > 0 && (
            <div className="p-6 rounded-xl bg-card border border-border space-y-3">
              <h3 className="text-sm font-semibold text-white">Recent Corporate & Earnings Coverage</h3>
              <div className="space-y-2">
                {factsData.recent_headlines.map((item: any, idx: number) => (
                  <a
                    key={idx}
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between p-3 rounded-lg bg-slate-950 border border-border hover:border-primary/40 transition text-xs"
                  >
                    <span className="text-slate-200 hover:text-primary">{item.title}</span>
                    <div className="flex items-center space-x-2 text-slate-400 shrink-0 ml-3">
                      <span className="font-mono text-[10px]">{item.source}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-primary" />
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-12 rounded-xl bg-card border border-border text-center text-xs text-slate-500 italic">
          Enter an NSE ticker above and click "Pull Live Analysis" to inspect Yahoo Finance metrics, catalysts, and AI brief.
        </div>
      )}
    </div>
  );
};
