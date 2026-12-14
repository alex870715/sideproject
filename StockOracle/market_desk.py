"""Read-only daily dashboard. Dates are exchange-local, not server-local."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import streamlit as st
import yfinance as yf

from cloud.desk import BENCH, NAMES, OVERSEAS, WATCH, ZONES, cutoff, dashboard


def choose(label, options, key, default):
    def restore():
        if st.session_state[key] is None:
            st.session_state[key] = current

    current = st.session_state.get(key) or default
    return st.segmented_control(label, options, default=default, key=key,
                                on_change=restore, label_visibility="collapsed")


def history(symbol):
    try:
        df = yf.Ticker(symbol).history(period="3mo", auto_adjust=False, timeout=7)
        return [(t.date(), float(c)) for t, c in df.Close.dropna().items() if c > 0]
    except Exception:
        return []


@st.cache_data(ttl=300, show_spinner=False, max_entries=12)
def load(symbols):
    with ThreadPoolExecutor(max_workers=6) as pool:
        return dict(zip(symbols, pool.map(history, symbols)))


def render():
    css = (Path(__file__).with_name("cloud") / "market_desk.css").read_text(encoding="utf-8")
    st.markdown(f"<style>{css}</style>", unsafe_allow_html=True)
    with st.container(horizontal=True, vertical_alignment="center"):
        st.markdown('<div class="mast">StockOracle <span> / 每日看盤</span></div>',
                    unsafe_allow_html=True)
        if st.button("研究工作台 →"):
            st.session_state.research_view = True
            st.rerun()

    with st.container(horizontal=True, vertical_alignment="center"):
        market = choose("市場", list(ZONES), "desk_market", "台股")
        now = datetime.now(ZoneInfo(ZONES[market]))
        end = cutoff(market, now)
        pre = choose("時段", ["盤前", "盤後"], f"session_{market}",
                     "盤前" if end < now.date() else "盤後") == "盤前"
        if st.button("更新行情", icon=":material/refresh:"):
            load.clear()

        with st.popover("自選清單"):
            selected = st.multiselect("選擇焦點股（清空顯示全部）", WATCH[market],
                                      format_func=NAMES.get, key=f"watch_{market}")
    index = BENCH[market]
    others = OVERSEAS[market]
    watch = selected or WATCH[market]
    with st.spinner("整理市場日線…"):
        data = load(tuple([index] + others + watch))
    day, messages, html = dashboard(market, now, pre, watch, data)
    st.caption(messages[0])
    for message in messages[1:]:
        st.info(message)
    st.markdown(html, unsafe_allow_html=True)
    st.subheader("每日筆記")
    key = f"{market}-{now.date()}"
    notes = [f"# {key} · 指數資料日 {day or '未知'}"]
    for col, label in zip(st.columns(3), ["開始 · 明天要追蹤", "停止 · 避免再犯", "延續 · 有效的做法"]):
        value = col.text_area(label, key=key+label)
        notes.append(f"## {label}\n{value}")
    st.download_button("下載筆記", "\n\n".join(notes), file_name=f"{key}.md")
    st.caption("筆記只留在目前頁面，切換市場、離開或重新整理前請下載。")
