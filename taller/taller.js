/*
 * Taller M4 - taller.js: abre la pagina de cada persona con su clave.
 * Cada una es un archivo .bin cifrado (AES-256-GCM; la clave sale de lo que se escribe, con PBKDF2). Nada sale del aparato.
 */
'use strict';
(function () {
    var SAL = 'taller-m4-les-vencimos', VUELTAS = 1000000, RECUERDO = 'tallerM4.clave';
    var $ = function (id) { return document.getElementById(id); };
    var datos = null, reloj = 0;

    function decir(t, fijo) {
        clearTimeout(reloj);
        $('aviso').textContent = t;
        if (t && !fijo) reloj = setTimeout(function () { $('aviso').textContent = ''; }, 4000);
    }
    function normal(t) { return t.normalize('NFKC').replace(/\s/g, '').toLowerCase(); }
    function recordada() { try { return localStorage.getItem(RECUERDO) || ''; } catch (x) { return ''; } }
    function recordar(t) { try { if (t) localStorage.setItem(RECUERDO, t); else localStorage.removeItem(RECUERDO); } catch (x) { /* sin memoria: se pedira otra vez */ } }

    async function abrir(clave) {
        var txt = new TextEncoder(), base = await crypto.subtle.importKey('raw', txt.encode(clave), 'PBKDF2', false, ['deriveBits']);
        var bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: txt.encode(SAL), iterations: VUELTAS }, base, 256));
        // Cada persona tiene su archivo, y el nombre sale de su clave: con una clave que no es, no hay archivo.
        var antes = txt.encode('archivo'), junto = new Uint8Array(antes.length + bits.length);
        junto.set(antes);
        junto.set(bits, antes.length);
        var resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', junto)).subarray(0, 8);
        var r = await fetch(Array.from(resumen, function (n) { return n.toString(16).padStart(2, '0'); }).join('') + '.bin');
        if (r.status === 404) { var x = new Error('Esa clave no es'); x.name = 'ClaveMala'; throw x; }
        if (!r.ok) throw new Error('No se ha podido descargar la página');
        var b = new Uint8Array(await r.arrayBuffer());
        var k = await crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['decrypt']);
        var claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: txt.encode('taller') }, k, b.subarray(12));
        return JSON.parse(new TextDecoder().decode(claro));
    }

    /** Copia aunque la pagina se haya abierto como un archivo, donde algunos navegadores no dan el portapapeles. */
    function copiarViejo(t) {
        var c = document.createElement('textarea'), bien = false;
        c.value = t;
        c.style.cssText = 'position:fixed;top:0;opacity:0';
        document.body.append(c);
        c.select();
        try { bien = document.execCommand('copy'); } catch (x) { /* tampoco */ }
        c.remove();
        return bien;
    }
    async function copiar(t) {
        var bien = true;
        try { await navigator.clipboard.writeText(t); } catch (x) { bien = copiarViejo(t); }
        decir(bien ? 'Copiado. Ya puedes pegarlo.' : 'El navegador no ha dejado copiar. Selecciona el texto y cópialo a mano.');
    }
    function bajar(nombre, partes, tipo) {
        var u = URL.createObjectURL(new Blob(partes, { type: tipo })), a = document.createElement('a');
        a.href = u;
        a.download = nombre;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    }
    /** Deja los mensajes de un ejemplo en la memoria del Lector, la misma que usa lector-m4/app.js, y lo abre. */
    function ejemplo(ej) {
        if (window.SIN_RED) { abrirLector(ej); return; }
        var p = indexedDB.open('lector-m4', 1);
        p.onupgradeneeded = function () { p.result.createObjectStore('archivos', { keyPath: 'ruta' }); };
        p.onerror = function () { decir('Este navegador no deja guardar datos. Guarda los .m4 y ábrelos en el Lector.', true); };
        p.onsuccess = function () {
            var t = p.result.transaction('archivos', 'readwrite'), s = t.objectStore('archivos');
            ej.mensajes.forEach(function (m) { s.put({ ruta: m.ruta, datos: new TextEncoder().encode(m.texto), sha: m.sha }); });
            t.onerror = p.onerror;
            t.oncomplete = function () {
                p.result.close();
                try { localStorage.setItem('lectorM4.proyecto', ej.proyecto); } catch (x) { /* se elige a mano */ }
                location.href = '/lector-m4/';
            };
        };
    }
    /** Mete en una aplicacion de tele los archivos elegidos, o los que haya dentro del .zip que da el Lector. */
    async function aplicacion(b) {
        var lista = [], nombre = $('apk-nombre').value.trim();
        b.disabled = true;
        try {
            for (var f of $('apk-archivos').files) {
                var d = new Uint8Array(await f.arrayBuffer());
                lista = lista.concat(/\.zip$/i.test(f.name) ? await Aplicacion.leerZip(d) : [{ nombre: f.name, datos: d }]);
            }
            var t = datos.tele, a = await Aplicacion.hacer({ nombre: nombre, archivos: lista, plantilla: deBase64(t.plantilla), firma: { clave: deBase64(t.clave), certificado: deBase64(t.certificado), publica: deBase64(t.publica) } });
            bajar(a.nombre, [a.datos], 'application/vnd.android.package-archive');
            decir('Hecha: ' + a.nombre + '. Está en tus descargas.', true);
        } catch (x) { decir('No se ha podido hacer. ' + x.message + '.', true); }
        b.disabled = false;
    }
    var HACER = {
        'aplicacion': aplicacion,
        'copiar': function () { copiar(datos.instrucciones); },
        'preparar': function () { copiar(datos.preparar); },
        'preparar-arduino': function () { copiar(datos.prepararArduino); },
        'preparar-tele': function () { copiar(datos.prepararTele); },
        'aviso': function () { copiar(datos.aviso); },
        'bajar-instrucciones': function () { bajar('INSTRUCCIONES_M4.txt', [datos.instrucciones], 'text/plain'); },
        'ejemplo': function (b) { ejemplo(datos.ejemplos[b.dataset.cual]); },
        // Varias IAs no admiten archivos .m4: con data-como="txt" se guardan como texto. El Lector lee los dos.
        'bajar-ejemplo': function (b) { datos.ejemplos[b.dataset.cual].mensajes.forEach(function (m, i) { setTimeout(function () { bajar(m.ruta + (b.dataset.como ? '.' + b.dataset.como : ''), [m.texto], 'text/plain'); }, i * 600); }); },
        'copiar-ejemplo': function (b) { copiar(datos.ejemplos[b.dataset.cual].mensajes.map(function (m) { return m.texto; }).join('\n')); },
        'guia': function () { bajar(datos.nombreGuia, [deBase64(datos.guia)], 'application/pdf'); }
    };

    // ---- los programas colgados
    function el(tipo, clase, texto) { var n = document.createElement(tipo); n.className = clase; n.textContent = texto; return n; }
    function pintarProgramas() {
        datos.programas.forEach(function (p) {
            var c = el('section', 'panel', ''), f = el('div', 'fila', '');
            if (p.html) { var t = p.apk ? 'Usar en la web' : 'Abrir', a = el('a', 'btn btn-primary', t); a.href = '#p-' + p.id; a.setAttribute('aria-label', t + ': ' + p.nombre); f.append(a); }
            if (p.apk) { var i = el('a', 'btn btn-ghost', 'Instalar'); i.href = p.apk; i.setAttribute('aria-label', 'Instalar: ' + p.nombre); f.append(i); }
            if (p.archivo) { var b = el('button', 'btn btn-ghost', 'Descargar'); b.setAttribute('aria-label', 'Descargar ' + p.nombre); b.addEventListener('click', function () { bajar(p.archivo, [deBase64(p.datos)], 'application/octet-stream'); }); f.append(b); }
            c.append(el('h2', '', p.nombre), el('p', '', p.texto), f);
            if (p.apk) c.append(el('p', 'hint', 'En Downloader: lesvencimos.com' + p.apk));
            $('programas').append(c);
        });
    }
    function deBase64(t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); }

    /** Va dentro de cada programa: una memoria propia, que la pagina guarda aparte para cada uno. */
    function memoria(d) {
        function avisar() { parent.postMessage({ rincon: d }, '*'); }
        var m = {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
            setItem: function (k, v) { d[k] = String(v); avisar(); },
            removeItem: function (k) { delete d[k]; avisar(); },
            clear: function () { Object.keys(d).forEach(function (k) { delete d[k]; }); avisar(); },
            key: function (i) { return Object.keys(d)[i] || null; },
            get length() { return Object.keys(d).length; }
        };
        Object.defineProperty(window, 'localStorage', { value: m, configurable: true });
    }
    /** Abre un programa en un marco: no sale a internet y, salvo los que usan microfono, no ve el resto de la web. */
    function abrirPrograma(p) {
        var sitio = 'tallerM4.p.' + p.id, guardado = '{}', m = document.createElement('iframe');
        try { guardado = JSON.stringify(JSON.parse(localStorage.getItem(sitio) || '{}')); } catch (x) { /* empieza de cero */ }
        // Un marco aislado no puede usar el microfono: esos programas van con el permiso de la web, y su codigo se revisa antes de colgarlos.
        m.setAttribute('sandbox', 'allow-scripts allow-modals' + (p.micro ? ' allow-same-origin' : '') + (p.bajar ? ' allow-downloads' : ''));
        if (p.micro) m.setAttribute('allow', 'microphone; camera');
        m.title = p.nombre;
        var antes = '<script>(' + memoria + ')(' + guardado.replace(/</g, '\\u003c') + ')<' + '/script>';
        m.srcdoc = /<head[^>]*>/i.test(p.html) ? p.html.replace(/<head[^>]*>/i, function (h) { return h + antes; }) : antes + p.html;
        window.onmessage = function (ev) {
            if (ev.source !== m.contentWindow || !ev.data || typeof ev.data.rincon !== 'object') return;
            try { localStorage.setItem(sitio, JSON.stringify(ev.data.rincon)); } catch (x) { /* sin sitio */ }
        };
        m.addEventListener('load', function () { m.focus(); });
        $('titulo').textContent = p.nombre;
        $('cerrar').href = '#programas';
        $('marco').replaceChildren(m);
        $('visor').hidden = false;
        document.body.style.overflow = 'hidden';
    }
    /** Sin conexion, el Lector va dentro de este mismo archivo. ej es un ejemplo para dejarlo ya puesto, o nada. */
    function abrirLector(ej) {
        var m = document.createElement('iframe'), todos = Object.values(datos.ejemplos)[0];
        m.title = 'Lector M4';
        m.srcdoc = window.SIN_RED.lector;
        m.addEventListener('load', async function () {
            var w = m.contentWindow, b = new TextEncoder();
            w.EJEMPLO = { proyecto: todos.proyecto, archivos: todos.mensajes.map(function (x) { return x.ruta; }) };
            w.fetch = async function (u) { return new Response(todos.mensajes.find(function (x) { return u.endsWith(x.ruta); }).texto); };
            m.focus();
            if (!ej) return;
            // El Lector lee primero lo que tenia guardado, y entonces pinta su primera pantalla.
            while (!w.document.getElementById('pantalla').firstChild) await new Promise(function (ok) { setTimeout(ok, 30); });
            await w.anadir(ej.mensajes.map(function (x) { return { ruta: x.ruta, datos: b.encode(x.texto) }; }));
            w.A.proyecto = ej.proyecto;
            w.ir(0);
        }, { once: true });
        $('titulo').textContent = m.title;
        $('cerrar').href = '#taller';
        $('marco').replaceChildren(m);
        $('visor').hidden = false;
        document.body.style.overflow = 'hidden';
    }
    $('cerrar').addEventListener('click', function () { if (location.hash === '#programas' || location.hash === '#taller' || !location.hash) setTimeout(mirarDireccion, 0); });

    /** La direccion dice que se ve (#programas, #taller o #p-programa), y asi vale el boton Atras. */
    function mirarDireccion() {
        if (!datos) return;
        var h = location.hash, p = datos.programas.find(function (x) { return x.html && h === '#p-' + x.id; });
        if (p) { abrirPrograma(p); return; }
        $('marco').replaceChildren();
        $('visor').hidden = true;
        document.body.style.overflow = '';
        var vista = h === '#taller' || (h === '#retos' && $('retos')) ? h.slice(1) : 'programas';
        ['programas', 'retos', 'taller'].forEach(function (v) { if ($('vista-' + v)) $('vista-' + v).hidden = v !== vista; });
        if (vista === 'retos' && !$('retos').firstChild) Retos.poner($('retos'), datos.retos, datos.nombreGuia, copiar);
        document.querySelectorAll('.vistas a').forEach(function (a) {
            if (a.getAttribute('href') === '#' + vista) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
        });
    }
    $('entera').hidden = !document.fullscreenEnabled;
    $('entera').addEventListener('click', function () { $('marco').requestFullscreen().then(function () { $('marco').firstChild.focus(); }).catch(function () { /* la tele no lo permite */ }); });
    window.addEventListener('hashchange', function () { if (/^#clave=/.test(location.hash)) location.reload(); else mirarDireccion(); });

    /** El enlace de cada guia lleva su clave (#clave=...), y manda sobre la que recuerde el aparato. Se quita de la direccion al leerla. */
    function delEnlace() {
        var m = /^#clave=(.+)$/.exec(location.hash), t = '';
        if (!m) return '';
        try { t = normal(decodeURIComponent(m[1])); } catch (x) { /* enlace roto: se pide la clave */ }
        history.replaceState(null, '', location.pathname);
        return t;
    }
    async function entrar(clave) {
        datos = window.SIN_RED ? window.SIN_RED.datos : await abrir(clave);
        if (!window.SIN_RED) recordar(clave);
        $('dentro').innerHTML = datos.pagina;
        $('texto-instrucciones').textContent = datos.instrucciones;
        $('caja-guia').hidden = !datos.guia;
        pintarProgramas();
        mirarDireccion();
        $('puerta').hidden = true;
        $('dentro').hidden = false;
        $('pie').hidden = !!window.SIN_RED;
    }
    $('dentro').addEventListener('click', function (ev) {
        var b = ev.target.closest('button'), a = ev.target.closest('a[href="/lector-m4/"]');
        if (a && window.SIN_RED) { ev.preventDefault(); abrirLector(); return; }
        if (!b) return;
        if (b.dataset.hacer) HACER[b.dataset.hacer](b); else if ('copia' in b.dataset) copiar(b.textContent);
    });
    $('formulario').addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var clave = normal($('clave').value);
        if (!clave || $('entrar').disabled) return;
        $('entrar').disabled = true;
        decir('Abriendo…', true);
        try { await entrar(clave); decir(''); window.scrollTo(0, 0); } catch (x) {
            decir(x.name === 'ClaveMala' ? 'Esa clave no es. Revísala y vuelve a probar.' : 'No se ha podido abrir. Mira si tienes internet y vuelve a probar.', true);
        }
        $('entrar').disabled = false;
    });
    $('olvidar').addEventListener('click', function () { recordar(''); location.href = location.pathname; });

    (async function () {
        var g = window.SIN_RED ? 'sin red' : delEnlace() || recordada();
        if (g) {
            try { await entrar(g); return; } catch (x) { if (x.name === 'ClaveMala') recordar(''); }
        }
        $('puerta').hidden = false;
        $('clave').focus();
    })();
})();
