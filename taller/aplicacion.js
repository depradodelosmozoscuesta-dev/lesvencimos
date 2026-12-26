/*
 * Taller M4 - aplicacion.js: mete una web en una aplicacion de Android para la tele (.apk) sin salir del navegador.
 * Parte de una plantilla vacia: cambia el nombre en el manifiesto, anade los archivos y firma (esquema v2 de Android).
 */
'use strict';
var Aplicacion = (function () {
    var txt = new TextEncoder(), TABLA = new Uint32Array(256).map(function (_, n) { for (var i = 0; i < 8; i++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
    function crc(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    function vista(b) { return new DataView(b.buffer, b.byteOffset, b.byteLength); }
    function unir(partes) {
        var r = new Uint8Array(partes.reduce(function (s, p) { return s + p.length; }, 0)), d = 0;
        partes.forEach(function (p) { r.set(p, d); d += p.length; });
        return r;
    }
    /** Numeros en bytes, el pequeno primero: n4(5) son 4 bytes. */
    function num(cuantos) { return function (n) { var b = new Uint8Array(cuantos); for (var i = 0; i < cuantos; i++) { b[i] = n % 256; n = Math.floor(n / 256); } return b; }; }
    var n2 = num(2), n4 = num(4), n8 = num(8);
    function conLargo(b) { return unir([n4(b.length), b]); }

    // ---- ZIP
    async function leerZip(b) {
        var v = vista(b), f = b.length - 22, r = [];
        while (f >= 0 && v.getUint32(f, true) !== 0x06054b50) f--;
        if (f < 0) throw new Error('El archivo .zip está roto');
        for (var i = 0, p = v.getUint32(f + 16, true), n = v.getUint16(f + 10, true); i < n; i++) {
            var modo = v.getUint16(p + 10, true), largo = v.getUint32(p + 20, true), ln = v.getUint16(p + 28, true), sitio = v.getUint32(p + 42, true);
            var nombre = new TextDecoder().decode(b.subarray(p + 46, p + 46 + ln));
            var d = sitio + 30 + v.getUint16(sitio + 26, true) + v.getUint16(sitio + 28, true), datos = b.slice(d, d + largo);
            if (modo === 8) datos = new Uint8Array(await new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
            else if (modo) throw new Error('No sé abrir ' + nombre);
            if (!nombre.endsWith('/')) r.push({ nombre: nombre, datos: datos });
            p += 46 + ln + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
        }
        return r;
    }
    /** Las tres partes de un ZIP sin comprimir, con cada archivo en una posicion multiplo de 4, como pide Android. */
    function hacerZip(archivos) {
        var cuerpo = [], indice = [], sitio = 0;
        archivos.forEach(function (a) {
            var nombre = txt.encode(a.nombre), hueco = (4 - (sitio + 30 + nombre.length) % 4) % 4;
            // version, marca UTF-8, sin comprimir, fecha fija (1-1-2020)
            var ficha = unir([n2(20), n2(0x800), n2(0), n2(0), n2(0x5021), n4(crc(a.datos)), n4(a.datos.length), n4(a.datos.length), n2(nombre.length)]);
            cuerpo.push(n4(0x04034b50), ficha, n2(hueco), nombre, new Uint8Array(hueco), a.datos);
            indice.push(n4(0x02014b50), n2(20), ficha, new Uint8Array(12), n4(sitio), nombre);
            sitio += 30 + nombre.length + hueco + a.datos.length;
        });
        return { cuerpo: unir(cuerpo), indice: unir(indice), cuantos: archivos.length };
    }
    function final(z, sitio) { return unir([n4(0x06054b50), n4(0), n2(z.cuantos), n2(z.cuantos), n4(z.indice.length), n4(sitio), n2(0)]); }

    // ---- el manifiesto, que dentro de un .apk va en binario: una lista de textos y despues las etiquetas
    function cambiarManifiesto(b, textos, version) {
        var v = vista(b), largo = v.getUint32(12, true), n = v.getUint32(16, true), utf8 = v.getUint32(24, true) & 256, ini = 8 + v.getUint32(28, true), lista = [];
        for (var i = 0; i < n; i++) {
            var p = ini + v.getUint32(36 + 4 * i, true);
            if (utf8) {
                p += b[p] & 128 ? 2 : 1;
                var k = b[p] & 128 ? (b[p] & 127) << 8 | b[p + 1] : b[p];
                p += b[p] & 128 ? 2 : 1;
                lista.push(new TextDecoder().decode(b.subarray(p, p + k)));
            } else lista.push(new TextDecoder('utf-16le').decode(b.subarray(p + 2, p + 2 + 2 * v.getUint16(p, true))));
        }
        Object.keys(textos).forEach(function (t) {
            var donde = lista.indexOf(t);
            if (donde < 0) throw new Error('A la plantilla le falta ' + t);
            lista[donde] = textos[t];
        });
        var sitios = [], cadenas = [], d = 0;
        lista.forEach(function (t) {
            var c = new Uint8Array(4 + 2 * t.length), w = vista(c);
            w.setUint16(0, t.length, true);
            for (var j = 0; j < t.length; j++) w.setUint16(2 + 2 * j, t.charCodeAt(j), true);
            sitios.push(n4(d));
            cadenas.push(c);
            d += c.length;
        });
        cadenas.push(new Uint8Array((4 - d % 4) % 4));
        var c1 = unir(sitios), c2 = unir(cadenas), resto = b.slice(8 + largo), r = vista(resto), ids = [];
        // En la primera etiqueta esta la version: se busca por su numero de recurso (0x0101021b).
        for (var q = 0; q < resto.length; q += r.getUint32(q + 4, true)) {
            var tipo = r.getUint16(q, true);
            if (tipo === 0x0180) for (var x = 8; x < r.getUint32(q + 4, true); x += 4) ids.push(r.getUint32(q + x, true));
            if (tipo !== 0x0102) continue;
            for (var a = 0, base = q + 16 + r.getUint16(q + 24, true); a < r.getUint16(q + 28, true); a++) if (ids[r.getUint32(base + 20 * a + 4, true)] === 0x0101021b) r.setUint32(base + 20 * a + 16, version, true);
            break;
        }
        var pool = unir([n2(1), n2(28), n4(28 + c1.length + c2.length), n4(n), n4(0), n4(0), n4(28 + c1.length), n4(0), c1, c2]);
        return unir([b.slice(0, 4), n4(8 + pool.length + resto.length), pool, resto]);
    }

    // ---- la firma: Android comprueba con ella que nadie ha cambiado la aplicacion
    async function sha(b) { return new Uint8Array(await crypto.subtle.digest('SHA-256', b)); }
    async function firmar(z, firma) {
        var trozos = [], partes = [z.cuerpo, z.indice, final(z, z.cuerpo.length)], RSA = n4(0x0103);
        for (var p of partes) for (var i = 0; i < p.length; i += 1048576) {
            var t = p.subarray(i, i + 1048576);
            trozos.push(await sha(unir([new Uint8Array([0xa5]), n4(t.length), t])));
        }
        var resumen = await sha(unir([new Uint8Array([0x5a]), n4(trozos.length)].concat(trozos)));
        var datos = unir([conLargo(conLargo(unir([RSA, conLargo(resumen)]))), conLargo(conLargo(firma.certificado)), n4(0)]);
        var modo = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, clave = await crypto.subtle.importKey('pkcs8', firma.clave, modo, false, ['sign']);
        var sello = new Uint8Array(await crypto.subtle.sign(modo, clave, datos));
        var firmante = unir([conLargo(datos), conLargo(conLargo(unir([RSA, conLargo(sello)]))), conLargo(firma.publica)]);
        var valor = unir([n4(0x7109871a), conLargo(conLargo(firmante))]), mide = n8(8 + valor.length + 24);
        var bloque = unir([mide, n8(valor.length), valor, mide, txt.encode('APK Sig Block 42')]);
        return unir([z.cuerpo, bloque, z.indice, final(z, z.cuerpo.length + bloque.length)]);
    }

    /** El cartel que sale en la tele: el nombre sobre un fondo cuyo color sale del propio nombre. */
    async function dibujo(nombre, ancho, alto) {
        var c = document.createElement('canvas'), g = c.getContext('2d'), tono = crc(txt.encode(nombre)) % 360, letra = alto / 3, t = ancho > alto ? nombre : Array.from(nombre)[0].toUpperCase();
        c.width = ancho;
        c.height = alto;
        var f = g.createLinearGradient(0, 0, ancho, alto);
        f.addColorStop(0, 'hsl(' + tono + ' 55% 32%)');
        f.addColorStop(1, 'hsl(' + (tono + 40) % 360 + ' 60% 16%)');
        g.fillStyle = f;
        g.fillRect(0, 0, ancho, alto);
        if (ancho === alto) letra = alto * 0.6;
        do { g.font = '700 ' + letra + 'px system-ui, sans-serif'; letra *= 0.94; } while (g.measureText(t).width > ancho * 0.86);
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(t, ancho / 2, alto / 2);
        return new Uint8Array(await (await new Promise(function (ok) { c.toBlob(ok, 'image/png'); })).arrayBuffer());
    }
    function corto(nombre) { return nombre.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, ''); }

    /** archivos: [{nombre, datos}], uno de ellos index.html. Con el mismo nombre, la nueva se instala encima de la vieja. */
    async function hacer(o) {
        var id = corto(o.nombre), z = o.archivos, hoja = z.find(function (a) { return /(^|\/)index\.html$/.test(a.nombre); });
        if (!id) throw new Error('Escribe un nombre con letras');
        if (!hoja) throw new Error('Falta el index.html');
        var raiz = hoja.nombre.slice(0, -10), dentro = z.filter(function (a) { return a.nombre.startsWith(raiz); });
        var minutos = Math.floor(Date.now() / 60000), dibujos = { icono: o.icono || await dibujo(o.nombre, 192, 192), cartel: o.cartel || await dibujo(o.nombre, 320, 180) };
        var todo = (await leerZip(o.plantilla)).map(function (a) {
            var m = /(icono|cartel)[^\/]*\.png$/.exec(a.nombre);
            if (m) a.datos = dibujos[m[1]];
            if (a.nombre === 'AndroidManifest.xml') a.datos = cambiarManifiesto(a.datos, { 'com.lesvencimos.tele.plantilla': o.paquete || 'com.lesvencimos.tele.a' + id, NOMBRE_DE_LA_APLICACION: o.nombre, VERSION_DE_LA_APLICACION: o.version || String(minutos) }, o.numero || minutos);
            return a;
        }).concat(dentro.map(function (a) { return { nombre: 'assets/' + a.nombre.slice(raiz.length), datos: a.datos }; }));
        return { nombre: id + '.apk', datos: await firmar(hacerZip(todo), o.firma) };
    }
    return { hacer: hacer, leerZip: leerZip };
})();
