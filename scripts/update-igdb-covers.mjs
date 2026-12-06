import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const validImage=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]+$/.test(id);
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const exact=(rows,query)=>rows.filter(r=>[r.name,...(r.alternative_names??[]).map(n=>n.name)].some(n=>norm(n)===norm(query)));
const select=(rows,query,id)=>{const matches=id?rows.filter(r=>r.id===id):exact(rows,query);return matches.length===1&&validImage(matches[0].cover?.image_id)?matches[0]:null;};
if(process.argv.includes('--self-test')){
  const sample={id:1,name:'Mega Man Zero/ZX Legacy Collection',cover:{image_id:'co123'},alternative_names:[{name:'ロックマン'}]};
  assert.equal(select([sample],'Mega Man Zero ZX Legacy Collection')?.id,1);
  assert.equal(select([sample],'ロックマン')?.id,1);
  assert.equal(select([sample,{...sample,id:2}],'ロックマン'),null);
  assert.equal(select([sample],'Mega Man Zero'),null);
  assert.equal(select([sample],'other',1)?.id,1);
  assert.equal(select([{...sample,cover:{image_id:'bad/path'}}],'ロックマン'),null);
  console.log('IGDB matching tests passed.');
  process.exit(0);
}
const file=new URL('../data/games.json',import.meta.url);
const games=JSON.parse(await readFile(file,'utf8'));
const pending=games.filter(g=>!g.igdbDisabled&&!validImage(g.igdbImageId));
if(!pending.length){console.log('No missing covers.');process.exit(0);}
const client=process.env.IGDB_CLIENT_ID,secret=process.env.IGDB_CLIENT_SECRET;
if(!client||!secret){console.error('Missing IGDB_CLIENT_ID or IGDB_CLIENT_SECRET.');process.exit(1);}
const auth=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:client,client_secret:secret,grant_type:'client_credentials'}),signal:AbortSignal.timeout(20000)});
if(!auth.ok)throw Error('Twitch authentication failed: HTTP '+auth.status);
const {access_token:token}=await auth.json();
if(!token)throw Error('Twitch access token missing.');
const fields='fields id,name,alternative_names.name,cover.image_id;';
let changed=0,missing=0;
for(const g of pending){
  const query=g.igdbQuery||g.title;
  const id=Number.isSafeInteger(g.igdbId)&&g.igdbId>0?g.igdbId:null;
  // Search exact titles/aliases only; never silently choose the first fuzzy result.
  const filter=id?'where id = '+id+';':'search '+JSON.stringify(query)+'; limit 50;';
  const res=await fetch('https://api.igdb.com/v4/games',{method:'POST',headers:{'Client-ID':client,'Authorization':'Bearer '+token,'Accept':'application/json','Content-Type':'text/plain'},body:fields+' '+filter,signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error('IGDB request failed: HTTP '+res.status);
  const rows=await res.json();
  const matched=select(rows,query,id);
  if(!matched){console.warn('Unresolved / ambiguous: '+g.id);missing++;}
  else{g.igdbId=matched.id;g.igdbImageId=matched.cover.image_id;changed++;console.log('Matched '+g.id+' -> '+matched.name+' ('+matched.id+')');}
  await new Promise(r=>setTimeout(r,300));
}
if(changed)await writeFile(file,JSON.stringify(games,null,2)+'\n');
console.log('Updated: '+changed+'; unresolved: '+missing);
