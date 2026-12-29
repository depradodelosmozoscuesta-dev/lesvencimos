const INTERVALO_BIBLIOTECA_MS = 8000;
const estadoMusicaTv = {
  abierta: false,
  pestana: "audio",
  borrando: false,
  candados: false,
  audios: [],
  videos: [],
  reproduciendo: false,
  actual: null,
  estadoDescarga: "",
  descargando: false,
  mensajeDicho: "",
  huella: "",
  audio: null,
  timerPoll: null
};

function asegurarAudioMusica() {
  if (!estadoMusicaTv.audio) {
    const a = estadoMusicaTv.audio = new Audio();
    a.preload = "none";
    a.onended = siguienteCancion;
    a.onerror = () => {
      if (!estadoMusicaTv.reproduciendo) return;
      const titulo = estadoMusicaTv.actual.titulo;
      terminarMusica();
      mostrarAviso("No se pudo reproducir " + titulo);
    };
  }
  return estadoMusicaTv.audio;
}

function terminarMusica() {
  estadoMusicaTv.reproduciendo = false;
  estadoMusicaTv.actual = null;
  const a = asegurarAudioMusica();
  a.pause();
  a.removeAttribute("src");
  a.load();
  pintarMusicaTv();
}

function detenerMusicaTv(silencioso) {
  terminarMusica();
  if (!silencioso) mostrarAviso("Música parada");
}

// Al acabar una cancion sigue la de abajo en la lista, y despues de la ultima vuelve a la primera.
function siguienteCancion() {
  const lista = mediosDe("audio");
  const i = estadoMusicaTv.actual ? lista.findIndex((x) => x.url === estadoMusicaTv.actual.url) : -1;
  if (!lista.length) { terminarMusica(); return; }
  reproducirCancion(lista[(i + 1) % lista.length]);
}

// Primero lo que guarda el motor de este aparato y luego lo que tenga el servidor de casa, si lo hay.
function mediosDe(tipo) {
  return mediosMotor(tipo).concat(tipo === "audio" ? estadoMusicaTv.audios : estadoMusicaTv.videos);
}

function urlDe(it) { return it.motor ? urlMotor(it.motor) : urlMedia(it.url); }

async function reproducirCancion(it) {
  if (estadoRadioTv.reproduciendo) detenerRadioTv(true);
  const a = asegurarAudioMusica();
  estadoMusicaTv.actual = it;
  estadoMusicaTv.reproduciendo = true;
  a.src = urlDe(it);
  a.volume = estadoAvisos.actual ? 0.12 : 1;
  pintarMusicaTv();
  // Del fallo de verdad se encarga onerror; aqui solo se evita un error suelto si se cambia de cancion.
  try { await a.play(); } catch (e) {}
}

async function cargarBibliotecaPi() {
  const e = estadoMusicaTv;
  try {
    if (!estadoTv.servidorDetectado) await detectarServidorPi();
    if (!conRaspberry()) throw new Error("sin servidor");
    const r = await pedir(SERVIDOR_PI_URL + "/api/biblioteca");
    if (!r.ok) throw new Error("servidor");
    const d = r.datos, dl = d.descarga;
    if (e.descargando && dl.mensaje !== e.mensajeDicho && !dl.mensaje.startsWith("Bajando")) mostrarAviso(dl.mensaje);
    e.mensajeDicho = dl.mensaje;
    e.audios = d.audios;
    e.videos = d.videos;
    e.descargando = dl.activa;
    e.estadoDescarga = dl.mensaje + (dl.cola.length ? " · Esperando: " + dl.cola.join(", ") : "") + " · " + d.libre_gb.toLocaleString("es-ES") + " GB libres";
  } catch (err) {
    e.estadoDescarga = hayMotor() ? "" : estadoTv.clave ? "El servidor de casa está apagado, y lo descargado está en él. Mira en Conectar móvil" : "Escribe lo que quieres y pulsa Ver en YouTube";
  }
  pintarMusicaTv();
}

