// La pagina de los hijos: mensajes, fotos, videos y PDF para la tele de Mery, y sus pastillas y citas.
const $ = (id) => document.getElementById(id), DIAS = ["L", "M", "X", "J", "V", "S", "D"];
const CADA_MS = 5000, MAX_FOTOS = 10, MAX_VIDEO = 10000000, LADO_FOTO = 1600, MAX_MENSAJES = 200;
let canal = null, clave = "", desde = 0, vistoEstado = 0, estado = null, mensajes = [], pidiendo = false, borrador = null;
let tipo = "pastilla", dias = [], id = "", esperando = [];
const medios = {};

function decir(texto, mal) { $("aviso").textContent = texto || ""; $("aviso").className = mal ? "mal" : ""; }

function recordar(k, v) { try { localStorage.setItem("familia_" + k, v); } catch (e) {} }

function recuerdo(k) { try { return localStorage.getItem("familia_" + k) || ""; } catch (e) { return ""; } }

function motivo(e) {
  if (e && e.claro) return e.message;
  if (/buzon 503|buzon 5/.test(String(e && e.message))) return "El buzón no responde ahora. Prueba dentro de un rato.";
  return "No llego al buzón. Mira si tienes internet y prueba otra vez.";
}

function fallo(texto) { const e = new Error(texto); e.claro = true; return e; }

// ---- Mensajes ----

function ponerFoto(caja, f) {
  const el = document.createElement(f.tipo.startsWith("video/") ? "video" : "img");
  if (el.tagName === "VIDEO") { el.controls = true; el.playsInline = true; } else el.alt = "Foto";
  el.src = medios[f.a];
  caja.append(el);
}

function globo(m) {
  const g = document.createElement("div"), s = document.createElement("small"), x = m.x.mensaje, f = new Date(m.t);
  g.className = x.propio ? "msg mery" : "msg";
  s.textContent = String(x.de || "Familia").slice(0, 30) + " · " + f.toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  g.append(s, String(x.texto || ""));
  const fotos = (Array.isArray(x.fotos) ? x.fotos : []).filter(canalArchivoBueno).slice(0, MAX_FOTOS);
  if (fotos.length) {
    const caja = document.createElement("div");
    g.append(caja);
    if (fotos.every((y) => medios[y.a])) fotos.forEach((y) => ponerFoto(caja, y));
    else {
      const b = document.createElement("button");
      b.textContent = "Ver " + (fotos.length > 1 ? fotos.length + " fotos" : fotos[0].tipo.startsWith("video/") ? "el vídeo" : "la foto");
      b.onclick = async () => {
        b.disabled = true; b.textContent = "Descargando...";
        try {
          for (const y of fotos) medios[y.a] = medios[y.a] || URL.createObjectURL(await canalBajar(y));
          caja.replaceChildren();
          fotos.forEach((y) => ponerFoto(caja, y));
        } catch (e) { b.textContent = "Ya no está: se borran a los 7 días"; }
      };
      caja.append(b);
    }
  }
  if (canalClaveBuena(x.parchis)) {
    const b = document.createElement("button");
    b.textContent = "Jugar al parchís";
    b.onclick = () => { location.href = "/parchis/#" + x.parchis; };
    g.append(b);
  }
  if (!x.propio && estado && estado.desde >= m.id) {
    const v = document.createElement("small");
    v.className = "visto"; v.textContent = "✓ En la tele";
    g.append(v);
  }
  return g;
}

function pintarChat() {
  const c = $("chat"), abajo = c.scrollHeight - c.scrollTop - c.clientHeight < 40;
  c.replaceChildren(...mensajes.map(globo));
  if (abajo) c.scrollTop = c.scrollHeight;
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
    if (nuevo) pintarChat();
    if ($("aviso").dataset.red) { delete $("aviso").dataset.red; decir(""); }
  } catch (e) { decir(motivo(e), true); $("aviso").dataset.red = "1"; }
  pidiendo = false;
}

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

