"use strict";
/* Paginas M4W 0.1: leer, revisar y escribir. Sin pantalla y sin red. El formato esta en FORMATO_M4W.txt (0.1, cerrado) */
const M4W_TIPOS = { TEXTO: [], IMAGEN: ["DIRECCION"], VIDEO: ["DIRECCION"], ENLACE: ["TITULO", "DIRECCION"], PUBLICIDAD: ["TITULO"] };
const M4W_CAMPOS = ["TITULO", "NIVEL", "DIRECCION", "PESO", "ANCHO", "ALTO", "DURACION", "AUTOR", "LICENCIA"];
const M4W_MAX_LETRAS = 500000, M4W_MAX_FICHAS = 500, M4W_MAX_TITULO = 200, M4W_MAX_ANUNCIO = 200;

/* Devuelve "web", "local" o "" si la direccion no vale. */
function m4wDireccion(d) {
  if (/^https:\/\/[^\s|\]]+$/i.test(d)) { try { new URL(d); return "web"; } catch { return ""; } }
  return /^[\p{L}\p{M}\p{N}_-][\p{L}\p{M}\p{N} ._-]{0,80}\.(m4w|txt|jpe?g|png|webp|gif|webm|mp4|ogv)$/iu.test(d) && !d.includes("..") ? "local" : "";
}

