"use strict";
// Pantalla principal: línea de estado, sondeo (poll), vista de cámara y registro.
function mainLine(c) {
  if (!c.running) return { key: "off", txt: "Dormido", sub: "Pulsa «Despertar». Todo se queda en este navegador." };
  if (c.enroll) return { key: "enroll" + c.enroll + c.enrollLeft, txt: c.person, sub: "Te escucha con atención" };
  if (c.thanksAgoMs < 5000 && c.thanks) return { key: "thx" + c.thanks, txt: "¡Gracias!", sub: "Se arregló: " + c.thanks + " (cada cosa tiene su «gracias»)" };
  if (c.sleep) return { key: "sleep", txt: "Durmiendo", sub: "Cargando de noche: repasa lo de hoy. Si le hablas, se despierta" };
  if (c.askAgoMs < 15000) return { key: "ask" + c.askHelp, txt: c.hungry ? "Estoy cansado…" : "Tengo " + TH_TXT[c.thermal] + "…",
                                   sub: c.hungry ? "Batería baja: te pide que lo enchufes" : "Te pide ayuda con pitidos" };
  if (c.look) return { key: "look", txt: "Mirando eso", sub: "Lo que digas ahora va con lo que ve" };
  if (c.oq) return { key: "oq" + c.oqWord, txt: "Callado", sub: "Entendió «para» (" + "A" + c.oqWord + "). Dile tu «sigue» o pulsa «Que pite»" };
  if (c.hungry) return { key: "tired", txt: "Cansado", sub: "Batería al " + Math.round(c.bat) + " % sin cargar: aprende peor. Cargar es su comida" };
  if (c.rwAgoMs < 2500) {
    const good = c.rwVal > 0;
    return { key: "rw" + c.rewardSum + "|" + c.rwVal, txt: good ? "¡Gracias!" : "Vale, eso no",
             sub: (good ? "+" : "") + c.rwVal + " a «" + (ACT_TXT[c.rwAct] || c.rwAct) + "» (lo hizo hace " + secs(c.rwActAgoMs) + ")" };
  }
  if (c.addressed) return { key: "addr", txt: "Te escucho", sub: "Sabe que le hablas a él" };
  if (c.actAgoMs < 2500) return { key: "act" + c.act + c.actNode, txt: ACT_TXT[c.act] || c.act, sub: c.actNode ? "sonido A" + c.actNode + (c.vis ? " · mirando V" + c.vis : "") : "" };
  if (c.quiet) return { key: "quiet", txt: "Callado", sub: "Escucha y aprende, pero no pita hasta que pulses «Que pite»" };
  return { key: "idle", txt: c.vis ? "Mirando" : "Escucha", sub: c.heardAgoMs < 4000 ? "Te ha oído" : "" };
}

