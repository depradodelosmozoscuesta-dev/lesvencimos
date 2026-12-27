"use strict";
/* Las pantallas del escritorio. La direccion (#/archivos/...) dice que pantalla se ve, y por eso el boton Atras funciona. */
const VERSION_ESCRITORIO = "0.4.7";
const $ = id => document.getElementById(id);
const FALLOS = {
  SIN_RED: "No hay internet ahora mismo.", CERRADA: "Esa web no deja traer esto desde aquí.", LLENO: "El servidor está ocupado. Prueba dentro de un minuto.",
  NO_EXISTE: "Esa dirección no existe.", PESA_MUCHO: "Pesa demasiado para guardarlo aquí.", CORTADA: "La descarga se ha cortado. Vuelve a intentarlo.",
  ZIP_REPETIDO: "Ese ZIP trae dos archivos con el mismo nombre en carpetas distintas, y aquí todavía no se puede.",
  OTRO_TIPO: "Eso no es una página de texto.", PUERTA: "La puerta para leer webs normales no está abierta todavía.", DIRECCION_MALA: "La dirección no vale. Tiene que ser de una web con https.",
  NO_CONTESTA: "Esa web no contesta.", DA_VUELTAS: "Esa web manda de un sitio a otro y no acaba.", RSS_ROTO: "Ese periódico no se entiende.", FOTO: "Esa foto no se puede abrir.",
  NO_ESTA: "Ese archivo ya no está.", NO_SE_PUEDE: "Esa acción ya no se puede cambiar.",
  PAQUETE_ROTO: "Ese paquete está dañado o no es un M4X ni un M4Q.", PROGRAMA_ROTO: "Ese programa está dañado.", COPIA_VACIA: "Todavía no hay nada que copiar.", COPIA_ROTA: "Esa copia está dañada o no es del escritorio.", ZIP_ROTO: "Ese ZIP está dañado o tiene contraseña.",
  NO_CABE_PASAR: "Por el Buzón caben 10 MB ya comprimidos. Usa la copia en archivo.", CODIGO_NADA: "Con ese código no hay nada. Revísalo, o puede que ya se haya recogido.", NO_COPIA: "El aparato no ha dejado copiarlo. Prueba a sacarlo.", NO_SACA: "El aparato no ha dejado guardarlo.", NO_TEXTO: "Ese tipo de archivo todavía no se abre aquí." };
const falloEn = e => e && e.codigo ? e.message : e && e.name === "QuotaExceededError" ? "No queda sitio en el aparato para guardarlo." :
  FALLOS[e && (e.clave || e.message)] || (/^ESTADO_/.test(e && e.clave || "") ? "Esa web contesta con un error (" + e.clave.slice(7) + "). Puede que no deje leerla desde fuera." : "No ha salido bien. Vuelve a intentarlo.");
const pesoEn = n => n < 1000 ? n + " B" : n < 1e6 ? (n / 1e3).toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " kB" : (n / 1e6).toLocaleString("es-ES", { maximumFractionDigits: 2 }) + " MB";
const tiempoEn = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const horaEn = h => new Date(h).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/* crea("p.nota", {title:"x", onclick:f}, hijos...) : todo entra como texto, nunca como HTML */
function crea(que, cosas, ...hijos) {
  const [t, ...cl] = que.split("."), e = document.createElement(t);
  if (cl.length) e.className = cl.join(" ");
  if (t === "button") e.type = "button";
  for (const [k, v] of Object.entries(cosas || {})) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k in e && typeof v !== "string") e[k] = v; else e.setAttribute(k, v);
  e.append(...hijos.filter(h => h !== null && h !== undefined && h !== false));
  return e;
}
let relojAviso;
function avisa(t) { $("aviso").textContent = t; clearTimeout(relojAviso); relojAviso = setTimeout(() => { $("aviso").textContent = ""; }, 4500); }
/* Un plegado que no pinta lo de dentro hasta que se abre. dentro() devuelve la lista de lo que lleva. */
function desplegable(clase, titulo, dentro) {
  const d = crea("details" + clase, {}, crea("summary", {}, ...titulo));
  d.addEventListener("toggle", () => { if (d.open && d.childElementCount === 1) d.append(...dentro()); });
  return d;
}
const intenta = f => async ev => { const b = ev && ev.currentTarget; if (b && b.disabled) return; if (b) b.disabled = true; try { await f(ev); } catch (e) { if (e.name !== "AbortError") avisa(falloEn(e)); } finally { if (b) b.disabled = false; } };
const ve = (...p) => { location.hash = "#/" + p.map(encodeURIComponent).join("/"); };

