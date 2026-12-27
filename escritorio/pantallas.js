"use strict";
/* Cada pantalla recibe el panel vacio y lo que venga en la direccion. */
const ICONOS = {
  archivos: ["Archivos", "M6 12h13l4 5h19v21H6z"], escribir: ["Escribir", "M10 38l2-9L32 9l7 7-20 20zM28 13l7 7"],
  montar: ["Montar", "M8 8h14v14H8zM26 8h14v14H26zM8 26h14v14H8zM33 27v12M27 33h12"],
  sistema: ["Sistema", "M6 13h17M31 13h11M27 9v8M6 24h7M21 24h21M17 20v8M6 35h21M35 35h7M31 31v8"] };
/* Los extras se encienden en Sistema. Lo ultimo son los archivos que necesita cada uno, por orden. */
const EXTRAS = {
  navegar: ["Navegar web", "M24 6a18 18 0 1 0 0 36 18 18 0 0 0 0-36M6 24h36M24 6c-7 5-7 31 0 36M24 6c7 5 7 31 0 36", ["Readability.js", "traductor.js", "rss_m4w.js", "extras.js"]],
  periodico: ["Periódico", "M6 10h30v28H10a4 4 0 0 1-4-4zM36 18h6v16a4 4 0 0 1-4 4M12 17h18M12 24h8M12 30h8M25 24h5v6h-5z", ["traductor.js", "rss_m4w.js", "extras.js"]],
  medios: ["Audio y vídeo", "M6 9h36v25H6zM20 15l10 6.500-10 6.500zM16 41h16", ["extras.js"]] };
let vuelta = 0;                                              // cambia al cambiar de pantalla: lo que llega tarde se tira
const PANTALLAS = {};

/* El inicio cabe entero en la pantalla: iconos arriba (o a la izquierda si hay ancho) y la cola en el resto. */
PANTALLAS.inicio = async panel => {
  const v = vuelta, caja = crea("div.iconos"), icono = (nombre, dibujo, ir) => crea("button.icono", { onclick: ir }, dibujo, crea("span", {}, nombre));
  for (const [k, [nombre, d]] of Object.entries(ICONOS)) if (k !== "sistema") caja.append(icono(nombre, trazo(d), () => ve(k))); // Sistema va arriba, en la barra
  const l = await discoLista(), pr = l.filter(seAbre), t = (await discoTarjetas()).reverse(), fichas = await discoFichas(); if (v !== vuelta) return;
  document.body.classList.add("casa");
  const ex = extrasPuestos().map(k => icono(EXTRAS[k][0], ficha(null, trazo(EXTRAS[k][1])), () => ve(k)));
  panel.append(crea("div.lanzador", {}, pr.length || ex.length ? crea("div.suyos", { role: "group", "aria-label": "Tus programas" }, ...ex, ...pr.map(x => icono(x.nombre.replace(/\.html?$/i, ""), iconoPrograma(x), () => ve("programa", x.id)))) : "", caja),
    crea("section.trabajo", {}, crea("div.cabeza", {}, crea("h2", {}, t.length || !l.length ? "Cola" : "Tus archivos"),
        t.length || l.length ? crea("button", { "aria-label": t.length ? "Ver toda la cola" : "Ver todos los archivos", onclick: () => ve(t.length ? "cola" : "archivos") }, "Ver todo") : ""),
      t.length ? listaCola(t, fichas) : l.length ? listaArchivos(l.slice(0, 40)) : crea("p.nota", {}, "Aquí irá saliendo todo lo que hagas, para leerlo o deshacerlo.")));
  if (APARATO.tele) { document.documentElement.classList.add("con-mando"); panel.querySelector(".icono").focus(); } // con el mando se empieza por lo primero
  iconosMira(v).catch(() => {});
};

const CLASES = { texto: "Texto", m4w: "M4 de internet", imagen: "Imagen", video: "Vídeo", paquete: "Paquete", programa: "Programa" };
const TIPOS = { Todo: () => true, Programas: x => seAbre(x), Textos: x => tipoDe(x) === "nota" && !esWeb(x.nombre), M4: x => tipoDe(x) === "m4", Internet: x => tipoDe(x) === "m4w", Mensajes: x => tipoDe(x) === "m4c", Secretos: x => tipoDe(x) === "m4s", Fotos: x => x.clase === "imagen", "Vídeos": x => x.clase === "video", Paquetes: x => x.clase === "paquete" };
const claseEn = x => ["m4", "m4c", "m4s"].includes(tipoDe(x)) ? EDITA[tipoDe(x)][0] : CLASES[x.clase];
const listaArchivos = (l, trozos, adonde) => crea("ul.lista", {}, ...l.map(x => crea("li", {}, crea("button.que", { onclick: () => ve(adonde || "ver", x.id) }, crea("b", {}, x.nombre), crea("span", {}, claseEn(x) + " · " + pesoEn(x.peso) + " · " + horaEn(x.hora)), trozos && trozos.get(x.id) ? crea("span", {}, trozos.get(x.id)) : ""))));

