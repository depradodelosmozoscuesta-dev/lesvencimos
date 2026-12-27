"use strict";
/* Los extras: Navegar web, Periodico y Audio y video. Este archivo solo se carga si hay alguno encendido en Sistema y se abre. */
const PUERTA = "https://puerta.lesvencimos.workers.dev";
const COMMONS = "https://commons.wikimedia.org/w/api.php?origin=*&action=query&format=json&formatversion=2&generator=search&gsrnamespace=6";
const PERIODICOS = [["Portada", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada"], ["España", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/espana/portada"],
  ["Cultura", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/cultura/portada"], ["Gente", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/gente/portada"]];
const PERIODICO_TXT = "periodicos.txt";                     // los tuyos: una linea por periodico, "Nombre | direccion"

/* Una web normal, por la puerta de Cloudflare. Devuelve el texto, el peso que tenia y la direccion final. */
async function redWeb(url) {
  let r;
  try { r = await fetch(PUERTA + "/w?u=" + encodeURIComponent(url), { credentials: "omit" }); } catch { throw new ErrorRed(navigator.onLine ? "PUERTA" : "SIN_RED"); }
  if (!r.ok) { const c = (await r.text()).trim(); throw new ErrorRed(/^[A-Z_0-9]+$/.test(c) ? c : r.status === 404 || r.status === 403 ? "PUERTA" : "ESTADO_" + r.status); }
  const bytes = new Uint8Array(await r.arrayBuffer()), mime = r.headers.get("Content-Type") || "";
  redCuenta(bytes.length);
  let texto = textoDeBytes(bytes, mime);
  const fin = /<!--M4 peso=(\d+) cortada=([01])-->\s*$/.exec(texto);
  if (fin) texto = texto.slice(0, fin.index);
  return { texto, mime, original: fin ? +fin[1] : bytes.length, cortada: !!fin && fin[2] === "1", url: r.headers.get("X-M4-Direccion") || url };
}

const deMeta = (m, c) => m && m[c] ? new DOMParser().parseFromString(m[c].value, "text/html").body.textContent.replace(/\s+/g, " ").trim() : "";

/* Videos de Wikimedia Commons. Devuelve fichas M4W listas para ensenar. */
async function mediosBuscar(que) {
  const { blob } = await redBajar(COMMONS + "&gsrlimit=12&gsrsearch=" + encodeURIComponent("filetype:video " + que) + "&prop=videoinfo&viprop=url%7Csize%7Cmime%7Cderivatives%7Cextmetadata")
    .catch(e => { throw e.clave === "CERRADA" ? new ErrorRed("LLENO") : e; }); // cuando esta ocupado contesta sin el permiso para otras webs
  let d; try { d = JSON.parse(await blob.text()); } catch { throw new ErrorRed("LLENO"); }
  if (d.error) throw new ErrorRed("LLENO");
  const fichas = [];
  for (const p of ((d.query || {}).pages || []).sort((a, b) => a.index - b.index)) {
    const i = (p.videoinfo || [])[0]; if (!i) continue;
    const titulo = p.title.replace(/^[^:]+:/, "").replace(/\.\w+$/, "").replace(/_/g, " "), segundos = Math.round(i.duration || 0);
    // La version mas grande que no pase de 480 de alto. Su peso es una cuenta: bits por segundo por segundos.
    const op = (i.derivatives || []).filter(x => /webm|mp4/.test(x.type || "") && x.bandwidth && x.height && x.height <= 480 && !/\.m3u8/.test(x.src)).sort((a, b) => b.height - a.height || a.bandwidth - b.bandwidth)[0];
    const c = { TITULO: titulo.slice(0, 200), AUTOR: deMeta(i.extmetadata, "Artist").slice(0, 120), LICENCIA: deMeta(i.extmetadata, "LicenseShortName").slice(0, 60),
      ...(op ? { DIRECCION: op.src, PESO: String(Math.round(op.bandwidth * segundos / 8)), ANCHO: String(op.width), ALTO: String(op.height) } : { DIRECCION: i.url, PESO: String(i.size), ANCHO: String(i.width), ALTO: String(i.height) }) };
    if (segundos) c.DURACION = String(segundos);
    fichas.push({ tipo: "VIDEO", campos: c, texto: deMeta(i.extmetadata, "ImageDescription").slice(0, 300), aprox: true });
  }
  return fichas;
}

