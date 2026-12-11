// Notify only after the relevant HTML has reached GitHub Pages.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {origin,publicText,publishedSource} from './public-site.mjs';

const key='d6c3f0fd6d42469f8ecda80fd779e6c2';
const keyLocation=origin+key+'.txt';
const host=new URL(origin).hostname;
const urls=[...readFileSync('sitemap.xml','utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
const mode=process.argv[2];
if(!['--all','--changed','--dry-run'].includes(mode))throw Error('Expected --all, --changed or --dry-run');
const files=new Map(urls.map(url=>{
  if(!url.startsWith(origin)||!/^([a-z0-9-]+\/)*$/.test(url.slice(origin.length)))throw Error('Invalid site URL');
  return [url.slice(origin.length)+'index.html',url];
}));
const paths=mode==='--changed'?execFileSync('git',['diff','--name-only','HEAD^','HEAD'],{encoding:'utf8'}).trim().split('\n').filter(f=>files.has(f)):[...files.keys()];
const normalized=s=>s.replace(/\r\n/g,'\n').trim();
if(readFileSync(key+'.txt','utf8').trim()!==key)throw Error('Invalid local IndexNow proof');
if(!paths.length){console.log('No HTML changes');process.exit(0)}
if(mode==='--dry-run'){console.log('IndexNow payload checked for',paths.length,'URLs');process.exit(0)}
const get=async url=>{
  const response=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error',cache:'no-store'});
  if(!response.ok)throw Error(response.status+' '+url);
  const content=normalized(await response.text());
  return new URL(url).pathname==='/'?publishedSource(content,response.headers.get('content-security-policy')):content;
};
const pending=new Map(paths.map(path=>[files.get(path),normalized(publicText(readFileSync(path,'utf8')))]));
pending.set(keyLocation,key);
for(let round=0;round<14&&pending.size;round++){
  if(round)await delay(10000);
  const entries=[...pending];
  for(let i=0;i<entries.length;i+=6)await Promise.all(entries.slice(i,i+6).map(async([url,content])=>{
    try{if(await get(url+'?zd-check='+round+'-'+Date.now())===content)pending.delete(url)}
    catch(error){console.warn(error.message)}
  }));
  console.log('Waiting for publication:',pending.size);
}
if(pending.size)throw Error('Pages not current: '+[...pending.keys()].join(', '));
if(await get(keyLocation)!==key)throw Error('IndexNow proof is not public');
for(let i=0;i<paths.length;i+=10000){
  const urlList=paths.slice(i,i+10000).map(f=>files.get(f));
  const res=await fetch('https://yandex.com/indexnow',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json; charset=utf-8'},signal:AbortSignal.timeout(25000),
    body:JSON.stringify({host,key,keyLocation,urlList})});
  console.log('Yandex IndexNow:',res.status,urlList.length,'URLs',(await res.text()).slice(0,210));
  if(![200,202].includes(res.status))throw Error('IndexNow request failed');
}
