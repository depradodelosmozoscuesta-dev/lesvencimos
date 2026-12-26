// Reglas del parchis para cuatro, las mismas del Parchis Español. Aqui no se dibuja nada.
// La posicion de una ficha se cuenta desde su salida: -1 en casa, 0 salida, 63 ultima casilla de fuera,
// 64 a 70 pasillo de su color y 71 meta.
const PARCHIS_META = 71;
const PARCHIS_COLORES = [{ nombre: "Amarillo", fichas: "amarillas", color: "#f7c948", salida: 5 }, { nombre: "Azul", fichas: "azules", color: "#5b9ff0", salida: 22 },
  { nombre: "Rojo", fichas: "rojas", color: "#ef5350", salida: 39 }, { nombre: "Verde", fichas: "verdes", color: "#4caf6d", salida: 56 }];
const PARCHIS_SEGUROS = [5, 12, 17, 22, 29, 34, 39, 46, 51, 56, 63, 68];
const PARCHIS_MAX_COMIDAS = 80;
const PARCHIS_PUNTOS = { comer: 15, meta: 25, ganar: 100, record: 50 };

// jug: cuatro { nombre, tipo }, con tipo "persona", "tele" o "no" (ese color no juega).
function parchisNuevo(jug, record) {
  const juegan = [0, 1, 2, 3].filter((i) => jug[i].tipo !== "no");
  return { jug: jug, fichas: jug.map(() => [-1, -1, -1, -1]), orden: jug.map(() => [0, 0, 0, 0]), sello: 0,
    turno: juegan[Math.floor(Math.random() * juegan.length)], seises: 0, ultima: -1, premio: 0, dado: 0, ganador: -1,
    numTurno: 1, comidas: [], barreras: [], record: record || { turnos: 0, nombre: "", clave: "" }, novedad: "",
    est: jug.map(() => ({ comidas: [0, 0, 0, 0], comido: [0, 0, 0, 0], salidas: 0, metas: 0, triples: 0, puntos: 0 })) };
}

// Numero de casilla del tablero (1 a 68), o 0 si esta en casa, en el pasillo o en la meta.
function parchisCasilla(jugador, pos) {
  return pos < 0 || pos > 63 ? 0 : (PARCHIS_COLORES[jugador].salida + pos - 1) % 68 + 1;
}

function parchisEnCasilla(j, casilla) {
  const lista = [];
  j.fichas.forEach((fs, ju) => fs.forEach((p, i) => { if (casilla && parchisCasilla(ju, p) === casilla) lista.push({ jugador: ju, ficha: i }); }));
  return lista;
}

function parchisHayBarrera(j, casilla) {
  const l = parchisEnCasilla(j, casilla);
  return l.length === 2 && l[0].jugador === l[1].jugador;
}

// Lo que pasaria al mover una ficha n casillas, o null si no se puede.
function parchisProbar(j, ju, ficha, n) {
  const desde = j.fichas[ju][ficha];
  if (desde === PARCHIS_META) return null;
  let hasta = desde + n;
  if (desde < 0) { if (n !== 5) return null; hasta = 0; }
  if (hasta > PARCHIS_META) return null;
  const enPasillo = (p) => j.fichas[ju].filter((x) => x === p).length;
  if (desde >= 0) {
    for (let p = desde + 1; p <= hasta && p < PARCHIS_META; p++) if (p <= 63 ? parchisHayBarrera(j, parchisCasilla(ju, p)) : enPasillo(p) >= 2) return null;
  }
  const casilla = parchisCasilla(ju, hasta), hay = parchisEnCasilla(j, casilla);
  const rivales = hay.filter((x) => x.jugador !== ju);
  let come = null;
  if (desde < 0) {
    // Con la salida llena se come a la ultima ficha ajena que llego. Si las dos son propias no se puede salir.
    if (hay.length === 2) {
      if (!rivales.length) return null;
      come = rivales.sort((a, b) => j.orden[b.jugador][b.ficha] - j.orden[a.jugador][a.ficha])[0];
    }
  } else {
    if (rivales.length && !PARCHIS_SEGUROS.includes(casilla)) come = rivales[0];
    if (hay.length >= 2) return null;
  }
  return { ficha: ficha, n: n, desde: desde, hasta: hasta, come: come, llega: hasta === PARCHIS_META, sale: desde < 0 };
}

function parchisEsBarrera(j, ju, ficha) {
  const p = j.fichas[ju][ficha];
  return p >= 0 && p < PARCHIS_META && j.fichas[ju].filter((x) => x === p).length === 2;
}

function parchisJugadas(j, n) {
  const ju = j.turno, todas = [0, 1, 2, 3].map((f) => parchisProbar(j, ju, f, n)).filter((x) => x);
  if (j.premio) return todas;
  // Con un 5 es obligatorio sacar ficha. Con un 6 es obligatorio abrir la barrera propia, si se puede.
  const salen = todas.filter((x) => x.sale);
  if (salen.length) return salen.slice(0, 1);
  if (j.dado === 6) {
    const abren = todas.filter((x) => parchisEsBarrera(j, ju, x.ficha));
    if (abren.length) return abren;
  }
  return todas;
}

// Con todas las fichas fuera de casa, el 6 vale 7.
function parchisValor(j, dado) {
  return dado === 6 && j.fichas[j.turno].every((p) => p >= 0) ? 7 : dado;
}

