// ---- Parchis por internet: la partida entera va y viene cifrada por el mismo buzon que los mensajes ----
// Cada partida tiene su clave, que va en el enlace. En el buzon hay una sola copia, la ultima, y solo escribe quien juega el turno.
const RED_WEB = "https://lesvencimos.com/parchis/#";
const RED_CADA_MS = 2500;
const RED_CADA_LENTO_MS = 10000;
const RED_LENTO_DESDE_MS = 300000;
const RED_PARAR_MS = 3600000;
const RED_TELE_PARADA_MS = 20000;
const RED_ESPERA_PERSONA_MS = 45000;
const RED_DESEO_MS = 20000;
const RED_SIN_MENSAJES = 9000000000000;
const redParchis = { clave: "", canal: null, x: null, t: 0, salida: null, enviando: false, ocupada: false, reloj: null, fallos: 0,
  cambio: 0, visto: 0, mios: [], quiere: false, deseo: 0, ofrecido: false, avisado: 0, aparato: leerGuardado("parchis_aparato", "") };
if (!redParchis.aparato) { redParchis.aparato = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); guardar("parchis_aparato", redParchis.aparato); }

function redAsientos() { const x = redParchis.x; return x ? (x.fase === "juego" ? x.j.jug : x.jug) : []; }
function redMiSitio() { return redAsientos().findIndex((a) => a.aparato === redParchis.aparato && a.tipo === "persona"); }
function redLibre(a) { return a.tipo !== "persona" && !a.aparato; }
function redAbierta(id) { return pilaVentanas.some((v) => v.modal.id === id); }

// Le toca a este aparato si juega quien esta aqui, o si es una tele y la ultima jugada salio de aqui.
function redMeToca() {
  const j = estadoParchis.j, a = j.jug[j.turno];
  return a.tipo === "persona" ? a.aparato === redParchis.aparato : redParchis.x.quien === redParchis.aparato;
}

// Lo que llega lo puede haber escrito cualquiera que tenga el enlace: si no tiene la forma de una partida, se tira.
function redValida(x) {
  const entero = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
  const jug = (l) => Array.isArray(l) && l.length === 4 && l.every((a) => a && ["persona", "tele", "no"].includes(a.tipo) && typeof a.nombre === "string" && a.nombre.length <= 24 && typeof a.aparato === "string");
  const cuatro = (l, y) => Array.isArray(l) && l.length === 4 && l.every(y), num = (n) => entero(n, 0, 1000000);
  if (!x || x.v !== 1 || !entero(x.n, 0, 10000000) || !Array.isArray(x.hechos) || !x.hechos.every((h) => h && entero(h.n, 0, 10000000) && typeof h.texto === "string")) return false;
  if (x.fase === "sala") return jug(x.jug);
  const j = x.j;
  return x.fase === "juego" && !!j && jug(j.jug) && cuatro(j.fichas, (f) => cuatro(f, (p) => entero(p, -1, PARCHIS_META))) && cuatro(j.orden, (f) => cuatro(f, num)) &&
    entero(j.turno, 0, 3) && j.jug[j.turno].tipo !== "no" && entero(j.dado, 0, 6) && entero(x.cara, 0, 6) && [0, 10, 20].includes(j.premio) && entero(j.ganador, -1, 3) &&
    entero(j.ultima, -1, 3) && num(j.seises) && num(j.sello) && num(j.numTurno) && typeof j.novedad === "string" && !!j.record && num(j.record.turnos) &&
    (j.comidas === undefined || (Array.isArray(j.comidas) && j.comidas.length <= PARCHIS_MAX_COMIDAS && j.comidas.every((c) => c && num(c.turno) && entero(c.quien, 0, 3) && entero(c.a, 0, 3) &&
      entero(c.ficha, 0, 3) && entero(c.comida, 0, 3) && entero(c.n, 1, 20) && entero(c.hasta, 0, 63) && cuatro(c.fichas, (f) => cuatro(f, (p) => entero(p, -1, PARCHIS_META)))))) &&
    Array.isArray(j.barreras) && j.barreras.every((b) => b && num(b.desde) && entero(b.jugador, 0, 3)) &&
    cuatro(j.est, (e) => e && cuatro(e.comidas, num) && cuatro(e.comido, num) && ["salidas", "metas", "triples", "puntos"].every((k) => num(e[k])));
}

