const $=id=>document.getElementById(id);
const unlocked=()=>true;

const users=()=>{try{return JSON.parse(localStorage.getItem('stockUsers')||'{}')}catch{return{}}};
const session=()=>localStorage.getItem('stockSession')||'';
async function hashPw(email,pw){const data=new TextEncoder().encode(email.toLowerCase()+'::'+pw);const buf=await crypto.subtle.digest('SHA-256',data);return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('')}
function renderAuth(){
  const email=session();const logged=!!email&&!!users()[email];
  $('authGate').hidden=logged;$('memberContent').hidden=!logged;$('searchBox').hidden=!logged;$('results').hidden=!logged;
  $('accountBar').innerHTML=logged?`👤 ${esc(email)} <button id="logoutBtn">登出</button>`:'';
  if(logged)$('logoutBtn').onclick=()=>{localStorage.removeItem('stockSession');location.reload()};
  if(!logged)$('status').textContent='請先註冊或登入，註冊後完全免費看全部。';
  return logged;
}
async function register(){
  const email=$('authEmail').value.trim().toLowerCase(),pw=$('authPassword').value;
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return $('authMsg').textContent='❌ Email 格式不對';
  if(pw.length<6)return $('authMsg').textContent='❌ 密碼至少6字';
  const u=users();if(u[email])return $('authMsg').textContent='❌ 這個 Email 已註冊，請直接登入';
  u[email]={hash:await hashPw(email,pw),created:new Date().toISOString()};
  localStorage.setItem('stockUsers',JSON.stringify(u));localStorage.setItem('stockSession',email);
  $('authPassword').value='';renderAuth();$('status').textContent='✅ 註冊成功，正在載入全部內容…';loadBoard();
}
async function login(){
  const email=$('authEmail').value.trim().toLowerCase(),pw=$('authPassword').value;const u=users()[email];
  if(!u)return $('authMsg').textContent='❌ 找不到這個帳號，請先註冊（本機帳號換手機需重新註冊）';
  if(u.hash!==await hashPw(email,pw))return $('authMsg').textContent='❌ 密碼不對';
  localStorage.setItem('stockSession',email);$('authPassword').value='';renderAuth();loadBoard();
}
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,d=2)=>v==null?'—':Number(v).toLocaleString('zh-TW',{maximumFractionDigits:d});
async function api(p){const headers={};if(session())headers['x-user-email']=session();const r=await fetch(p,{headers});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'讀取失敗');return j}
function pct(v){if(v==null)return'—';return `<span class="${v>=0?'up':'down'}">${v>=0?'▲':'▼'} ${Math.abs(v).toFixed(2)}%</span>`}
const saveCache=(k,v)=>{try{localStorage.setItem(k,JSON.stringify({savedAt:new Date().toISOString(),savedAtTaipei:new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}),data:v}))}catch(e){}};
const loadCache=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};

const govBadge=s=>{const g=s.gov;if(!g||g.score==null||g.completeness<50)return '<span class="badge badge-unknown">🏛️ 制度證據不足（未知）</span>';
  const cls=g.score>=80?'badge-good':g.score>=60?'badge-mid':'badge-warn';
  return `<span class="badge ${cls}" title="制度證據分不是上漲機率">🏛️ 制度證據分 ${g.score}・完整度 ${g.completeness}%（非上漲機率）</span>`};
const qualityBadge=s=>{const q=s.quality;const t=s.anomalyTier||(q&&q.anomalyTier);
  if(t&&t.level===1)return `<span class="badge badge-bad">⛔ 一級異常攔截：${esc(t.items.filter(x=>x.level===1).map(x=>x.reason).join('；'))}</span>`;
  if(t&&t.level===2)return `<span class="badge badge-warn">⚠️ 二級警戒：${esc(t.items.filter(x=>x.level===2).map(x=>x.reason).join('；'))}</span>`;
  if(t&&t.level===3)return `<span class="badge badge-mid">🔎 三級提醒：${esc(t.items.filter(x=>x.level===3).map(x=>x.reason).join('；'))}</span>`;
  if(s.anomalies&&s.anomalies.length)return `<span class="badge badge-bad">⛔ 一級異常攔截：${esc(s.anomalies.join('；'))}</span>`;
  if(!q)return '';return `<span class="badge ${q.completeness>=80?'badge-good':'badge-mid'}">資料完整度 ${q.completeness}%・${esc(q.level)}</span>`};
