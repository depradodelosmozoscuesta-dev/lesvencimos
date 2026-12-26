/* Buzon de Les Vencimos.
 * Paquete M4: "M4", tipo 4, metodo (0 tal cual, 1 V33 + frases, 3 deflate), 8 bytes de huella, datos.
 * Dentro: 2 bytes con el largo de la ficha, ficha JSON {m: mensaje} o {m, n: nombre, t: tipo}, y el archivo.
 * El paquete se parte en trozos y cada uno se cifra con AES-256-GCM. De la clave (128 bits al azar) salen
 * por separado (HKDF) la llave y el nombre de cada hueco: al buzon no llega la clave. */
{
const BUZON = 'https://buzon.lesvencimos.workers.dev', TROZO = 1000000, MAXT = 10, V33MAX = 400000;
const $ = i => document.getElementById(i), en = new TextEncoder, de = new TextDecoder('utf-8', { fatal: true });
const num = n => n.toLocaleString('es-ES', { useGrouping: 'always' }) + ' bytes';
const une = (...p) => { const r = new Uint8Array(p.reduce((a, b) => a + b.length, 0)); let o = 0; for (const x of p) { r.set(x, o); o += x.length; } return r; };
const huella = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b)).subarray(0, 8);
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const aviso = t => { $('aviso').textContent = t || ''; };

let piezas;
const carga = () => piezas ??= Promise.all([fetch('v33.wasm'), fetch('frases.txt')]).then(async ([w, f]) => {
  if (!w.ok || !f.ok) throw Error('carga'); return [await w.arrayBuffer(), new Uint8Array(await f.arrayBuffer())]; }).catch(e => { piezas = null; throw e; });
const v33 = async (f, b, max = 16777216) => { const [w, a] = await carga(); return new Promise((si, no) => {
  const k = new Worker('obra.js'); k.onmessage = e => { k.terminate(); e.data.e ? no(Error(e.data.e)) : si(e.data.r); };
  k.onerror = () => { k.terminate(); no(Error('V33')); }; k.postMessage({ w, f, a, b, max }); }); };
const pasa = async (b, T) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new T('deflate-raw'))).arrayBuffer());

async function empaqueta(c) {
  let met = 0, d = c;
  const prueba = async (m, f) => { try { const z = await f(); if (z.length < d.length) { met = m; d = z; } } catch {} };
  await prueba(3, () => pasa(c, CompressionStream));
  if (c.length <= V33MAX) await prueba(1, () => v33('c', c));
  return une(Uint8Array.of(77, 52, 4, met), await huella(c), d);
}
async function desempaqueta(p) {
  if (p.length < 14 || p[0] !== 77 || p[1] !== 52 || p[2] !== 4) throw Error('Esto se dejó con otra versión del buzón. Actualiza la página');
  const d = p.subarray(12); let c;
  try { c = p[3] === 0 ? d : p[3] === 1 ? await v33('d', d) : p[3] === 3 ? await pasa(d, DecompressionStream) : null; } catch {}
  if (!c) throw Error('No he podido descomprimirlo en este aparato. Sigue en el buzón: prueba en otro');
  if (hex(await huella(c)) !== hex(p.subarray(4, 12))) throw Error('Ha llegado dañado. Sigue en el buzón: prueba otra vez');
  const l = c[0] << 8 | c[1]; return { ...JSON.parse(de.decode(c.subarray(2, 2 + l))), datos: c.subarray(2 + l) };
}

const AB = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const aTexto = b => { let n = 0n, s = ''; for (const x of b) n = n << 8n | BigInt(x); for (let i = 0; i < 26; i++) { s = AB[Number(n & 31n)] + s; n >>= 5n; }
  return [s.slice(0, 5), s.slice(5, 10), s.slice(10, 15), s.slice(15, 20), s.slice(20)].join('-'); };
