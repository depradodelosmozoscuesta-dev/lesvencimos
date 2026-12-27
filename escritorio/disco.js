"use strict";
/* El disco del escritorio, dentro del navegador (IndexedDB). Cada accion es una tarjeta numerada:
 * guarda que version del archivo habia antes y cual queda despues, y asi se deshace y se rehace. */
const DISCO = { nombre: "entorno-m4", bd: null, alCambiar: null };
const pedir = r => new Promise((si, no) => { r.onsuccess = () => si(r.result); r.onerror = () => no(r.error); });

async function discoAbrir() {
  if (DISCO.bd) return DISCO.bd;
  const r = indexedDB.open(DISCO.nombre, 3);
  r.onupgradeneeded = e => {
    if (e.oldVersion < 1) {
      r.result.createObjectStore("archivos", { keyPath: "id", autoIncrement: true });
      r.result.createObjectStore("versiones", { keyPath: "v", autoIncrement: true });
      r.result.createObjectStore("tarjetas", { keyPath: "n", autoIncrement: true });
    }
    if (e.oldVersion < 2) r.result.createObjectStore("partidas", { keyPath: "id" });  // desde la 0.2: lo que guardan los programas
    if (e.oldVersion < 3) r.result.createObjectStore("guardados", { keyPath: ["id", "nombre"] });  // desde la 0.4.7: sus archivos, en guardados.js
  };
  DISCO.bd = await pedir(r);
  DISCO.bd.onversionchange = () => { DISCO.bd.close(); DISCO.bd = null; };
  return DISCO.bd;
}

/* Todo lo de dentro pasa entero o no pasa nada. */
async function discoTodo(modo, hacer) {
  const bd = await discoAbrir(), t = bd.transaction(["archivos", "versiones", "tarjetas", "partidas", "guardados"], modo);
  const acaba = new Promise((si, no) => { t.oncomplete = si; t.onabort = () => no(t.error || new Error("NO_GUARDADO")); t.onerror = () => {}; });
  acaba.catch(() => {});
  let sale;
  try { sale = await hacer(t.objectStore("archivos"), t.objectStore("versiones"), t.objectStore("tarjetas"), t.objectStore("partidas"), t.objectStore("guardados")); }
  catch (e) { try { t.abort(); } catch {} throw e; }
  await acaba; if (modo === "readwrite" && DISCO.alCambiar) DISCO.alCambiar();
  return sale;
}

/* archivos: { id, version, nombre, clase, peso, hora }. version null = borrado o deshecho. */
const discoLista = () => discoTodo("readonly", async a => (await pedir(a.getAll())).filter(x => x.version !== null).sort((x, y) => y.hora - x.hora));
const discoTarjetas = () => discoTodo("readonly", (a, v, t) => pedir(t.getAll()));
/* Todos los archivos que ha habido, tambien los borrados, por su numero: la cola necesita saber que eran. */
const discoFichas = () => discoTodo("readonly", async a => new Map((await pedir(a.getAll())).map(x => [x.id, x])));
/* Una version guardada, aunque ya no sea la de ahora. null si no hay. */
const discoVersion = v => v === null || v === undefined ? null : discoTodo("readonly", async (a, w) => (await pedir(w.get(v))) || null);
const discoLeer = id => discoTodo("readonly", async (a, v) => {
  const x = await pedir(a.get(id));
  return x && x.version !== null ? { ...x, datos: (await pedir(v.get(x.version))).datos } : null;
});
/* El texto de los archivos de texto y M4W, para buscar dentro. De las paginas, solo lo que se lee: sin marcas. */
const discoTextos = () => discoTodo("readonly", async (a, v) => {
  const sale = [];
  for (const x of await pedir(a.getAll())) if (x.version !== null) {
    let texto = "";
    if ((x.clase === "texto" && !/\.m4s$/i.test(x.nombre)) || x.clase === "m4w") texto = (await pedir(v.get(x.version))).datos;
    if (x.clase === "m4w") { const p = m4wLeer(texto).pagina; texto = [p.titulo, p.resumen, ...p.fichas.map(f => [f.campos.TITULO, f.texto].filter(Boolean).join(". "))].filter(Boolean).join("\n"); }
    sale.push({ id: x.id, nombre: x.nombre, texto });
  }
  return sale;
});
async function discoPorNombre(nombre) {
  const x = (await discoLista()).find(f => f.nombre.toLowerCase() === nombre.toLowerCase());
  return x ? discoLeer(x.id) : null;
}

async function discoPoner(a, v, x, version) {
  if (version === null) x.version = null;
  else { const w = await pedir(v.get(version)); Object.assign(x, { version, nombre: w.nombre, clase: w.clase, peso: w.peso, hora: w.hora }); }
  await pedir(a.put(x));
}

const discoNombreLibre = (lista, nombre, id) => nombreLibre(nombre, n => lista.some(x => x.id !== id && x.version !== null && x.nombre.toLowerCase() === n.toLowerCase()));

/* archivos.vers cuenta las versiones M4 de cada archivo y nunca retrocede; ver y n guardan las de lo que queda al vaciar. */
const discoCuenta = (tarjetas, x) => Math.max(x.vers || 0, tarjetas.filter(c => c.archivo === x.id).length);

