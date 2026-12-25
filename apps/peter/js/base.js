"use strict";
// Puente con la app, estado, utilidades, sonrisa y textos fijos.
// Puente con la app (Java): window.Peter.state(), view(), drainLog(), action(nombre, argumento).
// Si se abre en un navegador normal (sin la app) funciona con datos de ejemplo.
const bridge = window.Peter || {
  state: () => JSON.stringify({ app: { running: 0, mode: "porche", battery: 80, charging: 0 }, core: { running: 0 } }),
  view: () => "", drainLog: () => "", action: (a, b) => { console.log("acción", a, b); return ""; }
};
function progress() {
  try { return JSON.parse(bridge.progress ? bridge.progress() : "{}"); } catch (e) { return {}; }
}
// Nivel a partir de la fiabilidad (aciertos+1)/(intentos+2): «domina» a partir del 80 %.
function lvl(r) {
  const p = Math.round((r || 0) * 100);
  const cls = p >= 80 ? "g" : p >= 60 ? "a" : "";
  const txt = p >= 80 ? "domina" : p >= 60 ? "casi" : "aprendiendo";
  return '<span class="lvl ' + cls + '">' + txt + " · " + p + " %</span>";
}
// Solo el sonido de Peter (lo que pitó él), nunca la grabación del micro.
function selfWord(n) { return n ? '<button class="wbtn" title="Su sonido" onclick="act(\'playself\',' + (n | 0) + ')">A' + (n | 0) + " 🔊</button>" : "—"; }
// Fotograma de lo que veía al nombrar o inventar un nombre (en memoria; se pierde al cerrar la app).
const PHOTOS = {};
function snapCam() {
  const cv = document.getElementById("cam");
  if (!cv || !cv.width || !((S.core || {}).camLum >= 0)) return "";
  try { return cv.toDataURL("image/jpeg", 0.8); } catch (e) { return ""; }
}
function showPhoto(id) {
  const u = PHOTOS[id];
  if (!u) return;
  const o = document.getElementById("photoBig");
  o.querySelector("img").src = u;
  o.style.display = "flex";
}
function word(n) { return n ? '<button class="wbtn" onclick="act(\'playword\',' + (n | 0) + ')">A' + (n | 0) + " ▶</button>" : "—"; }
function prow(label, right) { return '<div class="kv"><span>' + label + "</span><span>" + right + "</span></div>"; }
let S = { app: {}, core: {} };
let currentDrawer = null;
let logText = "";
let lastKineticKey = "";
let lastRewardAt = -1;

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(window._tTimer);
  window._tTimer = setTimeout(() => t.classList.remove("show"), 2200);
}
function setKineticText(el, text, stepMs) {
  el.innerHTML = "";
  String(text || "").trim().split(/\s+/).filter(Boolean).forEach((w, i) => {
    const sp = document.createElement("span");
    sp.className = "kinetic-word";
    sp.style.animationDelay = (i * stepMs) + "ms";
    sp.textContent = w;
    el.appendChild(sp);
  });
}
function act(name, arg) {
  let r = "";
  try { r = bridge.action(name, arg == null ? "" : String(arg)); } catch (e) { r = "Error: " + e; }
  if (r) toast(r);
  setTimeout(poll, 150);
  if (currentDrawer) setTimeout(renderDrawer, 300);
}
function reward(v) {
  const c = S.core || {};
  if (!c.running) { toast("Primero pulsa «Despertar»"); return; }
  act("reward", v);
}

// ---------------------------------------------------------------- sonrisa (de Hal)
let smCurEndY = 18, smCurMidY = 48, smTgtEndY = 18, smTgtMidY = 48, smEnergy = 0.35, smPhase = 0;
function setSmile(mood, energy) {
  if (mood === "alegre") { smTgtEndY = 12; smTgtMidY = 52; }
  else if (mood === "triste") { smTgtEndY = 26; smTgtMidY = 38; }
  else if (mood === "incomodo") { smTgtEndY = 24; smTgtMidY = 40; }
  else if (mood === "dormido") { smTgtEndY = 23; smTgtMidY = 42; }
  else if (mood === "curioso") { smTgtEndY = 16; smTgtMidY = 49; }
  else { smTgtEndY = 18; smTgtMidY = 47; }
  smEnergy = Math.min(1, Math.max(0.22, energy));
}
(function animateSmileArc() {
  const ids = ["smileTrack", "smileRim", "smileGlow", "smileCore"].map(i => document.getElementById(i));
  const gr = document.getElementById("smileGrad");
  smPhase += 0.032 + smEnergy * 0.028;
  smCurEndY += (smTgtEndY - smCurEndY) * 0.08;
  smCurMidY += (smTgtMidY - smCurMidY) * 0.08;
  const breath = Math.sin(smPhase) * (1.8 + smEnergy * 2.4);
  const eY = smCurEndY - breath * 0.45, mY = smCurMidY + breath * 0.75;
  const d = "M 24," + eY.toFixed(1) + " Q 400," + mY.toFixed(1) + " 776," + eY.toFixed(1);
  ids.forEach(p => { if (p) p.setAttribute("d", d); });
  if (gr) {
    const span = 26 + smEnergy * 34, drift = Math.sin(smPhase * 0.65) * 14;
    gr.setAttribute("x1", Math.max(0, 50 - span + drift).toFixed(1) + "%");
    gr.setAttribute("x2", Math.min(100, 50 + span + drift).toFixed(1) + "%");
  }
  requestAnimationFrame(animateSmileArc);
})();

// ---------------------------------------------------------------- textos
const ACT_TXT = {
  "imitar": "Imita tu entonación con pitidos",
  "nombrar": "Dice el nombre de lo que ve",
  "balbucear": "Balbucea",
  "inventar nombre": "Inventa un nombre para esto",
  "silencio": "Escucha"
};
const MOOD_CLASS = { alegre: "mood-piropo", triste: "mood-decepcion", curioso: "mood-curioso", incomodo: "mood-urgencia", cansado: "mood-decepcion" };
const TH_TXT = { frio: "frío", bien: "bien", calor: "calor", "?": "sin saber" };
const SRC_TXT = { termometro: "termómetro", persona: "lo que tú dices", bateria: "temperatura del teléfono", ninguna: "ningún sensor" };
function secs(ms) { return (ms / 1000).toFixed(ms < 10000 ? 1 : 0).replace(".", ",") + " s"; }
