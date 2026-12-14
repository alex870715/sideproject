"""Public daily closes only. Never accept arbitrary symbols or upstream URLs."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta
from http.server import BaseHTTPRequestHandler
import json
from math import isfinite
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from desk import BENCH, NAMES, OVERSEAS, WATCH, ZONES, closed_series, cutoff, dashboard

CATALOG = json.loads((Path(__file__).resolve().parents[1] / "symbols.json").read_text("utf-8"))


def quote_data(symbol, bars, name):
    return {"symbol": symbol, "name": name,
            "bars": [[d.isoformat(), p] for d, p in bars[-60:]]}


def history(symbol):
    for host in ("query1", "query2"):
        try:
            url = f"https://{host}.finance.yahoo.com/v8/finance/chart/{quote(symbol)}?range=3mo&interval=1d"
            req = Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urlopen(req, timeout=4) as response:
                result = json.load(response)["chart"]["result"][0]
            zone = ZoneInfo(result["meta"]["exchangeTimezoneName"])
            closes = result["indicators"]["quote"][0]["close"]
            prices = {datetime.fromtimestamp(t, zone).date(): float(c)
                      for t, c in zip(result["timestamp"], closes) if c and c > 0 and isfinite(c)}
            return sorted(prices.items())
        except Exception:
            continue
    return []


def morning(history_fn, now):
    """An Asia/Taipei morning edition, never using the TW close that comes later."""
    local = now.astimezone(ZoneInfo(ZONES["台股"]))
    day = local.date() - timedelta(days=int(local.time() < time(6, 15)))
    anchor = datetime.combine(day, time(6, 15), tzinfo=local.tzinfo)
    markets = {
        "美股": ["^GSPC", "^IXIC", "^SOX", "TSM", "NVDA", "AMD"],
        "台股": ["^TWII", "2330.TW", "2454.TW", "2317.TW"],
    }
    quotes = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        tasks = {s: pool.submit(history_fn, s) for group in markets.values() for s in group}
        for market, symbols in markets.items():
            end = cutoff(market, anchor.astimezone(ZoneInfo(ZONES[market])))
            for s in symbols:
                bars = [(d, p) for d, p in tasks[s].result() if d <= end]
                quotes[s] = quote_data(s, bars, NAMES[s])
    return {"date": day.isoformat(), "cutoff": anchor.isoformat(timespec="minutes"),
            "asOf": local.isoformat(timespec="seconds"), "quotes": quotes,
            "complete": all(len(q["bars"]) >= 2 for q in quotes.values())}


def report(params):
    if params.get("format") == ["morning"]:
        return morning(history, datetime.now(ZoneInfo("Asia/Taipei")))
    market = "美股" if params.get("market") == ["us"] else "台股"
    now = datetime.now(ZoneInfo(ZONES[market]))
    if params.get("format") == ["extras"]:
        catalog = CATALOG["us" if market == "美股" else "tw"]
        symbols = list(dict.fromkeys(params.get("stock", [])))
        if not 1 <= len(symbols) <= 8 or any(s not in catalog for s in symbols):
            return {"error": "Invalid selection"}
        end = cutoff(market, now)
        with ThreadPoolExecutor(max_workers=8) as pool:
            stocks = [quote_data(s, [(d,p) for d,p in bars if d <= end], catalog[s])
                      for s, bars in zip(symbols, pool.map(history, symbols))]
        return {"stocks": stocks, "complete": all(len(q["bars"]) >= 2 for q in stocks)}
    mode = params.get("mode", ["auto"])[0]
    pre = mode == "pre" if mode in ("pre", "post") else cutoff(market, now) < now.date()
    choices = WATCH[market]
    # Send one bounded snapshot per market. The user's selections stay in the browser.
    interactive = params.get("format") == ["series"]
    watch = choices if interactive else [s for s in choices if s in params.get("stock", [])] or choices
    symbols = [BENCH[market]] + OVERSEAS[market] + watch
    with ThreadPoolExecutor(max_workers=8) as pool:
        data = dict(zip(symbols, pool.map(history, symbols)))
    closed = closed_series(market, now, watch, data)
    complete = all(len(v) >= 2 for v in closed.values())
    if interactive:
        def item(s):
            return quote_data(s, closed[s], NAMES[s])

        return dict(date=now.date().isoformat(), asOf=now.isoformat(timespec="seconds"),
                    pre=pre, complete=complete, index=item(BENCH[market]),
                    world=[item(s) for s in OVERSEAS[market]],
                    stocks=[item(s) for s in watch])

    day, messages, html = dashboard(market, now, pre, watch, data)
    return dict(date=str(now.date()), day=str(day or "未知"), messages=messages,
                html=html, pre=pre, choices={s: NAMES[s] for s in choices},
                complete=complete)


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        target = urlsplit(self.path)
        params = parse_qs(target.query)
        if target.path == "/api/morning":
            params = {"format": ["morning"]}
        result = report(params)
        body = json.dumps(result, ensure_ascii=False).encode()
        self.send_response(400 if "error" in result else 200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        ttl = 300
        if "cutoff" in result:
            # Morning cache must never carry over to the next Taipei edition.
            rollover = datetime.fromisoformat(result["cutoff"]) + timedelta(days=1)
            ttl = max(0, min(3600, int((rollover-datetime.now(rollover.tzinfo)).total_seconds()) - 1))
        self.send_header("Cache-Control", f"public, max-age=0, s-maxage={ttl}" if result.get("complete") and ttl else "no-store")
        self.end_headers()
        self.wfile.write(body)
