// aquí se ponen los letreros de neón: el texto y el color
var LETREROS = [
  ['ラーメン', '#ff4f6d'], ['漫画', '#43d9ff'], ['カラオケ', '#ffd23d'], ['ゲーム', '#9d7bff'], ['喫茶', '#54e08a']
];
// aquí se ponen los ambientes: nombre, color del cielo arriba y abajo, y lo que cae
var AMBIENTES = [
  { nombre: 'Lluvia', arriba: '#070b1c', abajo: '#3a2456', cae: 'lluvia' },
  { nombre: 'Despejado', arriba: '#050817', abajo: '#1d3a63', cae: 'nada' },
  { nombre: 'Nieve', arriba: '#0d1424', abajo: '#48587a', cae: 'nieve' },
  { nombre: 'Atardecer', arriba: '#2a1748', abajo: '#f0744e', cae: 'nada' }
];
var lienzo = document.getElementById('ciudad'), g = lienzo.getContext('2d'), ANCHO = 1920, ALTO = 1080;
var ajustes = { ambiente: 0, brillo: 1, reloj: true }, aviso = 'Flechas: ambiente y brillo. OK: reloj', hasta = 7000;
try { Object.assign(ajustes, JSON.parse(localStorage.getItem('ciudad'))); } catch (x) { /* empieza así */ }
if (!AMBIENTES[ajustes.ambiente]) ajustes.ambiente = 0;

// Los mandos: las flechas y OK del mando de la tele, el teclado, o tocar la pantalla.
function cambiar(que) {
  if (que === 'reloj') { ajustes.reloj = !ajustes.reloj; aviso = ajustes.reloj ? 'Con reloj' : 'Sin reloj'; }
  else if (que === 'mas' || que === 'menos') {
    ajustes.brillo = Math.max(0.2, Math.min(1, Math.round((ajustes.brillo + (que === 'mas' ? 0.1 : -0.1)) * 10) / 10));
    aviso = 'Brillo ' + Math.round(ajustes.brillo * 100) + ' %';
  } else {
    ajustes.ambiente = (ajustes.ambiente + que + AMBIENTES.length) % AMBIENTES.length;
    aviso = AMBIENTES[ajustes.ambiente].nombre;
    fondo = null;
  }
  hasta = performance.now() + 2500;
  try { localStorage.setItem('ciudad', JSON.stringify(ajustes)); } catch (x) { /* sin memoria */ }
}
var TECLAS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 'mas', ArrowDown: 'menos', Enter: 'reloj', ' ': 'reloj' };
addEventListener('keydown', function (ev) { if (ev.key in TECLAS) { cambiar(TECLAS[ev.key]); ev.preventDefault(); } });
lienzo.addEventListener('pointerdown', function (ev) {
  var x = ev.clientX / innerWidth;
  cambiar(x < 0.33 ? -1 : x > 0.67 ? 1 : 'reloj');
});

// Los edificios se inventan una vez, y siempre salen los mismos.
function azar(n) { var v = Math.sin(n * 91.7 + 3.1) * 43758.5453; return v - Math.floor(v); }
var filas = [0, 1, 2].map(function (f) {
  var lista = [], x = -20, n = f * 100;
  while (x < ANCHO) {
    var w = 90 + azar(n) * 110 + f * 26, h = [470, 350, 215][f] + azar(n + 0.3) * [330, 260, 170][f];
    lista.push({ x: x, w: w, h: h, n: n, antena: azar(n + 0.7) > 0.6 });
    x += w + 4 - f * 2;
    n++;
  }
  return lista;
});
var ventanas = [];
filas.forEach(function (lista, f) {
  lista.forEach(function (e) {
    var a = [9, 13, 18][f], paso = a * 2.2;
    for (var y = ALTO - e.h + paso; y < ALTO - 110; y += paso * 1.25) {
      for (var x = e.x + a; x < e.x + e.w - a * 1.6; x += paso) ventanas.push({ x: x, y: y, a: a, f: f, on: Math.random() < 0.38, color: Math.random() < 0.75 ? '#ffd48a' : '#9cc4ff' });
    }
  });
});
var gotas = [];
for (var i = 0; i < 260; i++) gotas.push({ x: Math.random() * ANCHO, y: Math.random() * ALTO, v: 0.6 + Math.random() * 0.8 });

