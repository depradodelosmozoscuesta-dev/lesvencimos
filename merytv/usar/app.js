const SERVIDORES_CANDIDATOS = ["http://mery-pi.local:8080", "http://127.0.0.1:8080"];
let SERVIDOR_PI_URL = SERVIDORES_CANDIDATOS[0];
const NOMBRE_USUARIO = "Mery";
const INTERVALO_RELOJ_MS = 5000;
const INTERVALO_SYNC_MS = 5000;
const ESPERA_RED_MS = 4000;
const ESPERA_REBUSCAR_MS = 30000;

function leerGuardado(clave, defecto) {
  try {
    const v = JSON.parse(localStorage.getItem("mery_" + clave));
    return v === null ? defecto : v;
  } catch (e) { return defecto; }
}

function guardar(clave, valor) {
  try { localStorage.setItem("mery_" + clave, JSON.stringify(valor)); } catch (e) {}
}

const estadoTv = {
  vozAlta: leerGuardado("voz", true),
  ultimoMsgId: 0,
  servidorDetectado: false,
  clave: leerGuardado("clave", ""),
  sinPermiso: false,
  urlCasa: "",
  dia: "",
  agenda: leerGuardado("agenda", []),
  tomas: leerGuardado("tomas", {}),
  tomasPendientes: leerGuardado("tomas_pendientes", []),
  emisoras: leerGuardado("emisoras", []),
  busquedas: leerGuardado("busquedas", []),
  mensajes: leerGuardado("mensajes_aqui", []),
  pendientes: leerGuardado("pendientes", [])
};

// Todo texto que venga de fuera pasa por aqui antes de meterlo en innerHTML.
function esc(texto) {
  return String(texto === undefined || texto === null ? "" : texto).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
}

// La clave de la familia solo se manda al servidor de casa, nunca a las radios ni a otros sitios.
async function pedir(url, opciones, espera) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), espera || ESPERA_RED_MS);
  const op = Object.assign({ signal: ctrl.signal, headers: {} }, opciones);
  if (estadoTv.clave && url.startsWith(SERVIDOR_PI_URL + "/")) op.headers = Object.assign({ "X-Clave": estadoTv.clave }, op.headers);
  try {
    const r = await fetch(url, op);
    const datos = await r.json();
    return { ok: r.ok, codigo: r.status, datos: datos };
  } finally { clearTimeout(t); }
}

function enviarJson(ruta, datos) {
  return pedir(SERVIDOR_PI_URL + ruta, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos)
  }, 8000);
}

let busquedaEnCurso = null;
let ultimaBusqueda = 0;

function detectarServidorPi(forzar) {
  if (busquedaEnCurso) return busquedaEnCurso;
  if (!forzar && Date.now() - ultimaBusqueda < ESPERA_REBUSCAR_MS) return Promise.resolve(SERVIDOR_PI_URL);
  busquedaEnCurso = buscarServidor().finally(() => { busquedaEnCurso = null; ultimaBusqueda = Date.now(); });
  return busquedaEnCurso;
}

async function buscarServidor() {
  const manual = leerGuardado("servidor", "");
  const vistos = [manual, SERVIDORES_CANDIDATOS[0], leerGuardado("ultima_casa", ""), SERVIDORES_CANDIDATOS[1]];
  const lista = vistos.filter((u, i) => u && vistos.indexOf(u) === i);
  // Se pregunta a todos a la vez y gana el primero de la lista que conteste.
  const respuestas = await Promise.all(lista.map((base) =>
    pedir(base + "/api/servidor", {}, 2500).then((r) => (r.ok && r.datos.ok ? r.datos : null)).catch(() => null)));
  const i = respuestas.findIndex((r) => r);
  estadoTv.servidorDetectado = i >= 0;
  if (i >= 0) {
    SERVIDOR_PI_URL = lista[i];
    estadoTv.urlCasa = respuestas[i].url || "";
    if (estadoTv.urlCasa) guardar("ultima_casa", estadoTv.urlCasa);
    if (!estadoTv.clave || estadoTv.sinPermiso) await unirseAlServidor(respuestas[i].emparejable);
  }
  pintarConexion();
  return SERVIDOR_PI_URL;
}

// La primera vez el servidor da su clave a esta tele. Despues ya no se la da a ninguna otra.
async function unirseAlServidor(sePuede) {
  estadoTv.sinPermiso = true;
  if (!sePuede) return;
  try {
    const r = await enviarJson("/api/emparejar", {});
    if (!r.ok || !r.datos.clave) return;
    estadoTv.clave = r.datos.clave;
    estadoTv.sinPermiso = false;
    guardar("clave", estadoTv.clave);
  } catch (e) {}
}

