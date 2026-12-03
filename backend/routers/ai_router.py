import json
import os
import urllib.request
import urllib.error
from fastapi import APIRouter, Query
from pydantic import BaseModel
from typing import Optional, Dict, Any, List

from backend.routers.charts_router import get_chart_bars, yahoo_symbol
from backend.routers.news_router import fetch_news, NewsRequest

router = APIRouter(prefix="/api/ai", tags=["Gemini AI Analysis"])

ANALYSIS_SCHEMA = {
    "type": "object",
    "properties": {
        "signal": {"type": "string", "enum": ["STRONG_BUY", "BUY_SETUP", "WAIT", "AVOID"]},
        "confidence": {"type": "number"},
        "regime": {"type": "string", "enum": ["TRENDING_UP", "RANGE_BOUND", "HIGH_VOLATILITY", "BREAKDOWN"]},
        "summary": {"type": "string"},
        "entry_price": {"type": "number"},
        "stop_loss": {"type": "number"},
        "target_price": {"type": "number"},
        "reward_risk": {"type": "number"},
        "bull_factors": {"type": "array", "items": {"type": "string"}},
        "risk_factors": {"type": "array", "items": {"type": "string"}},
        "news_impact": {"type": "string"},
        "action_checklist": {"type": "array", "items": {"type": "string"}},
    },
    "required": [
        "signal",
        "confidence",
        "regime",
        "summary",
        "entry_price",
        "stop_loss",
        "target_price",
        "reward_risk",
        "bull_factors",
        "risk_factors",
        "news_impact",
        "action_checklist",
    ],
}


class AIAnalyzeRequest(BaseModel):
    symbol: str = "RELIANCE.NS"
    setupType: str = "orb"
    config: Optional[Dict[str, Any]] = None


def _calc_ema(values: List[float], period: int) -> Optional[float]:
    if len(values) < period:
        return None
    k = 2.0 / (period + 1)
    ema = sum(values[:period]) / period
    for v in values[period:]:
        ema = v * k + ema * (1.0 - k)
    return round(ema, 2)


def _calc_rsi14(closes: List[float]) -> Optional[float]:
    if len(closes) < 15:
        return None
    gains, losses = 0.0, 0.0
    for i in range(1, 15):
        diff = closes[i] - closes[i - 1]
        if diff >= 0:
            gains += diff
        else:
            losses -= diff
    avg_g, avg_l = gains / 14.0, losses / 14.0
    for i in range(15, len(closes)):
        diff = closes[i] - closes[i - 1]
        avg_g = (avg_g * 13 + max(diff, 0.0)) / 14.0
        avg_l = (avg_l * 13 + max(-diff, 0.0)) / 14.0
    if avg_l == 0:
        return 100.0
    rs = avg_g / avg_l
    return round(100.0 - (100.0 / (1.0 + rs)), 2)


def _compute_quant(intraday_bars: List[Dict[str, Any]], daily_bars: List[Dict[str, Any]], reg_price: Optional[float]) -> Dict[str, Any]:
    active = daily_bars if len(daily_bars) >= 15 else intraday_bars
    closes = [b["close"] for b in active if b.get("close") is not None]
    last_bar = intraday_bars[-1] if intraday_bars else (daily_bars[-1] if daily_bars else {})
    last_price = float(reg_price or last_bar.get("close") or 0)
    prev_close = float(daily_bars[-2]["close"]) if len(daily_bars) >= 2 else last_price
    change_pct = round(((last_price - prev_close) / prev_close) * 100, 2) if prev_close else 0.0

    sma20 = round(sum(closes[-20:]) / 20, 2) if len(closes) >= 20 else None
    ema20 = _calc_ema(closes, 20)
    rsi14 = _calc_rsi14(closes)

    orb_high = max((b["high"] for b in intraday_bars[:3]), default=None) if len(intraday_bars) >= 3 else None
    orb_low = min((b["low"] for b in intraday_bars[:3]), default=None) if len(intraday_bars) >= 3 else None

    vols = [b["volume"] for b in daily_bars if b.get("volume", 0) > 0]
    avg_vol = round(sum(vols[-20:]) / min(20, len(vols))) if len(vols) >= 5 else None
    latest_vol = int(last_bar.get("volume") or 0)
    vol_ratio = round(latest_vol / avg_vol, 2) if avg_vol and latest_vol else None

    return {
        "lastPrice": round(last_price, 2),
        "prevClose": round(prev_close, 2),
        "changePct": change_pct,
        "sma20": sma20,
        "ema20": ema20,
        "rsi14": rsi14,
        "orbHigh": round(orb_high, 2) if orb_high else None,
        "orbLow": round(orb_low, 2) if orb_low else None,
        "avgVolume20": avg_vol,
        "latestVolume": latest_vol,
        "volumeRatio": vol_ratio,
        "setups": [],
    }


