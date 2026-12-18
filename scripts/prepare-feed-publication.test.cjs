'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {preparePublicationPlan}=require('./prepare-feed-publication.cjs');
const fixture=require('./fixtures/feed-import-dec18-four-stores.json');
const sha='a'.repeat(40);
test('publication plan rejects stale catalog or feed heads',()=>{assert.throws(()=>preparePublicationPlan(fixture,{currentCatalogSha:'b'.repeat(40),currentFeedSha:sha,feedCommit:sha}),/catalog head mismatch/);assert.throws(()=>preparePublicationPlan(fixture,{currentCatalogSha:fixture.catalogSha,currentFeedSha:'b'.repeat(40),feedCommit:sha}),/feed head mismatch/)});
test('partial discovery is never implicitly authorized',()=>{assert.throws(()=>preparePublicationPlan(fixture,{currentCatalogSha:fixture.catalogSha,currentFeedSha:sha,feedCommit:sha}),/discovery incomplete|price update not ready/)});