// ---- Escribir ----

// texto: lo que ven los demas. importante: ademas se lee en voz alta cuando le toca a uno.
function redPublicar(texto, importante) {
  const r = redParchis, x = r.x;
  x.n++;
  x.quien = r.aparato;
  x.id = r.aparato + "-" + x.n + "-" + Math.random().toString(36).slice(2, 8);
  if (x.fase === "juego") { x.j = estadoParchis.j; x.cara = estadoParchis.caraDado; }
  if (texto) x.hechos = x.hechos.concat({ n: x.n, texto: texto, importante: !!importante }).slice(-8);
  r.visto = x.n;
  r.mios = r.mios.concat(x.id).slice(-8);
  r.cambio = Date.now();
  r.ofrecido = false;
  r.salida = JSON.parse(JSON.stringify(x));
  return redEnviar();
}

// Antes de escribir se mira si otro lo ha hecho entre medias. En ese caso vale lo del otro y lo de aqui se deja.
async function redEnviar() {
  const r = redParchis, clave = r.clave;
  if (r.enviando) return;
  r.enviando = true;
  while (r.salida && clave === r.clave) {
    const s = r.salida;
    try {
      const e = (await r.canal.leer(RED_SIN_MENSAJES, r.t)).estado;
      if (clave !== r.clave) break;
      if (e && e.x && r.mios.includes(e.x.id)) r.t = e.t;
      else if (e && redValida(e.x)) { r.salida = null; redRecibir(e); break; }
      if (!e || !e.x || e.x.id !== s.id) { const t = (await r.canal.ponerEstado(s)).t; if (clave === r.clave) r.t = t; }
      if (r.salida === s) r.salida = null;
      redFallo(false);
    } catch (err) {
      redFallo(true);
      await new Promise((si) => setTimeout(si, Math.min(15000, 2000 * r.fallos)));
    }
  }
  r.enviando = false;
  if (r.salida) redEnviar();
}

function redFallo(mal) {
  const r = redParchis;
  r.fallos = mal ? r.fallos + 1 : 0;
  const el = document.getElementById("txtRedFallo");
  if (el) el.textContent = r.fallos > 1 ? "No llego a internet. Sigo probando..." : "";
}

// ---- Leer ----

function redProgramar() {
  const r = redParchis, quieto = Date.now() - r.cambio, abierta = redAbierta("moduloParchis") || redAbierta("moduloRed");
  clearTimeout(r.reloj);
  if (!r.clave || (!abierta && quieto > RED_PARAR_MS)) return;
  r.reloj = setTimeout(redVuelta, r.fallos ? Math.min(30000, RED_CADA_MS * Math.pow(2, r.fallos)) : (!abierta || quieto > RED_LENTO_DESDE_MS ? RED_CADA_LENTO_MS : RED_CADA_MS));
}

async function redVuelta() {
  const r = redParchis, clave = r.clave;
  clearTimeout(r.reloj);
  if (!clave || r.ocupada) return;
  r.ocupada = true;
  if (!r.enviando && !r.salida && !document.hidden) {
    try {
      const antes = r.t, e = (await r.canal.leer(RED_SIN_MENSAJES, antes)).estado;
      // Mientras se preguntaba puede haberse jugado aqui: entonces ya lo mira redEnviar.
      if (clave === r.clave && !r.enviando && !r.salida && antes === r.t) {
        redFallo(false);
        if (e && e.x && r.mios.includes(e.x.id)) r.t = e.t;
        else if (e && redValida(e.x)) redRecibir(e);
        else redVigilar();
      }
    } catch (err) { redFallo(true); }
  }
  r.ocupada = false;
  redProgramar();
}
// ---- Que hacer con lo que llega ----

