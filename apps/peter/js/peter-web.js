"use strict";
// Peter en la web: hace en el navegador lo que en el móvil hacen Acciones.java, Puente.java y CameraFeed.java.
// El cerebro es el mismo núcleo C++ de la app, compilado a WebAssembly (peter-nucleo.wasm).
// Nada sale del aparato: la memoria se guarda en este navegador (IndexedDB).
(() => {
  const BD = "/peter/entidad.db", GUARDAR_CADA = 15000;
  const CMD = { voz: 4, silbido: 5, cancelar: 6, olvidar: 7, callaSi: 8, callaNo: 9, nombre: 10, frio: 11, calor: 12, bien: 13, habSi: 14, habNo: 15, mira: 16 };
  const pref = JSON.parse(localStorage.getItem("peter-pref") || "{}");
  const P = (k, d) => (k in pref ? pref[k] : d);
  const poner = (k, v) => { pref[k] = v; localStorage.setItem("peter-pref", JSON.stringify(pref)); };
  let N = null, vivo = false, ocupado = false, bat = null, reloj = 0, guardando = false;
  let flujo = null, ctx = null, nodo = null, fuente = null, video = null, relojCam = 0, relojDisco = 0, relojCuerpo = 0, gps = 0;
  const lienzo = document.createElement("canvas");
  lienzo.width = 160; lienzo.height = 120;
  const pincel = lienzo.getContext("2d", { willReadFrequently: true });
  const aviso = t => { if (typeof toast === "function") toast(t); };

  function aDisco() {
    return new Promise(ok => {
      if (!N || guardando) return ok();
      guardando = true;
      N.FS.syncfs(false, () => { guardando = false; ok(); });
    });
  }
  const listo = (async () => {
    N = await PeterNucleo({ locateFile: f => "peter-nucleo.wasm" });
    N.FS.mkdir("/peter");
    N.FS.mount(N.IDBFS, {}, "/peter");
    await new Promise(ok => N.FS.syncfs(true, ok));
    try { bat = await navigator.getBattery(); } catch (e) { bat = null; }
  })();
  listo.catch(e => { console.error(e); setTimeout(() => aviso("Este navegador no puede cargar a Peter"), 500); });

  function cuerpo() {
    if (!vivo) return;
    const d = new Date();
    N.body(bat ? bat.level * 100 : NaN, bat ? bat.charging : false, d.getMonth() + 1, d.getHours());
  }
  async function abrirSentidos() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { mic: false, cam: false };
    const audio = { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
    const vid = { width: 320, height: 240, facingMode: P("front", true) ? "user" : "environment" };
    for (const q of [{ audio, video: vid }, { audio }, { video: vid }]) {
      try {
        flujo = await navigator.mediaDevices.getUserMedia(q);
        return { mic: flujo.getAudioTracks().length > 0, cam: flujo.getVideoTracks().length > 0 };
      } catch (e) { /* se prueba con menos */ }
    }
    return { mic: false, cam: false };
  }
  function sonido() {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    ctx.resume();
    nodo = ctx.createScriptProcessor(1024, 1, 1);
    nodo.onaudioprocess = e => {
      if (!vivo) return;
      const n = e.inputBuffer.length;
      N.audioBuf(n).set(e.inputBuffer.getChannelData(0));
      N.micPush(n);
      N.render(n);
      e.outputBuffer.getChannelData(0).set(N.audioBuf(n));
    };
    fuente = ctx.createMediaStreamSource(flujo);
    fuente.connect(nodo);
    nodo.connect(ctx.destination);
  }
  function camara() {
    video = document.createElement("video");
    video.muted = true; video.playsInline = true; video.srcObject = flujo;
    video.play().catch(() => {});
    relojCam = setInterval(() => {
      if (!vivo || video.readyState < 2) return;
      pincel.drawImage(video, 0, 0, 160, 120);
      N.frameBuf(160, 120).set(pincel.getImageData(0, 0, 160, 120).data);
      N.framePush(160, 120);
    }, 70);
  }
  function modo(decir) {
    const hab = P("mode", "porche") === "habitacion";
    if (vivo) { N.command(hab ? CMD.habSi : CMD.habNo); N.command(P("quiet", false) ? CMD.callaSi : CMD.callaNo); }
    if (decir) aviso(hab ? "Modo Habitación: Peter aprenderá si aquí molesta que pite" : "Modo Porche");
  }
  async function despertar() {
    if (vivo || ocupado) return;
    ocupado = true;
    try {
      await listo;
      let sim = P("sim", false), s = { mic: false, cam: false };
      if (!sim) {
        s = await abrirSentidos();
        if (!s.mic && !s.cam) {
          sim = true;
          aviso("Sin micrófono ni cámara: Peter despierta en su mundo de prueba");
        } else if (!s.mic) aviso("Sin micrófono: Peter ve, pero no oye ni habla");
      }
      N.setTempo(P("tempo", 3)); N.setPace(P("pace", 3)); N.setFocus1(P("fase1", true));
      if (!N.start(BD, sim, P("verbose", false), P("vad", 3), s.cam, s.mic)) { cerrarSentidos(); aviso("No se pudo despertar (mira el registro)"); return; }
      vivo = true;
      if (s.mic) sonido();
      if (s.cam) camara();
      modo(false); cuerpo();
      reloj = setInterval(() => N.tick(), 20);
      relojCuerpo = setInterval(cuerpo, 5000);
      relojDisco = setInterval(aDisco, GUARDAR_CADA);
    } catch (e) { console.error(e); cerrarSentidos(); aviso("No se pudo despertar a Peter"); }
    finally { ocupado = false; }
  }
  function cerrarSentidos() {
    clearInterval(relojCam);
    if (nodo) nodo.disconnect();
    if (fuente) fuente.disconnect();
    if (ctx) ctx.close();
    if (flujo) flujo.getTracks().forEach(t => t.stop());
    nodo = fuente = ctx = flujo = video = null;
  }
  function dormir() {
    if (!vivo) return Promise.resolve();
    vivo = false;
    [reloj, relojCuerpo, relojDisco].forEach(clearInterval);
    cerrarSentidos();
    N.stop();
    return aDisco();
  }
  async function dormido(hacer) {
    if (ocupado) return;
    await listo;
    const antes = vivo;
    await dormir();
    ocupado = true;
    try { aviso(await hacer()); await aDisco(); } catch (e) { aviso("Error: " + e); } finally { ocupado = false; }
    if (antes) despertar();
  }
  function borrar() {
    if (!confirm("Peter olvidará todo lo aprendido y volverá a nacer en blanco. ¿Seguro?")) return;
    dormido(() => {
      for (const s of ["", "-journal", "-wal", "-shm"]) try { N.FS.unlink(BD + s); } catch (e) { /* no estaba */ }
      return "Memoria borrada";
    });
  }
  async function exportar() {
    await listo;
    const clave = N.genKey();
    const c = prompt("Clave de recuperación. Apúntala en papel: sin ella nadie podrá recuperar esta copia. También puedes escribir la tuya (8 caracteres o más).", clave);
    if (c === null) return;
    if (c.length < 8) { aviso("La clave debe tener 8 caracteres o más"); return; }
    dormido(() => {
      const e = N.exportar(BD, c, "/copia.alma");
      if (e) return "Error: " + e;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([N.FS.readFile("/copia.alma")], { type: "application/octet-stream" }));
      a.download = "peter-" + new Date().toISOString().slice(0, 10) + ".alma";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      N.FS.unlink("/copia.alma");
      return "Copia guardada. Guarda la clave en otro sitio.";
    });
  }
  function importar() {
    const f = document.createElement("input");
    f.type = "file";
    f.onchange = async () => {
      if (!f.files[0]) return;
      const datos = new Uint8Array(await f.files[0].arrayBuffer());
      const c = prompt("Clave de la copia. Sustituirá al Peter de este navegador.");
      if (!c) return;
      dormido(() => {
        N.FS.writeFile("/copia.alma", datos);
        const e = N.importar("/copia.alma", c, BD);
        N.FS.unlink("/copia.alma");
        return e ? "Error: " + e : "Peter recuperado.";
      });
    };
    f.click();
  }
  function lugares(si) {
    if (gps) { navigator.geolocation.clearWatch(gps); gps = 0; }
    poner("gps", si);
    if (!si) { aviso("Lugares apagados: Peter ya no sabe dónde está"); return; }
    if (!navigator.geolocation) { aviso("Este navegador no da la ubicación"); return; }
    gps = navigator.geolocation.watchPosition(
      p => { if (vivo) N.location(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.coords.speed == null ? -1 : p.coords.speed); },
      () => { poner("gps", false); aviso("Sin permiso de ubicación Peter no puede aprender lugares"); }, { enableHighAccuracy: true });
    aviso("Lugares encendidos");
  }
  const ajuste = (k, d) => { if (vivo) aviso("Duerme a Peter antes de cambiar esto"); else poner(k, !P(k, d)); };
  const entero = s => { const n = parseInt(s, 10); return Number.isFinite(n) ? n : null; };
  const SOLO_MOVIL = "Eso solo lo hace la app del móvil";
  const acciones = {
    toggle: () => { vivo ? dormir() : despertar(); },
    reward: a => { const n = entero(a); if (!vivo) aviso("Primero pulsa «Despertar»"); else if (n !== null) N.reward(n); },
    feel: a => {
      if (!vivo) { aviso("Primero pulsa «Despertar»"); return; }
      N.command(a === "cold" ? CMD.frio : a === "hot" ? CMD.calor : CMD.bien);
      aviso(a === "cold" ? "Peter sabe que tienes frío" : a === "hot" ? "Peter sabe que tienes calor" : "Peter sabe que estás bien");
    },
    enroll: a => {
      if (!vivo || JSON.parse(N.state()).simMode) { aviso("Primero despierta a Peter con el micrófono"); return; }
      if (a === "voice" || a === "person") {
        const n = prompt("Nombre de quien va a hablar. Después, que diga 6 frases cortas distintas, con una pausa entre ellas.");
        if (n === null) return;
        N.enrollPerson(n.trim().slice(0, 40));
        aviso("Habla: 6 frases cortas, con pausas");
      } else if (a === "whistle") { N.command(CMD.silbido); aviso("Silba tu melodía-llave 3 veces, igual, con pausas."); }
      else if (a === "name") { N.command(CMD.nombre); aviso("Di «Peter» 3 veces, igual, con pausas."); }
      else N.command(CMD.cancelar);
    },
    forget: () => {
      if (!vivo) { aviso("Primero pulsa «Despertar»"); return; }
      if (confirm("Peter olvidará tu voz, tu silbido-llave y su nombre. Lo aprendido de objetos y palabras se conserva.")) N.command(CMD.olvidar);
    },
    playword: a => { const n = entero(a); if (vivo && n !== null) N.playWord(n); },
    playself: a => { const n = entero(a); if (vivo && n !== null) N.playWord(n | 0x80000000); },
    oirsonido: a => { const n = entero(a); if (vivo && n !== null && n >= 0 && n < 64) N.playWord(0x40000000 | n); },
    mode: a => { poner("mode", a === "habitacion" ? "habitacion" : "porche"); modo(true); },
    mira: () => { if (vivo) N.command(CMD.mira); },
    rate: a => { const p = a.split(":"), v = p[1] === "q" ? -100 : entero(p[1]); if (vivo && entero(p[0]) !== null && v !== null) N.rate(entero(p[0]), v); },
    gps: a => lugares(a === "on"),
    quiet: a => {
      const q = a === "on";
      poner("quiet", q);
      if (vivo) N.command(q ? CMD.callaSi : CMD.callaNo);
      aviso(q ? "Peter calla: escucha y aprende, pero no pita" : "Peter puede volver a pitar");
    },
    sim: () => ajuste("sim", false), front: () => ajuste("front", true), verbose: () => ajuste("verbose", false),
    vad: a => { const v = parseFloat(a); if (Number.isFinite(v)) { poner("vad", Math.max(1.5, Math.min(5, v))); if (vivo) aviso("Se aplicará al volver a despertarlo"); } },
    number: a => {
      const n = entero(a);
      if (!vivo) aviso("Primero pulsa «Despertar»");
      else if (n === null) aviso("Escribe un número entero");
      else if (Math.abs(n) > 9999) aviso("Hasta 9999");
      else N.sayNumber(n);
    },
    save: () => { if (vivo) { N.save(); setTimeout(aDisco, 400); aviso("Guardando memoria"); } },
    tempo: a => { const t = parseFloat(a); if (Number.isFinite(t)) { poner("tempo", t); if (N) N.setTempo(t); } },
    pace: a => { const p = entero(a); if (p !== null) { poner("pace", p); if (N) N.setPace(p); } },
    fase1: () => { poner("fase1", !P("fase1", true)); if (N) N.setFocus1(P("fase1", true)); },
    vibra: () => poner("vibra", !P("vibra", false)),
    vibrar: a => { if (P("vibra", false) && navigator.vibrate) navigator.vibrate({ si: [60, 80, 60], no: [300], pregunta: [60, 120, 200], ayuda: [150, 100, 150, 100, 150] }[a] || [40]); },
    export: exportar, import: importar, erase: borrar,
    brightness: () => aviso(SOLO_MOVIL), volume: () => aviso(SOLO_MOVIL), torch: () => aviso(SOLO_MOVIL), avisos_ajustes: () => aviso(SOLO_MOVIL)
  };

  window.Peter = {
    state() {
      const app = { running: vivo ? 1 : 0, busy: ocupado ? 1 : 0, mode: P("mode", "porche"), quiet: P("quiet", false) ? 1 : 0, sim: P("sim", false) ? 1 : 0,
        front: P("front", true) ? 1 : 0, verbose: P("verbose", false) ? 1 : 0, vad: P("vad", 3), battery: bat ? bat.level * 100 : -1, charging: bat && bat.charging ? 1 : 0,
        torch: 0, vibra: P("vibra", false) ? 1 : 0, tempo: P("tempo", 3), gps: P("gps", false) ? (gps ? 2 : 1) : 0, body: {} };
      return '{"app":' + JSON.stringify(app) + ',"core":' + (vivo ? N.state() : '{"running":0}') + "}";
    },
    progress: () => (vivo ? N.progress() : "{}"),
    drainLog: () => (N ? N.drainLog() : ""),
    avisos: () => '{"activo":0}',
    view() {
      const v = vivo ? N.view() : null;
      if (!v) return "";
      const espejo = P("front", true);
      let s = "";
      for (let y = 0; y < 48; ++y) for (let x = 0; x < 64; ++x) {
        const p = v[y * 64 + (espejo ? 63 - x : x)];
        s += String.fromCharCode((p >> 16) & 255, (p >> 8) & 255, p & 255, 255);
      }
      return "64,48," + btoa(s);
    },
    action(n, a) { if (acciones[n]) acciones[n](a == null ? "" : String(a)); return ""; }
  };
  addEventListener("pagehide", () => { if (vivo) dormir(); });
})();
