"use strict";
/* La cola y la hoja de cada accion: su mensaje M4 y lo que ha cambiado. Todo sale de las versiones que guarda disco.js. */
const CLAVE_ACCIONES = "ARCHIVOS_ESCRITORIO", ACCIONES = { CREAR: "Crear", CAMBIAR: "Cambiar", BORRAR: "Borrar", DESCARGAR: "Descargar" };
const TOPE_M4 = 60000, CASILLAS = 9000000, TOPE_LINEAS = 3000;

/* ---- Comparar ---- */
const enLineas = t => t === "" ? [] : t.replace(/\n$/, "").split("\n");
/* Devuelve { l: [[signo, linea]], bruto }. bruto: era tan largo que se da el trozo entero por quitado y puesto. */
function comparaLineas(antes, despues) {
  const a = enLineas(antes), b = enLineas(despues), l = []; let i = 0, fa = a.length, fb = b.length;
  while (i < fa && i < fb && a[i] === b[i]) l.push([" ", a[i++]]);
  while (fa > i && fb > i && a[fa - 1] === b[fb - 1]) { fa--; fb--; }
  const n = fa - i, m = fb - i, bruto = n * m > CASILLAS;
  if (bruto || !n || !m) { for (let x = i; x < fa; x++) l.push(["-", a[x]]); for (let y = i; y < fb; y++) l.push(["+", b[y]]); }
  else {
    const w = m + 1, t = new Uint16Array((n + 1) * w);        // t: lineas iguales que quedan desde cada casilla
    for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--) t[x * w + y] = a[i + x] === b[i + y] ? t[(x + 1) * w + y + 1] + 1 : Math.max(t[(x + 1) * w + y], t[x * w + y + 1]);
    let x = 0, y = 0;
    while (x < n || y < m) {
      if (x < n && y < m && a[i + x] === b[i + y]) { l.push([" ", a[i + x]]); x++; y++; }
      else if (x < n && (y === m || t[(x + 1) * w + y] >= t[x * w + y + 1])) l.push(["-", a[i + x++]]);
      else l.push(["+", b[i + y++]]);
    }
  }
  for (let x = fa; x < a.length; x++) l.push([" ", a[x]]);
  return { l, bruto };
}
/* Lo que cambia dentro de una linea: lo de en medio, quitando el principio y el final iguales. */
function marcaLinea(vieja, nueva) {
  const a = Array.from(vieja), b = Array.from(nueva); let i = 0, j = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const parte = x => i + j ? [x.slice(0, i).join(""), x.length - i - j ? crea("mark", {}, x.slice(i, x.length - j).join("")) : "", x.slice(x.length - j).join("")] : [x.join("")];
  return [parte(a), parte(b)];
}
function pintaCambios(l) {
  const caja = crea("div.cambios"), fila = (s, ...t) => crea("div" + (s === "+" ? ".mas" : s === "-" ? ".menos" : ""), {}, crea("span.signo", {}, s === "-" ? "−" : s), crea("span", {}, ...t));
  let puestas = 0;
  for (let i = 0; i < l.length;) {
    let f = i; while (f < l.length && (l[f][0] === " ") === (l[i][0] === " ")) f++;
    if (puestas > TOPE_LINEAS) { caja.append(crea("p.nota", {}, "Sigue. Para verlo entero, saca el código M4 al aparato.")); break; }
    if (l[i][0] === " ") {                                    // tres lineas iguales a cada lado; el resto, plegado
      const de = i ? i + 3 : i, a = f < l.length ? f - 3 : f;
      if (a - de > 1) {
        const medio = l.slice(de, a);
        caja.append(...l.slice(i, de).map(x => fila(" ", x[1])), desplegable("", [medio.length + " líneas iguales"], () => medio.slice(0, TOPE_LINEAS).map(x => fila(" ", x[1]))), ...l.slice(a, f).map(x => fila(" ", x[1])));
      } else caja.append(...l.slice(i, f).map(x => fila(" ", x[1])));
    } else {
      const q = l.slice(i, f).slice(0, TOPE_LINEAS), menos = q.filter(x => x[0] === "-"), mas = q.filter(x => x[0] === "+"); puestas += f - i;
      if (menos.length === mas.length && menos.length <= 200) { const p = menos.map((x, k) => marcaLinea(x[1], mas[k][1])); caja.append(...p.map(x => fila("-", ...x[0])), ...p.map(x => fila("+", ...x[1]))); }
      else caja.append(...q.map(x => fila(x[0], x[1])));
    }
    i = f;
  }
  return caja;
}

