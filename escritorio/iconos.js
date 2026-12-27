"use strict";
/* Los iconos de los programas: el que trae el programa, uno que le va por el nombre o el que elijas. Se guardan en este aparato. */
const DIBUJOS = {
  espada: ["Espada", "M39 9L20 28M39 9l-9 1-15 15 8 8 15-15zM12 26l10 10M16 32l-7 7", /arcan|espada|guerr|batall|caball|rpg|h[eé]roe/],
  forja: ["Yunque", "M8 16h32c0 6-6 9-12 9v6l5 6H15l5-6v-6C12 25 8 21 8 16zM30 10l6-3", /forja|herr|taller|metal|hierro/],
  montana: ["Montaña", "M5 37l13-22 8 13 5-7 12 16zM33 12a3 3 0 1 0 .1 0", /rivend|bree|monta|viaje|aventur|anillo|camino/],
  chispa: ["Chispa", "M24 6c2 11 7 16 18 18-11 2-16 7-18 18-2-11-7-16-18-18 11-2 16-7 18-18z", /sentid|vac[ií]o|magi|ia\b|idea|luz/],
  dado: ["Dado", "M10 10h28v28H10zM17 17h.1M31 17h.1M24 24h.1M17 31h.1M31 31h.1", /dado|parch|azar|oca|tablero/],
  mando: ["Mando", "M15 15h18c7 0 9 7 9 14 0 6-6 7-9 2l-2-3H17l-2 3c-3 5-9 4-9-2 0-7 2-14 9-14zM16 19v6M13 22h6M31 20h.1M34 24h.1", /juego|jugar|game|arcade/],
  cerebro: ["Mente", "M22 9c-5-3-10 1-9 6-5 1-6 8-2 11-2 6 3 10 7 9 1 4 6 4 6 0V12c0-1-1-3-2-3zM26 9c5-3 10 1 9 6 5 1 6 8 2 11 2 6-3 10-7 9-1 4-6 4-6 0", /mente|concien|cerebr|peter|pensa|memoria/],
  libro: ["Libro", "M24 13c-4-4-11-4-17-3v26c6-1 13-1 17 3 4-4 11-4 17-3V10c-6-1-13-1-17 3zM24 13v26", /libro|cuento|histori|leer|lect|dicc|novela/],
  calculo: ["Cálculo", "M12 6h24v36H12zM17 12h14v6H17zM18 25h.1M24 25h.1M30 25h.1M18 31h.1M24 31h.1M30 31h.1M18 37h.1M24 37h.1M30 37h.1", /calcul|cuenta|n[uú]mero|mate|gasto|dinero/],
  reloj: ["Reloj", "M24 7a17 17 0 1 0 .1 0M24 14v10l7 5", /reloj|tiempo|hora|alarma|crono|calendar|agenda/],
  musica: ["Música", "M18 35V11l20-4v24M18 35a5 4 0 1 1-10 0 5 4 0 0 1 10 0zM38 31a5 4 0 1 1-10 0 5 4 0 0 1 10 0z", /m[uú]sic|sonid|audio|cancion|piano|radio/],
  camara: ["Cámara", "M6 15h9l3-5h12l3 5h9v24H6zM24 19a7 7 0 1 0 .1 0", /foto|c[aá]mara|imagen|v[ií]deo/],
  mapa: ["Mapa", "M6 12l12-4 12 4 12-4v28l-12 4-12-4-12 4zM18 8v28M30 12v28", /mapa|gu[ií]a|ciudad|carretera|ruta/],
  casa: ["Casa", "M6 24L24 8l18 16M11 20v20h26V20M20 40V28h8v12", /casa|hogar|familia/],
  planta: ["Planta", "M24 42V22M24 26C10 26 8 16 8 10c12 0 16 6 16 16zM24 22c0-9 5-13 16-13 0 9-5 13-16 13z", /planta|jard|huerto|campo|natur/],
  cohete: ["Cohete", "M24 5c8 6 10 15 8 26H16C14 20 16 11 24 5zM24 16a3 3 0 1 0 .1 0M16 24l-7 8 7 1M32 24l7 8-7 1M20 36v5M28 36v5", /cohete|espaci|estrell|planeta|nave/],
  corazon: ["Corazón", "M24 40C8 29 5 21 8 14c4-7 13-6 16 1 3-7 12-8 16-1 3 7 0 15-16 26z", /salud|amor|vida|coraz/],
  codigo: ["Código", "M16 14L6 24l10 10M32 14l10 10-10 10M28 9l-8 30", /c[oó]digo|program|m4|compil/] };
const COLORES = ["#8C3B2E", "#A8641F", "#7A7024", "#3F7048", "#22706F", "#2F5F8F", "#574A93", "#85406F"];
const GUARDA_ICONOS = "m4-iconos", ICONOS_SUYOS = "m4-iconos-suyos";
const iconosLee = k => { try { const r = JSON.parse(localStorage.getItem(k)); return r && typeof r === "object" && !Array.isArray(r) ? r : {}; } catch { return {}; } };
const iconosPon = (k, id, que) => { const r = iconosLee(k); if (que) r[id] = que; else delete r[id]; try { localStorage.setItem(k, JSON.stringify(r)); return true; } catch { return false; } };

