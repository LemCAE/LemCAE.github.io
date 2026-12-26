export function shuffle(items,rng=Math.random){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function validate(bank){const ids=new Set();for(const q of bank){if(!q.id||ids.has(q.id)||!q.topic||!q.concept||!q.zh||!q.en||!q.explanation||!Array.isArray(q.options)||q.options.length!==4||new Set(q.options).size!==4||!q.options.includes(q.answer))throw Error("Invalid question: "+q.id);ids.add(q.id);}return bank;}
export function buildRound(bank,{mode="mixed",topic="",count=20}={},records={},rng=Math.random){let pool=bank.filter(q=>(mode!=="holiday"||["B06","B12"].includes(q.topic))&&(!topic||q.topic===topic)&&(mode!=="wrong"||records[q.id]?.streak===0&&records[q.id]?.wrong>0)&&(mode!=="saved"||records[q.id]?.saved));pool=shuffle(pool,rng);if(mode==="mixed"){const concepts={};for(const q of bank){const r=records[q.id];if(r?.wrong&&r.streak<2)concepts[q.concept]=true;}const priority=q=>records[q.id]?.wrong&&records[q.id].streak<2?3:concepts[q.concept]?2:!records[q.id]?.attempts?1:0;pool.sort((a,b)=>priority(b)-priority(a));}return pool.slice(0,mode==="all"||count==="all"?pool.length:Number(count)).map(q=>({...q,options:shuffle(q.options,rng)}));}
export function recordAnswer(old={},correct){return {...old,attempts:(old.attempts||0)+1,correct:(old.correct||0)+Number(correct),wrong:(old.wrong||0)+Number(!correct),streak:correct?(old.streak||0)+1:0};}

export function continuousQuestion(bank,settings,records,recent,rng=Math.random){
 const pool=buildRound(bank,{...settings,count:"all"},records,rng);
 if(!pool.length)return null;
 const last=recent.slice(-Math.min(5,pool.length-1));
 const available=pool.filter(q=>!last.includes(q.id));
 const candidates=available.length?available:pool;
 const weak=new Set(bank.filter(q=>records[q.id]?.wrong&&records[q.id].streak<2).map(q=>q.concept));
 const weights=candidates.map(q=>{const r=records[q.id];return !r?.attempts?8:r.wrong&&r.streak<2?7:weak.has(q.concept)?5:r.streak<2?3:1;});
 let x=rng()*weights.reduce((a,b)=>a+b,0);
 for(let i=0;i<candidates.length;i++){x-=weights[i];if(x<0)return candidates[i];}
 return candidates.at(-1);
}