/* Los botones para ver solo un tipo de archivo: el que esta puesto y los que tienen algo. */
const filaTipos = (l, tipo, alTocar) => crea("div.fila", { role: "group", "aria-label": "Tipo de archivo" }, ...Object.keys(TIPOS).filter(t => t === tipo || l.some(TIPOS[t])).map(t => crea("button", { "aria-pressed": String(t === tipo), onclick: e => alTocar(t, e.currentTarget) }, t)));

PANTALLAS.archivos = async (panel, tipo) => {
  tipo = Object.hasOwn(TIPOS, tipo) ? tipo : "Todo";
  const todos = await discoLista(), l = todos.filter(TIPOS[tipo]), sitio = crea("div"), v = vuelta;
  let textos = null, turno = 0, reloj;                      // los textos se leen una vez, al empezar a buscar
  const pinta = async q => {
    const t = ++turno, trozos = new Map(); let s = l;
    if (q.trim()) { textos = textos || [...await discoTextos(), ...await textosDePaquetes(todos)]; if (t !== turno) return;
      s = buscarM4w(textos, q).map(r => { trozos.set(r.id, r.trozo); return l.find(x => x.id === r.id); }).filter(Boolean); }
    sitio.replaceChildren(s.length ? listaArchivos(s, trozos) : crea("p.nota", {}, q.trim() ? "No hay nada con esas palabras." : todos.length ? "No hay nada de este tipo." : "Todavía no hay archivos. Escribe uno o trae uno de este aparato."));
  };
  panel.append(crea("div.fila", {}, crea("button.si", { onclick: () => ve("escribir") }, "Escribir uno nuevo"), botonTraer("Traer de este aparato"), todos.length > 1 ? crea("button", { onclick: () => ve("agrupar") }, "Agrupar") : ""), carpetaNota(),
    todos.length > 1 ? filaTipos(todos, tipo, t => ve("archivos", t)) : "",
    l.length > 1 ? crea("input", { type: "search", placeholder: "Buscar en tus archivos", "aria-label": "Buscar en tus archivos", oninput: e => { clearTimeout(reloj); reloj = setTimeout(() => pinta(e.target.value).catch(x => avisa(falloEn(x))), 200); } }) : "", sitio);
  pinta("");
};
/* Un boton que trae archivos del aparato, uno o varios, y dice que ha pasado. */
function botonTraer(texto) {
  const v = vuelta, entra = crea("input", { type: "file", hidden: true, multiple: true, onchange: async () => {
    const lista = [...entra.files]; entra.value = ""; if (!lista.length) return;
    const m4 = []; let n = 0, dice = "", mal = "";
    avisa("Trayendo…");
    for (const a of lista) try { const r = await traerArchivo(a, m4); if (typeof r === "string") dice = r; else if (r) n++; } catch (e) { mal = a.name + ": " + falloEn(e); }
    if (m4.length) try { dice = diceMetidos(await meterMensajes(m4)); } catch (e) { mal = falloEn(e); }
    avisa([n ? n === 1 ? "Archivo guardado." : n + " archivos guardados." : "", dice, mal].filter(Boolean).join(" ")); if (v === vuelta) pantalla(); } });
  return crea("span", {}, crea("button", { onclick: () => entra.click() }, texto), entra);
}
/* Los mensajes .m4 se apuntan en m4 para meterlos juntos. Las copias y los ZIP se abren aqui mismo. */
async function traerArchivo(a, m4) {
  let nombre = nombreArchivo(a.name);
  if (esPaquete(nombre)) return traerPaquete(a, nombre);
  if (a.type.startsWith("image/") && a.type !== "image/svg+xml") { const b = await fotoReducida(a); return discoHacer("CREAR", null, { nombre: nombre.replace(/\.\w+$/, "") + ".jpg", clase: "imagen", datos: b }); }
  if (a.type.startsWith("video/")) { if (a.size > MAX_VIDEO) throw new ErrorRed("PESA_MUCHO"); return discoHacer("CREAR", null, { nombre, clase: "video", datos: new Blob([await a.arrayBuffer()], { type: a.type }) }); }
  if (/\.zip$/i.test(nombre)) return traerZip(a, m4);
  if (a.size > (/\.m4$/i.test(nombre) ? 60000000 : 20000000)) throw new ErrorRed("PESA_MUCHO");
  let t; try { t = deTexto(await a.arrayBuffer()); } catch { t = "\0"; }
  if (t.includes("\0")) throw new Error("NO_TEXTO");
  const suyo = m4Tipo(t); if (suyo !== "nota" && extM4(nombre) !== suyo) nombre = nombre.replace(/(\.m4[wcs]?)?\.(txt|bin|html?)$|\.m4[wcs]?$/i, "") + "." + suyo; // al mandarlos, muchas aplicaciones les cambian el final
  if (/\.m4$/i.test(nombre)) { if (esCopia(t)) return diceCopia(await copiaMeter(t)); m4.push({ nombre, texto: t }); return null; }
  return discoHacer("CREAR", null, { nombre, clase: /\.m4w$/i.test(nombre) ? "m4w" : "texto", datos: t });
}
const nombreArchivo = t => t.split("/").pop().replace(/[\/\\:|\]\[]/g, " ").trim() || "archivo";
const MIME_DE = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", ico: "image/x-icon" };
async function traerZip(zip, m4) {
  const z = await zipLeer(zip), rutas = [...z.keys()].filter(r => !/(^|\/)(__MACOSX|\.)/.test(r));
  if (z.has("copia.m4")) { const t = deTexto(await (await z.get("copia.m4")()).arrayBuffer()); if (esCopia(t)) return diceCopia(await copiaMeter(t, z)); }
  const mime = r => MIME_DE[r.split(".").pop().toLowerCase()] || "", entrada = progEntrada(rutas.map(nombreArchivo));
  if (entrada && !rutas.some(r => /\.m4$/i.test(r))) {        // una web entera: se instala como un programa
    const archivos = {}; let peso = 0;
    for (const r of rutas) { const b = await z.get(r)(), n = nombreArchivo(r); if ((peso += b.size) > 40000000) throw new ErrorRed("PESA_MUCHO"); if (Object.hasOwn(archivos, n)) throw new Error("ZIP_REPETIDO");
      if (mime(r)) archivos[n] = "data:" + mime(r) + ";base64," + await aB64(b); else try { archivos[n] = deTexto(await b.arrayBuffer()); } catch { /* lo que no es texto ni medio no se usa */ } }
    if (typeof archivos[entrada] !== "string") throw new Error("PROGRAMA_ROTO");
    const p = { programa: 1, clave: "", entrada, mensajes: [], archivos }; await progInstalar(p, progTitulo(p)); return "Programa instalado: está en el escritorio.";
  }
  let n = 0; for (const r of rutas) if (await traerArchivo(new File([await z.get(r)()], nombreArchivo(r), { type: mime(r) }), m4)) n++;
  return n ? "Del ZIP: " + n + (n === 1 ? " archivo." : " archivos.") : null;
}