// Apunta la tirada. Devuelve true si es el tercer seis seguido: la ultima ficha movida vuelve a casa y se pierde el turno.
function parchisTirar(j, dado) {
  j.dado = dado;
  j.seises = dado === 6 ? j.seises + 1 : 0;
  if (j.seises < 3) return false;
  j.est[j.turno].triples++;
  const p = j.ultima >= 0 ? j.fichas[j.turno][j.ultima] : -1;
  if (p >= 0 && p <= 63) j.fichas[j.turno][j.ultima] = -1;
  parchisPasar(j);
  return true;
}

function parchisPasar(j) {
  do j.turno = (j.turno + 1) % 4; while (j.jug[j.turno].tipo === "no");
  j.seises = 0; j.ultima = -1; j.premio = 0; j.dado = 0;
  j.numTurno++;
  parchisContarBarreras(j);
}

// Cuantos turnos lleva puesta cada barrera, y si alguna bate el record.
function parchisContarBarreras(j) {
  const ahora = [];
  j.fichas.forEach((fs, ju) => fs.forEach((p, i) => {
    const sitio = ju + "-" + p;
    if (!parchisEsBarrera(j, ju, i) || ahora.some((b) => b.sitio === sitio)) return;
    ahora.push(j.barreras.find((b) => b.sitio === sitio) || { sitio: sitio, jugador: ju, desde: j.numTurno });
  }));
  j.barreras = ahora;
  ahora.forEach((b) => {
    const turnos = j.numTurno - b.desde + 1, clave = b.sitio + "@" + b.desde;
    if (turnos <= j.record.turnos) return;
    if (j.record.turnos && j.record.clave !== clave) {
      j.est[b.jugador].puntos += PARCHIS_PUNTOS.record;
      j.novedad = "Nuevo récord de barrera: " + turnos + " turnos, de " + j.jug[b.jugador].nombre + ".";
    }
    j.record = { turnos: turnos, nombre: j.jug[b.jugador].nombre, clave: clave };
  });
}

// Hace una jugada y deja en j.premio las casillas que se cuentan de regalo: 20 por comer y 10 por llegar.
function parchisMover(j, x) {
  const ju = j.turno, e = j.est[ju];
  // De cada comida se guarda el tablero de antes, para poder verla otra vez.
  if (x.come) j.comidas = (j.comidas || []).concat({ turno: j.numTurno, quien: ju, ficha: x.ficha, a: x.come.jugador, comida: x.come.ficha, n: x.n, hasta: x.hasta, fichas: j.fichas.map((f) => f.slice()) }).slice(-PARCHIS_MAX_COMIDAS);
  j.fichas[ju][x.ficha] = x.hasta;
  j.orden[ju][x.ficha] = ++j.sello;
  j.ultima = x.ficha;
  if (x.sale) e.salidas++;
  if (x.come) {
    j.fichas[x.come.jugador][x.come.ficha] = -1;
    e.comidas[x.come.jugador]++;
    j.est[x.come.jugador].comido[ju]++;
    e.puntos += PARCHIS_PUNTOS.comer;
  }
  if (x.llega) { e.metas++; e.puntos += PARCHIS_PUNTOS.meta; }
  j.premio = x.come ? 20 : (x.llega ? 10 : 0);
  if (j.fichas[ju].every((p) => p === PARCHIS_META)) { j.ganador = ju; j.premio = 0; e.puntos += PARCHIS_PUNTOS.ganar; }
  parchisContarBarreras(j);
}

// Al acabar una tirada: con un 6 repite el mismo, y si no le toca al siguiente.
function parchisAcabarTirada(j) {
  j.premio = 0;
  if (j.dado === 6 && j.ganador < 0) j.dado = 0; else parchisPasar(j);
}

function parchisPeligro(j, ju, pos) {
  const c = parchisCasilla(ju, pos);
  if (!c || PARCHIS_SEGUROS.includes(c)) return 0;
  return [0, 1, 2, 3].filter((r) => r !== ju).reduce((s, r) => s +
    j.fichas[r].filter((p) => p >= 0 && [1, 2, 3, 4, 5, 6, 7].some((n) => parchisCasilla(r, p + n) === c)).length, 0);
}

// La tele elige con sentido comun: comer, llegar, sacar, huir del peligro y, si no, avanzar la mas adelantada.
function parchisElegir(j, jugadas) {
  const nota = (x) => (x.come ? 100 + j.fichas[x.come.jugador][x.come.ficha] : 0) + (x.llega ? 90 : 0) + (x.sale ? 60 : 0) +
    30 * parchisPeligro(j, j.turno, x.desde) - 30 * parchisPeligro(j, j.turno, x.hasta) +
    (PARCHIS_SEGUROS.includes(parchisCasilla(j.turno, x.hasta)) ? 15 : 0) + x.hasta / 10;
  return jugadas.slice().sort((a, b) => nota(b) - nota(a))[0];
}
// ---- Tablero del parchis ----
const CASAS_PARCHIS = [[11, 11], [11, 0], [0, 0], [0, 11]];
const PUNTOS_DADO = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

