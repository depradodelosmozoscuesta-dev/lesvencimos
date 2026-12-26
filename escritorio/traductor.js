"use strict";
/* De HTML a pagina M4W, dentro del aparato. Readability (Mozilla, Apache-2.0) separa el articulo de lo demas. */
const TRAD_BLOQUES = /^(P|DIV|SECTION|ARTICLE|MAIN|FIGURE|FIGCAPTION|UL|OL|LI|BLOCKQUOTE|PRE|H[1-6]|TABLE|TBODY|THEAD|TR|HR|DL|DT|DD|HEADER|FOOTER|ASIDE|NAV|DETAILS|SUMMARY)$/;
const limpio = s => String(s || "").replace(/[\s\u00A0]+/g, " ").trim();

/* Los bytes pueden venir en otro alfabeto: se mira la cabecera y, si no lo dice, la propia pagina. */
function textoDeBytes(bytes, tipo) {
  const cab = /charset=["']?([\w-]+)/i.exec(tipo || "");
  const meta = /<meta[^>]+charset=["']?\s*([\w-]+)/i.exec(new TextDecoder("latin1").decode(bytes.subarray(0, 4096)));
  const xml = /^\s*<\?xml[^>]+encoding=["']([\w-]+)/i.exec(new TextDecoder("latin1").decode(bytes.subarray(0, 200)));
  try { return new TextDecoder((cab || xml || meta || [, "utf-8"])[1]).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

function tradDireccion(d, base) {
  try { const u = new URL(d, base); if (u.protocol === "http:") u.protocol = "https:"; return u.protocol === "https:" ? u.href : ""; } catch { return ""; }
}

/* La foto de verdad: muchas webs ponen una de relleno y la buena en data-src o srcset. */
function tradFoto(img, base) {
  let d = img.getAttribute("data-src") || img.getAttribute("data-original") || "";
  if (!d) {
    const set = img.getAttribute("srcset") || img.getAttribute("data-srcset") || "";
    const op = set.split(/,\s+/).map(s => /^(\S+)\s+(\d+)w$/.exec(s.trim())).filter(Boolean).map(m => [m[1], +m[2]]).sort((a, b) => a[1] - b[1]);
    const buena = op.find(o => o[1] >= 600) || op[op.length - 1];
    d = buena ? buena[0] : img.getAttribute("src") || "";
  }
  if (!d || /^data:/i.test(d)) return "";
  const w = +img.getAttribute("width"), h = +img.getAttribute("height");
  return (w && w < 60) || (h && h < 60) ? "" : tradDireccion(d, base);
}

function tradFichas(raiz, base) {
  const fichas = [], enlaces = new Map(), fotos = new Set();
  let actual = null, linea = "";
  const texto = t => { if (!t) return; if (!actual) { actual = { tipo: "TEXTO", campos: {}, texto: "" }; fichas.push(actual); }
    const lista = t.startsWith("- "), venia = actual.texto.split("\n").pop().startsWith("- ");
    actual.texto += (actual.texto ? (lista && venia ? "\n" : "\n\n") : "") + t; };
  const soltar = marca => { const t = limpio(linea); linea = ""; if (t) texto((marca || "") + t); };
  const anda = (n, marca) => {
    for (const h of n.childNodes) {
      if (h.nodeType === 3) { linea += h.data; continue; }
      if (h.nodeType !== 1) continue;
      const e = h.tagName.toUpperCase();
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|BUTTON|FORM|INPUT|SELECT|TEXTAREA)$/.test(e)) continue;
      if (e === "BR") { linea += " "; continue; }
      if (e === "IMG") {
        const d = tradFoto(h, base);
        if (d && !fotos.has(d)) { fotos.add(d); soltar(marca);
          const c = { DIRECCION: d }, w = parseInt(h.getAttribute("width"), 10), al = parseInt(h.getAttribute("height"), 10);
          if (w > 0 && al > 0) { c.ANCHO = String(w); c.ALTO = String(al); }
          fichas.push({ tipo: "IMAGEN", campos: c, texto: limpio(h.getAttribute("alt")).slice(0, 400) }); actual = null; }
        continue;
      }
      if (e === "VIDEO") { const s = h.getAttribute("src") || (h.querySelector("source") || h).getAttribute("src"), d = s && tradDireccion(s, base);
        if (d && !/\.m3u8/i.test(d)) { soltar(marca); fichas.push({ tipo: "VIDEO", campos: { DIRECCION: d }, texto: "" }); actual = null; } continue; }
      if (/^H[1-6]$/.test(e)) { soltar(marca); const t = limpio(h.textContent); if (t) { actual = { tipo: "TEXTO", campos: { TITULO: t.slice(0, 200), NIVEL: String(Math.min(3, Math.max(1, +e[1] - 1))) }, texto: "" }; fichas.push(actual); } continue; }
      if (e === "PRE") { soltar(marca); texto(h.textContent.replace(/\s+$/, "")); continue; }
      if (e === "TR") { soltar(marca); texto([...h.children].map(c => limpio(c.textContent)).filter(Boolean).join(" · ")); continue; }
      if (e === "A") { const d = tradDireccion(h.getAttribute("href") || "#", base), t = limpio(h.textContent);
        if (d && t.length > 3 && d.split("#")[0] !== base.split("#")[0] && !enlaces.has(d)) enlaces.set(d, t.slice(0, 160)); }
      if (TRAD_BLOQUES.test(e)) { soltar(marca); const m = e === "LI" ? "- " : marca; anda(h, m); soltar(m); } else anda(h, marca);
    }
  };
  anda(raiz, ""); soltar("");
  return { fichas: fichas.filter(f => f.tipo !== "TEXTO" || f.texto || f.campos.TITULO), enlaces };
}

/* Una portada no es un articulo: se queda con los titulares y a donde llevan. */
function tradPortada(doc, base) {
  const vistos = new Set(), fichas = [];
  const pon = (a, t) => { const d = tradDireccion(a.getAttribute("href"), base); if (!d || vistos.has(d) || d.split("#")[0] === base.split("#")[0]) return; vistos.add(d);
    const caja = a.closest("article,li,section>div"), p = caja && [...caja.querySelectorAll("p")].map(x => limpio(x.textContent)).find(x => x.length > 40 && x !== t);
    fichas.push({ tipo: "ENLACE", campos: { TITULO: t.slice(0, 200), DIRECCION: d }, texto: p ? p.slice(0, 300) : "" }); };
  for (const h of doc.querySelectorAll("h1,h2,h3,h4")) { const a = h.querySelector("a[href]") || h.closest("a[href]"), t = limpio(h.textContent); if (a && t.length > 12) pon(a, t); }
  for (const a of doc.querySelectorAll("a[href]")) { const t = limpio(a.textContent); if (t.length >= (fichas.length > 8 ? 30 : 4) && !(fichas.length > 8 && a.closest("nav,footer,header"))) pon(a, t); if (fichas.length >= 60) break; }
  return fichas;
}

/* modo: "auto", "articulo" o "portada". Devuelve una pagina M4W y dice como la ha leido. */
function htmlAM4w(html, direccion, modo) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const base = tradDireccion((doc.querySelector("base[href]") || { getAttribute: () => "" }).getAttribute("href") || direccion, direccion) || direccion;
  const meta = (...n) => { for (const x of n) { const e = doc.querySelector('meta[property="' + x + '"],meta[name="' + x + '"]'); if (e && limpio(e.content)) return limpio(e.content); } return ""; };
  const pagina = { titulo: limpio(meta("og:title") || doc.title) || new URL(direccion).hostname, resumen: meta("og:description", "description").slice(0, 500), fecha: (/^\d{4}-\d\d-\d\d/.exec(meta("article:published_time", "date")) || [""])[0], origen: direccion, idioma: (/^[a-z]{2,3}/i.exec(doc.documentElement.lang || "") || ["es"])[0].toLowerCase(), fichas: [] };
  let articulo = null;
  if (modo !== "portada") {
    const copia = doc.cloneNode(true);                       // Readability cambia el documento: trabaja con una copia
    for (const b of copia.querySelectorAll("base,table.infobox,table.navbox,.mw-editsection")) b.remove();   // y las tablas de adorno de Wikipedia
    for (const e of copia.querySelectorAll("[href],[src],[data-src],[data-original]")) for (const k of ["href", "src", "data-src", "data-original"]) {
      const v = e.getAttribute(k); if (v && !/^(#|data:)/i.test(v)) { const d = tradDireccion(v, base); if (d) e.setAttribute(k, d); else e.removeAttribute(k); }
    }
    for (const e of copia.querySelectorAll("[srcset],[data-srcset]")) for (const k of ["srcset", "data-srcset"]) if (e.hasAttribute(k))
      e.setAttribute(k, e.getAttribute(k).split(/,\s+/).map(x => { const [d, ...r] = x.trim().split(/\s+/); return [tradDireccion(d, base), ...r].join(" "); }).join(", "));
    try { articulo = new Readability(copia).parse(); } catch { articulo = null; }
  }
  const portada = tradPortada(doc, base), largo = articulo ? limpio(articulo.textContent).length : 0;
  // Una portada se nota en que casi todo son titulares con enlace, o en que es la direccion principal de la web.
  const titulares = doc.querySelectorAll("h2 a[href],h3 a[href],h4 a[href],a[href] h2,a[href] h3,a[href] h4").length;
  const esNoticia = /article/i.test(meta("og:type")) || !!meta("article:published_time") || !!doc.querySelector("article h1");
  const esPortada = !esNoticia && portada.length >= 12 && (titulares >= 12 || new URL(direccion).pathname === "/");
  const vale = modo === "articulo" ? largo > 0 : modo === "auto" && !esPortada && (largo > 1200 || (largo > 150 && esNoticia) || (largo > 250 && portada.length < 12));
  if (vale) {
    const caja = new DOMParser().parseFromString(articulo.content, "text/html").body, r = tradFichas(caja, base);
    pagina.titulo = limpio(articulo.title) || pagina.titulo;
    pagina.fichas = r.fichas;
    const p = pagina.fichas[0]; if (p && p.tipo === "TEXTO" && p.campos.TITULO === pagina.titulo) { delete p.campos.TITULO; if (!p.texto) pagina.fichas.shift(); }
    if (r.enlaces.size) pagina.fichas.push({ tipo: "TEXTO", campos: { TITULO: "Enlaces de esta página", NIVEL: "2" }, texto: "" });
    for (const [d, t] of [...r.enlaces].slice(0, 25)) pagina.fichas.push({ tipo: "ENLACE", campos: { TITULO: t, DIRECCION: d }, texto: "" });
  } else pagina.fichas = portada;
  pagina.fichas = pagina.fichas.slice(0, M4W_MAX_FICHAS);
  return { pagina, leida: vale ? "articulo" : "portada", vacia: !pagina.fichas.length };
}

/* Periodico: de RSS a M4W. Es la version sencilla de Claude mientras llega la de Gemini (G2). */
function rssAM4w(xml, maximo, origen) {
  const d = new DOMParser().parseFromString(xml, "text/xml");
  if (d.querySelector("parsererror") || !d.querySelector("rss,feed,channel")) throw new Error("RSS_ROTO");
  const hijo = (e, ...n) => { for (const x of n) for (const h of e.children) if (h.nodeName === x) return h; return null; };
  const plano = s => { const b = new DOMParser().parseFromString(s || "", "text/html").body; for (const e of b.querySelectorAll("script,style")) e.remove(); return limpio(b.textContent); };
  const tx = (e, ...n) => { const h = hijo(e, ...n); return h ? plano(h.textContent) : ""; };
  const canal = d.querySelector("channel") || d.documentElement, fichas = [];
  for (const it of [...d.querySelectorAll("item,entry")].slice(0, maximo || 30)) {
    const ls = [...it.children].filter(h => h.nodeName === "link"), l = ls.find(h => !h.getAttribute("rel") || h.getAttribute("rel") === "alternate") || ls[0], dir = tradDireccion(l ? l.getAttribute("href") || l.textContent.trim() : "", "https://x.invalid/"), t = tx(it, "title");
    if (!t || !dir || dir.startsWith("https://x.invalid")) continue;
    fichas.push({ tipo: "ENLACE", campos: { TITULO: t.slice(0, 200), DIRECCION: dir }, texto: tx(it, "description", "summary").slice(0, 400) });
    const m = [...it.children].find(h => h.nodeName === "media:content" && (/^image/.test(h.getAttribute("type") || "") || h.getAttribute("medium") === "image")) || [...it.children].find(h => h.nodeName === "enclosure" && /^image/.test(h.getAttribute("type") || ""));
    const u = m && tradDireccion(m.getAttribute("url") || "", "https://x.invalid/");
    if (u && !u.startsWith("https://x.invalid")) {
      const c = { DIRECCION: u }, n = (k, ...a) => { for (const x of a) { const v = m.getAttribute(x); if (/^[1-9]\d*$/.test(v || "")) { c[k] = v; return; } } };
      n("PESO", "fileSize", "length"); n("ANCHO", "width"); n("ALTO", "height");
      const cr = [...m.children].find(h => h.nodeName === "media:credit"); if (cr) c.AUTOR = limpio(cr.textContent);
      const pie = [...m.children].find(h => h.nodeName === "media:text" || h.nodeName === "media:description");
      fichas.push({ tipo: "IMAGEN", campos: c, texto: pie ? plano(pie.textContent).slice(0, 300) : "" });
    }
  }
  if (!fichas.length) throw new Error("RSS_ROTO");
  const f = new Date(tx(canal, "lastBuildDate", "pubDate", "updated"));
  return { titulo: tx(canal, "title") || "Periódico", resumen: "", fecha: isNaN(f) ? "" : f.toISOString().slice(0, 10), origen: origen || "", fichas };
}
