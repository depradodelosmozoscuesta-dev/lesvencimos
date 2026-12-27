"use strict";
/* La carpeta de verdad, con cinco cosas: listar, leer, escribir, borrar y mover. Las rutas van desde la carpeta, sin barra delante.
 * En Android se lee por _disco/ y se escribe por su puente, a trozos. En el ordenador, todo por _disco/, que atiende escritorio.py.
 * listar da [{ ruta, peso, mtime, dir }] de lo que hay justo dentro. leer da un Blob, o null si no esta. Los fallos llevan clave. */
APARATO.pc = location.hostname === "127.0.0.1" && !APARATO.app;
if (APARATO.pc) {                                             // la llave llega una vez en la direccion y se guarda aqui
  const m = /^#llave=([\w-]{20,})$/.exec(location.hash);
  if (m) { localStorage.setItem("m4-llave", m[1]); history.replaceState(null, "", location.pathname); }
  APARATO.llave = localStorage.getItem("m4-llave");
}
class ErrorCarpeta extends Error { constructor(clave) { super(clave); this.clave = clave; } }
const conDisco = () => APARATO.app && APARATO.llave && window.M4Disco;
const hayAlmacen = () => !!(conDisco() || (APARATO.pc && APARATO.llave));

async function almacenPide(que, o = {}) {
  let r; try { r = await fetch("_disco/" + que, { cache: "no-store", ...o, headers: { "X-M4-Llave": APARATO.llave } }); } catch { throw new ErrorCarpeta("NO_CONTESTA_CARPETA"); }
  if (r.ok || (r.status === 404 && que.startsWith("leer"))) return r;
  const c = (await r.text()).trim(); throw new ErrorCarpeta(/^[A-Z_]+$/.test(c) ? c : "FALLO_CARPETA");
}
const delPuente = t => { if (typeof t !== "string" || t.startsWith("!")) throw new ErrorCarpeta(typeof t === "string" ? t.slice(1) : "FALLO_CARPETA"); return t; };
const enDir = encodeURIComponent;
const ALMACEN = {
  async listar(en) { return (await almacenPide("listar?p=" + enDir(en))).json(); },
  async leer(ruta) { const r = await almacenPide("leer?r=" + enDir(ruta)); return r.ok ? r.blob() : null; },
  async escribir(ruta, datos) {
    const b = datos instanceof Blob ? datos : new Blob([datos]), p = conDisco(), k = APARATO.llave;
    if (!p) return (await almacenPide("escribir?r=" + enDir(ruta), { method: "PUT", body: b })).json();
    delPuente(p.abre(k, ruta));
    try { for (let i = 0; i < b.size; i += 262143) if (!p.pon(k, await aB64(b.slice(i, i + 262143)))) throw new ErrorCarpeta("CORTADA"); }
    catch (e) { p.cierra(k, false); throw e; }
    return JSON.parse(delPuente(p.cierra(k, true)));
  },
  async borrar(ruta) { const p = conDisco(); return p ? delPuente(p.borra(APARATO.llave, ruta)) === "true" : (await almacenPide("borrar?r=" + enDir(ruta), { method: "DELETE" })).json(); },
  async mover(de, a) { const p = conDisco(); return p ? JSON.parse(delPuente(p.mueve(APARATO.llave, de, a))) : (await almacenPide("mover?r=" + enDir(de) + "&a=" + enDir(a), { method: "POST" })).json(); }
};
/* Que carpeta hay puesta: { id, clase, nombre, fuera, propias }. id vacio: ninguna. */
async function almacenInfo() { const p = conDisco(); return p ? JSON.parse(delPuente(p.carpeta(APARATO.llave))) : (await almacenPide("carpeta")).json(); }