// Columna y fila (0 a 18) de cada casilla del tablero de 68.
function sitioCasilla(n) {
  if (n <= 8) return [10, 19 - n];
  if (n <= 16) return [n + 2, 10];
  if (n === 17) return [18, 9];
  if (n <= 25) return [36 - n, 8];
  if (n <= 33) return [10, 33 - n];
  if (n === 34) return [9, 0];
  if (n <= 42) return [8, n - 35];
  if (n <= 50) return [50 - n, 8];
  if (n === 51) return [0, 9];
  if (n <= 59) return [n - 52, 10];
  if (n <= 67) return [8, n - 49];
  return [9, 18];
}

// Casilla k (1 a 7) del pasillo de cada color, contada desde fuera.
function sitioPasillo(ju, k) {
  return [[9, 18 - k], [18 - k, 9], [9, k], [k, 9]][ju];
}

function sitioFicha(ju, ficha, pos) {
  if (pos < 0) { const c = CASAS_PARCHIS[ju]; return [c[0] + 2 + (ficha % 2) * 3, c[1] + 2 + Math.floor(ficha / 2) * 3]; }
  if (pos <= 63) return sitioCasilla(parchisCasilla(ju, pos));
  if (pos < PARCHIS_META) return sitioPasillo(ju, pos - 63);
  const t = 8.25 + ficha * 0.5;
  return [[t, 10.1], [10.1, t], [t, 7.9], [7.9, t]][ju];
}

// marcada: ficha del que juega que esta señalando el mando. puede: las jugadas posibles, que llevan un borde azul.
function svgTablero(j, marcada, puede) {
  const cuadro = (x, y, l, color) => '<rect x="' + x + '" y="' + y + '" width="' + l + '" height="' + l + '" fill="' + color + '" stroke="#26364d" stroke-width="0.06"/>';
  let s = CASAS_PARCHIS.map((c, ju) => cuadro(c[0], c[1], 8, PARCHIS_COLORES[ju].color) +
    '<circle cx="' + (c[0] + 4) + '" cy="' + (c[1] + 4) + '" r="3.4" fill="#fff" opacity="' + (j.jug[ju].tipo === "no" ? 0.35 : 0.85) + '"/>' +
    (ju === j.turno && j.ganador < 0 ? '<rect x="' + (c[0] + 0.2) + '" y="' + (c[1] + 0.2) + '" width="7.6" height="7.6" fill="none" stroke="#0b1220" stroke-width="0.4"/>' : "")).join("");
  for (let n = 1; n <= 68; n++) {
    const p = sitioCasilla(n), salida = PARCHIS_COLORES.find((c) => c.salida === n);
    s += cuadro(p[0], p[1], 1, salida ? salida.color : (PARCHIS_SEGUROS.includes(n) ? "#b8c4d4" : "#fff"));
  }
  PARCHIS_COLORES.forEach((c, ju) => { for (let k = 1; k <= 7; k++) { const p = sitioPasillo(ju, k); s += cuadro(p[0], p[1], 1, c.color); } });
  ["M8 11h3L9.5 9.5z", "M11 8v3L9.5 9.5z", "M8 8h3L9.5 9.5z", "M8 8v3L9.5 9.5z"].forEach((d, ju) => { s += '<path d="' + d + '" fill="' + PARCHIS_COLORES[ju].color + '" stroke="#26364d" stroke-width="0.06"/>'; });
  const vistas = {};
  j.fichas.forEach((fs, ju) => { if (j.jug[ju].tipo !== "no") fs.forEach((pos, i) => {
    const p = sitioFicha(ju, i, pos), k = p.join(), rep = vistas[k] = (vistas[k] || 0) + 1, enMeta = pos === PARCHIS_META;
    const x = p[0] + 0.5 + (rep > 1 ? 0.45 : 0), y = p[1] + 0.5, mia = ju === j.turno, libre = mia && puede.some((m) => m.ficha === i), foco = libre && marcada === i;
    s += '<g' + (libre ? ' data-ficha="' + i + '"' : "") + '><circle cx="' + x + '" cy="' + y + '" r="' + (enMeta ? 0.4 : (foco ? 0.95 : 0.62)) + '" fill="' + PARCHIS_COLORES[ju].color +
      '" stroke="' + (libre ? "#0b5fff" : "#111") + '" stroke-width="' + (libre ? 0.3 : 0.14) + '"/>' +
      (enMeta ? "" : '<text x="' + x + '" y="' + (y + 0.32) + '" text-anchor="middle" font-size="0.9" font-weight="800" fill="#111">' + (i + 1) + "</text>") +
      (libre ? '<circle cx="' + x + '" cy="' + y + '" r="1.3" fill="transparent"/>' : "") + "</g>";
  }); });
  return '<svg viewBox="-0.2 -0.2 19.4 19.4">' + s + "</svg>";
}

// Las fichas que se pueden mover tambien se tocan con el dedo.
function dibujarTablero(marcada) {
  const cont = document.getElementById("tableroParchis");
  cont.innerHTML = svgTablero(estadoParchis.j, marcada, estadoParchis.jugadas);
  cont.querySelectorAll("[data-ficha]").forEach((g) => {
    g.onclick = () => { const m = estadoParchis.jugadas.find((x) => x.ficha === +g.getAttribute("data-ficha")); if (m) moverParchis(m); };
  });
}

