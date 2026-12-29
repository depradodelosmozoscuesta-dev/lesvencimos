// El motor de la Fonoteca M4, que va dentro de la app: trae canciones y videos y los guarda en este mismo aparato.
const ESPERA_MOTOR_MS = 70000;
const CADA_BAJANDO_MS = 1500;
const LIBRE_MINIMO_GB = 2;
const estadoMotor = { estado: "no", aviso: "", base: "", datos: null, numero: 0, esperando: {}, pendientes: [], vistas: null, reloj: null };

function hayMotor() { return estadoMotor.estado !== "no"; }

// Enciende el motor si hace falta y apunta como va. La primera vez tarda, porque se prepara.
function mirarMotor(encender) {
  const e = estadoMotor;
  try {
    const d = JSON.parse(encender ? window.MeryVoz.motorEnciende() : window.MeryVoz.motorDice());
    e.estado = d.estado || "no";
    e.aviso = d.aviso || "";
    e.base = d.base || "";
  } catch (err) { e.estado = "no"; }
  return e.estado;
}

// Android contesta aqui a cada recado.
function motorContesta(numero, codigo, texto) {
  const fin = estadoMotor.esperando[numero];
  delete estadoMotor.esperando[numero];
  if (!fin) return;
  let datos = {};
  try { datos = JSON.parse(texto); } catch (e) {}
  fin({ ok: codigo >= 200 && codigo < 300, datos: datos });
}

// Sin datos pregunta como esta todo; con datos manda una orden.
function pedirMotor(datos) {
  return new Promise((ok) => {
    const n = ++estadoMotor.numero;
    estadoMotor.esperando[n] = ok;
    setTimeout(() => motorContesta(n, 0, "{}"), ESPERA_MOTOR_MS);
    try { window.MeryVoz.motorPide(n, datos ? JSON.stringify(datos) : ""); } catch (e) { motorContesta(n, 0, "{}"); }
  });
}

async function mandarAlMotor(datos, dicho) {
  const r = await pedirMotor(datos);
  if (!r.ok) mostrarAviso(r.datos.error || "El motor de la música no contesta");
  else if (dicho) mostrarAviso(dicho);
  await refrescarMotor();
  return r;
}

function urlMotor(id) { return estadoMotor.base + "medios/" + id; }

// Lo guardado, con la misma forma que lo del servidor de casa.
function mediosMotor(tipo) {
  const d = estadoMotor.datos;
  if (!d) return [];
  const gustan = leerGuardado("me_gustan", []);
  return d.archivos.filter((x) => x.tipo === tipo).sort((a, b) => b.creado - a.creado).map((x) =>
    ({ motor: x.id, tipo: x.tipo, url: "motor:" + x.id, titulo: x.titulo, autor: x.autor && x.autor !== "Fonoteca" ? x.autor : "", mb: Math.round(x.tamano / 100000) / 10, favorito: gustan.includes(x.id), fijo: x.fijo, caduca: x.caduca }))
    .sort((a, b) => b.favorito - a.favorito);
}

function videosCaducan() { return leerGuardado("videos_caducan", true); }

// Lo que pone debajo del titulo: el candado, o cuanto le queda.
function plazoMotor(it) {
  if (!it.motor) return "";
  if (it.fijo) return it.tipo === "video" ? "🔒 · " : "";
  const dias = Math.max(1, Math.ceil((it.caduca * 1000 - Date.now()) / 86400000));
  return "Se borra en " + dias + (dias === 1 ? " día · " : " días · ");
}

function colaMotor() {
  return estadoMotor.datos ? estadoMotor.datos.cola.filter((t) => t.estado !== "lista" && t.estado !== "cancelada") : [];
}

function bajandoMotor() {
  return estadoMotor.pendientes.length > 0 || colaMotor().some((t) => t.estado === "espera" || t.estado === "bajando");
}

