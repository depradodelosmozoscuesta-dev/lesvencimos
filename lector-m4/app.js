/*
 * Lector M4 para iPhone - app.js: las cuatro pantallas (Mensajes, Verificar, Montar y Listo).
 * Los mensajes se guardan en este telefono (IndexedDB) y no salen de el salvo que la persona los
 * guarde o los envie. Todo texto de los mensajes se pone con textContent, nunca como HTML.
 * Codigo propio de dominio publico (CC0).
 */
'use strict';
var VERSION = '0.3.1', POR_HOJA = 120;
var A = { archivos: [], proyecto: '', paso: 0, carga: null, clave: '', propuestas: true, hasta: '', res: null };
var $ = function (id) { return document.getElementById(id); };

/** Crea un elemento: e('p', {class: 'suave'}, 'texto', otroElemento...). onclick y demas, como funcion. */
function e(tipo, at) {
    var n = document.createElement(tipo);
    Object.keys(at || {}).forEach(function (k) {
        if (typeof at[k] === 'function') n.addEventListener(k, at[k]);
        else if (typeof at[k] === 'boolean' || k === 'value') n[k] = at[k];
        else n.setAttribute(k, at[k]);
    });
    for (var i = 2; i < arguments.length; i++) if (arguments[i] != null) n.append(arguments[i]);
    return n;
}
function boton(texto, clase, f, apagado) { return e('button', { type: 'button', class: clase, click: f, disabled: !!apagado }, texto); }
function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
function mensajes(n) { return plural(n, 'mensaje', 'mensajes'); }

// ---- guardar los mensajes en el telefono
var base = null;
function abrirBase() {
    return new Promise(function (ok, mal) {
        var p = indexedDB.open('lector-m4', 1);
        p.onupgradeneeded = function () { p.result.createObjectStore('archivos', { keyPath: 'ruta' }); };
        p.onsuccess = function () { ok(p.result); };
        p.onerror = function () { mal(p.error); };
    });
}
/** Una operacion sobre la base; termina cuando los cambios ya estan escritos. */
function enBase(modo, f) {
    if (!base) return Promise.resolve(null);
    return new Promise(function (ok, mal) {
        var t = base.transaction('archivos', modo), p = f(t.objectStore('archivos'));
        t.oncomplete = function () { ok(p && p.result); };
        t.onerror = t.onabort = function () { mal(t.error); };
    });
}
function recordar(k, v) { try { localStorage.setItem('lectorM4.' + k, v); } catch (x) { /* sin sitio: solo se olvida */ } }
function recordado(k) { try { return localStorage.getItem('lectorM4.' + k) || ''; } catch (x) { return ''; } }

/**
 * Anade archivos [{ruta, datos}]. Uno igual a otro que ya esta no se repite; si coincide el nombre
 * pero no el contenido se guardan los dos, para que Verificar lo ensene y decida la persona.
 */
async function anadir(nuevos) {
    var huellas = new Set(A.archivos.map(function (a) { return a.sha; })), rutas = new Set(A.archivos.map(function (a) { return a.ruta; }));
    var r = { nuevos: 0, repetidos: 0 }, poner = [];
    nuevos.forEach(function (n) {
        var sha = M4.sha256(n.datos), ruta = n.ruta;
        if (huellas.has(sha)) { r.repetidos++; return; }
        for (var i = 2; rutas.has(ruta); i++) ruta = n.ruta.replace(/\.m4$/i, ' (' + i + ').m4');
        huellas.add(sha);
        rutas.add(ruta);
        poner.push({ ruta: ruta, datos: n.datos, sha: sha });
        r.nuevos++;
    });
    if (poner.length) await enBase('readwrite', function (s) { poner.forEach(function (x) { s.put(x); }); });
    A.archivos = A.archivos.concat(poner);
    return r;
}
async function quitar(rutas) {
    await enBase('readwrite', function (s) { rutas.forEach(function (r) { s.delete(r); }); });
    A.archivos = A.archivos.filter(function (a) { return rutas.indexOf(a.ruta) < 0; });
}

