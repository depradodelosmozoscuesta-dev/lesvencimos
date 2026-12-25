"use strict";
// Los archivos de datos/ van cifrados (AES-256-GCM). La clave sale de los números que se escriben
// (PBKDF2, 1.000.000 de vueltas) y se recuerda en este navegador sin poder leerse de vuelta.
const Candado = (() => {
  const SAL = "E8HV7iUtn2xPt77jk1prmg==", VUELTAS = 1000000;
  const bd = () => new Promise((ok, mal) => {
    const r = indexedDB.open("candado-clint", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  async function almacen(modo, hacer) {
    const b = await bd();
    return new Promise((ok, mal) => { const q = hacer(b.transaction("k", modo).objectStore("k")); q.onsuccess = () => ok(q.result); q.onerror = () => mal(q.error); });
  }
  async function abrir(clave, nombre) {
    const r = await fetch("/apps/clint/datos/" + nombre + ".bin");
    if (!r.ok) throw new Error("falta " + nombre);
    const b = new Uint8Array(await r.arrayBuffer());
    const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12), additionalData: new TextEncoder().encode(nombre) }, clave, b.subarray(12));
    return new Uint8Array(await new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  }
  return {
    abrir,
    guardada: () => almacen("readonly", s => s.get("clave")).catch(() => null),
    olvidar: () => almacen("readwrite", s => s.delete("clave")),
    async entrar(numeros) {
      const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(numeros.replace(/\D/g, "")), "PBKDF2", false, ["deriveKey"]);
      const sal = Uint8Array.from(atob(SAL), c => c.charCodeAt(0));
      const clave = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: VUELTAS }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      await abrir(clave, "menu");
      await almacen("readwrite", s => s.put(clave, "clave"));
      return clave;
    }
  };
})();