async function deriva(t) {
  const s = t.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(s)) throw Error('La clave tiene 26 letras y números. Revísala');
  let n = 0n; for (const c of s) n = n << 5n | BigInt(AB.indexOf(c));
  const k = new Uint8Array(16); for (let i = 15; i >= 0; i--) { k[i] = Number(n & 255n); n >>= 8n; }
  const base = await crypto.subtle.importKey('raw', k, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const h = i => ({ name: 'HKDF', hash: 'SHA-256', salt: en.encode('Buzon M4 v2'), info: en.encode(i) });
  return { llave: await crypto.subtle.deriveKey(h('cifrado'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    hueco: async i => hex(new Uint8Array(await crypto.subtle.deriveBits(h('hueco ' + i), base, 256))) };
}
const pide = async (hueco, o) => { try { return await fetch(BUZON + '/b/' + hueco, { ...o, referrerPolicy: 'no-referrer' }); } catch { throw Error('No llego al buzón. Mira si hay internet'); } };
const gcm = (iv, h, n, i) => ({ name: 'AES-GCM', iv, additionalData: en.encode(h + '/' + n + '/' + i) });

async function deja(p) {
  const n = Math.ceil(p.length / TROZO); if (n > MAXT) throw Error('Comprimido ocupa ' + num(p.length) + ' y caben 10.000.000. Prueba con algo más pequeño');
  const clave = aTexto(crypto.getRandomValues(new Uint8Array(16))), d = await deriva(clave), puestos = []; let total = 0;
  try { for (let i = n - 1; i >= 0; i--) { // el primero va el ultimo: si esta, estan todos
    if (n > 1) aviso('Subiendo, parte ' + (n - i) + ' de ' + n + '…');
    const h = await d.hueco(i), iv = crypto.getRandomValues(new Uint8Array(12));
    const z = new Uint8Array(await crypto.subtle.encrypt(gcm(iv, h, n, i), d.llave, p.subarray(i * TROZO, (i + 1) * TROZO))), b = une(Uint8Array.of(2, n, i), iv, z);
    puestos.push(h); const r = await pide(h, { method: 'PUT', body: b });
    if (r.status !== 201) throw Error('El buzón no lo ha aceptado. Prueba dentro de un rato'); total += b.length;
  } } catch (e) { for (const h of puestos) pide(h, { method: 'DELETE' }).catch(() => {}); throw e; }
  return { clave, total };
}
async function recoge(t) {
  const d = await deriva(t), partes = [], huecos = []; let n = 1;
  for (let i = 0; i < n; i++) {
    if (n > 1) aviso('Bajando, parte ' + (i + 1) + ' de ' + n + '…');
    const h = await d.hueco(i), r = await pide(h);
    if (r.status === 404) throw Error(i ? 'Todavía faltan partes por llegar. Espera un minuto y prueba otra vez' : 'No hay nada con esa clave. Puede estar mal escrita, ya recogida o caducada. Si lo acaban de dejar, espera un minuto');
    if (!r.ok) throw Error('El buzón no responde bien. Prueba dentro de un rato');
    const b = new Uint8Array(await r.arrayBuffer());
    try { if (b[0] !== 2 || b[2] !== i || b[1] < 1 || b[1] > MAXT || i && b[1] !== n) throw 0; n = b[1];
      partes.push(new Uint8Array(await crypto.subtle.decrypt(gcm(b.subarray(3, 15), h, n, i), d.llave, b.subarray(15)))); }
    catch { throw Error('Está dañado o alguien lo ha tocado. No lo abro'); }
    huecos.push(h);
  }
  return { ...await desempaqueta(une(...partes)), huecos };
}

const ver = i => { $('dejar').hidden = !!i; $('recoger').hidden = !i; $('llave').hidden = $('llegado').hidden = true; $('t1').setAttribute('aria-selected', !i); $('t2').setAttribute('aria-selected', !!i); aviso(); };
$('t1').onclick = () => ver(0); $('t2').onclick = () => ver(1);
const ocupado = (b, f) => { b.onclick = async () => { const t = b.textContent; b.disabled = true; b.textContent = 'Un momento…'; aviso(); try { await f(); } catch (e) { aviso(e.message); } b.disabled = false; b.textContent = t; }; };
const copia = async (t, si) => { try { await navigator.clipboard.writeText(t); aviso(si); } catch { aviso('No he podido copiar. Mantén pulsado el texto y elige Copiar.'); } };

$('fich').onchange = () => { $('lred').hidden = !/^image\/(jpeg|png|webp|heic|heif|avif)$/.test($('fich').files[0]?.type || ''); $('red').checked = false; $('quitar').hidden = !$('fich').files.length; };
$('quitar').onclick = () => { $('fich').value = ''; $('fich').onchange(); };
async function reduce(f) {
  let im; try { im = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw Error('No puedo reducir esa foto. Quita la marca y se manda tal cual'); }
  const k = Math.min(1, 1024 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
  const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, cv.width, cv.height);
  const b = (await Promise.all(['image/webp', 'image/jpeg'].map(t => new Promise(r => cv.toBlob(r, t, .6))))).filter(b => b && /webp|jpeg/.test(b.type)).sort((a, b) => a.size - b.size)[0];
  return b.size < f.size ? new File([b], f.name.replace(/\.[^.]*$/, '') + (b.type === 'image/webp' ? '.webp' : '.jpg'), { type: b.type }) : f;
}
ocupado($('bdejar'), async () => {
  $('llave').hidden = true; const m = $('msg').value.trim(); let f = $('fich').files[0];
  if (!m && !f) throw Error('Escribe un mensaje o elige un archivo');
  if (en.encode(m).length > 50000) throw Error('El mensaje es muy largo. Mándalo como archivo');
  if (f && f.size > 50000000) throw Error('Ese archivo es demasiado grande para el buzón');
  const antes = en.encode(m).length + (f ? f.size : 0); if (f && $('red').checked && !$('lred').hidden) f = await reduce(f);
  const ficha = en.encode(JSON.stringify(f ? { m, n: f.name.slice(0, 200), t: f.type } : { m })); if (ficha.length > 65535) throw Error('El mensaje es muy largo. Mándalo como archivo');
  let datos; try { datos = f ? new Uint8Array(await f.arrayBuffer()) : new Uint8Array(0); } catch { throw Error('No puedo leer ese archivo. Elígelo otra vez'); }
  const r = await deja(await empaqueta(une(Uint8Array.of(ficha.length >> 8, ficha.length & 255), ficha, datos)));
  aviso(); $('nueva').textContent = r.clave; $('bytes').textContent = 'Lo tuyo ocupaba ' + num(antes) + '. En el buzón ocupa ' + num(r.total) + ', ya cifrado.';
  $('llave').hidden = false; $('msg').value = $('fich').value = ''; $('fich').onchange(); $('llave').scrollIntoView({ block: 'nearest' });
});
$('copiar').onclick = () => copia($('nueva').textContent, 'Clave copiada.');
$('enlace').onclick = () => copia(location.origin + location.pathname + '#' + $('nueva').textContent, 'Enlace copiado. Quien lo abra podrá recogerlo.');

let url;
ocupado($('brecoger'), async () => {
  $('llegado').hidden = true; const r = await recoge($('clave').value); aviso(); if (url) URL.revokeObjectURL(url); url = null;
  const borra = async () => { let ok = true; for (const h of r.huecos) try { ok = (await pide(h, { method: 'DELETE' })).ok && ok; } catch { ok = false; }
    $('estado').textContent = ok ? 'Ha llegado idéntico y ya está borrado del buzón.' : 'Ha llegado idéntico. No he podido borrarlo; caduca solo a los 7 días.'; };
  $('texto').textContent = r.m; $('texto').hidden = $('ctexto').hidden = !r.m; $('guardar').hidden = !r.n; $('foto').hidden = true;
  $('qh').textContent = r.n || 'Mensaje'; $('clave').value = ''; $('ctexto').onclick = () => copia(r.m, 'Mensaje copiado.'); $('llegado').hidden = false;
  if (r.n) {
    const foto = /^image\/(jpeg|png|webp|gif|avif)$/.test(r.t); url = URL.createObjectURL(new Blob([r.datos], { type: foto ? r.t : 'application/octet-stream' }));
    if (foto) { $('foto').src = url; $('foto').hidden = false; }
    $('estado').textContent = 'Ha llegado idéntico: ' + num(r.datos.length) + '. Al guardarlo se borra del buzón.';
    $('guardar').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = r.n; a.click(); borra(); };
  } else await borra();
  $('llegado').scrollIntoView({ block: 'nearest' });
});
const deEnlace = () => { if (location.hash.length > 20) { ver(1); $('clave').value = location.hash.slice(1); history.replaceState(null, '', location.pathname); aviso('Clave puesta. Toca Recoger.'); } };
addEventListener('hashchange', deEnlace); deEnlace(); document.body.dataset.listo = 1;
}
