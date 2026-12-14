import {code} from "./visuals.js"

const limit = 24
let directory
const key = s => s.toLowerCase().replaceAll("臺","台").trim()

async function symbols(market) {
  if (!directory) {
    const res = await fetch("/symbols.json")
    if (!res.ok) throw new Error("名單無法載入")
    directory = await res.json()
  }
  return directory[market]
}

export async function extras(market, list, signal) {
  if (!list.length) return []
  const catalog = await symbols(market)
  const selected = Object.keys(catalog).filter(s=>list.includes(s)).slice(0,limit)
  const batches = []
  for (let i=0; i<selected.length; i+=8) {
    const group = selected.slice(i,i+8)
    const query = new URLSearchParams({format:"extras",market})
    group.forEach(symbol=>query.append("stock",symbol))
    batches.push(fetch("/api/brief?"+query,{signal}).then(async res => {
      if (!res.ok) throw Error()
      return (await res.json()).stocks
    }).catch(()=>group.map(symbol=>({symbol, name:catalog[symbol], bars:[]}))))
  }
  return (await Promise.all(batches)).flat()
}

export async function picker(market, current, defaults, open, apply) {
  const tw = market === "tw"
  const filters = ["全部", "已選", ...(tw?["上市","上櫃"]:[]), "ETF"]
  const selected = new Set(current)
  const usEtfs = "SPY QQQ IWM VOO VTI ARKK SOXX SMH XLF XLK XLE XLV TLT GLD SLV USO".split(" ")
  open("編輯"+(tw?"台股":"美股")+"自選股",`<form id="list">
    <input type="search" aria-label="搜尋名稱或代號" placeholder="搜尋名稱或代號，例如 ${tw?"長榮、00878":"Amazon、QQQ"}">
    <div class="tabs">${filters.map(name=>`<button type="button" data-category="${name}">${name}</button>`).join("")}</div>
    <div class="list-count" role="status">讀取標的名單…</div>
    <fieldset aria-label="可選標的"></fieldset>
    <div class="actions"><button type="button" class="link" id="reset-list">還原預設</button>
    <button type="button" class="link" id="clear-list">清空</button>
    <button class="primary" type="submit" disabled>套用</button></div>
  </form>`)
  const form = document.getElementById("list")
  const field = form.querySelector("fieldset")
  const input = form.querySelector("input")
  const hint = form.querySelector(".list-count")
  const submit = form.querySelector(".primary")
  input.focus()
  let catalog
  try {
    catalog = await symbols(market)
  } catch {
    hint.textContent = "名單暫時無法載入，請稍後再試。"
    return
  }
  const entries = Object.entries(catalog)
  const order = [...new Set([...current,...defaults.map(q=>q.symbol)])]
  const rank = s => order.includes(s) ? order.indexOf(s) : order.length
  entries.sort(([a],[b]) => rank(a)-rank(b))
  let filter = "全部", visible = 50

  function matches([s,name]) {
    const alias = defaults.find(q=>q.symbol===s)?.name || ""
    if (!key(s+" "+name+" "+alias).includes(key(input.value))) return false
    if (filter === "已選") return selected.has(s)
    if (filter === "上市") return s.endsWith(".TW")
    if (filter === "上櫃") return s.endsWith(".TWO")
    if (filter === "ETF") return tw ? s.startsWith("00") : usEtfs.includes(s)
    return true
  }

  function count() {
    submit.disabled = !selected.size
    submit.textContent = "套用 " + selected.size + " / " + limit
    field.querySelectorAll("input").forEach(box=>box.disabled=!box.checked && selected.size>=limit)
  }

  function render(reset=true) {
    if (reset) {
      visible=50
      field.scrollTop=0
    }
    form.querySelectorAll("[data-category]").forEach(button=>
      button.setAttribute("aria-pressed",button.dataset.category===filter))
    const results = entries.filter(matches)
    hint.textContent = results.length ? results.length+" 個標的 · 每個市場最多 "+limit+" 檔" : "沒有符合的標的，請調整分類或關鍵字。"
    field.replaceChildren()
    for (const [symbol,name] of results.slice(0,visible)) {
      const row = document.createElement("label")
      const box = document.createElement("input")
      const tag = document.createElement("small")
      box.type = "checkbox"
      box.value = symbol
      box.checked = selected.has(symbol)
      tag.textContent = code(symbol)
      row.append(box,name,tag)
      field.append(row)
    }
    if (results.length > visible) {
      const more = document.createElement("button")
      more.type="button"
      more.textContent="顯示更多"
      more.onclick=()=>{
        const previous = visible
        visible+=50
        render(false)
        field.querySelectorAll("input")[previous]?.focus()
      }
      field.append(more)
    }
    count()
  }
  field.onchange=e=>{
    const box=e.target
    if (box.checked) selected.add(box.value)
    else selected.delete(box.value)
    if (filter==="已選") render(false)
    else count()
  }
  input.oninput=()=>render()
  form.querySelector("[data-category]").parentNode.onclick=e=>{
    if (!e.target.dataset.category) return
    filter=e.target.dataset.category
    render()
  }
  form.querySelector("#reset-list").onclick=()=>{
    selected.clear()
    defaults.forEach(q=>selected.add(q.symbol))
    input.value=""
    filter="已選"
    render()
  }
  form.querySelector("#clear-list").onclick=()=>{
    selected.clear()
    filter="全部"
    render()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if (selected.size && selected.size <= limit) apply([...selected])
  }
  render()
}
