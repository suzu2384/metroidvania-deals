'use strict';
// Local commit only; caller must explicitly push. Never force-push.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {preparePublicationPlan}=require('./prepare-feed-publication.cjs');
function commitPlan(repo,plan){
 const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trim();
 if(git('rev-parse','HEAD')!==plan.expectedParent)throw Error('HEAD changed');
 if(git('status','--porcelain'))throw Error('dirty worktree');
 if(!plan.files.length)return null;
 const allowed=new Set(['data/games.json','data/posts/'+plan.date.slice(0,7)+'.json']);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(plan.date)||new Set(plan.files.map(f=>f.path)).size!==plan.files.length||plan.files.some(f=>!allowed.has(f.path)))throw Error('unexpected publication path');
 for(const f of plan.files){JSON.parse(f.content);fs.writeFileSync(path.join(repo,f.path),f.content);}
 git('add','--',...plan.files.map(f=>f.path));
 if(!git('diff','--cached','--name-only'))return null;
 git('-c','user.name=meva-feed','-c','user.email=meva-feed@users.noreply.github.com','commit','-m','Update sale feed '+plan.date+' '+plan.feedCommit);
 return git('rev-parse','HEAD');
}
module.exports={commitPlan};