function redRecibir(e) {
  const r = redParchis, x = r.x = e.x;
  r.t = e.t;
  r.cambio = Date.now();
  r.ofrecido = false;
  const nuevos = x.hechos.filter((h) => h.n > r.visto);
  r.visto = x.n;
  if (x.fase === "sala") {
    // Dos que entran a la vez pueden pisarse: el que se queda sin sitio se sienta otra vez.
    if (r.quiere && redMiSitio() < 0) redSentar(x.jug.findIndex(redLibre));
    pintarSala();
    return;
  }
  redPonerPartida();
  // Si otro jugo justo cuando alguien entraba o volvia, su sitio no llego a apuntarse: se apunta otra vez.
  if (redMiSitio() >= 0 || Date.now() - r.deseo > RED_DESEO_MS) r.deseo = 0;
  else {
    const mio = x.j.jug.findIndex((a) => a.aparato === r.aparato);
    if (mio >= 0) redVolver(mio); else redSentar(x.j.jug.findIndex((a) => a.tipo === "tele" && redLibre(a)));
    return;
  }
  nuevos.filter((h) => h.importante).forEach((h) => estadoParchis.noticias.push(h.texto));
  estadoParchis.noticias = estadoParchis.noticias.slice(-4);
  if (redAbierta("moduloRed")) {
    if (redMiSitio() < 0) { pintarSala(); return; }
    cerrarVentana(document.getElementById("moduloRed"));
    abrirParchis();
    return;
  }
  if (!redAbierta("moduloParchis")) {
    if (redMiSitio() === x.j.turno && x.j.ganador < 0 && r.avisado !== x.j.numTurno) { r.avisado = x.j.numTurno; mostrarAviso("Te toca en el parchís"); }
    return;
  }
  dibujarTodo();
  retomarParchis(nuevos.slice(-3).map((h) => h.texto).join(" "));
}

function redPonerPartida() {
  const x = redParchis.x;
  estadoParchis.vuelta++;
  estadoParchis.red = true;
  estadoParchis.sinEmpezar = false;
  estadoParchis.j = x.j;
  estadoParchis.caraDado = x.cara;
  estadoParchis.jugadas = [];
}

function redVolver(i) {
  const a = redAsientos()[i];
  redParchis.deseo = redParchis.deseo || Date.now();
  a.tipo = "persona";
  redPublicar(a.nombre + " vuelve a la partida.");
  if (redAbierta("moduloRed")) cerrarVentana(document.getElementById("moduloRed"));
  if (redAbierta("moduloParchis")) { dibujarTodo(); retomarParchis(); } else abrirParchis();
}

function redEsperar(antes) {
  const j = estadoParchis.j, a = j.jug[j.turno], botones = [], aqui = redParchis.aparato;
  decirParchis((antes ? antes + " " : "") + "Le toca a " + a.nombre + ".");
  const mio = j.jug.findIndex((y) => y.aparato === aqui && y.tipo === "tele");
  if (mio >= 0) botones.push({ texto: "Volver a jugar yo", accion: () => redVolver(mio) });
  else if (redMiSitio() < 0 && j.jug.some((y) => y.tipo === "tele" && redLibre(y))) botones.push({ texto: "Entrar en la partida", accion: abrirSala });
  if (redParchis.ofrecido && a.tipo === "persona") {
    botones.push({ texto: "Que la tele juegue por " + esc(a.nombre), accion: () => { a.tipo = "tele"; redPublicar("La tele juega por " + a.nombre + "."); retomarParchis(); } });
  }
  ponerBotones(botones);
}

// Si el aparato que movia las teles se ha apagado, sigue otro. Si una persona tarda mucho, se ofrece que siga la tele.
function redVigilar() {
  const r = redParchis, j = estadoParchis.j, quieto = Date.now() - r.cambio, mio = redMiSitio();
  if (!estadoParchis.red || !redAbierta("moduloParchis") || redAbierta("moduloRed") || j.ganador >= 0 || mio < 0 || redMeToca()) return;
  if (j.jug[j.turno].tipo === "tele") {
    if (quieto > RED_TELE_PARADA_MS + mio * 6000) { r.x.quien = r.aparato; r.cambio = Date.now(); retomarParchis(); }
  } else if (quieto > RED_ESPERA_PERSONA_MS && !r.ofrecido) { r.ofrecido = true; redEsperar(); }
}

