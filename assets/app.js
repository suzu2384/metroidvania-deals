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
const defaultGames=()=>({q:'',platform:'all',discount:'0',max:'',tags:[],tagMode:'and',sale:false,favoriteOnly:false,hideOwned:false,sort:'discount',direction:'desc'});
const gameState=defaultGames();
const gameSorts=['discount','price','savings','newest','title','saleStart','saleEnd'];
const discountOptions=['0','10','20','30','40','50','60','70','75','80','90'];
const maxOptions=['','500','1000','1500','2000','3000','5000'];
function listHash(page){
  const params=new URLSearchParams();
  const s=page==='games'?gameState:blogState;
  if(s.q.trim())params.set('q',s.q.trim());
  if(page==='games'){
    if(s.platform!=='all')params.set('platform',s.platform);
    if(s.discount!=='0')params.set('discount',s.discount);
    if(s.max)params.set('max',s.max);
    if(s.tags.length){for(const t of s.tags)params.append('tags',t);if(s.tagMode==='or')params.set('tagMode','or');}
    for(const key of ['sale','favoriteOnly','hideOwned'])if(s[key])params.set(key,'1');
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
    s.tags=[...new Set(p.getAll('tags').flatMap(t=>t.split(',')))].filter(t=>knownTags.has(t));
    if(p.get('tagMode')==='or')s.tagMode='or';
    for(const k of ['sale','favoriteOnly','hideOwned'])s[k]=p.get(k)==='1';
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
  if(current!=='#'+page&&!(page==='blog'&&!current))return;
  const hash=listHash(page);
  if(location.hash!==hash)history.replaceState(history.state,'',hash);
  renderedBase=hash;
}
function copyListButton(page){
  return '<button type="button" class="list-copy" data-list-copy="'+page+'" title="絞り込み条件付きURLをコピー" aria-label="一覧の条件付きURLをコピー">URLコピー</button><button type="button" class="list-copy save-query" data-save-query="'+page+'" aria-label="検索条件を保存">条件保存</button>';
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
const recordIndex=new Map();
let recordRequest=null;
function loadRecordIndex(){
  if((!personal.favorites.size&&!personal.candidates.size)||recordRequest)return;
  recordRequest=fetchJson('./data/price-record-index.json').then(data=>{
    for(const [id,ps] of Object.entries(data))if(Array.isArray(ps))recordIndex.set(id,ps);
    if(document.querySelector('#game-results'))gameRows();
    if(document.querySelector('#home-favorites'))renderHomeFavorites();
    if(document.querySelector('#my-results'))renderMyRows();
  }).catch(()=>{recordRequest=null;});
}
function favoriteButton(g){
  const on=personal.favorites.has(g.id);
  return '<button type="button" class="favorite-toggle" data-favorite="'+esc(g.id)+'" aria-pressed="'+on+'" aria-label="'+esc(g.title+(on?'のお気に入りを解除':'をお気に入りに登録'))+'" title="'+(on?'お気に入り解除':'お気に入り登録')+'">'+(on?'★':'☆')+'</button>';
}
function ownedControls(g){
  return '<fieldset class="owned-controls"><legend>購入済み機種</legend>'+platforms.map(p=>'<label><input type="checkbox" data-owned-id="'+esc(g.id)+'" data-owned-platform="'+esc(p)+'" '+(isOwned(g.id,p)?'checked':'')+'>'+esc(p)+'</label>').join('')+'</fieldset><p class="personal-note">お気に入り・購入状態はこの端末に保存されます。同期・通知はありません。マイページからバックアップできます。</p>';
}
function candidateControls(g){
  return '<fieldset class="owned-controls candidate-controls"><legend>購入候補機種</legend>'+platforms.map(p=>'<label><input type="checkbox" data-candidate-id="'+esc(g.id)+'" data-candidate-platform="'+esc(p)+'" '+(personal.candidates.has(ownedKey(g.id,p))&&!isOwned(g.id,p)?'checked':'')+' '+(isOwned(g.id,p)?'disabled':'')+'>'+esc(p)+'</label>').join('')+'</fieldset>';
}
function syncCandidateControls(id,p){
  for(const x of document.querySelectorAll('input[data-candidate-id]'))if(x.dataset.candidateId===id&&x.dataset.candidatePlatform===p){x.disabled=isOwned(id,p);x.checked=!x.disabled&&personal.candidates.has(ownedKey(id,p));}
}
document.addEventListener('change',e=>{
  const x=e.target;if(!x.matches?.('input[data-candidate-id][data-candidate-platform]'))return;
  const id=x.dataset.candidateId,p=x.dataset.candidatePlatform;
  if(!games.some(g=>g.id===id)||!platforms.includes(p)||isOwned(id,p))return;
  const k=ownedKey(id,p);if(x.checked)personal.candidates.add(k);else personal.candidates.delete(k);
  saveLibraryOrWarn();if(document.querySelector('#my-results'))renderMyRows();syncCandidateControls(id,p);loadRecordIndex();
});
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
  if(document.querySelector('#home-favorites'))renderHomeFavorites();
  if(document.querySelector('#my-results'))renderMyRows();
  loadRecordIndex();
});
document.addEventListener('change',e=>{
  const x=e.target;if(!x.matches?.('input[data-owned-id][data-owned-platform]'))return;
  const id=x.dataset.ownedId,p=x.dataset.ownedPlatform;if(!games.some(g=>g.id===id)||!platforms.includes(p))return;
  const k=ownedKey(id,p);if(x.checked){personal.owned.add(k);personal.candidates.delete(k);}else personal.owned.delete(k);
  if(!savePersonal())window.alert('端末に保存できませんでした。この閲覧中のみ反映します。');
  if(document.querySelector('#game-results'))gameRows();
  if(document.querySelector('#home-favorites'))renderHomeFavorites();
  if(document.querySelector('#my-results'))renderMyRows();
  syncCandidateControls(id,p);
});
let gameFiltersOpen=false,blogFiltersOpen=false;
const filterToggle=(prefix,open)=>'<button type="button" class="filter-toggle" id="'+prefix+'-toggle" aria-controls="'+prefix+'-options" aria-expanded="'+open+'">絞り込み</button>';
function selectedConditions(prefix){
  if(prefix==='b')return blogState.tag?[blogState.tag]:[];
  const s=gameState;
  return [s.platform!=='all'?s.platform:'',s.discount!=='0'?s.discount+'%以上':'',s.max!==''?money(Number(s.max))+'以下':'',s.sale?'セール中のみ':'',s.favoriteOnly?'お気に入りのみ':'',s.hideOwned?'購入済み除外':'',...s.tags.map((t,i)=>i===0&&s.tags.length>1?(s.tagMode==='and'?'AND: ':'OR: ')+t:t)].filter(Boolean);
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
let games=[],posts=[],taxonomy=null;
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
const priceSummary=(g,now=Date.now())=>aggregatePrices(g.offers,gameState,p=>isOwned(g.id,p),now);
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
function filterGames(){return games.filter(g=>(!gameState.favoriteOnly||personal.favorites.has(g.id))&&search(gameState.q,g.title,g.igdbQuery,g.description,g.tags)&&(!gameState.tags.length||(gameState.tagMode==='and'?gameState.tags.every(t=>g.tags.includes(t)||g.legacyTags?.includes(t)):gameState.tags.some(t=>g.tags.includes(t)||g.legacyTags?.includes(t))))&&(offers(g).length>0||(!g.offers.length&&gameState.platform==='all'&&gameState.discount==='0'&&gameState.max===''&&!gameState.sale&&(!gameState.hideOwned||platforms.some(p=>!isOwned(g.id,p)))))).sort(compareGames);}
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
  if(!o||pct(o)<=0||!o.saleEnd)return '';
  const end=Date.parse(o.saleEnd),remaining=end-now;
  if(!Number.isFinite(end)||remaining<=0||remaining>48*3600000)return '';
  const day=t=>Math.floor((t+9*3600000)/86400000);
  return day(end)===day(now)?'本日終了':day(end)===day(now)+1?'明日終了':'48h以内';
}
// Compare confirmed public prices across all platforms. Membership prices have a separate minimum.
const cheapestPlatforms=g=>priceSummary(g).cheapestPlatforms;
function cardOffer(g,p,best=cheapestPlatforms(g)){
  const o=offer(g,p),ended=o&&expired(o),urgent=urgentEnd(o),lowest=best.has(p);
  const status=o?(ended?'終了':active(o)?urgent||'−'+pct(o)+'%':''):'';
  const hint=o?(lowest?(o.memberOnly?'確認済み会員限定価格の最安：':'確認済み一般価格の最安：'):'')+(o.restoredRegular?'登録済み通常価格（終了日時経過）：':ended?'終了日時経過・前回価格：':'確認価格：')+money(o.price)+(active(o)?' ／ −'+pct(o)+'%':'')+(o.saleEnd?' ／ 終了 '+jpTime(o.saleEnd):'')+(o.memberOnly?' ／ 会員限定':''):'価格未確認';
  const rowClass=['card-offer',lowest?'card-lowest':'',!o||ended?'card-inactive':'',urgent?'card-ending':''].filter(Boolean).join(' ');
  const statusClass=['card-status',urgent?'card-urgent':o&&active(o)?'card-discount '+heat(o):'',o?.memberOnly?'card-member':''].filter(Boolean).join(' ');
  return '<div class="'+rowClass+'" title="'+esc(hint)+'"><span class="card-platform">'+esc(p)+'</span><span class="card-price '+(!o?'unknown':active(o)?'sale':'')+'">'+(o?money(o.price):'未確認')+'</span><span class="'+statusClass+'">'+esc(status)+(o?.memberOnly?'<small>会員</small>':'')+'</span></div>';
}
function gameRows(){syncListUrl('games');refreshFilterToggle('g');const filtered=filterGames();document.querySelector('#game-count').textContent=filtered.length+' / '+games.length+' 作品';const list=document.querySelector('#game-results');if(!filtered.length){list.innerHTML='<div class="empty">条件に一致するゲームがありません。</div>';return;}
list.innerHTML='<div class="game-grid">'+filtered.map(g=>'<article class="game-card"><div class="game-cover-wrap"><a href="./games/'+encodeURIComponent(g.id)+'/" aria-label="'+esc(g.title)+'">'+thumb(g)+'</a>'+coverPersonal(g)+'</div><div class="card-body"><h3><a href="./games/'+encodeURIComponent(g.id)+'/" title="'+esc(g.title)+'">'+esc(g.title)+'</a></h3><div class="card-prices">'+platforms.map(p=>cardOffer(g,p)).join('')+'</div></div></article>').join('')+'</div>';
}

