'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {prepareReviewed}=require('./prepare-reviewed-candidates.cjs');
const [source,date,mode]=process.argv.slice(2);
if(!source||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!['preview','commit'].includes(mode))throw Error('usage: SOURCE DATE preview|commit');
const git=(...a)=>execFileSync('git',['-C',source,...a],{encoding:'utf8',maxBuffer:64*1024*1024}).trim();
const head=git('rev-parse','HEAD');
const read=(sha,p)=>JSON.parse(git('show',sha+':'+p));
const paths=git('ls-tree','-r','--name-only',head,'--','candidates/reviewed').split('\n').filter(p=>/^candidates\/reviewed\/\d{4}-\d{2}-\d{2}-reviewed\.json$/.test(p));
if(!paths.length){console.log('No reviewed candidates');process.exit(0);}
// Validate the exact pinned checkout using the contract validator.
execFileSync('python3',['-c', 'import json,sys,jsonschema; s=json.load(open(sys.argv[1])); v=jsonschema.Draft202012Validator(s,format_checker=jsonschema.FormatChecker()); [v.validate(json.load(open(p))) for p in sys.argv[2:]]',path.join(__dirname,'feed-contract/reviewed-candidates.schema.json'),...paths.map(p=>path.join(source,p))],{stdio:'inherit'});
const reviews=paths.map(p=>{const d=read(head,p);if(!p.endsWith('/'+d.business_date+'-reviewed.json'))throw Error('review filename mismatch');return d;});
const month='data/posts/'+date.slice(0,7)+'.json';
const load=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const games=load('data/games.json'),monthPosts=fs.existsSync(month)?load(month):[];
const registryPath='data/reviewed-products.json';
const registeredProducts=fs.existsSync(registryPath)?load(registryPath):[];
const result=prepareReviewed({registeredProducts,games,monthPosts,history:load('data/posts/monitor-listing-index.json'),date,now:new Date().toISOString(),reviews,master:read(head,'masters/products.json'),readObservation(ref,p){
 if(!/^[a-f0-9]{40}$/.test(ref.source_commit_sha)||!/^candidates\/\d{4}-\d{2}-\d{2}-(steam|nintendo|playstation|xbox)-candidates\.json$/.test(ref.source_file))throw Error('invalid reference');
 git('merge-base','--is-ancestor',ref.source_commit_sha,head);
 const rows=read(ref.source_commit_sha,ref.source_file).candidates.filter(x=>x.store===p.store&&x.product_id===p.product_id&&x.observed_at===ref.observed_at);
 if(rows.length!==1)throw Error('ambiguous observation');return rows[0];
}});
console.log(JSON.stringify({applied:result.applied,issues:result.issues,priceWarnings:result.priceWarnings}));
if(mode==='commit'){
 if(JSON.stringify(registeredProducts)!==JSON.stringify(result.registeredProducts))fs.writeFileSync(registryPath,JSON.stringify(result.registeredProducts,null,2)+'\n');
 if(JSON.stringify(games)!==JSON.stringify(result.games))fs.writeFileSync('data/games.json',JSON.stringify(result.games,null,2)+'\n');
 if(JSON.stringify(monthPosts)!==JSON.stringify(result.monthPosts))fs.writeFileSync(month,JSON.stringify(result.monthPosts,null,2)+'\n');
}
if(result.issues.length)process.exitCode=2;
