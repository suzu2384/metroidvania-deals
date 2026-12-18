'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareFeedImport}=require('./prepare-feed-import.cjs');
const a=require('./fixtures/feed-import-dec18.json');
test('real corrected observations: strict rejection, explicit dry run and replay',()=>{assert.throws(()=>prepareFeedImport(a),/SHA mismatch/);const r=prepareFeedImport({...a,allowCatalogMismatchForDryRun:true});assert.equal(r.observationCount,3);assert.equal(r.eligibleForAutomaticPublication,false);assert.equal(r.catalogMismatch,true);for(const x of a.feed.offers){const o=r.games.find(g=>g.id===x.game_id).offers.find(o=>o.platform==='Steam');assert.equal(o.price,x.pricing.current_price);assert.equal(o.saleEnd,null)}const s=prepareFeedImport({...a,allowCatalogMismatchForDryRun:true,games:r.games,monthPosts:r.monthPosts});assert.equal(s.gameChanges,0);assert.equal(s.articleChanged,false)});
