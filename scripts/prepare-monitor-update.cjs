'use strict';
// Pure data transformation. No network, credentials, writes or GitHub calls.
const taxonomy=require('../data/taxonomy.json');
const tagKey=t=>t.normalize('NFKC').trim().toLowerCase();
const tagLookup=new Map(taxonomy.tags.flatMap(t=>[t.label,...t.aliases].map(v=>[tagKey(v),t.label])));
function normalizeTags(tags){
  return [...new Set(tags.map(t=>tagLookup.get(tagKey(t))??t.trim()))];
}
// Input facts must already be verified; this module never discovers or estimates prices.
const PLATFORMS=['Switch','PS','Steam','Xbox'];
const HOSTS={Switch:['store-jp.nintendo.com'],PS:['store.playstation.com'],Steam:['store.steampowered.com'],Xbox:['xbox.com','www.xbox.com','microsoft.com','www.microsoft.com']};
const clone=x=>JSON.parse(JSON.stringify(x));
const requireThat=(ok,msg)=>{if(!ok)throw Error(msg);};
const dateTime=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x));
const jstDate=x=>new Date(Date.parse(x)+9*3600000).toISOString().slice(0,10);
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const startTime=x=>validDate(x)?Date.parse(x+'T00:00:00+09:00'):dateTime(x)?Date.parse(x):NaN;
const sameStart=(a,b)=>a&&b&&(a===b||startTime(a)===startTime(b)||((validDate(a)||validDate(b))&&(validDate(a)?a:jstDate(a))===(validDate(b)?b:jstDate(b))));
const amount=x=>Number.isSafeInteger(x)&&x>=0;
const stateFields=['platform','price','discount','regular','saleStart','saleEnd','url','memberOnly'];
const sameState=(a,b)=>!!a&&!!b&&stateFields.every(k=>(a[k]??null)===(b[k]??null));
const key=(id,p,member)=>id+'|'+p+'|'+String(member);
const checked=o=>Date.parse(o?.checkedAt);
const sale=o=>!!o&&Number.isInteger(o.discount)&&o.discount>0;
const ended=(o,at)=>dateTime(o?.saleEnd)&&Date.parse(o.saleEnd)<=at;
function validateOffer(o,date){
  requireThat(o&&typeof o==='object'&&!Array.isArray(o),'offer is required');
  requireThat(PLATFORMS.includes(o.platform),'invalid platform');
  requireThat(amount(o.price)&&Number.isInteger(o.discount)&&o.discount>=0&&o.discount<=100,'invalid price/discount');
  requireThat(o.regular===null||amount(o.regular),'regular must be integer or null');
  requireThat(o.regular===null||o.regular>=o.price,'regular below price');
  requireThat(typeof o.memberOnly==='boolean','memberOnly must be explicit');
  requireThat(dateTime(o.checkedAt)&&jstDate(o.checkedAt)===date,'checkedAt must be observed on run date (JST)');
  requireThat(o.saleEnd===null||dateTime(o.saleEnd),'saleEnd must be timestamp or null');
  requireThat(o.saleStart==null||validDate(o.saleStart)||dateTime(o.saleStart),'invalid saleStart');
  requireThat(!o.saleStart||startTime(o.saleStart)<=checked(o),'sale starts after observation');
  requireThat(!sale(o)?o.saleEnd===null&&o.saleStart==null:!ended(o,checked(o)),'normal price has sale dates or sale already ended');
  requireThat(!(o.saleStart&&o.saleEnd)||startTime(o.saleStart)<Date.parse(o.saleEnd),'invalid sale period');
  const url=typeof o.url==='string'&&o.url.match(/^https:\/\/([a-z0-9.-]+)\/[^\s\\]+$/i);
  requireThat(url&&HOSTS[o.platform].includes(url[1].toLowerCase()),'invalid official store URL');
  // Strip unrecognised fields from incoming observation only.
  const result={platform:o.platform,price:o.price,discount:o.discount,regular:o.regular,saleEnd:o.saleEnd,url:o.url,checkedAt:o.checkedAt,memberOnly:o.memberOnly};
  if(o.saleStart!=null)result.saleStart=o.saleStart;
  return result;
}
function validateNewGame(g,id){
  requireThat(g&&g.id===id&&typeof g.title==='string'&&g.title.trim()&&typeof g.description==='string'&&g.description.trim(),'new game metadata required');
  requireThat(Array.isArray(g.tags)&&g.tags.every(t=>typeof t==='string'&&t.trim())&&new Set(g.tags).size===g.tags.length,'invalid new game tags');
  requireThat(/^#[0-9a-f]{6}$/i.test(g.color)&&typeof g.symbol==='string'&&g.symbol.trim(),'invalid placeholder');
  const result={id,title:g.title,tags:normalizeTags(g.tags),description:g.description,color:g.color,symbol:g.symbol,offers:[]};
  if(typeof g.igdbQuery==='string'&&g.igdbQuery.trim())result.igdbQuery=g.igdbQuery;
  return result;
}
function latestListings(monthPosts,history,date){
  const index=new Map();
  const put=(gid,o,day)=>{
    if(!sale(o)||typeof o.memberOnly!=='boolean'||!amount(o.price)||!dateTime(o.checkedAt))return;
    const k=key(gid,o.platform,o.memberOnly),old=index.get(k);
    if(!old||checked(o)>checked(old.offer))index.set(k,{date:day,offer:o});
  };
  // Past-month published index only; current month always comes from canonical source.
  for(const x of history.entries)if(x.date<date.slice(0,7)+'-01')put(x.gameId,x.offer,x.date);
  for(const p of monthPosts)for(const e of p.entries||[])for(const o of e.offers||[])put(e.gameId,o,p.date);
  return index;
}
function newCycle(old,o,explicit=false){
  if(!old||!sale(old)||old.memberOnly!==o.memberOnly)return false;
  if(old.saleStart&&o.saleStart&&sameStart(old.saleStart,o.saleStart))return false; // an extended end does not create a new sale
  if(ended(old,checked(o)))return true;
  if(o.saleStart&&startTime(o.saleStart)>checked(old))return true;
  return explicit&&checked(o)>checked(old)&&(!sameState(old,o)||!old.saleStart&&!old.saleEnd);
}
function articleText(date,entries,existing){
  const [y,m,d]=date.split('-').map(Number),max=Math.max(...entries.flatMap(e=>e.offers.map(o=>o.discount)));
  const tags=['セール情報',...PLATFORMS.filter(p=>entries.some(e=>e.offers.some(o=>o.platform===p)))];
  const counts=PLATFORMS.map(p=>[p,entries.filter(e=>e.offers.some(o=>o.platform===p)).length]).filter(x=>x[1]).map(([p,n])=>p+' '+n+'作品');
  const header=y+'年'+m+'月'+d+'日に確認した、新規掲載・追加値下げのセール'+entries.length+'作品です。掲載日は割引開始日とは限りません。';
  const body=[header,'価格は税込円の確認時点のゲーム本編価格です。会員限定条件は機種別に明記し、終了日時は日本時間で判明したものだけを掲載します。','確認できた範囲の情報で、全ストアの完全網羅ではありません。購入前に公式ストアをご確認ください。'];
  // Preserve factual notes from an earlier manually written article on the same day.
  if(existing?.body?.length){
    if(existing.body[0]?.includes('新規掲載・追加値下げのセール')&&existing.body[1]?.startsWith('価格は税込円の確認時点'))body.push(...existing.body.slice(3));
    else body.push('以下は同日の初回記事の記録です（追記前の件数・価格情報を含みます）。',...existing.body);
  }
  return {title:'【'+m+'月'+d+'日】メトロイドヴァニアの新着セール'+entries.length+'作品・最大'+max+'%OFF',tags:[...new Set([...tags,...(existing?.tags||[])])],summary:counts.join('、')+'。最大'+max+'%OFF。新規掲載・追加値下げの確認結果です。',body};
}
function prepareMonitorUpdate({games,monthPosts,history,date,observations}){
  requireThat(validDate(date),'invalid run date');
  requireThat(Array.isArray(games)&&Array.isArray(monthPosts)&&Array.isArray(observations),'invalid input arrays');
  requireThat(history?.schemaVersion===1&&Array.isArray(history.entries),'listing history index missing or unsupported; do not assume unlisted');
  requireThat(monthPosts.every(p=>p.date?.slice(0,7)===date.slice(0,7)),'wrong month');
  requireThat(new Set(games.map(g=>g.id)).size===games.length,'duplicate existing game ID');
  requireThat(new Set(monthPosts.map(p=>p.id)).size===monthPosts.length,'duplicate article ID');
  const outputGames=clone(games),outputPosts=clone(monthPosts),byId=new Map(outputGames.map(g=>[g.id,g]));
  const listed=latestListings(monthPosts,history,date),byKey=new Map(),metadataById=new Map(),issues=[],notifications=[],published=[];
  for(const raw of observations){
    requireThat(raw&&typeof raw.gameId==='string'&&/^[a-z0-9][a-z0-9_-]*$/.test(raw.gameId),'invalid game ID');
    const o=validateOffer(raw.offer,date),id=raw.gameId,k=id+'|'+o.platform;
    requireThat(!raw.newSale||typeof raw.newSaleEvidence==='string'&&raw.newSaleEvidence.trim(),'new sale requires verified evidence');
    if(raw.newGame){const m=validateNewGame(raw.newGame,id),prior=metadataById.get(id);requireThat(!prior||JSON.stringify(prior)===JSON.stringify(m),'conflicting new game metadata '+id);metadataById.set(id,m);}
    const item={id,o,metadata:raw.newGame,explicit:raw.newSale===true};
    const prev=byKey.get(k);
    if(!prev){byKey.set(k,item);continue;}
    // General price wins when both are observed; competing general observations must be resolved.
    if(prev.o.memberOnly!==o.memberOnly){if(!o.memberOnly)byKey.set(k,item);continue;}
    if(checked(o)===checked(prev.o)&&!sameState(o,prev.o))throw Error('conflicting same-time observations '+k);
    if(checked(o)>checked(prev.o))byKey.set(k,{...item,metadata:item.metadata||prev.metadata});
  }
  let gameChanges=0;
  for(const item of [...byKey.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:PLATFORMS.indexOf(a.o.platform)-PLATFORMS.indexOf(b.o.platform))){
    const {id,o,metadata,explicit}=item;let g=byId.get(id);
    if(!g){g=validateNewGame(metadataById.get(id)||metadata,id);outputGames.push(g);byId.set(id,g);}
    requireThat(Array.isArray(g.offers)&&new Set(g.offers.map(x=>x.platform)).size===g.offers.length,'invalid existing offers '+id);
    const i=g.offers.findIndex(x=>x.platform===o.platform),old=g.offers[i],at=checked(o);
    if(old&&checked(old)>at){issues.push({gameId:id,platform:o.platform,reason:'stale observation; recheck'});continue;}
    if(old&&old.memberOnly===false&&o.memberOnly&&sale(old)&&!ended(old,at)){
      issues.push({gameId:id,platform:o.platform,reason:'member-only observation would replace active general price; confirm general offer'});continue;
    }
    const cycle=newCycle(old,o,explicit);
    const comparable=old&&sale(old)&&sale(o)&&old.memberOnly===o.memberOnly&&!cycle&&!ended(old,at)&&(!old.saleStart||!o.saleStart||sameStart(old.saleStart,o.saleStart));
    if(comparable){
      if(!o.saleStart&&old.saleStart)o.saleStart=old.saleStart;
      if(!o.saleEnd&&old.saleEnd)o.saleEnd=old.saleEnd;
      if(o.regular===null&&amount(old.regular)&&old.price===o.price&&old.discount===o.discount)o.regular=old.regular;
    }
    if(old&&checked(old)===at&&!sameState(old,o)){issues.push({gameId:id,platform:o.platform,reason:'conflicting existing observation at same time; recheck'});continue;}
    if(!sameState(old,o)){
      if(i<0)g.offers.push(o);else g.offers[i]={...old,...o};
      if(i>=0&&o.saleStart==null)delete g.offers[i].saleStart;
      gameChanges++;
    }
    if(!sale(o))continue;
    const prior=listed.get(key(id,o.platform,o.memberOnly));
    const past=prior?.offer;
    // A confirmed return from normal price is a new cycle only after the earlier listing.
    const normalBetween=old&&!sale(old)&&past&&checked(old)>checked(past)&&at>checked(old);
    // If a later observation still before the listed end confirmed its extension, do not relist just because the original end passed.
    const continued=!!(past&&old&&comparable&&checked(old)>checked(past)&&dateTime(past.saleEnd)&&checked(old)<Date.parse(past.saleEnd)&&dateTime(old.saleEnd)&&Date.parse(old.saleEnd)>at&&(!past.saleStart||!o.saleStart||sameStart(past.saleStart,o.saleStart))&&!explicit);
    const freshCycle=past&&((!continued&&newCycle(past,o,explicit))||normalBetween);
    const eligible=!past||freshCycle||o.price<past.price;
    if(!eligible)continue;
    if(old&&sameState(old,o)&&checked(old)<at){g.offers[i]={...old,...o};gameChanges++;}
    const reason=!past?'new':freshCycle?'new-sale':'price-drop';
    const record={gameId:id,title:g.title,description:g.description,offer:clone(o),reason};
    published.push(record);
    if(o.discount>=50)notifications.push(record);
    listed.set(key(id,o.platform,o.memberOnly),{date,offer:o});
  }
  if(published.length){
    const id=date+'-sales',i=outputPosts.findIndex(p=>p.id===id),existing=outputPosts[i];
    const entries=clone(existing?.entries||[]),map=new Map(entries.map(e=>[e.gameId,e]));
    for(const r of published){
      let e=map.get(r.gameId);
      if(!e){e={gameId:r.gameId,title:r.title,description:r.description,offers:[]};map.set(r.gameId,e);entries.push(e);}
      const j=e.offers.findIndex(o=>o.platform===r.offer.platform);
      if(j<0)e.offers.push(r.offer);else e.offers[j]=r.offer;
    }
    const latest=[existing?.checkedAt,...published.map(r=>r.offer.checkedAt)].filter(dateTime).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
    const post={...existing,id,date,...articleText(date,entries,existing),games:entries.map(e=>e.gameId),entries,checkedAt:latest};
    if(i<0)outputPosts.unshift(post);else outputPosts[i]=post;
  }
  requireThat(new Set(outputGames.map(g=>g.id)).size===outputGames.length,'duplicate output games');
  const tagWarnings=[...metadataById.values()].filter(g=>!games.some(old=>old.id===g.id)).flatMap(g=>g.tags.filter(t=>!tagLookup.has(tagKey(t))).map(tag=>({gameId:g.id,tag,reason:'unknown tag; review taxonomy'})));
  return {games:outputGames,monthPosts:outputPosts,gameChanges,articleChanged:published.length>0,published,notifications,issues,tagWarnings};
}
if(typeof module!=='undefined')module.exports={prepareMonitorUpdate};
