'use strict';
const {execFileSync}=require('node:child_process');
const {assemble}=require('./assemble-feed-input.cjs');
const {prepareFeedImport}=require('./prepare-feed-import.cjs');
function head(repo,ref){return execFileSync('git',['-C',repo,'rev-parse','--verify',ref],{encoding:'utf8'}).trim()}
function preflight({prod,source,date,feedCommit,now=new Date()}){
 const a=assemble(prod,source,feedCommit,date);
 if(head(prod,'refs/remotes/origin/main')!==a.catalogSha)throw Error('production head changed; rebase input required');
 if(head(source,'refs/remotes/origin/main')!==feedCommit)throw Error('feed head changed; reassemble input');
 const end=Date.parse(a.feed.completed_at),start=Date.parse(a.feed.started_at);
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>end||end>now.getTime()||now.getTime()-end>24*3600000||new Date(end+32400000).toISOString().slice(0,10)!==date||new Date(now.getTime()+32400000).toISOString().slice(0,10)!==date)throw Error('stale or invalid feed timing');
 const result=prepareFeedImport(a);
 return {input:a,result,publicationAuthorized:false};
}
module.exports={preflight};