function textoMotor() {
  const e = estadoMotor;
  if (e.estado === "preparando") return (e.aviso || "Encendiendo el motor de la música") + ". Puede tardar un par de minutos.";
  if (e.estado === "error") return "El motor de la música no ha arrancado. Sal de aquí y vuelve a entrar." + (e.aviso ? " (" + e.aviso.slice(0, 120) + ")" : "");
  if (!e.datos) return "Encendiendo el motor de la música...";
  return "Escribe lo que quieres y pulsa Traer · " + (e.datos.movil.libre / 1e9).toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " GB libres";
}

let refrescoMotor = null;

// Se repite solo mientras hay algo en marcha o la ventana esta abierta.
function refrescarMotor() {
  if (!refrescoMotor) refrescoMotor = darVueltaMotor().finally(() => { refrescoMotor = null; });
  return refrescoMotor;
}

async function darVueltaMotor() {
  const e = estadoMotor;
  clearTimeout(e.reloj);
  mirarMotor(false);
  if (e.estado === "listo") {
    const r = await pedirMotor(null);
    if (r.ok) {
      e.datos = r.datos;
      await mandarPendientes();
      avisarTerminadas();
    }
  }
  pintarMusicaTv();
  if (estadoMusicaTv.abierta || bajandoMotor() || e.estado === "preparando") e.reloj = setTimeout(refrescarMotor, CADA_BAJANDO_MS);
}

// Lo pedido mientras el motor se preparaba sale en cuanto esta listo.
async function mandarPendientes() {
  const lista = estadoMotor.pendientes.splice(0);
  for (const p of lista) {
    // Como en la Fonoteca, lo que no lleva candado se borra a los tres dias. La musica lo lleva siempre; los videos, que pesan mucho, no.
    await pedirMotor({ op: "ajustes", conservar: p.tipo === "audio" || !videosCaducan() });
    const r = await pedirMotor(p);
    if (!r.ok) mostrarAviso(r.datos.error || "No se ha podido pedir " + p.consulta);
  }
  if (!lista.length) return;
  const r = await pedirMotor(null);
  if (r.ok) estadoMotor.datos = r.datos;
}

function traerConMotor(texto, otra) {
  const e = estadoMotor;
  if (e.estado === "error") mirarMotor(true);
  if (e.datos && e.datos.movil.libre < LIBRE_MINIMO_GB * 1e9) { mostrarAviso("Queda muy poco sitio. Borra antes algo que ya no quieras."); return; }
  const consulta = (otra ? "Algo de: " : "") + texto;
  if (e.pendientes.some((p) => p.consulta === consulta) || colaMotor().some((t) => t.consulta === consulta && t.estado !== "error")) { mostrarAviso("Ya lo estoy trayendo"); return; }
  // Lo escrito tambien filtra la lista: se vacia para que se vea lo que llega.
  document.getElementById("txtMusica").value = "";
  const rota = colaMotor().find((t) => t.consulta === consulta && t.estado === "error");
  if (rota) { mandarAlMotor({ op: "reintentar", id: rota.id }, "Lo intento otra vez"); return; }
  e.pendientes.push({ op: "descargar", tipo: estadoMusicaTv.pestana, consulta: consulta });
  mostrarAviso("Buscando " + (otra ? "algo de " : "") + texto);
  pintarMusicaTv();
  refrescarMotor();
}

// Al terminar, la cancion suena sola si la ventana esta abierta y no hay otra sonando.
function avisarTerminadas() {
  const e = estadoMotor, cola = e.datos.cola, antes = e.vistas;
  e.vistas = {};
  cola.forEach((t) => { e.vistas[t.id] = t.estado; });
  if (!antes) return;
  cola.forEach((t) => {
    if (antes[t.id] === t.estado) return;
    if (t.estado === "error") mostrarAviso("No se ha podido traer " + t.consulta.replace("Algo de: ", ""));
    if (t.estado !== "lista") return;
    const it = mediosMotor(t.tipo).find((x) => x.motor === t.archivo), m = estadoMusicaTv;
    if (it && t.tipo === "audio" && m.abierta && m.pestana === "audio" && !m.reproduciendo && !estadoAvisos.actual && zonaActiva().id === "moduloMusicaTv") reproducirCancion(it);
    else mostrarAviso("Ya está: " + (t.titulo || t.consulta));
  });
}

