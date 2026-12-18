'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareFeedImport}=require('./prepare-feed-import.cjs');
const a=require('./fixtures/feed-import-dec18.json');
test('real corrected observations: strict rejection, explicit dry run and replay',()=>{assert.throws(()=>prepareFeedImport(a),/SHA mismatch/);const r=prepareFeedImport({...a,allowCatalogMismatchForDryRun:true});assert.equal(r.observationCount,3);assert.equal(r.eligibleForAutomaticPublication,false);assert.equal(r.catalogMismatch,true);for(const x of a.feed.offers){const o=r.games.find(g=>g.id===x.game_id).offers.find(o=>o.platform==='Steam');assert.equal(o.price,x.pricing.current_price);assert.equal(o.saleEnd,null)}const s=prepareFeedImport({...a,allowCatalogMismatchForDryRun:true,games:r.games,monthPosts:r.monthPosts});assert.equal(s.gameChanges,0);assert.equal(s.articleChanged,false)});

const full=require('./fixtures/feed-import-dec18-four-stores.json');
test('real four-store partial feed: safe replay',()=>{const r=prepareFeedImport({...full,allowCatalogMismatchForDryRun:true});assert.equal(r.eligibleForAutomaticPublication,false);assert.equal(full.feed.offers.length,109);assert.equal(new Set(full.feed.offers.map(x=>x.store)).size,4);assert.ok(r.observationCount>0);assert.equal(r.games.length,full.games.length);for(const g of full.games){const next=r.games.find(x=>x.id===g.id);for(const o of g.offers)assert.ok(next.offers.some(x=>x.platform===o.platform))}const s=prepareFeedImport({...full,allowCatalogMismatchForDryRun:true,games:r.games,monthPosts:r.monthPosts});assert.equal(s.gameChanges,0);assert.equal(s.articleChanged,false);console.log(JSON.stringify({observations:r.observationCount,held:r.held,missing:r.missing.length,issues:r.issues,gameChanges:r.gameChanges,published:r.published.length,notifications:r.notifications.length}));});

test('four-store replay preserves all five member observations separately',()=>{const r=prepareFeedImport(full);assert.equal(r.memberOffers.length,5);assert.equal(r.countMatches,true);assert.equal(r.eligibleForAutomaticPublication,false)});

test('real general sales retain priority over five member discounts',()=>{const r=prepareFeedImport(full);assert.equal(r.memberDecisions.length,5);assert.ok(r.memberDecisions.every(x=>x.decision==='general-sale-priority'));for(const m of r.memberOffers){const o=r.games.find(g=>g.id===m.gameId).offers.find(o=>o.platform==='PS');assert.equal(o.memberOnly,false)}});

test('price and discovery coverage are reported independently for real partial feed',()=>{const r=prepareFeedImport(full);assert.equal(r.priceCoverageComplete,true);assert.equal(r.discoveryCoverageComplete,false);assert.equal(r.eligibleForAutomaticPublication,false)});

test('partial discovery does not block price readiness solely by status',()=>{const r=prepareFeedImport(full);assert.equal(r.priceUpdateReady,r.priceCoverageComplete&&r.held.length===0&&r.memberOffers.length===r.memberDecisions.length&&r.issues.length===0&&r.tagWarnings.length===0);assert.equal(r.eligibleForAutomaticPublication,false)});
