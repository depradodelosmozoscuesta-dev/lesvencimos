# Instala en Termux el puente del Escritorio M4. Vale para el Termux de Google Play y para el de F-Droid.
# Uso: bash puente_termux.sh CLAVE CARPETA_DEL_ESCRITORIO
# Pone ~/m4_compilar.sh, ~/bin/termux-url-opener, ~/.m4_clave y ~/.m4_carpeta. No instala programas ni abre permisos.
set -eu
CLAVE="${1:-}"; CARPETA="${2:-}"
case "$CLAVE" in ''|*[!a-z0-9]*) echo "ERROR: falta la clave. Copia la orden entera del Escritorio."; exit 1;; esac
[ -d "$CARPETA" ] || { echo "ERROR: no encuentro la carpeta $CARPETA"; exit 1; }
mkdir -p ~/bin ~/m4_build

# Se escribe aparte y se cambia de una vez: al ponerse al dia, el puente viejo esta en marcha y bash lo sigue leyendo.
cat << 'EOF' > ~/m4_compilar.sh.nuevo
#!/data/data/com.termux/files/usr/bin/bash
# Puente M4: copia una carpeta montada a una carpeta nueva de Termux y la compila.
# Uso: m4_compilar.sh CARPETA [SUMA VEZ]. SUMA y VEZ las manda el Escritorio: que nadie ha cambiado nada, y un numero de un solo uso.
set -u
shopt -s nullglob

