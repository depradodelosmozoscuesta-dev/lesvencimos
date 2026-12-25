"use strict";
// Cajones (Más, Modos, Persona, Lo que domina, Historial, Sonidos, Avisos...).
function openDrawer(name) { currentDrawer = name; renderDrawer(); document.getElementById("drawerBg").classList.add("open"); }
function closeDrawer(ev) {
  if (ev && ev.target !== document.getElementById("drawerBg")) return;
  currentDrawer = null;
  document.getElementById("drawerBg").classList.remove("open");
}
function kv(k, v) { return '<div class="kv"><span>' + esc(k) + "</span><span>" + esc(v) + "</span></div>"; }
function btn(cls, label, onclick) { return '<button class="btn ' + cls + '" onclick="' + onclick + '">' + esc(label) + "</button>"; }

function renderDrawer() {
  const a = S.app || {}, c = S.core || {}, b = a.body || {};
  const title = document.getElementById("drawerTitle"), body = document.getElementById("drawerBody");
  let h = "";
  if (currentDrawer === "persona") {
    title.textContent = "Persona";
    h += kv("Estado", c.person || "—");
    h += kv("Te ha reconocido", (c.recog || 0) + " veces");
    h += kv("Silbido-llave", c.key ? "grabado (" + (c.keys || 0) + " veces, " + (c.keyAdapted || 0) + " variantes aprendidas)" : "sin grabar");
    h += kv("Su nombre", c.name ? "aprendido (le has llamado " + (c.nameCalls || 0) + " veces)" : "sin aprender");
    h += '<div class="section-lbl">Enseñarle</div><div class="row2">';
    h += btn("a", "Aprender una voz", "act('enroll','person')") + btn("a", "Grabar silbido-llave", "act('enroll','whistle')");
    h += btn("a", "Su nombre: «Peter»", "act('enroll','name')") + btn("", "Cancelar", "act('enroll','cancel')");
    h += '</div><div class="meta-line">La llave no necesita premios: es una contraseña. Cuando la reconoce pita «sí» (como mucho cada 10 s) y se afina sola con el uso.</div>';
    h += '<div class="meta-line">Puedes enseñarle varias voces con su nombre (tú, un amigo…). Quien no esté aprendido será «alguien que no conoce».</div>';
    h += '<div class="row2">' + btn("v", "Ver lo que domina", "openDrawer('progreso')") + btn("r", "Olvidar todas las voces", "act('forget')") + "</div>";
  } else if (currentDrawer === "modos") {
    title.textContent = "Modos";
    h += '<div class="row2">' + btn(a.mode === "porche" ? "g" : "", "Porche (brillo normal)", "act('mode','porche')") +
         btn(a.mode === "habitacion" ? "v" : "", "Habitación (pantalla tenue)", "act('mode','habitacion')") + "</div>";
    h += '<div class="meta-line">El modo es un dato más para Peter: si en Habitación (o de noche, a oscuras, cuando no hablas) le dices «Mal» al pitar solo, aprende a callar ahí. Si le contestas, aprende que ahí sí.</div>';
    h += '<div class="section-lbl">Freno manual</div><div class="row2">' +
         btn(a.quiet ? "r" : "", "Calla", "act('quiet','on')") + btn(!a.quiet ? "g" : "", "Que pite", "act('quiet','off')") + "</div>";
    const pc = ((S.core || {}).now || {}).pace;
    const f1 = ((S.core || {}).now || {}).f1;
    h += '<div class="section-lbl">Qué está aprendiendo</div><div class="row2">' +
         btn(f1 ? "g" : "", "Fase 1 centrada: " + (f1 ? "sí" : "no"), "act('fase1')") + "</div>";
    h += '<div class="meta-line">Fase 1 centrada: solo lo social (que le llamas, quién habla, saludos, despedidas, «para»). No balbucea ni nombra cosas, e imita solo lo que repites mucho (3 veces o más), cada palabra como mucho una vez cada 5 min.</div>';
    h += '<div class="section-lbl">Ritmo de sus decisiones</div><div class="row2">' +
         btn(pc === 0 ? "g" : "", "Normal", "act('pace','0')") + btn(pc === 1 ? "g" : "", "Lento", "act('pace','1')") +
         btn(pc === 2 ? "g" : "", "Paso a paso", "act('pace','2')") + btn(pc === 3 ? "g" : "", "Por turnos", "act('pace','3')") + "</div>";
    h += '<div class="meta-line">Lento: por su cuenta como mucho una cosa cada 30 s, y no contesta a todo seguido (como mucho cada 6 s). Paso a paso: no hace nada (ni contesta) hasta que valores lo último que hizo; si le llamas, sí. Por turnos (viene puesto): igual que paso a paso, pero también sus «hola», «aquí estoy» y «sí» cuentan como su turno, y no te contesta con un pitido cuando le premias.</div>';
    const tp = a.tempo || 3;
    h += '<div class="section-lbl">Ritmo de sus pitidos</div><div class="row2">' +
         btn(tp < 1.5 ? "g" : "", "Rápido (como Hal)", "act('tempo','1')") + btn(tp >= 1.5 && tp < 2.5 ? "g" : "", "Conversación", "act('tempo','2')") +
         btn(tp >= 2.5 ? "g" : "", "Lento, para aprender", "act('tempo','3')") + "</div>";
    h += '<div class="meta-line">Lento (viene puesto): notas largas, pausas entre ellas y la melodía más marcada. Su voz empieza suave y dulce, como de bebé, y se va haciendo más compleja según aprende (lo ves en «Lo que domina»).</div>';
    h += '<div class="row2">' + btn(a.vibra === 1 ? "g" : "", "Vibrar con cada pitido: " + (a.vibra === 1 ? "sí" : "no"), "act('vibra')") + "</div>";
    h += '<div class="section-lbl">Al despertar</div>';
    h += '<div class="row2">' + btn(a.sim ? "c" : "", "Simulado: " + (a.sim ? "sí" : "no"), "act('sim')") +
         btn("", "Cámara: " + (a.front ? "frontal" : "trasera"), "act('front')") + btn("", "Registro detallado: " + (a.verbose ? "sí" : "no"), "act('verbose')") + "</div>";
    h += '<div class="range-row"><span>Umbral de voz</span><input type="range" min="15" max="50" value="' + Math.round((a.vad || 3) * 10) +
         '" onchange="act(\'vad\', this.value/10)"><span>' + (a.vad || 3).toFixed(1) + "</span></div>";
    h += '<div class="meta-line">Menor = más sensible. Si el ruido se oye como voz, súbelo (se aplica al despertar).</div>';
  } else if (currentDrawer === "cuerpo") {
    title.textContent = "Cuerpo";
    h += '<div class="row2">' + btn("c", "Tengo frío", "act('feel','cold')") + btn("a", "Tengo calor", "act('feel','hot')") +
         btn("", "Estoy bien", "act('feel','ok')") + "</div>";
    h += kv("Batería", (a.battery >= 0 ? Math.round(a.battery) + " %" : "—") + (a.charging ? " (cargando)" : ""));
    h += kv("Temperatura del teléfono", b.batteryC != null ? b.batteryC.toFixed(1) + " °C" : "—");
    h += kv("Termómetro ambiente", b.ambientC != null ? b.ambientC.toFixed(1) + " °C" : "este teléfono no tiene");
    h += kv("Luz", b.lux != null ? Math.round(b.lux) + " lux" : "sin sensor");
    h += kv("Proximidad", b.near == null ? "sin sensor" : b.near ? "algo cerca" : "libre");
    h += kv("Movimiento", b.motion != null ? b.motion.toFixed(2) : "—");
    h += kv("Memoria libre", a.ramFreeMb != null ? a.ramFreeMb + " MB" : "—");
    h += kv("Disco libre", a.diskFreeMb != null ? a.diskFreeMb + " MB" : "—");
    h += '<div class="section-lbl">Controles</div><div class="row2">';
    h += btn("", "Brillo −", "act('brightness',-1)") + btn("", "Brillo +", "act('brightness',1)") + btn("", "Brillo auto", "act('brightness',0)");
    h += "</div><div class=\"row2\">" + btn("", "Volumen −", "act('volume',-1)") + btn("", "Volumen +", "act('volume',1)") +
         btn(a.torch ? "a" : "", "Linterna: " + (a.torch ? "sí" : "no"), "act('torch')") + "</div>";
    h += '<div class="meta-line">La linterna no funciona mientras Peter usa la cámara trasera.</div>';
  } else if (currentDrawer === "razon") {
    title.textContent = "Lo que va entendiendo";
    h += kv("Recursos", c.res != null ? Math.round(c.res) + " %" : "—");
    h += kv("Siente", (TH_TXT[c.thermal] || "—") + " (según " + (SRC_TXT[c.thermalSrc] || "—") + ")");
    h += kv("Comparaciones hechas", (c.causalTicks || 0) + " (una por minuto)");
    h += '<div class="section-lbl">Qué le quita recursos</div>';
    const cs = c.causes || [];
    if (!cs.length) h += '<div class="meta-line">Aún no lo sabe: necesita unos cuantos minutos con y sin frío o calor.</div>';
    cs.forEach(x => {
      h += '<div class="cause">«' + esc(x.f) + "» <small>pierde recursos el " + Math.round(x.con * 100) + " % de las veces (sin ello: " +
           Math.round(x.sin * 100) + " %)" + (x.por ? " · solo porque va con «" + esc(x.por) + "»" : "") + "</small></div>";
    });
    h += '<div class="meta-line">Peter no sabe qué es el frío: aprende que cuando aparece le quitan recursos, y busca qué lo evita.</div>';
    h += '<div class="section-lbl">Cuándo pitar por su cuenta</div>';
    h += kv("Ganas de pitar solo, aquí y ahora", c.welcome != null ? Math.round(c.welcome * 100) + " %" : "—");
    h += kv("Pitidos espontáneos que ha evaluado", c.speakTrials || 0);
    if (c.speakTrials) h += kv("Última reacción", esc(c.speakLast || "") + " · hace " + secs(c.speakLastAgoMs));
    h += c.speakLearned
      ? (c.speakLearned.split("; ").map(x => '<div class="cause">' + esc(x) + "</div>").join(""))
      : '<div class="meta-line">Aún no tiene opinión: lo aprende de si le contestas, le premias, le dices «Mal» o le mandas callar tras pitar solo.</div>';
  } else if (currentDrawer === "abaco") {
    title.textContent = "Ábaco Sonoro";
    h += '<div class="meta-line">Más grave = número más alto: 1 · 5 · 10 · 50 · 100 · 500 · 1000. Máximo 8 pitidos.</div>';
    h += '<div class="query-form"><input class="query-input" id="numIn" type="number" placeholder="Número, p. ej. 117">' +
         btn("c", "Que lo pite", "act('number', document.getElementById('numIn').value)") + "</div>";
    h += '<div class="row2">' + btn("v", "¿Cuántas cosas conoces?", "act('number'," + (c.nV || 0) + ")") + "</div>";
  } else if (currentDrawer === "memoria") {
    title.textContent = "Memoria";
    h += '<div class="row2">' + btn("", "Guardar ahora", "act('save')") + btn("c", "Exportar copia cifrada", "act('export')") +
         btn("c", "Recuperar copia", "act('import')") + "</div>";
    h += '<div class="meta-line">La copia guarda solo a Peter (memoria, voz y silbido aprendidos, nombre, personalidad), nunca tus fotos, música o vídeos.</div>';
    h += '<div class="row2">' + btn("r", "Borrar memoria (renacer)", "act('erase')") + "</div>";
  } else if (currentDrawer === "registro") {
    title.textContent = "Registro";
    h += '<div class="logbox" id="logbox">' + esc(logText) + "</div>";
  } else if (currentDrawer === "progreso") {
    const p = progress();
    title.textContent = "Lo que domina";
    if (!c.running) h += '<div class="meta-line">Peter está dormido: despiértalo para ver su progreso.</div>';
    // Objetivo: recursos
    const res = p.res != null ? p.res : 0;
    h += '<div class="section-lbl">Su objetivo: muchos recursos</div>';
    h += '<div class="resbar"><div style="width:' + Math.max(0, Math.min(100, res)) + '%"></div></div>';
    h += prow("Recursos", Math.round(res) + " %" + (p.canPractice ? "" : " · <b>sin recursos para practicar</b>"));
    if (p.voz != null) h += prow("Su voz", (p.voz < 0.34 ? "de bebé (suave y dulce)" : p.voz < 0.67 ? "creciendo" : "completa") + " · " + Math.round(p.voz * 100) + " %");
    h += prow("Ganado / gastado", (p.earned || 0).toFixed(1) + " / " + (p.spent || 0).toFixed(1));
    if (p.eco) h += prow("Último movimiento", esc(p.eco) + " · hace " + secs(p.ecoAgoMs));
    h += '<div class="meta-line">Gana con aciertos y premios; gasta al practicar solo (balbucear, probar palabras). Su cuerpo también cuenta: con la batería baja y sin cargar pierde recursos, y cargando los recupera.</div>';
    // Quién habla
    h += '<div class="section-lbl">Quién le habla</div>';
    h += prow("Ahora", p.speaker ? esc(p.speaker) : p.stranger ? "alguien que no conoce" : "—");
    (p.people || []).forEach(x => { h += prow(esc(x.n) + " <small>(" + (x.heard || 0) + " veces)</small>", lvl(x.rel)); });
    if (!(p.people || []).length) h += '<div class="meta-line">Aún no conoce ninguna voz. Persona → «Aprender una voz».</div>';
    // Que le hablan a él
    h += '<div class="section-lbl">Sabe que le hablan a él</div>';
    h += prow("Su nombre «Peter»", p.name ? "aprendido · " + (p.nameCalls || 0) + " llamadas" : "sin aprender");
    h += prow("Silbido-llave", p.key ? "grabado · " + (p.keys || 0) + " veces" : "sin grabar");
    h += prow("Por el tono (" + (p.aN || 0) + " ejemplos)", lvl(p.aAcc));
    h += prow("Imitaciones de tus pitidos", p.imitations || 0);
    // Pregunta o no
    h += '<div class="section-lbl">Pregunta o no (prosodia)</div>';
    h += prow("Acierta si es pregunta (" + (p.qN || 0) + " ejemplos)", lvl(p.qAcc));
    h += prow("Última frase", p.phrases ? (p.pQ >= 0.5 ? "parecía pregunta" : "no parecía pregunta") + " · " + Math.round((p.pQ || 0) * 100) + " %" : "—");
    // Objetos y tema
    h += '<div class="section-lbl">Objetos y de qué se habla</div>';
    h += prow("Tema ahora", p.topicWord ? word(p.topicWord) + (p.topicVis ? " · objeto V" + p.topicVis : "") : "—");
    h += prow("Acierta el nombre antes de oírlo", (p.predRight || 0) + " de " + (p.predTotal || 0));
    (p.objects || []).forEach(x => { h += prow("Objeto V" + x.v, word(x.w)); });
    if (!(p.objects || []).length) h += '<div class="meta-line">Ningún nombre consolidado todavía: enséñale un objeto y di su nombre varias veces.</div>';
    // Saludos y secuencias
    h += '<div class="section-lbl">Saludos</div>';
    (p.greetings || []).forEach(x => { h += prow(word(x.w), lvl(x.s)); });
    if (!(p.greetings || []).length) h += '<div class="meta-line">Un saludo es lo que dices al llegar tras un rato sin hablarle, y lo que te devuelven.</div>';
    h += '<div class="section-lbl">Despedidas</div>';
    (p.farewells || []).forEach(x => { h += prow(word(x.w), lvl(x.s)); });
    if (!(p.farewells || []).length) h += '<div class="meta-line">Una despedida es lo último que dices antes de irte un buen rato (más de 1 min). La aprende cuando vuelves y ve que tras esa palabra te fuiste; 2 veces bastan.</div>';
    h += '<div class="section-lbl">Qué viene después de qué</div>';
    (p.pairs || []).forEach(x => { h += prow(word(x.a) + " → " + word(x.b) + " <small>(" + x.seen + " vistas, " + x.tried + " intentos)</small>", x.tried ? lvl(x.rel) : "observando"); });
    if (!(p.pairs || []).length) h += '<div class="meta-line">Aún no ha visto secuencias repetidas.</div>';
    // Conceptos
    h += '<div class="section-lbl">Conceptos (cerca/lejos, grande/pequeño…)</div>';
    (p.concepts || []).forEach(x => { h += prow(word(x.w) + " = " + esc(x.name), lvl(x.rel)); });
    if (!(p.concepts || []).length) h += '<div class="meta-line">Di «grande» enseñando algo que llene la cámara, «pequeño» con algo que ocupe poco; «cerca» acercando el mismo objeto y «lejos» alejándolo.</div>';
    // 0.6
    h += '<div class="section-lbl">Su cuerpo (el móvil)</div>';
    h += prow("Batería", c.bat >= 0 ? Math.round(c.bat) + " %" + (c.charging ? " · cargando (come)" : "") + (c.hungry ? " · <b>cansado</b>" : "") : "—");
    h += prow("Último sueño", p.sleepWall ? new Date(p.sleepWall).toLocaleString() + " · " + p.sleepKept + " cosas consolidadas, " + p.sleepForgot + " olvidadas" : "aún no ha dormido cargando");
    h += '<div class="meta-line">Tus ánimos son sus recursos: 👍 +3, ⭐ +8, 👎 -3. Despierto los gasta poco a poco (0,5 por minuto) y practicar cuesta; solo cargando los recupera sin ti. Con la batería baja y sin cargar pierde recursos como con frío. Qué hacer (pedirte que lo enchufes) lo aprende él.</div>';
    h += '<div class="section-lbl">«Para» y «sigue»</div>';
    (p.stopw || []).forEach(x => { h += prow(word(x.w), (x.stop >= 0.45 ? "<b>para</b> " : "para ") + Math.round(x.stop * 100) + " % · " + (x.go >= 0.45 ? "<b>sigue</b> " : "sigue ") + Math.round(x.go * 100) + " %"); });
    if (!(p.stopw || []).length) h += '<div class="meta-line">Cuando pite solo, di «para»; si se calla, «Muy bien». O di la palabra y pulsa «Calla» enseguida. Para «sigue», dila y pulsa «Que pite».</div>';
    h += '<div class="section-lbl">Lugares (GPS, sin mapas)</div>';
    (p.places || []).forEach(x => { h += prow("Lugar " + x.id + (x.home ? " (donde más está)" : ""), x.h + " h · " + x.v + " visitas · nombre " + (x.w ? word(x.w) : "—")); });
    if (p.movingWord) h += prow("De camino", "nombre " + word(p.movingWord));
    if (!(p.places || []).length) h += '<div class="meta-line">Activa «Lugares» en Más. Un lugar aparece tras 5 minutos quieto en un sitio; su nombre, por lo que dices allí y no en otros sitios.</div>';
    const lx = p.lex || {};
    h += '<div class="section-lbl">Idioma compartido</div>';
    h += prow("Palabras fijadas", (lx.n || 0) + " · inventadas por Peter " + (lx.peter || 0) + " · tuyas " + (lx.you || 0));
    h += prow("Semana 1 · 4 · 12", (lx.w1 || 0) + " · " + (lx.w4 || 0) + " · " + (lx.w12 || 0));
    (lx.list || []).slice(-8).forEach(x => { h += prow(word(x.w) + " <small>" + esc(x.k) + "</small>", (x.p ? "la inventó Peter" : "tuya") + (x.d ? " · " + new Date(x.d).toLocaleDateString() : "")); });
    h += '<div class="section-lbl">Cuánto vale cada premio</div>';
    (p.tutors || []).forEach(x => { h += prow(esc(x.n), Math.round(x.pos * 100) + " % son «Bien» · un «Bien» vale ×" + x.good.toFixed(2) + ", un «Mal» ×" + x.bad.toFixed(2)); });
    h += '<div class="meta-line">Si casi siempre dices «Bien», cada «Bien» le enseña menos (y un «Mal», más). Nunca baja de ×0,4.</div>';
  } else if (currentDrawer === "sonidos") {
    title.textContent = "Sus sonidos: más y menos";
    h += '<div class="meta-line">Todo lo positivo empieza con el mismo motivo que <b>sube</b> (el de «sí») y todo lo negativo con el que <b>baja</b> (el de «no»). Lo que viene detrás dice cuál es. Toca para oírlo con su voz de ahora.</div>';
    // Códigos = orden de Beep en BeepVoice.hpp (sí 4, no 5, más 19, menos 20, bien 21, mal 22, cerca 23, lejos 24, roto 25).
    const pairs = [["sí", 4, "no", 5], ["más", 19, "menos", 20], ["bien", 21, "mal", 22], ["cerca", 23, "lejos", 24], ["", -1, "roto", 25]];
    h += '<div class="section-lbl">➕ Más &nbsp;&nbsp;·&nbsp;&nbsp; ➖ Menos</div>';
    pairs.forEach(p => {
      const one = (w, c, cls) => c < 0 ? '<span style="flex:1"></span>' : btn(cls, SAY[w].i + " " + w + " ▶", "act('oirsonido','" + c + "')");
      h += '<div class="row2">' + one(p[0], p[1], "g") + one(p[2], p[3], "r") + "</div>";
    });
    h += '<div class="meta-line">Por ahora son sus sonidos de fábrica. Que los relacione (sí = bien = cerca; no = mal = roto = lejos) es el siguiente paso.</div>';
  } else if (currentDrawer === "avisos") {
    title.textContent = "Avisos del teléfono";
    let av = {};
    try { av = JSON.parse(bridge.avisos ? bridge.avisos() : "{}"); } catch (e) { av = {}; }
    if (!av.activo) {
      h += '<div class="meta-line">Peter puede ver los avisos que llegan al móvil (WhatsApp, SMS, correo, llamadas...) para ir aprendiendo a manejarlo. Lo activas tú en Ajustes › Acceso a notificaciones › «Peter: avisos del teléfono», y lo quitas igual.</div>';
      h += '<div class="row2">' + btn("g", "Activar en Ajustes", "act('avisos_ajustes')") + "</div>";
    } else {
      h += '<div class="row2">' + btn("", "Activado (quitar en Ajustes)", "act('avisos_ajustes')") + "</div>";
    }
    h += '<div class="section-lbl">Puertas (una por app)</div>';
    const apps = (av.apps || []).sort((x, y) => (x.nombre || "").localeCompare(y.nombre || ""));
    apps.forEach(x => {
      const pkg = String(x.pkg).replace(/[^A-Za-z0-9_.]/g, "");
      h += '<div class="row2">' + btn(x.abierta ? "g" : "r", "🚪 " + esc(x.nombre) + ": " + (x.abierta ? "abierta" : "cerrada"), "act('puerta_app','" + pkg + "')") + "</div>";
    });
    if (!apps.length) h += '<div class="meta-line">Aún no ha llegado ningún aviso. Cada app que mande uno aparecerá aquí, con su puerta cerrada: de una app cerrada Peter no ve nada.</div>';
    h += '<div class="section-lbl">Lo que ha entrado (' + ((av.avisos || []).length) + ')</div>';
    (av.avisos || []).forEach(x => {
      const ago = Date.now() - (x.t || 0);
      h += '<div class="cause"><small>' + esc(x.app) + " · " + (ago < 60000 ? secs(ago) : Math.round(ago / 60000) + " min") + "</small><br><b>" +
           esc(x.titulo) + "</b> " + esc(x.texto) + "</div>";
    });
    h += '<div class="meta-line">Solo en la memoria de la app: no se guarda en el teléfono ni en la copia de Peter, y nada sale del móvil. Al cerrar una puerta se olvida lo de esa app.</div>';
  } else if (currentDrawer === "historial") {
    title.textContent = "Historial de decisiones";
    h += '<div class="meta-line">Lo que decidió Peter, lo más nuevo arriba. «Bien» o «Mal» va justo a esa decisión aunque haya pasado un rato; puedes cambiar la nota (pulsa otra vez para quitarla).</div>';
    const ds = c.decisions || [];
    h += '<div class="decs">' + ds.map(d => decRow(d, true)).join("") + "</div>";
    if (!ds.length) h += '<div class="meta-line">Aún no ha decidido nada.</div>';
  } else if (currentDrawer === "mas") {
    title.textContent = "Más";
    h += '<div class="row2">' + btn("v", "Historial de decisiones", "openDrawer('historial')") +
         btn(a.gps ? "g" : "", "Lugares (GPS): " + (a.gps ? "sí" : "no"), "act('gps','" + (a.gps ? "off" : "on") + "')") + "</div>";
    if (a.gps) h += '<div class="meta-line">GPS: ' + (c.gpsFixes ? c.gpsFixes + " posiciones, la última hace " + secs(c.gpsAgoMs) + " (±" + Math.round(c.gpsAcc) + " m)" : "esperando la primera posición (sin internet tarda; mejor al aire libre)") + ".</div>";
    h += '<div class="row2">' + btn("g", "Lo que domina (progreso)", "openDrawer('progreso')") + "</div>";
    h += '<div class="row2">' + btn("v", "Lo que va entendiendo", "openDrawer('razon')") + btn("c", "Ábaco Sonoro", "openDrawer('abaco')") + "</div>";
    h += '<div class="row2">' + btn("", "Memoria y copia", "openDrawer('memoria')") + btn("", "Registro", "openDrawer('registro')") + "</div>";
    h += '<div class="row2">' + btn("c", "➕➖ Sus sonidos (más y menos)", "openDrawer('sonidos')") + "</div>";
    h += '<div class="row2">' + btn("c", "📩 Avisos del teléfono", "openDrawer('avisos')") + "</div>";
    h += kv("Acciones (imitar · nombrar · balbucear · inventar)", (c.acts || []).join(" · "));
    h += kv("Respuestas tuyas que contaron como premio", c.elija || 0);
  }
  body.innerHTML = h;
  if (currentDrawer === "registro") { const lb = document.getElementById("logbox"); if (lb) lb.scrollTop = lb.scrollHeight; }
}