function newsImpactHTML(ni){
  if(!ni||ni.status==='loading')return '<span class="badge badge-unknown">📰 新聞影響載入中…</span>';
  if(ni.status==='none')return '<span class="badge badge-unknown">📰 今日新聞未直接提到（未知，不亂猜）</span>';
  const cls=ni.label.includes('利多')?'badge-up':ni.label.includes('利空')?'badge-down':'badge-mid';
  const titles=(ni.items||[]).slice(0,2).map(x=>`${esc(x.impact)}｜${esc(x.title)}（${esc(x.source)}）`).join('<br>');
  return `<span class="badge ${cls}">📰 ${esc(ni.label)}（利多 ${ni.counts['偏利多']}・利空 ${ni.counts['偏利空']}・中性 ${ni.counts['中性']}）</span>${titles?'<div class="newstitles">'+titles+'</div>':''}`;
}
function clientNewsImpact(code){
  const n=window._news;if(!n)return null;
  const all=[...(n.domestic||[]),...(n.foreign||[])];
  const hits=all.filter(x=>(x.affectedStocks||[]).some(y=>y.code===code));
  const counts={'偏利多':hits.filter(x=>x.impact==='偏利多').length,'偏利空':hits.filter(x=>x.impact==='偏利空').length,'中性':hits.filter(x=>x.impact==='中性').length};
  if(!hits.length)return{status:'none',label:'今日新聞未直接提到',counts,items:[]};
  return{status:'hit',label:counts['偏利多']>counts['偏利空']?'新聞偏利多':counts['偏利空']>counts['偏利多']?'新聞偏利空':'新聞中性/方向未明',counts,
    items:hits.slice(0,3).map(x=>({title:x.title,source:x.source,impact:x.impact}))};
}
function refreshDailyNews(){
  document.querySelectorAll('[data-news-for]').forEach(el=>{
    const ni=clientNewsImpact(el.getAttribute('data-news-for'));
    if(ni)el.innerHTML=newsImpactHTML(ni);
  });
}

async function renderBoard(b,offlineNote=''){
    $('status').textContent=(offlineNote?offlineNote+'｜':'')+`📅 ${b.dataDateLabel||('資料日期 '+(b.dataDate||'—'))}｜已掃描 ${b.screened} 檔，精選 ${b.total} 支｜異常值已排除於每日3支與精選｜${b.rule}`+(b.warnings?.length?'｜注意：'+b.warnings.join('；'):'');
    const dm=b.daily3Meta||{};
    $('daily3').innerHTML=((b.daily3&&b.daily3.length)?'':`<div class="unknownbox"><b>今天 0 支符合嚴格門檻</b><p>${esc(dm.note||'允許0支、不降門檻硬湊；先看重大風險與精選研究，不要為了買而買。')}</p></div>`)
    +(b.daily3||[]).map((s,i)=>`<button class="pick daily" onclick="analyze('${esc(s.code)}',true)"><b>${i+1}. ${esc(s.code)} ${esc(s.name)}</b><span class="price">${fmt(s.intraday?.isToday&&s.intraday.price!=null?s.intraday.price:s.close)} 元</span><div>${pct(s.intraday?.isToday&&s.intraday.changePct!=null?s.intraday.changePct:s.changePct)}・${s.intraday?.isToday&&s.intraday.price!=null?'盤中MIS約5秒延遲 '+esc(s.intraday.time||''):s.intraday?.isToday?'今日尚無成交價，顯示收盤 '+esc(s.date||''):'收盤 '+esc(s.date||'')}・一張約 ${(s.lotCost/10000).toFixed(1)} 萬・綜合 ${s.composite}</div><div class="badges">${govBadge(s)} ${qualityBadge(s)}</div><div class="newsimpact" data-news-for="${esc(s.code)}">${newsImpactHTML(clientNewsImpact(s.code)||s.newsImpact)}</div><div class="reason"><b>為什麼相對有利：</b>${esc(s.whyProfit)}<br><b>觀察區間參考價：</b>${fmt(s.watchPrice)} 元附近<br><b>風險參考價／風險：</b>${esc(s.risk)}<br><b>什麼情況不買：</b>${esc(s.noBuy)}<br><b>🏛️ 點這張看這間公司制度／治理、責任制、行情與優勢劣勢</b></div></button>`).join('')||'<p>今天沒有符合嚴格條件的平民股，寧缺勿濫。</p>';
    $('board').innerHTML=b.categories.map(c=>`<div class="cat"><h3>${esc(c.title)}</h3><p>${esc(c.desc)}</p>${c.items.map(s=>`<button class="pick" onclick="analyze('${esc(s.code)}',true)"><b>${esc(s.code)} ${esc(s.name)}</b><span class="price">${fmt(s.intraday?.isToday&&s.intraday.price!=null?s.intraday.price:s.close)} 元</span><div>${pct(s.intraday?.isToday&&s.intraday.changePct!=null?s.intraday.changePct:s.changePct)}・${s.intraday?.isToday&&s.intraday.price!=null?'盤中MIS約5秒延遲 '+esc(s.intraday.time||''):s.intraday?.isToday?'今日尚無成交價，顯示收盤':'收盤'}・一張約 ${(s.lotCost/10000).toFixed(1)} 萬・體質 ${s.score}</div><div class="badges">${govBadge(s)}</div><div class="reason">${esc(s.reason)}<br><b>🏛️ 點這張看這間公司制度／治理</b></div></button>`).join('')||'<p>目前沒有符合條件的股票</p>'}</div>`).join('');
    if(dm.note&&b.daily3&&b.daily3.length)$('daily3').insertAdjacentHTML('beforeend','<p class="hint">'+esc(dm.note)+'（候選 '+(dm.candidateCount??'—')+' 支、通過門檻 '+(dm.qualifiedCount??'—')+' 支）</p>');
    loadHistory();
    const first=(b.daily3||[])[0]||b.categories.flatMap(c=>c.items)[0];if(first)await analyze(first.code,false);
}

