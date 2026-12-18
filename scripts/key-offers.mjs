// Resolve the publisher's link once during collection. Never follow an arbitrary
// destination from an external feed or infer an organizer from a game title.
const referral=/^https:\/\/www\.gamerpower\.com\/open\/([a-z0-9-]+)\/?$/i;
const fanatical=/^https:\/\/(?:www\.)?fanatical\.com\/[a-z]{2}(?:-[a-z]{2})?\/(?:game|bundle)\/[a-z0-9-]+\/?$/i;
const arena=/^https:\/\/(?:na|eu|uk|www)\.alienwarearena\.com\/ucf\/show\/\d+\/boards\/[\w-]+\/giveaway\/[\w-]+\/?$/i;

export function isKeyOffer(g){
  return /\b(?:steam|gog|epic games?)\s+keys?\b|\bkeys?\s+giveaway\b/i.test(g.title)||
    /\b(?:claim|unlock|receive|get|redeem)\s+(?:a |your |the )?(?:free )?steam (?:key|code)\b/i.test(g.instructions||'');
}

async function destination(source,request){
  if(!referral.test(source))return source;
  try{
    const response=await request(source,{redirect:'manual',signal:AbortSignal.timeout(6000)});
    const target=response.status>=300&&response.status<400?response.headers.get('location')||'':'';
    await response.body?.cancel();
    return target;
  }catch{return ''}
}

export async function resolveStoreLink(game,request=fetch){
  if(game.keys||game.expired||!referral.test(game.url)||!['itch.io','Epic Games'].includes(game.store))return;
  const target=await destination(game.url,request);
  if(game.store==='itch.io'&&/^https:\/\/[a-z0-9-]+\.itch\.io\/[a-z0-9_-]+\/?$/i.test(target))game.url=target;
  if(game.store==='Epic Games'){
    if(/^https:\/\/store\.epicgames\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?p\/[a-z0-9_-]+\/?$/i.test(target))game.url=target;
    if(game.mobile&&/^https:\/\/store\.epicgames\.com\/mobile\/?(?:\?lang=[a-z-]+)?$/i.test(target))game.url='https://store.epicgames.com/mobile';
  }
}

export async function keyOffer(g,store,link,terms={},request=fetch){
  const source=link||g.open_giveaway_url;
  const slug=referral.exec(source)?.[1];
  const target=await destination(source,request);
  const last=store==='PC'?'Активируй ключ по инструкции организатора.':store==='Steam'?'В Steam открой «Игры» → «Активировать в Steam» и введи ключ.':
    'Введи ключ в разделе активации '+store+'.';
  const hints=g.instructions||'';
  // Strip tracking only for known product pages whose path identifies the offer.
  const url=String(target).split(/[?#]/)[0];
  if(fanatical.test(url)){
    const newsletter=/newsletter/i.test(hints)||terms.newsletter;
    const steam=store==='Steam'&&(/link\b[^.\n]*\bsteam/i.test(hints)||terms.steam);
    const steps=[newsletter?'Войди на Fanatical и подпишись на рассылку.':'Войди на Fanatical и проверь условия акции.'];
    if(steam)steps.push(terms.minimum?'Привяжи аккаунт Steam, в котором уже была покупка от $'+terms.minimum+'.':'Привяжи аккаунт Steam.');
    steps.push('Добавь игру в корзину, оформи бесплатный заказ и скопируй ключ.',last);
    return {url,claim:{provider:'Fanatical',domain:'fanatical.com',steps}};
  }
  if(arena.test(url)){
    const points=hints.match(/\b(\d{1,5})\s*ARP\b/i)?.[1];
    const cost=points?points+' ARP':'';
    return {url,claim:{provider:'Alienware Arena',domain:'alienwarearena.com',cost,
      steps:['Войди в Alienware Arena.',cost?'Нажми Get Key и подтверди списание '+cost+' (баллов сайта).':'Проверь условия и нажми Get Key.',last]}};
  }
  // An unrecognized redirect must not look like a direct store link.
  const page=/^https:\/\/www\.gamerpower\.com\/[a-z0-9-]+\/?$/i.test(g.gamerpower_url)?g.gamerpower_url:
    slug?'https://www.gamerpower.com/'+slug:'';
  return {url:page,claim:{provider:'GamerPower',domain:'gamerpower.com',indirect:true,
    steps:['На GamerPower проверь, кто проводит акцию и какие у неё условия.','Перейди к организатору и получи ключ.',last]}};
}
