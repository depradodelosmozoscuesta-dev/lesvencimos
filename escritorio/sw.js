"use strict";
/* Para abrir el escritorio sin internet: primero se intenta la red y, si no hay, lo ultimo que se vio. */
const CAJA = "escritorio-m4";
/* Todo lo que carga index.html, y lo que se pide despues. Las pruebas miran que no falte ninguno. */
const PIEZAS = ["./", "escritorio.css", "manifest.json", "caja.html", "puente_termux.sh",
  "mando.js", "Readability.js", "m4w.js", "tipos.js", "editor.js", "iconos.js", "taller.js", "nucleo.js", "hojas.js", "puente.js",
  "copia.js", "programas.js", "guardados.js", "suena.js", "disco.js", "traductor.js", "rss_m4w.js", "buscar_m4w.js", "medios.js", "escritorio.js",
  "pantallas.js", "pantallas2.js", "pantallas3.js", "acciones.js", "extras.js", "almacen.js", "paquetes.js", "carpeta.js", "termux.js", "apagina.js",
  "paginas/portada.m4w", "paginas/ayuda.m4w", "paginas/instalar.m4w", "paginas/publicidad.m4w"];
addEventListener("install", e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(PIEZAS)).then(() => skipWaiting())));
addEventListener("activate", e => e.waitUntil(clients.claim()));
addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/_disco/") || !(u.pathname.startsWith(new URL("./", location).pathname) || u.pathname.startsWith("/brand/"))) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(CAJA).then(c => c.put(e.request, k))); } return r; })
    .catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