function newsItemHTML(n){const badge=n.impact==='偏利多'?'newsgood':n.impact==='偏利空'?'newsbad':'newsneu';
  const stocks=n.affectedStocks||[];
  const stockHTML=stocks.length
    ?`<div class="stockchips">${stocks.map(s=>`<button type="button" class="stockchip" title="${esc(s.reason||'')}" onclick="analyze('${esc(s.code)}',true)">${s.matchType==='direct'?'📌':'🏭'} ${esc(s.code)} ${esc(s.name)}${s.close!=null?' '+fmt(s.close)+'元':''} ${pct(s.changePct)}</button>`).join('')}</div>
      <div class="hint">${esc(n.affectedNote||'點股票看詳細。')}<br>${stocks.map(s=>`${esc(s.code)} ${esc(s.name)}：${esc(s.reason||'未知')}`).join('<br>')}</div>`
    :`<div class="unknownbox">❓ ${esc(n.affectedNote||'影響股票：未知（查不到明確對應，不亂列）')}</div>`;
  return `<article class="newsitem"><span class="newsbadge ${badge}">${esc(n.impact)}</span> <a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer"><b>${esc(n.title)}</b></a>
  <div class="hint">${esc(n.source)}${n.duplicateCount>1?'（同事件已合併 '+(n.duplicateCount)+' 則，來源：'+esc((n.sources||[]).join('、'))+'）':''}｜${esc(n.publishedTaipei||'未知')}（台北）</div>
  ${n.summary?`<p>${esc(n.summary)}</p>`:''}
  <div class="reason"><b>影響產業：</b>${esc((n.industries||['影響產業未知']).join('、'))}<br><b>為什麼：</b>${esc(n.why||'未知')}<br><b>影響哪幾張股票（點看詳細）：</b></div>${stockHTML}</article>`}
