"use strict";
/* Bajar una direccion contando los bytes, y reducir las fotos propias. Las webs y los videos van en extras.js. */
const MAX_VIDEO = 200000000, MAX_FOTO = 25000000;
const RED = { leidos: 0, alCambiar: null };
class ErrorRed extends Error { constructor(clave) { super(clave); this.clave = clave; } }

function redCuenta(n) { RED.leidos += n; if (RED.alCambiar) RED.alCambiar(RED.leidos); }

/* Baja una direccion entera. alAvanzar(leidos, total) total 0 si no lo dice. */
async function redBajar(url, { tope, alAvanzar, senal, tipo } = {}) {
  let r;
  try { r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: senal }); }
  catch (e) { throw e.name === "AbortError" ? e : new ErrorRed(navigator.onLine ? "CERRADA" : "SIN_RED"); }
  if (r.status === 429) throw new ErrorRed("LLENO");
  if (!r.ok) throw new ErrorRed(r.status === 404 ? "NO_EXISTE" : "ESTADO_" + r.status);
  const mime = r.headers.get("Content-Type") || "", total = +r.headers.get("Content-Length") || 0; // comprimido, total es menos que lo leido: el navegador ya vigila los cortes
  if (tipo && !tipo.test(mime)) { r.body && r.body.cancel(); throw new ErrorRed("OTRO_TIPO"); }
  if (tope && total > tope) { r.body && r.body.cancel(); throw new ErrorRed("PESA_MUCHO"); }
  const trozos = []; let leidos = 0;
  const lector = r.body.getReader();
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      trozos.push(value); leidos += value.length; redCuenta(value.length);
      if (tope && leidos > tope) { lector.cancel(); throw new ErrorRed("PESA_MUCHO"); }
      if (alAvanzar) alAvanzar(leidos, leidos > total ? 0 : total);
    }
  } catch (e) { throw e.name === "AbortError" || e.clave ? e : new ErrorRed("CORTADA"); }
  return { blob: new Blob(trozos, { type: mime.split(";")[0] }), mime, leidos };
}

/* Pregunta el peso sin bajar nada. 0 si no lo dicen. */
async function redPeso(url) {
  try { const r = await fetch(url, { method: "HEAD", credentials: "omit", referrerPolicy: "no-referrer" }); return r.ok && !r.headers.get("Content-Encoding") ? +r.headers.get("Content-Length") || 0 : 0; } catch { return 0; }
}

/* Las fotos propias se guardan reducidas: 960 puntos de lado como mucho, en JPEG. */
async function fotoReducida(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, 960 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise(s => c.toBlob(s, "image/jpeg", .8));
    if (!b) throw new ErrorRed("FOTO"); return b;
  } catch { throw new ErrorRed("FOTO"); } finally { URL.revokeObjectURL(url); }
}
