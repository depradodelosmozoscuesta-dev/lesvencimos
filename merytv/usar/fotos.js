// Las fotos y videos de la familia se guardan en este aparato: en el buzon solo estan siete dias.
let baseFotos = null;
let trayendoFotos = false;

function abrirBaseFotos() {
  return baseFotos = baseFotos || new Promise((si, no) => {
    const p = indexedDB.open("mery_fotos", 1);
    p.onupgradeneeded = () => p.result.createObjectStore("fotos");
    p.onsuccess = () => si(p.result);
    p.onerror = () => { baseFotos = null; no(p.error); };
  });
}

async function conFotos(modo, hacer) {
  const base = await abrirBaseFotos();
  return new Promise((si, no) => {
    const t = base.transaction("fotos", modo), p = hacer(t.objectStore("fotos"));
    t.oncomplete = () => si(p.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}

function urlFoto(a) { return estadoFamilia.medios[a] || ""; }

// Lo que ensena el visor de un mensaje: una foto, un video o las paginas de un documento.
function mediosDeMensaje(m) {
  const tit = m.de + " · " + m.hora + (m.texto ? " · " + m.texto : "");
  if (!m.fotos) return [{ tipo: esVideoMedia(m) ? "video" : "foto", url: urlMedia(m.media), titulo: tit }];
  return m.fotos.map((f, i) => ({ tipo: f.tipo.startsWith("video/") ? "video" : "foto", url: urlFoto(f.a), titulo: tit + (m.fotos.length > 1 ? " · " + (i + 1) + " de " + m.fotos.length : "") }));
}

// Trae lo que falte, de una en una, y tira lo que ya no tiene mensaje.
async function traerFotos() {
  if (trayendoFotos) return;
  trayendoFotos = true;
  try {
    const guardadas = new Set(await conFotos("readonly", (f) => f.getAllKeys())), vivas = new Set();
    for (const m of estadoTv.mensajes.slice().reverse()) {
      for (const f of m.fotos || []) {
        vivas.add(f.a);
        if (estadoFamilia.medios[f.a]) continue;
        let b = guardadas.has(f.a) ? await conFotos("readonly", (x) => x.get(f.a)) : null;
        if (!b) {
          if (Date.now() - m.t > FAMILIA_CADUCA_MS) continue;
          try { b = await canalBajar(f); } catch (e) { continue; }
          await conFotos("readwrite", (x) => x.put(b, f.a)).catch(() => {});
        }
        estadoFamilia.medios[f.a] = URL.createObjectURL(b);
        huellaMensajes = "";
        pintarMensajes();
      }
    }
    for (const a of guardadas) {
      if (vivas.has(a) || estadoTv.mensajes.some((m) => (m.fotos || []).some((f) => f.a === a))) continue;
      await conFotos("readwrite", (x) => x.delete(a));
      if (estadoFamilia.medios[a]) { URL.revokeObjectURL(estadoFamilia.medios[a]); delete estadoFamilia.medios[a]; }
    }
  } catch (e) {} finally { trayendoFotos = false; }
}
