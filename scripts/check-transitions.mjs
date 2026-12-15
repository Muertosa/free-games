import assert from 'node:assert/strict';
import {syncTransitions,expireTransitions,week} from './transitions.mjs';
import {detail,spotlight} from './templates.mjs';
import {steamStatus} from './regions.mjs';

const now=Date.UTC(2026,6,9,12),at=now-3600000;
const data={games:[]};
const item={appid:11,success:1,visible:true,type:0,is_free:true};
const note={appid:11,feedname:'steam_community_announcements',date:at/1000,title:'Free to play',contents:'You can now play Test for free. Rewards for those who bought it.'};
const app={steam_appid:11,name:'Test',type:'game',is_free:true,release_date:{coming_soon:false},header_image:'https://example.org/a.jpg'};
const feed=async url=>{
  if(url.endsWith('news.json'))return [{links:[{url:'https://store.steampowered.com/app/11/test/'}]}];
  if(url.includes('GetItems'))return {response:{store_items:[item]}};
  if(url.includes('GetNews'))return {appnews:{newsitems:[note]}};
  if(url.includes('appdetails'))return {11:{success:true,data:app}};
  assert.fail(url);
};
const run=(t=now)=>syncTransitions(data,data,{},t,feed);
assert.equal(steamStatus(item,now,true),'yes');
assert.equal(steamStatus(item,now),undefined);
for(const [target,key,value] of [
  [item,'is_free_temporarily',true],[item,'type',1],[item,'visible',false],
  [item,'best_purchase_option',{is_free_to_keep:true}],[app,'price_overview',{discount_percent:100}],
  [app,'steam_appid',22],[app,'type','dlc'],[app.release_date,'coming_soon',true],
  [note,'date',(now-week)/1000],[note,'feedname','press'],[note,'appid',22],
  [note,'contents','A new game is now free to play.'],[note,'contents',note.contents+' Free weekend.']
]){
  const original=target[key];target[key]=value;
  assert.equal((await run()).length,0,key);
  target[key]=original;
}
const [game]=await run();
assert.equal(game.showUntil,new Date(at+week).toISOString());
assert(!game.end&&!game.worth);
assert.equal((await run()).length,0);
expireTransitions(data.games,at+week-1);
assert.equal(spotlight(data.games,[],at+week-1).data.games.length,1);
await syncTransitions(data,data,{},at+week-1,async()=>null);
expireTransitions(data.games,at+week);
assert.equal(spotlight(data.games,[],at+week).data.games.length,0);
assert.equal((await run(at+week)).length,0);
assert.doesNotMatch(detail(game,'',data.games),/Раздача завершена/);
assert.match(detail(game,'',data.games),/Открыть Steam/);
data.games=[];
note.contents='Launch';
item.is_free=false;
item.best_purchase_option={final_price_in_cents:'499'};
assert.equal((await run()).length,0);
item.is_free=true;
item.best_purchase_option=undefined;
assert.equal((await run(now+3600000))[0].freeSince,new Date(now+3600000).toISOString());
console.log('OK: Steam free transitions, prior payment, temporary offers, expiry and outage recovery.');