async function escribir() {
  const de = $("de").value.trim(), texto = $("mensaje").value.trim(), lista = Array.from($("archivos").files);
  if (!de) { decir("Falta tu nombre.", true); $("de").focus(); return; }
  if (!texto && !lista.length) { decir("Escribe algo o elige una foto.", true); return; }
  recordar("de", de);
  $("enviar").disabled = true;
  try {
    // Si se corta y se vuelve a pulsar, lleva el mismo numero y no sale dos veces.
    const b = borrador = borrador || { cid: "f" + Date.now() + Math.random().toString(36).slice(2), fotos: [], listo: null };
    b.listo = b.listo || await prepararArchivos(lista);
    while (b.fotos.length < b.listo.length) {
      const i = b.fotos.length, f = b.listo[i], cual = b.listo.length > 1 ? " " + (i + 1) + " de " + b.listo.length : "";
      decir("Enviando" + cual + "...");
      const x = await canalSubir(new Uint8Array(await f.arrayBuffer()), f.type, (p) => decir("Enviando" + cual + ": " + Math.round(p * 100) + " %"));
      medios[x.a] = URL.createObjectURL(f);
      b.fotos.push(x);
    }
    decir("Enviando...");
    await canal.escribir({ mensaje: { cid: b.cid, de: de, texto: texto, fotos: b.fotos } });
    borrador = null; $("mensaje").value = ""; $("archivos").value = "";
    decir("Enviado. Saldrá en la tele en cuanto esté encendida con la app abierta.");
    $("chat").scrollTop = $("chat").scrollHeight;
    cargar();
  } catch (e) { decir(motivo(e), true); }
  $("enviar").disabled = false;
}
// Hace una partida, avisa a la tele y entra en ella.
async function jugarParchis() {
  const de = $("de").value.trim(), partida = canalClaveNueva();
  if (!de) { decir("Falta tu nombre.", true); $("de").focus(); return; }
  recordar("de", de);
  $("parchis").disabled = true;
  try {
    await canal.escribir({ mensaje: { cid: "p" + Date.now() + Math.random().toString(36).slice(2), de: de, texto: "¿Echamos un parchís? Pulsa Jugar.", fotos: [], parchis: partida } });
    location.href = "/parchis/#" + partida;
  } catch (e) { decir(motivo(e), true); }
  $("parchis").disabled = false;
}

// ---- Pastillas y citas ----

function pintar() {
  $("tPastilla").className = tipo === "pastilla" ? "si" : ""; $("tCita").className = tipo === "cita" ? "si" : "";
  $("zFecha").hidden = tipo !== "cita"; $("zDias").hidden = tipo === "cita";
  Array.from($("dias").children).forEach((b, i) => { b.className = dias.includes(i) ? "si" : ""; });
  $("guardar").textContent = id ? "Guardar el cambio" : "Guardar";
}

function rellenar(a) {
  id = a ? a.id : ""; tipo = a ? a.tipo : tipo; dias = a ? (a.dias || []).slice() : [];
  $("hora").value = a ? a.hora : ""; $("fecha").value = a ? a.fecha || "" : ""; $("texto").value = a ? a.texto : "";
  pintar();
}

function pintarLista() {
  esperando = esperando.filter((n) => !estado || n > estado.desde);
  $("alDia").textContent = !estado ? "La tele todavía no ha contestado. Tiene que estar encendida con la app abierta." :
    (esperando.length ? "Hay cambios que la tele aún no ha recogido." : "Así está en la tele, a las " + new Date(vistoEstado).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + ".");
  if (!estado) return;
  const hechas = (estado.tomas || {})[estado.dia] || {};
  $("lista").replaceChildren(...(estado.agenda || []).map((a) => {
    const f = document.createElement("div"), b = document.createElement("b"), s = document.createElement("small"), z = document.createElement("div");
    const boton = (t, fn) => { const x = document.createElement("button"); x.textContent = t; x.onclick = fn; return x; };
    f.className = "ficha"; z.className = "fila"; b.textContent = a.hora + " ";
    s.textContent = (a.tipo === "cita" ? a.fecha.split("-").reverse().join("/") : ((a.dias || []).length ? a.dias.map((i) => DIAS[i]).join(" ") : "todos los días")) +
      (hechas[a.id] ? " · el " + estado.dia.split("-").reverse().slice(0, 2).join("/") + " marcada a las " + hechas[a.id] : "");
    z.append(boton("Cambiar", () => { rellenar(a); scrollTo(0, 0); }), boton("Borrar", () => { if (confirm("¿Borrar «" + a.texto + "»?")) mandar({ borrar: a.id }); }));
    f.append(b, a.texto, s, z);
    return f;
  }));
}