SALE=""; LOG=""; COMO=fallo; APK=""; SUMA_APK=-
apunta() { if [ -n "$LOG" ]; then tee -a "$LOG"; else cat; fi; }
suma_de() { sha256sum | cut -c1-64; }
# El sello lo comprueba el Escritorio: sin la clave no se puede escribir un resultado ni cambiar la APK. La clave no sale de aqui.
sello() { local c d; c="$(cat ~/.m4_clave)"; d="$(printf '%s\n%s' "$c" "$1" | suma_de)"; printf '%s\n%s\n' "$c" "$d" | suma_de; }
# Cumple algo dentro de la carpeta de salida. Entra en ella, mira que sea la suya y ya no sale: cambiarla por un enlace a mitad no sirve.
en_salida() ( cd -P -- "$SALE" && [ "$(pwd -P)" = "$DENTRO/$P.salida" ] && "$@" )
# Deja un archivo en la salida. Lo que hubiera con ese nombre se quita, y si era un enlace a otra carpeta no se escribe en ella.
deja() { local de; de="$(realpath -- "$1")" && en_salida cp -T --remove-destination -- "$de" "./$2"; }
limpia_salida() { rm -f ./fin.txt ./fin.tmp ./salida.txt ./*.apk; }
fin() {
    local t rc="$1"
    [ -z "${CAJA:-}" ] || rm -rf -- "$CAJA"
    if [ -n "$SALE" ]; then
        # El Escritorio lee fin.txt al volver. Se escribe el ultimo y de una vez.
        t="$(printf 'PROGRAMA %s\nVEZ %s\nCODIGO %s\nCOMO %s\nSUMA %s\nSALIDA %s\nAPK %s %s' "$P" "$VEZ" "$1" "$COMO" "$SUMA" "$(suma_de < "$LOG")" "$SUMA_APK" "${APK:--}")"
        printf '%s\nSELLO %s\n' "$t" "$(sello "$t")" > "$LOG.fin"
        if deja "$LOG" salida.txt && deja "$LOG.fin" fin.tmp && en_salida mv -fT ./fin.tmp ./fin.txt; then echo; echo "Ya puedes volver al Escritorio."
        else echo "ERROR: no he podido dejar el resultado en tu carpeta."; [ "$rc" -ne 0 ] || rc=1; fi
        rm -f "$LOG" "$LOG.fin"
        # Vuelve solo si este Termux sabe abrir aplicaciones. Si no, no pasa nada: se vuelve a mano.
        am start -n com.lesvencimos.escritorio/.Escritorio > /dev/null 2>&1 < /dev/null || true
    fi
    echo; echo "=== FIN (codigo de salida: $rc) ==="
    [ -n "${M4_AL_DIA:-}" ] || read -r -p "Pulsa Enter para cerrar..."
    exit "$rc"
}
hace_falta() {
    command -v "$1" >/dev/null 2>&1 && return
    echo "ERROR: falta $1. Instalalo en Termux con: pkg install $2" | apunta; fin 127
}

# Firmas de las APK: se guardan en ~/m4_firmas y se usa siempre la misma, porque con otra Android
# no deja actualizar la app instalada. Nunca se sustituye una firma guardada. En la memoria compartida puede escribir
# cualquier aplicacion: una firma de alli solo se coge si la persona dice que si.
FIRMAS="$HOME/m4_firmas"
firmas_de_la_apk() {
    grep -v '^[[:space:]]*#' "$ORDEN" | grep -oE '[A-Za-z0-9_.-]+\.(keystore|jks)' | sort -u
}
# Las firmas con ese nombre bajo una carpeta. La siguiente deja la unica en UNA y, si hay varias distintas, para.
firmas_en() { find "$1" -maxdepth 5 -name "$2" -type f 2>/dev/null; }
buscar_firma() {
    local f; UNA=""
    while IFS= read -r f; do
        if [ -z "$UNA" ]; then UNA="$f"
        elif ! cmp -s "$UNA" "$f"; then
            { echo "ERROR: hay varias firmas $2 distintas:"; firmas_en "$1" "$2"
              echo "Copia la de la app instalada a $FIRMAS/ y vuelve a probar."; } | apunta; fin 1
        fi
    done < <(firmas_en "$1" "$2")
}
poner_firmas() {
    local k r t
    mkdir -p "$FIRMAS" && chmod 700 "$FIRMAS" || fin 1
    for k in $(firmas_de_la_apk); do
        if [ -f "$k" ]; then
            if [ -f "$FIRMAS/$k" ] && ! cmp -s "$k" "$FIRMAS/$k"; then
                echo "ERROR: el programa trae una firma $k distinta de la que tienes guardada en $FIRMAS. No compilo nada." | apunta; fin 1
            fi
            continue
        fi
        if [ ! -f "$FIRMAS/$k" ]; then
            t=""
            buscar_firma "$HOME" "$k"
            if [ -z "$UNA" ]; then
                buscar_firma /sdcard/ "$k"
                if [ -n "$UNA" ]; then
                    # Primero una copia privada: lo que se ensena y se guarda es la copia, aunque cambien la de fuera.
                    t="$(mktemp "$FIRMAS/.copia-XXXX")" && cat "$UNA" > "$t" || fin 1
                    echo "He encontrado una firma en la memoria del telefono, donde pueden escribir otras aplicaciones:"
                    ls -l "$UNA"; echo "Su suma: $(suma_de < "$t")"; read -r -p "Si es tuya, escribe si y pulsa Enter. Con Enter solo, paro: " r
                    if [[ ! "$r" =~ ^[Ss][Ii]$ ]]; then rm -f "$t"; echo "ERROR: no uso la firma $UNA sin tu permiso. No compilo nada." | apunta; fin 1; fi
                fi
            fi
            if [ -z "$UNA" ]; then
                echo "AVISO: no encuentro la firma $k. Si sigues se crea una nueva, y si la app ya esta"
                echo "instalada con otra firma, Android no la dejara actualizar."
                read -r -p "Enter para seguir, Ctrl+C para parar..."
                continue
            fi
            cp "${t:-$UNA}" "$FIRMAS/$k" || fin 1
            [ -z "$t" ] || rm -f "$t"
            echo "Firma encontrada: $UNA (copiada a $FIRMAS)"
        fi
        cp "$FIRMAS/$k" . || fin 1
        echo "Uso la firma guardada $k"
    done
}
# Un ZIP entero, con su AndroidManifest.xml. Que Android la acepte lo mira despues el Escritorio.
es_apk() {
    hace_falta unzip unzip
    unzip -tqq "$1" >/dev/null 2>&1 && unzip -tqq "$1" AndroidManifest.xml >/dev/null 2>&1
}
guardar_firmas() {
    local k
    for k in $(firmas_de_la_apk); do
        if [ -f "$k" ] && [ ! -e "$FIRMAS/$k" ]; then
            cp "$k" "$FIRMAS/$k" && echo "Firma guardada en $FIRMAS/$k. Haz una copia: sin ella no podras actualizar la app."
        fi
    done
}

# android.jar: las piezas de Android que necesita javac. El que trae el paquete aapt de Termux solo sirve para empaquetar: no
# tiene las clases, y con el javac da cientos de errores. Si el programa es de Android, se usa siempre el mismo, uno completo
# en ~/m4_android. Se baja una vez de una version fija y su suma se comprueba en cada uso: si no es la que toca, no se compila.
# Despues se corrige la ruta al llamar a los compiladores. Las ordenes del programa no se tocan.
PIEZAS_SITIO="$HOME/m4_android"; PIEZAS="$PIEZAS_SITIO/android-33.jar"
PIEZAS_PESO=27192203
PIEZAS_SUMA=4fade8d5e04130bd8ccd74d5fec6c86b01ad75c3ee877ccc5d660255c4c78646
PIEZAS_WEB=https://raw.githubusercontent.com/Sable/android-platforms/1e98db1a199e8f7f85541af26bfc27019501b132/android-33/android.jar
son_las_buenas() { [ -f "$1" ] && [ ! -L "$1" ] && [ "$(suma_de < "$1")" = "$PIEZAS_SUMA" ]; }
# Si algun .java pide clases de Android. Lo que esta en un comentario no cuenta.
usa_android() {
    awk 'FNR == 1 { dentro = 0 }
    {
        l = $0; r = ""
        while (l != "") {
            if (dentro) { i = index(l, "*/"); if (!i) break; l = substr(l, i + 2); dentro = 0; continue }
            i = index(l, "/*"); j = index(l, "//")
            if (j && (!i || j < i)) { r = r substr(l, 1, j - 1); break }
            if (!i) { r = r l; break }
            r = r substr(l, 1, i - 1) " "; l = substr(l, i + 2); dentro = 1
        }
        if (r ~ /(^|;)[ \t]*import[ \t]+(static[ \t]+)?android\./) { hay = 1; exit }
    }
    END { exit !hay }' ./*.java /dev/null
}
# Trae las piezas buenas a su sitio: de otra copia que ya haya en Termux o de internet. Siempre se mira la copia, no el original.
traer_piezas() {
    local f t rc
    t="$(mktemp "$PIEZAS_SITIO/.baja-XXXX")" || fin 1
    for f in "$HOME"/android*.jar "${PREFIX:-/usr}"/share/java/android*.jar; do
        [ -f "$f" ] && [ "$(wc -c < "$f")" -eq "$PIEZAS_PESO" ] && cat "$f" > "$t" || continue
        if son_las_buenas "$t"; then mv -fT "$t" "$PIEZAS"; return; fi
    done
    echo "Bajo android.jar, las piezas de Android para compilar (27 MB, solo la primera vez)..." | apunta
    curl -fL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 20 --max-time 1200 --retry-max-time 1200 --max-filesize "$PIEZAS_PESO" -o "$t" "$PIEZAS_WEB"; rc=$?
    if [ "$rc" -eq 0 ] && son_las_buenas "$t"; then mv -fT "$t" "$PIEZAS"; return; fi
    rm -f "$t"
    if [ "$rc" -eq 0 ] || [ "$rc" -eq 63 ]; then
        echo "ERROR: el android.jar que ha llegado no es el que tiene que ser: su suma no coincide. No lo uso y no compilo nada." | apunta
    else echo "ERROR: falta android.jar y no he podido bajarlo. Mira si hay internet y toca Compilar otra vez." | apunta; fi
    fin 1
}
poner_android() {
    local o real
    usa_android || return 0
    if [ -L "$PIEZAS_SITIO" ]; then echo "ERROR: $PIEZAS_SITIO es un enlace a otro sitio. Quitalo y toca Compilar otra vez." | apunta; fin 1; fi
    mkdir -p "$PIEZAS_SITIO" && chmod 700 "$PIEZAS_SITIO" || fin 1
    # Restos de una descarga cortada. Las de hace menos de dos horas pueden ser de otra compilacion en marcha.
    find "$PIEZAS_SITIO" -maxdepth 1 -name '.baja-*' -type f -mmin +120 -delete
    if ! son_las_buenas "$PIEZAS"; then
        if [ -e "$PIEZAS" ]; then echo "AVISO: el android.jar guardado no es el que tiene que ser. Traigo otro." | apunta; fi
        rm -f "$PIEZAS"; traer_piezas
    fi
    export ANDROID_JAR="$PIEZAS"
    CAJA="$(mktemp -d "$HOME/m4_build/.ordenes-XXXX")" || fin 1
    for o in javac ecj aapt aapt2 d8 dx; do
        real="$(command -v "$o")" || continue
        { printf '#!%s\nO=%q; REAL=%q; JAR=%q\n' "$BASH" "$o" "$real" "$PIEZAS"; cat << 'FIN_CAJA'
# Llama a la orden de verdad, cambiando un android.jar que no existe o no tiene las clases por el bueno.
son_piezas() { [ -s "$1" ] && LC_ALL=C grep -qa 'android/app/Activity\.class' "$1"; }
# Pasa una lista de rutas a L. Una ruta vacia es la carpeta de trabajo, y se conserva.
arregla() {
    local r="$1:" t; L=""
    while [ -n "$r" ]; do
        t="${r%%:*}"; r="${r#*:}"
        if [[ "${t##*/}" =~ ^android.*\.jar$ ]]; then son_piezas "$t" || t="$JAR"; HAY=1; fi
        L="$L:$t"
    done
    L="${L#:}"
}
A=(); ANTES=""; HAY=0; RUTAS=-1
for a in "$@"; do
    case "$ANTES" in
    -cp|-classpath|--class-path)
        arregla "$a"; if [ -z "$L" ]; then L="$JAR:."; HAY=1; fi
        a="$L"; RUTAS=${#A[@]};;
    -bootclasspath|-Xbootclasspath|-I|--lib|--classpath)
        arregla "$a"; if [ -z "$L" ]; then L="$JAR"; HAY=1; fi
        a="$L";;
    *)
        case "$a" in
        --class-path=*) arregla "${a#*=}"; if [ -z "$L" ]; then L="$JAR:."; HAY=1; fi; a="--class-path=$L"; RUTAS=${#A[@]};;
        -Xbootclasspath:*) arregla "${a#*:}"; if [ -z "$L" ]; then L="$JAR"; HAY=1; fi; a="-Xbootclasspath:$L";;
        esac;;
    esac
    A+=("$a"); ANTES="$a"
