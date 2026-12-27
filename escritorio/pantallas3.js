"use strict";
/* Montar mensajes M4 y la pantalla de Sistema. */
async function mensajesM4() {
  const es = [];
  for (const x of await discoLista()) if (x.clase === "texto" && /\.m4$/i.test(x.nombre)) es.push({ ruta: x.nombre, id: x.id, datos: M4.codificar((await discoLeer(x.id)).datos) });
  return es;
}
/* Guarda mensajes nuevos. El que ya esta igual no se repite. */
async function meterMensajes(textos) {
  const hay = new Set((await mensajesM4()).map(e => M4.hashTexto(M4.decodificar(e.datos)))); let nuevos = 0, iguales = 0;
  for (const { nombre, texto } of textos) {
    const h = M4.hashTexto(texto); if (hay.has(h)) { iguales++; continue; }
    const m = M4.leer({ ruta: nombre || "", datos: M4.codificar(texto) }).mensaje;
    await discoHacer("CREAR", null, { nombre: nombre || (m ? nombreLimpio(M4.nombreCorto(m)) : "mensaje.m4"), clase: "texto", datos: texto }); hay.add(h); nuevos++;
  }
  return { nuevos, iguales };
}
const diceMetidos = r => (r.nuevos === 1 ? "1 mensaje guardado" : r.nuevos + " mensajes guardados") + (r.iguales ? ". " + r.iguales + " ya estaba" + (r.iguales > 1 ? "n" : "") : "") + ".";