function groupedTags(selected=[],mode='home'){
  const groups=MevaHome.tagGroups(games,taxonomy,selected);
  return '<div class="feature-groups" data-tag-groups="'+mode+'">'+groups.map(g=>{
    const selectedCount=g.tags.filter(t=>selected.includes(t.label)).length;
    const chips=g.tags.map(t=>mode==='home'
      ?'<a class="home-chip feature-chip" href="'+esc(homeListUrl({tags:t.label}))+'" title="'+esc(t.criteria)+'">'+esc(t.label)+' <small>'+t.count+'</small></a>'
      :'<label class="tag-choice" title="'+esc(t.criteria)+'"><input type="checkbox" name="g-tags" value="'+esc(t.label)+'" '+(selected.includes(t.label)?'checked':'')+'><span>'+esc(t.label)+' <small>'+t.count+'</small></span></label>').join('');
    const definitions=g.tags.map(t=>'<dt>'+esc(t.label)+(t.legacy?'（旧タグ）':'')+'</dt><dd>'+esc(t.criteria||'分類基準未登録')+'</dd>').join('');
    return '<details class="feature-group"'+(mode==='home'?' name="home-feature-group"':'')+(selectedCount?' open':'')+'><summary><span>'+esc(g.label)+'</span><small>'+g.tags.length+'種類'+(selectedCount?' · '+selectedCount+'選択':'')+'</small></summary><div class="feature-content"><div class="tag-options">'+chips+'</div><details class="feature-definitions"><summary>タグの説明</summary><dl>'+definitions+'</dl></details></div></details>';
  }).join('')+'</div><p class="tag-count-note">数字は登録作品数（全機種・全作品）です。</p>';
}
function syncTagGroupCounts(){
  document.querySelectorAll('[data-tag-groups="games"] .feature-group').forEach(g=>{
    const inputs=[...g.querySelectorAll('input[name="g-tags"]')],n=inputs.filter(x=>x.checked).length;
    g.querySelector('summary small').textContent=inputs.length+'種類'+(n?' · '+n+'選択':'');
  });
}