done
if [ "$HAY" = 0 ]; then
    case "$O $*" in
    javac\ *.java*|ecj\ *.java*|javac\ *@*)
        if [ "$RUTAS" -ge 0 ]; then A[RUTAS]="${A[RUTAS]}:$JAR"; else A=(-classpath "$JAR:${CLASSPATH:-.}" "${A[@]}"); fi;;
    aapt2\ link*|aapt\ p*) A+=(-I "$JAR");;
    esac
fi
exec "$REAL" "${A[@]}"
FIN_CAJA
        } > "$CAJA/$o" && chmod 700 "$CAJA/$o"
    done
    export PATH="$CAJA:$PATH"
    echo "Programa de Android: compilo con $PIEZAS" | apunta
}

ORIGEN="${1:-}"; SUMA="${2:-}"; VEZ="${3:-}"
echo "=== PUENTE M4 -> TERMUX ==="
if [ -z "$ORIGEN" ] || [ ! -d "$ORIGEN" ]; then
    echo "ERROR: no encuentro la carpeta: $ORIGEN"
    echo "Tiene que ser una carpeta del telefono, por ejemplo /sdcard/M4_Salida/Mery"; fin 1
fi

if [ -n "$SUMA" ]; then
    # Solo vale una carpeta de _m4/termux, dentro de la que se eligio al preparar Termux, y sin enlaces a otro sitio.
    shopt -s dotglob
    DENTRO="$(cat ~/.m4_carpeta 2>/dev/null)/_m4/termux"; P="${ORIGEN##*/}"
    if [ -z "$P" ] || [ "$(realpath -- "$ORIGEN")" != "$DENTRO/$P" ] || [ "$(realpath -m -- "$ORIGEN.salida")" != "$DENTRO/$P.salida" ]; then
        echo "ERROR: esa carpeta no es la del Escritorio: $ORIGEN"; echo "Si has elegido otra carpeta, prepara Termux otra vez."; fin 1
    fi
    # Cada orden vale una vez. Crear el archivo falla si ya existe, aunque lleguen dos a la vez.
    mkdir -p ~/.m4_veces
    if [[ ! "$VEZ" =~ ^[0-9a-f]{32}$ ]] || ! (set -C; : > ~/.m4_veces/"$VEZ") 2>/dev/null; then
        echo "ERROR: esta orden ya se ha cumplido o no esta entera. Vuelve al Escritorio y toca Compilar en Termux."; fin 1
    fi
    mkdir -p "$ORIGEN.salida" "$HOME/m4_build" || { echo "ERROR: Termux no puede escribir en $ORIGEN.salida"; fin 1; }
    LOG="$(mktemp "$HOME/m4_build/.salida-XXXX")" || fin 1
    SALE="$ORIGEN.salida"
    en_salida limpia_salida
