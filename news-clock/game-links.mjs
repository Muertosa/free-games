// Links must originate in the publisher's article, never in model output.
// Only direct project/store pages survive. Strip tracking, invites and redirects.
const sites=[
  [/^(?:www\.)?curseforge\.com$/, /^\/[\w-]+\/(?:mc-mods|modpacks|mods|addons|texture-packs|worlds)\/[\w-]+\/?$/, 'Скачать на CurseForge'],
  [/^modrinth\.com$/, /^\/(?:mod|modpack|plugin|shader|resourcepack)\/[\w-]+\/?$/, 'Скачать на Modrinth'],
  [/^(?:www\.)?nexusmods\.com$/, /^\/[\w-]+\/mods\/\d+\/?$/, 'Открыть на Nexus Mods'],
  [/^store\.steampowered\.com$/, /^\/app\/\d+(?:\/[\w-]*)?\/?$/, 'Открыть в Steam'],
  [/^store\.epicgames\.com$/, /^\/(?:[\w-]+\/)?p\/[\w-]+\/?$/, 'Открыть в Epic Games'],
  [/^store\.playstation\.com$/, /^\/(?:[\w-]+\/)?(?:product|concept)\/[\w-]+\/?$/, 'Открыть в PlayStation Store'],
  [/^(?:www\.)?xbox\.com$/, /^\/(?:[\w-]+\/)?games\/store\/[\w-]+\/[\w-]+\/?$/i, 'Открыть в Xbox Store'],
  [/^[\w-]+\.itch\.io$/, /^\/[\w-]+\/?$/, 'Открыть на itch.io']
];
export function gameLink(raw){
  if(typeof raw!=='string'||raw.length>1000)return;
  let url;
  try{url=new URL(raw)}catch{return}
  if(url.protocol!=='https:'||url.port||url.username||url.password)return;
  for(const [host,path,label] of sites){
    if(host.test(url.hostname)&&path.test(url.pathname))return {url:url.origin+url.pathname,label};
  }
}
export function gameLinks(html){
  const found=new Set();
  for(const m of html.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi)){
    const link=gameLink(m[1]);
    if(link)found.add(link.url);
    if(found.size===3)break;
  }
  return [...found];
}