/* ---- Una version como archivos: los de un programa, o ella sola. Cada uno: { texto } o { peso, tipo, igual } ---- */
function archivosDe(w) {
  const r = new Map(); if (!w) return r;
  if (typeof w.datos !== "string") return r.set(w.nombre, { peso: w.peso, tipo: w.datos.type || CLASES[w.clase], igual: w.v });
  if (w.clase !== "programa") return r.set(w.nombre, { texto: w.datos });
  for (const [n, t] of Object.entries(paqueteDe(w).archivos)) { const m = /^data:([^;,]*);base64,/.exec(t); r.set(n, m ? { peso: Math.floor((t.length - m[0].length) * 3 / 4), tipo: m[1], igual: t } : { texto: t }); }
  return r;
}

/* ---- El mensaje M4 de una accion ---- */
const verDe = (c, t) => c.ver || t.filter(x => x.archivo === c.archivo && x.n <= c.n).length;
/* Cada aparato tiene su numero, para que dos aparatos no repitan ID. */
function numeroAparato() {
  let n = 0; try { n = +localStorage.getItem("m4-aparato"); } catch {}
  if (!(n >= 1000 && n < 5000)) { n = 1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 4000; try { localStorage.setItem("m4-aparato", String(n)); } catch {} }
  return n;
}
const firmaDe = () => { let f = ""; try { f = localStorage.getItem("m4-firma") || ""; } catch {} return f && M4.esRemitente(f) ? f : "ESCRITORIO"; };
const idAccion = c => "M-" + M4.prefijoDe(c.firma || "ESCRITORIO") + "-" + numeroAparato() + String(c.n).padStart(4, "0");
/* Trozos de menos de 180 lineas y 9000 letras, que juntos dan el texto. Una linea mas larga va sola. */
function enPiezas(texto) {
  const r = []; let q = [], n = 0;
  for (const l of texto.replace(/\n$/, "").split("\n")) { if (q.length && (q.length >= 175 || n + l.length > 8500)) { r.push(q.join("\n")); q = []; n = 0; } q.push(l); n += l.length + 1; }
  r.push(q.join("\n")); return r;
}
async function piezasDe(f) { return cabeTalCual(f.texto) ? enPiezas(f.texto) : enPiezas((await aB64(new Blob([f.texto]))).replace(/(.{1000})(?=.)/g, "$1\n")); }
/* d: { id, responde, firma, hora, ver, titulo, antes, despues } con las dos versiones, o null si no hay. */
async function mensajeAccion(d) {
  const a = archivosDe(d.antes), b = archivosDe(d.despues), pz = [], notas = [], num = n => String(n).padStart(3, "0");
  const pon = (n, archivo, accion, texto, que) => { const x = nombreLimpio(archivo) || "archivo"; notas.push("C-" + num(n) + " | " + x + " | QUE_HACE: " + que + " | ACCION: " + accion + " | MOTIVO: " + d.titulo); pz.push("[C-" + num(n) + " | ARCHIVO: " + x + " | VERSION: " + d.ver + " | ACCION: " + accion + "]", texto, "[/C-" + num(n) + "]"); };
  if (d.antes && d.despues && d.antes.nombre !== d.despues.nombre) notas.push("NOMBRE: Antes se llamaba " + d.antes.nombre + " y ahora " + d.despues.nombre + ".");
  for (const [n, f] of b) {
    if (f.texto === undefined) { notas.push("SIN_CODIGO: " + n + " (" + f.tipo + ", " + f.peso + " bytes) no es texto y su contenido no va en este mensaje."); continue; }
    const viejo = a.get(n), va = viejo && viejo.texto !== undefined ? await piezasDe(viejo) : [], p = await piezasDe(f);
    if (!cabeTalCual(f.texto)) notas.push("CODIFICADO: " + n + " va en base64, porque dentro lleva marcas del M4 o letras especiales.");
    else if (!f.texto.endsWith("\n")) notas.push("FINAL: " + n + " no acaba en salto de linea. Al montarlo se le anade uno.");
    p.forEach((t, i) => pon(i + 1, n, i < va.length ? "REEMPLAZAR" : "CREAR", t, "parte " + (i + 1) + " de " + p.length + " del archivo, como queda"));
    for (let i = p.length; i < va.length; i++) pon(i + 1, n, "ELIMINAR", "", "esta parte ya no hace falta");
  }
  for (const [n, f] of a) if (!b.has(n)) { if (f.texto === undefined) notas.push("QUITADO: " + n + "."); else (await piezasDe(f)).forEach((t, i) => pon(i + 1, n, "ELIMINAR", "", "se quita el archivo " + n)); }
  return hazM4({ ID: d.id, RESPONDE_A: d.responde, CLAVE_PROGRAMA: CLAVE_ACCIONES, DE: d.firma, ASUNTO: d.titulo, fecha: new Date(d.hora) }, ["RESUMEN: " + d.titulo + ". Hecho en el Escritorio M4.", ...notas], pz);
}
async function mensajeDeTarjeta(c, t) {
  const previa = c.antes === null ? null : t.find(x => x.despues === c.antes);
  return mensajeAccion({ id: idAccion(c), responde: previa ? idAccion(previa) : "", firma: c.firma || "ESCRITORIO", hora: c.hora, ver: verDe(c, t), titulo: ACCIONES[c.accion] + " " + c.nombre, antes: await discoVersion(c.antes), despues: await discoVersion(c.despues) });
}