function m4wLeer(texto) {
  const errores = [], pagina = { titulo: "", version: "0.1", idioma: "es", resumen: "", fecha: "", origen: "", fichas: [] };
  const mal = (n, aviso) => errores.push({ linea: n, aviso });
  let t = String(texto).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (t.length > M4W_MAX_LETRAS) { mal(1, "La página pasa de " + M4W_MAX_LETRAS + " letras. Se lee solo el principio."); t = t.slice(0, M4W_MAX_LETRAS); }
  const lineas = t.split("\n");
  let i = 0, ficha = null, cuerpo = [], abierta = 0, fin = false, anuncios = 0;
  while (i < lineas.length && !lineas[i].trim()) i++;
  if (!/^=== M4W ===\s*$/.test(lineas[i] || "")) mal(i + 1, "Falta la primera línea: === M4W ==="); else i++;
  const cerrar = () => {
    while (cuerpo.length && !cuerpo[0].trim()) cuerpo.shift();
    while (cuerpo.length && !cuerpo[cuerpo.length - 1].trim()) cuerpo.pop();
    ficha.texto = cuerpo.join("\n");
    if (ficha.tipo === "PUBLICIDAD" && ficha.texto.length > M4W_MAX_ANUNCIO) { mal(abierta, "El anuncio pasa de " + M4W_MAX_ANUNCIO + " letras."); ficha.texto = ficha.texto.slice(0, M4W_MAX_ANUNCIO); }
    if (pagina.fichas.length < M4W_MAX_FICHAS) pagina.fichas.push(ficha); else mal(abierta, "Hay más de " + M4W_MAX_FICHAS + " fichas.");
    ficha = null; cuerpo = [];
  };
  for (; i < lineas.length; i++) {
    const l = lineas[i], n = i + 1;
    if (/^=== FIN_M4W ===\s*$/.test(l)) { fin = true; if (ficha) { mal(abierta, "Esta ficha no se cierra."); cerrar(); } break; }
    const abre = /^\[(F-\d{2,4})\s*\|(.*)\]\s*$/.exec(l), cierra = /^\[\/(F-\d{2,4})\]\s*$/.exec(l);
    if (abre) {
      if (ficha) { mal(abierta, "Esta ficha no se cierra."); cerrar(); }
      const trozos = abre[2].split("|").map(s => s.trim());
      ficha = { tipo: trozos[0].toUpperCase(), campos: {}, texto: "", id: abre[1] }; abierta = n;
      for (const c of trozos.slice(1)) {
        const m = /^([A-Z_]+):\s*(.*)$/.exec(c);
        if (!m) { if (c) mal(n, "No se entiende «" + c.slice(0, 40) + "»."); continue; }
        if (!M4W_CAMPOS.includes(m[1])) { mal(n, "El campo " + m[1] + " no existe."); continue; }
        ficha.campos[m[1]] = m[1] === "TITULO" ? m[2].slice(0, M4W_MAX_TITULO) : m[2];
      }
      if (!M4W_TIPOS[ficha.tipo]) { mal(n, "El tipo " + ficha.tipo + " no se conoce. Se enseña como texto."); ficha.tipo = "TEXTO"; }
      for (const c of M4W_TIPOS[ficha.tipo]) if (!ficha.campos[c]) mal(n, "A la ficha " + ficha.id + " le falta " + c + ".");
      if (ficha.campos.DIRECCION && !m4wDireccion(ficha.campos.DIRECCION)) { mal(n, "La dirección de " + ficha.id + " no vale. Tiene que empezar por https:// o ser un archivo de aquí."); delete ficha.campos.DIRECCION; }
      for (const c of ["PESO", "ANCHO", "ALTO", "DURACION"]) if (c in ficha.campos && !/^\d{1,12}$/.test(ficha.campos[c])) { mal(n, c + " tiene que ser un número entero."); delete ficha.campos[c]; }
      if ("NIVEL" in ficha.campos && !/^[123]$/.test(ficha.campos.NIVEL)) { mal(n, "NIVEL tiene que ser 1, 2 o 3."); delete ficha.campos.NIVEL; }
      if (ficha.tipo === "PUBLICIDAD" && ++anuncios > 1) mal(n, "Solo puede haber un hueco de publicidad. Vale el primero.");
      if (ficha.tipo === "PUBLICIDAD" && pagina.origen) mal(n, "Una página sacada de otra web no puede llevar publicidad. Se quita.");
    } else if (cierra) {
      if (!ficha) mal(n, "Se cierra " + cierra[1] + " sin haberla abierto.");
      else { if (cierra[1] !== ficha.id) mal(n, "Se cierra " + cierra[1] + " y la abierta es " + ficha.id + "."); cerrar(); }
    } else if (ficha) cuerpo.push(/^\\(\[|===|\\)/.test(l) ? l.slice(1) : l);
    else if (l.trim()) {
      const m = /^(TITULO|VERSION|IDIOMA|RESUMEN|FECHA|ORIGEN):\s*(.*)$/.exec(l);
      if (!m || pagina.fichas.length) mal(n, "Este texto está fuera de una ficha.");
      else if (m[1] === "ORIGEN" && m4wDireccion(m[2].trim()) !== "web") mal(n, "ORIGEN tiene que empezar por https://");
      else pagina[m[1].toLowerCase()] = m[2].trim().slice(0, m[1] === "TITULO" ? M4W_MAX_TITULO : 1000);
    }
  }
  if (ficha) { mal(abierta, "Esta ficha no se cierra."); cerrar(); }
  if (!fin) mal(lineas.length, "Falta la última línea: === FIN_M4W ===");
  if (!pagina.titulo) mal(1, "Falta el TITULO de la página.");
  pagina.fichas = pagina.fichas.filter(f => f.tipo !== "PUBLICIDAD" || !pagina.origen && f === pagina.fichas.find(g => g.tipo === "PUBLICIDAD"));
  return { pagina, errores };
}

function m4wEscribir(p) {
  const linea = s => String(s == null ? "" : s).replace(/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
  const valor = s => linea(s).replace(/\|/g, "-").replace(/\]/g, ")");
  const o = ["=== M4W ===", "TITULO: " + linea(p.titulo).slice(0, M4W_MAX_TITULO), "VERSION: 0.1", "IDIOMA: " + (linea(p.idioma) || "es")];
  if (p.resumen) o.push("RESUMEN: " + linea(p.resumen));
  if (p.fecha) o.push("FECHA: " + linea(p.fecha));
  if (p.origen) o.push("ORIGEN: " + linea(p.origen));
  const anuncio = p.origen ? null : p.fichas.find(f => f.tipo === "PUBLICIDAD");      // uno como mucho, y ninguno en lo ajeno
  p.fichas.filter(f => f.tipo !== "PUBLICIDAD" || f === anuncio).forEach((f, i) => {
    const id = "F-" + String(i + 1).padStart(2, "0");
    const campos = M4W_CAMPOS.filter(c => f.campos[c] !== undefined && f.campos[c] !== "").map(c =>
      " | " + c + ": " + (c === "DIRECCION" ? linea(f.campos[c]).replace(/\|/g, "%7C").replace(/\]/g, "%5D") : valor(f.campos[c])));
    o.push("[" + id + " | " + f.tipo + campos.join("") + "]");
    if (f.texto) o.push(f.texto.replace(/\r\n?/g, "\n").split("\n").map(l => /^(\[|===|\\)/.test(l) ? "\\" + l : l).join("\n"));
    o.push("[/" + id + "]");
  });
  return o.join("\n") + "\n=== FIN_M4W ===\n";
}
