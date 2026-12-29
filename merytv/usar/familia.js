// La familia manda mensajes, fotos y videos, y apunta pastillas y citas, desde cualquier sitio con internet: escanean el codigo una vez.
// Todo va cifrado con la clave del codigo (canal.js). Con la Raspberry no se usa: alli los mensajes y la agenda viven en ella.
const FAMILIA_WEB = "https://lesvencimos.com/familia/#";
const FAMILIA_CADA_MS = 15000;
const FAMILIA_CADA_CERCA_MS = 5000;
const FAMILIA_CADA_MAX_MS = 120000;
const FAMILIA_CADUCA_MS = 7 * 86400000;
const MAX_MENSAJES_AQUI = 60;
const MAX_FOTOS = 10;
const estadoFamilia = { clave: leerGuardado("familia_codigo", ""), url: "", canal: null, desde: leerGuardado("familia_desde", 0),
  salida: leerGuardado("familia_salida", []), publicado: "", ocupada: false, fallos: 0, reloj: null, avisados: [], medios: {} };

// Devuelve si hay codigo que ensenar. crear: hacer uno si aun no lo hay.
function encenderFamilia(crear) {
  estadoFamilia.url = "";
  // En un Android con el visor web muy viejo, canal.js no llega a cargarse: todo lo demas tiene que seguir andando.
  if (estadoTv.clave || typeof canalAbrir !== "function" || !window.crypto || !crypto.subtle) return false;
  if (!canalClaveBuena(estadoFamilia.clave)) {
    if (!crear) return false;
    estadoFamilia.clave = canalClaveNueva();
    guardar("familia_codigo", estadoFamilia.clave);
  }
  estadoFamilia.url = FAMILIA_WEB + estadoFamilia.clave;
  vueltaFamilia();
  return true;
}

// Deja sin acceso a los moviles que ya habian entrado.
function cambiarClaveFamilia() {
  Object.assign(estadoFamilia, { clave: "", url: "", canal: null, desde: 0, salida: [], publicado: "" });
  guardar("familia_codigo", ""); guardar("familia_desde", 0); guardar("familia_salida", []);
}

function programarFamilia() {
  clearTimeout(estadoFamilia.reloj);
  const cerca = pilaVentanas.some((v) => v.modal.id === "moduloMensajes" || v.modal.id === "moduloConectar");
  const cada = estadoFamilia.fallos ? Math.min(FAMILIA_CADA_MAX_MS, FAMILIA_CADA_MS * Math.pow(2, estadoFamilia.fallos - 1)) : (cerca ? FAMILIA_CADA_CERCA_MS : FAMILIA_CADA_MS);
  estadoFamilia.reloj = setTimeout(vueltaFamilia, cada);
}

// Una vuelta: manda lo que espera, recoge lo nuevo y deja a la vista de la familia como esta la agenda.
async function vueltaFamilia() {
  const clave = estadoFamilia.clave;
  if (estadoFamilia.ocupada || estadoTv.clave || !clave) return;
  estadoFamilia.ocupada = true;
  const sigue = () => clave === estadoFamilia.clave;
  try {
    const canal = estadoFamilia.canal = estadoFamilia.canal || await canalAbrir(clave);
    while (sigue() && estadoFamilia.salida.length) {
      const m = estadoFamilia.salida[0];
      await canal.escribir({ mensaje: m });
      if (!sigue()) break;
      estadoFamilia.salida = estadoFamilia.salida.filter((x) => x.cid !== m.cid);
      guardar("familia_salida", estadoFamilia.salida);
      estadoTv.mensajes.forEach((x) => { if (x.cid === m.cid) x.espera = false; });
      guardarMensajesAqui();
    }
    for (let lleno = true; lleno && sigue();) {
      const r = await canal.leer(estadoFamilia.desde, Date.now() + 86400000);
      lleno = r.mensajes.length >= 50;
      for (const m of r.mensajes) {
        if (!sigue()) break;
        if (m.x) await ordenFamilia(JSON.stringify(m.x), m.t);
        estadoFamilia.desde = m.id;
        guardar("familia_desde", m.id);
      }
    }
    if (sigue()) {
      const x = { dia: fechaIso(new Date()), agenda: estadoTv.agenda, tomas: estadoTv.tomas, desde: estadoFamilia.desde }, h = JSON.stringify(x);
      if (h !== estadoFamilia.publicado) { await canal.ponerEstado(x); estadoFamilia.publicado = h; }
    }
    estadoFamilia.fallos = 0;
    traerFotos();
  } catch (e) { estadoFamilia.fallos++; }
  estadoFamilia.ocupada = false;
  if (!sigue()) estadoFamilia.canal = null;
  avisarMensajes();
  programarFamilia();
}