/* accion: CREAR, CAMBIAR, BORRAR o DESCARGAR. que: { nombre, clase, datos }. clase: texto, m4w, imagen, video, paquete o programa.
 * de: "carpeta" si el cambio se ha hecho fuera del escritorio. */
function discoHacer(accion, id, que, de = "") {
  const peso = que ? (typeof que.datos === "string" ? new TextEncoder().encode(que.datos).length : que.datos.size) : 0;
  return discoTodo("readwrite", async (a, v, t) => {
    const hora = Date.now();
    let x = id ? await pedir(a.get(id)) : null;
    if (id && (!x || x.version === null)) throw new Error("NO_ESTA");
    const antes = x ? x.version : null;
    let despues = null;
    const nombreViejo = x ? x.nombre : "";
    if (que) {
      const nombre = discoNombreLibre(await pedir(a.getAll()), que.nombre, id);
      despues = await pedir(v.add({ nombre, clase: que.clase, datos: que.datos, peso, hora }));
      if (!x) { x = { version: null, nombre, clase: que.clase, peso, hora }; x.id = await pedir(a.add(x)); }
    }
    // Lo que estaba deshecho en este archivo ya no se puede rehacer: el archivo ha seguido otro camino.
    const todas = await pedir(t.getAll()); x.vers = discoCuenta(todas, x) + 1;
    for (const c of todas) if (c.archivo === x.id && !c.hecha && !c.caducada) await pedir(t.put({ ...c, caducada: true }));
    await discoPoner(a, v, x, despues);
    const n = await pedir(t.add({ hora, accion, archivo: x.id, nombre: x.nombre || nombreViejo, antes, despues, hecha: true, caducada: false, ver: x.vers, firma: firmaDe(), de }));
    return { id: x.id, nombre: x.nombre, n, version: x.version };
  });
}

/* Las tarjetas que caen (o vuelven) junto con la n. */
function discoArrastra(tarjetas, n) {
  const c = tarjetas.find(x => x.n === n);
  if (!c || c.caducada) return [];
  return tarjetas.filter(x => x.archivo === c.archivo && !x.caducada && x.hecha === c.hecha && (c.hecha ? x.n >= n : x.n <= n));
}

/* Deshace la tarjeta n si esta hecha, o la rehace si esta deshecha, con las que arrastra. */
const discoGirar = n => discoTodo("readwrite", async (a, v, t) => {
  const van = discoArrastra(await pedir(t.getAll()), n);
  if (!van.length) throw new Error("NO_SE_PUEDE");
  const c = van.find(x => x.n === n), x = await pedir(a.get(c.archivo)), queda = c.hecha ? c.antes : c.despues;
  if (queda !== null) {
    const w = await pedir(v.get(queda)), libre = discoNombreLibre(await pedir(a.getAll()), w.nombre, x.id);
    if (libre !== w.nombre) await pedir(v.put({ ...w, nombre: libre }));
  }
  await discoPoner(a, v, x, queda);
  for (const y of van) await pedir(t.put({ ...y, hecha: !c.hecha }));
  return van.map(y => y.n);
});

/* Tira para siempre lo que ya no esta a la vista: versiones viejas, borrados, deshechos y sus partidas. */
const discoVaciar = () => discoTodo("readwrite", async (a, v, t, g, s) => {
  const usadas = new Set(), tarjetas = await pedir(t.getAll());
  for (const x of await pedir(a.getAll())) {
    if (x.version === null) { await pedir(a.delete(x.id)); continue; }
    usadas.add(x.version); x.vers = discoCuenta(tarjetas, x);
    const c = tarjetas.find(y => y.despues === x.version); if (c) { x.n = c.n; x.ver = c.ver || tarjetas.filter(y => y.archivo === x.id && y.n <= c.n).length; }
    await pedir(a.put(x));
  }
  let tirado = 0;
  for (const w of await pedir(v.getAll())) if (!usadas.has(w.v)) { tirado += w.peso; await pedir(v.delete(w.v)); }
  const quedan = new Set(await pedir(a.getAllKeys()));
  for (const id of await pedir(g.getAllKeys())) if (!quedan.has(id)) await pedir(g.delete(id));
  for (const k of await pedir(s.getAllKeys())) if (!quedan.has(k[0])) await pedir(s.delete(k));
  await pedir(t.clear());
  return tirado;
});
/* Cuanto ocupa todo, tambien lo que no se ve. */
const discoOcupa = () => discoTodo("readonly", async (a, v, t, g, s) => {
  let vivo = 0, total = 0; const u = new Set((await pedir(a.getAll())).map(x => x.version));
  await new Promise((si, no) => { const r = v.openCursor(); r.onerror = () => no(r.error); r.onsuccess = () => { const c = r.result; if (!c) return si(); total += c.value.peso; if (u.has(c.value.v)) vivo += c.value.peso; c.continue(); }; });
  for (const x of await pedir(s.getAll())) { total += x.peso; vivo += x.peso; }
  return { vivo, total };
});