/* ---- Pantallas ---- */
async function copiaTexto(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = crea("textarea", { style: "position:fixed;opacity:0" }); a.value = t; document.body.append(a); a.select(); const bien = document.execCommand("copy"); a.remove(); if (!bien) throw new Error("NO_COPIA"); }
  avisa("Copiado.");
}
function pintaMensaje(texto) {
  const nombre = M4.nombreCorto(M4.leer({ ruta: "accion.m4", datos: M4.codificar(texto) }).mensaje);
  return [crea("div.fila", {}, crea("button", { onclick: intenta(() => copiaTexto(texto)) }, "Copiar"), crea("button", { onclick: intenta(async () => { const r = await sacar(nombre, new Blob([texto], { type: "text/plain" })); if (r) avisa(r); }) }, "Sacar al aparato")),
    texto.length > TOPE_M4 ? crea("p.nota", {}, "Pasa de " + TOPE_M4.toLocaleString("es-ES") + " letras: para dárselo a una IA habría que partirlo.") : "",
    crea("pre.mensaje", { tabindex: "0" }, texto.slice(0, 200000) + (texto.length > 200000 ? "\n… (sigue: sácalo al aparato para verlo entero)" : ""))];
}
/* Ir a otra vista sin apilarla en el historial: Volver sale a donde estabas. */
async function cambiaVista(etiqueta, ...p) { history.replaceState(history.state, "", "#/" + p.map(encodeURIComponent).join("/")); await pantalla(); const b = [...document.querySelectorAll("#panel button")].find(x => x.textContent === etiqueta && !x.disabled); (b || $("titulo")).focus({ preventScroll: true }); }