PANTALLAS.montar = async (panel, clave, modo, hasta) => {
  const v = vuelta, es = await mensajesM4(), c = M4.cargar(es); if (v !== vuelta) return;
  if (!clave) {
    const pega = crea("textarea.corta", { placeholder: "Pega aquí la respuesta entera de Claude o de Gemini", "aria-label": "Mensaje M4 pegado" });
    panel.append(crea("p.nota", {}, "Trae los mensajes .m4 de un programa. Se revisan, se ven sus hojas y se monta."),
      crea("div.fila", {}, botonTraer("Traer mensajes"), crea("button", { onclick: () => { caja.hidden = !caja.hidden; if (!caja.hidden) pega.focus(); } }, "Pegar un mensaje")));
    const caja = crea("div", { hidden: true }, pega, crea("div.fila", {}, crea("button.si", { onclick: intenta(async () => {
      const t = M4.extraer(pega.value); if (!t.length) { avisa("Ahí no hay ningún mensaje M4 completo, de ENCABEZADO a FIN_MENSAJE."); return; }
      avisa(diceMetidos(await meterMensajes(t.map(texto => ({ texto }))))); if (v === vuelta) pantalla(); }) }, "Guardar")));
    panel.append(caja);
    const g = new Map(); for (const m of c.buenos) { const k = m.campo("CLAVE_PROGRAMA"); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
    if (g.size) panel.append(crea("h2.aparte", {}, "Programas"), crea("ul.lista", {}, ...[...g].sort((a, b) => M4.orden(a[0], b[0])).map(([k, ms]) => crea("li", {}, crea("button.que", { onclick: () => ve("montar", k) }, crea("b", {}, k), crea("span", {}, ms.length + (ms.length === 1 ? " mensaje, " : " mensajes, ") + ms.reduce((s, m) => s + m.piezas.length, 0) + " piezas"))))));
    if (c.malos.length || c.colisiones.length) panel.append(crea("h2.aparte", {}, "Con errores"), crea("ul.errores", {}, ...c.malos.map(l => crea("li", {}, l.ruta + ": " + l.errores.slice(0, 3).join("; "))), ...c.colisiones.map(([id, r]) => crea("li", {}, "Dos mensajes distintos con el mismo número " + id + ": " + r.join(", ")))));
    return;
  }
  $("titulo").textContent = clave;
  const ms = c.buenos.filter(m => m.campo("CLAVE_PROGRAMA") === clave && m.piezas.length).sort(M4.crono), ap = ms.filter(m => m.campo("ESTADO") === "APROBADO");
  if (!ms.length) { panel.append(crea("p", {}, "Estos mensajes no traen código: solo se leen."), listaMensajes(c.buenos.filter(m => m.campo("CLAVE_PROGRAMA") === clave), es)); return; }
  modo = modo || (ap.length ? "oficial" : "pruebas");
  const usados = modo === "oficial" ? ap : ms, tope = hasta ? ms.find(m => m.campo("ID") === hasta) : null;
  const r = M4.construir(es, clave, "", modo !== "oficial", tope);
  panel.append(crea("div.fila", {}, crea("button", { "aria-pressed": String(modo === "oficial"), disabled: !ap.length, onclick: () => ve("montar", clave, "oficial") }, "Solo lo aprobado"), crea("button", { "aria-pressed": String(modo !== "oficial"), onclick: () => ve("montar", clave, "pruebas") }, "También las propuestas")));
  if (tope) panel.append(crea("p.nota", {}, "Montado hasta " + hasta + ". Lo posterior se deja aparte."));
  const avisos = r.lineas.filter(l => /^(ERROR|AVISO)/.test(l)); if (avisos.length) panel.append(crea("ul.errores", {}, ...avisos.map(l => crea("li", {}, l))));
  const pisa = pisaAntiguos(tope ? usados.slice(0, usados.indexOf(tope) + 1) : usados, c.buenos); if (pisa.length) panel.append(crea("ul.errores", {}, ...pisa.map(t => crea("li", {}, t))));
  if (r.codigo) return;
  const archivos = Object.fromEntries(r.archivos.map(a => [a.nombre, M4.decodificar(a.datos)])), entrada = progEntrada(Object.keys(archivos)), usadosAqui = [...new Set(r.paginas.map(p => p.mensaje.campo("ID")))];
  const guarda = crea("button" + (entrada ? "" : ".si"), { onclick: intenta(async () => {
    let n = 0;
    for (const [nombre, datos] of Object.entries(archivos)) {
      const ya = await discoPorNombre(nombre); if (ya && ya.datos === datos) continue;
      const encima = ya && typeof ya.datos === "string" && ya.clase !== "programa";                 // si es de otra clase, no se pisa: entra con otro nombre
      await discoHacer(encima ? "CAMBIAR" : "CREAR", encima ? ya.id : null, { nombre, clase: /\.m4w$/i.test(nombre) ? "m4w" : "texto", datos }); n++;
    }
    avisa(n ? (n === 1 ? "1 archivo guardado" : n + " archivos guardados") + ". Están en Archivos." : "Ya estaban guardados e iguales."); }) }, "Guardar los archivos");
  panel.append(crea("div.fila", {}, entrada ? crea("button.si", { onclick: intenta(async () => {
    const p = { programa: 1, clave, entrada, mensajes: usadosAqui, archivos }, x = await progInstalar(p, progTitulo(p));
    avisa(x.igual ? "Ya estaba instalado, igual." : x.tocado ? "Instalado encima de lo que habías cambiado en la carpeta. Para recuperarlo, deshazlo en la cola." : "Instalado. En la cola puedes deshacerlo."); if (v === vuelta) ve("programa", x.id); }) }, "Instalar y abrir") : "", guarda,
    crea("button", { onclick: intenta(async () => { const t = await sacar(clave + ".zip", new Blob([M4.zip(r.archivos)], { type: "application/zip" })); if (t) avisa(t); }) }, "Sacar en ZIP"),
    conDisco() && !APARATO.tele && (!entrada || Object.keys(archivos).some(seCompila)) ? crea("button", { onclick: () => ve("termux", clave, modo, ...(tope ? [hasta] : [])) }, "Compilar en Termux") : "", entrada ? "" : crea("button", { onclick: () => ve("apagina", clave, modo, ...(tope ? [hasta] : [])) }, "Pasar a página")));
  if (!entrada) panel.append(crea("p.nota", {}, "No trae ninguna página .html, así que aquí no se puede abrir. Los programas en C, Java o Python se montan aquí y se compilan en Termux o en un ordenador. Con «Pasar a página» puedes encargar una versión que se abra aquí."));
  const hojas = M4.hojas(r.paginas, 1e9);
  for (const a of r.archivos) panel.append(crea("h2.aparte", {}, a.nombre), crea("p.nota", {}, a.datos.length.toLocaleString("es-ES", { useGrouping: "always" }) + " bytes"), ...hojas.filter(h => h.archivo === a.nombre).map(h => hojaDe(h, clave)));
  panel.append(crea("h2.aparte", {}, "Mensajes"), listaMensajes(usados, es, m => ve("montar", clave, modo, m.campo("ID"))));
};
/* Una hoja: la explicacion a la vista y el codigo al tocar. */
function hojaDe(h, clave) {
  return desplegable(".hoja", [crea("b", {}, "C-" + M4.c03(h.pieza.num) + (h.queHace ? " · " + h.queHace : "")), crea("span", {}, h.detalle)], () => [...[...h.notas, ...h.ficha].map(t => crea("p", {}, t)),
    crea("div.fila", {}, crea("button", { onclick: () => ve("pieza", clave, h.archivo, String(h.pieza.num)) }, "Cambiar esta pieza")), crea("pre", { tabindex: "0" }, h.codigo)]);
}
const listaMensajes = (ms, es, hasta) => crea("ul.lista", {}, ...[...ms].sort(M4.crono).reverse().map((m, i) => {
  const e = es.find(x => x.ruta === m.ruta);
  return crea("li", {}, crea("button.que", { onclick: () => ve("ver", e.id) }, crea("b", {}, m.campo("ID") + " · " + m.campo("ASUNTO")), crea("span", {}, [m.campo("DE"), m.campo("FECHA") + " " + m.campo("HORA"), m.campo("ESTADO")].join(" · "))),
    hasta && i ? crea("button", { onclick: () => hasta(m) }, "Montar hasta aquí") : "");
}));

/* ---- Sistema: tus datos, mantenimiento y acerca de ---- */
const codigoBonito = c => c.replace(/(.{4})(?=.)/g, "$1 ");
async function pasarFuera(ids, sitio, carta) {
  sitio.replaceChildren(crea("p.nota", {}, "Cifrando y dejándolo en el Buzón…"));
  try { const c = await copiaHacer(ids, ids ? "dentro" : "fuera"), codigo = await pasaDejar(c.texto);
    const como = carta ? "Dale este código a la otra persona. En su escritorio toca Escribir, M4 de comunicaciones, y lo pone:" : "En el otro aparato, abre el escritorio, toca Sistema y escribe este código:";
    sitio.replaceChildren(crea("p", {}, como), crea("p.codigo", {}, codigoBonito(codigo)), crea("p.nota", {}, "Vale una vez y dura 7 días. Quien tenga el código puede recogerlo." + (c.fuera ? " Las fotos y los vídeos no van." : "")));
  } catch (e) { sitio.replaceChildren(); throw e; }
}
/* El cuadro para recoger con un codigo lo que otro ha dejado en el Buzon. */
function cajaRecoger() {
  const v = vuelta, quedan = crea("div", { "aria-live": "polite" }), entra = crea("input", { type: "text", autocapitalize: "characters", autocomplete: "off", spellcheck: false, placeholder: "Código de 12 letras y números", "aria-label": "Código" });
  const recoge = intenta(async () => {
    const c = codigoLimpio(entra.value); if (c.length !== 12 || [...c].some(x => !LETRAS.includes(x))) { avisa("El código tiene 12 letras y números, sin 0, 1, I ni O."); return; }
    const r = await pasaCoger(c), q = await copiaMeter(r.texto); avisa(q.otras ? "Hay partidas que no han entrado. Míralo debajo del código." : diceCopia(q));
    if (q.otras) {                                            // algo se ha quedado sin entrar: la copia no se borra sola
      if (v === vuelta) quedan.replaceChildren(crea("p", {}, diceCopia(q)), crea("p.nota", {}, "La copia sigue en el Buzón con el mismo código, hasta 7 días desde que se dejó."),
        crea("div.fila", {}, botonSeguro("Borrar del Buzón", "¿Seguro? No se recupera", async () => { await r.borra(); entra.value = ""; quedan.replaceChildren(); avisa("Borrada del Buzón."); })));
      return;
    }
    r.borra().catch(() => {}); entra.value = ""; quedan.replaceChildren(); if (q.nuevos && v === vuelta) { if (q.nuevos === 1) ve("ver", (await discoTarjetas()).at(-1).archivo); else ve("archivos"); } });
  entra.addEventListener("keydown", e => { if (e.key === "Enter" && entra.value) recoge(); });
  return [crea("div.buscar", {}, entra, crea("button.si", { onclick: recoge }, "Recoger")), quedan];
}
PANTALLAS.sistema = async panel => {
  const v = vuelta, l = await discoLista(), n = (await discoTarjetas()).length, ocupa = await discoOcupa(); if (v !== vuelta) return;
  const medios = l.filter(esMedio), sitio = crea("div", { "aria-live": "polite" }), dia = new Date().toLocaleDateString("sv");
  const firma = crea("input", { id: "firma", placeholder: "ESCRITORIO", maxlength: "20", autocapitalize: "characters", autocomplete: "off", spellcheck: false }); firma.value = firmaDe() === "ESCRITORIO" ? "" : firmaDe();
  const ponFirma = intenta(async () => {
    const f = paraFirmar(firma.value);
    if (f && (!M4.esRemitente(f) || ["CLAUDE", "GEMINI", "GROK_BOT"].includes(f))) { avisa("Esa firma no vale. Usa letras y números, de 2 a 20, y no el nombre de una IA."); return; }
    localStorage.setItem("m4-firma", f); firma.value = f; avisa(f ? "Desde ahora firmas como " + f + "." : "Desde ahora firma ESCRITORIO."); });
  firma.addEventListener("keydown", e => { if (e.key === "Enter") ponFirma(); });
  const llaves = Object.entries(EXTRAS).map(([k, [nombre]]) => {
    const b = crea("button", { onclick: () => { const si = !extraPuesto(k); extraPon(k, si); dice(si); avisa(nombre + (si ? ": encendido. Ya sale en el inicio." : ": apagado.")); } });
    const dice = si => { b.textContent = nombre + ": " + (si ? "encendido" : "apagado"); b.setAttribute("aria-pressed", String(si)); }; dice(extraPuesto(k)); return b; });
  panel.append(crea("h2.aparte", { style: "margin-top:0" }, "Extras"), crea("p", {}, "Toca uno para encenderlo o apagarlo. Encendido, sale en el inicio junto a tus programas."), crea("div.fila", {}, ...llaves),
    crea("h2.aparte", {}, "Tu carpeta"), crea("div", { id: "carpeta" }, ...carpetaTrozos()),
    crea("h2.aparte", {}, "Tus datos"), crea("p", {}, carpetaPuesta() ? "Aunque tengas la carpeta, haz una copia de vez en cuando." : "Todo lo tuyo está solo en este aparato. Si lo pierdes o borras sus datos, se va. Haz una copia de vez en cuando."),
    crea("div.fila", {}, crea("button.si", { disabled: l.length === medios.length, onclick: intenta(async () => { const c = await copiaHacer(null, "fuera"), t = await sacar("copia-escritorio-" + dia + ".m4", new Blob([c.texto], { type: "text/plain" })); if (t) avisa(t); }) }, "Copia ligera (M4)"),
      crea("button", { disabled: !l.length, onclick: intenta(async () => { const c = await copiaHacer(null, "aparte"), t = await sacar("copia-escritorio-" + dia + ".zip", await zipHacer([{ nombre: "copia.m4", datos: new Blob([c.texto]) }, ...c.aparte])); if (t) avisa(t); }) }, "Copia completa (ZIP)"), botonTraer("Recuperar una copia")),
    crea("p.nota", {}, "La ligera lleva textos, páginas, mensajes, programas y partidas. La completa, también tus fotos y vídeos" + (medios.length ? " (" + medios.length + ", " + pesoEn(medios.reduce((s, x) => s + x.peso, 0)) + ")" : "") + ". Recuperar no pisa nada: lo que falta entra con su tarjeta."),
    crea("h3.aparte", {}, "Pasar a otro aparato"), crea("div.fila", {}, crea("button", { disabled: l.length === medios.length, onclick: intenta(() => pasarFuera(null, sitio)) }, "Dejar una copia ligera en el Buzón")), sitio,
    ...cajaRecoger(),
    crea("h2.aparte", {}, "Mantenimiento"), crea("p", {}, "Tus archivos ocupan " + pesoEn(ocupa.vivo) + ". Lo guardado para deshacer y ver los cambios, " + pesoEn(ocupa.total - ocupa.vivo) + "."),
    n ? crea("p.nota", {}, "Al vaciar la cola se borran las versiones viejas: ya no podrás deshacer ni ver qué cambió.") : "",
    crea("div.fila", {}, n ? botonSeguro("Vaciar la cola", "Toca otra vez: no tiene vuelta", async () => { const x = await discoVaciar(); await iconosLimpia(); await enTurno(carpetaVaciaPapelera).catch(() => {}); avisa("Cola vacía. Se han liberado " + pesoEn(x) + "."); if (v === vuelta) pantalla(); }) : crea("p.nota", {}, "La cola está vacía.")),
    crea("h2.aparte", {}, "Acerca de"), crea("p", {}, "Escritorio M4 " + VERSION_ESCRITORIO + "."),
    crea("label", { for: "firma", style: "margin-top:16px" }, "Tu firma en los mensajes M4 de la cola"), crea("div.buscar", {}, firma, crea("button", { onclick: ponFirma }, "Poner")),
    crea("div.fila", {}, ...[["Ayuda", "ayuda.m4w"], ["Instalar", "instalar.m4w"], ["Normas de publicidad", "publicidad.m4w"]].map(([t, d]) => crea("button", { onclick: () => ve("leer", d) }, t))));
};
PANTALLAS.copias = PANTALLAS.sistema;                        // la direccion de antes
const diceCopia = q => (q.nuevos ? q.nuevos === 1 ? "Ha entrado 1 archivo." : "Han entrado " + q.nuevos + " archivos." : "No había nada nuevo.") + (q.iguales ? " " + q.iguales + " ya estaba" + (q.iguales > 1 ? "n" : "") + " igual." : "")
  + (q.partidas ? " Partidas recuperadas: " + q.partidas + "." : "") + (q.otras ? " Hay " + q.otras + (q.otras > 1 ? " partidas distintas" : " partida distinta") + " en la copia, y se queda la de aquí. Para usar la otra, borra esta en el programa y recupera otra vez." : "");
