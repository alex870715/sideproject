// All chart coordinates are based on actual closes, with one step per trading day.
const paths = {
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  star: "M12 2.5l3 6.2 6.9 1-5 4.9 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-5-4.9 6.9-1z",
  book: "M6 3h14v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M4 18a2 2 0 0 1 2-2h14M8 7h8M8 10h5",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20.8 14A9 9 0 1 1 10 3.2 8 8 0 0 0 20.8 14Z",
  theme: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 3v18m3-16v14m3-12v10",
  refresh: "M20 10A8 8 0 0 0 6 6l-2 3m0-5v5h5M4 14a8 8 0 0 0 14 4l2-3m0 5v-5h-5",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5M12 7.5v.5",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20Z",
  settings: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  edit: "M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1zM14 5l5 5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  chevron: "m9 6 6 6-6 6",
  up: "M5 19 19 5M6 5h13v13",
  down: "M5 5l14 14M6 19h13V6",
  pulse: "M2 12h5l3-9 4 18 3-9h5",
  close: "M5 5l14 14M5 19 19 5",
  sort: "M8 4v16m-4-4 4 4 4-4m4 4V4m-4 4 4-4 4 4",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  plus: "M12 5v14M5 12h14",
  check: "m4 12 5 5L20 6",
}

export const icon = name => `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`
export const fmt = (x, digits = 2) => x.toLocaleString("en-US", {
  minimumFractionDigits: digits, maximumFractionDigits: digits
})
export const signed = x => (x > 0 ? "+" : "") + fmt(x)
export const tone = x => x > 0 ? "rise" : x < 0 ? "fall" : "flat"
export const shortDate = iso => iso.slice(5).replace("-", "/")
export const code = s => s.replace(".TW", "").replace("^", "")
export const pct = x => x == null ? "—" : `<span class="${tone(x)}">${signed(x)}%</span>`
export const daily = q => q.bars.length < 2 ? null : (q.bars.at(-1)[1] / q.bars.at(-2)[1] - 1) * 100

function scale(bars) {
  const prices = bars.map(bar => bar[1])
  const low = Math.min(...prices), high = Math.max(...prices)
  const range = high - low || Math.max(0.01, high * 0.01)
  const x = i => i / (bars.length - 1)
  const y = p => 0.5 - 0.86 * (p - (high + low) / 2) / range
  const points = prices.map((p, i) => (x(i) * 1000).toFixed(2) + "," + (y(p) * 100).toFixed(2))
  return {x, y, points: points.join(" "), low, high, range}
}

export function spark(q) {
  const bars = q.bars.slice(-20)
  if (bars.length < 2) return ""
  return `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"
    class="spark ${tone(daily(q))}"><polyline points="${scale(bars).points}"/></svg>`
}