/* Navegar por webs normales, convertidas en fichas. */
PANTALLAS.navegar = async (panel, dir, modo) => {
  const v = vuelta, entra = crea("input", { type: "text", inputmode: "url", autocapitalize: "none", spellcheck: false, placeholder: "Dirección de una web o página .m4w", "aria-label": "Dirección" }), sitio = crea("div");
  const ir = () => { let d = entra.value.trim(); if (!d) return; if (!m4wDireccion(d)) d = "https://" + d.replace(/^http:\/\//i, ""); if (!m4wDireccion(d)) { avisa(FALLOS.DIRECCION_MALA); return; } if (d === dir) pantalla(); else ve(m4wDireccion(d) === "local" ? "leer" : "navegar", d); };
  entra.value = dir || "";
  entra.addEventListener("keydown", e => { if (e.key === "Enter") ir(); });
  panel.append(crea("div.buscar", {}, entra, crea("button.si", { onclick: ir }, "Ir")), sitio);
  sitio.append(crea("p.nota", {}, "Leyendo…"));
  try {
    let r, dice = "";
    if (!dir) r = { pagina: await paginaDeCasa("portada.m4w") };
    else if (m4wDireccion(dir) === "web") {
      const w = await redWeb(dir); let texto = w.texto;
      if (/^\s*(\uFEFF)?=== M4W ===/.test(texto)) r = { pagina: m4wLeer(texto).pagina };
      else { r = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<(rss|feed)\b/.test(texto) ? { pagina: rssAM4w(texto, 40, w.url) } : htmlAM4w(texto, w.url, modo || "auto"); texto = m4wEscribir(r.pagina);
        dice = "La página original traía " + pesoEn(w.original) + " de HTML" + (w.cortada ? " y se ha cortado por larga" : "") + ". En M4W son " + pesoEn(new TextEncoder().encode(texto).length) + ", sin contar las fotos."; }
      r.texto = texto;
    } else throw new ErrorRed("DIRECCION_MALA");
    if (v !== vuelta) return;
    sitio.replaceChildren();
    if (dir) {
      const otro = r.leida === "articulo" ? "portada" : "articulo";
      sitio.append(crea("p.nota", {}, dice), crea("div.fila", {}, crea("a.boton", { href: dir, target: "_blank", rel: "noopener noreferrer" }, "Abrir la original"),
        crea("button", { onclick: intenta(async () => { const n = await discoHacer("DESCARGAR", null, { nombre: (r.pagina.titulo.replace(/[\/\\:*?"<>|#\]\[]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim() || "pagina") + ".m4w", clase: "m4w", datos: r.texto }); avisa("Guardada: " + n.nombre); }) }, "Guardar en M4W"),
        r.leida ? crea("button", { onclick: () => ve("navegar", dir, otro) }, otro === "portada" ? "Ver solo los enlaces" : "Leer como artículo") : ""));
      if (r.vacia) sitio.append(crea("p", {}, "De esta web no se saca texto. Suele pasar con las que se dibujan con programas o piden cuenta. Ábrela en la original."));
    }
    sitio.append(pintaPagina(r.pagina, abrirDireccion));
    if (dir && r.pagina.titulo) $("titulo").textContent = r.pagina.titulo;
  } catch (e) {
    if (v !== vuelta) return;
    sitio.replaceChildren(crea("p", {}, falloEn(e)), m4wDireccion(dir || "") === "web" ? crea("div.fila", {}, crea("a.boton", { href: dir, target: "_blank", rel: "noopener noreferrer" }, "Abrir la web normal")) : "");
  }
};

/* Los titulares de un periodico, de su RSS. */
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
/* Audio y video. De momento solo se buscan videos. */
PANTALLAS.medios = async (panel, que) => {
  const v = vuelta, entra = crea("input", { type: "search", placeholder: "Vídeos de…", "aria-label": "Qué buscar" }), sitio = crea("div");
  const ir = () => { const q = entra.value.trim(); if (q) { if (q === que) pantalla(); else ve("medios", q); } };
  entra.value = que || ""; entra.addEventListener("keydown", e => { if (e.key === "Enter") ir(); });
  const suyos = (await discoLista()).filter(x => x.clase === "video"); if (v !== vuelta) return;
  panel.append(crea("div.buscar", {}, entra, crea("button.si", { onclick: ir }, "Buscar")), sitio);
  if (!que) { sitio.append(crea("p.nota", {}, "Los vídeos se buscan en Wikimedia Commons, el almacén libre de Wikipedia. Mira la licencia antes de usarlos para algo tuyo. El audio todavía no está: llegará en otra versión."), suyos.length ? crea("h2.aparte", {}, "Guardados") : "", suyos.length ? listaArchivos(suyos) : ""); return; }
  sitio.append(crea("p.nota", {}, "Buscando…"));
  const f = await mediosBuscar(que); if (v !== vuelta) return;
  sitio.replaceChildren(f.length ? crea("div.pagina", {}, ...f.map(huecoMedio)) : crea("p", {}, "No hay nada con esas palabras. Prueba con menos, o en inglés."));
};
