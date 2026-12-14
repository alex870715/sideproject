from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

ZONES = {"台股": "Asia/Taipei", "美股": "America/New_York"}
BENCH = {"台股": "^TWII", "美股": "^GSPC"}
NAMES = {
    "^TWII": "加權指數", "^GSPC": "標普 500", "^IXIC": "那斯達克",
    "^SOX": "費城半導體", "TSM": "台積電 ADR", "^N225": "日經 225",
    "^HSI": "恒生指數", "^KS11": "韓國綜合",
    "2330.TW": "台積電", "2317.TW": "鴻海", "2454.TW": "聯發科",
    "0050.TW": "元大台灣50", "2308.TW": "台達電", "2382.TW": "廣達",
    "NVDA": "輝達", "AAPL": "蘋果", "MSFT": "微軟", "AMD": "超微",
    "TSLA": "特斯拉", "GOOGL": "Alphabet",
}
OVERSEAS = {"台股": ["^GSPC", "^IXIC", "^SOX", "TSM"],
            "美股": ["^TWII", "^N225", "^HSI", "^KS11"]}
WATCH = {
    "台股": ["2330.TW", "2317.TW", "2454.TW", "0050.TW", "2308.TW", "2382.TW"],
    "美股": ["NVDA", "AAPL", "MSFT", "AMD", "TSLA", "GOOGL"],
}


def cutoff(market, now):
    # Exclude potentially unfinished bars, allowing a publication buffer.
    ready = time(14) if market == "台股" else time(16, 30)
    return now.date() - timedelta(days=int(now.time() < ready))


def change(series):
    return (series[-1][1] / series[-2][1] - 1) * 100


def delta(value):
    css = "rise" if value > 0 else "fall" if value < 0 else ""
    return f'<strong class="{css}">{value:+.2f}%</strong>'


def chart(series, large=False):
    prices = [p for _, p in series]
    low, high = min(prices), max(prices)
    pts = " ".join(f"{i*500/(len(prices)-1):.1f},{94-88*(p-low)/(high-low):.1f}"
                   if high > low else f"{i*500/(len(prices)-1):.1f},50"
                   for i, p in enumerate(prices))
    fill = f'<polygon points="0,100 {pts} 500,100" fill="url(#wash)"/>' if large else ""
    return f"""<svg viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">
    {fill}<polyline points="{pts}" vector-effect="non-scaling-stroke"
    fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>"""


def overview(symbol, bars, pre):
    if len(bars) < 2:
        return '<section class="lead">指數資料不足，請稍後更新。</section>'
    day, price = bars[-1]
    window = bars[-20:]
    high = max(p for _, p in window)
    low = min(p for _, p in window)
    label = "開盤前參考" if pre else "收盤回顧"
    return f"""<section class="lead">
    <div>{NAMES[symbol]}　·　{label}　/　{day}</div>
    <div class="price">{price:,.2f} {delta(change(bars))}</div>
    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="wash" x2="0" y2="1"><stop stop-color="#56ebce" stop-opacity=".35"/>
    <stop offset="1" stop-color="#56ebce" stop-opacity="0"/></linearGradient></defs></svg>
    <div class="trend">{chart(window, True)}</div>
    <div class="ends"><span>{window[0][0]:%m/%d}</span>近 {len(window)} 日收盤走勢<span>{day:%m/%d}</span></div>
    <div class="range">區間最低收盤　{low:,.2f}　 /　最高　{high:,.2f}</div></section>"""


def rows(title, symbols, data):
    parts = [f'<section class="sheet"><h2>{title}</h2>']
    for s in symbols:
        bars = data[s]
        value = "資料不足"
        spark = ""
        if len(bars) >= 2:
            day, price = bars[-1]
            spark = chart(bars[-20:])
            value = f"{price:,.2f}<br>{delta(change(bars))}"
        date = f" · {bars[-1][0]:%m/%d}" if bars else ""
        parts.append(f'<div class="quote"><div>{NAMES[s]}<small>{s}{date}</small></div>'
                     f'<div class="mini">{spark}</div><div>{value}</div></div>')
    return "".join(parts) + "</section>"


def closed_series(market, now, watch, data):
    """One as-of timestamp for all exchanges; never mix an unfinished bar into a close."""
    index = BENCH[market]
    others = OVERSEAS[market]
    end = cutoff(market, now)
    closed = {}
    for s in [index] + watch:
        closed[s] = [bar for bar in data[s] if bar[0] <= end]
    # During the next-session preview do not include an overseas intraday candle.
    for s in others:
        if s in ("^TWII", "^GSPC", "^IXIC", "^SOX", "TSM"):
            region = "台股" if s == "^TWII" else "美股"
            limit = cutoff(region, now.astimezone(ZoneInfo(ZONES[region])))
        else:
            local = now.astimezone(ZoneInfo("Asia/Taipei"))
            limit = local.date() - timedelta(days=int(local.hour < 17))
        closed[s] = [bar for bar in data[s] if bar[0] <= limit]
    return closed


def dashboard(market, now, pre, watch, data):
    index = BENCH[market]
    others = OVERSEAS[market]
    data = closed_series(market, now, watch, data)
    messages = []

    bars = data[index]
    day = bars[-1][0] if bars else None
    messages.append(f"{market}當地時間 {now:%Y/%m/%d %H:%M}　·　Yahoo Finance 日線，非即時報價　·　快取 5 分鐘")
    if not pre and day != now.date():
        messages.append("尚無今日收盤資料或遇休市，以下依最近可用日期顯示。")
    if day and (now.date() - day).days > 4:
        messages.append(f"指數資料停在 {day}，請確認行情來源或休市日期。")
    aligned = [s for s in watch if len(bars) >= 2 and len(data[s]) >= 2
               and [d for d, _ in data[s][-2:]] == [d for d, _ in bars[-2:]]]
    ranked = sorted(aligned, key=lambda s: change(data[s]), reverse=True)
    ordered = ranked + [s for s in watch if s not in ranked]
    stocks = rows("焦點股  /  日漲跌", ordered, data)
    world = rows("隔夜美股" if market == "台股" else "亞洲市場", others, data)
    main = overview(index, bars, pre)
    summary = "同日資料不足，暫不比較。"
    if ranked:
        up = sum(change(data[s]) > 0 for s in ranked)
        down = sum(change(data[s]) < 0 for s in ranked)
        best, last = ranked[0], ranked[-1]
        summary = f"同日焦點股 {len(ranked)} 檔　·　{up} 漲 / {down} 跌 / {len(ranked)-up-down} 平"
        if len(ranked) == 1:
            summary += f"<br>{NAMES[best]} {delta(change(data[best]))}"
        else:
            summary += (f"<br>最強　{NAMES[best]} {delta(change(data[best]))}"
                        f"　　最弱　{NAMES[last]} {delta(change(data[last]))}")
    brief = f'<section class="brief">{summary}</section>'
    html = f'<div class="desk"><div>{main}{brief}</div>{world if pre else stocks}</div>'
    html += (f'<div class="desk bottom">{stocks if pre else world}<div>'
                '<h2>盤前檢查</h2><p>比較海外指數方向，再對照焦點股與大盤的前次收盤。</p>'
                '<h2>盤後檢查</h2><p>核對日期與漲跌家數，記下哪些走勢符合預期、哪些需要修正。</p>'
                '<p>僅統計所選焦點股，非全市場統計。漲跌以相鄰兩筆未還原收盤價計算，可能受除權息或分割影響。</p></div></div>')
    return day, messages, html