fi

# Carpeta nueva cada vez: asi no se mezclan proyectos ni quedan archivos de otro montaje.
NOMBRE="$(basename "$ORIGEN" | tr -c 'A-Za-z0-9_.\n-' '_')"
mkdir -p "$HOME/m4_build" || fin 1
DEST="$(mktemp -d "$HOME/m4_build/$(date +%y%m%d-%H%M%S)-$NOMBRE-XXXX")" || fin 1
echo "Origen : $ORIGEN"
echo "Trabajo: $DEST"
N=0
for f in "$ORIGEN"/*; do
    [ -f "$f" ] || continue
    cp "$f" "$DEST"/ || { echo "ERROR: no he podido copiar $f. No compilo nada."; fin 1; }
    N=$((N+1))
done
echo "Copiados: $N archivos"; echo
if [ "$N" -eq 0 ]; then
    echo "ERROR: no veo archivos. Mira si Termux tiene permiso (termux-setup-storage)."; fin 1
fi
cd "$DEST" || fin 1
if [ -n "$SUMA" ]; then
    HAY="$(for f in *; do printf '%s  %s\n' "$(sha256sum < "$f" | cut -c1-64)" "$f"; done | LC_ALL=C sort | sha256sum | cut -c1-64)"
    if [ "$HAY" != "$SUMA" ]; then
        echo "ERROR: los archivos no son los que mando el Escritorio. No compilo nada." | apunta; fin 1
    fi
    echo "Comprobado: son los archivos que has visto en el Escritorio."; echo
fi
MARCA="$(mktemp)"
# compila_c PROGRAMA ARCHIVOS.c
compila_c() {
    local bin="$1" rc; shift
    clang -O2 -Wall -Wextra "$@" -o "$bin" -lm 2>&1 | apunta; rc=${PIPESTATUS[0]}
    [ "$rc" -ne 0 ] || echo "OK: programa en $DEST/${bin#./}" | apunta
    return "$rc"
}

# La lista de ordenes que compila: build-apk.sh o, si no esta, la unica que empiece por compilar, build, construir o hacer_apk.
# termux.js hace la misma cuenta para ensenar antes cual se va a cumplir.
ORDEN=""; VARIAS=()
DE_COMPILAR='^(compil|build|constru|(haz|hacer?|crear?|generar?|montar?|make)[-_ .]?(la[-_ .])?apk)'
shopt -s nocasematch nocaseglob; shopt -u dotglob
for f in *.sh *.bash; do
    [ "$f" != build-apk.sh ] && [[ "$f" =~ $DE_COMPILAR ]] && VARIAS+=("$f")
done
shopt -u nocasematch nocaseglob
if [ -f build-apk.sh ]; then
    ORDEN=build-apk.sh
    [ ${#VARIAS[@]} -gt 0 ] && echo "AVISO: cumplo build-apk.sh. No cumplo: ${VARIAS[*]}" | apunta
    VARIAS=()
elif [ ${#VARIAS[@]} -eq 1 ]; then ORDEN="${VARIAS[0]}"
fi
CS=(./*.c); PYS=(./*.py); RC=0
if [ ${#VARIAS[@]} -gt 1 ]; then
    echo "ERROR: hay varias listas de ordenes y no se cual cumplir: ${VARIAS[*]}. Deja una, o llama build-apk.sh a la buena." | apunta; COMO=varias; RC=2
elif [ -n "$ORDEN" ]; then
    echo "-> Cumplo $ORDEN."
    poner_firmas; poner_android; COMO=lista
    bash "./$ORDEN" 2>&1 | apunta; RC=${PIPESTATUS[0]}
    guardar_firmas
elif [ -f Makefile ] || [ -f makefile ] || [ -f GNUmakefile ]; then
    hace_falta make make
    echo "-> Hay Makefile: ejecuto make."; COMO=make
    make 2>&1 | apunta; RC=${PIPESTATUS[0]}
elif [ ${#CS[@]} -gt 0 ]; then
    hace_falta clang clang; COMO=c
    [ ${#PYS[@]} -gt 0 ] && echo "AVISO: compilo los .c. No he mirado estos .py: ${PYS[*]#./}" | apunta
    CON_MAIN=()
    for c in "${CS[@]}"; do
        grep -Eq '(^|[^A-Za-z0-9_])main[[:space:]]*\(' "$c" && CON_MAIN+=("$c")
    done
    if [ ${#CON_MAIN[@]} -eq 1 ]; then
        echo "-> Compilo en C: ${CS[*]}"
        compila_c "${CON_MAIN[0]%.c}" "${CS[@]}"; RC=$?
    elif [ ${#CON_MAIN[@]} -eq 0 ]; then
        echo "ERROR: ningun .c tiene main()." | apunta; RC=1
    else
        for c in "${CON_MAIN[@]}"; do
            echo "-> Compilo en C: $c"
            compila_c "${c%.c}" "$c" || RC=1
        done
    fi
elif [ ${#PYS[@]} -gt 0 ]; then
    hace_falta python3 python; COMO=python
    for p in "${PYS[@]}"; do
        python3 -m py_compile "$p" 2>&1 | apunta
        if [ "${PIPESTATUS[0]}" -eq 0 ]; then echo "OK: ${p#./} esta bien escrito" | apunta; else RC=1; fi
    done
    echo "Para usarlo: cd '$DEST' && python3 ARCHIVO.py"
else
    echo "ERROR: no he compilado nada. No hay build-apk.sh ni otra lista de ordenes para compilar, ni Makefile, .c o .py." | apunta; ls -la; COMO=nada; RC=2
fi
if [ "$RC" -eq 0 ] && [ -n "$SALE" ]; then
    # La APK mas nueva de las hechas ahora, si lo es de verdad: un ZIP entero con su AndroidManifest.xml. El Escritorio la ofrece para instalar.
    while IFS= read -r f; do
        if ! es_apk "$f"; then echo "AVISO: ${f##*/} no es una APK de verdad. No la uso." | apunta
        elif [ -n "$APK" ]; then echo "AVISO: hay otra APK mas antigua, que no uso: $f" | apunta
        else
            APK="$(basename "$f" | tr -c 'A-Za-z0-9_.\n-' '_')"; APK="${APK%.*}.apk"; SUMA_APK="$(suma_de < "$f")"
            deja "$f" "$APK" || { echo "ERROR: no he podido copiar la APK a tu carpeta." | apunta; APK=""; SUMA_APK=-; COMO=fallo; RC=1; break; }
            echo "APK lista: $APK" | apunta
        fi
    done < <(find . -maxdepth 5 -iname '*.apk' -type f -newer "$MARCA" -printf '%T@ %p\n' | sort -rn | cut -d' ' -f2-)
