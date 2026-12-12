self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
// The server supplies only campaign data, never a navigation URL.
self.addEventListener('push',event=>{
  const data=event.data.json();
  const games=data.games||[],one=data.count===1;
  const title=data.welcome?'Zero Drop · Уведомления включены':
    one?'Zero Drop · Новая раздача':'Zero Drop · Новых раздач — '+data.count;
  event.waitUntil(self.registration.showNotification(title,{
    body:data.welcome?'Теперь ты узнаешь о новых раздачах, даже когда вкладка закрыта.':
      games.map(g=>g.title+' · '+g.store).join('\n'),
    tag:data.welcome?'zd-start':'zd-'+data.seq,
    icon:new URL('web-app-manifest-192x192.png',self.registration.scope).href,
    data:{slug:one?games[0].slug:''},silent:true
  }));
});
self.addEventListener('notificationclick',event=>{
  const {slug}=event.notification.data||{};
  event.notification.close();
  const destination=new URL(typeof slug==='string'&&/^[a-z0-9-]+$/.test(slug)?'games/'+slug+'/':'#games',self.registration.scope);
  event.waitUntil((async()=>{
    const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const page=pages.find(client=>client.url===destination.href);
    if(page)return page.focus();
    return self.clients.openWindow(destination.href);
  })());
});
