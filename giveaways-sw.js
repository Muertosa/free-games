// Notification actions only. Leave fetch and caching to the browser.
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
