'use strict';
// Common price calculation; no DOM, network or mutation.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MevaPricing=factory();})(typeof globalThis!=='undefined'?globalThis:this,function makePricing(){
  const pct=o=>Number.isFinite(o?.discount)?o.discount:o?.regular>0&&Number.isFinite(o.price)?Math.max(0,Math.round((o.regular-o.price)*100/o.regular)):0;
  const expired=(o,now=Date.now())=>Boolean(o?.saleEnd&&Number.isFinite(Date.parse(o.saleEnd))&&now>=Date.parse(o.saleEnd));
  const active=(o,now=Date.now())=>!!o&&pct(o)>0&&!expired(o,now);
  const currentOffer=(o,now=Date.now())=>o&&expired(o,now)&&pct(o)>0&&Number.isFinite(o.regular)&&o.regular>0?{...o,price:o.regular,discount:0,saleEnd:null,memberOnly:false,restoredRegular:true}:o;
  const known=(o,now)=>!!o&&!expired(o,now)&&Number.isFinite(o.price)&&o.price>=0;
  const savings=o=>Number.isFinite(o?.regular)&&Number.isFinite(o?.price)&&o.regular>=o.price?o.regular-o.price:null;
  const endingSoon=(o,now=Date.now())=>active(o,now)&&Number.isFinite(Date.parse(o.saleEnd))&&Date.parse(o.saleEnd)>now&&Date.parse(o.saleEnd)-now<=48*3600000;
  const priceRequired=state=>state.sale||Number(state.discount)>0||Boolean(state.max)||Boolean(state.minSavings)||state.generalOnly||state.historyLow||state.endingSoon;
  const eligible=(o,state,owned,now,recordLow)=>!!o&&(state.platform==='all'||o.platform===state.platform)&&(!state.hideOwned||!owned(o.platform))
    &&(!priceRequired(state)||known(o,now))
    &&(!state.generalOnly||o.memberOnly===false)
    &&pct(o)>=Number(state.discount||0)
    &&(!state.sale||active(o,now))
    &&(!state.max||o.price<=Number(state.max))
    &&(!state.minSavings||(active(o,now)&&savings(o)!==null&&savings(o)>=Number(state.minSavings)))
    &&(!state.endingSoon||endingSoon(o,now))
    &&(!state.historyLow||(active(o,now)&&!o.restoredRegular&&recordLow(o)));
  const min=xs=>xs.length?Math.min(...xs):null,max=xs=>xs.length?Math.max(...xs):null;
  const aggregate=(raw,state={platform:'all',discount:'0',max:'',sale:false,hideOwned:false},owned=()=>false,now=Date.now(),recordLow=()=>false)=>{
    const current=raw.map(o=>currentOffer(o,now));
    const matching=current.filter(o=>eligible(o,state,owned,now,recordLow));
    const confirmed=matching.filter(o=>known(o,now)),sales=confirmed.filter(o=>active(o,now));
    const allKnown=confirmed;
    const general=allKnown.filter(o=>o.memberOnly===false),members=allKnown.filter(o=>o.memberOnly===true),group=general.length?general:members;
    const minimum=min(group.map(o=>o.price));
    const dates=field=>sales.map(o=>o[field]?Date.parse(o[field]):NaN).filter(Number.isFinite);
    return {current,matching,hasKnown:confirmed.length>0,price:min(confirmed.map(o=>o.price)),discount:max(confirmed.map(pct)),savings:max(sales.map(savings).filter(v=>v!==null)),saleStart:max(dates('saleStart')),saleEnd:min(dates('saleEnd')),cheapestPlatforms:new Set(group.filter(o=>o.price===minimum).map(o=>o.platform)),hasActiveSale:current.some(o=>active(o,now))};
  };
  // Recorded observations only. Do not create prices at unobserved dates or mix membership conditions.
  function historySeries(points,memberOnly=false,now=Date.now()){
    if(typeof memberOnly!=='boolean')return [];
    return (Array.isArray(points)?points:[]).filter(p=>p&&p.memberOnly===memberOnly&&Number.isInteger(p.price)&&p.price>=0&&Number.isFinite(Date.parse(p.checkedAt))&&Date.parse(p.checkedAt)<=now)
      .map(p=>({...p,time:Date.parse(p.checkedAt)})).sort((a,b)=>a.time-b.time);
  }
  function historySummary(rows){
    if(!rows.length)return null;
    const low=rows.reduce((a,b)=>b.price<a.price?b:a);
    const high=rows.reduce((a,b)=>b.price>a.price?b:a);
    return {count:rows.length,first:rows[0],latest:rows[rows.length-1],low,high};
  }
  return {pct,expired,active,currentOffer,aggregate,historySeries,historySummary,priceRequired,endingSoon};
});
