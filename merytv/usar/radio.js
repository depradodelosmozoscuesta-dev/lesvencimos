const RNE = "https://dispatcher.rndfnk.com/crtve/";
// urls: direcciones conocidas, en orden. Si no suena ninguna se busca "query" en Radio Browser.
const EMISORAS_RADIO_TV = [
  { id: "rne1", tecla: "1", nombre: "RNE Radio 1", freq: "Nacional - Informativos", query: "RNE Radio Nacional",
    urls: [RNE + "rne1/mad/mp3/high", "https://rtvelivestream.rtve.es/rtvesec/rne/rne_r1_main.m3u8"] },
  { id: "rne3", tecla: "2", nombre: "Radio 3", freq: "Música y cultura", query: "RNE Radio 3",
    urls: [RNE + "rner3/main/mp3/high", "https://rtvelivestream.rtve.es/rtvesec/rne/rne_r3_main.m3u8"] },
  { id: "clasica", tecla: "3", nombre: "Radio Clásica", freq: "Música clásica", query: "Radio Clasica",
    urls: [RNE + "rnerc/main/mp3/high", "https://rtvelivestream.rtve.es/rtvesec/rne/rne_r2_main.m3u8"] },
  { id: "rmarca", tecla: "4", nombre: "Radio Marca", freq: "Deportes en directo", query: "Radio Marca",
    urls: ["https://playerservices.streamtheworld.com/api/livestream-redirect/RADIOMARCA_NACIONAL_SC"] }
];
// Las cuatro fijas, las que añade la familia desde el movil (guardadas en la Raspberry) y las guardadas en este aparato.
function emisorasTv() {
  const otra = (e, nota) => ({ id: e.id, nombre: e.nombre, freq: nota, query: "", urls: [e.url] });
  return EMISORAS_RADIO_TV.concat(estadoTv.emisoras.map((e) => otra(e, "Añadida por la familia")), estadoRadioTv.mias.map((e) => otra(e, "Guardada aquí")))
    .map((e, i) => Object.assign({}, e, { tecla: i < 9 ? String(i + 1) : "" }));
}

function buscarEmisora(id) {
  const e = estadoRadioTv.encontradas.find((x) => x.id === id);
  return emisorasTv().find((x) => x.id === id) || (e && { id: e.id, nombre: e.nombre, freq: "Encontrada en internet", query: "", urls: [e.url] }) || EMISORAS_RADIO_TV[0];
}
const ESPERA_SONAR_MS = 12000;
const SERVIDORES_RADIO = ["https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info",
  "https://all.api.radio-browser.info"];

const estadoRadioTv = {
  abierta: false,
  activaId: leerGuardado("radio_ultima", "rne1"),
  reproduciendo: false,
  turno: 0,
  favoritos: leerGuardado("radio_favoritas", ["rne1"]),
  mias: leerGuardado("emisoras_mias", []),
  encontradas: [],
  buscando: false,
  audio: null
};

function asegurarAudioRadio() {
  if (!estadoRadioTv.audio) {
    estadoRadioTv.audio = new Audio();
    estadoRadioTv.audio.preload = "none";
    estadoRadioTv.audio.onerror = () => {
      if (!estadoRadioTv.reproduciendo) return;
      estadoRadioTv.reproduciendo = false;
      mostrarAviso("Se ha cortado la radio");
      pintarRadioTv();
    };
  }
  return estadoRadioTv.audio;
}

function detenerRadioTv(silencioso) {
  estadoRadioTv.turno++;
  estadoRadioTv.reproduciendo = false;
  const audio = asegurarAudioRadio();
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  if (!silencioso) mostrarAviso("Radio detenida");
  pintarRadioTv();
}

// Pregunta al directorio libre Radio Browser. Devuelve null si no contesta ninguno de sus servidores.
async function preguntarDirectorio(nombre, limite) {
  for (const servidor of SERVIDORES_RADIO) {
    try {
      const r = await pedir(servidor + "/json/stations/search?name=" + encodeURIComponent(nombre) +
        "&countrycode=ES&hidebroken=true&order=votes&reverse=true&limit=" + limite, {}, 6000);
      if (r.ok) return r.datos.map((st) => ({ id: "rb-" + st.stationuuid, nombre: String(st.name || "").trim(), url: st.url_resolved || st.url || "" })).filter((x) => x.nombre && x.url.startsWith("http"));
    } catch (e) {}
  }
  return null;
}