async function mandar(orden) {
  decir("Enviando...");
  $("guardar").disabled = true;
  try {
    const r = await canal.escribir(orden);
    esperando.push(r.id);
    rellenar(null); pintarLista();
    decir("Enviado. La tele lo apunta cuando esté encendida con la app abierta; mira aquí abajo que salga.");
    cargar();
  } catch (e) { decir(motivo(e), true); }
  $("guardar").disabled = false;
}

function guardarFicha() {
  const x = { id: id, tipo: tipo, hora: $("hora").value.slice(0, 5), texto: $("texto").value.trim(), fecha: tipo === "cita" ? $("fecha").value : "", dias: dias };
  if (!x.hora || !x.texto || (tipo === "cita" && !x.fecha)) { decir("Falta la hora, el día o qué es.", true); return; }
  mandar(x);
}

function ver(cual) {
  $("zMensajes").hidden = cual !== "m"; $("zAgenda").hidden = cual === "m"; decir("");
  $("vMensajes").className = cual === "m" ? "si" : ""; $("vAgenda").className = cual === "m" ? "" : "si";
}

async function invitar() {
  const url = location.origin + location.pathname + "#" + clave;
  try {
    if (navigator.share) { await navigator.share({ title: "Familia de Mery", text: "Para mandar mensajes y fotos a la tele de Mery", url: url }); return; }
    await navigator.clipboard.writeText(url);
    decir("Enlace copiado. Mándaselo solo a la familia.");
  } catch (e) { if (e.name !== "AbortError") decir("No he podido compartirlo. Copia la dirección de esta página.", true); }
}

async function empezar() {
  const k = decodeURIComponent(location.hash.slice(1)).toUpperCase();
  clave = canalClaveBuena(k) ? k : recuerdo("clave");
  if (!window.crypto || !crypto.subtle) { decir("Este navegador es demasiado antiguo. Prueba con Chrome o Safari al día.", true); return; }
  if (!canalClaveBuena(clave)) { decir("En la tele, abre Mery TV, pulsa «Conectar móvil» y apunta con la cámara al código que sale."); return; }
  recordar("clave", clave);
  // La clave se queda en la direccion para que valga tambien al guardarla en la pantalla de inicio. Lo que va tras # no sale del movil.
  if (location.hash.slice(1) !== clave) history.replaceState(null, "", "#" + clave);
  canal = await canalAbrir(clave);
  $("todo").hidden = false;
  pintar(); pintarLista(); cargar();
  setInterval(cargar, CADA_MS);
}

DIAS.forEach((d, i) => { const b = document.createElement("button"); b.textContent = d; b.onclick = () => { dias = dias.includes(i) ? dias.filter((x) => x !== i) : dias.concat(i).sort(); pintar(); }; $("dias").append(b); });
$("tPastilla").onclick = () => { tipo = "pastilla"; pintar(); };
$("tCita").onclick = () => { tipo = "cita"; pintar(); };
$("guardar").onclick = guardarFicha;
$("vMensajes").onclick = () => ver("m");
$("vAgenda").onclick = () => ver("a");
$("enviar").onclick = escribir;
$("invitar").onclick = invitar;
$("parchis").onclick = jugarParchis;
$("mensaje").oninput = $("archivos").onchange = () => { borrador = null; };
$("de").value = recuerdo("de");
document.addEventListener("visibilitychange", cargar);
window.addEventListener("hashchange", () => location.reload());
empezar().catch((e) => decir(motivo(e), true));
