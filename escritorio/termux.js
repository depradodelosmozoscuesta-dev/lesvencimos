"use strict";
/* Compilar en Termux lo que se monta. Vale igual para el Termux de Google Play y para el de F-Droid: los dos abren
 * ~/bin/termux-url-opener cuando les comparten una direccion. La direccion lleva una clave, la carpeta y la suma de los archivos.
 * Los archivos van por la carpeta de verdad, en _m4/termux/PROGRAMA, y lo que sale vuelve por _m4/termux/PROGRAMA.salida.
 * Solo se manda desde esta pantalla, despues de ensenar las ordenes. Un programa instalado no puede llegar aqui. */
const DIR_TERMUX = "_m4/termux", PUENTE = 7;                  // sube si cambia puente_termux.sh: hay que volver a prepararlo
const esDeOrdenes = n => /\.(sh|bash|mk)$/i.test(n) || /^(gnu)?makefile$/i.test(n), seCompila = n => esDeOrdenes(n) || /\.(c|py)$/.test(n);
/* Lo que va a cumplir Termux, con la misma cuenta que hace el puente: { orden, sobran }, { varias } o null si no hay nada que compilar. */
const DE_COMPILAR = /^(compil|build|constru|(haz|hacer?|crear?|generar?|montar?|make)[-_ .]?(la[-_ .])?apk)/i;
function queCumple(nombres) {
  const listas = nombres.filter(n => n !== "build-apk.sh" && /\.(sh|bash)$/i.test(n) && DE_COMPILAR.test(n));
  if (nombres.includes("build-apk.sh")) return { orden: "build-apk.sh", sobran: listas };
  if (listas.length) return listas.length === 1 ? { orden: listas[0], sobran: [] } : { varias: listas };
  if (nombres.some(n => /^(GNUmakefile|[Mm]akefile)$/.test(n))) return { orden: "make", sobran: [] };
  const visibles = nombres.filter(n => !n.startsWith(".")), py = visibles.filter(n => n.endsWith(".py"));
  if (visibles.some(n => n.endsWith(".c"))) return { orden: "", sobran: py };
  return py.length ? { orden: "", sobran: [] } : null;
}
/* Lineas que borran, descargan, instalan o lanzan algo. Es una ayuda para mirar, no una garantia. */
const MIRA_ORDEN = /(^|[^\w.-])(rm|rmdir|unlink|shred|dd|mkfs|truncate|mv|curl|wget|ssh|scp|nc|git|pkg|apt|apt-get|pip|pip3|npm|chmod|chown|su|sudo|tsu|eval|exec|source|base64|am|pm|termux-[a-z-]+)($|[^\w.-])|-delete\b|\/dev\/tcp\//;
const paraMirar = t => t.split("\n").map((l, i) => [i + 1, l.trim()]).filter(([, l]) => l && !l.startsWith("#") && MIRA_ORDEN.test(l));
const entreComillas = t => "'" + t.replace(/'/g, "'\\''") + "'";

/* La ruta que entiende Termux de la carpeta elegida. "" si no esta en la memoria del telefono. */
function rutaTermux(info) {
  const m = /^content:\/\/com\.android\.externalstorage\.documents\/tree\/([^/]+)$/.exec(info && info.id || ""); if (!m) return "";
  const d = decodeURIComponent(m[1]), i = d.indexOf(":"), disco = d.slice(0, i), resto = d.slice(i + 1).replace(/\/+$/, "");
  if (i < 0 || ("/" + resto + "/").includes("/../") || /[\x00-\x1f]/.test(resto)) return "";
  return disco === "primary" ? ("/sdcard/" + resto).replace(/\/$/, "") : disco === "home" ? ("/sdcard/Documents/" + resto).replace(/\/$/, "") : "";
}
function claveTermux() {
  const c = localStorage.getItem("m4-termux") || ""; return /^[a-z0-9]{40}$/.test(c) ? c : "";
}
/* Cada preparacion lleva una clave nueva. Hasta que Termux la tiene puesta sigue valiendo la de antes. */
function claveNueva() {
  let c = localStorage.getItem("m4-termux-nueva");
  if (!c) { c = azarTermux(20); localStorage.setItem("m4-termux-nueva", c); }
  return c;
}
const sumaDe = t => M4.sha256(typeof t === "string" ? M4.codificar(t) : t);
/* La misma cuenta que hace el puente: una linea por archivo, por orden, y la suma de todas. */
const sumaArchivos = l => sumaDe(l.map(a => sumaDe(a.datos) + "  " + a.nombre + "\n").sort().join(""));
/* La misma cuenta que el sello del puente. Sin la clave no se puede hacer. */
const selloDe = (clave, t) => sumaDe(clave + "\n" + sumaDe(clave + "\n" + t) + "\n");
const base64Dir = t => btoa(String.fromCharCode(...M4.codificar(t))).replace(/\//g, "_").replace(/\+/g, "-");
/* vez es un numero de un solo uso: el puente no cumple dos veces la misma orden. Los puentes de antes de la 0.4.4 no lo entienden. */
const azarTermux = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
const ordenTermux = (ruta, suma, vez) => "https://lesvencimos.com/m4-termux/" + claveTermux() + "/" + base64Dir(ruta) + "/" + suma + (vez ? "/" + vez : "");
/* La ultima vez que se mando cada programa: solo vale el resultado de esa. */
const vecesTermux = () => JSON.parse(localStorage.getItem("m4-termux-veces") || "{}");
function apuntaVez(clave) { const v = vecesTermux(); v[clave] = azarTermux(16); localStorage.setItem("m4-termux-veces", JSON.stringify(v)); return v[clave]; }
const leeTexto = async r => { const b = await ALMACEN.leer(r); return b ? b.text() : ""; };

/* La orden que se pega una sola vez en Termux. Comprueba el puente antes de ejecutarlo: esa carpeta la pueden tocar otras aplicaciones. */
async function ordenInstalar(base) {
  const r = await fetch("puente_termux.sh"); if (!r.ok) throw new Error("NO_ESTA");
  const t = await r.text(), ruta = DIR_TERMUX + "/puente_termux.sh";
  await enTurno(() => ALMACEN.escribir(ruta, t));
  return "P=" + entreComillas(base + "/" + ruta) + '; [ -r "$P" ] || termux-setup-storage; until [ -r "$P" ]; do sleep 1; done; cp "$P" ~/.m4_puente && echo "' + sumaDe(t) + '  $HOME/.m4_puente" | sha256sum -c --quiet && bash ~/.m4_puente ' + claveNueva() + " " + entreComillas(base);
}
/* Si Termux tiene puesto este puente, con esta carpeta y con nuestra clave. La primera vez que se ve la nueva, pasa a ser la buena. */
async function puentePuesto(base) {
  const hay = (await leeTexto(DIR_TERMUX + "/puesto.txt")).trim(), vale = c => !!c && hay === selloDe(c, "PUENTE " + PUENTE + "\n" + base);
  const nueva = localStorage.getItem("m4-termux-nueva");
  if (vale(nueva)) { localStorage.setItem("m4-termux", nueva); localStorage.removeItem("m4-termux-nueva"); return true; }
  return vale(claveTermux());
}
/* La version de un puente nuestro de antes, o 0 si no hay. Se puede poner al dia sin pegar nada, porque ya conoce la clave. */
async function puenteViejo(base) {
  const hay = (await leeTexto(DIR_TERMUX + "/puesto.txt")).trim(), c = claveTermux(); if (!hay || !c) return 0;
  if (hay.split(" ")[0] === sumaDe(c).slice(0, 16)) return 1;                          // 0.4.0 y 0.4.1
  for (let n = 3; n < PUENTE; n++) if (hay === selloDe(c, "PUENTE " + n + "\n" + base)) return n;
  return 0;
}
/* Pone el puente al dia como si fuera un programa mas, y luego compila lo que se pida. La clave no pasa por la carpeta. */
async function ordenAlDia(base, version, despues) {
  const r = await fetch("puente_termux.sh"); if (!r.ok) throw new Error("NO_ESTA");
  const lista = "#!/bin/bash\n# Pone al dia el puente del Escritorio M4.\nbash ./puente_termux.sh \"$(cat ~/.m4_clave)\" " + entreComillas(base) + " || exit 1\n" +
    (despues ? "M4_AL_DIA=1 exec bash ~/m4_compilar.sh " + entreComillas(despues.ruta) + " " + despues.suma + " " + despues.vez + "\n" : "am start -n com.lesvencimos.escritorio/.Escritorio > /dev/null 2>&1 < /dev/null || true\n");
  const l = [{ nombre: "puente_termux.sh", datos: new Uint8Array(await r.arrayBuffer()) }, { nombre: "build-apk.sh", datos: M4.codificar(lista) }];
  await dejaParaTermux("puente-m4", l); return ordenTermux(base + "/" + DIR_TERMUX + "/puente-m4", sumaArchivos(l), version < 5 ? "" : azarTermux(16));
}

/* Deja en la carpeta los archivos justos: ni uno de otro montaje. */
async function dejaParaTermux(clave, archivos) {
  const dir = DIR_TERMUX + "/" + clave;
  await enTurno(async () => {
    for (const f of await ALMACEN.listar(dir)) if (!f.dir) await ALMACEN.borrar(f.ruta);
    for (const f of await ALMACEN.listar(dir + ".salida")) if (!f.dir) await ALMACEN.borrar(f.ruta);
    for (const a of archivos) await ALMACEN.escribir(dir + "/" + a.nombre, new Blob([a.datos]));
  });
}
/* Lo que ha salido: null si no hay nada de estos mismos archivos, { dudoso } si no lleva el sello de nuestro Termux. */
async function salidaTermux(clave, suma) {
  const dir = DIR_TERMUX + "/" + clave + ".salida", l = await ALMACEN.listar(dir), hay = n => l.some(f => f.ruta === dir + "/" + n);
  const fin = hay("fin.txt") ? await leeTexto(dir + "/fin.txt") : "";
  const m = /^(PROGRAMA (.+)\nVEZ ([0-9a-f]{32})\nCODIGO (\d+)\nCOMO ([a-z]+)\nSUMA ([0-9a-f]{64})\nSALIDA ([0-9a-f]{64})\nAPK ([0-9a-f]{64}|-) ([\w.-]+))\nSELLO ([0-9a-f]{64})\n$/.exec(fin);
  if (!m || m[6] !== suma) return null;
  const b = hay("salida.txt") ? await ALMACEN.leer(dir + "/salida.txt") : null, datos = b ? new Uint8Array(await b.arrayBuffer()) : new Uint8Array();
  if (!claveTermux() || m[10] !== selloDe(claveTermux(), m[1]) || m[2] !== clave || m[3] !== vecesTermux()[clave] || sumaDe(datos) !== m[7]) return { dudoso: true };
  return { codigo: +m[4], como: m[5], texto: new TextDecoder().decode(datos), apk: m[8] === "-" ? "" : dir + "/" + m[9], sumaApk: m[8] };
}
/* Titulo y frase de un resultado. No dice que hay aplicacion si no la hay. */
function cuentaTermux(x) {
  if (x.dudoso) return ["No me fío de este resultado", "No es de la última vez que lo mandaste, o no lleva el sello de tu Termux. Puede haberlo cambiado otra aplicación. Compila otra vez."];
  if (x.codigo) return [x.como === "nada" || x.como === "varias" ? "No se ha compilado" : "Ha fallado", "Termux ha acabado con el código " + x.codigo + ". Copia lo que dice y pégaselo a la IA que lo escribió."];
  if (x.falloApk) return ["La APK no vale", FALLOS_INSTALAR[x.falloApk] || "No he podido leerla."];
  if (x.apk) return ["Aplicación lista", "Al instalar se comprueba que es la que ha hecho tu Termux."];
  if (x.como === "lista") return ["No ha salido ninguna APK", "Las órdenes han acabado sin dar fallo, pero no han hecho una aplicación."];
  if (x.como === "python") return ["Python bien escrito", "Solo he mirado cómo está escrito. No se ha ejecutado."];
  return ["Compilado", "Ha acabado sin fallos. Lo hecho se queda en Termux."];
}
const FALLOS_INSTALAR = { "!CAMBIADA": "La APK de la carpeta no es la que hizo tu Termux. No la instalo. Compila otra vez.", "!NO_ES_APK": "Han acabado las órdenes, pero Android no entiende la APK que ha salido." };

let miraTermux = null;                                        // al volver de Termux se mira otra vez
document.addEventListener("visibilitychange", () => { if (!document.hidden && miraTermux && miraTermux.v === vuelta) miraTermux.f(); });

PANTALLAS.termux = async (panel, clave, modo, hasta) => {
  const v = vuelta, es = await mensajesM4(), c = M4.cargar(es), info = conDisco() ? await almacenInfo() : null, base = rutaTermux(info); if (v !== vuelta) return;
  $("titulo").textContent = "Termux";
  const p = conDisco(), k = APARATO.llave, r = M4.construir(es, clave, "", modo !== "oficial", hasta ? c.buenos.find(m => m.campo("ID") === hasta) : null);
  if (!clave || r.codigo) { panel.append(crea("p", {}, "Esto no se puede montar. Míralo en Montar.")); return; }
  if (!p || APARATO.tele) { panel.append(crea("p", {}, "Termux es una aplicación de móviles Android. Aquí, saca el programa en ZIP desde Montar.")); return; }
  if (!base) { panel.append(crea("p", {}, info.id ? "Tu carpeta no está en la memoria del teléfono, y Termux no llega a ella. Elige otra en Sistema." : "Hace falta una carpeta del teléfono, para que Termux vea los archivos. Elige una en Sistema. Vuelve aquí después."), crea("div.fila", {}, crea("button.si", { onclick: () => ve("sistema") }, "Ir a Sistema"))); return; }
  const archivos = r.archivos.map(a => ({ nombre: a.nombre, datos: a.datos })), suma = sumaArchivos(archivos), cumple = queCumple(archivos.map(a => a.nombre)), puede = cumple && !cumple.varias, ruta = base + "/" + DIR_TERMUX + "/" + clave;
  const propuesta = [...new Set(r.paginas.map(x => x.mensaje))].some(m => m.campo("ESTADO") !== "APROBADO"), sale = crea("div", { "aria-live": "polite" }), pone = crea("div");
  const manda = intenta(async () => {
    const puesto = await puentePuesto(base), viejo = !puesto && await puenteViejo(base); if (!puesto && !viejo) { avisa("Antes hay que preparar Termux. Es solo una vez."); pinta(true); return; }
    await dejaParaTermux(clave, archivos); const vez = apuntaVez(clave); sale.replaceChildren(crea("p.nota", {}, "Mandado a Termux. Cuando acabe, vuelve aquí."));
    if (p.termux(k, viejo ? await ordenAlDia(base, viejo, { ruta, suma, vez }) : ordenTermux(ruta, suma, vez)) !== "") avisa("No se ha podido abrir Termux. ¿Está instalado?"); });
  const pinta = async abierto => {
    const puesto = await puentePuesto(base), viejo = !puesto && await puenteViejo(base); if (v !== vuelta) return;
    if (puesto) p.termuxOlvida(k);                              // la orden copiada lleva la clave: fuera del portapapeles
    const d = crea("details.hoja", {}, crea("summary", {}, crea("b", {}, puesto ? "Termux está preparado" : viejo ? "Termux se pondrá al día solo" : "Preparar Termux, solo una vez"), crea("span", {}, puesto ? "Toca si necesitas repetirlo" : viejo ? "Lo hace al compilar. No tienes que pegar nada" : "Vale el de Google Play y el de F-Droid")));
    d.append(crea("ol", {}, crea("li", {}, "Toca «Copiar y abrir Termux»."), crea("li", {}, "Mantén el dedo en la pantalla, elige Paste o Pegar y pulsa Intro."), crea("li", {}, "Si Android pide permiso para los archivos, dáselo a Termux y vuelve a él."), crea("li", {}, "Cuando diga «Puente instalado», vuelve aquí.")),
      crea("div.fila", {}, viejo ? crea("button.si", { onclick: intenta(async () => { if (p.termux(k, await ordenAlDia(base, viejo)) !== "") avisa("No se ha podido abrir Termux. ¿Está instalado?"); }) }, "Poner al día ahora") : "",
        crea("button" + (puesto || viejo ? "" : ".si"), { onclick: intenta(async () => { if (!p.termuxCopia(k, await ordenInstalar(base))) throw new Error("NO_COPIA"); avisa(p.termuxAbre(k) ? "Copiado. Ahora pégalo en Termux." : "No encuentro Termux en este aparato."); }) }, "Copiar y abrir Termux")));
    d.open = abierto || !puesto && !viejo; pone.replaceChildren(d);
  };
  const mira = async avisaSiNo => {
    const x = await salidaTermux(clave, suma); if (v !== vuelta) return;
    if (!x) { if (avisaSiNo) avisa("Todavía no hay resultado de estos archivos."); return; }
    if (x.apk && !x.codigo) x.falloApk = p.miraApk(k, x.apk, x.sumaApk);      // antes de decir que esta lista
    const [titulo, frase] = cuentaTermux(x), instala = () => { const r = p.instala(k, x.apk, x.sumaApk); if (r) avisa(FALLOS_INSTALAR[r] || "Android no ha podido abrir el instalador."); };
    sale.replaceChildren(crea("h2.aparte", {}, titulo), crea("p" + (x.dudoso || x.codigo || x.falloApk ? ".mal" : ""), {}, frase),
      crea("div.fila", {}, x.apk && !x.falloApk ? crea("button.si", { onclick: instala }, "Instalar") : "", x.texto ? crea("button", { onclick: intenta(() => copiaTexto(x.texto)) }, "Copiar lo que dice") : ""),
      x.texto ? crea("pre.mensaje", { tabindex: "0" }, x.texto.slice(-20000)) : "");
  };
  const ordenes = archivos.filter(a => esDeOrdenes(a.nombre)).map(a => [a.nombre, M4.decodificar(a.datos)]), avisos = ordenes.flatMap(([n, t]) => paraMirar(t).map(([i, l]) => n + ", línea " + i + ": " + l));
  panel.append(crea("p", {}, clave + (modo === "oficial" ? ", solo lo aprobado" : ", con las propuestas") + ". Termux copia estos archivos y los compila. Si es una aplicación de Android, la primera vez se baja las piezas de Android, 27 MB. Las órdenes que cumple las ha escrito quien hizo el programa: léelas antes."));
  if (propuesta) panel.append(crea("p.mal", {}, "Lleva mensajes que todavía son una propuesta."));
  if (!cumple) panel.append(crea("p.mal", {}, "Aquí no hay nada que Termux sepa compilar: ni una lista de órdenes como build-apk.sh, ni Makefile, .c o .py."));
  else if (cumple.varias) panel.append(crea("p.mal", {}, "Hay varias listas de órdenes y no sé cuál vale: " + cumple.varias.join(", ") + ". Pide que dejen una, o que la buena se llame build-apk.sh."));
  else if (cumple.orden) panel.append(crea("p", {}, "Termux va a cumplir ", crea("b", {}, cumple.orden), "."));
  if (cumple && cumple.sobran && cumple.sobran.length) panel.append(crea("p.mal", {}, "Esto se queda sin " + (cumple.orden ? "cumplir: " : "mirar: ") + cumple.sobran.join(", ") + "."));
  if (avisos.length) panel.append(crea("p", {}, "Mira bien estas líneas. Borran, descargan, instalan o lanzan algo:"), crea("ul.errores", {}, ...avisos.slice(0, 60).map(t => crea("li", {}, t))), avisos.length > 60 ? crea("p.nota", {}, "Y " + (avisos.length - 60) + " más, en las listas de abajo.") : "");
  panel.append(crea("div.fila", {}, !puede ? "" : propuesta || avisos.length ? botonSeguro("Compilar en Termux", "¿Las has leído? Compilar", manda) : crea("button.si", { onclick: manda }, "Compilar en Termux"), crea("button", { onclick: intenta(() => mira(true)) }, "Mirar el resultado")), sale, pone,
    ...ordenes.flatMap(([n, t]) => [crea("h2.aparte", {}, n), crea("pre.mensaje", { tabindex: "0" }, t)]),
    crea("h2.aparte", {}, "Archivos que van"), crea("ul", {}, ...archivos.map(a => crea("li", {}, a.nombre + ", " + a.datos.length.toLocaleString("es-ES", { useGrouping: "always" }) + " bytes"))));
  miraTermux = { v, f: () => { pinta().catch(() => {}); mira().catch(() => {}); } }; await pinta(); await mira();
};