function gameTagFilter(){
  return '<fieldset class="multi-tags"><legend>特徴タグ</legend><div class="tag-filter-top"><span class="muted" id="g-tag-count">'+gameState.tags.length+'件選択中</span><div class="tag-mode" aria-label="タグの一致条件"><label><input type="radio" name="g-tag-mode" value="and" '+(gameState.tagMode==='and'?'checked':'')+'>すべて（AND）</label><label><input type="radio" name="g-tag-mode" value="or" '+(gameState.tagMode==='or'?'checked':'')+'>いずれか（OR）</label></div><button type="button" id="g-clear-tags" class="reset">タグ解除</button></div>'+groupedTags(gameState.tags,'games')+'</fieldset>';
}
function renderGames(){app.innerHTML='<div class="section-head compact-head"><h1>ゲーム一覧</h1><div class="compact-counts"><span id="game-count" class="muted" role="status"></span><span class="muted">セール中 <strong>'+games.filter(g=>priceSummary(g).hasActiveSale).length+'</strong></span></div></div><form class="filters compact-filters" id="game-filters"><div class="filter-top">'+input('g-q',gameState.q,'タイトル・特徴を検索')+filterToggle('g',gameFiltersOpen)+copyListButton('games')+'</div><div class="filter-options" id="g-options"'+(gameFiltersOpen?'':' hidden')+'>'+select('g-platform','機種',[['all','全機種'],...platforms.map(p=>[p,p])],gameState.platform)+select('g-discount','割引率',[['0','指定なし'],...[10,20,30,40,50,60,70,75,80,90].map(n=>[n,n+'%以上'])],gameState.discount)+select('g-max','価格上限',[['','指定なし'],...[500,1000,1500,2000,3000,5000].map(n=>[n,money(n)+'以下'])],gameState.max)+gameTagFilter()+'<label class="check"><input id="g-sale" type="checkbox" '+(gameState.sale?'checked':'')+'>セール中のみ</label><label class="check"><input id="g-favoriteOnly" type="checkbox" '+(gameState.favoriteOnly?'checked':'')+'>お気に入りのみ</label><label class="check"><input id="g-hideOwned" type="checkbox" '+(gameState.hideOwned?'checked':'')+'>購入済みを除外</label><button class="reset" type="button" id="g-reset">リセット</button></div></form>'+sortControls()+'<div id="game-results"></div><p class="note">※価格は各ストアの最終確認時点の情報です。リアルタイムの価格を保証するものではありません。「未確認」は非対応を意味しません。画像未取得の作品には代替アイコンを表示します。カードには価格・割引率の概要を表示します。終了日時や公式ストアなどは作品詳細で確認できます。終了日時を過ぎたセールは通常価格が登録済みならその価格に切り替え、未登録なら前回価格として表示します。</p>';
bindFilterToggle('g');document.querySelector('#game-filters').addEventListener('submit',e=>e.preventDefault());for(const k of ['q','platform','discount','max','sale','favoriteOnly','hideOwned']){const el=document.querySelector('#g-'+k);el.addEventListener(k==='q'?'input':'change',()=>{gameState[k]=el.type==='checkbox'?el.checked:el.value;gameRows();});}
const syncTags=()=>{gameState.tags=[...document.querySelectorAll('input[name="g-tags"]:checked')].map(el=>el.value);document.querySelector('#g-tag-count').textContent=gameState.tags.length+'件選択中';syncTagGroupCounts();gameRows();};
document.querySelectorAll('input[name="g-tags"]').forEach(el=>el.addEventListener('change',syncTags));
document.querySelectorAll('input[name="g-tag-mode"]').forEach(el=>el.addEventListener('change',()=>{if(el.checked){gameState.tagMode=el.value;gameRows();}}));
document.querySelector('#g-clear-tags').onclick=()=>{document.querySelectorAll('input[name="g-tags"]').forEach(el=>el.checked=false);syncTags();};
document.querySelector('#g-reset').onclick=()=>{Object.assign(gameState,{q:'',platform:'all',discount:'0',max:'',tags:[],tagMode:'and',sale:false,favoriteOnly:false,hideOwned:false});renderGames();};bindGameSort();gameRows();}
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
  list=[...list].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  document.querySelector('#post-count').textContent=list.length+' 件';document.querySelector('#post-results').innerHTML=list.length?'<div class="posts">'+list.slice(0,blogLimit).map(p=>'<article class="post-card">'+articleCover(p)+'<div class="post-body"><time datetime="'+esc(p.date)+'">'+esc(p.date)+'</time><h3><a href="./articles/'+encodeURIComponent(p.id)+'/">'+esc(p.title)+'</a></h3><p>'+esc(p.summary)+'</p>'+tags(p.tags)+'</div></article>').join('')+'</div>'+(list.length>blogLimit?'<div class="more-posts"><button type="button" class="secondary" id="more-posts">もっと見る（'+Math.min(blogLimit,list.length)+' / '+list.length+'件）</button></div>':''):'<div class="empty">条件に一致する記事がありません。</div>';
  const more=document.querySelector('#more-posts');
  if(more)more.onclick=()=>{blogLimit+=12;blogRows();};
  if(restore)requestAnimationFrame(()=>{if(current())window.scrollTo(0,blogScroll);});
}
function renderBlog(restore=false){app.innerHTML='<div class="section-head compact-head"><h1>ブログ・新着記事</h1><span id="post-count" class="muted" role="status"></span></div><form class="filters compact-filters" id="blog-filters"><div class="filter-top">'+input('b-q',blogState.q,'タイトル・本文で検索')+filterToggle('b',blogFiltersOpen)+copyListButton('blog')+'</div><div class="filter-options" id="b-options"'+(blogFiltersOpen?'':' hidden')+'>'+select('b-tag','タグ',[['','すべて'],...unique(posts.flatMap(p=>p.tags)).map(s=>[s,s])],blogState.tag)+'<button type="button" class="reset" id="b-reset">リセット</button></div></form><div id="post-results"></div><div class="blog-rss">'+document.querySelector('footer .footer-feeds').outerHTML+'</div>';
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
  app.innerHTML='<a class="back" href="'+esc(listHash('blog'))+'">← ブログ一覧</a><article class="detail"><time class="muted" datetime="'+esc(p.date)+'">'+esc(p.date)+'</time><h1>'+esc(p.title)+'</h1>'+tags(p.tags)+shareBar(p.title,'#post/'+encodeURIComponent(p.id))+p.body.map(t=>'<p>'+esc(t)+'</p>').join('')+(Array.isArray(p.entries)?articleEntries(p,badges):p.games.length?'<h2>紹介作品</h2>'+gameLinks(p.games):'')+'</article>';if(Array.isArray(p.entries))bindArticleFilter(p,badges);}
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
function gameDetail(g,history){return '<article class="detail game-detail"><div class="detail-hero">'+thumb(g)+'<div class="detail-intro"><h1 id="game-dialog-title">'+esc(g.title)+'</h1>'+tags(g.tags)+'<div class="detail-personal">'+favoriteButton(g)+'<span>お気に入り</span></div>'+'<p class="detail-description">'+esc(g.description)+'</p></div></div>'+ownedControls(g)+candidateControls(g)+shareBar(g.title,'#game/'+encodeURIComponent(g.id))+'<h2>機種別価格</h2><div class="detail-prices">'+platforms.map(p=>detailOffer(g,p,history)).join('')+'</div><p class="note">※終了後は登録済み通常価格を表示する場合があります。購入前に公式ストアをご確認ください。</p><h2>関連する記事</h2>'+(posts.filter(p=>p.games.includes(g.id)).map(p=>'<p><a href="./articles/'+encodeURIComponent(p.id)+'/">'+esc(p.title)+'</a></p>').join('')||'<p class="muted">関連記事はまだありません。</p>')+'</article>';}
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
    if(!history||!gameDialog.open||dialogGame!==g.id||request!==dialogHistoryToken)return;
    const prices=dialogBody.querySelector('.detail-prices');
    if(prices)prices.innerHTML=platforms.map(p=>detailOffer(g,p,history)).join('');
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

