import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Only gameplay text belongs here. Dates, calls to action and prices go stale.
export function gameplay(text){
  if(typeof text!=='string')return '';
  const sentences=text.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim().split(/(?<=[.!?])\s+/);
  const out=[];
  for(const sentence of sentences){
    if(/https?:|www\.|[$€₽]|\b(?:giveaway|grab|free to keep|for free|claim now|free until|limited time|free this|free on|free from|download now|free copy|steam key|gamerpower|sign up|log in|click here)\b/i.test(sentence))continue;
    if(out.join(' ').length+sentence.length>360)break;
    if(sentence.length>20)out.push(sentence);
    if(out.length===2)break;
  }
  return out.join(' ');
}

export function translate(texts){
  const run=spawnSync(process.platform==='win32'?'python':'python3',[fileURLToPath(new URL('./translate.py',import.meta.url))],{
    input:JSON.stringify(texts),encoding:'utf8',timeout:145000,windowsHide:true
  });
  if(run.status!==0)throw Error('translation runner unavailable');
  return JSON.parse(run.stdout);
}

export function fillDescriptions(games,convert=translate){
  const pending=[];
  for(const g of games){
    const text=gameplay(g.descriptionSource);
    delete g.descriptionSource;
    if(g.expired||g.summary&&/[а-яё]{3}/i.test(g.summary))continue;
    const candidate=text||gameplay(g.summary);
    g.summary='';
    if(!candidate)continue;
    if(/[а-яё]{3}/i.test(candidate))g.summary=candidate;
    else if(/[a-z]{3}/i.test(candidate)&&pending.length<12)pending.push([g,candidate]);
  }
  if(!pending.length)return;
  try{
    const result=convert(pending.map(([,text])=>text));
    if(!Array.isArray(result)||result.length!==pending.length)throw Error('incomplete batch');
    for(const [i,[g]] of pending.entries()){
      const text=gameplay(result[i]);
      if(/[а-яё]{3}/i.test(text)&&!/(.{15,})\1\1/i.test(text))g.summary=text;
    }
  }catch{console.warn('Translation unavailable. Retrying missing summaries next refresh.')}
}