async function mandarAlPi(ruta, datos, dicho) {
  try {
    const r = await enviarJson(ruta, datos);
    mostrarAviso(r.ok ? dicho : r.datos.error || "No se ha podido");
  } catch (e) { mostrarAviso("No responde el servidor de casa"); }
  cargarBibliotecaPi();
}
// La ventana se monta una sola vez: asi el foco no se rompe al actualizar la lista.
function asegurarModalMusica() {
  let modal = document.getElementById("moduloMusicaTv");
  if (modal) return modal;
  const boton = (id, texto) => '<button id="' + id + '" class="btn-voz focusable" tabindex="0">' + texto + "</button>";
  modal = crearVentana("moduloMusicaTv", "Música", '<div id="txtEstadoMusica" class="ventana-estado"></div>' +
    barraBuscar("Musica", "", hayMotor() ? [["btnTraerMusica", "Traer"], ["btnYoutube", "Ver en YouTube"]] : [["btnYoutube", "Ver en YouTube"], ["btnTraerMusica", "Descargar"]]) +
    '<div id="colaMotor"></div>' +
    '<div id="filaMusica" class="ventana-botones">' + boton("btnStopMusica", "Parar") +
      boton("btnSigMusica", "Siguiente ▶") + boton("btnFavMusica", "☆ Me gusta") + boton("btnBorrarMusica", "Borrar...") +
      boton("btnCandado", "") + boton("btnCaducan", "") + "</div>" +
    '<div id="listaMediosTv" class="lista-medios"></div>' +
    '<div class="ventana-botones" id="filaGustos"></div>', cerrarMusicaTv);
  const alPulsar = (id, fn) => { document.getElementById(id).onclick = fn; };
  alPulsar("btnStopMusica", () => detenerMusicaTv(false));
  alPulsar("btnSigMusica", siguienteCancion);
  alPulsar("btnFavMusica", () => {
    const it = estadoMusicaTv.actual;
    if (!it) { mostrarAviso("Pon primero una canción"); return; }
    if (it.motor) { gustarMotor(it); return; }
    mandarAlPi("/api/medio", { accion: "favorito", tipo: "audio", archivo: it.archivo }, esFavorita(it) ? "Quitada de favoritas" : "Guardada en favoritas");
  });
  alPulsar("btnBorrarMusica", () => {
    estadoMusicaTv.borrando = !estadoMusicaTv.borrando;
    estadoMusicaTv.candados = false;
    pintarMusicaTv();
    mostrarAviso(estadoMusicaTv.borrando ? "Elige lo que quieres borrar" : "No se borra nada");
  });
  alPulsar("btnCandado", alternarCandados);
  alPulsar("btnCaducan", alternarCaducan);
  // Lo que se escribe tambien filtra la musica que ya hay guardada.
  document.getElementById("txtMusica").oninput = pintarMusicaTv;
  // La tecla Intro descarga si se puede y, si no, abre YouTube.
  prepararBarra("Musica", (t) => { if (sePuedeTraer()) traerMusica(t, false); else abrirFuera("youtube", t); });
  alPulsar("btnYoutube", () => { const t = textoBarra("Musica"); if (t) abrirFuera("youtube", t); });
  alPulsar("btnTraerMusica", () => { const t = textoBarra("Musica"); if (t) traerMusica(t, false); });
  pintarGustos();
  return modal;
}

function esFavorita(it) {
  return mediosDe("audio").some((x) => x.url === it.url && x.favorito);
}

function sePuedeTraer() { return hayMotor() || conRaspberry(); }

