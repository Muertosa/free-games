import {block,sizeGuide,inventory,writer,writingBrief,reviewBrief,completeDraft} from './article.mjs';
import {editorial,cleanDraft} from './editorial.mjs';
import {runDesk} from './desk.mjs';
// This Worker has no public URL and no user data.
const model='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const newsroomModel='@cf/openai/gpt-oss-120b';
export const skip=/\b(anime|manga|hentai|TMNT|turtles|gacha|genshin|honkai|naruto|one piece|dragon ball|bleach|persona|zenless zone|wuthering waves|pokemon|pokémon|yugioh|demon slayer|sword art online|my hero academia|jujutsu kaisen|final fantasy|blue archive|sailor moon|digimon|next week on xbox|share of the week|top downloads|giveaway|roundup|new xbox announcements|highlights|playstation plus|game pass|sweepstakes)\b|аниме|манга|гача|^\[Asia\]/i;
export async function request(url,{probe=false}={}){
  const headers={Accept:url.endsWith('/feed/')?'application/rss+xml, application/xml, text/xml':'*/*','User-Agent':'ZeroDrop NewsReader/1.0 (+https://zerodrop.download/news/)'};
  if(probe)headers.Range='bytes=0-63';
  const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers});
  if(!res.ok)throw Error('HTTP '+res.status+' '+new URL(url).hostname+' '+(url.endsWith('feed/')?'feed':'media'));
  return res
}
export function parse(text,item){
  if(typeof text!=='string')return null;
  const lines=text.split(/\n+/).map(s=>s.trim()).filter(Boolean);
  if(!lines.length)return null;
  // Some drafts put the headline and introduction on a single line.
  const joined=lines[0].match(/^(.{15,150}?)\.\s+(.{20,})$/);
  if(joined&&lines[0].length>150)lines.splice(0,1,joined[1],joined[2]);
  if(lines.length===3&&!/[а-яё]{2}/i.test(lines[0])){
    // Some drafts start with the game's name alone. Promote an actual event sentence.
    const lead=lines[1].match(/^([^.!?]{15,110})\.\s+(.{35,})$/);
    if(lead&&lead[1].includes(lines[0])){lines[0]=lead[1];lines[1]=lead[2]}
  }
  if(lines.length<2||lines.length>32||text.length>5200)return null;
  lines[0]=lines[0].replace(/^#{1,3}\s+/,'').replaceAll('**','');
  if(lines[0].length<15||lines[0].length>150||/[#*]/.test(lines[0]))return null;
  let emphasis=0;
  const body=lines.slice(1).map(l=>{
    let marked=false;
    return l.replace(/^(?:[•–—]|\d{1,2}[.)])\s+/,'- ').replace(/^#{1,4}\s+/,'## ')
      .replace(/\*\*([^*]+)\*\*/g,(whole,part)=>{
        if(marked||emphasis>=5||part.length>65)return part;
        marked=true;emphasis++;return whole;
      });
  });
  const blocks=body.map(block);
  if(blocks.some(b=>!b)||blocks[0].kind!=='paragraph'||blocks.at(-1).kind==='heading')return null;
  if(blocks.some(({kind,parts})=>{
    const t=parts.join('');
    return t.length<(kind==='paragraph'?20:4)||t.length>(kind==='heading'?100:660)||/[#*]/.test(t);
  }))return null;
  if(lines.some(l=>/заголовок:|абзац\s*\d*:|https?:|www\.|[\u0000-\u001f<>{}\[\]@\x60]|сегодня|вчера|завтра|подписывайтесь/i.test(l))||skip.test(text))return null;
  if(!/[а-яё]{2}/i.test(lines[0])||!/[а-яё]{2}/i.test(body[0]))return null;
  const {features,rich}=sizeGuide(item.text);
  const items=blocks.filter(b=>b.kind==='item').length;
  if(features>=4&&(items<3||body.join(' ').split(/\s+/).length<50))return null;
  if(rich&&blocks.length<3)return null;
  // Require an explicit action or change. Reject bare lists and noun-only headlines.
  const words=lines[0].toLowerCase().match(/[а-яё]+/g)||[];
  const action=/^(?:можно|будет|будут|доступ(?:на|но|ен|ны)|выш(?:ел|ла|ло|ли)|[а-яё]{2,}(?:ли|ла|ло|ил|ал|ял|ул|ет|ёт|ют|ят|ут|ит|ат|лись|лась|лось|лся|ется|ётся|ются|утся|ится|ятся))$/;
  if(!words.some(word=>action.test(word)))return null;
  const numbers=new Set((item.title+' '+item.text).match(/\d+/g));
  if((text.match(/\d+/g)||[]).some(n=>!numbers.has(n)))return null;
  return {title:lines[0],body}
}
function newsBrief(item){
  return [
    'По фактам из исходника напиши самостоятельную статью для игрового издания. Сохрани ключевые подробности и сроки. Пиши от третьего лица. Не переноси целые фразы из источника. Никаких ссылок, призывов подписаться, общих похвал или авторских домыслов.',
    'Исходник начинается здесь.',item.title,item.text,'Конец исходника.',
    'В первой строке напиши новый заголовок без точки. Дай название игры, глагол и конкретное событие или срок. Субъект действия — разработчики. Для открытого теста укажи в заголовке, до какого числа можно сыграть, если это известно.',
    'Затем три-четыре абзаца связного текста, каждый с новой строки. Объясни, что изменилось для игрока. Сохрани действия, цели сторон, имена, названия, все цены и даты. Выдели через **жирный текст** две важные детали. Без вымышленных фактов и повторов. Объём '+sizeGuide(item.text).guide+' слов. Ничего кроме статьи.'
  ].join('\n');
}
async function approved(env,item,story){
  const review=await env.AI.run(model,{temperature:0,max_tokens:10,messages:[
    {role:'system',content:reviewBrief+' Compare each feature in the source list, including capabilities inside each point. A list of nouns without the described interactions is incomplete. If the player can trade, craft, record, or interact in a specific way in the source and the draft skips this, return NO.'},
    {role:'user',content:JSON.stringify({source:item.title+' '+item.text,draft:story})+'\nReturn a single word, YES or NO. No explanation.'}
  ]});
  return /^YES[.!]?$/.test(review.response?.trim()||'');
}
export async function draft(env,src,item){
  let prompt;
  if(src.id==='dtf')prompt=newsBrief(item);
  else{
    const notes=await env.AI.run(model,{temperature:0.1,max_tokens:650,messages:[
      {role:'system',content:inventory},
      {role:'user',content:src===editorial?item.text:item.title+'\n'+item.text}
    ]});
    if(typeof notes.response!=='string'||!notes.response||notes.response.includes('SKIP'))return 'filtered-topic';
    prompt=writingBrief(item,notes.response);
  }
  for(let pass=0;pass<2;pass++){
    const messages=[{role:'system',content:writer},{role:'user',content:prompt}];
    const output=src.id==='dtf'
      ?await env.AI.run(newsroomModel,{messages,max_tokens:1700,reasoning_effort:'low'})
      :await env.AI.run(model,{messages,temperature:0.25,max_tokens:1400});
    const text=output.choices?.[0]?.message?.content??output.response;
    const result={response:src.id==='dtf'&&typeof text==='string'?formatNews(text):text};
    if(result.response?.trim()==='SKIP')return 'filtered-topic';
    const story=validate(result,item,src);
    if(typeof story!=='string'){
      if(await approved(env,item,story))return story;
      if(pass||src.id!=='dtf')return 'rejected';
      prompt+='\nНапиши заново. Сверь каждое утверждение с оригиналом, особенно кому принадлежат слова и к чему относятся числа. Убери оценки. Не сокращай важные условия или игровые возможности.';
    }else{
      if(pass||!['filtered-format','filtered-price','filtered-factions','filtered-details','filtered-wording'].includes(story))return story;
      prompt+='\nИсправь предыдущую ошибку. '+(story==='filtered-format'?
        'В первой строке напиши заголовок с глаголом действия, затем с новой строки пиши полными предложениями. Не используй разметку и служебные подписи.':
        'Передай факты своими словами. Сохрани существенные детали, точные цены и названия сторон. Проверь каждую особенность оригинала.');
    }
  }
}
export function formatNews(raw){
  const [title,...lines]=raw.replace(/[\u202f\u00a0]/g,' ').trim().split(/\n+/);
  const paragraphs=lines.flatMap(line=>{
    const text=line.trim().replace(/(?:официальное )?выходное окно запланировано на /giu,
      phrase=>(/^[А-ЯЁ]/u.test(phrase)?'Релиз':'релиз')+' запланирован на ');
    if(text.length<290||/^(?:## |[-•] )/.test(text))return [text];
    const chunks=[];
    for(const sentence of text.split(/(?<=[.!?…])\s+(?=[А-ЯЁ«*])/u)){
      const last=chunks.at(-1);
      if(!last||last.length>=120&&last.split('**').length%2===1)chunks.push(sentence);
      else chunks[chunks.length-1]+=' '+sentence;
    }
    return chunks;
  });
  return [title,...paragraphs].join('\n');
}
function validate(result,item,src){
  const channel=src===editorial;
  const story=parse(result.response,item);
  if(!story)return 'filtered-format';
  if(src.id==='dtf'){
    if(/фанаты с нетерпением|высококачественн|можно с уверенностью|обещает стать|\p{Script=Han}/iu.test(result.response))return 'filtered-wording';
    const numbers=new Set(result.response.match(/\d+/g));
    const prices=item.text.matchAll(/(\d+)\s*(?:рубл|доллар|евро|₽|€|\$)/giu);
    if([...prices].some(m=>!numbers.has(m[1])))return 'filtered-price';
    const factions=item.text.split('\n').filter(line=>/фракци|группировк/i.test(line)).join(' ');
    const names=[...factions.matchAll(/«([А-ЯЁ][а-яё]{3,})»/gu)].map(m=>m[1].slice(0,-1));
    if(names.length>=2&&names.some(n=>!result.response.includes(n)))return 'filtered-factions';
    story.title=story.title.replace(/\.$/,'');
  }
  if(!cleanDraft(story)||/\bdtf\b/iu.test(result.response))return 'filtered-signature';
  if(!completeDraft(item.text,story))return 'filtered-details';
  const words=channel||src.id==='dtf'?/[a-zа-яё][a-zа-яё\d-]{2,}/ig:/[a-z][a-z]+/ig;
  if(!story.title.match(words)?.some(w=>(channel?item.text:item.title).toLowerCase().includes(w.toLowerCase())))return 'filtered-title';
  if(/можно пройти (?:хоррор-)?сюжет|предстоит исследовать и|уникальный игровой опыт/i.test(result.response))return 'filtered-wording';
  const game=story.title.match(/^(.+?) выпус(?:тил[аи]?|кает) (?:\S+ )?(?:мод|сборк)/i)?.[1];
  if(game&&item.text.toLowerCase().includes('для '+game.toLowerCase()))return 'filtered-attribution';
  story.body=story.body.map(s=>s.startsWith('## ')||/[.!?…»]$/.test(s)?s:s+'.');
  return story;
}
export default {
  async scheduled({scheduledTime},env){
    const result=await runDesk(env,scheduledTime,{request,skip,draft});
    console.log(...result);
    return result;
  }
};