function dibujarDado() {
  const n = estadoParchis.caraDado;
  document.getElementById("dadoParchis").innerHTML = '<svg viewBox="0 0 30 30"><rect x="1" y="1" width="28" height="28" rx="5" fill="#fff" stroke="#111"/>' +
    (PUNTOS_DADO[n] || []).map((p) => '<circle cx="' + (7.5 + (p % 3) * 7.5) + '" cy="' + (7.5 + Math.floor(p / 3) * 7.5) + '" r="2.8" fill="#111"/>').join("") + "</svg>";
}

function dibujarJugadores() {
  const j = estadoParchis.j;
  document.querySelector("#moduloParchis h2").textContent = "Parchís · Turno " + j.numTurno;
  document.getElementById("jugadoresParchis").innerHTML = j.jug.map((x, i) => x.tipo === "no" ? "" :
    '<span class="chapa' + (i === j.turno ? " juega" : "") + '" style="--sec:' + PARCHIS_COLORES[i].color + '">' + esc(x.nombre) + " " +
    j.fichas[i].filter((p) => p === PARCHIS_META).length + "/4</span>").join("");
}
// ---- Partida: turnos, dado y botones ----
const PARCHIS_ESPERA_MS = 1900;
const PARCHIS_ESPERA_TELE_MS = 1100;
const PARCHIS_DESPISTE = 0.3;
const estadoParchis = { j: leerGuardado("parchis4", null), jugadas: [], caraDado: 0, vuelta: 0, noticias: [], sinEmpezar: false, red: false };

function esTele(ju) { return estadoParchis.j.jug[ju].tipo === "tele"; }
function unaPersona() { return estadoParchis.red || estadoParchis.j.jug.filter((x) => x.tipo === "persona").length === 1; }

// Apunta como va la partida: en este aparato, o para todos si es por internet (parchisred.js).
function apuntarParchis(texto, importante) { if (estadoParchis.red) redPublicar(texto, importante); else guardar("parchis4", estadoParchis.j); }

function abrirParchis() {
  if (redParchis.x && redParchis.x.fase === "sala") { abrirSala(); redProgramar(); return; }
  const nueva = !document.getElementById("moduloParchis");
  const boton = (id, txt) => '<button id="' + id + '" class="btn-voz btn-gris focusable" tabindex="0">' + txt + "</button>";
  const modal = crearVentana("moduloParchis", "Parchís", '<div class="parchis"><div id="tableroParchis"></div><div class="parchis-lado">' +
    '<div id="jugadoresParchis" class="chapas"></div><div class="parchis-fila"><div id="dadoParchis"></div><div id="txtParchis"></div></div><div id="botonesParchis"></div>' +
    '<div class="ventana-botones">' + boton("btnNuevaParchis", "Partida nueva") + boton("btnEstParchis", "Estadísticas") + boton("btnRedParchis", "Por internet") + '</div><div id="txtRedFallo" class="ventana-estado">' + "</div></div></div>", cerrarParchis);
  if (nueva) {
    document.getElementById("btnNuevaParchis").onclick = () => { if (estadoParchis.red) salirRed(); else abrirJugadores(); };
    document.getElementById("btnRedParchis").onclick = () => { if (estadoParchis.red) abrirSala(); else { estadoParchis.vuelta++; abrirRed(); } };
    document.getElementById("btnEstParchis").onclick = abrirEstadisticas;
    document.getElementById("dadoParchis").onclick = () => { const b = document.querySelector("#botonesParchis [data-tirar]"); if (b) b.click(); };
  }
  document.getElementById("btnNuevaParchis").textContent = estadoParchis.red ? "Salir de la partida" : "Partida nueva";
  document.getElementById("btnRedParchis").textContent = estadoParchis.red ? "Invitar" : "Por internet";
  if (estadoParchis.red) { dibujarTodo(); abrirVentana(modal, ".btn-cerrar", cerrarParchis); retomarParchis(); redProgramar(); return; }
  const j = estadoParchis.j, hay = j && j.ganador < 0;
  estadoParchis.sinEmpezar = !hay;
  if (!hay) { estadoParchis.j = parchisNuevo(jugadoresGuardados(), leerGuardado("parchis_record", null)); estadoParchis.caraDado = 0; }
  dibujarTodo();
  abrirVentana(modal, ".btn-cerrar", cerrarParchis);
  if (!hay) { ponerBotones([]); document.getElementById("txtParchis").textContent = ""; abrirJugadores(); return; }
  retomarParchis();
}

// Si se dejo a medias una eleccion se vuelve a ella con el mismo dado.
function retomarParchis(antes) {
  const j = estadoParchis.j;
  if (j.dado && j.ganador < 0 && (!estadoParchis.red || redMeToca())) { estadoParchis.caraDado = j.dado; elegirFicha(j.premio || parchisValor(j, j.dado), antes); } else seguirParchis(estadoParchis.red ? antes : "Seguimos la partida.");
}

function cerrarParchis() {
  estadoParchis.vuelta++;
  callar();
  cerrarVentana(document.getElementById("moduloParchis"));
}

function dibujarTodo(marcada) { dibujarTablero(marcada); dibujarDado(); dibujarJugadores(); }

// Lo que hacen las teles solo se escribe; en voz alta se cuenta lo importante cuando le toca a una persona.
function decirParchis(texto, enVoz) {
  document.getElementById("txtParchis").textContent = texto;
  if (!enVoz || estadoAvisos.actual) return;
  hablar(estadoParchis.noticias.concat(texto).join(" "));
  estadoParchis.noticias = [];
}

