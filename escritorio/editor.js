"use strict";
/* Escribir: elegir uno de los cinco tipos de tipos.js, empezar uno nuevo o abrir uno, y su editor. */
const EDITA = {                                              // nombre, para que es, boton de nuevo, nombre de archivo al empezar
  nota: ["Nota", "Texto normal, como en una libreta.", "Nueva", "nota.txt"],
  m4: ["M4", "Un mensaje con su explicación y su código, para hacer programas.", "Nuevo", "mensaje.m4"],
  m4w: ["M4 de internet", "Una página con textos, fotos, vídeos y enlaces.", "Nuevo", "pagina.m4w"],
  m4c: ["M4 de comunicaciones", "Un mensaje para alguien, como un WhatsApp o un correo.", "Nuevo", "mensaje.m4c"],
  m4s: ["M4 secreto", "Un texto cerrado con una clave. Sin ella no lo lee nadie.", "Nuevo", "secreto.m4s"] };
const extM4 = n => (/\.(m4[wcs]?)$/i.exec(n) || ["", ""])[1].toLowerCase();
const tipoDe = x => x.clase === "m4w" ? "m4w" : x.clase === "texto" ? extM4(x.nombre) || "nota" : "";
/* Un nombre no puede prometer lo que el archivo no es: una nota llamada .m4s pareceria cerrada sin estarlo. */
const nombreMiente = (nombre, texto) => { const e = extM4(nombre), t = m4Tipo(texto); return e !== t && (["m4", "m4c", "m4s"].includes(e) || t === "m4s"); };
const claveBorrador = q => "m4-borrador-" + q;
const borradorDe = q => { try { return JSON.parse(localStorage.getItem(claveBorrador(q))) || (q === "nuevo-nota" ? JSON.parse(localStorage.getItem("m4-borrador-nuevo")) : null); } catch { return null; } };
const borradorQuita = q => { localStorage.removeItem(claveBorrador(q)); if (q === "nuevo-nota") localStorage.removeItem("m4-borrador-nuevo"); };
/* Un secreto a medias no se escribe en ningun sitio: solo esta aqui mientras el escritorio siga abierto. */
const SECRETOS = new Map();
const hayBorrador = q => q === "nuevo-m4s" ? SECRETOS.has(q) : !!borradorDe(q);

PANTALLAS.escribir = async (panel, que, tipo) => {
  if (!que) return eligeTipo(panel);
  if (que === "tipo" && Object.hasOwn(EDITA, tipo)) return listaTipo(panel, tipo);
  if (que === "nuevo" && Object.hasOwn(EDITA, tipo)) return editor(panel, tipo, null);
  const v = vuelta, a = await discoLeer(+que), t = a && tipoDe(a); if (v !== vuelta) return;
  if (!t) throw new Error("NO_ESTA");
  return editor(panel, t, a);
};

function eligeTipo(panel) {
  panel.append(crea("p.nota", {}, "Toca un tipo para abrir uno que ya tengas."), crea("ul.lista", {}, ...Object.entries(EDITA).map(([t, [nombre, para, nuevo]]) => { const sigue = hayBorrador("nuevo-" + t);
    return crea("li.tipo", {}, crea("button.que", { onclick: () => ve("escribir", "tipo", t) }, crea("b", {}, nombre), crea("span", {}, sigue ? "Tienes uno a medias, sin guardar." : para)),
      crea("button", { "aria-label": (sigue ? "Seguir con: " : nuevo + ": ") + nombre, onclick: () => ve("escribir", "nuevo", t) }, sigue ? "Seguir" : nuevo)); })));
}

