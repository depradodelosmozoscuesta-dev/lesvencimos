/*
 * Lector M4 para iPhone - sw.js: guarda la app en el telefono para que abra sin conexion.
 * Al publicar una version nueva hay que cambiar CAJA; si no, los telefonos siguen con la vieja.
 * Codigo propio de dominio publico (CC0).
 */
'use strict';
var CAJA = 'lector-m4-0.3.1';
var ARCHIVOS = ['./', 'estilo.css', 'nucleo.js', 'hojas.js', 'mando.js', 'app.js', 'ejemplos/261221-19-C-JuegoBree.m4', 'ejemplos/261221-20-C-JuegoBree.m4', 'manifest.webmanifest', 'icono-180.png', 'icono-512.png'];
self.addEventListener('install', function (ev) {
    ev.waitUntil(caches.open(CAJA).then(function (c) {
        return c.addAll(ARCHIVOS.map(function (a) { return new Request(a, { cache: 'reload' }); }));
    }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (ev) {
    ev.waitUntil(caches.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) { return k.startsWith('lector-m4-') && k !== CAJA; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (ev) {
    if (ev.request.method !== 'GET' || new URL(ev.request.url).origin !== location.origin) return;
    ev.respondWith(caches.open(CAJA).then(function (c) {
        return c.match(ev.request.mode === 'navigate' ? './' : ev.request, { ignoreSearch: true });
    }).then(function (r) { return r || fetch(ev.request); }));
});