function despuesParchis(fn) {
  const v = estadoParchis.vuelta, ms = esTele(estadoParchis.j.turno) ? PARCHIS_ESPERA_TELE_MS : PARCHIS_ESPERA_MS;
  setTimeout(() => { if (v === estadoParchis.vuelta) fn(); }, ms);
}

function ponerBotones(lista) {
  const cont = document.getElementById("botonesParchis"), act = document.activeElement;
  const mio = !act || act === document.body || cont.contains(act) || act.classList.contains("btn-cerrar");
  cont.classList.toggle("muchos", lista.length > 2);
  cont.innerHTML = lista.map((b, i) => '<button class="btn-voz btn-grande focusable" data-i="' + i + '"' + (b.tirar ? " data-tirar" : "") + ' tabindex="0">' + b.texto + "</button>").join("");
  cont.querySelectorAll("button").forEach((b, i) => {
    b.onclick = lista[i].accion;
    if (lista[i].ficha !== undefined) b.onfocus = () => dibujarTablero(lista[i].ficha);
  });
  if (mio && lista.length && zonaActiva().id === "moduloParchis") cont.querySelector("button").focus();
}

function seguirParchis(antes) {
  const j = estadoParchis.j, nombre = j.jug[j.turno].nombre;
  estadoParchis.vuelta++;
  estadoParchis.jugadas = [];
  if (j.novedad) { antes = (antes ? antes + " " : "") + j.novedad; estadoParchis.noticias.push(j.novedad); j.novedad = ""; }
  if (!estadoParchis.red) { guardar("parchis4", j); guardar("parchis_record", j.record); }
  dibujarTodo();
  if (j.ganador >= 0) { acabarParchis(); return; }
  if (estadoParchis.red && !redMeToca()) { redEsperar(antes); return; }
  if (esTele(j.turno)) {
    ponerBotones([]);
    decirParchis((antes ? antes + " " : "") + "Le toca a " + nombre + ".");
    despuesParchis(tirarParchis);
    return;
  }
  // Lo de antes ya va en las noticias, si era importante.
  decirParchis(unaPersona() ? "Te toca, " + nombre + "." : "Le toca a " + nombre + ", con las " + PARCHIS_COLORES[j.turno].fichas + ".", true);
  if (antes) document.getElementById("txtParchis").textContent = antes + " " + document.getElementById("txtParchis").textContent;
  ponerBotones([{ texto: "Tirar el dado", tirar: true, accion: tirarParchis }]);
}
// ---- Tirar, elegir y mover ----
function acabarParchis() {
  const j = estadoParchis.j, x = j.jug[j.ganador];
  if (!estadoParchis.red || redSinContar()) sumarTotales(j);
  ponerBotones(estadoParchis.red && redMiSitio() >= 0 ? [{ texto: "Otra partida", accion: redEmpezar }] : []);
  decirParchis(x.tipo === "persona" ? "¡Ha ganado " + x.nombre + "! ¡Enhorabuena!" : "Esta vez ha ganado " + x.nombre + ". ¿Otra partida?", true);
  if (!estadoParchis.red && zonaActiva().id === "moduloParchis") document.getElementById("btnNuevaParchis").focus();
}

function tirarParchis() {
  const j = estadoParchis.j, ju = j.turno, dado = 1 + Math.floor(Math.random() * 6);
  estadoParchis.vuelta++;
  estadoParchis.caraDado = dado;
  const castigo = parchisTirar(j, dado);
  dibujarDado();
  const dicho = (esTele(ju) || !unaPersona() ? j.jug[ju].nombre + " saca un " : "Has sacado un ") + dado + ".";
  if (castigo) {
    ponerBotones([]);
    estadoParchis.noticias.push(j.jug[ju].nombre + " saca tres seises seguidos y pierde el turno.");
    apuntarParchis(j.jug[ju].nombre + " saca tres seises seguidos y pierde el turno.", true);
    dibujarTablero();
    decirParchis(dicho + " Tres seises seguidos: la última ficha vuelve a casa, si no estaba ya en su pasillo.");
    despuesParchis(() => seguirParchis());
    return;
  }
  apuntarParchis(j.jug[ju].nombre + " saca un " + dado + ".");
  elegirFicha(parchisValor(j, dado), dicho);
}

function elegirFicha(n, dicho) {
  const j = estadoParchis.j, jugadas = parchisJugadas(j, n), tele = esTele(j.turno), antes = dicho ? dicho + " " : "";
  estadoParchis.jugadas = tele ? [] : jugadas;
  dibujarTodo();
  if (!jugadas.length) {
    ponerBotones([]);
    decirParchis(antes + "No se puede mover.", !tele);
    despuesParchis(() => { parchisAcabarTirada(j); apuntarParchis(""); seguirParchis(); });
    return;
  }
  if (tele) {
    ponerBotones([]);
    decirParchis(dicho || j.jug[j.turno].nombre + " cuenta " + n + ".");
    const x = Math.random() < PARCHIS_DESPISTE ? jugadas[Math.floor(Math.random() * jugadas.length)] : parchisElegir(j, jugadas);
    despuesParchis(() => moverParchis(x));
    return;
  }
  decirParchis(antes + (j.premio ? "Cuentas " + n + ". " : "") + "¿Qué ficha mueves?", true);
  ponerBotones(jugadas.map((x) => ({ ficha: x.ficha, accion: () => moverParchis(x),
    texto: "Ficha " + (x.ficha + 1) + (x.come ? ": comer" : (x.llega ? ": a la meta" : (x.sale ? ": salir de casa" : ": avanzar " + x.n))) })));
}

