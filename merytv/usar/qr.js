// Dibuja un codigo QR. Lo usan la tele, la sala del parchis y la pagina de la familia.
function qrGfMul(a, b) {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) r ^= a;
    const hi = a & 128;
    a = (a << 1) & 255;
    if (hi) a ^= 29;
    b >>= 1;
  }
  return r;
}

function qrRsGen(deg) {
  let p = [1];
  for (let i = 0; i < deg; i++) {
    const nxt = new Array(p.length + 1).fill(0);
    let root = 1;
    for (let k = 0; k < i; k++) root = qrGfMul(root, 2);
    for (let j = 0; j < p.length; j++) {
      nxt[j] ^= p[j];
      nxt[j + 1] ^= qrGfMul(p[j], root);
    }
    p = nxt;
  }
  return p;
}

function qrRsRem(data, ecLen) {
  const gen = qrRsGen(ecLen);
  const res = new Array(ecLen).fill(0);
  for (let i = 0; i < data.length; i++) {
    const f = data[i] ^ res.shift();
    res.push(0);
    for (let j = 0; j < ecLen; j++) res[j] ^= qrGfMul(gen[j + 1], f);
  }
  return res;
}

function generarMatrizQr(texto) {
  const bytes = Array.from(new TextEncoder().encode(texto));
  const specs = [
    { ver: 1, sz: 21, dc: 19, ec: 7, al: [] },
    { ver: 2, sz: 25, dc: 34, ec: 10, al: [6, 18] },
    { ver: 3, sz: 29, dc: 55, ec: 15, al: [6, 22] },
    { ver: 4, sz: 33, dc: 80, ec: 20, al: [6, 26] }
  ];
  const sp = specs.find((s) => bytes.length + 2 <= s.dc) || specs[3];
  const bits = [];
  const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pushBits(4, 4);
  pushBits(Math.min(bytes.length, sp.dc - 2), 8);
  for (let i = 0; i < Math.min(bytes.length, sp.dc - 2); i++) pushBits(bytes[i], 8);
  for (let i = 0; i < 4 && bits.length < sp.dc * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  for (let i = 0; data.length < sp.dc; i++) data.push(i % 2 === 0 ? 236 : 17);
  const full = data.concat(qrRsRem(data, sp.ec));
  const sz = sp.sz;
  const m = Array.from({ length: sz }, () => new Array(sz).fill(-1));
  const setF = (r, c, v) => { if (r >= 0 && r < sz && c >= 0 && c < sz) m[r][c] = v; };
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const inB = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const dark = inB && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      setF(r0 + r, c0 + c, dark ? 1 : 0);
    }
  };
  finder(0, 0); finder(0, sz - 7); finder(sz - 7, 0);
  for (let i = 8; i < sz - 8; i++) { setF(6, i, i % 2 === 0 ? 1 : 0); setF(i, 6, i % 2 === 0 ? 1 : 0); }
  if (sp.al.length) {
    const p = sp.al[1];
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
      setF(p + r, p + c, Math.max(Math.abs(r), Math.abs(c)) !== 1 ? 1 : 0);
    }
  }
  for (let i = 0; i < 9; i++) { if (m[8][i] < 0) m[8][i] = 0; if (m[i][8] < 0) m[i][8] = 0; }
  for (let i = sz - 8; i < sz; i++) { if (m[8][i] < 0) m[8][i] = 0; if (m[i][8] < 0) m[i][8] = 0; }
  m[sz - 8][8] = 1;
  let bi = 0, up = true;
  for (let col = sz - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < sz; i++) {
      const r = up ? sz - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (m[r][c] < 0) {
          const byte = full[bi >> 3] || 0;
          const bit = (byte >> (7 - (bi & 7))) & 1;
          m[r][c] = bit ^ (((r + c) % 2 === 0) ? 1 : 0);
          bi++;
        }
      }
    }
    up = !up;
  }
  const fmt = 0x77C4;
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    if (i < 6) m[i][8] = bit; else if (i < 8) m[i + 1][8] = bit; else m[sz - 15 + i][8] = bit;
    if (i < 8) m[8][sz - 1 - i] = bit; else if (i < 9) m[8][15 - i] = bit; else m[8][14 - i] = bit;
  }
  return m;
}

function pintarQrReal(url, donde) {
  const m = generarMatrizQr(url);
  const n = m.length;
  let rects = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (m[r][c]) rects += '<rect x="' + (c + 4) + '" y="' + (r + 4) + '" width="1" height="1" fill="#111"/>';
    }
  }
  const vb = n + 8;
  document.getElementById(donde || "qrContenedor").innerHTML = '<svg viewBox="0 0 ' + vb + ' ' + vb +
    '" shape-rendering="crispEdges" role="img" aria-label="Código para abrir con la cámara del móvil"><rect width="' + vb + '" height="' + vb + '" fill="#fff"/>' + rects + "</svg>";
}