// Cada aparato suma una sola vez cada partida acabada a sus estadisticas.
function redSinContar() {
  const p = redParchis.x.partida;
  if (redMiSitio() < 0 || leerGuardado("parchis_red_contada", "") === p) return false;
  guardar("parchis_red_contada", p);
  return true;
}
// ---- Entrar, sentarse, empezar y salir ----

async function entrarRed(clave) {
  const r = redParchis;
  if (typeof canalAbrir !== "function" || !window.crypto || !crypto.subtle) { mostrarAviso("Este aparato es demasiado antiguo para jugar por internet"); return; }
  if (r.clave !== clave || !r.x) {
    redOlvidar();
    Object.assign(r, { clave: clave, quiere: true, cambio: Date.now() });
    abrirSala();
    try {
      const canal = await canalAbrir(clave);
      const e = (await canal.leer(RED_SIN_MENSAJES, 0)).estado;
      if (r.clave !== clave) return;
      r.canal = canal;
      guardar("parchis_red", clave);
      if (e && !redValida(e.x)) throw new Error("no vale");
      if (e) redRecibir(e);
      else {
        r.x = { v: 1, n: 0, fase: "sala", partida: "", hechos: [], jug: [0, 1, 2, 3].map((i) => ({ nombre: nombreParchis(i, "tele"), tipo: "tele", aparato: "" })) };
        redSentar(0);
      }
    } catch (err) {
      if (r.clave !== clave) return;
      redOlvidar();
      pintarSala("No he podido entrar en la partida. Mira si hay internet y prueba otra vez.");
      return;
    }
  } else abrirRed();
  redProgramar();
}

// Boton "Por internet": sigue con la partida que haya, o hace una nueva.
function abrirRed() {
  const r = redParchis, guardada = leerGuardado("parchis_red", "");
  if (r.x && r.x.fase === "juego" && redMiSitio() >= 0) { redPonerPartida(); abrirParchis(); } else if (r.x) abrirSala();
  else if (typeof canalClaveNueva !== "function") entrarRed("");
  else entrarRed(canalClaveBuena(guardada) ? guardada : canalClaveNueva());
  redProgramar();
}

function redSentar(i) {
  const l = redAsientos(), yo = redParchis.aparato, juego = redParchis.x.fase === "juego";
  if (i < 0 || !l[i] || !redLibre(l[i])) return;
  l.forEach((a, k) => { if (a.aparato === yo) l[k] = { nombre: nombreParchis(k, "tele"), tipo: "tele", aparato: "" }; });
  let nombre = String(NOMBRE_USUARIO).trim().slice(0, 16) || "Jugador";
  // Las estadisticas van por nombre, asi que no puede haber dos iguales.
  while (l.some((a) => a.nombre.toLowerCase() === nombre.toLowerCase())) nombre += " " + (i + 1);
  l[i] = { nombre: nombre.slice(0, 24), tipo: "persona", aparato: yo };
  redParchis.quiere = true;
  if (juego) redParchis.deseo = redParchis.deseo || Date.now();
  redPublicar(nombre + " entra en la partida.", juego);
  if (juego) { cerrarVentana(document.getElementById("moduloRed")); abrirParchis(); } else pintarSala();
}

function redEmpezar() {
  const r = redParchis, jug = redAsientos().map((a) => Object.assign({}, a));
  if (jug.filter((a) => a.tipo !== "no").length < 2) { mostrarAviso("Hacen falta dos jugadores"); return; }
  Object.assign(r.x, { fase: "juego", partida: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), j: parchisNuevo(jug, null), cara: 0, hechos: [] });
  delete r.x.jug;
  redPonerPartida();
  redPublicar("Empieza " + jug[r.x.j.turno].nombre + ".", true);
  if (redAbierta("moduloRed")) cerrarVentana(document.getElementById("moduloRed"));
  abrirParchis();
}