function moverParchis(x) {
  const j = estadoParchis.j, ju = j.turno, nombre = j.jug[ju].nombre;
  estadoParchis.vuelta++;
  estadoParchis.jugadas = [];
  parchisMover(j, x);
  const texto = x.come ? nombre + " come una ficha a " + j.jug[x.come.jugador].nombre + "." : (x.llega ? nombre + " mete una ficha en la meta." : "");
  if (texto) estadoParchis.noticias.push(texto);
  if (j.ganador >= 0) { apuntarParchis(texto, true); seguirParchis(); return; }
  if (j.premio) {
    apuntarParchis(texto, true);
    ponerBotones([]);
    dibujarTodo();
    decirParchis(texto + " Cuenta " + j.premio + ".");
    despuesParchis(() => elegirFicha(j.premio));
    return;
  }
  parchisAcabarTirada(j);
  apuntarParchis(texto, !!texto);
  seguirParchis(j.turno === ju ? "Con el 6 se repite." : "");
}
// ---- Quien juega y estadisticas ----
const PARCHIS_TIPOS = { persona: "Persona", tele: "La tele", no: "No juega" };
const PARCHIS_POR_NIVEL = 100;
const estadoJugadores = { lista: null, viendo: "partida", borrar: false };

function nombreParchis(i, tipo) {
  return tipo === "persona" ? (i ? "Jugador " + (i + 1) : NOMBRE_USUARIO) : ["Tele amarilla", "Tele azul", "Tele roja", "Tele verde"][i];
}

function jugadoresGuardados() {
  const g = leerGuardado("parchis_jugadores", null);
  if (Array.isArray(g) && g.length === 4 && g.every((x) => x && PARCHIS_TIPOS[x.tipo])) return g.map((x) => ({ nombre: String(x.nombre), tipo: x.tipo }));
  return [0, 1, 2, 3].map((i) => ({ tipo: i ? "tele" : "persona", nombre: nombreParchis(i, i ? "tele" : "persona") }));
}

function cerrarJugadores() {
  cerrarVentana(document.getElementById("moduloJugadores"));
  // Sin empezar otra: si habia una partida a medias sigue, y si no se vuelve al tablero de inicio.
  if (estadoParchis.sinEmpezar) cerrarParchis(); else if (estadoParchis.j.ganador < 0) retomarParchis();
}

function abrirJugadores() {
  estadoParchis.vuelta++;
  estadoJugadores.lista = jugadoresGuardados();
  const nueva = !document.getElementById("moduloJugadores");
  const modal = crearVentana("moduloJugadores", "¿Quién juega?", '<div class="ventana-estado">Escribe los nombres. Con el botón de al lado eliges si juega una persona, la tele o nadie.</div>' +
    '<div class="cuerpo-ventana">' + PARCHIS_COLORES.map((c, i) => '<div class="fila-jugador" style="--sec:' + c.color + '"><b>' + c.nombre + '</b><input class="campo focusable" maxlength="16" autocomplete="off" data-nombre="' + i +
      '" aria-label="Nombre del ' + c.nombre + '"><button class="btn-voz btn-gris focusable" data-tipo="' + i + '" tabindex="0"></button></div>').join("") +
    '</div><div class="ventana-botones"><button id="btnEmpezarParchis" class="btn-voz btn-grande focusable" tabindex="0">Empezar</button><span id="txtJugadores" class="ventana-estado"></span></div>', cerrarJugadores);
  if (nueva) {
    modal.querySelectorAll("[data-tipo]").forEach((b, i) => { b.onclick = () => cambiarTipo(i); });
    modal.querySelectorAll("[data-nombre]").forEach((c, i) => { c.oninput = () => { estadoJugadores.lista[i].nombre = c.value; }; });
    document.getElementById("btnEmpezarParchis").onclick = empezarParchis;
  }
  pintarJugadores();
  abrirVentana(modal, "#btnEmpezarParchis", cerrarJugadores);
  hablar("¿Quién juega?");
}

function pintarJugadores() {
  estadoJugadores.lista.forEach((x, i) => {
    const c = document.querySelector('[data-nombre="' + i + '"]');
    c.value = x.nombre;
    c.disabled = x.tipo === "no";
    document.querySelector('[data-tipo="' + i + '"]').textContent = PARCHIS_TIPOS[x.tipo];
  });
}

function cambiarTipo(i) {
  const x = estadoJugadores.lista[i], orden = Object.keys(PARCHIS_TIPOS), suyo = x.nombre.trim() && x.nombre !== nombreParchis(i, x.tipo);
  x.tipo = orden[(orden.indexOf(x.tipo) + 1) % 3];
  // El nombre que haya escrito alguien no se le quita; el de fabrica cambia con el tipo.
  if (!suyo) x.nombre = nombreParchis(i, x.tipo);
  pintarJugadores();
}

