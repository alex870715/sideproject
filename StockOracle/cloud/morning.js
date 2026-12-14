import {aligned, daily, fmt, icon, pct, signed, spark, shortDate} from "./visuals.js"

const container = document.getElementById("morning")
let snapshot, fetching

export const morningQuote = symbol => snapshot?.quotes[symbol]

function move(q) {
  const change = daily(q)
  if (change === null) return "資料不足"
  if (!change) return "持平"
  return (change > 0 ? "上漲 " : "下跌 ") + fmt(Math.abs(change)) + "%"
}

function dateOf(q) {
  return q.bars.at(-1)?.[0]
}

function delta(a,b) {
  if (!aligned(a,b)) return "兩者的交易日不同或資料不足，暫不比較。"
  const diff = daily(a)-daily(b)
  if (Math.abs(diff) < .005) return "兩者漲跌幅相近。"
  return `${a.name}較${b.name} ${diff>0?"強":"弱"} ${fmt(Math.abs(diff))} 個百分點。`
}

function signals({quotes:q}) {
  const sp = q["^GSPC"], nasdaq = q["^IXIC"], semi = q["^SOX"]
  const taiwan = q["^TWII"], adr = q.TSM
  const us = [sp,nasdaq,semi]
  let title = "美股收盤資料不齊，先看各指標日期"
  if (us.every(item=>aligned(item,sp))) {
    const rises = us.filter(item=>daily(item)>0).length
    const drops = us.filter(item=>daily(item)<0).length
    const subject = rises===3 ? "美股三項指標齊揚" : drops===3 ? "美股三項指標齊跌" : "美股指標走勢分歧"
    const spread = daily(semi)-daily(sp)
    const emphasis = Math.abs(spread)<0.1 ? "費半與大盤同步" :
      spread>0 ? "費半表現領先標普" : "費半表現落後標普"
    title = subject+"，"+emphasis
  }
  const twStocks = [q["2330.TW"],q["2454.TW"],q["2317.TW"]].filter(item=>aligned(item,taiwan))
  const above = twStocks.filter(item=>daily(item)>daily(taiwan)).length
  const chipStocks = [q.NVDA,q.AMD,adr].filter(item=>aligned(item,semi))
  const positive = chipStocks.filter(item=>daily(item)>0).length
  const shortTrend = sp.bars.length>=6 ? (sp.bars.at(-1)[1]/sp.bars.at(-6)[1]-1)*100 : null
  const trend = shortTrend===null ? "近五個交易日資料不足。" :
    `標普近五個交易日累計 ${signed(shortTrend)}%，${daily(sp)*shortTrend<0?"最新一日與短線方向相反。":"可與單日漲跌對照。"}`
  return {
    title, intro:`標普 500 ${move(sp)}，那斯達克${move(nasdaq)}。${delta(semi,sp)}`,
    sections:[
      ["美股動向",trend, [sp,nasdaq]],
      ["半導體族群",chipStocks.length ?
        `輝達、超微與台積電 ADR 中，${chipStocks.length} 檔有同期資料，${positive} 檔上漲。${delta(adr,semi)}` :
        "半導體個股資料未對齊，暫不比較。", [semi,q.NVDA,q.AMD,adr]],
      ["台股開盤觀察",`加權指數前次收盤${move(taiwan)}。${twStocks.length ?
        `台積電、聯發科與鴻海中，${twStocks.length} 檔有同期資料，${above} 檔強於大盤。`:""}觀察開盤後，台積電和聯發科是否延續費半方向。`,
        [taiwan,q["2330.TW"],q["2454.TW"],q["2317.TW"]]]
    ]
  }
}

function tile(q) {
  const [date,price] = q.bars.at(-1) || []
  return `<button data-morning="${q.symbol}" aria-haspopup="dialog" class="tile">
    <span class="ticker">${q.name}<small>${date?shortDate(date):"待更新"}</small></span>
    <span class="value">${price?fmt(price):"—"}</span>
    <span class="spark-row">${pct(daily(q))}${spark(q)}</span>
  </button>`
}