async function listaTipo(panel, tipo) {
  const v = vuelta, l = (await discoLista()).filter(x => tipoDe(x) === tipo), [nombre, , nuevo] = EDITA[tipo]; if (v !== vuelta) return;
  $("titulo").textContent = nombre;
  const entra = crea("input", { type: "file", hidden: true, "aria-label": "Archivo de este aparato", onchange: intenta(async () => {
    const f = entra.files[0]; entra.value = ""; if (!f) return;
    const m4 = []; let r = await traerArchivo(f, m4);
    if (m4.length) { avisa(diceMetidos(await meterMensajes(m4))); const h = M4.hashTexto(m4[0].texto), e = (await mensajesM4()).find(x => M4.hashTexto(M4.decodificar(x.datos)) === h); r = e && { id: e.id }; }
    if (typeof r === "string") avisa(r); if (v !== vuelta) return;
    if (!r || typeof r === "string") { pantalla(); return; }
    const x = (await discoLista()).find(q => q.id === r.id), t = x && tipoDe(x);
    if (t && t !== tipo) avisa("Ese archivo es de otro tipo: " + EDITA[t][0] + "."); ve(t === "m4s" ? "escribir" : "ver", r.id); }) });
  panel.append(crea("div.fila", {}, crea("button.si", { onclick: () => ve("escribir", "nuevo", tipo) }, hayBorrador("nuevo-" + tipo) ? "Seguir con el que está a medias" : nuevo), crea("button", { onclick: () => entra.click() }, "Abrir uno de este aparato"), entra),
    tipo === "m4c" ? crea("div", {}, crea("h2.aparte", {}, "¿Te han dado un código?"), ...cajaRecoger()) : "",
    l.length ? crea("h2.aparte", {}, "Los que tienes") : "", l.length ? listaArchivos(l, null, tipo === "m4s" ? "escribir" : "ver") : crea("p.nota", {}, "Todavía no tienes ninguno."));
}

/* ---- Piezas que comparten los editores ---- */
const campo = (id, etiqueta, valor, mas) => { const e = crea(mas && mas.largo ? "textarea" : "input", { id, autocomplete: "off", maxlength: "200", ...(mas || {}) }); if (mas && mas.largo) e.removeAttribute("maxlength"); e.value = valor || ""; return [crea("label", { for: id }, etiqueta), e]; };
const listaErrores = l => crea("ul.errores", {}, ...l.slice(0, 20).map(t => crea("li", {}, t)));
const erroresEnLinea = l => l.map(e => "Línea " + e.linea + ": " + e.aviso);
function editor(panel, tipo, a) {
  $("titulo").textContent = a ? a.nombre : EDITA[tipo][0];
  return (tipo === "m4c" ? editaCarta : tipo === "m4s" ? editaSecreto : editaTexto)(panel, tipo, a);
}
async function guardaTexto(a, nombre, datos, quita) {
  const r = await discoHacer(a ? "CAMBIAR" : "CREAR", a ? a.id : null, { nombre, clase: /\.m4w$/i.test(nombre) ? "m4w" : "texto", datos }); quita(); return r;
}
const trasGuardar = (v, r) => { avisa("Guardado como " + r.nombre + "."); if (v === vuelta) cambiaDireccion("ver", r.id); };
const botonTirar = (v, quita) => botonSeguro("Tirar lo no guardado", "¿Seguro? No se recupera", async () => { quita(); if (v === vuelta) pantalla(); });

/* ---- Nota, M4 y M4 de internet: el texto tal cual, con ayuda para sus partes ---- */
const FICHAS_M4W = { Texto: "[F-NN | TEXTO | TITULO: Título]\nEscribe aquí.\n[/F-NN]", Imagen: "[F-NN | IMAGEN | DIRECCION: foto.jpg]\nQué se ve en la foto.\n[/F-NN]", Vídeo: "[F-NN | VIDEO | DIRECCION: video.webm]\nDe qué va el vídeo.\n[/F-NN]",
  Enlace: "[F-NN | ENLACE | TITULO: Adónde va | DIRECCION: https://]\n[/F-NN]", Publicidad: "[F-NN | PUBLICIDAD | TITULO: Quién se anuncia | DIRECCION: https://]\nHasta 200 letras.\n[/F-NN]" };