/** Lee lo elegido en el selector. Un .txt que es entero un mensaje M4 tambien vale. */
async function leerElegidos(lista) {
    var r = [], fuera = 0;
    for (var f of lista) {
        var ruta = f.webkitRelativePath || f.name, esM4 = /\.m4$/i.test(ruta), esTxt = /\.txt$/i.test(ruta);
        if (!esM4 && !esTxt) { fuera++; continue; }
        var datos = new Uint8Array(await f.arrayBuffer());
        if (!esM4) {
            var t = '';
            try { t = M4.strip(M4.decodificar(datos)); } catch (x) { /* no es texto */ }
            if (!t.startsWith(M4.BLOQUES[0]) || !t.endsWith(M4.BLOQUES[3])) { fuera++; continue; }
            ruta = ruta.replace(/(\.m4)?\.txt$/i, '.m4');
        }
        r.push({ ruta: ruta, datos: datos });
    }
    return { archivos: r, fuera: fuera };
}

// ---- proyectos, ventanas y guardar archivos
/** PROYECTO de un archivo, aunque el mensaje tenga errores; '' si no se puede saber. */
function proyectoDe(a) {
    if (a.proyecto === undefined) {
        var m = null;
        try { m = /^[ \t]*PROYECTO[ \t]*:(.*)$/m.exec(M4.decodificar(a.datos)); } catch (x) { /* no es UTF-8 */ }
        a.proyecto = m ? M4.strip(m[1]) : '';
    }
    return a.proyecto;
}
function proyectos() { return Array.from(new Set(A.archivos.map(proyectoDe).filter(Boolean))).sort(M4.orden); }
/** Los archivos del proyecto elegido, mas los que no se sabe de quien son. */
function delProyecto() {
    return A.archivos.filter(function (a) { var p = proyectoDe(a); return !A.proyecto || !p || p === A.proyecto; });
}

function ventana(titulo) {
    var d = $('ventana');
    d.replaceChildren(e('h2', {}, titulo));
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) d.append(arguments[i]);
    if (!d.open) d.showModal();
    d.scrollTop = 0;
}
function cerrar() { if ($('ventana').open) $('ventana').close(); }
function decir(titulo, texto) { ventana(titulo, e('p', {}, texto), boton('Vale', 'grande primero', cerrar)); }
function preguntar(titulo, texto, si, f) {
    ventana(titulo, e('p', {}, texto), e('div', { class: 'fila' }, boton('No', 'chico', cerrar), boton(si, 'chico', function () { cerrar(); f(); })));
}

