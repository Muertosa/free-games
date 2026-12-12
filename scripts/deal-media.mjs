import {steamHighlights,storeJSON} from './store-data.mjs';

// Keep one set of URLs per Steam app, even when both stores carry the game.
export async function refreshDealMedia(stores,previous={},now=Date.now(),feed=storeJSON){
  const media={},pending=[];
  for(const {deals} of Object.values(stores)){
    for(const d of deals){
      const id=Number(d.steamAppID);
      if(!Number.isSafeInteger(id)||id<=0||Object.hasOwn(media,id))continue;
      const cached=previous[id];
      media[id]=cached||{};
      if(!cached?.checked||now-cached.checked>=86400000)pending.push({appid:id});
    }
  }
  for(let i=0;i<pending.length;i+=60){
    const ids=pending.slice(i,i+60);
    const request={ids,context:{language:'english',country_code:'US'},
      data_request:{include_trailers:true,include_screenshots:true}};
    const data=await feed('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json='+
      encodeURIComponent(JSON.stringify(request)),'Steam discount media');
    const items=data?.response?.store_items;
    if(!Array.isArray(items))continue;
    for(const item of items){
      if(item?.success!==1||item.type!==0||!ids.some(x=>x.appid===item.appid))continue;
      const id=item.appid;
      const shots=new Set();
      for(const {filename} of item.screenshots?.all_ages_screenshots||[]){
        if(!filename?.startsWith('steam/apps/'+id+'/')||!/^steam\/apps\/\d+\/(?:[a-f0-9]+\/)?(?:ss_[a-f0-9]+|\d+)\.jpg(?:\?t=\d+)?$/i.test(filename))continue;
        shots.add(filename);
        if(shots.size===3)break;
      }
      media[id]={checked:now,video:steamHighlights(item),shots:[...shots]};
    }
  }
  return media;
}
