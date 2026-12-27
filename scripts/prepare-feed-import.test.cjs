'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareFeedImport}=require('./prepare-feed-import.cjs');
const date='2026-12-18',sha='a'.repeat(40),ms='b'.repeat(40),url='https://store.steampowered.com/app/123/';
function fixture(){
 const p={store:'steam',product_id:'123',game_id:'test-game',catalog_status:'registered',product_type:'base_game',store_url:url,enabled:true};
 const x={...p,sale_status:'on_sale',pricing:{current_price:500,regular_price:1000,discount_percent:50},sale_start:{precision:'unknown',value:null},sale_end:{precision:'date',value:'2027-01-05'},observed_at:date+'T07:00:00+09:00'};
 return {date,catalogSha:sha,masterSha:ms,master:{schema_version:'1.0.0',catalog_sha:sha,products:[p]},feed:{schema_version:'1.0.0',catalog_sha:sha,master_sha:ms,business_date:date,region:'JP',currency:'JPY',status:'partial',offers:[x],stores:[]},games:[{id:'test-game',title:'Test',description:'Test',offers:[]}],monthPosts:[],history:{schemaVersion:1,entries:[]}};
}
test('partial dry run, date precision and 50% notification',()=>{const a=fixture(),r=prepareFeedImport(a);assert.equal(r.eligibleForAutomaticPublication,false);assert.equal(r.games[0].offers[0].saleEnd,null);assert.equal(r.notifications.length,1);assert.equal(a.games[0].offers.length,0)});
test('repeat is idempotent',()=>{const a=fixture(),r=prepareFeedImport(a),s=prepareFeedImport({...a,games:r.games,monthPosts:r.monthPosts});assert.equal(s.gameChanges,0);assert.equal(s.articleChanged,false);assert.deepEqual(s.monthPosts,r.monthPosts)});
test('failed observation preserves old price',()=>{const a=fixture(),r=prepareFeedImport(a);a.games=r.games;a.feed.offers[0].sale_status='check_failed';a.feed.offers[0].pricing=null;const s=prepareFeedImport(a);assert.deepEqual(s.games,r.games);assert.equal(s.held.length,1)});
test('reject mismatched catalog SHA',()=>{const a=fixture();a.master.catalog_sha='c'.repeat(40);assert.throws(()=>prepareFeedImport(a),/SHA mismatch/)});
test('reject duplicate and invalid URL',()=>{const a=fixture();a.feed.offers.push(a.feed.offers[0]);assert.throws(()=>prepareFeedImport(a),/duplicate/);a.feed.offers.pop();a.feed.offers[0].store_url='https://example.com/app/123/';assert.throws(()=>prepareFeedImport(a),/URL/)});
test('complete label alone cannot publish',()=>{const a=fixture();a.feed.status='complete';assert.equal(prepareFeedImport(a).eligibleForAutomaticPublication,false)});

test('explicit mismatch dry run never publishes',()=>{const a=fixture();a.master.catalog_sha='c'.repeat(40);a.allowCatalogMismatchForDryRun=true;const r=prepareFeedImport(a);assert.equal(r.catalogMismatch,true);assert.equal(r.eligibleForAutomaticPublication,false);assert.equal(r.observationCount,1)});

test('member price retained separately and cannot silently publish',()=>{const a=fixture();a.feed.offers[0].member_pricing=[{membership:'PS Plus',pricing:{current_price:300,regular_price:1000,discount_percent:70},sale_start:{precision:'unknown',value:null},sale_end:{precision:'unknown',value:null}}];const r=prepareFeedImport(a);assert.equal(r.memberOffers.length,1);assert.equal(r.memberOffers[0].pricing.current_price,300);assert.equal(r.games[0].offers[0].price,500);assert.equal(r.eligibleForAutomaticPublication,false)});

test('reviewed Constance JP PS product correction preserves general sale priority; unrelated URLs remain held',()=>{
 const oldUrl='https://store.playstation.com/ja-jp/product/HP3332-PPSA32463_00-0156778551550613';
 const productId='UB0202-PPSA29415_00-0084472210136540';
 const newUrl='https://store.playstation.com/ja-jp/product/'+productId;
 const a=fixture(),p=a.master.products[0],x=a.feed.offers[0];
 Object.assign(p,{store:'playstation',product_id:productId,game_id:'constance',store_url:newUrl});
 Object.assign(x,p,{sale_end:{precision:'datetime',value:'2027-01-08T23:59:00+09:00'},member_pricing:[{membership:'PlayStation Plus',pricing:{current_price:400,regular_price:1000,discount_percent:60},sale_start:{precision:'unknown',value:null},sale_end:{precision:'datetime',value:'2027-01-08T23:59:00+09:00'}}]});
 Object.assign(a.games[0],{id:'constance',title:'Constance',offers:[{platform:'PS',url:oldUrl,price:500,regular:1000,discount:50,memberOnly:false,saleEnd:null,checkedAt:'2026-12-17T07:00:00+09:00'}]});
 const r=prepareFeedImport(a);
 assert.deepEqual(r.held,[]);assert.deepEqual(r.issues,[]);assert.equal(r.games[0].offers[0].url,newUrl);assert.equal(r.games[0].offers[0].price,500);assert.equal(r.memberDecisions[0].decision,'general-sale-priority');
 a.games[0].offers[0].url='https://store.playstation.com/ja-jp/product/OTHER';
 const rejected=prepareFeedImport(a);assert.equal(rejected.held.length,1);assert.equal(rejected.priceUpdateReady,false);assert.equal(rejected.games[0].offers[0].url,a.games[0].offers[0].url);
});
