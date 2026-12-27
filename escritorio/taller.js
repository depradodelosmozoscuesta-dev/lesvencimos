/*
 * Taller M4 - taller.js: escribir mensajes M4 desde el aparato. Dos cosas:
 *   M4.importar  convierte un archivo de codigo en un mensaje M4 por piezas (igual que TroceadorM4.java)
 *   M4.editar    guarda una pieza cambiada a mano como mensaje nuevo firmado (igual que VarianteM4.java)
 * Va despues de nucleo.js y hojas.js. No toca la pantalla, ni guarda nada, ni usa internet.
 * Funciona en el navegador (window.M4) y en Node (module.exports), para poder probarlo.
 * Codigo propio de dominio publico (CC0).
 */

// ---- quien firma y cuando
(function (M4) {
'use strict';
/** ['2026-12-27', '03:10 CET'] en hora de Madrid (CEST en verano). ms = Date.now(). */
M4.ahoraMadrid = function (ms) {
    var p = {};
    ms = Math.floor(ms / 1000) * 1000;
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit',
        day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms))
        .forEach(function (x) { p[x.type] = x.value; });
    var alli = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return [p.year + '-' + p.month + '-' + p.day, p.hour + ':' + p.minute + (alli - ms > 3600000 ? ' CEST' : ' CET')];
};

/** Lo que alguien escribe como nombre, listo para DE: " Andrés Gil " da ANDRES_GIL. */
M4.nombreParaFirmar = function (s) {
    return s.normalize('NFD').replace(/\p{M}+/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
};

/** Siguiente ID libre de quien firma, mirando los mensajes que ya hay (M4.cargar(...).buenos). */
M4.siguienteId = function (nombre, mensajes) {
    var pre = M4.prefijoLibre(nombre, mensajes), ini = 'M-' + pre + '-', max = 0n;
    if (!pre) return null;
    mensajes.forEach(function (m) {
        var id = m.campo('ID');
        if (id.indexOf(ini) === 0 && M4.numId(id) > max) max = M4.numId(id);
    });
    return ini + String(max + 1n).padStart(4, '0');
};
})(typeof module !== 'undefined' && module.exports ? (module.exports = require('./nucleo.js')) : window.M4);