// Lo que no se mueve se dibuja una vez y se guarda en otro lienzo. Así va suave también en una tele lenta.
var fondo = null;
function preparar() {
  var a = AMBIENTES[ajustes.ambiente], c = document.createElement('canvas'), viejo = g;
  c.width = ANCHO;
  c.height = ALTO;
  g = c.getContext('2d');
  var cielo = g.createLinearGradient(0, 0, 0, ALTO * 0.85);
  cielo.addColorStop(0, a.arriba);
  cielo.addColorStop(1, a.abajo);
  g.fillStyle = cielo;
  g.fillRect(0, 0, ANCHO, ALTO);
  if (a.cae === 'nada') {
    g.fillStyle = '#ffffff';
    for (var i = 0; i < 160; i++) { g.globalAlpha = 0.2 + azar(i) * 0.6; g.fillRect(azar(i + 0.1) * ANCHO, azar(i + 0.2) * 460, 3, 3); }
    g.globalAlpha = 1;
    g.fillStyle = '#fff3d4';
    g.beginPath(); g.arc(1500, 240, 84, 0, 7); g.fill();
    g.fillStyle = 'rgba(160,140,110,0.25)';
    [[1475, 215, 20], [1525, 262, 15], [1510, 205, 10]].forEach(function (m) { g.beginPath(); g.arc(m[0], m[1], m[2], 0, 7); g.fill(); });
  }
  var tonos = ['#161a35', '#0e1126', '#070917'];
  filas.forEach(function (lista, f) {
    lista.forEach(function (e) {
      g.fillStyle = tonos[f];
      g.fillRect(e.x, ALTO - e.h, e.w, e.h);
      if (e.antena) g.fillRect(e.x + e.w / 2 - 2, ALTO - e.h - 60, 4, 60);
      if (a.cae === 'nieve') { g.fillStyle = 'rgba(235,242,255,0.75)'; g.fillRect(e.x, ALTO - e.h - 5, e.w, 9); }
    });
    ventanas.forEach(function (v) {
      if (v.f !== f || !v.on) return;
      g.fillStyle = v.color;
      g.globalAlpha = [0.45, 0.65, 0.85][f];
      g.fillRect(v.x, v.y, v.a, v.a * 1.3);
    });
    g.globalAlpha = 1;
  });
  g.fillStyle = '#04050b';
  g.fillRect(0, ALTO - 70, ANCHO, 70);
  fondo = c;
  g = viejo;
}
function letreros(t) {
  LETREROS.forEach(function (l, i) {
    // Uno de ellos falla de vez en cuando, como todos los neones.
    if (i === 2 && Math.sin(t / 90) > 0.2 && t % 9000 < 700) return;
    var n = Array.from(l[0]), x = 190 + i * 385, y = 640 + azar(i + 5) * 90, h = n.length * 64 + 28;
    g.fillStyle = 'rgba(6,8,18,0.92)';
    g.fillRect(x - 44, y, 88, h);
    g.shadowColor = g.strokeStyle = g.fillStyle = l[1];
    g.shadowBlur = 26;
    g.lineWidth = 5;
    g.strokeRect(x - 44, y, 88, h);
    g.font = '700 54px system-ui, sans-serif';
    g.textAlign = 'center';
    n.forEach(function (c, k) {
      g.save();
      g.translate(x, y + 58 + k * 64);
      // En vertical, la raya que alarga la vocal se escribe de pie.
      if (c === 'ー') { g.translate(0, -20); g.rotate(Math.PI / 2); g.translate(0, 20); }
      g.fillText(c, 0, 0);
      g.restore();
    });
    g.shadowBlur = 0;
  });
}

// Lo que se mueve: la lluvia o la nieve, los letreros, el reloj y alguna ventana que se enciende o se apaga.
function dibujar(t, s) {
  if (!fondo) preparar();
  g.drawImage(fondo, 0, 0);
  letreros(t);
  var cae = AMBIENTES[ajustes.ambiente].cae;
  if (cae !== 'nada') {
    g.strokeStyle = 'rgba(190,210,255,0.35)';
    g.fillStyle = 'rgba(245,248,255,0.85)';
    g.lineWidth = 2;
    g.beginPath();
    gotas.forEach(function (q) {
      q.y += q.v * (cae === 'lluvia' ? 1300 : 90) * s;
      q.x += cae === 'lluvia' ? -160 * q.v * s : Math.sin(t / 900 + q.v * 20) * 24 * s;
      if (q.y > ALTO) { q.y = -30; q.x = Math.random() * (ANCHO + 200); }
      if (cae === 'lluvia') { g.moveTo(q.x, q.y); g.lineTo(q.x - 4, q.y + 30); } else { g.fillRect(q.x, q.y, 4 + q.v * 3, 4 + q.v * 3); }
    });
    g.stroke();
  }
  if (ajustes.reloj) {
    // El reloj se pasea unos píxeles, para que no se quede marcado en una pantalla OLED.
    var d = new Date(), mx = Math.sin(t / 60000) * 40, my = Math.cos(t / 47000) * 20;
    g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,0.94)';
    g.font = '700 210px system-ui, sans-serif';
    g.fillText(d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), 130 + mx, 300 + my);
    g.font = '500 52px system-ui, sans-serif';
    g.fillText(d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }), 142 + mx, 375 + my);
  }
  if (ajustes.brillo < 1) { g.fillStyle = 'rgba(0,0,0,' + (1 - ajustes.brillo) * 0.95 + ')'; g.fillRect(0, 0, ANCHO, ALTO); }
  if (t < hasta) {
    g.font = '600 46px system-ui, sans-serif';
    g.textAlign = 'center';
    var w = g.measureText(aviso).width + 80;
    g.fillStyle = 'rgba(5,6,12,0.85)';
    g.fillRect(ANCHO / 2 - w / 2, 930, w, 84);
    g.fillStyle = '#ffffff';
    g.fillText(aviso, ANCHO / 2, 988);
  }
}
var antes = 0, luces = 0;
function repetir(ahora) {
  var s = Math.min((ahora - antes) / 1000, 0.05), w = Math.min(Math.round(innerWidth * (devicePixelRatio || 1)), 1920);
  antes = ahora;
  var h = Math.round(w * innerHeight / innerWidth);
  if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
  // Llena la pantalla recortando un poco si no es de 16:9. Con el móvil de pie, se ve entera.
  var k = h > w ? w / ANCHO : Math.max(w / ANCHO, h / ALTO);
  g.setTransform(k, 0, 0, k, (w - ANCHO * k) / 2, h > w ? (h - ALTO * k) / 2 : h - ALTO * k);
  if (ahora > luces) {
    luces = ahora + 4000;
    for (var i = 0; i < 6; i++) { var v = ventanas[Math.floor(Math.random() * ventanas.length)]; v.on = !v.on; }
    fondo = null;
  }
  g.save();
  g.beginPath();
  g.rect(0, 0, ANCHO, ALTO);
  g.clip();
  dibujar(ahora, s);
  g.restore();
  requestAnimationFrame(repetir);
}
lienzo.focus();
requestAnimationFrame(repetir);
