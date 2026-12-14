import {picker, extras} from "./picker.js"
import {loadMorning, morningQuote} from "./morning.js"
import {aligned, bindChart, chartCard, code, daily, digest, fmt, icon, quotesPanel, signed} from "./visuals.js"

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const content = $("#content")
const popup = $("#popup")
const memory = new Map()
const prefix = "stockoracle:v2:"

function volatile() {
  $("#storage").textContent = "瀏覽器無法儲存，資料只保留到離開頁面。請下載筆記備份。"
}
function read(key, fallback) {
  if (memory.has(key)) return memory.get(key)
  try {
    return JSON.parse(localStorage.getItem(prefix+key)) ?? fallback
  } catch {
    volatile()
    return fallback
  }
}
function save(key, value) {
  memory.set(key,value)
  try {
    localStorage.setItem(prefix+key,JSON.stringify(value))
  } catch {
    volatile()
  }
}

let market = read("market","tw") === "us" ? "us" : "tw"
let data, mode, page, selectedDate
let order = -1, period = 20, manualMode = false
let chartQuote
const labels = {tw:"台股", us:"美股"}
const views = {morning:"晨間日報", overview:"市場總覽", watch:"自選股", journal:"看盤筆記"}
const headings = ["盤前觀察", "盤後檢討", "下次追蹤"]
const marketName = () => labels[market]
function watchlist() {
  const list = read("list:"+market,[])
  const selected = data.stocks.filter(q => list.includes(q.symbol))
  return (selected.length ? selected : [...data.stocks]).sort((a,b) =>
    Number(aligned(b,data.index)) - Number(aligned(a,data.index)) ||
    order*(daily(a) - daily(b)))
}

