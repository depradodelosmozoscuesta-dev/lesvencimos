// Periodico: una noticia cada vez, en grande y leida en voz alta.
const estadoPeriodicoTv = {
  abierta: false,
  items: leerGuardado("noticias", []),
  hora: leerGuardado("noticias_hora", ""),
  indice: 0,
  estado: "",
  cargando: false
};

function asegurarModalPeriodico() {
  let modal = document.getElementById("moduloPeriodicoTv");
  if (modal) return modal;
  const btn = (id, txt) => '<button id="' + id + '" class="btn-voz btn-grande focusable" tabindex="0">' + txt + "</button>";
  modal = crearVentana("moduloPeriodicoTv", "Periódico", '<div id="txtEstadoPeriodico" class="ventana-estado"></div>' +
    '<div id="cajaNoticiaTv" class="periodico-caja"></div><div class="ventana-botones">' + btn("btnPerAnt", "◀ Anterior") +
    btn("btnPerSig", "Siguiente ▶") + btn("btnPerLeer", "Leer otra vez") + btn("btnPerCallar", "Callar") + btn("btnPerAct", "Actualizar") + "</div>" +
    barraBuscar("Noticias", "Buscar noticias de...", [["btnBuscarNoticias", "Buscar en internet"]]), cerrarPeriodicoTv);
  document.getElementById("btnPerAnt").onclick = () => moverNoticia(-1);
  document.getElementById("btnPerSig").onclick = () => moverNoticia(1);
  document.getElementById("btnPerLeer").onclick = leerNoticiaActual;
  prepararBarra("Noticias", (t) => abrirFuera("noticias", t));
  document.getElementById("btnPerCallar").onclick = callar;
  document.getElementById("btnPerAct").onclick = () => cargarNoticiasPi(true);
  return modal;
}

function pintarPeriodicoTv() {
  asegurarModalPeriodico();
  const e = estadoPeriodicoTv, total = e.items.length;
  const est = document.getElementById("txtEstadoPeriodico"), caja = document.getElementById("cajaNoticiaTv");
  if (!total) {
    est.textContent = "";
    caja.innerHTML = '<div><div class="periodico-tit">' + esc(e.estado || "Todavía no hay noticias") + "</div>" +
      '<div class="periodico-res">Hace falta internet para traerlas.</div></div>';
    return;
  }
  e.indice = (e.indice + total) % total;
  const n = e.items[e.indice];
  est.textContent = "Noticia " + (e.indice + 1) + " de " + total + (e.hora ? " · de las " + e.hora : "") + (e.estado ? " · " + e.estado : "");
  const foto = /^https:\/\//.test(n.imagen || "") ? '<img class="periodico-img" src="' + esc(n.imagen) + '" alt="" onerror="this.hidden=true">' : "";
  caja.classList.toggle("larga", (n.titulo + n.resumen).length > 300);
  caja.innerHTML = '<div><div class="periodico-fuente">' + esc(n.fuente) + '</div><div class="periodico-tit">' + esc(n.titulo) +
    '</div><div class="periodico-res">' + esc(n.resumen) + "</div></div>" + foto;
}

function leerNoticiaActual() {
  const n = estadoPeriodicoTv.items[estadoPeriodicoTv.indice];
  if (!n) return;
  pararOtrosSonidos();
  hablar(n.titulo + ". " + n.resumen);
}

function moverNoticia(delta) {
  if (!estadoPeriodicoTv.items.length) return;
  estadoPeriodicoTv.indice += delta;
  pintarPeriodicoTv();
  leerNoticiaActual();
}

async function cargarNoticiasPi(forzar) {
  const e = estadoPeriodicoTv;
  if (e.cargando) return;
  e.cargando = true;
  e.estado = "Buscando noticias...";
  pintarPeriodicoTv();
  try {
    const r = await traerNoticias(forzar);
    const antes = e.items[e.indice];
    if (r.items.length) {
      e.items = r.items;
      e.hora = r.hora;
      // Si ya estaba leyendo una noticia que sigue en la lista, no se le cambia.
      e.indice = Math.max(0, e.items.findIndex((x) => antes && x.titulo === antes.titulo));
      guardar("noticias", e.items);
      guardar("noticias_hora", e.hora);
    }
    e.estado = r.sin_internet ? "sin internet, son las últimas guardadas" : "";
    if (!e.items.length) e.estado = "No se han podido traer las noticias";
    pintarPeriodicoTv();
    const ahora = e.items[e.indice];
    if (e.abierta && ahora && (!antes || ahora.titulo !== antes.titulo)) leerNoticiaActual();
  } catch (err) {
    e.estado = "no se han podido traer las noticias";
    pintarPeriodicoTv();
    if (e.abierta && !e.items.length) mostrarAviso("No se han podido traer las noticias");
  } finally { e.cargando = false; }
}

function abrirPeriodicoTv() {
  estadoPeriodicoTv.abierta = true;
  pintarPeriodicoTv();
  abrirVentana(asegurarModalPeriodico(), "#btnPerSig", cerrarPeriodicoTv);
  leerNoticiaActual();
  cargarNoticiasPi(false);
}

function cerrarPeriodicoTv() {
  estadoPeriodicoTv.abierta = false;
  callar();
  cerrarVentana(asegurarModalPeriodico());
}
