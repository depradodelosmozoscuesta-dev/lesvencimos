"use strict";
/* Navegar, periodico, imagenes, videos y cola. */
const PERIODICO_TXT = "periodicos.txt";                     // los tuyos: una linea por periodico, "Nombre | direccion"
function abrirDireccion(d, fuera) {
  if (m4wDireccion(d) === "web" && (fuera || /\.(apk|zip|pdf)$/i.test(new URL(d).pathname))) { window.open(d, "_blank", "noopener"); return; }
  ve("navegar", d);
}

PANTALLAS.navegar = async (panel, dir, modo) => {
  const v = vuelta, entra = crea("input", { type: "text", inputmode: "url", autocapitalize: "none", spellcheck: false, placeholder: "Dirección de una web o página .m4w", "aria-label": "Dirección" }), sitio = crea("div");
  const ir = () => { let d = entra.value.trim(); if (!d) return; if (!m4wDireccion(d)) d = "https://" + d.replace(/^http:\/\//i, ""); if (!m4wDireccion(d)) { avisa(FALLOS.DIRECCION_MALA); return; } if (d === dir) pantalla(); else ve("navegar", d); };
  entra.value = dir === "portada.m4w" ? "" : dir || "";
  entra.addEventListener("keydown", e => { if (e.key === "Enter") ir(); });
  panel.append(crea("div.buscar", {}, entra, crea("button.si", { onclick: ir }, "Ir")), sitio);
  dir = dir || "portada.m4w";
  sitio.append(crea("p.nota", {}, "Leyendo…"));
  try {
    const clase = m4wDireccion(dir); let r, dice = "", texto;
    if (clase === "local") {
      const a = await discoPorNombre(dir);
      if (a && typeof a.datos !== "string") { history.replaceState(history.state, "", "#/ver/" + a.id); if (v === vuelta) pantalla(); return; }
      texto = a ? a.datos : await (await redBajar("paginas/" + encodeURIComponent(dir), { tope: 2000000 })).blob.text();
      r = { pagina: m4wLeer(texto).pagina };
    } else if (clase === "web") {
      const w = await redWeb(dir);
      if (/^\s*(\uFEFF)?=== M4W ===/.test(w.texto)) { r = { pagina: m4wLeer(w.texto).pagina }; texto = w.texto; }
      else { r = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<(rss|feed)\b/.test(w.texto) ? { pagina: rssAM4w(w.texto, 40, w.url) } : htmlAM4w(w.texto, w.url, modo || "auto"); texto = m4wEscribir(r.pagina);
        dice = "La página original traía " + pesoEn(w.original) + " de HTML" + (w.cortada ? " y se ha cortado por larga" : "") + ". En M4W son " + pesoEn(new TextEncoder().encode(texto).length) + ", sin contar las fotos."; }
    } else throw new ErrorRed("DIRECCION_MALA");
    if (v !== vuelta) return;
    sitio.replaceChildren();
    if (clase === "web") {
      const otro = r.leida === "articulo" ? "portada" : "articulo";
      sitio.append(crea("p.nota", {}, dice), crea("div.fila", {}, crea("a.boton", { href: dir, target: "_blank", rel: "noopener noreferrer" }, "Abrir la original"),
        crea("button", { onclick: intenta(async () => { const n = await discoHacer("DESCARGAR", null, { nombre: (r.pagina.titulo.replace(/[\/\\:*?"<>|#\]\[]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim() || "pagina") + ".m4w", clase: "m4w", datos: texto }); avisa("Guardada: " + n.nombre); }) }, "Guardar en M4W"),
        r.leida ? crea("button", { onclick: () => ve("navegar", dir, otro) }, otro === "portada" ? "Ver solo los enlaces" : "Leer como artículo") : ""));
      if (r.vacia) sitio.append(crea("p", {}, "De esta web no se saca texto. Suele pasar con las que se dibujan con programas o piden cuenta. Ábrela en la original."));
    }
    sitio.append(pintaPagina(r.pagina, abrirDireccion));
    if (r.pagina.titulo && dir !== "portada.m4w") $("titulo").textContent = r.pagina.titulo;
  } catch (e) {
    if (v !== vuelta) return;
    sitio.replaceChildren(crea("p", {}, falloEn(e)), m4wDireccion(dir) === "web" ? crea("div.fila", {}, crea("a.boton", { href: dir, target: "_blank", rel: "noopener noreferrer" }, "Abrir la web normal")) : "");
  }
};

PANTALLAS.periodico = async (panel, cual) => {
  const v = vuelta, suyo = await discoPorNombre(PERIODICO_TXT), l = [...PERIODICOS.map(([n, u]) => [n, u, "El País: " + n]), ...(suyo && typeof suyo.datos === "string" ? suyo.datos : "").split("\n").map(x => x.split("|").map(y => y.trim())).filter(x => x[0] && m4wDireccion(x[1] || "") === "web")]; if (v !== vuelta) return;
  const i = Math.min(l.length - 1, Math.max(0, +cual || 0)), sitio = crea("div", {}, crea("p.nota", {}, "Leyendo…"));
  const nombre = crea("input", { placeholder: "Nombre", "aria-label": "Nombre del periódico", maxlength: "30" }), dir = crea("input", { placeholder: "Dirección de su RSS (https://…)", "aria-label": "Dirección RSS", inputmode: "url", autocapitalize: "none" });
  const nuevo = crea("div.buscar", { hidden: true }, nombre, dir, crea("button.si", { onclick: intenta(async () => {
    const n = nombre.value.replace(/[|\n]/g, " ").trim(), d = dir.value.trim(); if (!n || m4wDireccion(d) !== "web") { avisa(n ? FALLOS.DIRECCION_MALA : "Ponle un nombre."); return; }
    await rssDe(d); const y = await discoPorNombre(PERIODICO_TXT);  // si no se deja leer, no se apunta
    await discoHacer(y ? "CAMBIAR" : "CREAR", y ? y.id : null, { nombre: PERIODICO_TXT, clase: "texto", datos: (y ? y.datos.replace(/\n*$/, "\n") : "") + n + " | " + d + "\n" }); if (v === vuelta) ve("periodico", l.length); }) }, "Poner"));
  panel.append(crea("div.fila", {}, ...l.map(([n], k) => crea("button", { "aria-pressed": String(k === i), onclick: () => ve("periodico", k) }, n)), crea("button", { onclick: () => { nuevo.hidden = !nuevo.hidden; if (!nuevo.hidden) nombre.focus(); } }, "Añadir otro"), suyo ? crea("button", { onclick: () => ve("ver", suyo.id) }, "Mi lista") : ""), nuevo, sitio);
  const { p, leidos } = await rssDe(l[i][1]).catch(e => { if (v === vuelta) sitio.replaceChildren(); throw e; }); if (v !== vuelta) return;
  p.titulo = l[i][2] || l[i][0];
  sitio.replaceChildren(crea("p.nota", {}, "Leídos " + pesoEn(leidos) + " de titulares. Las fotos se bajan solo si las tocas."), pintaPagina(p, abrirDireccion));
};
/* Un RSS: primero directo y, si la web no deja, por la puerta. */
async function rssDe(u) {
  let t, leidos;
  try { const r = await redBajar(u, { tope: 6000000 }); t = textoDeBytes(new Uint8Array(await r.blob.arrayBuffer()), r.mime); leidos = r.leidos; }
  catch (e) { if (e.clave !== "CERRADA") throw e; const w = await redWeb(u); t = w.texto; leidos = w.original; }
  return { p: rssAM4w(t, 30, u), leidos };
}
const buscador = clase => async (panel, que) => {
  const v = vuelta, entra = crea("input", { type: "search", placeholder: clase === "video" ? "Vídeos de…" : "Fotos de…", "aria-label": "Qué buscar" }), sitio = crea("div");
  const ir = () => { const q = entra.value.trim(); if (q) { if (q === que) pantalla(); else ve(clase === "video" ? "videos" : "imagenes", q); } };
  entra.value = que || ""; entra.addEventListener("keydown", e => { if (e.key === "Enter") ir(); });
  const suyos = (await discoLista()).filter(x => x.clase === clase); if (v !== vuelta) return;
  panel.append(crea("div.fila", { role: "group", "aria-label": "Qué medios" }, ...[["imagenes", "Imágenes", "imagen"], ["videos", "Vídeos", "video"]].map(([k, n, c]) => crea("button", { "aria-pressed": String(c === clase), onclick: () => ve(k, ...(que ? [que] : [])) }, n))),
    crea("div.buscar", {}, entra, crea("button.si", { onclick: ir }, "Buscar")), sitio);
  if (!que) { sitio.append(crea("p.nota", {}, "Se busca en Wikimedia Commons, la fototeca libre de Wikipedia. Mira la licencia antes de usarlas para algo tuyo."), suyos.length ? crea("h2", { style: "margin-top:24px" }, "Guardados") : "", suyos.length ? listaArchivos(suyos) : ""); return; }
  sitio.append(crea("p.nota", {}, "Buscando…"));
  const f = await mediosBuscar(clase, que); if (v !== vuelta) return;
  sitio.replaceChildren(f.length ? crea("div.pagina", {}, ...f.map(huecoMedio)) : crea("p", {}, "No hay nada con esas palabras. Prueba con menos, o en inglés."));
};
PANTALLAS.imagenes = buscador("imagen"); PANTALLAS.videos = buscador("video");
PANTALLAS.medios = PANTALLAS.imagenes;                       // un solo icono: dentro se elige entre imagenes y videos

const ACCIONES = { CREAR: "Crear", CAMBIAR: "Cambiar", BORRAR: "Borrar", DESCARGAR: "Descargar" };
/* La lista de tarjetas, la ultima arriba. Tocar una abre su archivo; el boton la deshace con las que arrastra. */
function listaCola(t, tope) {
  const v = vuelta, lis = new Map(), lista = crea("ul.lista"); let elegida = 0;
  const apaga = () => { elegida = 0; for (const [n, l] of lis) { l.classList.remove("cae"); const b = l.querySelector("button.girar"); if (b) b.textContent = b.dataset.t; } };
  for (const c of t.slice(0, tope)) {
    const palabra = c.hecha ? "Deshacer" : "Rehacer";
    const b = c.caducada ? null : crea("button.girar", { "data-t": palabra, onclick: intenta(async () => {
      if (elegida !== c.n) { apaga(); const van = discoArrastra(t, c.n); if (van.length > 1) { elegida = c.n; for (const x of van) if (lis.has(x.n)) lis.get(x.n).classList.add("cae"); b.textContent = palabra + " las " + van.length; avisa("Se iluminan las que van con ella. Toca otra vez para seguir."); return; } }
      const van = await discoGirar(c.n); avisa((c.hecha ? "Deshecho: " : "Rehecho: ") + (van.length === 1 ? "tarjeta " + van[0] : van.length + " tarjetas") + "."); if (v === vuelta) pantalla(); }) }, palabra);
    const l = crea("li.tarjeta" + (c.hecha ? "" : ".deshecha"), {}, crea("span.num", {}, String(c.n)), crea("button.que", { onclick: () => ve("ver", c.archivo) }, crea("b", {}, ACCIONES[c.accion] + " " + c.nombre), crea("span", {}, horaEn(c.hora) + (c.hecha ? "" : c.caducada ? " · deshecha, ya no vuelve" : " · deshecha"))), b || "");
    lis.set(c.n, l); lista.append(l);
  }
  if (t.length > tope) lista.append(crea("li", {}, crea("button.que", { onclick: () => ve("cola") }, "Ver las " + t.length + " tarjetas")));
  return lista;
}
PANTALLAS.cola = async panel => {
  const v = vuelta, t = (await discoTarjetas()).reverse(), ocupa = await discoOcupa(); if (v !== vuelta) return;
  if (!t.length) { panel.append(crea("p.nota", {}, "Aquí irá saliendo todo lo que hagas, para poder deshacerlo.")); return; }
  panel.append(crea("p.nota", {}, "Tus archivos ocupan " + pesoEn(ocupa.vivo) + ". Lo guardado para poder deshacer, " + pesoEn(ocupa.total - ocupa.vivo) + "."), listaCola(t, Infinity),
    crea("div.fila", {}, botonSeguro("Vaciar la cola", "Toca otra vez: ya no se podrá deshacer nada", async () => { const n = await discoVaciar(); avisa("Cola vacía. Se han liberado " + pesoEn(n) + "."); if (v === vuelta) pantalla(); })));
};

/* ---- Cambiar de pantalla ---- */
async function pantalla() {
  const v = ++vuelta, [k, ...resto] = location.hash.replace(/^#\/?/, "").split("/").map(s => { try { return decodeURIComponent(s); } catch { return ""; } });
  const cual = Object.hasOwn(PANTALLAS, k) ? k : "inicio", panel = crea("div");
  marcha = null; if (document.body.classList.contains("completa")) progCompleta(false); document.body.classList.remove("corre", "casa");
  for (const u of abiertas) URL.revokeObjectURL(u); abiertas.clear();
  $("titulo").textContent = cual === "inicio" ? "Escritorio M4" : cual === "imagenes" || cual === "videos" ? "Medios" : (ICONOS[cual] || ["Archivo"])[0];
  $("volver").hidden = cual === "inicio"; $("panel").replaceChildren(panel); scrollTo(0, 0);
  try { await PANTALLAS[cual](panel, ...resto); } catch (e) { if (v === vuelta) panel.append(crea("p", {}, falloEn(e))); }
}
/* Cada pantalla lleva apuntado en el historial cuantas hay detras. Asi Volver no se pasa, se vuelva como se vuelva. */
let hondo = (history.state && history.state.hondo) || 0;
history.replaceState({ hondo }, "");
addEventListener("hashchange", () => { if (history.state && Number.isInteger(history.state.hondo)) hondo = history.state.hondo; else history.replaceState({ hondo: ++hondo }, ""); pantalla(); $("titulo").focus({ preventScroll: true }); });
$("volver").addEventListener("click", () => { if (hondo > 0) history.back(); else ve(); });
RED.alCambiar = n => { $("leido").textContent = pesoEn(n) + " leídos"; };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && !APARATO.app) navigator.serviceWorker.register("sw.js").catch(() => {});
pantalla();
