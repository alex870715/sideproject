"""Public daily closes only. Never accept arbitrary symbols or upstream URLs."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import BaseHTTPRequestHandler
import json
from math import isfinite
from urllib.parse import parse_qs, quote, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from desk import BENCH, NAMES, OVERSEAS, WATCH, ZONES, closed_series, cutoff, dashboard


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


def report(params):
    market = "美股" if params.get("market") == ["us"] else "台股"
    now = datetime.now(ZoneInfo(ZONES[market]))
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
        def quote_data(s):
            return {"symbol": s, "name": NAMES[s],
                    "bars": [[d.isoformat(), p] for d, p in closed[s][-60:]]}

        return dict(date=now.date().isoformat(), asOf=now.isoformat(timespec="seconds"),
                    pre=pre, complete=complete, index=quote_data(BENCH[market]),
                    world=[quote_data(s) for s in OVERSEAS[market]],
                    stocks=[quote_data(s) for s in watch])

    day, messages, html = dashboard(market, now, pre, watch, data)
    return dict(date=str(now.date()), day=str(day or "未知"), messages=messages,
                html=html, pre=pre, choices={s: NAMES[s] for s in choices},
                complete=complete)


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        result = report(parse_qs(urlsplit(self.path).query))
        body = json.dumps(result, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "public, max-age=0, s-maxage=300" if result["complete"] else "no-store")
        self.end_headers()
        self.wfile.write(body)
