"use strict";
/* La copia ligera es un mensaje M4: una pieza con la lista y una pieza por archivo, sin fotos ni videos.
 * La completa es un ZIP con ese mismo mensaje (copia.m4) y los medios al lado, sin meterlos en memoria.
 * Lo que es texto va tal cual, si no se confunde con las marcas del M4. Lo demas, en base64. */
const CLAVE_COPIA = "COPIA_ESCRITORIO", MAX_COPIA = 40000000;
const esMedio = x => x.clase === "imagen" || x.clase === "video" || x.clase === "paquete"; // lo que se guarda tal cual, sin ser texto
async function aB64(blob) { const r = new FileReader(); return new Promise((si, no) => { r.onload = () => si(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); }); }
function deB64(t) { const s = atob(t.replace(/\s+/g, "")), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b; }
const cabeTalCual = t => t.isWellFormed?.() !== false && !/[\r\uFEFF]/.test(t) && !t.split("\n").some(l => { l = M4.strip(l); return M4.BLOQUES.includes(l) || M4.RE_CIERRE.test(l) || M4.RE_APERTURA.test(l); });

/* La fecha y la hora como las quiere el M4: CET en invierno y CEST en verano. */
/* Un mensaje M4 entero. c: { ID, RESPONDE_A, PROYECTO, CLAVE_PROGRAMA, DE, ORIGEN, ASUNTO, fecha }. Las notas se numeran solas. */
function hazM4(c, notas, codigo) {
  const { fecha, hora } = horaM4(c.fecha || new Date());
  return ["=== ENCABEZADO ===", "ID: " + c.ID, "RESPONDE_A: " + (c.RESPONDE_A || "NINGUNO"), "PROYECTO: " + (c.PROYECTO || "ENTORNO_M4"), "CLAVE_PROGRAMA: " + c.CLAVE_PROGRAMA, "DE: " + (c.DE || firmaDe()), "PARA: TODOS",
    "FECHA: " + fecha, "HORA: " + hora, "ORIGEN: " + (c.ORIGEN || "INICIATIVA_PROPIA"), "ESTADO: PROPUESTA", "ASUNTO: " + c.ASUNTO,
    "=== EXPLICACION ===", ...notas.map((t, i) => "[E-" + String(i + 1).padStart(2, "0") + "] " + t), "=== CODIGO ===", ...codigo, "=== FIN_MENSAJE ===", ""].join("\n");
}
function horaM4(d) {
  const n2 = n => String(n).padStart(2, "0"), verano = d.getTimezoneOffset() < Math.max(new Date(d.getFullYear(), 0, 1).getTimezoneOffset(), new Date(d.getFullYear(), 6, 1).getTimezoneOffset());
  return { fecha: d.getFullYear() + "-" + n2(d.getMonth() + 1) + "-" + n2(d.getDate()), hora: n2(d.getHours()) + ":" + n2(d.getMinutes()) + (verano ? " CEST" : " CET") };
}

/* ids: los archivos que van (null = todos). medios: "fuera", "dentro" (en base64) o "aparte" (para el ZIP).
 * Devuelve { texto, van, fuera, aparte: [{ nombre, datos }] }. */
