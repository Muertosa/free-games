// Shared by the page, the static catalog build and the moderation service.
(()=>{
  const origin='https://zerodrop-admin.losemuertos1.workers.dev';
  function titleOf(title){
    const clean=String(title||'').trim()
      .replace(/\s*\((?:steam|epic games(?: store)?|stove|indiegala|itch\.io|gog|pc|humble bundle)(?: (?:key|game))?(?: giveaway)?\)(?:\s+(?:key )?giveaway)?$/i,'')
      .replace(/\s+(?:free |key )?giveaway$/i,'').trim();
    return clean||String(title||'').trim();
  }
  const keyOf=title=>titleOf(title).replace(/[®™©]/gu,'').normalize('NFKC').toLowerCase()
    .replace(/[\s'’:.‐–—-]+/gu,'').trim()||titleOf(title);
  const idsOf=g=>[...new Set([g.id,...(g.ids||[]),...(g.aliases||[])].filter(id=>typeof id==='string'&&/^(?:gp|st|ep|gog)-[a-z0-9_-]{1,100}$/i.test(id)))];
  function testFor(rules){
    const titles=new Set(rules.map(r=>r.key)),ids=new Set(rules.flatMap(r=>r.ids));
    return game=>!!game&&!game.mystery&&(titles.has(keyOf(game.title))||idsOf(game).some(id=>ids.has(id)));
  }
  function validate(state){
    if(!Number.isSafeInteger(state?.revision)||state.revision<0||!Array.isArray(state.rules)||
       !state.rules.every(r=>typeof r?.key==='string'&&r.key.length>0&&Array.isArray(r.ids)&&r.ids.every(id=>typeof id==='string')))throw Error('Invalid moderation data');
    return state;
  }
  globalThis.ZDVisibility={origin,titleOf,keyOf,idsOf,testFor,validate};
})();
