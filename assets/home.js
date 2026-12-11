'use strict';
// Home discovery uses confirmed catalog observations and published articles only.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./pricing.js'));else root.MevaHome=factory(root.MevaPricing);})(typeof globalThis!=='undefined'?globalThis:this,function homeFactory(pricing){
  const modes=['discount','savings','ending'];
  const titleCompare=(a,b)=>a.title.localeCompare(b.title,'ja')||a.id.localeCompare(b.id);
  function rank(games,mode='discount',now=Date.now(),exclude=()=>false){
    if(!modes.includes(mode))throw Error('Invalid home ranking mode');
    const value=o=>mode==='discount'?pricing.pct(o):mode==='savings'?(Number.isFinite(o.regular)&&o.regular>=o.price?o.regular-o.price:null):(o.saleEnd?Date.parse(o.saleEnd):null);
    const direction=mode==='ending'?1:-1;
    const rows=[];
    for(const game of games){
      const eligible=game.offers.filter(o=>!exclude(game,o)&&pricing.active(o,now)&&Number.isFinite(o.price)&&o.price>=0&&typeof o.memberOnly==='boolean')
        .map(offer=>({offer,value:value(offer)}))
        .filter(r=>Number.isFinite(r.value)&&(mode==='ending'?r.value>now&&r.value-now<=48*3600000:r.value>0))
        .sort((a,b)=>direction*(a.value-b.value)||Number(a.offer.memberOnly)-Number(b.offer.memberOnly)||a.offer.price-b.offer.price||a.offer.platform.localeCompare(b.offer.platform));
      if(eligible.length)rows.push({game,...eligible[0]});
    }
    return rows.sort((a,b)=>direction*(a.value-b.value)||Number(a.offer.memberOnly)-Number(b.offer.memberOnly)||titleCompare(a.game,b.game));
  }
  function newest(games,posts){
    const first=new Map();
    for(const post of posts)for(const id of post.games||[])if(!first.has(id)||post.date<first.get(id))first.set(id,post.date);
    return games.filter(g=>first.has(g.id)).map(game=>({game,date:first.get(game.id)})).sort((a,b)=>b.date.localeCompare(a.date)||titleCompare(a.game,b.game));
  }
  return {modes,rank,newest};
});
