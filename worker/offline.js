// Static shell only. Never cache requests for authentication, records or exports.
const cacheId='ccm01-@STAMP@';
const resources=['/','/app.webmanifest','/assets/@PREFIX@-touch.png','/assets/@PREFIX@-icon.png','/assets/@PREFIX@-large.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
    const c=await caches.open(cacheId);
    await c.addAll(resources);
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
    for(const k of await caches.keys())if(k.startsWith('ccm01-')&&k!==cacheId)await caches.delete(k);
    await clients.claim();
})()));
self.addEventListener('fetch',event=>{
    const req=event.request,url=new URL(req.url);
    if(req.method!=='GET'||url.origin!==location.origin||!resources.includes(url.pathname))return;
    event.respondWith((async()=>{
        try{return await fetch(req);}
        catch{return (await caches.open(cacheId)).match(url.pathname);}
    })());
});
