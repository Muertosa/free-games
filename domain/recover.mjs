// Operator only. Pipe one private KV value to stdin. No network or production writes.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import {GameLibrary} from './library.mjs';
import assert from 'node:assert/strict';

export async function recover(data){
  if(data?.format!==1||!Number.isSafeInteger(data.revision)||!Number.isSafeInteger(data.created)||
    !data.games||Array.isArray(data.games)||typeof data.games!=='object')throw Error('Invalid snapshot');
  const db=new DatabaseSync(':memory:');
  try{
    const obj=new GameLibrary({storage:{sql:{exec:(q,...args)=>db.prepare(q).all(...args)}}});
    const add=db.prepare('INSERT INTO games VALUES (?,?)');
    for(const [id,g] of Object.entries(data.games)){
      if(!/^(gp|st|ep|gog)-[a-zA-Z0-9_-]{1,100}$/.test(id)||typeof g.title!=='string'||
        !Number.isFinite(g.w)||g.w<0||!Number.isSafeInteger(g.ts))throw Error('Invalid game');
      add.run(id,JSON.stringify(g));
    }
    db.prepare('UPDATE meta SET revision=? WHERE id=1').run(data.revision+1);
    db.prepare('INSERT INTO sessions VALUES (?,?)').run('0'.repeat(64),Date.now()+60000);
    const r=await obj.fetch(new Request('https://library.internal/session',{method:'POST',
      body:JSON.stringify({session:'0'.repeat(64),date:1})}));
    const {games}=await r.json();
    assert.deepEqual(games,data.games);
    return {v:2,date:new Date(data.created).toISOString(),taken:games};
  }finally{db.close()}
}
if(import.meta.main){
  try{
    const payload=await recover(JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,'')));
    if(process.argv[2]==='--out')writeFileSync(process.argv[3],JSON.stringify(payload),{flag:'wx',mode:0o600});
    const rows=Object.values(payload.taken);
    console.log(JSON.stringify({games:rows.length,cents:rows.reduce((n,g)=>n+Math.round(g.w*100),0)}));
  }catch{console.error('Invalid backup or unavailable destination');process.exitCode=1}
}
