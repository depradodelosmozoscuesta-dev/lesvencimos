"use strict";
/* M4X: varios archivos en uno. M4Q: la cola de un dia. Los dos son un ZIP normal: si se les cambia el nombre a .zip, los abre cualquiera.
 * Lo primero que llevan es indice.m4, un mensaje M4 que dice que hay dentro. Lo que ya viene comprimido no se vuelve a comprimir. */
const esPaquete = n => /\.m4[xq]$/i.test(n), YA_COMPRIMIDO = /\.(jpe?g|png|webp|gif|mp4|webm|mkv|mp3|ogg|m4a|m4x|m4q|zip|apk|woff2?)$/i;
const unaLinea = t => String(t).replace(/\s+/g, " ").trim();
const catorce = d => { const { fecha } = horaM4(d); return fecha.replace(/-/g, "") + [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, "0")).join(""); };

/* tipo: M4X o M4Q. cabeza y cada entrada: campos { NOMBRE: valor }. */
function indiceHacer(tipo, titulo, cabeza, entradas) {
  const d = new Date(), firma = firmaDe(), campos = o => Object.entries(o).filter(([, v]) => v !== "" && v !== undefined && v !== null).map(([k, v]) => k + ": " + (k === "ARCHIVO" ? v : unaLinea(v))).join("\n");
  const pz = enPiezas([campos({ TIPO: tipo, TITULO: titulo, ...cabeza }), ...entradas.map(campos)].join("\n\n")), num = n => String(n).padStart(3, "0");
  return hazM4({ ID: "M-" + M4.prefijoDe(firma) + "-" + catorce(d), CLAVE_PROGRAMA: "INDICE_" + tipo, DE: firma, ASUNTO: "Indice de " + unaLinea(titulo), fecha: d },
    ["RESUMEN: Este archivo es un ZIP normal y esto es la lista de lo que lleva dentro.", "USO: Cambia el nombre a .zip y se abre en cualquier ordenador, sin el Escritorio M4.",
      ...pz.map((t, i) => "C-" + num(i + 1) + " | indice.txt | QUE_HACE: lista de lo que hay, parte " + (i + 1) + " de " + pz.length + " | ACCION: CREAR | MOTIVO: saber que hay sin abrirlo todo")],
    pz.flatMap((t, i) => ["[C-" + num(i + 1) + " | ARCHIVO: indice.txt | VERSION: 1 | ACCION: CREAR]", t, "[/C-" + num(i + 1) + "]"]));
}
/* Devuelve { tipo, titulo, cabeza, entradas, texto, saca(entrada) }. */
async function paqueteLeer(blob) {
  const z = await zipLeer(blob), roto = () => new Error("PAQUETE_ROTO"); if (!z.has("indice.m4")) throw roto();
  const texto = deTexto(await (await z.get("indice.m4")()).arrayBuffer()), r = M4.leer({ ruta: "indice.m4", datos: M4.codificar(texto) }), k = r.mensaje && r.mensaje.campo("CLAVE_PROGRAMA");
  if (r.errores.length || !/^INDICE_M4[XQ]$/.test(k)) throw roto();
  const [cabeza, ...entradas] = r.mensaje.piezas.map(p => p.texto.replace(/\n$/, "")).join("\n").split(/\n{2,}/).map(b => Object.fromEntries(b.split("\n").filter(Boolean).map(l => { const i = l.indexOf(": "); return i < 0 ? [l.replace(/:$/, ""), ""] : [l.slice(0, i), l.slice(i + 2)]; })));
  return { tipo: k.slice(7), titulo: cabeza.TITULO || "", cabeza, entradas, texto, z, async saca(e) {
    const f = z.get("archivos/" + e.ARCHIVO); if (!f) throw roto();
    const b = await f(); if (e.HUELLA && e.HUELLA !== await huellaDe(b)) throw roto(); return b; } };
}
const huellaDe = async b => (await crcDe(b)).toString(16).toUpperCase().padStart(8, "0");

