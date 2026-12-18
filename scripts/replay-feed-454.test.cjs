'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareFeedImport}=require('./prepare-feed-import.cjs');
const a=require('./fixtures/feed-import-dec18-454.json');
test('454 product replay: all keys match and unavailable is not a failed check',()=>{const r=prepareFeedImport(a);assert.equal(a.feed.offers.length,454);assert.equal(r.missing.length,0);assert.equal(r.countMatches,true);assert.equal(r.priceCoverageComplete,true);assert.equal(r.unavailable.length,1);assert.equal(r.discoveryCoverageComplete,false);assert.equal(r.eligibleForAutomaticPublication,false);console.log(JSON.stringify({observations:r.observationCount,held:r.held,issues:r.issues,tagWarnings:r.tagWarnings,memberDecisions:r.memberDecisions,priceUpdateReady:r.priceUpdateReady,gameChanges:r.gameChanges}));});
