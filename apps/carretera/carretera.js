// aquí se cambia la dificultad: carriles, velocidad de salida y cuánto sube cada segundo
var CARRILES = 4;
var SALIDA = 520;
var SUBE = 9;
// aquí se ponen los colores: tu coche y los demás
var MI_COCHE = '#ff3d81';
var OTROS = ['#43d9ff', '#ffd23d', '#9d7bff', '#54e08a', '#ff8a3d'];

// El juego se dibuja siempre como si la pantalla midiera 1920 x 1080, y luego se estira a la que haya.
var lienzo = document.getElementById('juego'), g = lienzo.getContext('2d');
var ANCHO = 1920, ALTO = 1080, VIA = 1000, IZQ = (ANCHO - VIA) / 2, CARRIL = VIA / CARRILES;
var yo, coches, monedas, puntos, metros, velocidad, falta, estado = 'inicio', record = 0;
try { record = Number(localStorage.getItem('carretera')) || 0; } catch (x) { /* sin memoria */ }

function empezar() {
  yo = { carril: 1, x: centro(1), y: 830, gas: 1 };
  coches = [];
  monedas = [];
  puntos = metros = 0;
  velocidad = SALIDA;
  falta = 500;
  estado = 'jugando';
}
function centro(c) { return IZQ + CARRIL * (c + 0.5); }

