const CACHE='luma-studio-v33';
const FILES=['./','./index.html','./style.css','./skin-detail.js','./crop.js','./patch-math.js','./hair-candidates.js','./visual-analysis.js','./app.js','./studio.js','./advanced.js','./portrait-warp.js','./zoom-math.js','./zoom-gestures.js','./portrait-detail.js','./ai-retouch.js','./retouch-engine.js','./pro-retouch.js','./formats.js','./color-match.js','./workbench.js','./erase-engine.js','./extras.js','./repair.js','./portrait-studio.js','./face-brush.js','./detail-weights.js','./scene-engine.js','./scene-tools.js','./redraw-engine.js','./redraw.js','./workspace-ui.js','./workspace-tools.js','./workspace-color.js','./color-pro-engine.js','./color-pro-ui.js','./color-interaction.js','./color-pro.css','./develop.js','./studio-plus.js','./studio-plus.css','./library.js','./capture.js','./library.css','./ui.css','./assets/ai/vision.js','./sample.js','./assets/portrait.svg','./assets/icon.png','./assets/icon-512.png','./manifest.webmanifest'];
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