// Se olvida la partida de internet y vuelve la de este aparato.
function redOlvidar() {
  const r = redParchis;
  clearTimeout(r.reloj);
  Object.assign(r, { clave: "", canal: null, x: null, t: 0, salida: null, fallos: 0, visto: 0, mios: [], quiere: false, deseo: 0, ofrecido: false, avisado: 0 });
  guardar("parchis_red", "");
  if (!estadoParchis.red) return;
  estadoParchis.vuelta++;
  Object.assign(estadoParchis, { red: false, j: leerGuardado("parchis4", null), caraDado: 0, jugadas: [], noticias: [] });
}

async function salirRed() {
  const r = redParchis, mio = redMiSitio(), canal = r.canal;
  const mia = r.salida || r.x, t = r.t, sentado = mio >= 0 && !(mia.fase === "juego" && mia.j.ganador >= 0);
  redOlvidar();
  ["moduloRed", "moduloParchis"].forEach((id) => { if (redAbierta(id)) cerrarVentana(document.getElementById(id)); });
  if (typeof alSalirRed === "function") alSalirRed();
  if (!sentado || !canal) return;
  // Deja su sitio a la tele, sobre lo ultimo que haya jugado cualquiera. Las teles las mueve otro de los que quedan.
  try {
    const e = (await canal.leer(RED_SIN_MENSAJES, t)).estado, x = e && redValida(e.x) ? e.x : mia, juego = x.fase === "juego", l = juego ? x.j.jug : x.jug;
    const i = l.findIndex((a) => a.aparato === r.aparato), otro = l.find((a) => a.tipo === "persona" && a.aparato !== r.aparato);
    if (i < 0) return;
    const nombre = l[i].nombre;
    l[i] = { nombre: juego ? nombre : nombreParchis(i, "tele"), tipo: "tele", aparato: "" };
    x.n++;
    x.id = r.aparato + "-" + x.n + "-adios";
    if (otro) x.quien = otro.aparato;
    x.hechos = x.hechos.concat({ n: x.n, texto: nombre + " se va." + (juego ? " Sigue la tele en su sitio." : ""), importante: juego }).slice(-8);
    await canal.ponerEstado(x);
  } catch (e) {}
}
// ---- La sala: el codigo para entrar y los cuatro sitios ----

function cerrarSala() {
  cerrarVentana(document.getElementById("moduloRed"));
  if (redAbierta("moduloParchis") && estadoParchis.j) retomarParchis();
}

function abrirSala() {
  const nueva = !document.getElementById("moduloRed");
  const boton = (id, txt, gris) => '<button id="' + id + '" class="btn-voz ' + (gris ? "btn-gris" : "btn-grande") + ' focusable" tabindex="0">' + txt + "</button>";
  const modal = crearVentana("moduloRed", "Parchís por internet", '<div class="sala"><div id="qrRed" class="qr-caja"></div><div class="sala-lado"><div id="txtRed" class="ventana-estado"></div>' +
    '<div id="asientosRed"></div><div class="ventana-botones">' + boton("btnEmpezarRed", "Empezar") + boton("btnMirarRed", "Solo mirar") + boton("btnReintentarRed", "Probar otra vez") +
    boton("btnCompartirRed", "Invitar") + boton("btnFamiliaRed", "Avisar a la familia", true) + boton("btnSalirRed", "Salir de la partida", true) + "</div></div></div>", cerrarSala);
  if (nueva) {
    document.getElementById("btnEmpezarRed").onclick = redEmpezar;
    document.getElementById("btnMirarRed").onclick = () => { cerrarVentana(modal); redPonerPartida(); abrirParchis(); };
    document.getElementById("btnReintentarRed").onclick = () => entrarRed(modal.dataset.clave);
    document.getElementById("btnCompartirRed").onclick = compartirRed;
    document.getElementById("btnFamiliaRed").onclick = () => { contestarFamilia("¿Echamos un parchís? Pulsa Jugar.", redParchis.clave); mostrarAviso("Invitación enviada a la familia"); };
    document.getElementById("btnSalirRed").onclick = salirRed;
  }
  pintarSala();
  abrirVentana(modal, "#btnEmpezarRed", cerrarSala);
}

