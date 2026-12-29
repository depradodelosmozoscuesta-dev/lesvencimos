// Apuntar y cambiar pastillas y citas en el propio aparato. Con la Raspberry se guardan en ella; sin ella, aqui.
const DIAS_SEMANA = ["L", "M", "X", "J", "V", "S", "D"];
const DIAS_GUARDADOS = 14;
const MAX_AGENDA = 60;
const editorAgenda = { id: "", tipo: "pastilla", dias: [], borrar: "" };

function guardarAgendaAqui() {
  estadoTv.agenda.sort((a, b) => ((a.fecha || "0") + a.hora < (b.fecha || "0") + b.hora ? -1 : 1));
  guardar("agenda", estadoTv.agenda);
  pintarAgenda();
  pintarCalendario();
  publicarFamilia();
}

function marcarTomaAqui(item, hora) {
  const limite = new Date();
  limite.setDate(limite.getDate() - DIAS_GUARDADOS);
  Object.keys(estadoTv.tomas).forEach((d) => { if (d < fechaIso(limite)) delete estadoTv.tomas[d]; });
  const delDia = estadoTv.tomas[item.dia] = estadoTv.tomas[item.dia] || {};
  if (hora) delDia[item.id] = hora; else delete delDia[item.id];
  guardar("tomas", estadoTv.tomas);
  pintarAgenda();
  publicarFamilia();
}

// Si un dia aparece la Raspberry, lo apuntado aqui se sube antes de traer lo suyo, para no perder nada.
async function subirAgendaDeAqui() {
  const mias = estadoTv.agenda.filter((a) => a.aqui);
  for (const a of mias) {
    const r = await enviarJson("/api/agenda", a);
    if (!r.ok) throw new Error("agenda");
    const dia = fechaIso(new Date()), hora = (estadoTv.tomas[dia] || {})[a.id];
    if (hora) { estadoTv.tomasPendientes.push({ id: a.id, dia: dia, hora: hora, hecho: true }); guardar("tomas_pendientes", estadoTv.tomasPendientes); }
    delete a.aqui;
    guardar("agenda", estadoTv.agenda);
  }
}

async function guardarItem(item) {
  if (!estadoTv.clave) {
    const antes = estadoTv.agenda.find((a) => a.id === item.id);
    if (!antes && estadoTv.agenda.length >= MAX_AGENDA) { mostrarAviso("La agenda está llena: borra algo antes"); return false; }
    // Lo que se apunta despues de su hora no suena hasta el dia siguiente.
    item.creada = antes && antes.hora === item.hora ? antes.creada : Math.floor(Date.now() / 60000) * 60000;
    // Si la familia manda dos cosas seguidas llegan en el mismo instante: cada una lleva su numero.
    for (let n = Date.now(); !item.id; n++) { if (!estadoTv.agenda.some((a) => a.id === "a" + n)) item.id = "a" + n; }
    item.aqui = true;
    estadoTv.agenda = estadoTv.agenda.filter((a) => a.id !== item.id).concat(item);
    guardarAgendaAqui();
    return true;
  }
  return mandarAgenda("/api/agenda", item);
}

async function mandarAgenda(ruta, datos) {
  try {
    if (!conRaspberry()) throw new Error("sin servidor");
    const r = await enviarJson(ruta, datos);
    if (!r.ok) { mostrarAviso(r.datos.error || "No se ha podido guardar"); return false; }
    await sincronizarConPi();
    pintarCalendario();
    return true;
  } catch (e) {
    mostrarAviso("No se ha guardado: la agenda está en el servidor de casa y ahora no contesta");
    return false;
  }
}

function cerrarEditorAgenda() { cerrarVentana(document.getElementById("moduloEditor")); }

function abrirEditorAgenda(tipo, fecha) {
  const nueva = !document.getElementById("moduloEditor");
  const boton = (id, txt, clase) => '<button id="' + id + '" class="btn-voz ' + (clase || "btn-gris") + ' focusable" tabindex="0">' + txt + "</button>";
  const modal = crearVentana("moduloEditor", "Apuntar pastillas y citas", '<div class="editor-agenda"><div class="ventana-botones">' + boton("btnEdPastilla", "Pastilla") + boton("btnEdCita", "Cita") +
    '<input id="edHora" class="campo campo-corto focusable" type="time" aria-label="Hora"><input id="edFecha" class="campo campo-corto focusable" type="date" aria-label="Fecha"></div>' +
    '<div class="ventana-botones"><input id="edTexto" class="campo focusable" type="text" maxlength="200" autocomplete="off" aria-label="Qué es"></div>' +
    '<div id="edDias" class="ventana-botones">' + DIAS_SEMANA.map((d, i) => boton("edDia" + i, d)).join("") + '<span class="ventana-estado">Sin marcar ninguno, todos los días</span></div>' +
    '<div class="ventana-botones">' + boton("btnEdGuardar", "Guardar", "btn-grande") + boton("btnEdNueva", "Vaciar") + '</div></div><div id="edLista" class="lista-ancha"></div>', cerrarEditorAgenda);
  if (nueva) {
    const poner = (t) => () => { editorAgenda.tipo = t; pintarEditor(); };
    document.getElementById("btnEdPastilla").onclick = poner("pastilla");
    document.getElementById("btnEdCita").onclick = poner("cita");
    DIAS_SEMANA.forEach((d, i) => { document.getElementById("edDia" + i).onclick = () => {
      editorAgenda.dias = editorAgenda.dias.includes(i) ? editorAgenda.dias.filter((x) => x !== i) : editorAgenda.dias.concat(i).sort();
      pintarEditor();
    }; });
    document.getElementById("btnEdGuardar").onclick = guardarEditor;
    document.getElementById("btnEdNueva").onclick = () => rellenarEditor(null);
  }
  rellenarEditor(null);
  if (tipo) editorAgenda.tipo = tipo;
  if (fecha) document.getElementById("edFecha").value = fecha;
  pintarEditor();
  abrirVentana(modal, tipo === "cita" ? "#btnEdCita" : "#btnEdPastilla", cerrarEditorAgenda);
}

