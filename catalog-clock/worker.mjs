const api='https://api.github.com';
const owner='Muertosa',repo='free-games';
const workflow='/repos/'+owner+'/'+repo+'/actions/workflows/catalog.yml';
const encoder=new TextEncoder();

function base64url(bytes){
  return btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}
async function appJwt(app,now){
  const issued=Math.floor(now/1000);
  const claims={iat:issued-60,exp:issued+540,iss:String(app.id)};
  const unsigned=[{alg:'RS256',typ:'JWT'},claims].map(value=>base64url(encoder.encode(JSON.stringify(value)))).join('.');
  const keyBytes=Uint8Array.from(atob(app.key.replace(/-----[^-]+-----|\s/g,'')),char=>char.charCodeAt(0));
  const algorithm={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
  const key=await crypto.subtle.importKey('pkcs8',keyBytes,algorithm,false,['sign']);
  const signature=await crypto.subtle.sign(algorithm,key,encoder.encode(unsigned));
  return unsigned+'.'+base64url(new Uint8Array(signature));
}
async function github(path,bearer,body){
  const method=body?'POST':'GET';
  const response=await fetch(api+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',
      'Content-Type':'application/json','User-Agent':'ZeroDrop-catalog-clock',Authorization:'Bearer '+bearer},
    body:body?JSON.stringify(body):undefined
  });
  if(!response.ok)throw Error('GitHub '+method+' '+path.split('?')[0]+' HTTP '+response.status);
  return response;
}
export async function refresh(scheduledTime,configuration){
  const app=JSON.parse(configuration);
  if(!/^\d+$/.test(app.id)||!/^\d+$/.test(app.installation))throw Error('Invalid catalog clock identity');
  const jwt=await appJwt(app,Date.now());
  const credentials=await (await github('/app/installations/'+app.installation+'/access_tokens',jwt,{
    repositories:[repo],permissions:{actions:'write'}
  })).json();
  if(!credentials.token||credentials.permissions?.actions!=='write')throw Error('Missing workflow dispatch permission');
  const hour=new Date(scheduledTime).toISOString().slice(0,13)+':00:00Z';
  const from=encodeURIComponent('>='+hour);
  const runs=await (await github(workflow+'/runs?event=workflow_dispatch&branch=main&created='+from+'&per_page=100',credentials.token)).json();
  if(!Array.isArray(runs.workflow_runs))throw Error('Missing workflow runs');
  if(runs.workflow_runs.some(run=>run.display_title==='Zero Drop hourly '+hour))return 'Already dispatched '+hour;
  await github(workflow+'/dispatches',credentials.token,{ref:'main',inputs:{schedule_hour:hour}});
  return 'Dispatched '+hour;
}
export default {
  async scheduled(event,env){
    const jobs=[Promise.resolve().then(()=>env.BACKUP_CLOCK.run())];
    if(new Date(event.scheduledTime).getUTCMinutes()===17){
      jobs.push(refresh(event.scheduledTime,env.GITHUB_APP).then(result=>console.info(result)));
    }
    const minute=new Date(event.scheduledTime).getUTCMinutes();
    if(minute===5||minute===35){
      jobs.push(Promise.resolve().then(()=>env.NEWS_CLOCK.run(event.scheduledTime))
        .then(result=>console.info('News',result)));
    }
    const results=await Promise.allSettled(jobs);
    for(const result of results)if(result.status==='rejected')throw result.reason;
  }
};