/* Un boton que pide un segundo toque antes de algo que no tiene vuelta. */
function botonSeguro(texto, seguro, f) {
  let t; const b = crea("button.no", { onclick: intenta(async () => {
    if (b.dataset.seguro) { delete b.dataset.seguro; b.textContent = texto; await f(); return; }
    b.dataset.seguro = "1"; b.textContent = seguro; clearTimeout(t); t = setTimeout(() => { delete b.dataset.seguro; b.textContent = texto; }, 5000);
  }) }, texto);
  return b;
}

/* ---- Fotos y videos dentro de una ficha: primero el hueco con su peso, luego lo que se pida ---- */
const abiertas = new Set();
function urlDe(blob) { const u = URL.createObjectURL(blob); abiertas.add(u); return u; }
const nombreDe = (f, blob) => {
  const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "video/webm": ".webm", "video/mp4": ".mp4", "video/ogg": ".ogv" }[blob.type] || (f.tipo === "VIDEO" ? ".webm" : ".jpg");
  let base = f.campos.TITULO || f.texto || ""; if (!base) { try { base = decodeURIComponent(new URL(f.campos.DIRECCION).pathname.split("/").pop()).replace(/\.\w+$/, ""); } catch {} }
  return (nombreLimpio(base) || "archivo") + ext;
};
function huecoMedio(f) {
  const video = f.tipo === "VIDEO", c = f.campos, local = m4wDireccion(c.DIRECCION || "") === "local";
  const sitio = crea("div"), peso = crea("span"), barra = crea("progress", { max: 1, value: 0, hidden: true }), caja = crea("div.hueco");
  const dicePeso = () => { peso.textContent = [video ? "Vídeo" : "Imagen", c.DURACION && tiempoEn(+c.DURACION), c.ANCHO && c.ALTO && c.ANCHO + "×" + c.ALTO, local ? "guardada en el escritorio" : c.PESO ? (f.aprox ? "unos " : "") + pesoEn(+c.PESO) : "Peso desconocido"].filter(Boolean).join(" · "); };
  dicePeso();
  let corta = null;
  const pinta = u => { const m = video ? crea("video", { controls: true, src: u, preload: "metadata" }) : crea("img", { src: u, alt: f.texto || c.TITULO || "", referrerpolicy: "no-referrer" });
    if (!video) m.onerror = () => { sitio.replaceChildren(); avisa("Esa imagen no se deja ver desde aquí."); }; sitio.replaceChildren(m); };
  const baja = async () => {
    corta = new AbortController(); barra.hidden = false; bCortar.hidden = false;
    try { return (await redBajar(c.DIRECCION, { tope: video ? MAX_VIDEO : MAX_FOTO, senal: corta.signal, tipo: video ? /^video\/|octet-stream/ : /^image\//,
      alAvanzar: (n, t) => { const de = t || +c.PESO || 0; if (de) barra.value = Math.min(1, n / de); else barra.removeAttribute("value"); peso.textContent = pesoEn(n) + (de ? " de " + (t ? "" : "unos ") + pesoEn(de) : ""); } })).blob; }
    finally { barra.hidden = bCortar.hidden = true; corta = null; dicePeso(); }
  };
  const bCortar = crea("button", { hidden: true, onclick: () => corta && corta.abort() }, "Parar");
  const bVer = crea("button", { onclick: intenta(async () => {
    if (local) { const a = await discoPorNombre(c.DIRECCION); if (!a) throw new Error("NO_ESTA"); pinta(urlDe(a.datos)); }
    else if (video) pinta(c.DIRECCION); else pinta(c.DIRECCION);
    bVer.hidden = true; }) }, video ? "Ver sin guardar" : "Ver");
  const bGuardar = local ? null : crea("button", { onclick: intenta(async () => {
    const b = await baja(), r = await discoHacer("DESCARGAR", null, { nombre: nombreDe(f, b), clase: video ? "video" : "imagen", datos: b });
    pinta(urlDe(b)); bVer.hidden = true; bGuardar.hidden = true; avisa("Guardado: " + r.nombre + " (" + pesoEn(b.size) + ")"); }) }, video ? "Descargar" : "Guardar");
  if (!local && !c.PESO && /(^|\.)wikimedia\.org$/.test(new URL(c.DIRECCION).hostname)) redPeso(c.DIRECCION).then(n => { if (n) { c.PESO = String(n); if (!corta) dicePeso(); } });
  caja.append(sitio, f.texto || c.TITULO ? crea("p", {}, c.TITULO && f.texto && c.TITULO !== f.texto ? c.TITULO + ". " + f.texto : c.TITULO || f.texto) : "", crea("p.nota", {}, peso),
    c.AUTOR || c.LICENCIA ? crea("p.nota", {}, [c.AUTOR && "Autor: " + c.AUTOR, c.LICENCIA && "Licencia: " + c.LICENCIA].filter(Boolean).join(" · ")) : "", barra, crea("div.fila", {}, bVer, bGuardar, bCortar));
  return caja;
}

