// Lets the app open with no internet. Change VERSION every time any app file changes.
const VERSION='leelogger-2026-12-01-7';
const FILES=['./','index.html','style.css','lib.js','app.js','manifest.webmanifest','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png'];
self.addEventListener('install',ev=>ev.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
// Only this app's own old copies are removed; other apps may share this address.
self.addEventListener('activate',ev=>ev.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('leelogger-')&&n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('message',ev=>{if(ev.data==='go')self.skipWaiting()});
self.addEventListener('fetch',ev=>{
  const r=ev.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==location.origin||!u.href.startsWith(self.registration.scope))return;
  ev.respondWith(caches.open(VERSION).then(async c=>(await c.match(r.mode==='navigate'?'index.html':r,{ignoreSearch:true}))||fetch(r)));
});
