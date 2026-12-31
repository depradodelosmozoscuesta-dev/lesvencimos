"use strict";
// Guarda la carta en el teléfono para que se abra aunque no haya cobertura. Con conexión se usa siempre la última.
const CAJA = "sobre-1", BASE = new URL("./", self.location).href;
const COSAS = [BASE, BASE + "caso.bin", BASE + "icono-180.png"];
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CAJA).then(c => Promise.all(COSAS.map(async u => { const r = await fetch(u, { cache: "no-cache" }); if (r.ok) await c.put(u, r); }))));
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("sobre-") && k !== CAJA) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url); u.hash = ""; u.search = ""; const d = u.href.replace(/index\.html$/, "");
  if (e.request.method !== "GET" || !d.startsWith(BASE)) return;
  const red = fetch(d, { cache: "no-cache" }).then(async r => { if (r.ok) { const c = await caches.open(CAJA); await c.put(d, r.clone()); } return r; });
  e.waitUntil(red.catch(() => {}));
  e.respondWith((async () => {
    const guardada = await (await caches.open(CAJA)).match(d); if (!guardada) return red;
    // Con mala cobertura no se espera más de tres segundos y medio
    const r = await Promise.race([red.catch(() => null), new Promise(s => setTimeout(s, 3500, null))]);
    return r && r.ok ? r : guardada;
  })());
});