let homeMode='discount';
const homeModes={discount:'割引率',savings:'値下げ額',ending:'終了間近'};
function homeListUrl(params={}){
  const query=new URLSearchParams(params).toString();
  return '#games'+(query?'?'+query:'');
}
function homeLink(label,params){return '<a class="home-chip" href="'+esc(homeListUrl(params))+'">'+esc(label)+'</a>';}
function homeHeading(title,href,label='一覧へ'){
  return '<div class="home-section-head"><h2>'+esc(title)+'</h2>'+(href?'<a href="'+esc(href)+'">'+esc(label)+' →</a>':'')+'</div>';
}
function homeGameCard(g,o,metric,date){
  const href='./games/'+encodeURIComponent(g.id)+'/';
  const member=o?.memberOnly?'<small class="home-member">会員限定</small>':'';
  const amount=o?'<div class="home-card-price"><span>'+esc(o.platform)+'</span><strong>'+money(o.price)+'</strong>'+member+'</div>':'';
  const info=metric?'<span class="home-card-metric">'+esc(metric)+'</span>':date?'<span class="home-card-date">初掲載 '+esc(date)+'</span>':'';
  return '<article class="home-game-card"><div class="home-cover"><a href="'+href+'" aria-label="'+esc(g.title)+'">'+thumb(g)+'</a></div><div class="home-game-copy"><h3><a href="'+href+'">'+esc(g.title)+'</a></h3>'+info+amount+'</div>'+favoriteButton(g)+'</article>';
}
function homeGameGrid(rows,empty){return rows.length?'<div class="home-game-grid">'+rows.join('')+'</div>':'<p class="home-empty">'+esc(empty)+'</p>';}
function homeMetric(row,mode){
  if(mode==='savings')return money(row.value)+' OFF';
  if(mode==='ending')return (urgentEnd(row.offer)||'終了間近')+' · '+jpTime(row.offer.saleEnd);
  return '−'+row.value+'%';
}
function renderHomeDeals(){
  const target=document.querySelector('#home-deal-results');if(!target)return;
  const mode=homeMode,now=Date.now(),rows=MevaHome.rank(games,mode,now);
  const params={sale:'1',sort:mode==='ending'?'saleEnd':mode,direction:mode==='ending'?'asc':'desc'};
  target.innerHTML=homeGameGrid(rows.slice(0,4).map(r=>homeGameCard(r.game,r.offer,homeMetric(r,mode))),mode==='ending'?'48時間以内に終了する確認済みセールはありません。':'該当する確認済みセールはありません。');
  const link=document.querySelector('#home-deal-more');link.href=homeListUrl(params);link.textContent=mode==='ending'?'終了日順で見る →':'ゲーム一覧で見る →';
  document.querySelectorAll('[data-home-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.homeMode===mode)));
}
function renderHomeFavorites(){
  const section=document.querySelector('#home-favorites');if(!section)return;
  const favorites=games.filter(g=>personal.favorites.has(g.id));section.hidden=!favorites.length;
  if(!favorites.length){section.innerHTML='';return;}
  const rows=MevaHome.rank(favorites,'discount',Date.now(),(g,o)=>isOwned(g.id,o.platform));
  section.innerHTML=homeHeading('お気に入りのセール',homeListUrl({sale:'1',favoriteOnly:'1',hideOwned:'1'}),'一覧へ')+homeGameGrid(rows.slice(0,4).map(r=>homeGameCard(r.game,r.offer,homeMetric(r,'discount'))),'未購入の機種で開催中のセールはありません。');
}
function renderHome(){
  const now=Date.now(),activeCount=MevaHome.rank(games,'discount',now).length;
  const recent=MevaHome.newest(games,posts).slice(0,4);
  const latest=[...posts].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,3);
  
  const shortcuts=[homeLink('セール中すべて',{sale:'1'}),homeLink('50%以上OFF',{sale:'1',discount:'50'}),homeLink('75%以上OFF',{sale:'1',discount:'75'}),homeLink('500円以下',{sale:'1',max:'500'}),homeLink('1,000円以下',{sale:'1',max:'1000'}),...platforms.map(p=>homeLink(p,{sale:'1',platform:p}))];
  app.innerHTML='<div class="home-page"><div class="section-head compact-head home-title"><h1>ホーム</h1><span class="muted">'+games.length+'作品 · セール中 '+activeCount+'作品</span></div>'+
    '<section class="home-section home-find">'+homeHeading('セールから探す','#games','全作品')+'<div class="home-chips">'+shortcuts.join('')+'</div></section>'+
    '<section class="home-section" id="home-featured">'+homeHeading('注目のセール')+'<div class="home-deal-toolbar"><div class="home-tabs" role="group" aria-label="注目セールの並び順">'+Object.entries(homeModes).map(([key,label])=>'<button type="button" data-home-mode="'+key+'" aria-pressed="'+(key===homeMode)+'">'+label+'</button>').join('')+'</div><a id="home-deal-more" href="#games">一覧へ →</a></div><div id="home-deal-results" aria-live="polite"></div><details class="home-rank-rules"><summary>掲載・並び順の基準</summary><p>確認済みの開催中セールのみ。会員限定価格は明記します。同率・同額・同時刻の場合は一般価格を優先し、作品名順、作品ID順で並べます。同一作品の代表機種は指標、一般価格優先、販売価格の安い順、機種名順で決定します。終了間近は48時間以内です。</p></details></section>'+
    '<section class="home-section" id="home-favorites" hidden></section>'+
    '<section class="home-section home-recent">'+homeHeading('新規掲載作品',homeListUrl({sort:'newest',direction:'desc'}),'一覧へ')+homeGameGrid(recent.map(r=>homeGameCard(r.game,null,null,r.date)),'掲載済みの作品はまだありません。')+'</section>'+
    '<section class="home-section">'+homeHeading('特徴から探す','#games','すべての作品')+groupedTags()+'</section>'+
    '<section class="home-section home-latest">'+homeHeading('最新記事','#blog','ブログへ')+(latest.length?'<div class="posts">'+latest.map(p=>'<article class="post-card">'+articleCover(p)+'<div class="post-body"><time datetime="'+esc(p.date)+'">'+esc(p.date)+'</time><h3><a href="./articles/'+encodeURIComponent(p.id)+'/">'+esc(p.title)+'</a></h3><p>'+esc(p.summary)+'</p>'+tags(p.tags)+'</div></article>').join('')+'</div>':'<p class="home-empty">記事はまだありません。</p>')+'</section></div>';
  document.querySelectorAll('[data-home-mode]').forEach(b=>b.addEventListener('click',()=>{homeMode=b.dataset.homeMode;renderHomeDeals();}));
  renderHomeDeals();renderHomeFavorites();
}


