"use strict";
/* Periodico RSS 2.0 / Atom / RDF a pagina M4W 0.1. Sin pantalla y sin red. Contrato: PLAN_ENTORNO_M4.txt (G2). */
function rssAM4w(xml, maximo, origen) {
  const MAX_F = typeof M4W_MAX_FICHAS === "number" ? M4W_MAX_FICHAS : 500;
  const MAX_TIT = 200, MAX_RES = 500, MAX_ENT = 400, MAX_PIE = 300, MAX_AUT = 120;
  if (typeof xml !== "string" || !xml.trim()) throw new Error("RSS_ROTO");
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF/, "").trimStart(), "text/xml");
  if (!doc || !doc.documentElement || doc.getElementsByTagName("parsererror").length) throw new Error("RSS_ROTO");

  const nom = e => (e && e.nodeName ? e.nodeName.toLowerCase() : "");
  const loc = e => (e && (e.localName || e.nodeName) ? (e.localName || e.nodeName).toLowerCase() : "");
  const raiz = doc.documentElement, raizNom = loc(raiz);
  if (raizNom !== "rss" && raizNom !== "feed" && raizNom !== "rdf" && !doc.getElementsByTagName("channel").length) throw new Error("RSS_ROTO");

  const esp = s => String(s || "").replace(/[\s\u00A0\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
  const corta = (s, n) => {
    if (s.length <= n) return s;
    const c = s.slice(0, n - 1), k = c.lastIndexOf(" ");
    return (k > n * 0.6 ? c.slice(0, k) : c).trimEnd() + "\u2026";
  };
  const plano = s => {
    if (!s) return "";
    const b = new DOMParser().parseFromString(String(s), "text/html").body;
    if (!b) return esp(s);
    for (const e of b.querySelectorAll("script,style,noscript,iframe,svg,template")) e.remove();
    for (const e of b.querySelectorAll("br,p,div,li")) e.after(" ");
    return esp(b.textContent);
  };
  const urlSegura = (raw, base) => {
    let t = String(raw || "").trim();
    if (!t || /^(javascript|data|vbscript|file|blob|mailto):/i.test(t)) return "";
    if (t.startsWith("//") && !base) t = "https:" + t;
    try {
      const u = base ? new URL(t, base) : new URL(t);
      if (u.protocol === "http:") u.protocol = "https:";
      if (u.protocol !== "https:" || u.username || u.password || !u.hostname || u.hostname === "x.invalid") return "";
      return u.href.replace(/\|/g, "%7C").replace(/\]/g, "%5D");
    } catch { return ""; }
  };
  const entPos = (v, maxD) => { const t = String(v || "").trim(); return /^[1-9]\d*$/.test(t) && t.length <= (maxD || 12) ? t : ""; };
  const fechaISO = raw => { const d = new Date(esp(raw)); const y = d.getUTCFullYear(); return !isNaN(d.getTime()) && y >= 1990 && y <= 2100 ? d.toISOString().slice(0, 10) : ""; };
  const hijos = (el, l) => [...el.children].filter(h => l.includes(nom(h)) || l.includes(loc(h)));
  const hijo = (el, l) => { for (const b of l) for (const h of el.children) if (nom(h) === b || loc(h) === b) return h; return null; };
  const tx = (el, l) => { const h = hijo(el, l); return h ? plano(h.textContent) : ""; };
  const enlaceDe = (el, base) => {
    const ls = hijos(el, ["link"]);
    const elg = ls.find(h => { const r = (h.getAttribute("rel") || "").trim().toLowerCase(); return !r || r === "alternate"; })
      || ls.find(h => (h.getAttribute("rel") || "").trim().toLowerCase() !== "enclosure");
    if (elg) { const d = urlSegura(elg.getAttribute("href") || elg.textContent, base); if (d) return d; }
    const g = hijo(el, ["guid"]);
    return g && (g.getAttribute("isPermaLink") || "").toLowerCase() !== "false" && /^https?:\/\//i.test(g.textContent.trim()) ? urlSegura(g.textContent, base) : "";
  };
  const esImgUrl = u => /\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(u);
  const extraeImg = (it, htmlBruto, base) => {
    const cands = [];
    const busca = padre => {
      for (const h of padre.children) {
        const n = nom(h), tipo = (h.getAttribute("type") || "").toLowerCase();
        if (n === "media:group") { busca(h); continue; }
        if (n === "media:content") {
          const med = (h.getAttribute("medium") || "").toLowerCase(), u = urlSegura(h.getAttribute("url"), base);
          if (u && (med === "image" || /^image\//.test(tipo) || (!med && !tipo && esImgUrl(u)))) cands.push({ p: 1, el: h, padre, u });
        } else if (n === "enclosure") {
          const u = urlSegura(h.getAttribute("url"), base);
          if (u && (/^image\//.test(tipo) || (!tipo && esImgUrl(u)))) cands.push({ p: 2, el: h, padre, u });
        } else if (n === "media:thumbnail") {
          const u = urlSegura(h.getAttribute("url"), base);
          if (u) cands.push({ p: 3, el: h, padre, u });
        } else if (n === "link" && (h.getAttribute("rel") || "").toLowerCase() === "enclosure") {
          const u = urlSegura(h.getAttribute("href"), base);
          if (u && (/^image\//.test(tipo) || (!tipo && esImgUrl(u)))) cands.push({ p: 4, el: h, padre, u });
        }
      }
    };
    busca(it);
    const ok = cands.filter(c => {
      const w = parseInt(c.el.getAttribute("width") || "", 10), al = parseInt(c.el.getAttribute("height") || "", 10);
      return !(w > 0 && w < 60) && !(al > 0 && al < 60);
    }).sort((a, b) => a.p - b.p || parseInt(b.el.getAttribute("width") || "0", 10) - parseInt(a.el.getAttribute("width") || "0", 10));

    if (ok.length) {
      const x = ok[0], el = x.el, c = { DIRECCION: x.u };
      const peso = entPos(el.getAttribute("fileSize") || el.getAttribute("length"), 12);
      const ancho = entPos(el.getAttribute("width"), 6), alto = entPos(el.getAttribute("height"), 6);
      if (peso) c.PESO = peso;
      if (ancho) c.ANCHO = ancho;
      if (alto) c.ALTO = alto;
      const cr = hijo(el, ["media:credit"]) || hijo(x.padre, ["media:credit"]) || hijo(it, ["media:credit"]);
      if (cr) { const au = plano(cr.textContent).slice(0, MAX_AUT); if (au) c.AUTOR = au; }
      const pieEl = hijo(el, ["media:description", "media:text"]) || hijo(x.padre, ["media:description", "media:text"]);
      const pie = pieEl ? corta(plano(pieEl.textContent), MAX_PIE) : "";
      const titEl = hijo(el, ["media:title"]) || hijo(x.padre, ["media:title"]);
      const tit = titEl ? plano(titEl.textContent).slice(0, MAX_TIT) : "";
      if (tit && tit !== pie) c.TITULO = tit;
      return { tipo: "IMAGEN", campos: c, texto: pie };
    }
    if (htmlBruto) {
      const b = new DOMParser().parseFromString(htmlBruto, "text/html").body;
      if (b) for (const img of b.querySelectorAll("img")) {
        const u = urlSegura(img.getAttribute("data-src") || img.getAttribute("src"), base);
        if (!u) continue;
        const w = parseInt(img.getAttribute("width") || "", 10), al = parseInt(img.getAttribute("height") || "", 10);
        if ((w > 0 && w < 60) || (al > 0 && al < 60)) continue;
        const c = { DIRECCION: u };
        if (w > 0 && entPos(String(w), 6)) c.ANCHO = String(w);
        if (al > 0 && entPos(String(al), 6)) c.ALTO = String(al);
        return { tipo: "IMAGEN", campos: c, texto: corta(esp(img.getAttribute("alt")), MAX_PIE) };
      }
    }
    return null;
  };

  const esAtom = raizNom === "feed", canal = esAtom ? raiz : (hijo(raiz, ["channel"]) || raiz);
  const origenLimpio = origen ? urlSegura(origen, "") : "", baseUrl = origenLimpio || enlaceDe(canal, "");
  const items = esAtom ? hijos(canal, ["entry"]) : (hijos(canal, ["item"]).length ? hijos(canal, ["item"]) : hijos(raiz, ["item"]));
  const limite = Number.isFinite(+maximo) && +maximo > 0 ? Math.min(Math.floor(+maximo), Math.floor(MAX_F / 2)) : 30;
  const fichas = [], vistos = new Set();
  let contadas = 0, fechaItem = "";

  for (const it of items) {
    if (contadas >= limite || fichas.length >= MAX_F) break;
    const dir = enlaceDe(it, baseUrl), tit = tx(it, ["title"]).slice(0, MAX_TIT);
    if (!dir || !tit || vistos.has(dir)) continue;
    const descEl = hijo(it, ["description", "summary", "content:encoded", "content"]);
    const htmlBruto = descEl ? descEl.textContent : "";
    let ent = corta(plano(htmlBruto), MAX_ENT);
    if (ent === tit) ent = "";
    vistos.add(dir);
    contadas++;
    fichas.push({ tipo: "ENLACE", campos: { TITULO: tit, DIRECCION: dir }, texto: ent });
    if (!fechaItem) { const fEl = hijo(it, ["pubdate", "published", "updated", "dc:date"]); if (fEl) fechaItem = fechaISO(fEl.textContent); }
    if (fichas.length < MAX_F) { const img = extraeImg(it, htmlBruto, baseUrl); if (img) fichas.push(img); }
  }
  if (!fichas.length) throw new Error("RSS_ROTO");

  const idiomaRaw = tx(canal, ["language"]) || raiz.getAttribute("xml:lang") || canal.getAttribute("xml:lang") || "";
  const idioma = (/^[a-z]{2,3}/i.exec(idiomaRaw) || ["es"])[0].toLowerCase();
  const fecha = fechaISO(tx(canal, ["lastbuilddate", "pubdate", "updated", "dc:date"])) || fechaItem;
  const titulo = tx(canal, ["title"]).slice(0, MAX_TIT) || "Peri\u00f3dico";
  const resumen = corta(tx(canal, ["description", "subtitle", "tagline"]), MAX_RES);
  return { titulo, version: "0.1", idioma, resumen, fecha, origen: origenLimpio, fichas };
}
