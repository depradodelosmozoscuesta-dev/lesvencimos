"use strict";
/* Buscador en archivos guardados del Escritorio M4. Sin pantalla y sin red. Contrato: PLAN_ENTORNO_M4.txt (G3). */
function buscarM4w(archivos, palabras) {
  const MAX_TROZO = 120, MAX_HITS_POR_PALABRA = 24;
  if (!Array.isArray(archivos) || typeof palabras !== "string") return [];

  /* Junta primero con NFC (por si la ene viene partida en dos signos), protege ene/ENE y quita tildes. */
  const normSimple = s => String(s || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/\u00f1/g, "\uE000")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\uE000/g, "\u00f1");

  const frase = normSimple(palabras).replace(/\s+/g, " ").trim();
  if (!frase) return [];
  const terminos = [];
  for (const w of frase.split(" ")) if (w && !terminos.includes(w)) terminos.push(w);
  if (!terminos.length) return [];

  /* Normaliza guardando la posicion real en el texto original, sin romper tildes partidas ni pares UTF-16. */
  const normConMapa = s => {
    let norm = "";
    const ini = [], fin = [];
    for (let i = 0; i < s.length; ) {
      let j = i + 1;
      const c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && j < s.length) {
        const c2 = s.charCodeAt(j);
        if (c2 >= 0xDC00 && c2 <= 0xDFFF) j++;
      }
      while (j < s.length) {
        const m = s.charCodeAt(j);
        if (m >= 0x0300 && m <= 0x036F) j++;
        else break;
      }
      const tr = normSimple(s.slice(i, j));
      for (let k = 0; k < tr.length; k++) {
        norm += tr[k];
        ini.push(i);
        fin.push(j);
      }
      i = j;
    }
    return { norm, ini, fin };
  };

  const esPalabra = ch => !!ch && /[\p{L}\p{N}]/u.test(ch);
  const borde = (s, pos, len) => !esPalabra(s[pos - 1]) && !esPalabra(s[pos + len]);

  const buscarHits = (s, w) => {
    const out = [];
    if (!s || !w) return out;
    let desde = 0;
    while (out.length < MAX_HITS_POR_PALABRA) {
      const p = s.indexOf(w, desde);
      if (p < 0) break;
      out.push(p);
      desde = p + Math.max(1, w.length);
    }
    return out;
  };

  const recortaInicio = s => {
    if (s.length <= MAX_TROZO) return s;
    const base = s.slice(0, MAX_TROZO - 1);
    const esp = base.lastIndexOf(" ");
    return (esp > MAX_TROZO * 0.6 ? base.slice(0, esp) : base).trimEnd() + "\u2026";
  };

  const extraeTrozo = (orig, mapa, nIni, nFin) => {
    if (!orig) return "";
    if (orig.length <= MAX_TROZO) return orig;
    const oIni = mapa.ini[nIni] !== undefined ? mapa.ini[nIni] : 0;
    const oFin = mapa.fin[nFin - 1] !== undefined ? mapa.fin[nFin - 1] : Math.min(orig.length, oIni + 1);
    let a = Math.max(0, oIni - 32);
    let tieneAntes = a > 0;
    let cupo = MAX_TROZO - (tieneAntes ? 1 : 0);
    let b = Math.min(orig.length, a + cupo);
    let tieneDespues = b < orig.length;
    if (tieneDespues) {
      cupo -= 1;
      b = Math.min(orig.length, a + cupo);
    }
    if (b === orig.length && a > 0) {
      a = Math.max(0, orig.length - (MAX_TROZO - 1));
      tieneAntes = a > 0;
      if (!tieneAntes) a = 0;
    }
    if (tieneAntes) {
      const esp = orig.indexOf(" ", a);
      if (esp > a && esp - a <= 14 && esp + 1 <= oIni) a = esp + 1;
    }
    if (tieneDespues) {
      const esp = orig.lastIndexOf(" ", b);
      if (esp >= oFin && b - esp <= 14) b = esp;
    }
    if (/[\uDC00-\uDFFF]/.test(orig[a] || "")) a++;            // no cortar un emoji por la mitad
    if (/[\uD800-\uDBFF]/.test(orig[b - 1] || "")) b--;
    let trozo = (tieneAntes ? "\u2026" : "") + orig.slice(a, b).trim() + (tieneDespues ? "\u2026" : "");
    if (trozo.length > MAX_TROZO) trozo = trozo.slice(0, MAX_TROZO - 1).trimEnd() + "\u2026";
    return trozo;
  };

  const resultados = [];

  for (let idx = 0; idx < archivos.length; idx++) {
    const a = archivos[idx];
    if (!a || a.id === undefined || a.id === null) continue;
    const nombreLimpio = String(a.nombre || "").replace(/[\s\u00A0]+/g, " ").trim();
    const textoBruto = String(a.texto || "");
    const textoLimpio = textoBruto.replace(/[\s\u00A0]+/g, " ").trim();

    const mNom = normConMapa(nombreLimpio);
    const mTxt = normConMapa(textoLimpio);

    let cumple = true;
    const hitsNom = [], hitsTxt = [];
    for (const w of terminos) {
      const hn = buscarHits(mNom.norm, w);
      const ht = buscarHits(mTxt.norm, w);
      if (!hn.length && !ht.length) { cumple = false; break; }
      hitsNom.push(hn);
      hitsTxt.push(ht);
    }
    if (!cumple) continue;

    let puntos = 0;
    for (let i = 0; i < terminos.length; i++) {
      const w = terminos[i], hn = hitsNom[i], ht = hitsTxt[i];
      if (hn.length) {
        puntos += 30;
        if (hn.some(p => borde(mNom.norm, p, w.length))) puntos += 10;
      }
      if (ht.length) {
        puntos += 10 + Math.min(5, ht.length - 1) * 4;
        if (ht.some(p => borde(mTxt.norm, p, w.length))) puntos += 8;
      }
    }

    if (terminos.length > 1) {
      if (mNom.norm.includes(frase)) puntos += 50;
      if (mTxt.norm.includes(frase)) puntos += 25;
    }

    const cab = textoBruto.replace(/^\uFEFF/, "").slice(0, 600).split(/^\[F-/m)[0];
    if (/^=== M4W ===/m.test(cab)) {
      const mTit = /^TITULO:\s*(.+)$/m.exec(cab);
      if (mTit) {
        const titNorm = normSimple(mTit[1]);
        for (const w of terminos) if (titNorm.includes(w)) puntos += 15;
      }
    }

    /* Elegir el mejor punto del texto para el trozo y dar punto extra si las palabras salen cerca. */
    let mejorIni = -1, mejorFin = -1, mejorCerca = 0;
    const posFrase = terminos.length > 1 ? mTxt.norm.indexOf(frase) : -1;
    if (posFrase >= 0) {
      mejorIni = posFrase;
      mejorFin = posFrase + frase.length;
      mejorCerca = terminos.length;
    } else {
      for (let i = 0; i < terminos.length; i++) {
        for (const p of hitsTxt[i]) {
          let distintos = 0;
          for (let j = 0; j < terminos.length; j++) {
            if (hitsTxt[j].some(q => q >= p - 40 && q <= p + 80)) distintos++;
          }
          if (distintos > mejorCerca || (distintos === mejorCerca && (mejorIni < 0 || p < mejorIni))) {
            mejorCerca = distintos;
            mejorIni = p;
            mejorFin = p + terminos[i].length;
          }
        }
      }
    }
    if (terminos.length > 1 && mejorCerca === terminos.length) puntos += 15;

    const trozo = mejorIni >= 0
      ? extraeTrozo(textoLimpio, mTxt, mejorIni, mejorFin)
      : recortaInicio(textoLimpio || nombreLimpio);

    resultados.push({ id: a.id, puntos, trozo, _orden: idx });
  }

  resultados.sort((x, y) => y.puntos - x.puntos || x._orden - y._orden);
  return resultados.map(({ id, puntos, trozo }) => ({ id, puntos, trozo }));
}
