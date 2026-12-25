const CACHE='luma-studio-v8';
const FILES=['./','./index.html','./style.css','./skin-detail.js','./app.js','./studio.js','./advanced.js','./portrait-warp.js','./zoom-gestures.js','./portrait-detail.js','./ai-retouch.js','./assets/ai/vision.js','./sample.js','./assets/portrait.svg','./assets/icon.svg','./manifest.webmanifest'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('luma-studio-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  if(e.request.method==='GET'&&new URL(e.request.url).origin===self.location.origin){
    e.respondWith(fetch(e.request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}
      return response;
    }).catch(()=>caches.match(e.request)));
  }
});