function empezarParchis() {
  const lista = estadoJugadores.lista, vistos = [];
  lista.forEach((x, i) => {
    x.nombre = x.nombre.trim() || nombreParchis(i, x.tipo);
    if (x.tipo === "no") return;
    // Las estadisticas van por nombre, asi que no puede haber dos iguales.
    while (vistos.includes(x.nombre.toLowerCase())) x.nombre += " " + (i + 1);
    vistos.push(x.nombre.toLowerCase());
  });
  const aviso = !lista.some((x) => x.tipo === "persona") ? "Tiene que jugar al menos una persona." : (vistos.length < 2 ? "Hacen falta dos jugadores." : "");
  document.getElementById("txtJugadores").textContent = aviso;
  if (aviso) { hablar(aviso); return; }
  guardar("parchis_jugadores", lista);
  estadoParchis.j = parchisNuevo(lista.map((x) => ({ nombre: x.nombre, tipo: x.tipo })), leerGuardado("parchis_record", null));
  estadoParchis.caraDado = 0;
  estadoParchis.sinEmpezar = false;
  estadoParchis.noticias = ["Empieza " + estadoParchis.j.jug[estadoParchis.j.turno].nombre + "."];
  cerrarVentana(document.getElementById("moduloJugadores"));
  seguirParchis(estadoParchis.noticias[0]);
}

const suma = (lista) => lista.reduce((a, b) => a + b, 0);
const nivelParchis = (puntos) => 1 + Math.floor(puntos / PARCHIS_POR_NIVEL);

// Al acabar una partida se suma a lo de siempre, por nombre. sumada evita contarla dos veces.
function sumarTotales(j) {
  if (j.sumada) return;
  j.sumada = true;
  const t = leerGuardado("parchis_totales", {});
  j.jug.forEach((x, i) => {
    if (x.tipo === "no") return;
    const e = j.est[i], k = "n:" + x.nombre.toLowerCase();
    const a = t[k] = Object.assign({ partidas: 0, ganadas: 0, puntos: 0, comidas: 0, comido: 0, salidas: 0, metas: 0, triples: 0 }, t[k], { nombre: x.nombre });
    a.partidas++; a.ganadas += j.ganador === i ? 1 : 0;
    a.puntos += e.puntos; a.comidas += suma(e.comidas); a.comido += suma(e.comido);
    a.salidas += e.salidas; a.metas += e.metas; a.triples += e.triples;
  });
  guardar("parchis_totales", t);
  if (!estadoParchis.red) guardar("parchis4", j);
}

function cerrarEstadisticas() {
  cerrarVentana(document.getElementById("moduloEstadisticas"));
  // La partida se queda parada mientras se miran.
  const j = estadoParchis.j;
  if (j.ganador < 0 || estadoParchis.red) retomarParchis();
}

function abrirEstadisticas() {
  estadoParchis.vuelta++;
  const nueva = !document.getElementById("moduloEstadisticas");
  const boton = (id, txt) => '<button id="' + id + '" class="btn-voz btn-gris focusable" tabindex="0">' + txt + "</button>";
  const modal = crearVentana("moduloEstadisticas", "Estadísticas del parchís", '<div class="ventana-botones">' + boton("btnEstPartida", "Esta partida") + boton("btnEstSiempre", "De siempre") +
    boton("btnEstBorrar", "") + '</div><div id="txtRecord" class="ventana-estado"></div><div id="tablaParchis" class="tabla-caja"></div><div id="comidasParchis"></div>', cerrarEstadisticas);
  if (nueva) {
    const ver = (que) => () => { estadoJugadores.viendo = que; estadoJugadores.borrar = false; pintarEstadisticas(); };
    document.getElementById("btnEstPartida").onclick = ver("partida");
    document.getElementById("btnEstSiempre").onclick = ver("siempre");
    document.getElementById("btnEstBorrar").onclick = () => {
      if (estadoJugadores.borrar) { guardar("parchis_totales", {}); mostrarAviso("Estadísticas a cero"); }
      estadoJugadores.borrar = !estadoJugadores.borrar;
      pintarEstadisticas();
    };
  }
  estadoJugadores.borrar = false;
  pintarEstadisticas();
  abrirVentana(modal, ".activa", cerrarEstadisticas);
}

