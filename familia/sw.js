// Recoge lo que se manda a Mery TV con el boton Compartir de Android. No toca nada mas: la pagina sale siempre de internet.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function guardarCompartido(peticion) {
  const f = await peticion.formData(), texto = (k) => String(f.get(k) || "");
  const archivos = f.getAll("archivos").filter((x) => x && typeof x === "object" && x.size).slice(0, 10);
  await caches.delete("compartido");
  const caja = await caches.open("compartido");
  for (let i = 0; i < archivos.length; i++) await caja.put("archivo" + i, new Response(archivos[i]));
  await caja.put("datos", new Response(JSON.stringify({ titulo: texto("titulo"), texto: texto("texto"), url: texto("url"),
    archivos: archivos.map((a) => ({ nombre: a.name, tipo: a.type })) })));
}

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "POST" || !u.pathname.endsWith("/familia/compartir")) return;
  e.respondWith(guardarCompartido(e.request).catch(() => {}).then(() => Response.redirect("./?compartido=1", 303)));
});
