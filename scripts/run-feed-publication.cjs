'use strict';
const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const {preflight}=require('./feed-preflight.cjs');
const {preparePublicationPlan}=require('./prepare-feed-publication.cjs');
const {commitPlan}=require('./commit-feed-plan.cjs');
const git=(repo,...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trim();
if(require.main===module){
 const [prod,source,date,mode,output]=process.argv.slice(2);
 if(!['preview','commit'].includes(mode)||!output)throw Error('invalid arguments');
 if(mode==='commit'&&process.env.FEED_TRIAL_PATH)throw Error('trial feed cannot publish');
 const feedCommit=git(source,'rev-parse','HEAD');
 const {input,result}=preflight({prod,source,date,feedCommit});
 fs.writeFileSync(output,JSON.stringify(input),{flag:'wx'});
 execFileSync('python',['scripts/validate-feed-input.py',output],{stdio:'inherit'});
 const plan=preparePublicationPlan(input,{currentCatalogSha:git(prod,'rev-parse','refs/remotes/origin/main'),currentFeedSha:git(source,'rev-parse','refs/remotes/origin/main'),feedCommit,allowPartialDiscovery:true});
 console.log(JSON.stringify({mode,feedCommit,files:plan.files.map(f=>f.path),observations:result.observationCount,discoveryCoverageComplete:result.discoveryCoverageComplete,notifications:plan.notifications.length,candidateCount:(input.feed.new_game_candidates||[]).length}));
 if(mode==='commit')console.log('local commit:',commitPlan(prod,plan));
}
