// GitHub Pages keeps its /free-games/ prefix as the source for the public domain.
// Public visitors and search engines use the root of the custom domain.
export const origin='https://zerodrop.download/';
export const source='https://muertosa.github.io/free-games/';
export function publicText(text){
  return text.replace(/<script data-zd-move>[^<]*<\/script>\n?/g,'')
    .replaceAll(source,origin).replace(/(["'=])\/free-games\//g,'$1/');
}
// Undo only the two script attributes added by the Worker for this exact response.
// Keep all script content and the rest of the document in the publication check.
export function publishedSource(body,policy){
  const nonce=policy?.match(/(?:^|;\s*)script-src\s+[^;]*'nonce-([A-Za-z0-9+/]{24})'/)?.[1];
  if(!nonce)return body;
  const tag='<script nonce="'+nonce+'">';
  return body.split(tag).length===3?body.replaceAll(tag,'<script data-zd-code>'):body;
}
export function withMove(html,path){
  const clean=html.replace(/<script data-zd-move>[^<]*<\/script>\n?/g,'');
  const move='<script data-zd-move>if(self===top&&location.hostname==="muertosa.github.io")location.replace("'+origin+path+'"+location.search+location.hash)</script>\n';
  return clean.replace(/<meta charset="UTF-8">/i,tag=>tag+'\n'+move.trimEnd());
}