/* Lo que se dice de un archivo que no se puede comparar por lineas. x es lo de antes e y lo de ahora; puede faltar uno. */
function diceSinTexto(x, y) {
  const dice = f => pesoEn(f.texto === undefined ? f.peso : new Blob([f.texto]).size) + (f.tipo ? ", " + f.tipo : ""), nada = ". No es texto, así que no hay líneas que comparar.";
  if (!x) return "Entra: " + dice(y) + nada;
  if (!y) return "Se quita: " + dice(x) + nada;
  return x.texto === undefined && y.texto === undefined && x.peso === y.peso ? "El contenido es el mismo." : "Antes: " + dice(x) + ". Ahora: " + dice(y) + ".";
}
PANTALLAS.accion = async (panel, n, modo) => {
  const v = vuelta, t = await discoTarjetas(), c = t.find(x => x.n === +n); if (v !== vuelta) return;
  if (!c) { panel.append(crea("p", {}, "Esa acción ya no está en la cola.")); return; }
  const suyas = t.filter(x => x.archivo === c.archivo), i = suyas.indexOf(c), antes = await discoVersion(c.antes), despues = await discoVersion(c.despues), vivo = (await discoLista()).some(x => x.id === c.archivo); if (v !== vuelta) return;
  const otra = (etiqueta, x) => crea("button", { disabled: !x, onclick: () => cambiaVista(etiqueta, "accion", x.n, ...(modo ? [modo] : [])) }, etiqueta);
  $("titulo").textContent = "Acción " + c.n;
  const x = queEs(c, (await discoFichas()).get(c.archivo)), m4 = versionM4(c, x); if (m4) await leeAsuntos([m4]).catch(() => {}); if (v !== vuelta) return; const as = ASUNTOS.get(m4);
  panel.append(crea("div.quien", {}, iconoDeArchivo(x), crea("h2.accion" + (c.hecha ? "" : ".deshecha"), {}, ACCIONES[c.accion] + " " + c.nombre)), as ? crea("p", {}, as.asunto) : "",
    crea("p.nota", {}, horaEn(c.hora) + (c.de ? " · desde la carpeta" : "") + " · versión " + verDe(c, t) + (suyas.length > 1 ? " · acción " + (i + 1) + " de " + suyas.length + " de este archivo" : "") + (c.hecha ? "" : c.caducada ? " · deshecha, ya no vuelve" : " · deshecha")),
    crea("div.fila", {}, otra("Anterior", suyas[i - 1]), otra("Siguiente", suyas[i + 1]), vivo ? crea("button", { onclick: () => ve("ver", c.archivo) }, "Abrir el archivo") : "", c.caducada ? "" : botonGira(c, t)),
    crea("div.fila", { role: "group", "aria-label": "Qué ver" }, crea("button", { "aria-pressed": String(modo !== "m4"), onclick: () => cambiaVista("Qué ha cambiado", "accion", c.n) }, "Qué ha cambiado"), crea("button", { "aria-pressed": String(modo === "m4"), onclick: () => cambiaVista("Código M4", "accion", c.n, "m4") }, "Código M4")));
  if (modo === "m4") { const m = await mensajeDeTarjeta(c, t); if (v === vuelta) panel.append(...pintaMensaje(m)); return; }
  if (antes && despues && antes.nombre !== despues.nombre) panel.append(crea("p", {}, "Antes se llamaba «" + antes.nombre + "» y ahora «" + despues.nombre + "»."));
  const a = archivosDe(antes), b = archivosDe(despues), varios = a.size > 1 || b.size > 1; let iguales = 0;
  const pares = varios ? [...new Set([...b.keys(), ...a.keys()])].map(k => [k, a.get(k), b.get(k)]) : [[c.nombre, [...a.values()][0], [...b.values()][0]]];
  for (const [nombre, x, y] of pares) {
    const tx = x ? x.texto : "", ty = y ? y.texto : "";
    if (x && y && (tx !== undefined ? tx === ty : x.igual === y.igual)) { iguales++; continue; }
    if (varios) panel.append(crea("h2.aparte", {}, nombre));
    if (tx === undefined || ty === undefined) { panel.append(crea("p", {}, diceSinTexto(x, y))); continue; }
    const r = comparaLineas(tx, ty), mas = r.l.filter(q => q[0] === "+").length, menos = r.l.filter(q => q[0] === "-").length, lin = (k, p) => k + (k === 1 ? " línea " + p : " líneas " + p + "s");
    panel.append(crea("p.nota", {}, r.bruto ? "Es muy largo para compararlo línea a línea: sale el trozo entero que ha cambiado." : mas || menos ? [mas && lin(mas, "nueva"), menos && lin(menos, "quitada")].filter(Boolean).join(" y ") + "." : tx === ty ? "Está vacío." : "Solo cambia el salto de línea del final."), mas || menos ? pintaCambios(r.l) : "");
  }
  if (iguales) panel.append(crea("p.nota", {}, varios ? iguales + (iguales === 1 ? " archivo sigue igual." : " archivos siguen iguales.") : "El contenido es el mismo."));
};
/* Un archivo en M4. Si su accion sigue en la cola, es su mismo mensaje; si no, se escribe entero, como esta. */
async function verEnM4(a) { const c = (await discoTarjetas()).find(x => x.despues === a.version); if (c) ve("accion", c.n, "m4"); else ve("m4", a.id); }
PANTALLAS.m4 = async (panel, id) => {
  const v = vuelta, x = (await discoLista()).find(f => f.id === +id), w = x && await discoVersion(x.version); if (v !== vuelta) return;
  if (!w) throw new Error("NO_ESTA");
  const firma = firmaDe(), m = await mensajeAccion({ id: "M-" + M4.prefijoDe(firma) + "-" + (numeroAparato() + 5000) + (x.n ? String(x.n).padStart(4, "0") : "0" + String(x.id).padStart(4, "0")), firma, hora: x.hora, ver: x.ver || 1, titulo: x.nombre + " entero", antes: null, despues: w }); if (v !== vuelta) return;
  $("titulo").textContent = x.nombre;
  panel.append(crea("p.nota", {}, "La cola se vació, así que aquí está el archivo entero, como ha quedado."), ...pintaMensaje(m));
};