function story(section, i) {
  const [title, text, quotes] = section
  return `<section class="panel story">
    <h2><span>0${i+1}</span>${title}</h2>
    <p>${text}</p>
    <div>${quotes.map(q=>`<button data-morning="${q.symbol}" aria-haspopup="dialog">
      <span>${q.name}</span><small>${dateOf(q)?shortDate(dateOf(q)):"待更新"}</small>
      ${pct(daily(q))}${icon("chevron")}</button>`).join("")}</div></section>`
}

function show(data) {
  const {title,intro,sections} = signals(data)
  const q = data.quotes
  const reference = [q["^GSPC"],q["^TWII"]]
  const missing = !data.complete
  const stale = reference.some(item=>!dateOf(item) || Date.parse(data.date)-Date.parse(dateOf(item))>4*86400000)
  const day = new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Taipei"})
  const notices = [
    day!==data.date && "目前顯示上一期，請核對日期。",
    missing && "部分行情缺漏。",
    stale && "基準指數缺漏或距發刊日超過 4 天，請留意休市或延遲。"
  ].filter(Boolean)
  container.innerHTML = `
    ${notices.length?`<p class="warning">${notices.join(" ")}</p>`:""}
    <article class="cover">
      <div class="edition">${icon("sun")} ${data.date.replaceAll("-",".")}　台北 06:15 截止</div>
      <h2>${title}</h2><p>${intro}</p>
      <a class="go" href="#overview">進入市場總覽 ${icon("arrow")}</a>
    </article>
    <div class="tiles">${[q["^GSPC"],q["^IXIC"],q["^SOX"],q.TSM].map(tile).join("")}</div>
    <section id="edition-analysis" hidden></section>
    <div class="section-title"><h2>${icon("pulse")}情勢分析</h2><small>依收盤價計算 · 非即時報價</small></div>
    <div class="stories">${sections.map(story).join("")}</div>
    <p class="source">行情來源：Yahoo Finance · 美股 ${dateOf(reference[0])||"待更新"} / 台股 ${dateOf(reference[1])||"待更新"}。休市沿用最近收盤，日期以交易所當地為準。</p>`
}

export async function loadMorning() {
  if (fetching) return
  fetching = true
  const button = document.getElementById("morning-refresh")
  button.disabled = true
  const message = document.getElementById("morning-state")
  message.textContent = "正在讀取晨報…"
  try {
    const res = await fetch("/api/morning",{signal:AbortSignal.timeout(20000)})
    if (!res.ok) throw Error()
    const report = await res.json()
    if (!Object.values(report.quotes).some(q=>q.bars.length>=2)) throw Error()
    show(report)
    snapshot=report
    editorial(report.date)
    message.textContent = ""
  } catch {
    message.textContent = snapshot?"更新失敗，目前保留上次日報。":"暫時無法載入晨報，請按重新整理或先看市場總覽。"
  } finally {
    button.disabled = false
    fetching = false
  }
}


// Only render a dated article for this edition. Never inject free-form HTML.
async function editorial(edition) {
  const box = document.getElementById("edition-analysis")
  try {
    const res = await fetch("/edition.json",{cache:"no-store"})
    if (!res.ok) return
    const story = await res.json()
    if (story.date !== edition || !["Dot","Codex"].includes(story.author) ||
        !story.title || !story.analysis || !story.watch || !story.sources?.length) return
    const heading = document.createElement("h2")
    heading.textContent = story.author + " 觀察 · " + story.title
    const text = document.createElement("p")
    text.textContent = story.analysis
    const follow = document.createElement("p")
    follow.textContent = "接下來看什麼｜" + story.watch
    const links = document.createElement("div")
    for (const source of story.sources) {
      const url = new URL(source.url)
      if (url.protocol !== "https:" || !source.label) return
      const a = document.createElement("a")
      a.textContent = source.label + " ↗"
      a.href = url.href
      a.rel = "noopener noreferrer"
      a.target = "_blank"
      links.append(a)
    }
    box.replaceChildren(heading,text,follow,links)
    box.hidden = false
  } catch { /* The optional editorial feed must not block market data. */ }
}
