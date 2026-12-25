// Sin la Raspberry, este aparato deja que la familia mande mensajes y apunte pastillas y citas desde su movil: escanean el codigo y sale una pagina.
// Solo en la misma wifi, con la app abierta y con la clave que va dentro del codigo.
const PUERTO_FAMILIA = 8090;
const MAX_MENSAJES_AQUI = 60;
const estadoFamilia = { url: "", clave: leerGuardado("familia_clave", ""), motivo: "" };

function claveNueva() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Con la Raspberry la agenda vive en ella, asi que esta puerta se queda cerrada.
function encenderFamilia() {
  estadoFamilia.url = "";
  if (estadoTv.clave || !window.MeryVoz || !window.MeryVoz.abrirFamilia) return false;
  if (!estadoFamilia.clave) { estadoFamilia.clave = claveNueva(); guardar("familia_clave", estadoFamilia.clave); }
  try {
    const base = window.MeryVoz.abrirFamilia(PUERTO_FAMILIA, estadoFamilia.clave);
    if (base) { estadoFamilia.url = base + "/f#k=" + estadoFamilia.clave; publicarFamilia(); }
  } catch (e) {}
  return !!estadoFamilia.url;
}

function publicarFamilia() {
  if (!estadoFamilia.url) return;
  if (estadoTv.clave) { apagarFamilia(); return; }
  try { window.MeryVoz.publicarFamilia(JSON.stringify({ dia: fechaIso(new Date()), agenda: estadoTv.agenda, tomas: estadoTv.tomas,
    mensajes: estadoTv.mensajes.filter((m) => m.aqui) })); } catch (e) {}
}

function apagarFamilia() {
  estadoFamilia.url = "";
  try { window.MeryVoz.cerrarFamilia(); } catch (e) {}
}

// Deja sin acceso a los moviles que ya habian entrado. La clave nueva se hace al volver a abrir la puerta.
function cambiarClaveFamilia() {
  apagarFamilia();
  estadoFamilia.clave = "";
}

// ---- Mensajes sin servidor: se guardan en este aparato ----

function ponerMensajeAqui(de, texto, propio, cid) {
  const ahora = new Date(), ult = estadoTv.mensajes[estadoTv.mensajes.length - 1];
  const m = { id: Math.max(Date.now(), ult ? ult.id + 1 : 0), cid: cid || "", de: de, hora: horaTxt(ahora), dia: fechaIso(ahora), texto: texto, propio: propio, media: "", tipo: "", aqui: true };
  estadoTv.mensajes = estadoTv.mensajes.concat(m).slice(-MAX_MENSAJES_AQUI);
  guardar("mensajes_aqui", estadoTv.mensajes.filter((x) => x.aqui));
  pintarMensajes();
  publicarFamilia();
}

function mensajeDeFamilia(x) {
  if (typeof x !== "object") return;
  const de = String(x.de || "").trim().slice(0, 30) || "Familia", texto = String(x.texto || "").trim().slice(0, 500), cid = String(x.cid || "").slice(0, 40);
  if (!texto || (cid && estadoTv.mensajes.some((m) => m.cid === cid))) return;
  ponerMensajeAqui(de, texto, false, cid);
  mostrarAviso("Nuevo mensaje de " + de + ": " + texto);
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

// La llama la parte de Android con lo que ha mandado un movil de la familia.
async function ordenFamilia(json) {
  if (estadoTv.clave) return;
  let o = null;
  try { o = JSON.parse(json); } catch (e) { return; }
  if (!o || typeof o !== "object") return;
  if (o.mensaje) { mensajeDeFamilia(o.mensaje); return; }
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