// ---- editar una pieza
(function (M4) {
'use strict';
function recorta(s) { return s.replace(/^[\0- ]+/, '').replace(/[\0- ]+$/, ''); }

/** Texto en una sola linea y sin barras (la barra separa los campos de la explicacion). */
function unaLinea(s) {
    return recorta((s || '').replace(/[\r\n\t]/g, ' ').replace(/\|/g, '/')).replace(/ {2,}/g, ' ');
}

/** Primera linea (desde 1) que el ensamblador tomaria por una marca M4; 0 si no hay. */
M4.lineaProhibida = function (codigo) {
    return codigo.split('\n').findIndex(function (l) {
        var s = M4.strip(l);
        return M4.RE_APERTURA.test(s) || M4.RE_CIERRE.test(s) || M4.BLOQUES.indexOf(s) >= 0;
    }) + 1;
};

/**
 * d = {id, de, mensaje, pieza, codigo, queHace, nota, cuando, lugar}: mensaje y pieza son los que se ven ahora, codigo
 * es la pieza entera cambiada, para es a quien va, mensajes son todos los que hay (para la VERSION), cuando es Date.now() y lugar, desde donde se edita ("el Escritorio M4").
 * Devuelve {error} si no se puede, o {m4 (bytes), nombre, version, avisos}.
 */
M4.editar = function (d) {
    var r = { avisos: [] }, z = d.pieza, lugar = d.lugar || 'el Lector M4', resp = d.mensaje.campo('ID');
    var codigo = (d.codigo || '').replace(/\r\n?/g, '\n'), mal = M4.lineaProhibida(codigo);
    if (!recorta(codigo)) {
        r.error = 'El código está vacío. Para quitar una pieza hace falta ACCION: ELIMINAR, y eso todavía no se hace desde ' +
            (d.lugar || 'el Lector') + '.';
    } else if (codigo === z.texto) r.error = 'No has cambiado nada en el código.';
    else if (mal) {
        r.error = 'La línea ' + mal + ' del código parece una marca del sistema M4 (=== … === o [C-…]) y rompería el mensaje. ' +
            'Ponle algo delante, por ejemplo // o #.';
    }
    if (r.error) return r;
    var n = codigo.split('\n').length, letras = Array.from(codigo).length;
    if (n > 180) r.avisos.push('La pieza tiene ' + n + ' líneas: el estándar v3 pide como mucho 180.');
    if (letras > 9000) r.avisos.push('La pieza tiene ' + letras + ' caracteres: el estándar v3 pide como mucho 9.000.');
    var nota = unaLinea(d.nota), c3 = M4.c03(z.num), fh = M4.ahoraMadrid(d.cuando);
    if (!nota) {
        nota = 'Cambio hecho a mano en ' + lugar;
        r.avisos.push('No has escrito qué quieres cambiar: he puesto «' + nota + '».');
    }
    r.version = z.version;
    (d.mensajes || []).forEach(function (m) {               // si se cambia una hoja vieja, la VERSION sigue a la mas alta que haya
        if (m.campo('CLAVE_PROGRAMA') !== d.mensaje.campo('CLAVE_PROGRAMA')) return;
        m.piezas.forEach(function (p) { if (p.archivo === z.archivo && p.num === z.num && p.version > r.version) r.version = p.version; });
    });
    r.version += 1n;
    var datos = M4.codificar(['=== ENCABEZADO ===', 'ID: ' + d.id, 'RESPONDE_A: ' + resp, 'PROYECTO: ' + d.mensaje.campo('PROYECTO'),
        'CLAVE_PROGRAMA: ' + d.mensaje.campo('CLAVE_PROGRAMA'), 'DE: ' + d.de, 'PARA: ' + (d.para || 'TODOS'), 'FECHA: ' + fh[0],
        'HORA: ' + fh[1], 'ORIGEN: INICIATIVA_PROPIA', 'ESTADO: PROPUESTA',
        'ASUNTO: Variante de C-' + c3 + ' (' + z.archivo + '): ' + M4.corta(nota, 90), '=== EXPLICACION ===', '[E-01] RESUMEN: ' + nota,
        '[E-02] C-' + c3 + ' | ' + z.archivo + ' | QUE_HACE: ' + (unaLinea(d.queHace) || '(sin explicar)') +
            ' | ACCION: REEMPLAZAR | MOTIVO: ' + nota,
        '[E-03] CAMBIO: TIPO_CAMBIO=AVANZAR | BASE_VALIDA=' + resp + ' | ANTES=version ' + z.version + ' de ' + resp +
            ' | DESPUES=version ' + r.version + ', cambiada a mano en ' + lugar + ' | RESULTADO=SIN PROBAR',
        '[E-04] PRUEBA: SIN PROBAR (cambio escrito a mano en ' + (d.lugar || 'el Lector M4 del movil') + ', sin compilar ni ejecutar)',
        '=== CODIGO ===', '[C-' + c3 + ' | ARCHIVO: ' + z.archivo + ' | VERSION: ' + r.version + ' | ACCION: REEMPLAZAR]', codigo,
        '[/C-' + c3 + ']', '=== FIN_MENSAJE ===', ''].join('\n'));
    var l = M4.leer({ ruta: 'nuevo.m4', datos: datos });
    if (l.errores.length) r.error = 'El mensaje no sale bien: ' + l.errores[0];
    else if (l.mensaje.piezas.length !== 1 || l.mensaje.piezas[0].texto !== codigo) {
        r.error = 'El código no se guardaría igual que lo has escrito (fallo del programa).';
    } else { r.m4 = datos; r.nombre = M4.nombreCorto(l.mensaje); }
    return r;
};
})(typeof module !== 'undefined' && module.exports ? (require('./hojas.js'), module.exports) : window.M4);