/* ---- Una pagina M4W en pantalla ---- */
function pintaPagina(p, abrir) {
  const caja = crea("article.pagina", { lang: p.idioma || "es" }, crea("h2", {}, p.titulo || "Sin título"), p.resumen ? crea("p.nota", {}, p.resumen) : "", p.fecha ? crea("p.nota", {}, p.fecha) : "");
  for (const f of p.fichas) {
    if (f.tipo === "ENLACE") { if (f.campos.DIRECCION) caja.append(crea("button.enlace", { onclick: () => abrir(f.campos.DIRECCION) }, crea("b", {}, f.campos.TITULO || f.campos.DIRECCION), f.texto ? crea("span", {}, f.texto) : "")); continue; }
    if (f.tipo === "IMAGEN" || f.tipo === "VIDEO") { if (f.campos.DIRECCION) caja.append(huecoMedio(f)); continue; }
    if (f.tipo === "PUBLICIDAD") {
      const a = crea("aside.anuncio", { "aria-label": "Publicidad" }, crea("small", {}, "Publicidad"), crea("b", {}, f.campos.TITULO || ""), crea("p", {}, f.texto));
      if (f.campos.DIRECCION) { a.tabIndex = 0; a.setAttribute("role", "link"); a.style.cursor = "pointer"; a.addEventListener("click", () => abrir(f.campos.DIRECCION, true)); }
      caja.append(a); continue;
    }
    const s = crea("section.ficha", {}, f.campos.TITULO ? crea(["h3", "h3", "h4", "h5"][+f.campos.NIVEL || 1], {}, f.campos.TITULO) : "");
    let lista = null;
    for (const parrafo of f.texto.split(/\n{2,}/)) { let suelto = []; lista = null;
      const echa = () => { if (suelto.length) { s.append(crea("p", {}, suelto.join("\n"))); suelto = []; } };
      for (const l of parrafo.split("\n")) if (l.startsWith("- ")) { echa(); if (!lista) s.append(lista = crea("ul")); lista.append(crea("li", {}, l.slice(2))); } else { lista = null; suelto.push(l); }
      echa(); }
    caja.append(s);
  }
  return caja;
}
