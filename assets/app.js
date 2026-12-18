'use strict';
const app=document.querySelector('#app');
const platforms=['Switch','PS','Steam','Xbox'];
const money=n=>new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY'}).format(n);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const {pct,currentOffer,aggregate:aggregatePrices}=MevaPricing;
const expired=o=>MevaPricing.expired(o);
const active=o=>MevaPricing.active(o);
const heat=o=>pct(o)>=90?'heat-90':pct(o)>=75?'heat-75':pct(o)>=50?'heat-50':'heat-10';
const jpTime=s=>s?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s)):'不明';
const storeLink=o=>typeof o.url==='string'&&/^https:\/\/(store-jp\.nintendo\.com|store\.steampowered\.com|store\.playstation\.com|(?:www\.)?xbox\.com|(?:www\.)?microsoft\.com)\//.test(o.url)?'<a class="store-link" href="'+esc(o.url)+'" target="_blank" rel="noopener noreferrer">公式ストア ↗</a>':'';
const defaultGames=()=>({q:'',platform:'all',discount:'0',max:'',tags:[],tagMode:'and',sale:false,favoriteOnly:false,hideOwned:false,generalOnly:false,historyLow:false,endingSoon:false,minSavings:'',sort:'discount',direction:'desc'});
const gameState=defaultGames();
const gameSorts=['discount','price','savings','newest','title','saleStart','saleEnd'];
const discountOptions=['0','10','20','30','40','50','60','70','75','80','90'];
const maxOptions=['','500','1000','1500','2000','3000','5000'];
const savingsOptions=['','500','1000','1500','2000','3000','5000'];
function listHash(page){
  const params=new URLSearchParams();
  const s=page==='games'?gameState:blogState;
  if(s.q.trim())params.set('q',s.q.trim());
  if(page==='games'){
    if(s.platform!=='all')params.set('platform',s.platform);
    if(s.discount!=='0')params.set('discount',s.discount);
    if(s.max)params.set('max',s.max);
    if(s.minSavings)params.set('minSavings',s.minSavings);
    if(s.tags.length){for(const t of s.tags)params.append('tags',t);if(s.tagMode==='or')params.set('tagMode','or');}
    for(const key of ['sale','favoriteOnly','hideOwned','generalOnly','historyLow','endingSoon'])if(s[key])params.set(key,'1');
    if(s.sort!=='discount')params.set('sort',s.sort);
    if(s.direction!=='desc')params.set('direction',s.direction);
  }else if(s.tag)params.set('tag',s.tag);
  const query=params.toString();
  return '#'+page+(query?'?'+query:'');
}
function restoreListState(page,query){
  const p=new URLSearchParams(query||'');
  if(page==='games'){
    const s=defaultGames(),knownTags=new Set(games.flatMap(g=>[...g.tags,...(g.legacyTags||[])]));
    s.q=(p.get('q')||'').slice(0,500);
    if(['all',...platforms].includes(p.get('platform')))s.platform=p.get('platform');
    if(discountOptions.includes(p.get('discount')))s.discount=p.get('discount');
    if(maxOptions.includes(p.get('max')))s.max=p.get('max');
    if(savingsOptions.includes(p.get('minSavings')))s.minSavings=p.get('minSavings');
    s.tags=[...new Set(p.getAll('tags').flatMap(t=>t.split(',')))].filter(t=>knownTags.has(t));
    if(p.get('tagMode')==='or')s.tagMode='or';
    for(const k of ['sale','favoriteOnly','hideOwned','generalOnly','historyLow','endingSoon'])s[k]=p.get(k)==='1';
    if(gameSorts.includes(p.get('sort')))s.sort=p.get('sort');
    if(p.get('direction')==='asc')s.direction='asc';
    Object.assign(gameState,s);
  }else if(page==='blog'){
    const tag=p.get('tag')||'',q=(p.get('q')||'').slice(0,500);
    const next={q,tag:posts.some(p=>p.tags.includes(tag))?tag:''};
    if(next.q!==blogState.q||next.tag!==blogState.tag){blogLimit=12;blogScroll=0;}
    Object.assign(blogState,next);
  }
}
function syncListUrl(page){
  const current=location.hash.split('?')[0];
  if(current!=='#'+page&&!(page==='games'&&!current))return;
  const hash=listHash(page);
  if(location.hash!==hash)history.replaceState(history.state,'',hash);
  renderedBase=hash;
}
function copyListButton(page){
  return '<button type="button" class="list-copy" data-list-copy="'+page+'" title="絞り込み条件付きURLをコピー" aria-label="一覧の条件付きURLをコピー">URLコピー</button>';
}
document.addEventListener('click',async e=>{
  const b=e.target.closest?.('button[data-list-copy]');if(!b)return;
  const url=new URL(listHash(b.dataset.listCopy),location.href).href;
  try{await navigator.clipboard.writeText(url);b.textContent='コピー済み';setTimeout(()=>{if(b.isConnected)b.textContent='URLコピー';},1500);}
  catch{window.prompt('リンクをコピーしてください',url);}
});
const blogState={q:'',tag:''};
const personal=(()=>{try{return MevaLibrary.read(JSON.parse(localStorage.getItem('meva-library')||'{}'));}catch{return MevaLibrary.read();}})();
const ownedKey=MevaLibrary.key;
const isOwned=(id,p)=>personal.owned.has(ownedKey(id,p));
const savePersonal=()=>{try{localStorage.setItem('meva-library',JSON.stringify(MevaLibrary.serialize(personal)));return true;}catch{return false;}};
function saveLibraryOrWarn(){if(!savePersonal())window.alert('端末に保存できませんでした。この閲覧中のみ反映します。');}
const recordIndex=new Map(), lowIndex=new Map();
let lowStatus='idle';
function isHistoryLow(g,o){
  return (lowIndex.get(g.id)||[]).some(x=>x.platform===o.platform&&x.price===o.price&&x.checkedAt===o.checkedAt&&x.memberOnly===o.memberOnly);
}
function loadLowIndex(){
  if(lowStatus==='loading'||lowStatus==='ready')return;
  lowStatus='loading';
  fetchJson('./data/price-low-index.json').then(data=>{
    if(!data||Array.isArray(data)||typeof data!=='object')throw Error('Invalid price low index');
    lowIndex.clear();
    for(const [id,rows] of Object.entries(data))if(Array.isArray(rows))lowIndex.set(id,rows);
    lowStatus='ready';
  }).catch(e=>{lowStatus='error';console.warn('Price low index unavailable',e);}).finally(()=>{
    if(document.querySelector('#game-results')&&gameState.historyLow)gameRows();
  });
}
let recordRequest=null;
function loadRecordIndex(){
  if(!personal.favorites.size||recordRequest)return;
  recordRequest=fetchJson('./data/price-record-index.json').then(data=>{
    for(const [id,ps] of Object.entries(data))if(Array.isArray(ps))recordIndex.set(id,ps);
    if(document.querySelector('#game-results'))gameRows();
  }).catch(()=>{recordRequest=null;});
}
function favoriteButton(g){
  const on=personal.favorites.has(g.id);
  return '<button type="button" class="favorite-toggle" data-favorite="'+esc(g.id)+'" aria-pressed="'+on+'" aria-label="'+esc(g.title+(on?'のお気に入りを解除':'をお気に入りに登録'))+'" title="'+(on?'お気に入り解除':'お気に入り登録')+'">'+(on?'★':'☆')+'</button>';
}
function ownedControls(g){
  return '<fieldset class="owned-controls"><legend>購入済み機種</legend>'+platforms.map(p=>'<label><input type="checkbox" data-owned-id="'+esc(g.id)+'" data-owned-platform="'+esc(p)+'" '+(isOwned(g.id,p)?'checked':'')+'>'+esc(p)+'</label>').join('')+'</fieldset><p class="personal-note">お気に入り・購入状態はこの端末に保存されます。同期・通知はありません。フッターの設定からバックアップできます。</p>';
}
function coverPersonal(g){
  const owned=platforms.filter(p=>isOwned(g.id,p));
  const favorite=personal.favorites.has(g.id);
  const records=(recordIndex.get(g.id)||[]).some(p=>{const o=offer(g,p);return o&&active(o)&&!isOwned(g.id,p);});
  const urgent=g.offers.some(o=>!!urgentEnd(o)&&!isOwned(g.id,o.platform));
  return '<div class="cover-personal">'+favoriteButton(g)+(favorite&&(records||urgent)?'<span class="personal-alert" title="'+(records?'掲載履歴最安更新':'終了間近')+'">'+(records?'最安更新':'終了間近')+'</span>':'')+(owned.length?'<span class="owned-mark" title="購入済み：'+esc(owned.join('・'))+'">購入 '+owned.length+'/4</span>':'')+'</div>';
}
document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-favorite]');if(!b)return;
  const id=b.dataset.favorite,g=games.find(g=>g.id===id);if(!g)return;
  const inDialog=gameDialog.contains(b);
  if(personal.favorites.has(id))personal.favorites.delete(id);else personal.favorites.add(id);
  if(!savePersonal())window.alert('端末に保存できませんでした。この閲覧中のみ反映します。');
  if(document.querySelector('#game-results'))gameRows();
  document.querySelectorAll('[data-favorite]').forEach(x=>{if(x.dataset.favorite===id){const on=personal.favorites.has(id);x.textContent=on?'★':'☆';x.setAttribute('aria-pressed',String(on));x.setAttribute('aria-label',g.title+(on?'のお気に入りを解除':'をお気に入りに登録'));x.title=on?'お気に入り解除':'お気に入り登録';if(!inDialog&&!gameDialog.contains(x))x.focus({preventScroll:true});}});
  loadRecordIndex();
});
document.addEventListener('change',e=>{
  const x=e.target;if(!x.matches?.('input[data-owned-id][data-owned-platform]'))return;
  const id=x.dataset.ownedId,p=x.dataset.ownedPlatform;if(!games.some(g=>g.id===id)||!platforms.includes(p))return;
  const k=ownedKey(id,p);if(x.checked){personal.owned.add(k);}else personal.owned.delete(k);
  if(!savePersonal())window.alert('端末に保存できませんでした。この閲覧中のみ反映します。');
  if(document.querySelector('#game-results'))gameRows();
});
let gameFiltersOpen=false,blogFiltersOpen=false;
const filterToggle=(prefix,open)=>'<button type="button" class="filter-toggle" id="'+prefix+'-toggle" aria-controls="'+prefix+'-options" aria-expanded="'+open+'">絞り込み</button>';
function selectedConditions(prefix){
  if(prefix==='b')return blogState.tag?[blogState.tag]:[];
  const s=gameState;
  return [s.platform!=='all'?s.platform:'',s.discount!=='0'?s.discount+'%以上':'',s.max!==''?money(Number(s.max))+'以下':'',s.hideOwned?'購入済み除外':'',s.generalOnly?'一般価格のみ':'',s.historyLow?'掲載履歴最安':'',s.endingSoon?'48時間以内に終了':'',s.minSavings?money(Number(s.minSavings))+'以上値下げ':'',...s.tags.map((t,i)=>i===0&&s.tags.length>1?(s.tagMode==='and'?'AND: ':'OR: ')+t:t)].filter(Boolean);
}
function refreshFilterToggle(prefix){
  const conditions=selectedConditions(prefix),count=conditions.length;
  const button=document.querySelector('#'+prefix+'-toggle');
  if(button){button.textContent='絞り込み'+(count?' ('+count+')':'');button.classList.toggle('has-filters',count>0);}
  const summary=document.querySelector('#'+prefix+'-conditions');
  if(summary){
    summary.hidden=!count||(prefix==='g'?gameFiltersOpen:blogFiltersOpen);
    summary.innerHTML=conditions.map(t=>'<span class="tag">'+esc(t)+'</span>').join('');
    summary.title=conditions.join(' ／ ');
  }
}
function bindFilterToggle(prefix){
  const button=document.querySelector('#'+prefix+'-toggle'),panel=document.querySelector('#'+prefix+'-options');
  const form=panel.closest('form'),top=form.querySelector('.filter-top');
  const sticky=document.createElement('div');sticky.className='sticky-search';
  const summary=document.createElement('div');summary.id=prefix+'-conditions';summary.className='selected-conditions';summary.hidden=true;summary.setAttribute('aria-label','選択中の絞り込み条件');
  form.before(sticky);sticky.append(top,summary);
  top.querySelector('input').setAttribute('form',form.id);
  button.addEventListener('click',()=>{
    const open=panel.hidden;panel.hidden=!open;button.setAttribute('aria-expanded',String(open));
    if(prefix==='g')gameFiltersOpen=open;else blogFiltersOpen=open;
    refreshFilterToggle(prefix);
    if(open){
      const rect=panel.getBoundingClientRect(),height=sticky.getBoundingClientRect().height;
      if(rect.top<height||rect.top>window.innerHeight-height){
        window.scrollTo({top:Math.max(0,window.scrollY+rect.top-height-8),behavior:'instant'});
      }
    }
  });
  refreshFilterToggle(prefix);
}
let games=[],posts=[],taxonomy=null,gameProfiles={};
const postMonths=new Map();
let baseRenderToken=0;
async function fetchJson(url){const r=await fetch(url,{cache:'no-cache'});if(!r.ok)throw new Error(r.status);return r.json();}
function loadPostMonth(month){
  if(!/^\d{4}-\d{2}$/.test(month))return Promise.reject(new Error('Invalid article month'));
  if(!postMonths.has(month)){const request=fetchJson('./data/posts/'+month+'.json').then(data=>{if(!Array.isArray(data))throw new Error('Invalid articles');return data;}).catch(e=>{postMonths.delete(month);throw e;});postMonths.set(month,request);}
  return postMonths.get(month);
}
const unique=a=>[...new Set(a)].sort((a,b)=>a.localeCompare(b,'ja'));
const search=(query,...text)=>text.flat().join(' ').normalize('NFKC').toLowerCase().includes(query.trim().normalize('NFKC').toLowerCase());
const tags=ts=>'<div class="tags">'+ts.map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+'</div>';
const opts=(arr,value)=>arr.map(([k,label])=>'<option value="'+esc(k)+'"'+(String(k)===String(value)?' selected':'')+'>'+esc(label)+'</option>').join('');
const select=(id,label,items,value)=>'<div class="field"><label for="'+id+'">'+label+'</label><select id="'+id+'">'+opts(items,value)+'</select></div>';
const input=(id,value,placeholder)=>'<div class="field search"><label for="'+id+'">キーワード</label><input id="'+id+'" type="search" value="'+esc(value)+'" placeholder="'+placeholder+'"></div>';
const thumb=g=>{const id=g.igdbImageId;const image=!g.igdbDisabled&&typeof id==='string'&&/^[a-zA-Z0-9_-]+$/.test(id)?'<img class="thumb-image" src="https://images.igdb.com/igdb/image/upload/t_cover_big/'+esc(id)+'.jpg" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'';return '<div class="thumb" style="--thumb:'+esc(/^#[0-9a-f]{6}$/i.test(g.color)?g.color:'#578a89')+'" aria-hidden="true"><span class="thumb-symbol">'+esc(g.symbol||'◇')+'</span>'+image+'</div>';};
app.addEventListener('error',e=>{if(e.target.matches?.('.thumb-image'))e.target.remove();},true);
const price=(o,snapshot=false)=>{if(!o)return '<span class="unknown">未確認</span>';const ended=expired(o);return '<span class="price '+(active(o)?'sale':'')+'">'+money(o.price)+'</span>'+ (pct(o)>0?' <span class="discount '+heat(o)+'">−'+pct(o)+'%</span>':'')+(ended?'<span class="regular">'+(snapshot?'終了日時経過':'終了日時経過・前回価格')+'</span>':'')+(o.regular!=null&&pct(o)>0?'<span class="regular">通常 '+money(o.regular)+'</span>':'')+(o.saleEnd?'<span class="regular">〜 '+esc(jpTime(o.saleEnd))+'</span>':'')+(o.memberOnly?'<span class="regular">会員限定</span>':'')+storeLink(o);};
// 表示時だけ終了済みセールを登録済み通常価格に戻す。元データ・記事スナップショットは変更しない。
const offer=(g,p)=>currentOffer(g.offers.find(o=>o.platform===p));
const priceSummary=(g,now=Date.now())=>aggregatePrices(g.offers,gameState,p=>isOwned(g.id,p),now,o=>isHistoryLow(g,o));
const offers=g=>priceSummary(g).matching;
const best=g=>priceSummary(g).discount??0;
const cheapest=g=>priceSummary(g).price??Infinity;
const saleDateKey=(g,field)=>priceSummary(g)[field];
const firstSeen=new Map();
function buildFirstSeen(){
  firstSeen.clear();
  for(const p of posts)for(const id of p.games||[]){
    if(!firstSeen.has(id)||p.date<firstSeen.get(id))firstSeen.set(id,p.date);
  }
}
const savingsKey=g=>priceSummary(g).savings;
function compareGames(a,b){
  const title=(x,y)=>x.title.localeCompare(y.title,'ja')||x.id.localeCompare(y.id);
  const direction=gameState.direction==='asc'?1:-1;
  if(gameState.sort==='title')return direction*title(a,b);
  if(gameState.sort==='savings'||gameState.sort==='newest'){
    const value=g=>gameState.sort==='savings'?savingsKey(g):firstSeen.has(g.id)?Date.parse(firstSeen.get(g.id)):null;
    const av=value(a),bv=value(b);
    if(av===null||bv===null)return av===bv?title(a,b):av===null?1:-1;
    return direction*(av-bv)||title(a,b);
  }
  if(gameState.sort==='saleStart'||gameState.sort==='saleEnd'){
    const av=saleDateKey(a,gameState.sort),bv=saleDateKey(b,gameState.sort);
    if(av===null||bv===null)return av===bv?title(a,b):av===null?1:-1;
    return direction*(av-bv)||title(a,b);
  }
  const known=g=>priceSummary(g).hasKnown;
  const ak=known(a),bk=known(b);
  if(ak!==bk)return ak?-1:1;
  if(!ak)return title(a,b);
  const value=gameState.sort==='price'?cheapest:best;
  const diff=value(a)-value(b);
  return diff?direction*diff:title(a,b);
}
function filterGames(){return games.filter(g=>(!gameState.favoriteOnly||personal.favorites.has(g.id))&&search(gameState.q,g.title,g.igdbQuery,g.description,g.tags,...(gameProfiles[g.id]?.editions||[]).flatMap(e=>[e.developers||[],e.publishers||[]]).flat())&&(!gameState.tags.length||(gameState.tagMode==='and'?gameState.tags.every(t=>g.tags.includes(t)||g.legacyTags?.includes(t)):gameState.tags.some(t=>g.tags.includes(t)||g.legacyTags?.includes(t))))&&(offers(g).length>0||(!g.offers.length&&gameState.platform==='all'&&!MevaPricing.priceRequired(gameState)&&(!gameState.hideOwned||platforms.some(p=>!isOwned(g.id,p)))))).sort(compareGames);}
function sortControls(){return '<div class="sort-controls" role="group" aria-label="並び順"><label for="g-sort">並び順</label><select id="g-sort">'+opts([['discount','割引率'],['price','価格'],['savings','値下げ額'],['newest','新着'],['title','タイトル'],['saleStart','割引開始日'],['saleEnd','割引終了日']],gameState.sort)+'</select><div class="sort-direction" role="group" aria-label="並び順の方向"><button type="button" data-sort-direction="asc" aria-pressed="'+(gameState.direction==='asc')+'">↑ 昇順</button><button type="button" data-sort-direction="desc" aria-pressed="'+(gameState.direction==='desc')+'">↓ 降順</button></div></div>';}
function bindGameSort(){
  document.querySelector('#g-sort').addEventListener('change',e=>{gameState.sort=e.target.value;gameRows();});
  document.querySelectorAll('[data-sort-direction]').forEach(b=>b.addEventListener('click',()=>{
    gameState.direction=b.dataset.sortDirection;
    document.querySelectorAll('[data-sort-direction]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.sortDirection===gameState.direction)));
    gameRows();
  }));
}
function urgentEnd(o,now=Date.now()){
  if(!MevaPricing.endingSoon(o,now))return '';
  const end=Date.parse(o.saleEnd),remaining=end-now;
  if(!Number.isFinite(end)||remaining<=0||remaining>48*3600000)return '';
  const day=t=>Math.floor((t+9*3600000)/86400000);
  return day(end)===day(now)?'本日終了':day(end)===day(now)+1?'明日終了':'48h以内';
}
// Compare eligible prices only; general prices take precedence over membership prices.
const cheapestPlatforms=g=>priceSummary(g).cheapestPlatforms;
function cardOffer(g,p,summary=priceSummary(g)){
  const best=summary.cheapestPlatforms, constrained=gameState.platform!=='all'||gameState.hideOwned||MevaPricing.priceRequired(gameState);
  const matches=summary.matching.some(o=>o.platform===p);
  const o=offer(g,p),ended=o&&expired(o),urgent=urgentEnd(o),lowest=best.has(p);
  const status=o?(ended?'終了':active(o)?urgent||'−'+pct(o)+'%':''):'';
  const hint=o?(lowest?(o.memberOnly?'条件内の会員限定最安：':'条件内の一般価格最安：'):'')+(o.restoredRegular?'登録済み通常価格（終了日時経過）：':ended?'終了日時経過・前回価格：':'確認価格：')+money(o.price)+(active(o)?' ／ −'+pct(o)+'%':'')+(o.saleEnd?' ／ 終了 '+jpTime(o.saleEnd):'')+(o.memberOnly?' ／ 会員限定':''):'価格未確認';
  const rowClass=['card-offer',constrained&&!matches?'card-filtered-out':'',lowest?'card-lowest':'',!o||ended?'card-inactive':'',urgent?'card-ending':''].filter(Boolean).join(' ');
  const statusClass=['card-status',urgent?'card-urgent':o&&active(o)?'card-discount '+heat(o):'',o?.memberOnly?'card-member':''].filter(Boolean).join(' ');
  return '<div class="'+rowClass+'" data-platform="'+esc(p)+'" data-matches="'+matches+'" title="'+esc((constrained&&!matches?'絞り込み条件外 ／ ':'')+hint)+'"><span class="card-platform">'+esc(p)+'</span><span class="card-price '+(!o?'unknown':active(o)?'sale':'')+'">'+(o?money(o.price):'未確認')+'</span><span class="'+statusClass+'">'+esc(status)+(o?.memberOnly?'<small>会員</small>':'')+'</span></div>';
}
function gameRows(){syncListUrl('games');refreshFilterToggle('g');if(gameState.historyLow&&lowStatus!=='ready'){
  const list=document.querySelector('#game-results');document.querySelector('#game-count').textContent=lowStatus==='error'?'取得失敗':'読み込み中…';
  if(lowStatus==='error'){list.innerHTML='<div class="empty">掲載履歴最安のデータを取得できませんでした。<p><button type="button" class="secondary" id="retry-lows">再試行</button></p></div>';document.querySelector('#retry-lows').onclick=()=>{lowStatus='idle';gameRows();};}
  else{list.innerHTML='<div class="empty">掲載履歴最安のデータを読み込み中…</div>';loadLowIndex();}return;
}const filtered=filterGames();document.querySelector('#game-count').textContent=filtered.length+' / '+games.length+' 作品';const list=document.querySelector('#game-results');if(!filtered.length){
   if(!gameState.q.trim()&&(gameState.favoriteOnly||gameState.sale)){list.innerHTML='<div class="empty">条件に一致するゲームがありません。</div>';return;}
   const name=Math.random()<0.5?'vaal':'medi';
   list.innerHTML='<div class="empty mascot-search-zero"><img class="mascot-character" src="./assets/'+name+'-zero.webp?v=1.29.1" alt="" width="108" height="144" decoding="async"><div class="mascot-copy"><strong>条件に一致するゲームがありません。</strong><p>検索キーワードや絞り込み条件を変更して、もう一度お試しください。</p><button type="button" class="secondary" id="g-zero-reset">絞り込みをリセット</button></div></div>';
   const illustration=list.querySelector('.mascot-character');illustration.addEventListener('error',()=>illustration.remove(),{once:true});
   list.querySelector('#g-zero-reset').onclick=()=>document.querySelector('#g-reset').click();return;
 }
list.innerHTML='<div class="game-grid">'+filtered.map(g=>'<article class="game-card"><div class="game-cover-wrap"><a href="./games/'+encodeURIComponent(g.id)+'/" aria-label="'+esc(g.title)+'">'+thumb(g)+'</a>'+coverPersonal(g)+'</div><div class="card-body"><h3><a href="./games/'+encodeURIComponent(g.id)+'/" title="'+esc(g.title)+'">'+esc(g.title)+'</a></h3><div class="card-prices">'+platforms.map(p=>cardOffer(g,p)).join('')+'</div></div></article>').join('')+'</div>';
}

function groupedTags(selected=[]){
  const mode='games';
  const groups=MevaHome.tagGroups(games,taxonomy,selected);
  return '<div class="feature-groups" data-tag-groups="'+mode+'">'+groups.map(g=>{
    const selectedCount=g.tags.filter(t=>selected.includes(t.label)).length;
    const chips=g.tags.map(t=>'<label class="tag-choice" title="'+esc(t.criteria)+'"><input type="checkbox" name="g-tags" value="'+esc(t.label)+'" '+(selected.includes(t.label)?'checked':'')+'><span>'+esc(t.label)+' <small>'+t.count+'</small></span></label>').join('');
    const definitions=g.tags.map(t=>'<dt>'+esc(t.label)+(t.legacy?'（旧タグ）':'')+'</dt><dd>'+esc(t.criteria||'分類基準未登録')+'</dd>').join('');
    return '<details class="feature-group"' + (selectedCount?' open':'')+'><summary><span>'+esc(g.label)+'</span><small>'+g.tags.length+'種類'+(selectedCount?' · '+selectedCount+'選択':'')+'</small></summary><div class="feature-content"><div class="tag-options">'+chips+'</div><details class="feature-definitions"><summary>タグの説明</summary><dl>'+definitions+'</dl></details></div></details>';
  }).join('')+'</div><p class="tag-count-note">数字は登録作品数（全機種・全作品）です。</p>';
}
function syncTagGroupCounts(){
  document.querySelectorAll('[data-tag-groups="games"] .feature-group').forEach(g=>{
    const inputs=[...g.querySelectorAll('input[name="g-tags"]')],n=inputs.filter(x=>x.checked).length;
    g.querySelector('summary small').textContent=inputs.length+'種類'+(n?' · '+n+'選択':'');
  });
}

function gameTagFilter(){
  return '<fieldset class="multi-tags"><legend>特徴タグ</legend><div class="tag-filter-top"><span class="muted" id="g-tag-count">'+gameState.tags.length+'件選択中</span><div class="tag-mode" aria-label="タグの一致条件"><label><input type="radio" name="g-tag-mode" value="and" '+(gameState.tagMode==='and'?'checked':'')+'>すべて（AND）</label><label><input type="radio" name="g-tag-mode" value="or" '+(gameState.tagMode==='or'?'checked':'')+'>いずれか（OR）</label></div><button type="button" id="g-clear-tags" class="reset">タグ解除</button></div>'+groupedTags(gameState.tags)+'</fieldset>';
}
function renderGames(){app.innerHTML='<div class="section-head compact-head"><h1>ゲーム一覧</h1><span class="heading-mascot heading-mascot-medi" aria-hidden="true"></span><div class="compact-counts"><span id="game-count" class="muted" role="status"></span><span class="muted">セール中 <strong>'+games.filter(g=>priceSummary(g).hasActiveSale).length+'</strong></span></div></div><form class="filters compact-filters" id="game-filters"><div class="filter-top">'+input('g-q',gameState.q,'タイトル・特徴・開発元を検索')+filterToggle('g',gameFiltersOpen)+copyListButton('games')+'</div><div class="filter-options" id="g-options"'+(gameFiltersOpen?'':' hidden')+'>'+select('g-platform','機種',[['all','全機種'],...platforms.map(p=>[p,p])],gameState.platform)+select('g-discount','割引率',[['0','指定なし'],...[10,20,30,40,50,60,70,75,80,90].map(n=>[n,n+'%以上'])],gameState.discount)+select('g-max','価格上限',[['','指定なし'],...[500,1000,1500,2000,3000,5000].map(n=>[n,money(n)+'以下'])],gameState.max) +select('g-minSavings','値下げ額',[['','指定なし'],...savingsOptions.slice(1).map(n=>[n,money(Number(n))+'以上'])],gameState.minSavings)+'<fieldset class="sale-filter-group"><legend>価格・セール条件</legend>'+[['generalOnly','一般価格のみ（会員限定・条件不明を除外）'],['historyLow','掲載履歴最安（更新・同額）'],['endingSoon','48時間以内に終了']].map(([k,label])=>'<label class="check"><input id="g-'+k+'" type="checkbox" '+(gameState[k]?'checked':'')+'>'+label+'</label>').join('')+'<p class="note">掲載履歴最安は同じ機種・会員条件で過去の比較記録があるセールのみ。条件に合わない機種は薄く表示します。</p></fieldset>'+gameTagFilter()+'<label class="check"><input id="g-hideOwned" type="checkbox" '+(gameState.hideOwned?'checked':'')+'>購入済みを除外</label><button class="reset" type="button" id="g-reset">リセット</button></div></form><div class="list-quick" aria-label="よく使う絞り込み"><label class="check"><input id="g-sale" type="checkbox" '+(gameState.sale?'checked':'')+'>セール中のみ</label><label class="check"><input id="g-favoriteOnly" type="checkbox" '+(gameState.favoriteOnly?'checked':'')+'>お気に入りのみ</label></div>'+sortControls()+'<div id="game-results"></div><p class="note">※価格は各ストアの最終確認時点の情報です。リアルタイムの価格を保証するものではありません。「未確認」は非対応を意味しません。画像未取得の作品には代替アイコンを表示します。カードには価格・割引率の概要を表示します。終了日時や公式ストアなどは作品詳細で確認できます。終了日時を過ぎたセールは通常価格が登録済みならその価格に切り替え、未登録なら前回価格として表示します。</p>';
bindFilterToggle('g');document.querySelector('#game-filters').addEventListener('submit',e=>e.preventDefault());for(const k of ['q','platform','discount','max','sale','favoriteOnly','hideOwned','generalOnly','historyLow','endingSoon','minSavings']){const el=document.querySelector('#g-'+k);el.addEventListener(k==='q'?'input':'change',()=>{gameState[k]=el.type==='checkbox'?el.checked:el.value;gameRows();});}
const syncTags=()=>{gameState.tags=[...document.querySelectorAll('input[name="g-tags"]:checked')].map(el=>el.value);document.querySelector('#g-tag-count').textContent=gameState.tags.length+'件選択中';syncTagGroupCounts();gameRows();};
document.querySelectorAll('input[name="g-tags"]').forEach(el=>el.addEventListener('change',syncTags));
document.querySelectorAll('input[name="g-tag-mode"]').forEach(el=>el.addEventListener('change',()=>{if(el.checked){gameState.tagMode=el.value;gameRows();}}));
document.querySelector('#g-clear-tags').onclick=()=>{document.querySelectorAll('input[name="g-tags"]').forEach(el=>el.checked=false);syncTags();};
document.querySelector('#g-reset').onclick=()=>{Object.assign(gameState,{q:'',platform:'all',discount:'0',max:'',tags:[],tagMode:'and',sale:false,favoriteOnly:false,hideOwned:false,generalOnly:false,historyLow:false,endingSoon:false,minSavings:''});renderGames();};bindGameSort();gameRows();}
const map=()=>'<div class="map" aria-hidden="true">'+['001111011100','011111111110','111001100111','011111111110','001110011100'].join('').split('').map((s,i)=>'<i class="'+(s==='0'?'off':i===15||i===45?'special':'')+'"></i>').join('')+'</div>';
const searchMonths=new Map(),badgeMonths=new Map();
let blogLimit=12,blogScroll=0;
const articleAliases=p=>p.games.flatMap(id=>{const g=games.find(g=>g.id===id);return g?[g.title,g.igdbQuery]:[];});
let searchToken=0;
function loadSearchMonth(month){
  if(!/^\d{4}-\d{2}$/.test(month))return Promise.reject(new Error('Invalid search month'));
  if(!searchMonths.has(month)){
    const request=fetchJson('./data/posts/search/'+month+'.json').then(data=>{
      if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid search index');
      return data;
    }).catch(e=>{searchMonths.delete(month);throw e;});
    searchMonths.set(month,request);
  }
  return searchMonths.get(month);
}
function articleCover(p){
  if(p.articleType==='comic'&&p.coverImage){
    return '<a class="post-cover post-cover-games post-cover-comic" href="./articles/'+encodeURIComponent(p.id)+'/" aria-label="'+esc(p.title)+'"><span class="post-cover-art"><img class="post-comic-cover" src="./'+esc(p.coverImage)+'" alt="" width="600" height="300" loading="lazy" decoding="async"></span><span class="post-cover-label">4コマ漫画 / MEVA MANGA</span></a>';
  }
  const selected=(p.coverGameIds||[]).map(id=>games.find(g=>g.id===id)).filter(Boolean);
  const label=esc(p.tags[0]||'記事')+' / MEVA JOURNAL';
  return '<a class="post-cover'+(selected.length?' post-cover-games':'')+'" href="./articles/'+encodeURIComponent(p.id)+'/" aria-label="'+esc(p.title)+'">'+(selected.length?'<span class="post-cover-art">'+selected.map(g=>thumb(g)).join('')+'</span><span class="post-cover-label">'+label+'</span>':label)+'</a>';
}
async function blogRows(restore=false){
  syncListUrl('blog');refreshFilterToggle('b');
  const token=++searchToken,baseToken=baseRenderToken,target=document.querySelector('#post-results');
  const current=()=>token===searchToken&&baseToken===baseRenderToken&&document.querySelector('#post-results')===target;
  const q=blogState.q.trim(),tag=blogState.tag;
  const candidates=posts.filter(p=>!tag||p.tags.includes(tag));
  let list=candidates;
  if(q){
    const pending=candidates.filter(p=>!search(q,p.title,p.summary,p.tags,articleAliases(p)));
    const months=[...new Set(pending.map(p=>p.month))];
    if(months.length){
      document.querySelector('#post-count').textContent='検索中…';
      target.innerHTML='<div class="empty">記事を検索中…</div>';
      try{
        const indexes=new Map(await Promise.all(months.map(async m=>[m,await loadSearchMonth(m)])));
        if(!current())return;
        for(const p of pending)if(typeof indexes.get(p.month)?.[p.id]!=='string')throw Error('Missing search entry');
        list=candidates.filter(p=>search(q,p.title,p.summary,p.tags,articleAliases(p),indexes.get(p.month)?.[p.id]||''));
      }catch(e){
        if(!current())return;
        document.querySelector('#post-count').textContent='検索失敗';
        target.innerHTML='<div class="empty">検索データを取得できませんでした。<p><button type="button" class="secondary" id="retry-search">再試行</button></p></div>';
        document.querySelector('#retry-search').onclick=()=>{months.forEach(m=>searchMonths.delete(m));blogRows();};
        console.error(e);return;
      }
    }
  }
  if(!current())return;
  list=[...list].sort((a,b)=>b.date.localeCompare(a.date)||Number(Boolean(b.publishedAt))-Number(Boolean(a.publishedAt))||(b.publishedAt||'').localeCompare(a.publishedAt||'')||b.id.localeCompare(a.id));
  document.querySelector('#post-count').textContent=list.length+' 件';document.querySelector('#post-results').innerHTML=list.length?'<div class="posts">'+list.slice(0,blogLimit).map(p=>'<article class="post-card">'+articleCover(p)+'<div class="post-body"><time datetime="'+esc(p.date)+'">'+esc(p.date)+'</time><h3><a href="./articles/'+encodeURIComponent(p.id)+'/">'+esc(p.title)+'</a></h3><p>'+esc(p.summary)+'</p>'+tags(p.tags)+'</div></article>').join('')+'</div>'+(list.length>blogLimit?'<div class="more-posts"><button type="button" class="secondary" id="more-posts">もっと見る（'+Math.min(blogLimit,list.length)+' / '+list.length+'件）</button></div>':''):'<div class="empty">条件に一致する記事がありません。</div>';
  const more=document.querySelector('#more-posts');
  if(more)more.onclick=()=>{blogLimit+=12;blogRows();};
  if(restore)requestAnimationFrame(()=>{if(current())window.scrollTo(0,blogScroll);});
}
function renderBlog(restore=false){app.innerHTML='<div class="section-head compact-head"><h1>ブログ・新着記事</h1><span class="heading-mascot heading-mascot-vaal" aria-hidden="true"></span><span id="post-count" class="muted" role="status"></span></div><form class="filters compact-filters" id="blog-filters"><div class="filter-top">'+input('b-q',blogState.q,'タイトル・本文で検索')+filterToggle('b',blogFiltersOpen)+copyListButton('blog')+'</div><div class="filter-options" id="b-options"'+(blogFiltersOpen?'':' hidden')+'>'+select('b-tag','タグ',[['','すべて'],...unique(posts.flatMap(p=>p.tags)).map(s=>[s,s])],blogState.tag)+'<button type="button" class="reset" id="b-reset">リセット</button></div></form><div id="post-results"></div>';
bindFilterToggle('b');document.querySelector('#blog-filters').addEventListener('submit',e=>e.preventDefault());document.querySelector('#b-q').oninput=e=>{blogState.q=e.target.value;blogLimit=12;blogScroll=0;blogRows();};document.querySelector('#b-tag').onchange=e=>{blogState.tag=e.target.value;blogLimit=12;blogScroll=0;blogRows();};document.querySelector('#b-reset').onclick=()=>{Object.assign(blogState,{q:'',tag:''});blogLimit=12;blogScroll=0;renderBlog();};blogRows(restore);}
function shareBar(title,hash){
  const path=hash.startsWith('#game/')?'./games/'+hash.slice(6)+'/':hash.startsWith('#post/')?'./articles/'+hash.slice(6)+'/':hash;
  const url=new URL(path,location.href).href;
  const x='https://twitter.com/intent/tweet?text='+encodeURIComponent(title+' | メヴァディール')+'&url='+encodeURIComponent(url);
  const line='https://social-plugins.line.me/lineit/share?url='+encodeURIComponent(url);
  return '<div class="share-bar" data-share-title="'+esc(title)+'" data-share-url="'+esc(url)+'"><a href="'+esc(x)+'" target="_blank" rel="noopener noreferrer">Xで共有</a><a href="'+esc(line)+'" target="_blank" rel="noopener noreferrer">LINE</a><button type="button" data-share="copy">URLコピー</button>'+(typeof navigator.share==='function'?'<button type="button" data-share="native">共有</button>':'')+'<span class="share-status" role="status"></span></div>';
}
document.addEventListener('click',async e=>{
  const button=e.target.closest?.('button[data-share]');
  if(!button)return;
  const bar=button.closest('.share-bar'),url=bar.dataset.shareUrl,title=bar.dataset.shareTitle,status=bar.querySelector('.share-status');
  if(button.dataset.share==='native'){
    try{await navigator.share({title,text:title,url});}
    catch(err){if(err.name!=='AbortError')status.textContent='共有できませんでした。URLコピーをお試しください。';}
  }else{
    try{await navigator.clipboard.writeText(url);status.textContent='コピーしました';}
    catch{window.prompt('リンクをコピーしてください',url);}
  }
});
function gameLinks(ids){return ids.map(id=>games.find(g=>g.id===id)).filter(Boolean).map(g=>'<p><a href="./games/'+encodeURIComponent(g.id)+'/">'+esc(g.title)+' →</a></p>').join('');}
function loadBadgeMonth(month){
  if(!/^\d{4}-\d{2}$/.test(month))return Promise.reject(Error('Invalid badge month'));
  if(!badgeMonths.has(month))badgeMonths.set(month,fetchJson('./data/posts/badges/'+month+'.json').catch(e=>{badgeMonths.delete(month);throw e;}));
  return badgeMonths.get(month);
}
function offerBadge(b,platform){
  if(!b)return '';
  const label=b.type==='new'?'新規掲載':b.type==='platform'?platform+'で新規':b.type==='drop'?'追加値下げ −'+b.amount+'円':'';
  return label?'<span class="offer-badge offer-badge-'+esc(b.type)+'">'+esc(label)+'</span>':'';
}
function articleEntries(p,badges={}){
  const rows=p.entries||[];
  return '<h2>今回の掲載作品（'+rows.length+'作品）</h2><details class="article-filter"><summary>掲載作品を絞り込む</summary><div class="article-filter-fields">'+select('a-platform','機種',[['all','全機種'],...platforms.map(x=>[x,x])],'all')+select('a-badge','掲載種別',[['all','すべて'],['new','新規掲載'],['platform','機種で新規'],['drop','追加値下げ']],'all')+'<button type="button" class="reset" id="a-reset">リセット</button></div></details><p class="article-count muted" id="a-count" role="status">'+rows.length+'作品中'+rows.length+'作品</p><div id="a-results">'+saleEntries(p,badges)+'</div>';
}
function bindArticleFilter(p,badges){
  const platform=document.querySelector('#a-platform'),badge=document.querySelector('#a-badge');
  if(!platform||!badge)return;
  const render=()=>{
    const entries=(p.entries||[]).map(e=>({...e,offers:e.offers.filter(o=>(platform.value==='all'||o.platform===platform.value)&&(badge.value==='all'||badges[e.gameId]?.[o.platform]?.type===badge.value))})).filter(e=>e.offers.length);
    document.querySelector('#a-count').textContent=p.entries.length+'作品中'+entries.length+'作品';
    document.querySelector('#a-results').innerHTML=entries.length?saleEntries({...p,entries},badges):'<div class="empty">条件に一致する掲載作品がありません。</div>';
  };
  platform.onchange=render;badge.onchange=render;
  document.querySelector('#a-reset').onclick=()=>{platform.value='all';badge.value='all';render();};
}
function saleEntries(p,badges={}){return '<div class="sale-entries">'+p.entries.map(e=>'<section class="sale-entry"><div class="sale-entry-title">'+thumb(games.find(g=>g.id===e.gameId)||{})+'<h3><a href="./games/'+encodeURIComponent(e.gameId)+'/">'+esc(games.find(g=>g.id===e.gameId)?.title||e.title)+'</a></h3></div><p>'+esc(e.description)+'</p>'+e.offers.map(o=>'<div class="sale-entry-offer"><div class="sale-platform"><strong>'+esc(o.platform)+'</strong>'+offerBadge(badges[e.gameId]?.[o.platform],o.platform)+'</div><div>'+price(o,true)+'</div></div>').join('')+'</section>').join('')+'</div>';}
async function renderPost(id,token){
  const item=posts.find(p=>p.id===id);
  if(!item)return missing('blog');
  app.innerHTML='<a class="back" href="'+esc(listHash('blog'))+'">← ブログ一覧</a><div class="empty">記事を読み込み中…</div>';
  let p,badges={};
  try{const [month,labels]=await Promise.all([loadPostMonth(item.month),loadBadgeMonth(item.month).catch(e=>{console.error(e);return {};})]);p=month.find(p=>p.id===id);badges=labels[id]||{};}
  catch(e){if(token!==baseRenderToken)return;app.innerHTML='<a class="back" href="'+esc(listHash('blog'))+'">← ブログ一覧</a><div class="empty">記事を読み込めませんでした。<p><button type="button" id="retry-post" class="secondary">再試行</button></p></div>';document.querySelector('#retry-post').onclick=()=>renderPost(id,token);console.error(e);return;}
  if(token!==baseRenderToken)return;
  if(!p)return missing('blog');
  const comic=p.articleType==='comic'&&p.comicImage?'<figure class="comic-figure"><img src="./'+esc(p.comicImage)+'" alt="'+esc(p.comicAlt||p.title)+'" width="1520" height="3080" decoding="async"></figure>':'';
  app.innerHTML='<a class="back" href="'+esc(listHash('blog'))+'">← ブログ一覧</a><article class="detail'+(comic?' comic-article':'')+'"><time class="muted" datetime="'+esc(p.publishedAt||p.date)+'">'+esc(p.date)+'</time><h1>'+esc(p.title)+'</h1>'+tags(p.tags)+shareBar(p.title,'#post/'+encodeURIComponent(p.id))+p.body.map(t=>'<p>'+esc(t)+'</p>').join('')+comic+(Array.isArray(p.entries)?articleEntries(p,badges):p.games.length?'<h2>紹介作品</h2>'+gameLinks(p.games):'')+'</article>';if(Array.isArray(p.entries))bindArticleFilter(p,badges);}
const historyCache=new Map();
function loadPriceHistory(id){
  if(!/^[a-z0-9][a-z0-9_-]*$/.test(id))return Promise.resolve(null);
  if(!historyCache.has(id)){
    const request=fetch('./data/price-history/'+id+'.json',{cache:'no-cache'}).then(async r=>{
      if(r.status===404)return null;if(!r.ok)throw Error(r.status);
      const h=await r.json();if(h.gameId!==id||h.schemaVersion!==1||!h.platforms)throw Error('Invalid history');
      return h.platforms;
    }).catch(e=>{historyCache.delete(id);console.warn('Price history unavailable',e);return null;});
    historyCache.set(id,request);
  }
  return historyCache.get(id);
}
const jstDay=t=>Math.floor((t+9*3600000)/86400000);
function freshness(o,now=Date.now()){
  const at=Date.parse(o?.checkedAt);
  if(!Number.isFinite(at)||at>now)return '確認日時不明';
  const days=jstDay(now)-jstDay(at);
  return '<span class="freshness'+(days>=7?' stale':'')+'">'+(days===0?'本日確認':days===1?'昨日確認':days+'日前に確認')+' <time datetime="'+esc(o.checkedAt)+'">（'+esc(jpTime(o.checkedAt))+'）</time></span>';
}
function historyInfo(o,points){
  if(!o||typeof o.memberOnly!=='boolean'||!Array.isArray(points))return '';
  const currentAt=Date.parse(o.checkedAt);
  if(!Number.isFinite(currentAt))return '';
  const rows=points.filter(p=>p.memberOnly===o.memberOnly&&Number.isFinite(p.price)&&p.price>=0&&Number.isFinite(Date.parse(p.checkedAt))&&Date.parse(p.checkedAt)<=currentAt);
  if(!rows.length)return '';
  const past=rows.filter(p=>Date.parse(p.checkedAt)<currentAt);
  const earliest=[...rows].sort((a,b)=>Date.parse(a.checkedAt)-Date.parse(b.checkedAt))[0];
  const minimum=[...rows].sort((a,b)=>a.price-b.price||Date.parse(a.checkedAt)-Date.parse(b.checkedAt))[0];
  const currentComparable=!o.restoredRegular&&!expired(o)&&Number.isFinite(o.price);
  let label='掲載履歴最安 '+money(minimum.price)+'（'+minimum.checkedAt.slice(0,10)+'）', cls='';
  if(!past.length){label='参考価格 '+money(minimum.price)+'（比較履歴なし）';}
  else if(currentComparable){
    const prev=Math.min(...past.map(p=>p.price));
    if(o.price<prev){label='掲載履歴最安更新 '+money(o.price)+'（'+money(prev-o.price)+'安）';cls=' record-low';}
    else if(o.price===prev){label='掲載履歴最安タイ '+money(o.price);cls=' record-low';}
  }
  return '<span class="history-low'+cls+'">'+esc(label)+'<small>記録開始 '+esc(earliest.checkedAt.slice(0,10))+'・'+rows.length+'記録'+(o.memberOnly?'・会員限定':'')+'</small></span>';
}
function detailOffer(g,p,history){
  const o=offer(g,p);
  if(!o)return '<div class="detail-offer"><strong class="detail-platform">'+esc(p)+'</strong><div class="detail-amount"><span class="unknown">未確認</span></div><span class="detail-meta"></span></div>';
  const ended=expired(o),discount=pct(o),isSale=active(o);
  const value='<span class="detail-price'+(isSale?' sale':'')+'">'+money(o.price)+'</span>';
  const state=ended?'<span class="detail-ended">終了・前回価格</span>':isSale?'<span class="detail-discount '+heat(o)+'">−'+discount+'%</span>':'';
  const member=o.memberOnly?'<span class="detail-member" title="会員限定価格">会員</span>':'';
  const time=o.saleEnd&&Number.isFinite(Date.parse(o.saleEnd))?jpTime(o.saleEnd):'';
  const shortTime=time.replace(/^\d{4}\//,'');
  const meta=[o.restoredRegular?'登録済み通常価格':'',o.regular!=null&&discount>0?'通常 '+money(o.regular):'',time?(ended?'終了 ':'〜 ')+shortTime:''].filter(Boolean).join('　');
  const metaTitle=[o.restoredRegular?'終了日時経過により登録済み通常価格を表示（現在価格の再確認なし）':'',o.regular!=null&&discount>0?'通常 '+money(o.regular):'',time?'終了日時 '+time:''].filter(Boolean).join(' ／ ');
  const link=storeLink(o).replace('class="store-link"','class="store-link detail-store" aria-label="'+esc(p)+'の公式ストアを開く"').replace('公式ストア ↗','ストア ↗');
  return '<div class="detail-offer"><strong class="detail-platform">'+esc(p)+'</strong><div class="detail-amount">'+value+state+member+'</div><span class="detail-meta" title="'+esc(metaTitle)+'">'+esc(meta)+'</span>'+link+'<div class="detail-observation">'+freshness(g.offers.find(x=>x.platform===p))+historyInfo(o,history?.[p])+'</div></div>';
}


function renderHistoryChart(target,history){
  if(!target)return;
  const now=Date.now(),series=(p,m)=>MevaPricing.historySeries(history?.[p],m,now);
  const available=platforms.filter(p=>series(p,false).length||series(p,true).length);
  const unknown=platforms.reduce((n,p)=>n+(Array.isArray(history?.[p])?history[p].filter(o=>typeof o.memberOnly!=='boolean').length:0),0);
  if(!available.length){
    target.innerHTML='<p class="note">比較可能な価格履歴はまだありません。'+(unknown?'会員条件不明の記録は比較対象外です。':'')+'</p>';return;
  }
  const defaultPlatform=[...available].sort((a,b)=>Math.max(series(b,false).length,series(b,true).length)-Math.max(series(a,false).length,series(a,true).length))[0];
  target.innerHTML='<div class="history-toolbar"><label>機種<select class="history-platform">'+platforms.map(p=>'<option value="'+p+'" '+(p===defaultPlatform?'selected':'')+'>'+p+(available.includes(p)?'':'（記録なし）')+'</option>').join('')+'</select></label><label>価格条件<select class="history-condition"></select></label></div><div class="history-content" aria-live="polite"></div><p class="note">点は実際に確認した価格です。確認していない期間の価格・セール継続期間は推定していません。記録開始以降の最安値であり、発売以来の最安値ではありません。'+(unknown?'会員条件不明の記録 '+unknown+'件は比較対象外です。':'')+'</p>';
  const psel=target.querySelector('.history-platform'),msel=target.querySelector('.history-condition'),content=target.querySelector('.history-content');
  function updateConditions(){
    const p=psel.value,previous=msel.value;
    const modes=[['general','一般価格',series(p,false).length],['member','会員限定価格',series(p,true).length]];
    msel.innerHTML=modes.map(([v,label,n])=>'<option value="'+v+'" '+(!n?'disabled':'')+'>'+label+(n?'':'（記録なし）')+'</option>').join('');
    msel.value=modes.some(([v,,n])=>v===previous&&n)?previous:modes.find(([, ,n])=>n)?.[0]||'general';
    msel.disabled=!modes.some(([, ,n])=>n);draw();
  }
  function draw(){
    const rows=series(psel.value,msel.value==='member'),summary=MevaPricing.historySummary(rows);
    if(!summary){content.innerHTML='<p class="note">この機種・条件の記録はありません。</p>';return;}
    const {first,latest,low,high,count}=summary;
    const day=t=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric'}).format(t);
    const width=340,height=184,left=60,right=16,top=17,bottom=34;
    const span=latest.time-first.time,ceiling=Math.max(100,Math.ceil(high.price/100)*100);
    const x=t=>span?left+(t-first.time)/span*(width-left-right):(left+width-right)/2;
    const y=v=>height-bottom-v/ceiling*(height-top-bottom);
    const tick=Array.from({length:5},(_,i)=>Math.round(ceiling*i/4));
    const grid=tick.map(v=>'<line class="history-gridline" x1="'+left+'" x2="'+(width-right)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(left-6)+'" y="'+(y(v)+3)+'" text-anchor="end">'+esc(money(v))+'</text>').join('');
    const points=rows.map(r=>'<circle class="history-point" cx="'+x(r.time)+'" cy="'+y(r.price)+'" r="3.6"><title>'+esc(jpTime(r.checkedAt)+' '+money(r.price))+'</title></circle>').join('');
    const labels=span?'<text x="'+left+'" y="'+(height-12)+'" text-anchor="start">'+esc(day(first.time))+'</text><text x="'+(width-right)+'" y="'+(height-12)+'" text-anchor="end">'+esc(day(latest.time))+'</text>':'<text x="'+x(first.time)+'" y="'+(height-12)+'" text-anchor="middle">'+esc(day(first.time))+'</text>';
    const chart='<svg class="history-chart" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+esc(psel.value+'の確認価格の推移。'+count+'記録、掲載履歴最安'+money(low.price)+'、最終記録'+money(latest.price))+'">'+grid+points+labels+'</svg>';
    const stats='<div class="history-stats"><div><small>掲載履歴最安</small><strong>'+money(low.price)+'</strong><small>'+esc(low.checkedAt.slice(0,10))+'</small></div><div><small>最終記録価格</small><strong>'+money(latest.price)+'</strong><small>'+esc(latest.checkedAt.slice(0,10))+'</small></div><div><small>記録数</small><strong>'+count+'件</strong><small>開始 '+esc(first.checkedAt.slice(0,10))+'</small></div></div>';
    const records='<details class="history-records"><summary>価格記録を確認（'+count+'件）</summary><div class="history-record-scroll"><table><thead><tr><th>確認日時</th><th>価格</th><th>割引率</th></tr></thead><tbody>'+[...rows].reverse().map(r=>'<tr><td>'+esc(jpTime(r.checkedAt))+'</td><td>'+money(r.price)+'</td><td>'+(Number.isInteger(r.discount)?esc(r.discount)+'%':'—')+'</td></tr>').join('')+'</tbody></table></div></details>';
    content.innerHTML=stats+(count===1?'<p class="note">現在は1件のみです。今後の記録で推移を比較できます。</p>':'')+chart+records;
  }
  psel.onchange=updateConditions;msel.onchange=draw;updateConditions();
}

function gameProfile(g){
  const editions=gameProfiles[g.id]?.editions||[];
  if(!editions.length)return '';
  const safeUrl=u=>typeof u==='string'&&/^https:\/\/(store\.steampowered\.com|store-jp\.nintendo\.com|www\.nintendo\.com|www\.nintendo\.co\.jp|store\.playstation\.com|www\.playstation\.com|(?:www\.)?xbox\.com|(?:www\.)?microsoft\.com)\//.test(u);
  return '<section class="game-profile"><h2>作品の基本情報</h2>'+editions.map(e=>{
    const rows=[['発売日（'+e.platform+'）',e.releaseDate],['開発元',e.developers?.join('、')],['販売元',e.publishers?.join('、')]].filter(([,v])=>v);
    return '<div class="profile-edition"><h3>'+esc(e.platform)+'版</h3><dl class="profile-facts">'+rows.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+(safeUrl(e.source?.url)?'<p class="profile-source">出典：<a href="'+esc(e.source.url)+'" target="_blank" rel="noopener noreferrer">'+esc(e.source.label)+'</a>（確認日 '+esc(e.source.checkedOn)+'）</p>':'')+'</div>';
  }).join('')+'<p class="note">発売日・販売元などは記載機種のストア情報です。未掲載機種の情報は未確認です。</p></section>';
}

function gameDetail(g,history){return '<article class="detail game-detail"><div class="detail-hero">'+thumb(g)+'<div class="detail-intro"><h1 id="game-dialog-title">'+esc(g.title)+'</h1>'+tags(g.tags)+'<div class="detail-personal">'+favoriteButton(g)+'<span>お気に入り</span></div>'+'<p class="detail-description">'+esc(g.description)+'</p></div></div>'+ownedControls(g)+shareBar(g.title,'#game/'+encodeURIComponent(g.id))+'<h2>機種別価格</h2><div class="detail-prices">'+platforms.map(p=>detailOffer(g,p,history)).join('')+'</div><p class="note">※終了後は登録済み通常価格を表示する場合があります。購入前に公式ストアをご確認ください。</p><section class="price-history-section"><h2>価格履歴</h2><div class="price-history-panel" aria-live="polite"><p class="note">価格履歴を読み込み中…</p></div></section>'+gameProfile(g)+'<h2>関連する記事</h2>'+(posts.filter(p=>p.games.includes(g.id)).map(p=>'<p><a href="./articles/'+encodeURIComponent(p.id)+'/">'+esc(p.title)+'</a></p>').join('')||'<p class="muted">関連記事はまだありません。</p>')+'</article>';}
function missing(back){app.innerHTML='<div class="empty">ページが見つかりません。<p><a href="#'+back+'">一覧へ戻る</a></p></div>';}
const gameDialog=document.querySelector('#game-dialog');
const dialogBody=document.querySelector('#game-dialog-body');
let renderedBase=null, dialogGame=null, returnFocus=null,dialogHistoryToken=0;
function showGameDialog(g){
  if(gameDialog.open&&dialogGame===g.id)return;
  if(!gameDialog.open)returnFocus=document.activeElement;
  dialogGame=g.id;
  dialogBody.innerHTML=gameDetail(g);
  if(!gameDialog.open){gameDialog.showModal();document.documentElement.classList.add('modal-open');}
  dialogBody.scrollTop=0;
  const request=++dialogHistoryToken;
  loadPriceHistory(g.id).then(history=>{
    if(!gameDialog.open||dialogGame!==g.id||request!==dialogHistoryToken)return;
    const prices=dialogBody.querySelector('.detail-prices');
    if(prices&&history)prices.innerHTML=platforms.map(p=>detailOffer(g,p,history)).join('');
    renderHistoryChart(dialogBody.querySelector('.price-history-panel'),history);
  });
  gameDialog.querySelector('.dialog-close').focus({preventScroll:true});
}
function hideGameDialog(){
  if(!gameDialog.open)return;
  gameDialog.close();document.documentElement.classList.remove('modal-open');dialogGame=null;
  if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  returnFocus=null;dialogBody.innerHTML='';
}
function dismissGameDialog(){
  if(!gameDialog.open)return;
  if(history.state?.mevaGame===location.hash&&history.state?.mevaBase){history.back();}
  else{history.replaceState(null,'','#games');route();}
}
gameDialog.querySelector('.dialog-close').addEventListener('click',dismissGameDialog);
gameDialog.addEventListener('cancel',e=>{e.preventDefault();dismissGameDialog();});
let pointerOnBackdrop=false;
gameDialog.addEventListener('pointerdown',e=>{pointerOnBackdrop=e.target===gameDialog;});
gameDialog.addEventListener('click',e=>{if(e.target===gameDialog&&pointerOnBackdrop)dismissGameDialog();pointerOnBackdrop=false;});
gameDialog.addEventListener('error',e=>{if(e.target.matches?.('.thumb-image'))e.target.remove();},true);
document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  const a=e.target.closest?.('a[href^="./games/"],a[href^="./articles/"],a[href^="#game/"]');
  if(!a||a.target==='_blank'||a.hasAttribute('download'))return;
  const href=a.getAttribute('href');
  const match=href.match(/^\.\/(games|articles)\/([^/]+)\/$/);
  const hash=match?'#'+(match[1]==='games'?'game':'post')+'/'+match[2]:href;
  if(hash.startsWith('#post/')){
    let id;try{id=decodeURIComponent(hash.slice(6));}catch{return;}
    if(!posts.some(p=>p.id===id))return;
    e.preventDefault();location.hash=hash;return;
  }
  let id;try{id=decodeURIComponent(hash.slice(6));}catch{return;}
  if(!games.some(g=>g.id===id))return;
  e.preventDefault();
  if(location.hash===hash)return;
  const base=renderedBase||'#games';
  history.pushState({mevaGame:hash,mevaBase:base},'',hash);
  route();
});


function renderLegacySettings(){
  const target=document.querySelector('#legacy-settings');if(!target)return;
  const candidates=[...new Set([...personal.candidates].map(k=>k.split('|')[0]))];
  const queries=personal.queries;
  target.hidden=!candidates.length&&!queries.length;
  target.innerHTML=target.hidden?'':'<h2>以前の登録情報</h2><p class="muted">旧マイページのデータは保持しています。購入候補・検索条件の新規登録は終了しました。</p>'+
    (candidates.length?'<p class="muted">以前の購入候補：'+candidates.length+'作品（'+personal.candidates.size+'機種）</p><button type="button" class="secondary" id="legacy-candidates">購入候補をお気に入りに追加</button>':'')+
    (queries.length?'<h3>保存済み検索条件</h3><div class="my-query-list">'+queries.map(q=>'<div><a href="'+esc(q.hash)+'">'+esc(q.name)+'</a></div>').join('')+'</div>':'');
  const move=document.querySelector('#legacy-candidates');if(move)move.onclick=()=>{
    if(!window.confirm('以前の購入候補を作品単位のお気に入りに追加しますか？ 元の購入候補データは保持されます。'))return;
    for(const id of candidates)personal.favorites.add(id);
    saveLibraryOrWarn();if(document.querySelector('#game-results'))gameRows();loadRecordIndex();move.textContent='お気に入りに追加済み';
  };
}
const footerBackupMarkup='<section class="my-section"><h2>バックアップ・復元</h2><p class="muted">お気に入り・購入済み情報と、以前の購入候補・検索条件をJSONファイルで保存します。データは端末内に保存され、ログイン・自動同期はありません。</p><div class="my-backup"><button type="button" class="secondary" id="my-export">エクスポート</button><label for="my-import-mode">復元方法</label><select id="my-import-mode"><option value="merge">既存データに統合</option><option value="replace">既存データを上書き</option></select><label for="my-import">JSONファイルを選択</label><input type="file" id="my-import" accept=".json,application/json"><button type="button" class="secondary" id="my-import-apply">内容を確認して復元</button><p id="my-backup-status" role="status" class="muted"></p></div></section><section class="my-section" id="legacy-settings" hidden></section>';
function bindFooterBackup(root){
  root.querySelector('#my-export').onclick=()=>{
    if(!window.confirm('この端末のライブラリ情報をJSONファイルに保存しますか？'))return;
    const blob=new Blob([JSON.stringify(MevaLibrary.serialize(personal),null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='meva-library-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  root.querySelector('#my-import-apply').onclick=async()=>{
    const file=root.querySelector('#my-import').files?.[0],status=root.querySelector('#my-backup-status'),replace=root.querySelector('#my-import-mode').value==='replace';
    if(!file){status.textContent='ファイルを選択してください。';return;}
    try{
      if(file.size>2000000)throw Error('ファイルが大きすぎます。');
      const incoming=MevaLibrary.parseBackup(await file.text());if(!status.isConnected)return;
      const preview='お気に入り '+incoming.favorites.size+'件／購入済み '+incoming.owned.size+'機種／購入候補 '+incoming.candidates.size+'機種／検索条件 '+incoming.queries.length+'件';
      if(!window.confirm(preview+'\n'+(replace?'現在のデータをすべて上書きします。':'現在のデータに統合します。')+'復元しますか？'))return;
      const merged=MevaLibrary.combine(personal,incoming,replace);
      Object.assign(personal,merged);const saved=savePersonal();renderLegacySettings();if(document.querySelector('#game-results'))gameRows();loadRecordIndex();status.textContent=saved?'復元しました。':'復元しましたが端末に保存できませんでした。';
      root.querySelector('#my-import').value='';
    }catch(e){status.textContent='復元できません：'+e.message;}
  };

  renderLegacySettings();
}
function syncFooterBackup(open=false){
  const host=document.querySelector('#site-footer-backup');
  if(!host)return;
  host.hidden=false;
  if(!host.querySelector('#my-export')){
    host.innerHTML='<summary>データのバックアップ・復元</summary><div class="site-backup-body">'+footerBackupMarkup+'</div>';
    bindFooterBackup(host);
  }
  if(open){host.open=true;requestAnimationFrame(()=>host.scrollIntoView({block:'nearest'}));}
}

function baseRoute(hash){
  const raw=hash||'#blog';
  const body=raw.slice(1),qAt=body.indexOf('?');
  const path=qAt<0?body:body.slice(0,qAt),query=qAt<0?'':body.slice(qAt+1);
  let [page,id]=path.split('/');
  try{id=decodeURIComponent(id||'');}catch{id='';}
  if(page==='game')return {hash:'#games',page:'games',id:'',query:''};
  if(page==='post')return {hash:raw,page,id,query:''};
  if(['home','my','settings'].includes(page))page='games';
  if(!['games','blog'].includes(page))page='games';
  return {hash:'#'+page+(query?'?'+query:''),page,id:'',query};
}
function renderBase(base){
  document.documentElement.dataset.sitePage=base.page==='post'?'article':base.page;
  if(renderedBase===base.hash)return;
  if(renderedBase?.split('?')[0]==='#blog')blogScroll=window.scrollY;
  hideGameDialog();
  if(base.page==='games'||base.page==='blog')restoreListState(base.page,base.query);
  document.querySelectorAll('[data-nav]').forEach(a=>{const active=a.dataset.nav===(base.page==='post'?'blog':base.page);a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  renderedBase=base.hash;const token=++baseRenderToken;
  if(base.page==='games')renderGames();else if(base.page==='post')renderPost(base.id,token);else renderBlog(true);
  window.scrollTo(0,0);
}
function route(){
  const hash=location.hash;
  const [page,rawId]=hash.slice(1).split('?')[0].split('/');
  if(page==='settings'||page==='my'){
    history.replaceState(null,'','#games');renderBase(baseRoute('#games'));syncFooterBackup(true);return;
  }
  syncFooterBackup();
  if(page==='game'){
    let id;try{id=decodeURIComponent(rawId||'');}catch{id='';}
    const g=games.find(x=>x.id===id);
    if(!g){hideGameDialog();renderBase(baseRoute('#games'));return;}
    const origin=history.state?.mevaGame===hash?history.state.mevaBase:null;
    renderBase(baseRoute(origin||'#games'));showGameDialog(g);return;
  }
  hideGameDialog();const base=baseRoute(hash);
  if(hash&&base.hash!==hash)history.replaceState(null,'',base.hash);
  renderBase(base);
}
function initialSkeleton(){
  const base=baseRoute(location.hash),isGame=base.page==='games';
  document.documentElement.dataset.sitePage=base.page==='post'?'article':base.page;
  const cards=Array.from({length:isGame?4:3},()=>isGame?'<div class="game-card skeleton-card"><span class="skeleton-cover"></span><div class="skeleton-copy"><i></i><i></i><i></i><i></i><i></i></div></div>':'<div class="post-card skeleton-card"><span class="skeleton-banner"></span><div class="skeleton-copy"><i></i><i></i><i></i></div></div>').join('');
  app.innerHTML='<p class="sr-only" role="status">読み込み中…</p><div class="skeleton-heading" aria-hidden="true"></div><div class="skeleton-search" aria-hidden="true"></div><div class="'+(isGame?'game-grid':'posts')+'" aria-hidden="true">'+cards+'</div>';
}
async function init(){initialSkeleton();try{const results=await Promise.all([fetchJson('./data/games.json'),fetchJson('./data/posts/index.json'),fetchJson('./data/taxonomy.json').catch(e=>{console.warn('Tag dictionary unavailable',e);return null;}),fetchJson('./data/game-profiles.json').catch(e=>{console.warn('Game profiles unavailable',e);return {games:{}};})]);[games,posts,taxonomy]=results;gameProfiles=results[3]?.schemaVersion===1?results[3].games||{}:{};buildFirstSeen();loadRecordIndex();window.addEventListener('hashchange',route);route();}catch(e){app.innerHTML='<div class="empty">データの読み込みに失敗しました。HTTPサーバー経由で開いてから再読み込みしてください。</div>';console.error(e);}}
init();
