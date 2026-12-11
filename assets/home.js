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
  // Counts refer to all catalog works, not the current filter result.
  function tagGroups(games,taxonomy,selected=[]){
    const counts=new Map(),legacyCounts=new Map();
    for(const g of games){
      for(const t of new Set(g.tags||[]))counts.set(t,(counts.get(t)||0)+1);
      for(const t of new Set(g.legacyTags||[]))if(!g.tags?.includes(t))legacyCounts.set(t,(legacyCounts.get(t)||0)+1);
    }
    const selectedSet=new Set(selected),used=new Set(),groups=[];
    for(const c of taxonomy?.categories||[]){
      const tags=(taxonomy.tags||[]).filter(t=>t.category===c.id&&(selectedSet.has(t.label)||t.status!=='legacy'&&counts.has(t.label))).map(t=>{
        used.add(t.label);return {label:t.label,count:(counts.get(t.label)||0)+(selectedSet.has(t.label)?legacyCounts.get(t.label)||0:0),criteria:t.criteria||'',legacy:t.status==='legacy'};
      });
      if(tags.length)groups.push({id:c.id,label:c.label,tags});
    }
    const remaining=[...new Set([...counts.keys(),...selected])].filter(t=>!used.has(t)).sort((a,b)=>a.localeCompare(b,'ja'));
    if(remaining.length)groups.push({id:'other',label:'その他',tags:remaining.map(label=>({label,count:(counts.get(label)||0)+(selectedSet.has(label)?legacyCounts.get(label)||0:0),criteria:'分類基準未登録',legacy:!counts.has(label)}))});
    return groups;
  }
  return {modes,rank,newest,tagGroups};
});
