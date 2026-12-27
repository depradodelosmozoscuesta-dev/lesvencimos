"use strict";
/* Lo que cambia segun donde corre: la aplicacion de Android (movil o tele), el iPhone o un navegador.
 * Android da una llave a esta pagina al cargarla; sin ella su puente no hace nada, y a los programas no les llega. */
const APARATO = { app: /EscritorioM4\//.test(navigator.userAgent), tele: /EscritorioM4\/\S+ tele/.test(navigator.userAgent),
  iphone: /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), llave: null };
function m4Llave(t) { APARATO.llave = t; if (typeof carpetaPronto === "function") carpetaPronto(); }
if (APARATO.tele) document.documentElement.classList.add("tele");
const conPuente = () => APARATO.app && APARATO.llave && window.M4Android;

/* Saca un archivo del escritorio al aparato. Devuelve lo que hay que decir, o "" si ya lo dice el aparato. */
async function sacar(nombre, blob) {
  nombre = nombre.replace(/[\/\\:*?"<>|]+/g, " ");
  if (APARATO.app) {
    const p = conPuente(), k = APARATO.llave; if (!p || !p.abre(k, nombre, blob.type || "application/octet-stream")) throw new Error("NO_SACA");
    for (let i = 0; i < blob.size; i += 750000) if (!p.pon(k, await aB64(blob.slice(i, i + 750000)))) { p.cierra(k, false); throw new Error("NO_SACA"); }
    const donde = p.cierra(k, true); if (!donde) throw new Error("NO_SACA"); return "Guardado en " + donde + ".";
  }
  if (APARATO.iphone && navigator.canShare) {
    const f = new File([blob], nombre, { type: blob.type || "application/octet-stream" });
    if (navigator.canShare({ files: [f] })) try { await navigator.share({ files: [f] }); return ""; } catch (e) { if (e.name === "AbortError") return ""; }
  }
  const l = crea("a", { href: urlDe(blob), download: nombre }); document.body.append(l); l.click(); l.remove(); return "Mira en las descargas del aparato.";
}
const apCompleta = si => { const p = conPuente(); if (p) p.completa(APARATO.llave, si); };

/* Ofrecer un texto a las otras aplicaciones del aparato: WhatsApp, correo... En la tele no hay a quien. */
const puedeCompartir = () => APARATO.app ? !APARATO.tele && !!conPuente() && typeof conPuente().comparte === "function" : !!navigator.share;
async function comparte(asunto, texto) {
  if (APARATO.app) { conPuente().comparte(APARATO.llave, asunto, texto); return; }
  try { await navigator.share({ title: asunto, text: texto }); } catch (e) { if (e.name !== "AbortError") throw e; }
}

/* El boton Atras del mando o del movil, en la aplicacion. false: ya no hay adonde volver. */
function m4Atras() {
  if (document.body.classList.contains("completa")) { progCompleta(false); return true; }
  if ($("volver").hidden) return false;
  $("volver").click(); return true;
}
/* Con el mando, OK en un cuadro de escribir saca el teclado de la tele. */
if (APARATO.tele) document.addEventListener("click", e => { if (e.target.matches("input:not([type=file]),textarea")) { const p = conPuente(); if (p) p.teclado(APARATO.llave); } });
