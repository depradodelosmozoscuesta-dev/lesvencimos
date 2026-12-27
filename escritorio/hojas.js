/*
 * Lector M4 para iPhone - hojas.js: convierte las piezas montadas en hojas para leer. Por delante va
 * el codigo con el numero de linea del archivo final; por detras, la explicacion de esa pieza.
 * Mismas reglas que HojasM4.java. No toca la pantalla. Codigo propio de dominio publico (CC0).
 */
(function (M4) {
'use strict';
var FICHA = ['VARIABLES:', 'CONSTANTES:', 'RELACIONES:', 'ZONA_ESTRUCTURA:', 'CAMBIO:', 'PLANTILLA:', 'ADVERTENCIAS:', 'CONTRATO:'];
var E_NN = /^\[E-[0-9]+\][ \t\n\x0B\f\r]*/;
var QUE_HACE = /QUE_HACE:[ \t\n\x0B\f\r]*([^|\n]*[^|\n \t\x0B\f\r])/;
var LINEA_V3 = /^\[E-[0-9]+\][ \t\n\x0B\f\r]*C-([0-9]+)[ \t\n\x0B\f\r]*\|[ \t\n\x0B\f\r]*([^|\n]*[^|\n \t\x0B\f\r])[ \t\n\x0B\f\r]*\|/;
/** String.trim() de Java: quita todo lo que sea menor o igual que el espacio. */
function trim(s) { return s.replace(/^[\0- ]+/, '').replace(/[\0- ]+$/, ''); }
function normal(n) { return n.replace(/^0+(?=.)/, ''); }
function letra(c) { return /[\p{L}\p{Nd}_-]/u.test(c); }

/** El texto nombra el archivo, y no como trozo de otro nombre ("a.c" no esta en "data.c"). */
function nombra(t, a) {
    for (var i = t.indexOf(a); i >= 0; i = t.indexOf(a, i + 1)) {
        var f = i + a.length, x = i ? t.charAt(i - 1) : ' ', d = t.charAt(f) || ' ', d2 = t.charAt(f + 1) || ' ';
        if (!letra(x) && x !== '.' && !letra(d) && !(d === '.' && letra(d2))) return true;
    }
    return false;
}

function parrafos(expl) {
    var r = [];
    expl.forEach(function (l) {
        if (E_NN.test(l) || !r.length) r.push(trim(l)); else r[r.length - 1] += '\n' + trim(l);
    });
    return r.map(function (t) {
        var ps = Array.from(t.matchAll(/C-([0-9]+)(?![0-9])/g)), sin = t.replace(E_NN, '');
        return {
            texto: t, piezas: ps.map(function (m) { return normal(m[1]); }), fin: ps.length ? ps[0].index + ps[0][0].length : -1,
            ficha: FICHA.some(function (p) { return sin.startsWith(p); }), prueba: /^PRUEBAS?:/.test(sin)
        };
    });
}

/**
 * Un parrafo habla de una pieza si es su linea "C-NNN | archivo | QUE_HACE", si es una linea de su
 * ficha (la primera C-NNN que nombra, con su archivo si lo dice) o si es una nota que la nombra.
 */
function hablaDe(p, num, archivo, archivos) {
    var m = LINEA_V3.exec(p.texto);
    if (m) return normal(m[1]) === num && m[2] === archivo;
    if (p.ficha) {
        if (p.piezas[0] !== num) return false;
        var resto = p.texto.substring(p.fin).replace(/^[ \t(|:[]+/, ''), suyo = null;
        archivos.forEach(function (a) {
            if (resto.startsWith(a) && nombra(resto.substring(0, a.length + 2), a) && (suyo === null || a.length > suyo.length)) suyo = a;
        });
        return suyo === null || suyo === archivo;
    }
    if (p.piezas.indexOf(num) < 0) return false;
    var nombrados = archivos.filter(function (a) { return nombra(p.texto, a); });
    return !nombrados.length || nombrados.indexOf(archivo) >= 0;
}

/** Hojas de un montaje (paginas de M4.construir), con porHoja lineas de codigo como mucho en cada una. */
M4.hojas = function (paginas, porHoja) {
    var r = [], anterior = null, linea = 0;
    paginas.forEach(function (pg) {
        if (pg.archivo !== anterior) { anterior = pg.archivo; linea = 0; }
        var num = String(pg.pieza.num), id = pg.mensaje.campo('ID'), notas = [], ficha = [], qh = null;
        var archivos = Array.from(new Set(pg.mensaje.piezas.map(function (z) { return z.archivo; })));
        parrafos(pg.mensaje.explicacion).forEach(function (p) {
            if (!hablaDe(p, num, pg.archivo, archivos)) return;
            var q = QUE_HACE.exec(p.texto);
            if (q && qh === null) qh = q[1]; else (p.ficha ? ficha : notas).push(p.texto);
        });
        var ls = pg.pieza.texto.split('\n'), total = Math.ceil(ls.length / porHoja), ancho = String(linea + ls.length).length;
        for (var h = 0; h < total; h++) {
            var desde = h * porHoja, trozo = ls.slice(desde, desde + porHoja);
            r.push({
                archivo: pg.archivo, titulo: pg.archivo + ' · C-' + M4.c03(pg.pieza.num),
                detalle: 'v' + pg.pieza.version + ' · ' + id + ' · ' + pg.mensaje.campo('ESTADO') +
                    (total > 1 ? ' · hoja ' + (h + 1) + ' de ' + total : ''),
                aprobado: pg.mensaje.campo('ESTADO') === 'APROBADO', queHace: qh,
                notas: h ? [] : notas, ficha: h ? [] : ficha, pieza: pg.pieza,
                primeraLinea: linea + desde + 1, ultimaLinea: linea + desde + trozo.length,
                codigo: trozo.map(function (l, i) { return String(linea + desde + i + 1).padStart(ancho) + '  ' + l; }).join('\n')
            });
        }
        linea += ls.length;
    });
    return r;
};

/** Explicacion general de los mensajes que aportan piezas: [{titulo, textos}]. */
M4.generales = function (paginas) {
    var vistos = new Set(), r = [];
    paginas.forEach(function (pg) {
        var id = pg.mensaje.campo('ID');
        if (vistos.has(id)) return;
        vistos.add(id);
        var t = parrafos(pg.mensaje.explicacion).filter(function (p) { return !p.piezas.length || p.prueba; });
        if (t.length) r.push({ titulo: id + ' · ' + pg.mensaje.campo('ASUNTO'), textos: t.map(function (p) { return p.texto; }) });
    });
    return r;
};
})(typeof module !== 'undefined' && module.exports ? require('./nucleo.js') : window.M4);

// ---- nombres, pegar un mensaje, aprobar y ZIP
(function (M4) {
'use strict';
/** Nombre corto: AAMMDD-NN-X-Proyecto.m4; X es C, G, K o J, y para los demas nombres su prefijo (AND, PAB...) */
M4.nombreCorto = function (m) {
    var de = { CLAUDE: 'C', GEMINI: 'G', GROK_BOT: 'K', JORGE: 'J' }[m.campo('DE')] || (M4.RE_ID.exec(m.campo('ID')) || [])[1] || M4.prefijoDe(m.campo('DE'));
    var n = m.campo('ID').replace(/[^0-9]/g, '').padStart(2, '0').slice(-2), f = m.campo('FECHA');
    var p = m.campo('PROYECTO').normalize('NFD').replace(/\p{M}+/gu, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map(function (x) {
        return x.charAt(0).toUpperCase() + (x === x.toUpperCase() ? x.substring(1).toLowerCase() : x.substring(1));
    }).join('').substring(0, 24) || 'M4';
    return f.substring(2, 4) + f.substring(5, 7) + f.substring(8, 10) + '-' + n + '-' + de + '-' + p + '.m4';
};

/**
 * Saca los mensajes M4 de un texto pegado (la respuesta entera de una IA): cada trozo que va de la
 * linea ENCABEZADO a la linea FIN_MENSAJE. Lo de fuera se tira. [] si no hay ninguno completo.
 */
M4.extraer = function (texto) {
    var r = [], ini = -1, ls = texto.replace(/\r\n?/g, '\n').split('\n');
    ls.forEach(function (l, i) {
        var s = M4.strip(l);
        if (s === M4.BLOQUES[0]) ini = i;
        else if (s === M4.BLOQUES[3] && ini >= 0) { r.push(ls.slice(ini, i + 1).join('\n') + '\n'); ini = -1; }
    });
    return r;
};

/** Copia aprobada: cambia solo la linea ESTADO del encabezado. Lanza un error si la huella no es la misma. */
M4.aprobar = function (datos) {
    var t = M4.decodificar(datos), ls = t.split('\n'), fin = ls.map(M4.strip).indexOf(M4.BLOQUES[1]), hechas = 0;
    for (var i = 0; i < fin; i++) if (M4.RE_ESTADO.test(ls[i])) { ls[i] = 'ESTADO: APROBADO'; hechas++; }
    var n = ls.join('\n');
    if (hechas !== 1 || M4.hashTexto(n) !== M4.hashTexto(t)) throw new Error('la copia aprobada no sale igual al original');
    return M4.codificar(n);
};
M4.nombreDef = function (n) { return n.replace(/(_DEF)?\.m4$/i, '_DEF.m4'); };

function crc32(d) {
    var c = -1;
    for (var i = 0; i < d.length; i++) {
        c ^= d[i];
        for (var k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0);
    }
    return ~c >>> 0;
}

/** ZIP sin comprimir con archivos [{nombre, datos}] y nombres en UTF-8. */
M4.zip = function (archivos, fecha) {
    var partes = [], central = [], pos = 0, ahora = fecha || new Date();
    var hora = ahora.getHours() << 11 | ahora.getMinutes() << 5 | ahora.getSeconds() >> 1;
    var dia = ahora.getFullYear() - 1980 << 9 | ahora.getMonth() + 1 << 5 | ahora.getDate();
    archivos.forEach(function (a) {
        var n = M4.codificar(a.nombre), comun = new DataView(new ArrayBuffer(26));
        [[0, 20], [2, 0x0800], [4, 0], [6, hora], [8, dia]].forEach(function (x) { comun.setUint16(x[0], x[1], true); });
        comun.setUint32(10, crc32(a.datos), true);
        comun.setUint32(14, a.datos.length, true);
        comun.setUint32(18, a.datos.length, true);
        comun.setUint16(22, n.length, true);
        comun = new Uint8Array(comun.buffer);
        var c = new DataView(new ArrayBuffer(16));
        c.setUint32(12, pos, true);
        partes.push(new Uint8Array([80, 75, 3, 4]), comun, n, a.datos);
        central.push(new Uint8Array([80, 75, 1, 2, 20, 0]), comun, new Uint8Array(c.buffer).subarray(2), n);
        pos += 30 + n.length + a.datos.length;
    });
    var tam = central.reduce(function (s, x) { return s + x.length; }, 0), f = new DataView(new ArrayBuffer(22));
    f.setUint32(0, 0x06054b50, true);
    f.setUint16(8, archivos.length, true);
    f.setUint16(10, archivos.length, true);
    f.setUint32(12, tam, true);
    f.setUint32(16, pos, true);
    var todo = partes.concat(central, [new Uint8Array(f.buffer)]), r = new Uint8Array(pos + tam + 22), o = 0;
    todo.forEach(function (x) { r.set(x, o); o += x.length; });
    return r;
};
})(typeof module !== 'undefined' && module.exports ? require('./nucleo.js') : window.M4);
