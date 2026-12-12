// Private KV only. Neither registration nor reading backups is a public route.
const account='account:';
const maxBytes=20*1024*1024;
export async function register(ctx,kv){
  if(await ctx.storage.get('backupRegistered'))return;
  await kv.put(account+ctx.id.toString(),'1');
  await ctx.storage.put('backupRegistered',true);
}

export async function scheduled(event,env){
  const kv=env.BACKUPS, day=new Date(event.scheduledTime).toISOString().slice(0,10);
  const prefix='v1:'+day+':';
  const [accounts,done]=await Promise.all([kv.list({prefix:account}),kv.list({prefix})]);
  if(!accounts.list_complete||!done.list_complete)throw Error('Backup index capacity');
  const saved=new Set(done.keys.map(k=>k.name.slice(prefix.length)));
  let used=done.keys.reduce((n,k)=>n+k.metadata.bytes,0);
  const pending=accounts.keys.map(k=>k.name.slice(account.length)).filter(id=>!saved.has(id));
  // Bound subrequests and storage. Later ticks resume with the remaining accounts.
  let errors=0;
  const offset=pending.length?Math.floor(event.scheduledTime/600000)*4%pending.length:0;
  for(const id of pending.slice(offset).concat(pending.slice(0,offset)).slice(0,4)){
    try{
      const obj=env.LIBRARIES.get(env.LIBRARIES.idFromString(id));
      const response=await obj.fetch('https://library.internal/backup',{method:'POST'});
      if(!response.ok)throw Error();
      const raw=await response.arrayBuffer();
      const bytes=raw.byteLength;
      if(!bytes||!Number.isSafeInteger(used)||used+bytes>maxBytes)throw Error();
      await kv.put(prefix+id,raw,{expirationTtl:30*86400,metadata:{bytes}});
      used+=bytes;
    }catch{errors++}
  }
  if(errors)throw Error('Collection backup incomplete');
}