// La trae el motor de la app. Sin el, el servidor de casa: la Raspberry, o Termux en este mismo movil.
function traerMusica(texto, otra) {
  if (hayMotor()) { traerConMotor(texto, otra); return; }
  if (!conRaspberry()) { mostrarAviso(estadoTv.clave ? "El servidor de casa está apagado. Si está en este móvil, abre Termux y escribe mery." :
    "Para descargar hay que poner el servidor de casa en Termux o en la Raspberry. Mientras, puedes verlo en YouTube."); return; }
  estadoMusicaTv.descargando = true;
  mandarAlPi("/api/descargar", { tipo: estadoMusicaTv.pestana, consulta: texto, otra: otra }, "Buscando " + (otra ? "algo nuevo de " : "") + texto);
}

// Botones de gustos, para no tener que escribir con el mando. La familia los cambia desde el movil.
function pintarGustos() {
  const fila = document.getElementById("filaGustos");
  if (!fila) return;
  conservarFoco(fila, () => {
    fila.innerHTML = '<span class="ventana-estado">Algo de:</span>' + estadoTv.busquedas.map((b, i) =>
      '<button class="btn-voz btn-gris focusable" data-k="gusto-' + i + '" tabindex="0">' + esc(b) + "</button>").join("");
    fila.querySelectorAll("button").forEach((b, i) => {
      b.onclick = () => { if (sePuedeTraer()) traerMusica(estadoTv.busquedas[i], true); else abrirFuera("youtube", estadoTv.busquedas[i]); };
    });
  });
}

function pintarMusicaTv() {
  const e = estadoMusicaTv;
  if (!document.getElementById("moduloMusicaTv")) return;
  const esAudio = e.pestana === "audio";
  document.getElementById("txtEstadoMusica").textContent = (e.actual ? "Suena: " + e.actual.titulo + " · " : "") + [hayMotor() ? textoMotor() : "", e.estadoDescarga].filter((x) => x).join(" · ");
  pintarColaMotor(document.getElementById("colaMotor"));
  const todo = mediosDe(e.pestana);
  ["btnStopMusica", "btnSigMusica", "btnFavMusica"].forEach((id) => { document.getElementById(id).hidden = !esAudio; });
  document.getElementById("btnBorrarMusica").textContent = e.borrando ? "No borrar" : "Borrar...";
  document.getElementById("btnFavMusica").textContent = e.actual && esFavorita(e.actual) ? "★ Favorita" : "☆ Me gusta";
  const buscado = sinTildes(document.getElementById("txtMusica").value);
  const lista = todo.filter((x) => sinTildes(x.titulo).includes(buscado));
  // Sin nada guardado, estos botones no sirven.
  document.getElementById("filaMusica").hidden = !todo.length;
  pintarCandados();
  const huella = JSON.stringify([e.pestana, lista, e.candados, lista.map(plazoMotor), e.actual && e.actual.url, e.borrando, estadoTv.clave, estadoMotor.base]);
  if (huella === e.huella) return;
  e.huella = huella;
  const cont = document.getElementById("listaMediosTv");
  conservarFoco(cont, () => {
    cont.innerHTML = lista.length ? "" : '<div class="ventana-estado">' + (buscado ? "No hay nada guardado con ese nombre." : (esAudio ? "Aquí sale la música descargada. Todavía no hay ninguna." : "Aquí salen los vídeos descargados. Todavía no hay ninguno.")) + "</div>";
    lista.forEach((it, i) => {
      const suena = e.actual && it.url === e.actual.url;
      const btn = document.createElement("button");
      btn.className = "card-mini focusable" + (suena ? " sonando" : "") + (e.borrando ? " borrar" : "");
      btn.tabIndex = 0;
      btn.setAttribute("data-k", it.url);
      btn.innerHTML = "<strong>" + (it.favorito ? "★ " : "") + esc(it.titulo) + "</strong><small>" +
        (e.borrando ? "Pulsa para borrar" : e.candados ? (it.fijo ? "🔒 Pulsa para quitar el candado" : "Pulsa para poner el candado") : (suena ? "Sonando ahora" : esc(plazoMotor(it) + (it.autor ? it.autor + " · " : "") + it.mb.toLocaleString("es-ES")) + " MB")) + "</small>";
      btn.onclick = () => {
        if (estadoMusicaTv.borrando) preguntarBorrar(it, esAudio);
        else if (estadoMusicaTv.candados) candadoMotor(it);
        else if (esAudio) reproducirCancion(it);
        else abrirVisorTv(lista.map((x) => ({ tipo: "video", url: urlDe(x), titulo: x.titulo })), i);
      };
      cont.appendChild(btn);
    });
  });
}
function cerrarPregunta() { cerrarVentana(document.getElementById("moduloPregunta")); }

