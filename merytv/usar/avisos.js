// Recordatorios de pastillas y citas, y temporizadores de cocina: sonido, voz y pantalla entera.
const MIN_AVISO_PASTILLA = 120;
const MIN_ANTES_CITA = 60;
const MIN_POSPONER = 10;
const GUARDA_PULSACION_MS = 1500;
const DIAS_ANDROID = 14;

const estadoAvisos = {
  actual: null,
  abiertoEn: 0,
  ultimoSonido: 0,
  pospuestos: leerGuardado("pospuestos", {}),
  temporizadores: leerGuardado("temporizadores", []),
  huellaAndroid: "",
  ctx: null
};

function pitar() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = estadoAvisos.ctx = estadoAvisos.ctx || new Ctx();
    if (ctx.state === "suspended") ctx.resume();
    [0, 0.35, 0.7, 1.4, 1.75, 2.1].forEach((t, i) => {
      const osc = ctx.createOscillator(), vol = ctx.createGain(), t0 = ctx.currentTime + 0.05 + t;
      osc.frequency.value = [660, 880, 1175][i % 3];
      vol.gain.setValueAtTime(0.0001, t0);
      vol.gain.exponentialRampToValueAtTime(0.5, t0 + 0.03);
      vol.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.32);
      osc.connect(vol); vol.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + 0.34);
    });
  } catch (e) {}
}

function bajarVolumen(bajo) {
  [estadoRadioTv.audio, estadoMusicaTv.audio, document.getElementById("videoVisorTv")].forEach((el) => { if (el) el.volume = bajo ? 0.12 : 1; });
}

// Desde y hasta cuando se avisa de algo de la agenda. Pasadas dos horas ya no se dice que se tome una
// pastilla: tomarla muy tarde puede ser peor, y eso lo tiene que decidir la familia o el medico.
function ventanaAviso(item) {
  const t = new Date(item.dia + "T" + item.hora + ":00").getTime();
  // Si se apunto despues de su hora, no se avisa hasta el dia siguiente.
  if (t < (item.creada || 0)) return { desde: t, hasta: t };
  return item.tipo === "cita" ? { desde: t - MIN_ANTES_CITA * 60000, hasta: t } : { desde: t, hasta: t + MIN_AVISO_PASTILLA * 60000 };
}

function avisosPendientes(ahora) {
  // Tambien se mira ayer: una pastilla de las once y media sigue avisando pasada la medianoche.
  const ayer = new Date(ahora);
  ayer.setDate(ayer.getDate() - 1);
  const lista = estadoAvisos.temporizadores.filter((t) => t.fin <= ahora)
    .map((t) => ({ clave: "tempo-" + t.id, tempo: t, titulo: "¡Tiempo!", texto: t.nombre }));
  agendaDelDia(ayer).concat(agendaDelDia(new Date(ahora))).forEach((a) => {
    const v = ventanaAviso(a), clave = a.dia + "|" + a.id + "|" + a.hora;
    if (a.hecha || ahora < v.desde || ahora >= v.hasta || ahora < (estadoAvisos.pospuestos[clave] || 0)) return;
    lista.push({ clave: clave, item: a, titulo: a.tipo === "cita" ? "Hoy tienes una cita a las " + a.hora : "Es la hora de la pastilla", texto: a.texto });
  });
  return lista;
}

function decirAviso() {
  const a = estadoAvisos.actual;
  estadoAvisos.ultimoSonido = Date.now();
  pitar();
  setTimeout(() => { if (estadoAvisos.actual === a) hablar(NOMBRE_USUARIO + ". " + a.titulo + ". " + a.texto); }, 2600);
}

function revisarAvisos() {
  const ahora = Date.now(), lista = avisosPendientes(ahora), act = estadoAvisos.actual;
  if (act) {
    // Se cierra solo si la familia lo ha marcado desde otro sitio o si se ha pasado su tiempo.
    if (!lista.some((x) => x.clave === act.clave)) { cerrarAviso(); return; }
    const cada = ahora - estadoAvisos.abiertoEn < 600000 ? 60000 : 300000;
    if (ahora - estadoAvisos.ultimoSonido >= cada) decirAviso();
  } else if (lista.length) abrirAviso(lista[0]);
  pintarTemporizadores();
}

