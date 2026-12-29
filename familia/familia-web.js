// La pagina de la familia, en el movil: mensajes, fotos y agenda. Lo demas (entrar, carinos, noticias, invitar) esta en familia-mas.js.
const $ = (id) => document.getElementById(id), DIAS = ["L", "M", "X", "J", "V", "S", "D"];
const CADA_MS = 5000, MAX_FOTOS = 10, MAX_VIDEO = 10000000, LADO_FOTO = 1600, MAX_MENSAJES = 200, AVISO_MS = 5000;
let canal = null, clave = "", desde = 0, vistoEstado = 0, estado = null, mensajes = [], pidiendo = false, borrador = null, sinRed = false;
let tipo = "cita", dias = [], id = "", esperando = [], relojAviso = 0, leido = 0;
const medios = {};

// Un letrero que se quita solo. fijo: se queda hasta el siguiente.
function decir(texto, mal, fijo) {
  clearTimeout(relojAviso);
  $("aviso").textContent = texto || "";
  $("aviso").className = "toast-tv" + (texto ? " visible" : "") + (mal ? " mal" : "");
  if (texto && !fijo) relojAviso = setTimeout(() => decir(""), AVISO_MS + texto.length * 30);
}

function recordar(k, v) { try { localStorage.setItem("familia_" + k, v); } catch (e) {} }

function recuerdo(k) { try { return localStorage.getItem("familia_" + k) || ""; } catch (e) { return ""; } }

function nombre() { return recuerdo("de") || $("de").value.trim() || "Familia"; }

function fallo(texto) { const e = new Error(texto); e.claro = true; return e; }

function motivo(e) {
  if (e && e.claro) return e.message;
  if (/buzon 5/.test(String(e && e.message))) return "El buzón no responde ahora. Prueba dentro de un rato.";
  return "No llego al buzón. Mira si tienes internet y prueba otra vez.";
}

function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto) e.textContent = texto;
  return e;
}

function boton(texto, hacer, clase) {
  const b = crear("button", "btn-voz" + (clase ? " " + clase : ""), texto);
  b.onclick = hacer;
  return b;
}

function cuando(t) { return new Date(t).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }

// ---- La conversacion ----

function ponerFoto(caja, f) {
  const el = crear(f.tipo.startsWith("video/") ? "video" : "img");
  if (el.tagName === "VIDEO") { el.controls = true; el.playsInline = true; } else el.alt = "Foto";
  el.src = medios[f.a];
  caja.append(el);
}

function gestoDe(x) { return typeof x.gesto === "string" && Object.prototype.hasOwnProperty.call(CANAL_GESTOS, x.gesto) ? CANAL_GESTOS[x.gesto] : null; }

function globo(m) {
  const x = m.x.mensaje, de = String(x.de || "Familia").slice(0, 30), mio = !x.propio && de === nombre(), g = crear("div", "msg-burbuja" + (mio ? " propio" : ""));
  g.append(crear("div", "msg-meta", (mio ? "Tú" : de) + " · " + cuando(m.t)));
  if (gestoDe(x)) g.append(crear("span", "gesto", gestoDe(x)[0]));
  g.append(String(x.texto || "").slice(0, 1000));
  const fotos = (Array.isArray(x.fotos) ? x.fotos : []).filter(canalArchivoBueno).slice(0, MAX_FOTOS);
  if (fotos.length) {
    const caja = crear("div");
    g.append(caja);
    if (fotos.every((y) => medios[y.a])) fotos.forEach((y) => ponerFoto(caja, y));
    else {
      const b = boton("Ver " + (fotos.length > 1 ? fotos.length + " fotos" : fotos[0].tipo.startsWith("video/") ? "el vídeo" : "la foto"), async () => {
        b.disabled = true; b.textContent = "Descargando...";
        try {
          for (const y of fotos) medios[y.a] = medios[y.a] || URL.createObjectURL(await canalBajar(y));
          caja.replaceChildren();
          fotos.forEach((y) => ponerFoto(caja, y));
        } catch (e) { b.textContent = "Ya no está: se borran a los 7 días"; }
      });
      caja.append(b);
    }
  }
  if (canalClaveBuena(x.parchis)) g.append(boton("Jugar al parchís", () => { location.href = "/parchis/#" + x.parchis; }));
  if (!x.propio && estado && estado.desde >= m.id) g.append(crear("span", "visto", "✓ En la tele"));
  return g;
}

