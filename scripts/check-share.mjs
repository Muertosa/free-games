import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Exercise the page's actual share handler without touching the system clipboard.
const home=readFileSync('index.html','utf8');
const handler=home.slice(home.indexOf('function siteBase()'),home.indexOf('window._S=shareGame;'));
const game={id:'ep-test',title:'PlateUp!',store:'epic'};
const address='https://zerodrop.download/games/plateup/';
let copied;
const page={
  FG:[game],URL,
  window:{ZD:{match:()=>({slug:'plateup'})}},
  document:{querySelector:()=>({href:'https://zerodrop.download/'})},
  navigator:{clipboard:{writeText:async text=>{copied=text}}},
  cleanDisplayTitle:t=>t,toast:()=>{}
};
runInNewContext(handler,page,{timeout:1000});
page.shareGame(game.id);
assert.equal(copied,address,'Share must copy just the game URL');
page.window.ZD.match=()=>null;
page.shareGame(game.id);
assert.equal(copied,'https://zerodrop.download/?game=ep-test&t=PlateUp!');
