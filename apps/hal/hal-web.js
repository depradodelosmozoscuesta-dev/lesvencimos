"use strict";
// Hal en la web: hace en el navegador lo que en el móvil hace CerebeloService.java
// (micrófono, batería y altavoz). El cerebro es el mismo programa en C, compilado a WebAssembly.
// Nada sale del aparato: la memoria se guarda en este navegador (IndexedDB).
(() => {
  let N = null, despierto = false, ultimoWav = 0, bat = null, guardando = false;
  const cod = new TextEncoder(), dec = new TextDecoder();
  function peticion(metodo, ruta, cuerpo) {
    const b = cod.encode(cuerpo || "");
    const n = N.ccall("hal_peticion", "number", ["string"], [metodo + " " + ruta + " HTTP/1.1\r\nContent-Length: " + b.length + "\r\n\r\n" + (cuerpo || "")]);
    const p = N._hal_salida(), t = N.HEAPU8.slice(p, p + n);
    let i = 0;
    while (i < n - 3 && !(t[i] === 13 && t[i + 1] === 10 && t[i + 2] === 13 && t[i + 3] === 10)) i++;
    const cab = dec.decode(t.subarray(0, i)), tipo = /Content-Type: ([^\r\n]*)/.exec(cab);
    return new Response(t.slice(i + 4), { status: +cab.split(" ")[1] || 500, headers: { "Content-Type": tipo ? tipo[1] : "text/plain" } });
  }
  const fetchReal = window.fetch.bind(window);
  window.fetch = (r, o) => {
    if (typeof r !== "string" || !r.startsWith("/api/")) return fetchReal(r, o);
    if (!despierto) return Promise.reject(new Error("Hal duerme"));
    try { return Promise.resolve(peticion((o && o.method) || "GET", r, o && o.body)); } catch (e) { return Promise.reject(e); }
  };
  navigator.sendBeacon = (r, c) => { if (despierto) peticion("POST", r, c); return true; };

  function aDisco() {
    if (!N || guardando) return;
    guardando = true;
    N.FS.syncfs(false, () => { guardando = false; });
  }
  async function oido() {
    const flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    const filtro = ctx.createBiquadFilter();       // sin esto, al bajar a 8 kHz los agudos se doblan
    filtro.type = "lowpass"; filtro.frequency.value = 3400;
    const nodo = ctx.createScriptProcessor(2048, 1, 1), mudo = ctx.createGain(), paso = ctx.sampleRate / 8000;
    mudo.gain.value = 0;
    let pos = 0, n = 0, suma = 0, pico = 0, trozo = 0;
    const pcm = new Int16Array(8000);
    nodo.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0);
      for (; pos < d.length; pos += paso) {
        const v = Math.max(-1, Math.min(1, d[pos | 0]));
        pcm[n++] = v * 32767; suma += v * v; pico = Math.max(pico, Math.abs(v));
        if (++trozo === 800) {
          const nivel = Math.min(1, Math.log1p(Math.sqrt(suma / 800) * 32) / 3.5);
          peticion("POST", "/api/mic", "lvl=" + nivel.toFixed(2) + ";clip=" + (pico > 0.97 ? 1 : 0) + ";on=1");
          suma = pico = trozo = 0;
        }
        if (n === 8000) { N.FS.writeFile("entidad_oido_native.pcm", new Uint8Array(pcm.buffer)); n = 0; }
      }
      pos -= d.length;
    };
    ctx.createMediaStreamSource(flujo).connect(filtro).connect(nodo).connect(mudo).connect(ctx.destination);
  }
  async function altavoz() {
    const p = (await peticion("GET", "/api/out").text()).split("|");
    if (+p[0] > ultimoWav && p[1] && !p[1].includes("/")) {
      ultimoWav = +p[0];
      try {
        const u = URL.createObjectURL(new Blob([N.FS.readFile(p[1])], { type: "audio/wav" })), a = new Audio(u);
        a.onended = a.onerror = () => URL.revokeObjectURL(u);
        a.play().catch(() => {});
      } catch (e) { /* aún no está escrito */ }
    }
  }
  function cuerpo() {
    peticion("POST", "/api/hw", (bat ? "bat=" + Math.round(bat.level * 100) + ";chg=" + (bat.charging ? 1 : 0) + ";" : "chg=0;") + "torch=0;psave=0;wset=0;wsec=0;prox=0");
  }
  async function despertar(boton) {
    boton.disabled = true;
    boton.textContent = "Despertando…";
    const preguntas = new Uint8Array(await (await fetchReal("preguntas.txt")).arrayBuffer());
    N = await HalNucleo({ locateFile: () => "hal-nucleo.wasm", print: () => {}, printErr: () => {}, preRun: [m => { m.ENV.CEREBELO_APK = "1"; }] });
    N.FS.mkdir("/hal");
    N.FS.mount(N.IDBFS, {}, "/hal");
    await new Promise(ok => N.FS.syncfs(true, ok));
    N.FS.chdir("/hal");
    try { N.FS.unlink("entidad_oido_native.pcm"); } catch (e) { /* no estaba */ }
    N.FS.writeFile("preguntas.txt", preguntas);
    try { bat = await navigator.getBattery(); } catch (e) { bat = null; }
    N.callMain([]);
    despierto = true;
    document.getElementById("despertar").remove();
    cuerpo();
    setInterval(cuerpo, 1500);
    setInterval(altavoz, 220);
    setInterval(aDisco, 15000);
    document.addEventListener("visibilitychange", () => { if (document.hidden) aDisco(); });
    poll();
    try { await oido(); } catch (e) { toast("Sin micrófono: Hal no oye, pero puedes usar los botones"); }
  }
  addEventListener("DOMContentLoaded", () => {
    const d = document.createElement("div");
    d.id = "despertar";
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#050507;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;text-align:center;padding:24px;font:20px/1.4 system-ui,sans-serif";
    d.innerHTML = '<div style="font-size:44px;font-weight:600">Hal</div><div>Aprende en este aparato y no manda nada fuera.<br>Pide el micrófono para oírte; si no lo hay, van los botones.</div>';
    const b = document.createElement("button");
    b.textContent = "Despertar a Hal";
    b.style.cssText = "font:600 24px system-ui,sans-serif;padding:16px 32px;border-radius:12px;border:0;background:#fff;color:#111;cursor:pointer";
    b.onclick = () => despertar(b).catch(e => { console.error(e); d.remove(); toast("Este navegador no puede cargar a Hal"); });
    d.appendChild(b);
    document.body.appendChild(d);
    b.focus();
  });
})();
