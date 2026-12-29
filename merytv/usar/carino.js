// Besos, abrazos y noticias que manda la familia: salen en grande en la tele y se leen en voz alta.
const MAX_TITULO_NOTICIA = 180;
const MAX_TEXTO_NOTICIA = 900;
const EMOJIS_VOLANDO = 12;
const PASO_NOTICIA = 120;

function gestoBueno(g) { return typeof g === "string" && Object.prototype.hasOwnProperty.call(CANAL_GESTOS, g) ? g : ""; }

function emojiDe(m) { return gestoBueno(m.gesto) ? CANAL_GESTOS[m.gesto][0] : ""; }

// Copia en el mensaje guardado lo que trae de especial, revisado. Devuelve si traia algo.
function ponerCarino(m, x) {
  const g = gestoBueno(x.gesto), n = x.noticia;
  if (g) m.gesto = g;
  if (n && typeof n === "object") {
    const titulo = String(n.titulo || "").trim().slice(0, MAX_TITULO_NOTICIA), imagen = String(n.imagen || "");
    if (titulo) {
      m.noticia = { titulo: titulo, resumen: String(n.resumen || "").trim().slice(0, MAX_TEXTO_NOTICIA), fuente: String(n.fuente || "").trim().slice(0, 40),
        imagen: imagen.length < 600 && /^https:\/\/imagenes\.elpais\.com\//.test(imagen) ? imagen : "" };
    }
  }
  return !!(g || m.noticia);
}

// El dibujo grande del aviso, con otros pequenos que suben por la pantalla.
function dibujoCarino(m) {
  const e = emojiDe(m);
  if (!e) return "";
  let vuelan = "";
  for (let i = 0; i < EMOJIS_VOLANDO; i++) {
    vuelan += '<span style="left:' + ((i * 37 + 4) % 94) + "%;animation-delay:" + (i * 0.45).toFixed(2) + 's">' + e + "</span>";
  }
  return '<div class="carino-vuela" aria-hidden="true">' + vuelan + '</div><div class="carino-grande" aria-hidden="true">' + e + "</div>";
}

function botonCarino(m) { return m.gesto ? "Devolver " + CANAL_GESTOS[m.gesto][3] : m.noticia ? "Leer la noticia" : ""; }

function devolverCarino(m) {
  const g = CANAL_GESTOS[m.gesto];
  contestarFamilia(g[2], "", m.gesto);
  mostrarAviso(estadoFamilia.url ? "Enviado a la familia: " + g[2] : "Guardado. Para que la familia lo lea, pulsa Conectar móvil.");
}

// Lo que hace el boton del aviso, o pulsar el mensaje en la lista. Devuelve si era cosa de aqui.
function abrirCarino(m, desdeAviso) {
  if (m.noticia) { abrirNoticiaFamilia(m); return true; }
  if (!m.gesto) return false;
  if (desdeAviso) devolverCarino(m);
  else if (m.propio) mostrarAviso(m.texto);
  else { estadoFamilia.avisados = [m]; avisarMensajes(true); }
  return true;
}

// ---- Una noticia de la familia ----

function cerrarNoticiaFamilia() {
  callar();
  cerrarVentana(document.getElementById("moduloNoticiaFamilia"));
}

function abrirNoticiaFamilia(m) {
  const n = m.noticia, btn = (id, txt) => '<button id="' + id + '" class="btn-voz btn-grande focusable" tabindex="0">' + txt + "</button>";
  const modal = crearVentana("moduloNoticiaFamilia", "Noticia de la familia", '<div id="cajaNoticiaFamilia" class="periodico-caja sec-periodico"></div><div class="ventana-botones">' +
    btn("btnNotLeer", "Leer otra vez") + btn("btnNotCallar", "Callar") + btn("btnNotContestar", "Contestar") + "</div>", cerrarNoticiaFamilia);
  const caja = document.getElementById("cajaNoticiaFamilia"), leer = () => { pararOtrosSonidos(); hablar(n.titulo + ". " + n.resumen); };
  caja.classList.toggle("larga", (n.titulo + n.resumen).length > 300);
  caja.innerHTML = '<div><div class="periodico-fuente">' + esc("La manda " + m.de + (n.fuente ? " · " + n.fuente : "")) + '</div><div class="periodico-tit">' + esc(n.titulo) +
    '</div><div class="periodico-res">' + esc(n.resumen) + "</div></div>" + (n.imagen ? '<img class="periodico-img" src="' + esc(n.imagen) + '" alt="" onerror="this.hidden=true">' : "");
  caja.scrollTop = 0;
  document.getElementById("btnNotLeer").onclick = leer;
  document.getElementById("btnNotCallar").onclick = callar;
  document.getElementById("btnNotContestar").onclick = () => { cerrarNoticiaFamilia(); abrirMensajes(); };
  // Si el texto no cabe, arriba y abajo lo mueven.
  abrirVentana(modal, "#btnNotLeer", cerrarNoticiaFamilia, (ev) => {
    const d = ev.key === "ArrowDown" ? PASO_NOTICIA : ev.key === "ArrowUp" ? -PASO_NOTICIA : 0, antes = caja.scrollTop;
    if (!d) return false;
    caja.scrollTop = antes + d;
    return caja.scrollTop !== antes;
  });
  leer();
}