/* ---- M4X ---- lista: [{ nombre, datos: Blob, clase, hora, resumen, tipo }] */
async function m4xHacer(titulo, lista, cabeza = {}) {
  const en = []; for (const a of lista) { if (/\n|\r/.test(a.nombre)) throw new Error("PAQUETE_ROTO"); en.push({ ARCHIVO: a.nombre, CLASE: a.clase, TIPO: a.tipo, PESO: a.datos.size, FECHA: a.hora ? Object.values(horaM4(new Date(a.hora))).join(" ") : "", HUELLA: await huellaDe(a.datos), RESUMEN: (a.resumen || "").slice(0, 200) }); }
  return new Blob([await zipHacer([{ nombre: "indice.m4", datos: new Blob([indiceHacer("M4X", titulo, cabeza, en)]), comprime: true }, ...lista.map(a => ({ nombre: "archivos/" + a.nombre, datos: a.datos, comprime: !YA_COMPRIMIDO.test(a.nombre) }))])], { type: "application/zip" });
}
function resumenDe(a) {
  if (typeof a.datos !== "string" || a.clase === "programa") return "";
  if (a.clase === "m4w") return m4wLeer(a.datos).pagina.titulo || "";
  return (/^ASUNTO:\s*(.+)$/m.exec(a.datos.slice(0, 3000)) || /<title>([^<]+)<\/title>/i.exec(a.datos.slice(0, 5000)) || /^\s*(\S.*)$/m.exec(a.datos.slice(0, 1000)) || ["", ""])[1].slice(0, 120);
}
/* Un programa instalado, como M4X: sus archivos sueltos dentro y lo demas en el indice. */
async function programaAM4x(a) {
  const p = paqueteDe(a);
  return m4xHacer(a.nombre, Object.entries(p.archivos).map(([nombre, t]) => { const m = /^data:([^;,]*);base64,/.exec(t); return { nombre, clase: m ? "medio" : "texto", tipo: m ? m[1] : "", datos: new Blob([m ? deB64(t.slice(m[0].length)) : t]) }; }),
    { CLASE: "PROGRAMA", CLAVE: p.clave, ENTRADA: p.entrada, MENSAJES: p.mensajes.join(", ") });
}
async function programaDeM4x(q) {
  const archivos = {}; for (const e of q.entradas) { const b = await q.saca(e); archivos[e.ARCHIVO] = e.CLASE === "medio" ? "data:" + (e.TIPO || "") + ";base64," + await aB64(b) : new TextDecoder("utf-8", { ignoreBOM: true }).decode(await b.arrayBuffer()); }
  const p = { programa: 1, clave: q.cabeza.CLAVE || "", entrada: q.cabeza.ENTRADA || "", mensajes: (q.cabeza.MENSAJES || "").split(", ").filter(Boolean), archivos };
  if (typeof archivos[p.entrada] !== "string") throw new Error("PROGRAMA_ROTO"); return p;
}
const esPrograma = q => q.tipo === "M4X" && q.cabeza.CLASE === "PROGRAMA";
async function traerPaquete(a, nombre) {
  if (a.size > MAX_COPIA) throw new ErrorRed("PESA_MUCHO");
  const b = new Blob([await a.arrayBuffer()], { type: "application/zip" }), q = await paqueteLeer(b);
  if (esPrograma(q)) return progInstalar(await programaDeM4x(q), nombreLimpio(q.titulo) || "Programa");
  return discoHacer("CREAR", null, { nombre, clase: "paquete", datos: b });
}