/* Numero libre para un M4 escrito aqui: el del aparato y cinco cifras. Los de la cola llevan cuatro. */
async function idNuevo() {
  const ini = "M-" + M4.prefijoDe(firmaDe()) + "-" + numeroAparato(); let n = 0;
  for (const e of await mensajesM4()) { const m = /^ID:\s*(\S+)/m.exec(M4.decodificar(e.datos)); if (m && m[1].startsWith(ini) && m[1].length === ini.length + 5) n = Math.max(n, +m[1].slice(-5)); }
  return ini + String(n + 1).padStart(5, "0");
}
async function plantillaM4() {
  return hazM4({ ID: await idNuevo(), PROYECTO: "MI_PROYECTO", CLAVE_PROGRAMA: "MI_PROGRAMA", ASUNTO: "De qué va" }, ["RESUMEN: Qué hace y por qué."], []);
}
/* El mismo mensaje con otro numero, la hora de ahora y como propuesta: el original se queda como esta. */
async function otroM4(texto) {
  const { fecha, hora } = horaM4(new Date()), viejo = (/^ID:\s*(\S+)/m.exec(texto) || ["", "NINGUNO"])[1], pon = { ID: await idNuevo(), RESPONDE_A: viejo, DE: firmaDe(), FECHA: fecha, HORA: hora, ESTADO: "PROPUESTA" };
  const l = texto.split("\n"), fin = l.findIndex(x => x.trim() === "=== EXPLICACION ===");
  return l.map((x, i) => { const m = /^\s*([A-Z_]+)\s*:/.exec(x); return i < fin && m && Object.hasOwn(pon, m[1]) ? m[1] + ": " + pon[m[1]] : x; }).join("\n");
}
const leeM4 = texto => M4.leer({ ruta: "mensaje.m4", datos: M4.codificar(texto) });
const estadoM4 = texto => (/^ESTADO:\s*(\S+)/m.exec(texto.split("=== EXPLICACION ===")[0]) || ["", ""])[1];

