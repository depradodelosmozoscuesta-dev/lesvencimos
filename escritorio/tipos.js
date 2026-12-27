"use strict";
/* Los tipos de archivo del editor: nota, M4 (programa), M4W (internet), M4C (comunicaciones) y M4S (secreto).
 * Sin pantalla y sin red. Va suelto: no necesita ningun otro archivo. */
const M4_TIPOS = {
  nota: { nombre: "Nota", acaba: "txt" },
  m4: { nombre: "Programa", acaba: "m4" },
  m4w: { nombre: "Internet", acaba: "m4w" },
  m4c: { nombre: "Comunicaciones", acaba: "m4c" },
  m4s: { nombre: "Secreto", acaba: "m4s" },
};
const M4C_MAX = 200000, M4C_CAMPOS = ["DE", "PARA", "FECHA", "ASUNTO", "RESPONDE_A"];
const M4S_VUELTAS = 600000, M4S_VUELTAS_MAX = 2000000, M4S_MAX = 10000000, M4S_CLAVE_MIN = 10;

const m4Limpio = t => String(t).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
const m4Linea = s => String(s == null ? "" : s).replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim();

/* Dice de que tipo es un texto mirando su primera linea escrita, no el nombre del archivo. */
function m4Tipo(texto) {
  const l = (/^\s*(\S[^\n]*)/.exec(m4Limpio(texto).slice(0, 5000)) || ["", ""])[1].trimEnd();
  return { "=== ENCABEZADO ===": "m4", "=== M4W ===": "m4w", "=== M4C ===": "m4c", "=== M4S ===": "m4s" }[l] || "nota";
}

// ---- M4C: un mensaje de una persona a otra ----

/* c: { de, para, fecha, asunto, responde_a, texto } */
function m4cEscribir(c) {
  const o = ["=== M4C ===", "VERSION: 0.1"];
  for (const k of M4C_CAMPOS) { const v = m4Linea(c[k.toLowerCase()]).slice(0, 200); if (v) o.push(k + ": " + v); }
  // una linea del mensaje que parezca una marca se guarda con una barra delante
  o.push("=== TEXTO ===", ...m4Limpio(c.texto || "").split("\n").map(l => /^(===|\\)/.test(l) ? "\\" + l : l), "=== FIN_M4C ===");
  return o.join("\n") + "\n";
}

function m4cLeer(texto) {
  const carta = { de: "", para: "", fecha: "", asunto: "", responde_a: "", texto: "" }, errores = [], cuerpo = [];
  const mal = (linea, aviso) => errores.push({ linea, aviso });
  let t = m4Limpio(texto);
  if (t.length > M4C_MAX) { mal(1, "El mensaje pasa de " + M4C_MAX + " letras. Se lee solo el principio."); t = t.slice(0, M4C_MAX); }
  const L = t.split("\n");
  let i = 0, dentro = false, fin = false;
  while (i < L.length && !L[i].trim()) i++;
  if ((L[i] || "").trimEnd() === "=== M4C ===") i++; else mal(i + 1, "Falta la primera línea: === M4C ===");
  for (; i < L.length; i++) {
    const l = L[i];
    if (/^=== FIN_M4C ===\s*$/.test(l)) { fin = true; break; }
    if (dentro) { cuerpo.push(l[0] === "\\" ? l.slice(1) : l); continue; }
    if (/^=== TEXTO ===\s*$/.test(l)) { dentro = true; continue; }
    if (!l.trim()) continue;
    const m = /^([A-Z_]+):\s*(.*)$/.exec(l);
    if (m && m[1] === "VERSION") { if (m[2].trim() !== "0.1") mal(i + 1, "Este mensaje es de otra versión: " + m[2].trim().slice(0, 20) + "."); }
    else if (m && M4C_CAMPOS.includes(m[1])) carta[m[1].toLowerCase()] = m[2].trim().slice(0, 200);
    else mal(i + 1, "No se entiende «" + l.slice(0, 40) + "».");
  }
  if (!dentro) mal(L.length, "Falta la línea === TEXTO ===");
  if (!fin) mal(L.length, "Falta la última línea: === FIN_M4C ===");
  if (!carta.de) mal(1, "Falta DE: quién escribe.");
  if (!carta.para) mal(1, "Falta PARA: a quién va.");
  carta.texto = cuerpo.join("\n");
  return { carta, errores };
}

