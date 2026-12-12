// A shared selection for both stores. Review counts refer to Steam, not Epic.
export function recommended(d){
  const count=Number(d.steamRatingCount)||0, score=Number(d.steamRatingPercent);
  if(!(d.salePrice>=0.99)||/\b(?:soundtrack|artbook|voice pack|currency pack|DLC)\b/i.test(d.title))return false;
  if(count>=200&&!(score>=70))return false;
  return count>=1000||Number(d.metacriticScore)>=75;
}

export function coverOptions(d){
  const urls=[];
  if(/^[1-9]\d{0,9}$/.test(d.steamAppID)){
    const base='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/'+d.steamAppID+'/';
    urls.push(base+'capsule_616x353.jpg',base+'header_2x.jpg',base+'header.jpg');
  }
  if(/^https:\/\/cdn1\.epicgames\.com\/[^?#]+$/i.test(d.thumb))urls.push(d.thumb+'?w=900&quality=high&resize=1');
  return urls;
}

async function probe(url){
  const r=await fetch(url,{headers:{Range:'bytes=0-4095'},redirect:'error',signal:AbortSignal.timeout(4500)});
  try{
    if(!r.ok||!/^image\/(jpeg|png|webp)/i.test(r.headers.get('content-type')))return false;
    const bytes=Number(r.headers.get('content-range')?.split('/')[1]||r.headers.get('content-length'));
    return !bytes||bytes>=4096;
  }finally{await r.body?.cancel()}
}

export async function curate(rows,previous=[],check=probe,now=Date.now()){
  const deadline=Date.now()+60000;
  const cached=new Map(previous.map(d=>[d.dealID,d]));
  const jobs=new Map(),output=[];
  const candidates=rows.filter(recommended);
  let index=0;
  async function pick(urls){
    for(const url of urls){
      if(Date.now()>deadline)throw Error('Cover validation timed out');
      if(!jobs.has(url))jobs.set(url,check(url).catch(()=>false));
      if(await jobs.get(url))return url;
    }
  }
  async function worker(){
    while(index<candidates.length){
      const d=candidates[index++],urls=coverOptions(d),old=cached.get(d.dealID);
      const valid=old&&urls.includes(old.cover);
      if(valid&&now-old.coverChecked<7*86400000){
        output.push({...d,cover:old.cover,coverChecked:old.coverChecked});
        continue;
      }
      const cover=await pick(urls);
      if(cover)output.push({...d,cover,coverChecked:now});
    }
  }
  await Promise.all(Array.from({length:6},worker));
  return output.sort((a,b)=>a.title.localeCompare(b.title,'en'));
}
