"use strict";
/* Leer paginas M4W de casa, encender los extras y cambiar de pantalla. */
function abrirDireccion(d, fuera) {
  const c = m4wDireccion(d);
  if (c === "web" && (fuera || !extraPuesto("navegar") || /\.(apk|zip|pdf)$/i.test(new URL(d).pathname))) { window.open(d, "_blank", "noopener"); return; }
  ve(c === "web" ? "navegar" : "leer", d);
}

/* Una guia del escritorio o una pagina tuya con ese nombre: si la tienes, manda la tuya. */
async function paginaDeCasa(dir) {
  const a = await discoPorNombre(dir);
  if (a && typeof a.datos !== "string") return a.id;          // una foto o un video: se ve en su sitio
  return m4wLeer(a ? a.datos : await (await redBajar("paginas/" + encodeURIComponent(dir), { tope: 2000000 })).blob.text()).pagina;
}
PANTALLAS.leer = async (panel, dir) => {
  const v = vuelta; if (m4wDireccion(dir || "") !== "local") throw new ErrorRed("DIRECCION_MALA");
  const p = await paginaDeCasa(dir); if (v !== vuelta) return;
  if (typeof p === "number") { cambiaDireccion("ver", p); return; }
  panel.append(pintaPagina(p, abrirDireccion)); if (p.titulo) $("titulo").textContent = p.titulo;
};
const cambiaDireccion = (...p) => { history.replaceState(history.state, "", "#/" + p.map(encodeURIComponent).join("/")); return pantalla(); };

/* ---- Extras: apagados no salen en el inicio ni se cargan ---- */
const extrasPuestos = () => { try { const l = JSON.parse(localStorage.getItem("m4-extras")); return Array.isArray(l) ? Object.keys(EXTRAS).filter(k => l.includes(k)) : []; } catch { return []; } };
const extraPuesto = k => extrasPuestos().includes(k);
function extraPon(k, si) { localStorage.setItem("m4-extras", JSON.stringify([...extrasPuestos().filter(x => x !== k), ...(si ? [k] : [])])); }
const cargados = new Map();
function carga(src) {
  if (!cargados.has(src)) cargados.set(src, new Promise((si, no) => { const s = document.createElement("script"); s.src = src; s.onload = si;
    s.onerror = () => { s.remove(); cargados.delete(src); no(new ErrorRed("SIN_RED")); }; document.head.append(s); }));
  return cargados.get(src);
}
async function abreExtra(panel, k, ...resto) {
  if (k === "navegar" && resto[0] && m4wDireccion(resto[0]) === "local") return cambiaDireccion("leer", resto[0]); // direcciones de antes de la 0.2.3
  if (!extraPuesto(k)) {
    panel.append(crea("p", {}, EXTRAS[k][0] + " está apagado."), crea("div.fila", {}, crea("button.si", { onclick: () => { extraPon(k, true); pantalla(); } }, "Encender")));
    return;
  }
  const v = vuelta; for (const f of EXTRAS[k][2]) await carga(f);
  if (v === vuelta) return PANTALLAS[k](panel, ...resto);
}

/* ---- Cambiar de pantalla ---- */
async function pantalla() {
  const v = ++vuelta, [k, ...resto] = location.hash.replace(/^#\/?/, "").split("/").map(s => { try { return decodeURIComponent(s); } catch { return ""; } });
  const extra = Object.hasOwn(EXTRAS, k), cual = extra || Object.hasOwn(PANTALLAS, k) ? k : "inicio", panel = crea("div");
  const deja = progDeja(); marcha = null; if (document.body.classList.contains("completa")) progCompleta(false); document.body.classList.remove("corre", "casa");
  for (const u of abiertas) URL.revokeObjectURL(u); abiertas.clear();
  $("titulo").textContent = cual === "inicio" ? "Escritorio M4" : cual === "cola" ? "Cola" : (ICONOS[cual] || EXTRAS[cual] || ["Archivo"])[0];
  $("volver").hidden = cual === "inicio"; $("sistema").hidden = cual !== "inicio"; $("leido").hidden = cual === "inicio"; for (const h of [...$("panel").children]) if (h !== deja) h.remove(); $("panel").append(panel); suenaDice(); scrollTo(0, 0);
  try { await (extra ? abreExtra(panel, k, ...resto) : PANTALLAS[cual](panel, ...resto)); } catch (e) { if (v === vuelta) panel.append(crea("p", {}, falloEn(e))); }
}
/* Cada pantalla lleva apuntado en el historial cuantas hay detras. Asi Volver no se pasa, se vuelva como se vuelva. */
let hondo = (history.state && history.state.hondo) || 0;
history.replaceState({ hondo }, "");
addEventListener("hashchange", () => { if (history.state && Number.isInteger(history.state.hondo)) hondo = history.state.hondo; else history.replaceState({ hondo: ++hondo }, ""); pantalla(); $("titulo").focus({ preventScroll: true }); });
$("volver").addEventListener("click", () => { if (hondo > 0) history.back(); else ve(); });
$("sistema").prepend(trazo(ICONOS.sistema[1])); $("sistema").addEventListener("click", () => ve("sistema"));
RED.alCambiar = n => { $("leido").textContent = pesoEn(n) + " leídos"; };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && !APARATO.app) navigator.serviceWorker.register("sw.js").catch(() => {});
pantalla();
if (hayAlmacen()) carpetaPronto();
