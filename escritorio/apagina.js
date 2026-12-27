"use strict";
/* Pasar a pagina un programa que no se puede abrir aqui, como una aplicacion de Android en Java. El Escritorio no lo traduce solo:
 * prepara un encargo en M4, con todos los mensajes del programa detras, para darselo a una IA. La respuesta se pega en Montar. */
function encargoPagina(clave, ms, nota, id, fecha) {
  const num = id.split("-").pop(), ultimo = ms.at(-1);
  const pide = ["RESUMEN: Pasa este programa a una pagina web, para que funcione dentro del Escritorio M4 sin instalar nada fuera. Su codigo va en los mensajes que siguen a este.",
    ...(nota ? ["PETICION: " + nota] : []),
    "RESPUESTA: Contesta con un solo mensaje M4 completo, de ENCABEZADO a FIN_MENSAJE, dentro de un bloque de codigo y sin recortar nada. Misma CLAVE_PROGRAMA (" + clave + ") y mismo PROYECTO. RESPONDE_A: " + id + ". Como ID usa las letras de tu firma y el numero " + num + ", por ejemplo M-GEM-" + num + " o M-CLA-" + num + ".",
    "ARCHIVOS: Son archivos nuevos, con ACCION: CREAR y VERSION: 1: una pagina .html y, si hace falta, sus .js y .css, llamados sin carpeta. No toques ni repitas los archivos que ya hay: la version de Android tiene que seguir compilando igual.",
    "PIEZAS: Cada pieza, como mucho 180 lineas y 9.000 letras. El mensaje entero, menos de 60.000 letras.",
    "LIMITES: La pagina corre encerrada. No tiene internet, ni bibliotecas de fuera, ni permisos. Puede guardar cosas pequenas con localStorage.",
    "MANEJO: Tiene que valer con el dedo en un movil, con raton y con las flechas e Intro del mando de una tele. Si cambia el tamano de la pantalla, no se pierde lo que se estaba haciendo.",
    "ASPECTO: Lo mismo que hace el original, con sus mismos textos, numeros y colores. Si algo no se puede hacer en una pagina, dilo en la EXPLICACION en vez de inventarlo.",
    "ICONO: Pon <title> con el nombre del programa y un icono.svg enlazado con link rel=icon."];
  return hazM4({ ID: id, RESPONDE_A: ultimo.campo("ID"), PROYECTO: ultimo.campo("PROYECTO"), CLAVE_PROGRAMA: clave, ASUNTO: ASUNTO_ENCARGO + clave + " a pagina para el Escritorio M4", fecha }, pide, []);
}
const ASUNTO_ENCARGO = "Encargo: pasar ", esEncargo = m => m.campo("ASUNTO").startsWith(ASUNTO_ENCARGO) && !m.piezas.length;
const sinHora = t => t.replace(/^(FECHA|HORA): .*\n/gm, "").trimEnd();
/* El mismo encargo, si ya se habia preparado: asi no se guarda otro igual cada vez que se toca. */
function encargoYa(clave, ms, nota, es, buenos) {
  for (const m of buenos.filter(x => x.campo("CLAVE_PROGRAMA") === clave && esEncargo(x)).reverse()) {
    const t = M4.decodificar(es.find(e => e.ruta === m.ruta).datos); if (sinHora(t) === sinHora(encargoPagina(clave, ms, nota, m.campo("ID")))) return t;
  }
  return "";
}
/* El encargo pide solo archivos nuevos. Si la respuesta toca alguno de los que habia, se dice en Montar antes de instalar nada.
 * Una IA puede olvidarse de poner a que responde: tambien vale el numero que se le pidio, o traer la primera pagina despues del encargo. */
const numeroDe = m => m.campo("ID").split("-").pop();
function pisaAntiguos(ms, buenos) {
  const r = [];
  ms.forEach((m, i) => {
    const habia = new Set(ms.slice(0, i).flatMap(x => x.piezas.map(p => p.archivo))), trae = [...new Set(m.piezas.map(p => p.archivo))], primera = trae.some(esWeb) && ![...habia].some(esWeb);
    const responde = buenos.some(e => esEncargo(e) && e.campo("CLAVE_PROGRAMA") === m.campo("CLAVE_PROGRAMA") && (m.campo("RESPONDE_A") === e.campo("ID") || numeroDe(m) === numeroDe(e) || (primera && M4.crono(e, m) < 0)));
    const toca = responde ? trae.filter(a => habia.has(a)) : [];
    if (toca.length) r.push("AVISO: " + m.campo("ID") + " tenía que traer solo archivos nuevos y cambia " + toca.join(", ") + ". Si no lo quieres, toca «Montar hasta aquí» en el mensaje anterior.");
  });
  return r;
}

