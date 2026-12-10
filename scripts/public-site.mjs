// The GitHub project keeps its /free-games/ prefix for the admin iframe.
// Public visitors and search engines use the root of the custom domain.
export const origin='https://zerodrop.download/';
export const source='https://muertosa.github.io/free-games/';
export function publicText(text){
  return text.replace(/<script data-zd-move>[^<]*<\/script>\n?/g,'')
    .replaceAll(source,origin).replace(/(["'=])\/free-games\//g,'$1/');
}
export function withMove(html,path){
  const clean=html.replace(/<script data-zd-move>[^<]*<\/script>\n?/g,'');
  const move='<script data-zd-move>if(self===top&&location.hostname==="muertosa.github.io")location.replace("'+origin+path+'"+location.search+location.hash)</script>\n';
  return clean.replace(/<meta charset="UTF-8">/i,tag=>tag+'\n'+move.trimEnd());
}
