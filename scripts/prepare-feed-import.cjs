'use strict';
// Offline adapter. No network, writes or publication. Caller must verify pinned Git blobs and schema/CI.
const {prepareMonitorUpdate}=require('./prepare-monitor-update.cjs');
const platform={steam:'Steam',nintendo:'Switch',playstation:'PS',xbox:'Xbox'};
const hosts={steam:['store.steampowered.com'],nintendo:['store-jp.nintendo.com'],playstation:['store.playstation.com'],xbox:['xbox.com','www.xbox.com','microsoft.com','www.microsoft.com']};
const assert=(x,m)=>{if(!x)throw Error(m)};
const key=x=>x.store+'|'+x.product_id;
// Explicit catalog-equivalent editions; never automatically accept unrelated bundles.
const equivalent=new Set(["nintendo|D70010000047293","xbox|9mw9469v91lm","steam|387290","nintendo|D70010000018711","nintendo|D70010000011565","playstation|UP2388-CUSA07282_00-JPPS400000000001","xbox|9p6qqg59n2p3",'playstation|JP0101-CUSA28357_00-CASTLEVANIAGAMES','xbox|9mxw6jmgncxw','nintendo|D70010000065728','playstation|JP0101-PPSA15645_00-DOMINUSCOLLECTIO','xbox|9p07h5jq4r5q','playstation|JP0102-CUSA15015_00-MMZZLC0000000001','xbox|c46k1sm5wkkl']);
// Explicitly reviewed JP product-ID correction. Exact game, type and both URLs only;
// neither a generic same-platform fallback nor permission to choose another edition.
const correctedProduct=(g,old,x)=>g.id==='constance'&&old?.platform==='PS'&&old.url==='https://store.playstation.com/ja-jp/product/HP3332-PPSA32463_00-0156778551550613'&&x.product.store==='playstation'&&x.product.product_type==='base_game'&&x.product.product_id==='UB0202-PPSA29415_00-0084472210136540'&&x.offer.url==='https://store.playstation.com/ja-jp/product/UB0202-PPSA29415_00-0084472210136540';
const day=x=>new Date(Date.parse(x)+32400000).toISOString().slice(0,10);
function prepareFeedImport({feed,master,games,monthPosts,history,date,catalogSha,masterSha,allowCatalogMismatchForDryRun=false}){
 assert(feed.schema_version==='1.0.0'&&master.schema_version==='1.0.0','unsupported schema');
 assert(feed.business_date===date&&feed.region==='JP'&&feed.currency==='JPY','wrong date/region/currency');
 assert(feed.catalog_sha===catalogSha&&feed.master_sha===masterSha,'pinned SHA mismatch');
 const catalogMismatch=master.catalog_sha!==catalogSha;
 assert(!catalogMismatch||allowCatalogMismatchForDryRun===true,'pinned SHA mismatch');
 const excluded=new Set(['xbox|9p5gr743b2dn','playstation|EP5360-PPSA21954_00-0782872315760662']);
 const excludedOffers=[];
 const enabled=master.products.filter(x=>x.enabled), byKey=new Map(enabled.map(x=>[key(x),x]));
 assert(byKey.size===enabled.length,'duplicate master key');
 const seen=new Set(), groups=new Map(), held=[], memberOffers=[], unavailable=[];
 for(const x of feed.offers){
  const k=key(x);assert(!seen.has(k),'duplicate observation '+k);seen.add(k);
  const p=byKey.get(k);
  if(x.catalog_status!=='registered'){held.push({key:k,reason:'candidate requires editorial review'});continue}
  assert(p&&p.game_id===x.game_id&&p.product_type===x.product_type,'master mismatch '+k);
  assert(day(x.observed_at)===date,'wrong observation date '+k);
  const u=new URL(x.store_url);assert(u.protocol==='https:'&&hosts[x.store]?.includes(u.hostname),'invalid store URL '+k);
  assert(x.store_url===p.store_url||x.store==='steam'&&u.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1]===x.product_id,'URL mismatch '+k);
  if(x.store==='steam')assert(u.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1]===x.product_id,'Steam ID mismatch '+k);
  if(excluded.has(k)){excludedOffers.push({key:k,reason:'different multi-game package'});continue}
  for(const member of x.member_pricing||[]){const q=member.pricing;assert(Number.isSafeInteger(q.current_price)&&q.current_price>=0&&Number.isInteger(q.discount_percent)&&q.discount_percent>=0&&q.discount_percent<=100&&(q.regular_price===null||Number.isSafeInteger(q.regular_price)&&q.regular_price>=q.current_price),'invalid member pricing '+k);memberOffers.push({key:k,gameId:x.game_id,membership:member.membership,pricing:q,saleStart:member.sale_start,saleEnd:member.sale_end,observedAt:x.observed_at,url:x.store_url});}
  if(x.sale_status==='not_available'){unavailable.push({key:k,gameId:x.game_id,url:x.store_url});continue}
  if(!['on_sale','regular_price'].includes(x.sale_status)||!x.pricing||!Number.isInteger(x.pricing.discount_percent)){held.push({key:k,reason:'no verified general price'});continue}
  const q=x.pricing;assert(Number.isSafeInteger(q.current_price)&&q.current_price>=0&&(q.regular_price===null||Number.isSafeInteger(q.regular_price)&&q.regular_price>=q.current_price)&&q.discount_percent>=0&&q.discount_percent<=100,'invalid pricing '+k);
  assert((x.sale_status==='on_sale')===(q.discount_percent>0),'sale status mismatch '+k);
  const g=games.find(g=>g.id===x.game_id);if(!g){held.push({key:k,reason:'unknown catalog game'});continue}
  const o={platform:platform[x.store],price:q.current_price,regular:q.regular_price,discount:q.discount_percent,saleEnd:q.discount_percent>0&&x.sale_end.precision==='datetime'?x.sale_end.value:null,url:x.store_url,checkedAt:x.observed_at,memberOnly:false};
  if(q.discount_percent>0&&x.sale_start.precision!=='unknown')o.saleStart=x.sale_start.value;
  const group=x.game_id+'|'+o.platform;const list=groups.get(group)||[];list.push({gameId:x.game_id,offer:o,product:p});groups.set(group,list);
 }
 const observations=[], memberDecisions=[];
 for(const [k,list] of groups){const g=games.find(g=>g.id===list[0].gameId),old=g.offers.find(o=>o.platform===list[0].offer.platform);
 const match=list.filter(x=>x.offer.url===old?.url||x.offer.platform==='Steam'&&old?.url.match(/\/app\/(\d+)/)?.[1]===x.product.product_id);
 const correction=list.length===1&&correctedProduct(g,old,list[0]);
 const chosen=match.length===1?match[0]:match.length===0&&correction?list[0]:!old&&list.length===1&&(['base_game','remake','remaster'].includes(list[0].product.product_type)||equivalent.has(key(list[0].product)))?list[0]:null;
 if(chosen){
 const members=memberOffers.filter(m=>m.key===key(chosen.product));
 let offer=chosen.offer;
 if(members.length){
  if(offer.discount>0){for(const m of members)memberDecisions.push({key:m.key,decision:'general-sale-priority'});}
  else if(members.length===1&&['PlayStation Plus','PlayStation Plus会員価格'].includes(members[0].membership)&&offer.platform==='PS'&&members[0].pricing.discount_percent>0&&members[0].pricing.current_price<offer.price){
   const m=members[0];offer={...offer,price:m.pricing.current_price,regular:m.pricing.regular_price,discount:m.pricing.discount_percent,memberOnly:true,saleEnd:m.saleEnd.precision==='datetime'?m.saleEnd.value:null};delete offer.saleStart;if(m.saleStart.precision!=='unknown')offer.saleStart=m.saleStart.value;
   memberDecisions.push({key:m.key,decision:'member-only-sale'});
  }else{held.push({key:k,reason:'membership selection requires review'});}
 }
 observations.push({gameId:chosen.gameId,offer});
 }else held.push({key:k,reason:'product/edition selection requires review'});
 }
 const missing=enabled.filter(x=>!seen.has(key(x))).map(key);
 const stores=feed.stores||[];
 const countMatches=stores.every(s=>{const expected=enabled.filter(p=>p.store===s.store).length;const observed=feed.offers.filter(x=>x.store===s.store&&byKey.has(key(x)));return s.expected_count===expected&&s.checked_count===observed.length&&s.failed_count===observed.filter(x=>x.sale_status==='check_failed').length;});
 const complete=countMatches&&memberOffers.length===memberDecisions.length&&!catalogMismatch&&feed.status==='complete'&&missing.length===0&&stores.length===4&&new Set(stores.map(s=>s.store)).size===4&&stores.every(s=>platform[s.store]&&s.status==='complete'&&s.failed_count===0&&s.discovery.length>0&&s.discovery.every(d=>d.status==='complete'))&&held.length===0;
 const requiredScopes={steam:['steam-metroidvania-tag-specials','steam-metroidvania-tag-new-releases'],nintendo:['nintendo-keyword-search','nintendo-new-releases','nintendo-publisher-sales'],playstation:['playstation-keyword-search','playstation-deals','playstation-new-releases'],xbox:['xbox-keyword-search','xbox-deals','xbox-new-releases']};
 const priceCoverageComplete=!catalogMismatch&&countMatches&&missing.length===0&&stores.length===4&&new Set(stores.map(s=>s.store)).size===4&&stores.every(s=>platform[s.store]&&s.failed_count===0)&&feed.offers.filter(x=>byKey.has(key(x))).every(x=>x.sale_status==='not_available'||(['on_sale','regular_price'].includes(x.sale_status)&&x.pricing&&Number.isInteger(x.pricing.discount_percent)));
 const discoveryCoverageComplete=stores.length===4&&new Set(stores.map(s=>s.store)).size===4&&stores.every(s=>requiredScopes[s.store]?.every(id=>s.discovery.some(d=>d.scope_id===id&&d.status==='complete')));
 const result=prepareMonitorUpdate({games,monthPosts,history,date,observations});
 const priceUpdateReady=priceCoverageComplete&&['complete','partial'].includes(feed.status)&&held.length===0&&memberOffers.length===memberDecisions.length&&result.issues.length===0&&result.tagWarnings.length===0;
 return {...result,priceUpdateReady,priceCoverageComplete,discoveryCoverageComplete,catalogMismatch,countMatches,memberOffers,memberDecisions,unavailable,excludedOffers,held,missing,observationCount:observations.length,eligibleForAutomaticPublication:!allowCatalogMismatchForDryRun&&complete&&discoveryCoverageComplete&&result.issues.length===0&&result.tagWarnings.length===0};
}
module.exports={prepareFeedImport};
