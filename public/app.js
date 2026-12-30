const $=id=>document.getElementById(id);
if(new URLSearchParams(location.search).get('paid')==='1'){localStorage.setItem('stockPaid','1');history.replaceState(null,'',location.pathname)}
const unlocked=()=>localStorage.getItem('stockPaid')==='1'||!!localStorage.getItem('stockUnlockCode');
function showPaywall(){$('paywall').scrollIntoView({behavior:'smooth'});$('unlockMsg').textContent='這是付費內容：訂閱 US$11/月，或輸入已付費解鎖碼。'}
window.showPaywall=showPaywall;

const users=()=>{try{return JSON.parse(localStorage.getItem('stockUsers')||'{}')}catch{return{}}};
const session=()=>localStorage.getItem('stockSession')||'';
async function hashPw(email,pw){const data=new TextEncoder().encode(email.toLowerCase()+'::'+pw);const buf=await crypto.subtle.digest('SHA-256',data);return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('')}
function renderAuth(){
  const email=session();const logged=!!email&&!!users()[email];
  $('authGate').hidden=logged;$('memberContent').hidden=!logged;$('searchBox').hidden=!logged;$('results').hidden=!logged;
  $('accountBar').innerHTML=logged?`👤 ${esc(email)} <button id="logoutBtn">登出</button>`:'';
  if(logged)$('logoutBtn').onclick=()=>{localStorage.removeItem('stockSession');location.reload()};
  if(!logged)$('status').textContent='請先註冊或登入，註冊後免費看每日第1支。';
  return logged;
}
async function register(){
  const email=$('authEmail').value.trim().toLowerCase(),pw=$('authPassword').value;
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return $('authMsg').textContent='❌ Email 格式不對';
  if(pw.length<6)return $('authMsg').textContent='❌ 密碼至少6字';
  const u=users();if(u[email])return $('authMsg').textContent='❌ 這個 Email 已註冊，請直接登入';
  u[email]={hash:await hashPw(email,pw),created:new Date().toISOString()};
  localStorage.setItem('stockUsers',JSON.stringify(u));localStorage.setItem('stockSession',email);
  $('authPassword').value='';renderAuth();$('status').textContent='✅ 註冊成功，正在載入每日第1支…';loadPaywall();loadBoard();
}
async function login(){
  const email=$('authEmail').value.trim().toLowerCase(),pw=$('authPassword').value;const u=users()[email];
  if(!u)return $('authMsg').textContent='❌ 找不到這個帳號，請先註冊（本機帳號換手機需重新註冊）';
  if(u.hash!==await hashPw(email,pw))return $('authMsg').textContent='❌ 密碼不對';
  localStorage.setItem('stockSession',email);$('authPassword').value='';renderAuth();loadPaywall();loadBoard();
}
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,d=2)=>v==null?'—':Number(v).toLocaleString('zh-TW',{maximumFractionDigits:d});
async function api(p){const sep=p.includes('?')?'&':'?';const url=unlocked()?p+sep+'unlocked=1':p;
  const headers={};const c=localStorage.getItem('stockUnlockCode');if(c)headers['x-unlock-code']=c;if(session())headers['x-user-email']=session();
  const r=await fetch(url,{headers});const j=await r.json().catch(()=>({}));
  if(r.status===402){const e=new Error(j.error||'付費內容');e.locked=true;e.paywall=j;throw e}
  if(!r.ok)throw new Error(j.error||'讀取失敗');return j}
