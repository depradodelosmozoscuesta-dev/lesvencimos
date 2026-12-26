/*
 * Taller M4 - retos.js: programas pequeños que se desbloquean cambiando a mano una línea del código.
 * Cada programa corre en un marco aislado. Los de Arduino se pasan a JavaScript: vale para estos retos, no para cualquier programa.
 */
'use strict';
window.Retos = (function () {
    /** Pone en el marco los avisos de error y, al final, la prueba del reto. */
    function avisar(t) { parent.postMessage({ reto: t }, '*'); }

    /** Va dentro del marco de los de Arduino: una placa de mentira con luces, sensor y reloj. */
    function placa() {
        function api(escribir, leer, dormir) {
            return [function () { /* pinMode */ }, function (p, v) { escribir(p, v ? 1 : 0); }, function () { return 1; }, leer, dormir];
        }
        async function simular(vueltas, luz) {
            var t = 0, h = [];
            var p = programa.apply(null, api(function (pin, v) { h.push({ t: t, pin: pin, valor: v }); if (h.length > 5000) throw new Error('No acaba nunca'); }, function () { return luz === undefined ? 500 : luz; }, async function (ms) { t += Number(ms); }));
            await p.setup();
            for (var i = 0; i < vueltas; i++) await p.loop();
            return h;
        }
        async function andar() {
            var barra = document.getElementById('sensor');
            var p = programa.apply(null, api(function (pin, v) { var l = document.getElementById('pin' + pin); if (l) l.classList.toggle('on', v === 1); }, function () { return barra ? Number(barra.value) : 0; }, function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }));
            await p.setup();
            for (;;) { await p.loop(); await new Promise(function (r) { setTimeout(r, 1); }); }
        }
        if (document.getElementById('sensor')) document.getElementById('sensor').addEventListener('input', function (ev) { document.getElementById('medida').textContent = ev.target.value; });
        comprobar(simular).then(function (m) { avisar({ ok: !m, texto: m }); if (m !== null) return andar(); }).catch(function (e) {
            var n = /(\w+) is not defined/.exec(e.message);
            avisar({ ok: false, texto: n ? 'No conozco «' + n[1] + '». Mira si está bien escrito, también las mayúsculas.' : 'El programa se ha parado: ' + e.message });
        });
    }

    /** En Arduino el punto y coma es obligatorio, y en JavaScript no: por eso se mira aparte. */
    function faltaPunto(codigo) {
        var lineas = codigo.split('\n');
        for (var i = 0; i < lineas.length; i++) {
            var l = lineas[i].replace(/\/\/.*$/, '').trim();
            if (l && !/[;{},]$/.test(l) && !/^(else|(?:else )?if\b.*\)|for\b.*\)|void\b.*\))$/.test(l)) return i + 1;
        }
        return 0;
    }
    function aJavaScript(codigo) {
        var propias = [];
        var t = codigo.replace(/\bvoid\s+(\w+)\s*\(([^)]*)\)/g, function (_, n, datos) {
            propias.push(n);
            return 'async function ' + n + '(' + datos.replace(/\b(?:const|unsigned|int|long|bool|float|byte)\s+/g, '') + ')';
        });
        t = t.replace(/\b(?:const\s+)?(?:unsigned\s+)?(?:int|long|bool|float|byte)\s+(\w+)\s*\[\s*\w*\s*\]\s*=\s*\{([^}]*)\}/g, 'let $1 = [$2]');
        t = t.replace(/\b(?:const\s+)?(?:unsigned\s+)?(?:int|long|bool|float|byte)\s+(?=\w+\s*[=;,])/g, 'let ');
        t = t.replace(/\bdelay\s*\(/g, 'await delay(');
        propias.forEach(function (n) { t = t.replace(new RegExp('(function\\s+)?\\b' + n + '\\s*\\(', 'g'), function (todo, f) { return f ? todo : 'await ' + todo; }); });
        return t;
    }

    /** La pagina entera de un reto, y en que linea empieza lo que escribe la persona. */
    function montar(r, codigo) {
        var base = r.arduino
            ? '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>body{margin:0;padding:16px;text-align:center;font:17px/1.4 system-ui,sans-serif;color:#10272b;background:#eef4f4}.luces{display:flex;justify-content:center;gap:14px;padding:18px;background:#1d2b2e;border-radius:16px}.luces div{color:#fff;font-size:14px}.luces i{display:block;width:52px;height:52px;margin:0 auto 6px;border-radius:50%;opacity:.2}.luces i.on{opacity:1}input{width:100%;height:44px}</style></head><body><div class="luces">'
                + r.luces.map(function (l) { return '<div><i id="pin' + l[1] + '" style="background:' + l[2] + '"></i>' + l[0] + '</div>'; }).join('') + '</div>'
                + (r.sensor ? '<p><label for="sensor">Luz del cuarto: <b id="medida">600</b></label><input id="sensor" type="range" min="0" max="1023" value="600"></p>' : '')
                + '<script>\nvar HIGH = 1, LOW = 0, OUTPUT = 1, INPUT = 0, INPUT_PULLUP = 2, A0 = 14;\nfunction programa(pinMode, digitalWrite, digitalRead, analogRead, delay) {\n/*CODIGO*/\nreturn { setup: setup, loop: loop };\n}\n</script></body></html>'
            : r.base;
        var trozo = r.arduino ? aJavaScript(codigo) : codigo;
        var partes = base.split('/*CODIGO*/');
        var antes = '<script>' + avisar + '\nwindow.roto = false;window.onerror = function (m, f, l) { window.roto = true; avisar({ linea: l, texto: String(m) }); };</' + 'script>\n';
        var fin = '<script>' + r.prueba + '\n' + (r.arduino ? 'if (!window.roto) (' + placa + ')();'
            : 'if (!window.roto) { var m = comprobar(); avisar({ ok: !m, texto: m }); }') + '</' + 'script>';
        var cabeza = antes + partes[0];
        return { html: cabeza + trozo.replace(/<\/(script|style)/gi, '<\\/$1') + partes[1].replace('</body>', function () { return fin + '</body>'; }), linea: cabeza.split('\n').length };
    }

    function el(tipo, clase, texto) { var n = document.createElement(tipo); if (clase) n.className = clase; if (texto) n.textContent = texto; return n; }

    /** Pinta la lista de retos en su sitio. copiar es la funcion de la pagina que copia un texto. */
    function poner(caja, retos, quien, copiar) {
        var sitio = 'tallerM4.retos.' + quien, mem = { hechos: [], codigo: {} };
        try { var g = JSON.parse(localStorage.getItem(sitio)); if (g && Array.isArray(g.hechos) && g.codigo) mem = g; } catch (x) { /* empieza de cero */ }
        function guardar() { try { localStorage.setItem(sitio, JSON.stringify(mem)); } catch (x) { /* sin memoria */ } }
        var marcos = [];
        window.addEventListener('message', function (ev) {
            var m = ev.data && ev.data.reto && marcos.find(function (x) { return x.marco.contentWindow === ev.source; });
            if (m) m.recibir(ev.data.reto);
        });

        function tarjeta(r, i) {
            var c = el('section', 'panel reto'), abierto = i === 0 || mem.hechos.indexOf(retos[i - 1].id) >= 0;
            c.id = 'reto-' + r.id;
            if (!abierto) {
                c.classList.add('cerrado');
                c.append(el('h2', '', (i + 1) + ' · ' + r.nombre), el('p', 'hint', 'Se abre cuando superes el reto ' + i + '.'));
                return c;
            }
            var hecho = mem.hechos.indexOf(r.id) >= 0;
            var marco = el('iframe'), codigo = el('textarea'), dice = el('p', 'dice'), fila = el('div', 'fila'), logro = el('div', 'logro');
            marco.setAttribute('sandbox', 'allow-scripts');
            marco.title = r.nombre;
            codigo.id = 'codigo-' + r.id;
            codigo.spellcheck = false;
            codigo.setAttribute('autocapitalize', 'off');
            codigo.setAttribute('autocorrect', 'off');
            codigo.setAttribute('autocomplete', 'off');
            codigo.value = mem.codigo[r.id] || r.codigo;
            codigo.rows = r.codigo.split('\n').length + 1;
            var ancho = 0;
            // El cuadro crece con el código, para no tener que moverse dentro de él.
            function crecer() { codigo.style.height = 'auto'; codigo.style.height = codigo.scrollHeight + 4 + 'px'; }
            codigo.addEventListener('input', crecer);
            new ResizeObserver(function () { if (codigo.clientWidth !== ancho) { ancho = codigo.clientWidth; crecer(); } }).observe(codigo);
            dice.setAttribute('role', 'status');
            var etiqueta = el('label', '', 'El código');
            etiqueta.htmlFor = codigo.id;
            var linea = 1, probando = false;

            function limpio() { return codigo.value.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u00a0/g, ' ').replace(/\r/g, ''); }
            function correr(prueba) {
                var t = limpio(), p = r.arduino ? faltaPunto(t) : 0;
                probando = prueba;
                if (prueba) { mem.codigo[r.id] = t; guardar(); dice.textContent = 'Probando…'; }
                if (p) { if (prueba) dice.textContent = 'A esta línea le falta el punto y coma del final: ' + t.split('\n')[p - 1].trim(); return; }
                var m = montar(r, t);
                linea = m.linea;
                marco.srcdoc = m.html;
            }
            function recibir(d) {
                if (!probando) return;
                probando = false; // cuenta el primer aviso: un error arrastra otros detras
                if ('linea' in d) {
                    var suya = limpio().split('\n')[d.linea - linea];
                    dice.textContent = (suya && suya.trim() ? 'Hay algo mal escrito en esta línea, o en la de antes: ' + suya.trim() + ' .' : 'Hay algo mal escrito.') + ' Mira si falta una comilla, una coma, un paréntesis o una llave.';
                    return;
                }
                if (!d.ok) { dice.textContent = d.texto || 'Todavía no.'; return; }
                dice.textContent = '¡Conseguido!';
                if (mem.hechos.indexOf(r.id) < 0) {
                    mem.hechos.push(r.id);
                    guardar();
                    if (i + 1 < retos.length) { var n2 = tarjeta(retos[i + 1], i + 1); document.getElementById('reto-' + retos[i + 1].id).replaceWith(n2); }
                    cuenta();
                }
                premio();
            }
            function premio() {
                var sig = retos[i + 1];
                logro.replaceChildren(el('p', '', 'Lo que has aprendido: ' + r.aprendido));
                logro.append(el('p', '', sig ? 'Has abierto el siguiente programa: ' + sig.nombre + '.' : 'Los has superado todos. El siguiente programa lo inventas tú.'));
                var f = el('div', 'fila'), b = el('button', 'btn btn-primary', 'Copiar para seguir con mi IA');
                b.type = 'button';
                b.addEventListener('click', function () {
                    copiar('Este programa lo he cambiado yo a mano. Pásalo a M4 tal como está, en su propio proyecto. Después quiero añadirle esto: ' + r.idea + '. Mándame solo las piezas que cambien y dime en qué línea puedo tocar yo algo.\n\n'
                        + (r.arduino ? 'Archivo ' + r.id + '.ino:\n\n' + limpio() : 'Archivo index.html:\n\n' + r.base.replace('/*CODIGO*/', limpio)));
                });
                f.append(b);
                if (sig) { var a = el('button', 'btn btn-ghost', 'Ir al siguiente'); a.type = 'button'; a.addEventListener('click', function () { document.getElementById('reto-' + sig.id).scrollIntoView(); }); f.append(a); }
                logro.append(el('p', 'hint', 'Hazlo más grande con tu IA. Una idea: ' + r.idea + '.'), f);
            }
            var probar = el('button', 'btn btn-primary', 'Probar mi cambio'), otra = el('button', 'btn btn-ghost', 'Dejarlo como estaba');
            probar.type = otra.type = 'button';
            probar.addEventListener('click', function () { correr(true); });
            otra.addEventListener('click', function () { codigo.value = r.codigo; crecer(); delete mem.codigo[r.id]; guardar(); dice.textContent = ''; correr(false); });
            fila.append(probar, otra);
            var mision = el('p', 'mision');
            mision.append(el('strong', '', 'Reto: '), r.mision);
            c.append(el('h2', '', (i + 1) + ' · ' + r.nombre), el('p', '', r.que), marco, mision, etiqueta, codigo, fila, dice, logro);
            marcos = marcos.filter(function (x) { return x.id !== r.id; });
            marcos.push({ id: r.id, marco: marco, recibir: recibir });
            if (hecho) premio();
            correr(false);
            return c;
        }
        var arriba = el('p', 'hint');
        function cuenta() { arriba.textContent = 'Llevas ' + mem.hechos.length + ' de ' + retos.length + '. Se guarda en este aparato.'; }
        cuenta();
        caja.append(arriba);
        retos.forEach(function (r, i) { caja.append(tarjeta(r, i)); });
    }
    return { poner: poner, aJavaScript: aJavaScript, faltaPunto: faltaPunto };
})();
