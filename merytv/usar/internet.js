// Lo que se hace con el internet del propio aparato, sin la Raspberry, y los cuadros para escribir y buscar.
const EL_PAIS_RSS = "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/";
const NOTICIAS_DIRECTAS = [["El País, España", "espana"], ["El País, cultura", "cultura"], ["El País, gente", "gente"]];
const NOTICIAS_POR_SECCION = 6;
const MAX_HORAS_NOTICIA = 48;
const GUSTOS_INICIALES = ["Coplas", "Pasodobles", "Boleros", "Zarzuela"];
const SITIOS_FUERA = { youtube: "https://www.youtube.com/results?search_query=", noticias: "https://news.google.com/search?hl=es&gl=ES&ceid=ES:es&q=" };

function conRaspberry() { return estadoTv.servidorDetectado && !estadoTv.sinPermiso; }

function sinTildes(t) {
  return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// ---- Cuadros para escribir ----

// botones: [[id, texto], ...]. El primero hace lo mismo que la tecla Intro del teclado.
function barraBuscar(id, pista, botones) {
  return '<div class="ventana-botones barra-buscar"><input id="txt' + id + '" class="campo focusable" type="text" enterkeyhint="search" autocomplete="off" maxlength="120" placeholder="' + pista +
    '" aria-label="' + pista + '">' + botones.map((b, i) => '<button id="' + b[0] + '" class="btn-voz focusable"' + (i ? "" : ' data-barra="' + id + '"') + ' tabindex="0">' + b[1] + "</button>").join("") + "</div>";
}

function textoBarra(id) {
  const campo = document.getElementById("txt" + id), t = campo.value.trim();
  if (!t) { campo.focus(); mostrarAviso("Escribe algo primero"); }
  return t;
}

function prepararBarra(id, hacer, vacioVale) {
  const campo = document.getElementById("txt" + id);
  const buscar = () => {
    const t = vacioVale ? campo.value.trim() : textoBarra(id);
    if (!t && !vacioVale) return;
    campo.blur();
    document.querySelector('[data-barra="' + id + '"]').focus();
    hacer(t);
  };
  document.querySelector('[data-barra="' + id + '"]').onclick = buscar;
  campo.onkeydown = (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    // Con el mando, OK en un cuadro vacio saca el teclado.
    if (campo.value.trim()) buscar(); else sacarTeclado();
  };
}

function sacarTeclado() {
  try { if (window.MeryVoz && window.MeryVoz.teclado) window.MeryVoz.teclado(); } catch (e) {}
}

// Abre YouTube o Google Noticias fuera de esta app. Con Atras se vuelve.
function abrirFuera(sitio, texto) {
  pararOtrosSonidos();
  callar();
  let abierto = false;
  try {
    if (window.MeryVoz && window.MeryVoz.abrirFuera) abierto = window.MeryVoz.abrirFuera(sitio, texto);
    else abierto = !!window.open(SITIOS_FUERA[sitio] + encodeURIComponent(texto), "_blank");
  } catch (e) {}
  if (!abierto) mostrarAviso("No se ha podido abrir. Puede que no haya YouTube ni navegador en este aparato.");
}

// ---- Noticias ----

function limpiarHtml(texto, maximo) {
  const s = (new DOMParser().parseFromString(texto || "", "text/html").body.textContent || "").replace(/\s+/g, " ").trim();
  if (s.length <= maximo) return s;
  const corto = s.slice(0, maximo), fin = corto.lastIndexOf(". ");
  return fin > maximo / 2 ? corto.slice(0, fin + 1) : corto.slice(0, corto.lastIndexOf(" ")) + "...";
}

async function leerSeccion(nombre, seccion) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(EL_PAIS_RSS + seccion + "/portada", { signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) return [];
    const xml = new DOMParser().parseFromString(await r.text(), "text/xml");
    const dato = (it, etiqueta) => { const el = it.getElementsByTagName(etiqueta)[0]; return el ? el.textContent : ""; };
    return Array.from(xml.getElementsByTagName("item")).filter((it) => {
      const cuando = Date.parse(dato(it, "pubDate"));
      return cuando && Date.now() - cuando < MAX_HORAS_NOTICIA * 3600000;
    }).slice(0, NOTICIAS_POR_SECCION).map((it) => {
      const fotos = Array.from(it.getElementsByTagName("media:content")).filter((m) => /^image\//.test(m.getAttribute("type") || "image/"));
      return { fuente: nombre, titulo: limpiarHtml(dato(it, "title"), 180), resumen: limpiarHtml(dato(it, "description"), 420), imagen: fotos.length ? fotos[0].getAttribute("url") || "" : "" };
    }).filter((n) => n.titulo);
  } catch (e) { return []; }
  finally { clearTimeout(t); }
}

async function noticiasDirectas() {
  const listas = await Promise.all(NOTICIAS_DIRECTAS.map((x) => leerSeccion(x[0], x[1])));
  const mezcla = [];
  // Una de cada seccion por turnos, sin repetir titulares.
  for (let i = 0; i < NOTICIAS_POR_SECCION; i++) {
    listas.forEach((l) => { if (l[i] && !mezcla.some((n) => n.titulo === l[i].titulo)) mezcla.push(l[i]); });
  }
  return { items: mezcla, hora: horaTxt(new Date()), sin_internet: !mezcla.length };
}

// Primero la Raspberry, que mezcla mas periodicos; si no esta o no tiene internet, se piden desde aqui.
async function traerNoticias(forzar) {
  if (!estadoTv.servidorDetectado) await detectarServidorPi(forzar);
  if (conRaspberry()) {
    try {
      const r = await pedir(SERVIDOR_PI_URL + "/api/noticias" + (forzar ? "?forzar=1" : ""), {}, 25000);
      if (r.ok && !r.datos.sin_internet && r.datos.items.length) return r.datos;
    } catch (e) {}
  }
  return noticiasDirectas();
}