export function chartCard(q, id, period = 20) {
  const [day, price] = q.bars.at(-1) || []
  const bars = q.bars.slice(-period)
  const heading = `<div class="chart-top"><div class="instrument">
    <h2>${q.name}</h2><span>${code(q.symbol)}</span>
    ${day ? `<small>${shortDate(day)} 收盤</small>` : ""}</div>
    <div class="periods" role="group" aria-label="走勢區間">${[5,20,60].map(n =>
      `<button data-period="${n}" aria-pressed="${n === period}">${n}日</button>`).join("")}
    </div></div>`
  if (bars.length < 2) return heading + '<p class="empty">收盤資料不足，請稍後更新。</p>'
  const prev = bars.at(-2)[1]
  const change = daily(q)
  const {x, y, low, high, points, range} = scale(bars)
  const grid = Array.from({length:5}, (_,i) => {
    const value = (high + low)/2 + (0.5 - i/4)*range/0.86
    return `<div class="guide" style="top:${i*25}%"><span>${fmt(value, range < 10 ? 2 : 0)}</span></div>`
  }).join("")
  const ticks = Array.from({length:Math.min(5,bars.length)}, (_,i) => {
    const index = Math.round(i * (bars.length-1) / Math.min(4,bars.length-1))
    return `<span style="left:${x(index)*100}%">${shortDate(bars[index][0])}</span>`
  }).join("")
  const periodChange = (price/bars[0][1] - 1)*100
  return `${heading}
    <div class="price"><b>${fmt(price)}</b>
      <span class="move ${tone(change)}">${change ? icon(change>0?"up":"down") : ""}
        ${signed(price-prev)}（${signed(change)}%）</span>
    </div>
    <div class="canvas">
      ${grid}
      <svg viewBox="0 0 1000 100" aria-hidden="true" preserveAspectRatio="none">
        <defs><linearGradient id="wash-${id}" x2="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".25"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/>
        </linearGradient></defs>
        <polygon fill="url(#wash-${id})" points="0,100 ${points} 1000,100"/>
        <polyline points="${points}"/>
      </svg>
      <i class="dot" style="left:100%;top:${100*y(price)}%"></i>
      <div class="dates">${ticks}</div>
      <div class="cursor" hidden><i class="dot"></i><output></output></div>
      <input type="range" min="0" max="${bars.length-1}" value="${bars.length-1}"
        aria-label="${q.name}歷史收盤價，使用方向鍵逐日瀏覽" aria-valuetext="${day} 收盤 ${fmt(price)}">
    </div>
    <div class="metrics">
      <div>前收<b>${fmt(prev)}</b></div>
      <div>區間最高<b>${fmt(high)}</b></div>
      <div>區間最低<b>${fmt(low)}</b></div>
      <div>${bars.length} 日漲跌<b>${pct(periodChange)}</b></div>
    </div>`
}

export function bindChart(root, q, period = 20) {
  const slider = root.querySelector("input")
  if (!slider) return
  const bars = q.bars.slice(-period)
  const {x, y} = scale(bars)
  const cursor = root.querySelector(".cursor")
  function show(i) {
    const [date, price] = bars[i]
    cursor.hidden = false
    cursor.style.left = x(i)*100+"%"
    cursor.querySelector("i").style.top = y(price)*100+"%"
    const label = cursor.querySelector("output")
    label.textContent = shortDate(date) + " · " + fmt(price)
    label.style.transform = "translateX(-" + (x(i)*100) + "%)"
    slider.value = i
    slider.setAttribute("aria-valuetext", date + " 收盤 " + fmt(price))
  }
  slider.onfocus = slider.oninput = () => show(Number(slider.value))
  slider.onblur = slider.onpointerleave = () => { cursor.hidden = true }
  slider.onpointermove = slider.onpointerdown = e => {
    const rect = slider.getBoundingClientRect()
    const fraction = Math.max(0, Math.min(1, (e.clientX-rect.left)/rect.width))
    show(Math.round(fraction * (bars.length-1)))
  }
}

// Compare only matching pairs of closes. In particular, an old stock quote must
// not be ranked against today's index, even if both have a daily percentage.
export function aligned(a, b) {
  return [a,b].every(q => q.bars.length >= 2) &&
    [-1,-2].every(i => a.bars.at(i)[0] === b.bars.at(i)[0])
}

function wave() {
  const traces = Array.from({length:30}, (_,i) =>
    `<path d="M0 ${78+i*1.3} C100 ${60-i*2.2} 104 ${-15+i*4} 180 ${44+i*1.8} S270 ${112-i*3.6} 380 ${-20+i*3}"/>`)
  return `<svg class="wave" aria-hidden="true" viewBox="0 0 380 140" preserveAspectRatio="none">${traces.join("")}</svg>`
}

