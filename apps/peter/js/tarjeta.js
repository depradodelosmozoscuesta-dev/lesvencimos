"use strict";
// Barra «Ahora», tarjeta de lo último que dijo y su historial.
const DEC_KIND = ["hablar", "callarse («para»)", "seguir («sigue»)", "pausa"];
const NOWNAME = { "callado": "🤫 Callado", "hablando": "🔊 Hablando", "imitar": "🦜 Imitando", "nombrar": "🏷️ Nombrando",
  "inventar nombre": "💡 Proponiendo un nombre", "responder": "💬 Contestando", "balbucear": "🎶 Jugando con sonidos" };
const PACENAME = ["⏩ Normal", "🐢 Lento", "👣 Paso a paso", "🗣️ Por turnos"];
function renderNow(c) {
  const n = c.now || {};
  document.getElementById("nowWhat").textContent = c.running ? (NOWNAME[n.what] || n.what || "—") : "Dormido (app parada)";
  document.getElementById("nowWhy").textContent = c.running && n.why ? "· " + n.why + (n.wait > 0 ? " (" + Math.ceil(n.wait / 1000) + " s)" : "") : "";
  document.getElementById("nowFocus").textContent = c.running && n.focus ? "atento a: " + n.focus : "";
  document.getElementById("paceBtn").textContent = PACENAME[n.pace | 0] || "Ritmo";
}
function cyclePace() { act("pace", String(((((S.core || {}).now || {}).pace | 0) + 1) % 4)); }
function rateDec(id, r) { act("rate", id + ":" + r); lastDecKey = ""; holdUntil = 0; }
function decIcon(d) {
  if (d.type === 1) return "🤫";
  if (d.type === 2) return "▶️";
  if (d.type === 3) return "🤫";
  return (SAY[d.kind] || {}).i || "🔊";
}
// Tarjeta de cada pitido: qué quiere decir, para entenderle sin adivinar (y su vibración).
const SAY = {
  "imitar": { i: "🦜", t: "Te imito", s: "Repite tu entonación: así aprende tus palabras", v: "hablar" },
  "nombrar": { i: "🏷️", t: "Esto se llama…", s: "Dice el nombre de lo que ve", v: "hablar" },
  "responder": { i: "💬", t: "Te contesto", s: "Lo que suele venir después de lo que dijiste", v: "hablar" },
  "balbucear": { i: "🎶", t: "Juego con sonidos", s: "Practica por su cuenta. Si molesta: 🤐", v: "suave" },
  "inventar nombre": { i: "💡", t: "¿Lo llamamos así?", s: "Propone un nombre para lo que ve. 👍 si te vale", v: "pregunta" },
  "pregunta": { i: "❓", t: "¿Qué? ¿Era esto?", s: "Te pregunta: contesta con 👍 o 👎", v: "pregunta" },
  "existo": { i: "👂", t: "¡Aquí estoy!", s: "Ha oído su nombre o tu llave", v: "suave" },
  "hola": { i: "👋", t: "¡Hola!", s: "Te ha reconocido", v: "si" },
  "adiós": { i: "👋", t: "Adiós", s: "", v: "suave" },
  "sí": { i: "✅", t: "Sí", s: "El motivo que sube (+)", v: "si" },
  "no": { i: "❌", t: "No", s: "El motivo que baja (−)", v: "no" },
  "vale": { i: "👌", t: "Vale", s: "Entendido", v: "si" },
  "pensando": { i: "👀", t: "Me fijo", s: "Mira lo que tiene delante", v: "suave" },
  "luego": { i: "⏳", t: "Luego", s: "", v: "suave" },
  "dormir": { i: "😴", t: "Me duermo", s: "Cargando: repasa lo de hoy", v: "suave" },
  "nota": { i: "📝", t: "Apuntado", s: "", v: "si" },
  "logro": { i: "🏆", t: "¡Aprendido!", s: "Ha aprendido algo nuevo", v: "si" },
  "urgencia": { i: "⚠️", t: "¡Atención!", s: "", v: "ayuda" },
  "susurro": { i: "🤫", t: "(bajito)", s: "", v: "suave" },
  "piropo": { i: "🌟", t: "¡Bravo!", s: "Celebra algo", v: "si" },
  "decepción": { i: "😞", t: "Oh…", s: "", v: "no" },
  "pícaro": { i: "😜", t: "¡Je!", s: "", v: "suave" },
  "cariño": { i: "🤗", t: "Cariño", s: "", v: "si" },
  "cálculo": { i: "🔢", t: "Un número", s: "Ábaco Sonoro", v: "suave" },
  "más": { i: "➕", t: "Más", s: "Sube: la base de lo positivo", v: "si" },
  "menos": { i: "➖", t: "Menos", s: "Baja: la base de lo negativo", v: "no" },
  "bien": { i: "🙂", t: "Bien", s: "Más + nota larga y cálida", v: "si" },
  "mal": { i: "🙁", t: "Mal", s: "Menos + nota larga y grave", v: "no" },
  "cerca": { i: "🤏", t: "Cerca", s: "Más + dos toquecitos juntos", v: "si" },
  "lejos": { i: "🔭", t: "Lejos", s: "Menos + un eco lejano", v: "no" },
  "roto": { i: "💥", t: "Roto", s: "Menos + trocitos que se rompen", v: "no" },
  "gracias": { i: "🙏", t: "¡Gracias!", s: "Se arregló lo que le pasaba", v: "si" },
  "ayuda": { i: "🆘", t: "Ayúdame", s: "Algo le hace perder recursos", v: "ayuda" }
};
let lastSaySeq = -1;
// Qué TIPO de mensaje es (lo que hace falta saber para contestarle): saludo, sí, no, pregunta...
const MEAN = {
  "saludo": { i: "👋", c: "Saludo", t: "Te saluda" },
  "para": { i: "✋", c: "Orden", t: "«Para»" },
  "nombre": { i: "🏷️", c: "Nombre", t: "El nombre de algo que conoce" },
  "concepto": { i: "📏", c: "Idea", t: "Una idea que conoce (grande, cerca…)" },
  "lugar": { i: "📍", c: "Lugar", t: "El nombre de un sitio" }
};
const CAT = { "hola": "Saludo", "adiós": "Despedida", "sí": "Afirmación", "vale": "Afirmación", "no": "Negación",
  "pregunta": "Pregunta", "inventar nombre": "Pregunta", "gracias": "Agradecimiento", "ayuda": "Petición de ayuda",
  "urgencia": "Aviso", "imitar": "Imitación", "nombrar": "Nombre", "responder": "Respuesta", "balbucear": "Juego",
  "palabra": "Tu palabra", "cálculo": "Número", "más": "Más (+)", "bien": "Más (+)", "cerca": "Más (+)",
  "menos": "Menos (−)", "mal": "Menos (−)", "lejos": "Menos (−)", "roto": "Menos (−)", "existo": "Atención", "logro": "Logro", "dormir": "Sueño" };