async function copiaHacer(ids, medios) {
  const l = (await discoLista()).filter(x => !ids || ids.includes(x.id)).reverse(), van = l.filter(x => medios !== "fuera" || !esMedio(x));
  if (!van.length) throw new Error("COPIA_VACIA");
  if (van.reduce((s, x) => s + (medios === "aparte" && esMedio(x) ? 0 : x.peso), 0) > MAX_COPIA) throw new ErrorRed("PESA_MUCHO");
  const lista = [], piezas = [], aparte = [];
  for (const x of van) {
    const a = await discoLeer(x.id); if (!a) continue;
    const txt = typeof a.datos === "string", sirve = txt && cabeTalCual(a.datos), partida = seAbre(a) ? await partidaLeer(a.id) : {};
    if (medios === "aparte" && !txt) { const ruta = "medios/" + (aparte.length + 1) + " " + a.nombre; aparte.push({ nombre: ruta, datos: a.datos }); lista.push({ pieza: 0, ruta, nombre: a.nombre, clase: a.clase, va: "zip", tipo: a.datos.type }); continue; }
    const cuerpo = sirve ? a.datos : (await aB64(txt ? new Blob([a.datos]) : a.datos)).replace(/(.{1000})(?=.)/g, "$1\n");
    lista.push({ pieza: piezas.length + 2, nombre: a.nombre, clase: a.clase, va: sirve ? "texto" : "base64", tipo: txt ? "" : a.datos.type, ...(Object.keys(partida).length ? { partida } : {}) });
    piezas.push(cuerpo);
  }
  const d = new Date(), n2 = n => String(n).padStart(2, "0"), num = n => String(n).padStart(3, "0");
  const abre = (n, a) => "[C-" + num(n) + " | ARCHIVO: " + (nombreLimpio(a) || "archivo") + " | VERSION: 1 | ACCION: CREAR]";
  const texto = hazM4({ ID: "M-JOR-" + [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].map(n2).join(""), CLAVE_PROGRAMA: CLAVE_COPIA, DE: "JORGE", ORIGEN: "ENCARGO_JORGE", ASUNTO: "Copia del Escritorio M4 (" + lista.length + (lista.length === 1 ? " archivo)" : " archivos)"), fecha: d },
    ["Copia hecha por el Escritorio M4. Para recuperarla: Archivos, Traer del aparato.", "C-001 es la lista. Las demas piezas son los archivos, en ese orden. Donde pone base64, el archivo va codificado."],
    [abre(1, "copia_m4.json"), JSON.stringify(lista, null, 1), "[/C-001]", ...piezas.flatMap((c, i) => [abre(i + 2, lista.find(x => x.pieza === i + 2).nombre), c, "[/C-" + num(i + 2) + "]"])]);
  return { texto, van: lista.length, fuera: l.length - van.length, aparte };
}

/* Mete una copia sin pisar nada: lo que ya esta igual se salta y lo demas entra con su tarjeta. */
async function copiaMeter(texto, delZip) {
  const r = M4.leer({ ruta: "copia.m4", datos: M4.codificar(texto) }), piezas = new Map((r.mensaje ? r.mensaje.piezas : []).map(p => [Number(p.num), p.texto]));
  let lista; try { lista = JSON.parse(piezas.get(1)); } catch {}
  if (r.errores.length || r.mensaje.campo("CLAVE_PROGRAMA") !== CLAVE_COPIA || !Array.isArray(lista) || !lista.every(x => x && typeof x.nombre === "string" && Object.hasOwn(CLASES, x.clase) && (x.va === "zip" ? delZip && delZip.has(x.ruta) && esMedio(x) : piezas.has(x.pieza)))) throw new Error("COPIA_ROTA");
  let nuevos = 0, iguales = 0, partidas = 0, otras = 0;
  for (const x of lista) {
    const t = piezas.get(x.pieza), blob = esMedio(x);
    const datos = x.va === "texto" && !blob ? t : blob ? new Blob([x.va === "zip" ? await delZip.get(x.ruta)() : deB64(t)], { type: /^(image|video|application)\/[\w.+-]+$/.test(x.tipo) ? x.tipo : "" }) : new TextDecoder("utf-8", { ignoreBOM: true }).decode(deB64(t));
    const partida = x.partida && typeof x.partida === "object" ? Object.fromEntries(Object.entries(x.partida).filter(([, v]) => typeof v === "string")) : null;
    const nombre = nombreLimpio(x.nombre) || "archivo", ya = await discoPorNombre(nombre);
    if (ya && ya.clase === x.clase && await mismos(ya.datos, datos)) {
      iguales++;
      if (partida) {                                          // el programa ya estaba: su partida entra solo si aqui no hay otra
        const aqui = await partidaLeer(ya.id), k = Object.keys(aqui);
        if (!k.length) { await partidaPoner(ya.id, partida); partidas++; }
        else if (k.length !== Object.keys(partida).length || k.some(c => aqui[c] !== partida[c])) otras++;
      }
      continue;
    }
    const h = await discoHacer("CREAR", null, { nombre, clase: x.clase, datos }); nuevos++;
    if (partida) await partidaPoner(h.id, partida);
  }
  return { nuevos, iguales, partidas, otras };
}
async function mismos(a, b) {
  if (typeof a !== typeof b) return false; if (typeof a === "string") return a === b; if (a.size !== b.size) return false;
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]), p = new Uint8Array(x), q = new Uint8Array(y); return p.every((n, i) => n === q[i]);
}
const esCopia = t => /^CLAVE_PROGRAMA:\s*COPIA_ESCRITORIO\s*$/m.test(t.slice(0, 1000));

