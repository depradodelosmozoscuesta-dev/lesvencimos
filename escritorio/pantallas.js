"use strict";
/* Cada pantalla recibe el panel vacio y lo que venga en la direccion. */
const ICONOS = {
  archivos: ["Archivos", "M6 12h13l4 5h19v21H6z"], escribir: ["Escribir", "M10 38l2-9L32 9l7 7-20 20zM28 13l7 7"],
  navegar: ["Navegar", "M24 6a18 18 0 1 0 0 36 18 18 0 0 0 0-36M6 24h36M24 6c-7 5-7 31 0 36M24 6c7 5 7 31 0 36"],
  periodico: ["Periódico", "M6 10h30v28H10a4 4 0 0 1-4-4zM36 18h6v16a4 4 0 0 1-4 4M12 17h18M12 24h8M12 30h8M25 24h5v6h-5z"],
  imagenes: ["Imágenes", "M6 10h36v28H6zM6 32l10-10 8 8 6-5 12 10M32 16a2.500 2.500 0 1 0 .1 0"],
  videos: ["Vídeos", "M6 11h36v26H6zM20 18v12l10-6z"], cola: ["Cola", "M6 12h28M6 24h20M6 36h20M34 22l-6 6 6 6M28 28h9a5 5 0 0 0 0-10h-3"] };
const PERIODICOS = [["Portada", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada"], ["España", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/espana/portada"],
  ["Cultura", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/cultura/portada"], ["Gente", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/gente/portada"]];
let vuelta = 0;                                              // cambia al cambiar de pantalla: lo que llega tarde se tira
const PANTALLAS = {};

PANTALLAS.inicio = async panel => {
  const caja = crea("div.iconos");
  for (const [k, [nombre, trazo]] of Object.entries(ICONOS)) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    s.setAttribute("viewBox", "0 0 48 48"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", trazo); s.append(p);
    caja.append(crea("button.icono", { onclick: () => ve(k) }, s, nombre));
  }
  panel.append(caja);
  const u = (await discoLista()).slice(0, 5);
  if (u.length) panel.append(crea("section.ultimos", {}, crea("h2", {}, "Lo último"), listaArchivos(u)));
};

const CLASES = { texto: "Texto", m4w: "Página M4W", imagen: "Imagen", video: "Vídeo" };
const listaArchivos = (l, trozos) => crea("ul.lista", {}, ...l.map(x => crea("li", {}, crea("button.que", { onclick: () => ve("ver", x.id) }, crea("b", {}, x.nombre), crea("span", {}, CLASES[x.clase] + " · " + pesoEn(x.peso) + " · " + horaEn(x.hora)), trozos && trozos.get(x.id) ? crea("span", {}, trozos.get(x.id)) : ""))));

