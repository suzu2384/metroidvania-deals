'use strict';
// Prepare a commit plan only. No repository writes, network, or push.
const {prepareFeedImport}=require('./prepare-feed-import.cjs');
function preparePublicationPlan(input,{currentCatalogSha,currentFeedSha,feedCommit,allowPartialDiscovery=false}={}){
 if(!/^[a-f0-9]{40}$/.test(feedCommit||'')||currentFeedSha!==feedCommit)throw Error('feed head mismatch');
 if(currentCatalogSha!==(input.currentCatalogSha||input.catalogSha))throw Error('catalog head mismatch');
 const r=prepareFeedImport({...input,allowCatalogMismatchForDryRun:false});
 if(!r.priceUpdateReady){
  const heldReasons={};for(const h of r.held)heldReasons[h.reason]=(heldReasons[h.reason]||0)+1;
  throw Error('price update not ready: '+JSON.stringify({priceCoverageComplete:r.priceCoverageComplete,countMatches:r.countMatches,catalogMismatch:r.catalogMismatch,missing:r.missing.length,heldReasons,memberOffers:r.memberOffers.length,memberDecisions:r.memberDecisions.length,issues:r.issues.length,tagWarnings:r.tagWarnings.length}));
 }
 if(!r.discoveryCoverageComplete&&!allowPartialDiscovery)throw Error('discovery incomplete');
 if(r.discoveryCoverageComplete&&!r.eligibleForAutomaticPublication)throw Error('publication gate rejected');
 const files=[];
 if(r.gameChanges>0)files.push({path:'data/games.json',content:JSON.stringify(r.games,null,2)+'\n'});
 if(r.articleChanged)files.push({path:'data/posts/'+input.date.slice(0,7)+'.json',content:JSON.stringify(r.monthPosts,null,2)+'\n'});
 return {expectedParent:currentCatalogSha,feedCommit,date:input.date,files,discoveryCoverageComplete:r.discoveryCoverageComplete,notifications:r.notifications,publicationAuthorized:false};
}
module.exports={preparePublicationPlan};