function pintarSala(error) {
  const modal = document.getElementById("moduloRed"), r = redParchis, x = r.x;
  if (!modal) return;
  const juego = !!x && x.fase === "juego", yo = redMiSitio(), ver = (id, si) => { document.getElementById(id).hidden = !si; };
  if (r.clave) modal.dataset.clave = r.clave;
  const conQr = !!r.clave && typeof pintarQrReal === "function";
  ver("qrRed", conQr);
  if (conQr && modal.dataset.qr !== r.clave) { pintarQrReal(RED_WEB + r.clave, "qrRed"); modal.dataset.qr = r.clave; }
  ver("btnEmpezarRed", !!x && !juego && yo >= 0);
  ver("btnMirarRed", juego);
  ver("btnReintentarRed", !!error);
  ver("btnCompartirRed", !!x && (navigator.share || navigator.clipboard));
  ver("btnFamiliaRed", !!x && typeof estadoFamilia !== "undefined" && !!estadoFamilia.url);
  ver("btnSalirRed", !!x);
  document.getElementById("txtRed").textContent = error || (!x ? "Abriendo la partida..." :
    juego ? "La partida ya ha empezado. Puedes entrar en el sitio de una tele, o solo mirar." :
      (conQr ? "Para entrar, apunta al cuadro con la cámara del móvil. " : "Pulsa Invitar y manda el enlace a quien quiera jugar. ") + "Donde no se siente nadie juega la tele. Cuando estéis todos, pulsad Empezar.");
  const cont = document.getElementById("asientosRed"), dentro = cont.contains(document.activeElement) ? document.activeElement.getAttribute("data-k") : null;
  cont.innerHTML = redAsientos().map((a, i) => {
    const libre = redLibre(a), entrar = libre && (yo < 0 && (!juego || a.tipo === "tele")), cambiar = libre && !juego && yo >= 0;
    return '<div class="fila-jugador" style="--sec:' + PARCHIS_COLORES[i].color + '"><b>' + PARCHIS_COLORES[i].nombre + "</b><span>" +
      esc(a.tipo === "no" ? "No juega" : a.nombre) + (i === yo ? " (tú)" : "") + "</span>" +
      (entrar || cambiar ? '<button class="btn-voz btn-gris focusable" tabindex="0" data-k="sitio' + i + '" data-sitio="' + i + '">' + (entrar ? "Sentarme" : a.tipo === "no" ? "Que juegue la tele" : "Que no juegue") + "</button>" : "<span></span>") + "</div>";
  }).join("");
  cont.querySelectorAll("[data-sitio]").forEach((b) => {
    const i = +b.getAttribute("data-sitio");
    b.onclick = () => {
      if (redMiSitio() < 0) { redSentar(i); return; }
      const a = redAsientos()[i];
      a.tipo = a.tipo === "no" ? "tele" : "no";
      redPublicar("");
      pintarSala();
    };
  });
  const act = dentro && cont.querySelector('[data-k="' + dentro + '"]');
  const perdido = !modal.contains(document.activeElement) || !document.activeElement.getClientRects().length;
  if (act) act.focus();
  else if ((dentro || perdido) && zonaActiva() === modal && (r.x || error)) enfocarPrimeroSala(modal);
}

function enfocarPrimeroSala(modal) {
  const el = ["btnEmpezarRed", "btnReintentarRed", "btnMirarRed"].map((id) => document.getElementById(id)).find((b) => !b.hidden) || modal.querySelector(".btn-cerrar");
  el.focus();
}

async function compartirRed() {
  const url = RED_WEB + redParchis.clave;
  try {
    if (navigator.share) { await navigator.share({ title: "Parchís", text: "¿Echamos un parchís? Entra aquí:", url: url }); return; }
    await navigator.clipboard.writeText(url);
    mostrarAviso("Enlace copiado. Mándaselo a quien quieras que juegue.");
  } catch (e) { if (e.name !== "AbortError") mostrarAviso("No he podido copiar el enlace"); }
}

document.addEventListener("visibilitychange", () => { if (!document.hidden && redParchis.clave) redVuelta(); });
