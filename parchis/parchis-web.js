// Lo que parchis.js y parchisred.js piden a la app de la tele, en pequeño, para jugar en lesvencimos.com/parchis/ sin nada mas.
var NOMBRE_USUARIO = "";
const estadoAvisos = { actual: null };
const pilaVentanas = [];

function leerGuardado(clave, defecto) {
  try { const v = JSON.parse(localStorage.getItem("parchisweb_" + clave)); return v === null ? defecto : v; } catch (e) { return defecto; }
}

function guardar(clave, valor) { try { localStorage.setItem("parchisweb_" + clave, JSON.stringify(valor)); } catch (e) {} }

function esc(texto) { return String(texto === undefined || texto === null ? "" : texto).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"); }

// Aqui no se habla en voz alta: varios moviles en la misma sala se pisarian.
function hablar() {}
function callar() {}

function mostrarAviso(texto) {
  const el = document.getElementById("toastTv");
  el.textContent = texto; el.classList.add("visible");
  clearTimeout(mostrarAviso.reloj);
  mostrarAviso.reloj = setTimeout(() => el.classList.remove("visible"), 5000);
}

function crearVentana(id, titulo, cuerpo, cerrar) {
  let modal = document.getElementById(id);
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = id;
  modal.className = "ventana-tv";
  modal.innerHTML = '<div class="ventana-cab"><h2>' + titulo + '</h2><button class="btn-voz btn-cerrar">Cerrar</button></div>' + cuerpo;
  document.body.appendChild(modal);
  modal.querySelector(".btn-cerrar").onclick = cerrar;
  return modal;
}

function abrirVentana(modal, foco, cerrar) {
  const i = pilaVentanas.findIndex((v) => v.modal === modal);
  if (i >= 0) pilaVentanas.splice(i, 1);
  pilaVentanas.push({ modal: modal, cerrar: cerrar });
  pilaVentanas.forEach((v, k) => { v.modal.style.zIndex = 95 + k; });
  modal.classList.add("abierta");
}

function cerrarVentana(modal) {
  modal.classList.remove("abierta");
  const i = pilaVentanas.findIndex((v) => v.modal === modal);
  if (i >= 0) pilaVentanas.splice(i, 1);
}

function zonaActiva() { return pilaVentanas.length ? pilaVentanas[pilaVentanas.length - 1].modal : document.body; }
