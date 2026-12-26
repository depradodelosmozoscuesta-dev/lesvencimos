"use strict";
/* Lo que se trae de internet: textos, fotos y videos. Nada se guarda aqui: solo se baja y se cuenta. */
const PUERTA = "https://puerta.lesvencimos.workers.dev";
const COMMONS = "https://commons.wikimedia.org/w/api.php?origin=*&action=query&format=json&formatversion=2&generator=search&gsrnamespace=6";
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

/* Una web normal, por la puerta de Cloudflare. Devuelve el texto, el peso que tenia y la direccion final. */
async function redWeb(url) {
  let r;
  try { r = await fetch(PUERTA + "/w?u=" + encodeURIComponent(url), { credentials: "omit" }); } catch { throw new ErrorRed(navigator.onLine ? "PUERTA" : "SIN_RED"); }
  if (!r.ok) { const c = (await r.text()).trim(); throw new ErrorRed(/^[A-Z_0-9]+$/.test(c) ? c : r.status === 404 || r.status === 403 ? "PUERTA" : "ESTADO_" + r.status); }
  const bytes = new Uint8Array(await r.arrayBuffer()), mime = r.headers.get("Content-Type") || "";
  redCuenta(bytes.length);
  let texto = textoDeBytes(bytes, mime);
  const fin = /<!--M4 peso=(\d+) cortada=([01])-->\s*$/.exec(texto);
  if (fin) texto = texto.slice(0, fin.index);
  return { texto, mime, original: fin ? +fin[1] : bytes.length, cortada: !!fin && fin[2] === "1", url: r.headers.get("X-M4-Direccion") || url };
}

const deMeta = (m, c) => m && m[c] ? new DOMParser().parseFromString(m[c].value, "text/html").body.textContent.replace(/\s+/g, " ").trim() : "";

/* clase: imagen o video. Devuelve fichas M4W listas para ensenar. */
async function mediosBuscar(clase, que) {
  const info = clase === "video" ? "&prop=videoinfo&viprop=url%7Csize%7Cmime%7Cderivatives%7Cextmetadata" : "&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cextmetadata&iiurlwidth=960";
  const { blob } = await redBajar(COMMONS + "&gsrlimit=12&gsrsearch=" + encodeURIComponent("filetype:" + (clase === "video" ? "video " : "bitmap ") + que) + info)
    .catch(e => { throw e.clave === "CERRADA" ? new ErrorRed("LLENO") : e; }); // cuando esta ocupado contesta sin el permiso para otras webs
  let d; try { d = JSON.parse(await blob.text()); } catch { throw new ErrorRed("LLENO"); }
  if (d.error) throw new ErrorRed("LLENO");
  const fichas = [];
  for (const p of ((d.query || {}).pages || []).sort((a, b) => a.index - b.index)) {
    const i = (p.videoinfo || p.imageinfo || [])[0]; if (!i) continue;
    const titulo = p.title.replace(/^[^:]+:/, "").replace(/\.\w+$/, "").replace(/_/g, " ");
    const c = { TITULO: titulo.slice(0, 200), AUTOR: deMeta(i.extmetadata, "Artist").slice(0, 120), LICENCIA: deMeta(i.extmetadata, "LicenseShortName").slice(0, 60) };
    if (clase === "video") {
      const segundos = Math.round(i.duration || 0);
      // La version mas grande que no pase de 480 de alto. Su peso es una cuenta: bits por segundo por segundos.
      const op = (i.derivatives || []).filter(x => /webm|mp4/.test(x.type || "") && x.bandwidth && x.height && x.height <= 480 && !/\.m3u8/.test(x.src)).sort((a, b) => b.height - a.height || a.bandwidth - b.bandwidth)[0];
      Object.assign(c, op ? { DIRECCION: op.src, PESO: String(Math.round(op.bandwidth * segundos / 8)), ANCHO: String(op.width), ALTO: String(op.height) } : { DIRECCION: i.url, PESO: String(i.size), ANCHO: String(i.width), ALTO: String(i.height) });
      if (segundos) c.DURACION = String(segundos);
    } else {
      const chica = i.thumburl && i.thumbwidth < i.width;
      Object.assign(c, { DIRECCION: chica ? i.thumburl : i.url, ANCHO: String(chica ? i.thumbwidth : i.width), ALTO: String(chica ? i.thumbheight : i.height) });
      if (!chica) c.PESO = String(i.size);
    }
    fichas.push({ tipo: clase === "video" ? "VIDEO" : "IMAGEN", campos: c, texto: deMeta(i.extmetadata, "ImageDescription").slice(0, 300), aprox: clase === "video" });
  }
  return fichas;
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