function comoArchivo(lista, nombreZip) {
    if (lista.length === 1) return new File([lista[0].datos], lista[0].nombre, { type: 'text/plain' });
    return new File([M4.zip(lista)], nombreZip, { type: 'application/zip' });
}
function descargar(f) {
    var u = URL.createObjectURL(f), a = e('a', { href: u, download: f.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
}
/** Abre el menu Compartir del telefono (ahi esta «Guardar en Archivos»); si no se puede, descarga. */
async function compartir(f) {
    if (!navigator.canShare || !navigator.canShare({ files: [f] })) { descargar(f); return; }
    try { await navigator.share({ files: [f] }); } catch (x) { if (x.name !== 'AbortError') descargar(f); }
}
async function copiar(texto, b) {
    var antes = b.textContent;
    try { await navigator.clipboard.writeText(texto); b.textContent = 'Copiado'; } catch (x) { b.textContent = 'No se ha podido copiar'; }
    setTimeout(function () { b.textContent = antes; }, 1500);
}

// ---- pantalla 1: mensajes
function pantallaMensajes(p) {
    var ps = proyectos(), n = delProyecto().length;
    p.append(e('h1', {}, '¿Dónde están los archivos .m4?'));
    if (A.archivos.length) {
        p.append(e('p', {}, 'Tienes ' + mensajes(A.archivos.length) + ' en esta app.'));
        if (ps.length > 1) {
            var s = e('select', { change: function () { A.proyecto = s.value; recordar('proyecto', s.value); pintar(); } });
            s.append(e('option', { value: '' }, 'Todos los proyectos juntos'));
            ps.forEach(function (x) { s.append(e('option', { value: x }, x)); });
            s.value = A.proyecto;
            p.append(e('label', {}, 'Proyecto', s));
        }
        p.append(boton('Seguir con ' + mensajes(n), 'grande primero', function () { ir(1); }));
    }
    var c = A.archivos.length ? 'grande' : 'grande primero';
    p.append(boton(A.archivos.length ? 'Añadir archivos' : 'Elegir archivos', c, function () { $('elegirArchivos').click(); }));
    if ('webkitdirectory' in document.createElement('input')) p.append(boton('Elegir una carpeta', 'grande', function () { $('elegirCarpeta').click(); }));
    p.append(boton('Pegar la respuesta de una IA', 'grande', pegar));
    p.append(boton('Probar con un ejemplo', 'grande', ejemplo));
    if (A.archivos.length) {
        p.append(e('div', { class: 'fila' }, boton('Ver los mensajes', 'chico', verMensajes), boton('Guardar una copia', 'chico', function () {
            compartir(comoArchivo(A.archivos.map(function (a) { return { nombre: a.ruta, datos: a.datos }; }), 'mensajes-m4.zip'));
        })));
    }
    p.append(e('p', { class: 'suave' }, 'Todo se queda en este aparato. Guarda también tus .m4 en Archivos: el iPhone puede borrar lo que guarda una web que no se usa.'));
}

/** El juego «De Bree a Rivendel» en M4, para probar el Lector sin tener archivos (en la tele, por ejemplo). */
var EJEMPLO = { proyecto: 'JUEGO_BREE_RIVENDEL', archivos: ['261221-19-C-JuegoBree.m4', '261221-20-C-JuegoBree.m4'] };
async function ejemplo() {
    try {
        await anadir(await Promise.all(EJEMPLO.archivos.map(async function (n) {
            var r = await fetch('ejemplos/' + n);
            if (!r.ok) throw new Error('No se ha podido bajar ' + n);
            return { ruta: n, datos: new Uint8Array(await r.arrayBuffer()) };
        })));
        A.proyecto = EJEMPLO.proyecto;
        recordar('proyecto', A.proyecto);
        ir(1);
    } catch (x) { decir('No se ha podido abrir el ejemplo', String(x && x.message || x)); }
}

async function alElegir(ev) {
    var campo = ev.target, lista = Array.from(campo.files);
    campo.value = '';
    if (!lista.length) return;
    try {
        var l = await leerElegidos(lista), r = await anadir(l.archivos);
        if (!l.archivos.length) decir('No hay mensajes', 'En lo que has elegido no hay ningún archivo .m4.');
        else if (!r.nuevos) decir('Ya los tenías', 'Los ' + mensajes(r.repetidos) + ' ya estaban en la app.');
        else if (proyectos().length < 2 || A.proyecto) { ir(1); return; }
        pintar();
    } catch (x) { decir('No se han podido leer', String(x && x.message || x)); }
}

function pegar() {
    var t = e('textarea', { 'aria-label': 'Respuesta de la IA', autocapitalize: 'off', autocorrect: 'off', spellcheck: false });
    ventana('Pegar la respuesta', e('p', {}, 'Copia la respuesta entera de la IA y pégala aquí. Lo que no sea del mensaje M4 se quita solo.'), t,
        e('div', { class: 'fila' }, boton('Cancelar', 'chico', cerrar), boton('Guardar', 'chico', async function () {
            var ts = M4.extraer(t.value);
            if (!ts.length) {
                decir('Falta algo', 'No hay ningún mensaje M4 completo. Tiene que ir desde la línea «=== ENCABEZADO ===» hasta la línea «=== FIN_MENSAJE ===». Si la respuesta se cortó, pide a la IA que la repita entera.');
                return;
            }
            var r = await anadir(ts.map(function (x, i) {
                var d = M4.codificar(x), l = M4.leer({ ruta: 'x.m4', datos: d });
                return { ruta: l.errores.length ? 'pegado-' + Date.now() + '-' + (i + 1) + '.m4' : M4.nombreCorto(l.mensaje), datos: d };
            }));
            cerrar();
            if (r.nuevos) ir(1); else decir('Ya lo tenías', 'Ese mensaje ya estaba en la app.');
        })));
    t.focus();
}

function verMensajes() {
    var u = e('ul'), l = M4.filtrarYOrdenar(delProyecto()).map(M4.leer);
    l.forEach(function (x) {
        var m = x.mensaje, bien = !x.errores.length;
        u.append(e('li', {}, e('strong', {}, bien ? m.campo('ID') + ' · ' + m.campo('ASUNTO') : x.ruta), e('br'),
            e('span', { class: bien ? 'suave' : 'mal' }, bien ? m.campo('DE') + ' · ' + m.campo('FECHA') + ' ' + m.campo('HORA') + ' · ' + m.campo('ESTADO') : 'Tiene errores'),
            e('br'), botonQuitar(x.ruta, verMensajes)));
    });
    ventana('Mensajes', u, boton('Quitar todos', 'chico', function () {
        preguntar('¿Quitar ' + mensajes(l.length) + '?', 'Se quitan de esta app. Los archivos que tengas en Archivos o en Drive no se tocan.', 'Quitar', async function () {
            await quitar(l.map(function (x) { return x.ruta; }));
            A.proyecto = '';
            ir(0);
        });
    }, !l.length), boton('Cerrar', 'grande primero', function () { cerrar(); pintar(); }));
}
function botonQuitar(ruta, despues) {
    return boton('Quitar', 'chico', function () {
        preguntar('¿Quitar este mensaje?', ruta + ' se quita de esta app. El archivo original no se toca.', 'Quitar', async function () { await quitar([ruta]); despues(); });
    });
}

// ---- pantalla 2: verificar
function pantallaVerificar(p) {
    var es = delProyecto(), c = A.carga = M4.cargar(es), v = M4.validar('la app', es);
    p.append(e('h1', {}, 'Verificar'), e('p', {}, (A.proyecto || 'Todos los proyectos') + ' · ' + mensajes(es.length) + ' .m4'));
    if (!c.malos.length && !c.colisiones.length) p.append(e('p', { class: 'bien' }, '✓ 0 errores en ' + mensajes(es.length) + '.'));
    if (c.malos.length) {
        p.append(e('p', { class: 'mal' }, plural(c.malos.length, 'mensaje está mal escrito', 'mensajes están mal escritos') + '. Pide a quien lo escribió que lo mande bien.'));
        c.malos.forEach(function (l) {
            p.append(e('details', { open: c.malos.length < 3 }, e('summary', {}, l.ruta), e('pre', {}, l.errores.join('\n')), botonQuitar(l.ruta, pintar)));
        });
    }
    if (c.colisiones.length) {
        p.append(e('p', { class: 'mal' }, 'Hay un número repetido: dos mensajes distintos con el mismo ID. Así no se puede montar nada. Quita el que sobra, o elige antes un solo proyecto.'));
        c.colisiones.forEach(function (x) {
            var u = e('ul');
            x[1].forEach(function (r) { u.append(e('li', {}, r, e('br'), botonQuitar(r, pintar))); });
            p.append(e('h2', {}, x[0]), u);
        });
    }
    var t = c.colisiones.length ? 'Hay un número repetido' : c.malos.length ? 'Seguir sin los que fallan' : 'Seguir';
    p.append(boton(t, 'grande primero', function () { ir(2); }, c.colisiones.length || !c.buenos.length));
    p.append(detalle('Ver detalle', v.lineas));
}
function detalle(titulo, lineas) { return e('details', {}, e('summary', {}, titulo), e('pre', {}, lineas.join('\n'))); }

// ---- pantalla 3: montar
function pantallaMontar(p) {
    var es = delProyecto(), c = A.carga, por = new Map();
    c.buenos.forEach(function (m) { if (m.piezas.length) por.set(m.campo('CLAVE_PROGRAMA'), (por.get(m.campo('CLAVE_PROGRAMA')) || 0) + 1); });
    var claves = Array.from(por.keys()).sort(M4.orden);
    p.append(e('h1', {}, 'Montar'));
    p.append(c.malos.length ? e('p', { class: 'aviso' }, 'Verificado · ' + mensajes(c.malos.length) + ' fuera por tener errores')
        : e('p', { class: 'bien' }, '✓ Verificado · ' + mensajes(es.length) + ' · 0 errores'));
    if (!claves.length) { p.append(e('p', {}, 'Ningún mensaje trae código: no hay nada que montar.')); return; }
    if (claves.indexOf(A.clave) < 0) { A.clave = claves[0]; A.hasta = ''; }
    var s = e('select', { change: function () { A.clave = s.value; A.hasta = ''; recordar('clave', A.clave); pintar(); } });
    claves.forEach(function (k) { s.append(e('option', { value: k }, k + ' (' + mensajes(por.get(k)) + ')')); });
    s.value = A.clave;
    p.append(e('label', {}, 'Programa', s));
    var q = e('input', { type: 'checkbox', checked: A.propuestas, change: function () { A.propuestas = q.checked; A.hasta = ''; recordar('oficial', q.checked ? '' : 'si'); pintar(); } });
    p.append(e('label', { class: 'marca' }, q, 'Montar también lo que está en PROPUESTA (modo de pruebas)'));
    var ts = M4.tarjetas(es, A.clave, A.propuestas), h = e('select', { change: function () { A.hasta = h.value; } });
    h.append(e('option', { value: '' }, 'Todos los mensajes'));
    ts.slice(0, -1).reverse().forEach(function (m) { h.append(e('option', { value: m.campo('ID') }, 'Hasta ' + m.campo('ID') + ' · ' + m.campo('ASUNTO'))); });
    h.value = A.hasta;
    if (ts.length > 1) p.append(e('label', {}, 'Volver atrás (no borra nada)', h));
    if (!ts.length) p.append(e('p', { class: 'aviso' }, 'Todavía no hay nada aprobado en este programa. Marca la casilla para montar las propuestas.'));
    p.append(boton('Montar', 'grande primero', function () {
        A.res = M4.construir(es, A.clave, 'montado', A.propuestas, ts.find(function (m) { return m.campo('ID') === A.hasta; }));
        if (A.res.codigo || !A.res.archivos.length) { decir('No se ha montado', A.res.lineas.join('\n')); return; }
        ir(3);
    }, !ts.length));
}

// ---- pantalla 4: listo
function pantallaListo(p) {
    var r = A.res, u = e('ul'), webs = r.archivos.filter(function (a) { return /\.html?$/i.test(a.nombre); });
    var f = function () { return comoArchivo(r.archivos, A.clave.replace(/[^A-Za-z0-9_-]/g, '_') + '.zip'); };
    p.append(e('h1', {}, 'Listo'), e('p', {}, A.clave + ': ' + plural(r.archivos.length, 'archivo montado', 'archivos montados') +
        (A.hasta ? ' hasta ' + A.hasta : '') + (A.propuestas ? ', con las propuestas.' : ', solo con lo aprobado.')));
    if (webs.length) p.append(boton('Probar web', 'grande primero', function () { probar(webs, webs.find(function (a) { return a.nombre === 'index.html'; }) || webs[0]); }));
    p.append(boton('Guardar o enviar', webs.length ? 'grande' : 'grande primero', function () { compartir(f()); }));
    p.append(boton('Leer por hojas', 'grande', function () { ir(4); }, !r.paginas.length));
    p.append(e('div', { class: 'fila' }, boton('Descargar', 'chico', function () { descargar(f()); }), boton('Aprobar', 'chico', aprobar)));
    r.archivos.forEach(function (a) { u.append(e('li', {}, a.nombre + ' · ' + a.datos.length.toLocaleString('es-ES') + ' bytes')); });
    p.append(e('details', { open: r.archivos.length < 6 }, e('summary', {}, 'Archivos'), u), detalle('Ver detalle', r.lineas));
    p.append(boton('Otro proyecto', 'chico', function () { ir(0); }));
}

/** Copias _DEF de las propuestas que la persona marque: solo cambia la linea ESTADO. */
function aprobar() {
    var es = delProyecto(), ms = M4.tarjetas(es, A.clave, true).filter(function (m) { return m.campo('ESTADO') === 'PROPUESTA'; });
    if (!ms.length) { decir('Nada por aprobar', 'En este programa ya está todo aprobado.'); return; }
    var u = e('ul'), marcas = ms.map(function (m) {
        var c = e('input', { type: 'checkbox', checked: true });
        u.append(e('li', {}, e('label', { class: 'marca' }, c, m.campo('ID') + ' · ' + m.campo('ASUNTO'))));
        return c;
    });
    ventana('Aprobar', e('p', {}, 'Aprueba solo lo que hayas probado. Los originales no cambian: se hace una copia de cada uno, terminada en _DEF, con ESTADO: APROBADO.'), u,
        e('div', { class: 'fila' }, boton('Cancelar', 'chico', cerrar), boton('Aprobar', 'chico', async function () {
            var copias = ms.filter(function (m, i) { return marcas[i].checked; }).map(function (m) {
                return { nombre: M4.nombreDef(m.ruta), ruta: M4.nombreDef(m.ruta), datos: M4.aprobar(es.find(function (a) { return a.ruta === m.ruta; }).datos) };
            });
            if (!copias.length) return;
            await anadir(copias);
            A.carga = M4.cargar(delProyecto());
            copias.forEach(function (c) { c.nombre = M4.basename(c.nombre); });
            ventana('Aprobado', e('p', {}, mensajes(copias.length) + ' con su copia _DEF. Guárdalas también en la carpeta 01_Programa_troceado de tu proyecto.'),
                igualQueProbado() ? null : e('p', { class: 'aviso' }, 'Ojo: montando solo lo aprobado sale un programa distinto del que da el modo de pruebas. Falta algo por aprobar.'),
                boton('Guardar o enviar las copias', 'grande primero', function () { compartir(comoArchivo(copias, 'aprobados.zip')); }), boton('Cerrar', 'grande', cerrar));
        })));
}

/** Lo aprobado monta exactamente lo mismo que el modo de pruebas. */
function igualQueProbado() {
    var h = [true, false].map(function (q) {
        return M4.construir(delProyecto(), A.clave, 'x', q).archivos.map(function (a) { return a.nombre + ' ' + M4.sha256(a.datos); }).join('\n');
    });
    return h[0] === h[1];
}

/** La web montada en un marco aislado, con sus .css y .js metidos dentro. Sin red ni datos de la app. */
function probar(webs, elegida) {
    var buscar = function (u) { return A.res.archivos.find(function (a) { return a.nombre === M4.basename(u.split(/[?#]/)[0]); }); };
    var doc = new DOMParser().parseFromString(M4.decodificar(elegida.datos), 'text/html');
    var memoria = "(function(){function M(){var d={};return{getItem:function(k){return k in d?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}" +
        "['localStorage','sessionStorage'].forEach(function(n){Object.defineProperty(window,n,{value:M(),configurable:true})})})();";
    doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach(function (l) {
        var a = buscar(l.getAttribute('href')), s = doc.createElement('style');
        if (a) { s.textContent = M4.decodificar(a.datos).replace(/<\/style/gi, '<\\/style'); l.replaceWith(s); }
    });
    doc.querySelectorAll('script[src]').forEach(function (s) {
        var a = buscar(s.getAttribute('src'));
        if (!a) return;
        var n = doc.createElement('script'), t = M4.decodificar(a.datos).replace(/<\/script/gi, '<\\/script');
        if (s.type) n.type = s.type;
        n.textContent = t;
        // defer no vale en un script escrito dentro: se pasa al final para que la pagina ya este entera
        if (s.defer && s.type !== 'module') { s.remove(); doc.body.append(n); } else s.replaceWith(n);
    });
    var m = doc.createElement('script');
    m.textContent = memoria;
    doc.head.prepend(m);
    // Las flechas del mando tambien valen dentro; desde lo mas alto, Arriba devuelve el foco al boton Cerrar.
    var mando = doc.createElement('script');
    mando.textContent = '(' + mandoM4 + ')();addEventListener("keydown",function(v){if(v.key==="ArrowUp"&&window.scrollY<1&&v.defaultPrevented&&document.activeElement===window.__antes)parent.postMessage("m4-salir","*");window.__antes=document.activeElement});';
    doc.body.append(mando);
    var marco = e('iframe', { sandbox: 'allow-scripts', title: elegida.nombre, tabindex: '0' });
    var cerrarPrueba = boton('Cerrar', 'grande primero', function () { marco.remove(); cerrar(); });
    window.onmessage = function (v) { if (v.source === marco.contentWindow && v.data === 'm4-salir') cerrarPrueba.focus(); };
    marco.addEventListener('load', function () { marco.focus(); });
    marco.srcdoc = '<!DOCTYPE html>' + doc.documentElement.outerHTML;
    var s = null;
    if (webs.length > 1) {
        s = e('select', { 'aria-label': 'Página', change: function () { probar(webs, webs.find(function (a) { return a.nombre === s.value; })); } });
        webs.forEach(function (a) { s.append(e('option', { value: a.nombre }, a.nombre)); });
        s.value = elegida.nombre;
    }
    ventana(elegida.nombre, s, marco, e('p', { class: 'suave' }, 'Es una prueba aislada: sin internet, y lo que guarde se pierde al cerrar.'), cerrarPrueba);
}

// ---- leer por hojas
var L = { hojas: [], i: 0, detras: false };
function pantallaLeer(p) {
    var hs = L.hojas, h = hs[L.i], nombres = Array.from(new Set(hs.map(function (x) { return x.archivo; })));
    var s = e('select', { 'aria-label': 'Archivo', change: function () { mover(hs.findIndex(function (x) { return x.archivo === s.value; })); } });
    nombres.forEach(function (n) { s.append(e('option', { value: n }, n)); });
    s.value = h.archivo;
    function mover(i) { L.i = i; L.detras = false; pintar(); }
    p.append(s, e('div', { class: 'fila' }, boton('Anterior', 'chico', function () { mover(L.i - 1); }, !L.i), boton('Siguiente', 'chico', function () { mover(L.i + 1); }, L.i === hs.length - 1)));
    var c = e('section', { class: 'hoja' }, e('h2', {}, h.titulo), e('p', { class: 'suave' }, h.detalle));
    if (L.detras) {
        c.append(e('p', {}, h.queHace || 'El mensaje no explica qué hace esta pieza.'));
        h.ficha.concat(h.notas).forEach(function (t) { c.append(e('p', { class: 'suave' }, t.replace(/^\[E-[0-9]+\]\s*/, ''))); });
    } else c.append(e('pre', { tabindex: '0' }, h.codigo));
    p.append(boton(L.detras ? 'Ver el código' : 'Ver qué hace', 'grande primero', function () { L.detras = !L.detras; pintar(); }), c);
    var b = boton('Copiar la pieza', 'chico', function () { copiar(h.pieza.texto, b); });
    p.append(e('div', { class: 'fila' }, b, boton('Sobre los mensajes', 'chico', function () {
        var d = e('div');
        M4.generales(A.res.paginas).forEach(function (g) {
            var x = e('details', {}, e('summary', {}, g.titulo));
            g.textos.forEach(function (t) { x.append(e('p', { class: 'suave' }, t.replace(/^\[E-[0-9]+\]\s*/, ''))); });
            d.append(x);
        });
        ventana('Sobre los mensajes', d, boton('Cerrar', 'grande primero', cerrar));
    })));
}

// ---- cambiar de pantalla y arrancar
var PANTALLAS = [pantallaMensajes, pantallaVerificar, pantallaMontar, pantallaListo, pantallaLeer];
function pintar() {
    var p = $('pantalla');
    if (A.paso && !delProyecto().length) A.paso = 0;
    $('paso').textContent = (A.paso < 4 ? 'Paso ' + (A.paso + 1) + ' de 4' : 'Hoja ' + (L.i + 1) + ' de ' + L.hojas.length) + '\nLector M4 ' + VERSION;
    $('atras').style.visibility = A.paso ? 'visible' : 'hidden';
    p.replaceChildren();
    PANTALLAS[A.paso](p);
}
function ir(n) {
    if (n === 4) L = { hojas: M4.hojas(A.res.paginas, POR_HOJA), i: 0, detras: false };
    A.paso = n;
    cerrar();
    pintar();
    window.scrollTo(0, 0);
    $('pantalla').focus({ preventScroll: true });
}
function ayuda() {
    var u = e('ul');
    ['Elige tus archivos .m4, pega la respuesta de una IA o prueba con el ejemplo.', 'Verificar mira que estén bien escritos.', 'Montar junta las piezas y hace el programa.',
        'Guardar o enviar abre el menú del iPhone. Elige «Guardar en Archivos» para quedártelo.',
        'Para tenerlo como una app: en Safari, botón Compartir y «Añadir a pantalla de inicio». Elige allí tus mensajes: el icono y Safari no comparten lo guardado.',
        'El iPhone no compila programas (C, Java o Android). Eso se hace en un ordenador o en un Android.'].forEach(function (t) { u.append(e('li', {}, t)); });
    ventana('Ayuda', u, boton('Cerrar', 'grande primero', cerrar));
}
async function arrancar() {
    $('atras').addEventListener('click', function () { ir(A.paso - 1); });
    $('mas').addEventListener('click', ayuda);
    $('elegirArchivos').addEventListener('change', alElegir);
    $('elegirCarpeta').addEventListener('change', alElegir);
    try {
        base = await abrirBase();
        A.archivos = await enBase('readonly', function (s) { return s.getAll(); }) || [];
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    } catch (x) { base = null; }
    A.proyecto = proyectos().indexOf(recordado('proyecto')) < 0 ? '' : recordado('proyecto');
    A.clave = recordado('clave');
    A.propuestas = recordado('oficial') !== 'si';
    pintar();
    if (!base) decir('Sin memoria', 'Este navegador no deja guardar datos (¿pestaña privada?). La app funciona, pero al cerrarla se olvidan los mensajes.');
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(function () {});
}
arrancar();