// 0.6.7: si lo último que hizo fue callarse al oírte (o entender «para»), la tarjeta lo dice y
// trae sus dos botones grandes: así enseñas «para» sin buscar en la lista.
let lastPauseId = -1;
function showPause(c, card) {
  const d0 = (c.decisions || [])[0];
  const sy = c.say || {};
  if (!d0 || !(d0.type === 1 || d0.type === 3) || (sy.seq && sy.ago <= d0.ago)) return false;
  card.classList.toggle("show", d0.ago < 6000);
  card.classList.toggle("old", d0.ago >= 6000);
  const key = d0.id * 100 + (d0.r || 0);
  if (key === lastPauseId) return true;
  lastPauseId = key;
  lastSaySeq = -2;  // que la próxima tarjeta de pitido se dibuje
  document.getElementById("sayPh").style.display = "none";
  document.getElementById("sayIco").textContent = "🤫";
  document.getElementById("sayC").textContent = d0.type === 1 ? "Orden «para»" : "Me he callado";
  document.getElementById("sayT").innerHTML = d0.type === 1 ? "Me callo: entendí «para» " + word(d0.word)
                                                            : "Me he callado al oírte decir " + word(d0.word);
  document.getElementById("sayS").textContent = d0.type === 1 ? "¿Lo entendí bien?" : "¿Esa palabra era «para»? Si sí, pulsa 👍 y la aprende.";
  const on = v => (d0.r > 0 && v > 0) || (d0.r < 0 && v < 0) ? ' style="outline:2px solid #7dd3fc"' : "";
  document.getElementById("sayB").innerHTML =
    '<button' + on(1) + ' onclick="rateDec(' + d0.id + ',5)">👍 Sí, bien callado</button>' +
    '<button' + on(-1) + ' onclick="rateDec(' + d0.id + ',-3)">👎 No era eso</button>';
  return true;
}
function showSay(c) {
  const card = document.getElementById("sayCard");
  const sy = c.say || {};
  if (!c.running) return;
  if (showPause(c, card)) return;
  if (!sy.seq) return;
  const fresh = sy.ago < 6000;
  card.classList.toggle("show", fresh);
  card.classList.toggle("old", !fresh);
  if (sy.seq === lastSaySeq) return;
  const first = lastSaySeq < 0;
  lastSaySeq = sy.seq;
  let m = SAY[sy.code] || { i: "🔊", t: sy.code, s: "", v: "suave" };
  let cat = CAT[sy.code] || "Pitido", sub = m.s;
  const mn = MEAN[sy.mean];
  if (mn && sy.code !== "pregunta") { cat = mn.c; m = { i: mn.i, t: mn.t, v: sy.mean === "saludo" ? "si" : m.v }; sub = "Lo ha aprendido contigo"; }
  if (sy.code === "gracias" && sy.detail) sub = "Se arregló: " + sy.detail;
  if (sy.code === "ayuda") sub = c.hungry ? "Batería baja: enchúfalo" : sy.detail ? "Siente: " + sy.detail : m.s;
  document.getElementById("sayIco").textContent = m.i;
  document.getElementById("sayC").textContent = cat;
  const own = sy.code !== "palabra";  // sus pitidos: solo su sonido
  document.getElementById("sayT").innerHTML = esc(m.t) + (sy.aud ? " " + (own ? selfWord(sy.aud) : word(sy.aud)) : "");
  // Al imitarte: qué oyó (tu grabación ▶) y cómo lo dice él (🔊), para saber qué está imitando.
  if (sy.code === "imitar" && sy.aud) sub = "Oyó " + word(sy.aud) + " y lo dice así " + selfWord(sy.aud);
  // Lo que veía al nombrarlo o proponer un nombre: un fotograma para saber de qué habla.
  const ph = document.getElementById("sayPh");
  let photo = "";
  if (sy.code === "inventar nombre" || sy.code === "nombrar") {
    photo = snapCam();
    if (photo && sy.dec) {
      PHOTOS[sy.dec] = photo;
      lastDecKey = "";  // que la fila del historial muestre la foto
      const ks = Object.keys(PHOTOS);
      if (ks.length > 60) delete PHOTOS[ks[0]];
    }
  }
  ph.style.display = photo ? "block" : "none";
  if (photo) { ph.src = photo; ph.onclick = () => { if (sy.dec) showPhoto(sy.dec); }; }
  document.getElementById("sayS").innerHTML = sy.code === "imitar" && sy.aud ? sub : esc(sub);
  document.getElementById("sayB").innerHTML = sy.dec
    ? '<button onclick="rateDec(' + sy.dec + ',3)">👍 Bien</button><button onclick="rateDec(' + sy.dec + ',8)">⭐ Muy bien</button>' +
      '<button onclick="rateDec(' + sy.dec + ',-3)">👎 Mal</button><button onclick="rateDec(' + sy.dec + ',\'q\')">🤐 Calla</button>'
    : "";
  if (!first && (S.app || {}).vibra === 1) act("vibrar", m.v);
}
function decRow(d, full) {
  const ago = d.ago < 60000 ? secs(d.ago) : Math.round(d.ago / 60000) + " min";
  let t = esc(d.t);
  if (d.aud) t += " " + (d.type === 0 ? selfWord(d.aud) : word(d.aud));
  if (d.word) t += " tras " + word(d.word);
  else if (full && d.after) t += " <small>(tras " + word(d.after) + ")</small>";
  if (full && d.imm) t += " <small>· en el momento le diste " + (d.imm > 0 ? "+" : "") + d.imm + "</small>";
  const good = d.r > 0 && d.r < 8, great = d.r >= 8, bad = d.r < 0 && !d.q, quiet = !!d.q;
  const ic = PHOTOS[d.id] ? '<img class="dthumb" src="' + PHOTOS[d.id] + '" onclick="showPhoto(' + d.id + ')">' : decIcon(d);
  return '<div class="dec"><span class="di">' + ic + '</span><span class="dt">' + t + '</span><span class="ago" data-at="' + (Date.now() - d.ago) + '">' + ago + "</span>" +
         '<button class="rb g' + (good ? " on" : "") + '" title="Bien" onclick="rateDec(' + d.id + "," + (good ? 0 : 3) + ')">👍</button>' +
         '<button class="rb s' + (great ? " on" : "") + '" title="¡Muy bien!" onclick="rateDec(' + d.id + "," + (great ? 0 : 8) + ')">⭐</button>' +
         '<button class="rb r' + (bad ? " on" : "") + '" title="Mal" onclick="rateDec(' + d.id + "," + (bad ? 0 : -3) + ')">👎</button>' +
         '<button class="rb q' + (quiet ? " on" : "") + '" title="Debiste callarte" onclick="rateDec(' + d.id + "," + (quiet ? "0" : "'q'") + ')">🤐</button></div>';
}
let lastDecKey = "";
// 0.6.7: la lista no se mueve bajo el dedo. Mientras la tocas (y 6 s después) no se redibuja;
// y el «hace X s» se actualiza sin rehacer las filas.
let holdUntil = 0;
function holdList() { holdUntil = Date.now() + 6000; }
function tickAgo() {
  document.querySelectorAll(".dec .ago[data-at]").forEach(el => {
    const a = Date.now() - Number(el.dataset.at);
    el.textContent = a < 60000 ? secs(a) : Math.round(a / 60000) + " min";
  });
}
setInterval(tickAgo, 1000);
function renderLastDecisions(c) {
  const box = document.getElementById("lastDecs");
  const ds = (c.running && c.decisions) ? c.decisions.slice(0, 12) : [];
  const key = ds.map(d => d.id + ":" + d.r + ":" + (d.q ? 1 : 0)).join("|") + "|" + Object.keys(PHOTOS).length;
  if (key === lastDecKey) return;
  if (Date.now() < holdUntil) return;
  lastDecKey = key;
  if (!ds.length) { box.innerHTML = ""; return; }
  box.innerHTML = '<div class="decs-head"><span>Historial: 👍 bien · ⭐ muy bien · 👎 mal · 🤐 debiste callarte</span><button onclick="openDrawer(\'historial\')">Todo ›</button></div>' +
                  ds.map(d => decRow(d, false)).join("");
}

// ---------------------------------------------------------------- cajones