const myState={mode:'favorites',platform:'all',q:'',sort:'title'};
const myModes={favorites:'お気に入り',owned:'購入済み',candidates:'購入候補',deals:'セール'};
function myRows(mode=myState.mode,all=false){return MevaLibrary.rows(games,personal,{mode,platform:all?'all':myState.platform,q:all?'':myState.q,sort:myState.sort});}
function myCounts(){
  return Object.fromEntries(Object.keys(myModes).map(mode=>[mode,myRows(mode,true).length]));
}
function myCard(r){
  const g=r.game,href='./games/'+encodeURIComponent(g.id)+'/';
  const deals=r.deals.map(o=>{
    const record=(recordIndex.get(g.id)||[]).includes(o.platform),urgent=urgentEnd(o);
    return '<div class="my-deal"><strong>'+esc(o.platform)+' '+money(o.price)+'</strong><span class="discount '+heat(o)+'">−'+pct(o)+'%</span>'+(o.memberOnly?'<small>会員限定</small>':'')+(record?'<small class="my-alert">掲載履歴最安更新</small>':'')+(urgent?'<small class="my-alert">'+esc(urgent)+'</small>':'')+storeLink(o)+'</div>';
  }).join('');
  return '<article class="my-card" data-my-id="'+esc(g.id)+'"><div class="my-card-cover"><a href="'+href+'" aria-label="'+esc(g.title)+'">'+thumb(g)+'</a>'+favoriteButton(g)+'</div><div class="my-card-body"><h3><a href="'+href+'">'+esc(g.title)+'</a></h3><div class="my-ownership">'+(r.owned.length?'<span>購入済み：'+esc(r.owned.join('・'))+'</span>':'')+(r.candidates.length?'<span>候補：'+esc(r.candidates.join('・'))+'</span>':'')+'</div>'+ownedControls(g)+candidateControls(g)+(deals?'<div class="my-deals">'+deals+'</div>':myState.mode==='deals'?'':'<p class="muted">対象の開催中セールなし</p>')+'</div></article>';
}
function renderMyRows(){
  const target=document.querySelector('#my-results');if(!target)return;
  const focus=document.activeElement,focusId=focus?.dataset?.ownedId||focus?.dataset?.candidateId||focus?.dataset?.favorite,focusPlatform=focus?.dataset?.ownedPlatform||focus?.dataset?.candidatePlatform,focusKind=focus?.hasAttribute('data-owned-id')?'owned':focus?.hasAttribute('data-candidate-id')?'candidate':'favorite';
  const counts=myCounts(),rows=myRows();
  document.querySelectorAll('[data-my-mode]').forEach(b=>{const mode=b.dataset.myMode;b.textContent=myModes[mode]+' '+counts[mode];b.setAttribute('aria-pressed',String(mode===myState.mode));});
  document.querySelector('#my-count').textContent=rows.length+' / '+counts[myState.mode]+'作品';
  target.innerHTML=rows.length?'<div class="my-grid">'+rows.map(myCard).join('')+'</div>':'<div class="empty">該当する作品はありません。<p><a href="#games">ゲーム一覧から探す →</a></p></div>';
  if(focusId){const replacement=[...target.querySelectorAll(focusKind==='favorite'?'[data-favorite]':'[data-'+focusKind+'-id]')].find(x=>(x.dataset.favorite||x.dataset[focusKind+'Id'])===focusId&&(!focusPlatform||x.dataset[focusKind+'Platform']===focusPlatform));if(replacement&&!replacement.disabled)replacement.focus({preventScroll:true});}
}
function renderMyQueries(){
  const target=document.querySelector('#my-queries');if(!target)return;
  target.innerHTML=personal.queries.length?'<div class="my-query-list">'+personal.queries.map((q,i)=>'<div><a href="'+esc(q.hash)+'">'+esc(q.name)+'</a><button type="button" class="reset" data-delete-query="'+i+'">削除</button></div>').join('')+'</div>':'<p class="muted">ゲーム一覧・ブログの「条件保存」から追加できます。</p>';
}
function renderMy(){
  app.innerHTML='<div class="my-page"><div class="section-head compact-head"><h1>マイページ</h1><span class="muted">この端末のライブラリ</span></div><div class="my-tabs" role="group" aria-label="ライブラリ種別">'+Object.entries(myModes).map(([k,v])=>'<button type="button" data-my-mode="'+k+'" aria-pressed="'+(myState.mode===k)+'">'+v+'</button>').join('')+'</div><div class="my-filter"><label class="sr-only" for="my-q">作品検索</label><input type="search" id="my-q" placeholder="作品名・特徴を検索" value="'+esc(myState.q)+'"><label class="sr-only" for="my-platform">機種</label><select id="my-platform">'+opts([['all','全機種'],...platforms.map(p=>[p,p])],myState.platform)+'</select><label class="sr-only" for="my-sort">並び順</label><select id="my-sort">'+opts([['title','作品名順'],['discount','割引率順'],['ending','終了日順']],myState.sort)+'</select></div><p id="my-count" class="muted" role="status"></p><div id="my-results"></div><section class="my-section"><h2>保存した検索条件</h2><div id="my-queries"></div></section><section class="my-section"><details><summary>バックアップ・復元</summary><p class="muted">お気に入り・購入済み・購入候補・検索条件をJSONファイルで保存します。ログイン・同期・通知はありません。ブラウザのデータ削除に備えて保存してください。</p><div class="my-backup"><button type="button" class="secondary" id="my-export">エクスポート</button><label for="my-import-mode">復元方法</label><select id="my-import-mode"><option value="merge">既存データに統合</option><option value="replace">既存データを上書き</option></select><label for="my-import">JSONファイルを選択</label><input type="file" id="my-import" accept=".json,application/json"><button type="button" class="secondary" id="my-import-apply">内容を確認して復元</button><p id="my-backup-status" role="status" class="muted"></p></div></details></section></div>';
  document.querySelectorAll('[data-my-mode]').forEach(b=>b.onclick=()=>{myState.mode=b.dataset.myMode;renderMyRows();});
  for(const [id,k] of [['my-q','q'],['my-platform','platform'],['my-sort','sort']])document.querySelector('#'+id).addEventListener(k==='q'?'input':'change',e=>{myState[k]=e.target.value;renderMyRows();});
  document.querySelector('#my-export').onclick=()=>{
    if(!window.confirm('この端末のライブラリ情報をJSONファイルに保存しますか？'))return;
    const blob=new Blob([JSON.stringify(MevaLibrary.serialize(personal),null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='meva-library-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  document.querySelector('#my-import-apply').onclick=async()=>{
    const file=document.querySelector('#my-import').files?.[0],status=document.querySelector('#my-backup-status'),replace=document.querySelector('#my-import-mode').value==='replace';
    if(!file){status.textContent='ファイルを選択してください。';return;}
    try{
      if(file.size>2000000)throw Error('ファイルが大きすぎます。');
      const incoming=MevaLibrary.parseBackup(await file.text());if(!status.isConnected)return;
      const preview='お気に入り '+incoming.favorites.size+'件／購入済み '+incoming.owned.size+'機種／購入候補 '+incoming.candidates.size+'機種／検索条件 '+incoming.queries.length+'件';
      if(!window.confirm(preview+'\n'+(replace?'現在のデータをすべて上書きします。':'現在のデータに統合します。')+'復元しますか？'))return;
      const merged=MevaLibrary.combine(personal,incoming,replace);
      // Purchased platforms must not remain active purchase candidates.
      for(const k of merged.owned)merged.candidates.delete(k);
      Object.assign(personal,merged);const saved=savePersonal();renderMyRows();renderMyQueries();loadRecordIndex();status.textContent=saved?'復元しました。':'復元しましたが端末に保存できませんでした。';
      document.querySelector('#my-import').value='';
    }catch(e){status.textContent='復元できません：'+e.message;}
  };
  renderMyRows();renderMyQueries();loadRecordIndex();
}
document.addEventListener('click',e=>{
  const save=e.target.closest?.('[data-save-query]');
  if(save){
    const hash=listHash(save.dataset.saveQuery);if(!MevaLibrary.hashOk(hash))return;
    const old=personal.queries.find(q=>q.hash===hash);
    const label=window.prompt('検索条件の名前',old?.name||(save.dataset.saveQuery==='games'?'ゲーム検索':'ブログ検索'));
    if(label===null||!label.trim())return;
    if(label.trim().length>80){window.alert('名前は80文字以内にしてください。');return;}
    if(old)old.name=label.trim();else personal.queries.push({name:label.trim(),hash});
    saveLibraryOrWarn();save.textContent='保存済み';setTimeout(()=>{if(save.isConnected)save.textContent='条件保存';},1200);
    return;
  }
  const del=e.target.closest?.('[data-delete-query]');
  if(del){const i=Number(del.dataset.deleteQuery);if(!Number.isInteger(i)||!personal.queries[i])return;personal.queries.splice(i,1);saveLibraryOrWarn();renderMyQueries();}
});

function baseRoute(hash){
  const raw=hash||'#home';
  const body=raw.slice(1),qAt=body.indexOf('?');
  const path=qAt<0?body:body.slice(0,qAt),query=qAt<0?'':body.slice(qAt+1);
  let [page,id]=path.split('/');
  try{id=decodeURIComponent(id||'');}catch{id='';}
  if(page==='game')return {hash:'#games',page:'games',id:'',query:''};
  if(page==='post')return {hash:raw,page,id,query:''};
  if(!['home','games','blog','my'].includes(page))page='home';
  return {hash:'#'+page+(query?'?'+query:''),page,id:'',query};
}
function renderBase(base){
  if(renderedBase===base.hash)return;
  if(renderedBase?.split('?')[0]==='#blog')blogScroll=window.scrollY;
  hideGameDialog();
  if(base.page==='games'||base.page==='blog')restoreListState(base.page,base.query);
  document.querySelectorAll('[data-nav]').forEach(a=>{const active=a.dataset.nav===(base.page==='post'?'blog':base.page);a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  renderedBase=base.hash;const token=++baseRenderToken;
  if(base.page==='home')renderHome();else if(base.page==='games')renderGames();else if(base.page==='my')renderMy();else if(base.page==='post')renderPost(base.id,token);else renderBlog(true);
  window.scrollTo(0,0);
}
function route(){
  const hash=location.hash;
  const [page,rawId]=hash.slice(1).split('?')[0].split('/');
  if(page==='game'){
    let id;try{id=decodeURIComponent(rawId||'');}catch{id='';}
    const g=games.find(x=>x.id===id);
    if(!g){hideGameDialog();renderBase(baseRoute('#games'));return;}
    const origin=history.state?.mevaGame===hash?history.state.mevaBase:null;
    renderBase(baseRoute(origin||'#games'));showGameDialog(g);return;
  }
  hideGameDialog();renderBase(baseRoute(hash));
}
function initialSkeleton(){
  const isGame=location.hash.startsWith('#game');
  const cards=Array.from({length:isGame?4:3},()=>isGame?'<div class="game-card skeleton-card"><span class="skeleton-cover"></span><div class="skeleton-copy"><i></i><i></i><i></i><i></i><i></i></div></div>':'<div class="post-card skeleton-card"><span class="skeleton-banner"></span><div class="skeleton-copy"><i></i><i></i><i></i></div></div>').join('');
  app.innerHTML='<p class="sr-only" role="status">読み込み中…</p><div class="skeleton-heading" aria-hidden="true"></div><div class="skeleton-search" aria-hidden="true"></div><div class="'+(isGame?'game-grid':'posts')+'" aria-hidden="true">'+cards+'</div>';
}
async function init(){initialSkeleton();try{const results=await Promise.all([fetchJson('./data/games.json'),fetchJson('./data/posts/index.json'),fetchJson('./data/taxonomy.json').catch(e=>{console.warn('Tag dictionary unavailable',e);return null;})]);[games,posts,taxonomy]=results;buildFirstSeen();loadRecordIndex();window.addEventListener('hashchange',route);route();}catch(e){app.innerHTML='<div class="empty">データの読み込みに失敗しました。HTTPサーバー経由で開いてから再読み込みしてください。</div>';console.error(e);}}
function initTheme(){
  const select=document.querySelector('#theme-select');
  if(!select)return;
  const root=document.documentElement,query=matchMedia('(prefers-color-scheme: dark)');
  const apply=()=>{
    const mode=select.value;
    if(mode==='auto')delete root.dataset.theme;else root.dataset.theme=mode;
    const dark=mode==='dark'||(mode==='auto'&&query.matches);
    document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{
      if(mode==='auto'){m.content=m.media.includes('dark')?'#0e1a19':'#087f78';}
      else m.content=dark?'#0e1a19':'#087f78';
    });
  };
  select.value=root.dataset.theme==='dark'||root.dataset.theme==='light'?root.dataset.theme:'auto';
  select.addEventListener('change',()=>{try{localStorage.setItem('meva-theme',select.value);}catch(e){}apply();});
  query.addEventListener?.('change',apply);apply();
}
initTheme();
init();