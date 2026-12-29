// El hilo cifrado entre la tele y los moviles de la familia, por internet. Lo usan la app y la pagina lesvencimos.com/familia/.
// De la clave del codigo QR salen, por separado, el nombre de la familia y la llave AES-256. Al buzon solo llegan el nombre y lo cifrado.
const CANAL_URL = "https://buzon.lesvencimos.workers.dev";
const CANAL_ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CANAL_TROZO = 1000000;
const CANAL_MAX_TROZOS = 10;
const CANAL_ESPERA_MS = 12000;
const CANAL_ESPERA_ARCHIVO_MS = 90000;
// Los carinos: dibujo, lo que dice la familia, lo que contesta Mery y como se llama.
const CANAL_GESTOS = {
  beso: ["💋", "Te mando un beso", "Un beso para ti", "el beso"],
  abrazo: ["🤗", "Te mando un abrazo muy fuerte", "Un abrazo muy fuerte para ti", "el abrazo"],
  quiero: ["❤️", "Te quiero mucho", "Yo también te quiero mucho", "el te quiero"],
  dias: ["☀️", "Buenos días", "Buenos días, un beso", "los buenos días"],
  noches: ["🌙", "Buenas noches, que descanses", "Buenas noches, un beso", "las buenas noches"]
};

function canalHex(b) { return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join(""); }

function canalDeHex(s) { return Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16)); }

function canalA64(b) {
  let s = "";
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
  return btoa(s);
}

function canalDe64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }

// 128 bits al azar en 26 letras y numeros, sin las que se confunden.
function canalClaveNueva() {
  let n = 0n, s = "";
  crypto.getRandomValues(new Uint8Array(16)).forEach((x) => { n = n << 8n | BigInt(x); });
  for (let i = 0; i < 26; i++) { s = CANAL_ALFABETO[Number(n & 31n)] + s; n >>= 5n; }
  return s;
}

function canalClaveBuena(s) { return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(String(s || "")); }

async function canalDeriva(bytes, para) {
  const base = await crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveBits", "deriveKey"]);
  const con = (info) => ({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("Familia M4 v1"), info: new TextEncoder().encode(para + " " + info) });
  return { llave: await crypto.subtle.deriveKey(con("cifrado"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    nombre: async (i) => canalHex(new Uint8Array(await crypto.subtle.deriveBits(con("nombre " + i), base, 256))) };
}

async function canalCifra(llave, sello, datos) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const z = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(sello) }, llave, datos));
  const r = new Uint8Array(12 + z.length);
  r.set(iv); r.set(z, 12);
  return r;
}

async function canalDescifra(llave, sello, b) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12), additionalData: new TextEncoder().encode(sello) }, llave, b.subarray(12)));
}

async function canalPide(ruta, opciones, espera) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), espera || CANAL_ESPERA_MS);
  try {
    const r = await fetch(CANAL_URL + ruta, Object.assign({ signal: ctrl.signal, cache: "no-store", referrerPolicy: "no-referrer" }, opciones));
    if (!r.ok) throw new Error("buzon " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  } finally { clearTimeout(t); }
}

// Abre la conversacion de una familia. Lo que no se puede descifrar se salta: no lo ha escrito nadie con la clave.
async function canalAbrir(clave) {
  if (!canalClaveBuena(clave)) throw new Error("clave");
  let n = 0n;
  for (const c of clave) n = n << 5n | BigInt(CANAL_ALFABETO.indexOf(c));
  const bytes = new Uint8Array(16);
  for (let i = 15; i >= 0; i--) { bytes[i] = Number(n & 255n); n >>= 8n; }
  const d = await canalDeriva(bytes, "familia"), f = await d.nombre(0), ruta = "/f/" + f;
  const cierra = async (que, x) => canalA64(await canalCifra(d.llave, que + f, new TextEncoder().encode(JSON.stringify(x))));
  const abre = async (que, s) => {
    try { return JSON.parse(new TextDecoder().decode(await canalDescifra(d.llave, que + f, canalDe64(s)))); } catch (e) { return null; }
  };
  const json = (b) => JSON.parse(new TextDecoder().decode(b));
  return {
    escribir: async (x) => json(await canalPide(ruta, { method: "POST", body: await cierra("m", x) })),
    ponerEstado: async (x) => json(await canalPide(ruta + "/estado", { method: "POST", body: await cierra("e", x) })),
    leer: async (desde, visto) => {
      const r = json(await canalPide(ruta + "?desde=" + desde + "&visto=" + (visto || 0)));
      const mensajes = [];
      for (const m of r.mensajes) mensajes.push({ id: m.id, t: m.t, x: await abre("m", m.d) });
      return { mensajes: mensajes, estado: r.estado ? { t: r.estado.t, x: await abre("e", r.estado.d) } : null };
    }
  };
}

// ---- Fotos y videos: cada uno va aparte, partido en trozos y cifrado con su propia clave, que viaja dentro del mensaje ----

async function canalSubir(datos, tipo, alAvanzar) {
  const n = Math.max(1, Math.ceil(datos.length / CANAL_TROZO));
  if (n > CANAL_MAX_TROZOS) throw new Error("grande");
  const k = crypto.getRandomValues(new Uint8Array(16)), d = await canalDeriva(k, "archivo");
  for (let i = 0; i < n; i++) {
    const nombre = await d.nombre(i);
    await canalPide("/b/" + nombre, { method: "PUT", body: await canalCifra(d.llave, nombre + "/" + n, datos.subarray(i * CANAL_TROZO, (i + 1) * CANAL_TROZO)) }, CANAL_ESPERA_ARCHIVO_MS);
    if (alAvanzar) alAvanzar((i + 1) / n);
  }
  return { a: canalHex(k), n: n, tipo: tipo };
}

function canalArchivoBueno(x) {
  return !!x && /^[0-9a-f]{32}$/.test(x.a) && Number.isInteger(x.n) && x.n >= 1 && x.n <= CANAL_MAX_TROZOS && /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(x.tipo);
}

async function canalBajar(x) {
  const d = await canalDeriva(canalDeHex(x.a), "archivo"), partes = [];
  for (let i = 0; i < x.n; i++) {
    const nombre = await d.nombre(i);
    partes.push(await canalDescifra(d.llave, nombre + "/" + x.n, await canalPide("/b/" + nombre, {}, CANAL_ESPERA_ARCHIVO_MS)));
  }
  return new Blob(partes, { type: x.tipo });
}
