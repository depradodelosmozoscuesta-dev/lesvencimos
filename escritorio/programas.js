"use strict";
/* Programas: una pagina .html suelta, o un paquete { programa, clave, entrada, mensajes, archivos }.
 * Corren en una caja (caja.html) y dentro de ella en un marco cerrado: sin internet y sin ver el escritorio. */
const esWeb = n => /\.html?$/i.test(n);
const seAbre = a => a.clase === "programa" || (a.clase === "texto" && esWeb(a.nombre));
const deTexto = d => new TextDecoder("utf-8", { fatal: true }).decode(d);
const nombreLimpio = t => t.replace(/[\/\\:*?"<>|#\]\[\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim();
function paqueteDe(a) {
  if (a.clase !== "programa") return { programa: 1, clave: "", entrada: a.nombre, mensajes: [], archivos: { [a.nombre]: a.datos } };
  const p = JSON.parse(a.datos);
  if (!p || p.programa !== 1 || typeof p.archivos !== "object" || typeof p.archivos[p.entrada] !== "string") throw new Error("PROGRAMA_ROTO");
  return p;
}

/* Lo primero que corre dentro del marco. Va como texto, asi que no puede usar nada de fuera. */
function dentroDelMarco(guardado, archivos) {
  const fuera = window.top, manda = m => fuera.postMessage({ m4: m }, "*");
  const almacen = (ini, alCambiar) => {
    const m = new Map(Object.entries(ini));
    const cambia = f => { f(); if (alCambiar) alCambiar(m); };
    const api = {
      getItem: k => m.has(String(k)) ? m.get(String(k)) : null,
      setItem: (k, v) => { k = String(k); v = String(v); let n = k.length + v.length; for (const [a, b] of m) if (a !== k) n += a.length + b.length; if (n > 1000000) throw new DOMException("No cabe", "QuotaExceededError"); cambia(() => m.set(k, v)); },
      removeItem: k => cambia(() => m.delete(String(k))), clear: () => cambia(() => m.clear()), key: i => [...m.keys()][i] ?? null };
    return new Proxy({}, {
      get: (t, k) => typeof k === "symbol" ? undefined : k === "length" ? m.size : Object.hasOwn(api, k) ? api[k] : m.get(k),
      set: (t, k, v) => { api.setItem(k, v); return true; }, deleteProperty: (t, k) => { api.removeItem(k); return true; },
      has: (t, k) => k in api || m.has(k), ownKeys: () => [...m.keys()],
      getOwnPropertyDescriptor: (t, k) => m.has(k) ? { value: m.get(k), enumerable: true, configurable: true, writable: true } : undefined });
  };
  let espera = false;
  const pone = (que, donde, valor) => { try { Object.defineProperty(donde, que, valor); } catch {} };
  pone("localStorage", window, { configurable: true, value: almacen(guardado, m => { if (espera) return; espera = true; queueMicrotask(() => { espera = false; manda({ guarda: Object.fromEntries(m) }); }); }) });
  pone("sessionStorage", window, { configurable: true, value: almacen({}) });
  let galletas = ""; pone("cookie", document, { configurable: true, get: () => galletas, set: v => { galletas = String(v).split(";")[0]; } });
  for (const n of ["RTCPeerConnection", "webkitRTCPeerConnection", "M4Android"]) { try { delete window[n]; } catch {} pone(n, window, { value: undefined }); }
  // Un programa que saca avisos sin parar dejaria la tele bloqueada: al sexto seguido se le corta.
  let seguidos = 0, cerrado = 0;
  for (const n of ["alert", "confirm", "prompt"]) {
    const de = window[n].bind(window);
    window[n] = (...a) => {
      seguidos = Date.now() - cerrado < 400 ? seguidos + 1 : 1;
      if (seguidos > 5) { cerrado = Date.now(); throw new Error("Demasiados avisos seguidos"); }
      try { return de(...a); } finally { cerrado = Date.now(); }
    };
  }
  const pide = window.fetch;
  window.fetch = (q, o) => {
    const n = String(q && q.url || q).split(/[?#]/)[0].split("/").pop();
    if (!Object.hasOwn(archivos, n)) return pide.call(window, q, o);
    const t = archivos[n]; return /^data:[^,]*;base64,/.test(t) ? pide.call(window, t) : Promise.resolve(new Response(t, { headers: { "Content-Type": /\.json$/i.test(n) ? "application/json" : "text/plain; charset=utf-8" } }));
  };
  addEventListener("securitypolicyviolation", e => manda({ falta: String(e.blockedURI).slice(0, 200) }));
  addEventListener("error", e => { if (e.message) manda({ fallo: String(e.message).slice(0, 200), linea: e.lineno }); });
  addEventListener("unhandledrejection", e => manda({ fallo: String(e.reason && e.reason.message || e.reason).slice(0, 200) }));
  document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("a[href]"); if (a && /^https?:/i.test(a.getAttribute("href"))) { e.preventDefault(); manda({ enlace: a.href.slice(0, 500) }); } });
}

/* El programa entero en una sola pagina: sus archivos se meten dentro. mando: el texto de mando.js. */
function progPagina(p, guardado, mando) {
  const cierra = t => t.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--"), json = x => JSON.stringify(x).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const de = r => { const n = r.split(/[?#]/)[0].split("/").pop(); return /^([a-z][\w+.-]*:|\/\/)/i.test(r) || !Object.hasOwn(p.archivos, n) ? null : n; };
  const MIMES = { svg: "image/svg+xml", css: "text/css", json: "application/json", js: "text/javascript" };
  const enDatos = n => { const t = p.archivos[n]; return t.startsWith("data:") ? t : "data:" + (MIMES[n.split(".").pop().toLowerCase()] || "text/plain") + ";charset=utf-8," + encodeURIComponent(t).replace(/'/g, "%27").replace(/\(/g, "%28").replace(/\)/g, "%29"); };
  const css = t => t.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (todo, q, r) => { const n = de(r); return n ? 'url("' + enDatos(n) + '")' : todo; });
  const tardios = [];
  let h = p.archivos[p.entrada].replace(/^\uFEFF/, "")
    .replace(/<script\b([^>]*?)\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>\s*<\/script\s*>/gi, (todo, a, r1, r2, r3, b) => {
      const n = de(r1 ?? r2 ?? r3), at = a + b; if (!n) return todo;
      const s = "<script" + at.replace(/\s(defer|async)(=("[^"]*"|'[^']*'|[^\s>]*))?/gi, "") + ">" + cierra(p.archivos[n]) + "\n</script>";
      if (/\sdefer\b/i.test(at)) { tardios.push(s); return ""; } return s; })
    .replace(/<link\b[^>]*>/gi, todo => { const r = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(todo), n = r && de(r[1] ?? r[2] ?? r[3]);
      if (/\srel\s*=\s*["']?stylesheet/i.test(todo)) return n ? "<style>" + css(p.archivos[n]).replace(/<\/style/gi, "<\\/style") + "</style>" : todo;
      return n || /\srel\s*=\s*["']?(manifest|icon|apple-touch-icon|shortcut|dns-prefetch|preconnect|prefetch|preload|modulepreload|prerender)/i.test(todo) ? "" : todo; })
    .replace(/<meta\b[^>]*\shttp-equiv\s*=\s*["']?refresh[^>]*>/gi, "")
    .replace(/(<(?:img|audio|video|source)\b[^>]*?\ssrc\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (todo, a, r1, r2) => { const n = de(r1 ?? r2); return n ? a + '"' + enDatos(n) + '"' : todo; });
  const primero = "<script>(" + cierra(dentroDelMarco.toString()) + ")(" + json(guardado) + "," + json(p.archivos) + ");document.currentScript.remove()</script>";
  const doc = /^(\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i.exec(h), corte = doc ? doc[0].length : 0;
  h = h.slice(0, corte) + primero + h.slice(corte);
  const ultimo = tardios.join("") + "<script>" + cierra(mando) + "</script>", fin = h.toLowerCase().lastIndexOf("</body>");
  return fin < 0 ? h + ultimo : h.slice(0, fin) + ultimo + h.slice(fin);
}

/* ---- Lo que un programa deja guardado (partidas, ajustes): aparte de las tarjetas, por archivo ---- */
const partidaLeer = async id => { const bd = await discoAbrir(), x = await pedir(bd.transaction("partidas").objectStore("partidas").get(id)); return x ? x.datos : {}; };
const partidaPoner = async (id, datos) => { const bd = await discoAbrir(), s = bd.transaction("partidas", "readwrite").objectStore("partidas"); await pedir(datos ? s.put({ id, datos }) : s.delete(id)); };

let marcha = null;                                            // el programa que esta abierto
addEventListener("message", async e => {
  const m = e.data && e.data.m4;
  if (!marcha || !m || typeof m !== "object" || !marcha.marco.contentWindow || e.source !== marcha.marco.contentWindow.frames[0]) return;
  if (m.guarda && typeof m.guarda === "object") {
    const g = Object.create(null); let n = 0; for (const [k, v] of Object.entries(m.guarda)) if (typeof v === "string") { g[k] = v; n += k.length + v.length; }
    if (n <= 1000000) partidaPoner(marcha.id, g).catch(x => avisa(falloEn(x)));
  } else if (typeof m.falta === "string" && !marcha.falta) { marcha.falta = true; avisa("Este programa pide algo de internet" + (/^https?:/.test(m.falta) ? " (" + m.falta.split("/")[2] + ")" : "") + " y en la caja cerrada no hay. Puede fallar."); }
  else if (typeof m.fallo === "string" && !marcha.falta) avisa("El programa ha dado un error" + (m.linea ? " (línea " + (+m.linea || 0) + ")" : "") + ": " + m.fallo);
  else if (typeof m.enlace === "string") avisa("Quiere abrir una web, y desde un programa no se sale: " + m.enlace.slice(0, 120));
});
function progCompleta(si) {
  document.body.classList.toggle("completa", si); if (typeof apCompleta === "function") apCompleta(si);
  if (marcha) marcha.marco.contentWindow.frames[0] && marcha.marco.contentWindow.frames[0].focus();
}
PANTALLAS.programa = async (panel, id) => {
  const v = vuelta, a = await discoLeer(+id); if (!a || !seAbre(a)) throw new Error("NO_ESTA");
  const p = paqueteDe(a), [guardado, mando] = await Promise.all([partidaLeer(a.id), fetch("mando.js").then(r => r.text())]); if (v !== vuelta) return;
  $("titulo").textContent = a.nombre;
  const marco = crea("iframe.programa", { title: a.nombre, src: "caja.html" });
  marco.addEventListener("load", () => { if (v === vuelta) marco.contentWindow.abre(progPagina(p, guardado, mando), a.nombre); }, { once: true });
  marcha = { id: a.id, marco, falta: false };
  document.body.classList.add("corre"); panel.append(marco);
};
$("completa").addEventListener("click", () => progCompleta(true)); $("salir").addEventListener("click", () => progCompleta(false));

/* ---- Meter un programa en el escritorio: si ya estaba, la tarjeta es CAMBIAR y se puede volver atras ---- */
async function progInstalar(p, nombre) {
  let id = null, ya = nombre;
  if (p.clave) for (const x of await discoLista()) if (x.clase === "programa") { const s = await discoLeer(x.id); try { if (paqueteDe(s).clave === p.clave) { id = x.id; ya = x.nombre; if (s.datos === JSON.stringify(p)) return { id, nombre: ya, igual: true }; break; } } catch {} }
  return discoHacer(id ? "CAMBIAR" : "CREAR", id, { nombre: ya, clase: "programa", datos: JSON.stringify(p) });
}
function progTitulo(p) { const t = new DOMParser().parseFromString(p.archivos[p.entrada], "text/html").title; return nombreLimpio(t) || nombreLimpio(p.clave.replace(/_/g, " ")) || nombreLimpio(p.entrada.replace(/\.\w+$/, "")) || "Programa"; }
const progEntrada = nombres => { const w = nombres.filter(esWeb); return w.find(n => /^index\.html?$/i.test(n)) || w[0] || null; };
