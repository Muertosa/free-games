// Resolve the publisher's link once during collection. Never follow an arbitrary
// destination from an external feed or infer an organizer from a game title.
const referral=/^https:\/\/www\.gamerpower\.com\/open\/([a-z0-9-]+)\/?$/i;
const fanatical=/^https:\/\/(?:www\.)?fanatical\.com\/[a-z]{2}(?:-[a-z]{2})?\/(?:game|bundle)\/[a-z0-9-]+\/?$/i;
const arena=/^https:\/\/(?:na|eu|uk|www)\.alienwarearena\.com\/ucf\/show\/\d+\/boards\/[\w-]+\/giveaway\/[\w-]+\/?$/i;

export function isKeyOffer(g){
  return /\b(?:steam|gog|epic games?)\s+keys?\b|\bkeys?\s+giveaway\b/i.test(g.title)||
    /\b(?:claim|unlock|receive|get|redeem)\s+(?:a |your |the )?(?:free )?steam (?:key|code)\b/i.test(g.instructions||'');
}

export async function keyOffer(g,store,link,terms={},request=fetch){
  const source=link||g.open_giveaway_url;
  const slug=referral.exec(source)?.[1];
  let target=source;
  if(slug){
    try{
      const response=await request(source,{redirect:'manual',signal:AbortSignal.timeout(6000)});
      target=response.status>=300&&response.status<400?response.headers.get('location')||'':'';
      await response.body?.cancel();
    }catch{target=''}
  }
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
    return {url,claim:{provider:'Fanatical',domain:'fanatical.com',cta:'На Fanatical',steps}};
  }
  if(arena.test(url)){
    const points=hints.match(/\b(\d{1,5})\s*ARP\b/i)?.[1];
    const cost=points?points+' ARP':'';
    return {url,claim:{provider:'Alienware Arena',domain:'alienwarearena.com',cta:'На Alienware Arena',cost,
      steps:['Войди в Alienware Arena.',cost?'Нажми Get Key и подтверди списание '+cost+' (баллов сайта).':'Проверь условия и нажми Get Key.',last]}};
  }
  // An unrecognized redirect must not look like a direct store link.
  const page=/^https:\/\/www\.gamerpower\.com\/[a-z0-9-]+\/?$/i.test(g.gamerpower_url)?g.gamerpower_url:
    slug?'https://www.gamerpower.com/'+slug:'';
  return {url:page,claim:{provider:'GamerPower',domain:'gamerpower.com',cta:'Условия на GamerPower',indirect:true,
    steps:['На GamerPower проверь, кто проводит акцию и какие у неё условия.','Перейди к организатору и получи ключ.',last]}};
}
