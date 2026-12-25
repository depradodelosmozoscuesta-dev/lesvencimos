// Visor a pantalla entera para fotos y videos, con botones grandes propios.
const SALTO_SEG = 30;
const OCULTAR_BARRA_MS = 5000;
const estadoVisor = { lista: [], indice: 0, ocultar: null };

function pararOtrosSonidos() {
  if (estadoRadioTv.reproduciendo) detenerRadioTv(true);
  if (estadoMusicaTv.reproduciendo) detenerMusicaTv(true);
}

// lista: [{ tipo: "foto" | "video", url, titulo }]
function abrirVisorTv(lista, indice) {
  let modal = document.getElementById("visorMediaTv");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "visorMediaTv";
    modal.className = "ventana-tv";
    document.body.appendChild(modal);
  }
  estadoVisor.lista = lista;
  estadoVisor.indice = Math.max(0, indice);
  pintarVisor();
  abrirVentana(modal, lista[estadoVisor.indice].tipo === "video" ? "#btnVisorPausa" : "#btnCerrarVisor", cerrarVisorTv, teclaVisor);
}

function soltarVideo() {
  const v = document.getElementById("videoVisorTv");
  if (v) { v.onerror = v.onended = null; v.pause(); v.removeAttribute("src"); v.load(); }
}

function pintarVisor() {
  const modal = document.getElementById("visorMediaTv"), n = estadoVisor.lista.length, i = estadoVisor.indice;
  const x = estadoVisor.lista[i], esVid = x.tipo === "video";
  soltarVideo();
  const boton = (id, txt, si) => (si ? '<button id="' + id + '" class="btn-voz focusable" tabindex="0">' + txt + "</button>" : "");
  modal.innerHTML = '<div id="visorContenido"></div><div id="visorBarra"><div class="visor-tit">' + esc(x.titulo) +
    ' <span id="txtVisorTiempo"></span></div><div class="ventana-botones">' + boton("btnVisorAnt", "◀ Anterior", i > 0) +
    boton("btnVisorMenos", "− " + SALTO_SEG + " s", esVid) + boton("btnVisorPausa", "Pausa", esVid) + boton("btnVisorMas", "+ " + SALTO_SEG + " s", esVid) +
    boton("btnVisorSig", "Siguiente ▶", i < n - 1) + boton("btnCerrarVisor", "Cerrar", true) + "</div></div>";
  const zona = document.getElementById("visorContenido");
  const fallo = () => { zona.innerHTML = '<div class="visor-error">No se ha podido abrir. Puede que el servidor de casa esté apagado o que el archivo ya no esté.</div>'; mostrarBarra(); };
  const pulsar = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  pulsar("btnVisorAnt", () => moverVisor(-1));
  pulsar("btnVisorSig", () => moverVisor(1));
  pulsar("btnCerrarVisor", cerrarVisorTv);
  pulsar("btnVisorPausa", alternarPausaVisor);
  pulsar("btnVisorMenos", () => saltarVisor(-SALTO_SEG));
  pulsar("btnVisorMas", () => saltarVisor(SALTO_SEG));
  if (!x.url) { fallo(); return; }
  const el = document.createElement(esVid ? "video" : "img");
  el.onerror = fallo;
  el.src = x.url;
  zona.appendChild(el);
  if (esVid) {
    pararOtrosSonidos();
    el.id = "videoVisorTv";
    el.onplay = el.onpause = pintarTiempoVisor;
    el.ontimeupdate = pintarTiempoVisor;
    el.onended = () => { mostrarBarra(); };
    el.play().catch(() => {});
  }
  mostrarBarra();
}

function pintarTiempoVisor() {
  const v = document.getElementById("videoVisorTv"), txt = document.getElementById("txtVisorTiempo");
  if (!v || !txt) return;
  const f = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  txt.textContent = isFinite(v.duration) ? "· " + f(v.currentTime) + " de " + f(v.duration) : "";
  const b = document.getElementById("btnVisorPausa");
  if (b) b.textContent = v.paused ? "Seguir" : "Pausa";
}

function moverVisor(d) {
  estadoVisor.indice += d;
  pintarVisor();
  const b = document.getElementById(d > 0 ? "btnVisorSig" : "btnVisorAnt") || document.getElementById("btnCerrarVisor");
  b.focus();
}

function alternarPausaVisor() {
  const v = document.getElementById("videoVisorTv");
  if (!v) return;
  if (v.paused) v.play().catch(() => {}); else v.pause();
  mostrarBarra();
}

function saltarVisor(seg) {
  const v = document.getElementById("videoVisorTv");
  if (!v || !isFinite(v.duration)) return;
  v.currentTime = Math.min(Math.max(0, v.currentTime + seg), Math.max(0, v.duration - 1));
  mostrarBarra();
}

function mostrarBarra() {
  const barra = document.getElementById("visorBarra");
  if (!barra) return;
  barra.classList.remove("oculta");
  clearTimeout(estadoVisor.ocultar);
  estadoVisor.ocultar = setTimeout(() => {
    const v = document.getElementById("videoVisorTv");
    if (v && !v.paused && !v.ended) barra.classList.add("oculta");
  }, OCULTAR_BARRA_MS);
}

// Con los botones escondidos, la primera tecla solo los vuelve a sacar. Atras cierra siempre.
function teclaVisor(ev) {
  if (ev.key === "MediaPlayPause" || ev.key === "MediaPlay" || ev.key === "MediaPause") { alternarPausaVisor(); return true; }
  const barra = document.getElementById("visorBarra");
  const estaba = barra && barra.classList.contains("oculta");
  mostrarBarra();
  return !!estaba && ev.key !== "Escape" && ev.key !== "Backspace";
}

function cerrarVisorTv() {
  const modal = document.getElementById("visorMediaTv");
  clearTimeout(estadoVisor.ocultar);
  soltarVideo();
  modal.innerHTML = "";
  cerrarVentana(modal);
}