async function buscarUrls(em) {
  return em.query ? ((await preguntarDirectorio(em.query, 8)) || []).map((x) => x.url).slice(0, 3) : [];
}

// Devuelve true si empieza a sonar antes de ESPERA_SONAR_MS.
async function probarUrl(audio, url) {
  let t;
  audio.src = url;
  const puesta = audio.src;
  try {
    await Promise.race([audio.play(), new Promise((_, mal) => { t = setTimeout(mal, ESPERA_SONAR_MS); })]);
    return true;
  } catch (e) {
    // Que no empiece a sonar tarde, salvo que ya se haya puesto otra.
    if (audio.src === puesta) { audio.pause(); audio.removeAttribute("src"); audio.load(); }
    return false;
  } finally { clearTimeout(t); }
}

async function sintonizarRadioTv(id) {
  const em = buscarEmisora(id);
  // Si mientras se busca una emisora se pide otra o se para, esta se abandona.
  const turno = ++estadoRadioTv.turno;
  estadoRadioTv.activaId = em.id;
  guardar("radio_ultima", em.id);
  if (estadoMusicaTv.reproduciendo) detenerMusicaTv(true);
  mostrarAviso("Sintonizando " + em.nombre + "...");
  pintarRadioTv();
  const audio = asegurarAudioRadio();
  let sonando = false;
  const vigente = () => turno === estadoRadioTv.turno;
  const probar = async (urls) => {
    for (const url of urls) {
      if (sonando || !vigente()) return;
      sonando = await probarUrl(audio, url);
    }
  };
  await probar(em.urls);
  if (!sonando && vigente()) await probar(await buscarUrls(em));
  if (!vigente()) return;
  estadoRadioTv.reproduciendo = sonando;
  mostrarAviso(sonando ? "Escuchando " + em.nombre : em.nombre + " no está disponible ahora");
  pintarRadioTv();
}

function alternarFavoritoRadio(id) {
  const i = estadoRadioTv.favoritos.indexOf(id);
  if (i >= 0) estadoRadioTv.favoritos.splice(i, 1);
  else estadoRadioTv.favoritos.push(id);
  guardar("radio_favoritas", estadoRadioTv.favoritos);
  pintarRadioTv();
}
// ---- Ventana de la radio ----
const MAX_ENCONTRADAS = 12;

// La ventana se monta una sola vez: si se rehiciera entera, se perderia lo que se esta escribiendo.
function asegurarModalRadio() {
  let modal = document.getElementById("moduloRadioTv");
  if (modal) return modal;
  const boton = (id, texto) => '<button id="' + id + '" class="btn-voz focusable" tabindex="0">' + texto + "</button>";
  modal = crearVentana("moduloRadioTv", "Radio", '<div id="txtEstadoRadio" class="ventana-estado"></div>' +
    barraBuscar("Radio", "Buscar una emisora, por ejemplo Radiolé", [["btnBuscarRadio", "Buscar"]]) +
    '<div id="listaRadio" class="lista-medios"></div>' +
    '<div class="ventana-botones">' + boton("btnFavRadio", "") + boton("btnGuardarRadio", "") + boton("btnVolverRadio", "Volver a mis emisoras") + boton("btnStopRadio", "Parar") + "</div>", cerrarRadioTv);
  prepararBarra("Radio", buscarEnDirectorio);
  document.getElementById("btnFavRadio").onclick = () => alternarFavoritoRadio(buscarEmisora(estadoRadioTv.activaId).id);
  document.getElementById("btnGuardarRadio").onclick = alternarGuardada;
  document.getElementById("btnVolverRadio").onclick = () => {
    estadoRadioTv.buscando = false;
    document.getElementById("txtRadio").value = "";
    pintarRadioTv();
    enfocarEmisora();
  };
  document.getElementById("btnStopRadio").onclick = () => detenerRadioTv(false);
  return modal;
}

function enfocarEmisora() {
  const el = document.querySelector("#listaRadio .elegida") || document.querySelector("#listaRadio .focusable");
  if (el && zonaActiva().id === "moduloRadioTv") el.focus();
}