/* El boton Deshacer o Rehacer. Si arrastra a otras, primero avisa (elige) y al segundo toque lo hace. */
function botonGira(c, t, elige) {
  const v = vuelta, palabra = c.hecha ? "Deshacer" : "Rehacer"; let listo = false;
  const b = crea("button.girar", { "data-k": "g" + c.n, onclick: intenta(async () => {
    const van = discoArrastra(t, c.n);
    if (van.length > 1 && !listo && !(elige && elige.es(c))) { if (elige) elige.pon(c, van); else { listo = true; b.textContent = palabra + " las " + van.length; } avisa(elige ? "Se iluminan las que van con ella. Toca otra vez para seguir." : "Van con ella las acciones " + van.map(x => x.n).join(", ") + ". Toca otra vez para seguir."); return; }
    const h = await discoGirar(c.n); avisa((c.hecha ? "Deshecho: " : "Rehecho: ") + c.nombre + (h.length === 1 ? "" : ", " + h.length + " acciones") + "."); if (v === vuelta) pantalla(); }) }, elige && elige.es(c) ? palabra + " las " + discoArrastra(t, c.n).length : palabra);
  return b;
}
/* Que es y que le paso a cada archivo de la cola, dicho para reconocerlo de un vistazo. */
const LE_PASO = { CREAR: "Se creó", CAMBIAR: "Se cambió", BORRAR: "Se borró", DESCARGAR: "Se descargó" }, PASO_PROGRAMA = { CREAR: "Se instaló", CAMBIAR: "Se puso al día", BORRAR: "Se quitó" };
const SOBRE = "M6 12h36v24H6zM6 13l18 14 18-14", CANDADO = "M11 21h26v20H11zM16 21v-6a8 8 0 0 1 16 0v6M24 29v5", CAJA = "M7 15l17-8 17 8v18l-17 8-17-8zM7 15l17 8 17-8M24 23v18";
const queEs = (c, x) => ({ id: c.archivo, version: null, clase: "texto", ...x, nombre: c.nombre });
const lePaso = (c, x) => (x.clase === "programa" && PASO_PROGRAMA[c.accion]) || LE_PASO[c.accion];
function iconoDeArchivo(x) {
  if (seAbre(x)) { const s = iconosLee(ICONOS_SUYOS)[x.id]; return iconoPrograma({ ...x, version: x.version === null && s ? s.v : x.version }); }  // borrado, conserva el suyo
  const d = { nota: ICONOS.escribir[1], m4: ICONOS.montar[1], m4w: EXTRAS.navegar[1], m4c: SOBRE, m4s: CANDADO, imagen: DIBUJOS.camara[1], video: EXTRAS.medios[1], paquete: CAJA };
  return ficha(null, trazo(d[tipoDe(x) || x.clase] || ICONOS.archivos[1]));
}
/* El asunto de los mensajes M4: su nombre de archivo no dice de que tratan. Una version no cambia nunca, asi que se lee una vez. */
const ASUNTOS = new Map();
const asuntoDe = t => { const campo = k => (new RegExp("^" + k + ": (.+)$", "m").exec(t.split("=== EXPLICACION ===")[0]) || ["", ""])[1].trim(); return campo("ASUNTO") ? { asunto: campo("ASUNTO"), de: campo("DE"), clave: campo("CLAVE_PROGRAMA") } : null; };
const leeAsuntos = vs => discoTodo("readonly", async (a, v) => { for (const k of vs) if (!ASUNTOS.has(k)) { const w = await pedir(v.get(k)); ASUNTOS.set(k, w && typeof w.datos === "string" ? asuntoDe(w.datos) : null); } });
const versionM4 = (c, x) => tipoDe(x) === "m4" ? c.despues || c.antes : 0;