fi
rm -f "$MARCA"
fin "$RC"
EOF

# Termux llama a este archivo cuando le comparten una direccion. Si ya tenias uno, se guarda y sigue valiendo para lo demas.
P=~/bin/termux-url-opener
if [ -e "$P" ] && ! grep -q 'Puerta del Escritorio M4' "$P"; then mv "$P" "$P.antes"; fi
cat << 'EOF' > "$P.nuevo"
#!/data/data/com.termux/files/usr/bin/bash
# Puerta del Escritorio M4. Solo compila si la direccion trae la clave que se puso al instalar.
U="${1:-}"
case "$U" in
https://lesvencimos.com/m4-termux/*)
    IFS=/ read -r _ _ _ _ CLAVE RUTA SUMA VEZ <<< "$U"
    if [ -z "$CLAVE" ] || [ "$CLAVE" != "$(cat ~/.m4_clave 2>/dev/null)" ] || [[ ! "$SUMA" =~ ^[0-9a-f]{64}$ ]]; then
        echo "Esta orden no viene de tu Escritorio. No hago nada."
        read -r -p "Pulsa Enter para cerrar..."; exit 1
    fi
    exec "$BASH" ~/m4_compilar.sh "$(printf %s "$RUTA" | tr '_-' '/+' | base64 -d)" "$SUMA" "$VEZ";;
*)
    if [ -e ~/bin/termux-url-opener.antes ]; then exec "$BASH" ~/bin/termux-url-opener.antes "$@"; fi
    echo "No se que hacer con: $U"; read -r -p "Pulsa Enter para cerrar...";;
esac
EOF
bash -n ~/m4_compilar.sh.nuevo; bash -n "$P.nuevo"; chmod +x ~/m4_compilar.sh.nuevo "$P.nuevo"
mv -f ~/m4_compilar.sh.nuevo ~/m4_compilar.sh; mv -f "$P.nuevo" "$P"
(umask 077; printf '%s\n' "$CLAVE" > ~/.m4_clave; realpath -- "$CARPETA" > ~/.m4_carpeta); chmod 600 ~/.m4_clave ~/.m4_carpeta
mkdir -p "$CARPETA/_m4/termux"
# La marca de que esta puesto, con la misma cuenta que el sello de los resultados.
D="$(printf '%s\nPUENTE 7\n%s' "$CLAVE" "$CARPETA" | sha256sum | cut -c1-64)"
printf '%s\n%s\n' "$CLAVE" "$D" | sha256sum | cut -c1-64 > "$CARPETA/_m4/termux/puesto.txt"
echo "Puente instalado. Vuelve al Escritorio."
