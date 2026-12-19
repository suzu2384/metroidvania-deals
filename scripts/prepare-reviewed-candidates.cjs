'use strict';
const {prepareMonitorUpdate}=require('./prepare-monitor-update.cjs');
const taxonomy=require('../data/taxonomy.json');
const platforms={steam:'Steam',nintendo:'Switch',playstation:'PS',xbox:'Xbox'};
const hosts={steam:['store.steampowered.com'],nintendo:['store-jp.nintendo.com'],playstation:['store.playstation.com'],xbox:['xbox.com','www.xbox.com','microsoft.com','www.microsoft.com']};
const clone=x=>JSON.parse(JSON.stringify(x));
const check=(v,m)=>{if(!v)throw Error(m)};
const day=t=>new Date(Date.parse(t)+32400000).toISOString().slice(0,10);
const norm=t=>t.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}]/gu,'');
function productKey(store,url){
 const u=new URL(url);
 check(u.protocol==='https:'&&hosts[store]?.includes(u.hostname)&&!u.username&&!u.password,'invalid official URL');
 const id=store==='steam'?u.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1]:store==='nintendo'?u.pathname.match(/\/(D700\d+)(?:\/|$)/i)?.[1]:store==='playstation'?u.pathname.match(/\/product\/([^/]+)\/?$/)?.[1]:u.pathname.match(/\/([a-z0-9]{12})\/?$/i)?.[1];
 check(id,'unrecognized product URL');return store+'|'+id.toLowerCase();
}
// Caller must validate documents against pinned schema and resolve references from pinned Git blobs.
function prepareReviewed({games,monthPosts,history,date,now,reviews,master,registeredProducts=[],readObservation}){
 let gs=clone(games),posts=clone(monthPosts);const issues=[],priceWarnings=[],applied=[];
 const latest=new Map(),allowed=new Set(taxonomy.tags.filter(t=>t.status!=='legacy').map(t=>t.label));
 const used=new Set(games.flatMap(g=>g.tags));
 for(const doc of [...reviews].sort((a,b)=>a.business_date.localeCompare(b.business_date)||a.revision-b.revision)){
  check(doc.schema_version==='1.0.0'&&doc.business_date<=date,'invalid review document');
  for(const c of doc.candidates)latest.set(c.candidate_id,c);
 }
 const registry=clone(registeredProducts);
 const ownership=new Map([...master.products,...registry].map(p=>[p.store+'|'+p.product_id.toLowerCase(),p.game_id]));
 for(const g of gs)for(const o of g.offers){const store=Object.keys(platforms).find(s=>platforms[s]===o.platform);try{const k=productKey(store,o.url);check(!ownership.has(k)||ownership.get(k)===g.id,'conflicting product ownership');ownership.set(k,g.id);}catch(e){if(e.message==='conflicting product ownership')throw e;}}
 for(const c of latest.values()){
  if(c.decision!=='approved')continue;
  try{
   check(c.genre.assessment==='metroidvania','genre not approved');
   check(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.game_id),'invalid game ID');
   let next=clone(gs),g=next.find(x=>x.id===c.game_id);
   const keys=c.products.map(p=>{const k=productKey(p.store,p.store_url);check(k===p.store+'|'+p.product_id.toLowerCase(),'product ID mismatch');check(['base_game','remake','remaster'].includes(p.product_type),'unsupported product type');check(!ownership.has(k)||ownership.get(k)===c.game_id,'product owned by another game');return k;});
   if(c.action==='add_game'){
    if(g){check(keys.every(k=>ownership.get(k)===g.id),'game ID collision');}
    else{
     check(!next.some(x=>[x.title,x.igdbQuery].filter(Boolean).some(t=>[c.title_ja,c.title_en].some(v=>norm(t)===norm(v)))),'title collision');
     check(c.tags.every(t=>allowed.has(t)&&used.has(t)),'unknown tag');
     g={id:c.game_id,title:c.title_ja,igdbQuery:c.title_en,description:c.description,tags:c.tags,color:'#526779',symbol:Array.from(c.title_ja)[0],offers:[]};next.push(g);
    }
   }else check(c.action==='add_product'&&g,'missing target game');
   const observations=[];
   for(const p of c.products){
    const platform=platforms[p.store],old=g.offers.find(o=>o.platform===platform);
    if(old){check(productKey(p.store,old.url)===productKey(p.store,p.store_url),'competing edition on same platform');continue;}
    try{
     const ref=p.price_observation_ref;check(ref&&day(ref.observed_at)===date&&Date.parse(ref.observed_at)<=Date.parse(now),'no fresh price');
     const x=readObservation(ref,p);check(x.store===p.store&&x.product_id===p.product_id&&x.store_url===p.store_url&&x.observed_at===ref.observed_at&&x.currency==='JPY'&&x.region==='JP','observation mismatch');
     const end=ref.sale_end;check(!end||end.precision==='unknown'||(end.precision==='date'?end.value>date:Date.parse(end.value)>Date.parse(now)),'sale ended or end date uncertain');
     check(x.member_only!==true&&x.memberOnly!==true&&!x.member_pricing?.length,'membership requires review');
     check(Number.isSafeInteger(x.current_price)&&x.current_price>=0&&Number.isInteger(x.discount_percent)&&x.discount_percent>=0&&x.discount_percent<=100&&(x.regular_price===null||Number.isSafeInteger(x.regular_price)&&x.regular_price>=x.current_price),'invalid price');
     if(x.regular_price>0)check(Math.abs((1-x.current_price/x.regular_price)*100-x.discount_percent)<=1,'discount mismatch');
     observations.push({gameId:g.id,offer:{platform,price:x.current_price,regular:x.regular_price,discount:x.discount_percent,url:p.store_url,checkedAt:x.observed_at,memberOnly:false,saleEnd:x.discount_percent>0&&end?.precision==='datetime'?end.value:null}});
    }catch(e){priceWarnings.push({candidate:c.candidate_id,product:p.product_id,reason:e.message});}
   }
   const result=prepareMonitorUpdate({games:next,monthPosts:posts,history,date,observations});
   check(!result.issues.length&&!result.tagWarnings.length,'monitor validation failed');
   gs=result.games;posts=result.monthPosts;
   for(const [i,k] of keys.entries()){
    ownership.set(k,c.game_id);
    if(!registry.some(p=>p.store+'|'+p.product_id.toLowerCase()===k)){
     const {price_observation_ref,...product}=c.products[i];registry.push({...product,game_id:c.game_id});
    }
   }
   applied.push(c.candidate_id);
  }catch(e){issues.push({candidate:c.candidate_id,reason:e.message});}
 }
 return {games:gs,monthPosts:posts,issues,priceWarnings,applied,registeredProducts:registry};
}
module.exports={prepareReviewed};