/* El que le toca por el nombre: siempre el mismo, aunque se cambie de aparato. */
function iconoAuto(nombre) {
  const n = nombre.toLowerCase(); let h = 7; for (const c of n) h = (h * 31 + c.codePointAt(0)) >>> 0;
  const claves = Object.keys(DIBUJOS); return { d: claves.find(k => DIBUJOS[k][2].test(n)) || ["chispa", "mando", "cohete", "codigo"][h % 4], c: h % COLORES.length };
}
const iconoValido = e => e && Object.hasOwn(DIBUJOS, e.d) && COLORES[e.c] ? e : null;
function trazo(d) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  s.setAttribute("viewBox", "0 0 48 48"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s;
}
const ficha = (e, dentro) => { const f = crea("i.dibujo", { "aria-hidden": "true" }, dentro || trazo(DIBUJOS[e.d][1])); if (!dentro) f.style.setProperty("--color", COLORES[e.c]); return f; };
const fichaFoto = url => ficha(null, crea("img", { src: urlDe(new Blob([deB64(url.slice(url.indexOf(",") + 1))], { type: "image/png" })), alt: "" }));
/* La ficha de un programa. Si todavia no se ha mirado si trae icono, se mira despues y se cambia. */
function iconoPrograma(x) {
  const mio = iconoValido(iconosLee(GUARDA_ICONOS)[x.id]); if (mio) return ficha(mio);
  const s = iconosLee(ICONOS_SUYOS)[x.id]; if (s && s.v === x.version && s.img) return fichaFoto(s.img);
  const f = ficha(iconoAuto(x.nombre)); if (!s || s.v !== x.version) f.dataset.mira = x.id; return f;
}
/* El icono que trae el programa en su <link rel="icon">, recortado a un cuadro de 96 puntos. "" si no trae. */
async function iconoQueTrae(a) {
  const p = paqueteDe(a), l = [...new DOMParser().parseFromString(p.archivos[p.entrada] || "", "text/html").querySelectorAll("link[rel~=icon],link[rel=apple-touch-icon]")].at(-1); if (!l) return "";
  let d = l.getAttribute("href") || ""; if (!d.startsWith("data:")) { const n = nombreArchivo(d.split(/[?#]/)[0]); d = Object.hasOwn(p.archivos, n) ? p.archivos[n] : ""; if (/^\s*<(\?xml|svg)/.test(d)) d = "data:image/svg+xml," + encodeURIComponent(d); }
  const m = /^data:(image\/[\w.+-]+)[^,]*?(;base64)?,([\s\S]*)$/.exec(d); if (!m || m[3].length > 3000000) return "";
  const u = URL.createObjectURL(new Blob([m[2] ? deB64(decodeURIComponent(m[3])) : decodeURIComponent(m[3])], { type: m[1] })), i = new Image();
  try { i.src = u; await i.decode(); const c = crea("canvas", { width: 96, height: 96 }), w = i.naturalWidth || 96, h = i.naturalHeight || 96, k = 96 / Math.min(w, h); c.getContext("2d").drawImage(i, (96 - w * k) / 2, (96 - h * k) / 2, w * k, h * k); return c.toDataURL("image/png"); }
  finally { URL.revokeObjectURL(u); }
}
async function iconosMira(v) {
  for (const f of document.querySelectorAll(".dibujo[data-mira]")) {
    const a = await discoLeer(+f.dataset.mira); if (v !== vuelta) return; if (!a) continue;
    let img = ""; try { img = await iconoQueTrae(a); } catch {}
    iconosPon(ICONOS_SUYOS, a.id, { v: a.version, img }); if (v !== vuelta) return;
    delete f.dataset.mira; if (img) f.replaceWith(fichaFoto(img));
  }
}

/* Al vaciar la cola lo borrado ya no vuelve: sus iconos tampoco hacen falta. */
async function iconosLimpia() {
  const hay = new Set((await discoLista()).map(x => String(x.id)));
  for (const k of [GUARDA_ICONOS, ICONOS_SUYOS]) for (const id of Object.keys(iconosLee(k))) if (!hay.has(id)) iconosPon(k, id, null);
}

/* Elegir dibujo y color. */
PANTALLAS.icono = async (panel, id) => {
  const v = vuelta, x = (await discoLista()).find(a => a.id === +id); if (v !== vuelta) return; if (!x || !seAbre(x)) throw new Error("NO_ESTA");
  $("titulo").textContent = "Icono"; const e = { ...(iconoValido(iconosLee(GUARDA_ICONOS)[x.id]) || iconoAuto(x.nombre)) }, muestra = crea("div.muestra"), dibujos = crea("div.eleccion", { role: "group", "aria-label": "Dibujo" }), colores = crea("div.eleccion", { role: "group", "aria-label": "Color" });
  const pon = () => { if (!iconosPon(GUARDA_ICONOS, x.id, e)) avisa("No queda sitio para guardarlo."); pinta(); };
  const pinta = () => { muestra.replaceChildren(ficha(e), crea("b", {}, x.nombre.replace(/\.html?$/i, "")));
    for (const b of dibujos.children) { b.setAttribute("aria-pressed", String(b.dataset.d === e.d)); b.firstChild.style.setProperty("--color", COLORES[e.c]); } for (const b of colores.children) b.setAttribute("aria-pressed", String(+b.dataset.c === e.c)); };
  for (const [k, [nombre]] of Object.entries(DIBUJOS)) dibujos.append(crea("button", { "data-d": k, "aria-label": nombre, onclick: () => { e.d = k; pon(); } }, ficha({ d: k, c: e.c })));
  COLORES.forEach((c, i) => { const m = crea("i.color"); m.style.background = c; colores.append(crea("button", { "data-c": String(i), "aria-label": "Color " + (i + 1), onclick: () => { e.c = i; pon(); } }, m)); });
  panel.append(muestra, crea("h2.aparte", {}, "Color"), colores, crea("h2.aparte", {}, "Dibujo"), dibujos, crea("div.fila", {}, crea("button.si", { onclick: () => ve() }, "Ir al inicio"), crea("button", { onclick: () => { iconosPon(GUARDA_ICONOS, x.id, null); avisa("Vuelve a tener el suyo."); ve(); } }, "Volver al suyo")));
  pinta();
};