function renderNewsTop3(n,offlineNote=''){
  const box=$('newsTop3'),note=$('newsTop3Note');if(!box)return;
  const top=n&&n.newsTop3;
  if(!top||!Array.isArray(top.items)){
    box.innerHTML='<p class="hint">新聞統整查不到，標未知，不亂列。請稍後重新整理。</p>';
    if(note)note.textContent=offlineNote||'';return;
  }
  box.innerHTML=top.items.length?top.items.map(s=>`<button class="pick newstop" onclick="analyze('${esc(s.code)}',true)"><b>🏆 第${s.rank}名 ${esc(s.code)} ${esc(s.name)}</b><span class="price">${fmt(s.close)} 元</span>
  <div>${pct(s.changePct)}・${esc(s.market)}${s.industry?'・'+esc(s.industry):''}・一張約 ${(s.lotCost/10000).toFixed(1)} 萬・統整分 ${fmt(s.totalScore,1)}</div>
  <div class="badges"><span class="badge badge-up">📰 利多 ${s.newsCounts.pos} 則${s.newsCounts.posDirect?'（直接提到 '+s.newsCounts.posDirect+'）':''}</span><span class="badge ${s.newsCounts.neg?'badge-down':'badge-mid'}">利空 ${s.newsCounts.neg} 則</span><span class="badge ${s.newsDirection&&s.newsDirection.includes('利多占優')?'badge-up':'badge-warn'}">${esc(s.newsDirection||'方向未知')}</span>${govBadge(s)} ${qualityBadge(s)}</div>
  <div class="reason"><b>分數怎麼來：</b>新聞利多影響 ${fmt(s.scoreBreakdown.news,1)}/40＋優勢證據 ${fmt(s.scoreBreakdown.evidence,1)}/25＋制度證據 ${fmt(s.scoreBreakdown.governance,1)}/20＋平民價 ${fmt(s.scoreBreakdown.affordable,1)}/15<br>
  <b>為什麼相對有優勢：</b><br>${(s.why||[]).map(x=>'・'+esc(x)).join('<br>')}<br>
  <b>相關新聞：</b><br>${(s.newsItems||[]).map(x=>'・'+esc(x.impact)+'｜'+esc(x.title)+'（'+esc(x.source)+'）').join('<br>')||'未知'}<br>
  <b>觀察區間參考價：</b>${fmt(s.watchPrice)} 元附近・<b>風險參考價：</b>${fmt(s.stopLoss)} 元<br>
  <b>風險：</b>${esc(s.risk)}<br><b>${esc(s.noBuy)}</b><br><b>🏛️ 點這張看制度／責任制／行情與三優勢三劣勢</b></div></button>`).join('')
    :'<div class="unknownbox"><b>今日新聞統整 0 張</b><p>沒有符合平民價、優勢證據、利多與統整分門檻的股票；允許0張、不降門檻硬湊。先看上方重大風險提示。</p></div>';
  if(note)note.textContent=(offlineNote?offlineNote+' ':'')+(top.rule||'')+(top.note?' '+top.note:'');
}
function renderMajorRisks(n){
  const sec=$('majorRiskSection'),box=$('majorRisks');if(!sec||!box)return;
  const risks=n&&n.majorRisks||[];
  sec.hidden=!risks.length;
  box.innerHTML=risks.map(r=>`<article class="majorrisk"><b>🚨 ${esc((r.riskTypes||[]).join('、'))}</b>
  <div><a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer"><b>${esc(r.title)}</b></a></div>
  <div class="hint">${esc(r.group==='foreign'?'外國新聞':'台灣新聞')}｜${esc((r.sources||[r.source]).join('、'))}${r.duplicateCount>1?'（同事件合併 '+r.duplicateCount+' 則）':''}｜${esc(r.publishedTaipei||'未知')}（台北）｜判讀 ${esc(r.impact||'未知')}｜影響產業 ${esc((r.industries||[]).join('、'))}</div>
  <p>${esc(r.why||'')}</p>
  ${(r.affectedStocks&&r.affectedStocks.length)?'<div class="stockchips">'+r.affectedStocks.map(x=>`<button type="button" class="stockchip" onclick="analyze('${esc(x.code)}',true)">${esc(x.code)} ${esc(x.name)}</button>`).join('')+'</div>':'<div class="hint">影響股票：未知（不亂列）</div>'}
  </article>`).join('');
}
function renderNews(n,offlineNote=''){window._news=n;refreshDailyNews();renderMajorRisks(n);renderNewsTop3(n,offlineNote);loadHistory();
  const col=(title,items)=>`<div class="cat"><h3>${title}</h3>${items&&items.length?items.map(newsItemHTML).join(''):'<p>目前查不到新聞，標未知，不編造。請稍後重新整理。</p>'}</div>`;
  $('newsBox').innerHTML=col('🇹🇼 每日新聞（台灣）',n.domestic)+col('🌍 每日外國新聞',n.foreign);
  const s=n.summary||{};const fmtCount=c=>c?`偏利多 ${c['偏利多']||0}・偏利空 ${c['偏利空']||0}・中性 ${c['中性']||0}`:'未知';
  $('newsNote').textContent=(offlineNote?offlineNote+' ':'')+`台灣新聞：${fmtCount(s.domestic)}｜外國新聞：${fmtCount(s.foreign)}｜抓取時間 ${n.fetchedAtTaipei||'未知'}（台北）。${n.note||''}${n.dedupe?' 新聞去重：原始 '+n.dedupe.rawCount+' 則、合併重複 '+n.dedupe.dedupedCount+' 則。':''}${n.warnings&&n.warnings.length?' 來源提醒：'+n.warnings.join('；'):''}`;
}
async function loadNews(){
  try{const n=await api('/api/news');saveCache('pingminLastNews',n);renderNews(n);}
  catch(e){const c=loadCache('pingminLastNews');
    if(c&&c.data)renderNews(c.data,'⚠️ 新聞讀取失敗，顯示上次新聞（保存於 '+c.savedAtTaipei+' 台北，不是最新新聞）。');
    else{renderMajorRisks(null);renderNewsTop3(null,'新聞讀取失敗，統整結果未知，不亂列。');$('newsBox').innerHTML='<div class="cat"><h3>🇹🇼 每日新聞（台灣）</h3><p>查不到，標未知，不編造新聞。</p></div><div class="cat"><h3>🌍 每日外國新聞</h3><p>查不到，標未知，不編造新聞。</p></div>';$('newsNote').textContent='新聞讀取失敗：'+e.message;}}
}
async function loadHistory(){
  const box=$('historyBox');if(!box)return;
  try{const h=await api('/api/history');
    box.innerHTML=(h.entries&&h.entries.length)?h.entries.slice(0,14).map(e=>`<div class="historyrow">
      <b>${esc(e.label||e.type)}</b> <span class="hint">資料日期 ${esc(e.dataDate||'未知')}・保存 ${esc(e.savedAtTaipei||'未知')}（台北）・${e.count} 支</span>
      <div>${e.count?e.items.map(x=>`<button type="button" class="stockchip" onclick="analyze('${esc(x.code)}',true)">${x.rank}. ${esc(x.code)} ${esc(x.name)}${x.close!=null?' '+fmt(x.close)+'元':''}${x.score!=null?'・分 '+fmt(x.score,1):''}</button>`).join(' '):'<span class="hint">0 支（當天無符合門檻者，未降門檻）</span>'}</div>
      ${e.note?'<div class="hint">'+esc(e.note)+'</div>':''}</div>`).join('')
      :'<p class="hint">還沒有歷史名單；網站跑過每日/新聞統整後會自動保存快照。</p>';
    $('historyNote').textContent=h.note||'';
  }catch(e){box.innerHTML='<p class="hint">歷史名單讀取失敗，標未知，不編造。</p>'}
}
async function loadBoard(){
  loadNews();try{const b=await api('/api/board');saveCache('pingminLastBoard',b);renderBoard(b);}
  catch(e){const c=loadCache('pingminLastBoard');
    if(c&&c.data){renderBoard(c.data,'⚠️ 離線／讀取失敗，顯示上次資料（保存於 '+c.savedAtTaipei+' 台北，資料日期 '+(c.data.dataDate||'未知')+'，不是即時行情）');}
    else{$('status').textContent='資料讀取失敗：'+e.message;$('analysis').textContent='公開資料暫時抓不到，請稍後重新整理。系統不會用假資料冒充。'}}
}

