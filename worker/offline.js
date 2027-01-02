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
    if(req.method!=='GET'||url.origin!==location.origin)return;
    if(/^\/assets\/round-[0-7]\.woff2$/.test(url.pathname)&&!url.search){
        event.respondWith((async()=>{
            const cache=await caches.open(cacheId);
            const hit=await cache.match(req);
            if(hit)return hit;
            const file=await fetch(req);
            if(file.ok&&file.status===200)await cache.put(req,file.clone()).catch(()=>{});
            return file;
        })());
        return;
    }
    if(!resources.includes(url.pathname))return;
    event.respondWith((async()=>{
        try{return await fetch(req);}
        catch{return (await caches.open(cacheId)).match(url.pathname);}
    })());
});
