// Arranca Python (Pyodide) en un hilo aparte y contesta a la página como lo haría su servidor.
import { loadPyodide } from "/apps/py/pyodide.mjs";
let py, pedir, cola = Promise.resolve();
const PUENTE = `
import sys, os, io, json, threading, http.server
os.chdir(RAIZ); sys.path.insert(0, RAIZ)
threading.Thread.start = lambda self: self.run()      # aqui no hay hilos: se hace en el momento
class _Falso:                                         # sin red: solo se guarda quien atiende
    def __init__(self, dir_, manejador): self.RequestHandlerClass = manejador
http.server.ThreadingHTTPServer = http.server.HTTPServer = _Falso
if CUAL == "raspberry":
    sys.path[:0] = [RAIZ + "/sistema", RAIZ + "/motor"]
    os.environ["CLINT_DATOS"] = "/datos/raspberry"
    from servidor import crear_servidor
    PUERTO = 8770
    M = crear_servidor(PUERTO).RequestHandlerClass
else:
    import clint_web
    PUERTO = 8765
    class S(clint_web.Servicio):
        def en_clint(self, fn):
            if self.ia is None: raise clint_web.Rechazo(503, self.error or "Clint se esta despertando.")
            return fn()
    from clint_todo import ClintTodo
    sv = S("dueno"); sv.ia = ClintTodo(modo="dueno")
    M = clint_web.hacer_manejador(sv, PUERTO)
class P(M):
    def __init__(self, metodo, ruta, cuerpo):
        c = cuerpo.encode()
        self.rfile = io.BytesIO(f"{metodo} {ruta} HTTP/1.1\\r\\nHost: 127.0.0.1:{PUERTO}\\r\\nContent-Type: application/json\\r\\nContent-Length: {len(c)}\\r\\nConnection: close\\r\\n\\r\\n".encode() + c)
        self.wfile = io.BytesIO(); self.client_address = ("127.0.0.1", 0); self.server = None; self.close_connection = True
        self.handle_one_request()
def pedir(metodo, ruta, cuerpo):
    s = P(metodo, ruta, cuerpo).wfile.getvalue()
    cab, _, cu = s.partition(b"\\r\\n\\r\\n")
    l = cab.decode("latin-1").split("\\r\\n")
    tipo = next((x.split(":", 1)[1].strip() for x in l if x.lower().startswith("content-type:")), "text/plain")
    return int(l[0].split()[1]), tipo, cu
pedir
`;
const disco = leer => new Promise(ok => py.FS.syncfs(leer, ok));
async function arrancar(cual, zip) {
  py = await loadPyodide({ indexURL: "/apps/py/" });
  py.FS.mkdirTree("/programa"); py.FS.mkdirTree("/datos");
  py.FS.mount(py.FS.filesystems.IDBFS, {}, "/datos");
  await disco(true);
  py.FS.mkdirTree("/datos/" + cual);
  py.unpackArchive(zip, "zip", { extractDir: "/programa" });
  if (cual === "completo") {                      // lo que aprende se guarda junto al programa: se trae y se lleva
    for (const f of py.FS.readdir("/datos/completo")) if (f[0] !== ".") py.FS.writeFile("/programa/" + f, py.FS.readFile("/datos/completo/" + f));
  }
  self.deInicio = new Set(py.FS.readdir("/programa"));
  py.globals.set("RAIZ", "/programa"); py.globals.set("CUAL", cual);
  pedir = await py.runPythonAsync(PUENTE);
}
async function guardar(cual) {
  if (cual === "completo") for (const f of py.FS.readdir("/programa")) if (/\.(db|sqlite3?|json|jsonl)$/.test(f) && (!self.deInicio.has(f) || py.FS.analyzePath("/datos/completo/" + f).exists)) py.FS.writeFile("/datos/completo/" + f, py.FS.readFile("/programa/" + f));
  await disco(false);
}
let cual;
onmessage = e => {
  const m = e.data;
  cola = cola.then(async () => {
    try {
      if (m.zip) { cual = m.cual; await arrancar(cual, m.zip); postMessage({ id: m.id, ok: true }); return; }
      const r = pedir(m.metodo, m.ruta, m.cuerpo), [estado, tipo, cu] = [r.get(0), r.get(1), r.get(2)];
      const datos = cu.toJs();
      cu.destroy(); r.destroy();
      postMessage({ id: m.id, estado, tipo, datos }, [datos.buffer]);
      if (m.metodo === "POST") await guardar(cual);
    } catch (x) { postMessage({ id: m.id, error: String(x) }); }
  });
};
