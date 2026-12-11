'use strict';
const assert=require('node:assert/strict');
const {pct,expired,active,currentOffer,aggregate}=require('../assets/pricing.js');
const now=Date.parse('2026-12-11T12:00:00+09:00');
const state={platform:'all',discount:'0',max:'',sale:false,hideOwned:false};
const offer=(platform,price,extra={})=>({platform,price,regular:1000,discount:50,memberOnly:false,saleEnd:null,...extra});
const a=offer('Steam',500),b=offer('PS',300,{memberOnly:true,discount:70}),c=offer('Switch',500);
const ended=offer('Xbox',100,{saleEnd:'2026-12-11T12:00:00+09:00',discount:90});
const raw=[a,b,c,ended],before=JSON.stringify(raw);
let r=aggregate(raw,state,()=>false,now);
assert.equal(r.price,300);assert.equal(r.discount,70);assert.equal(r.savings,700);
assert.deepEqual([...r.cheapestPlatforms],['Steam','Switch']);
assert.equal(r.current[3].price,1000);assert.equal(r.current[3].discount,0);assert.equal(r.current[3].restoredRegular,true);
assert.equal(JSON.stringify(raw),before);assert.equal(expired(ended,now),true);assert.equal(active(ended,now),false);
assert.equal(expired(ended,now-1),false);assert.equal(pct({price:250,regular:1000}),75);
r=aggregate(raw,{...state,hideOwned:true,max:'500',sale:true,discount:'50'},p=>p==='PS',now);
assert.equal(r.price,500);assert.equal(r.discount,50);assert.deepEqual(r.matching.map(o=>o.platform),['Steam','Switch']);
r=aggregate([b],state,()=>false,now);assert.deepEqual([...r.cheapestPlatforms],['PS']);
const unknown=offer('Xbox',100,{regular:null,saleEnd:'2026-12-10T00:00:00+09:00'});
r=aggregate([unknown],state,()=>false,now);assert.equal(r.matching.length,1);assert.equal(r.price,null);assert.equal(r.hasKnown,false);assert.equal(r.hasActiveSale,false);assert.equal(r.cheapestPlatforms.size,0);
assert.equal(aggregate([unknown],{...state,max:'500'},()=>false,now).matching.length,0);
assert.equal(aggregate([unknown],{...state,sale:true},()=>false,now).matching.length,0);
r=aggregate([],state,()=>false,now);assert.equal(r.price,null);assert.equal(r.discount,null);assert.equal(r.savings,null);assert.equal(r.saleStart,null);
r=aggregate([offer('Steam',0,{discount:100}),offer('PS',500,{saleStart:'2026-12-10T00:00:00+09:00',saleEnd:'2026-12-13T00:00:00+09:00'}),offer('Switch',400,{saleStart:'2026-12-11T00:00:00+09:00',saleEnd:'2026-12-12T00:00:00+09:00'})],state,()=>false,now);
assert.equal(r.price,0);assert.equal(r.saleStart,Date.parse('2026-12-11T00:00:00+09:00'));assert.equal(r.saleEnd,Date.parse('2026-12-12T00:00:00+09:00'));
console.log('Pricing aggregation tests passed');

const P=require('../assets/pricing.js');
const observations=[
 {checkedAt:'2026-12-09T07:00:00+09:00',price:600,memberOnly:false},
 {checkedAt:'2026-12-06T07:00:00+09:00',price:1000,memberOnly:false},
 {checkedAt:'2026-12-08T07:00:00+09:00',price:200,memberOnly:true},
 {checkedAt:'2026-12-08T07:00:00+09:00',price:100,memberOnly:null},
 {checkedAt:'bad',price:1,memberOnly:false},
 {checkedAt:'2026-12-20T07:00:00+09:00',price:10,memberOnly:false}
];
const original=JSON.stringify(observations),series=P.historySeries(observations,false,now);
assert.deepEqual(series.map(x=>x.price),[1000,600]);
assert.equal(P.historySummary(series).low.price,600);
assert.equal(P.historySummary(series).count,2);
assert.equal(P.historySummary(P.historySeries(observations,true,now)).low.price,200);
assert.equal(P.historySummary(P.historySeries([],false,now)),null);
assert.deepEqual(P.historySeries(observations,null,now),[]);
assert.equal(JSON.stringify(observations),original);
console.log('Price history observation tests passed');

const cross=[offer('Steam',500,{regular:1000,discount:50}),offer('PS',900,{regular:3000,discount:70}),offer('Xbox',100,{memberOnly:true,discount:90}),offer('Switch',600,{memberOnly:null,discount:40})];
assert.deepEqual(aggregate(cross,{...state,discount:'70',max:'600',generalOnly:true},()=>false,now).matching,[]);
assert.deepEqual(aggregate(cross,{...state,generalOnly:true},()=>false,now).matching.map(o=>o.platform),['Steam','PS']);
assert.deepEqual(aggregate(cross,{...state,minSavings:'2000'},()=>false,now).matching.map(o=>o.platform),['PS']);
assert.deepEqual([...aggregate(cross,{...state,minSavings:'2000'},()=>false,now).cheapestPlatforms],['PS']);
assert.deepEqual(aggregate(cross,{...state,historyLow:true},()=>false,now,o=>o.platform==='Steam').matching.map(o=>o.platform),['Steam']);
assert.equal(aggregate(cross,{...state,historyLow:true,discount:'70'},()=>false,now,o=>o.platform==='Steam').matching.length,0);
assert.equal(aggregate([ended],{...state,historyLow:true},()=>false,now,()=>true).matching.length,0);
assert.equal(aggregate([offer('Steam',100,{regular:null})],{...state,minSavings:'500'},()=>false,now).matching.length,0);
const endAt=(delta)=>offer('Steam',500,{saleEnd:new Date(now+delta).toISOString()});
assert.equal(P.endingSoon(endAt(48*3600000),now),true);
assert.equal(P.endingSoon(endAt(48*3600000+1),now),false);
assert.equal(P.endingSoon(endAt(0),now),false);
assert.equal(P.endingSoon(a,now),false);
assert.deepEqual([...aggregate(cross,{...state,platform:'PS'},()=>false,now).cheapestPlatforms],['PS']);
assert.equal(aggregate([b],{...state,generalOnly:true},()=>false,now).hasKnown,false);
console.log('Combined sale filter tests passed');