// La agenda ha cambiado aqui: la familia lo ve en la siguiente vuelta, que se adelanta.
function publicarFamilia() {
  if (!estadoFamilia.url || estadoFamilia.ocupada || estadoFamilia.fallos) return;
  clearTimeout(estadoFamilia.reloj);
  estadoFamilia.reloj = setTimeout(vueltaFamilia, 800);
}

// ---- Mensajes sin servidor de casa: se guardan en este aparato ----

function guardarMensajesAqui() {
  guardar("mensajes_aqui", estadoTv.mensajes.filter((x) => x.aqui));
  pintarMensajes();
}

function ponerMensajeAqui(de, texto, propio, cid, fotos, cuando) {
  const ahora = new Date(cuando || Date.now()), ult = estadoTv.mensajes[estadoTv.mensajes.length - 1];
  const m = { id: Math.max(Date.now(), ult ? ult.id + 1 : 0), cid: cid || "", de: de, hora: horaTxt(ahora), dia: fechaIso(ahora), t: ahora.getTime(), texto: texto, propio: propio, media: "", tipo: "", aqui: true };
  if (fotos && fotos.length) { m.fotos = fotos; m.media = "aqui:" + fotos[0].a; m.tipo = fotos[0].tipo.startsWith("video/") ? "video" : "foto"; }
  estadoTv.mensajes = estadoTv.mensajes.concat(m).slice(-MAX_MENSAJES_AQUI);
  guardarMensajesAqui();
  return m;
}

function mensajeDeFamilia(x, cuando) {
  if (typeof x !== "object" || x.propio) return;
  const de = String(x.de || "").trim().slice(0, 30) || "Familia", texto = String(x.texto || "").trim().slice(0, 500), cid = String(x.cid || "").slice(0, 40);
  const fotos = (Array.isArray(x.fotos) ? x.fotos : []).filter(canalArchivoBueno).slice(0, MAX_FOTOS).map((f) => ({ a: f.a, n: f.n, tipo: f.tipo }));
  if ((!texto && !fotos.length) || (cid && estadoTv.mensajes.some((m) => m.cid === cid))) return;
  const m = ponerMensajeAqui(de, texto, false, cid, fotos, cuando);
  if (canalClaveBuena(x.parchis)) m.parchis = x.parchis;
  if (ponerCarino(m, x) || m.parchis) guardarMensajesAqui();
  estadoFamilia.avisados.push(m);
}

// Lo que escribe Mery. Si no hay internet, se manda solo cuando vuelva.
// parchis: la clave de una partida, si es una invitacion. gesto: un beso, un abrazo...
function contestarFamilia(texto, parchis, gesto) {
  const cid = "tv-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  const m = ponerMensajeAqui(NOMBRE_USUARIO, texto, true, cid);
  if (gesto) { m.gesto = gesto; guardarMensajesAqui(); }
  if (!estadoFamilia.url) return;
  m.espera = true;
  if (parchis) m.parchis = parchis;
  estadoFamilia.salida.push({ cid: cid, de: NOMBRE_USUARIO, texto: texto, propio: true, parchis: parchis || undefined, gesto: gesto || undefined });
  guardar("familia_salida", estadoFamilia.salida);
  guardarMensajesAqui();
  vueltaFamilia();
}

// ---- Aviso en grande: se queda en la pantalla hasta que Mery pulsa ----

