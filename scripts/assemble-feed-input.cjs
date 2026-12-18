'use strict';
// Read exact commits from already authenticated local clones; no network or credentials.
const {execFileSync}=require('node:child_process'),fs=require('node:fs');
const sha=x=>{if(!/^[0-9a-f]{40}$/.test(x))throw Error('invalid SHA');return x};
function read(repo,ref,file){return JSON.parse(execFileSync('git',['-C',repo,'show',sha(ref)+':'+file],{encoding:'utf8',maxBuffer:64*1024*1024}));}
function optionalMonth(repo,ref,file){const exists=execFileSync('git',['-C',repo,'ls-tree','--name-only',sha(ref),'--',file],{encoding:'utf8'}).trim();return exists?read(repo,ref,file):[];}
function assemble(prod,source,feedCommit,date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('invalid date');
 let pointer=read(source,feedCommit,'latest.json');
 const file='feeds/'+date.slice(0,4)+'/'+date.slice(5,7)+'/'+date+'.json';
 if(pointer.business_date!==date||!['complete','partial'].includes(pointer.status)||pointer.feed_path!==file)throw Error('no usable feed for requested date');
 let feed=read(source,feedCommit,file);
 // A trial retry is never selected implicitly. Explicit revision is preview-only.
 const trial=process.env.FEED_TRIAL_PATH;
 if(trial){
  if(!new RegExp('^attempts/'+date+'/[0-9-]+\\.json
 for(const k of ['schema_version','run_id','revision','business_date','status','completed_at'])if(pointer[k]!==feed[k])throw Error('pointer mismatch '+k);
 const catalogSha=sha(feed.catalog_sha),masterSha=sha(feed.master_sha);
 const master=read(source,masterSha,'masters/products.json');
 if(master.catalog_sha!==catalogSha)throw Error('master catalog mismatch');
 return {feed,master,catalogSha,masterSha,date,games:read(prod,catalogSha,'data/games.json'),monthPosts:optionalMonth(prod,catalogSha,'data/posts/'+date.slice(0,7)+'.json'),history:read(prod,catalogSha,'data/posts/monitor-listing-index.json')};
}
if(require.main===module){try{if(process.argv.length!==7)throw Error('Usage: node scripts/assemble-feed-input.cjs PROD_CLONE FEED_CLONE FEED_SHA DATE NEW_INPUT.json');fs.writeFileSync(process.argv[6],JSON.stringify(assemble(...process.argv.slice(2,6)),null,2)+'\n',{flag:'wx'});}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={assemble,read,optionalMonth};
).test(trial))throw Error('invalid trial path');
  feed=read(source,feedCommit,trial);
  if(feed.business_date!==date||!['complete','partial'].includes(feed.status))throw Error('invalid trial feed');
  pointer=feed;
 }
 for(const k of ['schema_version','run_id','revision','business_date','status','completed_at'])if(pointer[k]!==feed[k])throw Error('pointer mismatch '+k);
 const catalogSha=sha(feed.catalog_sha),masterSha=sha(feed.master_sha);
 const master=read(source,masterSha,'masters/products.json');
 if(master.catalog_sha!==catalogSha)throw Error('master catalog mismatch');
 return {feed,master,catalogSha,masterSha,date,games:read(prod,catalogSha,'data/games.json'),monthPosts:optionalMonth(prod,catalogSha,'data/posts/'+date.slice(0,7)+'.json'),history:read(prod,catalogSha,'data/posts/monitor-listing-index.json')};
}
if(require.main===module){try{if(process.argv.length!==7)throw Error('Usage: node scripts/assemble-feed-input.cjs PROD_CLONE FEED_CLONE FEED_SHA DATE NEW_INPUT.json');fs.writeFileSync(process.argv[6],JSON.stringify(assemble(...process.argv.slice(2,6)),null,2)+'\n',{flag:'wx'});}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={assemble,read,optionalMonth};
