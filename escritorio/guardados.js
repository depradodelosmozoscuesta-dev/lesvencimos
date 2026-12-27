"use strict";
/* Los archivos que guarda un programa para la proxima vez: canciones, fotos, audios. Cada programa ve solo los suyos.
 * Dentro del marco se piden con window.M4Archivos (programas.js); aqui se atienden y se guardan enteros en el disco del escritorio. */
const TOPE_GUARDADO = 200000000, TOPE_GUARDADOS = 4000000000, TOPE_CUANTOS = 5000;
const deEse = id => IDBKeyRange.bound([id, ""], [id, "\uffff"]);
async function guardadosTodo(modo, hacer) {
  const bd = await discoAbrir(), t = bd.transaction("guardados", modo), acaba = new Promise((si, no) => { t.oncomplete = si; t.onabort = () => no(t.error || new Error("NO_GUARDADO")); });
  acaba.catch(() => {}); let sale; try { sale = await hacer(t.objectStore("guardados")); } catch (e) { try { t.abort(); } catch {} throw e; }
  await acaba; return sale;
}
const nombreGuardado = n => { if (typeof n !== "string" || !n || n.length > 200) throw new Error("NOMBRE_MALO"); return n; };
const notaGuardada = n => { if (n === undefined) return ""; if (typeof n !== "string" || n.length > 4000) throw new Error("NOTA_MALA"); return n; };
const GUARDADOS = {
  lista: id => guardadosTodo("readonly", async s => (await pedir(s.getAll(deEse(id)))).sort((a, b) => a.hora - b.hora || a.orden - b.orden).map(({ nombre, peso, tipo, hora, nota }) => ({ nombre, peso, tipo, hora, nota }))),
  lee: (id, nombre) => guardadosTodo("readonly", async s => { const x = await pedir(s.get([id, nombreGuardado(nombre)])); return x ? x.datos : null; }),
  guarda: (id, nombre, datos, nota) => {
    nombreGuardado(nombre); nota = notaGuardada(nota); if (!(datos instanceof Blob)) throw new Error("NO_ES_ARCHIVO"); if (datos.size > TOPE_GUARDADO) throw new Error("PESA_MUCHO");
    return guardadosTodo("readwrite", async s => {
      const l = await pedir(s.getAll(deEse(id))), ya = l.find(x => x.nombre === nombre), otros = l.reduce((n, x) => n + (x === ya ? 0 : x.peso), 0); if (otros + datos.size > TOPE_GUARDADOS || (!ya && l.length >= TOPE_CUANTOS)) throw new Error("NO_CABE");
      await pedir(s.put({ id, nombre, datos, peso: datos.size, tipo: datos.type, hora: ya ? ya.hora : Date.now(), orden: ya ? ya.orden : l.reduce((n, x) => Math.max(n, x.orden), 0) + 1, nota })); return true; });
  },
  apunta: (id, nombre, nota) => { nota = notaGuardada(nota); return guardadosTodo("readwrite", async s => { const x = await pedir(s.get([id, nombreGuardado(nombre)])); if (!x) return false; await pedir(s.put({ ...x, nota })); return true; }); },
  borra: (id, nombre) => guardadosTodo("readwrite", async s => { await pedir(s.delete([id, nombreGuardado(nombre)])); return true; })
};
/* m: { n, que, con }. Se contesta al mismo marco que lo ha pedido, con el resultado o el fallo. */
async function guardadosAtiende(x, m) {
  const marco = x.marco.contentWindow.frames[0], r = { n: m.n };
  try { if (!Object.hasOwn(GUARDADOS, m.que) || !Array.isArray(m.con)) throw new Error("NO_EXISTE"); r.da = await GUARDADOS[m.que](x.id, ...m.con.slice(0, 3)); }
  catch (e) { r.fallo = e.name === "QuotaExceededError" ? "NO_CABE" : /^[A-Z_]+$/.test(e.message) ? e.message : "NO_GUARDADO"; }
  if (marco && x.marco.contentWindow.frames[0] === marco) marco.postMessage({ m4: { cajon: r } }, "*");
}
/* Lo que ocupan los archivos de un programa, para ensenarlo y poder borrarlos. */
const guardadosPeso = async id => { const l = await GUARDADOS.lista(id); return { cuantos: l.length, peso: l.reduce((n, x) => n + x.peso, 0) }; };
const guardadosBorra = id => guardadosTodo("readwrite", s => pedir(s.delete(deEse(id))));