/* ---- ZIP: para la copia completa y para traer los que baja Drive ---- */
const TABLA_CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
async function crcDe(blob) {
  let c = 0xFFFFFFFF; for (let i = 0; i < blob.size; i += 4000000) for (const b of new Uint8Array(await blob.slice(i, i + 4000000).arrayBuffer())) c = TABLA_CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
/* Comprime, si el aparato sabe y sale a cuenta. Si no, null. */
async function menguar(blob) { try { const z = await new Response(blob.stream().pipeThrough(new CompressionStream("deflate-raw"))).blob(); return z.size < blob.size ? z : null; } catch { return null; } }
async function zipHacer(lista) {                              // lista: [{ nombre, datos: Blob, comprime }]
  const en = new TextEncoder(), partes = [], indice = []; let sitio = 0;
  const cab = (firma, campos) => { const v = new DataView(new ArrayBuffer(campos.reduce((s, [t]) => s + t, 4))); v.setUint32(0, firma, true); let p = 4; for (const [t, n] of campos) { t === 2 ? v.setUint16(p, n, true) : v.setUint32(p, n, true); p += t; } return v.buffer; };
  for (const a of lista) {
    const c = await crcDe(a.datos), z = a.comprime ? await menguar(a.datos) : null, va = z || a.datos;
    const n = en.encode(a.nombre), t = va.size, comun = [[2, 20], [2, 0x800], [2, z ? 8 : 0], [2, 0], [2, 0x21], [4, c], [4, t], [4, a.datos.size], [2, n.length], [2, 0]];
    if (sitio + t > 4e9) throw new ErrorRed("PESA_MUCHO");
    indice.push(cab(0x02014b50, [[2, 20], ...comun, [2, 0], [2, 0], [2, 0], [4, 0], [4, sitio]]), n); partes.push(cab(0x04034b50, comun), n, va); sitio += 30 + n.length + t;
  }
  const largo = indice.reduce((s, x) => s + x.byteLength, 0);
  return new Blob([...partes, ...indice, cab(0x06054b50, [[2, 0], [2, 0], [2, lista.length], [2, lista.length], [4, largo], [4, sitio], [2, 0]])], { type: "application/zip" });
}
/* Devuelve un Map: ruta -> funcion que da su Blob. Solo lee lo que se le pide. */
async function zipLeer(blob) {
  const trozo = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer()), sale = new Map(), roto = () => new Error("ZIP_ROTO");
  const cola = Math.max(0, blob.size - 65557), v = await trozo(cola, blob.size); let f = v.byteLength - 22;
  while (f >= 0 && v.getUint32(f, true) !== 0x06054b50) f--;
  if (f < 0) throw roto();
  const n = v.getUint16(f + 10, true), ini = v.getUint32(f + 16, true), c = await trozo(ini, ini + v.getUint32(f + 12, true));
  if (n > 5000) throw new ErrorRed("PESA_MUCHO");
  try { for (let i = 0, p = 0; i < n; i++) {
    if (c.getUint32(p, true) !== 0x02014b50) throw roto();
    const marca = c.getUint16(p + 8, true), modo = c.getUint16(p + 10, true), largo = c.getUint32(p + 20, true), total = c.getUint32(p + 24, true), ln = c.getUint16(p + 28, true), sitio = c.getUint32(p + 42, true);
    const nombre = new TextDecoder().decode(new Uint8Array(c.buffer, p + 46, ln)); p += 46 + ln + c.getUint16(p + 30, true) + c.getUint16(p + 32, true);
    if (nombre.endsWith("/")) continue;
    sale.set(nombre, async () => {
      if (marca & 1 || (modo && modo !== 8)) throw roto(); if (total > MAX_VIDEO) throw new ErrorRed("PESA_MUCHO");
      const h = await trozo(sitio, sitio + 30), d = sitio + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = blob.slice(d, d + largo);
      const r = modo ? await new Response(b.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob() : b; if (r.size !== total) throw roto(); return r; });
  } } catch (e) { throw e instanceof RangeError ? roto() : e; }
  return sale;
}

/* ---- Pasar a otro aparato por el Buzon: cifrado aqui, con un codigo de 12 letras y numeros ---- */
const BUZON = "https://buzon.lesvencimos.workers.dev", LETRAS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ", TROZO = 1000000, MAX_TROZOS = 10; // sin 0, 1, I ni O
const codigoLimpio = t => t.toUpperCase().replace(/[^A-Z0-9]/g, "");
async function pasaLlaves(codigo) {
  const en = new TextEncoder(), base = await crypto.subtle.importKey("raw", en.encode(codigo), "PBKDF2", false, ["deriveBits"]);
  const raiz = await crypto.subtle.importKey("raw", await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: en.encode("Escritorio M4 pasar v1"), iterations: 300000 }, base, 256), "HKDF", false, ["deriveBits", "deriveKey"]);
  const h = i => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: en.encode(i) });
  return { llave: await crypto.subtle.deriveKey(h("cifrado"), raiz, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    hueco: async i => [...new Uint8Array(await crypto.subtle.deriveBits(h("hueco " + i), raiz, 256))].map(x => x.toString(16).padStart(2, "0")).join("") };
}
const buzonPide = async (h, o) => { try { return await fetch(BUZON + "/b/" + h, { credentials: "omit", referrerPolicy: "no-referrer", ...o }); } catch { throw new ErrorRed("SIN_RED"); } };
const giraZip = async (blob, C) => new Uint8Array(await new Response(blob.stream().pipeThrough(new C("gzip"))).arrayBuffer());
async function pasaDejar(texto) {
  const p = await giraZip(new Blob([texto]), CompressionStream), n = Math.ceil(p.length / TROZO); if (n > MAX_TROZOS) throw new Error("NO_CABE_PASAR");
  const codigo = [...crypto.getRandomValues(new Uint8Array(12))].map(x => LETRAS[x & 31]).join(""), k = await pasaLlaves(codigo), puestos = [];
  try {
    for (let i = n - 1; i >= 0; i--) {                        // el primero va el ultimo: si esta, estan todos
      const h = await k.hueco(i), iv = crypto.getRandomValues(new Uint8Array(12)), z = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: Uint8Array.of(n, i) }, k.llave, p.subarray(i * TROZO, (i + 1) * TROZO));
      puestos.push(h); const r = await buzonPide(h, { method: "PUT", body: new Blob([Uint8Array.of(77, n, i), iv, z]) }); if (r.status !== 201) throw new ErrorRed("LLENO");
    }
  } catch (e) { for (const h of puestos) buzonPide(h, { method: "DELETE" }).catch(() => {}); throw e; }
  return codigo;
}
async function pasaCoger(codigo) {
  const k = await pasaLlaves(codigo), partes = [], huecos = []; let n = 1;
  for (let i = 0; i < n; i++) {
    const h = await k.hueco(i), r = await buzonPide(h); if (r.status === 404) throw new Error("CODIGO_NADA"); if (!r.ok) throw new ErrorRed("LLENO");
    const b = new Uint8Array(await r.arrayBuffer()); if (b[0] !== 77 || b[2] !== i || b[1] < 1 || b[1] > MAX_TROZOS || (i && b[1] !== n)) throw new Error("COPIA_ROTA");
    n = b[1]; huecos.push(h);
    try { partes.push(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(3, 15), additionalData: Uint8Array.of(n, i) }, k.llave, b.subarray(15))); } catch { throw new Error("COPIA_ROTA"); }
  }
  let t; try { t = deTexto(await giraZip(new Blob(partes), DecompressionStream)); } catch { throw new Error("COPIA_ROTA"); }
  return { texto: t, borra: () => Promise.all(huecos.map(h => buzonPide(h, { method: "DELETE" }))) };
}