// ---- M4S: un sobre cerrado con una clave. Dentro cabe cualquiera de los otros tipos ----

const m4sA64 = b => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const m4sDe64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const m4sError = (codigo, aviso) => Object.assign(new Error(aviso), { codigo });
/* La cabecera va a la vista, pero sellada: si alguien la cambia, el sobre no se abre. */
const m4sCabecera = (vueltas, sal, iv) => ["=== M4S ===", "VERSION: 0.1", "CIFRADO: AES-256-GCM", "CLAVE: PBKDF2-SHA-256 " + vueltas, "SAL: " + sal, "INICIO: " + iv].join("\n");

async function m4sLlave(clave, sal, vueltas) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(clave).normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: vueltas }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/* Cierra { nombre, texto } con la clave. Cada vez que se guarda usa una sal y un inicio nuevos. */
async function m4sCerrar(dentro, clave) {
  if ([...String(clave)].length < M4S_CLAVE_MIN) throw m4sError("CLAVE_CORTA", "La clave tiene que tener al menos " + M4S_CLAVE_MIN + " letras.");
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const cab = m4sCabecera(M4S_VUELTAS, m4sA64(sal), m4sA64(iv)), en = new TextEncoder();
  const datos = en.encode(JSON.stringify({ nombre: String(dentro.nombre || ""), texto: String(dentro.texto) }));
  const lleno = new Uint8Array(Math.ceil(datos.length / 1024) * 1024).fill(32); lleno.set(datos);  // se rellena para no contar cuanto mide
  if (lleno.length > M4S_MAX) throw m4sError("GRANDE", "Es demasiado grande para un secreto.");
  const z = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: en.encode(cab) }, await m4sLlave(clave, sal, M4S_VUELTAS), lleno);
  return cab + "\n=== CERRADO ===\n" + m4sA64(new Uint8Array(z)).replace(/.{1,76}/g, "$&\n") + "=== FIN_M4S ===\n";
}

/* Devuelve { nombre, texto }. Con la clave mal o el archivo tocado falla igual: no se puede saber cual de las dos es. */
async function m4sAbrir(texto, clave) {
  const t = m4Limpio(texto).replace(/[ \t\u00a0]+$/gm, "").trim(), roto = () => m4sError("ROTO", "Este secreto está incompleto o no se entiende.");
  if (t.length > M4S_MAX * 1.4 + 1000) throw m4sError("GRANDE", "Es demasiado grande para un secreto.");
  const m = /^=== M4S ===\nVERSION: ([^\n]*)\nCIFRADO: ([^\n]*)\nCLAVE: PBKDF2-SHA-256 (\d{1,8})\nSAL: ([A-Za-z0-9+/=]+)\nINICIO: ([A-Za-z0-9+/=]+)\n=== CERRADO ===\n([A-Za-z0-9+/=\s]+)\n=== FIN_M4S ===$/.exec(t);
  if (!m) throw roto();
  if (m[1] !== "0.1" || m[2] !== "AES-256-GCM") throw m4sError("VERSION", "Este secreto es de una versión que no conozco.");
  const vueltas = +m[3];
  if (vueltas < 100000 || vueltas > M4S_VUELTAS_MAX) throw roto();
  let sal, iv, z;
  try { sal = m4sDe64(m[4]); iv = m4sDe64(m[5]); z = m4sDe64(m[6].replace(/\s+/g, "")); } catch { throw roto(); }
  if (sal.length !== 16 || iv.length !== 12) throw roto();
  let claro;
  try { claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(m4sCabecera(vueltas, m[4], m[5])) }, await m4sLlave(clave, sal, vueltas), z); }
  catch { throw m4sError("CLAVE", "La clave no es esa, o el archivo está dañado."); }
  const d = JSON.parse(new TextDecoder().decode(claro));
  return { nombre: String(d.nombre), texto: String(d.texto) };
}
