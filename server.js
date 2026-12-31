'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000;
const UNLOCK_CODE=(process.env.UNLOCK_CODE||'').trim()||null;
const ADMIN_CODE=(process.env.ADMIN_CODE||'').trim()||UNLOCK_CODE;
const OWNER_EMAIL=((process.env.OWNER_EMAIL||'').trim().toLowerCase())||null; // owner only from env, no hardcoded personal email
const DATA_FILE=process.env.DATA_FILE||path.join(__dirname,'data.json');
let adminData={codes:[]};
try{if(fs.existsSync(DATA_FILE)){const j=JSON.parse(fs.readFileSync(DATA_FILE,'utf8'));if(j&&Array.isArray(j.codes))adminData=j}}catch(e){console.error('data.json 讀取失敗，從空清單開始：'+e.message)}
function saveAdminData(){try{const tmp=DATA_FILE+'.tmp';fs.writeFileSync(tmp,JSON.stringify(adminData,null,2));fs.renameSync(tmp,DATA_FILE)}catch(e){console.error('data.json 寫入失敗：'+e.message)}}
// 歷史名單：保存每日3支/新聞統整3張快照（同資料日期同類型只留最新一筆，最多180筆）。
// Render 免費版重啟/重新部署可能遺失，正式版需接資料庫；前端與 API 都會誠實標示。
const HISTORY_FILE=process.env.HISTORY_FILE||path.join(__dirname,'history.json');
let historyData={entries:[]};
try{if(fs.existsSync(HISTORY_FILE)){const j=JSON.parse(fs.readFileSync(HISTORY_FILE,'utf8'));if(j&&Array.isArray(j.entries))historyData=j}}catch(e){console.error('history.json 讀取失敗，從空清單開始：'+e.message)}
function saveHistory(){try{const tmp=HISTORY_FILE+'.tmp';fs.writeFileSync(tmp,JSON.stringify(historyData,null,2));fs.renameSync(tmp,HISTORY_FILE)}catch(e){console.error('history.json 寫入失敗：'+e.message)}}
function recordHistory(type,label,dataDate,items,meta={}){
  const slim=(items||[]).map((x,i)=>({rank:x.rank||i+1,code:x.code,name:x.name,market:x.market||null,industry:x.industry||null,
    close:x.close??null,changePct:x.changePct??null,score:x.composite??x.totalScore??x.score??null,
    govScore:x.gov&&x.gov.completeness>=50?x.gov.score:null}));
  const entry={type,label,dataDate:dataDate||taipeiDateStr(),savedAt:new Date().toISOString(),
    savedAtTaipei:taipeiDateStr()+' '+taipeiTimeStr(),count:slim.length,items:slim,...meta};
  const key=e=>e.type+'|'+e.dataDate;
  const idx=historyData.entries.findIndex(e=>key(e)===key(entry));
  const sig=e=>JSON.stringify(e.items);
  if(idx>=0&&sig(historyData.entries[idx])===sig(entry))return historyData.entries[idx];
  if(idx>=0)historyData.entries[idx]=entry;else historyData.entries.unshift(entry);
  historyData.entries.sort((a,b)=>String(b.dataDate).localeCompare(String(a.dataDate))||String(b.savedAt).localeCompare(String(a.savedAt)));
  historyData.entries=historyData.entries.slice(0,180);
  saveHistory();
  return entry;
}
function safeEq(a,b){if(!a||!b)return false;const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function isAdmin(req){return !!ADMIN_CODE&&safeEq(req.headers['x-admin-code'],ADMIN_CODE)}
function findCodeRecord(code){return adminData.codes.find(c=>safeEq(c.code,code))||null}
function findTokenRecord(token){if(!token)return null;return adminData.codes.find(c=>c.active&&(c.tokens||[]).some(t=>safeEq(t,token)))||null}
function publicCodeRecord(c){return{id:c.id,email:c.email,code:c.code,reusable:!!c.reusable,active:!!c.active,used:!!c.used,usedCount:c.usedCount||0,createdAt:c.createdAt,lastUsedAt:c.lastUsedAt||null}}
function genMemberCode(){const chars='ABCDEFGHJKMNPQRSTUVWXYZ23456789';const seg=()=>Array.from({length:4},()=>chars[crypto.randomInt(chars.length)]).join('');let code;do{code=seg()+'-'+seg()+'-'+seg()}while(findCodeRecord(code));return code}
async function readJSONBody(req){let body='';for await(const chunk of req){body+=chunk;if(body.length>8192)break}try{return JSON.parse(body||'{}')}catch(e){return{}}}
function isOwner(req,u){const e=String(req.headers['x-user-email']||u.searchParams.get('owner')||u.searchParams.get('email')||'').trim().toLowerCase();return !!OWNER_EMAIL&&!!e&&e===OWNER_EMAIL}
function isUnlocked(req,u){return true}
const PUB=path.join(__dirname,'public');
const num=v=>{if(v==null)return null;const n=parseFloat(String(v).replace(/,/g,'').replace('%',''));return Number.isFinite(n)?n:null};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const round=(v,d=2)=>v==null?null:Math.round(v*10**d)/10**d;
const txt=v=>{const t=String(v??'').trim();return(!t||t==='－'||t==='-'||t==='—')?null:t};
function rocDate(v){const t=String(v??'').trim();let m=t.match(/^(\d{3})(\d{2})(\d{2})$/);if(m)return `${Number(m[1])+1911}-${m[2]}-${m[3]}`;m=t.match(/^(\d{4})(\d{2})(\d{2})$/);if(m)return `${m[1]}-${m[2]}-${m[3]}`;m=t.match(/^(\d{3})(\d{2})$/);if(m)return `${Number(m[1])+1911}-${m[2]}`;return txt(t)}
function taipeiNow(){return new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Taipei'}))}
function taipeiDateStr(d=new Date()){return d.toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'})}
function taipeiTimeStr(d=new Date()){return d.toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})}
function marketStatus(){const n=taipeiNow(),day=n.getDay(),mins=n.getHours()*60+n.getMinutes();const weekday=day>=1&&day<=5;const open=weekday&&mins>=540&&mins<=810;return{isOpen:open,today:taipeiDateStr(),nowTaipei:taipeiDateStr()+' '+taipeiTimeStr(),label:open?'盤中（週一至週五09:00-13:30，國定假日/休市日以證交所公告為準）':weekday?(mins<540?'尚未開盤':'已收盤'):'非交易日（週末）',note:'MIS公開行情約5秒延遲，只供研究參考，不是即時下單行情。'}}
const pickField=(r,keys)=>{for(const k of keys){if(r[k]!=null&&txt(r[k])!=null)return r[k]}return null};
async function fetchJSON(url,ms=14000){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{const r=await fetch(url,{signal:c.signal,headers:{'User-Agent':'Mozilla/5.0 TaiwanStockAnalyzer/1.0','Accept':'application/json'}});
    if(!r.ok)throw new Error('HTTP '+r.status);return await r.json();}
  finally{clearTimeout(t)}
}
let cache=null,cacheAt=0,inflight=null;
async function loadData(force=false){
  if(!force&&cache&&Date.now()-cacheAt<10*60*1000)return cache;
  if(inflight)return inflight;
  inflight=(async()=>{
    const warnings=[],stocks=new Map();
    const get=(code,name,market)=>{let s=stocks.get(code);if(!s){s={code,name,market};stocks.set(code,s)}if(name)s.name=name;return s};
    const jobs=[
      ['上市行情','https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL',rows=>{for(const r of rows){const s=get(r.Code,r.Name,'上市');Object.assign(s,{date:r.Date,open:num(r.OpeningPrice),high:num(r.HighestPrice),low:num(r.LowestPrice),close:num(r.ClosingPrice),change:num(r.Change),volume:num(r.TradeVolume),value:num(r.TradeValue),transactions:num(r.Transaction)})}}],
      ['上市估值','https://openapi.twse.com.tw/v1/exchangeReport/BWIBBU_ALL',rows=>{for(const r of rows){const s=get(r.Code,r.Name,'上市');Object.assign(s,{pe:num(r.PEratio),yield:num(r.DividendYield),pb:num(r.PBratio)})}}],
      ['上市月營收','https://openapi.twse.com.tw/v1/opendata/t187ap05_L',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上市');Object.assign(s,{industry:r['產業別'],revMonth:r['資料年月'],revYoY:num(r['營業收入-去年同月增減(%)']),revMoM:num(r['營業收入-上月比較增減(%)']),revCumYoY:num(r['累計營業收入-前期比較增減(%)'])})}}],
      ['上櫃行情','https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes',rows=>{for(const r of rows){const code=r.SecuritiesCompanyCode||r.Code;if(!code)continue;const s=get(code,r.CompanyName||r.Name,'上櫃');Object.assign(s,{date:r.Date,open:num(r.Open),high:num(r.High),low:num(r.Low),close:num(r.Close),change:num(r.Change),volume:num(r.TradingShares||r.TradeVolume),value:num(r.TransactionAmount||r.TradeValue),transactions:num(r.TransactionNumber||r.Transaction)})}}],
      ['上櫃估值','https://www.tpex.org.tw/openapi/v1/tpex_mainboard_peratio_analysis',rows=>{for(const r of rows){const code=r.SecuritiesCompanyCode||r.Code;if(!code)continue;const s=get(code,r.CompanyName||r.Name,'上櫃');Object.assign(s,{pe:num(r.PriceEarningRatio||r.PEratio),yield:num(r.YieldRatio||r.DividendYield),pb:num(r.PriceBookRatio||r.PBratio)})}}],
      ['上櫃月營收','https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O',rows=>{for(const r of rows){const code=r['公司代號']||r.SecuritiesCompanyCode;if(!code)continue;const s=get(code,r['公司名稱']||r.CompanyName,'上櫃');Object.assign(s,{industry:r['產業別'],revMonth:r['資料年月'],revYoY:num(r['營業收入-去年同月增減(%)']),revMoM:num(r['營業收入-上月比較增減(%)']),revCumYoY:num(r['累計營業收入-前期比較增減(%)'])})}}],
      ['上市基本資料','https://openapi.twse.com.tw/v1/opendata/t187ap03_L',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司簡稱'],'上市');s.profile={fullName:txt(r['公司名稱']),chairman:txt(r['董事長']),generalManager:txt(r['總經理']),spokesman:txt(r['發言人']),spokesmanTitle:txt(r['發言人職稱']),founded:rocDate(r['成立日期']),listedDate:rocDate(r['上市日期']),capital:num(r['實收資本額']),accountingFirm:txt(r['簽證會計師事務所']),website:txt(r['網址']),profileDate:rocDate(r['出表日期']),source:'證交所 OpenAPI t187ap03_L 上市公司基本資料'}}}] ,
      ['上市董事長兼任','https://openapi.twse.com.tw/v1/opendata/t187ap33_L',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上市');s.chairDualRole=txt(r['董事長是否兼任總經理']);s.chairDualDate=rocDate(r['出表日期'])}}],
      ['上市董事會ESG','https://openapi.twse.com.tw/v1/opendata/t187ap46_L_6',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上市');s.board={reportYear:txt(r['報告年度']),seats:num(r['董事席次(含獨立董事)(席)']),independentSeats:num(r['獨立董事席次(席)']),femaleSeats:num(r['女性董事席次及比率-席']),femalePct:num(r['女性董事席次及比率-比率']),attendancePct:num(r['董事出席董事會出席率']),trainingPct:num(r['董監事進修時數符合進修要點比率']),date:rocDate(r['出表日期']),source:'證交所 OpenAPI t187ap46_L_6 ESG-董事會'}}}] ,
      ['上市功能性委員會','https://openapi.twse.com.tw/v1/opendata/t187ap46_L_9',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上市');s.committees={reportYear:txt(r['報告年度']),compSeats:num(r['薪酬委員會席次']),compIndependentSeats:num(r['薪酬委員會獨立董事席次']),compAttendancePct:num(r['薪酬委員會出席率']),auditSeats:num(r['審計委員會席次']),auditAttendancePct:num(r['審計委員會出席率']),date:rocDate(r['出表日期']),source:'證交所 OpenAPI t187ap46_L_9 ESG-功能性委員會'}}}] ,
      ['上市人力發展','https://openapi.twse.com.tw/v1/opendata/t187ap46_L_5',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上市');s.labor={reportYear:txt(r['報告年度']),benefitAvgK:num(r['員工福利平均數(仟元/人)']),salaryAvgK:num(pickField(r,['員工薪資平均數(仟元/人) ','員工薪資平均數(仟元/人)'])),nonManagerSalaryAvgK:num(pickField(r,['非擔任主管職務之全時員工薪資平均數(仟元/人) ','非擔任主管職務之全時員工薪資平均數(仟元/人)'])),nonManagerSalaryMedianK:num(pickField(r,['非擔任主管之全時員工薪資中位數(仟元/人) ','非擔任主管之全時員工薪資中位數(仟元/人)'])),femaleManagerPct:num(r['管理職女性主管佔比']),date:rocDate(r['出表日期']),source:'證交所 OpenAPI t187ap46_L_5 ESG-人力發展'}}}] ,
      ['上市治理規程','https://openapi.twse.com.tw/v1/opendata/t187ap32_L',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上市');s.govRules=s.govRules||[];const v=txt(r['公司治理之相關規程規則']);if(v&&!s.govRules.includes(v))s.govRules.push(v);s.govRulesDate=rocDate(r['出表日期'])}}],
      ['上櫃基本資料','https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O',rows=>{for(const r of rows){const code=r.SecuritiesCompanyCode;if(!code)continue;const s=get(code,r.CompanyAbbreviation,'上櫃');s.profile={fullName:txt(r.CompanyName),chairman:txt(r.Chairman),generalManager:txt(r.GeneralManager),spokesman:txt(r.Spokesman),spokesmanTitle:txt(r.TitleOfSpokesman),founded:rocDate(r.DateOfIncorporation),listedDate:rocDate(r.DateOfListing),capital:num(r['Paidin.Capital.NTDollars']),accountingFirm:txt(r.AccountingFirm),website:txt(r.WebAddress),profileDate:rocDate(r.Date),source:'櫃買中心 OpenAPI mopsfin_t187ap03_O 上櫃公司基本資料'}}}] ,
      ['上櫃董事長兼任','https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap33_O',rows=>{for(const r of rows){const code=r.SecuritiesCompanyCode;if(!code)continue;const s=get(code,r.CompanyName,'上櫃');s.chairDualRole=txt(r['董事長是否兼任總經理']);s.chairDualDate=rocDate(r.Date)}}],
      ['上櫃治理規程','https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap32_O',rows=>{for(const r of rows){const code=r.SecuritiesCompanyCode;if(!code)continue;const s=get(code,r.CompanyName,'上櫃');s.govRules=s.govRules||[];const v=txt(r['公司治理之相關規程規則']);if(v&&!s.govRules.includes(v))s.govRules.push(v);s.govRulesDate=rocDate(r.Date)}}],
      ['上櫃董事會ESG','https://www.tpex.org.tw/openapi/v1/t187ap46_O_6',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上櫃');s.board={reportYear:txt(r['報告年度']),seats:num(r['董事席次(含獨立董事)(席)']),independentSeats:num(r['獨立董事席次(席)']),femaleSeats:num(r['女性董事席次及比率-席']),femalePct:num(r['女性董事席次及比率-比率']),attendancePct:num(r['董事出席董事會出席率']),trainingPct:num(r['董監事進修時數符合進修要點比率']),date:rocDate(r['出表日期']),source:'櫃買中心 OpenAPI t187ap46_O_6 ESG-董事會'}}}] ,
      ['上櫃功能性委員會','https://www.tpex.org.tw/openapi/v1/t187ap46_O_9',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上櫃');s.committees={reportYear:txt(r['報告年度']),compSeats:num(pickField(r,['薪酬委員會席次(席)','薪酬委員會席次'])),compIndependentSeats:num(pickField(r,['薪酬委員會獨立董事席次(席)','薪酬委員會獨立董事席次'])),compAttendancePct:num(r['薪酬委員會出席率']),auditSeats:num(pickField(r,['審計委員會席次(席)','審計委員會席次'])),auditAttendancePct:num(r['審計委員會出席率']),date:rocDate(r['出表日期']),source:'櫃買中心 OpenAPI t187ap46_O_9 ESG-功能性委員會'}}}] ,
      ['上櫃人力發展','https://www.tpex.org.tw/openapi/v1/t187ap46_O_5',rows=>{for(const r of rows){const s=get(r['公司代號'],r['公司名稱'],'上櫃');s.labor={reportYear:txt(r['報告年度']),benefitAvgK:num(r['員工福利平均數(仟元/人)']),salaryAvgK:num(pickField(r,['員工薪資平均數(仟元/人) ','員工薪資平均數(仟元/人)'])),nonManagerSalaryAvgK:num(pickField(r,['非擔任主管職務之全時員工薪資平均數(仟元/人) ','非擔任主管職務之全時員工薪資平均數(仟元/人)'])),nonManagerSalaryMedianK:num(pickField(r,['非擔任主管之全時員工薪資中位數(仟元/人) ','非擔任主管之全時員工薪資中位數(仟元/人)'])),femaleManagerPct:num(r['管理職女性主管佔比']),date:rocDate(r['出表日期']),source:'櫃買中心 OpenAPI t187ap46_O_5 ESG-人力發展'}}}] ,
    ];
    await Promise.all(jobs.map(async([label,url,apply])=>{
      let lastErr=null;
      for(let attempt=0;attempt<2;attempt++){
        try{const rows=await fetchJSON(url,45000);if(!Array.isArray(rows)||!rows.length)throw new Error('空資料');apply(rows);lastErr=null;break}
        catch(e){lastErr=e;if(attempt===0)await new Promise(r=>setTimeout(r,1500))}
      }
      if(lastErr)warnings.push(label+'抓取失敗（'+lastErr.message+'），該部分標未知、不列入判讀');
    }));
    const list=[...stocks.values()].filter(s=>s.code&&s.name&&s.close!=null);
    for(const s of list)enrich(s);
    const data={stocks:list,byCode:new Map(list.map(s=>[s.code,s])),warnings,fetchedAt:new Date().toISOString(),dataDate:rocDate(list.find(s=>s.date)?.date)||null,dataDates:{'上市':rocDate(list.find(s=>s.market==='上市'&&s.date)?.date)||null,'上櫃':rocDate(list.find(s=>s.market==='上櫃'&&s.date)?.date)||null},universe:{total:list.length,listed:list.filter(s=>s.market==='上市').length,otc:list.filter(s=>s.market==='上櫃').length}};
    if(list.length){cache=data;cacheAt=Date.now()}else if(cache){cache.warnings=warnings.concat('本次更新失敗，顯示上次成功資料');return cache}
    return data;
  })().finally(()=>inflight=null);
  return inflight;
}
function enrich(s){
  s.prevClose=(s.close!=null&&s.change!=null)?round(s.close-s.change):null;
  s.changePct=s.prevClose?round(s.change/s.prevClose*100):null;
  s.rangePct=(s.high!=null&&s.low!=null&&s.prevClose)?round((s.high-s.low)/s.prevClose*100):null;
  s.closePos=(s.high>s.low)?round((s.close-s.low)/(s.high-s.low)*100,0):null;
  s.lotCost=s.close!=null?Math.round(s.close*1000):null;
  s.isETF=/^00/.test(s.code);
  s.anomalies=anomalyReasons(s);s.warnings=dataWarnings(s);s.anomalyTier=anomalyTier(s);s.gov=governanceScore(s);s.quality=dataQuality(s);s.score=score(s).total;s._q=(s.code+' '+s.name+' '+(s.industry||'')+' '+s.market).toLowerCase();
  return s;
}
function score(s){
  let trend=50,valuation=50,growth=50,liquidity=50;
  if(s.changePct!=null)trend+=clamp(s.changePct*6,-30,30);
  if(s.closePos!=null)trend+=(s.closePos-50)*0.3;
  if(s.pe!=null&&s.pe>0)valuation+=clamp((20-s.pe)*1.6,-35,30);else if(s.pe!=null&&s.pe<=0)valuation-=25;
  if(s.pb!=null)valuation+=clamp((1.8-s.pb)*12,-25,20);
  if(s.yield!=null&&s.yield<=20)valuation+=clamp((s.yield-3)*4,-12,22);else if(s.yield!=null)valuation-=20;
  if(s.revYoY!=null&&Math.abs(s.revYoY)<=250)growth+=clamp(s.revYoY*0.55,-35,38);else if(s.revYoY!=null)growth-=25;
  if(s.revCumYoY!=null&&Math.abs(s.revCumYoY)<=250)growth+=clamp(s.revCumYoY*0.45,-25,28);else if(s.revCumYoY!=null)growth-=20;
  if(s.volume!=null)liquidity+=clamp(Math.log10(Math.max(s.volume,1))-5.5,-25,35)*10;
  if(s.rangePct!=null&&s.rangePct>6)liquidity-=12;
  const d={trend:Math.round(clamp(trend,0,100)),valuation:Math.round(clamp(valuation,0,100)),growth:Math.round(clamp(growth,0,100)),liquidity:Math.round(clamp(liquidity,0,100))};
  if(anomalyReasons(s).length){d.trend=Math.max(0,d.trend-20);d.valuation=Math.max(0,d.valuation-20);d.growth=Math.max(0,d.growth-20)}
  d.total=Math.round(d.trend*.25+d.valuation*.3+d.growth*.3+d.liquidity*.15);
  return d;
}
function signals(s){
  const good=[],bad=[];const _an=anomalyReasons(s);if(_an.length)bad.push({w:99,title:'異常值已排除於精選',evidence:_an.join('；'),why:'異常數字常見於基期、特別股利、處置或資料口徑問題，未查清前不當優勢、不進每日3支與精選。'});
  const add=(arr,w,title,evidence,why)=>arr.push({w,title,evidence,why});
  if(s.revYoY!=null){if(Math.abs(s.revYoY)>250)add(bad,95,'營收數字異常，先查基期',`月營收年增 ${round(s.revYoY,1)}%`,'幅度大到不像正常成長，常見原因是去年基期太低、合併或處分；未查清前不能當優勢。');else if(s.revYoY>=15)add(good,90,'月營收成長強',`月營收年增 ${round(s.revYoY,1)}%`,'營收是獲利的源頭，年增雙位數代表訂單或售價真的在擴張，不是只靠題材。');
    else if(s.revYoY<=-10)add(bad,88,'月營收衰退',`月營收年增 ${round(s.revYoY,1)}%`,'營收縮水會直接壓縮獲利空間，股價要漲得靠市場願意給更高本益比，難度較高。');
    else add(s.revYoY>=0?good:bad,45,s.revYoY>=0?'營收溫和成長':'營收小幅衰退',`月營收年增 ${round(s.revYoY,1)}%`,s.revYoY>=0?'成長不爆發但方向正確，適合看累計營收是否跟上。':'衰退幅度不大，但要確認是淡季還是訂單流失。');}
  if(s.revCumYoY!=null){if(s.revCumYoY>=10)add(good,80,'累計營收趨勢向上',`累計營收年增 ${round(s.revCumYoY,1)}%`,'累計數字比單月更能排除一次性因素，代表今年整體動能比去年好。');
    else if(s.revCumYoY<=-10)add(bad,80,'累計營收趨勢向下',`累計營收年增 ${round(s.revCumYoY,1)}%`,'不是單月波動，而是整年動能轉弱，基本面還沒看到拐點。');}
  if(s.pe!=null){if(s.pe>0&&s.pe<=12)add(good,78,'本益比便宜',`本益比 ${round(s.pe,1)} 倍`,'用較低價格買到每一元獲利，容錯空間大；但要確認獲利不是景氣高峰的一次性數字。');
    else if(s.pe>=35)add(bad,82,'本益比偏貴',`本益比 ${round(s.pe,1)} 倍`,'市場已先付了未來成長的錢，財報只要不如預期，修正幅度通常不小。');
    else if(s.pe<=0)add(bad,90,'目前沒有獲利支撐',`本益比 ${round(s.pe,1)}`,'本益比為負或無意義代表近期虧損，股價靠轉機想像，風險明顯較高。');}
  if(s.yield!=null){if(s.yield>20)add(bad,95,'殖利率異常，先查配息來源',`殖利率 ${round(s.yield,2)}%`,'殖利率異常高常是股價大跌、特別股利或資料口徑問題，不能直接當配息優勢。');else if(s.yield>=5)add(good,74,'殖利率大方',`殖利率 ${round(s.yield,2)}%`,'配息能提供下檔緩衝，股價不漲也有現金回報；仍要看配息是否來自穩定獲利。');
    else if(s.yield<1.5)add(bad,48,'配息回報低',`殖利率 ${round(s.yield,2)}%`,'持有回報幾乎全靠股價上漲，等待期間沒有現金流補償。');}
  if(s.pb!=null){if(s.pb<=1)add(good,62,'股價淨值比低',`股價淨值比 ${round(s.pb,2)} 倍`,'股價接近或低於帳面淨值，資產面有支撐；但低 PB 也可能反映市場不看好資產報酬率。');
    else if(s.pb>=4)add(bad,60,'股價淨值比高',`股價淨值比 ${round(s.pb,2)} 倍`,'股價遠高於淨值，買的是未來成長預期，預期落空時評價下修空間大。');}
  if(s.changePct!=null){if(s.changePct>=2)add(good,58,'今日趨勢強',`今日漲 ${round(s.changePct,2)}%，收盤位置 ${s.closePos??'—'}%`,'漲幅與收盤靠近日高，代表買盤願意追價，短線動能站在多方。');
    else if(s.changePct<=-2)add(bad,62,'今日趨勢弱',`今日跌 ${round(Math.abs(s.changePct),2)}%，收盤位置 ${s.closePos??'—'}%`,'跌幅明顯且收盤偏弱，代表賣壓還沒消化完，短線不宜急著接。');}
  if(s.volume!=null){if(s.volume>=5000000)add(good,52,'成交熱絡、流動性好',`成交量 ${Math.round(s.volume/1000).toLocaleString('zh-TW')} 張`,'量大代表進出容易、價差小，也表示市場關注度高。');
    else if(s.volume<200000)add(bad,58,'成交量偏低',`成交量 ${Math.round(s.volume/1000).toLocaleString('zh-TW')} 張`,'量小容易被少量買賣拉動價格，進出成本與滑價風險較高。');}
  if(s.rangePct!=null&&s.rangePct>=6)add(bad,66,'單日波動大',`今日高低震幅 ${round(s.rangePct,2)}%`,'震幅大代表多空分歧與停損容易被觸發，部位要比平常更保守。');
  if(s.close>=10&&s.close<=300)add(good,40,'一張買得起',`股價 ${s.close} 元，一張約 ${(s.lotCost/10000).toFixed(1)} 萬元`,'不用天價股的資金壓力就能建立部位，分批進場與控管風險都比較容易。');
  if(s.close>300)add(bad,55,'股價偏高、資金門檻高',`股價 ${s.close} 元，一張約 ${(s.lotCost/10000).toFixed(1)} 萬元`,'一張金額大，部位調整不靈活，漲跌一跳的金額感受也更強。');
  if(s.isETF)add(good,46,'ETF 分散持股',`${s.code} 為 ETF`,'一檔分散多家公司，單一公司出事的衝擊被攤薄；但仍會跟著整體市場漲跌。');
  const fill=(arr,kind)=>{const pool=kind==='good'?[
    ['優勢證據不足（不亂湊）','公開欄位未達優勢門檻','這不是優勢，只是誠實標示：目前證據不夠，不能硬湊第三個優勢。'],
    ['優勢證據不足（不亂湊）','價格本身不是優勢證據','股價高低不等於便宜或會漲，需估值與營收證據配合。'],
    ['優勢證據不足（不亂湊）','量能未達優勢門檻','成交量只能說明進出容易程度，不能證明公司體質好。']]:[
    ['仍需財報驗證','目前以公開行情與月營收為主','毛利率、負債與現金流未納入，結論不能只看這頁就下單。'],
    ['大盤風險無法消除','台股整體波動會連動個股','再好的公司遇到系統性下跌也會跌，部位控管比選股更重要。'],
    ['單日訊號會翻轉','今日漲跌 '+ (s.changePct??'—') +'%','短線動能一天就能反轉，要看連續幾天量價是否一致。']];
    for(const p of pool){if(arr.length>=3)break;if(!arr.some(x=>x.title===p[0]))add(arr,10,p[0],p[1],p[2])}};
  good.sort((a,b)=>b.w-a.w);bad.sort((a,b)=>b.w-a.w);fill(good,'good');fill(bad,'bad');
  return{strengths:good.slice(0,3).map(({w,...x})=>x),weaknesses:bad.slice(0,3).map(({w,...x})=>x)};
}

// 制度證據分：只依公開證據計分，查不到=0分並降低完整度，不推測、不代表制度一定好
function governanceScore(s){
  if(s.isETF)return{score:null,completeness:0,label:'ETF 不適用',breakdown:[],note:'ETF 不是單一公司，公司制度分不適用，標未知。'};
  const items=[];
  const add=(label,points,max,evidence)=>items.push({label,points,max,evidence:evidence||'未知（公開欄位未抓到）'});
  add('公司基本資料',s.profile?10:0,10,s.profile?((s.profile.fullName||s.name)+'｜董事長 '+(s.profile.chairman||'未知')):null);
  add('簽證會計師事務所',s.profile&&s.profile.accountingFirm?10:0,10,s.profile&&s.profile.accountingFirm);
  add('董事長未兼任總經理',s.chairDualRole?(s.chairDualRole.includes('未')?15:0):0,15,s.chairDualRole?(s.chairDualRole+(s.chairDualRole.includes('未')?'，監督與執行分工較清楚':'，決策集中、制衡較弱')):null);
  const b=s.board,indPct=(b&&b.seats&&b.independentSeats!=null)?b.independentSeats/b.seats*100:null;
  add('獨立董事比例',indPct==null?0:indPct>=50?20:indPct>=33.3?14:indPct>0?8:0,20,indPct==null?null:('獨立董事 '+b.independentSeats+'/'+b.seats+' 席（'+round(indPct,1)+'%）'));
  add('董事會出席率',b&&b.attendancePct!=null?(b.attendancePct>=90?10:b.attendancePct>=80?7:b.attendancePct>=70?4:0):0,10,b&&b.attendancePct!=null?('出席率 '+b.attendancePct+'%'):null);
  const c=s.committees;
  add('審計委員會',c&&c.auditSeats>0?(c.auditAttendancePct!=null&&c.auditAttendancePct>=90?15:11):0,15,c&&c.auditSeats>0?('審計委員會 '+c.auditSeats+' 席、出席率 '+(c.auditAttendancePct??'未知')+'%'):null);
  add('薪酬委員會',c&&c.compSeats>0?(c.compIndependentSeats>=c.compSeats?10:7):0,10,c&&c.compSeats>0?('薪酬委員會 '+c.compSeats+' 席（獨立董事 '+(c.compIndependentSeats??'未知')+' 席）'):null);
  add('已揭露治理規程',s.govRules&&s.govRules.length?10:0,10,s.govRules&&s.govRules.length?(s.govRules.length+' 項規程'):null);
  const score=items.reduce((n,x)=>n+x.points,0);
  const known=items.filter(x=>!x.evidence.startsWith('未知')).length;
  const completeness=Math.round(known/items.length*100);
  const label=completeness<50?'證據不足，不能判定':score>=80?'證據較完整、形式監督較強':score>=60?'證據中等，仍有未知':score>=40?'證據偏弱，先查未知項目':'證據很少，不能判定制度好壞';
  return{score,completeness,label,breakdown:items,note:'制度證據分只看公開欄位有沒有證據（基本資料、會計師、未兼任、獨董、出席率、委員會、規程），查不到給0分並標未知；這是「證據完整度/形式監督」分數，不是上漲機率、不是報酬率、不是買進訊號，分數高不保證制度真的好、更不保證股價會漲，治理評鑑/裁罰/責任制仍未知。',notProbability:'制度證據分 ≠ 上漲機率：90分不代表90%會漲，低分也不代表一定跌；它只回答公開治理證據齊不齊、形式監督強不強。'};
}
function dataWarnings(s){
  const r=[];
  if(s.yield!=null&&s.yield>12&&s.yield<=20)r.push('殖利率偏高 '+round(s.yield,2)+'%（12–20%，先查配息來源，不當穩定配息）');
  if(s.pe!=null&&s.pe>60&&s.pe<=200)r.push('本益比極高 '+round(s.pe,1)+' 倍');
  if(s.pb!=null&&s.pb>10&&s.pb<=30)r.push('股價淨值比極高 '+round(s.pb,2)+' 倍');
  if(s.revYoY!=null&&Math.abs(s.revYoY)>100&&Math.abs(s.revYoY)<=250)r.push('月營收年增幅度很大 '+round(s.revYoY,1)+'%（先查基期）');
  if(s.volume!=null&&s.volume>0&&s.volume<200000)r.push('成交量偏低（流動性風險）');
  if(s.rangePct!=null&&s.rangePct>=6)r.push('單日震幅大 '+round(s.rangePct,2)+'%');
  if(!s.isETF&&!s.industry)r.push('產業別未知');
  if(s.pe==null&&!s.isETF)r.push('本益比未知（可能虧損或未揭露）');
  return r;
}
function dataQuality(s){
  const fields=[s.date,s.close,s.volume,s.value,s.pe,s.pb,s.yield,s.revYoY,s.revCumYoY,s.industry,s.profile,s.board,s.committees,s.labor];
  const have=fields.filter(v=>v!=null&&v!=='').length;
  const completeness=Math.round(have/fields.length*100);
  const anomalies=anomalyReasons(s);const tier=anomalyTier(s);
  return{completeness,anomalies,warnings:dataWarnings(s),anomalyTier:tier,
    level:tier.level===1?'一級異常攔截':tier.level===2?'二級警戒':tier.level===3?'三級提醒':completeness>=80?'資料較完整':completeness>=55?'資料中等':'資料不足',
    note:tier.action+' 完整度只代表公開欄位齊不齊，不代表股票好壞；缺資料不給中性分冒充。'};
}

function buildDetail(s,realtime){
  const isETF=!!s.isETF;
  const quote={date:rocDate(s.date),dateRaw:s.date||null,open:s.open??null,high:s.high??null,low:s.low??null,close:s.close??null,prevClose:s.prevClose??null,change:s.change??null,changePct:s.changePct??null,volumeShares:s.volume??null,volumeLots:s.volume!=null?Math.round(s.volume/1000):null,value:s.value??null,transactions:s.transactions??null,rangePct:s.rangePct??null,closePos:s.closePos??null,lotCost:s.lotCost??null,
    realtime:realtime||null,source:(s.market==='上櫃'?'櫃買中心 OpenAPI 上櫃日行情':'證交所 OpenAPI STOCK_DAY_ALL 上市日行情')+'；盤中另顯示 MIS 行情（若有）',
    note:'行情日期是資料日期，不是今天就不要當今天；收盤統計與盤中即時價分開看。'};
  const p=s.profile||null;
  const govEvidence=[],govUnknown=[];
  if(isETF){govUnknown.push('ETF 不是單一公司，公司制度/董事會欄位不適用；應看基金經理公司、追蹤指數與費用率，本頁公開欄位未納入，標未知。')}
  if(p){
    govEvidence.push({label:'公司基本資料',value:`${p.fullName||s.name}｜董事長 ${p.chairman||'未知'}｜總經理 ${p.generalManager||'未知'}｜成立 ${p.founded||'未知'}｜${s.market==='上櫃'?'上櫃':'上市'} ${p.listedDate||'未知'}`,source:p.source,date:p.profileDate,interpretation:'這是身分與負責人資料，只能確認誰負責，不能直接證明制度好不好。'});
    if(p.accountingFirm)govEvidence.push({label:'簽證會計師事務所',value:p.accountingFirm,source:p.source,date:p.profileDate,interpretation:'財報由外部會計師簽證是基本把關，但不保證財報沒有風險。'});
  }else govUnknown.push('公司基本資料（董事長/總經理/成立上市日期）公開欄位未抓到，標未知。');
  if(s.chairDualRole)govEvidence.push({label:'董事長是否兼任總經理',value:s.chairDualRole,source:(s.market==='上櫃'?'櫃買中心 OpenAPI mopsfin_t187ap33_O':'證交所 OpenAPI t187ap33_L'),date:s.chairDualDate||null,interpretation:s.chairDualRole.includes('未')?'依公開欄位為未兼任，監督與執行分工較清楚（仍要看實際權力結構）。':'董事長兼任總經理，決策集中、監督制衡較弱，是治理扣分訊號。'});
  else if(!isETF)govUnknown.push('董事長是否兼任總經理公開欄位未抓到，標未知。');
  if(s.board){
    const b=s.board,indPct=(b.seats&&b.independentSeats!=null)?round(b.independentSeats/b.seats*100,1):null;
    govEvidence.push({label:'董事會組成',value:`董事 ${b.seats??'未知'} 席、獨立董事 ${b.independentSeats??'未知'} 席${indPct!=null?'（'+indPct+'%）':''}、女性董事 ${b.femaleSeats??'未知'} 席（${b.femalePct??'未知'}%）、出席率 ${b.attendancePct??'未知'}%、進修符合比率 ${b.trainingPct??'未知'}%`,source:b.source+'，報告年度 '+((b.reportYear&&/^\d{3}$/.test(b.reportYear))?(Number(b.reportYear)+1911):(b.reportYear||'未知')),date:b.date,interpretation:indPct!=null&&indPct>=50?'獨立董事過半，形式上監督力量較強；仍不能保證實際獨立性。':indPct!=null?'獨立董事未過半，監督力量要再看審計委員會與大股東結構。':'席次資料不完整，不能判定。'});
  }else if(!isETF)govUnknown.push('董事會席次/獨立董事/出席率公開欄位未抓到，標未知，不推測。');
  if(s.committees){
    const c=s.committees;
    govEvidence.push({label:'功能性委員會',value:`審計委員會 ${c.auditSeats??'未知'} 席、出席率 ${c.auditAttendancePct??'未知'}%；薪酬委員會 ${c.compSeats??'未知'} 席（獨立董事 ${c.compIndependentSeats??'未知'} 席）、出席率 ${c.compAttendancePct??'未知'}%`,source:c.source,date:c.date,interpretation:(c.auditSeats>0&&c.compSeats>0)?'有審計與薪酬委員會，財報與高階薪酬有專責監督機制。':'委員會資料不完整，不能判定監督是否足夠。'});
  }else if(!isETF)govUnknown.push('審計/薪酬委員會席次與出席率公開欄位未納入或未抓到，標未知。');
  if(s.govRules&&s.govRules.length)govEvidence.push({label:'已揭露治理規程',value:s.govRules.join('、'),source:(s.market==='上櫃'?'櫃買中心 OpenAPI mopsfin_t187ap32_O':'證交所 OpenAPI t187ap32_L'),date:s.govRulesDate||null,interpretation:'有規程代表制度文件存在；有沒有真的落實，公開欄位看不出來，不能只因有規程就說制度好。'});
  else if(!isETF)govUnknown.push('治理規程清單公開欄位未抓到，標未知。');
  govUnknown.push('公司治理評鑑名次/分數、內部控制缺失、裁罰紀錄本頁未納入，不能宣稱制度排名好或壞。');
  const govScore=(s.board&&s.committees&&s.chairDualRole)?'證據較完整':(govEvidence.length>=2?'部分證據':'資料不足');
  const govS=governanceScore(s);const governance={verdict:govScore+'：只能依下列公開證據判讀，不能一句話斷定制度好不好',score:govS.score,completeness:govS.completeness,label:govS.label,breakdown:govS.breakdown,scoreNote:govS.note,notProbability:govS.notProbability||'制度證據分 ≠ 上漲機率：90分不代表90%會漲，低分也不代表一定跌；它只回答公開治理證據齊不齊、形式監督強不強。',evidence:govEvidence,unknowns:govUnknown};
  const laborEvidence=[];
  if(s.labor){
    const l=s.labor;
    laborEvidence.push({label:'員工薪資/福利（公開揭露）',value:`員工福利平均 ${l.benefitAvgK??'未知'} 仟元/人、員工薪資平均 ${l.salaryAvgK??'未知'} 仟元/人、非主管全時員工薪資平均 ${l.nonManagerSalaryAvgK??'未知'} 仟元/人、中位數 ${l.nonManagerSalaryMedianK??'未知'} 仟元/人、管理職女性主管佔比 ${l.femaleManagerPct??'未知'}%`,source:l.source+'，報告年度 '+((l.reportYear&&/^\d{3}$/.test(l.reportYear))?(Number(l.reportYear)+1911):(l.reportYear||'未知')),date:l.date,interpretation:'薪資水準可看公司分潤程度，但薪資高不等於沒有責任制，薪資低也不等於有責任制。'});
  }
  const ruleClues=(s.govRules||[]).filter(v=>/工作規則|勞動|人事|員工|薪酬|職業安全|人權|道德/.test(v));
  const workSystem={clues:[...ruleClues.map(v=>({label:'公開治理規程線索（非責任制證據）',value:v,source:(s.market==='上櫃'?'櫃買中心 OpenAPI mopsfin_t187ap32_O':'證交所 OpenAPI t187ap32_L'),date:s.govRulesDate||null,interpretation:'這只能證明公司有相關規程文件，不能證明有無責任制；責任制仍標未知。'})),...(p&&p.website?[{label:'查年報/工作規則入口',value:p.website,source:p.source,date:p.profileDate,interpretation:'到公司官網投資人專區查年報、永續報告書人力章節與工作規則；查不到責任制核備就維持未知。'}]:[])],
    responsibilitySystem:{status:'unknown',label:'責任制：未知（公開資料查不到）',evidence:'證交所/櫃買公開欄位（基本資料、董事會、委員會、人力發展薪資）沒有「責任制/勞基法第84條之1核備」欄位。',why:'責任制要看公司工作規則、勞動契約、職務是否經勞動部核定公告類別與地方主管機關核備；不能用產業、薪資、公司大小或印象推測。查證方式：公司年報/永續報告書人力章節、徵才頁工時說明、直接問公司人資。'},
    laborEvidence,
    unknowns:[...(s.labor?[]:['員工薪資/福利公開欄位未納入或未抓到，標未知。']),'加班費、工時、輪班、特休、離職率本頁公開欄位未納入，標未知。']};
  const risks=[];
  if(s.pe!=null&&s.pe>=35)risks.push({title:'估值過熱風險',evidence:`本益比 ${round(s.pe,1)} 倍`,why:'財報不如預期時修正幅度大。'});
  if(s.pe!=null&&s.pe<=0)risks.push({title:'虧損風險',evidence:`本益比 ${round(s.pe,1)}`,why:'近期獲利為負，股價靠轉機想像。'});
  if(s.revYoY!=null&&s.revYoY<=-10)risks.push({title:'營收衰退風險',evidence:`月營收年增 ${round(s.revYoY,1)}%`,why:'獲利空間被壓縮。'});
  if(s.rangePct!=null&&s.rangePct>=6)risks.push({title:'波動風險',evidence:`單日震幅 ${round(s.rangePct,2)}%`,why:'停損易被觸發，部位要保守。'});
  if(s.volume!=null&&s.volume<200000)risks.push({title:'流動性風險',evidence:`成交量 ${Math.round(s.volume/1000).toLocaleString('zh-TW')} 張`,why:'進出滑價與被少量買賣拉動價格的風險高。'});
  if(s.chairDualRole&&!s.chairDualRole.includes('未'))risks.push({title:'治理集中風險',evidence:'董事長兼任總經理（公開欄位）',why:'監督制衡較弱。'});
  risks.push({title:'資料完整度風險',evidence:'毛利率、負債、現金流、治理評鑑、責任制未納入或未知',why:'只看這頁不能下單；未知就是未知，不要當沒問題。'});
  risks.push({title:'大盤與產業風險',evidence:'台股整體與產業景氣會連動個股',why:'好公司遇到系統性下跌也會跌。'});
  return{quote,company:p,governance,workSystem,risks,
    dataCompleteness:{quote:!!s.date,valuation:s.pe!=null||s.pb!=null||s.yield!=null,revenue:s.revYoY!=null,profile:!!p,board:!!s.board,committees:!!s.committees,labor:!!s.labor,responsibilitySystem:false}};
}

function analyze(s,realtime=null){
  const d=score(s),sig=signals(s);
  const verdict=d.total>=70?'體質偏強，值得深入研究':d.total>=55?'中性偏好，等更好價格或更多證據':d.total>=40?'中性偏弱，先觀察不急':'風險偏高，先避開或只小部位研究';
  return{...publicStock(s),realtime,scores:d,verdict,...sig,detail:buildDetail(s,realtime),
    keyLevels:{support:s.low,resistance:s.high,prevClose:s.prevClose,limitUp:s.prevClose?tickRound(s.prevClose*1.1):null,limitDown:s.prevClose?tickRound(s.prevClose*0.9):null,
      note:'支撐看今日低點、壓力看今日高點；跌破低點且量放大代表短線轉弱，突破高點且量跟上才算有效轉強。'},
    valuationNote:s.pe==null?'估值資料不足，不能只用價格高低判斷便宜。':s.pe<=12?'估值在便宜區，重點是確認獲利能否維持。':s.pe>=35?'估值已反映高度成長預期，重點是財報能否超越預期。':'估值在中間區，股價方向主要由營收與獲利變化決定。',
    watch:['下個月營收年增是否延續','成交量是否連續放大或萎縮','股價是否站穩今日高低點區間','法說會與財報毛利率變化'],
    scenarios:{bull:'營收延續成長且量能放大，評價有上修空間。',base:'營收持平、估值不變，股價以區間震盪為主。',bear:'營收轉弱或大盤修正，高估值與弱趨勢會先被賣。'},
    disclaimer:'公開資料整理，不是買賣建議、不保證獲利。'};
}
function publicStock(s){const{profile,board,committees,labor,govRules,_q,...x}=s;return x}
function slimStock(s){return{code:s.code,name:s.name,market:s.market,industry:s.industry||null,close:s.close??null,changePct:s.changePct??null,score:s.score??null,isETF:!!s.isETF,lotCost:s.lotCost??null,anomalies:s.anomalies||[],anomalyTier:s.anomalyTier||null,qualityLevel:s.quality?s.quality.level:null,gov:s.gov?{score:s.gov.score,completeness:s.gov.completeness,label:s.gov.label}:null,quality:s.quality?{completeness:s.quality.completeness,level:s.quality.level}:null}}
function tickSize(price){return price<10?0.01:price<50?0.05:price<100?0.1:price<500?0.5:price<1000?1:5}
function tickRound(price){if(price==null||!Number.isFinite(price))return null;const t=tickSize(price);return round(Math.round(price/t)*t,2)}
function anomalyReasons(s){const r=[];
  if(s.close!=null&&s.close<=0)r.push('股價異常');
  if(s.open!=null&&s.open<=0)r.push('開盤價異常');
  if(s.high!=null&&s.low!=null&&s.high<s.low)r.push('高低價異常');
  if(s.close!=null&&s.high!=null&&s.close>s.high*1.001)r.push('收盤高於最高價（資料口徑異常）');
  if(s.close!=null&&s.low!=null&&s.low>0&&s.close<s.low*0.999)r.push('收盤低於最低價（資料口徑異常）');
  if(s.yield!=null&&(s.yield<0||s.yield>20))r.push('殖利率異常 '+round(s.yield,2)+'%');
  if(s.revYoY!=null&&Math.abs(s.revYoY)>250)r.push('月營收年增異常 '+round(s.revYoY,1)+'%');
  if(s.revCumYoY!=null&&Math.abs(s.revCumYoY)>250)r.push('累計營收年增異常 '+round(s.revCumYoY,1)+'%');
  if(s.pb!=null&&(s.pb<=0||s.pb>30))r.push('股價淨值比異常 '+round(s.pb,2));
  if(s.pe!=null&&s.pe>200)r.push('本益比異常 '+round(s.pe,1));
  if(s.changePct!=null&&Math.abs(s.changePct)>10.5)r.push('漲跌幅異常 '+round(s.changePct,2)+'%（可能新上市/處置/資料口徑）');
  if(s.volume!=null&&s.volume<=0)r.push('成交量為0');
  if(s.volume>0&&s.value!=null&&s.value<=0)r.push('有成交量但成交金額為0（資料異常）');
  if(s.volume>0&&s.value>0&&s.close>0){const avg=s.value/s.volume;if(Math.abs(avg-s.close)/s.close>0.25)r.push('成交均價與收盤價差距過大（均價約 '+round(avg,2)+' 元，先查資料口徑）')}
  return r}
function isAnomalous(s){return anomalyReasons(s).length>0}
// 異常三級攔截：一級=數字本身不可信/口徑錯誤，全部名單排除；
// 二級=數字可信但風險/誤導性高，每日3支與新聞統整排除，精選/搜尋保留但明標警戒；
// 三級=輕微提醒，可入選但卡片與詳細頁要標示，不能假裝沒事。
function anomalyTier(s){
  const items=[];
  for(const r of anomalyReasons(s))items.push({level:1,reason:r,action:'一級攔截：排除於每日3支、新聞統整與精選，未查清前不當優勢。'});
  for(const r of dataWarnings(s))items.push({level:2,reason:r,action:'二級警戒：排除於每日3支與新聞統整；搜尋/精選可看，但要先查清再研究。'});
  const minor=[];
  if(s.pe!=null&&s.pe>=35&&s.pe<=60)minor.push('本益比偏高 '+round(s.pe,1)+' 倍');
  if(s.pb!=null&&s.pb>=4&&s.pb<=10)minor.push('股價淨值比偏高 '+round(s.pb,2)+' 倍');
  if(s.changePct!=null&&Math.abs(s.changePct)>=5&&Math.abs(s.changePct)<=10.5)minor.push('單日漲跌較大 '+round(s.changePct,2)+'%');
  if(s.volume!=null&&s.volume>=200000&&s.volume<500000)minor.push('成交量中等偏低（流動性留意）');
  if(s.revYoY!=null&&Math.abs(s.revYoY)>60&&Math.abs(s.revYoY)<=100)minor.push('月營收年增幅度較大 '+round(s.revYoY,1)+'%（留意基期）');
  for(const r of minor)items.push({level:3,reason:r,action:'三級提醒：可入選，但卡片與詳細頁明標，部位要更保守。'});
  const level=items.length?Math.min(...items.map(x=>x.level)):0;
  const label=level===1?'一級異常攔截':level===2?'二級警戒':level===3?'三級提醒':'無異常提醒';
  const action=level===1?'一級攔截：已排除於每日3支、新聞統整與精選。'
    :level===2?'二級警戒：已排除於每日3支與新聞統整，搜尋/精選保留但明標警戒。'
    :level===3?'三級提醒：可入選，但已明標提醒，不要假裝沒事。'
    :'目前公開欄位未觸發異常攔截；不代表沒風險，財報與未知項目仍要查。';
  return{level,label,action,items};
}
function blockedForTopPicks(s){const t=s.anomalyTier||anomalyTier(s);return t.level===1||t.level===2}
function evidenceComplete(s){const sig=signals(s);const real=sig.strengths.filter(x=>!x.title.includes('證據不足'));return{ok:real.length>=2&&s.revYoY!=null&&s.revCumYoY!=null&&s.pe!=null&&s.pb!=null&&s.yield!=null&&s.volume!=null&&s.value!=null&&!!s.industry&&!!s.date,realStrengths:real.length}}
function dailyPicks(pool){
  const cand=pool.filter(s=>s.close>=10&&s.close<=300&&s.lotCost<=300000&&(s.volume||0)>=500000&&(s.value||0)>=10000000&&s.pe>0&&s.pe<=30&&(s.yield==null||s.yield<=12)&&s.revYoY!=null&&s.revYoY>-5&&s.revCumYoY!=null&&s.revCumYoY>-5&&!blockedForTopPicks(s)&&evidenceComplete(s).ok&&(s.changePct==null||s.changePct<8)&&(s.rangePct==null||s.rangePct<9));
  const ranked=cand.map(s=>{const d=score(s);const composite=Math.round(d.growth*.35+d.valuation*.3+d.trend*.2+d.liquidity*.15);
    const reasons=[];
    if(s.revYoY>=10)reasons.push(`月營收年增 ${round(s.revYoY,1)}%`);
    if(s.revCumYoY>=10)reasons.push(`累計營收年增 ${round(s.revCumYoY,1)}%`);
    if(s.yield>=3.5)reasons.push(`殖利率 ${round(s.yield,2)}%`);
    if(s.pe<=15)reasons.push(`本益比 ${round(s.pe,1)} 倍不貴`);
    if(s.changePct>0&&s.closePos>=60)reasons.push(`趨勢向上、收盤位置 ${s.closePos}%`);
    if(!reasons.length)reasons.push(`綜合分數 ${composite}，成長、估值與量能相對均衡`);
    const watchPrice=tickRound(Math.min(s.close*0.98,(s.low||s.close)*1.01));
    const stopLoss=tickRound(Math.max(s.close*0.92,(s.low||s.close)*0.97));
    return{...publicStock(s),composite,whyProfit:`為什麼相對有利（研究清單，不是保證賺）：${reasons.join('、')}。營收或配息提供基本面支撐，估值未過熱時，市場比較有機會給評價上修；這是潛力，不是保證賺。`,
      watchPrice,stopLoss,risk:`風險參考價（已依升降單位取整）跌破 ${stopLoss} 元或放量跌破今日低點 ${s.low??'—'} 元，代表短線轉弱，先停損或減碼，不要攤平硬凹。`,
      noBuy:`不研究／不買情況：開盤直接跳漲超過 5%、月營收轉衰退、本益比衝上 30 倍以上，或大盤重挫時，先等回檔到觀察價附近再研究。`}});
  // 每日最多3支、允許0支：綜合分未達60不入選，門檻不因湊滿3支而降低。
  const qualified=ranked.filter(s=>s.composite>=60);
  qualified.sort((a,b)=>b.composite-a.composite);
  const out=[],industries=new Set();
  for(const s of qualified){if(out.length>=3)break;if(s.industry&&industries.has(s.industry)&&qualified.length>10)continue;out.push(s);if(s.industry)industries.add(s.industry)}
  for(const s of qualified){if(out.length>=3)break;if(!out.some(x=>x.code===s.code))out.push(s)}
  out.candidateCount=cand.length;out.qualifiedCount=qualified.length;
  return out;
}
function poolFor(data){return data.stocks.filter(s=>!s.isETF&&/^\d{4}$/.test(s.code)&&s.close>=10&&s.close<=300&&(s.volume||0)>=300000)}
function newsImpactForStock(code){
  const fresh=newsCache&&Date.now()-newsCacheAt<15*60*1000;
  if(!fresh){loadNews().catch(()=>{});return{status:'loading',label:'新聞影響載入中',counts:{偏利多:0,偏利空:0,中性:0},items:[],note:'新聞還在抓，稍後自動補上；查不到不亂猜。'}}
  const all=[...(newsCache.domestic||[]),...(newsCache.foreign||[])];
  const hits=all.filter(n=>(n.affectedStocks||[]).some(x=>x.code===code));
  const counts={偏利多:hits.filter(x=>x.impact==='偏利多').length,偏利空:hits.filter(x=>x.impact==='偏利空').length,中性:hits.filter(x=>x.impact==='中性').length};
  if(!hits.length)return{status:'none',label:'今日新聞未直接提到',counts,items:[],note:'今日台灣/外國新聞清單沒有直接提到這支或其產業代表，不代表沒影響，標未知。'};
  const label=counts['偏利多']>counts['偏利空']?'新聞偏利多':counts['偏利空']>counts['偏利多']?'新聞偏利空':'新聞中性/方向未明';
  return{status:'hit',label,counts,items:hits.slice(0,3).map(n=>({title:n.title,source:n.source,impact:n.impact,publishedTaipei:n.publishedTaipei,link:n.link})),note:'依今日新聞影響股票比對，只是可能受影響，不保證漲跌。'};
}

async function board(data,unlocked=false,owner=false){
  const pool=poolFor(data);
  const used=new Set();
  const pick=(fn,reason)=>pool.filter(s=>!used.has(s.code)).map(s=>[fn(s),s]).filter(([v])=>v!=null&&Number.isFinite(v)).sort((a,b)=>b[0]-a[0]).slice(0,3).map(([,s])=>{used.add(s.code);return{...publicStock(s),reason:reason(s)}});
  const cats=[
    {key:'growth',title:'成長最強',desc:'月營收與累計營收一起看，不挑一次性暴衝',items:pick(s=>(s.revYoY!=null&&Math.abs(s.revYoY)<=250&&s.revCumYoY>0&&Math.abs(s.revCumYoY)<=250&&!isAnomalous(s)&&(s.pe==null||s.pe<45))?s.revYoY+s.revCumYoY:null,s=>`月營收年增 ${round(s.revYoY,1)}%、累計 ${round(s.revCumYoY,1)}%，股價 ${s.close} 元一張約 ${(s.lotCost/10000).toFixed(1)} 萬，成長有數字支撐。`)},
    {key:'dividend',title:'配息大方',desc:'殖利率高，同時本益比不能太誇張',items:pick(s=>(s.yield>=3.5&&s.yield<=20&&s.pe>0&&s.pe<28&&!isAnomalous(s))?s.yield*3-s.pe*0.2:null,s=>`殖利率 ${round(s.yield,2)}%、本益比 ${round(s.pe,1)} 倍，配息與估值相對平衡。`)},
    {key:'cheap',title:'價格便宜',desc:'本益比與股價淨值比低，先看容錯空間',items:pick(s=>(s.pe>0&&s.pe<18&&s.pb!=null&&!isAnomalous(s))?(18-s.pe)*2+(2-s.pb)*8+(s.yield||0):null,s=>`本益比 ${round(s.pe,1)} 倍、股價淨值比 ${round(s.pb,2)} 倍，評價不高，錯了也比較有緩衝。`)},
    {key:'trend',title:'今日強勢（小心追高）',desc:'今日漲幅、收盤位置與成交量一起看',items:pick(s=>(s.changePct!=null&&s.changePct>0&&s.changePct<8&&!isAnomalous(s))?s.changePct*10+(s.closePos||0)*0.3+Math.log10(s.volume||1)*5:null,s=>`今日漲 ${round(s.changePct,2)}%、收盤位置 ${s.closePos??'—'}%，買盤態度積極；追高前先看壓力位。`)},
  ];
  const daily=dailyPicks(pool);
  const shownDaily=daily.map(s=>({...s,locked:false,free:true,newsImpact:newsImpactForStock(s.code)}));
  const dailyMeta={count:shownDaily.length,max:3,allowZero:true,thresholdLowered:false,
    candidateCount:daily.candidateCount??null,qualifiedCount:daily.qualifiedCount??null,
    rule:'每日最多3支、允許0支：平民價/量能/估值/營收/證據完整/異常一二級攔截/綜合分60門檻全過才入選；符合條件不足3支就少列、0支就顯示0支，絕不降門檻硬湊。',
    note:shownDaily.length===0?'今天0支符合嚴格門檻，寧缺勿濫，不降門檻硬湊；先看新聞重大風險與精選研究，不要為了買而買。'
      :shownDaily.length<3?('今天只有 '+shownDaily.length+' 支符合嚴格門檻，不硬湊滿3支、不降門檻。'):null};
  recordHistory('daily3','每日研究清單（最多3支）',data.dataDate,shownDaily,{note:dailyMeta.note});
  const shownCats=cats;
  await misBatch([...shownDaily,...cats.flatMap(c=>c.items)]);const ms=marketStatus();return{unlocked:true,free:true,owner:!!owner,marketStatus:ms,dataDateLabel:'收盤資料日期 上市 '+(data.dataDates?.['上市']||'未知')+'／上櫃 '+(data.dataDates?.['上櫃']||'未知')+(ms.isOpen?'；盤中另顯示MIS約5秒延遲行情':'；目前'+ms.label+'，顯示最近交易日收盤')+'；抓取時間 '+taipeiDateStr(new Date(data.fetchedAt))+' '+taipeiTimeStr(new Date(data.fetchedAt))+'（台北）',paywall:null,daily3:shownDaily,daily3Meta:dailyMeta,categories:shownCats,total:cats.reduce((n,c)=>n+c.items.length,0),screened:pool.length,dataDate:data.dataDate,dataDates:data.dataDates,universe:data.universe,fetchedAt:data.fetchedAt,warnings:data.warnings,
    rule:'完全免費使用：註冊後每日最多3支（允許0支、不降門檻）、精選12與搜尋分析全部開放。只挑股價 10–300 元、一張 30 萬元內、成交量達門檻的股票，避開天價股與水餃股。精選是值得研究，不是叫你買；非投資建議、不保證獲利。'};
}
// MIS 盤中行情：官方公開介面偶爾回 502/HTML 或逾時，必須重試＋分批；
// 且盤中 z（最近成交價）常為「-」，實際成交價在 trade.z，兩者都要看，
// 否則會把昨收誤顯示為盤中價。查不到就誠實標失敗/未知，不拿昨收冒充。
async function fetchMIS(exList){
  const ex=exList.join('|');
  const url='https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch='+encodeURIComponent(ex)+'&json=1&delay=0&_='+Date.now();
  let lastErr=null;
  for(let attempt=0;attempt<3;attempt++){
    const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
    try{
      const r=await fetch(url,{signal:c.signal,headers:{
        'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        'Accept':'application/json, text/javascript, */*; q=0.01',
        'Accept-Language':'zh-TW,zh;q=0.9',
        'Referer':'https://mis.twse.com.tw/stock/index.jsp',
        'X-Requested-With':'XMLHttpRequest'}});
      const text=await r.text();
      if(!r.ok)throw new Error('HTTP '+r.status);
      let j;try{j=JSON.parse(text.trim())}catch(e){throw new Error('MIS回傳非JSON')}
      if(!j||!Array.isArray(j.msgArray))throw new Error('MIS回傳無msgArray');
      return j.msgArray;
    }catch(e){lastErr=e;if(attempt<2)await new Promise(r=>setTimeout(r,800*(attempt+1)))}
    finally{clearTimeout(t)}
  }
  throw lastErr||new Error('MIS抓取失敗');
}
const misEx=s=>(s.market==='上櫃'?'otc_':'tse_')+s.code+'.tw';
// 盤中成交價：z 優先，z 為「-」時用 trade.z；都沒有回 null（尚未成交/未知）
const misPrice=r=>num(r&&r.z)??num(r&&r.trade&&r.trade.z);
function misQuote(r){
  const price=misPrice(r),prev=num(r.y),today=taipeiDateStr().replace(/-/g,''),isToday=r.d===today;
  return{price,lastPrice:price,open:num(r.o),high:num(r.h),low:num(r.l),prevClose:prev,
    volumeLots:num(r.v),time:(r.trade&&r.trade.t)||r.t||null,quoteTime:r.t||null,
    date:rocDate(r.d),dateRaw:r.d||null,isToday,
    change:(price!=null&&prev!=null)?round(price-prev):null,
    changePct:(price!=null&&prev)?round((price-prev)/prev*100):null};
}
async function misStock(code){
  for(const [pre,market] of [['tse_','上市'],['otc_','上櫃']]){
    try{const rows=await fetchMIS([pre+code+'.tw']);const r=rows[0];
      if(r&&r.n&&r.c===code){const q=misQuote(r);
        const s={code,name:r.n,market,date:r.d,open:q.open,high:q.high,low:q.low,
          close:q.price??q.prevClose,change:q.change,volume:q.volumeLots?q.volumeLots*1000:null};
        return enrich(s)}}catch(e){}
  }return null}
const rtCache=new Map();
async function realtime(s){
  const hit=rtCache.get(s.code);if(hit&&Date.now()-hit.at<15000)return hit.v;
  try{
    const rows=await fetchMIS([misEx(s)]);
    const r=rows.find(x=>x.c===s.code)||rows[0];if(!r)throw new Error('MIS無此股資料');
    const q=misQuote(r);
    const v={...q,price:q.price??(q.isToday?null:q.prevClose),
      fetchedAtTaipei:taipeiDateStr()+' '+taipeiTimeStr(),delaySecondsApprox:5,
      isRealtime:q.price!=null&&q.isToday,marketStatus:marketStatus(),
      note:(q.price!=null&&q.isToday)?'盤中MIS公開行情（約5秒延遲，成交時間 '+(q.time||'未知')+'，抓取 '+taipeiTimeStr()+'；不是即時下單行情）'
        :q.isToday?'今日尚無成交價（MIS未回成交價），不拿昨收冒充盤中價；昨收 '+(q.prevClose??'未知')+' 元（不是即時下單行情）'
        :'非今日盤中價，顯示最近交易日收盤參考（資料日期 '+(q.date||'未知')+'；不是即時下單行情）'};
    rtCache.set(s.code,{at:Date.now(),v});return v;
  }catch(e){
    if(hit)return{...hit.v,stale:true,note:'MIS本次抓取失敗（'+e.message+'），顯示上次成功行情（抓取 '+(hit.v.fetchedAtTaipei||'未知')+'），不是即時下單行情'};
    return{error:'MIS行情抓取失敗：'+e.message,note:'MIS抓取失敗，顯示證交所／櫃買收盤統計（資料日期 '+(rocDate(s.date)||'未知')+'），不是即時下單行情',fetchedAtTaipei:taipeiDateStr()+' '+taipeiTimeStr(),marketStatus:marketStatus()}}
}
async function misBatch(items){
  const list=items.filter(Boolean);if(!list.length)return items;
  // 同代號可能同時出現在每日3支與精選，全部都要補上盤中價
  const byCode=new Map();for(const s of list){if(!byCode.has(s.code))byCode.set(s.code,[]);byCode.get(s.code).push(s)}
  const uniq=[...byCode.values()].map(g=>g[0]);
  const chunks=[];for(let i=0;i<uniq.length;i+=5)chunks.push(uniq.slice(i,i+5));
  await Promise.all(chunks.map(async chunk=>{
    try{
      const rows=await fetchMIS(chunk.map(misEx));
      const seen=new Set();
      for(const r of rows){const group=byCode.get(r.c);if(!group)continue;seen.add(r.c);
        const q=misQuote(r);
        const intraday={price:q.price,lastPrice:q.price,changePct:q.changePct,change:q.change,
          open:q.open,high:q.high,low:q.low,prevClose:q.prevClose,
          time:q.time,quoteTime:q.quoteTime,date:q.date,isToday:q.isToday,volumeLots:q.volumeLots,
          note:(q.price!=null&&q.isToday)?'盤中MIS約5秒延遲':q.isToday?'今日尚無成交價（未知）':'最近交易日收盤參考'};
        for(const s of group)s.intraday=intraday;}
      for(const s of chunk)if(!seen.has(s.code))for(const x of byCode.get(s.code))x.intraday={error:'MIS無此股資料',note:'顯示收盤統計'};
    }catch(e){for(const s of chunk)for(const x of byCode.get(s.code))x.intraday={error:'MIS抓取失敗：'+e.message,note:'顯示收盤統計'}}
  }));
  return items;
}

// ---- 每日新聞 / 每日外國新聞（免費公開 RSS，只抓標題摘要連結，不編造）----
const NEWS_SOURCES=[
 {group:'domestic',source:'中央社財經',url:'https://feeds.feedburner.com/rsscna/finance'},
 {group:'domestic',source:'自由時報財經',url:'https://news.ltn.com.tw/rss/business.xml'},
 {group:'foreign',source:'BBC Business',url:'https://feeds.bbci.co.uk/news/business/rss.xml'},
 {group:'foreign',source:'CNBC',url:'https://www.cnbc.com/id/100003114/device/rss/rss.html'},
 {group:'foreign',source:'美國聯準會',url:'https://www.federalreserve.gov/feeds/press_all.xml'},
];
async function fetchText(url,ms=12000){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{const r=await fetch(url,{signal:c.signal,headers:{'User-Agent':'Mozilla/5.0 TaiwanStockAnalyzer/1.0','Accept':'*/*','Accept-Language':'zh-TW,zh;q=0.9,en;q=0.8'}});
    if(!r.ok)throw new Error('HTTP '+r.status);return await r.text();}
  finally{clearTimeout(t)}}
function xmlText(v){return String(v||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]+>/g,' ')
  .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ')
  .replace(/&#(\d+);/g,(m,n)=>String.fromCodePoint(Number(n))).replace(/\s+/g,' ').trim()}
function rssField(block,tag){const m=block.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>','i'));return m?xmlText(m[1]):''}
function parseRSS(xml,meta){const items=[];const blocks=String(xml).match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi)||[];
  for(const b of blocks){const title=rssField(b,'title'),link=rssField(b,'link');
    if(!title||!/^https?:\/\//.test(link))continue;
    const rawDate=rssField(b,'pubDate')||rssField(b,'dc:date')||rssField(b,'date');
    const d=rawDate?new Date(rawDate):null;const valid=d&&!isNaN(d);
    let summary=rssField(b,'description');if(summary.length>200)summary=summary.slice(0,200)+'…';
    items.push({group:meta.group,source:meta.source,title,link,summary:summary||null,
      publishedAt:valid?d.toISOString():null,
      publishedTaipei:valid?taipeiDateStr(d)+' '+taipeiTimeStr(d):'未知（來源未提供日期）'});}
  return items}
const NEWS_POS=['上漲','大漲','創新高','成長','獲利','營收增','訂單','擴產','降息','寬鬆','反彈','突破','看好','利多','回升','復甦','強勁','優於預期','surge','rally','gain','growth','profit','record high','beat','upgrade','rate cut','recovery','strong','rise','jump','soar'];
const NEWS_NEG=['下跌','大跌','衰退','虧損','裁員','升息','緊縮','通膨','戰爭','衝突','關稅','制裁','風險','警告','下修','疲弱','不如預期','崩','危機','違約','疑慮','收黑','收低','走低','承壓','憂慮','concern','fears','fall','drop','decline','loss','layoff','rate hike','inflation','war','tariff','sanction','risk','warn','downgrade','weak','recession','crisis','plunge','slump'];
const NEWS_INDUSTRIES=[
 ['半導體/AI',['台積電','半導體','晶片','AI','人工智慧','輝達','nvidia','chip','semiconductor','tsmc']],
 ['電子/手機供應鏈',['蘋果','iphone','手機','電子','面板','記憶體','apple','smartphone']],
 ['金融/銀行',['銀行','金融','保險','金控','bank','financial','insurance']],
 ['利率/債券/匯率',['聯準會','央行','利率','降息','升息','美元','匯率','債券','federal reserve','interest rate','dollar','bond','fed ']],
 ['能源/油價',['油價','原油','能源','天然氣','oil','energy','opec']],
 ['航運/運輸',['航運','貨櫃','航空','運價','shipping','airline']],
 ['電動車/汽車',['電動車','汽車','特斯拉','tesla','electric vehicle','auto']],
 ['房地產/營建',['房市','房地產','營建','房價','housing','real estate']],
 ['生技/醫療',['生技','醫療','藥','疫苗','biotech','pharma','health']],
 ['原物料/鋼鐵',['鋼鐵','銅價','原物料','金價','steel','copper','gold','commodity']],
 ['觀光/消費',['觀光','旅遊','零售','消費','tourism','retail','consumer']],
 ['地緣政治/貿易',['關稅','制裁','戰爭','衝突','貿易','tariff','sanction','war','trade']],
];
// 新聞主題 -> 台股產業別（證交所/櫃買「產業別」欄位子字串）。只列明確對應的產業，
// 泛稱（如只寫「電子」「原物料」「地緣政治」）不硬對應，避免亂列股票。
const NEWS_STOCK_CATEGORIES=[
 ['半導體',/台積電|tsmc|半導體|晶片|記憶體|semiconductor|\bchip\b|\bdram\b|\bnand\b/,['半導體業']],
 ['AI/伺服器供應鏈',/人工智慧|輝達|nvidia|\bai\b/,['半導體業','電腦及週邊設備業']],
 ['光電/面板',/面板|光電|\bdisplay\b/,['光電業']],
 ['手機供應鏈',/蘋果|iphone|手機|smartphone/,['電子零組件業','光電業','電腦及週邊設備業']],
 ['金融',/銀行|金控|保險|金融|\bbank\b|financial|insurance/,[['金融保險業','金融業']]],
 ['利率敏感（金融）',/聯準會|央行|利率|降息|升息|federal reserve|interest rate|rate cut|rate hike/,['金融保險業']],
 ['能源/油電燃氣',/油價|原油|天然氣|\boil\b|\bopec\b/,['油電燃氣業']],
 ['航運/航空',/航運|貨櫃|航空|運價|shipping|airline/,['航運業']],
 ['汽車/電動車',/電動車|汽車|特斯拉|tesla|electric vehicle/,['汽車工業']],
 ['營建/房地產',/房市|房地產|營建|房價|housing|real estate/,['建材營造']],
 ['生技醫療',/生技|醫療|疫苗|新藥|藥廠|製藥|biotech|pharma/,['生技醫療業']],
 ['鋼鐵',/鋼鐵|\bsteel\b/,['鋼鐵工業']],
 ['水泥',/水泥|\bcement\b/,['水泥工業']],
 ['塑膠',/塑膠|\bplastic\b/,['塑膠工業']],
 ['觀光餐旅',/觀光|旅遊|餐旅|tourism|\btravel\b/,['觀光餐旅']],
 ['貿易百貨/零售消費',/零售|百貨|消費|retail|consumer/,['貿易百貨']],
 ['食品',/食品|\bfood\b/,['食品工業']],
 ['紡織',/紡織|textile/,['紡織纖維']],
 ['造紙',/造紙|\bpaper\b/,['造紙工業']],
 ['橡膠/輪胎',/橡膠|輪胎|\brubber\b/,['橡膠工業']],
 ['電器電纜',/電纜|電線/,['電器電纜']],
 ['化學',/化工|化學|chemical/,['化學工業']],
 ['通信網路/電信',/通信|電信|\b5g\b|telecom/,['通信網路業']],
 ['資訊服務/軟體雲端',/軟體|資訊服務|雲端|software|\bcloud\b/,['資訊服務業','數位雲端']],
 ['綠能環保',/綠能|太陽能|風電|再生能源|renewable|solar/,['綠能環保']],
 ['電機機械',/電機|馬達|機械設備/,['電機機械']],
];
// 外國新聞常用英文名 -> 台股代號（只列確定對應者，代號不在股票池就不列）
const NEWS_COMPANY_ALIASES={'2330':['tsmc'],'2317':['foxconn'],'2454':['mediatek'],'2382':['quanta computer'],'3231':['wistron'],'2357':['asustek'],'2303':['united microelectronics'],'3711':['ase technology'],'2412':['chunghwa telecom'],'2603':['evergreen marine'],'2615':['wan hai'],'2618':['eva air'],'2610':['china airlines'],'2002':['china steel'],'1301':['formosa plastics'],'2881':['fubon'],'2882':['cathay financial'],'2891':['ctbc'],'2376':['gigabyte'],'3034':['novatek'],'2356':['inventec'],'2301':['lite-on']};
// 公司名本身是常見詞彙，單獨出現不能確定指該公司，不用公司名比對（仍可用產業代表）
const NEWS_GENERIC_NAMES=new Set(['幸福','新興','東方','全國','國際','開發','建設','其他','綜合','第一','三商','宏遠','長榮航','華航']);
function cleanCompanyName(name){return String(name||'').replace(/[\s*＊]/g,'').replace(/-KY$/i,'').replace(/-創$/,'')}
function affectedStocksForNews(it,stocks){
  if(!stocks||!stocks.length)return{affectedStocks:[],affectedNote:'影響股票：未知（全台股票池資料未載入，無法比對，不亂列）'};
  const raw=it.title+' '+(it.summary||'');const text=raw.toLowerCase();
  const direct=[];
  for(const s of stocks){
    const name=cleanCompanyName(s.name);
    let reason=null;
    const nameHit=name.length>=2&&!NEWS_GENERIC_NAMES.has(name)&&(/^[A-Za-z0-9]+$/.test(name)?new RegExp('\\b'+name.toLowerCase()+'\\b').test(text):text.includes(name.toLowerCase()));
    if(nameHit)reason='新聞直接提到「'+s.name+'」';
    else{const alias=(NEWS_COMPANY_ALIASES[s.code]||[]).find(a=>new RegExp('\\b'+a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(text));if(alias)reason='新聞提到英文名「'+alias+'」，對應這間公司'}
    if(reason)direct.push({s,reason,matchType:'direct',specificity:name.length});
  }
  direct.sort((a,b)=>b.specificity-a.specificity||(b.s.value||0)-(a.s.value||0));
  const chosen=new Map();
  for(const d of direct.slice(0,8))chosen.set(d.s.code,d);
  // 產業代表股：相關產業別中規模較大（實收資本額）、成交量達門檻、非異常值者，輪流取各產業避免只列同一類
  const categories=NEWS_STOCK_CATEGORIES.filter(([,re])=>re.test(text));
  const perCategory=categories.flatMap(([label,,industryKeys])=>industryKeys.map(entry=>{
    const keys=Array.isArray(entry)?entry:[entry];
    return{label,
    items:stocks.filter(s=>!chosen.has(s.code)&&!s.isETF&&/^\d{4}$/.test(s.code)&&s.industry&&keys.some(k=>s.industry.includes(k))
      &&(s.volume||0)>=300000&&(s.value||0)>0&&!isAnomalous(s))
      .sort((a,b)=>((b.profile&&b.profile.capital)||0)-((a.profile&&a.profile.capital)||0)||(b.value||0)-(a.value||0))};
  })).filter(c=>c.items.length);
  let round=0;
  while(chosen.size<6&&perCategory.some(c=>round<c.items.length)){
    for(const c of perCategory){
      if(chosen.size>=6)break;
      const s=c.items[round];if(!s||chosen.has(s.code))continue;
      chosen.set(s.code,{s,matchType:'industry',reason:'產業別「'+s.industry+'」與新聞主題「'+c.label+'」相關（該產業規模較大、成交量達門檻的代表股）'});
    }
    round++;
  }
  const affectedStocks=[...chosen.values()].map(({s,reason,matchType})=>({code:s.code,name:s.name,market:s.market,industry:s.industry||null,close:s.close??null,changePct:s.changePct??null,matchType,reason}));
  if(!affectedStocks.length)return{affectedStocks,affectedNote:'影響股票：未知（新聞未提到明確公司，產業對應也不明確，不亂列）'};
  return{affectedStocks,affectedNote:'影響股票依「新聞直接提到公司」優先，其餘為相關產業代表股（規模較大、成交量達門檻者）；只是可能受影響，不代表一定漲跌。點股票看詳細（制度／責任制／行情／優勢劣勢）。'};
}
function newsKeywordHit(text,k){const key=k.trim().toLowerCase();if(/^[a-z0-9 ]+$/.test(key))return new RegExp('\\b'+key.replace(/ /g,'\\s+')+'\\b').test(text);return text.includes(key)}
function analyzeNewsItem(it,stocks){
  const text=(it.title+' '+(it.summary||'')).toLowerCase();
  const pos=NEWS_POS.filter(k=>newsKeywordHit(text,k));
  const neg=NEWS_NEG.filter(k=>newsKeywordHit(text,k));
  const industries=NEWS_INDUSTRIES.filter(([,ks])=>ks.some(k=>newsKeywordHit(text,k))).map(([n])=>n);
  let impact='中性',why='標題與摘要沒有明顯利多或利空關鍵字，先當中性觀察，不要自己猜方向。';
  if(pos.length>neg.length){impact='偏利多';why='出現偏正面關鍵字（'+pos.slice(0,4).join('、')+'），可能支撐相關產業情緒；仍要看台股開盤與成交量確認。'}
  else if(neg.length>pos.length){impact='偏利空';why='出現偏負面關鍵字（'+neg.slice(0,4).join('、')+'），相關產業短線可能承壓；仍要看台股開盤與成交量確認。'}
  else if(pos.length&&neg.length){impact='中性';why='正負關鍵字都有（正：'+pos.slice(0,3).join('、')+'；負：'+neg.slice(0,3).join('、')+'），方向未明，先中性觀察。'}
  const affected=affectedStocksForNews(it,stocks);
  return{...it,impact,industries:industries.length?industries:['影響產業未知'],why,...affected,
    note:'關鍵字判讀，只供研究參考，不是投資建議、不保證漲跌；點標題看原文，點影響股票看該股詳細。'}}
// 新聞統整最有優勢3張：從今日新聞直接點名＋新聞相關產業的平民股候選統整，綜合新聞利多影響、
// 優勢證據（體質分＋真優勢數）、制度證據分與平民價計分；異常/天價/證據不足排除，寧缺勿濫。
// 產業候選不只每則新聞列出的代表股，而是該產業符合平民價/量能門檻者全體，權重低於直接點名。
function newsTopPicks(domestic,foreign,stocks){
  const byCode=new Map((stocks||[]).map(s=>[s.code,s]));
  const basic=s=>!s.isETF&&/^\d{4}$/.test(s.code)&&s.close>=10&&s.close<=300&&s.lotCost<=300000&&(s.volume||0)>=300000&&s.value>0&&!blockedForTopPicks(s);
  const catStocks=NEWS_STOCK_CATEGORIES.map(([label,re,industryKeys])=>{
    const keys=industryKeys.flatMap(e=>Array.isArray(e)?e:[e]);
    return{label,re,items:(stocks||[]).filter(s=>basic(s)&&s.industry&&keys.some(k=>s.industry.includes(k)))};
  });
  const agg=new Map();
  for(const n of [...(domestic||[]),...(foreign||[])]){
    const text=(n.title+' '+(n.summary||'')).toLowerCase();
    const perNews=new Map(); // code -> {s,direct,reason}，同一則新聞每支只計一次
    for(const c of catStocks){
      if(!c.re.test(text))continue;
      for(const s of c.items){
        if(!perNews.has(s.code))perNews.set(s.code,{s,direct:false,reason:'產業別「'+s.industry+'」與新聞主題「'+c.label+'」相關（統整候選，非新聞直接點名）'});
      }
    }
    for(const a of (n.affectedStocks||[])){
      const s=byCode.get(a.code);if(!s||!basic(s))continue;
      const prev=perNews.get(a.code);
      perNews.set(a.code,{s,direct:a.matchType==='direct'||!!(prev&&prev.direct),representative:true,reason:a.reason});
    }
    for(const {s,direct,representative,reason} of perNews.values()){
      let x=agg.get(s.code);
      if(!x){x={s,pos:0,neg:0,neu:0,posDirect:0,posIndustry:0,negDirect:0,repPos:0,repNeg:0,items:[]};agg.set(s.code,x)}
      if(n.impact==='偏利多'){x.pos++;if(direct)x.posDirect++;else{x.posIndustry++;if(representative)x.repPos++}}
      else if(n.impact==='偏利空'){x.neg++;if(direct)x.negDirect++;else if(representative)x.repNeg++}
      else x.neu++;
      x.items.push({title:n.title,source:n.source,group:n.group,impact:n.impact,matchType:direct?'direct':'industry',reason,publishedTaipei:n.publishedTaipei,link:n.link});
    }
  }
  const scored=[];
  for(const x of agg.values()){
    const s=x.s;
    if(s.isETF||!/^\d{4}$/.test(s.code))continue;
    if(!(s.close>=10&&s.close<=300&&s.lotCost<=300000))continue; // 平民價：一張30萬內
    if((s.volume||0)<300000||!(s.value>0))continue;
    if(blockedForTopPicks(s))continue;
    if(x.pos<1)continue; // 完全沒有利多影響不入選；利空不少於利多者扣分並明標「相對優勢、不是絕對利多」
    const sig=signals(s);
    const realStrengths=sig.strengths.filter(v=>!v.title.includes('證據不足'));
    if(realStrengths.length<2)continue; // 優勢證據不足不入選
    const govKnown=s.gov&&s.gov.score!=null&&s.gov.completeness>=50;
    // 計分（滿分100，明細公開）：新聞利多影響40＋優勢證據25＋制度證據20＋平民價15
    const rawNews=x.posDirect*2+x.posIndustry+x.repPos*0.5-(x.negDirect*2+(x.neg-x.negDirect)+x.repNeg*0.5); // 直接點名>產業代表股>產業候選；中性不加分
    const newsPts=round(40*clamp(rawNews/4,0,1),1);
    const evidencePts=round((s.score||0)*0.25,1);
    const govPts=govKnown?round(s.gov.score*0.20,1):0;
    const pricePts=round(15*(1-((s.close-10)/290)*0.6),1);
    const total=round(newsPts+evidencePts+govPts+pricePts,1);
    if(total<50)continue; // 統整分未達50不入選：最多3支、允許0支，不降門檻硬湊
    const why=[
      x.neg>=x.pos
        ?`新聞利多 ${x.pos} 則${x.posDirect?'（直接提到公司 '+x.posDirect+' 則）':''}、利空 ${x.neg} 則，利空不少於利多——這是今日新聞統整後的「相對」優勢，不是絕對利多，利空已在分數扣分。`
        :`新聞利多影響 ${x.pos} 則${x.posDirect?'（其中直接提到公司 '+x.posDirect+' 則）':''}${x.neg?'、利空 '+x.neg+' 則已扣分':''}，是今日新聞統整後相對占優勢的一張。`,
      ...realStrengths.slice(0,2).map(v=>`優勢證據：${v.title}——${v.evidence}。${v.why}`),
      govKnown?`制度證據分 ${s.gov.score}（完整度 ${s.gov.completeness}%）：${s.gov.label}，只看公開證據，不保證制度真的好。`:'制度證據不足（完整度未達50%），制度分以0計、標未知，不亂給分。',
      `平民價：股價 ${s.close} 元、一張約 ${(s.lotCost/10000).toFixed(1)} 萬元，10–300 元範圍內買得起。`,
    ];
    const risks=[];
    if(x.neg)risks.push(`今日新聞也有 ${x.neg} 則偏利空提到它，方向不是一面倒，開盤量價沒確認前不要追。`);
    for(const w of sig.weaknesses.slice(0,2))risks.push(`${w.title}——${w.evidence}。${w.why}`);
    for(const w of (s.warnings||[]).slice(0,2))risks.push(w);
    if(s.changePct!=null&&s.changePct>=5)risks.push(`今日已漲 ${round(s.changePct,2)}%，新聞利多可能已反映在價格，追高風險大。`);
    risks.push('新聞關鍵字判讀可能誤判，候選含新聞相關產業股（不是每支都被新聞直接點名）；只是可能受影響，不保證漲、不保證賺。');
    scored.push({...publicStock(s),rank:null,totalScore:total,
      scoreBreakdown:{news:newsPts,evidence:evidencePts,governance:govPts,affordable:pricePts,
        rule:'滿分100＝新聞利多影響40（直接提到公司權重最高、產業代表股次之、產業候選最低，利空扣分）＋優勢證據25（體質分換算）＋制度證據20＋平民價15'},
      newsCounts:{pos:x.pos,neg:x.neg,neu:x.neu,posDirect:x.posDirect,posIndustry:x.posIndustry,repPos:x.repPos,repNeg:x.repNeg},
      newsDirection:x.pos>x.neg?'利多占優':x.neg>x.pos?'利空較多（相對優勢）':'利多利空相當（相對優勢）',
      newsItems:x.items.sort((a,b)=>(a.impact==='偏利多'?0:1)-(b.impact==='偏利多'?0:1)).slice(0,3),
      strengths:realStrengths.slice(0,3),why,risk:risks.join(' '),risks,
      watchPrice:tickRound(Math.min(s.close*0.98,(s.low||s.close)*1.01)),
      stopLoss:tickRound(Math.max(s.close*0.92,(s.low||s.close)*0.97)),
      noBuy:'不研究／不買情況：開盤跳漲超過5%、利空新聞增加、月營收轉衰退或大盤重挫時，先等回檔再研究。'});
  }
  scored.sort((a,b)=>b.totalScore-a.totalScore||b.newsCounts.pos-a.newsCounts.pos||b.newsCounts.posDirect-a.newsCounts.posDirect||(b.score||0)-(a.score||0));
  const items=scored.slice(0,3).map((s,i)=>({...s,rank:i+1}));
  return{items,count:items.length,max:3,allowZero:true,thresholdLowered:false,minScore:50,candidateCount:agg.size,eligibleCount:scored.length,
    rule:'新聞統整最有優勢3張：從今日台灣＋外國新聞直接點名與新聞相關產業的平民股候選統整（產業候選權重低於直接點名），依新聞利多影響次數（利空扣分、中性不加分）、優勢證據、制度證據分、平民價（10–300元、一張30萬內）綜合挑3支；異常值、天價股、優勢證據不足、完全沒有利多影響者排除；利空不少於利多者扣分並明標相對優勢、不是絕對利多，符合條件不足3支就少列、寧缺勿濫。只是研究清單，不是叫你買；非投資建議、不保證獲利。',
    note:items.length===0?('今日新聞統整0支符合門檻（候選 '+agg.size+' 支、通過門檻 '+scored.length+' 支），允許0支、不降門檻硬湊；先看重大風險提示。'):items.length<3?('今日符合條件的只有 '+items.length+' 支（新聞影響候選 '+agg.size+' 支、通過門檻 '+scored.length+' 支），不硬湊滿3支、不降門檻。'):null};
}
// 新聞去重：同一事件不同來源常只差標點/贅詞/數字寫法，用正規化標題＋字元bigram相似度合併，
// 合併後保留所有來源（sources/duplicateCount），不重複計入利多/利空則數與統整。
function normalizeNewsTitle(t){
  return String(t||'').toLowerCase()
    .replace(/【[^】]*】|\[[^\]]*\]|\([^)]*\)/g,'')
    .replace(/快訊|即時|更新|獨家|分析|專家|外媒|報導|指出|表示|認為/g,'')
    .replace(/[^a-z0-9\u4e00-\u9fff]/g,'');
}
function titleSimilarity(a,b){
  const x=normalizeNewsTitle(a),y=normalizeNewsTitle(b);
  if(!x||!y)return 0;if(x===y)return 1;
  if(x.length>=8&&y.includes(x))return 0.92;
  if(y.length>=8&&x.includes(y))return 0.92;
  const grams=t=>{const set=new Set();for(let i=0;i<t.length-1;i++)set.add(t.slice(i,i+2));return set};
  const gx=grams(x),gy=grams(y);if(!gx.size||!gy.size)return 0;
  let hit=0;for(const g of gx)if(gy.has(g))hit++;
  return hit/Math.min(gx.size,gy.size);
}
function dedupeNews(items){
  const out=[];
  for(const it of items){
    const dup=out.find(o=>o.link===it.link||titleSimilarity(o.title,it.title)>=0.72);
    if(dup){
      dup.duplicateCount=(dup.duplicateCount||1)+1;
      dup.sources=dup.sources||[dup.source];
      if(!dup.sources.includes(it.source))dup.sources.push(it.source);
      dup.mergedTitles=dup.mergedTitles||[dup.title];
      if(!dup.mergedTitles.includes(it.title))dup.mergedTitles.push(it.title);
      // 保留較早發布時間與較完整摘要
      if(it.publishedAt&&(!dup.publishedAt||it.publishedAt<dup.publishedAt)){dup.publishedAt=it.publishedAt;dup.publishedTaipei=it.publishedTaipei}
      if((it.summary||'').length>(dup.summary||'').length)dup.summary=it.summary;
      continue;
    }
    out.push({...it,duplicateCount:1,sources:[it.source],mergedTitles:[it.title]});
  }
  return out;
}
// 重大風險獨立提示：戰爭/崩盤/違約/詐欺/下市/制裁/關稅衝擊/天災等不埋在一般新聞裡，
// 單獨拉出紅色區塊；只依標題摘要關鍵字，查不到不編造，仍要點原文確認。
const MAJOR_RISK_RULES=[
 ['戰爭/軍事衝突',/戰爭|開戰|空襲|飛彈|導彈|入侵|軍事衝突|\bwar\b|airstrike|missile|invasion/],
 ['市場崩跌/金融危機',/崩盤|股災|金融危機|系統性風險|熔斷|暴跌.*(千點|%)|market crash|financial crisis|circuit breaker/],
 ['違約/倒閉/下市',/違約|倒閉|破產|下市|停牌|跳票|default|bankrupt|delist/],
 ['詐欺/財報造假/調查',/詐欺|造假|掏空|內線交易|檢調搜索|fraud|accounting scandal|investigation/],
 ['制裁/關稅衝擊',/制裁|加徵關稅|關稅.*(提高|上調|衝擊)|出口管制|sanction|tariff.*(hike|increase)/],
 ['天災/重大事故',/地震|颱風.*(重創|停工)|爆炸|火災.*(停工|產線)|earthquake|explosion/],
 ['央行/利率意外',/意外升息|緊急升息|緊急降息|央行.*(干預|阻貶)|surprise rate hike/],
 ['地緣/供應鏈中斷',/封鎖|禁運|供應鏈中斷|斷鏈|embargo|blockade|supply chain disruption/],
];
function majorRisksFromNews(items){
  const out=[];
  for(const n of items){
    const text=(n.title+' '+(n.summary||'')).toLowerCase();
    const hits=MAJOR_RISK_RULES.filter(([,re])=>re.test(text)).map(([label])=>label);
    if(!hits.length)continue;
    out.push({title:n.title,link:n.link,source:n.source,sources:n.sources||[n.source],duplicateCount:n.duplicateCount||1,
      group:n.group,publishedTaipei:n.publishedTaipei,riskTypes:hits,impact:n.impact,industries:n.industries,
      affectedStocks:(n.affectedStocks||[]).slice(0,6),
      why:'觸發重大風險關鍵字（'+hits.join('、')+'），獨立提示、不埋在一般新聞裡；這類事件可能讓大盤與相關產業跳空，先點原文確認、等開盤量價，不要只看統整3張就追。關鍵字判讀可能誤判，不是投資建議。'});
  }
  return out.slice(0,8);
}
let newsCache=null,newsCacheAt=0,newsInflight=null;
async function loadNews(force=false){
  if(!force&&newsCache&&Date.now()-newsCacheAt<15*60*1000)return newsCache;
  if(newsInflight)return newsInflight;
  newsInflight=(async()=>{
    const warnings=[],all=[];
    let stocks=[],stockDataDate=null;
    try{const data=await loadData();stocks=data.stocks||[];stockDataDate=data.dataDate||null;
      if(!stocks.length)warnings.push('全台股票池未載入，每則新聞影響股票標未知，不亂列')}
    catch(e){warnings.push('全台股票池載入失敗（'+e.message+'），每則新聞影響股票標未知，不亂列')}
    await Promise.all(NEWS_SOURCES.map(async meta=>{
      try{const xml=await fetchText(meta.url);const items=parseRSS(xml,meta);
        if(!items.length)warnings.push(meta.source+'：抓到內容但沒有可解析新聞，標未知');
        all.push(...items.slice(0,15));}
      catch(e){warnings.push(meta.source+'：抓取失敗（'+e.message+'），該來源標未知，不編造新聞')}}));
    const rawCount=all.length;
    const dedup=dedupeNews(all.sort((a,b)=>(b.publishedAt||'').localeCompare(a.publishedAt||'')))
      .map(it=>analyzeNewsItem(it,stocks));
    const dedupedCount=rawCount-dedup.length;
    const balanced=g=>{const per={},out=[];for(const x of dedup.filter(y=>y.group===g)){per[x.source]=(per[x.source]||0)+1;if(per[x.source]<=4)out.push(x);if(out.length>=8)break}return out};
    const domestic=balanced('domestic'),foreign=balanced('foreign');
    const count=arr=>({偏利多:arr.filter(x=>x.impact==='偏利多').length,偏利空:arr.filter(x=>x.impact==='偏利空').length,中性:arr.filter(x=>x.impact==='中性').length});
    const top3=newsTopPicks(domestic,foreign,stocks);
    recordHistory('newsTop3','新聞統整最有優勢（最多3張）',stockDataDate,top3.items,{note:top3.note});
    const result={ok:domestic.length+foreign.length>0,domestic,foreign,newsTop3:top3,
      majorRisks:majorRisksFromNews([...domestic,...foreign]),
      dedupe:{rawCount,dedupedCount,keptCount:dedup.length,note:'同一事件不同來源以正規化標題相似度合併，保留所有來源、不重複計入利多/利空與統整分。'},
      summary:{domestic:count(domestic),foreign:count(foreign)},
      fetchedAtTaipei:taipeiDateStr()+' '+taipeiTimeStr(),warnings,
      sources:NEWS_SOURCES.map(x=>x.source),
      stockPool:{total:stocks.length,dataDate:stockDataDate},
      note:'新聞來自免費公開 RSS，只顯示標題、摘要、來源與日期；每則列影響股票（新聞直接提到公司優先，其餘為相關產業代表股，點股票看詳細），查不到明確對應標未知、不亂列。影響判讀是關鍵字分析對台股的可能影響，不是投資建議、不保證漲跌。查不到就標未知，不編造新聞。'};
    if(result.ok&&stocks.length){newsCache=result;newsCacheAt=Date.now()}
    return result;
  })().finally(()=>{newsInflight=null});
  return newsInflight;
}

function sendJSON(res,obj,status=200){const b=JSON.stringify(obj);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(b)}
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://x');
    if(u.pathname==='/api/health'){return sendJSON(res,{ok:true,service:'taiwan-stock-analyzer',time:new Date().toISOString(),cached:!!cache,stocks:cache?cache.stocks.length:0})}
    if(u.pathname==='/api/config'){return sendJSON(res,{free:true,adminReady:!!ADMIN_CODE,owner:isOwner(req,u),unlocked:true})}
    if(u.pathname==='/api/unlock'){
      if(req.method!=='POST')return sendJSON(res,{error:'method not allowed'},405);
      const body=await readJSONBody(req);
      const code=String(body.code||'').trim();
      if(code&&UNLOCK_CODE&&safeEq(code,UNLOCK_CODE))return sendJSON(res,{ok:true,unlocked:true,token:code,message:'解鎖成功'});
      const rec=code?findCodeRecord(code):null;
      if(rec){
        if(!rec.active)return sendJSON(res,{ok:false,error:'這組開通碼已被站長停用'},403);
        if(!rec.reusable&&rec.used)return sendJSON(res,{ok:false,error:'這組一次性開通碼已使用過'},403);
        rec.used=true;rec.usedCount=(rec.usedCount||0)+1;rec.lastUsedAt=new Date().toISOString();
        const token=crypto.randomBytes(24).toString('hex');
        rec.tokens=rec.tokens||[];rec.tokens.push(token);saveAdminData();
        return sendJSON(res,{ok:true,unlocked:true,token,email:rec.email,reusable:!!rec.reusable,message:'會員開通成功'});
      }
      if(!UNLOCK_CODE&&!adminData.codes.length)return sendJSON(res,{ok:false,error:'解鎖碼尚未設定，請聯絡站主'},503);
      return sendJSON(res,{ok:false,error:'開通碼不正確'},401);
    }
    if(u.pathname.startsWith('/api/admin/')){
      if(!ADMIN_CODE)return sendJSON(res,{ok:false,error:'站長碼尚未設定（請設定 ADMIN_CODE 或 UNLOCK_CODE）'},503);
      if(u.pathname==='/api/admin/login'){
        if(req.method!=='POST')return sendJSON(res,{error:'method not allowed'},405);
        const body=await readJSONBody(req);
        if(safeEq(String(body.code||'').trim(),ADMIN_CODE))return sendJSON(res,{ok:true,message:'站長登入成功'});
        return sendJSON(res,{ok:false,error:'站長碼不正確'},401);
      }
      if(!isAdmin(req))return sendJSON(res,{ok:false,error:'請先輸入站長碼'},401);
      if(u.pathname==='/api/admin/codes'&&req.method==='GET'){
        return sendJSON(res,{ok:true,codes:adminData.codes.map(publicCodeRecord),
          note:'開通碼保存在伺服器記憶體與 data.json；Render 免費版重啟或重新部署可能遺失，正式版需接資料庫。'});
      }
      if(u.pathname==='/api/admin/codes'&&req.method==='POST'){
        const body=await readJSONBody(req);
        const email=String(body.email||'').trim().toLowerCase();
        if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return sendJSON(res,{ok:false,error:'Email 格式不對'},400);
        const rec={id:crypto.randomUUID(),email,code:genMemberCode(),reusable:!!body.reusable,active:true,used:false,usedCount:0,tokens:[],createdAt:new Date().toISOString(),lastUsedAt:null};
        adminData.codes.unshift(rec);saveAdminData();
        return sendJSON(res,{ok:true,record:publicCodeRecord(rec),message:'已產生專屬會員開通碼（網站完全免費，開通碼僅供站長管理紀錄）'});
      }
      const m=u.pathname.match(/^\/api\/admin\/codes\/([^/]+)\/(disable|enable)$/);
      if(m&&req.method==='POST'){
        const rec=adminData.codes.find(c=>c.id===decodeURIComponent(m[1]));
        if(!rec)return sendJSON(res,{ok:false,error:'找不到這組開通碼'},404);
        rec.active=m[2]==='enable';saveAdminData();
        return sendJSON(res,{ok:true,record:publicCodeRecord(rec),message:rec.active?'已重新啟用':'已停用，對方用這組碼與已開通裝置都會失效'});
      }
      return sendJSON(res,{error:'unknown admin api'},404);
    }
    if(u.pathname==='/api/history'){
      return sendJSON(res,{ok:true,entries:historyData.entries.slice(0,60),
        note:'歷史名單保存每日3支與新聞統整3張快照（同資料日期同類型只留最新一筆，最多180筆）；Render 免費版重啟或重新部署可能遺失，正式版需接資料庫。歷史名單只是當時研究清單，不代表之後漲跌、不保證獲利。'});
    }
    if(u.pathname==='/api/news'){const n=await loadNews();return sendJSON(res,n,n.ok?200:503)}
    if(u.pathname.startsWith('/api/')){
      const unlocked=isUnlocked(req,u);
      const data=await loadData();
      if(!data.stocks.length)return sendJSON(res,{error:'公開資料暫時抓不到，請稍後再試',warnings:data.warnings},503);
      const freeCode=(dailyPicks(poolFor(data))[0]||{}).code||null;
      if(u.pathname==='/api/board')return sendJSON(res,await board(data,unlocked,isOwner(req,u)));
      if(u.pathname==='/api/search'){const q=(u.searchParams.get('q')||'').trim().toLowerCase();
        const rank=s=>{if(!q)return 9;if(s.code.toLowerCase()===q)return 0;if(s.code.toLowerCase().startsWith(q))return 1;if(s.name.toLowerCase()===q)return 2;if(s.name.toLowerCase().startsWith(q))return 3;if(s.name.toLowerCase().includes(q))return 4;if((s.industry||'').toLowerCase().includes(q))return 5;return 9};
        let items=data.stocks.filter(s=>!q||(s._q||'').includes(q)).map(s=>[rank(s),s]).filter(([r])=>r<9).sort((a,b)=>a[0]-b[0]||(b[1].value||0)-(a[1].value||0)).slice(0,20).map(([,s])=>({...slimStock(s),locked:false}));
        if(!items.length&&/^[0-9A-Za-z]{4,6}$/.test(q)){const m=await misStock(q.toUpperCase());if(m)items=[{...slimStock(m),locked:false}]}return sendJSON(res,{items,unlocked:true,free:true,paywall:null,warnings:data.warnings,dataDate:data.dataDate,dataDates:data.dataDates,fetchedAt:data.fetchedAt,marketStatus:marketStatus()})}
      if(u.pathname==='/api/analyze'){const code=(u.searchParams.get('code')||'').trim();
        let s=data.byCode.get(code)||data.stocks.find(x=>x.name===code);if(!s&&/^[0-9A-Za-z]{4,6}$/.test(code))s=await misStock(code.toUpperCase());
        if(!s)return sendJSON(res,{error:'找不到這檔股票，請確認代號或名稱'},404);
        return sendJSON(res,{analysis:analyze(s,await realtime(s)),unlocked:true,free:true,warnings:data.warnings,dataDate:data.dataDate,dataDates:data.dataDates,fetchedAt:data.fetchedAt,marketStatus:marketStatus()})}
      return sendJSON(res,{error:'unknown api'},404);
    }
    let p=u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname);
    const file=path.normalize(path.join(PUB,p));
    if(!file.startsWith(PUB)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Not found')}
    const ext=path.extname(file);res.writeHead(200,{'Content-Type':MIME[ext]||'application/octet-stream','Cache-Control':ext==='.html'?'no-cache':'public, max-age=3600'});
    fs.createReadStream(file).pipe(res);
  }catch(e){sendJSON(res,{error:'伺服器錯誤：'+e.message},500)}
});
loadData().catch(()=>{});
server.listen(PORT,()=>console.log('Taiwan stock analyzer listening on '+PORT));