/* ---- M4Q ---- mensajes: textos M4 de acciones. deshechas: los ID que se deshicieron. */
async function m4qHacer(dia, mensajes, deshechas = new Set()) {
  const vistos = new Set(), l = [], tomos = []; let tomo = "";
  for (const texto of mensajes) {
    const m = M4.leer({ ruta: "a.m4", datos: M4.codificar(texto) }).mensaje, id = m && m.campo("ID"); if (!id || vistos.has(id)) continue; vistos.add(id);
    if (tomo && tomo.length + texto.length > 5000000) { tomos.push(tomo); tomo = ""; }
    const t = m.campo("ASUNTO"), i = t.indexOf(" "), v = /\| VERSION: (\d+) \|/.exec(texto);
    l.push({ ID: id, FECHA: m.campo("FECHA"), HORA: m.campo("HORA"), ACCION: t.slice(0, i).toUpperCase(), ARCHIVO: t.slice(i + 1), VERSION: v ? v[1] : "", PESO: new Blob([texto]).size, DESHECHA: deshechas.has(id) ? "SI" : "NO", TOMO: "cola_" + String(tomos.length + 1).padStart(2, "0") + ".m4" });
    tomo += texto.endsWith("\n") ? texto : texto + "\n";
  }
  if (!l.length) return null; tomos.push(tomo);
  return zipHacer([{ nombre: "indice.m4", datos: new Blob([indiceHacer("M4Q", "Cola del " + dia, { DIA: dia, ACCIONES: l.length }, l)]), comprime: true }, ...tomos.map((t, i) => ({ nombre: "cola_" + String(i + 1).padStart(2, "0") + ".m4", datos: new Blob([t]), comprime: true }))]);
}
async function m4qMensajes(q) { const r = []; for (const [n, f] of q.z) if (/^cola_\d+\.m4$/.test(n)) r.push(...M4.extraer(deTexto(await (await f()).arrayBuffer()))); return r; }
const deshechasDe = q => new Set(q.entradas.filter(e => e.DESHECHA === "SI").map(e => e.ID));