function theme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light"
  $("#theme").innerHTML = icon(dark ? "sun" : "theme")
  $("#theme").title = dark ? "切換淺色" : "切換深色"
}
function header() {
  all("[data-market]").forEach(b => b.setAttribute("aria-pressed", b.dataset.market === market))
  all("[data-mode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === mode))
  all("nav a").forEach(a => a.setAttribute("aria-current", a.hash === "#"+page ? "page" : "false"))
  document.title = views[page] + " · StockOracle"
  const morning = page === "morning"
  $("#title").textContent = morning ? views.morning : marketName() + (page === "overview" ? "總覽" : views[page])
  $("#morning").hidden = $("#morning-state").hidden = $("#morning-refresh").hidden = !morning
  content.hidden = $("#status").hidden = $("#date").hidden = morning
  $("#mode").hidden = page !== "overview"
  $("#refresh").hidden = page === "journal" || morning
  const date = page === "journal" ? today() : data?.date
  if (date) {
    const weekday = "日一二三四五六"[new Date(date).getUTCDay()]
    $("#date").innerHTML = icon("calendar")+date.replaceAll("-"," / ")+"　週"+weekday
    if (data) $("#updated").textContent = (market==="tw"?"台北":"紐約")+" "+data.asOf.slice(11,16)+" 更新"
  } else {
    $("#date").textContent = ""
    $("#updated").textContent = "更新行情"
  }
}

function render() {
  header()
  if (page === "morning") return
  if (page === "journal") return journal()
  if (!data) {
    content.innerHTML = pending ? '<div class="board loading"><div></div><div></div></div>'
      : '<div class="empty"><button data-action="retry">重新載入</button></div>'
    return
  }
  const watch = watchlist()
  const pre = mode === "pre"
  const options = {market,index:data.index,sort:order}
  if (page === "watch") {
    content.innerHTML = quotesPanel(watch,{...options,expanded:true})
    return
  }
  const world = quotesPanel(data.world,{...options,world:true})
  const stocks = quotesPanel(watch,options)
  const base = pre ? data.world[0] : data.index
  const overview = digest(pre ? data.world : watch,base,pre)
  content.innerHTML = `<div class="board">
      <section id="primary" class="panel chart">${chartCard(data.index,"main",period)}</section>
      ${overview}
      ${pre ? world + stocks : stocks + world}
    </div>`
  bindChart($("#primary"),data.index,period)
}

function status() {
  const day = data.index.bars.at(-1)?.[0]
  const warnings = []
  if (!data.complete) warnings.push("部分標的資料不足。")
  if (day && (Date.parse(data.date)-Date.parse(day))/86400000 > 4)
    warnings.push("指數資料停在 "+day+"，請確認休市或資料延遲。")
  else if (day && day !== data.date && mode === "post")
    warnings.push("尚無今日收盤資料或遇休市，顯示 "+day+" 的收盤。")
  $("#status").textContent = warnings.join(" ")
}

let pending
async function load() {
  pending?.abort()
  const request = pending = new AbortController()
  const timeout = setTimeout(() => request.abort(),20000)
  $("#refresh").disabled = true
  $("#status").textContent = "更新行情中…"
  content.setAttribute("aria-busy","true")
  if (!data) render()
  try {
    const response = await fetch("/api/brief?format=series&market="+market,{signal:request.signal})
    if (!response.ok) throw Error()
    const result = await response.json()
    if (pending !== request) return
    result.defaults = result.stocks
    const extra = read("list:"+market,[]).filter(s=>!result.defaults.some(q=>q.symbol===s))
    if (extra.length) {
      const additional = await extras(market, extra, request.signal)
      if (pending !== request) return
      result.stocks = [...result.defaults,...additional]
      result.complete &&= additional.every(q=>q.bars.length>=2)
    }
    if (![result.index,...result.stocks,...result.world].some(q => q.bars.length>1)) throw Error()
    const newDate = data?.date !== result.date
    data = result
    if (newDate) manualMode = false
    if (newDate && page !== "journal") selectedDate = data.date
    if (!manualMode) mode = data.pre ? "pre" : "post"
    status()
    if (page !== "journal") render()
  } catch {
    if (pending !== request) return
    $("#status").textContent = data ? "更新失敗，保留上次行情。" : "無法取得行情，請稍後再試。"
    if (!data && page !== "journal") content.innerHTML = '<div class="empty"><button data-action="retry">重新載入</button></div>'
  } finally {
    clearTimeout(timeout)
    if (pending === request) {
      pending = null
      content.setAttribute("aria-busy","false")
      $("#refresh").disabled = false
    }
  }
}

function openDialog(title, body, wide=false) {
  popup.className = wide ? "large" : ""
  popup.innerHTML = `<div class="section-title"><h2 id="popup-heading">${title}</h2>
    <button class="round" data-action="close" aria-label="關閉">${icon("close")}</button></div>${body}`
  popup.showModal()
}

function editList() {
  picker(market, watchlist().map(q=>q.symbol),data.defaults,openDialog, async selected=>{
    popup.close()
    save("list:"+market,selected)
    const requiresMore = selected.some(s=>!data.stocks.some(q=>q.symbol===s))
    if (requiresMore) await load()
    else render()
    $('[data-action="filter"]')?.focus({preventScroll:true})
  })
}

function showQuote(symbol, isMorning = false) {
  chartQuote = isMorning ? morningQuote(symbol) : [...data.stocks,...data.world].find(q => q.symbol === symbol)
  const id = "detail"
  openDialog("收盤走勢",`<div id="detail" class="chart">${chartCard(chartQuote,id,period)}</div>
    <div class="actions">${isMorning ? "晨報截止時的最近收盤" : `<button data-action="append" class="primary">${icon("plus")}加入今日筆記</button>`}</div>`,true)
  bindChart($("#detail"),chartQuote,period)
}

function today() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone:market === "us" ? "America/New_York" : "Asia/Taipei"
  }).format(new Date())
}
const journalKey = () => "journal:"+market
const entries = () => read(journalKey(),{})
function journal() {
  selectedDate ??= today()
  const dates = [...new Set([today(),...Object.keys(entries())])]
    .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse()
  const prompts = ["今天想確認哪些走勢？", "什麼和預期不同？下次要避免什麼？", "哪些觀察值得繼續追蹤？"]
  content.innerHTML = `<section class="panel journal">
    <div class="section-title">
      <h2>${icon("book")}每日筆記</h2>
      <select id="history" aria-label="筆記日期">${dates.map(d =>
        `<option ${d===selectedDate ? "selected":""}>${d}</option>`).join("")}</select>
    </div>
    <p class="hint">只自動儲存在這個瀏覽器，不會上傳。清除網站資料前請下載備份。</p>
    ${headings.map((h,i)=>`<label>${h}<textarea placeholder="${prompts[i]}" rows="3"></textarea></label>`).join("")}
    <div class="actions"><span id="saved" role="status"></span>
      <button class="primary" data-action="download">${icon("download")}下載筆記</button></div></section>`
  $("#history").onchange = e => {
    selectedDate = e.target.value
    journal()
    $("#history").focus({preventScroll:true})
  }
  all("textarea").forEach((t,i) => {
    t.value = entries()[selectedDate]?.[i] || ""
    t.oninput = () => {
      save(journalKey(),{...entries(),[selectedDate]:all("textarea").map(node=>node.value)})
      $("#saved").textContent = $("#storage").textContent ? "" : "已儲存在本機"
    }
  })
}