async function loadPaywall(){
  try{const c=await (await fetch('/api/config',{headers:session()?{'x-user-email':session()}:{}})).json();
    if(c.owner){$('payState').innerHTML='<b>👑 站長會員：全部開放，不用付費。</b>';$('subscribeBox').innerHTML='';document.querySelector('#paywall h2').innerHTML='👑 站長會員 <span class="hint">全部開放</span>';return}
    if(unlocked()){$('payState').innerHTML='<b>✅ 已解鎖，全部內容開放。</b>';$('subscribeBox').innerHTML='';return}
    $('subscribeBox').innerHTML=c.checkoutReady?`<a class="subscribe" href="${esc(c.checkoutUrl)}">訂閱 ${esc(c.price)} 解鎖全部</a>`:'<span class="subscribe disabled">訂閱即將開放</span> <span class="hint">付款連結尚未設定，現在不能付款</span>';
  }catch(e){$('subscribeBox').innerHTML='<span class="subscribe disabled">訂閱即將開放</span>'}
}
async function tryUnlock(){
  const code=$('unlockCode').value.trim();if(!code)return;
  try{const r=await fetch('/api/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
    const j=await r.json();if(!r.ok||!j.ok)throw new Error(j.error||'解鎖失敗');
    localStorage.setItem('stockUnlockCode',j.token||code);localStorage.setItem('stockPaid','1');
    $('unlockMsg').textContent='✅ 解鎖成功，重新載入全部內容…';await loadPaywall();await loadBoard();
  }catch(e){$('unlockMsg').textContent='❌ '+e.message}
}
function pct(v){if(v==null)return'—';return `<span class="${v>=0?'up':'down'}">${v>=0?'▲':'▼'} ${Math.abs(v).toFixed(2)}%</span>`}
async function loadBoard(){
  try{const b=await api('/api/board');
    $('status').textContent=`已掃描 ${b.screened} 檔符合價格與量能條件，精選 ${b.total} 支｜資料日期 ${b.dataDate||'—'}｜${b.rule}`+(b.warnings?.length?'｜注意：'+b.warnings.join('；'):'');
    $('daily3').innerHTML=(b.daily3||[]).map((s,i)=>s.locked?`<button class="pick daily locked" onclick="showPaywall()"><b>${i+1}. 🔒 付費解鎖</b><div class="reason blur">股票名稱・價格・為什麼有賺頭潛力・買入觀察價・停損風險</div><div class="reason">${esc(s.reason)}</div></button>`:`<button class="pick daily" onclick="analyze('${esc(s.code)}',true)"><b>${i+1}. ${esc(s.code)} ${esc(s.name)}${s.free?'（免費）':''}</b><span class="price">${fmt(s.close)} 元</span><div>${pct(s.changePct)}・一張約 ${(s.lotCost/10000).toFixed(1)} 萬・綜合 ${s.composite}</div><div class="reason"><b>為什麼有賺頭潛力：</b>${esc(s.whyProfit)}<br><b>買入觀察價：</b>${fmt(s.watchPrice)} 元附近<br><b>停損／風險：</b>${esc(s.risk)}<br><b>什麼情況不買：</b>${esc(s.noBuy)}</div></button>`).join('')||'<p>今天沒有符合嚴格條件的平民股，寧缺勿濫。</p>';
    $('board').innerHTML=b.categories.map(c=>`<div class="cat"><h3>${esc(c.title)}</h3><p>${esc(c.desc)}</p>${c.items.map(s=>s.locked?`<button class="pick locked" onclick="showPaywall()"><b>🔒 付費解鎖</b><div class="reason blur">股票名稱・價格・挑選理由</div><div class="reason">${esc(s.reason)}</div></button>`:`<button class="pick" onclick="analyze('${esc(s.code)}',true)"><b>${esc(s.code)} ${esc(s.name)}</b><span class="price">${fmt(s.close)} 元</span><div>${pct(s.changePct)}・一張約 ${(s.lotCost/10000).toFixed(1)} 萬・體質 ${s.score}</div><div class="reason">${esc(s.reason)}</div></button>`).join('')||'<p>目前沒有符合條件的股票</p>'}</div>`).join('');
    const first=(b.daily3||[]).find(x=>!x.locked)||b.categories.flatMap(c=>c.items).find(x=>!x.locked);if(first)await analyze(first.code,false);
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
  }catch(e){if(e.locked){$('analysis').innerHTML='<h3>🔒 深度分析為付費內容</h3><p>訂閱 US$11/月解鎖全部，或輸入已付費解鎖碼。免費可看每日推薦第1支完整分析。不是買賣建議、不保證獲利。</p><button onclick="showPaywall()">去訂閱／解鎖</button>';if(scroll)$('detail').scrollIntoView({behavior:'smooth'})}else $('analysis').textContent='分析失敗：'+e.message}
}
async function search(){
  const q=$('q').value.trim();if(!q)return;
  try{const {items}=await api('/api/search?q='+encodeURIComponent(q));
    if(items.length===1){if(items[0].locked)return showPaywall();return analyze(items[0].code)}
    $('results').innerHTML=items.length?items.map(s=>s.locked?`<button class="result locked" onclick="showPaywall()">${esc(s.code)} ${esc(s.name)}・${esc(s.market)}・🔒 深度分析付費解鎖</button>`:`<button class="result" onclick="analyze('${esc(s.code)}',true)">${esc(s.code)} ${esc(s.name)}・${esc(s.market)}・${fmt(s.close)} 元</button>`).join(''):'<p>找不到，請確認代號或名稱。</p>';
  }catch(e){$('results').textContent='搜尋失敗：'+e.message}
}
$('registerBtn').onclick=register;$('loginBtn').onclick=login;$('authPassword').addEventListener('keydown',e=>{if(e.key==='Enter')login()});$('go').onclick=search;$('q').addEventListener('keydown',e=>{if(e.key==='Enter')search()});
$('unlockBtn').onclick=tryUnlock;$('unlockCode').addEventListener('keydown',e=>{if(e.key==='Enter')tryUnlock()});window.analyze=analyze;if(renderAuth()){loadPaywall();loadBoard()}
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
function showPage(admin){$('pageAdmin').hidden=!admin;$('pageAnalysis').hidden=admin;$('tabAdmin').classList.toggle('active',admin);$('tabAnalysis').classList.toggle('active',!admin);window.scrollTo(0,0)}$('tabAnalysis').onclick=()=>showPage(false);$('tabAdmin').onclick=()=>showPage(true);
$('adminLoginBtn').onclick=adminLogin;
$('adminCode').addEventListener('keydown',e=>{if(e.key==='Enter')adminLogin()});
$('genCodeBtn').onclick=genMemberCode;
$('refreshCodesBtn').onclick=()=>loadAdminCodes().catch(e=>$('adminMsg').textContent='❌ '+e.message);
$('adminLogoutBtn').onclick=()=>{sessionStorage.removeItem('stockAdminCode');$('adminTools').hidden=true;$('adminLoginBox').hidden=false;showPage(false)};
if(adminCodeStored()){$('adminLoginBox').hidden=true;$('adminTools').hidden=false}

