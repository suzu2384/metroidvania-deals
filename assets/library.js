'use strict';
// Local personal library; no network, DOM or persistence side effects.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./pricing.js'));else root.MevaLibrary=factory(root.MevaPricing);})(typeof globalThis!=='undefined'?globalThis:this,function libraryFactory(pricing){
 const platforms=['Switch','PS','Steam','Xbox'],idOk=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]*$/.test(x)&&x.length<=200;
 const key=(id,p)=>id+'|'+p;
 const keyOk=x=>typeof x==='string'&&x.split('|').length===2&&idOk(x.split('|')[0])&&platforms.includes(x.split('|')[1]);
 const hashOk=x=>typeof x==='string'&&x.length<=4000&&/^#(?:games|blog)(?:\?[^#]*)?$/.test(x);
 const queryOk=x=>x&&typeof x.name==='string'&&x.name.trim().length>0&&x.name.length<=80&&hashOk(x.hash);
 const arr=(v,ok)=>[...new Set(Array.isArray(v)?v.filter(ok):[])];
 const dedupQueries=v=>{const map=new Map();for(const q of Array.isArray(v)?v:[])if(queryOk(q)&&!map.has(q.hash))map.set(q.hash,{name:q.name.trim(),hash:q.hash});return [...map.values()];};
 function read(v={}){return {favorites:new Set(arr(v?.favorites,idOk)),owned:new Set(arr(v?.owned,keyOk)),candidates:new Set(arr(v?.candidates,keyOk)),queries:dedupQueries(v?.queries)};}
 function serialize(v){return {schemaVersion:1,favorites:[...v.favorites],owned:[...v.owned],candidates:[...v.candidates],queries:dedupQueries(v.queries)};}
 function parseBackup(text){
   if(typeof text!=='string'||text.length>2000000)throw Error('ファイルが大きすぎます。');
   const v=JSON.parse(text);
   if(!v||typeof v!=='object'||Array.isArray(v)||(v.schemaVersion!==undefined&&v.schemaVersion!==1)||!Array.isArray(v.favorites)||!Array.isArray(v.owned))throw Error('対応するバックアップ形式ではありません。');
   for(const [k,ok] of [['favorites',idOk],['owned',keyOk],['candidates',keyOk],['queries',queryOk]]){
     if(v[k]===undefined&&['candidates','queries'].includes(k))continue;
     if(!Array.isArray(v[k])||v[k].length>10000||!v[k].every(ok))throw Error('不正な項目があります：'+k);
   }
   return read(v);
 }
 function combine(current,incoming,replace=false){
   if(replace)return read(serialize(incoming));
   return read({favorites:[...current.favorites,...incoming.favorites],owned:[...current.owned,...incoming.owned],candidates:[...current.candidates,...incoming.candidates],queries:[...current.queries,...incoming.queries]});
 }
 function rows(games,library,{mode='favorites',platform='all',q='',sort='title',now=Date.now()}={}){
   const needle=q.normalize('NFKC').toLowerCase().trim();
   return games.flatMap(game=>{
     if(needle&&![game.title,game.igdbQuery,game.description,...game.tags].join(' ').normalize('NFKC').toLowerCase().includes(needle))return [];
     const owned=platforms.filter(p=>library.owned.has(key(game.id,p)));
     const candidates=platforms.filter(p=>library.candidates.has(key(game.id,p))&&!owned.includes(p));
     const favorite=library.favorites.has(game.id);
     const matching=p=>platform==='all'||platform===p;
     const deals=game.offers.filter(o=>matching(o.platform)&&!owned.includes(o.platform)&&(favorite||candidates.includes(o.platform))&&pricing.active(o,now)&&Number.isFinite(o.price)&&o.price>=0&&typeof o.memberOnly==='boolean');
     if(mode==='favorites'&&(!favorite||(platform!=='all'&&!game.offers.some(o=>matching(o.platform))&&!owned.some(matching)&&!candidates.some(matching))))return [];
     if(mode==='owned'&&!owned.some(matching))return [];
     if(mode==='candidates'&&!candidates.some(matching))return [];
     if(mode==='deals'&&!deals.length)return [];
     return [{game,owned,candidates,favorite,deals}];
   }).sort((a,b)=>{
     const title=()=>a.game.title.localeCompare(b.game.title,'ja')||a.game.id.localeCompare(b.game.id);
     if(sort==='discount')return Math.max(0,...b.deals.map(pricing.pct))-Math.max(0,...a.deals.map(pricing.pct))||title();
     if(sort==='ending'){const end=r=>Math.min(Infinity,...r.deals.map(o=>Date.parse(o.saleEnd)).filter(Number.isFinite));return (end(a)-end(b))||title();}
     return title();
   });
 }
 return {platforms,key,read,serialize,parseBackup,combine,rows,hashOk};
});