function pintarEstadisticas() {
  const j = estadoParchis.j, ahora = estadoJugadores.viendo === "partida", r = j.record;
  document.getElementById("btnEstPartida").classList.toggle("activa", ahora);
  document.getElementById("btnEstSiempre").classList.toggle("activa", !ahora);
  const bor = document.getElementById("btnEstBorrar");
  bor.hidden = ahora;
  bor.textContent = estadoJugadores.borrar ? "Pulsa otra vez para borrarlas" : "Poner a cero";
  document.getElementById("txtRecord").textContent = r.turnos ? "Récord de barrera: " + r.turnos + (r.turnos === 1 ? " turno" : " turnos") + " (" + r.nombre + ")" : "Récord de barrera: todavía no hay";
  pintarComidas(ahora);
  const detalle = (lista) => { const d = lista.map((n, i) => (n ? j.jug[i].nombre + " " + n : "")).filter((x) => x); return suma(lista) + (d.length ? " (" + d.join(", ") + ")" : ""); };
  const cab = ahora ? ["Jugador", "Puntos", "Ha comido a", "Le ha comido", "Salidas", "En la meta", "Tres seises"] :
    ["Jugador", "Nivel", "Puntos", "Partidas", "Ganadas", "Comidas", "Le comieron", "En la meta"];
  const filas = ahora ? j.jug.map((x, i) => [x, j.est[i]]).filter((x) => x[0].tipo !== "no").map((x) => [x[0].nombre, x[1].puntos, detalle(x[1].comidas), detalle(x[1].comido), x[1].salidas, x[1].metas, x[1].triples]) :
    Object.values(leerGuardado("parchis_totales", {})).sort((a, b) => b.puntos - a.puntos).map((a) => [a.nombre, nivelParchis(a.puntos), a.puntos, a.partidas, a.ganadas, a.comidas, a.comido, a.metas]);
  document.getElementById("tablaParchis").innerHTML = filas.length ? "<table><tr>" + cab.map((c) => "<th>" + c + "</th>").join("") + "</tr>" +
    filas.map((f) => "<tr>" + f.map((c) => "<td>" + esc(c) + "</td>").join("") + "</tr>").join("") + "</table>" :
    '<div class="periodico-res">Aquí saldrán los resultados cuando acabe la primera partida.</div>';
}
// ---- Ver otra vez cada comida, paso a paso ----
const PARCHIS_PASO_MS = 260;
const PARCHIS_PARADA_MS = 900;
const estadoRepeticion = { lista: [], i: 0, vuelta: 0 };

function textoComida(c) {
  const jug = estadoParchis.j.jug;
  return "Turno " + c.turno + ": " + jug[c.quien].nombre + " se come la ficha " + (c.comida + 1) + " de " + jug[c.a].nombre + " en la casilla " + parchisCasilla(c.quien, c.hasta);
}

// Solo las de esta partida, la mas reciente arriba.
function pintarComidas(ver) {
  const cont = document.getElementById("comidasParchis"), lista = estadoParchis.j.comidas || [];
  cont.hidden = !ver;
  cont.innerHTML = '<div class="ventana-estado">' + (lista.length ? "Fichas comidas. Pulsa una para ver la jugada otra vez." : "Aquí saldrá cada ficha comida, con su turno, para verla otra vez.") + "</div>" +
    lista.map((c, i) => '<button class="btn-voz btn-gris focusable" tabindex="0" data-comida="' + i + '" style="--sec:' + PARCHIS_COLORES[c.quien].color + '">' + esc(textoComida(c)) + "</button>").reverse().join("");
  cont.querySelectorAll("[data-comida]").forEach((b) => { b.onclick = () => abrirRepeticion(lista, +b.getAttribute("data-comida")); });
}

function cerrarRepeticion() {
  estadoRepeticion.vuelta++;
  callar();
  cerrarVentana(document.getElementById("moduloRepeticion"));
}

function abrirRepeticion(lista, i) {
  const nueva = !document.getElementById("moduloRepeticion");
  const boton = (id, txt) => '<button id="' + id + '" class="btn-voz focusable" tabindex="0">' + txt + "</button>";
  const modal = crearVentana("moduloRepeticion", "Repetición", '<div class="parchis"><div id="tableroRepeticion"></div><div class="parchis-lado"><div id="txtRepeticion"></div><div class="ventana-botones">' +
    boton("btnRepetir", "Verla otra vez") + boton("btnRepAnterior", "Anterior") + boton("btnRepSiguiente", "Siguiente") + "</div></div></div>", cerrarRepeticion);
  if (nueva) {
    const ir = (n) => () => { const r = estadoRepeticion; r.i = Math.max(0, Math.min(r.lista.length - 1, r.i + n)); repetirComida(); };
    document.getElementById("btnRepetir").onclick = ir(0);
    document.getElementById("btnRepAnterior").onclick = ir(-1);
    document.getElementById("btnRepSiguiente").onclick = ir(1);
  }
  Object.assign(estadoRepeticion, { lista: lista, i: i });
  abrirVentana(modal, "#btnRepetir", cerrarRepeticion);
  repetirComida();
}

function repetirComida() {
  const r = estadoRepeticion, c = r.lista[r.i], v = ++r.vuelta, texto = textoComida(c) + ", contando " + c.n + ".";
  const j = { jug: estadoParchis.j.jug, turno: c.quien, ganador: -1, fichas: c.fichas.map((f) => f.slice()) };
  const pinta = () => { document.getElementById("tableroRepeticion").innerHTML = svgTablero(j, c.ficha, [{ ficha: c.ficha }]); };
  const luego = (fn, ms) => setTimeout(() => { if (v === r.vuelta) fn(); }, ms);
  const anda = () => {
    j.fichas[c.quien][c.ficha]++;
    pinta();
    if (j.fichas[c.quien][c.ficha] < c.hasta) luego(anda, PARCHIS_PASO_MS);
    else luego(() => { j.fichas[c.a][c.comida] = -1; pinta(); }, PARCHIS_PARADA_MS);
  };
  document.getElementById("txtRepeticion").textContent = texto;
  document.getElementById("btnRepAnterior").disabled = r.i === 0;
  document.getElementById("btnRepSiguiente").disabled = r.i === r.lista.length - 1;
  if (document.activeElement && document.activeElement.disabled) document.getElementById("btnRepetir").focus();
  hablar(texto);
  pinta();
  luego(anda, PARCHIS_PARADA_MS);
}