// Los mandos: las flechas y OK del mando de la tele, el teclado, o tocar a un lado y a otro.
function mover(lado) { if (estado === 'jugando') yo.carril = Math.max(0, Math.min(CARRILES - 1, yo.carril + lado)); }
function aceptar() { if (estado !== 'jugando' && performance.now() > espera) empezar(); }
var espera = 0;
addEventListener('keydown', function (ev) {
  if (ev.key === 'ArrowLeft') mover(-1);
  else if (ev.key === 'ArrowRight') mover(1);
  else if (ev.key === 'ArrowUp') yo.gas = 1.35;
  else if (ev.key === 'ArrowDown') yo.gas = 0.65;
  else if (ev.key === 'Enter' || ev.key === ' ') aceptar();
  else return;
  ev.preventDefault();
});
addEventListener('keyup', function (ev) { if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') yo.gas = 1; });
lienzo.addEventListener('pointerdown', function (ev) {
  if (estado !== 'jugando') aceptar(); else mover(ev.clientX < innerWidth / 2 ? -1 : 1);
});

// Lo que pasa en cada instante. s son los segundos desde la última vez.
function avanzar(s) {
  velocidad += SUBE * s;
  var v = velocidad * yo.gas;
  metros += v * s / 40;
  yo.x += (centro(yo.carril) - yo.x) * Math.min(1, s * 12);
  falta -= v * s;
  if (falta <= 0) salir(v);
  coches.forEach(function (c) { c.y += (v - c.v) * s; });
  monedas.forEach(function (m) { m.y += v * s; });
  monedas = monedas.filter(function (m) {
    if (Math.abs(m.x - yo.x) < 90 && Math.abs(m.y - yo.y) < 110) { puntos += 50; return false; }
    return m.y < ALTO + 200;
  });
  coches = coches.filter(function (c) { return c.y < ALTO + 300 && c.y > -1200; });
  if (coches.some(function (c) { return Math.abs(c.x - yo.x) < 104 && Math.abs(c.y - yo.y) < 196; })) chocar();
}
// Salen coches por arriba. Siempre queda por lo menos un carril libre.
function salir(v) {
  var libres = [];
  for (var i = 0; i < CARRILES; i++) libres.push(i);
  libres.sort(function () { return Math.random() - 0.5; });
  var cuantos = 1 + Math.floor(Math.random() * (CARRILES - 1.6)), lento = SALIDA * 0.42;
  for (i = 0; i < cuantos; i++) coches.push({ x: centro(libres[i]), y: -260, v: lento, color: OTROS[Math.floor(Math.random() * OTROS.length)] });
  if (Math.random() < 0.6) monedas.push({ x: centro(libres[cuantos]), y: -260 });
  falta = 620 + v * 0.35;
}
function total() { return Math.floor(metros) + puntos; }
function chocar() {
  estado = 'choque';
  espera = performance.now() + 700;
  if (total() > record) { record = total(); try { localStorage.setItem('carretera', record); } catch (x) { /* sin memoria */ } }
}

// El dibujo: la ciudad a los lados, la carretera, los coches y los letreros.
function caja(x, y, w, h, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.fill();
}
function coche(x, y, color, mio) {
  var luz = g.createLinearGradient(0, y - 100, 0, y - 420);
  luz.addColorStop(0, 'rgba(255,240,190,' + (mio ? 0.34 : 0.16) + ')');
  luz.addColorStop(1, 'rgba(255,240,190,0)');
  g.fillStyle = luz;
  g.beginPath();
  g.moveTo(x - 44, y - 96); g.lineTo(x - 110, y - 420); g.lineTo(x + 110, y - 420); g.lineTo(x + 44, y - 96);
  g.fill();
  caja(x - 60, y - 66, 120, 34, 8, '#05060a');
  caja(x - 60, y + 36, 120, 34, 8, '#05060a');
  caja(x - 54, y - 100, 108, 200, 30, color);
  caja(x - 42, y - 48, 84, 44, 12, '#10131f');
  caja(x - 38, y + 44, 76, 28, 10, '#10131f');
  caja(x - 38, y + 2, 76, 36, 8, 'rgba(255,255,255,0.16)');
  caja(x - 46, y - 98, 22, 12, 5, '#fff6d6'); caja(x + 24, y - 98, 22, 12, 5, '#fff6d6');
  caja(x - 46, y + 88, 24, 10, 4, '#ff2b3d'); caja(x + 22, y + 88, 24, 10, 4, '#ff2b3d');
}
// Cada casa sale de su número, siempre igual, y así no hay que guardarlas.
function azar(n) { var v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }
function ciudad(px) {
  var alto = 360, primera = Math.floor(-px / alto) - 1;
  for (var i = primera; i <= primera + 5; i++) {
    for (var l = 0; l < 2; l++) {
      var n = i * 2 + l, y = i * alto + px, x = l ? IZQ + VIA + 70 : 30, w = IZQ - 100;
      caja(x, y + 14, w, alto - 28, 10, ['#141a33', '#1b1638', '#10253a'][Math.floor(azar(n) * 3)]);
      caja(x + 24, y + 38, w - 48, alto - 76, 6, 'rgba(0,0,0,0.25)');
      for (var k = 0; k < 6; k++) if (azar(n * 9 + k) > 0.45) caja(x + 48 + (k % 3) * 100, y + 70 + Math.floor(k / 3) * 120, 56, 60, 4, azar(n + k * 5) > 0.5 ? '#ffd98a' : '#5b7bd6');
      var neon = ['#ff3d81', '#43d9ff', '#9d7bff'][Math.floor(azar(n + 0.5) * 3)];
      caja(l ? x - 10 : x + w - 4, y + 60, 14, alto - 120, 7, neon);
    }
  }
}
function letras(t, x, y, tam, color, lado) {
  g.font = '800 ' + tam + 'px system-ui, sans-serif';
  g.textAlign = lado || 'center';
  g.lineWidth = tam / 6;
  g.strokeStyle = 'rgba(5,6,12,0.85)';
  g.lineJoin = 'round';
  g.strokeText(t, x, y);
  g.fillStyle = color;
  g.fillText(t, x, y);
}
function dibujar() {
  var px = metros * 40;
  g.fillStyle = '#07080f';
  g.fillRect(0, 0, ANCHO, ALTO);
  ciudad(px * 0.9);
  g.fillStyle = '#1b1e2b';
  g.fillRect(IZQ, 0, VIA, ALTO);
  caja(IZQ - 12, -20, 12, ALTO + 40, 2, '#ff3d81');
  caja(IZQ + VIA, -20, 12, ALTO + 40, 2, '#43d9ff');
  g.fillStyle = '#6d7390';
  for (var c = 1; c < CARRILES; c++) for (var y = px % 160 - 160; y < ALTO; y += 160) g.fillRect(IZQ + CARRIL * c - 5, y, 10, 80);
  monedas.forEach(function (m) {
    g.fillStyle = '#ffd23d'; g.beginPath(); g.arc(m.x, m.y, 34, 0, 7); g.fill();
    g.fillStyle = '#a66f00'; g.fillRect(m.x - 5, m.y - 18, 10, 36);
  });
  coches.forEach(function (q) { coche(q.x, q.y, q.color); });
  coche(yo.x, yo.y, MI_COCHE, true);
  // Los números van metidos hacia dentro: muchas teles recortan un poco los bordes.
  letras(total() + ' puntos', 100, 110, 64, '#ffffff', 'left');
  letras('Récord ' + record, ANCHO - 100, 110, 48, '#b9c0dc', 'right');
  if (estado !== 'jugando') {
    g.fillStyle = 'rgba(5,6,12,0.62)';
    g.fillRect(0, 0, ANCHO, ALTO);
    letras(estado === 'inicio' ? 'Carretera de noche' : total() + ' puntos', ANCHO / 2, 440, 130, '#ffffff');
    letras(estado === 'inicio' ? 'Izquierda y derecha para cambiar de carril' : total() >= record && record ? '¡Récord nuevo!' : 'Tu récord es ' + record, ANCHO / 2, 560, 54, '#ffd23d');
    letras('Pulsa OK para ' + (estado === 'inicio' ? 'arrancar' : 'volver a salir'), ANCHO / 2, 680, 54, '#43d9ff');
  }
}

// El reloj del juego: ajusta el dibujo a la pantalla, sin deformarlo, y repite.
function encajar() {
  var e = Math.min(devicePixelRatio || 1, 2), w = Math.round(innerWidth * e), h = Math.round(innerHeight * e);
  if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
  var k = Math.min(w / ANCHO, h / ALTO);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#07080f';
  g.fillRect(0, 0, w, h);
  g.setTransform(k, 0, 0, k, (w - ANCHO * k) / 2, (h - ALTO * k) / 2);
}
var antes = 0;
function repetir(ahora) {
  var s = Math.min((ahora - antes) / 1000, 0.05);
  antes = ahora;
  if (estado === 'jugando') avanzar(s);
  encajar();
  dibujar();
  requestAnimationFrame(repetir);
}
empezar();
estado = 'inicio';
lienzo.focus();
requestAnimationFrame(repetir);
