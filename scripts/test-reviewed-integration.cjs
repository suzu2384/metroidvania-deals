'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'meva-review-')),source=path.join(root,'feed'),work=path.join(root,'work');
const date=new Date(Date.now()+32400000).toISOString().slice(0,10);
const git=(...a)=>execFileSync('git',['-C',source,...a],{encoding:'utf8'}).trim();
const write=(base,p,v)=>{const dest=path.join(base,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(v));};
try{
 fs.mkdirSync(source);fs.mkdirSync(work);git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');
 const games=require('../data/games.json'),taxonomy=require('../data/taxonomy.json');
 const tag=games.flatMap(g=>g.tags).find(t=>taxonomy.tags.some(x=>x.label===t&&x.status!=='legacy'));
 const doc=structuredClone(require('./feed-contract/reviewed-example.json'));
 const c=doc.candidates[0];doc.business_date=date;doc.reviewed_at=new Date().toISOString();doc.candidates=[c];c.tags=[tag];c.products[0].product_id='999999999';c.products[0].store_url='https://store.steampowered.com/app/999999999/';delete c.products[0].price_observation_ref;c.source.first_seen=doc.reviewed_at;c.source.discovery_files=['candidates/'+date+'-steam-candidates.json'];
 write(source,'masters/products.json',{products:[]});write(source,'candidates/reviewed/'+date+'-reviewed.json',doc);git('add','.');git('commit','-m','fixture');
 write(work,'data/games.json',games);write(work,'data/posts/monitor-listing-index.json',{schemaVersion:1,entries:[]});
 const cli=path.resolve(__dirname,'run-reviewed-candidates.cjs');
 const run=()=>execFileSync(process.execPath,[cli,source,date,'commit'],{cwd:work,stdio:'inherit'});
 run();const output=fs.readFileSync(path.join(work,'data/games.json'),'utf8');assert.equal(JSON.parse(output).length,games.length+1);assert.equal(JSON.parse(fs.readFileSync(path.join(work,'data/reviewed-products.json'))).length,1);
 run();assert.equal(fs.readFileSync(path.join(work,'data/games.json'),'utf8'),output);
 console.log('Integration passed');
}finally{fs.rmSync(root,{recursive:true,force:true});}