PANTALLAS.ver = async (panel, id, manda) => {
  const v = vuelta, a = await discoLeer(+id); if (v !== vuelta) return;
  if (!a) { panel.append(crea("p", {}, "Ese archivo ya no está. En la cola puedes recuperarlo.")); return; }
  $("titulo").textContent = a.nombre;
  const texto = typeof a.datos === "string", prog = a.clase === "programa" ? paqueteDe(a) : null, sitio = crea("div", { "aria-live": "polite" });
  const blob = () => texto ? new Blob([a.datos], { type: "text/plain" }) : a.datos;
  const abre = seAbre(a), guarda = abre ? await guardadosPeso(a.id) : {}, tipo = tipoDe(a), nuevo = crea("input", { "aria-label": "Nombre nuevo", maxlength: "80", autocomplete: "off" }); nuevo.value = a.nombre;
  const renombra = crea("div.buscar", { hidden: true }, nuevo, crea("button.si", { onclick: intenta(async () => {
    let n = nombreArchivo(nuevo.value); const ext = /\.\w{1,5}$/.exec(a.nombre); if (!prog && ext && !/\.\w{1,5}$/.test(n)) n += ext[0];
    if (n === a.nombre) { renombra.hidden = true; return; }
    if (texto && !prog && nombreMiente(n, a.datos)) { avisa("Ese final de nombre no es de este tipo de archivo."); return; }
    const r = await discoHacer("CAMBIAR", a.id, { nombre: n, clase: a.clase === "texto" || a.clase === "m4w" ? /\.m4w$/i.test(n) ? "m4w" : "texto" : a.clase, datos: a.datos }); avisa("Ahora se llama " + r.nombre + "."); if (v === vuelta) pantalla(); }) }, "Poner"));
  panel.append(crea("div.fila", {}, abre ? crea("button.si", { onclick: () => ve("programa", id) }, "Abrir") : "", tipo === "m4c" ? crea("button.si", { onclick: () => responde(a.datos) }, "Responder") : "", texto && !prog ? crea(abre || tipo === "m4c" ? "button" : "button.si", { onclick: () => ve("escribir", id) }, tipo === "m4s" ? "Abrir con la clave" : "Cambiar") : "",
    crea("button", { onclick: () => { renombra.hidden = !renombra.hidden; if (!renombra.hidden) nuevo.focus(); } }, "Cambiar nombre"), abre ? crea("button", { onclick: () => ve("icono", id) }, "Cambiar icono") : "",
    crea("button", { onclick: intenta(async () => { const t = await sacar(prog ? a.nombre + ".m4x" : a.nombre, prog ? await programaAM4x(a) : blob()); if (t) avisa(t); }) }, "Sacar al aparato"),
    crea("button", { onclick: intenta(() => verEnM4(a)) }, "Ver en M4"), crea("button", { onclick: intenta(() => pasarFuera([a.id], sitio, tipo === "m4c" || tipo === "m4s")) }, tipo === "m4c" || tipo === "m4s" ? "Mandar con un código" : "Pasar a otro aparato"),
    tipo === "m4c" ? crea("button", { onclick: intenta(() => copiaTexto(a.datos)) }, "Copiar") : "",
    tipo === "m4c" && puedeCompartir() ? crea("button", { onclick: intenta(() => comparteCarta(a.datos)) }, "WhatsApp, correo…") : "", tipo === "m4" && claveM4(a.datos) ? crea("button", { onclick: () => ve("montar", claveM4(a.datos)) }, "Ver sus piezas") : "",
    abre && Object.keys(await partidaLeer(a.id)).length ? botonSeguro("Borrar la partida", "¿Seguro? No se recupera", async () => { await partidaPoner(a.id, null); avisa("Partida borrada."); if (v === vuelta) pantalla(); }) : "",
    guarda.cuantos ? botonSeguro("Borrar lo que guarda (" + pesoEn(guarda.peso) + ")", "¿Seguro? No se recupera", async () => { await guardadosBorra(a.id); avisa("Borrado."); if (v === vuelta) pantalla(); }) : "",
    crea("button.no", { onclick: intenta(async () => { await discoHacer("BORRAR", a.id, null); avisa("Borrado. En la cola puedes deshacerlo."); ve("archivos"); }) }, "Borrar")), renombra, sitio);
  if (abre) panel.append(crea("p.nota", {}, prog && prog.mensajes.length ? "Montado aquí con " + prog.mensajes.join(", ") + "." : "Viene de fuera, sin tarjetas M4 revisadas aquí. Se abre en una caja cerrada."));
  if (prog) {
    panel.append(...Object.entries(prog.archivos).map(([n, t]) => desplegable(".hoja", [crea("b", {}, n), crea("span", {}, pesoEn(new Blob([t]).size))], () => [crea("pre", { tabindex: "0" }, t.slice(0, 200000) + (t.length > 200000 ? "\n…" : ""))])));
    return;
  }
  if (a.clase === "m4w") { const er = m4wLeer(a.datos).errores; if (er.length) panel.append(crea("p", {}, "Esta página tiene líneas mal escritas:"), crea("ul.errores", {}, ...er.slice(0, 20).map(e => crea("li", {}, "Línea " + e.linea + ": " + e.aviso)))); }
  if (a.clase === "m4w") panel.append(pintaPagina(m4wLeer(a.datos).pagina, abrirDireccion));
  else if (tipo === "m4c") panel.append(...pintaCarta(a.datos));
  else if (tipo === "m4s") panel.append(crea("p.nota", {}, "Está cerrado. Aquí solo hay letras sin sentido hasta que pongas la clave. Puedes mandarlo a otra persona y decirle la clave por otro camino, por ejemplo en persona. Quien tenga las dos cosas podrá leerlo siempre."));
  else if (texto) panel.append(crea("pre" + (/\.(txt|md)$/i.test(a.nombre) ? ".prosa" : ""), { tabindex: "0" }, a.datos.slice(0, 500000) || "(vacío)", a.datos.length > 500000 ? "\n… (sigue: sácalo al aparato para verlo entero)" : ""));
  else if (a.clase === "paquete") await pintaPaquete(panel, a.datos, a.id);
  else { const u = urlDe(a.datos); panel.append(crea("div.hueco", {}, a.clase === "video" ? crea("video", { controls: true, src: u }) : crea("img", { src: u, alt: a.nombre }), crea("p.nota", {}, pesoEn(a.peso)))); }
  if (manda === "mandar") { history.replaceState(history.state, "", "#/ver/" + id); await pasarFuera([a.id], sitio, true); }
};