export function digest(quotes, base, pre) {
  const valid = quotes.filter(q => aligned(q,base)).sort((a,b) => daily(b)-daily(a))
  const n = valid.length
  const up = valid.filter(q => daily(q)>0).length
  const down = valid.filter(q => daily(q)<0).length
  const ahead = valid.filter(q => daily(q)>daily(base)).length
  const hero = pre ? `${base.name} ${signed(daily(base) ?? 0)}%`
    : `自選股 ${n} 檔，${ahead} 檔贏大盤`
  const lead = n ? hero : "同日資料不足"
  let detail = "請核對下方資料日期，稍後再試。"
  const groups = [[up, "上漲", "rise"], [n-up-down,"持平","flat"], [down,"下跌","fall"]]
  if (n) {
    const first = valid[0]
    if (pre) {
      const mover = valid.reduce((a,b)=>Math.abs(daily(a)) >= Math.abs(daily(b)) ? a : b)
      detail = n === 1 ? "目前只有一項指標的資料可用。" :
        daily(mover) === 0 ? "同期海外指標全數持平。" :
        `${mover.name}變動最大，單日 ${signed(daily(mover))}%。`
    } else {
      detail = n === 1 ? `${first.name} ${signed(daily(first))}%，大盤 ${signed(daily(base))}%。`
        : daily(first) === daily(valid.at(-1)) ? `同期自選股漲跌幅皆為 ${signed(daily(first))}%。`
        : `最強 ${first.name} ${signed(daily(first))}%　最弱 ${valid.at(-1).name} ${signed(daily(valid.at(-1)))}%`
    }
  }
  return `<section class="digest">
    ${wave()}
    <h2>${icon("pulse")}${pre?"盤前焦點":"盤後焦點"}<small>${n?shortDate(base.bars.at(-1)[0]):""}</small></h2>
    <div class="headline">${lead}</div><p>${detail}</p>
    <div class="breadth">
      <div class="legend">${groups.map(([count,label,c]) =>
        `<span><i class="${c}"></i>${label} <b>${n?count:"—"}</b></span>`).join("")}</div>
      <div class="ratio">${groups.filter(g=>g[0]).map(([count,,c]) =>
        `<i class="${c}" style="flex:${count}"></i>`).join("")}</div>
      <small ${n===quotes.length?"class='complete'":""}>${pre?"海外指標":"自選股"} · 同期可比 ${n} / ${quotes.length} 項</small>
    </div>
    <button class="record" data-action="write">${icon("edit")}寫${pre?"盤前":"盤後"}筆記 ${icon("arrow")}</button>
  </section>`
}

export function quotesPanel(list, {world=false, market, index, sort, expanded=false}) {
  const title = world ? market === "tw" ? "隔夜美股" : "亞洲市場" : "自選股"
  const action = world ? "" : `<button class="link" data-action="filter">${icon("settings")}編輯清單</button>`
  const headers = world ? "" : `<div class="labels">
    <span>名稱 / 代號</span><span class="spark">近 20 日</span>
    <span>收盤價</span><button data-action="sort" aria-label="日漲跌，由${sort===1?"低到高":"高到低"}，按下切換排序">日漲跌 ${icon(sort===1?"up":"down")}</button>
    ${expanded?"<span class='compare'>與大盤差距</span>":""}<span></span></div>`
  const rows = list.map(q => {
    const [date,price] = q.bars.at(-1) || []
    const diff = aligned(q,index) ? signed(daily(q)-daily(index))+" pp" : "—"
    const tag = expanded || world || !aligned(q,index) ? " · "+(date ? shortDate(date) : "待更新") : ""
    return `<button class="quote" data-quote="${q.symbol}" aria-haspopup="dialog" title="查看${q.name}走勢">
      <span class="stock">${q.name}<small>${code(q.symbol)}${tag}</small></span>
      ${spark(q) || '<span class="spark"></span>'}
      <span class="last">${price ? fmt(price) : "—"}</span>
      <span class="pill ${tone(daily(q))}">${pct(daily(q))}</span>
      ${expanded?`<span class="compare">${diff}</span>`:""}${icon("chevron")}
    </button>`
  })
  return `<section class="panel quotes ${world?"world":""} ${expanded?"wide":""}">
    <div class="section-title"><h2>${icon(world?"globe":"star")}${title}${world?"":`<small>${list.length}</small>`}</h2>${action}</div>
    ${headers}${rows.join("")}
    ${expanded?"<p class='hint'>pp 為百分點，只比較相同兩個交易日的漲跌幅。</p>":""}
  </section>`
}