const claveM4 = t => { const m = leeM4(t).mensaje; return m && m.campo("CLAVE_PROGRAMA") || ""; };
/* De lo que se escribe al nombre que pide el M4: "Mi programa" da MI_PROGRAMA. */
const paraFirmar = t => t.normalize("NFD").replace(/\p{M}+/gu, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/* ---- Un M4 nuevo: se rellenan los campos y el mensaje sale bien escrito. El codigo se parte en piezas solo. ---- */
async function fichaM4(panel, borrador, quita) {
  const v = vuelta, buenos = M4.cargar(await mensajesM4()).buenos, c = borrador || {}, claves = new Map(buenos.map(m => [m.campo("CLAVE_PROGRAMA"), m.campo("PROYECTO")])); if (v !== vuelta) return;
  const k = { programa: campo("programa", "Programa", c.programa, { maxlength: "40", placeholder: "Uno que ya tengas o un nombre nuevo", list: "programas" }), asunto: campo("asunto", "Asunto", c.asunto, { placeholder: "Qué cambia o qué quieres, en una línea" }),
    explica: campo("explica", "Explicación", c.explica, { largo: true, spellcheck: true }), archivo: campo("archivo", "Archivo (solo si lleva código)", c.archivo, { maxlength: "80", placeholder: "juego.html, programa.py…", autocapitalize: "none", spellcheck: false }), codigo: campo("codigo", "Código", c.codigo, { largo: true, spellcheck: false, autocapitalize: "none" }) };
  k.explica[1].classList.add("corta"); k.codigo[1].classList.add("corta", "recto");
  const apunta = () => { try { localStorage.setItem(claveBorrador("nuevo-m4"), JSON.stringify(Object.fromEntries(Object.entries(k).map(([n, e]) => [n, e[1].value])))); } catch {} };
  for (const [, e] of Object.values(k)) e.addEventListener("input", apunta);
  const entra = crea("input", { type: "file", hidden: true, "aria-label": "Archivo de código", onchange: intenta(async () => { const f = entra.files[0]; entra.value = ""; if (!f) return; if (f.size > 2000000) throw new ErrorRed("PESA_MUCHO");
    let t; try { t = deTexto(await f.arrayBuffer()); } catch { t = "\0"; } if (t.includes("\0")) throw new Error("NO_TEXTO"); k.archivo[1].value = nombreArchivo(f.name); k.codigo[1].value = t; apunta(); avisa("Código traído."); }) });
  const hace = async () => {
    const x = Object.fromEntries(Object.entries(k).map(([n, e]) => [n, e[1].value.replace(/\r\n?/g, "\n")])), falta = (n, t) => { avisa(t); k[n][1].focus(); return null; };
    const clave = paraFirmar(x.programa), asunto = m4Linea(x.asunto), archivo = m4Linea(x.archivo), explicacion = x.explica.split("\n").map(m4Linea).filter(Boolean);
    if (!clave) return falta("programa", "Di de qué programa es."); if (!asunto) return falta("asunto", "Escribe el asunto."); if (!explicacion.length) return falta("explica", "Explica qué hace o qué quieres.");
    if (x.codigo.trim() && !archivo) return falta("archivo", "Di cómo se llama el archivo del código."); if (archivo && !x.codigo.trim()) return falta("codigo", "Falta el código de " + archivo + "."); if (archivo && nombreArchivo(archivo) !== archivo) return falta("archivo", "Ese nombre de archivo no vale.");
    const o = { id: await idNuevo(), de: firmaDe(), proyecto: claves.get(clave) || m4Linea(x.programa).replace(/[|:]/g, " "), clave, asunto, archivo, explicacion };
    if (!archivo) { const { fecha, hora } = horaM4(new Date()); return ["=== ENCABEZADO ===", "ID: " + o.id, "RESPONDE_A: NINGUNO", "PROYECTO: " + o.proyecto, "CLAVE_PROGRAMA: " + clave, "DE: " + o.de, "PARA: TODOS", "FECHA: " + fecha, "HORA: " + hora, "ORIGEN: INICIATIVA_PROPIA", "ESTADO: PROPUESTA", "ASUNTO: " + asunto,
      "=== EXPLICACION ===", ...explicacion.map((t, i) => "[E-" + String(i + 1).padStart(2, "0") + "] " + t), "=== CODIGO ===", "=== FIN_MENSAJE ===", ""].join("\n"); }
    await carga("taller.js"); const mal = M4.lineaProhibida(x.codigo); if (mal) return falta("codigo", "La línea " + mal + " del código parece una marca del M4. Ponle algo delante, por ejemplo // o #.");
    const r = M4.importar(await mensajesM4(), archivo, M4.codificar(x.codigo.replace(/\n*$/, "\n")), o); if (r.error) { avisa(r.error); return null; }
    if (!r.identico) { avisa("Ese código no sale igual al montarlo con los mensajes que ya tienes. No se ha guardado."); return null; }
    return M4.decodificar(r.m4);
  };
  panel.append(crea("datalist", { id: "programas" }, ...[...claves.keys()].map(t => crea("option", { value: t }))), ...k.programa, ...k.asunto, ...k.explica, ...k.archivo, crea("div.fila", {}, crea("button", { onclick: () => entra.click() }, "Traer el código de un archivo"), entra), ...k.codigo,
    crea("div.fila", {}, crea("button.si", { onclick: intenta(async () => { const t = await hace(); if (t) trasGuardar(v, await guardaTexto(null, nombreLimpio(M4.nombreCorto(leeM4(t).mensaje)), t, quita)); }) }, "Guardar"),
      crea("button", { onclick: intenta(async () => { const vacio = !Object.values(k).some(e => e[1].value.trim()), t = vacio ? await plantillaM4() : await hace(); if (!t) return; localStorage.setItem(claveBorrador("nuevo-m4"), JSON.stringify({ nombre: EDITA.m4[3], texto: t })); if (v === vuelta) pantalla(); }) }, "Escribirlo a mano"), borrador ? botonTirar(v, quita) : ""));
  if (borrador) avisa("Sigue donde lo dejaste: esto no estaba guardado.");
}

/* ---- Cambiar una pieza de un programa: sale un mensaje nuevo, y el programa se monta con el ---- */
PANTALLAS.pieza = async (panel, clave, archivo, num) => {
  const v = vuelta, es = await mensajesM4(); await carga("taller.js"); if (v !== vuelta) return;
  const r = M4.construir(es, clave, "", true), pg = (r.paginas || []).find(p => p.archivo === archivo && String(p.pieza.num) === num); if (!pg) throw new Error("NO_ESTA");
  const cual = "pieza-" + clave + "-" + archivo + "-" + num, h = M4.hojas([pg], 1e9)[0], b = borradorDe(cual), vale = b && b.id === pg.mensaje.campo("ID") ? b : null, quita = () => borradorQuita(cual);
  const [eNota, nota] = campo("nota", "Qué cambias y por qué", vale && vale.nota), [eCod, cod] = campo("texto", "Código", vale ? vale.codigo : pg.pieza.texto, { largo: true, spellcheck: false, autocapitalize: "none" }); cod.classList.add("recto");
  for (const e of [nota, cod]) e.addEventListener("input", () => { try { localStorage.setItem(claveBorrador(cual), JSON.stringify({ id: pg.mensaje.campo("ID"), nota: nota.value, codigo: cod.value })); } catch {} });
  $("titulo").textContent = archivo;
  panel.append(crea("p", {}, "C-" + M4.c03(pg.pieza.num) + (h && h.queHace ? " · " + h.queHace : "")), crea("p.nota", {}, "Versión " + pg.pieza.version + ", de " + pg.mensaje.campo("ID") + ". Lo anterior no se borra: el cambio va en un mensaje nuevo."), eNota, nota, eCod, cod,
    crea("div.fila", {}, crea("button.si", { onclick: intenta(async () => {
      const q = M4.editar({ id: await idNuevo(), de: firmaDe(), mensaje: pg.mensaje, pieza: pg.pieza, codigo: cod.value, queHace: h && h.queHace, nota: nota.value, cuando: Date.now(), lugar: "el Escritorio M4", mensajes: M4.cargar(es).buenos });
      if (q.error) { avisa(q.error); return; }
      await meterMensajes([{ nombre: nombreLimpio(q.nombre), texto: M4.decodificar(q.m4) }]); quita(); avisa("Guardado y montado. " + (q.avisos[0] || "")); if (v === vuelta) cambiaDireccion("montar", clave, "pruebas"); }) }, "Guardar y montar"), vale ? botonTirar(v, quita) : ""));
  if (vale) avisa("Sigue donde lo dejaste: esto no estaba guardado.");
};

function editaTexto(panel, tipo, a) {
  const v = vuelta, cual = a ? String(a.id) : "nuevo-" + tipo, borrador = borradorDe(cual), quita = () => borradorQuita(cual);
  if (tipo === "m4" && !a && !(borrador && "texto" in borrador)) return fichaM4(panel, borrador, quita);
  const empieza = borrador || a ? "" : tipo === "m4w" ? m4wEscribir({ titulo: "Mi página", fichas: [{ tipo: "TEXTO", campos: {}, texto: "Escribe aquí." }] }) : "";
  const [eNombre, nombre] = campo("nombre", "Nombre", (borrador || a || {}).nombre || EDITA[tipo][3], { maxlength: "80" }), [eTexto, texto] = campo("texto", "Texto", borrador ? borrador.texto : a ? a.datos : empieza, { largo: true, spellcheck: tipo === "nota" });
  if (tipo === "m4") texto.classList.add("recto");
  const vista = crea("div", { "aria-live": "polite" }), herr = crea("div.fila", {}), esM4w = () => extM4(nombre.value.trim()) === "m4w";
  const apunta = () => { try { localStorage.setItem(claveBorrador(cual), JSON.stringify({ nombre: nombre.value, texto: texto.value })); } catch {} };
  const mete = (antesDe, t, dice) => { const f = texto.value.lastIndexOf(antesDe), i = f < 0 ? texto.value.length : f, p = (i && texto.value[i - 1] !== "\n" ? "\n" : "") + t + "\n"; texto.value = texto.value.slice(0, i) + p + texto.value.slice(i); apunta(); avisa(dice); };
  const sigue = re => String(Math.max(0, ...[...texto.value.matchAll(re)].map(m => +m[1])) + 1);
  const pone = () => {
    vista.replaceChildren(); bVer.hidden = tipo !== "m4" && !esM4w(); bVer.textContent = tipo === "m4" ? "Revisar" : "Ver cómo queda";
    if (tipo === "m4") herr.replaceChildren(
      crea("button", { onclick: () => mete("=== CODIGO ===", "[E-" + sigue(/^\[E-(\d+)\]/gm).padStart(2, "0") + "] Escribe aquí.", "Explicación añadida al final de las que hay.") }, "Añadir explicación"),
      crea("button", { onclick: () => { const n = sigue(/^\[C-(\d+)/gm).padStart(3, "0"), e = sigue(/^\[E-(\d+)\]/gm).padStart(2, "0");
        mete("=== CODIGO ===", "[E-" + e + "] C-" + n + " | programa.html | QUE_HACE: Qué hace esta pieza | ACCION: CREAR | MOTIVO: Por qué hace falta", ""); mete("=== FIN_MENSAJE ===", "[C-" + n + " | ARCHIVO: programa.html | VERSION: 1 | ACCION: CREAR]\nEscribe aquí el código.\n[/C-" + n + "]", "Pieza C-" + n + " añadida, con su explicación."); } }, "Añadir pieza"),
      a ? crea("button", { onclick: intenta(async () => { const t = await otroM4(texto.value); if (borradorDe("nuevo-m4")) { avisa("Ya tienes un M4 nuevo a medias. Guárdalo o tíralo antes."); return; }
        localStorage.setItem(claveBorrador("nuevo-m4"), JSON.stringify({ nombre: EDITA.m4[3], texto: t })); quita(); ve("escribir", "nuevo", "m4"); }) }, "Hacer uno nuevo con este") : "");
    else if (esM4w()) herr.replaceChildren(crea("span.nota", {}, "Añadir ficha:"), ...Object.entries(FICHAS_M4W).map(([k, p]) => crea("button", { onclick: () => mete("=== FIN_M4W ===", p.replaceAll("NN", sigue(/^\[F-(\d+)/gm).padStart(2, "0")), "Ficha añadida al final.") }, k)));
    else herr.replaceChildren(crea("button", { onclick: () => { const base = nombre.value.trim().replace(/\.\w+$/, "") || "pagina", t = texto.value.trim();
      nombre.value = base + ".m4w"; texto.value = m4wEscribir({ titulo: base, fichas: [{ tipo: "TEXTO", campos: {}, texto: t || "Escribe aquí." }] }); apunta(); pone(); } }, "Convertir en M4 de internet"));
  };
  const bVer = crea("button", { onclick: () => {
    if (tipo === "m4") { const r = leeM4(texto.value); vista.replaceChildren(r.errores.length ? listaErrores(r.errores) : crea("p", {}, "Está bien escrito: " + (r.mensaje.piezas.length === 1 ? "1 pieza" : r.mensaje.piezas.length + " piezas") + " de código.")); }
    else { const r = m4wLeer(texto.value); vista.replaceChildren(r.errores.length ? listaErrores(erroresEnLinea(r.errores)) : "", pintaPagina(r.pagina, abrirDireccion)); }
    vista.scrollIntoView(); } });
  const bGuardar = crea("button.si", { onclick: intenta(async () => {
    let n = nombre.value.trim().replace(/[\/\\:|\]\[]/g, " "); if (!n) { avisa("Ponle un nombre."); nombre.focus(); return; }
    if (!/\.\w{1,5}$/.test(n)) n += "." + M4_TIPOS[tipo].acaba;
    if (a && n === a.nombre && texto.value === a.datos) { avisa("No hay nada nuevo que guardar."); return; }
    if (tipo !== "m4" && nombreMiente(n, texto.value)) { avisa("Ese final de nombre es de otro tipo de archivo. Para eso, toca Escribir y elige el tipo."); nombre.focus(); return; }
    if (tipo === "m4") {
      if (extM4(n) !== "m4") n = n.replace(/\.\w{1,5}$/, "") + ".m4";
      if (a && estadoM4(a.datos) === "APROBADO" && M4.hashTexto(texto.value) !== M4.hashTexto(a.datos)) { avisa("Este mensaje está aprobado y no se cambia. Toca «Hacer uno nuevo con este»."); return; }
      const r = leeM4(texto.value); if (!a && !r.errores.length && n === EDITA.m4[3]) n = nombreLimpio(M4.nombreCorto(r.mensaje));
      if (r.errores.length && vista.dataset.visto !== texto.value) { vista.dataset.visto = texto.value; vista.replaceChildren(crea("p", {}, "Todavía tiene fallos, y así no se puede montar. Toca Guardar otra vez para guardarlo como está."), listaErrores(r.errores)); vista.scrollIntoView(); return; }
    }
    trasGuardar(v, await guardaTexto(a, n, texto.value, quita)); }) }, "Guardar");
  nombre.addEventListener("input", () => { apunta(); if (tipo !== "m4") pone(); }); texto.addEventListener("input", apunta);
  panel.append(eNombre, nombre, herr, tipo === "m4" && a && estadoM4(a.datos) === "APROBADO" ? crea("p.nota", {}, "Está aprobado: para cambiarlo, haz uno nuevo con él.") : "", eTexto, texto, crea("div.fila", {}, bGuardar, bVer, borrador ? botonTirar(v, quita) : ""), vista);
  if (borrador) avisa("Sigue donde lo dejaste: esto no estaba guardado.");
  pone();
}

/* ---- M4 de comunicaciones: una carta ---- */
const nombreCarta = c => (nombreArchivo(c.asunto.replace(/\//g, " ")).replace(/[*?"<>#]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+/, "").trim().slice(0, 60).trim() || "mensaje") + ".m4c";
function editaCarta(panel, tipo, a) {
  const v = vuelta, cual = a ? String(a.id) : "nuevo-m4c", borrador = borradorDe(cual), quita = () => borradorQuita(cual), firma = firmaDe();
  const vieja = a ? m4cLeer(a.datos) : null, c = borrador || (vieja ? vieja.carta : { de: firma === "ESCRITORIO" ? "" : firma });
  const k = { de: campo("de", "De", c.de, { placeholder: "Tu nombre" }), para: campo("para", "Para", c.para, { placeholder: "A quién escribes" }), asunto: campo("asunto", "Asunto", c.asunto), texto: campo("texto", "Mensaje", c.texto, { largo: true, spellcheck: true }) };
  const ahora = () => ({ ...Object.fromEntries(Object.entries(k).map(([n, e]) => [n, e[1].value])), responde_a: c.responde_a || "" });
  for (const [, e] of Object.values(k)) e.addEventListener("input", () => { try { localStorage.setItem(claveBorrador(cual), JSON.stringify(ahora())); } catch {} });
  const guarda = async () => {
    const x = ahora(); for (const [n, dice] of [["de", "Di quién escribe."], ["para", "Di para quién es."], ["texto", "El mensaje está vacío."]]) if (!x[n].trim()) { avisa(dice); k[n][1].focus(); return null; }
    if (vieja && !vieja.errores.length && ["de", "para", "asunto", "texto"].every(n => x[n] === vieja.carta[n])) { quita(); return a; }
    const { fecha, hora } = horaM4(new Date()), t = m4cEscribir({ ...x, fecha: fecha + " " + hora }), q = m4cLeer(t);
    if (q.errores.length || q.carta.texto !== m4Limpio(x.texto)) { avisa("Es demasiado largo. Pártelo en dos."); return null; }
    return guardaTexto(a, a ? a.nombre : nombreCarta(x), t, quita);
  };
  panel.append(...Object.values(k).flat(), crea("div.fila", {}, crea("button.si", { onclick: intenta(async () => { const r = await guarda(); if (r) trasGuardar(v, r); }) }, "Guardar"),
    crea("button", { onclick: intenta(async () => { const r = await guarda(); if (r && v === vuelta) cambiaDireccion("ver", r.id, "mandar"); }) }, "Guardar y mandar"), borrador ? botonTirar(v, quita) : ""));
  if (vieja && vieja.errores.length) panel.prepend(crea("p", {}, "Este mensaje tiene fallos:"), listaErrores(erroresEnLinea(vieja.errores)));
  if (borrador) avisa("Sigue donde lo dejaste: esto no estaba guardado.");
}
function pintaCarta(texto) {
  const { carta: c, errores } = m4cLeer(texto);
  return [errores.length ? listaErrores(erroresEnLinea(errores)) : "", crea("article.pagina", {}, crea("h2", {}, c.asunto || "Sin asunto"), crea("p.nota", {}, "De " + (c.de || "nadie") + " para " + (c.para || "nadie") + (c.fecha ? " · " + c.fecha : "")), c.responde_a ? crea("p.nota", {}, "Contesta a: " + c.responde_a) : "", crea("p.carta", {}, c.texto))];
}
function responde(texto) {
  if (borradorDe("nuevo-m4c")) { avisa("Tienes otro mensaje a medias. Guárdalo o tíralo antes."); return; }
  const c = m4cLeer(texto).carta; localStorage.setItem(claveBorrador("nuevo-m4c"), JSON.stringify({ de: c.para, para: c.de, asunto: /^re:/i.test(c.asunto) ? c.asunto : m4Linea("Re: " + c.asunto), texto: "", responde_a: [c.asunto, c.fecha].filter(Boolean).join(", ") })); ve("escribir", "nuevo", "m4c");
}

const comparteCarta = t => { const c = m4cLeer(t).carta; return comparte(c.asunto, (c.asunto ? c.asunto + "\n\n" : "") + c.texto); }; // lo que se lee, sin marcas

/* ---- M4 secreto: lo de dentro solo existe en claro en la pantalla ---- */
const ponClave = (id, etiqueta, nueva) => { const [e, i] = campo(id, etiqueta, "", { type: "password", autocomplete: nueva ? "new-password" : "current-password", autocapitalize: "none", spellcheck: false }); return [e, i]; };
const verClaves = (...es) => { const b = crea("button", { "aria-pressed": "false", onclick: () => { const si = es[0].type === "password"; for (const e of es) e.type = si ? "text" : "password"; b.setAttribute("aria-pressed", String(si)); } }, "Ver la clave"); return b; };
function editaSecreto(panel, tipo, a) {
  const v = vuelta, cual = a ? String(a.id) : "nuevo-m4s", medio = SECRETOS.get(cual);
  if (!a || medio) return secretoAbierto(panel, a, cual, medio || { nombre: "", texto: "", clave: "" }, medio);
  const [eClave, clave] = ponClave("clave", "Clave"), abre = intenta(async () => {
    if (!clave.value) { avisa("Escribe la clave."); clave.focus(); return; }
    avisa("Abriendo…"); const d = await m4sAbrir(a.datos, clave.value); if (v !== vuelta) return;
    avisa(""); panel.replaceChildren(); secretoAbierto(panel, a, cual, { ...d, clave: clave.value }, null); });
  clave.addEventListener("keydown", e => { if (e.key === "Enter") abre(); });
  panel.append(crea("p", {}, "Está cerrado. Escribe su clave para leerlo."), eClave, clave, crea("div.fila", {}, crea("button.si", { onclick: abre }, "Abrir"), verClaves(clave)));
  if (!APARATO.tele) clave.focus();
}
function secretoAbierto(panel, a, cual, d, medio) {
  const v = vuelta, [eNombre, nombre] = campo("nombre", "Nombre del archivo (este se ve sin la clave)", medio ? medio.fuera : a ? a.nombre : EDITA.m4s[3], { maxlength: "80" }), [eTexto, texto] = campo("texto", "Texto secreto", d.texto, { largo: true, spellcheck: false, autocapitalize: "sentences" });
  const [e1, c1] = ponClave("clave1", a ? "Clave nueva" : "Clave, de " + M4S_CLAVE_MIN + " letras o más", true), [e2, c2] = ponClave("clave2", "Repite la clave", true);
  const claves = crea("div", { hidden: !!a }, e1, c1, e2, c2, crea("div.fila", {}, verClaves(c1, c2)));
  const apunta = () => SECRETOS.set(cual, { nombre: d.nombre, texto: texto.value, clave: d.clave, fuera: nombre.value });
  for (const e of [nombre, texto]) e.addEventListener("input", apunta);
  const guarda = intenta(async () => {
    let n = nombre.value.trim().replace(/[\/\\:|\]\[]/g, " ").replace(/\.\w{1,5}$/, "").trim(); if (!n) { avisa("Ponle un nombre."); nombre.focus(); return; } n += ".m4s";
    let clave = d.clave; if (!a || c1.value || c2.value) { if ([...c1.value].length < M4S_CLAVE_MIN) { avisa("La clave tiene que tener al menos " + M4S_CLAVE_MIN + " letras."); c1.focus(); return; } if (c1.value !== c2.value) { avisa("Las dos claves no son iguales."); c2.focus(); return; } clave = c1.value; }
    if (a && n === a.nombre && texto.value === d.texto && clave === d.clave) { avisa("No hay nada nuevo que guardar."); return; }
    avisa("Cerrando con la clave…"); const t = await m4sCerrar({ nombre: d.nombre || n.replace(/\.m4s$/, ".txt"), texto: texto.value }, clave);
    trasGuardar(v, await guardaTexto(a, n, t, () => SECRETOS.delete(cual))); });
  panel.append(eNombre, nombre, eTexto, texto, claves,
    crea("p.nota", {}, "Apunta la clave en un sitio seguro: si se pierde, el texto no se recupera. Lo que escribas aquí no queda en ningún sitio hasta que toques Guardar. Si se lo mandas a alguien, dile la clave por otro camino."),
    crea("div.fila", {}, crea("button.si", { onclick: guarda }, "Guardar"), a ? crea("button", { onclick: e => { claves.hidden = !claves.hidden; e.currentTarget.setAttribute("aria-expanded", String(!claves.hidden)); if (!claves.hidden) c1.focus(); else c1.value = c2.value = ""; } }, "Cambiar la clave") : "",
      medio ? botonTirar(v, () => SECRETOS.delete(cual)) : ""));
  if (a) panel.append(crea("p.nota", {}, "Si cambias la clave, las versiones anteriores de la cola se siguen abriendo con la vieja."));
}
