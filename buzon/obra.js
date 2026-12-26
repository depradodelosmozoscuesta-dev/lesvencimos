/* La V33 trabaja aparte y se cierra al acabar, para devolver la memoria al movil */
onmessage = async e => {
  try {
    const { w, f, a, b, max } = e.data;
    const imp = { wasi_snapshot_preview1: new Proxy({}, { get: (_, k) => k === 'proc_exit' ? c => { throw Error('V33 ' + c); } : k === 'fd_prestat_get' ? () => 8 : () => 0 }) };
    const X = (await WebAssembly.instantiate(w, imp)).instance.exports; X._initialize();
    const pon = b => { const p = X.reserva(b.length); if (!p) throw Error('memoria'); new Uint8Array(X.memory.buffer).set(b, p); return p; };
    const p = pon(a), q = pon(b), n = f === 'c' ? X.comprime(p, a.length, q, b.length, 14) : X.descomprime(p, a.length, q, b.length, 14, max);
    if (n < 0) throw Error('datos');
    postMessage({ r: new Uint8Array(X.memory.buffer).slice(X.resultado(), X.resultado() + n) });
  } catch (x) { postMessage({ e: String(x.message || x) }); }
};
