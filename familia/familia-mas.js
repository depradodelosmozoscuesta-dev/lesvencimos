// Lo demas de la pagina de la familia: entrar con el codigo, ventanas, besos, noticias, invitar y poner la pagina en el movil.
const ES_IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const LADO_CODIGO = 1400, MAX_NOTICIA = 900;
let instalador = null, noticiasPedidas = 0;

// ---- Ventanas: Atras, el del movil, cierra la que este abierta ----

function abrir(cual) {
  document.querySelectorAll(".ventana-tv").forEach((v) => v.classList.remove("abierta"));
  $("v" + cual).classList.add("abierta");
  $("v" + cual).scrollTop = 0;
  if (!history.state || !history.state.ventana) history.pushState({ ventana: cual }, "");
  if (cual === "Mensajes") { marcarLeido(); pintarInicio(); $("chat").scrollTop = $("chat").scrollHeight; }
  if (cual === "Noticias") pintarNoticias();
  if (cual === "Invitar") pintarQrReal(enlaceFamilia(), "qrInvitar");
}

function cerrarTodo() { document.querySelectorAll(".ventana-tv").forEach((v) => v.classList.remove("abierta")); cerrarFicha(); }

function volver() { if (history.state && history.state.ventana) history.back(); else cerrarTodo(); }

// ---- Besos y abrazos ----

function pintarCarinos() {
  $("carinos").replaceChildren(...Object.keys(CANAL_GESTOS).map((k) => {
    const g = CANAL_GESTOS[k], b = crear("button", "tarjeta");
    b.append(crear("span", "", g[0]), g[1]);
    b.onclick = async () => {
      b.disabled = true;
      await mandarMensaje({ texto: g[1], gesto: k }, g[0] + " Enviado a la tele.");
      setTimeout(() => { b.disabled = false; }, 1500);
    };
    return b;
  }));
}

// ---- Noticias: las mismas que lee la tele, o una escrita a mano ----

async function mandarNoticia(n, b) {
  b.disabled = true;
  const bien = await mandarMensaje({ texto: "Te mando una noticia: " + n.titulo, noticia: n }, "Noticia enviada a la tele.");
  if (bien && b.id !== "enviarNoticia") b.textContent = "✓ Enviada"; else b.disabled = false;
  return bien;
}