function pintarChat() {
  const c = $("chat"), abajo = c.scrollHeight - c.scrollTop - c.clientHeight < 40;
  c.replaceChildren(...mensajes.map(globo));
  if (!mensajes.length) c.append(crear("p", "ventana-estado", "Todavía no hay mensajes. Escribe tú el primero."));
  if (abajo) c.scrollTop = c.scrollHeight;
  pintarInicio();
}

// El tablero: lo ultimo que se ha dicho, si la tele lo ha recogido y cuantos de Mery hay sin leer.
function pintarInicio() {
  const u = mensajes[mensajes.length - 1], faltan = estado ? mensajes.filter((m) => !m.x.mensaje.propio && m.id > estado.desde).length : 0;
  const nuevos = mensajes.filter((m) => m.x.mensaje.propio && m.id > leido).length;
  $("txtSaludo").textContent = "Hola, " + nombre();
  $("txtHora").textContent = new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  $("txtTele").textContent = sinRed ? "Sin conexión" : !estado ? "La tele aún no ha contestado" : faltan ? "Faltan " + faltan + " por llegar a la tele" : "La tele está al día";
  $("sinLeer").hidden = !nuevos; $("sinLeer").textContent = nuevos;
  const caja = $("ultimo");
  caja.replaceChildren();
  if (!u) { caja.append(crear("span", "lado-txt", "Todavía nada")); return; }
  const x = u.x.mensaje, g = gestoDe(x);
  caja.append(crear("span", "lado-tit", String(x.de || "Familia").slice(0, 30) + " · " + cuando(u.t)),
    crear("span", "lado-txt", (g ? g[0] + " " : "") + (String(x.texto || "").slice(0, 200) || "Una foto o un vídeo")));
}

async function cargar() {
  if (!canal || pidiendo || document.hidden) return;
  pidiendo = true;
  try {
    let nuevo = false;
    for (let lleno = true; lleno;) {
      const r = await canal.leer(desde, vistoEstado);
      lleno = r.mensajes.length >= 50;
      r.mensajes.forEach((m) => { desde = m.id; if (m.x && m.x.mensaje && typeof m.x.mensaje === "object") { mensajes.push(m); nuevo = true; } });
      if (r.estado) { vistoEstado = r.estado.t; estado = r.estado.x || estado; nuevo = true; pintarLista(); }
    }
    mensajes = mensajes.slice(-MAX_MENSAJES);
    if ($("vMensajes").classList.contains("abierta")) marcarLeido();
    sinRed = false;
    if (nuevo) pintarChat(); else pintarInicio();
  } catch (e) { sinRed = true; pintarInicio(); }
  pidiendo = false;
}

function marcarLeido() { leido = desde; recordar("leido_" + clave.slice(0, 6), String(desde)); }

// ---- Mandar ----

function lienzoAFoto(cv) {
  return new Promise((si, no) => cv.toBlob((b) => (b ? si(b) : no(fallo("No he podido preparar la foto."))), "image/jpeg", 0.8));
}

async function prepararFoto(f) {
  let im;
  try { im = await createImageBitmap(f, { imageOrientation: "from-image" }); } catch (e) { throw fallo("No puedo abrir la foto «" + f.name + "». Prueba con una captura de pantalla de ella."); }
  const k = Math.min(1, LADO_FOTO / Math.max(im.width, im.height)), cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
  const x = cv.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
  x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, cv.width, cv.height);
  im.close();
  return lienzoAFoto(cv);
}

// La tele no sabe abrir un PDF, asi que cada pagina se convierte aqui en una foto.
async function prepararPdf(f) {
  let doc;
  try {
    const pdf = await import("./pdf.min.mjs");
    pdf.GlobalWorkerOptions.workerSrc = "pdf.worker.min.mjs";
    doc = await pdf.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
  } catch (e) { throw fallo("No puedo abrir el documento «" + f.name + "»."); }
  const hojas = [];
  for (let i = 1; i <= Math.min(doc.numPages, MAX_FOTOS); i++) {
    const p = await doc.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: LADO_FOTO / Math.max(v0.width, v0.height) });
    const cv = document.createElement("canvas");
    cv.width = Math.round(v.width); cv.height = Math.round(v.height);
    const x = cv.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
    await p.render({ canvasContext: x, viewport: v }).promise;
    hojas.push(await lienzoAFoto(cv));
  }
  await doc.destroy();
  return hojas;
}

