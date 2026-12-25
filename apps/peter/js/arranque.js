"use strict";
// Arranque: los relojes que refrescan la pantalla.
setInterval(poll, 250);
setInterval(() => { if (currentDrawer === "progreso" || currentDrawer === "historial" || currentDrawer === "avisos") renderDrawer(); }, 2000);
setInterval(drawView, 330);
setInterval(pullLog, 500);
poll();
