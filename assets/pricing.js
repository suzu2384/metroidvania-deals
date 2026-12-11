'use strict';
// Common price calculation; no DOM, network or mutation.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MevaPricing=factory();})(typeof globalThis!=='undefined'?globalThis:this,function makePricing(){
  const pct=o=>Number.isFinite(o?.discount)?o.discount:o?.regular>0&&Number.isFinite(o.price)?Math.max(0,Math.round((o.regular-o.price)*100/o.regular)):0;
  const expired=(o,now=Date.now())=>Boolean(o?.saleEnd&&Number.isFinite(Date.parse(o.saleEnd))&&now>=Date.parse(o.saleEnd));
  const active=(o,now=Date.now())=>!!o&&pct(o)>0&&!expired(o,now);
  const currentOffer=(o,now=Date.now())=>o&&expired(o,now)&&pct(o)>0&&Number.isFinite(o.regular)&&o.regular>0?{...o,price:o.regular,discount:0,saleEnd:null,memberOnly:false,restoredRegular:true}:o;
  const known=(o,now)=>!!o&&!expired(o,now)&&Number.isFinite(o.price)&&o.price>=0;
  const eligible=(o,state,owned,now)=>!!o&&(state.platform==='all'||o.platform===state.platform)&&(!state.hideOwned||!owned(o.platform))&&(!expired(o,now)||(!state.sale&&state.discount==='0'&&state.max===''))&&pct(o)>=Number(state.discount)&&(!state.sale||active(o,now))&&(state.max===''||Number.isFinite(o.price)&&o.price<=Number(state.max));
  const min=xs=>xs.length?Math.min(...xs):null,max=xs=>xs.length?Math.max(...xs):null;
  const aggregate=(raw,state={platform:'all',discount:'0',max:'',sale:false,hideOwned:false},owned=()=>false,now=Date.now())=>{
    const current=raw.map(o=>currentOffer(o,now));
    const matching=current.filter(o=>eligible(o,state,owned,now));
    const confirmed=matching.filter(o=>known(o,now)),sales=confirmed.filter(o=>active(o,now));
    const allKnown=current.filter(o=>known(o,now));
    const general=allKnown.filter(o=>o.memberOnly===false),members=allKnown.filter(o=>o.memberOnly===true),group=general.length?general:members;
    const minimum=min(group.map(o=>o.price));
    const dates=field=>sales.map(o=>o[field]?Date.parse(o[field]):NaN).filter(Number.isFinite);
    return {current,matching,hasKnown:confirmed.length>0,price:min(confirmed.map(o=>o.price)),discount:max(confirmed.map(pct)),savings:max(sales.filter(o=>Number.isFinite(o.regular)&&o.regular>=o.price).map(o=>o.regular-o.price)),saleStart:max(dates('saleStart')),saleEnd:min(dates('saleEnd')),cheapestPlatforms:new Set(group.filter(o=>o.price===minimum).map(o=>o.platform)),hasActiveSale:current.some(o=>active(o,now))};
  };
  return {pct,expired,active,currentOffer,aggregate};
});