function preguntarBorrar(it, esAudio) {
  const modal = crearVentana("moduloPregunta", "¿Borrar?", '<div id="txtPregunta" class="aviso-txt"></div><div class="ventana-botones">' +
    '<button id="btnPreguntaNo" class="btn-voz btn-grande focusable" tabindex="0">No, dejarlo</button>' +
    '<button id="btnPreguntaSi" class="btn-voz btn-grande btn-rojo focusable" tabindex="0">Sí, borrarlo</button></div>', cerrarPregunta);
  document.getElementById("txtPregunta").textContent = it.titulo;
  document.getElementById("btnPreguntaNo").onclick = cerrarPregunta;
  document.getElementById("btnPreguntaSi").onclick = () => {
    cerrarPregunta();
    if (estadoMusicaTv.actual && estadoMusicaTv.actual.url === it.url) terminarMusica();
    estadoMusicaTv.borrando = false;
    if (it.motor) { mandarAlMotor({ op: "borrar", id: it.motor }, "Borrado: " + it.titulo); return; }
    mandarAlPi("/api/medio", { accion: "borrar", tipo: esAudio ? "audio" : "video", archivo: it.archivo }, "Borrado: " + it.titulo);
  };
  abrirVentana(modal, "#btnPreguntaNo", cerrarPregunta);
  hablar("¿Borrar " + it.titulo + "?");
}

function abrirMusicaTv() { abrirMedios("audio"); }
function abrirVideosTv() { abrirMedios("video"); }

// La misma ventana sirve para las dos cosas: cambian el titulo, la lista y lo que se descarga.
function abrirMedios(cual) {
  const modal = asegurarModalMusica(), campo = document.getElementById("txtMusica"), esAudio = cual === "audio";
  if (estadoMusicaTv.pestana !== cual) campo.value = "";
  estadoMusicaTv.abierta = true;
  estadoMusicaTv.borrando = estadoMusicaTv.candados = false;
  estadoMusicaTv.pestana = cual;
  modal.querySelector("h2").textContent = esAudio ? "Música" : "Vídeo";
  campo.placeholder = esAudio ? "Escribe una canción o un cantante" : "Escribe qué vídeo quieres, o pega un enlace";
  campo.setAttribute("aria-label", campo.placeholder);
  campo.maxLength = 300;
  pintarMusicaTv();
  abrirVentana(modal, "#listaMediosTv .focusable", cerrarMusicaTv);
  if (hayMotor()) { mirarMotor(true); refrescarMotor(); }
  cargarBibliotecaPi().then(() => {
    // La primera vez la lista llega despues de abrir: el mando pasa a la primera cancion.
    const primera = modal.querySelector("#listaMediosTv .focusable");
    if (primera && zonaActiva() === modal && document.activeElement.classList.contains("btn-cerrar")) primera.focus();
  });
  clearInterval(estadoMusicaTv.timerPoll);
  estadoMusicaTv.timerPoll = setInterval(cargarBibliotecaPi, INTERVALO_BIBLIOTECA_MS);
}

function cerrarMusicaTv() {
  estadoMusicaTv.abierta = false;
  clearInterval(estadoMusicaTv.timerPoll);
  cerrarVentana(asegurarModalMusica());
}
