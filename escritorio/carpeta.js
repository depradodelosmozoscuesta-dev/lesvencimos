"use strict";
/* Tener lo mismo en el escritorio y en una carpeta de verdad. El escritorio trabaja con su almacen, que no se corta a medias,
 * y despues se pone de acuerdo con la carpeta: lo que cambia aqui se escribe alli, y lo que cambia alli entra con su tarjeta.
 * Si la carpeta no esta (un pincho quitado), se sigue trabajando y se pone al dia cuando vuelve.
 * En la carpeta: tus archivos a la vista, y _m4/ con partidas, la cola de cada dia y la papelera. */
const CARPETA = { info: null, estado: "", dice: "", pide: null, faltan: null, otros: [], reloj: 0, turno: Promise.resolve(), avisado: false };
const MAX_IMPORTA = { imagen: 25000000, video: 50000000, paquete: 40000000, texto: 5000000 };
const EXT_TEXTO = /\.(txt|md|m4|m4w|m4c|m4s|html?|css|m?js|json|csv|tsv|xml|svg|py|c|h|cpp|hpp|java|sh|ini|cfg|ya?ml|toml|sql|log|kt|rs|go|ts|bat|ps1|rb|php|lua|tex|srt|vtt|ino)$/i;
const claseDe = n => /\.(jpe?g|png|webp|gif)$/i.test(n) ? "imagen" : /\.(mp4|webm)$/i.test(n) ? "video" : esPaquete(n) ? "paquete" : /\.m4w$/i.test(n) ? "m4w" : EXT_TEXTO.test(n) || !/\./.test(n) ? "texto" : "";
const carpetaPuesta = () => !!(CARPETA.info && CARPETA.info.id);

/* ---- Lo visto la ultima vez: { k: "a" + id, ruta, nombre, version, peso, mtime, partida, pp, pm }. Va aparte del disco. ---- */
let bdVisto = null;
async function visto(modo, f) {
  if (!bdVisto) { const r = indexedDB.open("entorno-m4-carpeta", 1); r.onupgradeneeded = () => r.result.createObjectStore("visto", { keyPath: "k" }); bdVisto = await pedir(r); }
  return pedir(f(bdVisto.transaction("visto", modo).objectStore("visto")));
}
const vistoPon = x => visto("readwrite", s => s.put(x)), vistoQuita = k => visto("readwrite", s => s.delete(k)), vistoLee = async k => ((await visto("readonly", s => s.get(k))) || {}).v;

/* Un nombre que vale en cualquier pincho y ordenador, y que no esta cogido. */
function rutaLibre(x, cogidas) {
  const n = (x.nombre.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+/, "_").replace(/[. ]+$/, "") || "archivo") + (x.clase === "programa" ? ".m4x" : "");
  return nombreLibre(/^(con|prn|aux|nul|com\d|lpt\d|_m4)(\.|$)/i.test(n) ? "_" + n : n, r => cogidas.has(r.toLowerCase()));
}
/* Lee un archivo de la carpeta como lo guarda el escritorio. null: no se puede abrir aqui. */
async function deCarpeta(f) {
  const clase = claseDe(f.ruta), b = await ALMACEN.leer(f.ruta); if (!b) throw new ErrorCarpeta("CAMBIA");
  if (clase === "imagen" || clase === "video") return { clase, datos: new Blob([b], { type: MIME_DE[f.ruta.split(".").pop().toLowerCase()] || "" }) };
  if (clase === "paquete") {
    let q; try { q = await paqueteLeer(b); if (esPrograma(q)) return { clase: "programa", nombre: f.ruta.replace(/\.m4x$/i, ""), datos: JSON.stringify(await programaDeM4x(q)) }; } catch { return null; }
    return { clase, datos: new Blob([b], { type: "application/zip" }) };
  }
  let t; try { t = deTexto(await b.arrayBuffer()); } catch { return null; } return t.includes("\0") ? null : { clase, datos: t };
}
const aCarpeta = async a => a.clase === "programa" ? programaAM4x(a) : a.datos instanceof Blob ? a.datos : new Blob([a.datos]);
const deFuera = { cambia: (id, nombre, q) => discoHacer("CAMBIAR", id, { nombre, clase: q.clase, datos: q.datos }, "carpeta"), crea: (nombre, q) => discoHacer("CREAR", null, { nombre, clase: q.clase, datos: q.datos }, "carpeta") };

