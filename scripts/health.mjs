import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const site='https://zerodrop.download',hour=3600000;
async function read(path,headers={}){
  const res=await fetch(new URL(path,site),{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  return res;
}
const checks={
  async homepage(){
    assert((await (await read('/')).text()).includes('id="navF"'));
    const revisions=await (await read('/catalog-revisions.json')).json();
    assert(revisions['/']&&revisions['/games/']);
  },
  async deals(){
    const {stores}=await (await read('/deals.json')).json();
    for(const id of ['1','25']){
      const s=stores[id],age=Date.now()-s?.updated;
      assert(Array.isArray(s?.deals)&&s.deals.length&&age>=-300000&&age<4*hour,'Missing or stale store '+id);
    }
  },
  async login(){
    // Discard the temporary cookie. Never follow the authorization link.
    const response=await read('/api/library/oidc/begin',{'X-ZD-Action':'library','X-ZD-Section':'account',Origin:site});
    const result=await response.json();
    assert(result.method==='oidc'&&new URL(result.url).origin==='https://oauth.telegram.org'&&response.headers.has('set-cookie'));
  },
  async catalog(){
    const headers=process.env.GH_TOKEN?{Authorization:'Bearer '+process.env.GH_TOKEN}:{};
    const url='https://api.github.com/repos/Muertosa/free-games/actions/workflows/catalog.yml/runs?branch=main&event=workflow_dispatch&status=success&per_page=1';
    const {workflow_runs:runs}=await (await read(url,headers)).json();
    assert(Date.now()-Date.parse(runs[0]?.run_started_at)<4*hour,'No successful refresh in four hours');
  }
};
await Promise.all(Object.entries(checks).map(async([name,test])=>{
  for(const delay of [0,30000,60000]){
    await wait(delay);
    try{await test();console.log(name+' OK');return}
    catch(e){console.warn(name+' failed',e.name,e.message.slice(0,100))}
  }
  process.exitCode=1;
  console.error('::error::Zero Drop '+name+' failed three times');
}));