function pintarConexion() {
  const badge = document.getElementById("badgeRed");
  const ok = estadoTv.servidorDetectado && !estadoTv.sinPermiso && navigator.onLine;
  // Sin Raspberry tambien se puede usar: basta el internet del movil o de la tele. Solo es un fallo si antes la habia.
  const suelta = !estadoTv.servidorDetectado && !estadoTv.clave && navigator.onLine;
  badge.textContent = !navigator.onLine ? "Sin internet" : (!estadoTv.servidorDetectado ? (estadoTv.clave ? "Servidor apagado" : "Con internet") :
    (estadoTv.sinPermiso ? "Falta unir este aparato" : "Conectada"));
  badge.className = "pill" + (ok || suelta ? " pill-ok" : " pill-off");
}

function hablar(texto) {
  if (!estadoTv.vozAlta) return;
  try {
    if (window.MeryVoz) { window.MeryVoz.hablar(texto); return; }
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "es-ES"; u.rate = 0.95;
    window.speechSynthesis.speak(u);
  } catch (e) {}
}

function callar() {
  try {
    if (window.MeryVoz) window.MeryVoz.callar();
    else if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  } catch (e) {}
}

function mostrarAviso(texto) {
  const el = document.getElementById("toastTv");
  el.textContent = texto; el.classList.add("visible");
  // Mientras suena un recordatorio, ningun otro aviso le quita la voz.
  if (!estadoAvisos.actual) hablar(texto);
  clearTimeout(mostrarAviso._t);
  mostrarAviso._t = setTimeout(() => el.classList.remove("visible"), 6000);
}

