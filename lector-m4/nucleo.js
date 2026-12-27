/*
 * Lector M4 para iPhone - nucleo.js: el nucleo del estandar M4 (ensamblador v2.2) en JavaScript.
 * Es la misma logica que NucleoM4.java y ensamblador_m4_v2_2.py: mismos errores, mismos avisos,
 * mismo orden y mismos archivos montados byte a byte. No toca la pantalla ni la red.
 * Funciona en el navegador (window.M4) y en Node (module.exports), para poder probarlo.
 * Codigo propio de dominio publico (CC0).
 */
(function (raiz) {
'use strict';
var M4 = {};
if (typeof module !== 'undefined' && module.exports) module.exports = M4; else raiz.M4 = M4;
})(this);

// ---- constantes y expresiones del estandar
(function (M4) {
'use strict';
M4.BLOQUES = ['=== ENCABEZADO ===', '=== EXPLICACION ===', '=== CODIGO ===', '=== FIN_MENSAJE ==='];
M4.CAMPOS = ['ID', 'RESPONDE_A', 'PROYECTO', 'CLAVE_PROGRAMA', 'DE', 'PARA', 'FECHA', 'HORA', 'ORIGEN', 'ESTADO', 'ASUNTO'];
// Los cuatro nombres de siempre, con su prefijo fijo; desde el estandar 3.3 vale cualquier otro.
M4.PREFIJOS_ID = { JORGE: 'JOR', GROK_BOT: 'GRK', CLAUDE: 'CLA', GEMINI: 'GEM' };
var FIJOS = ['JOR', 'GRK', 'CLA', 'GEM'];
function fijo(n) { return Object.prototype.hasOwnProperty.call(M4.PREFIJOS_ID, n) ? M4.PREFIJOS_ID[n] : null; }

/** Prefijo de ID que se propone: ANDRES da AND y CLARA da CLAR (CLA es de CLAUDE). null si no hay. */
M4.prefijoDe = function (n) {
    var l = n.replace(/[^A-Z]/g, '');
    return fijo(n) || [l.substring(0, 3), l.substring(0, 4)].find(function (p) { return p.length >= 2 && FIJOS.indexOf(p) < 0; }) || null;
};
/**
 * Prefijo para un mensaje nuevo mirando los que ya hay: si ese nombre ya firmo, el de su ultimo ID; si no,
 * el mas corto que no use otro (MARIA da MARI si MARTA usa MAR). Si no queda ninguno, el de prefijoDe.
 */
M4.prefijoLibre = function (nombre, mensajes) {
    var base = M4.prefijoDe(nombre), mio = null, ultimo = null, ajenos = {};
    if (base === null || fijo(nombre)) return base;
    mensajes.forEach(function (x) {
        var m = M4.RE_ID.exec(x.campo('ID')), n;
        if (!m || m[1] === undefined) return;
        n = M4.entero(m[2]);
        if (x.campo('DE') !== nombre) ajenos[m[1]] = true;
        else if (M4.prefijoVale(nombre, m[1]) && (ultimo === null || n > ultimo)) { mio = m[1]; ultimo = n; }
    });
    if (mio) return mio;
    var l = nombre.replace(/[^A-Z]/g, '');
    for (var i = base.length; i <= Math.min(8, l.length); i++) {
        var p = l.substring(0, i);
        if (!ajenos[p] && FIJOS.indexOf(p) < 0) return p;
    }
    return base;
};
/** Un nombre para firmar: MAYUSCULAS sin tildes, cifras y _, de 2 a 20. */
M4.esRemitente = function (n) {
    return !!fijo(n) || (/^[A-Z][A-Z0-9_]{1,19}$/.test(n) && n !== 'TODOS' && n !== 'NINGUNO' && M4.prefijoDe(n) !== null);
};
/** Los cuatro de siempre usan su prefijo; los demas, las primeras letras de su nombre (de 2 a 8). */
M4.prefijoVale = function (n, p) {
    return fijo(n) ? p === fijo(n) : FIJOS.indexOf(p) < 0 && n.replace(/[^A-Z]/g, '').indexOf(p) === 0;
};
M4.esOrigen = function (o) {
    return o === 'INICIATIVA_PROPIA' || (o.indexOf('ENCARGO_') === 0 && M4.esRemitente(o.substring(8)));
};

// Los mismos espacios que str.isspace() de Python; \d de Python admite cifras de cualquier alfabeto.
var S = '[\\t\\n\\x0B\\f\\r\\x1C-\\x1F \\x85\\p{Zs}\\u2028\\u2029]', D = '\\p{Nd}';
function re(t) { return new RegExp(t, 'u'); }
M4.RE_ID = re('^M-(?:([A-Z]{2,8})-)?(' + D + '{4,})$');
M4.RE_APERTURA = re('^\\[C-(' + D + '+)' + S + '*\\|' + S + '*ARCHIVO:' + S + '*([^|]+?)' + S + '*\\|' + S +
    '*VERSION:' + S + '*(' + D + '+)' + S + '*\\|' + S + '*ACCION:' + S + '*(CREAR|REEMPLAZAR|ELIMINAR)' + S + '*\\]$');
M4.RE_CIERRE = re('^\\[/C-(' + D + '+)\\]$');
M4.RE_FECHA = re('^' + D + '{4}-' + D + '{2}-' + D + '{2}$');
M4.RE_HORA = re('^(' + D + '{2}):(' + D + '{2}) (CET|CEST)$');
M4.RE_EXPL = re('^\\[E-' + D + '{2,}\\]');
M4.RE_ESTADO = re('^' + S + '*ESTADO' + S + '*:');
var RE_INI = re('^' + S + '+'), RE_FIN = re(S + '+$'), RE_ND = /^\p{Nd}$/u;

/** str.strip() de Python. */
M4.strip = function (s) {
    s = s.replace(RE_INI, '');
    var n = s.length;
    while (n > 0 && RE_FIN.test(s.charAt(n - 1))) n--;
    return s.substring(0, n);
};

/** int() de Python: cifras de cualquier alfabeto, sin limite de tamano. */
M4.entero = function (t) {
    var r = '';
    Array.from(t).forEach(function (c) {
        if (c >= '0' && c <= '9') { r += c; return; }
        var p = c.codePointAt(0), a = p;
        while (a > 0 && RE_ND.test(String.fromCodePoint(a - 1))) a--;
        r += String((p - a) % 10);
    });
    return BigInt(r);
};

/** "010": el numero de pieza con tres cifras como poco. */
M4.c03 = function (n) { return String(n).padStart(3, '0'); };

/** Orden de cadenas por punto de codigo, como Python. */
M4.orden = function (x, y) {
    if (x === y) return 0;
    var a = Array.from(x), b = Array.from(y), n = Math.min(a.length, b.length);
    for (var i = 0; i < n; i++) if (a[i] !== b[i]) return a[i].codePointAt(0) < b[i].codePointAt(0) ? -1 : 1;
    return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
};
M4.corta = function (s, n) { return Array.from(s).slice(0, n).join(''); };
M4.basename = function (p) { return p.substring(p.lastIndexOf('/') + 1); };
M4.unirRuta = function (a, b) {
    if (b.charAt(0) === '/') return b;
    return a === '' || a.slice(-1) === '/' ? a + b : a + '/' + b;
};
M4.numId = function (id) { var m = M4.RE_ID.exec(id || ''); return m ? M4.entero(m[2]) : 0n; };
M4.horaCet = function (h) {
    var m = M4.RE_HORA.exec(h || '');
    return m ? Number(M4.entero(m[1])) * 60 + Number(M4.entero(m[2])) - (m[3] === 'CEST' ? 60 : 0) : 0;
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);

// ---- texto, bytes y huellas
(function (M4) {
'use strict';
/** Bytes a texto como open(..., encoding="utf-8-sig") de Python; lanza un error si no es UTF-8. */
M4.decodificar = function (bytes) {
    var s = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (s.charAt(0) === '\uFEFF') s = s.substring(1);
    return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
};
M4.codificar = function (texto) { return new TextEncoder().encode(texto); };

var K = null;
function tablas() {
    // Raices de los primeros primos, como dice la norma FIPS 180-4.
    K = [];
    var h = [], c = 2, resto = function (x) { return ((x - Math.floor(x)) * 4294967296) | 0; };
    while (K.length < 64) {
        var primo = true;
        for (var i = 2; i * i <= c; i++) if (c % i === 0) { primo = false; break; }
        if (primo) {
            if (h.length < 8) h.push(resto(Math.sqrt(c)));
            K.push(resto(Math.cbrt(c)));
        }
        c++;
    }
    K.inicio = h;
}

/** SHA-256 en hexadecimal de unos bytes (o de un texto en UTF-8). */
M4.sha256 = function (d) {
    if (typeof d === 'string') d = M4.codificar(d);
    if (!K) tablas();
    var n = d.length, b = new Uint8Array(((n + 8 >> 6) + 1) * 64), v = new DataView(b.buffer);
    b.set(d);
    b[n] = 0x80;
    v.setUint32(b.length - 8, Math.floor(n / 536870912));
    v.setUint32(b.length - 4, (n << 3) >>> 0);
    var h = K.inicio.slice(), w = new Int32Array(64), g = function (x, r) { return x >>> r | x << 32 - r; };
    for (var o = 0; o < b.length; o += 64) {
        var i, t = h.slice();
        for (i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
        for (; i < 64; i++) {
            var p = w[i - 15], q = w[i - 2];
            w[i] = w[i - 16] + w[i - 7] + (g(p, 7) ^ g(p, 18) ^ p >>> 3) + (g(q, 17) ^ g(q, 19) ^ q >>> 10) | 0;
        }
        for (i = 0; i < 64; i++) {
            var x = t[7] + (g(t[4], 6) ^ g(t[4], 11) ^ g(t[4], 25)) + (t[4] & t[5] ^ ~t[4] & t[6]) + K[i] + w[i] | 0;
            var y = (g(t[0], 2) ^ g(t[0], 13) ^ g(t[0], 22)) + (t[0] & t[1] ^ t[0] & t[2] ^ t[1] & t[2]) | 0;
            t = [x + y | 0, t[0], t[1], t[2], t[3] + x | 0, t[4], t[5], t[6]];
        }
        for (i = 0; i < 8; i++) h[i] = h[i] + t[i] | 0;
    }
    return h.map(function (x) { return (x >>> 0).toString(16).padStart(8, '0'); }).join('');
};

/** Huella del mensaje sin la linea ESTADO: aprobar no cambia el mensaje. */
M4.hashTexto = function (texto) {
    return M4.sha256(M4.strip(texto.replace(/\r\n/g, '\n')).split('\n').filter(function (l) {
        return !M4.RE_ESTADO.test(l);
    }).join('\n'));
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);

// ---- leer un mensaje
(function (M4) {
'use strict';
function encabezado(lineas, cab, err) {
    lineas.forEach(function (l) {
        if (!M4.strip(l)) return;
        var dp = l.indexOf(':');
        if (dp < 0) err.push("linea de encabezado sin ':': " + M4.strip(l));
        else cab.set(M4.strip(l.substring(0, dp)), M4.strip(l.substring(dp + 1)));
    });
    var v = function (c) { return cab.get(c) || ''; };
    M4.CAMPOS.forEach(function (c) { if (!v(c)) err.push('falta el campo ' + c); });
    var id = v('ID'), de = v('DE'), m = M4.RE_ID.exec(id), firma = M4.esRemitente(de);
    if (id && !m) err.push('ID no valido (usa M-0001 o M-GEM-0001): ' + id);
    else if (id && firma && m[1] !== undefined && !M4.prefijoVale(de, m[1])) {
        err.push('el prefijo de ' + id + ' no corresponde a DE: ' + de + ' (debe ser M-' + M4.prefijoDe(de) + '-...)');
    }
    var r = v('RESPONDE_A');
    if (r && r !== 'NINGUNO' && !M4.RE_ID.test(r)) err.push('RESPONDE_A no valido: ' + r);
    if (de && !firma) err.push('DE no valido: ' + de);
    if (v('PARA') && v('PARA') !== 'TODOS') {
        v('PARA').split(',').map(M4.strip).forEach(function (p) {
            if (!M4.esRemitente(p)) err.push('PARA no valido: ' + p);
        });
    }
    if (v('FECHA') && !M4.RE_FECHA.test(v('FECHA'))) err.push('FECHA no valida: ' + v('FECHA'));
    if (v('HORA') && !M4.RE_HORA.test(v('HORA'))) err.push('HORA no valida: ' + v('HORA'));
    if (v('ORIGEN') && !M4.esOrigen(v('ORIGEN'))) err.push('ORIGEN no valido: ' + v('ORIGEN'));
    if (v('ESTADO') && ['PROPUESTA', 'APROBADO'].indexOf(v('ESTADO')) < 0) err.push('ESTADO no valido: ' + v('ESTADO'));
}

function codigo(lineas, piezas, err) {
    var actual = null, cuerpo = [], vistas = new Set();
    lineas.forEach(function (l) {
        var s = M4.strip(l), m = M4.RE_APERTURA.exec(s);
        if (!actual) {
            if (m) {
                actual = { num: M4.entero(m[1]), archivo: M4.basename(M4.strip(m[2])), version: M4.entero(m[3]), accion: m[4], texto: '' };
                cuerpo = [];
            } else if (s) err.push('texto fuera de una pieza de codigo: ' + M4.corta(s, 40));
            return;
        }
        var c = M4.RE_CIERRE.exec(s);
        if (!c) {
            if (m) err.push('pieza C-' + M4.c03(actual.num) + ' sin cerrar antes de abrir otra');
            cuerpo.push(l);
            return;
        }
        if (M4.entero(c[1]) !== actual.num) err.push('cierre [/C-' + c[1] + '] no corresponde con C-' + M4.c03(actual.num));
        var k = actual.archivo + '\0' + actual.num;
        if (vistas.has(k)) err.push('pieza repetida en el mismo mensaje: ' + actual.archivo + ' C-' + M4.c03(actual.num));
        vistas.add(k);
        actual.texto = cuerpo.join('\n');
        piezas.push(actual);
        actual = null;
    });
    if (actual) err.push('pieza C-' + M4.c03(actual.num) + ' sin cerrar');
}

/** entrada = {ruta, datos (bytes), error?}. Devuelve {mensaje, errores, ruta}; mensaje puede ser null. */
M4.leer = function (en) {
    var err = [], r = { mensaje: null, errores: err, ruta: en.ruta }, bruto;
    if (en.error) { err.push('no se puede abrir: ' + en.error); return r; }
    try { bruto = M4.decodificar(en.datos); } catch (e) { err.push('no es UTF-8'); return r; }
    var lineas = bruto.split('\n'), limpias = lineas.map(M4.strip), pos = M4.BLOQUES.map(function (b) {
        var n = limpias.filter(function (l) { return l === b; }).length;
        if (n !== 1) { err.push('bloque ' + b + ': aparece ' + n + ' veces (debe aparecer 1)'); return -1; }
        return limpias.indexOf(b);
    });
    if (err.length) return r;
    if (pos.some(function (p, i) { return i && p < pos[i - 1]; })) { err.push('los bloques no estan en el orden correcto'); return r; }
    var cab = new Map(), m = { ruta: en.ruta, cab: cab, piezas: [], explicacion: [], sha: '' };
    m.campo = function (k) { return cab.get(k) || ''; };
    encabezado(lineas.slice(pos[0] + 1, pos[1]), cab, err);
    lineas.slice(pos[1] + 1, pos[2]).forEach(function (l) {
        var s = M4.strip(l);
        if (!s) return;
        m.explicacion.push(l);
        if (!M4.RE_EXPL.test(s) && l.charAt(0) !== ' ') err.push('parrafo de explicacion sin numero [E-NN]: ' + M4.corta(s, 40));
    });
    codigo(lineas.slice(pos[2] + 1, pos[3]), m.piezas, err);
    m.sha = M4.hashTexto(bruto);
    r.mensaje = m;
    return r;
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);

// ---- juntar mensajes, validar y resumen
(function (M4) {
'use strict';
M4.filtrarYOrdenar = function (es) {
    return es.filter(function (e) { return /\.m4$/i.test(e.ruta); }).sort(function (a, b) { return M4.orden(a.ruta, b.ruta); });
};
function agrupar(lista, clave) {
    var g = new Map();
    lista.forEach(function (x) { var k = clave(x); if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
    return Array.from(g.entries()).sort(function (a, b) { return M4.orden(a[0], b[0]); });
}
function distintos(ms) { return new Set(ms.map(function (m) { return m.sha; })).size; }
function rutas(ms) { return ms.map(function (m) { return m.ruta; }); }
function porId(m) { return m.campo('ID'); }

/** buenos: un mensaje por ID; malos: lecturas con errores; colisiones: [[ID, [rutas]]]. */
M4.cargar = function (es) {
    var c = { buenos: [], malos: [], colisiones: [] }, ok = [];
    M4.filtrarYOrdenar(es).forEach(function (e) {
        var l = M4.leer(e);
        if (l.errores.length) c.malos.push(l); else ok.push(l.mensaje);
    });
    agrupar(ok, porId).forEach(function (g) {
        if (distintos(g[1]) > 1) c.colisiones.push([g[0], rutas(g[1])]);
        else c.buenos.push(g[1].find(function (m) { return m.campo('ESTADO') === 'APROBADO'; }) || g[1][0]);
    });
    return c;
};

/** Orden de llegada: FECHA, HORA (CEST pasada a CET), numero de ID e ID. */
M4.crono = function (a, b) {
    var na = M4.numId(porId(a)), nb = M4.numId(porId(b));
    return M4.orden(a.campo('FECHA'), b.campo('FECHA')) || M4.horaCet(a.campo('HORA')) - M4.horaCet(b.campo('HORA')) ||
        (na < nb ? -1 : na > nb ? 1 : M4.orden(porId(a), porId(b)));
};

M4.validar = function (carpeta, es) {
    var r = { lineas: [], codigo: 1 }, p = function (s) { r.lineas.push(s); }, lista = M4.filtrarYOrdenar(es), ok = [], fallos = 0;
    if (!lista.length) { p('No se ha encontrado ningun archivo .m4 en ' + carpeta); return r; }
    lista.forEach(function (e) {
        var l = M4.leer(e);
        if (l.errores.length) {
            fallos++;
            p('ERROR ' + e.ruta);
            l.errores.forEach(function (x) { p(' - ' + x); });
        } else { ok.push(l.mensaje); p('CORRECTO ' + e.ruta); }
    });
    var g = agrupar(ok, porId), ids = new Set(g.map(function (x) { return x[0]; }));
    g.forEach(function (x) {
        if (x[1].length < 2) return;
        if (distintos(x[1]) === 1) {
            p('AVISO copia del mismo mensaje ' + x[0] + ' en ' + x[1].length + ' bandejas (aceptada): ' + rutas(x[1]).join(', '));
        } else {
            fallos++;
            p('ERROR COLISION DE ID ' + x[0] + ' (contenidos distintos) en: ' + rutas(x[1]).join(', '));
        }
    });
    g.forEach(function (x) {
        var a = x[1][0].campo('RESPONDE_A');
        if (a !== 'NINGUNO' && !ids.has(a)) p('AVISO ' + x[0] + ' responde a ' + a + ', que no esta en esta carpeta.');
    });
    p('Revisados ' + lista.length + ' archivos .m4 (' + g.length + ' IDs unicos), ' + fallos + ' errores.');
    r.codigo = fallos ? 1 : 0;
    return r;
};

M4.resumen = function (es, clave) {
    var r = { lineas: [] }, p = function (s) { r.lineas.push(s); }, c = M4.cargar(es);
    var g = agrupar(c.buenos.filter(function (m) { return clave == null || m.campo('CLAVE_PROGRAMA') === clave; }),
        function (m) { return m.campo('CLAVE_PROGRAMA'); });
    if (!g.length) p('No hay mensajes validos para mostrar.');
    g.forEach(function (x) {
        var ms = x[1].sort(M4.crono), ap = ms.filter(function (m) { return m.campo('ESTADO') === 'APROBADO'; }).length, pz = [];
        p('CLAVE ' + x[0] + ': ' + ms.length + ' mensajes (' + ap + ' APROBADO, ' + (ms.length - ap) + ' PROPUESTA)');
        ms.forEach(function (m) {
            p(' ' + m.campo('ID') + ' ' + m.campo('FECHA') + ' ' + m.campo('HORA') + ' de ' + m.campo('DE') + ' [' + m.campo('ESTADO') + '] ' + m.campo('ASUNTO'));
            pz = pz.concat(m.piezas);
        });
        agrupar(pz, function (q) { return q.archivo; }).forEach(function (a) {
            var ns = Array.from(new Set(a[1].map(function (q) { return q.num; }))).sort(function (u, v) { return u < v ? -1 : 1; });
            p(' archivo ' + a[0] + ': piezas ' + ns.map(function (n) { return 'C-' + M4.c03(n); }).join(', '));
        });
    });
    c.colisiones.forEach(function (x) { p('ERROR colision de ID ' + x[0] + ' ignorada (contenidos distintos): ' + x[1].join(', ')); });
    if (c.malos.length) p('Aviso: ' + c.malos.length + " mensajes con errores se han ignorado (usa 'validar').");
    r.codigo = c.colisiones.length ? 1 : 0;
    return r;
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);

// ---- montar
(function (M4) {
'use strict';
function compara(a, b) { return a.p.version < b.p.version ? -1 : a.p.version > b.p.version ? 1 : M4.crono(a.m, b.m); }

/**
 * Monta los archivos de una clave. propuestas = modo de pruebas. hasta = mensaje (opcional): los
 * posteriores a el se dejan aparte, para volver atras sin borrar nada.
 * Devuelve {lineas, codigo, archivos: [{nombre, datos}], paginas: [{archivo, pieza, mensaje}]}.
 */
M4.construir = function (es, clave, salida, propuestas, hasta) {
    var r = { lineas: [], codigo: 1, archivos: [], paginas: [] }, p = function (s) { r.lineas.push(s); };
    if (hasta) {
        es = es.filter(function (e) {
            var l = M4.leer(e);
            return l.errores.length || l.mensaje.campo('CLAVE_PROGRAMA') !== clave || M4.crono(l.mensaje, hasta) <= 0;
        });
    }
    var c = M4.cargar(es);
    if (c.colisiones.length) {
        c.colisiones.forEach(function (x) { p('ERROR: abortado por colision de ID ' + x[0] + ' en: ' + x[1].join(', ')); });
        return r;
    }
    var ms = c.buenos.filter(function (m) {
        return m.campo('CLAVE_PROGRAMA') === clave && (propuestas || m.campo('ESTADO') === 'APROBADO');
    }).sort(M4.crono);
    if (!ms.length) { p('No hay mensajes utilizables para la clave ' + clave); return r; }
    var elegidas = new Map();
    ms.forEach(function (m) {
        m.piezas.forEach(function (z) {
            var k = z.archivo + '\0' + z.num, ant = elegidas.get(k), nueva = { p: z, m: m };
            if (ant && ant.p.version === z.version && ant.m.campo('ID') !== m.campo('ID')) {
                p('AVISO empate de VERSION ' + z.version + ' en ' + z.archivo + ' C-' + M4.c03(z.num) + ' (' + ant.m.campo('ID') +
                    ' vs ' + m.campo('ID') + '): prevalece el mas reciente.');
            }
            if (!ant || compara(nueva, ant) >= 0) elegidas.set(k, nueva);
        });
    });
    var archivos = new Map();
    elegidas.forEach(function (e) {
        if (!archivos.has(e.p.archivo)) archivos.set(e.p.archivo, []);
        archivos.get(e.p.archivo).push(e);
    });
    p('Construyendo ' + clave + ' en modo ' + (propuestas ? 'de pruebas (APROBADO y PROPUESTA)' : 'oficial (solo APROBADO)') +
        ' con ' + ms.length + ' mensajes.');
    Array.from(archivos.keys()).sort(M4.orden).forEach(function (nombre) {
        var partes = [];
        p('Archivo ' + nombre + ':');
        archivos.get(nombre).sort(function (a, b) { return a.p.num < b.p.num ? -1 : 1; }).forEach(function (e) {
            if (e.p.accion === 'ELIMINAR') {
                p(' C-' + M4.c03(e.p.num) + ' eliminada (por ' + e.m.campo('ID') + ', version ' + e.p.version + ')');
                return;
            }
            partes.push(e.p.texto);
            r.paginas.push({ archivo: nombre, pieza: e.p, mensaje: e.m });
            p(' C-' + M4.c03(e.p.num) + ' ' + e.p.accion.toLowerCase() + ' (de ' + e.m.campo('ID') + ', version ' + e.p.version + ')');
        });
        r.archivos.push({ nombre: nombre, datos: M4.codificar(partes.join('\n') + '\n') });
        p(' Escrito: ' + M4.unirRuta(salida, nombre));
    });
    if (c.malos.length) p('Aviso: ' + c.malos.length + ' mensajes con errores se han ignorado.');
    r.codigo = 0;
    return r;
};

/** Mensajes con piezas de una clave, del mas antiguo al mas nuevo (para montar solo hasta uno). */
M4.tarjetas = function (es, clave, propuestas) {
    return M4.cargar(es).buenos.filter(function (m) {
        return m.campo('CLAVE_PROGRAMA') === clave && m.piezas.length && (propuestas || m.campo('ESTADO') === 'APROBADO');
    }).sort(M4.crono);
};
})(typeof module !== 'undefined' && module.exports ? module.exports : window.M4);