/* ---- Pantallas ---- */
/* Lo de dentro de un paquete, con un buscador si hay muchos. id: el archivo del escritorio, o null si solo se mira. */
async function pintaPaquete(panel, blob, id) {
  const v = vuelta, q = await paqueteLeer(blob); if (v !== vuelta) return;
  const cola = q.tipo === "M4Q", mira = crea("div", { "aria-live": "polite" }), lista = crea("ul.lista"), clase = e => ({ TEXTO: "texto", M4W: "m4w", IMAGEN: "imagen", VIDEO: "video", PAQUETE: "paquete" })[String(e.CLASE).toUpperCase()] || "texto";
  const datosDe = async e => { const b = await q.saca(e), c = clase(e); return c === "texto" || c === "m4w" ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await b.arrayBuffer()) : new Blob([b], { type: c === "paquete" ? "application/zip" : e.TIPO || MIME_DE[e.ARCHIVO.split(".").pop().toLowerCase()] || "" }); };
  const saca = async e => discoHacer("CREAR", null, { nombre: nombreArchivo(e.ARCHIVO), clase: clase(e), datos: await datosDe(e) });
  const tituloDe = e => cola ? e.ACCION.charAt(0) + e.ACCION.slice(1).toLowerCase() + " " + e.ARCHIVO : e.ARCHIVO;
  let mensajes = null;
  const abre = e => intenta(async () => {
    let c; if (cola) { mensajes = mensajes || await m4qMensajes(q); const m = mensajes.find(t => t.includes("\nID: " + e.ID + "\n")); if (!m) throw new Error("PAQUETE_ROTO"); c = pintaMensaje(m); }
    else { const d = await datosDe(e), k = clase(e); c = [crea("div.fila", {}, crea("button.si", { onclick: intenta(async () => { const r = await saca(e); avisa("Está en Archivos: " + r.nombre); }) }, "Sacar a Archivos")),
      k === "m4w" ? pintaPagina(m4wLeer(d).pagina, abrirDireccion)
        : typeof d === "string" ? crea("pre", { tabindex: "0" }, d.slice(0, 200000) || "(vacío)")
        : k === "imagen" ? crea("div.hueco", {}, crea("img", { src: urlDe(d), alt: e.ARCHIVO }))
        : k === "video" ? crea("div.hueco", {}, crea("video", { controls: true, src: urlDe(d) }))
        : crea("p", {}, "Es otro paquete. Sácalo a Archivos para abrirlo.")]; }
    if (v !== vuelta) return; const t = crea("h2.aparte", { tabindex: "-1" }, tituloDe(e));
    mira.replaceChildren(crea("div.fila", {}, crea("button", { onclick: () => { mira.replaceChildren(); lista.hidden = false; busca.hidden = pocas; } }, "Volver a la lista")), t, ...c); lista.hidden = busca.hidden = true; t.focus({ preventScroll: true }); scrollTo(0, 0); });
  const pinta = t => { const p = t.toLowerCase().trim(), l = q.entradas.filter(e => !p || [e.ARCHIVO, e.RESUMEN, e.ID, e.ACCION].join(" ").toLowerCase().includes(p));
    lista.replaceChildren(...l.slice(0, 1000).map(e => crea("li", {}, crea("button.que", { onclick: abre(e) }, crea("b", {}, tituloDe(e)),
      crea("span", {}, cola ? e.HORA + (e.VERSION ? " · versión " + e.VERSION : "") + (e.DESHECHA === "SI" ? " · deshecha" : "") : [pesoEn(+e.PESO || 0), e.RESUMEN].filter(Boolean).join(" · ")))))); };
  const pocas = q.entradas.length < 9, busca = crea("input", { type: "search", hidden: pocas, placeholder: "Buscar aquí dentro", "aria-label": "Buscar dentro del paquete", oninput: e => pinta(e.target.value) });
  panel.append(crea("p.nota", {}, (cola ? cuantas(q.entradas.length) : q.entradas.length + (q.entradas.length === 1 ? " archivo" : " archivos")) + " en " + pesoEn(blob.size) + ". Es un ZIP normal: con el nombre acabado en .zip lo abre cualquier ordenador."),
    cola || !id ? "" : crea("div.fila", {}, crea("button", { onclick: intenta(async () => { for (const e of q.entradas) await datosDe(e); for (const e of q.entradas) await saca(e); await discoHacer("BORRAR", id, null); avisa("Los archivos vuelven a estar sueltos."); if (v === vuelta) ve("archivos"); }) }, "Desagrupar")), mira, busca, lista);
  pinta("");
}
/* Elegir archivos y juntarlos. */
PANTALLAS.agrupar = async panel => {
  const v = vuelta, l = (await discoLista()).filter(x => x.clase !== "programa"), marcados = new Set(); if (v !== vuelta) return;
  $("titulo").textContent = "Agrupar en M4X";
  if (l.length < 2) { panel.append(crea("p", {}, "Hacen falta al menos dos archivos.")); return; }
  const nombre = crea("input", { id: "paquete", maxlength: "60", autocomplete: "off", placeholder: "Por ejemplo, juego de Rivendel" }), cuenta = crea("p.nota", { "aria-live": "polite" }), lista = crea("ul.lista"); let tipo = "Todo", quita = true;
  const dice = () => { const s = l.filter(x => marcados.has(x.id)); cuenta.textContent = s.length ? s.length + (s.length === 1 ? " marcado, " : " marcados, ") + pesoEn(s.reduce((n, x) => n + x.peso, 0)) : "Toca los que quieras juntar."; bHacer.disabled = s.length < 2; };
  const fila = x => {
    const b = crea("button.que.marca", { "aria-pressed": String(marcados.has(x.id)), onclick: () => { marcados.has(x.id) ? marcados.delete(x.id) : marcados.add(x.id); b.setAttribute("aria-pressed", String(marcados.has(x.id))); dice(); } }, crea("b", {}, x.nombre), crea("span", {}, pesoEn(x.peso)));
    return crea("li", {}, b);
  };
  const pinta = () => lista.replaceChildren(...l.filter(TIPOS[tipo]).map(fila));
  const bQuita = crea("button", { "aria-pressed": "true", onclick: () => { quita = !quita; bQuita.setAttribute("aria-pressed", String(quita)); bQuita.textContent = quita ? "Quitar los sueltos: sí" : "Quitar los sueltos: no"; } }, "Quitar los sueltos: sí");
  const bHacer = crea("button.si", { onclick: intenta(async () => {
    const s = l.filter(x => marcados.has(x.id)), t = nombreLimpio(nombre.value) || "paquete"; if (s.reduce((n, x) => n + x.peso, 0) > MAX_COPIA) throw new ErrorRed("PESA_MUCHO");
    const van = []; for (const x of s) { const a = await discoLeer(x.id); if (a) van.push({ nombre: a.nombre, clase: a.clase, tipo: typeof a.datos === "string" ? "" : a.datos.type, hora: a.hora, resumen: resumenDe(a), datos: new Blob([a.datos]) }); }
    const b = await m4xHacer(t, van); await paqueteLeer(b); const r = await discoHacer("CREAR", null, { nombre: t + ".m4x", clase: "paquete", datos: b });
    if (quita) for (const x of s) await discoHacer("BORRAR", x.id, null);
    avisa("Hecho: " + r.nombre + ", " + pesoEn(b.size) + "."); if (v === vuelta) { history.replaceState(history.state, "", "#/ver/" + r.id); pantalla(); } }) }, "Agrupar");
  const tipos = filaTipos(l, tipo, (t, boton) => { tipo = t; for (const b of tipos.children) b.setAttribute("aria-pressed", String(b === boton)); pinta(); });
  panel.append(crea("label", { for: "paquete" }, "Nombre del paquete"), nombre, crea("div.fila", {}, bHacer, bQuita, crea("button", { onclick: () => { for (const x of l.filter(TIPOS[tipo])) marcados.add(x.id); pinta(); dice(); } }, "Marcar todos")), cuenta, tipos, lista);
  pinta(); dice();
};
/* Un M4Q por cada dia de la cola, como archivos del escritorio. */
async function colaEnM4q() {
  const t = await discoTarjetas(), dias = new Map(); let n = 0; for (const c of t) { const d = claveDia(c.hora); dias.set(d, [...(dias.get(d) || []), c]); }
  for (const [d, l] of dias) {
    const nombre = "cola " + d + ".m4q", ya = (await discoLista()).find(x => x.nombre === nombre), textos = [], mal = new Set(l.filter(c => !c.hecha).map(idAccion));
    if (ya) { const q = await paqueteLeer((await discoLeer(ya.id)).datos); textos.push(...await m4qMensajes(q)); const ahora = new Set(l.map(idAccion)); for (const id of deshechasDe(q)) if (!ahora.has(id)) mal.add(id); } // lo de antes de vaciar la cola no se pierde
    for (const c of l) textos.push(await mensajeDeTarjeta(c, t));
    const b = new Blob([await m4qHacer(d, textos, mal)], { type: "application/zip" });
    await discoHacer(ya ? "CAMBIAR" : "CREAR", ya ? ya.id : null, { nombre, clase: "paquete", datos: b }); n++;
  }
  return n;
}
/* Los indices de los paquetes, para que Buscar tambien mire dentro sin sacarlo todo. */
async function textosDePaquetes(l) {
  const r = []; for (const x of l) if (x.clase === "paquete") try { const q = await paqueteLeer((await discoLeer(x.id)).datos); r.push({ id: x.id, nombre: x.nombre, texto: q.entradas.map(e => [e.ACCION, e.ARCHIVO, e.RESUMEN].filter(Boolean).join(". ")).join("\n") }); } catch { /* uno roto no estropea la busqueda */ }
  return r;
}
