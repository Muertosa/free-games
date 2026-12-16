import {parse} from './worker.mjs';
import assert from 'node:assert/strict';
import {block,sizeGuide,writingBrief,completeDraft} from './article.mjs';
import {candidates,sources} from './retired-feeds.mjs';
import {gameLinks,gameLink} from './game-links.mjs';
import {steamItems,watch} from './steam.mjs';

const title='В Icebound вышел зимний режим с гонками по льду';
const intro='В **Icebound** теперь можно устраивать заезды на замёрзших озёрах.';
const details=[
  'По льду можно проложить короткий путь к финишу.',
  'Маяки предупреждают о тонком льде на поворотах.',
  'Соперников можно обгонять по заснеженному берегу.',
  'За победу игрок получает **комплект зимних шин**.',
  'Камера позволяет записать весь заезд и сохранить повтор.',
  'Вечером разметку трассы подсвечивают сигнальные огни.'
];
const item={title,text:[intro,...details.map(t=>'• '+t)].join('\n')};
const draft=[title,intro,'## Что изменилось',...details.map(t=>'- '+t)].join('\n');
assert.equal(sizeGuide(item.text).features,6);
assert(writingBrief(item,'Краткие заметки').includes(details.at(-1)));
const result=parse(draft,item);
assert(result);
assert(completeDraft(item.text,result));
assert(!completeDraft(item.text.replace('Камера','Камера OBS'),result));
assert(!completeDraft(item.text,{...result,body:result.body.filter(l=>!l.includes('Маяки'))}));
const blocks=result.body.map(block);
assert.equal(blocks.filter(b=>b.kind==='item').length,6);
assert.equal(blocks[1].kind,'heading');
assert.equal(blocks[0].parts[1],'Icebound');
assert.equal(parse([title,intro,details[0]].join('\n'),item),null);
assert(parse([title,intro].join('\n'),{title,text:intro}));
for(const suffix of ['\n<script>alert(1)</script>','\nОткрыть **незакрытое выделение.','\nПодробнее на https://example.com/','\nИгра выйдет 15 января следующего года.'])
  assert.equal(parse(draft+suffix,item),null);
const steam='https://store.steampowered.com/app/1234/';
const good='<a href="'+steam+'?utm_source=abc">Играть</a>';
const html=good+good+'<a href="https://t.me/app/123">channel</a>';
assert.deepEqual(gameLinks(html),[steam]);
for(const raw of ['javascript:alert(1)','https://store.steampowered.com.evil.example/app/123','https://user@store.steampowered.com/app/123','https://store.steampowered.com/redirect','https://www.curseforge.com/redirect/xxx','http://modrinth.com/mod/example'])assert(!gameLink(raw));
const now=Date.now();
for(const src of sources){
  const xml='<item><title>Icebound</title><link>'+src.base+'2026/12/14/game/</link><pubDate>'+new Date(now).toUTCString()+'</pubDate><content:encoded><![CDATA['+item.text+html+']]></content:encoded></item>';
  assert.deepEqual(candidates(xml,src,now)[0].links,[steam]);
}
const app=watch[0][0];
const xml='<item><title>Icebound</title><guid>https://store.steampowered.com/news/app/'+app+'/view/1234</guid><pubDate>'+new Date(now).toUTCString()+'</pubDate><description>'+item.text+html+'&lt;div data-youtube=&quot;abcdefghijk&quot;&gt;</description><enclosure url="https://clan.fastly.steamstatic.com/images/123/abcdef.jpg"/></item>';
assert.deepEqual(steamItems(xml,watch[0],now)[0].links,['https://store.steampowered.com/app/'+app+'/',steam]);
console.log('OK: short and detailed articles, six features, formatting, publisher links and rejected drafts');