PANTALLAS.archivos = async panel => {
  const l = await discoLista(), sitio = crea("div"), v = vuelta;
  let textos = null, turno = 0, reloj;                      // los textos se leen una vez, al empezar a buscar
  const pinta = async q => {
    const t = ++turno, trozos = new Map(); let s = l;
    if (q.trim()) { textos = textos || await discoTextos(); if (t !== turno) return;
      s = buscarM4w(textos, q).map(r => { trozos.set(r.id, r.trozo); return l.find(x => x.id === r.id); }).filter(Boolean); }
    sitio.replaceChildren(s.length ? listaArchivos(s, trozos) : crea("p.nota", {}, l.length ? "No hay nada con esas palabras." : "Todavía no hay archivos. Escribe uno o trae uno del teléfono."));
  };
  const entra = crea("input", { type: "file", hidden: true, multiple: true, accept: "image/*,video/mp4,video/webm,.txt,.m4,.m4w,text/plain", onchange: async () => {
    let n = 0; for (const a of entra.files) try { await traerArchivo(a); n++; } catch (e) { avisa(a.name + ": " + falloEn(e)); }
    if (n) avisa(n === 1 ? "Archivo guardado." : n + " archivos guardados."); if (v === vuelta) pantalla(); } });
  panel.append(crea("div.fila", {}, crea("button.si", { onclick: () => ve("escribir") }, "Escribir uno nuevo"), crea("button", { onclick: () => entra.click() }, "Traer del teléfono"), entra),
    l.length > 1 ? crea("input", { type: "search", placeholder: "Buscar en tus archivos", "aria-label": "Buscar en tus archivos", oninput: e => { clearTimeout(reloj); reloj = setTimeout(() => pinta(e.target.value).catch(x => avisa(falloEn(x))), 200); } }) : "", sitio);
  pinta("");
};
async function traerArchivo(a) {
  const nombre = a.name.replace(/[\/\\:|\]\[]/g, " ");
  if (a.type.startsWith("image/")) { const b = await fotoReducida(a); return discoHacer("CREAR", null, { nombre: nombre.replace(/\.\w+$/, "") + ".jpg", clase: "imagen", datos: b }); }
  if (a.type.startsWith("video/")) { if (a.size > MAX_VIDEO) throw new ErrorRed("PESA_MUCHO"); return discoHacer("CREAR", null, { nombre, clase: "video", datos: new Blob([await a.arrayBuffer()], { type: a.type }) }); }
  if (a.size > 2000000) throw new ErrorRed("PESA_MUCHO");
  return discoHacer("CREAR", null, { nombre, clase: /\.m4w$/i.test(nombre) ? "m4w" : "texto", datos: await a.text() });
}

PANTALLAS.ver = async (panel, id) => {
  const a = await discoLeer(+id); if (!a) { panel.append(crea("p", {}, "Ese archivo ya no está. En la Cola puedes recuperarlo.")); return; }
  $("titulo").textContent = a.nombre;
  const texto = typeof a.datos === "string";
  const blob = texto ? new Blob([a.datos], { type: "text/plain" }) : a.datos;
  panel.append(crea("div.fila", {}, texto ? crea("button.si", { onclick: () => ve("escribir", id) }, "Cambiar") : "",
    crea("button", { onclick: () => { const l = crea("a", { href: urlDe(blob), download: a.nombre }); document.body.append(l); l.click(); l.remove(); } }, "Sacar al teléfono"),
    crea("button.no", { onclick: intenta(async () => { await discoHacer("BORRAR", a.id, null); avisa("Borrado. En la Cola puedes deshacerlo."); ve("archivos"); }) }, "Borrar")));
  if (a.clase === "m4w") panel.append(pintaPagina(m4wLeer(a.datos).pagina, abrirDireccion));
  else if (texto) panel.append(crea("article.pagina", {}, crea("p", { style: "white-space:pre-wrap" }, a.datos || "(vacío)")));
  else { const u = urlDe(a.datos); panel.append(crea("div.hueco", {}, a.clase === "video" ? crea("video", { controls: true, src: u }) : crea("img", { src: u, alt: a.nombre }), crea("p.nota", {}, pesoEn(a.peso)))); }
};

const PLANTILLAS = { Texto: "[F-NN | TEXTO | TITULO: Título]\nEscribe aquí.\n[/F-NN]", Imagen: "[F-NN | IMAGEN | DIRECCION: foto.jpg]\nQué se ve en la foto.\n[/F-NN]", Vídeo: "[F-NN | VIDEO | DIRECCION: video.webm]\nDe qué va el vídeo.\n[/F-NN]",
  Enlace: "[F-NN | ENLACE | TITULO: Adónde va | DIRECCION: https://]\n[/F-NN]", Publicidad: "[F-NN | PUBLICIDAD | TITULO: Quién se anuncia | DIRECCION: https://]\nHasta 200 letras.\n[/F-NN]" };
