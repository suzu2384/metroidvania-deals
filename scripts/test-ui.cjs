'use strict';
// Run actual Chromium layout and pointer tests against the repository, without external requests.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn,spawnSync}=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');let profile;
const browser=process.env.CHROME_BIN||['google-chrome','chromium','chromium-browser'].find(x=>spawnSync('which',[x]).status===0);
if(!browser)throw Error('Chromium/Chrome required');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const seo=/^\/(games|articles)(\/|$)/.test(pathname)||pathname==='/sitemap.xml';
  const file=path.resolve(root,(seo?'_seo':'.')+pathname+(pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp'};
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
let chrome,socket;
async function main(){
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let pages,lastError;
  // Retry startup only, not failed UI assertions. Each attempt gets a clean profile.
  for(let attempt=1;attempt<=3;attempt++){
    profile=fs.mkdtempSync(path.join(os.tmpdir(),'meva-ui-'));
    let stderr='',spawnError;
    chrome=spawn(browser,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
    chrome.on('error',e=>{spawnError=e;});
    chrome.stderr.on('data',b=>{stderr=(stderr+b.toString()).slice(-4000);});
    const portFile=path.join(profile,'DevToolsActivePort');
    try{
      for(let i=0;i<200;i++){
        if(spawnError)throw spawnError;
        if(chrome.exitCode!==null)throw Error('Chrome exited: '+chrome.exitCode);
        if(fs.existsSync(portFile)){
          try{
            const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
            if(/^\d+$/.test(port)){
              const r=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)});
              const candidate=await r.json();
              if(candidate.some(p=>p.type==='page'&&p.webSocketDebuggerUrl)){pages=candidate;break;}
            }
          }catch(e){lastError=e;}
        }
        await delay(100);
      }
      if(!pages)throw Error('DevTools startup timed out');
      break;
    }catch(e){
      lastError=e;console.warn('Chrome startup attempt '+attempt+': '+e.message+'\n'+stderr);
      chrome.kill();await delay(500);
      try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
    }
  }
  if(!pages)throw Error('Chrome startup failed after three attempts: '+lastError?.message);
  socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
  let seq=0;const pending=new Map();
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(!m.id||!pending.has(m.id))return;const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(m.error.message)):r(m.result);});
  const call=(method,params={})=>new Promise((r,j)=>{const id=++seq;pending.set(id,[r,j]);socket.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const waitFor=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);};
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['https://*','http://images.igdb.com/*']});
  await call('Page.enable');
  const viewport=(width,height,dpr=1)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
  // The approved corner arrangement must preserve the original layout at all screen densities.
  const headingViewports=[[1920,1080,1],[1280,900,2],[768,900,1],[640,900,2],[375,667,3],[320,568,1]];
  async function verifyHeading(width,page){
    const character=page==='games'?'medi':'vaal';
    const card=page==='games'?'.game-card:not(.skeleton-card)':'.post-card';
    const size=width>=1024?66:width<=359?56:width<=640?66:56;
    const result=await evaluate(`(()=>{const h=document.querySelector('#app>.section-head'),a=h.querySelector('.heading-mascot-${character}'),t=h.querySelector('h1'),c=h.querySelector('.compact-counts,#post-count'),r=e=>e.getBoundingClientRect(),hr=r(h),ar=r(a),tr=r(t),cr=r(c),s=getComputedStyle(a),p=getComputedStyle(h,'::before');return {height:hr.height,width:ar.width,artHeight:ar.height,left:ar.left-hr.left,artRight:ar.right,titleLeft:tr.left,titleRight:tr.right,countLeft:cr.left,countRight:cr.right,barRight:hr.right,artTop:ar.top,barTop:hr.top,artBottom:ar.bottom,barBottom:hr.bottom,titleFits:t.scrollWidth<=t.clientWidth+1,overflow:document.documentElement.scrollWidth>innerWidth+1,position:s.backgroundPosition,image:s.backgroundImage,count:document.querySelectorAll('.heading-mascot').length,hidden:a.getAttribute('aria-hidden')==='true',cornerCrosses:hr.left+parseFloat(p.left)>ar.left&&hr.left+parseFloat(p.left)<ar.right,headerCollision:[...document.querySelectorAll('.site-header .brand,.site-header nav')].some(e=>{const er=r(e);return ar.left<er.right&&ar.right>er.left&&ar.top<er.bottom&&ar.bottom>er.top})}})()`);
    assert.equal(result.height,width<=640?54:50);
    assert.ok(result.count===1&&result.hidden&&Math.abs(result.left)<=1&&result.width>=32&&Math.abs(result.artHeight-result.width)<1&&result.cornerCrosses&&!result.headerCollision,JSON.stringify(result));
    if(width<=640) assert.ok(result.artTop<result.barTop,JSON.stringify(result));
    assert.ok(result.titleFits&&!result.overflow&&result.artRight<=result.titleLeft+1&&result.titleRight<=result.countLeft+1&&result.countRight<=result.barRight+1&&result.artBottom<=result.barBottom+1,JSON.stringify(result));
    assert.ok(result.position.startsWith(page==='games'?'100%':'0%')&&result.image.includes('image-set('));
    for(const density of [1,2,3]){
      const sprite='heading-corner-'+size+'-'+density+'x.webp',px=size*density;
      assert.ok(result.image.includes(sprite+'?v=1.30.2'),result.image);
      assert.ok(await evaluate('(()=>{const i=new Image();i.src="./assets/'+sprite+'";return i.decode().then(()=>i.naturalWidth==='+2*px+'&&i.naturalHeight==='+px+')})()'));
    }
    const geo=`JSON.stringify(['#app>.section-head','.filters',${JSON.stringify(card)}].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height]}))`;
    const before=await evaluate(geo);
    await evaluate('document.querySelector(".heading-mascot").style.display="none"');
    assert.equal(await evaluate(geo),before,'Header mascot changed section/filter/card geometry');
    await evaluate('document.querySelector(".heading-mascot").style.display=""');
    console.log('Heading mascot',width,page,JSON.stringify(result));
  }
  const base='http://127.0.0.1:'+server.address().port+'/index.html';
  await viewport(1280,900);
  const origin=base.replace(/index\.html$/,'');
  const staticGame=await fetch(origin+'games/blasphemous/');
  assert.equal(staticGame.status,200);
  const gameHtml=await staticGame.text();
  assert.ok(gameHtml.includes('rel="canonical"')&&gameHtml.includes('機種別の最終確認価格')&&gameHtml.includes('og:title'));
  assert.ok(gameHtml.includes('The Game Kitchen')&&gameHtml.includes('2019-09-10')&&gameHtml.includes('Steam公式商品ページ'));
  assert.equal((await fetch(origin+'games/')).status,200);
  assert.equal((await fetch(origin+'articles/')).status,200);
  const comicStatic=await (await fetch(origin+'articles/2026-12-18-comic-001/')).text();
  assert.ok(comicStatic.includes('【4コマ漫画 第1話】セールの魔力')&&comicStatic.includes('../../assets/comics/meva-comic-001.webp')&&comicStatic.includes('MEVA MANGA'));
  const sitemap=await (await fetch(origin+'sitemap.xml')).text();
  assert.ok(sitemap.includes('/games/blasphemous/')&&sitemap.includes('/articles/'));
  await call('Page.navigate',{url:origin+'games/blasphemous/'});
  await waitFor('!!document.querySelector(".seo-price-table")');
  assert.deepEqual(await evaluate('[...document.querySelectorAll("nav .site-nav-label")].map(a=>a.textContent)'),['ブログ','ゲーム一覧']);
  assert.ok(await evaluate('document.querySelector("nav a:last-child").hash==="#games"'));
  assert.equal(await evaluate('document.querySelectorAll(".seo-price-table tbody tr").length'),4);
  assert.ok(await evaluate('!document.querySelector(".heading-mascot")'));
  await viewport(375,667);await delay(100);
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'static page mobile overflow');
  await viewport(1280,900);
  await call('Page.navigate',{url:base});
  await waitFor('document.querySelectorAll(".post-card:not(.skeleton-card)").length>0&&document.documentElement.dataset.sitePage==="blog"');
  assert.equal(await evaluate('location.hash'),'');
  // Check chronological order independently of the comic's position.
  const postDates=await evaluate('[...document.querySelectorAll(".post-card time")].map(t=>t.dateTime)');
  assert.ok(postDates.length>0&&postDates.every((d,i)=>i===0||postDates[i-1]>=d),'Posts must be newest first');
  // Locate the comic by its stable article link, expanding pagination if needed.
  const comicCard=String.raw`[...document.querySelectorAll('.post-card')].find(c=>c.querySelector('h3 a[href="./articles/2026-12-18-comic-001/"]'))`;
  while(!await evaluate('!!('+comicCard+')')){
    assert.ok(await evaluate('!!document.querySelector("#more-posts")'),'Comic article missing from list');
    const count=await evaluate('document.querySelectorAll(".post-card").length');
    await evaluate('document.querySelector("#more-posts").click()');
    await waitFor('document.querySelectorAll(".post-card").length>'+count);
  }
  await evaluate('('+comicCard+').scrollIntoView({block:"center"})');
  await waitFor('('+comicCard+').querySelector(".post-comic-cover")?.complete');
  assert.equal(await evaluate('('+comicCard+').querySelector("h3").textContent'),'【4コマ漫画 第1話】セールの魔力');
  assert.equal(await evaluate('('+comicCard+').querySelector(".post-cover-label").textContent'),'4コマ漫画 / MEVA MANGA');
  assert.ok(await evaluate('(()=>{const i=('+comicCard+').querySelector(".post-comic-cover");return i.complete&&i.naturalWidth===600&&i.naturalHeight===300})()'));
  assert.equal(await evaluate('document.querySelector("[data-nav=blog]").getAttribute("aria-current")'),'page');
  assert.deepEqual(await evaluate('[...document.querySelectorAll("nav [data-nav]")].map(a=>a.dataset.nav)'),['blog','games']);
  assert.ok(await evaluate('!!document.querySelector(".heading-mascot-vaal")'));
  for(const [width,height] of [[1280,900],[375,667],[320,568]]){
    await viewport(width,height);await delay(100);
    assert.ok(await evaluate('document.querySelector("[data-nav=blog]").getBoundingClientRect().left<document.querySelector("[data-nav=games]").getBoundingClientRect().left'));
    assert.ok(await evaluate('(()=>{const c=('+comicCard+'),a=c.querySelector(".post-cover-art").getBoundingClientRect(),l=c.querySelector(".post-cover-label").getBoundingClientRect();return innerWidth>800||a.right<=l.left+1})()'));
  }
  await viewport(375,667);
  await evaluate('location.hash="#post/2026-12-18-comic-001"');
  await waitFor('document.querySelector(".comic-figure img")?.complete');
  assert.ok(await evaluate('(()=>{const i=document.querySelector(".comic-figure img"),r=i.getBoundingClientRect();return i.naturalWidth===1520&&i.naturalHeight===3080&&getComputedStyle(i).objectFit==="contain"&&r.width<=document.querySelector("article.detail").clientWidth&&document.documentElement.scrollWidth<=innerWidth+1&&getComputedStyle(document.querySelector("article.detail>time"),"::before").content.includes("MEVA MANGA")})()'));
  await evaluate('location.hash="#blog"');
  await waitFor('document.querySelectorAll(".post-card").length>0');
  await viewport(1280,900);
  await evaluate('document.querySelector("[data-nav=games]").click()');
  await waitFor('document.querySelectorAll(".game-card").length>10');
  assert.equal(await evaluate('document.querySelector("[data-nav=games]").getAttribute("aria-current")'),'page');
  assert.ok(await evaluate('!!document.querySelector(".heading-mascot-medi")'));
  await evaluate('document.querySelector(".brand").click()');
  await waitFor('!!document.querySelector(".heading-mascot-vaal")&&location.hash==="#blog"');
  await evaluate('document.querySelector("[data-nav=games]").click()');
  await waitFor('document.querySelectorAll(".game-card").length>10');
  assert.equal(await evaluate('document.querySelectorAll("footer .feed-links a").length'),7);
  assert.ok(await evaluate('document.documentElement.dataset.theme==="light"&&getComputedStyle(document.documentElement).colorScheme==="light"&&!document.querySelector(".theme-control")&&!!document.querySelector(".site-approved-logo")'));
  assert.ok(await evaluate('getComputedStyle(document.querySelector(".game-card .thumb")).backgroundImage.includes("site-cover-approved.svg")&&getComputedStyle(document.querySelector(".game-card .thumb"),"::after").content==="none"'));
  assert.ok(await evaluate('getComputedStyle(document.querySelector(".section-head h1"),"::before").content.includes("GAME CATALOG")'));
  assert.equal((await fetch(origin+'assets/site-cover-approved.svg')).status,200);
  assert.ok(await evaluate('!!document.querySelector(".list-quick #g-sale")&&!!document.querySelector(".list-quick #g-favoriteOnly")'));
  for(const [width,height,dpr] of headingViewports){
    await viewport(width,height,dpr);await delay(100);
    await verifyHeading(width,'games');
    const m=await evaluate(`(()=>{const c=document.querySelector('.game-card');return {overflow:document.documentElement.scrollWidth>innerWidth+1,first:c.getBoundingClientRect().bottom};})()`);
    assert.ok(!m.overflow&&m.first<=height,width+'px list first view '+JSON.stringify(m));
    assert.ok(await evaluate('(()=>{const s=getComputedStyle(document.body,"::before"),c=document.querySelector(".game-card"),a=document.querySelector(".site-nav-icon");return s.backgroundImage.includes("site-map-original.svg")&&Math.abs(Number(s.opacity)-(innerWidth<=640?.24:.14))<.001&&parseFloat(getComputedStyle(c).borderTopLeftRadius)===8&&c.querySelectorAll(".card-offer").length===4&&a.getBoundingClientRect().width>0})()'));
    console.log('List viewport',width,height,JSON.stringify(m));
  }
  // Approved zero-result mascots, deterministic coverage of both random branches.
  assert.ok(await evaluate('!document.querySelector(".mascot-search-zero")'));
  await evaluate('window.__originalRandom=Math.random');
  for(const [width,height] of [[1280,900],[375,667],[320,568]]){
    await viewport(width,height);
    for(const [random,name] of [[0.1,'vaal'],[0.9,'medi']]){
      await evaluate('Math.random=()=>'+random);
      await evaluate('(()=>{const q=document.querySelector("#g-q");q.value="MEVA_NO_MATCH_20261216";q.dispatchEvent(new Event("input",{bubbles:true}));})()');
      await waitFor('document.querySelector(".mascot-search-zero img")?.naturalWidth>0');
      assert.ok(await evaluate('new URL(document.querySelector(".mascot-search-zero img").src).pathname.endsWith("'+name+'-zero.webp")'));
      assert.ok(await evaluate('(()=>{const img=document.querySelector(".mascot-search-zero img");return img.naturalWidth>=324&&img.naturalHeight>=432})()'), 'Zero-result illustration resolution is too low: '+name);
      assert.equal(await evaluate('Math.round(document.querySelector(".mascot-search-zero img").getBoundingClientRect().height)'),width<=640?112:144);
      assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1&&getComputedStyle(document.querySelector(".mascot-search-zero img")).objectFit==="contain"&&!document.querySelector(".game-card")'));
      await evaluate('document.querySelector("#g-zero-reset").click()');
      await waitFor('document.querySelectorAll(".game-card").length>10&&!document.querySelector(".mascot-search-zero")');
    }
  }
  await evaluate('Math.random=window.__originalRandom;delete window.__originalRandom');
  await evaluate('document.querySelector("#g-favoriteOnly").click()');
  await waitFor('!!document.querySelector("#game-results .empty")');
  assert.ok(await evaluate('!document.querySelector(".mascot-search-zero")'));
  await evaluate('document.querySelector("#g-reset").click()');
  await waitFor('document.querySelectorAll(".game-card").length>10');
  await viewport(1280,900);
  await evaluate('document.querySelector("#g-sale").click()');
  assert.ok(await evaluate('new URLSearchParams(location.hash.split("?")[1]).get("sale")==="1"'));
  await evaluate('document.querySelector("#g-sale").click()');
  await evaluate('document.querySelector("#g-toggle").click()');
  await evaluate('document.querySelector("[data-tag-groups=games] .feature-group summary").click()');
  await waitFor('!!document.querySelector("[data-tag-groups=games] .feature-group[open] input")');
  await evaluate('document.querySelector("[data-tag-groups=games] .feature-group[open] .feature-definitions summary").click()');
  assert.ok(await evaluate('!!document.querySelector("[data-tag-groups=games] .feature-definitions[open] dd")'));
  await evaluate('document.querySelector("#g-toggle").click()');
  await evaluate('location.hash="#games?generalOnly=1&minSavings=500&endingSoon=1&historyLow=1&sort=price&direction=asc"');
  await waitFor('document.querySelector("#g-generalOnly")?.checked&&document.querySelector("#g-historyLow")?.checked&&document.querySelector("#g-endingSoon")?.checked&&document.querySelector("#g-minSavings")?.value==="500"');
  await waitFor('!document.querySelector("#game-results").textContent.includes("読み込み中")');
  assert.ok(await evaluate('!document.querySelector("#retry-lows")&&document.querySelector("#g-sort").value==="price"'));
  assert.ok(await evaluate('document.querySelector("#g-toggle").textContent.includes("(4)")'));
  assert.ok(await evaluate('Array.from(document.querySelectorAll(".game-card")).every(c=>c.querySelector(".card-offer[data-matches=true]"))'));
  await evaluate('document.querySelector("#g-reset").click()');
  await waitFor('document.querySelectorAll(".game-card").length>10&&!document.querySelector("#g-historyLow").checked');
  assert.ok(await evaluate('!new URLSearchParams(location.hash.split("?")[1]).has("minSavings")&&document.querySelector("#g-sort").value==="price"'));
  await evaluate('location.hash="#games"');
  await waitFor('document.querySelector("#g-sort").value==="discount"');
  await evaluate('location.hash="#blog"');
  await waitFor('document.querySelectorAll(".post-card").length>0&&document.documentElement.dataset.sitePage==="blog"');
  assert.ok(await evaluate('!document.querySelector(".blog-rss")&&document.querySelectorAll("footer .feed-links a").length===7&&getComputedStyle(document.querySelector(".section-head h1"),"::before").content.includes("MEVA JOURNAL")'));
  for(const [width,height,dpr] of headingViewports){
    await viewport(width,height,dpr);await delay(100);
    await verifyHeading(width,'blog');
  }
  await viewport(1280,900);
  await evaluate('location.hash="#home"');
  await waitFor('document.querySelectorAll(".game-card").length>10&&location.hash==="#games"');
  await evaluate('document.querySelector(".game-card .game-cover-wrap a").click()');
  await waitFor('document.querySelector("#game-dialog").open');
  assert.ok(await evaluate('document.querySelector(".share-bar").dataset.shareUrl.includes("/games/")'));
  assert.equal(await evaluate('document.querySelectorAll("[data-candidate-id]").length'),0);
  await evaluate('document.querySelector(".dialog-close").click()');
  await waitFor('!document.querySelector("#game-dialog").open&&!!document.querySelector("#game-results")');
  await call('Page.navigate',{url:base+'#games'});
  await waitFor('document.querySelectorAll(".game-card").length>10');
  const filterCheck=await evaluate(`(()=>{const p=MevaPricing.aggregate([{platform:'Steam',price:100,regular:200,discount:50,memberOnly:false,saleEnd:null}]);return p.price===100&&p.discount===50&&p.cheapestPlatforms.has('Steam');})()`);
  assert.equal(filterCheck,true,'pricing module must load before app');
  await evaluate('location.hash="#games?tags="+encodeURIComponent("アクション")');
  await waitFor(`Array.from(document.querySelectorAll('input[name="g-tags"]')).some(e=>e.value==='アクション'&&e.checked)`);
  assert.ok(await evaluate('document.querySelectorAll(".game-card").length>0'),'legacy tag URL must remain usable');
  await evaluate('location.hash="#games"');
  await waitFor('document.querySelectorAll(".game-card").length>10');
  const favorite=await evaluate(String.raw`
    (()=>{const c=document.querySelector('.game-card'),b=c.querySelector('.favorite-toggle'),thumb=c.querySelector('.thumb');
      let img=thumb.querySelector('.thumb-image');if(!img){img=document.createElement('img');img.className='thumb-image';thumb.append(img);}
      img.src='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150" fill="red"/></svg>';
      b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {id:b.dataset.favorite,x:r.x+r.width/2,y:r.y+r.height/2,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b};})()
  `);
  assert.equal(favorite.hit,true,'favorite button covered by image');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:favorite.x,y:favorite.y,button:'left',clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:favorite.x,y:favorite.y,button:'left',clickCount:1});
  await waitFor('document.querySelector("[data-favorite=\\"'+favorite.id+'\\"]")?.getAttribute("aria-pressed")==="true"');
  assert.equal(await evaluate('document.querySelector("#game-dialog").open'),false,'favorite must not open modal');
  await evaluate('location.hash="#game/blasphemous"');
  await waitFor('document.querySelector("#game-dialog").open&&document.querySelectorAll(".detail-offer").length===4');
  await waitFor('document.querySelectorAll(".history-low").length>0');
  await waitFor('!!document.querySelector(".history-chart")');
  await evaluate('document.querySelector(".history-platform").value="Steam";document.querySelector(".history-platform").dispatchEvent(new Event("change"))');
  assert.ok(await evaluate('document.querySelectorAll(".history-chart .history-point").length>=2'));
  await evaluate('document.querySelector(".history-records summary").click()');
  assert.ok(await evaluate('document.querySelector(".history-records").open&&document.querySelectorAll(".history-records tbody tr").length>=2'));
  await evaluate('document.querySelector(".history-platform").value="Xbox";document.querySelector(".history-platform").dispatchEvent(new Event("change"))');
  assert.ok(await evaluate('!document.querySelector(".history-chart")&&document.querySelector(".history-content").textContent.includes("記録はありません")'));
  await evaluate('document.querySelector(".history-platform").value="Steam";document.querySelector(".history-platform").dispatchEvent(new Event("change"))');
  assert.ok(await evaluate('document.querySelector("#game-dialog .game-profile").textContent.includes("The Game Kitchen")'));
  assert.ok(await evaluate('document.querySelector("#game-dialog .profile-source a").href.includes("/app/774361/")'));
  for(const width of [1280,768,641,640,375,320]){
    await viewport(width,900);await delay(100);
    const layout=await evaluate(String.raw`
      (()=>{const rows=[...document.querySelectorAll('.detail-offer')],rect=e=>e.getBoundingClientRect(),dialog=document.querySelector('#game-dialog'),hero=document.querySelector('.detail-hero'),cover=rect(hero.querySelector('.thumb')),intro=rect(hero.querySelector('.detail-intro')),prices=rect(document.querySelector('.detail-prices')),body=document.querySelector('.dialog-body'),header=document.querySelector('.header-inner'),nav=rect(header.querySelector('nav')),brand=rect(header.querySelector('.brand'));
      const overlaps=rows.flatMap((r,i)=>{const a=rect(r);return [...r.children].filter(e=>{const b=rect(e);return b.width>0&&b.height>0&&(b.bottom>a.bottom+1||b.top<a.top-1||b.right>a.right+1||b.left<a.left-1);}).map(e=>i+':'+e.className);});
      return {overlaps,heights:rows.map(r=>rect(r).height),heroOk:cover.right<=intro.left+1&&Math.max(cover.bottom,intro.bottom)<=prices.top+1,bodyOk:body.scrollWidth<=body.clientWidth+1,modalOk:rect(dialog).width<=innerWidth,headerOk:brand.left>=nav.right-1&&Math.abs((nav.top+nav.bottom-brand.top-brand.bottom)/2)<=1,headerFits:header.scrollWidth<=header.clientWidth+1};})()
    `);
    assert.deepEqual(layout.overlaps,[],width+'px price cells overflow '+JSON.stringify(layout));
    assert.ok(Math.max(...layout.heights)-Math.min(...layout.heights)<=1,width+'px price row heights');
    assert.ok(layout.heroOk&&layout.bodyOk&&layout.modalOk&&layout.headerOk&&layout.headerFits,width+'px '+JSON.stringify(layout));
  }
  await evaluate('location.hash="#games"');
  await waitFor('!!document.querySelector("#g-favoriteOnly")&&!document.querySelector("#game-dialog").open');
  await evaluate('document.querySelector("#g-favoriteOnly").click()');
  await waitFor('document.querySelectorAll(".game-card").length===1');
  assert.ok(await evaluate('document.querySelector(".game-card [data-favorite]").getAttribute("aria-pressed")==="true"'));
  await evaluate('location.hash="#my"');
  await waitFor('location.hash==="#games"&&document.querySelector("#site-footer-backup").open');
  assert.ok(await evaluate('!document.querySelector(".settings-page")&&document.querySelectorAll("#my-export").length===1'));
  assert.ok(await evaluate('!!document.querySelector("#my-export")&&!!document.querySelector("#my-import")'));
  assert.equal(await evaluate('document.querySelector("#legacy-settings").hidden'),true);
  const saved=await evaluate('JSON.parse(localStorage.getItem("meva-library"))');
  await evaluate('localStorage.setItem("meva-library",JSON.stringify({...JSON.parse(localStorage.getItem("meva-library")),candidates:["blasphemous|Steam"],queries:[{name:"半額",hash:"#games?discount=50&sale=1"}]}))');
  await call('Page.reload');
  await waitFor('!!document.querySelector("#legacy-candidates")');
  await evaluate('document.querySelector("#site-footer-backup").open=true');
  await evaluate('window.confirm=()=>true;document.querySelector("#legacy-candidates").click()');
  assert.ok(await evaluate('JSON.parse(localStorage.getItem("meva-library")).favorites.includes("blasphemous")'));
  assert.ok(await evaluate('JSON.parse(localStorage.getItem("meva-library")).candidates.includes("blasphemous|Steam")'));
  assert.ok(await evaluate('!!document.querySelector("#legacy-settings .my-query-list a")'));
  await evaluate('document.querySelector("#legacy-settings .my-query-list a").click()');
  await waitFor('document.querySelector("#g-discount")?.value==="50"');
  assert.equal(await evaluate('document.querySelectorAll("[data-save-query]").length'),0);
  await evaluate('location.hash="#games?q="+encodeURIComponent("Thomas Happ Games LLC")');
  await waitFor('document.querySelectorAll(".game-card").length===1&&document.querySelector(".game-card h3").textContent.includes("Axiom Verge")');
  await evaluate('location.hash="#settings"');
  await waitFor('location.hash==="#games"&&document.querySelector("#site-footer-backup").open');
  await evaluate('document.querySelector("#my-import-apply").click()');
  assert.equal(await evaluate('document.querySelector("#my-backup-status").textContent'),'ファイルを選択してください。');
  await evaluate('window.confirm=()=>true;window.testBackup=null;const createBlob=URL.createObjectURL;URL.createObjectURL=b=>{window.testBackup=b;return createBlob.call(URL,b)};const clickAnchor=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!this.download)return clickAnchor.call(this)};document.querySelector("#my-export").click()');
  assert.ok(await evaluate('(async()=>window.testBackup instanceof Blob&&JSON.parse(await window.testBackup.text()).favorites.includes("blasphemous"))()'));
  await evaluate('(()=>{const d=new DataTransfer();d.items.add(new File([JSON.stringify({schemaVersion:1,favorites:["test-backup"],owned:["test-backup|Switch"],candidates:[],queries:[]})],"backup.json",{type:"application/json"}));document.querySelector("#my-import").files=d.files;document.querySelector("#my-import-apply").click()})()');
  await waitFor('document.querySelector("#my-backup-status").textContent==="復元しました。"');
  assert.ok(await evaluate('(()=>{const x=JSON.parse(localStorage.getItem("meva-library"));return x.favorites.includes("test-backup")&&x.favorites.includes("blasphemous")&&x.owned.includes("test-backup|Switch")})()'));
  await evaluate('(()=>{const d=new DataTransfer();d.items.add(new File([JSON.stringify({schemaVersion:1,favorites:["test-replace"],owned:[],candidates:[],queries:[]})],"backup.json",{type:"application/json"}));document.querySelector("#my-import-mode").value="replace";document.querySelector("#my-import").files=d.files;document.querySelector("#my-import-apply").click()})()');
  await waitFor('JSON.parse(localStorage.getItem("meva-library")).favorites.includes("test-replace")');
  assert.ok(await evaluate('JSON.parse(localStorage.getItem("meva-library")).favorites.length===1'));
  console.log('Browser UI tests passed: J-2 design, compact list, legacy routes, favorites, footer backup, price history and static SEO.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{socket?.close();chrome?.kill();server.close();await delay(250);try{if(profile)fs.rmSync(profile,{recursive:true,force:true});}catch{}});
setTimeout(()=>{if(server.listening){console.error('UI tests timed out');chrome?.kill();process.exit(1);}},150000).unref();
