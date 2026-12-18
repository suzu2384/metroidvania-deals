'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {preflight}=require('./feed-preflight.cjs');
const {preparePublicationPlan}=require('./prepare-feed-publication.cjs');
test('pinned local repositories, unrelated article rebase, changed catalog rejection',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'feed-preflight-'));
 const prod=path.join(root,'prod'),source=path.join(root,'source');
 const git=(r,...a)=>execFileSync('git',['-C',r,...a],{encoding:'utf8'}).trim();
 const write=(r,f,v)=>{const p=path.join(r,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(v));};
 const commit=(r)=>{git(r,'add','.');git(r,'commit','-m','fixture');const s=git(r,'rev-parse','HEAD');git(r,'update-ref','refs/remotes/origin/main',s);return s;};
 try{
 for(const r of [prod,source]){fs.mkdirSync(r);git(r,'init');git(r,'config','user.name','test');git(r,'config','user.email','test@example.com');}
 const a=require('./fixtures/feed-import-dec18-006.json');
 write(prod,'data/games.json',a.games);write(prod,'data/posts/2026-12.json',a.monthPosts);write(prod,'data/posts/monitor-listing-index.json',a.history);
 const catalogSha=commit(prod);
 const master={...a.master,catalog_sha:catalogSha};write(source,'masters/products.json',master);const masterSha=commit(source);
 const feed={...a.feed,catalog_sha:catalogSha,master_sha:masterSha};const file='feeds/2026/12/2026-12-18.json';write(source,file,feed);
 const pointer=Object.fromEntries(['schema_version','run_id','revision','business_date','status','completed_at'].map(k=>[k,feed[k]]));write(source,'latest.json',{...pointer,feed_path:file});const feedCommit=commit(source);
 const args={prod,source,date:a.date,feedCommit,now:new Date('2026-12-18T22:00:00+09:00')};
 assert.equal(preflight(args).result.priceUpdateReady,true);
 const comic={id:'2026-12-18-test-comic',date:'2026-12-18',title:'test comic',entries:[]};
 write(prod,'data/posts/2026-12.json',[comic,...a.monthPosts]);const current=commit(prod);
 const r=preflight(args);assert.equal(r.input.currentCatalogSha,current);assert.ok(r.result.monthPosts.some(x=>x.id===comic.id));
 const plan=preparePublicationPlan(r.input,{currentCatalogSha:current,currentFeedSha:feedCommit,feedCommit,allowPartialDiscovery:true});assert.equal(plan.expectedParent,current);
 write(prod,'data/games.json',[]);commit(prod);assert.throws(()=>preflight(args),/catalog games changed/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