async function prepararArchivos(lista) {
  let r = [];
  for (const f of lista) {
    decir("Preparando " + f.name + "...");
    if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) r = r.concat(await prepararPdf(f));
    else if (f.type.startsWith("video/")) {
      if (!/^video\/(mp4|webm|quicktime)$/.test(f.type)) throw fallo("Ese tipo de vídeo no se puede ver en la tele.");
      if (f.size > MAX_VIDEO) throw fallo("El vídeo pesa más de 10 MB. Manda uno más corto.");
      r.push(f);
    } else r.push(await prepararFoto(f));
  }
  if (r.length > MAX_FOTOS) throw fallo("Son demasiadas: manda 10 como mucho cada vez.");
  return r;
}

// Todo lo que va a la tele como mensaje pasa por aqui. Devuelve si ha salido.
async function mandarMensaje(x, bien) {
  try {
    await canal.escribir({ mensaje: Object.assign({ cid: "f" + Date.now() + Math.random().toString(36).slice(2), de: nombre(), texto: "", fotos: [] }, x) });
    if (bien) decir(bien);
    $("chat").scrollTop = $("chat").scrollHeight;
    cargar();
    return true;
  } catch (e) { decir(motivo(e), true); return false; }
}

async function escribir() {
  const texto = $("mensaje").value.trim();
  if (!texto) { $("mensaje").focus(); return; }
  $("enviar").disabled = true;
  if (await mandarMensaje({ texto: texto }, "Enviado. Sale en la tele cuando esté encendida con la app abierta.")) $("mensaje").value = "";
  $("enviar").disabled = false;
}

function pintarMuestra() {
  borrador = null;
  $("muestra").replaceChildren(...Array.from($("archivos").files).map((f) => {
    if (!f.type.startsWith("image/")) return crear("div", "", f.name);
    const i = crear("img"); i.alt = f.name; i.src = URL.createObjectURL(f); i.onload = () => URL.revokeObjectURL(i.src);
    return i;
  }));
}

async function enviarFotos() {
  const lista = Array.from($("archivos").files);
  if (!lista.length) { decir("Primero elige una foto.", true); return; }
  $("enviarFotos").disabled = true;
  try {
    // Si se corta y se vuelve a pulsar, lleva el mismo numero y no sale dos veces.
    const b = borrador = borrador || { cid: "f" + Date.now() + Math.random().toString(36).slice(2), fotos: [], listo: null };
    b.listo = b.listo || await prepararArchivos(lista);
    while (b.fotos.length < b.listo.length) {
      const i = b.fotos.length, f = b.listo[i], cual = b.listo.length > 1 ? " " + (i + 1) + " de " + b.listo.length : "";
      decir("Enviando" + cual + "...", false, true);
      const x = await canalSubir(new Uint8Array(await f.arrayBuffer()), f.type, (p) => decir("Enviando" + cual + ": " + Math.round(p * 100) + " %", false, true));
      medios[x.a] = URL.createObjectURL(f);
      b.fotos.push(x);
    }
    if (await mandarMensaje({ cid: b.cid, texto: $("pieFoto").value.trim(), fotos: b.fotos }, "Enviado a la tele.")) {
      $("archivos").value = ""; $("pieFoto").value = "";
      pintarMuestra();
    }
  } catch (e) { decir(motivo(e), true); }
  $("enviarFotos").disabled = false;
}

// Hace una partida, avisa a la tele y entra en ella.
async function jugarParchis() {
  const partida = canalClaveNueva();
  $("parchis").disabled = true;
  if (await mandarMensaje({ texto: "¿Echamos un parchís? Pulsa Jugar.", parchis: partida })) location.href = "/parchis/#" + partida;
  $("parchis").disabled = false;
}

// ---- Citas y pastillas ----

function hoyIso() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

function pintar() {
  $("tPastilla").classList.toggle("activa", tipo === "pastilla"); $("tCita").classList.toggle("activa", tipo === "cita");
  $("zFecha").hidden = tipo !== "cita"; $("zDias").hidden = tipo === "cita";
  Array.from($("dias").children).forEach((b, i) => { b.classList.toggle("activa", dias.includes(i)); });
  $("guardar").textContent = id ? "Guardar el cambio" : "Guardar";
}

function rellenar(a) {
  id = a ? a.id : ""; tipo = a ? a.tipo : "cita"; dias = a ? (a.dias || []).slice() : [];
  $("hora").value = a ? a.hora : ""; $("fecha").value = a ? a.fecha || "" : ""; $("texto").value = a ? a.texto : "";
  pintar();
}

