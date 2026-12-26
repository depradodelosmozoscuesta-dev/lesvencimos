// La primera pantalla de lesvencimos.com/parchis/: el nombre, y a la partida del enlace o a una nueva.
const campoNombre = document.getElementById("nombre"), botonEntrar = document.getElementById("btnEntrar"), botonSeguir = document.getElementById("btnSeguir");

function claveDelEnlace() {
  let k = "";
  try { k = decodeURIComponent(location.hash.slice(1)).toUpperCase(); } catch (e) {}
  return typeof canalClaveBuena === "function" && canalClaveBuena(k) ? k : "";
}

function entrarConNombre(clave) {
  NOMBRE_USUARIO = campoNombre.value.trim();
  if (!NOMBRE_USUARIO) { mostrarAviso("Escribe tu nombre"); campoNombre.focus(); return; }
  guardar("nombre", NOMBRE_USUARIO);
  // Con la clave en la direccion, recargar la pagina vuelve a la misma partida. Lo que va tras # no sale del movil.
  history.replaceState(null, "", "#" + clave);
  entrarRed(clave);
}

function pintarInicio() {
  const clave = claveDelEnlace(), dejada = leerGuardado("parchis_red", "");
  document.getElementById("txtInicio").textContent = clave ? "Te han invitado a una partida. Escribe tu nombre y entra." : "Para dos, tres o cuatro. Haz una partida y manda el enlace. No hay que instalar nada.";
  botonEntrar.textContent = clave ? "Entrar en la partida" : "Hacer una partida";
  botonSeguir.hidden = !!clave || !dejada;
}

// La llama salirRed al dejar la partida.
function alSalirRed() {
  history.replaceState(null, "", location.pathname);
  pintarInicio();
}

botonEntrar.onclick = () => {
  if (typeof canalClaveNueva !== "function") { mostrarAviso("Este navegador es demasiado antiguo para jugar por internet"); return; }
  entrarConNombre(claveDelEnlace() || canalClaveNueva());
};
botonSeguir.onclick = () => entrarConNombre(leerGuardado("parchis_red", ""));
campoNombre.onkeydown = (ev) => { if (ev.key === "Enter") botonEntrar.click(); };
let nombreFamilia = "";
try { nombreFamilia = localStorage.getItem("familia_de") || ""; } catch (e) {}
campoNombre.value = leerGuardado("nombre", "") || nombreFamilia.slice(0, 16);
window.addEventListener("hashchange", () => location.reload());
pintarInicio();
// Quien ya puso su nombre entra directo al abrir el enlace.
if (claveDelEnlace() && campoNombre.value.trim()) entrarConNombre(claveDelEnlace());