function download() {
  const lines = ["# "+marketName()+" · "+selectedDate,
    ...all("textarea").map((t,i)=>"## "+headings[i]+"\n"+t.value)]
  const a=document.createElement("a")
  a.href=URL.createObjectURL(new Blob([lines.join("\n\n")],{type:"text/markdown;charset=utf-8"}))
  a.download=marketName()+"-"+selectedDate+".md"
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function takeNote(q) {
  const field = mode === "pre" ? 0 : 1
  selectedDate = today()
  if (q) {
    const fields = [...(entries()[selectedDate] || ["","",""])]
    const [date,price] = q.bars.at(-1) || []
    const value = daily(q)
    const quote = price ? date+" 收盤 "+fmt(price)+(value!=null?" ("+signed(value)+"%)":"") : ""
    fields[field] += (fields[field]?"\n":"")+q.name+" "+code(q.symbol)+" "+quote+"："
    save(journalKey(),{...entries(),[selectedDate]:fields})
    popup.close()
  }
  location.hash = "journal"
  navigate()
  const t = all("textarea")[field]
  t.focus()
  t.setSelectionRange(t.value.length,t.value.length)
}

function navigate() {
  const hash = location.hash.slice(1)
  page = Object.hasOwn(views,hash) ? hash : "morning"
  if (popup.open) popup.close()
  render()
  if (page==="morning") loadMorning()
  else if (page!=="journal" && !pending && (!data || Date.now()-Date.parse(data.asOf)>=300000)) load()
  window.scrollTo(0,0)
}

function info() {
  openDialog("資料說明",`
    <p>Yahoo Finance 未還原日線，非即時報價。報酬以相鄰兩次收盤計算，可能受除權息、分割或缺漏影響。</p>
    <p>採交易所當地日期。台北 14:00、紐約 16:30 後才納入當天資料，其餘亞洲指數保守等至台北 17:00。休市或延遲時會沿用最近收盤。</p>
    <p>圖表以交易日為單位，高低點均為收盤價。區間漲跌以圖中首尾收盤比較。台股與美股皆採紅漲綠跌。</p>
    <p>盤後只比較與大盤日期相符的自選股，盤前以海外清單首項為日期基準，不代表全市場。</p>`)
}

const actions = {
  info, download, filter:editList, retry:load,
  close:() => popup.close(),
  write:() => takeNote(),
  append:() => takeNote(chartQuote),
  sort:() => {
    order *= -1
    render()
    $('[data-action="sort"]').focus({preventScroll:true})
  }
}

all("[data-icon]").forEach(node=>node.outerHTML=icon(node.dataset.icon))
theme(read("dark", matchMedia("(prefers-color-scheme: dark)").matches))
$("#theme").onclick = () => {
  const dark = document.documentElement.dataset.theme !== "dark"
  theme(dark)
  save("dark",dark)
}
$("#refresh").onclick = load
$("#morning-refresh").onclick = loadMorning
all("[data-market]").forEach(b => b.onclick = () => {
  if (page==="morning") {
    if (market!==b.dataset.market) {
      market=b.dataset.market
      save("market",market)
      pending?.abort()
      pending=data=mode=selectedDate=null
    }
    location.hash="overview"
    return
  }
  if (market === b.dataset.market) return
  market = b.dataset.market
  save("market",market)
  data = mode = selectedDate = null
  load()
})
all("[data-mode]").forEach(b => b.onclick = () => {
  if (!data) return
  mode = b.dataset.mode
  manualMode = true
  status()
  render()
})
document.addEventListener("click",e => {
  const button = e.target.closest("button")
  if (!button) return
  const {quote,action,period:n} = button.dataset
  if (action) actions[action]()
  if (quote) showQuote(quote)
  if (button.dataset.morning) showQuote(button.dataset.morning,true)
  if (n) {
    const root = button.closest(".chart")
    const q = root.id==="primary"?data.index:chartQuote
    if (root.id==="primary") period = Number(n)
    root.innerHTML = chartCard(q,root.id,Number(n))
    bindChart(root,q,Number(n))
    root.querySelector('[aria-pressed="true"]').focus({preventScroll:true})
  }
})
popup.onclick = e => {
  const r = popup.getBoundingClientRect()
  if (e.target === popup && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)) popup.close()
}
window.onhashchange = () => {
  if (location.hash === "#main") return
  if (page !== location.hash.slice(1)) navigate()
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden || pending || popup.open || page === "journal") return
  if (page === "morning") return loadMorning()
  if (!data || Date.now() - Date.parse(data.asOf) >= 300000) load()
})
navigate()