def _call_gemini_structured(api_key: str, system_instruction: str, prompt_input: str) -> Dict[str, Any]:
    try:
        from google import genai  # type: ignore

        client = genai.Client(api_key=api_key)
        interaction = client.interactions.create(
            model="gemini-4-hydrogen",
            store=False,
            system_instruction=system_instruction,
            input=prompt_input,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": ANALYSIS_SCHEMA,
            },
        )
        raw = (interaction.output_text or "{}").strip()
        if raw.startswith("```"):
            raw = raw.strip("`").replace("json\n", "", 1).strip()
        return json.loads(raw)
    except ImportError:
        payload = json.dumps({
            "model": "gemini-4-hydrogen",
            "store": False,
            "system_instruction": system_instruction,
            "input": prompt_input,
            "response_format": {
                "type": "text",
                "mime_type": "application/json",
                "schema": ANALYSIS_SCHEMA,
            },
        }).encode("utf-8")
        req = urllib.request.Request(
            "https://generativelanguage.googleapis.com/v1/interactions",
            data=payload,
            headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        text_parts = []
        for step in body.get("steps", []):
            if step.get("type") == "model_output":
                for c in step.get("content", []):
                    if c.get("type") == "text" and c.get("text"):
                        text_parts.append(c["text"])
        raw = "".join(text_parts).strip() or "{}"
        return json.loads(raw)


@router.post("/analyze")
async def analyze_trade_with_ai(req: AIAnalyzeRequest, user: str = Query(default="default")):
    symbol = yahoo_symbol(req.symbol)
    if not symbol.endswith(".NS") and not symbol.endswith(".BO"):
        symbol = f"{symbol}.NS"

    intraday = get_chart_bars(symbol=symbol, range_str="1d", interval="5m")
    daily = get_chart_bars(symbol=symbol, range_str="3mo", interval="1d")
    news_res = await fetch_news(NewsRequest(tickers=symbol, hours=24), user=user)
    news_items = news_res.get("items", [])
    quant = _compute_quant(intraday.get("bars", []), daily.get("bars", []), intraday.get("regularMarketPrice"))

    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        return {
            "success": True,
            "ai_configured": False,
            "model": "gemini-4-hydrogen",
            "symbol": symbol,
            "quant": quant,
            "news": news_items,
            "analysis": None,
            "message": "Set GEMINI_API_KEY in your environment to enable Gemini 4 Hydrogen AI trade analysis.",
        }

    cfg = req.config or {}
    headlines = "\n".join(
        f"- [{n.get('tag', 'News')}] {n.get('title', '')}" for n in news_items[:5]
    ) or "No recent news headlines retrieved."

    prompt_input = (
        f"Analyze Indian NSE/BSE stock {symbol} for setup {req.setupType.upper()}.\n"
        f"Current Price: ₹{quant['lastPrice']} | Prev Close: ₹{quant['prevClose']} ({quant['changePct']}%)\n"
        f"15m ORB High/Low: ₹{quant['orbHigh']} / ₹{quant['orbLow']}\n"
        f"20D SMA/EMA: ₹{quant['sma20']} / ₹{quant['ema20']} | RSI-14: {quant['rsi14']}\n"
        f"Recent 5m bars: {json.dumps(intraday.get('bars', [])[-12:])}\n"
        f"Headlines:\n{headlines}\n"
        f"Risk Budget: Capital ₹{cfg.get('budget', 500000)}, Max Loss/Trade ₹{cfg.get('max_loss_per_trade_usd', 5000)}, "
        f"Flat by {cfg.get('flat_by', '15:15')} IST."
    )

    try:
        analysis = _call_gemini_structured(
            api_key,
            "You are an Indian Equities (NSE/BSE) intraday quantitative risk analyst. Use exact INR (₹) levels from the data.",
            prompt_input,
        )
        return {
            "success": True,
            "ai_configured": True,
            "model": "gemini-4-hydrogen",
            "symbol": symbol,
            "quant": quant,
            "news": news_items,
            "analysis": analysis,
        }
    except Exception as e:
        return {
            "success": False,
            "ai_configured": True,
            "model": "gemini-4-hydrogen",
            "symbol": symbol,
            "quant": quant,
            "news": news_items,
            "analysis": None,
            "error": str(e),
        }
