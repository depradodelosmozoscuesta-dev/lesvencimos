"use strict";
// Manejo con el mando de la tele, igual que apps/mando.js. Va como funcion para meterlo tambien en la
// web que se prueba dentro del marco aislado (app.js, probar).
function mandoM4() {
  if (window.__mando) return;
  window.__mando = true;
  const QUE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex="-1"]),[onclick],[role=button],[contenteditable=true]';
  const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const estilo = document.createElement("style");
  estilo.textContent = ".con-mando :focus{outline:4px solid #FFC94D!important;outline-offset:3px!important;box-shadow:0 0 0 8px rgba(0,0,0,.55)!important}";
  document.head.appendChild(estilo);
  function sirve(e) {
    if (e.disabled || e === document.body || e === document.documentElement) return null;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return null;
    if (e.checkVisibility ? !e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) : getComputedStyle(e).visibility === "hidden") return null;
    // Lo tapado por una ventana abierta no cuenta (solo se puede mirar lo que está en pantalla).
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight) {
      const t = document.elementFromPoint(x, y);
      if (t && t !== e && !e.contains(t) && !t.contains(e) && !(t.closest("label") && t.closest("label").contains(e))) return null;
    }
    return r;
  }
  function mover(dx, dy) {
    const act = document.activeElement;
    // Si lo enfocado es la pantalla entera (tabindex -1), se empieza por lo primero que tiene dentro.
    if (act && act !== document.body && act.getAttribute("tabindex") === "-1" && !act.matches("a,button,input"))
      for (const e of act.querySelectorAll(QUE)) if (sirve(e)) return e;
    const hay = act && act !== document.body && sirve(act);
    const o = hay || { left: dx < 0 ? innerWidth : 0, right: dx < 0 ? innerWidth : 0, top: dy < 0 ? innerHeight : 0, bottom: dy < 0 ? innerHeight : 0 };
    let mejor = null, nota = Infinity;
    for (const e of document.querySelectorAll(QUE)) {
      if (e === act) continue;
      const r = sirve(e);
      if (!r) continue;
      const lejos = dx > 0 ? r.left - o.right : dx < 0 ? o.left - r.right : dy > 0 ? r.top - o.bottom : o.top - r.bottom;
      const centro = dx ? (r.left + r.right - o.left - o.right) / 2 * dx : (r.top + r.bottom - o.top - o.bottom) / 2 * dy;
      if (hay ? centro <= 1 || lejos < -Math.min(dx ? r.width : r.height, dx ? o.right - o.left : o.bottom - o.top) * .6 : false) continue;
      const lado = dx ? Math.max(0, r.top - o.bottom, o.top - r.bottom) : Math.max(0, r.left - o.right, o.left - r.right);
      const desv = Math.abs(dx ? r.top + r.bottom - o.top - o.bottom : r.left + r.right - o.left - o.right) / 2;
      const n = Math.max(0, lejos) + lado * 4 + desv * .3 + (dx && lado > 0 ? 400 : 0);
      if (n < nota) { nota = n; mejor = e; }
    }
    return mejor;
  }
  function quienSeDesplaza(dy) {
    for (let e = document.activeElement; e && e !== document.body; e = e.parentElement)
      if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY) && (dy > 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 2 : e.scrollTop > 0)) return e;
    return document.scrollingElement;
  }
  addEventListener("keydown", ev => {
    if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const act = document.activeElement;
    if (ev.key === "Enter" && act && act !== document.body && !act.matches("a[href],button,input,select,textarea,summary,[contenteditable=true]")) { ev.preventDefault(); act.click(); return; }
    const d = DIR[ev.key];
    if (!d) return;
    const [dx, dy] = d;
    if (act && act.matches("textarea") && act.value) {          // dentro del texto mandan las flechas; al llegar al borde, se sale
      if (dx || act.selectionStart !== act.selectionEnd || act.selectionStart !== (dy > 0 ? act.value.length : 0)) return;
    } else if (act && act.matches("[contenteditable=true]") && act.textContent) return;
    if (act && act.matches("input")) {
      if (act.type === "range" && dx) return;
      if (dx && !/^(button|submit|checkbox|radio|file|color)$/.test(act.type) && act.value) return;
    }
    document.documentElement.classList.add("con-mando");
    ev.preventDefault();
    const e = mover(dx, dy);
    const r = e && e.getBoundingClientRect(), salto = innerHeight * .6;
    if (e && !(dy && (dy > 0 ? r.top > innerHeight + salto : r.bottom < -salto))) {
      if (e.tabIndex < 0 || !e.matches("a[href],button,input,select,textarea,summary,[tabindex]")) e.tabIndex = 0;
      e.focus({ preventScroll: true });
      e.scrollIntoView({ block: "nearest", inline: "nearest" });
      const q = e.getBoundingClientRect();
      if (q.bottom > innerHeight - 40) scrollBy(0, 90); else if (q.top < 40) scrollBy(0, -90);
    } else if (dy) quienSeDesplaza(dy).scrollBy({ top: dy * salto });
  });
  addEventListener("pointermove", () => document.documentElement.classList.remove("con-mando"), { passive: true });
}
mandoM4();