async function buscarEnDirectorio(texto) {
  mostrarAviso("Buscando " + texto + "...");
  const lista = await preguntarDirectorio(texto, MAX_ENCONTRADAS);
  if (!lista) { mostrarAviso("No se ha podido buscar. Comprueba que hay internet."); return; }
  if (!lista.length) { mostrarAviso("No hay ninguna emisora española con ese nombre"); return; }
  // La que esta sonando se guarda aparte: su nombre se sigue viendo aunque no salga en esta busqueda.
  const suena = estadoRadioTv.encontradas.filter((x) => x.id === estadoRadioTv.activaId && !lista.some((y) => y.id === x.id)).map((x) => Object.assign({}, x, { oculta: true }));
  estadoRadioTv.encontradas = lista.concat(suena);
  estadoRadioTv.buscando = true;
  pintarRadioTv();
  enfocarEmisora();
  mostrarAviso(lista.length === 1 ? "He encontrado una emisora" : "He encontrado " + lista.length + " emisoras");
}

// Guarda la emisora encontrada en este aparato, o la quita si ya estaba.
function alternarGuardada() {
  const e = estadoRadioTv, id = e.activaId, em = buscarEmisora(id);
  if (e.mias.some((x) => x.id === id)) {
    e.encontradas = e.encontradas.concat(e.encontradas.some((x) => x.id === id) ? [] : e.mias.filter((x) => x.id === id).map((x) => Object.assign({}, x, { oculta: true })));
    e.mias = e.mias.filter((x) => x.id !== id);
    mostrarAviso("Quitada: " + em.nombre);
  } else {
    e.mias = e.mias.concat({ id: id, nombre: em.nombre, url: em.urls[0] });
    mostrarAviso("Guardada: " + em.nombre);
  }
  guardar("emisoras_mias", e.mias);
  pintarRadioTv();
}

function pintarRadioTv() {
  if (!estadoRadioTv.abierta) return;
  asegurarModalRadio();
  const e = estadoRadioTv, actual = buscarEmisora(e.activaId), cont = document.getElementById("listaRadio");
  const favorita = (id) => e.favoritos.includes(id), guardada = e.mias.some((x) => x.id === actual.id);
  document.getElementById("txtEstadoRadio").textContent = (e.reproduciendo ? "Sonando: " : "Parada: ") + actual.nombre + (e.buscando ? "" : " · Al salir de aquí la radio sigue sonando");
  document.getElementById("btnFavRadio").textContent = favorita(actual.id) ? "★ Favorita" : "Marcar favorita";
  const btn = document.getElementById("btnGuardarRadio");
  btn.hidden = !guardada && !actual.id.startsWith("rb-");
  btn.textContent = guardada ? "Quitar de mis emisoras" : "Guardar emisora";
  document.getElementById("btnVolverRadio").hidden = !e.buscando;
  const lista = e.buscando ? e.encontradas.filter((x) => !x.oculta).map((x) => ({ id: x.id, nombre: x.nombre, freq: "Encontrada en internet", tecla: "" })) : emisorasTv();
  conservarFoco(cont, () => {
    cont.innerHTML = lista.map((em) => {
      const activa = em.id === actual.id, suena = activa && e.reproduciendo;
      return '<button class="card-mini focusable' + (activa ? " elegida" : "") + (suena ? " sonando" : "") + '" data-k="em-' + esc(em.id) + '" data-radio-id="' + esc(em.id) +
        '" data-tecla="' + em.tecla + '" tabindex="0">' + (em.tecla ? '<span class="num">' + em.tecla + "</span>" : "") + "<strong>" + (favorita(em.id) ? "★ " : "") + esc(em.nombre) +
        "</strong><small>" + (suena ? "Sonando ahora" : esc(em.freq)) + "</small></button>";
    }).join("");
  });
  cont.querySelectorAll("[data-radio-id]").forEach((b) => { b.onclick = () => sintonizarRadioTv(b.getAttribute("data-radio-id")); });
}

function abrirRadioTv() {
  estadoRadioTv.abierta = true;
  const modal = asegurarModalRadio();
  pintarRadioTv();
  abrirVentana(modal, ".card-mini.elegida", cerrarRadioTv);
  if (!estadoRadioTv.reproduciendo) sintonizarRadioTv(estadoRadioTv.activaId);
}

function cerrarRadioTv() {
  estadoRadioTv.abierta = false;
  cerrarVentana(asegurarModalRadio());
}