PANTALLAS.apagina = async (panel, clave, modo, hasta) => {
  const v = vuelta, es = await mensajesM4(); if (v !== vuelta) return;
  const { buenos } = M4.cargar(es); let ms = buenos.filter(m => m.campo("CLAVE_PROGRAMA") === clave && m.piezas.length && (modo !== "oficial" || m.campo("ESTADO") === "APROBADO")).sort(M4.crono);
  if (hasta) ms = ms.slice(0, ms.findIndex(m => m.campo("ID") === hasta) + 1);
  if (!ms.length) throw new Error("NO_ESTA");
  $("titulo").textContent = "Pasar a página";
  const [eNota, nota] = campo("nota", "¿Quieres cambiar algo? (si no, déjalo vacío)", "", { largo: true, spellcheck: true }), sale = crea("div", { "aria-live": "polite" }); nota.classList.add("corta");
  const haz = crea("button.si", { onclick: intenta(async () => {
    haz.disabled = true;
    try {
      const pide = m4Linea(nota.value), ya = encargoYa(clave, ms, pide, es, buenos), encargo = ya || encargoPagina(clave, ms, pide, await idNuevo()), mal = leeM4(encargo).errores; if (mal.length) { avisa(mal[0]); return; }
      const m = leeM4(encargo).mensaje, nombre = nombreLimpio(M4.nombreCorto(m)), todo = [encargo, ...ms.map(x => M4.decodificar(es.find(e => e.ruta === x.ruta).datos).replace(/\n*$/, "\n"))].join("\n");
      const cabe = puedeCompartir() && todo.length < 200000;          // Android no deja pasar textos enormes de una aplicacion a otra
      if (!ya) { const antes = new Set(es.map(e => e.ruta)); await meterMensajes([{ nombre, texto: encargo }]); for (const e of await mensajesM4()) if (!antes.has(e.ruta)) { es.push(e); buenos.push(...M4.cargar([e]).buenos); } }
      if (v !== vuelta) return;
      sale.replaceChildren(crea("h2.aparte", {}, "Encargo listo"), crea("ol", {},
          crea("li", {}, "Dáselo a Gemini o a Claude. Lleva dentro todo el código."), crea("li", {}, "Cuando conteste, copia la respuesta entera."), crea("li", {}, "Vuelve aquí, toca Montar, «Pegar un mensaje», pégala y guarda."), crea("li", {}, "Entra en " + clave + " y toca «Instalar y abrir».")),
        crea("div.fila", {}, cabe ? crea("button.si", { onclick: intenta(() => comparte(m.campo("ASUNTO"), todo)) }, "Mandar a otra aplicación") : "", crea("button" + (cabe ? "" : ".si"), { onclick: intenta(() => copiaTexto(todo)) }, "Copiar"),
          crea("button", { onclick: intenta(async () => { const r = await sacar(nombre.replace(/\.m4$/i, "") + ".txt", new Blob([todo], { type: "text/plain" })); if (r) avisa(r); }) }, "Sacar en un archivo")),
        crea("p.nota", {}, todo.length.toLocaleString("es-ES", { useGrouping: "always" }) + " letras." + (todo.length > TOPE_M4 ? " Es largo para pegarlo en un chat: mejor sácalo en un archivo y adjúntalo." : "")), crea("pre.mensaje", { tabindex: "0" }, encargo));
      sale.scrollIntoView({ block: "start" });
    } finally { haz.disabled = false; }
  }) }, "Preparar el encargo");
  if (hasta) panel.append(crea("p.nota", {}, "Va montado hasta " + hasta + ", como lo tenías puesto."));
  panel.append(crea("p", {}, clave + " no es una página, por eso solo funciona como aplicación fuera del Escritorio. Para tenerlo dentro hay que volver a escribirlo, y eso lo hace una IA."), crea("p.nota", {}, "Lo que ya tienes no se toca: podrás seguir compilándolo."), eNota, nota, crea("div.fila", {}, haz), sale);
};