// ---------------------------------------------------------------- refresco
function poll() {
  try { S = JSON.parse(bridge.state()); } catch (e) { return; }
  const a = S.app || {}, c = S.core || {};
  const wake = document.getElementById("btnWake");
  wake.textContent = c.running ? "Dormir" : "Despertar";
  wake.classList.toggle("on", !!c.running);
  const bq = document.getElementById("btnQuiet");
  bq.textContent = a.quiet ? "Que pite" : "Calla";
  bq.classList.toggle("on", !!a.quiet);
  document.getElementById("hMode").textContent = a.mode === "habitacion" ? "Habitación" : "Porche";
  document.getElementById("hMode").classList.toggle("on", a.mode === "habitacion");
  document.getElementById("hBat").textContent = (a.battery >= 0 ? Math.round(a.battery) + "%" : "--%") + (a.charging ? " ⚡" : "");
  // 0.7.2: tus ánimos y castigos se ven en sus recursos al momento («+8 ánimo», «-3 castigo»).
  const hRes = document.getElementById("hRes");
  const ecoNow = c.running && c.eco && c.ecoAgoMs != null && c.ecoAgoMs >= 0 && c.ecoAgoMs < 4000 && /ánimo|castigo/.test(c.eco);
  hRes.textContent = c.running && c.res != null ? (ecoNow ? (c.eco.charAt(0) === "+" ? "💛 " : "💔 ") + c.eco.replace(".0", "") + " → " : "recursos ") + Math.round(c.res) + "% ›" : "recursos ›";
  hRes.classList.toggle("on", !!ecoNow);
  // vúmetro: escala logarítmica respecto al ruido de fondo
  const vu = document.getElementById("vuBar");
  let lvl = 0;
  if (c.running && c.mic > 0) lvl = Math.max(0, Math.min(1, (Math.log10(c.mic) + 3.2) / 2.6));
  vu.style.width = (lvl * 100).toFixed(0) + "%";
  document.getElementById("vu").classList.toggle("voice", !!c.voiceNow);
  // ánimo
  const mood = !c.running ? "dormido" : (c.emotion || "neutral");
  document.body.className = MOOD_CLASS[mood] || (mood === "dormido" ? "mood-zzz" : "");
  setSmile(mood, 0.25 + lvl * 0.65 + (c.arousal || 0) * 0.25);
  // texto principal
  const m = mainLine(c);
  if (m.key !== lastKineticKey) {
    lastKineticKey = m.key;
    setKineticText(document.getElementById("kPrimary"), m.txt, 90);
    document.getElementById("kSub").textContent = m.sub || "";
  }
  document.getElementById("tagCtx").textContent = c.running ? (c.simMode ? "PETER · SIMULADO" : "PETER") + (c.focus && c.focus !== "nada" ? " · foco: " + c.focus : "") : "PETER";
  // aviso de petición de ayuda
  const ban = document.getElementById("banner");
  if (c.running && c.askAgoMs < 60000) {
    ban.textContent = c.hungry ? "Peter tiene la batería baja y pierde recursos: te ha pedido que lo enchufes."
                               : "Peter siente " + TH_TXT[c.thermal] + " (" + SRC_TXT[c.thermalSrc] + ") y pierde recursos: te ha pedido ayuda.";
    ban.classList.add("show");
  } else if (c.running && c.dark && !c.simMode) {
    ban.textContent = "Hay muy poca luz: Peter no ve bien y no aprende objetos a oscuras. Enciende la luz (o la linterna, en Cuerpo).";
    ban.classList.add("show");
  } else ban.classList.remove("show");
  // lateral de la cámara
  document.getElementById("camSide").innerHTML = c.running
    ? "Conoce <b>" + c.nV + "</b> cosas y <b>" + c.nA + "</b> sonidos<br>Siente: <b>" + TH_TXT[c.thermal] + "</b><br>" + esc(c.person || "")
    : "";
  // línea inferior: el último premio, para saber qué premiaste
  let meta = "";
  if (c.running && c.rwAgoMs < 60000)
    meta = "Último premio " + (c.rwVal > 0 ? "+" : "") + c.rwVal + " (efectivo " + c.rwEff + ") a «" + (ACT_TXT[c.rwAct] || c.rwAct) +
           "», que hizo " + secs(c.rwActAgoMs) + " antes · hace " + secs(c.rwAgoMs);
  else if (c.running && !c.quiet && c.actAgoMs < 6000 && (c.act === "balbucear" || c.act === "inventar nombre"))
    meta = "Ha pitado por su cuenta: si te molesta, «Mal»; si te gusta, «Bien» o contéstale. Así aprende cuándo pitar.";
  document.getElementById("metaLine").textContent = meta;
  showSay(c);
  renderNow(c);
  renderLastDecisions(c);
  if (currentDrawer === "registro" || currentDrawer === "razon" || currentDrawer === "cuerpo") renderDrawer();
}

function drawView() {
  const c = S.core || {};
  if (!c.running) return;
  let v = "";
  try { v = bridge.view(); } catch (e) { return; }
  if (!v) return;
  const parts = v.split(",");
  if (parts.length !== 3) return;
  const w = parseInt(parts[0], 10), h = parseInt(parts[1], 10);
  const bin = atob(parts[2]);
  if (!(w > 0 && h > 0) || bin.length !== w * h * 4) return;
  const cv = document.getElementById("cam");
  if (cv.width !== w || cv.height !== h) {
    cv.width = w; cv.height = h;
    cv.style.width = (w * 2) + "px"; cv.style.height = (h * 2) + "px";
  }
  const ctx = cv.getContext("2d");
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < bin.length; ++i) img.data[i] = bin.charCodeAt(i);
  ctx.putImageData(img, 0, 0);
}

function pullLog() {
  let l = "";
  try { l = bridge.drainLog(); } catch (e) { return; }
  if (l) {
    logText += l;
    if (logText.length > 30000) logText = logText.slice(logText.length - 30000);
    if (currentDrawer === "registro") renderDrawer();
  }
}

// ---------------------------------------------------------------- historial de decisiones (0.6)