function avisarMensajes(aqui) {
  const n = estadoFamilia.avisados.length;
  // Una pastilla va antes que un mensaje. Con los mensajes delante, basta con decirlo.
  if (!n || estadoAvisos.actual) return;
  const m = estadoFamilia.avisados[n - 1], texto = textoMensaje(m);
  const titulo = n > 1 ? "Tienes " + n + " mensajes nuevos. El último, de " + m.de : "Mensaje de " + m.de;
  if (!aqui && pilaVentanas.length && pilaVentanas[pilaVentanas.length - 1].modal.id === "moduloMensajes") {
    estadoFamilia.avisados = [];
    mostrarAviso(titulo + ": " + texto);
    return;
  }
  let modal = document.getElementById("moduloMensajeNuevo");
  const clave = m.cid + "|" + n;
  if (modal && modal.classList.contains("abierta") && modal.dataset.clave === clave) return;
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "moduloMensajeNuevo";
    modal.className = "ventana-tv ventana-aviso";
    document.body.appendChild(modal);
  }
  modal.dataset.clave = clave;
  modal.innerHTML = dibujoCarino(m) + '<div class="aviso-hora">' + esc(m.hora) + '</div><div class="aviso-tit">' + esc(titulo) + '</div><div class="aviso-txt">' + esc(texto) +
    '</div><div class="ventana-botones"><button id="btnVerMensaje" class="btn-voz btn-grande focusable" tabindex="0">' + (botonCarino(m) ? botonCarino(m) : m.parchis ? "Jugar" : m.fotos ? "Ver " + (m.tipo === "video" ? "el vídeo" : m.fotos.length > 1 ? "las fotos" : "la foto") : "Contestar") +
    '</button><button id="btnMensajeVale" class="btn-voz btn-grande btn-gris focusable" tabindex="0">Vale</button></div>';
  const abierto = Date.now();
  document.getElementById("btnMensajeVale").onclick = cerrarMensajeNuevo;
  document.getElementById("btnVerMensaje").onclick = () => { cerrarMensajeNuevo(); if (m.parchis) { entrarRed(m.parchis); return; } if (abrirCarino(m, true)) return; abrirMensajes(); if (m.fotos) abrirMensaje(m); };
  bajarVolumen(true);
  abrirVentana(modal, "#btnMensajeVale", cerrarMensajeNuevo, () => Date.now() - abierto < GUARDA_PULSACION_MS);
  pitar();
  setTimeout(() => { if (modal.classList.contains("abierta") && modal.dataset.clave === clave && !estadoAvisos.actual) hablar(titulo + ": " + texto); }, 2600);
}

function cerrarMensajeNuevo() {
  estadoFamilia.avisados = [];
  callar();
  if (!estadoAvisos.actual) bajarVolumen(false);
  cerrarVentana(document.getElementById("moduloMensajeNuevo"));
}
// Las respuestas que en la version 2.1 se quedaron esperando a un servidor que no hay pasan a verse aqui.
function guardarSueltosAqui() {
  if (estadoTv.clave) return;
  const sueltos = estadoTv.pendientes;
  estadoTv.pendientes = [];
  guardar("pendientes", []);
  sueltos.forEach((m) => ponerMensajeAqui(m.de, m.texto, true, m.cid));
}

// Lo que llega de otro movil se revisa entero antes de guardarlo. Devuelve el item limpio, o null.
function revisarOrden(x) {
  if (!x || typeof x !== "object") return null;
  const cita = x.tipo === "cita", texto = String(x.texto || "").trim().slice(0, 200), hora = String(x.hora || ""), fecha = String(x.fecha || "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora) || !texto) return null;
  if (cita && (!/^\d{4}-\d\d-\d\d$/.test(fecha) || isNaN(diaDe(fecha)) || fechaIso(diaDe(fecha)) !== fecha)) return null;
  const dias = Array.isArray(x.dias) ? DIAS_SEMANA.map((_, i) => i).filter((i) => x.dias.includes(i)) : [];
  const id = estadoTv.agenda.some((a) => a.id === x.id) ? x.id : "";
  return { id: id, tipo: cita ? "cita" : "pastilla", hora: hora, texto: texto, fecha: cita ? fecha : "", dias: cita ? [] : dias };
}

// Lo que ha mandado un movil de la familia, ya descifrado.
async function ordenFamilia(json, cuando) {
  if (estadoTv.clave) return;
  let o = null;
  try { o = JSON.parse(json); } catch (e) { return; }
  if (!o || typeof o !== "object") return;
  if (o.mensaje) { mensajeDeFamilia(o.mensaje, cuando); return; }
  if (o.borrar) {
    const a = estadoTv.agenda.find((y) => y.id === o.borrar);
    if (!a) return;
    estadoTv.agenda = estadoTv.agenda.filter((y) => y !== a);
    guardarAgendaAqui();
    mostrarAviso("La familia ha borrado: " + a.texto);
    return;
  }
  const item = revisarOrden(o);
  if (item && await guardarItem(item)) mostrarAviso("La familia ha apuntado: " + item.texto + ", " + (item.tipo === "cita" ? fechaLarga(item.fecha) + ", " : "") + "a las " + item.hora);
}
