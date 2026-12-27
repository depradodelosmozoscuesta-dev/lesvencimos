"use strict";
/* Que un programa siga sonando al salir de el. El programa avisa de si suena (dentroDelMarco, en programas.js).
 * Al salir de un programa que suena, no se cierra: se esconde, y una franja pregunta si se quiere que siga.
 * Al salir de la aplicacion, Android lo mantiene con un aviso que lleva el boton Parar (Suena.java).
 * No se puede mover un marco de sitio sin que empiece de cero: por eso se queda donde esta, escondido. */
let fondo = null;                                             // { id, marco, version, nombre, suena, sigue }
const cajaDe = x => x.marco.closest("#panel > div");
function progCalla(x) { const w = x && x.marco.contentWindow; if (w && w.frames[0]) w.frames[0].postMessage({ m4: "calla" }, "*"); }

/* Lo llama pantalla() al cambiar. Devuelve la caja que no hay que quitar, o null. */
function progDeja() {
  if (marcha && marcha.suena) { fondo = marcha; fondo.sigue = false; }
  if (!fondo) { franjaPinta(); return null; }
  const c = cajaDe(fondo); c.hidden = true; franjaPinta(); return c;
}
/* Al abrir otra vez el que esta sonando, se ensena el mismo, sin empezar de cero. */
function progRecupera(a) {
  if (!fondo || fondo.id !== a.id) return false;
  if (fondo.version !== a.version) { progCierra(); return false; } // ha cambiado: se abre el nuevo
  marcha = fondo; fondo = null; cajaDe(marcha).hidden = false; franjaPinta(); return true;
}
function progCierra() { if (fondo) cajaDe(fondo).remove(); fondo = null; franjaPinta(); suenaDice(); }

function franjaPinta() {
  const f = $("sonando"); f.hidden = !fondo; if (!fondo) { f.replaceChildren(); return; }
  const boton = (t, h, c = "") => crea("button" + c, { onclick: h }, t), para = boton("Parar", () => { progCierra(); $("titulo").focus({ preventScroll: true }); });
  if (!fondo.sigue) f.replaceChildren(crea("p", {}, "¿Que siga sonando «" + fondo.nombre + "»?"), boton("Que siga", () => { fondo.sigue = true; franjaPinta(); f.querySelector("button").focus({ preventScroll: true }); }, ".si"), para);
  else f.replaceChildren(crea("p", {}, (fondo.suena ? "Suena: " : "En pausa: ") + fondo.nombre), boton("Abrir", () => ve("programa", fondo.id)), para);
}
/* A Android se le dice si suena algo, para que no lo corte al salir de la aplicacion. */
let suenaDicho = "";
function suenaDice() {
  const x = [marcha, fondo].find(y => y && y.suena), p = conPuente(), t = x ? x.nombre : ""; if (!p || typeof p.suena !== "function" || t === suenaDicho) return;
  suenaDicho = t; p.suena(APARATO.llave, t);
}
function progSuena(x, si) { if (x.suena === si) return; x.suena = si; if (x === fondo) franjaPinta(); suenaDice(); }
/* El boton Parar del aviso de Android. */
function m4Calla() { for (const x of [marcha, fondo]) progCalla(x); }