const evList=arr=>(arr&&arr.length)?`<ul class="evlist">${arr.map(x=>`<li><b>${esc(x.label)}</b><br><span class="evidence">${esc(x.value)}</span><br><span class="why">判讀：${esc(x.interpretation)}</span><br><small class="hint">來源：${esc(x.source)}${x.date?'｜資料日期 '+esc(x.date):''}</small></li>`).join('')}</ul>`:'<p class="hint">公開欄位未抓到，標未知，不推測。</p>';
const unknownList=arr=>(arr&&arr.length)?`<div class="unknownbox"><b>❓ 未知（不要當沒問題）</b><ul>${arr.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:'';
function detailHTML(a){
  const d=a.detail;if(!d)return '<p class="hint">詳細資料（制度/責任制/行情）未回傳，標未知。</p>';
  const q=d.quote||{},g=d.governance||{},w=d.workSystem||{},rs=w.responsibilitySystem||{};
  return `
  <section class="detailsec"><h3>📊 股票行情（分清楚日期）</h3>
  <div class="metrics">${[['資料日期',q.date],['開盤',q.open],['最高',q.high],['最低',q.low],['收盤',q.close],['昨收',q.prevClose],['漲跌',q.change],['成交量(張)',q.volumeLots],['成交金額',q.value],['成交筆數',q.transactions]].map(([k,v])=>`<div class="metric"><small>${k}</small><div>${typeof v==='string'?esc(v):fmt(v)}</div></div>`).join('')}</div>
  <p>漲跌幅 ${pct(q.changePct)}｜震幅 ${fmt(q.rangePct)}%｜收盤位置 ${fmt(q.closePos,0)}%｜一張約 ${q.lotCost?fmt(q.lotCost/10000,1):'—'} 萬元<br><small class="hint">來源：${esc(q.source)}。${esc(q.note)}</small></p></section>
  <section class="detailsec"><h3>🏛️ 公司制度／治理好不好（只看證據）</h3><p><b>${esc(g.verdict||'資料不足，不能判定')}</b></p>
  <div class="govscore"><div class="govnum">${g.score==null||g.completeness<50?'—':g.score}<small>/100</small></div>
  <div class="govmeta"><b>制度證據分拆解</b>（完整度 ${g.completeness??0}%・${esc(g.label||'未知')}）<br>
  <span class="hint">${esc(g.scoreNote||'只看公開證據，查不到給0分並標未知。')}</span><br>
  <b>⚠️ 制度證據分不是上漲機率</b><span class="hint">：${esc(g.notProbability||'90分不代表90%會漲；它只回答公開治理證據齊不齊、形式監督強不強。')}</span></div></div>
  <div class="govbreak">${(g.breakdown||[]).map(x=>`<div class="govrow"><span>${esc(x.label)}</span><b>${x.points}/${x.max} 分</b><div class="bar" style="grid-column:1/-1"><i style="width:${x.max?Math.round(x.points/x.max*100):0}%"></i></div><small>證據：${esc(x.evidence)}</small></div>`).join('')||'<p class="hint">拆解明細未回傳，標未知。</p>'}</div>
  ${evList(g.evidence)}${unknownList(g.unknowns)}</section>
  <section class="detailsec"><h3>🧑‍🏭 責任制與勞動制度</h3>
  <div class="unknownbox"><b>❓ ${esc(rs.label||'責任制：未知（公開資料查不到）')}</b><p>${esc(rs.evidence||'')}</p><p>${esc(rs.why||'')}</p></div>
  ${evList(w.clues)}${evList(w.laborEvidence)}${unknownList(w.unknowns)}</section>`;
}
function risksHTML(a){
  const r=a.detail&&a.detail.risks;
  const t=a.anomalyTier;
  const tierHTML=t?`<section class="detailsec"><h3>⛔ 異常三級攔截</h3><p><b>${esc(t.label)}</b>：${esc(t.action)}</p>${t.items&&t.items.length?'<ul>'+t.items.map(x=>`<li><b>${x.level===1?'一級攔截':x.level===2?'二級警戒':'三級提醒'}</b>：${esc(x.reason)}<br><span class="why">${esc(x.action)}</span></li>`).join('')+'</ul>':'<p class="hint">目前公開欄位未觸發異常攔截；不代表沒風險。</p>'}</section>`:'';
  if(!r||!r.length)return tierHTML;
  return tierHTML+`<section class="detailsec"><h3>🚨 風險（分清楚，不要亂給）</h3><ol>${r.map(x=>`<li><b>${esc(x.title)}</b><br><span class="evidence">證據：${esc(x.evidence)}</span><br><span class="why">為什麼：${esc(x.why)}</span></li>`).join('')}</ol></section>`;
}

async function analyze(code,scroll=true){
  $('analysis').innerHTML='正在分析 '+esc(code)+' …';
  try{const resp=await api('/api/analyze?code='+encodeURIComponent(code));saveCache('pingminLastAnalysis',resp);const {analysis:a,warnings}=resp;window._lastCode=code;
    const rt=a.realtime||{};const rtToday=rt.isToday&&rt.price!=null;const price=rtToday?rt.price:(rt.price??a.close);const dispChangePct=rtToday&&rt.changePct!=null?rt.changePct:a.changePct;
    const dims=[['趨勢',a.scores.trend],['估值',a.scores.valuation],['營收成長',a.scores.growth],['量能風險',a.scores.liquidity]];
    $('analysis').innerHTML=`
    <div class="hero"><div><h3>${esc(a.code)} ${esc(a.name)}</h3><div>${esc(a.market)}${a.industry?'・'+esc(a.industry):''}${a.isETF?'・ETF':''}</div>
    <div class="bigprice">${fmt(price)} 元 ${pct(dispChangePct)}</div><div>${esc(rt.note||'收盤統計')}${rt.time?'・行情時間 '+esc(rt.time):''}${rt.fetchedAtTaipei?'・抓取 '+esc(rt.fetchedAtTaipei):''}｜一張約 ${((price*1000)/10000).toFixed(1)} 萬元</div>
    <p><b>結論：</b>${esc(a.verdict)}</p><div class="badges">${govBadge(a)} ${qualityBadge(a)}</div></div><div class="score" style="--p:${a.scores.total}"><span>${a.scores.total}</span></div></div>
    <div class="metrics">${[['開盤',rtToday&&rt.open!=null?rt.open:a.open],['最高',rtToday&&rt.high!=null?rt.high:a.high],['最低',rtToday&&rt.low!=null?rt.low:a.low],['成交量(張)',rtToday&&rt.volumeLots!=null?rt.volumeLots:(a.volume?Math.round(a.volume/1000):null)],['本益比',a.pe],['殖利率%',a.yield],['股價淨值比',a.pb],['月營收年增%',a.revYoY],['累計營收年增%',a.revCumYoY],['收盤位置%',a.closePos]].map(([k,v])=>`<div class="metric"><small>${k}</small><div>${fmt(v)}</div></div>`).join('')}</div>
    ${detailHTML(a)}
    <h3>四面向判讀</h3>${dims.map(([k,v])=>`<div class="dim"><span>${k}</span><div class="bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`).join('')}
    <div class="grid"><div class="good"><h3>✅ 三個優勢</h3><ol>${a.strengths.map(x=>`<li><b>${esc(x.title)}</b><br><span class="evidence">證據：${esc(x.evidence)}</span><br><span class="why">為什麼：${esc(x.why)}</span></li>`).join('')}</ol></div>
    <div class="bad"><h3>⚠️ 三個劣勢</h3><ol>${a.weaknesses.map(x=>`<li><b>${esc(x.title)}</b><br><span class="evidence">證據：${esc(x.evidence)}</span><br><span class="why">為什麼：${esc(x.why)}</span></li>`).join('')}</ol></div></div>
    ${risksHTML(a)}
    <h3>關鍵價位</h3><p>支撐 ${fmt(a.keyLevels.support)}｜壓力 ${fmt(a.keyLevels.resistance)}｜昨收 ${fmt(a.keyLevels.prevClose)}｜漲停參考 ${fmt(a.keyLevels.limitUp)}｜跌停參考 ${fmt(a.keyLevels.limitDown)}<br>${esc(a.keyLevels.note)}</p>
    <h3>估值判讀</h3><p>${esc(a.valuationNote)}</p>
    <h3>接下來最該盯</h3><ul>${a.watch.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
    <h3>情境推演</h3><p><b>好：</b>${esc(a.scenarios.bull)}<br><b>中：</b>${esc(a.scenarios.base)}<br><b>壞：</b>${esc(a.scenarios.bear)}</p>
    ${warnings?.length?`<p>資料提醒：${esc(warnings.join('；'))}</p>`:''}<p>${esc(a.disclaimer)}</p>`;
    if(scroll)$('detail').scrollIntoView({behavior:'smooth'});
  }catch(e){const c=loadCache('pingminLastAnalysis');
    if(c&&c.data&&c.data.analysis&&c.data.analysis.code===code){$('analysis').innerHTML='<p>⚠️ 離線／讀取失敗，顯示上次分析（保存於 '+esc(c.savedAtTaipei)+' 台北，資料日期 '+esc(c.data.dataDate||'未知')+'，不是即時行情）。重新連線後請重新整理。</p>';}
    else $('analysis').textContent='分析失敗：'+e.message}
}
const searchCache=new Map();let searchAbort=null,searchTimer=null,searchSeq=0;
async function search(){
  const q=$('q').value.trim();if(!q){$('results').innerHTML='';return}
  if(searchCache.has(q))return renderSearch(searchCache.get(q));
  const seq=++searchSeq;
  if(searchAbort)searchAbort.abort();
  searchAbort=new AbortController();
  $('results').innerHTML='<p class="hint">搜尋中…</p>';
  try{const headers={};if(session())headers['x-user-email']=session();
    const r=await fetch('/api/search?q='+encodeURIComponent(q),{headers,signal:searchAbort.signal});
    const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'搜尋失敗');
    if(seq!==searchSeq)return;
    searchCache.set(q,j.items||[]);if(searchCache.size>50)searchCache.delete(searchCache.keys().next().value);
    renderSearch(j.items||[]);
  }catch(e){if(e.name==='AbortError')return;$('results').textContent='搜尋失敗：'+e.message}
}
function renderSearch(items){
  $('results').innerHTML=items.length?items.map(s=>`<button class="result" onclick="analyze('${esc(s.code)}',true)"><span class="resultmain"><b>${esc(s.code)} ${esc(s.name)}</b><small>${esc(s.market)}${s.industry?'・'+esc(s.industry):''}・🏛️ 點看公司制度</small></span><span class="resultprice">${fmt(s.close)} 元<br>${pct(s.changePct)}</span>${qualityBadge(s)} ${govBadge(s)}</button>`).join(''):'<p>找不到，請確認代號或名稱。</p>';
}
$('registerBtn').onclick=register;$('loginBtn').onclick=login;$('authPassword').addEventListener('keydown',e=>{if(e.key==='Enter')login()});$('go').onclick=search;$('q').addEventListener('keydown',e=>{if(e.key==='Enter')search()});$('q').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(search,250)});
window.analyze=analyze;if(renderAuth()){loadBoard()}
// 站長後台
const adminCodeStored=()=>sessionStorage.getItem('stockAdminCode')||'';
async function adminApi(path,opts={}){
  const r=await fetch(path,{...opts,headers:{'Content-Type':'application/json','x-admin-code':adminCodeStored(),...(opts.headers||{})}});
  const j=await r.json().catch(()=>({}));
  if(!r.ok||j.ok===false)throw new Error(j.error||'後台操作失敗');
  return j;
}
function renderAdminList(codes){
  $('adminList').innerHTML=codes.length?codes.map(c=>`<div class="adminrow">
    <div><b>${esc(c.email)}</b> <span class="hint">${c.reusable?'可重用':'一次性'}・${c.active?'✅ 啟用中':'⛔ 已停用'}${c.used?'・已使用 '+c.usedCount+' 次':'・尚未使用'}</span><br>
    <code>${esc(c.code)}</code> <span class="hint">建立 ${esc((c.createdAt||'').slice(0,16).replace('T',' '))}</span></div>
    <div class="payrow"><button type="button" onclick="copyMemberCode('${esc(c.code)}')">複製</button>
    ${c.active?`<button type="button" onclick="toggleMemberCode('${esc(c.id)}',false)">停用</button>`:`<button type="button" onclick="toggleMemberCode('${esc(c.id)}',true)">重新啟用</button>`}</div></div>`).join('')
    :'<p class="hint">還沒有開通碼，輸入對方 Email 產生第一組。</p>';
}
window.copyMemberCode=async code=>{try{await navigator.clipboard.writeText(code);$('adminMsg').textContent='✅ 開通碼已複製，傳給對方輸入即可'}catch(e){$('adminMsg').textContent='開通碼：'+code}};
window.toggleMemberCode=async(id,enable)=>{
  try{const j=await adminApi('/api/admin/codes/'+encodeURIComponent(id)+(enable?'/enable':'/disable'),{method:'POST',body:'{}'});
    $('adminMsg').textContent='✅ '+j.message;await loadAdminCodes();
  }catch(e){$('adminMsg').textContent='❌ '+e.message}
};
async function loadAdminCodes(){
  const j=await adminApi('/api/admin/codes');
  renderAdminList(j.codes||[]);
  if(j.note)$('adminMsg').textContent=j.note;
}
async function adminLogin(){
  const code=$('adminCode').value.trim();if(!code)return $('adminMsg').textContent='❌ 請輸入站長碼';
  try{const r=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
    const j=await r.json();if(!r.ok||!j.ok)throw new Error(j.error||'站長碼不正確');
    sessionStorage.setItem('stockAdminCode',code);$('adminCode').value='';
    $('adminLoginBox').hidden=true;$('adminTools').hidden=false;
    $('adminMsg').textContent='✅ 站長登入成功';await loadAdminCodes();
  }catch(e){$('adminMsg').textContent='❌ '+e.message}
}
async function genMemberCode(){
  const email=$('memberEmail').value.trim();
  try{const j=await adminApi('/api/admin/codes',{method:'POST',body:JSON.stringify({email,reusable:$('memberReusable').checked})});
    $('adminMsg').innerHTML='✅ 已產生給 '+esc(j.record.email)+' 的'+(j.record.reusable?'可重用':'一次性')+'開通碼：<code>'+esc(j.record.code)+'</code>（點清單複製傳給對方）';
    $('memberEmail').value='';await loadAdminCodes();
  }catch(e){$('adminMsg').textContent='❌ '+e.message}
}
function showPage(admin){$('pageAdmin').hidden=!admin;$('pageAnalysis').hidden=admin;document.querySelectorAll('[data-menu-page]').forEach(el=>el.classList.toggle('active',(el.getAttribute('data-menu-page')==='admin')===admin));window.scrollTo(0,0)}
$('adminLoginBtn').onclick=adminLogin;
$('adminCode').addEventListener('keydown',e=>{if(e.key==='Enter')adminLogin()});
$('genCodeBtn').onclick=genMemberCode;
$('refreshCodesBtn').onclick=()=>loadAdminCodes().catch(e=>$('adminMsg').textContent='❌ '+e.message);
$('adminLogoutBtn').onclick=()=>{sessionStorage.removeItem('stockAdminCode');$('adminTools').hidden=true;$('adminLoginBox').hidden=false;showPage(false)};
if(adminCodeStored()){$('adminLoginBox').hidden=true;$('adminTools').hidden=false}



/* 旁邊選單（漢堡選單）：安裝提示收在這裡，首頁不放大綠色區塊 */
function setMenu(open){
  const menu=$('sideMenu'),overlay=$('menuOverlay'),btn=$('menuBtn');if(!menu)return;
  menu.classList.toggle('open',open);menu.setAttribute('aria-hidden',String(!open));
  if(overlay)overlay.hidden=!open;
  if(btn)btn.setAttribute('aria-expanded',String(open));
  document.body.classList.toggle('menuOpen',open);
}
if($('menuBtn'))$('menuBtn').onclick=()=>setMenu(true);
if($('menuCloseBtn'))$('menuCloseBtn').onclick=()=>setMenu(false);
if($('menuOverlay'))$('menuOverlay').onclick=()=>setMenu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')setMenu(false)});
document.querySelectorAll('[data-menu-page]').forEach(el=>{el.onclick=()=>{showPage(el.getAttribute('data-menu-page')==='admin');setMenu(false)}});

/* PWA：下載至桌面（安卓安裝 App） */
let deferredInstallPrompt=null;
const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
function renderInstall(){
  const btn=$('installBtn'),hint=$('installHint'),steps=$('installSteps');if(!btn)return;
  if(isStandalone()){btn.textContent='✅ 已安裝（App 模式）';btn.disabled=true;if(hint)hint.textContent='你現在就是從桌面圖示開啟的，全螢幕 App 模式。';if(steps)steps.hidden=true;return}
  btn.disabled=false;btn.textContent='下載至桌面（安裝 App）';
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;renderInstall()});
window.addEventListener('appinstalled',()=>{deferredInstallPrompt=null;renderInstall();const h=$('installHint');if(h)h.textContent='✅ 安裝完成！回到手機桌面點「平民股選」圖示開啟。'});
if($('installBtn'))$('installBtn').onclick=async()=>{
  if(isStandalone())return;
  if(deferredInstallPrompt){deferredInstallPrompt.prompt();const choice=await deferredInstallPrompt.userChoice.catch(()=>null);deferredInstallPrompt=null;
    if(choice&&choice.outcome==='accepted'){$('installHint').textContent='✅ 正在安裝，等幾秒後回桌面看「平民股選」圖示。'}
    else{$('installSteps').hidden=false;$('installHint').textContent='沒關係，照下面步驟也可以安裝到桌面。'}
    return}
  $('installSteps').hidden=false;$('installSteps').scrollIntoView({behavior:'smooth',block:'nearest'});
};
renderInstall();
if('serviceWorker' in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(()=>{})})}

/* 盤中每30秒自動更新目前分析（MIS約5秒延遲，非即時下單） */
setInterval(()=>{if(document.visibilityState==='visible'&&window._lastCode&&session())analyze(window._lastCode,false)},30000);
window.addEventListener('offline',()=>{$('status').textContent='⚠️ 目前離線，畫面是上次資料，請看上方保存時間與資料日期，不是即時行情。'});