PANTALLAS.escribir = async (panel, id) => {
  const v = vuelta, clave = "m4-borrador-" + (id || "nuevo"), a = id ? await discoLeer(+id) : null;
  let borrador = null; try { borrador = JSON.parse(localStorage.getItem(clave)); } catch {}
  const nombre = crea("input", { id: "nombre", autocomplete: "off", maxlength: "80" }), texto = crea("textarea", { id: "texto", spellcheck: true });
  nombre.value = (borrador || a || { nombre: "" }).nombre || "nota.txt"; texto.value = borrador ? borrador.texto : a ? a.datos : "";
  const vista = crea("div"), herr = crea("div.fila", {}), esM4w = () => /\.m4w$/i.test(nombre.value.trim());
  const apunta = () => { try { localStorage.setItem(clave, JSON.stringify({ nombre: nombre.value, texto: texto.value })); } catch {} };
  const pone = () => {
    herr.replaceChildren();
    if (esM4w()) { herr.append(crea("span.nota", {}, "Añadir ficha:")); for (const [k, p] of Object.entries(PLANTILLAS)) herr.append(crea("button", { onclick: () => {
      const n = Math.max(0, ...[...texto.value.matchAll(/^\[F-(\d+)/gm)].map(m => +m[1])) + 1, t = p.replaceAll("NN", String(n).padStart(2, "0")), f = texto.value.lastIndexOf("=== FIN_M4W ===");
      texto.value = f < 0 ? texto.value + "\n" + t : texto.value.slice(0, f) + t + "\n" + texto.value.slice(f); apunta(); avisa("Ficha añadida al final."); } }, k)); }
    else herr.append(crea("button", { onclick: () => { const base = nombre.value.trim().replace(/\.\w+$/, "") || "pagina", t = texto.value.trim();
      nombre.value = base + ".m4w"; texto.value = m4wEscribir({ titulo: base, fichas: [{ tipo: "TEXTO", campos: {}, texto: t || "Escribe aquí." }] }); apunta(); pone(); } }, "Convertir en página M4W"));
    bVer.hidden = !esM4w();
  };
  const revisa = () => { const r = m4wLeer(texto.value); return r.errores.length ? crea("ul.errores", {}, ...r.errores.slice(0, 20).map(e => crea("li", {}, "Línea " + e.linea + ": " + e.aviso))) : null; };
  const bVer = crea("button", { onclick: () => { vista.replaceChildren(revisa() || "", pintaPagina(m4wLeer(texto.value).pagina, abrirDireccion)); vista.scrollIntoView(); } }, "Ver cómo queda");
  const bGuardar = crea("button.si", { onclick: intenta(async () => {
    let n = nombre.value.trim().replace(/[\/\\:|\]\[]/g, " "); if (!n) { avisa("Ponle un nombre."); nombre.focus(); return; }
    if (!/\.\w{1,5}$/.test(n)) n += ".txt";
    if (a && n === a.nombre && texto.value === a.datos) { avisa("No hay nada nuevo que guardar."); return; }
    const r = await discoHacer(a ? "CAMBIAR" : "CREAR", a ? a.id : null, { nombre: n, clase: /\.m4w$/i.test(n) ? "m4w" : "texto", datos: texto.value });
    localStorage.removeItem(clave); avisa("Guardado como " + r.nombre + "."); if (v === vuelta) { history.replaceState(null, "", "#/ver/" + r.id); pantalla(); } }) }, "Guardar");
  nombre.addEventListener("input", () => { apunta(); pone(); }); texto.addEventListener("input", apunta);
  panel.append(crea("label", { for: "nombre" }, "Nombre"), nombre, herr, crea("label", { for: "texto" }, "Texto"), texto,
    crea("div.fila", {}, bGuardar, bVer, borrador ? botonSeguro("Tirar lo no guardado", "¿Seguro? No se recupera", async () => { localStorage.removeItem(clave); if (v === vuelta) pantalla(); }) : ""), vista);
  if (borrador) avisa("Sigue donde lo dejaste: esto no estaba guardado.");
  pone();
};