/* ---- Poner las dos de acuerdo ---- */
async function carpetaIgualar() {
  const hay = (await ALMACEN.listar("")).filter(f => !f.dir && !/^\./.test(f.ruta) && !/^(desktop\.ini|thumbs\.db)$/i.test(f.ruta)), alli = new Map(hay.map(f => [f.ruta, f]));
  const aqui = new Map((await discoLista()).map(x => [x.id, x])), vistos = (await visto("readonly", s => s.getAll())).filter(x => x.k[0] === "a"); let cambios = 0;
  const cogidas = new Set([...hay.map(f => f.ruta.toLowerCase()), ...vistos.map(s => s.ruta.toLowerCase())]), sueltos = new Map(alli), perdidos = [], igual = (s, f) => f.peso === s.peso && f.mtime === s.mtime;
  const escribe = async (x, s) => {
    const a = await discoLeer(x.id); if (!a) return;
    let ruta = s && s.ruta;
    if (!ruta || (s.nombre !== a.nombre && ruta.toLowerCase() !== rutaLibre(a, new Set()).toLowerCase())) { ruta = rutaLibre(a, cogidas); cogidas.add(ruta.toLowerCase()); }
    const r = await ALMACEN.escribir(ruta, await aCarpeta(a));
    if (s && s.ruta !== ruta && alli.has(s.ruta)) { await ALMACEN.borrar(s.ruta); cogidas.delete(s.ruta.toLowerCase()); if (s.partida) await ALMACEN.mover("_m4/partidas/" + s.ruta + ".json", "_m4/partidas/" + ruta + ".json").catch(() => {}); }
    await vistoPon({ partida: "", ...s, k: "a" + a.id, ruta, nombre: a.nombre, version: a.version, peso: r.peso, mtime: r.mtime });
  };
  const queda = (s, f, r) => vistoPon({ partida: "", ...s, k: "a" + r.id, ruta: f.ruta, nombre: r.nombre, version: r.version, peso: f.peso, mtime: f.mtime });
  // Lo que ya se conocia.
  for (const s of vistos) {
    const f = alli.get(s.ruta), x = aqui.get(+s.k.slice(1)), nuevoAqui = x && x.version !== s.version;
    if (f && x) sueltos.delete(f.ruta);
    if (!f && !x) { await vistoQuita(s.k); continue; }
    if (!f) { if (nuevoAqui) await escribe(x, s); else perdidos.push([s, x]); continue; }
    if (!x) {
      if (igual(s, f)) { sueltos.delete(f.ruta); await ALMACEN.mover(f.ruta, "_m4/papelera/" + catorce(new Date()).slice(2) + " " + f.ruta); cogidas.delete(f.ruta.toLowerCase()); }
      await vistoQuita(s.k); continue;                        // si alli habia cambiado, entra abajo como nuevo: no se pierde
    }
    if (igual(s, f)) { if (nuevoAqui) await escribe(x, s); continue; }
    const q = await deCarpeta(f), a = await discoLeer(x.id);
    if (q && q.clase === a.clase && await mismos(q.datos, a.datos)) { await queda(s, f, a); continue; }
    if (!q) { if (nuevoAqui) { await ALMACEN.mover(f.ruta, rutaLibre({ nombre: f.ruta.replace(/(\.[^.]*)?$/, " (de la carpeta)$1"), clase: "" }, cogidas)); await escribe(x, s); } else await vistoPon({ ...s, peso: f.peso, mtime: f.mtime }); continue; }
    if (!nuevoAqui) { await queda(s, f, await deFuera.cambia(x.id, x.nombre, q)); cambios++; continue; }
    await deFuera.crea(x.nombre.replace(/(\.[^.]*)?$/, " (de la carpeta)$1"), q); cambios++; await escribe(x, s); // cambiado en los dos sitios: se quedan los dos
  }
  // Lo que falta alli: si hay otro igual sin dueno, le han cambiado el nombre.
  const faltan = [];
  for (const [s, x] of perdidos) {
    const c = [...sueltos.values()].filter(f => f.peso === s.peso && f.mtime === s.mtime && claseDe(f.ruta) === claseDe(s.ruta));
    if (c.length !== 1) { faltan.push([s, x]); continue; }
    const f = c[0], a = await discoLeer(x.id); sueltos.delete(f.ruta);
    await queda(s, f, await discoHacer("CAMBIAR", x.id, { nombre: x.clase === "programa" ? f.ruta.replace(/\.m4x$/i, "") : f.ruta, clase: x.clase === "texto" || x.clase === "m4w" ? claseDe(f.ruta) || x.clase : x.clase, datos: a.datos }, "carpeta")); cambios++;
  }
  // Borrar dos o tres archivos a mano es normal. Que falten muchos de golpe huele a pincho equivocado: se pregunta.
  if (faltan.length > 3 || (faltan.length && faltan.length === vistos.length && vistos.length > 1)) CARPETA.faltan = faltan.map(([s]) => s.k);
  else { CARPETA.faltan = null; for (const [s, x] of faltan) { await discoHacer("BORRAR", x.id, null, "carpeta"); await vistoQuita(s.k); cambios++; } }
  // Lo nuevo de alli.
  const conocidos = new Set((await visto("readonly", s => s.getAll())).map(s => s.k)), otros = [];
  for (const f of sueltos.values()) {
    const c = claseDe(f.ruta); if (!c || f.peso > MAX_IMPORTA[c === "m4w" ? "texto" : c]) { otros.push(f); continue; }
    const q = await deCarpeta(f); if (!q) { otros.push(f); continue; }
    const nombre = q.nombre || f.ruta, ya = (await discoLista()).find(x => !conocidos.has("a" + x.id) && x.nombre.toLowerCase() === nombre.toLowerCase());
    let r = ya ? await discoLeer(ya.id) : null;
    if (!r || r.clase !== q.clase || !await mismos(r.datos, q.datos)) { r = await deFuera.crea(nombreArchivo(nombre), q); cambios++; }
    await queda({}, f, r); conocidos.add("a" + r.id);
  }
  CARPETA.otros = otros;
  // Lo nuevo de aqui.
  for (const x of await discoLista()) if (!conocidos.has("a" + x.id)) await escribe(x, null);
  return cambios;
}

