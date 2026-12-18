'use strict';
// Explicit offline dry-run only. Never modifies canonical files.
const fs=require('node:fs'),path=require('node:path');
const {prepareFeedImport}=require('./prepare-feed-import.cjs');
function run(input,output){
 const a=JSON.parse(fs.readFileSync(input,'utf8'));
 const r=prepareFeedImport({...a,allowCatalogMismatchForDryRun:true});
 const report={mode:'dry-run',publicationAuthorized:false,catalogMismatch:r.catalogMismatch,countMatches:r.countMatches,priceUpdateReady:r.priceUpdateReady,priceCoverageComplete:r.priceCoverageComplete,discoveryCoverageComplete:r.discoveryCoverageComplete,observationCount:r.observationCount,gameChanges:r.gameChanges,articleChanged:r.articleChanged,published:r.published,notifications:r.notifications,unavailable:r.unavailable,held:r.held,missing:r.missing,issues:r.issues,tagWarnings:r.tagWarnings,memberOffers:r.memberOffers,memberDecisions:r.memberDecisions};
 // New directory only: no overwrite of existing data or previous output.
 fs.mkdirSync(output);
 for(const [name,value] of Object.entries({'games.preview.json':r.games,'posts.preview.json':r.monthPosts,'report.json':report}))fs.writeFileSync(path.join(output,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
 return report;
}
if(require.main===module){try{if(process.argv.length!==4)throw Error('Usage: node scripts/run-feed-dry-run.cjs INPUT.json NEW_OUTPUT_DIRECTORY');const r=run(process.argv[2],process.argv[3]);console.log(JSON.stringify({observationCount:r.observationCount,gameChanges:r.gameChanges,published:r.published.length,held:r.held.length,issues:r.issues.length,memberOffers:r.memberOffers.length,publicationAuthorized:false}));}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={run};