function horaTxt(d) {
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

function fechaIso(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function actualizarReloj() {
  const ahora = new Date();
  const h = ahora.getHours();
  const saludo = h < 6 ? "Buenas noches" : (h < 13 ? "Buenos días" : (h < 21 ? "Buenas tardes" : "Buenas noches"));
  document.getElementById("txtSaludo").textContent = saludo + ", " + NOMBRE_USUARIO;
  document.getElementById("txtHora").textContent = horaTxt(ahora);
  document.getElementById("txtFecha").textContent =
    ahora.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  const dia = fechaIso(ahora);
  if (estadoTv.dia !== dia) { estadoTv.dia = dia; pintarAgenda(); }
  pintarConexion();
}
// ---- Agenda: pastillas y citas ----
// La agenda se calcula aqui con lo ultimo que mando el servidor, asi que funciona aunque la Raspberry este apagada.

function tocaEn(item, fecha) {
  if (item.revisar) return false;
  if (item.tipo === "cita") return item.fecha === fechaIso(fecha);
  const dias = item.dias || [];
  return !dias.length || dias.includes((fecha.getDay() + 6) % 7);
}

function horaHecha(id, dia) {
  const p = estadoTv.tomasPendientes.filter((t) => t.id === id && t.dia === dia).pop();
  if (p) return p.hecho ? p.hora : "";
  return (estadoTv.tomas[dia] || {})[id] || "";
}

function agendaDelDia(fecha) {
  const dia = fechaIso(fecha);
  return estadoTv.agenda.filter((a) => tocaEn(a, fecha))
    .map((a) => Object.assign({}, a, { dia: dia, hecha: horaHecha(a.id, dia) }))
    .sort((a, b) => (a.hora < b.hora ? -1 : 1));
}

function marcarToma(item, hecho) {
  const ahora = new Date();
  if (!estadoTv.clave) { marcarTomaAqui(item, hecho ? horaTxt(ahora) : ""); return; }
  estadoTv.tomasPendientes.push({ id: item.id, dia: item.dia, hora: horaTxt(ahora), hecho: hecho });
  guardar("tomas_pendientes", estadoTv.tomasPendientes);
  pintarAgenda();
  subirTomas().catch(() => {});
}

let subiendoTomas = null;

function subirTomas() {
  if (!subiendoTomas) {
    subiendoTomas = (async () => {
      while (estadoTv.tomasPendientes.length) {
        const t = estadoTv.tomasPendientes[0];
        const r = await enviarJson("/api/toma", t);
        if (r.codigo === 401 || r.codigo >= 500) throw new Error("servidor");
        const delDia = estadoTv.tomas[t.dia] = estadoTv.tomas[t.dia] || {};
        if (t.hecho) delDia[t.id] = t.hora; else delete delDia[t.id];
        estadoTv.tomasPendientes.shift();
        guardar("tomas_pendientes", estadoTv.tomasPendientes);
        guardar("tomas", estadoTv.tomas);
      }
    })().finally(() => { subiendoTomas = null; });
  }
  return subiendoTomas;
}

// ---- Mensajes con el servidor de casa ----

let sincronizando = false;

async function sincronizarConPi() {
  if (sincronizando) return;
  sincronizando = true;
  try {
    if (!estadoTv.servidorDetectado || estadoTv.sinPermiso) await detectarServidorPi();
    if (!estadoTv.servidorDetectado || estadoTv.sinPermiso) return;
    await subirAgendaDeAqui();
    await vaciarPendientes();
    await subirTomas();
    const marcas = estadoTv.tomasPendientes.length;
    const r = await pedir(SERVIDOR_PI_URL + "/api/mensajes");
    if (r.codigo === 401) { estadoTv.sinPermiso = true; pintarConexion(); return; }
    if (!r.ok) return;
    recibirMensajes(r.datos.mensajes || []);
    // Si se ha marcado algo mientras llegaba la respuesta, la siguiente vuelta traera lo bueno.
    if (marcas === estadoTv.tomasPendientes.length) recibirAjustes(r.datos);
  } catch (e) { estadoTv.servidorDetectado = false; pintarConexion(); }
  finally { sincronizando = false; }
}

function recibirMensajes(todos) {
  const lista = todos.filter((m) => m.de !== "Asistente");
  const ultimo = lista.length ? lista[lista.length - 1] : null;
  const nuevos = estadoTv.ultimoMsgId ? lista.filter((m) => m.id > estadoTv.ultimoMsgId && !m.propio) : [];
  // Los que llegaron sin servidor se siguen viendo delante de los suyos.
  estadoTv.mensajes = leerGuardado("mensajes_aqui", []).concat(lista);
  estadoTv.ultimoMsgId = ultimo ? ultimo.id : 1;
  pintarMensajes();
  if (!nuevos.length) return;
  const n = nuevos[nuevos.length - 1];
  mostrarAviso((nuevos.length > 1 ? nuevos.length + " mensajes nuevos. El último, de " : "Nuevo mensaje de ") + n.de + ": " + textoMensaje(n));
}

function recibirAjustes(datos) {
  let cambio = false;
  ["agenda", "tomas", "emisoras", "busquedas"].forEach((k) => {
    if (!datos[k] || JSON.stringify(datos[k]) === JSON.stringify(estadoTv[k])) return;
    estadoTv[k] = datos[k];
    guardar(k, datos[k]);
    cambio = true;
  });
  if (cambio) { pintarAgenda(); pintarRadioTv(); pintarGustos(); }
}

let vaciando = null;

function vaciarPendientes() {
  if (!vaciando) {
    vaciando = (async () => {
      while (estadoTv.pendientes.length) {
        const m = estadoTv.pendientes[0];
        const r = await enviarJson("/api/mensajes", { de: m.de, texto: m.texto, propio: true, cid: m.cid });
        if (r.codigo === 401 || r.codigo >= 500) throw new Error("servidor");
        estadoTv.pendientes.shift(); guardar("pendientes", estadoTv.pendientes);
        if (r.ok) estadoTv.mensajes.push(r.datos.mensaje);
      }
    })().finally(() => { vaciando = null; });
  }
  return vaciando;
}

// Con el servidor, el mensaje sale por el. Sin el, se queda aqui y la familia lo lee en la pagina de su codigo.
async function enviarMensaje(texto) {
  if (!estadoTv.clave) {
    contestarFamilia(texto);
    mostrarAviso(estadoFamilia.url ? "Mensaje para la familia: " + texto : "Mensaje guardado. Para que la familia lo lea, pulsa Conectar móvil.");
    return;
  }
  estadoTv.pendientes.push({ cid: "tv-" + Date.now() + "-" + Math.random(), de: NOMBRE_USUARIO, hora: horaTxt(new Date()),
    texto: texto, propio: true, espera: true, media: "", tipo: "" });
  guardar("pendientes", estadoTv.pendientes); pintarMensajes();
  try {
    if (!estadoTv.servidorDetectado || estadoTv.sinPermiso) throw new Error("sin servidor");
    await vaciarPendientes(); mostrarAviso("Mensaje enviado: " + texto);
  } catch (e) { mostrarAviso("Ahora no hay conexión. Se enviará sola cuando vuelva."); }
  pintarMensajes();
}
// ---- Tablero y sus dos listas: Pastillas y citas, y Mensajes ----

// Repinta una lista sin que el mando pierda el sitio donde estaba.
function conservarFoco(cont, pintar) {
  const act = document.activeElement;
  const dentro = act && cont.contains(act);
  const clave = dentro ? act.getAttribute("data-k") : null;
  const orden = dentro ? Array.from(cont.querySelectorAll(".focusable")).indexOf(act) : -1;
  pintar();
  if (!dentro || document.contains(act)) return;
  const items = Array.from(cont.querySelectorAll(".focusable"));
  const el = items.find((x) => clave && x.getAttribute("data-k") === clave) || items[Math.min(orden, items.length - 1)];
  if (el) el.focus();
}

function crearVentana(id, titulo, cuerpo, cerrar, clase) {
  let modal = document.getElementById(id);
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = id;
  modal.className = "ventana-tv" + (clase ? " " + clase : "");
  modal.innerHTML = '<div class="ventana-cab"><h2>' + titulo + '</h2><button class="btn-voz btn-cerrar focusable" tabindex="0">Cerrar</button></div>' + cuerpo;
  document.body.appendChild(modal);
  modal.querySelector(".btn-cerrar").onclick = cerrar;
  return modal;
}

function resumenAgenda() {
  const ahora = horaTxt(new Date());
  const hoy = agendaDelDia(new Date());
  if (!estadoTv.agenda.some((a) => !a.revisar)) return ["Pastillas y citas", "Entra para apuntar la primera"];
  if (!hoy.length) return ["Hoy", "No hay pastillas ni citas"];
  const faltan = hoy.filter((a) => !a.hecha);
  if (!faltan.length) return ["Hoy", "✓ Todo hecho por hoy"];
  // Primero lo que aun esta a tiempo; si no queda nada, lo que se quedo sin marcar.
  const sig = faltan.find((a) => Date.now() < ventanaAviso(a).hasta) || faltan[0];
  return [sig.hora <= ahora ? "Sin marcar, era a las " + sig.hora : "A las " + sig.hora, sig.texto];
}

function pintarAgenda() {
  const r = resumenAgenda();
  document.getElementById("cajaAgenda").innerHTML = '<span class="lado-tit">' + esc(r[0]) + '</span><span class="lado-txt">' + esc(r[1]) + "</span>";
  programarEnAndroid();
  const cont = document.getElementById("listaAgenda");
  if (!cont) return;
  const lista = agendaDelDia(new Date());
  conservarFoco(cont, () => {
    cont.innerHTML = lista.length ? "" : '<div class="ventana-estado">Hoy no hay nada apuntado.</div>';
    lista.forEach((a) => {
      const btn = document.createElement("button");
      btn.className = "item-salud focusable" + (a.hecha ? " hecho" : "");
      btn.tabIndex = 0;
      btn.setAttribute("data-k", "ag-" + a.id);
      btn.innerHTML = "<b>" + esc(a.hora) + "</b><span>" + esc(a.texto) + "</span><small>" +
        (a.hecha ? "✓ " + (a.tipo === "cita" ? "Visto" : "Tomada") + " a las " + esc(a.hecha) : (a.tipo === "pastilla" && Date.now() >= ventanaAviso(a).hasta ? "Sin marcar. Pregunta a la familia" : "Pulsa OK al hacerlo")) + "</small>";
      btn.onclick = () => {
        marcarToma(a, !a.hecha);
        mostrarAviso(a.hecha ? "Vuelve a estar pendiente: " + a.texto : "Marcado como hecho: " + a.texto);
      };
      cont.appendChild(btn);
    });
  });
}

function cerrarAgenda() { cerrarVentana(document.getElementById("moduloAgenda")); }

function abrirAgenda() {
  const modal = crearVentana("moduloAgenda", "Pastillas y citas de hoy", '<div id="listaAgenda" class="lista-ancha"></div>' +
    '<div class="ventana-botones"><button id="btnEditarAgenda" class="btn-voz btn-gris focusable" tabindex="0">Apuntar o cambiar</button><button id="btnCalendario" class="btn-voz btn-gris focusable" tabindex="0">Calendario</button></div>', cerrarAgenda);
  document.getElementById("btnEditarAgenda").onclick = () => abrirEditorAgenda();
  document.getElementById("btnCalendario").onclick = abrirCalendario;
  pintarAgenda();
  abrirVentana(modal, ".item-salud:not(.hecho)", cerrarAgenda);
}

function urlMedia(ruta) {
  const r = String(ruta || "");
  if (r.startsWith("aqui:")) return urlFoto(r.slice(5));
  return r.startsWith("/media/") ? SERVIDOR_PI_URL + r + "?k=" + encodeURIComponent(estadoTv.clave) : "";
}

function esVideoMedia(msg) {
  return msg.tipo === "video" || /\.(mp4|webm|mov)$/i.test(String(msg.media || ""));
}

function textoMensaje(m) {
  return m.texto || (m.media ? (esVideoMedia(m) ? "un vídeo" : (m.fotos && m.fotos.length > 1 ? m.fotos.length + " fotos" : "una foto")) : "");
}

function cuerpoMensaje(m) {
  const vid = esVideoMedia(m), u = m.media && !vid ? urlMedia(m.media) : "";
  return (u ? '<img class="msg-thumb" src="' + esc(u) + '" alt="" onerror="this.hidden=true">' : "") +
    (m.media && vid ? '<span class="msg-thumb msg-video">▶</span>' : "") + "<span>" + esc(textoMensaje(m)) + (m.fotos && !urlFoto(m.fotos[0].a) ? " (descargando)" : "") + "</span>";
}

function abrirMensaje(m) {
  if (m.parchis) { entrarRed(m.parchis); return; }
  if (m.media) {
    const lista = [];
    let sitio = 0;
    estadoTv.mensajes.filter((x) => x.media).forEach((x) => { if (x.cid === m.cid && x.id === m.id) sitio = lista.length; lista.push(...mediosDeMensaje(x)); });
    abrirVisorTv(lista, sitio);
  }
  mostrarAviso("Mensaje de " + m.de + ": " + textoMensaje(m));
}

let huellaMensajes = "";

function pintarMensajes() {
  const todos = estadoTv.mensajes.concat(estadoTv.pendientes);
  const huella = SERVIDOR_PI_URL + estadoTv.clave + JSON.stringify(todos);
  if (huella === huellaMensajes) return;
  huellaMensajes = huella;
  const ult = estadoTv.mensajes.filter((m) => !m.propio).pop();
  document.getElementById("cajaMensajes").innerHTML = '<span class="lado-tit">' + (ult ? esc(ult.de) + " · " + esc(ult.hora) : "Mensajes de la familia") +
    '</span><span class="lado-txt msg-cuerpo">' + (ult ? cuerpoMensaje(ult) : "Todavía no hay ninguno") + "</span>";
  const cont = document.getElementById("listaMensajes");
  if (!cont) return;
  const leyendo = cont.contains(document.activeElement);
  conservarFoco(cont, () => {
    cont.innerHTML = todos.length ? "" : '<div class="ventana-estado">' + "Todavía no hay mensajes." + (estadoTv.clave || estadoFamilia.url ? "" : " Para que la familia pueda escribir, pulsa Conectar móvil.") + "</div>";
    todos.forEach((m) => {
      const btn = document.createElement("button");
      btn.className = "msg-burbuja focusable" + (m.propio ? " propio" : "");
      btn.tabIndex = 0; btn.setAttribute("data-k", "msg-" + (m.cid || m.id));
      btn.innerHTML = '<div class="msg-meta">' + esc(m.de) + " · " + esc(m.hora) + (m.espera ? " · pendiente de enviar" : "") +
        '</div><div class="msg-cuerpo">' + cuerpoMensaje(m) + "</div>";
      btn.onclick = () => abrirMensaje(m);
      cont.appendChild(btn);
    });
  });
  if (!leyendo) cont.scrollTop = cont.scrollHeight;
}
const RESPUESTAS_RAPIDAS = [["Todo bien", "Todo bien por aquí"], ["Llámame", "Llámame cuando puedas"], ["Gracias, un beso", "Muchas gracias, un beso"]];

function cerrarMensajes() { cerrarVentana(document.getElementById("moduloMensajes")); }

function abrirMensajes() {
  const nueva = !document.getElementById("moduloMensajes");
  const modal = crearVentana("moduloMensajes", "Mensajes de la familia", '<div id="listaMensajes" class="chat-lista"></div><div class="ventana-botones"><span class="ventana-estado">Contestar:</span>' +
    RESPUESTAS_RAPIDAS.map((r) => '<button class="btn-voz focusable" data-reply="' + r[1] + '" tabindex="0">' + r[0] + "</button>").join("") + "</div>" +
    barraBuscar("Mensaje", "Escribe un mensaje", [["btnEnviarMensaje", "Enviar"]]), cerrarMensajes);
  if (nueva) {
    modal.querySelectorAll("[data-reply]").forEach((b) => { b.onclick = () => enviarMensaje(b.getAttribute("data-reply")); });
    const campo = document.getElementById("txtMensaje");
    campo.maxLength = 500;
    campo.enterKeyHint = "send";
    prepararBarra("Mensaje", (t) => { campo.value = ""; enviarMensaje(t); });
  }
  huellaMensajes = "";
  pintarMensajes();
  abrirVentana(modal, ".msg-burbuja:last-child", cerrarMensajes);
  const cont = document.getElementById("listaMensajes");
  cont.scrollTop = cont.scrollHeight;
}

function cerrarConectar() { cerrarVentana(document.getElementById("moduloConectar")); }

function pintarConectar() {
  const listo = estadoTv.clave && estadoTv.urlCasa && !estadoTv.sinPermiso;
  const aqui = !listo && encenderFamilia(true);
  document.getElementById("qrContenedor").hidden = !listo && !aqui;
  if (listo || aqui) pintarQrReal(listo ? estadoTv.urlCasa + "/m#k=" + estadoTv.clave : estadoFamilia.url);
  document.getElementById("btnClaveFamilia").hidden = !aqui;
  document.getElementById("txtConectar").innerHTML = listo ?
    "<p>1. Conecta el móvil a la wifi de esta casa.</p><p>2. Abre la cámara y apunta a este cuadro.</p><p>3. Pulsa en el enlace que sale y guárdalo en la pantalla de inicio.</p>" :
    (aqui ? "<p>Con este código la familia manda mensajes y fotos y apunta pastillas y citas desde cualquier sitio con internet.</p><p>1. Abre la cámara del móvil, apunta al cuadro y pulsa en el enlace.</p><p>2. Escribe tu nombre y guarda la página en la pantalla de inicio.</p><p>3. Desde ella puedes invitar a los demás. Quien tenga el código puede leer y escribir: no lo publiques.</p>" :
    estadoTv.servidorDetectado ? "<p>Este aparato todavía no está unido al servidor de casa, porque ya había otro. Si el servidor está en Termux, escribe allí:</p><p><code>mery emparejar</code></p><p>Si es la Raspberry:</p><p><code>python3 servidor_pi.py --emparejar</code></p>" :
      "<p>" + (estadoTv.clave ? "El servidor de casa no contesta. Si está en este móvil, abre Termux y escribe <code>mery</code>. Si es la Raspberry, comprueba que está encendida y en la misma wifi." : "Este aparato es demasiado antiguo para los mensajes de la familia. Prueba a actualizar Android System WebView.") + "</p><p>Sin ella funcionan la radio, el Periódico, las pastillas y citas, el parchís y YouTube.</p>");
}

function abrirConectar() {
  const nueva = !document.getElementById("moduloConectar");
  const modal = crearVentana("moduloConectar", "Conectar un móvil", '<div class="conectar"><div id="qrContenedor" class="qr-caja"></div><div id="txtConectar"></div></div>' +
    barraBuscar("DireccionPi", "Dirección del servidor, por ejemplo 192.168.1.40", [["btnBuscarPi", "Buscar el servidor"], ["btnClaveFamilia", "Cambiar el código"]]), cerrarConectar);
  const buscar = () => detectarServidorPi(true).then(() => {
    pintarConectar(); sincronizarConPi();
    mostrarAviso(estadoTv.servidorDetectado ? "Servidor de casa encontrado" : "No encuentro el servidor de casa");
  });
  if (nueva) {
    document.getElementById("btnClaveFamilia").onclick = () => { cambiarClaveFamilia(); pintarConectar(); mostrarAviso("Código nuevo. El de antes ya no vale."); };
    document.getElementById("txtDireccionPi").value = leerGuardado("servidor", "");
    // Con el cuadro vacio se busca sola en la wifi.
    prepararBarra("DireccionPi", (txt) => {
      let url = txt.replace(/\/+$/, "");
      if (url && !/^https?:\/\//.test(url)) url = "http://" + url;
      if (url && !/:\d+$/.test(url)) url += ":8080";
      guardar("servidor", url);
      buscar();
    }, true);
  }
  pintarConectar();
  abrirVentana(modal, ".btn-cerrar", cerrarConectar);
}

function pintarBotonVoz() {
  document.getElementById("btnVoz").textContent = "Voz alta: " + (estadoTv.vozAlta ? "Sí" : "No");
}

function iniciarEventos() {
  document.getElementById("btnVoz").onclick = () => {
    estadoTv.vozAlta = !estadoTv.vozAlta;
    guardar("voz", estadoTv.vozAlta);
    pintarBotonVoz();
    if (estadoTv.vozAlta) hablar("Voz alta activada"); else callar();
  };
  const abrir = { radio: abrirRadioTv, musica: abrirMusicaTv, video: abrirVideosTv, periodico: abrirPeriodicoTv,
    parchis: abrirParchis, calendario: abrirCalendario, agenda: abrirAgenda, mensajes: abrirMensajes, conectar: abrirConectar };
  document.querySelectorAll("[data-accion]").forEach((b) => { b.onclick = abrir[b.getAttribute("data-accion")]; });
  document.addEventListener("keydown", alTeclear);
}

window.addEventListener("DOMContentLoaded", () => {
  iniciarEventos();
  estadoTv.busquedas = estadoTv.busquedas.length ? estadoTv.busquedas : GUSTOS_INICIALES.slice();
  pintarBotonVoz();
  actualizarReloj(); setInterval(actualizarReloj, INTERVALO_RELOJ_MS);
  guardarSueltosAqui();
  pintarAgenda(); pintarMensajes();
  encenderFamilia(); traerFotos();
  enfocarPrimero();
  revisarAvisos(); setInterval(revisarAvisos, 1000);
  sincronizarConPi(); setInterval(sincronizarConPi, INTERVALO_SYNC_MS);
});
// ---- Ventanas y mando ----

const pilaVentanas = [];

// cerrar: que hacer con la tecla Atras. tecla: si la ventana quiere mirar antes cada pulsacion (devuelve true si la gasta).
function abrirVentana(modal, selectorFoco, cerrar, tecla) {
  if (!pilaVentanas.some((v) => v.modal === modal)) {
    const act = document.activeElement;
    pilaVentanas.push({ modal: modal, volver: act && act !== document.body ? act : null,
      clave: act ? act.getAttribute("data-k") : null, cerrar: cerrar, tecla: tecla });
    modal.style.zIndex = 95 + pilaVentanas.length;
  }
  modal.classList.add("abierta");
  const el = modal.querySelector(selectorFoco) || modal.querySelector(".focusable");
  if (el) el.focus();
}

function cerrarVentana(modal) {
  modal.classList.remove("abierta");
  const i = pilaVentanas.findIndex((v) => v.modal === modal);
  if (i < 0) return;
  const deArriba = i === pilaVentanas.length - 1;
  const v = pilaVentanas.splice(i, 1)[0];
  // Si se cierra una ventana que estaba debajo de otra, el mando se queda en la de arriba.
  if (!deArriba) { pilaVentanas[i].volver = v.volver; pilaVentanas[i].clave = v.clave; return; }
  let el = v.volver;
  if (el && !document.contains(el)) el = v.clave && document.querySelector('[data-k="' + CSS.escape(v.clave) + '"]');
  if (el && zonaActiva().contains(el)) el.focus();
  if (!el || document.activeElement !== el) enfocarPrimero();
}

function zonaActiva() {
  return pilaVentanas.length ? pilaVentanas[pilaVentanas.length - 1].modal : document.querySelector(".tv-app");
}

function enfocables() {
  return Array.from(zonaActiva().querySelectorAll(".focusable")).filter((el) => el.getClientRects().length && !el.disabled);
}

function enfocarPrimero() {
  const items = enfocables();
  const el = items.find((x) => x.classList.contains("tarjeta")) || items[0];
  if (el) el.focus();
}

function moverFoco(dir) {
  const act = document.activeElement;
  const items = enfocables();
  if (!items.includes(act)) { enfocarPrimero(); return; }
  const a = act.getBoundingClientRect();
  const horizontal = dir === "ArrowLeft" || dir === "ArrowRight";
  const signo = dir === "ArrowRight" || dir === "ArrowDown" ? 1 : -1;
  let mejor = null, menor = Infinity;
  items.forEach((el) => {
    if (el === act) return;
    const b = el.getBoundingClientRect();
    const cx = (b.left + b.right - a.left - a.right) / 2;
    const cy = (b.top + b.bottom - a.top - a.bottom) / 2;
    const avance = (horizontal ? cx : cy) * signo;
    if (avance <= 2) return;
    const lado = horizontal ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    const solapa = horizontal ? (b.top < a.bottom && b.bottom > a.top) : (b.left < a.right && b.right > a.left);
    if (horizontal && !solapa) return;
    const coste = avance + lado * 3 + (solapa ? 0 : 40) + Math.abs(horizontal ? cy : cx) * 0.3;
    if (coste < menor) { menor = coste; mejor = el; }
  });
  if (mejor) { mejor.focus(); mejor.scrollIntoView({ block: "nearest" }); }
}

// Mientras se escribe, las letras, los numeros y borrar son para el cuadro. Las flechas solo salen de el por los bordes.
function esDelCuadro(ev, tecla) {
  const el = document.activeElement;
  if (!el || el.tagName !== "INPUT") return false;
  if (tecla === "ArrowLeft" || tecla === "ArrowRight") {
    if (el.selectionStart === null) return false;
    return tecla === "ArrowLeft" ? el.selectionStart > 0 : el.selectionEnd < el.value.length;
  }
  return tecla !== "Escape" && tecla !== "ArrowUp" && tecla !== "ArrowDown";
}

function alTeclear(ev) {
  const arriba = pilaVentanas[pilaVentanas.length - 1], tecla = ev.key || "";
  if (arriba && arriba.tecla && arriba.tecla(ev)) { ev.preventDefault(); return; }
  if (esDelCuadro(ev, tecla)) return;
  if (tecla === "Escape" || tecla === "Backspace") {
    ev.preventDefault();
    if (arriba) arriba.cerrar(); else callar();
    return;
  }
  if (tecla.startsWith("Arrow")) {
    ev.preventDefault();
    moverFoco(tecla);
    return;
  }
  if (!/^[1-9]$/.test(tecla)) return;
  const zona = zonaActiva();
  const boton = Array.from(zona.querySelectorAll("[data-tecla]")).find((b) => b.getAttribute("data-tecla") === tecla);
  if (boton) { boton.focus(); boton.click(); }
}
function qrGfMul(a, b) {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) r ^= a;
    const hi = a & 128;
    a = (a << 1) & 255;
    if (hi) a ^= 29;
    b >>= 1;
  }
  return r;
}

function qrRsGen(deg) {
  let p = [1];
  for (let i = 0; i < deg; i++) {
    const nxt = new Array(p.length + 1).fill(0);
    let root = 1;
    for (let k = 0; k < i; k++) root = qrGfMul(root, 2);
    for (let j = 0; j < p.length; j++) {
      nxt[j] ^= p[j];
      nxt[j + 1] ^= qrGfMul(p[j], root);
    }
    p = nxt;
  }
  return p;
}

function qrRsRem(data, ecLen) {
  const gen = qrRsGen(ecLen);
  const res = new Array(ecLen).fill(0);
  for (let i = 0; i < data.length; i++) {
    const f = data[i] ^ res.shift();
    res.push(0);
    for (let j = 0; j < ecLen; j++) res[j] ^= qrGfMul(gen[j + 1], f);
  }
  return res;
}

function generarMatrizQr(texto) {
  const bytes = Array.from(new TextEncoder().encode(texto));
  const specs = [
    { ver: 1, sz: 21, dc: 19, ec: 7, al: [] },
    { ver: 2, sz: 25, dc: 34, ec: 10, al: [6, 18] },
    { ver: 3, sz: 29, dc: 55, ec: 15, al: [6, 22] },
    { ver: 4, sz: 33, dc: 80, ec: 20, al: [6, 26] }
  ];
  const sp = specs.find((s) => bytes.length + 2 <= s.dc) || specs[3];
  const bits = [];
  const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pushBits(4, 4);
  pushBits(Math.min(bytes.length, sp.dc - 2), 8);
  for (let i = 0; i < Math.min(bytes.length, sp.dc - 2); i++) pushBits(bytes[i], 8);
  for (let i = 0; i < 4 && bits.length < sp.dc * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  for (let i = 0; data.length < sp.dc; i++) data.push(i % 2 === 0 ? 236 : 17);
  const full = data.concat(qrRsRem(data, sp.ec));
  const sz = sp.sz;
  const m = Array.from({ length: sz }, () => new Array(sz).fill(-1));
  const setF = (r, c, v) => { if (r >= 0 && r < sz && c >= 0 && c < sz) m[r][c] = v; };
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const inB = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const dark = inB && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      setF(r0 + r, c0 + c, dark ? 1 : 0);
    }
  };
  finder(0, 0); finder(0, sz - 7); finder(sz - 7, 0);
  for (let i = 8; i < sz - 8; i++) { setF(6, i, i % 2 === 0 ? 1 : 0); setF(i, 6, i % 2 === 0 ? 1 : 0); }
  if (sp.al.length) {
    const p = sp.al[1];
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
      setF(p + r, p + c, Math.max(Math.abs(r), Math.abs(c)) !== 1 ? 1 : 0);
    }
  }
  for (let i = 0; i < 9; i++) { if (m[8][i] < 0) m[8][i] = 0; if (m[i][8] < 0) m[i][8] = 0; }
  for (let i = sz - 8; i < sz; i++) { if (m[8][i] < 0) m[8][i] = 0; if (m[i][8] < 0) m[i][8] = 0; }
  m[sz - 8][8] = 1;
  let bi = 0, up = true;
  for (let col = sz - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < sz; i++) {
      const r = up ? sz - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (m[r][c] < 0) {
          const byte = full[bi >> 3] || 0;
          const bit = (byte >> (7 - (bi & 7))) & 1;
          m[r][c] = bit ^ (((r + c) % 2 === 0) ? 1 : 0);
          bi++;
        }
      }
    }
    up = !up;
  }
  const fmt = 0x77C4;
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    if (i < 6) m[i][8] = bit; else if (i < 8) m[i + 1][8] = bit; else m[sz - 15 + i][8] = bit;
    if (i < 8) m[8][sz - 1 - i] = bit; else if (i < 9) m[8][15 - i] = bit; else m[8][14 - i] = bit;
  }
  return m;
}

function pintarQrReal(url, donde) {
  const m = generarMatrizQr(url);
  const n = m.length;
  let rects = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (m[r][c]) rects += '<rect x="' + (c + 4) + '" y="' + (r + 4) + '" width="1" height="1" fill="#111"/>';
    }
  }
  const vb = n + 8;
  document.getElementById(donde || "qrContenedor").innerHTML = '<svg viewBox="0 0 ' + vb + ' ' + vb +
    '" shape-rendering="crispEdges" role="img" aria-label="Código para abrir con la cámara del móvil"><rect width="' + vb + '" height="' + vb + '" fill="#fff"/>' + rects + "</svg>";
}