function abrirFicha(a) {
  rellenar(a);
  $("ficha").hidden = false; $("apuntar").hidden = true;
  $("vAgenda").scrollTop = 0;
}

function cerrarFicha() { rellenar(null); $("ficha").hidden = true; $("apuntar").hidden = false; }

function diaBonito(iso) {
  const [a, m, d] = String(iso).split("-").map(Number);
  return new Date(a, m - 1, d, 12).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
}

function filaAgenda(a) {
  const f = crear("div", "item-salud"), hecha = ((estado.tomas || {})[estado.dia] || {})[a.id], z = crear("div", "ventana-botones dos");
  const cuandoEs = a.tipo === "cita" ? diaBonito(a.fecha) : ((a.dias || []).length ? a.dias.map((i) => DIAS[i]).join(" ") : "Todos los días");
  if (hecha && estado.dia === hoyIso()) f.classList.add("hecho");
  f.append(crear("b", "", a.hora), crear("span", "", a.texto),
    crear("small", "", cuandoEs + (hecha ? " · ✓ " + (estado.dia === hoyIso() ? "hoy" : "el " + estado.dia.split("-").reverse().slice(0, 2).join("/")) + " a las " + hecha : "")));
  z.append(boton("Cambiar", () => abrirFicha(a), "btn-gris"), boton("Borrar", () => { if (confirm("¿Borrar «" + a.texto + "»?")) mandar({ borrar: a.id }); }, "btn-rojo"));
  f.append(z);
  return f;
}

function pintarHoy(agenda) {
  const hoy = hoyIso(), dia = (new Date().getDay() + 6) % 7, hechas = estado.dia === hoy ? (estado.tomas || {})[hoy] || {} : {};
  const l = agenda.filter((a) => (a.tipo === "cita" ? a.fecha === hoy : !(a.dias || []).length || a.dias.includes(dia))).sort((a, b) => a.hora.localeCompare(b.hora));
  $("hoy").replaceChildren(...(l.length ? l.slice(0, 5).map((a) => crear("span", "lado-txt", (hechas[a.id] ? "✓ " : "") + a.hora + " " + a.texto)) : [crear("span", "lado-txt", "Hoy no tiene nada apuntado")]));
}

function pintarLista() {
  esperando = esperando.filter((n) => !estado || n > estado.desde);
  $("alDia").textContent = !estado ? "La tele todavía no ha contestado. Tiene que estar encendida con la app abierta." :
    esperando.length ? "Hay cambios que la tele aún no ha recogido." : "Así está en la tele (" + cuando(vistoEstado) + ").";
  if (!estado) { $("hoy").replaceChildren(crear("span", "lado-txt", "Cuando la tele conteste, saldrá aquí")); return; }
  const agenda = (Array.isArray(estado.agenda) ? estado.agenda : []).filter((a) => a && typeof a.hora === "string"), hoy = hoyIso(), cont = [];
  const citas = agenda.filter((a) => a.tipo === "cita").sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  const grupo = (tit, l) => { if (l.length) cont.push(crear("h3", "", tit), ...l.map(filaAgenda)); };
  grupo("Próximas citas", citas.filter((a) => a.fecha >= hoy));
  grupo("Pastillas", agenda.filter((a) => a.tipo !== "cita").sort((a, b) => a.hora.localeCompare(b.hora)));
  grupo("Citas pasadas", citas.filter((a) => a.fecha < hoy).reverse());
  if (!cont.length) cont.push(crear("p", "ventana-estado", "No hay nada apuntado."));
  $("lista").replaceChildren(...cont);
  pintarHoy(agenda);
}

async function mandar(orden) {
  $("guardar").disabled = true;
  try {
    const r = await canal.escribir(orden);
    esperando.push(r.id);
    cerrarFicha(); pintarLista();
    decir("Enviado. La tele lo apunta cuando esté encendida con la app abierta.");
    cargar();
  } catch (e) { decir(motivo(e), true); }
  $("guardar").disabled = false;
}

function guardarFicha() {
  const x = { id: id, tipo: tipo, hora: $("hora").value.slice(0, 5), texto: $("texto").value.trim(), fecha: tipo === "cita" ? $("fecha").value : "", dias: tipo === "cita" ? [] : dias };
  if (!x.hora || !x.texto || (tipo === "cita" && !x.fecha)) { decir("Falta la hora, el día o qué es.", true); return; }
  mandar(x);
}
