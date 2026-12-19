import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {spotlight,detail,hub,epicCalendar} from './templates.mjs';
const game={id:'ep-sample',ids:['gp-42','ep-sample'],title:'Sample',slug:'sample',worth:8.99,
  store:'Epic Games',url:'https://store.epicgames.com/p/sample',reviews:200,posPct:90,
  end:'2027-01-02T15:00:00Z',cover:'https://example.org/test.jpg'};
const now=Date.parse('2027-01-02T10:00:00Z');
const next={title:'Next',store:'Epic Games',start:game.end,url:game.url};
const page=spotlight([game],[next],now);
const marks=html=>html.match(/<button [^>]*data-zd-mark="ep-sample"/g)?.length||0;
assert.equal(marks(page.featured),2,'One mark on the featured game and one by its deadline');
assert.equal(marks(page.calendar),1,'Only a current giveaway can be marked in the calendar');
for(const html of [detail(game,''),hub('Epic Games',[game],'',[],now),epicCalendar([game],[],'')]){
  assert.equal(marks(html),1);
  const data=JSON.parse(html.match(/<script id="zd-data" type="application\/json">(.*?)<\/script>/s)[1]);
  const item=[...data.games,...data.media].find(g=>g.id===game.id);
  assert.equal(item.worth,8.99);
  assert.deepEqual(item.ids,game.ids);
}

const window={dispatchEvent(){}};
let stored;
const localStorage={setItem(key,value){assert.equal(key,'gv_t');stored=JSON.parse(value)}};
runInNewContext(readFileSync(new URL('../library.js',import.meta.url),'utf8'),
  {window,top:{},localStorage,CustomEvent:class{}});
const taken={};
const toggle=()=>window.ZDCollection.toggle(taken,game.ids,game,null,()=>{});
toggle();
assert.deepEqual(Object.keys(stored),[game.id]);
assert.equal(stored[game.id].w,8.99);
taken['gp-42']=taken[game.id];
toggle();
assert.deepEqual(stored,{},'Removing a mark also removes the old store alias');
localStorage.setItem=()=>{throw Error('Storage full')};
toggle();
assert.deepEqual(taken,{},'Never show a saved mark if the guest write failed');