function rellenarEditor(a) {
  editorAgenda.id = a ? a.id : "";
  editorAgenda.tipo = a ? a.tipo : "pastilla";
  editorAgenda.dias = a ? (a.dias || []).slice() : [];
  editorAgenda.borrar = "";
  document.getElementById("edHora").value = a ? a.hora : "";
  document.getElementById("edFecha").value = a && a.fecha ? a.fecha : fechaIso(new Date());
  document.getElementById("edTexto").value = a ? a.texto : "";
  pintarEditor();
}

function pintarEditor() {
  const cita = editorAgenda.tipo === "cita", cont = document.getElementById("edLista");
  document.getElementById("btnEdPastilla").classList.toggle("activa", !cita);
  document.getElementById("btnEdCita").classList.toggle("activa", cita);
  document.getElementById("edFecha").hidden = !cita;
  document.getElementById("edDias").hidden = cita;
  document.getElementById("edTexto").placeholder = cita ? "Qué cita es, por ejemplo: médico" : "Qué pastilla es y cómo se toma";
  DIAS_SEMANA.forEach((d, i) => document.getElementById("edDia" + i).classList.toggle("activa", editorAgenda.dias.includes(i)));
  document.getElementById("btnEdGuardar").textContent = editorAgenda.id ? "Guardar el cambio" : "Guardar";
  conservarFoco(cont, () => {
    cont.innerHTML = estadoTv.agenda.map((a, i) => '<div class="fila-hogar"><span><b>' + esc(a.hora) + "</b> " + esc(a.texto) + " <small>" +
      (a.revisar ? "sin revisar: no suena" : (a.tipo === "cita" ? esc(a.fecha) : ((a.dias || []).length ? a.dias.map((d) => DIAS_SEMANA[d]).join(" ") : "todos los días"))) + "</small></span>" +
      '<button class="btn-voz btn-gris focusable" data-k="ed-c' + i + '" data-cambiar="' + i + '" tabindex="0">Cambiar</button>' +
      '<button class="btn-voz btn-gris focusable" data-k="ed-b' + i + '" data-borrar="' + i + '" tabindex="0">' + (editorAgenda.borrar === a.id ? "¿Seguro? Borrar" : "Borrar") + "</button></div>").join("");
  });
  cont.querySelectorAll("[data-cambiar]").forEach((b) => { b.onclick = () => { rellenarEditor(estadoTv.agenda[+b.dataset.cambiar]); document.getElementById("edTexto").focus(); }; });
  cont.querySelectorAll("[data-borrar]").forEach((b) => { b.onclick = () => borrarDeAgenda(estadoTv.agenda[+b.dataset.borrar]); });
}

async function guardarEditor() {
  const e = editorAgenda, hora = document.getElementById("edHora").value.slice(0, 5), texto = document.getElementById("edTexto").value.trim();
  const fecha = document.getElementById("edFecha").value, cita = e.tipo === "cita";
  const falta = !hora ? ["edHora", "Falta la hora"] : (!texto ? ["edTexto", "Escribe qué es"] : (cita && !fecha ? ["edFecha", "Falta la fecha"] : null));
  if (falta) { document.getElementById(falta[0]).focus(); mostrarAviso(falta[1]); return; }
  if (!await guardarItem({ id: e.id, tipo: e.tipo, hora: hora, texto: texto, fecha: cita ? fecha : "", dias: cita ? [] : e.dias })) return;
  rellenarEditor(null);
  mostrarAviso("Guardado: " + texto + ", a las " + hora);
}

async function borrarDeAgenda(a) {
  // Hay que pulsar dos veces: borrar una pastilla sin querer la dejaria sin aviso.
  if (editorAgenda.borrar !== a.id) { editorAgenda.borrar = a.id; pintarEditor(); return; }
  if (estadoTv.clave) { if (!await mandarAgenda("/api/borrar", { lista: "agenda", id: a.id })) return; }
  else { estadoTv.agenda = estadoTv.agenda.filter((x) => x.id !== a.id); guardarAgendaAqui(); }
  rellenarEditor(null);
  mostrarAviso("Borrado: " + a.texto);
}