// ---- partir el codigo en trozos con sentido
(function (M4) {
'use strict';
var S = '[\\t\\n\\x0B\\f\\r\\x1C-\\x1F \\x85\\p{Zs}\\u2028\\u2029]', W = '[\\p{L}\\p{N}_]', ANTES = '(?<!' + W + ')', ID = '([A-Za-z_][A-Za-z0-9_]*)';
function re(t) { return new RegExp(t, 'u'); }
var TIPO_INICIO = re('^(typedef' + S + '+)?(struct|enum|union)(?!' + W + ')'), TIPO_NOMBRE = re(ANTES + ID + S + '*;' + S + '*$');
var FUNCION = re(ANTES + ID + S + '*\\([^;\\{\\}]*\\)' + S + '*\\{'), VARIABLE = re(ANTES + ID + S + '*(\\[[^\\]]*\\])?' + S + '*(=|;)');
var TYPEDEF_INT = re('^typedef' + S + '+u?int\\p{Nd}+_t' + S + '+' + W + '+' + S + '*;$');
var PY_DEF = re('^(?:async' + S + '+def|def|class)' + S + '+' + ID), FIN_LINEA = /[\n\r\x0B\f\x1C-\x1E\x85\u2028\u2029]/;
function empieza(s, ps) { return ps.some(function (p) { return s.indexOf(p) === 0; }); }
function contar(s, x) { return s.split(x).length - 1; }
function prefijo(n) { return n.split('_')[0]; }
function unidad(a, b, clase, nombre, pref) { return { a: a, b: b, clase: clase, nombre: nombre, pref: pref }; }

/** c, py, brace (otros lenguajes con llaves) o generic, por la terminacion del nombre. */
M4.lenguaje = function (nombre) {
    var m = /^\.*[^.].*(\.[^.]*)$/s.exec(M4.basename(nombre)), e = m ? m[1].toLowerCase() : '';
    if (['.c', '.h', '.cpp', '.hpp', '.cc', '.cxx'].indexOf(e) >= 0) return 'c';
    if (e === '.py') return 'py';
    return ['.java', '.js', '.ts', '.go', '.rs', '.cs'].indexOf(e) >= 0 ? 'brace' : 'generic';
};

/** La linea sin cadenas ni comentarios, para contar llaves. en.bloque: dentro de un comentario largo. */
function limpiar(l, en) {
    var r = '', i = 0, cadena = '';
    while (i < l.length) {
        var c = l[i], par = l.substr(i, 2);
        if (en.bloque) { if (par === '*/') { en.bloque = false; i += 2; } else i++; continue; }
        if (cadena) { if (c === '\\' && i + 1 < l.length) i += 2; else { if (c === cadena) cadena = ''; i++; } continue; }
        if (par === '/*') { en.bloque = true; i += 2; continue; }
        if (par === '//') break;
        if (c === '"' || c === "'") cadena = c; else r += c;
        i++;
    }
    return r;
}

function unidadC(ls, a, b) {
    var t = M4.strip(M4.strip(ls.slice(a, b).join('\n')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')), m;
    if (!t) return unidad(a, b, 'comentario', 'comentarios', 'comentarios');
    var p = M4.strip(t.split(FIN_LINEA)[0]);
    if (empieza(p, ['#include'])) return unidad(a, b, 'include', 'inclusiones', '__cab__');
    if (empieza(p, ['#define', '#ifndef', '#ifdef', '#if', '#endif', '#pragma', '#undef'])) return unidad(a, b, 'macro', 'macros', 'macros');
    if (TIPO_INICIO.test(p) || empieza(p, ['typedef '])) {
        m = TIPO_NOMBRE.exec(t);
        return unidad(a, b, 'tipo', m ? m[1] : 'tipos', m ? m[1] : 'tipos');
    }
    if ((m = FUNCION.exec(t))) return unidad(a, b, 'func', m[1], prefijo(m[1]));
    if ((m = VARIABLE.exec(p))) return unidad(a, b, 'var', m[1], prefijo(m[1]));
    return unidad(a, b, 'otro', 'bloque', 'bloque');
}

function dividirC(ls) {
    var us = [], i = 0, en = { bloque: false }, hondo = 0, ini = 0;
    for (; i < ls.length && i < 80; i++) {
        var s = M4.strip(ls[i]), sig = { bloque: en.bloque };
        limpiar(ls[i], sig);
        if (s && !en.bloque && !TYPEDEF_INT.test(s) && !empieza(s, ['#include', '#define _', '#ifndef _', '#ifdef _', '#endif', '//',
            '/*', '*', 'package ', 'import '])) break;
        en = sig;
    }
    if (i > 0) { us.push(unidad(0, i, 'cabecera', 'Cabecera e inclusiones', '__cab__')); ini = i; }
    while (i < ls.length) {
        var l = limpiar(ls[i], en), antes = hondo, t = M4.strip(ls[i]);
        hondo = Math.max(0, hondo + contar(l, '{') - contar(l, '}'));
        var fin = !en.bloque && hondo === 0 && (antes > 0 || t.slice(-1) === ';' || t[0] === '#' || (!t && i > ini));
        i++;
        if (fin) { us.push(unidadC(ls, ini, i)); ini = i; }
    }
    if (ini < ls.length) us.push(unidadC(ls, ini, ls.length));
    return us;
}

function unidadPy(ls, a, b) {
    for (var k = a; k < b; k++) {
        var s = M4.strip(ls[k]), m = PY_DEF.exec(s);
        if (m) return unidad(a, b, 'func', m[1], prefijo(m[1]));
        if (empieza(s, ['if __name__'])) return unidad(a, b, 'main', 'punto de entrada (__main__)', '__main__');
    }
    return unidad(a, b, 'const', 'constantes y configuracion', '__const__');
}

function dividirPy(ls) {
    var us = [], i = 0, doc = null, ini, k;
    for (; i < ls.length; i++) {
        var s = M4.strip(ls[i]);
        if (doc) { if (s.indexOf(doc) >= 0) doc = null; continue; }
        if (!s || empieza(s, ['#', 'import ', 'from '])) continue;
        if (!empieza(s, ['"""', "'''"])) break;
        if (contar(s, s.substring(0, 3)) === 1) doc = s.substring(0, 3);
    }
    if (i > 0) us.push(unidad(0, i, 'cabecera', 'Cabecera e imports', '__cab__'));
    for (ini = i; i < ls.length; i++) {
        if (i === ini || /^[ \t]/.test(ls[i]) || !empieza(M4.strip(ls[i]), ['def ', 'class ', 'async def ', '@', 'if __name__'])) continue;
        for (k = i; k > ini && M4.strip(ls[k - 1])[0] === '#';) k--;
        if (k > ini) { us.push(unidadPy(ls, ini, k)); ini = k; }
    }
    if (ini < ls.length) us.push(unidadPy(ls, ini, ls.length));
    return us;
}

function dividirOtro(ls) {
    var us = [], ini = 0;
    ls.forEach(function (l, i) { if (i > ini && !M4.strip(l)) { us.push(unidad(ini, i + 1, 'bloque', 'seccion', 'sec')); ini = i + 1; } });
    if (ini < ls.length) us.push(unidad(ini, ls.length, 'bloque', 'seccion', 'sec'));
    return us;
}

M4.dividir = function (ls, lenguaje) {
    return lenguaje === 'py' ? dividirPy(ls) : lenguaje === 'generic' ? dividirOtro(ls) : dividirC(ls);
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);

// ---- juntar los trozos en piezas
(function (M4) {
'use strict';
var PARTE = /\(\p{Nd}+ de \p{Nd}+\)$/u, SOLOS = ['__cab__', 'main', '__main__'];
function largo(s) { return Array.from(s).length; }
function contar(s, x) { return s.split(x).length - 1; }
function esta(x, l) { return l.indexOf(x) >= 0; }
function ultimo(l) { return l[l.length - 1]; }
function titulo(u) {
    if (u.clase === 'func') return esta('_', u.nombre) && u.pref.length >= 2 ? 'modulo ' + u.pref + '_* (' + u.nombre + ')' : 'funcion ' + u.nombre;
    return u.clase === 'tipo' ? 'estructuras y tipos (' + u.nombre + ')' : u.clase === 'macro' ? 'macros y constantes' : u.nombre;
}

function agrupar(us) {
    var bs = [], actual = null, r = [];
    us.forEach(function (u) {
        if (u.clase === 'cabecera') { bs.push({ us: [u], titulo: u.nombre, pref: '__cab__' }); actual = null; return; }
        if (actual && ((u.pref === actual.pref && u.pref.length >= 2 && !esta(u.pref, ['bloque', 'seccion', 'comentarios'])) ||
            (esta(u.clase, ['comentario', 'macro']) && esta(ultimo(actual.us).clase, ['comentario', 'macro', 'tipo'])))) {
            actual.us.push(u);
            return;
        }
        actual = { us: [u], titulo: titulo(u), pref: u.pref };
        bs.push(actual);
    });
    var mide = function (b) { return ultimo(b.us).b - b.us[0].a; };
    bs.forEach(function (b) {
        var u = ultimo(r);
        if (!u || esta(b.pref, SOLOS) || esta(u.pref, SOLOS) || (mide(b) >= 25 && mide(u) >= 25)) { r.push(b); return; }
        u.us = u.us.concat(b.us);
        if (!esta(b.titulo, u.titulo) && contar(u.titulo, '+') < 2) u.titulo += ' + ' + b.titulo;
    });
    return r;
}

/** Trozos de una funcion que no cabe entera: corta mejor en una linea vacia o en una llave de cierre. */
function trocear(u, ls, maxL, maxC) {
    var r = [], p = u.a;
    while (p < u.b) {
        var q = p, letras = 0, mejor = -1, n;
        while (q < u.b && q - p < maxL && letras + (n = largo(ls[q]) + 1) <= maxC) {
            letras += n;
            if (q - p >= Math.floor(maxL / 2) && esta(M4.strip(ls[q]), ['', '}'])) mejor = q + 1;
            q++;
        }
        if (q === p) q = p + 1; else if (q < u.b && mejor >= 0) q = mejor;
        r.push([p, q]);
        p = q;
    }
    return r;
}

/** Piezas [{a, b, titulo}] (lineas de a a b) de unas unidades de M4.dividir, sin pasar de maxL lineas ni maxC caracteres. */
M4.repartir = function (us, ls, maxL, maxC) {
    var ac = [0], piezas = [], r = [];
    ls.forEach(function (l) { ac.push(ultimo(ac) + largo(l) + 1); });
    var cabe = function (a, b) { return b - a <= maxL && ac[b] - ac[a] <= maxC; };
    agrupar(us).forEach(function (b) {
        var sub = [], cur = null;
        if (cabe(b.us[0].a, ultimo(b.us).b)) sub.push([b.us[0].a, ultimo(b.us).b]);
        else b.us.forEach(function (u) {
            if (!cabe(u.a, u.b)) { sub = sub.concat(trocear(u, ls, maxL, maxC)); cur = null; }
            else if (cur && cabe(cur[0], u.b)) cur[1] = u.b;
            else { cur = [u.a, u.b]; sub.push(cur); }
        });
        sub.forEach(function (x, i) { piezas.push({ a: x[0], b: x[1], titulo: b.titulo + (sub.length > 1 ? ' (' + (i + 1) + ' de ' + sub.length + ')' : '') }); });
    });
    piezas.forEach(function (p) {
        var u = ultimo(r);
        if (!u || PARTE.test(p.titulo) || PARTE.test(u.titulo) || esta('Cabecera', u.titulo) || esta('Cabecera', p.titulo) || !cabe(u.a, p.b)) {
            r.push(p);
            return;
        }
        u.b = p.b;
        if (!esta(p.titulo, u.titulo) && contar(u.titulo, ' / ') < 2) u.titulo += ' / ' + p.titulo;
    });
    return r;
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);

// ---- convertir un archivo de codigo en un mensaje
(function (M4) {
'use strict';
/**
 * datos = bytes del archivo; o = {id, de, proyecto, clave, archivo} y, si se quiere, explicacion (lineas que van delante), asunto, respondeA, para, origen, fecha,
 * hora, version, maxLineas y maxChars. Devuelve {error} o {texto, lenguaje, piezas, huella, identico, avisos}.
 */
M4.trocear = function (datos, nombre, o) {
    var r = { avisos: [] }, t, maxL = o.maxLineas || 180, maxC = o.maxChars || 9000, version = o.version || 1;
    if (!o.proyecto || !o.clave) { r.error = 'faltan PROYECTO y CLAVE_PROGRAMA'; return r; }
    if (!M4.esRemitente(o.de || '')) { r.error = 'DE tiene que ser un nombre en MAYUSCULAS sin tildes, por ejemplo JORGE o ANDRES'; return r; }
    try { t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(datos); } catch (e) { r.error = 'el archivo de entrada no es UTF-8 valido'; return r; }
    r.huella = M4.sha256(datos);
    if (t.indexOf('\r\n') >= 0) {
        r.avisos.push('el archivo contiene CRLF; M4 normaliza a LF (el SHA-256 diferira en los \\r).');
        t = t.replace(/\r\n/g, '\n');
    }
    var ls = t.replace(/\n$/, '').split('\n'), archivo = o.archivo || M4.basename(nombre), ahora = M4.ahoraMadrid(Date.now());
    r.lenguaje = M4.lenguaje(nombre);
    var us = M4.dividir(ls, r.lenguaje), ps = M4.repartir(us, ls, maxL, maxC), rel = [], cod = [], cuerpos = [];
    var exp = (o.explicacion || []).concat(['Troceado automatico de ' + archivo + ' (' + ls.length + ' lineas, ' + datos.length + ' bytes, sha256 ' + r.huella.substring(0, 16) +
        ') en ' + ps.length + ' piezas logicas (max ' + maxL + ' lineas / ' + maxC + ' caracteres por pieza).']);
    ps.forEach(function (p, i) {
        var c = M4.c03((i + 1) * 10), x = ls.slice(p.a, p.b).join('\n');
        var defs = us.filter(function (u) { return u.clase === 'func' && p.a <= u.a && u.a < p.b; }).map(function (u) { return u.nombre; });
        exp.push('C-' + c + ' | Lineas ' + (p.a + 1) + '-' + p.b + ' (' + (p.b - p.a) + ' lin., ' + M4.codificar(x).length + ' B): ' + p.titulo);
        if (defs.length) rel.push('RELACIONES: C-' + c + ' define ' + defs.slice(0, 12).join(', ') + (defs.length > 12 ? ' y ' + (defs.length - 12) + ' mas' : ''));
        cuerpos.push(x);
        cod.push('[C-' + c + ' | ARCHIVO: ' + archivo + ' | VERSION: ' + version + ' | ACCION: CREAR]\n' + x + '\n[/C-' + c + ']');
    });
    r.piezas = ps.length;
    r.identico = r.huella === M4.sha256(cuerpos.join('\n') + '\n');
    r.texto = ['=== ENCABEZADO ===', 'ID: ' + o.id, 'RESPONDE_A: ' + (o.respondeA || 'NINGUNO'), 'PROYECTO: ' + o.proyecto,
        'CLAVE_PROGRAMA: ' + o.clave, 'DE: ' + o.de, 'PARA: ' + (o.para || 'TODOS'), 'FECHA: ' + (o.fecha || ahora[0]),
        'HORA: ' + (o.hora || ahora[1]), 'ORIGEN: ' + (o.origen || 'INICIATIVA_PROPIA'), 'ESTADO: PROPUESTA',
        'ASUNTO: ' + (o.asunto || 'Troceado automatico en bloques logicos M4'), '=== EXPLICACION ==='].concat(
        exp.concat(rel).map(function (x, i) { return '[E-' + String(i + 1).padStart(2, '0') + '] ' + x; }),
        ['=== CODIGO ==='], cod, ['=== FIN_MENSAJE ===', '']).join('\n');
    return r;
};

/**
 * Lo mismo, pensando en los mensajes que ya hay (es = [{ruta, datos}]): pone la VERSION siguiente a la que tenga ese archivo
 * en esa clave, quita las piezas viejas que sobran, revisa el mensaje y lo monta para ver que sale el original.
 * Devuelve {error} o {m4 (bytes), nombre, version, piezas, eliminadas, identico, avisos}.
 */
M4.importar = function (es, nombre, datos, o) {
    var archivo = o.archivo || M4.basename(nombre), max = 0n, viejas = new Set(), r = { avisos: [], eliminadas: 0 }, fin = '=== FIN_MENSAJE ===\n';
    M4.cargar(es).buenos.forEach(function (m) {
        if (m.campo('CLAVE_PROGRAMA') !== o.clave) return;
        m.piezas.forEach(function (p) {
            if (p.archivo !== archivo) return;
            if (p.version > max) max = p.version;
            viejas.add(p.num);
        });
    });
    r.version = max + 1n;
    var t = M4.trocear(datos, nombre, Object.assign({}, o, { version: r.version }));
    if (t.error) { r.error = t.error; return r; }
    r.avisos = t.avisos;
    r.piezas = t.piezas;
    var sobran = Array.from(viejas).filter(function (n) { return n % 10n !== 0n || n < 10n || n > BigInt(t.piezas) * 10n; })
        .sort(function (a, b) { return a < b ? -1 : 1; });
    r.eliminadas = sobran.length;
    var elim = sobran.map(function (n) {
        return '[C-' + M4.c03(n) + ' | ARCHIVO: ' + archivo + ' | VERSION: ' + r.version + ' | ACCION: ELIMINAR]\n[/C-' + M4.c03(n) + ']\n';
    }).join('');
    // Con split y join: el codigo puede llevar $ y replace lo cambiaria.
    var cod = '=== CODIGO ===\n', k = t.texto.indexOf('\n' + cod) + 1, nE = (t.texto.substring(0, k).match(/^\[E-\d+\]/gm) || []).length;
    var dice = sobran.map(function (n, i) { return '[E-' + String(nE + i + 1).padStart(2, '0') + '] C-' + M4.c03(n) + ' | ' + archivo + ' | QUE_HACE: nada, se quita | ACCION: ELIMINAR | MOTIVO: el archivo nuevo ya no la usa\n'; }).join('');
    var en = { ruta: 'nuevo/' + o.id + '.m4', datos: M4.codificar(elim ? t.texto.substring(0, k) + dice + t.texto.substring(k).split(fin).join(elim + fin) : t.texto) }, l = M4.leer(en);
    if (l.errores.length) { r.error = 'el mensaje no sale bien: ' + l.errores.join('; '); return r; }
    var mont = M4.construir(es.concat([en]), o.clave, '', true), a = mont.archivos.find(function (x) { return x.nombre === archivo; });
    r.identico = !!a && a.datos.length === datos.length && a.datos.every(function (b, i) { return b === datos[i]; });
    if (mont.codigo) r.avisos.push('no se pudo montar con los mensajes que ya hay: ' + mont.lineas.join(' '));
    else if (!r.identico) {
        r.avisos.push('montado con los mensajes que ya hay NO sale igual: otra PROPUESTA de esta clave lleva una VERSION mas alta, o al ' +
            'original le falta el salto de linea final o usa CRLF. Revisalo antes de usarlo.');
    }
    r.m4 = en.datos;
    r.nombre = M4.nombreCorto(l.mensaje);
    return r;
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);