// La cola, con lo que lleva cada descarga y un boton para quitarla o repetirla.
function pintarColaMotor(caja) {
  const e = estadoMotor;
  const filas = e.pendientes.map((p) => ({ id: "", consulta: p.consulta, tipo: p.tipo, estado: "espera" })).concat(colaMotor()).filter((t) => t.tipo === estadoMusicaTv.pestana);
  const dice = (t) => (t.estado === "error" ? "No se ha podido traer" : t.estado === "bajando" ? (t.progreso ? "Descargando " + t.progreso + " %" : "Buscando...") : "Esperando turno");
  const huella = JSON.stringify(filas.map((t) => [t.id, t.consulta, dice(t)]));
  if (caja.dataset.huella === huella) return;
  caja.dataset.huella = huella;
  conservarFoco(caja, () => {
    caja.innerHTML = filas.map((t) => '<div class="fila-cola' + (t.estado === "error" ? " fallo" : "") + '"><div class="cola-txt"><strong>' + esc(t.consulta.replace("Algo de: ", "Algo de ")) + "</strong><small>" + dice(t) +
      '</small><span class="cola-barra"><span style="width:' + (Number(t.progreso) || 0) + '%"></span></span></div>' + (t.id ? (t.estado === "error" ?
        '<button class="btn-voz focusable" data-op="reintentar" data-id="' + esc(t.id) + '" data-k="r' + esc(t.id) + '" tabindex="0">Repetir</button><button class="btn-voz btn-gris focusable" data-op="limpiar_cola" data-id="" data-k="q' + esc(t.id) + '" tabindex="0">Quitar</button>' :
        '<button class="btn-voz btn-gris focusable" data-op="cancelar" data-id="' + esc(t.id) + '" data-k="c' + esc(t.id) + '" tabindex="0">Cancelar</button>') : "") + "</div>").join("");
    caja.querySelectorAll("button").forEach((b) => { b.onclick = () => mandarAlMotor({ op: b.dataset.op, id: b.dataset.id }); });
  });
  // Si se va la fila que tenia el mando, el mando vuelve al cuadro de buscar.
  if (document.activeElement === document.body) document.getElementById("btnTraerMusica").focus();
}

// Los dos botones que solo salen en Video: poner candados y decidir si se borran solos.
function pintarCandados() {
  const m = estadoMusicaTv, si = hayMotor() && m.pestana === "video";
  const uno = document.getElementById("btnCandado"), dos = document.getElementById("btnCaducan");
  uno.hidden = dos.hidden = !si;
  uno.textContent = m.candados ? "Listo" : "🔒 Candado...";
  dos.textContent = "Borrar solos a los 3 días: " + (videosCaducan() ? "Sí" : "No");
}

function alternarCandados() {
  const m = estadoMusicaTv;
  m.candados = !m.candados;
  m.borrando = false;
  pintarMusicaTv();
  if (m.candados) mostrarAviso("Elige el vídeo que quieres guardar siempre");
}

function alternarCaducan() {
  guardar("videos_caducan", !videosCaducan());
  mostrarAviso(videosCaducan() ? "Los vídeos nuevos sin candado se borran a los 3 días" : "Los vídeos nuevos se quedan guardados");
  pintarCandados();
}

function candadoMotor(it) {
  if (!it.motor) { mostrarAviso("Ese vídeo está en el servidor de casa y no caduca"); return; }
  mandarAlMotor({ op: "fijar", id: it.motor, fijo: !it.fijo }, it.fijo ? "Sin candado: se borra en 3 días" : "Con candado: no se borra solo");
}

function gustarMotor(it) {
  const gustan = leerGuardado("me_gustan", []), era = gustan.includes(it.motor);
  guardar("me_gustan", era ? gustan.filter((x) => x !== it.motor) : gustan.concat(it.motor));
  mostrarAviso(era ? "Quitada de favoritas" : "Guardada en favoritas");
  pintarMusicaTv();
}

window.addEventListener("DOMContentLoaded", () => {
  if (mirarMotor(false) === "no") return;
  // Se prepara un poco despues de abrir, para que el inicio salga sin esperar.
  setTimeout(() => { mirarMotor(true); refrescarMotor(); }, 4000);
});