function fichaNoticia(n) {
  const f = crear("article", "noticia"), b = boton("Mandar a la tele", () => mandarNoticia(n, b));
  if (/^https:\/\/imagenes\.elpais\.com\//.test(n.imagen)) { const i = crear("img"); i.alt = ""; i.loading = "lazy"; i.src = n.imagen; i.onerror = () => i.remove(); f.append(i); }
  f.append(crear("small", "", n.fuente), crear("b", "", n.titulo), crear("p", "", n.resumen), b);
  return f;
}

async function pintarNoticias() {
  if (Date.now() - noticiasPedidas < 600000) return;
  noticiasPedidas = Date.now();
  $("noticias").replaceChildren(crear("p", "ventana-estado", "Buscando noticias..."));
  const l = (await Promise.all(NOTICIAS_DIRECTAS.map((x) => leerSeccion(x[0], x[1])))).flat();
  if (!l.length) { noticiasPedidas = 0; $("noticias").replaceChildren(crear("p", "ventana-estado", "No han llegado las noticias. Puedes escribirla tú aquí arriba.")); return; }
  $("noticias").replaceChildren(...l.map(fichaNoticia));
}

async function noticiaPropia() {
  const t = $("notTitulo").value.trim();
  if (!t) { decir("Falta el titular.", true); $("notTitulo").focus(); return; }
  if (await mandarNoticia({ titulo: t, resumen: $("notTexto").value.trim().slice(0, MAX_NOTICIA), fuente: "", imagen: "" }, $("enviarNoticia"))) $("notTitulo").value = $("notTexto").value = "";
}

// ---- Invitar ----

function enlaceFamilia() { return location.origin + location.pathname + "#" + clave; }

async function mandarEnlace() {
  try {
    if (navigator.share) { await navigator.share({ title: "Mery TV en el móvil", text: "Para mandar mensajes, fotos y besos a la tele de Mery", url: enlaceFamilia() }); return; }
    await navigator.clipboard.writeText(enlaceFamilia());
    decir("Enlace copiado. Mándaselo solo a la familia.");
  } catch (e) { if (e.name !== "AbortError") decir("No he podido compartirlo. Copia la dirección de esta página.", true); }
}

async function mandarImagen() {
  const m = generarMatrizQr(enlaceFamilia()), k = 16, cv = crear("canvas"), x = cv.getContext("2d");
  cv.width = cv.height = (m.length + 8) * k;
  x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = "#111";
  m.forEach((fila, r) => fila.forEach((v, c) => { if (v) x.fillRect((c + 4) * k, (r + 4) * k, k, k); }));
  const f = new File([await new Promise((si) => cv.toBlob(si, "image/png"))], "codigo-mery-tv.png", { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; }
    const a = crear("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click();
    decir("Imagen guardada en las descargas.");
  } catch (e) { if (e.name !== "AbortError") decir("No he podido mandarla. Prueba con el enlace.", true); }
}

// ---- Entrar: con la direccion, con el enlace pegado o con la imagen del codigo ----

function claveDe(texto) {
  const m = /(?:^|#)([0-9A-Za-z]{26})\s*$/.exec(decodeURIComponent(String(texto || "").trim())), k = m ? m[1].toUpperCase() : "";
  return canalClaveBuena(k) ? k : "";
}

function pedirLibreria(ruta) {
  return new Promise((si, no) => {
    const s = document.createElement("script");
    s.src = ruta; s.onload = si; s.onerror = () => no(new Error("red"));
    document.head.append(s);
  });
}

async function leerImagenCodigo(f) {
  decir("Leyendo la imagen...", false, true);
  let im;
  try { im = await createImageBitmap(f); } catch (e) { throw fallo("No puedo abrir esa imagen."); }
  if (!window.jsQR) await pedirLibreria("jsQR.js");
  // Una captura entera trae el codigo pequeno, y una foto lo trae enorme: se prueba a varios tamanos.
  for (const lado of [LADO_CODIGO, 800, 2400, 450]) {
    const k = Math.min(1, lado / Math.max(im.width, im.height)), cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
    const x = cv.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(im, 0, 0, cv.width, cv.height);
    const r = window.jsQR(x.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
    if (r && claveDe(r.data)) return claveDe(r.data);
    if (r && r.data) throw fallo("Ese código no es el de la tele de Mery.");
  }
  throw fallo("No encuentro el código en la imagen. Pide que te manden el enlace, que es más fácil.");
}

function entrarCon(k) {
  recordar("clave", k);
  location.hash = k;
  location.reload();
}

async function entrarConImagen() {
  const f = $("imagenCodigo").files[0];
  if (!f) return;
  try { entrarCon(await leerImagenCodigo(f)); } catch (e) { decir(e.claro ? e.message : "Hace falta internet para leer la imagen.", true); }
  $("imagenCodigo").value = "";
}

function guardarNombre() {
  const n = $("de").value.trim();
  if (!n) { decir("Falta tu nombre.", true); $("de").focus(); return; }
  recordar("de", n);
  $("nombrar").classList.remove("abierta");
  $("todo").hidden = false;
  pintarChat();
  recogerCompartido();
}

function pedirNombre() { $("de").value = recuerdo("de"); $("nombrar").classList.add("abierta"); }

// ---- En la pantalla de inicio del movil, y en el menu Compartir de Android ----

// En el iPhone cada icono tiene su propia memoria: ahi no se pone manifiesto, y asi guarda la direccion con el codigo.
function prepararInstalar() {
  if (ES_IPHONE) { $("instalar").hidden = !!navigator.standalone; return; }
  const l = document.createElement("link");
  l.rel = "manifest"; l.href = "manifest.webmanifest";
  document.head.append(l);
  if (navigator.serviceWorker) navigator.serviceWorker.register("sw.js").catch(() => {});
}

async function instalar() {
  if (ES_IPHONE) { decir("Pulsa el botón Compartir de Safari y luego «Añadir a pantalla de inicio»."); return; }
  if (!instalador) return;
  instalador.prompt();
  await instalador.userChoice;
  instalador = null; $("instalar").hidden = true;
}

// Lo que se ha mandado desde otra aplicacion con Compartir lo deja sw.js guardado: se recoge una vez.
async function recogerCompartido() {
  if (!/[?&]compartido/.test(location.search) || !window.caches) return;
  history.replaceState(null, "", location.pathname + location.hash);
  const caja = await caches.open("compartido"), r = await caja.match("datos");
  if (!r) return;
  const d = await r.json(), archivos = [];
  for (let i = 0; i < d.archivos.length; i++) {
    const a = await caja.match("archivo" + i);
    if (a) archivos.push(new File([await a.blob()], d.archivos[i].nombre, { type: d.archivos[i].tipo }));
  }
  await caches.delete("compartido");
  if (archivos.length) {
    const t = new DataTransfer();
    archivos.forEach((f) => t.items.add(f));
    $("archivos").files = t.files; $("pieFoto").value = d.texto.slice(0, 500);
    abrir("Fotos"); pintarMuestra();
    return;
  }
  const titulo = d.titulo || d.texto.replace(/https?:\/\/\S+/g, "").trim();
  if (/https?:\/\//.test(d.texto + d.url)) {
    abrir("Noticias");
    $("propia").open = true; $("notTitulo").value = titulo.slice(0, 180);
    decir("La tele no abre enlaces: repasa el titular y pega el texto si quieres.");
  } else { abrir("Mensajes"); $("mensaje").value = (d.texto || d.titulo).slice(0, 500); }
}

async function empezar() {
  if (!window.crypto || !crypto.subtle) { $("entrada").classList.add("abierta"); decir("Este navegador es demasiado antiguo. Prueba con Chrome o Safari al día.", true, true); return; }
  clave = claveDe(location.hash) || recuerdo("clave");
  if (!canalClaveBuena(clave)) { $("entrada").classList.add("abierta"); return; }
  recordar("clave", clave);
  // La clave se queda en la direccion para que valga tambien al guardarla en la pantalla de inicio. Lo que va tras # no sale del movil.
  if (location.hash.slice(1) !== clave) history.replaceState(null, "", location.pathname + location.search + "#" + clave);
  leido = Number(recuerdo("leido_" + clave.slice(0, 6))) || 0;
  prepararInstalar();
  canal = await canalAbrir(clave);
  pintarLista(); pintarCarinos(); cerrarFicha(); pintarInicio(); cargar();
  setInterval(cargar, CADA_MS);
  if (recuerdo("de")) { $("todo").hidden = false; recogerCompartido(); } else pedirNombre();
}

DIAS.forEach((d, i) => { $("dias").append(boton(d, () => { dias = dias.includes(i) ? dias.filter((x) => x !== i) : dias.concat(i).sort(); pintar(); }, "btn-gris")); });
document.querySelectorAll("[data-ver]").forEach((b) => { b.onclick = () => abrir(b.dataset.ver); });
document.querySelectorAll(".cerrar").forEach((b) => { b.onclick = volver; });
Object.entries({ tPastilla: () => { tipo = "pastilla"; pintar(); }, tCita: () => { tipo = "cita"; pintar(); }, guardar: guardarFicha, noGuardar: cerrarFicha, apuntar: () => abrirFicha(null),
  enviar: escribir, enviarFotos: enviarFotos, parchis: jugarParchis, enviarNoticia: noticiaPropia, mandarEnlace: mandarEnlace, mandarImagen: mandarImagen,
  btnNombre: guardarNombre, cambiarNombre: pedirNombre, instalar: instalar,
  btnEnlace: () => { const k = claveDe($("enlaceCodigo").value); if (k) entrarCon(k); else decir("Ese enlace no trae el código. Cópialo entero.", true); } }).forEach((x) => { $(x[0]).onclick = x[1]; });
$("imagenCodigo").onchange = entrarConImagen;
$("archivos").onchange = pintarMuestra;
$("pieFoto").oninput = () => { if (borrador) borrador.cid = "f" + Date.now() + Math.random().toString(36).slice(2); };
window.addEventListener("popstate", (e) => { if (!e.state || !e.state.ventana) cerrarTodo(); });
window.addEventListener("hashchange", () => location.reload());
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); instalador = e; $("instalar").hidden = false; });
document.addEventListener("visibilitychange", cargar);
empezar().catch((e) => decir(motivo(e), true));
