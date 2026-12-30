const $=id=>document.getElementById(id);
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,d=2)=>v==null?'—':Number(v).toLocaleString('zh-TW',{maximumFractionDigits:d});
async function api(p){const r=await fetch(p);const j=await r.json();if(!r.ok)throw new Error(j.error||'讀取失敗');return j}
function pct(v){if(v==null)return'—';return `<span class="${v>=0?'up':'down'}">${v>=0?'▲':'▼'} ${Math.abs(v).toFixed(2)}%</span>`}
async function loadBoard(){
  try{const b=await api('/api/board');
    $('status').textContent=`已掃描 ${b.screened} 檔符合價格與量能條件，精選 ${b.total} 支｜資料日期 ${b.dataDate||'—'}｜${b.rule}`+(b.warnings?.length?'｜注意：'+b.warnings.join('；'):'');
    $('daily3').innerHTML=(b.daily3||[]).map((s,i)=>`<button class="pick daily" onclick="analyze('${esc(s.code)}',true)"><b>${i+1}. ${esc(s.code)} ${esc(s.name)}</b><span class="price">${fmt(s.close)} 元</span><div>${pct(s.changePct)}・一張約 ${(s.lotCost/10000).toFixed(1)} 萬・綜合 ${s.composite}</div><div class="reason"><b>為什麼有賺頭潛力：</b>${esc(s.whyProfit)}<br><b>買入觀察價：</b>${fmt(s.watchPrice)} 元附近<br><b>停損／風險：</b>${esc(s.risk)}<br><b>什麼情況不買：</b>${esc(s.noBuy)}</div></button>`).join('')||'<p>今天沒有符合嚴格條件的平民股，寧缺勿濫。</p>';
    $('board').innerHTML=b.categories.map(c=>`<div class="cat"><h3>${esc(c.title)}</h3><p>${esc(c.desc)}</p>${c.items.map(s=>`<button class="pick" onclick="analyze('${esc(s.code)}',true)"><b>${esc(s.code)} ${esc(s.name)}</b><span class="price">${fmt(s.close)} 元</span><div>${pct(s.changePct)}・一張約 ${(s.lotCost/10000).toFixed(1)} 萬・體質 ${s.score}</div><div class="reason">${esc(s.reason)}</div></button>`).join('')||'<p>目前沒有符合條件的股票</p>'}</div>`).join('');
    const first=(b.daily3||[])[0]||b.categories.flatMap(c=>c.items)[0];if(first)await analyze(first.code,false);
  }catch(e){$('status').textContent='資料讀取失敗：'+e.message;$('analysis').textContent='公開資料暫時抓不到，請稍後重新整理。系統不會用假資料冒充。'}
}
async function analyze(code,scroll=true){
  $('analysis').innerHTML='正在分析 '+esc(code)+' …';
  try{const {analysis:a,warnings}=await api('/api/analyze?code='+encodeURIComponent(code));
    const rt=a.realtime||{};const price=rt.price??a.close;
    const dims=[['趨勢',a.scores.trend],['估值',a.scores.valuation],['營收成長',a.scores.growth],['量能風險',a.scores.liquidity]];
    $('analysis').innerHTML=`
    <div class="hero"><div><h3>${esc(a.code)} ${esc(a.name)}</h3><div>${esc(a.market)}${a.industry?'・'+esc(a.industry):''}${a.isETF?'・ETF':''}</div>
    <div class="bigprice">${fmt(price)} 元 ${pct(a.changePct)}</div><div>${esc(rt.note||'收盤統計')}${rt.time?'・'+esc(rt.time):''}｜一張約 ${((price*1000)/10000).toFixed(1)} 萬元</div>
    <p><b>結論：</b>${esc(a.verdict)}</p></div><div class="score" style="--p:${a.scores.total}"><span>${a.scores.total}</span></div></div>
    <div class="metrics">${[['開盤',a.open],['最高',a.high],['最低',a.low],['成交量(張)',a.volume?Math.round(a.volume/1000):null],['本益比',a.pe],['殖利率%',a.yield],['股價淨值比',a.pb],['月營收年增%',a.revYoY],['累計營收年增%',a.revCumYoY],['收盤位置%',a.closePos]].map(([k,v])=>`<div class="metric"><small>${k}</small><div>${fmt(v)}</div></div>`).join('')}</div>
    <h3>四面向判讀</h3>${dims.map(([k,v])=>`<div class="dim"><span>${k}</span><div class="bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`).join('')}
    <div class="grid"><div class="good"><h3>✅ 三個優勢</h3><ol>${a.strengths.map(x=>`<li><b>${esc(x.title)}</b><br><span class="evidence">證據：${esc(x.evidence)}</span><br><span class="why">為什麼：${esc(x.why)}</span></li>`).join('')}</ol></div>
    <div class="bad"><h3>⚠️ 三個劣勢</h3><ol>${a.weaknesses.map(x=>`<li><b>${esc(x.title)}</b><br><span class="evidence">證據：${esc(x.evidence)}</span><br><span class="why">為什麼：${esc(x.why)}</span></li>`).join('')}</ol></div></div>
    <h3>關鍵價位</h3><p>支撐 ${fmt(a.keyLevels.support)}｜壓力 ${fmt(a.keyLevels.resistance)}｜昨收 ${fmt(a.keyLevels.prevClose)}｜漲停參考 ${fmt(a.keyLevels.limitUp)}｜跌停參考 ${fmt(a.keyLevels.limitDown)}<br>${esc(a.keyLevels.note)}</p>
    <h3>估值判讀</h3><p>${esc(a.valuationNote)}</p>
    <h3>接下來最該盯</h3><ul>${a.watch.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
    <h3>情境推演</h3><p><b>好：</b>${esc(a.scenarios.bull)}<br><b>中：</b>${esc(a.scenarios.base)}<br><b>壞：</b>${esc(a.scenarios.bear)}</p>
    ${warnings?.length?`<p>資料提醒：${esc(warnings.join('；'))}</p>`:''}<p>${esc(a.disclaimer)}</p>`;
    if(scroll)$('detail').scrollIntoView({behavior:'smooth'});
  }catch(e){$('analysis').textContent='分析失敗：'+e.message}
}
async function search(){
  const q=$('q').value.trim();if(!q)return;
  try{const {items}=await api('/api/search?q='+encodeURIComponent(q));
    if(items.length===1)return analyze(items[0].code);
    $('results').innerHTML=items.length?items.map(s=>`<button class="result" onclick="analyze('${esc(s.code)}',true)">${esc(s.code)} ${esc(s.name)}・${esc(s.market)}・${fmt(s.close)} 元</button>`).join(''):'<p>找不到，請確認代號或名稱。</p>';
  }catch(e){$('results').textContent='搜尋失敗：'+e.message}
}
$('go').onclick=search;$('q').addEventListener('keydown',e=>{if(e.key==='Enter')search()});
window.analyze=analyze;loadBoard();