/* Las partidas: una por programa, en _m4/partidas. */
async function carpetaPartidas() {
  const alli = new Map((await ALMACEN.listar("_m4/partidas")).map(f => [f.ruta, f])), vistos = new Map((await visto("readonly", s => s.getAll())).map(s => [s.k, s]));
  for (const x of await discoLista()) {
    const s = vistos.get("a" + x.id); if (!seAbre(x) || !s) continue;
    const ruta = "_m4/partidas/" + s.ruta + ".json", f = alli.get(ruta), p = await partidaLeer(x.id), t = Object.keys(p).length ? JSON.stringify({ programa: x.nombre, partida: p }, null, 1) : "";
    const cambiaAlli = f && (f.peso !== s.pp || f.mtime !== s.pm); let suya = "";
    if (cambiaAlli) { try { const o = JSON.parse(deTexto(await (await ALMACEN.leer(ruta)).arrayBuffer())).partida; suya = Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string")); } catch { suya = ""; } }
    if (cambiaAlli && suya && t === (s.partida || "")) {      // aqui no se ha tocado: vale la de alli, si no se esta jugando
      if ([marcha, fondo].some(y => y && y.id === x.id)) continue;
      await partidaPoner(x.id, suya); await vistoPon({ ...s, partida: JSON.stringify({ programa: x.nombre, partida: suya }, null, 1), pp: f.peso, pm: f.mtime }); continue;
    }
    if (t === (s.partida || "") && (f || !t) && !cambiaAlli) continue;
    if (cambiaAlli && suya && JSON.stringify(suya) !== JSON.stringify(p)) await ALMACEN.escribir(ruta.replace(/\.json$/, " (otra " + catorce(new Date()).slice(2) + ").json"), await ALMACEN.leer(ruta));
    if (t) { const r = await ALMACEN.escribir(ruta, t); await vistoPon({ ...s, partida: t, pp: r.peso, pm: r.mtime }); }
    else { if (f) await ALMACEN.borrar(ruta); await vistoPon({ ...s, partida: "", pp: 0, pm: 0 }); }
  }
}

/* La cola: cada accion, su mensaje en _m4/cola/dia. Los dias pasados se juntan en un M4Q. */
const diaCorto = h => claveDia(h).slice(2).replace(/-/g, "");
async function carpetaCola() {
  const t = await discoTarjetas(); let van = await vistoLee("cola") || 0;
  if (t.length && t.at(-1).n < van) van = 0;
  for (const c of t) if (c.n > van) { await ALMACEN.escribir("_m4/cola/" + diaCorto(c.hora) + "/" + idAccion(c) + ".m4", await mensajeDeTarjeta(c, t)); await vistoPon({ k: "cola", v: c.n }); }
  const cosas = await ALMACEN.listar("_m4/cola"), hoy = diaCorto(Date.now()), deshechas = new Set(t.filter(c => !c.hecha).map(idAccion));
  for (const d of cosas) {
    const dia = d.ruta.split("/").pop(); if (!d.dir || !/^\d{6}$/.test(dia) || dia >= hoy) continue;
    const l = await ALMACEN.listar(d.ruta), textos = [], mal = new Set(deshechas), ya = await ALMACEN.leer(d.ruta + ".m4q");
    if (ya) { const q = await paqueteLeer(ya); textos.push(...await m4qMensajes(q)); for (const id of deshechasDe(q)) mal.add(id); }
    for (const f of l) if (/\.m4$/i.test(f.ruta)) textos.push(...M4.extraer(deTexto(await (await ALMACEN.leer(f.ruta)).arrayBuffer())));
    const b = await m4qHacer("20" + dia.replace(/(..)(..)(..)/, "$1-$2-$3"), textos, mal);
    if (b) { await paqueteLeer(b); await ALMACEN.escribir(d.ruta + ".m4q", b); }
    for (const f of l) if (/\.m4$/i.test(f.ruta)) await ALMACEN.borrar(f.ruta); // solo despues de guardar el dia entero
    if (l.every(f => /\.m4$/i.test(f.ruta))) await ALMACEN.borrar(d.ruta);
  }
}
async function carpetaDias() {
  if (!carpetaPuesta() || CARPETA.estado !== "bien") return [];
  try { return (await ALMACEN.listar("_m4/cola")).filter(f => /\/\d{6}\.m4q$/.test(f.ruta)).map(f => { const m = /(\d\d)(\d\d)(\d\d)\.m4q$/.exec(f.ruta); return { ...f, nombre: nombreDia(new Date(2000 + +m[1], +m[2] - 1, +m[3], 12).getTime()) }; }).sort((a, b) => a.ruta < b.ruta ? 1 : -1); } catch { return []; }
}
PANTALLAS.dia = async (panel, ruta) => {
  const v = vuelta, m = /^_m4\/cola\/\d{6}\.m4q$/.test(ruta || ""), b = m ? await ALMACEN.leer(ruta) : null; if (v !== vuelta) return; if (!b) throw new Error("NO_ESTA");
  $("titulo").textContent = "Cola guardada"; await pintaPaquete(panel, b, null);
};
async function carpetaVaciaPapelera() { if (!carpetaPuesta()) return; for (const f of await ALMACEN.listar("_m4/papelera")) if (!f.dir) await ALMACEN.borrar(f.ruta); }

/* ---- Cuando se hace ---- */
const enTurno = f => { const p = CARPETA.turno.then(() => navigator.locks ? navigator.locks.request("m4-carpeta", f) : f()); CARPETA.turno = p.catch(() => {}); return p; };
function carpetaMira() {
  return enTurno(async () => {
    if (!hayAlmacen()) return 0;
    try {
      CARPETA.info = await almacenInfo(); if (!CARPETA.info.id) { CARPETA.estado = ""; return 0; }
      if (await vistoLee("carpeta") !== CARPETA.info.id) return await carpetaEstrena();
      CARPETA.pide = null; const n = await carpetaIgualar(); await carpetaPartidas(); await carpetaCola();
      for (const f of await ALMACEN.listar("_m4/tmp")) if (!f.dir) await ALMACEN.borrar(f.ruta); // restos de un corte: lo bueno ya esta puesto
      CARPETA.estado = "bien"; CARPETA.avisado = false; await vistoPon({ k: "vez", v: Date.now() });
      if (n) { avisa(n === 1 ? "Ha entrado un cambio de la carpeta." : "Han entrado " + n + " cambios de la carpeta."); if (/^#?\/?(archivos.*|cola|inicio)?$/.test(location.hash)) pantalla(); }
      if (CARPETA.faltan && !CARPETA.avisado) { CARPETA.avisado = true; avisa("Faltan archivos en la carpeta. Míralo en Sistema."); }
      return n;
    } catch (e) {
      CARPETA.estado = "mal"; CARPETA.dice = e.name === "QuotaExceededError" ? falloEn(e) : FALLOS_CARPETA[e.clave] || "No se ha podido poner al día la carpeta. Se volverá a intentar.";
      if (!CARPETA.avisado) { CARPETA.avisado = true; avisa(CARPETA.dice); } return 0;
    } finally { carpetaPinta(); }
  });
}
const FALLOS_CARPETA = { NO_HAY_CARPETA: "No encuentro la carpeta. Si está en un pincho, vuelve a ponerlo. Mientras, todo se guarda aquí.", NO_CONTESTA_CARPETA: "La carpeta no contesta. En el ordenador, mira que escritorio.py siga abierto.", LLAVE: "Abre el escritorio con escritorio.py, para que tenga permiso.",
  NO_CREA: "La carpeta no deja escribir. Puede estar llena o ser de solo lectura.", CORTADA: "Se ha cortado al escribir en la carpeta. ¿Queda sitio?", NO_BORRA: "La carpeta no deja quitar un archivo.", OTRO_NOMBRE: "La carpeta no admite el nombre de un archivo." };
/* Una carpeta nueva: antes de meter nada, se dice lo que hay. */
async function carpetaEstrena(si) {
  const l = (await ALMACEN.listar("")).filter(f => !f.dir && !/^\./.test(f.ruta)), entran = l.filter(f => { const c = claseDe(f.ruta); return c && f.peso <= MAX_IMPORTA[c === "m4w" ? "texto" : c]; });
  if (entran.length && !si) { CARPETA.estado = "pide"; CARPETA.pide = { n: entran.length, peso: entran.reduce((s, f) => s + f.peso, 0) }; return 0; }
  await visto("readwrite", s => s.clear()); await ALMACEN.escribir("_m4/LEEME.txt", LEEME_CARPETA); await vistoPon({ k: "carpeta", v: CARPETA.info.id }); CARPETA.pide = null;
  setTimeout(carpetaMira); return 0;
}
const LEEME_CARPETA = `Esta carpeta es del Escritorio M4.

Tus archivos están fuera, a la vista. Puedes abrirlos, cambiarlos, copiarlos y borrarlos con cualquier programa: el escritorio lo notará.
Los que acaban en .m4x son un ZIP normal. Cambia .m4x por .zip y los abre cualquier ordenador.

Aquí dentro, en _m4:
- cola: lo que has hecho cada día, en mensajes M4. Los días pasados van juntos en un .m4q, que también es un ZIP.
- partidas: por dónde ibas en cada programa.
- papelera: lo que borraste en el escritorio. Se vacía al vaciar la cola.
- tmp: archivos a medio escribir. Suele estar vacía.
`;
/* Con un programa abierto, que guarda a cada paso, se espera diez segundos y no se vuelve a contar: asi no se castiga el pincho. */
function carpetaPronto() { if (CARPETA.reloj && marcha) return; clearTimeout(CARPETA.reloj); CARPETA.reloj = setTimeout(() => { CARPETA.reloj = 0; carpetaMira(); }, marcha ? 10000 : 600); }
DISCO.alCambiar = () => { if (hayAlmacen()) carpetaPronto(); };
document.addEventListener("visibilitychange", () => { if (!hayAlmacen()) return; if (document.hidden) carpetaMira(); else carpetaPronto(); });
/* Android avisa aqui de lo que se ha elegido. */
function m4Carpeta(que) {
  if (que === "SI") { CARPETA.avisado = false; carpetaMira(); return; }
  avisa(que === "NO_HAY" ? "Este aparato no trae selector de carpetas. Usa la de la aplicación." : que === "NO_DEJA" ? "Android no ha dado permiso para esa carpeta. Prueba con otra." : "No se ha elegido ninguna carpeta.");
}

/* ---- Lo que se ve ---- */
const carpetaNota = () => carpetaPuesta() && CARPETA.estado === "bien" && CARPETA.otros.length ? crea("p.nota", {}, "En la carpeta hay además " + (CARPETA.otros.length === 1 ? "un archivo que no se abre" : CARPETA.otros.length + " archivos que no se abren") + " aquí. Están en Sistema.") : "";
function carpetaPinta() { const s = document.getElementById("carpeta"); if (s) s.replaceChildren(...carpetaTrozos()); }
function carpetaTrozos() {
  const i = CARPETA.info, k = APARATO.llave, p = conDisco(), elige = t => crea("button" + (i && i.id ? "" : ".si"), { onclick: () => p.carpetaElige(k) }, t);
  if (!hayAlmacen()) return [crea("p", {}, "Aquí el navegador no deja usar una carpeta de verdad. En Android, usa la aplicación. En un ordenador, escritorio.py.")];
  if (!i) return [crea("p.nota", {}, "Mirando la carpeta…")];
  const propias = p ? i.propias.map((n, j) => crea("button", { onclick: () => { if (p.carpetaPropia(k, j)) m4Carpeta("SI"); else avisa("Esa carpeta no se puede usar."); } }, "Usar la de la aplicación: " + n.toLowerCase())) : [];
  if (!i.id) return [crea("p", {}, "Elige una carpeta, mejor nueva y vacía. Tus archivos estarán también ahí, a la vista de otros programas, y no se irán si quitas la aplicación. Vale una de un pincho."), crea("div.fila", {}, elige("Elegir carpeta"), ...propias)];
  const quita = p ? botonSeguro("Dejar de usarla", "¿Seguro? No se borra nada", async () => { p.carpetaSuelta(k); CARPETA.info = await almacenInfo(); CARPETA.estado = ""; CARPETA.faltan = CARPETA.pide = null; await visto("readwrite", s => s.clear()); carpetaPinta(); }) : "";
  const r = [crea("p", {}, "Tus archivos están también en la carpeta «" + i.nombre + "»" + (i.fuera ? ", en un pincho o tarjeta" : "") + ".")];
  if (i.clase === "propia") r.push(crea("p.mal", {}, "Es la carpeta de la aplicación: Android la borra si la desinstalas. Haz copias."));
  if (CARPETA.pide) return [
    crea("p", {}, "La carpeta «" + i.nombre + "» ya tiene " + (CARPETA.pide.n === 1 ? "un archivo" : CARPETA.pide.n + " archivos") + " (" + pesoEn(CARPETA.pide.peso) + "). Entrarán en el escritorio, y los de aquí irán a ella."),
    crea("div.fila", {}, crea("button.si", { onclick: intenta(async () => { await enTurno(() => carpetaEstrena(true)); }) }, "Usar esta carpeta"), p ? elige("Elegir otra") : "", quita)];
  if (CARPETA.estado === "mal") r.push(crea("p.mal", {}, CARPETA.dice));
  if (CARPETA.faltan) r.push(crea("p.mal", {}, "En la carpeta faltan " + CARPETA.faltan.length + " archivos que estaban. Aquí siguen. ¿Qué hago?"), crea("div.fila", {},
    crea("button.si", { onclick: intenta(async () => { await enTurno(async () => { for (const x of CARPETA.faltan) await vistoQuita(x); CARPETA.faltan = null; }); await carpetaMira(); avisa("Vuelven a estar en la carpeta."); }) }, "Volver a ponerlos"),
    botonSeguro("Borrarlos también aquí", "¿Seguro? Irán a la cola", async () => { await enTurno(async () => { const l = await discoLista(); for (const x of CARPETA.faltan) { if (l.some(a => "a" + a.id === x)) await discoHacer("BORRAR", +x.slice(1), null, "carpeta"); await vistoQuita(x); } CARPETA.faltan = null; }); await carpetaMira(); })));
  r.push(crea("div.fila", {}, crea("button", { onclick: intenta(async () => { await carpetaMira(); if (CARPETA.estado === "bien") avisa("La carpeta está al día."); }) }, "Ponerla al día"), p ? elige("Cambiar de carpeta") : "", quita));
  if (CARPETA.otros.length) {
    const fuera = f => p && i.clase === "elegida" ? crea("button", { onclick: () => { if (!p.ensena(k, f.ruta)) avisa("No hay ninguna aplicación que lo abra."); } }, "Abrir fuera") : "";
    r.push(desplegable(".hoja", [crea("b", {}, CARPETA.otros.length + (CARPETA.otros.length === 1 ? " archivo solo está" : " archivos solo están") + " en la carpeta"), crea("span", {}, "Son muy grandes o de un tipo que aquí no se abre.")],
      () => [crea("ul.lista", {}, ...CARPETA.otros.slice(0, 200).map(f => crea("li", {}, crea("span.que", {}, crea("b", {}, f.ruta), crea("span", {}, pesoEn(f.peso))), fuera(f))))]));
  }
  return r;
}
