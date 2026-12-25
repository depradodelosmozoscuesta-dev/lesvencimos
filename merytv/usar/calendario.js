// Calendario del mes: se ven las citas de cada dia y se apuntan nuevas pulsando en el dia.
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const estadoCalendario = { anio: 0, mes: 0, dia: "" };

// Se usa el mediodia para que el cambio de hora no mueva el dia.
function diaDe(iso) { return new Date(iso + "T12:00:00"); }

function fechaLarga(iso) {
  const d = diaDe(iso);
  return DIAS_LARGOS[(d.getDay() + 6) % 7] + ", " + d.getDate() + " de " + MESES[d.getMonth()] + (d.getFullYear() === new Date().getFullYear() ? "" : " de " + d.getFullYear());
}

function cerrarCalendario() { cerrarVentana(document.getElementById("moduloCalendario")); }

function abrirCalendario() {
  const nueva = !document.getElementById("moduloCalendario");
  const boton = (id, txt, clase) => '<button id="' + id + '" class="btn-voz ' + (clase || "btn-gris") + ' focusable" tabindex="0">' + txt + "</button>";
  const modal = crearVentana("moduloCalendario", "Calendario", '<div class="calendario"><div class="cal-izq"><div class="cal-mes">' + boton("btnMesAnt", "◀") +
    '<strong id="txtMes"></strong>' + boton("btnMesSig", "▶") + '</div><div id="rejillaMes" class="cal-rejilla"></div></div>' +
    '<div class="cal-der"><div id="txtDia" class="lado-tit"></div><div id="listaDia" class="cal-lista"></div>' + boton("btnCitaDia", "Apuntar cita este día", "btn-verde") + boton("btnPastillaCal", "Apuntar una pastilla") + "</div></div>", cerrarCalendario);
  if (nueva) {
    document.getElementById("btnMesAnt").onclick = () => moverMes(-1);
    document.getElementById("btnMesSig").onclick = () => moverMes(1);
    document.getElementById("btnCitaDia").onclick = () => abrirEditorAgenda("cita", estadoCalendario.dia);
    document.getElementById("btnPastillaCal").onclick = () => abrirEditorAgenda("pastilla");
  }
  elegirDia(fechaIso(new Date()));
  abrirVentana(modal, "#rejillaMes .elegido", cerrarCalendario);
}

function moverMes(d) {
  const f = new Date(estadoCalendario.anio, estadoCalendario.mes + d, 1, 12);
  elegirDia(fechaIso(f));
  hablar(MESES[f.getMonth()] + (f.getFullYear() === new Date().getFullYear() ? "" : " de " + f.getFullYear()));
}

function elegirDia(iso) {
  const d = diaDe(iso);
  estadoCalendario.dia = iso;
  estadoCalendario.anio = d.getFullYear();
  estadoCalendario.mes = d.getMonth();
  pintarCalendario();
}

function pintarCalendario() {
  const rej = document.getElementById("rejillaMes");
  if (!rej) return;
  const e = estadoCalendario, hoy = fechaIso(new Date()), dias = new Date(e.anio, e.mes + 1, 0, 12).getDate();
  const huecos = (new Date(e.anio, e.mes, 1, 12).getDay() + 6) % 7;
  document.getElementById("txtMes").textContent = MESES[e.mes] + " " + e.anio;
  conservarFoco(rej, () => {
    let s = DIAS_SEMANA.map((d) => '<span class="cal-cab">' + d + "</span>").join("") + "<span></span>".repeat(huecos);
    for (let n = 1; n <= dias; n++) {
      const iso = fechaIso(new Date(e.anio, e.mes, n, 12)), citas = estadoTv.agenda.filter((a) => a.tipo === "cita" && !a.revisar && a.fecha === iso);
      s += '<button class="cal-dia focusable' + (iso === e.dia ? " elegido" : "") + (iso === hoy ? " hoy" : "") + (citas.length ? " con-cita" : "") + '" data-k="dia-' + iso + '" data-dia="' + iso +
        '" tabindex="0" aria-label="' + fechaLarga(iso) + (citas.length ? ", " + citas.length + (citas.length === 1 ? " cita" : " citas") : "") + '">' + n + "</button>";
    }
    rej.innerHTML = s;
  });
  rej.querySelectorAll("[data-dia]").forEach((b) => {
    const iso = b.getAttribute("data-dia");
    // Al pasar por encima con el mando ya se ve lo que hay ese dia; no se repinta la rejilla para no perder el foco.
    b.onfocus = () => { if (iso !== estadoCalendario.dia) { estadoCalendario.dia = iso; marcarDia(); } };
    b.onclick = () => { estadoCalendario.dia = iso; marcarDia(); decirDia(); };
  });
  pintarDia();
}

function marcarDia() {
  document.querySelectorAll("#rejillaMes [data-dia]").forEach((b) => b.classList.toggle("elegido", b.getAttribute("data-dia") === estadoCalendario.dia));
  pintarDia();
}

function decirDia() {
  const citas = agendaDelDia(diaDe(estadoCalendario.dia)).filter((a) => a.tipo === "cita");
  hablar(fechaLarga(estadoCalendario.dia) + ". " + (citas.length ? citas.map((a) => "A las " + a.hora + ", " + a.texto).join(". ") : "Sin citas."));
}

function pintarDia() {
  const lista = agendaDelDia(diaDe(estadoCalendario.dia)), citas = lista.filter((a) => a.tipo === "cita"), pastillas = lista.filter((a) => a.tipo !== "cita");
  document.getElementById("txtDia").textContent = fechaLarga(estadoCalendario.dia);
  const fila = (a) => "<div><b>" + esc(a.hora) + "</b> " + esc(a.texto) + "</div>";
  document.getElementById("listaDia").innerHTML = (citas.map(fila).join("") || "<div>Sin citas</div>") +
    (pastillas.length ? '<div class="ventana-estado">Pastillas</div>' + pastillas.map(fila).join("") : "");
}
