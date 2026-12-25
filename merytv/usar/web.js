// Solo para la copia que se usa en lesvencimos.com/merytv/usar/. La app de la tele no carga este archivo.
// Va el ultimo: cambia lo que en un navegador no puede funcionar y deja lo demas igual.

// Una pagina de internet no puede hablar con el servidor de casa, y buscarlo haria saltar un permiso.
buscarServidor = async function () {
  estadoTv.servidorDetectado = false;
  estadoTv.clave = "";
  pintarConexion();
  return SERVIDOR_PI_URL;
};

function adaptarALaWeb() {
  document.title = "Mery TV en la web";
  const estilo = document.createElement("style");
  // Descargar y la lista de lo descargado necesitan el servidor de casa.
  estilo.textContent = '#btnTraerMusica, #listaMediosTv, [data-accion="conectar"] { display: none !important; }' +
    ' .aviso-web { color: var(--gold); font-size: 1rem; line-height: 1.35; } a.tarjeta-lado { color: inherit; text-decoration: none; }';
  document.head.appendChild(estilo);
  document.querySelector('[data-accion="musica"] small').textContent = "Buscar en YouTube";
  document.querySelector('[data-accion="video"] small').textContent = "Buscar en YouTube";

  // Los mensajes de la familia llegan por la wifi a la app; aqui ese sitio explica como tenerla.
  const viejo = document.querySelector('[data-accion="mensajes"]'), enlace = document.createElement("a");
  enlace.className = "tarjeta-lado focusable sec-mensajes";
  enlace.href = "../";
  enlace.tabIndex = 0;
  enlace.setAttribute("data-tecla", "8");
  enlace.innerHTML = '<span class="lado-cab">Mery TV en la tele</span><span class="lado-caja"><span class="lado-txt">Descarga la app: añade los mensajes de la familia y avisa con la app cerrada</span></span><span id="cajaMensajes" hidden></span>';
  viejo.replaceWith(enlace);

  const salir = document.createElement("a");
  salir.className = "btn-voz btn-gris focusable";
  salir.href = "../";
  salir.tabIndex = 0;
  salir.style.textDecoration = "none";
  salir.textContent = "Salir";
  document.querySelector(".estado-box").appendChild(salir);
}

// El boton Atras del movil cierra la ventana abierta en vez de salir de la pagina.
let atrasPuesto = false;

function ponerAtras() {
  if (atrasPuesto || !pilaVentanas.length) return;
  history.pushState({ mery: true }, "");
  atrasPuesto = true;
}

const abrirVentanaApp = abrirVentana;
abrirVentana = function (modal, selectorFoco, cerrar, tecla) {
  abrirVentanaApp(modal, selectorFoco, cerrar, tecla);
  ponerAtras();
  if ((modal.id === "moduloAgenda" || modal.id === "moduloEditor") && !modal.querySelector(".aviso-web")) {
    const p = document.createElement("p");
    p.className = "aviso-web";
    p.textContent = "En la web, los avisos solo suenan con esta página abierta. Lo apuntado se queda en este navegador.";
    modal.querySelector(".ventana-cab").after(p);
  }
};

window.addEventListener("popstate", () => {
  if (!atrasPuesto) return;
  atrasPuesto = false;
  if (!pilaVentanas.length) { history.back(); return; }
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  ponerAtras();
});

window.addEventListener("DOMContentLoaded", adaptarALaWeb);