function abrirAviso(aviso) {
  estadoAvisos.actual = aviso;
  estadoAvisos.abiertoEn = Date.now();
  let modal = document.getElementById("moduloAvisoTv");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "moduloAvisoTv";
    modal.className = "ventana-tv ventana-aviso";
    document.body.appendChild(modal);
  }
  const si = aviso.tempo ? "Vale" : (aviso.item.tipo === "cita" ? "Ya lo sé" : "Ya la he tomado");
  modal.innerHTML = '<div class="aviso-hora">' + horaTxt(new Date()) + '</div><div class="aviso-tit">' + esc(aviso.titulo) +
    '</div><div class="aviso-txt">' + esc(aviso.texto) + '</div><div class="ventana-botones">' +
    '<button id="btnAvisoSi" class="btn-voz btn-grande focusable" tabindex="0">' + si + "</button>" +
    '<button id="btnAvisoLuego" class="btn-voz btn-grande btn-gris focusable" tabindex="0">Recuérdamelo en ' + MIN_POSPONER + " minutos</button></div>";
  document.getElementById("btnAvisoSi").onclick = aceptarAviso;
  document.getElementById("btnAvisoLuego").onclick = posponerAviso;
  bajarVolumen(true);
  // En una pastilla el mando empieza en "Recuerdamelo": darla por tomada sin querer es el error grave.
  // Y durante segundo y medio no cuenta ninguna tecla, por si justo estaba pulsando otra cosa.
  abrirVentana(modal, aviso.item && aviso.item.tipo === "pastilla" ? "#btnAvisoLuego" : "#btnAvisoSi", posponerAviso,
    () => Date.now() - estadoAvisos.abiertoEn < GUARDA_PULSACION_MS);
  decirAviso();
}

function cerrarAviso() {
  estadoAvisos.actual = null;
  callar();
  bajarVolumen(false);
  cerrarVentana(document.getElementById("moduloAvisoTv"));
}

function aceptarAviso() {
  const a = estadoAvisos.actual;
  if (!a) return;
  if (a.tempo) quitarTemporizador(a.tempo.id); else marcarToma(a.item, true);
  cerrarAviso();
  if (a.item) mostrarAviso(a.item.tipo === "cita" ? "De acuerdo" : "Muy bien, apuntado");
}

function posponerAviso() {
  const a = estadoAvisos.actual;
  if (!a) return;
  const hasta = Date.now() + MIN_POSPONER * 60000;
  if (a.tempo) { a.tempo.fin = hasta; guardar("temporizadores", estadoAvisos.temporizadores); } else {
    // De paso se tiran los de otros dias.
    Object.keys(estadoAvisos.pospuestos).forEach((k) => { if (estadoAvisos.pospuestos[k] < Date.now() - 86400000) delete estadoAvisos.pospuestos[k]; });
    estadoAvisos.pospuestos[a.clave] = hasta;
    guardar("pospuestos", estadoAvisos.pospuestos);
  }
  cerrarAviso();
  programarEnAndroid();
  mostrarAviso("Te lo recuerdo en " + MIN_POSPONER + " minutos");
}

// ---- Temporizadores ----

function ponerTemporizador(minutos, nombre) {
  estadoAvisos.temporizadores.push({ id: Date.now(), fin: Date.now() + minutos * 60000, nombre: nombre });
  guardar("temporizadores", estadoAvisos.temporizadores);
  programarEnAndroid();
  pintarTemporizadores();
  mostrarAviso("Te aviso dentro de " + minutos + (minutos === 1 ? " minuto" : " minutos"));
}

function quitarTemporizador(id) {
  estadoAvisos.temporizadores = estadoAvisos.temporizadores.filter((t) => t.id !== id);
  guardar("temporizadores", estadoAvisos.temporizadores);
  programarEnAndroid();
  pintarTemporizadores();
}

function pintarTemporizadores() {
  const txt = estadoAvisos.temporizadores.map((t) => {
    const s = Math.max(0, Math.ceil((t.fin - Date.now()) / 1000));
    return t.nombre + ": " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }).join(" · ");
  document.querySelectorAll(".txt-tempo").forEach((el) => { if (el.textContent !== txt) el.textContent = txt; });
}

// Le deja a Android la lista de los proximos avisos, para que suenen aunque la app este cerrada.
function programarEnAndroid() {
  if (!window.MeryVoz || !window.MeryVoz.programarAvisos) return;
  const ahora = Date.now(), lista = [];
  estadoAvisos.temporizadores.forEach((t) => lista.push({ t: t.fin, texto: "Tiempo. " + t.nombre }));
  for (let i = -1; i < DIAS_ANDROID; i++) {
    const f = new Date();
    f.setDate(f.getDate() + i);
    agendaDelDia(f).forEach((a) => {
      if (a.hecha) return;
      const v = ventanaAviso(a), pos = estadoAvisos.pospuestos[a.dia + "|" + a.id + "|" + a.hora] || 0;
      const t = Math.max(v.desde, pos);
      if (t > ahora && t < v.hasta) lista.push({ t: t, texto: (a.tipo === "cita" ? "Hoy tienes una cita a las " + a.hora : "Es la hora de la pastilla") + ". " + a.texto });
    });
  }
  lista.sort((x, y) => x.t - y.t);
  const json = JSON.stringify(lista);
  if (json === estadoAvisos.huellaAndroid) return;
  estadoAvisos.huellaAndroid = json;
  try { window.MeryVoz.programarAvisos(json); } catch (e) {}
}