/* La cola por dias y horas, lo ultimo arriba. Se recuerda que esta abierto mientras el escritorio lo este. */
const PLIEGUES = new Map();
const claveDia = h => new Date(h).toLocaleDateString("sv"), cuantas = n => n + (n === 1 ? " acción" : " acciones");
function nombreDia(h) {
  const d = new Date(h), hoy = new Date(), ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  const f = d.toLocaleDateString("es-ES", { day: "numeric", month: "short", ...(d.getFullYear() === hoy.getFullYear() ? {} : { year: "numeric" }) });
  if (claveDia(h) === claveDia(hoy)) return "Hoy, " + f;
  if (claveDia(h) === claveDia(ayer)) return "Ayer, " + f;
  return d.toLocaleDateString("es-ES", { weekday: "long" }).replace(/^./, x => x.toUpperCase()) + ", " + f;
}
function enGrupos(l, clave) { const r = []; for (const x of l) { const k = clave(x), u = r.at(-1); if (u && u.k === k) u.l.push(x); else r.push({ k, l: [x] }); } return r; }
function listaCola(tarjetas, fichas) {                       // tarjetas: de la ultima a la primera. fichas: las de discoFichas
  const lista = crea("ul.lista"), v = vuelta, es = c => queEs(c, fichas.get(c.archivo)), sale = new Map(tarjetas.filter(c => c.despues !== null).map(c => [c.despues, c.nombre])), iconos = new Map();
  const icono = c => { const k = c.archivo + " " + c.nombre; if (!iconos.has(k)) { const f = iconoDeArchivo(es(c)); if (f.dataset.mira) return f; iconos.set(k, f); } return iconos.get(k).cloneNode(true); };
  const nombre = x => seAbre(x) ? x.nombre.replace(/\.html?$/i, "") : x.nombre;
  const titulo = (c, x) => { const k = versionM4(c, x), a = ASUNTOS.get(k); return crea("b", k ? { "data-m4": String(k) } : {}, a ? a.asunto : nombre(x)); };
  const clase = (c, x) => { const k = versionM4(c, x), a = ASUNTOS.get(k), s = crea("span", k ? { "data-de": String(k) } : {}, a ? diceDe(a) : claseEn(x)); return s; };
  const diceDe = a => "Mensaje M4 de " + a.de + (a.clave ? " para " + a.clave : "");
  const asuntos = async () => { const faltan = [...new Set([...lista.querySelectorAll("[data-m4]")].map(b => +b.dataset.m4))].filter(k => !ASUNTOS.has(k)); if (!faltan.length) return; await leeAsuntos(faltan); if (v !== vuelta) return;
    for (const e of lista.querySelectorAll("[data-m4], [data-de]")) { const a = ASUNTOS.get(+(e.dataset.m4 || e.dataset.de)); if (a) e.textContent = e.dataset.m4 ? a.asunto : diceDe(a); } };
  const antesDe = c => c.antes === null || c.despues === null ? c.nombre : sale.get(c.antes) || c.nombre;       // como se llamaba
  let elegida = 0, caen = new Set();
  const abierto = (k, si) => PLIEGUES.has(k) ? PLIEGUES.get(k) : si;
  const dias = enGrupos(tarjetas, c => claveDia(c.hora)).map((d, i) => ({ ...d, k: "d" + d.k, i, horas: enGrupos(d.l, c => "h" + claveDia(c.hora) + "-" + new Date(c.hora).getHours() + "-" + new Date(c.hora).getTimezoneOffset()).map(h => ({ ...h,
    tandas: enGrupos(h.l, c => [c.archivo, c.accion === "CAMBIAR", c.hecha, c.caducada, antesDe(c) === c.nombre ? "" : c.n].join()).flatMap(g => g.l.length > 2 && g.l[0].accion === "CAMBIAR" ? [{ k: "r" + g.l.at(-1).n, l: g.l }] : g.l.map(c => ({ c }))) })) }));
  const elige = { es: c => elegida === c.n, pon: (c, van) => { elegida = c.n; caen = new Set(van.map(x => x.n));
    for (const d of dias) if (d.l.some(x => caen.has(x.n))) { PLIEGUES.set(d.k, true); for (const h of d.horas) if (h.l.some(x => caen.has(x.n))) { PLIEGUES.set(h.k, true); for (const r of h.tandas) if (r.k && r.l.some(x => caen.has(x.n))) PLIEGUES.set(r.k, true); } }
    pinta("g" + c.n); } };
  const cabeza = (clase, k, si, texto, n, ...delante) => crea("li.grupo" + clase, {}, crea("button", { "data-k": k, "aria-expanded": String(abierto(k, si)), onclick: () => { PLIEGUES.set(k, !abierto(k, si)); pinta(k); } }, ...delante, typeof texto === "string" ? crea("b", {}, texto) : texto, crea("span", {}, n)));
  const tarjeta = c => { const x = es(c), antes = antesDe(c);
    return crea("li.tarjeta" + (c.hecha ? "" : ".deshecha") + (caen.has(c.n) ? ".cae" : ""), {}, icono(c),
    crea("button.que", { "data-k": "q" + c.n, onclick: () => ve("accion", c.n) }, titulo(c, x),
      crea("span.paso", {}, crea("b", {}, antes === c.nombre ? lePaso(c, x) : "Antes se llamaba " + antes), (c.de ? ", desde la carpeta" : "") + (c.hecha ? "" : c.caducada ? " · deshecho, ya no vuelve" : " · deshecho")), clase(c, x),
      crea("span", {}, horaEn(c.hora) + " · n.º ", crea("i.num", {}, String(c.n)))),
    c.caducada ? "" : botonGira(c, tarjetas, elige)); };
  const pinta = foco => {
    const f = [], dos = x => String(x).padStart(2, "0");
    for (const d of dias) {
      f.push(cabeza("", d.k, !d.i, nombreDia(d.l[0].hora), cuantas(d.l.length))); if (!abierto(d.k, !d.i)) continue;
      d.horas.forEach((h, j) => {
        const si = !d.i && !j, hora = dos(new Date(h.l[0].hora).getHours());
        if (d.horas.length > 1) { f.push(cabeza(".hora", h.k, si, "De " + hora + ":00 a " + hora + ":59", cuantas(h.l.length))); if (!abierto(h.k, si)) return; }
        for (const r of h.tandas) if (r.c) f.push(tarjeta(r.c)); else { f.push(cabeza(".tanda", r.k, false, titulo(r.l[0], es(r.l[0])), "Se cambió " + r.l.length + " veces seguidas", icono(r.l[0]))); if (abierto(r.k, false)) f.push(...r.l.map(tarjeta)); }
      });
    }
    const alto = lista.scrollTop; lista.replaceChildren(...f); lista.scrollTop = alto; asuntos().catch(() => {});
    if (foco) { const b = lista.querySelector('[data-k="' + foco + '"]'); if (b) b.focus({ preventScroll: true }); }
  };
  pinta(); return lista;
}
PANTALLAS.cola = async panel => {
  const v = vuelta, t = (await discoTarjetas()).reverse(), fichas = await discoFichas(); if (v !== vuelta) return;
  if (!t.length) panel.append(crea("p.nota", {}, "Aquí irá saliendo todo lo que hagas, para leerlo o deshacerlo."));
  else {
    const guarda = crea("button", { onclick: intenta(async () => {
      const n = await colaEnM4q(); avisa(n === 1 ? "Guardado un día en Archivos, en M4Q." : "Guardados " + n + " días en Archivos, en M4Q."); if (v === vuelta) ve("archivos", "Paquetes"); }) }, "Guardar la cola en M4Q");
    panel.append(crea("p.nota", {}, "Toca una acción para leer su código M4 y ver qué cambió."), carpetaPuesta() ? "" : crea("div.fila", {}, guarda), listaCola(t, fichas)); iconosMira(v).catch(() => {});
  }
  const dias = await carpetaDias(); if (v === vuelta && dias.length) panel.append(crea("h2.aparte", {}, "Días guardados en la carpeta"), crea("ul.lista", {}, ...dias.map(d => crea("li", {}, crea("button.que", { onclick: () => ve("dia", d.ruta) }, crea("b", {}, d.nombre), crea("span", {}, pesoEn(d.peso)))))));
};
