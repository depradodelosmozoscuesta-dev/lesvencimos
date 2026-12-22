/* MERY_Y_CARLOS V33 (--reord=0..3, --v33=0..7 [1=APM cascada, 2=mm 2-vias, 4=tmem afinado], --lognl=0..1).
 * Sobre V32: V29 + diccionario de 3 bytes de la v2.5 (--dic3=1) + aprendizaje adaptativo por juego de
 * pesos (--alr=N) + modelo de repeticion por contexto (--run=N) + modulo PETER experimental (--peter=N).
 * Sin --dic3, --alr, --run, --tmem ni --peter da exactamente los mismos bytes que la V29.
 * --wl16=1: vocabulario del WLSTM x8 (nn1 de Morgan).
 * --tmem=N: parche de memoria de Morgan (reparto de tablas por modelo y cubos U16).
 * --alr y --run van en el byte reservado del bloque FF_MARKDOWN (necesitan --ffmd distinto de 0).
 * Base: MERY_Y_CARLOS V29: version para publicar. Es el codigo de la V28 sin comentarios: mismo programa,
 * mismos bytes. La explicacion (uso, opciones, formato, medidas) esta en MERY_Y_CARLOS_V28.c.
 * Compilar: clang -O3 -march=native -ffp-contract=off -fno-math-errno -fno-trapping-math
 *   -o MERY_Y_CARLOS MERY_Y_CARLOS_V29.c -lm   (en ARM: -mcpu=native). NUNCA -ffast-math. */
#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200112L
#endif
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <math.h>
typedef uint8_t U8;
typedef uint16_t U16;
typedef uint32_t U32;
typedef uint64_t U64;
typedef struct { U8 *d; size_t n, cap; FILE *fp; U64 flushed; } Buf;
static void buf_reserve(Buf *b, size_t extra) {
    if (b->n + extra <= b->cap) return;
    size_t cap = b->cap ? b->cap : 1 << 16;
    while (cap < b->n + extra) cap *= 2;
    b->d = (U8 *)realloc(b->d, cap);
    if (!b->d) { fprintf(stderr, "Sin memoria (buffer)\n"); exit(1); }
    b->cap = cap;
}
static inline void buf_put(Buf *b, U8 c) {
    if (b->n == b->cap) buf_reserve(b, 1);
    b->d[b->n++] = c;
}
#define FFMD_XML 1u
#define FFMD_ENT 2u
#define FFMD_HEAD 8u
#define FFMD_EMPH 16u
#define FFMD_DELTA 32u
#define FFMD_ALL 59u
#define FF_X 0x00
#define FF_MAXD 16
#define FF_MAXLINK 255
#define FF_MAXLINE 4096
enum {
    FT_PAGE, FT_TITLE, FT_ID, FT_REV, FT_TS, FT_CONTRIB, FT_USER, FT_IP, FT_COMMENT, FT_TEXT,
    FT_MINOR, FT_TEXTE, FT_RESTR, FT_NTAG,
    FT_END = FT_NTAG, FT_ENDNL, FT_LO, FT_LM, FT_LC, FT_EI, FT_EB, FT_EBI, FT_DC, FT_DLC, FT_DP, FT_NTOK
};
static const char *const ff_open[FT_NTAG] = {
    "<page>", "<title>", "<id>", "<revision>", "<timestamp>", "<contributor>", "<username>", "<ip>",
    "<comment>", "<text xml:space=\"preserve\">", "<minor />", "<text xml:space=\"preserve\" />", "<restrictions>"};
static const char *const ff_close[FT_NTAG] = {
    "</page>", "</title>", "</id>", "</revision>", "</timestamp>", "</contributor>", "</username>", "</ip>",
    "</comment>", "</text>", NULL, NULL, "</restrictions>"};
static int ffmd_mask_ok(unsigned m) { return (m & ~FFMD_ALL) == 0; }
typedef struct {
    int reg;
    int bol;
    int tg_on, tg_n, tg_close, tg_done;
    U8 tg_last;
    char tg[8];
    int tx;
} FfTrk;
static void trk_byte(FfTrk *T, U8 c) {
    if (T->reg) {
        static const char pat[] = "</text>";
        if (c == (U8)pat[T->tx]) T->tx++;
        else T->tx = (c == '<');
        if (T->tx == 7) { T->reg = 0; T->tx = 0; T->tg_on = 0; T->bol = 0; return; }
        T->bol = (c == '\n');
        return;
    }
    T->bol = 0;
    if (!T->tg_on) {
        if (c == '<') { T->tg_on = 1; T->tg_n = 0; T->tg_close = 0; T->tg_done = 0; T->tg_last = c; }
        return;
    }
    if (c == '>') {
        T->tg_on = 0;
        if (!T->tg_close && T->tg_n == 4 && memcmp(T->tg, "text", 4) == 0 && T->tg_last != '/') {
            T->reg = 1;
            T->bol = 1;
            T->tx = 0;
        }
        return;
    }
    if (c == '<') { T->tg_n = 0; T->tg_close = 0; T->tg_done = 0; T->tg_last = c; return; }
    if (!T->tg_done) {
        if (c == '/' && T->tg_n == 0 && !T->tg_close && T->tg_last == '<') T->tg_close = 1;
        else if (c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '/') T->tg_done = 1;
        else if (T->tg_n < 8) T->tg[T->tg_n++] = (char)c;
        else { T->tg_n = 99; T->tg_done = 1; }
    }
    T->tg_last = c;
}
static inline int ff_starts(const U8 *p, size_t i, size_t lim, const char *s, size_t L) {
    return i + L <= lim && memcmp(p + i, s, L) == 0;
}
static inline int ff_excl(U8 c) {
    return c == '[' || c == ']' || c == '|' || c == '\n' || c == '<' || c == '{' || c == '}' || c == FF_X;
}
static size_t ff_pipetrick(const U8 *t, size_t L) {
    if (L >= 4 && t[L - 1] == ')')
        for (size_t k = L - 1; k >= 2; k--)
            if (t[k - 1] == '(' && t[k - 2] == ' ') return k - 2;
    for (size_t k = 1; k + 1 < L; k++)
        if (t[k] == ',' && t[k + 1] == ' ') return k;
    return 0;
}
typedef struct {
    const U8 *in;
    size_t n;
    unsigned mask;
    Buf o;
    FfTrk T;
    int stk[FF_MAXD], d;
    size_t hlim, hend;
} FfEnc;
static void e_tok(FfEnc *E, int t) {
    buf_put(&E->o, FF_X);
    buf_put(&E->o, (U8)(0x80 + t));
}
static void e_esc(FfEnc *E, U8 c) {
    buf_put(&E->o, FF_X);
    buf_put(&E->o, c);
}
static size_t enc_apos(FfEnc *E, size_t i, size_t lim) {
    const U8 *in = E->in;
    size_t j = i;
    while (j < lim && in[j] == '\'') j++;
    size_t r = j - i;
    int maximal = (j >= E->n || in[j] != '\'') && (i == 0 || in[i - 1] != '\'');
    if (maximal && r == 2) e_tok(E, FT_EI);
    else if (maximal && r == 3) e_tok(E, FT_EB);
    else if (maximal && r == 5) e_tok(E, FT_EBI);
    else
        for (size_t k = 0; k < r; k++) buf_put(&E->o, '\'');
    return j;
}
static size_t enc_ent(FfEnc *E, size_t i, size_t lim) {
    const U8 *in = E->in;
    U8 c = in[i];
    if (c == '&') {
        if (ff_starts(in, i, lim, "&quot;", 6)) { buf_put(&E->o, '"'); return 6; }
        if (ff_starts(in, i, lim, "&amp;", 5)) { buf_put(&E->o, '&'); return 5; }
        if (ff_starts(in, i, lim, "&lt;", 4)) { buf_put(&E->o, '<'); return 4; }
        if (ff_starts(in, i, lim, "&gt;", 4)) { buf_put(&E->o, '>'); return 4; }
        e_esc(E, '&');
        return 1;
    }
    if (c == '"' || c == '<' || c == '>') { e_esc(E, c); return 1; }
    return 0;
}
static void enc_inline(FfEnc *E, size_t a, size_t b) {
    size_t i = a;
    while (i < b) {
        U8 c = E->in[i];
        if (c == FF_X) { e_esc(E, 0); i++; continue; }
        if (c == '\'' && (E->mask & FFMD_EMPH)) { i = enc_apos(E, i, b); continue; }
        if (E->mask & FFMD_ENT) {
            size_t k = enc_ent(E, i, b);
            if (k) { i += k; continue; }
        }
        buf_put(&E->o, c);
        i++;
    }
}
static size_t enc_link(FfEnc *E, size_t i, size_t lim) {
    const U8 *in = E->in;
    size_t a = i + 2, j = a;
    while (j < lim && j - a <= FF_MAXLINK && !ff_excl(in[j])) j++;
    if (j >= lim || j == a || j - a > FF_MAXLINK) return 0;
    if (in[j] != '|') return 0;
    size_t b = j + 1, k = b;
    while (k < lim && k - b <= FF_MAXLINK && !ff_excl(in[k])) k++;
    if (k + 1 >= lim || k == b || k - b > FF_MAXLINK || in[k] != ']' || in[k + 1] != ']') return 0;
    size_t Tl = j - a, Dl = k - b, s = 0;
    int t = -1;
    if (Dl >= Tl && memcmp(in + b, in + a, Tl) == 0) { t = FT_DC; s = b + Tl; }
    else if (in[a] >= 'A' && in[a] <= 'Z' && Dl >= Tl && in[b] == in[a] + 32 && memcmp(in + b + 1, in + a + 1, Tl - 1) == 0) {
        t = FT_DLC;
        s = b + Tl;
    } else {
        size_t P = ff_pipetrick(in + a, Tl);
        if (P && Dl >= P && memcmp(in + b, in + a, P) == 0) { t = FT_DP; s = b + P; }
    }
    if (t < 0) return 0;
    buf_put(&E->o, '[');
    buf_put(&E->o, '[');
    enc_inline(E, a, j);
    e_tok(E, t);
    enc_inline(E, s, k);
    buf_put(&E->o, ']');
    buf_put(&E->o, ']');
    return k + 2;
}
static size_t enc_head(FfEnc *E, size_t i) {
    const U8 *in = E->in;
    size_t n = E->n, L = 0;
    while (i + L < n && in[i + L] == '=' && L < 7) L++;
    size_t e = i, lim = (n - i > FF_MAXLINE) ? i + FF_MAXLINE : n;
    while (e < lim && in[e] != '\n' && in[e] != '<') e++;
    int ok = 0, sp = 0;
    if (L <= 6 && e < lim && in[e] == '\n') {
        size_t len = e - i;
        int tail = len >= 2 * L + 1;
        for (size_t k = 0; tail && k < L; k++)
            if (in[e - 1 - k] != '=') tail = 0;
        if (tail) {
            if (in[i + L] == ' ') {
                if (len >= 2 * L + 3 && in[e - L - 1] == ' ' && in[i + L + 1] != ' ' && in[e - L - 2] != ' ' &&
                    in[e - L - 2] != '=') {
                    ok = 1;
                    sp = 1;
                }
            } else if (in[e - L - 1] != '=' && in[e - L - 1] != ' ') {
                ok = 1;
            }
        }
    }
    if (ok) {
        for (size_t k = 0; k < L; k++) buf_put(&E->o, '=');
        if (sp) buf_put(&E->o, ' ');
        E->hlim = e - L - (size_t)sp;
        E->hend = e;
        return i + L + (size_t)sp;
    }
    e_esc(E, '=');
    return i + 1;
}
static size_t enc_text_item(FfEnc *E, size_t i) {
    const U8 *in = E->in;
    size_t n = E->n, lim = E->hlim ? E->hlim : n;
    unsigned m = E->mask;
    U8 c = in[i];
    if (c == FF_X) { e_esc(E, 0); return i + 1; }
    if (c == '=' && E->T.bol && (m & FFMD_HEAD) && !E->hlim) return enc_head(E, i);
    if (c == '<' && (m & FFMD_XML) && E->d > 0 && E->stk[E->d - 1] == FT_TEXT && ff_starts(in, i, n, "</text>", 7)) {
        e_tok(E, FT_END);
        E->d--;
        return i + 7;
    }
    if (c == '[' && (m & FFMD_DELTA) && i + 1 < lim && in[i + 1] == '[') {
        size_t j = enc_link(E, i, lim);
        if (j) return j;
    }
    if (c == '\'' && (m & FFMD_EMPH)) return enc_apos(E, i, lim);
    if (m & FFMD_ENT) {
        size_t k = enc_ent(E, i, lim);
        if (k) return i + k;
    }
    buf_put(&E->o, c);
    return i + 1;
}
static size_t enc_xml_item(FfEnc *E, size_t i) {
    const U8 *in = E->in;
    size_t n = E->n;
    U8 c = in[i];
    if (c == FF_X) { e_esc(E, 0); return i + 1; }
    if (E->mask & FFMD_XML) {
        if (c == '\n') {
            size_t k = 0;
            while (i + 1 + k < n && in[i + 1 + k] == ' ' && k < 2 * FF_MAXD + 2) k++;
            size_t j = i + 1 + k;
            if (j < n && in[j] == '<') {
                if (j + 1 < n && in[j + 1] == '/') {
                    if (E->d > 0 && k == 2 * (size_t)E->d) {
                        const char *cl = ff_close[E->stk[E->d - 1]];
                        size_t L = strlen(cl);
                        if (ff_starts(in, j, n, cl, L)) {
                            e_tok(E, FT_ENDNL);
                            E->d--;
                            return j + L;
                        }
                    }
                } else {
                    for (int t = 0; t < FT_NTAG; t++) {
                        size_t L = strlen(ff_open[t]);
                        if (!ff_starts(in, j, n, ff_open[t], L)) continue;
                        int push = ff_close[t] != NULL;
                        size_t want = t == FT_PAGE ? 2 : 2 * (size_t)(E->d + 1);
                        if (k != want || (push && t != FT_PAGE && E->d >= FF_MAXD)) break;
                        e_tok(E, t);
                        if (t == FT_PAGE) E->d = 0;
                        if (push) E->stk[E->d++] = t;
                        return j + L;
                    }
                }
            }
        } else if (c == '<' && i + 1 < n && in[i + 1] == '/' && E->d > 0) {
            const char *cl = ff_close[E->stk[E->d - 1]];
            size_t L = strlen(cl);
            if (ff_starts(in, i, n, cl, L)) {
                e_tok(E, FT_END);
                E->d--;
                return i + L;
            }
        }
    }
    buf_put(&E->o, c);
    return i + 1;
}
static int ffmd_encode(const U8 *in, size_t n, unsigned mask, U8 **out, size_t *outn) {
    if (!ffmd_mask_ok(mask)) return 0;
    FfEnc E;
    memset(&E, 0, sizeof E);
    E.in = in;
    E.n = n;
    E.mask = mask;
    buf_reserve(&E.o, n + n / 16 + 16);
    size_t i = 0;
    while (i < n) {
        if (E.hlim && i == E.hlim) {
            for (size_t k = i; k < E.hend; k++) trk_byte(&E.T, in[k]);
            i = E.hend;
            E.hlim = 0;
            continue;
        }
        size_t j = E.T.reg ? enc_text_item(&E, i) : enc_xml_item(&E, i);
        for (size_t k = i; k < j; k++) trk_byte(&E.T, in[k]);
        i = j;
    }
    *out = E.o.d;
    *outn = E.o.n;
    return 1;
}
typedef struct {
    const U8 *in;
    size_t n, p;
    unsigned mask;
    Buf o;
    FfTrk T;
    int stk[FF_MAXD], d;
    int hp_L, hp_sp;
    size_t lk;
    size_t limit;
    int err;
} FfDec;
static inline void d_put(FfDec *D, U8 c) {
    int r = D->T.reg;
    buf_put(&D->o, c);
    trk_byte(&D->T, c);
    if (!r) {
        if (D->T.reg) D->lk = 0;
    } else if (c == '[' && D->o.n >= 2 && D->o.d[D->o.n - 2] == '[') {
        D->lk = D->o.n;
    }
}
static void d_puts(FfDec *D, const char *s) {
    while (*s) d_put(D, (U8)*s++);
}
static const char *ff_entity(U8 c) {
    return c == '"' ? "&quot;" : c == '&' ? "&amp;" : c == '<' ? "&lt;" : c == '>' ? "&gt;" : NULL;
}
static int ff_apos_len(int t) { return t == FT_EI ? 2 : t == FT_EB ? 3 : 5; }
static void dec_delta(FfDec *D, int t) {
    size_t lk = D->lk, n = D->o.n;
    if (!lk || lk > n || n == lk || n - lk > FF_MAXLINK) { D->err = 1; return; }
    U8 tb[FF_MAXLINK + 1];
    size_t L = n - lk, P = L;
    memcpy(tb, D->o.d + lk, L);
    for (size_t k = 0; k < L; k++)
        if (ff_excl(tb[k])) { D->err = 1; return; }
    if (t == FT_DLC) {
        if (tb[0] < 'A' || tb[0] > 'Z') { D->err = 1; return; }
        tb[0] = (U8)(tb[0] + 32);
    } else if (t == FT_DP) {
        P = ff_pipetrick(tb, L);
        if (!P) { D->err = 1; return; }
    }
    d_put(D, '|');
    for (size_t k = 0; k < P; k++) d_put(D, tb[k]);
    D->lk = 0;
}
static void dec_text_item(FfDec *D) {
    const U8 *in = D->in;
    unsigned m = D->mask;
    U8 c = in[D->p];
    if (c == FF_X) {
        if (D->p + 1 >= D->n) { D->err = 1; return; }
        U8 b = in[D->p + 1];
        D->p += 2;
        if (b < 0x80) { d_put(D, b); return; }
        int t = b - 0x80;
        switch (t) {
        case FT_END:
            if (!(m & FFMD_XML) || D->d <= 0 || D->stk[D->d - 1] != FT_TEXT || D->hp_L) { D->err = 1; return; }
            d_puts(D, "</text>");
            D->d--;
            return;
        case FT_EI: case FT_EB: case FT_EBI:
            if (!(m & FFMD_EMPH)) { D->err = 1; return; }
            for (int k = ff_apos_len(t); k > 0; k--) d_put(D, '\'');
            return;
        case FT_DC: case FT_DLC: case FT_DP:
            if (!(m & FFMD_DELTA)) { D->err = 1; return; }
            dec_delta(D, t);
            return;
        default:
            D->err = 1;
            return;
        }
    }
    if (c == '=' && D->T.bol && (m & FFMD_HEAD)) {
        size_t L = 0;
        while (D->p + L < D->n && in[D->p + L] == '=') L++;
        if (L > 6 || D->hp_L) { D->err = 1; return; }
        int sp = D->p + L < D->n && in[D->p + L] == ' ';
        for (size_t k = 0; k < L; k++) d_put(D, '=');
        if (sp) d_put(D, ' ');
        D->p += L + (size_t)sp;
        D->hp_L = (int)L;
        D->hp_sp = sp;
        return;
    }
    if (c == '\n' && D->hp_L) {
        if (D->hp_sp) d_put(D, ' ');
        for (int k = 0; k < D->hp_L; k++) d_put(D, '=');
        D->hp_L = 0;
        d_put(D, '\n');
        D->p++;
        return;
    }
    const char *e;
    if ((m & FFMD_ENT) && (e = ff_entity(c)) != NULL) {
        d_puts(D, e);
        D->p++;
        return;
    }
    d_put(D, c);
    D->p++;
}
static void dec_xml_item(FfDec *D) {
    const U8 *in = D->in;
    U8 c = in[D->p];
    if (c != FF_X) { d_put(D, c); D->p++; return; }
    if (D->p + 1 >= D->n) { D->err = 1; return; }
    U8 b = in[D->p + 1];
    D->p += 2;
    if (b < 0x80) { d_put(D, b); return; }
    int t = b - 0x80;
    if (!(D->mask & FFMD_XML)) { D->err = 1; return; }
    if (t < FT_NTAG) {
        int push = ff_close[t] != NULL;
        size_t ind;
        if (t == FT_PAGE) {
            D->d = 0;
            ind = 2;
        } else {
            if (push && D->d >= FF_MAXD) { D->err = 1; return; }
            ind = 2 * (size_t)(D->d + 1);
        }
        d_put(D, '\n');
        for (size_t k = 0; k < ind; k++) d_put(D, ' ');
        d_puts(D, ff_open[t]);
        if (push) D->stk[D->d++] = t;
        return;
    }
    if ((t == FT_END || t == FT_ENDNL) && D->d > 0) {
        if (t == FT_ENDNL) {
            d_put(D, '\n');
            for (int k = 0; k < 2 * D->d; k++) d_put(D, ' ');
        }
        d_puts(D, ff_close[D->stk[D->d - 1]]);
        D->d--;
        return;
    }
    D->err = 1;
}
static int ffmd_decode(const U8 *in, size_t n, unsigned mask, size_t limit, U8 **out, size_t *outn) {
    if (!ffmd_mask_ok(mask)) return 0;
    FfDec D;
    memset(&D, 0, sizeof D);
    D.in = in;
    D.n = n;
    D.mask = mask;
    D.limit = limit;
    buf_reserve(&D.o, (limit < ((size_t)1 << 40) ? limit : n) + 64);
    while (D.p < D.n && !D.err) {
        if (D.T.reg) dec_text_item(&D);
        else dec_xml_item(&D);
        if (D.o.n > D.limit) D.err = 1;
    }
    if (D.hp_L) D.err = 1;
    if (D.err) { free(D.o.d); return 0; }
    *out = D.o.d;
    *outn = D.o.n;
    return 1;
}
static int squash(int d) {
    static const int t[33] = {1, 2, 3, 6, 10, 16, 27, 45, 73, 120, 194,
                              310, 488, 747, 1101, 1546, 2047, 2549, 2994, 3348, 3607, 3785,
                              3901, 3975, 4022, 4050, 4068, 4079, 4085, 4089, 4092, 4093, 4094};
    if (d > 2047) return 4095;
    if (d < -2047) return 1;
    int s = d + 2048;
    int w = s & 127;
    int i = s >> 7;
    return (t[i] * (128 - w) + t[i + 1] * w + 64) >> 7;
}
static short stretch_t[4096];
static void init_stretch(void) {
    int pi = 0;
    for (int x = -2047; x <= 2047; x++) {
        int v = squash(x);
        for (int i = pi; i <= v; i++) stretch_t[i] = (short)x;
        pi = v + 1;
    }
    for (int i = pi; i < 4096; i++) stretch_t[i] = 2047;
}
static inline int stretch(int p) { return stretch_t[p]; }
static inline U32 hash64(U64 x) {
    x ^= x >> 31;
    x *= 0x7fb5d329728ea185ULL;
    x ^= x >> 27;
    x *= 0x81dadef4bc2dd44dULL;
    x ^= x >> 33;
    return (U32)x;
}
static int rec_t[1024];
static void init_rec(void) {
    for (int i = 0; i < 1024; i++) rec_t[i] = (int)(65536.0 * 2.0 / (2 * i + 3));
}
#define SLOT_INIT 0x80000000u
#define SLOT16_INIT 0x0100u
static U8 st_next[256][2];
static U8 st_cnt[256];
static U32 st_pinit[256];
static const U8 st_lim[16] = {36, 18, 14, 12, 11, 11, 11, 11, 12, 13, 14, 15, 16, 16, 15, 15};
static int st_valid(int a, int b) {
    int mn = a < b ? a : b, mx = a > b ? a : b;
    return mn <= 15 && mx <= st_lim[mn];
}
static void init_st16(void) {
    int map[37][37];
    U8 sn0[256], sn1[256];
    memset(map, -1, sizeof map);
    int n = 0;
    for (int mn = 0; mn <= 15; mn++) {
        map[mn][mn] = n; sn0[n] = (U8)mn; sn1[n] = (U8)mn; n++;
        for (int mx = mn + 1; mx <= st_lim[mn]; mx++) {
            map[mx][mn] = n; sn0[n] = (U8)mx; sn1[n] = (U8)mn; n++;
            map[mn][mx] = n; sn0[n] = (U8)mn; sn1[n] = (U8)mx; n++;
        }
    }
    for (int s = 0; s < n; s++) {
        int c0 = sn0[s], c1 = sn1[s];
        st_cnt[s] = (U8)(c0 + c1);
        U64 p22 = (((U64)c1 * 2 + 1) << 22) / ((U64)(c0 + c1) * 2 + 2);
        if (p22 < (1u << 10)) p22 = (1u << 10);
        if (p22 > (4095u << 10)) p22 = (4095u << 10);
        int ni = c0 + c1;
        if (ni > 16) ni = 16;
        st_pinit[s] = ((U32)p22 << 10) | (U32)ni;
        for (int y = 0; y < 2; y++) {
            int a = c0 + (y == 0), b = c1 + (y == 1);
            while (!st_valid(a, b)) {
                if (b == 0) a = st_lim[0];
                else if (a == 0) b = st_lim[0];
                else if (a == 1) b = (b + 1) / 2;
                else if (b == 1) a = (a + 1) / 2;
                else {
                    a = (a * 3) / 4;
                    b = (b * 3) / 4;
                    if (a < 1) a = 1;
                    if (b < 1) b = 1;
                }
            }
            st_next[s][y] = (U8)map[a][b];
        }
    }
}
static inline void hslot_update(U32 *s, int y, int limit) {
    U32 v = *s;
    int n = (int)(v & 127);
    int h = (int)((v >> 7) & 31);
    int p = (int)(v >> 12);
    int target = y ? (1 << 20) - 1 : 0;
    p += (int)(((int64_t)(target - p) * rec_t[n]) >> 16);
    if (n < limit) n++;
    h = ((h << 1) | y) & 31;
    *s = ((U32)p << 12) | ((U32)h << 7) | (U32)n;
}
static inline int hslot_state(U32 v) {
    int n = (int)(v & 127);
    int k = n < 5 ? n : 5;
    int h = (int)((v >> 7) & 31);
    return (1 << k) | (h & ((1 << k) - 1));
}
static inline void slot_update(U32 *s, int y, int limit) {
    U32 v = *s;
    int n = (int)(v & 1023);
    int p = (int)(v >> 10);
    int target = y ? (1 << 22) - 1 : 0;
    p += (int)(((int64_t)(target - p) * rec_t[n]) >> 16);
    if (n < limit) n++;
    *s = ((U32)p << 10) | (U32)n;
}
static inline int slot_p12(U32 v) { return (int)(v >> 20); }
typedef struct {
    U16 *t;
    int idx;
    int rate;
} APM;
static void apm_init(APM *a, int n, int rate) {
    a->t = (U16 *)malloc((size_t)n * 33 * sizeof(U16));
    if (!a->t) { fprintf(stderr, "Sin memoria (APM)\n"); exit(1); }
    for (int i = 0; i < n; i++)
        for (int j = 0; j < 33; j++) a->t[i * 33 + j] = (U16)(squash((j - 16) * 128) * 16);
    a->idx = 0;
    a->rate = rate;
}
static inline int apm_p(APM *a, int pr, int cx) {
    int s = stretch(pr) + 2048;
    int lo = s >> 7, w = s & 127;
    int base = cx * 33 + lo;
    a->idx = base + (w >> 6);
    return (a->t[base] * (128 - w) + a->t[base + 1] * w) >> 11;
}
static inline void apm_update(APM *a, int y) {
    int g = y ? 65535 : 0;
    int v = a->t[a->idx];
    v += (g - v) >> a->rate;
    a->t[a->idx] = (U16)v;
}
#define SX_MIX 1
#define SX_FINAL 2
#define SX_C1 16
#define SX_SURP 3
#define SX_ALL 19
static const int sx_fbit[3] = {0, SX_FINAL, SX_C1};
#define SX_SHIFT 4
#define SX_T1 256
#define SX_T2 512
#define SX_T3 768
static U16 sx_cost_t[4097];
static void init_sx(void) {
    static U64 L[4097];
    const U64 C = 12392656044ULL;
    L[1] = 0;
    for (U64 i = 2; i <= 4096; i++) {
        U64 d = 2 * i - 1;
        L[i] = L[i - 1] + C / d + C / (3 * d * d * d);
    }
    sx_cost_t[0] = 65535;
    for (int p = 1; p <= 4096; p++) {
        U64 v = (L[4096] - L[p] + (1ULL << 23)) >> 24;
        sx_cost_t[p] = (U16)(v > 65535 ? 65535 : v);
    }
}
#define LSTM_T 16
#define WLSTM_V 2304
#define WLSTM_T 16
#define WLSTM_H 48
#define LSTM_T5 32
#define RNN_TMAX 32
#if defined(__GNUC__) || defined(__clang__)
#define RESTRICT __restrict__
#else
#define RESTRICT
#endif
typedef struct {
    int H, T, t, V, sparse_x;
    uint64_t step;
    float b1t, b2t, lr;
    float *Wx, *mWx, *vWx, *gWx;
    float *Wh, *mWh, *vWh, *gWh;
    float *WhT;
    float *b, *mb, *vb, *gb;
    float *Wy, *mWy, *vWy, *gWy;
    float *WyT;
    float *by, *mby, *vby, *gby;
    uint16_t x_hist[RNN_TMAX];
    uint8_t y_hist[RNN_TMAX];
    float *h_hist, *c_hist, *f_hist, *i_hist, *g_hist, *o_hist, *tc_hist, *p_hist;
    float *dh_next, *dc_next, *dgates, *dh_tmp, *ev;
    float tree[512];
    int tree_ok;
} Rnn;
typedef Rnn LSTM;
typedef Rnn WLSTM;
static inline float lstm_fexp(float x) {
    x = x > 80.0f ? 80.0f : x;
    x = x < -80.0f ? -80.0f : x;
    float t = x * 1.44269504f;
    float n = floorf(t + 0.5f);
    float f = t - n;
    float p = 1.0f + f * (0.69314718f + f * (0.24022650f + f * (0.05550411f + f * (0.00961813f + f * 0.00133336f))));
    uint32_t u = (uint32_t)((int)n + 127) << 23;
    float s;
    memcpy(&s, &u, sizeof s);
    return p * s;
}
static inline float lstm_sigmoid(float x) {
    float r = 1.0f / (1.0f + lstm_fexp(-x));
    r = x > 15.0f ? 1.0f : r;
    return x < -15.0f ? 0.0f : r;
}
static inline float lstm_tanh(float x) {
    float r = 2.0f / (1.0f + lstm_fexp(-2.0f * x)) - 1.0f;
    r = x > 10.0f ? 1.0f : r;
    return x < -10.0f ? -1.0f : r;
}
static float lstm_rand(uint64_t *rng) {
    *rng = *rng * 6364136223846793005ULL + 1442695040888963407ULL;
    return ((float)((*rng >> 33) & 0x7FFFFFFF) / 2147483648.0f) * 2.0f - 1.0f;
}
static float *lstm_calloc(size_t n) {
    float *p = (float *)calloc(n, sizeof(float));
    if (!p) { fprintf(stderr, "Sin memoria para la red LSTM\n"); exit(1); }
    return p;
}
static void rnn_transpose(float *RESTRICT dst, const float *RESTRICT src, int rows, int cols) {
    for (int r0 = 0; r0 < rows; r0 += 16) {
        int r1 = r0 + 16 < rows ? r0 + 16 : rows;
        for (int c0 = 0; c0 < cols; c0 += 16) {
            int c1 = c0 + 16 < cols ? c0 + 16 : cols;
            for (int r = r0; r < r1; r++)
                for (int c = c0; c < c1; c++) dst[(size_t)c * rows + r] = src[(size_t)r * cols + c];
        }
    }
}
static void rnn_sync(Rnn *L) {
    rnn_transpose(L->WhT, L->Wh, L->H, 4 * L->H);
    rnn_transpose(L->WyT, L->Wy, 256, L->H);
}
static void rnn_init(Rnn *L, float lr, int H, int V, int T, int sparse_x, uint64_t seed) {
    memset(L, 0, sizeof(*L));
    L->H = H; L->T = T; L->V = V; L->sparse_x = sparse_x; L->lr = lr;
    const int H4 = 4 * H;
    const size_t nx = (size_t)V * H4, nh = (size_t)H * H4, ny = (size_t)256 * H;
    L->Wx = lstm_calloc(nx); L->mWx = lstm_calloc(nx); L->vWx = lstm_calloc(nx); L->gWx = lstm_calloc(nx);
    L->Wh = lstm_calloc(nh); L->mWh = lstm_calloc(nh); L->vWh = lstm_calloc(nh); L->gWh = lstm_calloc(nh);
    L->WhT = lstm_calloc(nh);
    L->b = lstm_calloc(H4); L->mb = lstm_calloc(H4); L->vb = lstm_calloc(H4); L->gb = lstm_calloc(H4);
    L->Wy = lstm_calloc(ny); L->mWy = lstm_calloc(ny); L->vWy = lstm_calloc(ny); L->gWy = lstm_calloc(ny);
    L->WyT = lstm_calloc(ny);
    L->by = lstm_calloc(256); L->mby = lstm_calloc(256); L->vby = lstm_calloc(256); L->gby = lstm_calloc(256);
    L->h_hist = lstm_calloc((size_t)(T + 1) * H);
    L->c_hist = lstm_calloc((size_t)(T + 1) * H);
    L->f_hist = lstm_calloc((size_t)T * H);
    L->i_hist = lstm_calloc((size_t)T * H);
    L->g_hist = lstm_calloc((size_t)T * H);
    L->o_hist = lstm_calloc((size_t)T * H);
    L->tc_hist = lstm_calloc((size_t)T * H);
    L->p_hist = lstm_calloc((size_t)T * 256);
    L->dh_next = lstm_calloc(H); L->dc_next = lstm_calloc(H);
    L->dgates = lstm_calloc(H4); L->dh_tmp = lstm_calloc(H);
    L->ev = lstm_calloc(256);
    uint64_t rng = seed;
    float sc = 1.0f / sqrtf((float)H);
    for (size_t i = 0; i < nx; i++) L->Wx[i] = lstm_rand(&rng) * sc * 0.5f;
    for (size_t i = 0; i < nh; i++) L->Wh[i] = lstm_rand(&rng) * sc * 0.5f;
    for (int i = 0; i < H; i++) L->b[i] = 1.0f;
    for (size_t i = 0; i < ny; i++) L->Wy[i] = lstm_rand(&rng) * sc * 0.25f;
    rnn_sync(L);
}
static void rnn_free(Rnn *L) {
    free(L->Wx); free(L->mWx); free(L->vWx); free(L->gWx);
    free(L->Wh); free(L->mWh); free(L->vWh); free(L->gWh); free(L->WhT);
    free(L->b); free(L->mb); free(L->vb); free(L->gb);
    free(L->Wy); free(L->mWy); free(L->vWy); free(L->gWy); free(L->WyT);
    free(L->by); free(L->mby); free(L->vby); free(L->gby);
    free(L->h_hist); free(L->c_hist); free(L->f_hist); free(L->i_hist);
    free(L->g_hist); free(L->o_hist); free(L->tc_hist); free(L->p_hist);
    free(L->dh_next); free(L->dc_next); free(L->dgates); free(L->dh_tmp); free(L->ev);
}
static void rnn_forward(Rnn *L, int x) {
    const int H = L->H, t = L->t, H4 = 4 * H;
    L->x_hist[t] = (uint16_t)x;
    const float *RESTRICT h_prev = L->h_hist + (size_t)t * H;
    const float *RESTRICT c_prev = L->c_hist + (size_t)t * H;
    float *RESTRICT h_cur = L->h_hist + (size_t)(t + 1) * H;
    float *RESTRICT c_cur = L->c_hist + (size_t)(t + 1) * H;
    float *RESTRICT fg = L->f_hist + (size_t)t * H, *RESTRICT ig = L->i_hist + (size_t)t * H;
    float *RESTRICT gg = L->g_hist + (size_t)t * H, *RESTRICT og = L->o_hist + (size_t)t * H;
    float *RESTRICT tc = L->tc_hist + (size_t)t * H, *RESTRICT pr = L->p_hist + (size_t)t * 256;
    float *RESTRICT a = L->dgates;
    const float *RESTRICT wx = L->Wx + (size_t)x * H4;
    const float *RESTRICT bb = L->b;
    for (int j = 0; j < H4; j++) a[j] = bb[j] + wx[j];
    for (int k = 0; k < H; k++) {
        const float hk = h_prev[k];
        const float *RESTRICT wh = L->Wh + (size_t)k * H4;
        for (int j = 0; j < H4; j++) a[j] += hk * wh[j];
    }
    const float *RESTRICT a1 = a + H, *RESTRICT a2 = a + 2 * H, *RESTRICT a3 = a + 3 * H;
    for (int j = 0; j < H; j++) fg[j] = lstm_sigmoid(a[j]);
    for (int j = 0; j < H; j++) ig[j] = lstm_sigmoid(a1[j]);
    for (int j = 0; j < H; j++) gg[j] = lstm_tanh(a2[j]);
    for (int j = 0; j < H; j++) og[j] = lstm_sigmoid(a3[j]);
    for (int j = 0; j < H; j++) c_cur[j] = fg[j] * c_prev[j] + ig[j] * gg[j];
    for (int j = 0; j < H; j++) tc[j] = lstm_tanh(c_cur[j]);
    for (int j = 0; j < H; j++) h_cur[j] = og[j] * tc[j];
    const float *RESTRICT by = L->by;
    for (int v = 0; v < 256; v++) pr[v] = by[v];
    for (int j = 0; j < H; j++) {
        const float hj = h_cur[j];
        const float *RESTRICT wyt = L->WyT + (size_t)j * 256;
        for (int v = 0; v < 256; v++) pr[v] += wyt[v] * hj;
    }
    float maxv = -1e30f;
    for (int v = 0; v < 256; v++) if (pr[v] > maxv) maxv = pr[v];
    float *RESTRICT ev = L->ev;
    for (int v = 0; v < 256; v++) ev[v] = lstm_fexp(pr[v] - maxv);
    float z = 0.0f;
    for (int v = 0; v < 256; v++) z += ev[v];
    const float invz = 1.0f / z;
    float *RESTRICT tr = L->tree;
    for (int v = 0; v < 256; v++) { float p = ev[v] * invz; pr[v] = p; tr[256 + v] = p; }
    for (int i = 255; i >= 1; i--) tr[i] = tr[2 * i] + tr[2 * i + 1];
    L->tree_ok = 1;
}
static inline int rnn_predict_bit(const Rnn *L, int c0) {
    if (!L->tree_ok) return 2048;
    float tot = L->tree[c0];
    int p = 2048;
    if (tot > 1e-12f) {
        p = (int)(L->tree[2 * c0 + 1] / tot * 4096.0f + 0.5f);
        if (p < 1) p = 1;
        if (p > 4095) p = 4095;
    }
    return p;
}
static inline void adam_vec(float *RESTRICT w, float *RESTRICT m, float *RESTRICT v, float *RESTRICT g, size_t n,
                            float lr_t, float b1, float b2) {
    const float c1 = 1.0f - b1, c2 = 1.0f - b2;
    for (size_t i = 0; i < n; i++) {
        float gi = g[i];
        gi = gi > 5.0f ? 5.0f : (gi < -5.0f ? -5.0f : gi);
        float mi = b1 * m[i] + c1 * gi;
        float vi = b2 * v[i] + c2 * gi * gi;
        m[i] = mi; v[i] = vi;
        w[i] -= lr_t * mi / (sqrtf(vi) + 1e-6f);
        g[i] = 0.0f;
    }
}
static void rnn_bptt(Rnn *L) {
    const int H = L->H, H4 = 4 * H, T = L->T;
    float *RESTRICT dn = L->dh_next;
    float *RESTRICT dcn = L->dc_next;
    memset(dn, 0, (size_t)H * sizeof(float));
    memset(dcn, 0, (size_t)H * sizeof(float));
    for (int t = T - 1; t >= 0; t--) {
        const float *RESTRICT h_prev = L->h_hist + (size_t)t * H;
        const float *RESTRICT c_prev = L->c_hist + (size_t)t * H;
        const float *RESTRICT h_cur = L->h_hist + (size_t)(t + 1) * H;
        const float *RESTRICT fg = L->f_hist + (size_t)t * H, *RESTRICT ig = L->i_hist + (size_t)t * H;
        const float *RESTRICT gg = L->g_hist + (size_t)t * H, *RESTRICT og = L->o_hist + (size_t)t * H;
        const float *RESTRICT tc = L->tc_hist + (size_t)t * H, *RESTRICT pr = L->p_hist + (size_t)t * 256;
        const int y = L->y_hist[t], x = L->x_hist[t];
        float *RESTRICT dh = L->dh_tmp;
        for (int j = 0; j < H; j++) dh[j] = dn[j];
        float *RESTRICT gby = L->gby;
        for (int v = 0; v < 256; v++) {
            const float dp = pr[v] - (v == y ? 1.0f : 0.0f);
            gby[v] += dp;
            float *RESTRICT gwy = L->gWy + (size_t)v * H;
            const float *RESTRICT wy = L->Wy + (size_t)v * H;
            for (int j = 0; j < H; j++) gwy[j] += dp * h_cur[j];
            for (int j = 0; j < H; j++) dh[j] += dp * wy[j];
        }
        float *RESTRICT dg = L->dgates;
        for (int j = 0; j < H; j++) {
            float tcv = tc[j];
            float dc = dh[j] * og[j] * (1.0f - tcv * tcv) + dcn[j];
            dg[j] = dc * c_prev[j] * fg[j] * (1.0f - fg[j]);
            dg[H + j] = dc * gg[j] * ig[j] * (1.0f - ig[j]);
            dg[2 * H + j] = dc * ig[j] * (1.0f - gg[j] * gg[j]);
            dg[3 * H + j] = dh[j] * tcv * og[j] * (1.0f - og[j]);
            dcn[j] = dc * fg[j];
        }
        float *RESTRICT gwx = L->gWx + (size_t)x * H4;
        float *RESTRICT gb = L->gb;
        for (int j = 0; j < H4; j++) { gb[j] += dg[j]; gwx[j] += dg[j]; }
        for (int k = 0; k < H; k++) {
            const float hk = h_prev[k];
            float *RESTRICT gwh = L->gWh + (size_t)k * H4;
            for (int j = 0; j < H4; j++) gwh[j] += hk * dg[j];
        }
        for (int k = 0; k < H; k++) dn[k] = 0.0f;
        for (int j = 0; j < H4; j++) {
            const float dgj = dg[j];
            const float *RESTRICT wht = L->WhT + (size_t)j * H;
            for (int k = 0; k < H; k++) dn[k] += wht[k] * dgj;
        }
    }
    L->step++;
    const float b1 = 0.9f, b2 = 0.999f;
    if (L->step == 1) { L->b1t = 1.0f; L->b2t = 1.0f; }
    L->b1t *= b1;
    L->b2t *= b2;
    float lr_t = L->lr * sqrtf(1.0f - L->b2t) / (1.0f - L->b1t);
    if (L->sparse_x) {
        for (int t = 0; t < T; t++) {
            uint16_t tok = L->x_hist[t];
            int dup = 0;
            for (int p = 0; p < t; p++) if (L->x_hist[p] == tok) { dup = 1; break; }
            if (dup) continue;
            size_t off = (size_t)tok * H4;
            adam_vec(L->Wx + off, L->mWx + off, L->vWx + off, L->gWx + off, (size_t)H4, lr_t, b1, b2);
        }
    } else {
        adam_vec(L->Wx, L->mWx, L->vWx, L->gWx, (size_t)L->V * H4, lr_t, b1, b2);
    }
    adam_vec(L->Wh, L->mWh, L->vWh, L->gWh, (size_t)H * H4, lr_t, b1, b2);
    adam_vec(L->b, L->mb, L->vb, L->gb, (size_t)H4, lr_t, b1, b2);
    adam_vec(L->Wy, L->mWy, L->vWy, L->gWy, (size_t)256 * H, lr_t, b1, b2);
    adam_vec(L->by, L->mby, L->vby, L->gby, 256, lr_t, b1, b2);
    rnn_sync(L);
    memcpy(L->h_hist, L->h_hist + (size_t)T * H, (size_t)H * sizeof(float));
    memcpy(L->c_hist, L->c_hist + (size_t)T * H, (size_t)H * sizeof(float));
    L->t = 0;
}
static void lstm_init(LSTM *L, float lr, int H_cells, int T) {
    rnn_init(L, lr, H_cells, 256, T, 0, 0x123456789ABCDEFULL);
    rnn_forward(L, 0);
}
static void lstm_update_byte(LSTM *L, uint8_t byte_actual) {
    L->y_hist[L->t] = byte_actual;
    L->t++;
    if (L->t == L->T) rnn_bptt(L);
    rnn_forward(L, byte_actual);
}
static void wlstm_init(WLSTM *L, float lr, int H_cells, int V) {
    rnn_init(L, lr, H_cells, V, WLSTM_T, 1, 0x9E3779B97F4A7C15ULL);
}
static void wlstm_train_byte(WLSTM *L, uint8_t target_byte) {
    L->y_hist[L->t] = target_byte;
    L->t++;
    if (L->t == L->T) rnn_bptt(L);
}
typedef struct {
    uint8_t title[256];
    int tlen, tstate, tpos, tmatch;
    uint8_t link[128];
    int llen, lstate, lpos, lmatch;
    int nl_spaces, saw_page;
    uint8_t prev1;
    int active_src, active_mlen;
    uint8_t pred_byte;
    int prob[2][8];
} StructModel;
static void sm_init(StructModel *S) {
    memset(S, 0, sizeof(*S));
    for (int s = 0; s < 2; s++)
        for (int k = 0; k < 8; k++)
            S->prob[s][k] = 2800 + k * 140;
}
static inline int sm_predict_bit(const StructModel *S, int c0) {
    if (!S->active_src) return 2048;
    int len = 31 - __builtin_clz((unsigned)c0);
    unsigned pref = ((unsigned)S->pred_byte >> (8 - len)) | (1u << len);
    if ((int)pref != c0) return 2048;
    int bit = (S->pred_byte >> (7 - len)) & 1;
    int m = S->active_mlen;
    if (m > 7) m = 7;
    int p = S->prob[S->active_src - 1][m];
    return bit ? p : (4096 - p);
}
static void sm_update_byte(StructModel *S, uint8_t c, int fft, int ffl) {
    if (S->active_src) {
        int m = S->active_mlen;
        if (m > 7) m = 7;
        int *pr = &S->prob[S->active_src - 1][m];
        for (int b = 7; b >= 0; b--) {
            int pb = (S->pred_byte >> b) & 1;
            int cb = (c >> b) & 1;
            int target = (pb == cb) ? 4095 : 1;
            *pr += (target - *pr) >> 4;
            if (pb != cb) break;
        }
    }
    if (fft >= 0 || ffl) {
        S->nl_spaces = -1;
        S->saw_page = 0;
        S->tmatch = 0;
        S->tstate = 0;
        if (fft == FT_TITLE) { S->tstate = 2; S->tlen = 0; }
        if (fft >= 0 && fft <= FT_ENDNL) { S->lstate = 0; S->lmatch = 0; }
        else if (fft >= FT_DC) { S->lstate = 0; S->lmatch = 0; }
        else if (fft >= 0 && S->lstate == 2) S->lmatch = 0;
        goto sm_prediccion;
    }
    if (c == '\n') {
        S->nl_spaces = 0;
        if (S->tstate == 2) S->tstate = 0;
        if (S->lstate) { S->lstate = 0; S->lmatch = 0; }
    } else if (c == ' ' && S->nl_spaces >= 0) {
        S->nl_spaces++;
    } else {
        if (c == '<' && S->nl_spaces == 2) S->saw_page = 1;
        else if (c == '<' && S->nl_spaces == 4 && S->saw_page) { S->tstate = 1; S->saw_page = 0; }
        else if (S->nl_spaces >= 0 && c != '<') S->saw_page = 0;
        S->nl_spaces = -1;
    }
    if (S->tstate == 1) {
        if (c == '>') { S->tstate = 2; S->tlen = 0; S->tmatch = 0; }
    } else if (S->tstate == 2) {
        if (c == '<') { S->tstate = 0; }
        else if (S->tlen < 255) S->title[S->tlen++] = c;
    }
    if (S->tstate == 0 && S->tlen >= 3) {
        if (S->tmatch > 0 && S->tpos < S->tlen && S->title[S->tpos] == c) {
            S->tpos++;
            if (S->tmatch < 7) S->tmatch++;
        } else {
            S->tmatch = 0;
            for (int i = 0; i + 2 < S->tlen; i++) {
                if (S->title[i] == S->prev1 && S->title[i + 1] == c) {
                    S->tpos = i + 2;
                    S->tmatch = 2;
                    break;
                }
            }
        }
    } else {
        S->tmatch = 0;
    }
    if (S->prev1 == '[' && c == '[') {
        S->lstate = 1; S->llen = 0; S->lmatch = 0;
    } else if (S->lstate == 1) {
        if (c == '|') {
            S->lstate = 2; S->lpos = 0; S->lmatch = (S->llen > 0) ? 1 : 0;
        } else if (c == ']') {
            S->lstate = 0; S->lmatch = 0;
        } else if (S->llen < 127) {
            S->link[S->llen++] = c;
        }
    } else if (S->lstate == 2) {
        if (c == ']') {
            S->lstate = 0; S->lmatch = 0;
        } else if (S->lmatch > 0 && S->lpos < S->llen && S->link[S->lpos] == c) {
            S->lpos++;
            if (S->lmatch < 7) S->lmatch++;
        } else {
            S->lmatch = 0;
            for (int i = 0; i + 2 < S->llen; i++) {
                if (S->link[i] == S->prev1 && S->link[i + 1] == c) {
                    S->lpos = i + 2;
                    S->lmatch = 2;
                    break;
                }
            }
        }
    }
sm_prediccion:
    S->active_src = 0;
    if (S->lstate == 2 && S->lmatch > 0 && S->lpos < S->llen) {
        S->active_src = 1;
        S->active_mlen = S->lmatch;
        S->pred_byte = S->link[S->lpos];
    } else if (S->tstate == 0 && S->tmatch >= 2 && S->tpos < S->tlen) {
        S->active_src = 2;
        S->active_mlen = S->tmatch;
        S->pred_byte = S->title[S->tpos];
    }
    S->prev1 = c;
}
#define FEAT_WLSTM 8
#define FEAT_S2 16
#define FEAT_FF 64
#define NUM_DENS 16
#define NUM_MAXCAND 1024
#define NUM_SL 24
#define NUM_NH 8
#define YEAR_SPAN 60
#define YEAR_NB 13
#define NUM_CONF 5
#define NUM_SUB 4
#define NUM_CTX (8 * NUM_CONF * NUM_SUB * 8)
#define NUM_ASSOC 4096
#define NUM_KV (1 << 20)
#define NUM_SEQ (1 << 16)
#define NUM_RAT 4096
#define SEQ_MAX 512
#define NUM_COPY 8
#define NUM_TRI 4
#define TS_SHIFT 6
#define TS_NB (1u << (28 - TS_SHIFT))
enum { NH_P1, NH_P2, NH_KV, NH_COORD, NH_TS, NH_SEQ, NH_RAT, NH_YEAR };
typedef struct { U32 key; U8 conf; char val[NUM_SL]; } KVEnt;
typedef struct { U32 key; U8 conf; U64 last; } SeqEnt;
typedef struct { U32 key; U8 conf, dec, comma; U64 r; } RatEnt;
typedef struct {
    int n;
    char (*cs)[NUM_SL];
    U16 *w;
    int conf, sub, term;
    int nch;
    U8 ch[16];
    int chw[16];
    int act, ctx;
    U32 sm[NUM_CTX];
} NumHyp;
typedef struct {
    int on, rlen, pend, bad, dot, frac, ncomma;
    char raw[NUM_SL];
    U64 ival;
    U64 bpos;
    U64 tstart;
    U32 tok_key, tok_key2;
    int prevw;
    U64 pre;
    U32 tok_ctx;
    U32 dens[NUM_DENS], dlab[NUM_DENS];
    int dsc[NUM_DENS][2];
    int nden;
    U32 lab_v, lab_h;
    int lab_n;
    U32 assoc[NUM_ASSOC];
    U8 aconf[NUM_ASSOC];
    int last_d;
    KVEnt *kv;
    SeqEnt *seq;
    RatEnt *rat;
    U32 seq_hist[10];
    U64 px_q;
    int px_f, px_ok;
    U32 gap_h;
    int gap_n, gap_ok;
    int rat_slot;
    U32 rat_g;
    int tk_int[3], tk_q[3];
    int gap_q, tq;
    U64 tk_val[3], tk_st[3], tk_en[3];
    U32 tri_v[NUM_TRI];
    U64 tri_end[NUM_TRI];
    int ntri, tri_used;
    int dms_dec, dms_conf, copy_conf, coord_src;
    char copy[NUM_COPY][NUM_SL];
    int ncopy;
    U32 *ts_rid, *ts_tim;
    U64 *ts_bits;
    U64 last_int;
    U64 last_int_end;
    int ts_on, ts_len;
    char ts_raw[NUM_SL];
    U32 ts_R, ts_ctx;
    U8 ts_ok[NUM_ASSOC];
    U32 year_last;
    U64 year_pos;
    U32 year_hist[YEAR_NB];
    NumHyp h[NUM_NH];
    int state, mask;
} NumModel;
static const U32 num_cap[2] = {700, 7000};
static int num_info(U32 den, int d) {
    U64 m = d == 0 ? 1000 : 10000;
    if (den >= m) return 0;
    U64 x = (m << 16) / den;
    int lg = 0;
    while (x >= (2ULL << 16)) { x >>= 1; lg += 16; }
    static const U32 pw[16] = {65536, 68438, 71468, 74632, 77936, 81386, 84990, 88752,
                               92682, 96785, 101070, 105545, 110218, 115098, 120194, 125515};
    int f = 0;
    while (f < 15 && x >= pw[f + 1]) f++;
    return lg + f;
}
static void num_fmt(U64 k, U64 den, int d, char *out) {
    U64 p10 = d == 1 ? 10 : 100;
    U64 num = k * 100 * p10;
    U64 q = num / den, r = num % den;
    if (2 * r > den || (2 * r == den && (q & 1))) q++;
    U64 ip = q / p10, fp = q % p10;
    char t[24];
    int n = 0, L = 0;
    do { t[n++] = (char)('0' + ip % 10); ip /= 10; } while (ip && n < 20);
    while (n && L < 4) out[L++] = t[--n];
    out[L++] = '.';
    if (d == 2) { out[L++] = (char)('0' + fp / 10); out[L++] = (char)('0' + fp % 10); }
    else out[L++] = (char)('0' + fp);
    out[L] = 0;
}
static void num_fmt_fix(U64 q, int dec, char *out) {
    char t[24];
    int n = 0, L = 0;
    for (int i = 0; i < dec; i++) { t[n++] = (char)('0' + q % 10); q /= 10; }
    if (dec > 0) t[n++] = '.';
    do { t[n++] = (char)('0' + q % 10); q /= 10; } while (q && n < 22);
    while (n && L < NUM_SL - 1) out[L++] = t[--n];
    out[L] = 0;
}
static U64 p10u(int e) { U64 p = 1; while (e-- > 0) p *= 10; return p; }
static void num_fmt_grp(U64 q, int dec, int comma, char *out) {
    char t[40];
    int n = 0, L = 0;
    for (int i = 0; i < dec; i++) { t[n++] = (char)('0' + q % 10); q /= 10; }
    if (dec > 0) t[n++] = '.';
    int g = 0;
    do {
        if (comma && g == 3) { t[n++] = ','; g = 0; }
        t[n++] = (char)('0' + q % 10); q /= 10; g++;
    } while (q && n < 36);
    if (n > NUM_SL - 1) { out[0] = 0; return; }
    while (n) out[L++] = t[--n];
    out[L] = 0;
}
static int64_t days_from_civil(int64_t y, int m, int d) {
    y -= m <= 2;
    int64_t era = (y >= 0 ? y : y - 399) / 400;
    int64_t yoe = y - era * 400;
    int64_t doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
    int64_t doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return era * 146097 + doe - 719468;
}
static void civil_from_days(int64_t z, int *yy, int *mm, int *dd) {
    z += 719468;
    int64_t era = (z >= 0 ? z : z - 146096) / 146097;
    int64_t doe = z - era * 146097;
    int64_t yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    int64_t y = yoe + era * 400;
    int64_t doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    int64_t mp = (5 * doy + 2) / 153;
    int d = (int)(doy - (153 * mp + 2) / 5 + 1);
    int m = (int)(mp < 10 ? mp + 3 : mp - 9);
    *yy = (int)(y + (m <= 2));
    *mm = m;
    *dd = d;
}
static void ts_fmt(int64_t t, U32 g, char *out) {
    int64_t days = t / 86400, sec = t % 86400;
    int y, m, d;
    civil_from_days(days, &y, &m, &d);
    int h = (int)(sec / 3600), mi = (int)(sec / 60 % 60), s = (int)(sec % 60);
    if (y < 0) y = 0;
    if (y > 9999) y = 9999;
    int L = 0;
    out[L++] = (char)('0' + y / 1000); out[L++] = (char)('0' + y / 100 % 10);
    out[L++] = (char)('0' + y / 10 % 10); out[L++] = (char)('0' + y % 10);
    out[L++] = '-'; out[L++] = (char)('0' + m / 10); out[L++] = (char)('0' + m % 10);
    out[L++] = '-'; out[L++] = (char)('0' + d / 10); out[L++] = (char)('0' + d % 10);
    if (g < 86400) { out[L++] = 'T'; out[L++] = (char)('0' + h / 10); out[L++] = (char)('0' + h % 10); }
    if (g < 3600) { out[L++] = ':'; out[L++] = (char)('0' + mi / 10); out[L++] = (char)('0' + mi % 10); }
    if (g < 60) { out[L++] = ':'; out[L++] = (char)('0' + s / 10); out[L++] = (char)('0' + s % 10); }
    out[L] = 0;
}
static const char ts_form[] = "dddd-dd-ddTdd:dd:dd";
static int ts_parse(const char *s, int64_t *t) {
    for (int i = 0; i < 19; i++) {
        if (ts_form[i] == 'd') { if (s[i] < '0' || s[i] > '9') return 0; }
        else if (s[i] != ts_form[i]) return 0;
    }
#define D2(i) ((s[i] - '0') * 10 + (s[(i) + 1] - '0'))
    int y = (s[0] - '0') * 1000 + (s[1] - '0') * 100 + D2(2);
    int m = D2(5), d = D2(8), h = D2(11), mi = D2(14), se = D2(17);
#undef D2
    if (m < 1 || m > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return 0;
    *t = days_from_civil(y, m, d) * 86400 + h * 3600 + mi * 60 + se;
    return 1;
}
static int ts_prev_bucket(const NumModel *M, U32 b) {
    U32 wi = b >> 6;
    U64 w = M->ts_bits[wi] & ((b & 63) == 63 ? ~0ULL : ((2ULL << (b & 63)) - 1));
    for (int k = 0; k < 4096; k++) {
        if (w) return (int)(wi * 64 + (U32)(63 - __builtin_clzll(w)));
        if (wi == 0) return -1;
        wi--;
        w = M->ts_bits[wi];
    }
    return -1;
}
static int ts_next_bucket(const NumModel *M, U32 b) {
    U32 wi = b >> 6;
    if (wi >= TS_NB / 64) return -1;
    U64 w = M->ts_bits[wi] & (~0ULL << (b & 63));
    for (int k = 0; k < 4096; k++) {
        if (w) return (int)(wi * 64 + (U32)__builtin_ctzll(w));
        wi++;
        if (wi >= TS_NB / 64) return -1;
        w = M->ts_bits[wi];
    }
    return -1;
}
static void ts_insert(NumModel *M, U32 R, int64_t t) {
    if (R >= (1u << 28) || t < 0 || t > 4000000000LL) return;
    U32 b = R >> TS_SHIFT;
    M->ts_bits[b >> 6] |= 1ULL << (b & 63);
    M->ts_rid[b] = R;
    M->ts_tim[b] = (U32)t;
}
static int ts_predict(const NumModel *M, U32 R, int64_t *tc, int64_t *W) {
    if (R >= (1u << 28)) return 0;
    U32 b = R >> TS_SHIFT;
    int pb = -1, nb = -1;
    if ((M->ts_bits[b >> 6] >> (b & 63)) & 1) {
        if (M->ts_rid[b] <= R) pb = (int)b; else nb = (int)b;
    }
    if (pb < 0 && b > 0) pb = ts_prev_bucket(M, b - 1);
    if (nb < 0 && b + 1 < TS_NB) nb = ts_next_bucket(M, b + 1);
    if (pb < 0 || nb < 0) return 0;
    U32 r1 = M->ts_rid[pb], r2 = M->ts_rid[nb];
    int64_t t1 = M->ts_tim[pb], t2 = M->ts_tim[nb];
    if (r2 <= r1) return 0;
    if (t2 >= t1) {
        *tc = t1 + ((t2 - t1) * (int64_t)(R - r1)) / (int64_t)(r2 - r1);
        *W = (t2 - t1) + 16;
        if (*W <= 64) return 4;
        if (*W <= 900) return 3;
        if (*W <= 86400) return 2;
        return 1;
    }
    *tc = (t1 + t2) / 2;
    *W = (t1 - t2) / 2 + 16;
    return 1;
}
static void num_init(NumModel *M) {
    memset(M, 0, sizeof(*M));
    M->last_d = 3;
    M->dms_dec = 6;
    M->tri_used = -1;
    for (int k = 0; k < NUM_NH; k++) {
        NumHyp *H = &M->h[k];
        H->cs = (char (*)[NUM_SL])malloc(sizeof(char[NUM_SL]) * NUM_MAXCAND);
        H->w = (U16 *)malloc(sizeof(U16) * NUM_MAXCAND);
        if (!H->cs || !H->w) { fprintf(stderr, "Sin memoria (modelo numerico)\n"); exit(1); }
        for (int i = 0; i < NUM_CTX; i++) H->sm[i] = SLOT_INIT;
    }
    M->h[NH_P1].term = M->h[NH_P2].term = '%';
    M->kv = (KVEnt *)calloc(NUM_KV, sizeof(KVEnt));
    M->seq = (SeqEnt *)calloc(NUM_SEQ, sizeof(SeqEnt));
    M->rat = (RatEnt *)calloc(NUM_RAT, sizeof(RatEnt));
    for (int i = 0; i < 10; i++) M->seq_hist[i] = 64;
    for (int i = 0; i < YEAR_NB; i++) M->year_hist[i] = 256;
    M->rat_slot = -1;
    M->ts_rid = (U32 *)calloc(TS_NB, sizeof(U32));
    M->ts_tim = (U32 *)calloc(TS_NB, sizeof(U32));
    M->ts_bits = (U64 *)calloc(TS_NB / 64, sizeof(U64));
    if (!M->kv || !M->seq || !M->rat || !M->ts_rid || !M->ts_tim || !M->ts_bits) {
        fprintf(stderr, "Sin memoria (modelo numerico)\n");
        exit(1);
    }
}
static void num_free(NumModel *M) {
    for (int k = 0; k < NUM_NH; k++) { free(M->h[k].cs); free(M->h[k].w); }
    free(M->kv); free(M->seq); free(M->rat);
    free(M->ts_rid); free(M->ts_tim); free(M->ts_bits);
}
static void num_drop(NumModel *M, int at) {
    for (int i = at; i < M->nden - 1; i++) {
        M->dens[i] = M->dens[i + 1];
        M->dlab[i] = M->dlab[i + 1];
        M->dsc[i][0] = M->dsc[i + 1][0];
        M->dsc[i][1] = M->dsc[i + 1][1];
    }
    M->nden--;
}
static void num_push_den(NumModel *M, U64 v) {
    if (v < 2 || v > 100000000ULL) return;
    int s0 = 0, s1 = 0;
    for (int i = 0; i < M->nden; i++)
        if (M->dens[i] == v) { s0 = M->dsc[i][0]; s1 = M->dsc[i][1]; num_drop(M, i); break; }
    if (M->nden == NUM_DENS) num_drop(M, 0);
    M->dens[M->nden] = (U32)v;
    M->dlab[M->nden] = 0;
    M->dsc[M->nden][0] = s0;
    M->dsc[M->nden][1] = s1;
    M->nden++;
    M->lab_v = (U32)v;
    M->lab_h = 0;
    M->lab_n = 0;
}
static void num_lab_feed(NumModel *M, int c, int dig) {
    if (!M->lab_v) return;
    if (!dig) { M->lab_h = (M->lab_h + (U32)c + 1) * 0x2F0F1D3u; M->lab_n++; }
    if (dig || M->lab_n >= 6) {
        U32 h = M->lab_h | 1u;
        for (int i = 0; i < M->nden; i++)
            if (M->dens[i] == M->lab_v) M->dlab[i] = h;
        M->lab_v = 0;
    }
}
static int num_explains(const char *s, int len, U64 den, U64 q, int d) {
    U64 p10 = d == 0 ? 10 : 100;
    U64 k0 = (q * den) / (100 * p10);
    for (U64 k = k0 > 0 ? k0 - 1 : 0; k <= k0 + 1 && k <= den; k++) {
        char b[8];
        num_fmt(k, den, d + 1, b);
        if (strlen(b) == (size_t)len && memcmp(b, s, (size_t)len) == 0) return 1;
    }
    return 0;
}
static void num_score(NumModel *M) {
    if (!M->dot || M->ncomma || (M->frac != 1 && M->frac != 2)) return;
    int d = M->frac - 1;
    U64 q = 0;
    for (int i = 0; i < M->rlen; i++)
        if (M->raw[i] != '.') q = q * 10 + (U64)(M->raw[i] - '0');
    if (q > (d == 0 ? 1000u : 10000u)) return;
    int best = -1, binfo = 0;
    for (int i = 0; i < M->nden; i++) {
        int inf = num_info(M->dens[i], d);
        if (num_explains(M->raw, M->rlen, M->dens[i], q, d)) {
            M->dsc[i][d] += inf;
            if (M->dsc[i][d] > 4096) M->dsc[i][d] = 4096;
            if (M->dlab[i] && inf > binfo) { binfo = inf; best = i; }
        } else {
            M->dsc[i][d] = 0;
        }
    }
    U32 a = M->tok_ctx & (NUM_ASSOC - 1);
    if (M->assoc[a]) {
        int ai = -1;
        for (int i = M->nden - 1; i >= 0; i--)
            if (M->dlab[i] == M->assoc[a]) { ai = i; break; }
        if (ai >= 0 && num_info(M->dens[ai], d) > 0 && num_explains(M->raw, M->rlen, M->dens[ai], q, d)) {
            if (M->aconf[a] < 7) M->aconf[a]++;
        } else if (M->aconf[a] >= 2) {
            M->aconf[a] -= 2;
        } else {
            M->assoc[a] = 0;
            M->aconf[a] = 0;
        }
    } else if (best >= 0 && binfo >= 32) {
        M->assoc[a] = M->dlab[best];
        M->aconf[a] = 1;
    }
}
static void pct_gen(NumModel *M, NumHyp *H, U64 den, int d) {
    int c = M->raw[0] - '0';
    U64 iv[3][2];
    int ni = 0;
    if (c == 0) { iv[ni][0] = 0; iv[ni][1] = 1; ni++; }
    else {
        iv[ni][0] = (U64)c; iv[ni][1] = (U64)c + 1; ni++;
        iv[ni][0] = (U64)c * 10; iv[ni][1] = (U64)c * 10 + 10; ni++;
        if (c == 1) { iv[ni][0] = 100; iv[ni][1] = 101; ni++; }
    }
    int n = 0;
    for (int t = 0; t < ni; t++) {
        U64 kmin = iv[t][0] * den / 100, kmax = iv[t][1] * den / 100 + 1;
        kmin = kmin > 0 ? kmin - 1 : 0;
        if (kmax > den) kmax = den;
        for (U64 k = kmin; k <= kmax && n < NUM_MAXCAND; k++) {
            char b[8];
            num_fmt(k, den, d + 1, b);
            if (b[0] != M->raw[0]) continue;
            if (n && strcmp(H->cs[n - 1], b) == 0) continue;
            memcpy(H->cs[n], b, 8);
            H->w[n] = 1;
            n++;
        }
    }
    H->n = n;
}
static void pct_start(NumModel *M) {
    U32 a = M->tok_ctx & (NUM_ASSOC - 1);
    int ai = -1;
    if (M->assoc[a] && M->aconf[a] >= 2)
        for (int i = M->nden - 1; i >= 0; i--)
            if (M->dlab[i] == M->assoc[a]) { ai = i; break; }
    for (int d = 0; d < 2; d++) {
        NumHyp *H = &M->h[NH_P1 + d];
        H->n = 0;
        H->sub = M->last_d == 3 ? 2 : (M->last_d == d + 1);
        int best = -1;
        if (ai >= 0) {
            if (M->dens[ai] <= num_cap[d]) { best = ai; H->conf = 3 + (M->aconf[a] >= 5); }
        } else {
            int bs = 0;
            for (int i = 0; i < M->nden; i++)
                if (M->dsc[i][d] > 0 && M->dens[i] <= num_cap[d] && M->dsc[i][d] >= bs) { bs = M->dsc[i][d]; best = i; }
            if (best >= 0) H->conf = bs < 48 ? 0 : bs < 128 ? 1 : 2;
        }
        if (best >= 0) pct_gen(M, H, M->dens[best], d);
    }
}
static void kv_start(NumModel *M) {
    NumHyp *H = &M->h[NH_KV];
    H->n = 0;
    KVEnt *e = &M->kv[M->tok_key & (NUM_KV - 1)];
    if (e->key == M->tok_key && e->val[0] == M->raw[0]) {
        memcpy(H->cs[0], e->val, NUM_SL);
        H->w[0] = 1;
        H->n = 1;
        H->conf = e->conf + (e->conf == 3 && strlen(e->val) >= 5);
        H->sub = 0;
    }
}
static void kv_end(NumModel *M) {
    KVEnt *e = &M->kv[M->tok_key & (NUM_KV - 1)];
    if (e->key == M->tok_key) {
        if (strcmp(e->val, M->raw) == 0) { if (e->conf < 3) e->conf++; }
        else if (e->conf > 0) e->conf--;
        else memcpy(e->val, M->raw, NUM_SL);
    } else if (e->conf > 0) {
        e->conf--;
    } else {
        e->key = M->tok_key;
        memcpy(e->val, M->raw, NUM_SL);
        e->conf = 0;
    }
}
static int ilog2u(U64 x) { int b = 0; while (x > 1) { x >>= 1; b++; } return b; }
static void seq_start(NumModel *M) {
    NumHyp *H = &M->h[NH_SEQ];
    H->n = 0;
    SeqEnt *e = &M->seq[M->tok_key2 & (NUM_SEQ - 1)];
    if (e->key != M->tok_key2 || e->conf < 3 || e->last > 1000000000000ULL) return;
    int n = 0;
    for (U64 d = 1; d <= SEQ_MAX && n < NUM_MAXCAND; d++) {
        num_fmt_grp(e->last + d, 0, 0, H->cs[n]);
        if (H->cs[n][0] != M->raw[0]) continue;
        int b = ilog2u(d);
        U32 w = (M->seq_hist[b] << 4) >> b;
        H->w[n] = (U16)(w < 1 ? 1 : w > 60000 ? 60000 : w);
        n++;
    }
    H->n = n;
    H->conf = e->conf >= 7 ? 3 : e->conf >= 5 ? 2 : e->conf >= 4 ? 1 : 0;
    H->sub = 0;
}
static void seq_end(NumModel *M) {
    if (M->dot || M->ncomma) return;
    SeqEnt *e = &M->seq[M->tok_key2 & (NUM_SEQ - 1)];
    if (e->key == M->tok_key2) {
        if (M->ival > e->last && M->ival - e->last <= SEQ_MAX) {
            if (e->conf < 7) e->conf++;
            int b = ilog2u(M->ival - e->last);
            M->seq_hist[b] += 32;
            U32 sum = 0;
            for (int i = 0; i < 10; i++) sum += M->seq_hist[i];
            if (sum > 60000) for (int i = 0; i < 10; i++) M->seq_hist[i] = (M->seq_hist[i] + 1) / 2;
        } else if (e->conf > 0) {
            e->conf--;
        }
        e->last = M->ival;
    } else if (e->conf > 0) {
        e->conf--;
    } else {
        e->key = M->tok_key2;
        e->last = M->ival;
        e->conf = 0;
    }
}
static void rat_range(U64 q, int f, U64 r, int dy, U64 *C, U64 *Hw) {
    unsigned __int128 num = (unsigned __int128)q * r * p10u(dy);
    unsigned __int128 den = (unsigned __int128)p10u(f) << 24;
    unsigned __int128 c = (num + den / 2) / den;
    U64 cc = c > (unsigned __int128)4000000000000000000ULL ? 4000000000000000000ULL : (U64)c;
    unsigned __int128 hx = ((unsigned __int128)r * p10u(dy)) / (((unsigned __int128)p10u(f) << 25));
    *C = cc;
    *Hw = cc / 256 + (U64)(hx > 1000000 ? 1000000 : hx) + 1;
}
static void rat_start(NumModel *M) {
    NumHyp *H = &M->h[NH_RAT];
    H->n = 0;
    M->rat_slot = -1;
    if (!M->px_ok || !M->gap_ok || M->gap_n == 0) return;
    U32 g = (M->gap_h ^ (M->gap_h >> 15)) | 1u;
    M->rat_g = g;
    M->rat_slot = (int)(g & (NUM_RAT - 1));
    RatEnt *e = &M->rat[M->rat_slot];
    if (e->key != g || e->conf < 2 || e->dec > 6) return;
    U64 C, Hw;
    rat_range(M->px_q, M->px_f, e->r, e->dec, &C, &Hw);
    if (Hw > 500) return;
    U64 lo = C > Hw ? C - Hw : 0, hi = C + Hw;
    int n = 0;
    for (U64 v = lo; v <= hi && n < NUM_MAXCAND; v++) {
        num_fmt_grp(v, e->dec, e->comma && v / p10u(e->dec) >= 1000, H->cs[n]);
        if (H->cs[n][0] != M->raw[0]) continue;
        U64 dist = v > C ? v - C : C - v;
        H->w[n] = (U16)(1 + ((Hw + 1 - (dist > Hw ? Hw : dist)) * 1000) / (Hw + 1));
        n++;
    }
    H->n = n;
    H->conf = e->conf >= 7 ? 4 : e->conf >= 6 ? 3 : e->conf >= 4 ? 2 : 1;
    H->sub = 0;
}
static void rat_end(NumModel *M, U64 q, int f) {
    if (M->rat_slot < 0) return;
    RatEnt *e = &M->rat[M->rat_slot];
    if (!M->px_q || f > 6) return;
    unsigned __int128 num = ((unsigned __int128)q * p10u(M->px_f)) << 24;
    unsigned __int128 den = (unsigned __int128)M->px_q * p10u(f);
    unsigned __int128 ro = num / den;
    if (ro == 0 || ro > ((unsigned __int128)1 << 50)) return;
    U64 robs = (U64)ro;
    int comma = M->ncomma > 0;
    if (e->key == M->rat_g) {
        U64 C, Hw;
        rat_range(M->px_q, M->px_f, e->r, f, &C, &Hw);
        U64 dist = q > C ? q - C : C - q;
        if (dist <= Hw && f == e->dec) {
            if (e->conf < 7) e->conf++;
            if (robs > e->r) e->r += (robs - e->r) / 8; else e->r -= (e->r - robs) / 8;
        } else if (e->conf > 0) {
            e->conf--;
        } else {
            e->r = robs;
            e->dec = (U8)f;
        }
        if (q / p10u(f) >= 1000) e->comma = (U8)comma;
    } else if (e->conf > 0) {
        e->conf--;
    } else {
        e->key = M->rat_g;
        e->r = robs;
        e->dec = (U8)f;
        e->comma = 1;
        if (q / p10u(f) >= 1000) e->comma = (U8)comma;
        e->conf = 0;
    }
}
static int year_bucket(int d) {
    int a = d < 0 ? -d : d;
    if (a == 0) return 0;
    int b = a == 1 ? 0 : a <= 3 ? 1 : a <= 7 ? 2 : a <= 15 ? 3 : a <= 31 ? 4 : 5;
    return 1 + 2 * b + (d < 0);
}
static const int year_bsize[YEAR_NB] = {1, 1, 1, 2, 2, 4, 4, 8, 8, 16, 16, 29, 29};
static void year_start(NumModel *M) {
    NumHyp *H = &M->h[NH_YEAR];
    H->n = 0;
    if (!M->year_last || M->bpos - M->year_pos > 30000) return;
    if (M->raw[0] != '1' && M->raw[0] != '2') return;
    int n = 0;
    for (int d = -YEAR_SPAN; d <= YEAR_SPAN; d++) {
        int y = (int)M->year_last + d;
        if (y < 1000 || y > 2099) continue;
        char b[8];
        b[0] = (char)('0' + y / 1000); b[1] = (char)('0' + y / 100 % 10);
        b[2] = (char)('0' + y / 10 % 10); b[3] = (char)('0' + y % 10); b[4] = 0;
        if (b[0] != M->raw[0]) continue;
        int k = year_bucket(d);
        U32 w = (M->year_hist[k] * 4) / (U32)year_bsize[k];
        memcpy(H->cs[n], b, 5);
        H->w[n] = (U16)(w < 1 ? 1 : w > 60000 ? 60000 : w);
        n++;
    }
    H->n = n;
    U64 dist = M->bpos - M->year_pos;
    H->conf = dist < 200 ? 4 : dist < 1000 ? 3 : dist < 4000 ? 2 : dist < 12000 ? 1 : 0;
    H->sub = 0;
}
static void year_end(NumModel *M) {
    if (M->dot || M->ncomma || M->rlen != 4) return;
    U32 y = (U32)M->ival;
    if (y < 1000 || y > 2099) return;
    if (M->year_last && M->bpos - M->year_pos <= 30000) {
        int d = (int)y - (int)M->year_last;
        if (d >= -YEAR_SPAN && d <= YEAR_SPAN) {
            M->year_hist[year_bucket(d)] += 64;
            U32 sum = 0;
            for (int i = 0; i < YEAR_NB; i++) sum += M->year_hist[i];
            if (sum > 60000) for (int i = 0; i < YEAR_NB; i++) M->year_hist[i] = (M->year_hist[i] + 1) / 2;
        }
    }
    M->year_last = y;
    M->year_pos = M->bpos;
}
static void gap_feed(NumModel *M, int c, int dig) {
    if (!M->gap_ok) return;
    M->gap_h = (M->gap_h + (U32)(dig ? '#' : c) + 1) * 0x9E3779B1u;
    M->gap_n++;
    if (c == '\'' || c == '|' || c == ':' || c == 0xE2) M->gap_q = 1;
    if (c == '\n' || M->gap_n > 24) M->gap_ok = 0;
}
static void tri_pop(NumModel *M) {
    for (int i = 0; i < M->ntri - 1; i++) { M->tri_v[i] = M->tri_v[i + 1]; M->tri_end[i] = M->tri_end[i + 1]; }
    M->ntri--;
}
static void coord_start(NumModel *M) {
    NumHyp *H = &M->h[NH_COORD];
    H->n = 0;
    M->tri_used = -1;
    while (M->ntri > 0 && M->bpos - M->tri_end[0] > 200) tri_pop(M);
    if (M->ntri > 0 && M->dms_dec <= 6 && M->dms_conf >= 1) {
        U64 V = M->tri_v[0];
        U64 p = 1;
        for (int i = 0; i < M->dms_dec; i++) p *= 10;
        U64 lo = ((2 * V > 0 ? 2 * V - 1 : 0) * p) / 7200, hi = ((2 * V + 1) * p + 7199) / 7200;
        lo = lo > 0 ? lo - 1 : 0;
        hi += 1;
        int n = 0;
        for (U64 q = lo; q <= hi && n < NUM_MAXCAND; q++) {
            num_fmt_fix(q, M->dms_dec, H->cs[n]);
            if (H->cs[n][0] != M->raw[0]) continue;
            H->w[n] = 1;
            n++;
        }
        if (n) {
            H->n = n;
            M->tri_used = 0;
            M->coord_src = 0;
            H->conf = 2 + (M->dms_conf >= 3) + (M->dms_conf >= 6);
            H->sub = 0;
            return;
        }
    }
    int n = 0;
    for (int i = M->ncopy - 1; i >= 0; i--) {
        if (M->copy[i][0] != M->raw[0]) continue;
        int dup = 0;
        for (int j = 0; j < n; j++) if (strcmp(H->cs[j], M->copy[i]) == 0) dup = 1;
        if (dup) continue;
        memcpy(H->cs[n], M->copy[i], NUM_SL);
        H->w[n] = 1;
        n++;
    }
    H->n = n;
    M->coord_src = 1;
    H->conf = M->copy_conf >= 4;
    H->sub = 1;
}
static void coord_end(NumModel *M, int is_int) {
    for (int i = 0; i < 2; i++) {
        M->tk_int[i] = M->tk_int[i + 1]; M->tk_val[i] = M->tk_val[i + 1];
        M->tk_st[i] = M->tk_st[i + 1]; M->tk_en[i] = M->tk_en[i + 1];
        M->tk_q[i] = M->tk_q[i + 1];
    }
    M->tk_q[2] = M->tq;
    M->tk_int[2] = is_int && !M->ncomma;
    M->tk_val[2] = M->ival;
    M->tk_st[2] = M->tstart;
    M->tk_en[2] = M->bpos;
    if (M->tk_int[0] && M->tk_int[1] && M->tk_int[2] && M->tk_q[2] &&
        M->tk_st[1] - M->tk_en[0] <= 12 && M->tk_st[2] - M->tk_en[1] <= 12 &&
        M->tk_val[0] <= 180 && M->tk_val[1] < 60 && M->tk_val[2] < 60) {
        if (M->ntri == NUM_TRI) tri_pop(M);
        M->tri_v[M->ntri] = (U32)(M->tk_val[0] * 3600 + M->tk_val[1] * 60 + M->tk_val[2]);
        M->tri_end[M->ntri] = M->bpos;
        M->ntri++;
    }
    if (!is_int && !M->ncomma && M->frac >= 1 && M->frac <= 9) {
        if (M->ntri > 0) {
            U64 Q = 0;
            for (int i = 0; i < M->rlen; i++) if (M->raw[i] != '.') Q = Q * 10 + (U64)(M->raw[i] - '0');
            U64 p = 1;
            for (int i = 0; i < M->frac; i++) p *= 10;
            int hit = -1;
            if (Q < 1000ULL * p)
                for (int j = 0; j < M->ntri && hit < 0; j++) {
                    int64_t diff = (int64_t)(2 * Q * 3600) - (int64_t)(2 * (U64)M->tri_v[j] * p);
                    if (diff < 0) diff = -diff;
                    if (diff <= (int64_t)(p + 3600)) hit = j;
                }
            if (hit >= 0) {
                for (int j = 0; j <= hit; j++) tri_pop(M);
                M->dms_dec = M->frac;
                if (M->dms_conf < 7) M->dms_conf++;
            } else if (M->tri_used == 0 && M->dms_conf > 0) {
                M->dms_conf--;
            }
        }
        if (M->coord_src == 1 && M->h[NH_COORD].n) {
            int hit = 0;
            for (int i = 0; i < M->ncopy; i++) if (strcmp(M->copy[i], M->raw) == 0) hit = 1;
            if (hit) { if (M->copy_conf < 7) M->copy_conf++; }
            else if (M->copy_conf > 0) M->copy_conf--;
        }
        if (M->rlen >= 7) {
            if (M->ncopy == NUM_COPY) { memmove(M->copy[0], M->copy[1], sizeof(M->copy[0]) * (NUM_COPY - 1)); M->ncopy--; }
            memcpy(M->copy[M->ncopy++], M->raw, NUM_SL);
        }
    }
}
static void ts_start(NumModel *M, int c) {
    NumHyp *H = &M->h[NH_TS];
    H->n = 0;
    M->ts_on = 0;
    if (!M->last_int || M->bpos - M->last_int_end > 32 || M->last_int >= (1u << 28)) return;
    M->ts_on = 1;
    M->ts_len = 0;
    M->ts_R = (U32)M->last_int;
    M->ts_ctx = M->tok_ctx & (NUM_ASSOC - 1);
    if (!M->ts_ok[M->ts_ctx]) return;
    int64_t tc = 0, W = 0;
    int conf = ts_predict(M, M->ts_R, &tc, &W);
    if (!conf) return;
    U32 g = W <= 500 ? 1 : W <= 6 * 3600 ? 60 : W <= 20 * 86400 ? 3600 : W <= 500LL * 86400 ? 86400 : 0;
    if (!g) return;
    int64_t lo = tc - W, hi = tc + W;
    if (lo < 0) lo = 0;
    int n = 0;
    for (int64_t t = lo / g * g; t <= hi && n < NUM_MAXCAND; t += g) {
        ts_fmt(t, g, H->cs[n]);
        if (H->cs[n][0] != (char)c) continue;
        if (n && strcmp(H->cs[n - 1], H->cs[n]) == 0) continue;
        int64_t dist = t + g / 2 - tc;
        if (dist < 0) dist = -dist;
        int64_t ww = W + g - dist;
        if (ww < 1) ww = 1;
        H->w[n] = (U16)(1 + (ww * 1000) / (W + g));
        n++;
    }
    H->n = n;
    H->conf = conf - 1;
    H->sub = 0;
}
static void ts_byte(NumModel *M, int c) {
    if (M->ts_len < 19) { M->ts_raw[M->ts_len++] = (char)c; M->ts_raw[M->ts_len] = 0; }
    int i = M->ts_len - 1;
    int ok = ts_form[i] == 'd' ? (c >= '0' && c <= '9') : c == ts_form[i];
    if (!ok) {
        M->ts_on = 0;
        M->h[NH_TS].n = 0;
        if (M->ts_ok[M->ts_ctx]) M->ts_ok[M->ts_ctx]--;
        return;
    }
    if (M->ts_len == 19) {
        int64_t t;
        if (ts_parse(M->ts_raw, &t)) {
            ts_insert(M, M->ts_R, t);
            if (M->ts_ok[M->ts_ctx] < 3) M->ts_ok[M->ts_ctx]++;
        }
        M->ts_on = 0;
        M->h[NH_TS].n = 0;
        M->last_int = 0;
    }
    if (M->ts_len >= 4) M->h[NH_TS].sub = M->ts_len < 10 ? 1 : M->ts_len < 16 ? 2 : 3;
}
static void num_end_token(NumModel *M, int next) {
    int is_int = !M->dot;
    M->ival = 0;
    for (int i = 0; i < M->rlen && M->raw[i] != '.'; i++)
        if (M->raw[i] != ',') M->ival = M->ival * 10 + (U64)(M->raw[i] - '0');
    if (next == '%') { num_score(M); M->last_d = M->dot ? (M->frac > 2 ? 2 : M->frac) : 0; }
    else M->last_d = 3;
    M->px_ok = 0;
    if (!M->bad) {
        kv_end(M);
        coord_end(M, is_int);
        seq_end(M);
        year_end(M);
        U64 q = 0;
        int f = M->dot ? M->frac : 0;
        for (int i = 0; i < M->rlen; i++)
            if (M->raw[i] >= '0' && M->raw[i] <= '9') q = q * 10 + (U64)(M->raw[i] - '0');
        if (M->rlen <= 18) {
            rat_end(M, q, f);
            if (q > 0 && f <= 6) { M->px_q = q; M->px_f = f; M->px_ok = 1; }
        }
        if (is_int) {
            if (!M->ncomma && M->rlen >= 5) { M->last_int = M->ival; M->last_int_end = M->bpos; }
            num_push_den(M, M->ival);
        }
    }
    M->gap_h = 0;
    M->gap_n = 0;
    M->gap_ok = 1;
    M->gap_q = 0;
    M->on = 0;
    for (int k = 0; k < NUM_NH; k++) if (k != NH_TS) M->h[k].n = 0;
}
static void hyp_dist(NumHyp *H, const char *pfx, int plen) {
    H->nch = 0;
    if (!H->n) return;
    int n = 0;
    for (int i = 0; i < H->n; i++)
        if (strncmp(H->cs[i], pfx, (size_t)plen) == 0) {
            if (n != i) { memcpy(H->cs[n], H->cs[i], NUM_SL); H->w[n] = H->w[i]; }
            n++;
        }
    H->n = n;
    for (int i = 0; i < n; i++) {
        int L = (int)strlen(H->cs[i]);
        int nc;
        if (L > plen) nc = (U8)H->cs[i][plen];
        else if (H->term) nc = H->term;
        else continue;
        int j = 0;
        while (j < H->nch && H->ch[j] != nc) j++;
        if (j == H->nch) {
            if (j == 16) continue;
            H->ch[j] = (U8)nc;
            H->chw[j] = 0;
            H->nch++;
        }
        H->chw[j] += H->w[i];
    }
}
static void num_byte(NumModel *M, int c, int code2, U32 key, U32 key2, int ff) {
    if (ff >= 2 && (ff - 2 < FT_NTAG || ff - 2 == FT_ENDNL)) c = '\n';
    int dig = !code2 && !ff && c >= '0' && c <= '9';
    int glued = dig && !M->on && M->prevw;
    M->prevw = !ff && (code2 || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c >= 0x80 ||
               (c >= 0x04 && c <= 0x08) || (c >= 0x0B && c <= 0x1F) || c == 0x7F || (glued && dig));
    if (glued) dig = 0;
    M->bpos++;
    int ts_was = M->ts_on;
    if (ts_was) ts_byte(M, c);
    if (M->on) {
        int ended = 0;
        if (M->pend) {
            M->pend = 0;
            if (!dig) {
                int sep = M->raw[M->rlen - 1];
                M->raw[--M->rlen] = 0;
                if (sep == '.') M->dot = 0; else M->ncomma--;
                num_end_token(M, sep);
                num_lab_feed(M, sep, 0);
                gap_feed(M, sep, 0);
                ended = 1;
            }
        }
        if (!ended) {
            if (dig) {
                if (M->rlen < NUM_SL - 1) { M->raw[M->rlen++] = (char)c; M->raw[M->rlen] = 0; }
                else M->bad = 1;
                if (M->dot) M->frac++;
            } else if ((c == ',' || c == '.') && !M->dot && M->rlen < NUM_SL - 1) {
                M->pend = 1;
                M->raw[M->rlen++] = (char)c;
                M->raw[M->rlen] = 0;
                if (c == '.') M->dot = 1; else M->ncomma++;
            } else {
                num_end_token(M, c);
                ended = 1;
            }
        }
        if (ended) { num_lab_feed(M, c, 0); gap_feed(M, c, 0); }
    } else {
        num_lab_feed(M, c, dig);
        if (!dig) gap_feed(M, c, c >= '0' && c <= '9');
        if (dig) {
            M->tok_ctx = (U32)(((M->pre & 0xFFFFFFFFFFFFULL) * 0x9E3779B97F4A7C15ULL) >> 40);
            M->tok_key = key;
            M->tok_key2 = key2;
            M->tq = M->gap_q;
            M->tstart = M->bpos - 1;
            M->on = 1; M->rlen = 0; M->pend = 0; M->bad = 0; M->dot = 0; M->frac = 0; M->ncomma = 0;
            M->raw[M->rlen++] = (char)c;
            M->raw[M->rlen] = 0;
            pct_start(M);
            kv_start(M);
            coord_start(M);
            seq_start(M);
            rat_start(M);
            year_start(M);
            if (!ts_was) {
                ts_start(M, c);
                if (M->ts_on) ts_byte(M, c);
            }
        }
    }
    if (ff >= 2) M->pre = 0x3C3C3C3C3C00ULL | (U64)(ff - 1);
    else if (!ff) M->pre = (M->pre << 8) | (U64)(dig ? '#' : c);
    for (int k = 0; k < NUM_NH; k++) {
        if (k == NH_TS) continue;
        if (M->on && !M->bad) hyp_dist(&M->h[k], M->raw, M->rlen);
        else M->h[k].nch = 0;
    }
    if (M->ts_on) hyp_dist(&M->h[NH_TS], M->ts_raw, M->ts_len);
    else M->h[NH_TS].nch = 0;
}
static int num_bucket(int n) {
    if (n <= 1) return 0;
    if (n == 2) return 1;
    if (n <= 4) return 2;
    if (n <= 8) return 3;
    if (n <= 16) return 4;
    if (n <= 64) return 5;
    if (n <= 256) return 6;
    return 7;
}
static int num_inputs(NumModel *M, int c0, int bitpos, int *x) {
    M->state = 0;
    M->mask = 0;
    int any = 0;
    for (int k = 0; k < NUM_NH; k++) {
        NumHyp *H = &M->h[k];
        H->act = 0;
        x[2 * k] = x[2 * k + 1] = 0;
        if (!H->nch) continue;
        int64_t tot = 0, ones = 0;
        for (int j = 0; j < H->nch; j++) {
            int chx = H->ch[j];
            if (((chx | 256) >> (8 - bitpos)) != c0) continue;
            tot += H->chw[j];
            if ((chx >> (7 - bitpos)) & 1) ones += H->chw[j];
        }
        if (!tot) { H->nch = 0; continue; }
        int p = (int)(((ones * 64 + 1) * 4096) / (tot * 64 + 2));
        if (p < 1) p = 1;
        if (p > 4095) p = 4095;
        int eb = ones * 2 >= tot;
        int det = ones == 0 || ones == tot;
        H->ctx = (((num_bucket(H->n) * NUM_CONF + H->conf) * NUM_SUB + H->sub) * 2 + eb) * 4 + (bitpos == 0) * 2 + det;
        H->act = 1;
        any = 1;
        M->mask |= 1 << k;
        x[2 * k] = stretch(p);
        x[2 * k + 1] = stretch(slot_p12(H->sm[H->ctx]));
        if (H->conf >= 3) { int st = det ? 2 : 1; if (st > M->state) M->state = st; }
    }
    return any;
}
static void num_update(NumModel *M, int y) {
    for (int k = 0; k < NUM_NH; k++)
        if (M->h[k].act) slot_update(&M->h[k].sm[M->h[k].ctx], y, 1023);
}
enum {
    M_O1, M_O2, M_O3, M_O4, M_O6,
    M_WORD, M_TOKEN, M_TRI,
    M_WIKI, M_LINE, M_SPARSE, M_O5,
    M_ABOVE,
    M_O8, M_O12, M_W4, M_IND,
    M_FIELD,
    M_ALPHA, M_CONTENT, M_PAGE,
    M_SKIP, M_BRACK, M_IND1, M_MCTX, M_CLASS, M_CLASSW, M_CLASS8, M_SENT, M_W1C2, M_SHAPE,
    NMOD
};
#define MASK_ALL ((1u << NMOD) - 1)
#define MASK_V21 (((1u << NMOD) - 1) & ~((1u << M_SKIP) - 1))
#define TMEM_SPLIT 1
#define TMEM_U16 2
#define TMEM_ALL 3
static const signed char mod_tb_delta[NMOD] = {
    [M_O1] = 0,
    [M_O4] = 1, [M_O5] = 1, [M_O6] = 1, [M_O8] = 1, [M_O12] = 1,
    [M_TOKEN] = 1, [M_TRI] = 1, [M_W4] = 1, [M_CONTENT] = 1, [M_SKIP] = 1,
    [M_O3] = 0, [M_IND] = 0, [M_FIELD] = 0, [M_W1C2] = 0,
    [M_WORD] = -1, [M_ABOVE] = -1, [M_ALPHA] = -1, [M_PAGE] = -1,
    [M_CLASS] = -1, [M_CLASSW] = -1, [M_CLASS8] = -1, [M_SHAPE] = -1,
    [M_O2] = -2, [M_SPARSE] = -2, [M_WIKI] = -2, [M_LINE] = -2,
    [M_IND1] = -2, [M_MCTX] = -2, [M_BRACK] = -2, [M_SENT] = -2,
};
static U64 g_tab_bytes = 0;
static U8 w_kind[256];
#define W_N1 14
#define NIN_MAX ((3 * NMOD + 8 + 8 + 7) & ~7)
#define NSEL_MAX 10
#define LIMIT 127
typedef struct {
    U32 bmask[NMOD];
    U32 mask;
    int nm;
    int mid[NMOD];
    int compact;
    U32 *tab[NMOD];
    U16 *tab16[NMOD];
    U32 *o1;
    U32 hctx[NMOD];
    U32 *slot[NMOD];
    U16 *slot16[NMOD];
    U8 st16[NMOD];
    U32 psm[NMOD][256];
    U32 bucket[NMOD];
    U32 o0[256];
    U32 hsm[NMOD][64 * 8];
    int hidx[NMOD];
    int mm_bits;
    U32 *mm8;
    U32 *mm4;
    const U8 *buf;
    U64 pos;
    U64 mptr;
    int mlen;
    int mbyte;
    U32 msm[64];
    int mctx;
    int mstate;
    int nin;
    int nin_pad;
    int x[NIN_MAX];
    int nsel;
    int apm_o3;
    int lstm_on;
    int *w1[NSEL_MAX];
    int sel[NSEL_MAX];
    int nsets[NSEL_MAX];
    int dot1[NSEL_MAX];
    int p1[NSEL_MAX];
    int w2[256 * (NSEL_MAX + 1)];
    int x2[NSEL_MAX + 1];
    int sel2;
    int pmix;
    APM a2, a3, a6;
    int a6_on;
    int c0, bitpos;
    U64 hist;
    U32 word0, word1, word2, word3;
    U16 *ind;
    APM a5;
    LSTM lstm2;
    int in_code, code_first, code_mid;
    WLSTM wlstm;
    int wlstm_on, wlstm_active, wlstm_dirty;
    int wlstm_wbase;
    StructModel sm;
    int ix_struct, ix_wlstm, ix_lstm, ix_match;
    int num_act;
    void *numv;
    int nin_core;
    int nx[2 * NUM_NH + 1];
    int *nw;
    int ndot, nwsel;
    U64 cur_ls, prev_ls;
    int in_tag, in_link, tpl, in_ent, col, line_first, wstate;
    int ftype, flen, fsp;
    U32 ln_key, ln_mk, pv_key, pv_mk, ln_first3;
    int ln_kn, ln_inmk, ln_n;
    U32 cw1, cw2;
    U64 pg_flag, pg_tpl, pg_l1, pg_l2;
    int pg_has_tpl, pg_nl, pg_lock;
    U64 fh, fpre, tname, lnk_ns, lnk_ns_pos;
    int fst_t[8];
    U64 fst_h[8], fst_n[8];
    int pr;
    int s2;
    int lr1, lr2;
    U16 ind1[256];
    U32 brk; int brk_n;
    U32 cls; U64 cls64;
    int nwsent;
    APM a7; int a7_on;
    int ff_on, ff_pend, ff_esc;
    int nsel_base;
    int sx_mask;
    int mx;
    int me1, me2;
    int sx;
    int sx_cost;
    int sx_ema;
    int sx_lvl;
    int sx_bmiss, sx_pmiss;
    int *w2e[3];
    int sel2e[3];
    int d2[3];
    int n2;
    U64 sx_hist[4];
    int pt, pt_n, pt_ix, pt_sel, pt_rb, pt_tb;
    U32 pt_base[4], pt_idx[4], pt_pw0;
    U64 pt_pos;
    U16 *pt_f[4], *pt_s[4];
    U32 *pt_last;
    APM pt_a;
    int alr, run_n, run_ix, run_b[6], run_sel[6], run_bit[6];
    U32 *run_t[6], run_i[6];
    U16 run_sm[6][16 * 8];
    U16 *mcnt[NSEL_MAX];
    int v33;
    APM a8, a9, a10;
} Predictor;
#define V33_APM2 1
#define V33_MM2  2
#define V33_TUNE 4
#define V33_ALL  7
static int g_alr = 0, g_run = 0;
static int g_tmem = 0;
static int g_wl16 = 0;
static int g_v33 = 0;
static int g_lognl = 0; /* --wl16=1 (nn1 de Morgan): vocabulario del WLSTM x8 + mezcla de hash; en la cabecera, bit 7 del byte de MEM */ /* --tmem (parche de Morgan): 1 reparto por modelo, 2 cubos U16; en la cabecera, bits 5-6 del byte de MEM */
#define ALR_K 64
#define RUN_MAX 6
static void run_byte(Predictor *P) {
    static const int rid[RUN_MAX] = {M_O4, M_O6, M_TOKEN, M_O8, M_O3, M_TRI};
    const int c = (int)(P->hist & 0xFF);
    for (int k = 0; k < P->run_n; k++) {
        U32 *e = &P->run_t[k][P->run_i[k]];
        U32 v = *e;
        if (v & 0xFF00u) {
            if ((int)(v & 255) == c) {
                U32 n = (v >> 8) & 255;
                if (n < 255) n++;
                *e = (v & 0xFFFF0000u) | (n << 8) | (U32)c;
            } else {
                *e = (v & 0xFFFF0000u) | (1u << 8) | (U32)c;
            }
        } else if (v) {
            *e = (v & 0xFFFF0000u) | (1u << 8) | (U32)c;
        }
        const U32 h = P->hctx[rid[k]];
        P->run_i[k] = h >> 10;
        const U32 chk = ((h & 0xFFFFu) << 16) | 0x10000u;
        const U32 w = P->run_t[k][P->run_i[k]];
        if ((w & 0xFFFF0000u) != (chk & 0xFFFF0000u)) {
            P->run_t[k][P->run_i[k]] = chk & 0xFFFF0000u;
            P->run_b[k] = -1;
        } else {
            P->run_b[k] = (w & 0xFF00u) ? (int)(w & 0xFFFF) : -1;
        }
    }
}
static inline void run_predict(Predictor *P) {
    for (int k = 0; k < P->run_n; k++) {
        const int b = P->run_b[k];
        P->run_sel[k] = -1;
        P->x[P->run_ix + k] = 0;
        if (b < 0) continue;
        const int byte = b & 255, n = (b >> 8) & 255;
        if (((byte | 256) >> (8 - P->bitpos)) != P->c0) continue;
        const int bit = (byte >> (7 - P->bitpos)) & 1;
        P->run_sel[k] = (n > 15 ? 15 : n) * 8 + P->bitpos;
        P->run_bit[k] = bit;
        int p = P->run_sm[k][P->run_sel[k]] >> 4;
        if (p < 1) p = 1;
        if (p > 4095) p = 4095;
        const int st = stretch(p);
        P->x[P->run_ix + k] = bit ? st : -st;
    }
}
static inline void run_learn(Predictor *P, int y) {
    for (int k = 0; k < P->run_n; k++) {
        if (P->run_sel[k] < 0) continue;
        U16 *s = &P->run_sm[k][P->run_sel[k]];
        const int t = (y == P->run_bit[k]) ? 65535 : 0;
        *s = (U16)(*s + ((t - (int)*s) >> 6));
    }
}
#define PT_2V 1
#define PT_REB 2
#define PT_RSEL 4
#define PT_APM 8
#define PT_ALL 15
#ifndef PTV
#define PTV 2
#endif
static int g_pt = 0;
static int g_dic3 = 0;
static inline U32 pt_mix(U32 h) { h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 13; h *= 0x297A2D39u; h ^= h >> 16; return h; }
static void pt_byte(Predictor *P) {
    if (!P->pt) return;
    P->pt_pos++;
    const U64 h = P->hist;
    if ((P->pt & (PT_REB | PT_RSEL | PT_APM)) && P->pt_pw0 != 0 && P->word0 == 0) {
        U32 *L = &P->pt_last[pt_mix(P->word1) >> (32 - 22)];
        int rb = 0;
        if (*L) {
            U64 d = P->pt_pos - *L;
            int lg = 0;
            while (d > 1 && lg < 40) { d >>= 1; lg++; }
            rb = 1 + lg / 2;
            if (rb > 15) rb = 15;
        }
        P->pt_rb = rb;
        *L = (U32)P->pt_pos;
    }
    P->pt_pw0 = P->word0;
    int k = 0;
    if (P->pt & PT_2V) {
        P->pt_base[k++] = pt_mix((U32)(h & 0xFFFFFF) * 0x9E3779B1u + 0x1234567u);
        P->pt_base[k++] = pt_mix(P->word0 * 0x85EBCA77u ^ P->word1 * 0xC2B2AE3Du ^ 0x7654321u);
    }
    if (P->pt & PT_REB) {
        P->pt_base[k++] = pt_mix((P->word1 * 0x27D4EB2Fu ^ P->word0 * 0x165667B1u) + (U32)P->pt_rb * 0x9E3779B1u + 0x2468ACEu);
        P->pt_base[k++] = pt_mix((U32)(h & 0xFFFF) * 0x2545F491u + (U32)P->pt_rb * 0x61C88647u + 0x13579BDu);
    }
}
static inline void pt_predict(Predictor *P) {
    const U32 m = (1u << P->pt_tb) - 1;
    for (int k = 0; k < P->pt_n; k++) {
        U32 i = pt_mix(P->pt_base[k] + (U32)P->c0 * 0x9E3779B1u) & m;
        P->pt_idx[k] = i;
        int pf = P->pt_f[k][i] >> 4, ps = P->pt_s[k][i] >> 4;
        if (pf < 1) pf = 1;
        if (pf > 4095) pf = 4095;
        if (ps < 1) ps = 1;
        if (ps > 4095) ps = 4095;
        P->x[P->pt_ix + 2 * k] = stretch(pf);
        P->x[P->pt_ix + 2 * k + 1] = stretch(ps);
    }
}
static inline void pt_learn(Predictor *P, int y) {
    const int t = y ? 65535 : 0;
    for (int k = 0; k < P->pt_n; k++) {
        U16 *f = &P->pt_f[k][P->pt_idx[k]], *s = &P->pt_s[k][P->pt_idx[k]];
        *f = (U16)(*f + ((t - (int)*f) >> 2));
        *s = (U16)(*s + ((t - (int)*s) >> 5));
    }
}
static inline U32 byte_class(int c) {
    if (c >= 'a' && c <= 'z') return 0;
    if (c >= 'A' && c <= 'Z') return 1;
    if (c >= '0' && c <= '9') return 2;
    if (c == ' ') return 3;
    if (c == '\n') return 4;
    if (c == '[' || c == ']') return 5;
    if (c == '{' || c == '}') return 6;
    if (c == '|') return 7;
    if (c == '=') return 8;
    if (c == '\'') return 9;
    if (c == '<' || c == '>') return 10;
    if (c == '&' || c == ';') return 11;
    if (c == '.' || c == ',' || c == ':' || c == '!' || c == '?') return 12;
    if (c == '(' || c == ')') return 13;
    if (c < 0x20 || c == 0x7F) return 14;
    return 15;
}
static int line_type(int c) {
    if (c == '|' || c == '!' || c == '{') return 1;
    if (c == '*' || c == '#' || c == ':' || c == ';') return 2;
    if (c == '=' || c == '<' || c == ' ') return 3;
    return 0;
}
static void pred_set_buckets(Predictor *P) {
    U32 nib = (P->bitpos == 0) ? 0 : (U32)P->c0;
    U32 bpair[NMOD];
    U32 tags[NMOD];
    if (P->compact) {
        for (int k = 0; k < P->nm; k++) {
            int i = P->mid[k];
            if (i == M_O1) continue;
            U32 h = hash64(((U64)P->hctx[i] << 8) | nib);
            U32 b0 = (h & P->bmask[i]) & ~1u;
            bpair[k] = b0;
            U32 t = P->hctx[i] ^ (nib * 0x9E3779B1u);
            tags[k] = ((t ^ (t >> 16)) & 0xFFFFu) | 1u;
            __builtin_prefetch(&P->tab16[i][(size_t)b0 * 16], 0, 1);
        }
        for (int k = 0; k < P->nm; k++) {
            int i = P->mid[k];
            if (i == M_O1) continue;
            U32 b0 = bpair[k], b1 = b0 + 1;
            U16 tag = (U16)tags[k];
            U16 *p0 = &P->tab16[i][(size_t)b0 * 16];
            U16 *p1 = p0 + 16;
            if (p0[0] == tag) {
                P->bucket[i] = b0;
            } else if (p1[0] == tag) {
                P->bucket[i] = b1;
            } else {
                U16 *dst;
                U32 chosen;
                if (p0[0] == 0) {
                    dst = p0; chosen = b0;
                } else if (p1[0] == 0) {
                    dst = p1; chosen = b1;
                } else if (st_cnt[p0[1] & 255] <= st_cnt[p1[1] & 255]) {
                    dst = p0; chosen = b0;
                } else {
                    dst = p1; chosen = b1;
                }
                dst[0] = tag;
                for (int j = 1; j < 16; j++) dst[j] = SLOT16_INIT;
                P->bucket[i] = chosen;
            }
        }
        return;
    }
    for (int k = 0; k < P->nm; k++) {
        int i = P->mid[k];
        if (i == M_O1) continue;
        U32 h = hash64(((U64)P->hctx[i] << 8) | nib);
        U32 b0 = (h & P->bmask[i]) & ~1u;
        bpair[k] = b0;
        tags[k] = (P->hctx[i] ^ (nib * 0x9E3779B1u)) | 1u;
        __builtin_prefetch(&P->tab[i][(size_t)b0 * 16], 0, 1);
        __builtin_prefetch(&P->tab[i][(size_t)(b0 + 1) * 16], 0, 1);
    }
    for (int k = 0; k < P->nm; k++) {
        int i = P->mid[k];
        if (i == M_O1) continue;
        U32 b0 = bpair[k];
        U32 b1 = b0 + 1;
        U32 tag = tags[k];
        U32 *p0 = &P->tab[i][(size_t)b0 * 16];
        U32 *p1 = &P->tab[i][(size_t)b1 * 16];
        if (p0[0] == tag) {
            P->bucket[i] = b0;
        } else if (p1[0] == tag) {
            P->bucket[i] = b1;
        } else {
            U32 *dst;
            U32 chosen;
            if (p0[0] == 0) {
                dst = p0; chosen = b0;
            } else if (p1[0] == 0) {
                dst = p1; chosen = b1;
            } else if ((p0[1] & 127) <= (p1[1] & 127)) {
                dst = p0; chosen = b0;
            } else {
                dst = p1; chosen = b1;
            }
            dst[0] = tag;
            for (int j = 1; j < 16; j++) dst[j] = SLOT_INIT;
            P->bucket[i] = chosen;
        }
    }
}
#define FMIX(hh,cc) (((hh) + (U64)(cc) + 1) * 0x9E3779B97F4A7C15ULL)
static void field_push(Predictor *P) {
    if (P->fsp < 8) { P->fst_t[P->fsp] = P->ftype; P->fst_h[P->fsp] = P->fh; P->fst_n[P->fsp] = P->tname; P->fsp++; }
}
static int g_pgl = 2;
static void page_note(Predictor *P, int what) {
    if (P->pg_lock) return;
    if (what == 2) { if (P->pg_has_tpl) return; P->pg_tpl = P->fh; P->pg_has_tpl = 1; }
    else { if (P->pg_nl == 0) P->pg_l1 = P->fh; else P->pg_l2 = P->fh; P->pg_nl++; if (P->pg_nl >= g_pgl) P->pg_lock = 1; }
    P->pg_flag = ((P->pg_tpl * 0x9E3779B97F4A7C15ULL ^ P->pg_l1) * 0xC2B2AE3D27D4EB4FULL ^ P->pg_l2) | 1;
}
static void field_pop(Predictor *P) {
    if (P->fsp > 0) { P->fsp--; P->ftype = P->fst_t[P->fsp]; P->fh = P->fst_h[P->fsp]; P->tname = P->fst_n[P->fsp]; }
    else P->ftype = 0;
    P->flen = 99;
}
static void field_update(Predictor *P, int c, int prev, int prev2) {
    int f = P->ftype;
    if (c == '[' && prev == '[') {
        field_push(P);
        U64 seed = (P->pos - P->lnk_ns_pos <= 96) ? P->lnk_ns : 0;
        P->ftype = 1; P->fh = FMIX(0x11, seed); P->fpre = 0x13; P->flen = 0;
        return;
    }
    if (c == '{' && prev == '{') {
        field_push(P);
        P->ftype = 2; P->fh = 0x22; P->flen = 0;
        return;
    }
    if (c == '/' && prev == '/' && prev2 == ':') {
        field_push(P);
        P->ftype = 3; P->fh = 0x33; P->flen = 0;
        return;
    }
    if (!f) return;
    switch (f) {
    case 1: case 7:
        if (c == ']' || c == '|') page_note(P, 1);
        if (c == ']' || c == '\n') { field_pop(P); return; }
        if (c == '|') {
            U64 s = f == 7 ? P->lnk_ns : P->fh;
            P->ftype = 4; P->fh = FMIX(0x44, s); P->flen = 0;
            return;
        }
        if (f == 1 && c == ':' && P->flen <= 4) {
            P->lnk_ns = P->fpre; P->lnk_ns_pos = P->pos;
            P->ftype = 7; P->fh = FMIX(0x77, P->fpre); P->flen = 0;
            return;
        }
        P->fh = FMIX(P->fh, c); P->fpre = FMIX(P->fpre, c); P->flen++;
        return;
    case 4:
        if (c == ']' || c == '\n') { field_pop(P); return; }
        P->fh = FMIX(P->fh, c); P->flen++;
        return;
    case 3:
        if (c == ' ' || c == ']' || c == '\n' || c == '|' || c == '<' || c == '"') { field_pop(P); return; }
        P->fh = FMIX(P->fh, c); P->flen++;
        return;
    case 2:
        if (c == '}' || c == '|') page_note(P, 2);
        if (c == '}') { field_pop(P); return; }
        if (c == '|') { P->tname = P->fh; P->ftype = 5; P->fh = FMIX(0x55, P->tname); P->flen = 0; return; }
        if (c != ' ' && c != '\n') { P->fh = FMIX(P->fh, c); P->flen++; }
        return;
    case 5:
        if (c == '}') { field_pop(P); return; }
        if (c == '=') { P->ftype = 6; P->fh = FMIX(0x66, P->fh); P->flen = 0; return; }
        if (c == '|') { P->fh = FMIX(0x55, P->tname); P->flen = 0; return; }
        if (c != ' ' && c != '\n') { P->fh = FMIX(P->fh, c); P->flen++; }
        return;
    case 6:
        if (c == '}') { field_pop(P); return; }
        if (c == '|') { P->ftype = 5; P->fh = FMIX(0x55, P->tname); P->flen = 0; return; }
        P->fh = FMIX(P->fh, c); P->flen++;
        return;
    }
}
static void field_ff(Predictor *P, int c, int t, int prev, int prev2) {
    if (t < FT_NTAG || t == FT_ENDNL) { field_update(P, '\n', prev, prev2); return; }
    if (t == FT_END) { field_update(P, '<', prev, prev2); return; }
    if (t >= FT_DC) {
        if (P->ftype == 3) field_pop(P);
        if (P->ftype == 1 || P->ftype == 7) {
            page_note(P, 1);
            U64 s = P->ftype == 7 ? P->lnk_ns : P->fh;
            P->ftype = 4; P->fh = FMIX(FMIX(0x44, s), (U64)t); P->flen = 0;
        }
        return;
    }
    field_update(P, c, prev, prev2);
}
static void pred_byte_contexts(Predictor *P) {
    U64 h = P->hist;
    U64 c[NMOD];
    c[M_O1] = h & 0xFF;
    c[M_O2] = h & 0xFFFF;
    c[M_O3] = h & 0xFFFFFF;
    c[M_O4] = h & 0xFFFFFFFF;
    c[M_O6] = h & 0xFFFFFFFFFFFFULL;
    c[M_WORD] = P->word0;
    c[M_TOKEN] = (U64)P->word0 * 0x9E3779B1ULL + P->word1;
    c[M_TRI] = ((U64)P->word0 * 0x9E3779B1ULL + P->word1) * 0x85EBCA77ULL + P->word2;
    c[M_WIKI] = ((U64)P->wstate << 16) | (h & 0xFFFF);
    {
        int cb = P->col < 8 ? P->col : 8 + (P->col >= 16) + (P->col >= 32) + (P->col >= 64);
        c[M_LINE] = ((U64)P->line_first << 16) | ((U64)cb << 8) | (h & 0xFF);
    }
    c[M_SPARSE] = (h >> 8) & 0xFFFF;
    c[M_O5] = h & 0xFFFFFFFFFFULL;
    c[M_O8] = h;
    {
        U64 e = 0;
        for (int k = 9; k <= 12; k++) e = (e << 8) | (P->pos >= (U64)k ? P->buf[P->pos - k] : 0);
        c[M_O12] = hash64(h) ^ (e << 32) ^ e;
    }
    c[M_W4] = (((U64)P->word0 * 0x9E3779B1ULL + P->word1) * 0x85EBCA77ULL + P->word2) * 0xC2B2AE3DULL + P->word3;
    c[M_IND] = ((h & 0xFFFF) << 16) | P->ind[h & 0xFFFF];
    c[M_FIELD] = P->ftype ? (P->fh ^ ((U64)P->ftype << 58)) : (0xF1E1D00000000000ULL | (h & 0xFFFF));
    if (P->ln_inmk || P->ln_kn < 3)
        c[M_ALPHA] = (((((U64)P->pv_key * 0x9E3779B97F4A7C15ULL) ^ P->pv_mk) * 0xC2B2AE3D27D4EB4FULL ^ P->ln_mk) * 0x165667B19E3779F9ULL ^
                      ((U64)P->ln_key << 4 | (U64)P->ln_kn << 1 | (P->pv_mk == P->ln_mk))) | 1;
    else
        c[M_ALPHA] = ((((U64)P->ln_key * 0x9E3779B97F4A7C15ULL) ^ P->ln_mk) * 0xC2B2AE3D27D4EB4FULL ^ P->word0) & ~1ULL;
    c[M_CONTENT] = ((((U64)P->cw1 * 0x9E3779B97F4A7C15ULL) ^ P->cw2) * 0xC2B2AE3D27D4EB4FULL ^ P->word0) * 0x165667B19E3779F9ULL ^
                   (P->word0 ? 0 : (h & 0xFF));
    c[M_PAGE] = ((P->pg_flag * 0x9E3779B97F4A7C15ULL) ^ P->word0) * 0xC2B2AE3D27D4EB4FULL ^ (P->word0 ? 0 : (h & 0xFF));
    {
        U64 col = P->pos - P->cur_ls;
        int ab = 0, ab2 = 0;
        if (P->prev_ls + col < P->cur_ls) ab = P->buf[P->prev_ls + col];
        if (P->prev_ls + col + 1 < P->cur_ls) ab2 = P->buf[P->prev_ls + col + 1];
        c[M_ABOVE] = ((U64)ab << 16) | ((U64)ab2 << 8) | (h & 0xFF);
    }
    c[M_SKIP] = ((U64)P->word0 * 0x9E3779B97F4A7C15ULL ^ P->word2) * 0xC2B2AE3D27D4EB4FULL + 1;
    c[M_BRACK] = ((((U64)(P->brk & 0xFFF) << 11) | ((U64)(P->brk_n < 7 ? P->brk_n : 7) << 8) | (h & 0xFF)) *
                   0x9E3779B97F4A7C15ULL ^ P->word0) * 0xC2B2AE3D27D4EB4FULL + 4;
    c[M_IND1] = ((h & 0xFF) << 16) | P->ind1[h & 0xFF] | (5ULL << 40);
    {
        int L = P->mbyte >= 0 ? (P->mlen > 15 ? 15 : P->mlen) : 0;
        c[M_MCTX] = ((U64)(P->mbyte >= 0 ? P->mbyte : 256) << 16) | ((U64)L << 8) | (h & 0xFF) | (8ULL << 40);
    }
    c[M_CLASS] = ((U64)(P->cls & 0xFFFFFF) << 8) | (h & 0xFF) | (9ULL << 40);
    c[M_CLASSW] = (((U64)(P->cls & 0xFFFFFF) << 8 | 12) * 0x9E3779B97F4A7C15ULL) ^ P->word0;
    c[M_CLASS8] = ((U64)P->cls << 8) | (h & 0xFF) | (11ULL << 48);
    c[M_SENT] = (((U64)(P->nwsent < 15 ? P->nwsent : 15) << 8 | (U64)(P->cls & 15)) * 0x9E3779B97F4A7C15ULL ^ P->word0) *
                  0xC2B2AE3D27D4EB4FULL + 17;
    c[M_W1C2] = ((U64)P->word1 * 0x9E3779B97F4A7C15ULL ^ (h & 0xFFFF)) * 0xC2B2AE3D27D4EB4FULL + 18;
    c[M_SHAPE] = P->cls64 * 0x9E3779B97F4A7C15ULL + 27;
    for (int k = 0; k < P->nm; k++) {
        int i = P->mid[k];
        if (i == M_O1) continue;
        P->hctx[i] = hash64(c[i] * 0x100000001B3ULL + (U64)(i + 1) * 0x9E3779B97F4A7C15ULL);
    }
    pred_set_buckets(P);
}
static inline int final_dot(const int *x2, const int *w, int nsel) {
    int64_t dot = 0;
    for (int s = 0; s <= nsel; s++) dot += (int64_t)x2[s] * w[s];
    int d = (int)(dot >> 16);
    return d > 2047 ? 2047 : d < -2047 ? -2047 : d;
}
static inline void final_learn(const int *x2, int *w, int nsel, int err) {
    for (int s = 0; s <= nsel; s++) w[s] += (int)(((int64_t)x2[s] * err) >> 14);
}
static int pred_predict(Predictor *P) {
    int b = P->bitpos & 3;
    int node = (1 << b) | (P->c0 & ((1 << b) - 1));
    int nm = P->nm;
    int c1 = (int)(P->hist & 0xFF);
    if (P->sx_mask & SX_SURP) P->sx = (P->sx_lvl << 2) | (P->sx_pmiss << 1) | P->sx_bmiss;
    if (P->compact) {
        for (int k = 0; k < nm; k++) {
            int i = P->mid[k];
            if (i == M_O1) {
                P->slot[k] = &P->o1[(size_t)c1 * 256 + P->c0];
                U32 v = *P->slot[k];
                P->x[k] = stretch(slot_p12(v));
                P->hidx[k] = hslot_state(v) * 8 + P->bitpos;
            } else {
                P->slot16[k] = &P->tab16[i][(size_t)P->bucket[i] * 16 + node];
                U16 v = *P->slot16[k];
                int st = v & 255;
                P->st16[k] = (U8)st;
                P->x[k] = stretch(slot_p12(P->psm[k][st]));
                P->hidx[k] = (v >> 8) * 8 + P->bitpos;
            }
            P->x[nm + 3 + k] = stretch(slot_p12(P->hsm[k][P->hidx[k]]));
        }
    } else {
        for (int k = 0; k < nm; k++) {
            int i = P->mid[k];
            if (i == M_O1) {
                P->slot[k] = &P->o1[(size_t)c1 * 256 + P->c0];
            } else {
                P->slot[k] = &P->tab[i][(size_t)P->bucket[i] * 16 + node];
            }
            U32 v = *P->slot[k];
            P->x[k] = stretch(slot_p12(v));
            P->hidx[k] = hslot_state(v) * 8 + P->bitpos;
            P->x[nm + 3 + k] = stretch(slot_p12(P->hsm[k][P->hidx[k]]));
        }
    }
    P->x[nm] = stretch(slot_p12(P->o0[P->c0]));
    P->mstate = 0;
    if (P->mbyte >= 0) {
        int expected_prefix = (P->mbyte | 256) >> (8 - P->bitpos);
        if (expected_prefix == P->c0) {
            int ebit = (P->mbyte >> (7 - P->bitpos)) & 1;
            int lb = P->mlen > 31 ? 31 : P->mlen;
            P->mctx = lb * 2 + ebit;
            P->mstate = 1 + (P->mlen >= 16) + (P->mlen >= 32);
        } else {
            P->mbyte = -1;
            P->mctx = 0;
        }
    } else {
        P->mctx = 0;
    }
    P->x[nm + 1] = stretch(slot_p12(P->msm[P->mctx]));
    P->x[nm + 2] = 256;
    if (P->mstate) {
        int L = P->mlen > 32 ? 32 : P->mlen;
        P->x[P->ix_match] = ((P->mbyte >> (7 - P->bitpos)) & 1) ? L * 32 : -L * 32;
    } else {
        P->x[P->ix_match] = 0;
    }
    if (P->lstm_on) P->x[P->ix_lstm] = stretch(rnn_predict_bit(&P->lstm2, P->c0));
    if (P->wlstm_on) P->x[P->ix_wlstm] = P->wlstm_active ? stretch(rnn_predict_bit(&P->wlstm, P->c0)) : 0;
    P->x[P->ix_struct] = stretch(sm_predict_bit(&P->sm, P->c0));
    P->num_act = 0;
    {
        NumModel *NM = (NumModel *)P->numv;
        P->num_act = num_inputs(NM, P->c0, P->bitpos, P->nx);
        if (P->num_act) {
            P->nx[2 * NUM_NH] = 256;
            P->nwsel = ((NM->mask * 3 + NM->state) * 8 + P->bitpos) * (2 * NUM_NH + 1);
            const int *w = P->nw + P->nwsel;
            int64_t dot = 0;
            for (int i = 0; i <= 2 * NUM_NH; i++) dot += (int64_t)P->nx[i] * w[i];
            int d = (int)(dot >> 16);
            if (d > 2047) d = 2047;
            if (d < -2047) d = -2047;
            P->ndot = d;
            P->x[P->nin_core] = d;
        } else {
            P->x[P->nin_core] = 0;
        }
    }
    if (P->pt_n) pt_predict(P);
    if (P->run_n) run_predict(P);
    if (P->pt_sel >= 0) P->sel[P->pt_sel] = (P->pt_rb << 8) | P->c0;
    P->sel[0] = P->mstate * 256 + P->c0;
    P->sel[1] = (c1 << 3) | P->bitpos;
    P->sel[2] = (P->wstate << 3) | P->bitpos;
    if (P->nsel_base > 3) {
        int known = 0;
        if (P->compact) {
            for (int k = 0; k < nm; k++)
                known += (P->mid[k] == M_O1) ? ((*P->slot[k] & 127) != 0) : (P->st16[k] != 0);
        } else {
            for (int k = 0; k < nm; k++) known += (*P->slot[k] & 127) != 0;
        }
        P->sel[3] = (known << 3) | P->bitpos;
        P->sel[4] = (int)(((P->hist >> 8) & 0xFF) << 3) | P->bitpos;
    }
    if (P->nsel_base > 5) P->sel[5] = (int)((P->cls & 0xFFFF) << 3) | P->bitpos;
    if (P->sx_mask & SX_MIX) P->sel[P->nsel_base] = (P->sx << 8) | P->c0;
    if (P->me1 >= 0) P->sel[P->me1] = (int)((P->cls & 0xFF) << 8) | (P->c0 & 255);
    if (P->me2 >= 0)
        P->sel[P->me2] = P->mx == 2 ? ((c1 & 255) << 8) | (P->c0 & 255) : ((P->wstate & 127) << 8) | (P->c0 & 255);
    const int nin_pad = P->nin_pad;
    int nsel = P->nsel;
    const int *RESTRICT xin = P->x;
    for (int s = 0; s < nsel; s++) {
        const int *RESTRICT w = P->w1[s] + (size_t)P->sel[s] * nin_pad;
        int64_t dot = 0;
        for (int i = 0; i < nin_pad; i++) dot += (int64_t)xin[i] * w[i];
        int d = (int)(dot >> 16);
        if (d > 2047) d = 2047;
        if (d < -2047) d = -2047;
        P->dot1[s] = d;
        P->p1[s] = squash(d);
        P->x2[s] = d;
    }
    P->x2[nsel] = 256;
    P->sel2 = P->c0 * (nsel + 1);
    int64_t dot = 0;
    for (int s = 0; s <= nsel; s++) dot += (int64_t)P->x2[s] * P->w2[P->sel2 + s];
    int d = (int)(dot >> 16);
    if (d > 2047) d = 2047;
    if (d < -2047) d = -2047;
    if (P->n2 > 1) {
        int sum = d;
        P->d2[0] = d;
        for (int f = 1; f < 3; f++) {
            if (!(P->sx_mask & sx_fbit[f])) continue;
            const int ctx = f == 1 ? P->sx : (c1 >> 4);
            P->sel2e[f] = ((ctx << 8) | P->c0) * (nsel + 1);
            P->d2[f] = final_dot(P->x2, P->w2e[f] + P->sel2e[f], nsel);
            sum += P->d2[f];
        }
        d = sum / P->n2;
    }
    P->pmix = squash(d);
    int pb = apm_p(&P->a2, P->pmix, P->c0 | (c1 << 8));
    int pc = apm_p(&P->a3, P->pmix, (int)(hash64((P->hist & 0xFFFF) * 0x9E3779B1ULL + (U64)P->c0) & 0xFFFF));
    int psum = P->pmix + pb + 2 * pc, pcnt = 4;
    if (P->apm_o3) {
        psum += 2 * apm_p(&P->a5, P->pmix, (int)(hash64((P->hist & 0xFFFFFF) * 0x9E3779B1ULL + (U64)P->c0) & 0x3FFFF));
        pcnt += 2;
    }
    if (P->a7_on) {
        int mc = P->mbyte >= 0 ? 1 + (P->mlen > 15 ? 15 : P->mlen) * 2 + ((P->mbyte >> (7 - P->bitpos)) & 1) : 0;
        psum += 2 * apm_p(&P->a7, P->pmix, mc * 256 + P->c0);
        pcnt += 2;
    }
    if (P->a6_on) {
        int bk = (P->x[P->ix_lstm] + 2048) >> 6;
        bk = bk < 0 ? 0 : bk > 63 ? 63 : bk;
        psum += 2 * apm_p(&P->a6, P->pmix, bk * 256 + P->c0);
        pcnt += 2;
    }
    if (P->pt & PT_APM) {
        int cx = PTV == 1 ? (P->pt_rb << 8) | P->c0
                          : (int)(hash64((P->hist & 0xFFFF) * 0x9E3779B1ULL + (U64)P->c0) & 0xFFFF);
        psum += 2 * apm_p(&P->pt_a, P->pmix, cx);
        pcnt += 2;
    }
    int p = (psum + pcnt / 2) / pcnt;
    if (p < 1) p = 1;
    if (p > 4095) p = 4095;
    if (P->v33 & V33_APM2) {
        int p8 = apm_p(&P->a8, p, P->c0 | (c1 << 8));
        int p9 = apm_p(&P->a9, p, ((P->wstate & 127) << 8) | P->c0);
        int p10 = apm_p(&P->a10, p, (int)(hash64(((U64)(P->cls & 0xFFFF) << 16) | ((U64)P->mstate << 8) | (U64)P->c0) & 0xFFFF));
        p = (2 * p + p8 + p9 + p10 + 2) / 5;
        if (p < 1) p = 1;
        if (p > 4095) p = 4095;
    }
    P->pr = p;
    return p;
}
static inline void pred_learn_bit(Predictor *P, int y) {
    int nm = P->nm;
    if (P->compact) {
        for (int k = 0; k < nm; k++) {
            if (P->mid[k] == M_O1) {
                hslot_update(P->slot[k], y, LIMIT);
            } else {
                U16 v = *P->slot16[k];
                int st = v & 255;
                int hst = v >> 8;
                int nst = st_next[st][y];
                int nhst = hst < 32 ? ((hst << 1) | y) : (32 | (((hst << 1) | y) & 31));
                *P->slot16[k] = (U16)((nhst << 8) | nst);
                slot_update(&P->psm[k][st], y, 1023);
            }
            slot_update(&P->hsm[k][P->hidx[k]], y, 1023);
        }
    } else {
        for (int k = 0; k < nm; k++) {
            hslot_update(P->slot[k], y, LIMIT);
            slot_update(&P->hsm[k][P->hidx[k]], y, 1023);
        }
    }
    slot_update(&P->o0[P->c0], y, 1023);
    slot_update(&P->msm[P->mctx], y, 1023);
    if (P->num_act) {
        num_update((NumModel *)P->numv, y);
        int err = ((y << 12) - squash(P->ndot)) * P->lr1;
        int *w = P->nw + P->nwsel;
        for (int i = 0; i <= 2 * NUM_NH; i++) w[i] += (int)(((int64_t)P->nx[i] * err) >> 14);
    }
    const int nin_pad = P->nin_pad;
    const int *RESTRICT xin = P->x;
    for (int s = 0; s < P->nsel; s++) {
        int err = ((y << 12) - P->p1[s]) * P->lr1;
        if (P->alr) {
            U16 *mc = &P->mcnt[s][P->sel[s]];
            const int n = *mc;
            if (n < 65535) *mc = (U16)(n + 1);
            err += (int)(((int64_t)err * P->alr * ALR_K) / (ALR_K + n));
        }
        int *RESTRICT w = P->w1[s] + (size_t)P->sel[s] * nin_pad;
        for (int i = 0; i < nin_pad; i++) w[i] += (xin[i] * err) >> 14;
    }
    if (P->n2 > 1) {
        final_learn(P->x2, P->w2 + P->sel2, P->nsel, ((y << 12) - squash(P->d2[0])) * P->lr2);
        for (int f = 1; f < 3; f++)
            if (P->sx_mask & sx_fbit[f])
                final_learn(P->x2, P->w2e[f] + P->sel2e[f], P->nsel, ((y << 12) - squash(P->d2[f])) * P->lr2);
    } else {
        int err = ((y << 12) - P->pmix) * P->lr2;
        int *w = P->w2 + P->sel2;
        for (int s = 0; s <= P->nsel; s++) w[s] += (int)(((int64_t)P->x2[s] * err) >> 14);
    }
    if (P->pt_n) pt_learn(P, y);
    if (P->run_n) run_learn(P, y);
    if (P->pt & PT_APM) apm_update(&P->pt_a, y);
    apm_update(&P->a2, y);
    apm_update(&P->a3, y);
    if (P->apm_o3) apm_update(&P->a5, y);
    if (P->a6_on) apm_update(&P->a6, y);
    if (P->a7_on) apm_update(&P->a7, y);
    if (P->v33 & V33_APM2) {
        apm_update(&P->a8, y);
        apm_update(&P->a9, y);
        apm_update(&P->a10, y);
    }
    if (P->mbyte >= 0 && ((P->mbyte >> (7 - P->bitpos)) & 1) != y) {
        P->mbyte = -1;
        P->mlen = 0;
    }
    if (P->sx_mask & SX_SURP) {
        const int pa = y ? P->pr : 4096 - P->pr;
        P->sx_cost += sx_cost_t[pa];
        if (pa < 2048) P->sx_bmiss = 1;
    }
    P->c0 = (P->c0 << 1) | y;
    P->bitpos++;
}
static inline void pred_byte_advance(Predictor *P, int c) {
    int prev = (int)(P->hist & 0xFF);
    const int kind = w_kind[c];
    int fft = -1, ffl = 0;
    if (P->ff_on) {
        if (P->ff_esc) P->ff_esc = 0;
        else if (P->ff_pend) {
            P->ff_pend = 0;
            if (c >= 0x80 && c < 0x80 + FT_NTOK) fft = c - 0x80;
        } else if (c == FF_X) { ffl = 1; P->ff_pend = 1; }
        else if (!P->in_code) {
            if (c == 0x01) P->ff_esc = 1;
        }
    }
    const int cl = (fft >= 0 && (fft < FT_NTAG || fft == FT_ENDNL)) ? '\n' : c;
    if (P->sx_mask & SX_SURP) {
        P->sx_ema += (P->sx_cost - P->sx_ema) >> SX_SHIFT;
        P->sx_lvl = P->sx_ema < SX_T1 ? 0 : P->sx_ema < SX_T2 ? 1 : P->sx_ema < SX_T3 ? 2 : 3;
        P->sx_pmiss = P->sx_bmiss;
        P->sx_bmiss = 0;
        P->sx_cost = 0;
        P->sx_hist[P->sx_lvl]++;
    }
    {
        U32 key = ((P->word1 * 0x9E3779B1u) ^ (P->word2 * 0x85EBCA77u) ^ (P->word3 * 0xC2B2AE3Du) ^ (P->word0 * 0x27D4EB2Fu)) + 0x165667B1u;
        key ^= key >> 15;
        key *= 0x2C1B3C6Du;
        key ^= key >> 13;
        U32 key2 = ((P->word1 * 0x2545F491u) ^ (P->word2 * 0x9E3779B1u)) + 0x7F4A7C15u;
        key2 ^= key2 >> 16;
        key2 *= 0x85EBCA6Bu;
        key2 ^= key2 >> 13;
        num_byte((NumModel *)P->numv, c, P->in_code, key, key2, fft >= 0 ? 2 + fft : ffl);
    }
    { U32 k2 = (U32)(P->hist & 0xFFFF); P->ind[k2] = (U16)((P->ind[k2] << 8) | (U16)c); }
    { U32 k1 = (U32)(P->hist & 0xFF); P->ind1[k1] = (U16)((P->ind1[k1] << 8) | (U16)c); }
    if (P->lstm_on) lstm_update_byte(&P->lstm2, (U8)c);
    if (P->wlstm_on && P->wlstm_active) {
        wlstm_train_byte(&P->wlstm, (U8)c);
        if (P->wlstm_active == 1 && (c == 0x02 || c == 0x03)) {
            rnn_forward(&P->wlstm, (uint16_t)(P->wlstm_wbase + c));
        } else if (P->wlstm_active == 1 && (kind == 3 || kind == 4)) {
            rnn_forward(&P->wlstm, (uint16_t)(P->wlstm_wbase + c));
            P->wlstm_active = kind == 4 ? 3 : 2;
        } else if (P->wlstm_active == 3) {
            rnn_forward(&P->wlstm, (uint16_t)(P->wlstm_wbase + c));
            P->wlstm_active = 2;
        } else {
            P->wlstm_active = 0;
        }
    }
    sm_update_byte(&P->sm, (U8)c, fft, ffl);
    P->hist = (P->hist << 8) | (U64)c;
    P->pos++;
    P->c0 = 1;
    P->bitpos = 0;
    P->cls = (P->cls << 4) | byte_class(c);
    P->cls64 = (P->cls64 << 4) | byte_class(c);
    {
        int bt = c == '(' ? 1 : c == '[' ? 2 : c == '{' ? 3 : c == '<' ? 4 : 0;
        int ct = c == ')' ? 1 : c == ']' ? 2 : c == '}' ? 3 : c == '>' ? 4 : 0;
        if (bt) { P->brk = (P->brk << 4) | (U32)bt; P->brk_n++; }
        else if (ct) { if (P->brk_n > 0 && (int)(P->brk & 15) == ct) { P->brk >>= 4; P->brk_n--; } }
        else if (c == '"') {
            if (P->brk_n > 0 && (P->brk & 15) == 5) { P->brk >>= 4; P->brk_n--; }
            else { P->brk = (P->brk << 4) | 5u; P->brk_n++; }
        }
        if (P->brk_n > 12) { P->brk = 0; P->brk_n = 0; }
    }
    if (c == '.' || c == '!' || c == '?' || cl == '\n') P->nwsent = 0;
    {
        const int is_c1 = kind == 2 || fft >= 0, is_pf = kind == 3 || kind == 4;
        int lc = (c >= 'A' && c <= 'Z') ? c + 32 : c;
        int w_closed = 0;
        if (P->in_code == 2) {
            P->code_mid = c;
            P->word0 = (P->word0 + (U32)c + 1) * 0x2F0F1D3u;
            P->in_code = 3;
        } else if (P->in_code) {
            const int three = P->in_code == 3;
            U32 w = three ? (((U32)P->code_first * 0x2F0F1D3u + (U32)P->code_mid * 0x01000193u + (U32)c + 11) * 0x9E3779B1u | 1u)
                          : (((U32)P->code_first * 0x2F0F1D3u + (U32)c + 7) * 0x9E3779B1u | 1u);
            P->word3 = P->word2; P->word2 = P->word1; P->word1 = w; P->word0 = 0;
            P->in_code = 0;
            w_closed = 1;
            if (three || !(P->code_first == 0x14 && c >= 0x80 && c <= 0xBF - W_N1)) { P->cw2 = P->cw1; P->cw1 = w; }
        } else if (is_c1 || is_pf) {
            if (P->word0) { P->word3 = P->word2; P->word2 = P->word1; P->word1 = P->word0; P->word0 = 0; w_closed = 1;
                            P->cw2 = P->cw1; P->cw1 = P->word1; }
            if (is_c1) {
                U32 w = ((U32)c * 0x2F0F1D3u + 3) * 0x9E3779B1u | 1u;
                P->word3 = P->word2; P->word2 = P->word1; P->word1 = w;
                w_closed = 1;
            } else {
                P->in_code = kind == 4 ? 2 : 1; P->code_first = c;
                P->word0 = (U32)c * 0x01000193u + 1;
            }
        } else if (lc >= 'a' && lc <= 'z') {
            P->word0 = (P->word0 + (U32)lc + 1) * 0x2F0F1D3u;
        } else if (P->word0) {
            P->word3 = P->word2; P->word2 = P->word1;
            P->word1 = P->word0;
            P->word0 = 0;
            w_closed = 1;
            P->cw2 = P->cw1; P->cw1 = P->word1;
        }
        if (w_closed && P->nwsent < 255) P->nwsent++;
        if (P->wlstm_on) {
            if (w_closed) P->wlstm_dirty = 1;
            if (P->wlstm_dirty && P->word0 == 0 && !P->in_code &&
                (c == ' ' || cl == '\n' || c == '[' || c == '(' || c == '"' || c == '|' || c == '=')) {
                U32 wh = P->word1;
                if (P->wlstm_wbase > 2048) wh ^= wh >> 14;
                rnn_forward(&P->wlstm, (uint16_t)(wh & (U32)(P->wlstm_wbase - 1)));
                P->wlstm_dirty = 0;
                P->wlstm_active = 1;
            }
        }
    }
    if (c == '<') P->in_tag = 1;
    else if (c == '>') P->in_tag = 0;
    if (c == '[' && prev == '[') P->in_link = 1;
    else if (c == ']' && prev == ']') P->in_link = 0;
    if (c == '{' && prev == '{') { if (P->tpl < 3) P->tpl++; }
    else if (c == '}' && prev == '}') { if (P->tpl > 0) P->tpl--; }
    if (c == '&') P->in_ent = 1;
    else if (c == ';' || c == ' ' || cl == '\n') P->in_ent = 0;
    if (fft >= 0 && fft <= FT_ENDNL) P->in_tag = 0;
    if (cl == '\n') {
        P->col = 0;
        P->line_first = 0;
    } else {
        if (P->col == 0) P->line_first = c;
        if (P->col < 255) P->col++;
    }
    if (cl == '\n') { P->prev_ls = P->cur_ls; P->cur_ls = P->pos; }
    if (fft >= 0) field_ff(P, c, fft, prev, (int)((P->hist >> 16) & 0xFF));
    else if (!ffl) field_update(P, c, prev, (int)((P->hist >> 16) & 0xFF));
    if (cl == '\n') {
        P->pv_key = P->ln_key; P->pv_mk = P->ln_mk;
        P->ln_key = 0; P->ln_kn = 0; P->ln_mk = 0; P->ln_inmk = 1;
        P->ln_first3 = 0; P->ln_n = 0;
        if (fft == FT_PAGE) {
            P->pg_flag = 0; P->pg_tpl = 0; P->pg_l1 = 0; P->pg_l2 = 0;
            P->pg_has_tpl = 0; P->pg_nl = 0; P->pg_lock = 0;
            P->brk = 0; P->brk_n = 0;
        }
    } else {
        if (P->ln_n < 4) {
            if (P->ln_n == 3 && (P->ln_first3 & 0xFFFFFF) == 0x20203Cu && c != '/') {
                P->pg_flag = 0; P->pg_tpl = 0; P->pg_l1 = 0; P->pg_l2 = 0;
                P->pg_has_tpl = 0; P->pg_nl = 0; P->pg_lock = 0;
                P->brk = 0; P->brk_n = 0;
            }
            P->ln_first3 = (P->ln_first3 << 8) | (U32)c;
            P->ln_n++;
        }
        int mk = c == ' ' || c == '*' || c == '#' || c == ':' || c == ';' || c == '[' || c == '\'' ||
                 c == '"' || c == '{' || c == '|' || c == '!' || c == '=';
        if (P->ln_inmk && mk) {
            P->ln_mk = (P->ln_mk + (U32)c + 1) * 0x9E3779B1u;
        } else {
            P->ln_inmk = 0;
            if (P->ln_kn < 3) { P->ln_key = (P->ln_key << 8) | (U32)c; P->ln_kn++; }
        }
    }
    P->wstate = P->in_tag | (P->in_link << 1) | (P->tpl << 2) | (P->in_ent << 4) |
                (line_type(P->line_first) << 5);
    if (P->mlen > 0 && P->mbyte >= 0) {
        if (P->mlen < 65535) P->mlen++;
        P->mptr++;
    } else {
        P->mlen = 0;
    }
    if (P->pos >= 8) {
        if (P->v33 & V33_MM2) {
            U32 h8 = (hash64(P->hist) >> (33 - P->mm_bits)) << 1;
            U32 h4 = (hash64(P->hist & 0xFFFFFFFFULL) >> (33 - P->mm_bits)) << 1;
            if (P->mlen == 0) {
                int bl = 0;
                U64 bc = 0;
                for (int w = 0; w < 2; w++) {
                    U64 cand = P->mm8[h8 + (U32)w];
                    if (cand > 0 && cand < P->pos) {
                        int l = 0;
                        while (l < 65535 && (U64)l < cand && P->buf[cand - 1 - l] == P->buf[P->pos - 1 - l]) l++;
                        if (l > bl) { bl = l; bc = cand; }
                    }
                }
                if (bl >= 6) {
                    P->mlen = bl;
                    P->mptr = bc;
                } else {
                    bl = 0;
                    bc = 0;
                    for (int w = 0; w < 2; w++) {
                        U64 cand = P->mm4[h4 + (U32)w];
                        if (cand > 0 && cand < P->pos) {
                            int l = 0;
                            while (l < 65535 && (U64)l < cand && P->buf[cand - 1 - l] == P->buf[P->pos - 1 - l]) l++;
                            if (l > bl) { bl = l; bc = cand; }
                        }
                    }
                    if (bl >= 4) {
                        P->mlen = bl;
                        P->mptr = bc;
                    }
                }
            }
            P->mm8[h8 + 1] = P->mm8[h8];
            P->mm8[h8] = (U32)P->pos;
            P->mm4[h4 + 1] = P->mm4[h4];
            P->mm4[h4] = (U32)P->pos;
        } else {
            U32 h8 = hash64(P->hist) >> (32 - P->mm_bits);
            U32 h4 = hash64(P->hist & 0xFFFFFFFFULL) >> (32 - P->mm_bits);
            if (P->mlen == 0) {
                U64 cand = P->mm8[h8];
                if (cand > 0 && cand < P->pos) {
                    int l = 0;
                    while (l < 65535 && (U64)l < cand && P->buf[cand - 1 - l] == P->buf[P->pos - 1 - l]) l++;
                    if (l >= 6) {
                        P->mlen = l;
                        P->mptr = cand;
                    }
                }
                if (P->mlen == 0) {
                    cand = P->mm4[h4];
                    if (cand > 0 && cand < P->pos) {
                        int l = 0;
                        while (l < 65535 && (U64)l < cand && P->buf[cand - 1 - l] == P->buf[P->pos - 1 - l]) l++;
                        if (l >= 4) {
                            P->mlen = l;
                            P->mptr = cand;
                        }
                    }
                }
            }
            P->mm8[h8] = (U32)P->pos;
            P->mm4[h4] = (U32)P->pos;
        }
    }
    P->mbyte = (P->mlen > 0) ? P->buf[P->mptr] : -1;
}
static void pred_update(Predictor *P, int y) {
    pred_learn_bit(P, y);
    if (P->bitpos == 8) {
        pred_byte_advance(P, P->c0 & 0xFF);
        pred_byte_contexts(P);
        pt_byte(P);
        if (P->run_n) run_byte(P);
    } else if (P->bitpos == 4) {
        pred_set_buckets(P);
    }
}
static void *xmalloc(size_t n) {
    void *p = malloc(n);
    if (!p) { fprintf(stderr, "Sin memoria. Prueba con MEM menor.\n"); exit(1); }
    return p;
}
#define NIVEL_MAX 6
static const int nivel_lstm[NIVEL_MAX + 1] = {0, 0, 32, 64, 128, 128, 256};
static U32 nivel_mask(int nivel) {
    if (nivel == 0) return 0x1FFFu;
    if (nivel == 1) return 0x3FFFFu | (1u << M_ALPHA) | (1u << M_PAGE) | MASK_V21;
    return 0x3FFFFu | (1u << M_ALPHA) | (1u << M_CONTENT) | (1u << M_PAGE) | MASK_V21;
}
static void pred_init(Predictor *P, int tb, U32 mask, int nivel, int feats, const U8 *buf, int sx, int mx) {
    const int tmem = g_tmem;
    memset(P, 0, sizeof(*P));
    P->v33 = g_v33 & V33_ALL;
    P->mask = mask & MASK_ALL;
    P->compact = (tmem & TMEM_U16) != 0;
    const int split = (tmem & TMEM_SPLIT) != 0;
    U64 tbytes = 0;
    for (int i = 0; i < NMOD; i++) {
        if (!(P->mask & (1u << i))) continue;
        int k = P->nm++;
        P->mid[k] = i;
        if (i == M_O1) {
            P->o1 = (U32 *)xmalloc(256 * 256 * sizeof(U32));
            for (size_t j = 0; j < 256 * 256; j++) P->o1[j] = SLOT_INIT;
            tbytes += 256 * 256 * sizeof(U32);
        } else {
            int delta = split ? (int)mod_tb_delta[i] : 0;
            if (split && (P->v33 & V33_TUNE)) {
                if (i == M_FIELD) delta = 1;
                else if (i == M_CLASS8 || i == M_SHAPE) delta = -2;
            }
            int tbi = tb + delta;
            if (P->v33 & V33_TUNE) {
                if ((i == M_O2 || i == M_SPARSE) && tbi > 19) tbi = 19;
                if (i == M_IND1 && tbi > 20) tbi = 20;
            }
            if (tbi < 10) tbi = 10;
            if (tbi > 28) tbi = 28;
            P->bmask[i] = (1u << tbi) - 1;
            size_t nslots = ((size_t)1 << tbi) * 16;
            size_t bytes = nslots * (P->compact ? sizeof(U16) : sizeof(U32));
            void *mem = NULL;
            if (posix_memalign(&mem, 64, bytes) != 0) { fprintf(stderr, "Sin memoria. Prueba con MEM menor.\n"); exit(1); }
            memset(mem, 0, bytes);
            if (P->compact) P->tab16[i] = (U16 *)mem;
            else P->tab[i] = (U32 *)mem;
            tbytes += bytes;
        }
        if (P->compact) {
            for (int s = 0; s < 256; s++) P->psm[k][s] = st_pinit[s];
        }
    }
    g_tab_bytes = tbytes;
    for (int i = 0; i < 256; i++) P->o0[i] = SLOT_INIT;
    for (int i = 0; i < NMOD; i++)
        for (int j = 0; j < 64 * 8; j++) P->hsm[i][j] = SLOT_INIT;
    for (int i = 0; i < 64; i++) P->msm[i] = SLOT_INIT;
    P->mm_bits = (tb + 3 > 25) ? 25 : (tb + 3);
    P->mm8 = (U32 *)calloc((size_t)1 << P->mm_bits, sizeof(U32));
    P->mm4 = (U32 *)calloc((size_t)1 << P->mm_bits, sizeof(U32));
    if (!P->mm8 || !P->mm4) { fprintf(stderr, "Sin memoria (match)\n"); exit(1); }
    P->s2 = (feats & FEAT_S2) != 0;
    P->nsel_base = nivel >= 1 ? (P->s2 ? 6 : 5) : 3;
    P->sx_mask = sx & SX_ALL;
    P->nsel = P->nsel_base + ((P->sx_mask & SX_MIX) ? 1 : 0);
    P->mx = mx;
    P->me1 = mx >= 1 ? P->nsel++ : -1;
    P->me2 = mx >= 2 ? P->nsel++ : -1;
    P->pt = g_pt & PT_ALL;
    P->pt_sel = (P->pt & PT_RSEL) ? P->nsel++ : -1;
    P->pt_n = ((P->pt & PT_2V) ? 2 : 0) + ((P->pt & PT_REB) ? 2 : 0);
    P->pt_tb = tb + 3 > 24 ? 24 : tb + 3;
    P->lr1 = P->s2 ? 4 : 6;
    P->lr2 = P->s2 ? 3 : 2;
    P->apm_o3 = nivel >= 1;
    P->lstm_on = nivel_lstm[nivel] > 0;
    P->wlstm_on = (feats & FEAT_WLSTM) != 0;
    P->ff_on = (feats & FEAT_FF) != 0;
    {
        int k = 2 * P->nm + 3;
        P->ix_struct = k++;
        P->ix_wlstm = P->wlstm_on ? k++ : -1;
        P->ix_lstm = P->lstm_on ? k++ : -1;
        P->ix_match = k++;
        P->nin_core = k;
    }
    P->nin = P->nin_core + 1;
    P->pt_ix = P->nin;
    P->nin += 2 * P->pt_n;
    P->alr = g_alr;
    P->run_n = g_run;
    if (P->run_n) {
        P->run_ix = P->nin;
        P->nin += P->run_n;
        for (int k = 0; k < P->run_n; k++) {
            P->run_t[k] = (U32 *)calloc((size_t)1 << 22, sizeof(U32));
            if (!P->run_t[k]) { fprintf(stderr, "Sin memoria (run)\n"); exit(1); }
            for (int j = 0; j < 16 * 8; j++) { int v = 40000 + (j / 8) * 1600; P->run_sm[k][j] = (U16)(v > 64000 ? 64000 : v); }
        }
    }
    for (int k = 0; k < P->pt_n; k++) {
        P->pt_f[k] = (U16 *)xmalloc(sizeof(U16) << P->pt_tb);
        P->pt_s[k] = (U16 *)xmalloc(sizeof(U16) << P->pt_tb);
        for (size_t j = 0; j < ((size_t)1 << P->pt_tb); j++) P->pt_f[k][j] = P->pt_s[k][j] = 32768;
    }
    if (P->pt & PT_APM) apm_init(&P->pt_a, PTV == 1 ? 16 * 256 : 65536, PTV == 1 ? 7 : 4);
    if (P->pt & (PT_REB | PT_RSEL | PT_APM)) {
        P->pt_last = (U32 *)calloc((size_t)1 << 22, sizeof(U32));
        if (!P->pt_last) { fprintf(stderr, "Sin memoria (peter)\n"); exit(1); }
    }
    P->nin_pad = (P->nin + 7) & ~7;
    {
        P->numv = malloc(sizeof(NumModel));
        P->nw = (int *)malloc(sizeof(int) * (3 << NUM_NH) * 8 * (2 * NUM_NH + 1));
        if (!P->numv || !P->nw) { fprintf(stderr, "Sin memoria (modelo numerico)\n"); exit(1); }
        num_init((NumModel *)P->numv);
        for (int i = 0; i < (3 << NUM_NH) * 8 * (2 * NUM_NH + 1); i++)
            P->nw[i] = (i % (2 * NUM_NH + 1) == 2 * NUM_NH) ? 0 : (1 << 14);
    }
    if (P->lstm_on) {
        lstm_init(&P->lstm2, 0.003f, nivel_lstm[nivel], nivel >= 5 ? LSTM_T5 : LSTM_T);
    }
    P->wlstm_wbase = g_wl16 ? 16384 : 2048;
    if (P->wlstm_on) wlstm_init(&P->wlstm, 0.004f, WLSTM_H, P->wlstm_wbase + 256);
    sm_init(&P->sm);
    P->nsets[0] = 256 * 4;
    P->nsets[1] = 256 * 8;
    P->nsets[2] = 128 * 8;
    P->nsets[3] = (NMOD + 1) * 8;
    P->nsets[4] = 256 * 8;
    P->nsets[5] = 65536 * 8;
    if (P->sx_mask & SX_MIX) P->nsets[P->nsel_base] = 16 * 256;
    if (P->me1 >= 0) P->nsets[P->me1] = 256 * 256;
    if (P->me2 >= 0) P->nsets[P->me2] = P->mx == 2 ? 256 * 256 : 128 * 256;
    if (P->pt_sel >= 0) P->nsets[P->pt_sel] = 16 * 256;
    P->ind = (U16 *)calloc(65536, sizeof(U16));
    int init_w = (1 << 16) / P->nin;
    for (int s = 0; s < P->nsel; s++) {
        size_t n = (size_t)P->nsets[s] * P->nin_pad;
        void *mem = NULL;
        if (posix_memalign(&mem, 64, n * sizeof(int)) != 0) { fprintf(stderr, "Sin memoria. Prueba con MEM menor.\n"); exit(1); }
        P->w1[s] = (int *)mem;
        if (P->alr) {
            P->mcnt[s] = (U16 *)calloc((size_t)P->nsets[s], sizeof(U16));
            if (!P->mcnt[s]) { fprintf(stderr, "Sin memoria (alr)\n"); exit(1); }
        }
        for (size_t i = 0; i < n; i++) {
            int col = (int)(i % (size_t)P->nin_pad);
            P->w1[s][i] = col >= P->nin ? 0 : (col == P->nm + 2) ? 0 : init_w;
        }
    }
    for (int i = 0; i < 256 * (P->nsel + 1); i++)
        P->w2[i] = (i % (P->nsel + 1) == P->nsel) ? 0 : (1 << 16) / P->nsel;
    P->n2 = 1;
    for (int f = 1; f < 3; f++) {
        if (!(P->sx_mask & sx_fbit[f])) continue;
        P->n2++;
        const size_t n2 = (size_t)16 * 256 * (size_t)(P->nsel + 1);
        int *w = (int *)xmalloc(n2 * sizeof(int));
        for (size_t i = 0; i < n2; i++) w[i] = (i % (size_t)(P->nsel + 1) == (size_t)P->nsel) ? 0 : (1 << 16) / P->nsel;
        P->w2e[f] = w;
    }
    apm_init(&P->a2, 65536, 7);
    apm_init(&P->a3, 65536, 7);
    if (P->apm_o3) apm_init(&P->a5, 1 << 18, 7);
    P->a6_on = nivel >= 5 && P->lstm_on;
    if (P->a6_on) apm_init(&P->a6, 64 * 256, 7);
    P->a7_on = P->s2 && nivel >= 1;
    if (P->a7_on) apm_init(&P->a7, 33 * 256, 7);
    if (P->v33 & V33_APM2) {
        apm_init(&P->a8, 65536, 7);
        apm_init(&P->a9, 32768, 7);
        apm_init(&P->a10, 65536, 6);
    }
    P->buf = buf;
    P->mbyte = -1;
    P->c0 = 1;
    pred_byte_contexts(P);
}
static void pred_free(Predictor *P) {
    for (int i = 0; i < NMOD; i++) { free(P->tab[i]); free(P->tab16[i]); }
    free(P->o1);
    for (int s = 0; s < P->nsel; s++) free(P->w1[s]);
    free(P->mm8);
    free(P->mm4);
    free(P->a2.t);
    free(P->a3.t);
    free(P->a5.t);
    if (P->a6_on) free(P->a6.t);
    if (P->a7_on) free(P->a7.t);
    if (P->v33 & V33_APM2) { free(P->a8.t); free(P->a9.t); free(P->a10.t); }
    for (int f = 1; f < 3; f++) free(P->w2e[f]);
    free(P->ind);
    if (P->lstm_on) rnn_free(&P->lstm2);
    if (P->wlstm_on) rnn_free(&P->wlstm);
    num_free((NumModel *)P->numv);
    free(P->numv);
    free(P->nw);
    for (int k = 0; k < P->pt_n; k++) { free(P->pt_f[k]); free(P->pt_s[k]); }
    free(P->pt_last);
    for (int k = 0; k < P->run_n; k++) free(P->run_t[k]);
    for (int s = 0; s < P->nsel; s++) free(P->mcnt[s]);
    if (P->pt & PT_APM) free(P->pt_a.t);
}
static void buf_flush(Buf *b) {
    if (!b->fp || !b->n) return;
    if (fwrite(b->d, 1, b->n, b->fp) != b->n) { fprintf(stderr, "Error escribiendo el archivo de salida\n"); exit(1); }
    fflush(b->fp);
    b->flushed += b->n;
    b->n = 0;
}
static void buf_write(Buf *b, const U8 *s, size_t n) {
    if (n == 0) return;
    buf_reserve(b, n);
    memcpy(b->d + b->n, s, n);
    b->n += n;
}
static void put_u64(Buf *b, U64 v, int nbytes) {
    for (int i = 0; i < nbytes; i++) buf_put(b, (U8)(v >> (8 * i)));
}
static U32 crc32_buf(const U8 *p, U64 n) {
    static U32 t[256];
    static int ready = 0;
    if (!ready) {
        for (U32 i = 0; i < 256; i++) {
            U32 c = i;
            for (int k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            t[i] = c;
        }
        ready = 1;
    }
    U32 c = 0xFFFFFFFFu;
    for (U64 i = 0; i < n; i++) c = t[(c ^ p[i]) & 255] ^ (c >> 8);
    return c ^ 0xFFFFFFFFu;
}
static U64 get_u64(const U8 *p, int nbytes) {
    U64 v = 0;
    for (int i = 0; i < nbytes; i++) v |= (U64)p[i] << (8 * i);
    return v;
}
#define W_ESC 0x01
#define W_CAP 0x02
#define W_ALLCAP 0x03
#define W_MAXLEN 48
static U8 w_c1[14];
static U8 w_pf[26];
static U8 w_second[190];
static int w_second_idx[256];
static int w_ncodes;
static int w_three = 0, w_npf2 = 26;
#define W3_BASE (14 + 24 * 190)
#define W3_N (2 * 190 * 190)
#ifndef W3_MIN_COUNT
#define W3_MIN_COUNT 4
#endif
static void wrt_layout(int three) {
    w_three = three;
    w_npf2 = three ? 24 : 26;
    w_kind[0xFE] = w_kind[0xFF] = (U8)(three ? 4 : 3);
    w_ncodes = W_N1 + w_npf2 * 190 + (three ? W3_N : 0);
}
static void wrt_init(void) {
    int k = 0;
    for (int b = 0x04; b <= 0x08; b++) w_c1[k++] = (U8)b;
    for (int b = 0x0B; b <= 0x13; b++) w_c1[k++] = (U8)b;
    k = 0;
    for (int b = 0x14; b <= 0x1F; b++) w_pf[k++] = (U8)b;
    w_pf[k++] = 0x7F; w_pf[k++] = 0xC0; w_pf[k++] = 0xC1;
    for (int b = 0xF5; b <= 0xFF; b++) w_pf[k++] = (U8)b;
    k = 0;
    for (int b = 0x80; b <= 0xFF; b++) w_second[k++] = (U8)b;
    for (int b = 'a'; b <= 'z'; b++) w_second[k++] = (U8)b;
    for (int b = 'A'; b <= 'Z'; b++) w_second[k++] = (U8)b;
    for (int b = '0'; b <= '9'; b++) w_second[k++] = (U8)b;
    for (int i = 0; i < 256; i++) { w_kind[i] = 0; w_second_idx[i] = -1; }
    w_kind[0x01] = w_kind[0x02] = w_kind[0x03] = 1;
    for (int i = 0; i < W_N1; i++) w_kind[w_c1[i]] = 2;
    for (int i = 0; i < 26; i++) w_kind[w_pf[i]] = 3;
    for (int i = 0; i < 190; i++) w_second_idx[w_second[i]] = i;
    wrt_layout(0);
}
static inline int is_letter(int c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }
static int word_key(const U8 *w, int len, U8 *key, int *cap) {
    int nup = 0;
    for (int i = 0; i < len; i++) nup += (w[i] >= 'A' && w[i] <= 'Z');
    int first_up = (w[0] >= 'A' && w[0] <= 'Z');
    int c;
    if (nup == 0) c = 0;
    else if (nup == 1 && first_up) c = 1;
    else if (nup == len && len >= 2) c = 2;
    else return 0;
    for (int i = 0; i < len; i++) key[i] = (w[i] >= 'A' && w[i] <= 'Z') ? (U8)(w[i] + 32) : w[i];
    *cap = c;
    return 1;
}
static U64 camel_end(const U8 *in, U64 s, U64 j) {
    for (U64 k = s + 1; k < j; k++) {
        int up0 = in[k - 1] >= 'A' && in[k - 1] <= 'Z', up1 = in[k] >= 'A' && in[k] <= 'Z';
        if (!up0 && up1) return k;
        if (up0 && up1 && k + 1 < j && in[k + 1] >= 'a' && in[k + 1] <= 'z') return k;
    }
    return j;
}
typedef struct {
    U32 *slot;
    U32 mask;
    U32 *off;
    U8 *len;
    U64 *count;
    U32 n, cap;
    Buf store;
} WordTab;
static U32 fnv1a_hash(const U8 *k, U32 len) {
    U32 h = 2166136261u;
    for (U32 i = 0; i < len; i++) h = (h ^ k[i]) * 16777619u;
    return h ^ (h >> 15);
}
static void wt_init(WordTab *t, U32 slots_bits) {
    memset(t, 0, sizeof(*t));
    t->mask = (1u << slots_bits) - 1;
    t->slot = (U32 *)calloc((size_t)t->mask + 1, sizeof(U32));
    t->cap = 1 << 16;
    t->off = (U32 *)malloc(t->cap * sizeof(U32));
    t->len = (U8 *)malloc(t->cap);
    t->count = (U64 *)malloc(t->cap * sizeof(U64));
    if (!t->slot || !t->off || !t->len || !t->count) { fprintf(stderr, "Sin memoria (diccionario)\n"); exit(1); }
}
static void wt_free(WordTab *t) {
    free(t->slot); free(t->off); free(t->len); free(t->count); free(t->store.d);
}
static void wt_grow_slots(WordTab *t) {
    U32 nmask = t->mask * 2 + 1;
    U32 *ns = (U32 *)calloc((size_t)nmask + 1, sizeof(U32));
    if (!ns) { fprintf(stderr, "Sin memoria (diccionario)\n"); exit(1); }
    for (U32 e = 0; e < t->n; e++) {
        U32 i = fnv1a_hash(t->store.d + t->off[e], (U32)t->len[e]) & nmask;
        while (ns[i]) i = (i + 1) & nmask;
        ns[i] = e + 1;
    }
    free(t->slot);
    t->slot = ns;
    t->mask = nmask;
}
static long wt_find(WordTab *t, const U8 *k, int len, int add) {
    U32 i = fnv1a_hash(k, (U32)len) & t->mask;
    while (t->slot[i]) {
        U32 e = t->slot[i] - 1;
        if (t->len[e] == len && memcmp(t->store.d + t->off[e], k, (size_t)len) == 0) return (long)e;
        i = (i + 1) & t->mask;
    }
    if (!add) return -1;
    if (t->n == t->cap) {
        t->cap *= 2;
        t->off = (U32 *)realloc(t->off, t->cap * sizeof(U32));
        t->len = (U8 *)realloc(t->len, t->cap);
        t->count = (U64 *)realloc(t->count, t->cap * sizeof(U64));
        if (!t->off || !t->len || !t->count) { fprintf(stderr, "Sin memoria (diccionario)\n"); exit(1); }
    }
    U32 e = t->n++;
    t->off[e] = (U32)t->store.n;
    t->len[e] = (U8)len;
    t->count[e] = 0;
    buf_write(&t->store, k, (size_t)len);
    t->slot[i] = e + 1;
    if ((U64)t->n * 2 > (U64)t->mask) wt_grow_slots(t);
    return (long)e;
}
static const WordTab *g_sort_tab;
static double *g_sort_score;
static int cmp_score(const void *a, const void *b) {
    U32 x = *(const U32 *)a, y = *(const U32 *)b;
    if (g_sort_score[x] > g_sort_score[y]) return -1;
    if (g_sort_score[x] < g_sort_score[y]) return 1;
    int lx = g_sort_tab->len[x], ly = g_sort_tab->len[y];
    int c = memcmp(g_sort_tab->store.d + g_sort_tab->off[x], g_sort_tab->store.d + g_sort_tab->off[y],
                   (size_t)(lx < ly ? lx : ly));
    if (c) return c;
    return lx - ly;
}
static int cmp_count(const void *a, const void *b) {
    U32 x = *(const U32 *)a, y = *(const U32 *)b;
    if (g_sort_tab->count[x] > g_sort_tab->count[y]) return -1;
    if (g_sort_tab->count[x] < g_sort_tab->count[y]) return 1;
    return cmp_score(a, b);
}
static int cmp_alpha(const void *a, const void *b) {
    U32 x = *(const U32 *)a, y = *(const U32 *)b;
    int lx = g_sort_tab->len[x], ly = g_sort_tab->len[y];
    int c = memcmp(g_sort_tab->store.d + g_sort_tab->off[x], g_sort_tab->store.d + g_sort_tab->off[y],
                   (size_t)(lx < ly ? lx : ly));
    if (c) return c;
    return lx - ly;
}
#define DM_TOP 1000
#define DM_K 52
#define DM_FIX W_N1
static int dm_ilg(U32 x) {
    if (!x) return 0;
    int b = 31 - __builtin_clz(x);
    U32 frac = b >= 8 ? (x >> (b - 8)) & 255 : (x << (8 - b)) & 255;
    return b * 256 + (int)frac;
}
static double dm_dot(const float *a, const float *b, int D) {
    double s = 0;
    for (int d = 0; d < D; d++) s += (double)a[d] * (double)b[d];
    return s;
}
static double dm_sdot(const U32 *xo, const U32 *xi, const float *xv, U32 r, const float *c) {
    double s = 0;
    for (U32 q = xo[r]; q < xo[r + 1]; q++) s += (double)xv[q] * (double)c[xi[q]];
    return s;
}
static void dm_normalize(float *v, int D) {
    double s2 = dm_dot(v, v, D);
    float nr = s2 > 0 ? (float)sqrt(s2) : 1.0f;
    for (int d = 0; d < D; d++) v[d] /= nr;
}
static void dict_magnet_order(U32 *ids, U32 m, WordTab *t, const U8 *in, U64 n) {
    if (m <= DM_FIX + 4 * DM_K) return;
    const U32 R = m - DM_FIX;
    const int K = DM_K;
    const int D = 2 * (DM_TOP + 1);
    int *rank = (int *)malloc((size_t)t->n * sizeof(int));
    U32 *F = (U32 *)calloc((size_t)R * D, sizeof(U32));
    float *C = (float *)malloc((size_t)DM_K * D * sizeof(float));
    int *lab = (int *)malloc((size_t)R * sizeof(int));
    double *dist = (double *)malloc((size_t)R * sizeof(double));
    U32 *tmp = (U32 *)malloc((size_t)m * sizeof(U32));
    double *acc = (double *)malloc((size_t)DM_K * D * sizeof(double));
    int cnt[DM_K];
    if (!rank || !F || !C || !lab || !dist || !tmp || !acc) { fprintf(stderr, "Sin memoria (imanes del diccionario)\n"); exit(1); }
    for (U32 e = 0; e < t->n; e++) rank[e] = -1;
    for (U32 k = 0; k < m; k++) rank[ids[k]] = (int)k;
    U8 key[W_MAXLEN];
    int tp = -1, tc = -1;
    U64 i = 0;
    while (i < n) {
        if (!is_letter(in[i])) { i++; continue; }
        U64 j = i;
        while (j < n && is_letter(in[j])) j++;
        for (U64 s0 = i; s0 < j;) {
            U64 e0 = camel_end(in, s0, j);
            int len = (int)(e0 - s0), cap, tok = -1;
            if (len <= W_MAXLEN && word_key(in + s0, len, key, &cap)) {
                long e = wt_find(t, key, len, 0);
                if (e >= 0) tok = rank[e];
            }
            if (tc >= DM_FIX) {
                U32 *f = F + (size_t)(tc - DM_FIX) * D;
                f[(tp >= 0 && tp < DM_TOP) ? tp : DM_TOP]++;
                f[DM_TOP + 1 + ((tok >= 0 && tok < DM_TOP) ? tok : DM_TOP)]++;
            }
            tp = tc; tc = tok;
            s0 = e0;
        }
        i = j;
    }
    U32 *xo = (U32 *)malloc(((size_t)R + 1) * sizeof(U32));
    size_t nnz = 0;
    for (size_t q = 0; q < (size_t)R * D; q++) nnz += F[q] != 0;
    U32 *xi = (U32 *)malloc((nnz ? nnz : 1) * sizeof(U32));
    float *xv = (float *)malloc((nnz ? nnz : 1) * sizeof(float));
    if (!xo || !xi || !xv) { fprintf(stderr, "Sin memoria (imanes del diccionario)\n"); exit(1); }
    nnz = 0;
    for (U32 r = 0; r < R; r++) {
        const U32 *f = F + (size_t)r * D;
        xo[r] = (U32)nnz;
        double s2 = 0;
        for (int d = 0; d < D; d++)
            if (f[d]) { float v = (float)dm_ilg(f[d] + 1) * (1.0f / 256.0f); xi[nnz] = (U32)d; xv[nnz] = v; s2 += (double)v * v; nnz++; }
        float nr = s2 > 0 ? (float)sqrt(s2) : 1.0f;
        for (size_t q = xo[r]; q < nnz; q++) xv[q] /= nr;
    }
    xo[R] = (U32)nnz;
    memset(C, 0, (size_t)DM_K * D * sizeof(float));
    for (U32 q = xo[0]; q < xo[1]; q++) C[xi[q]] = xv[q];
    for (U32 r = 0; r < R; r++) dist[r] = 2.0 - 2.0 * dm_sdot(xo, xi, xv, r, C);
    U64 rng = 0x9E3779B97F4A7C15ULL;
    for (int k = 1; k < K; k++) {
        double tot = 0;
        for (U32 r = 0; r < R; r++) tot += dist[r] > 0 ? dist[r] : 0;
        rng = rng * 6364136223846793005ULL + 1442695040888963407ULL;
        double target = (double)(rng >> 11) * (1.0 / 9007199254740992.0) * tot, acc = 0;
        U32 pick = R - 1;
        for (U32 r = 0; r < R; r++) { acc += dist[r] > 0 ? dist[r] : 0; if (acc >= target && dist[r] > 0) { pick = r; break; } }
        float *ck = C + (size_t)k * D;
        for (U32 q = xo[pick]; q < xo[pick + 1]; q++) ck[xi[q]] = xv[q];
        for (U32 r = 0; r < R; r++) {
            double dd = 2.0 - 2.0 * dm_sdot(xo, xi, xv, r, ck);
            if (dd < dist[r]) dist[r] = dd;
        }
    }
    for (int it = 0; it < 30; it++) {
        int changed = 0;
        for (U32 r = 0; r < R; r++) {
            int best = 0; double bs = -1e300;
            for (int k = 0; k < K; k++) { double sc = dm_sdot(xo, xi, xv, r, C + (size_t)k * D); if (sc > bs) { bs = sc; best = k; } }
            if (it == 0 || lab[r] != best) changed++;
            lab[r] = best;
        }
        if (it > 0 && !changed) break;
        memset(acc, 0, (size_t)DM_K * D * sizeof(double));
        memset(cnt, 0, sizeof(cnt));
        for (U32 r = 0; r < R; r++) {
            double *a = acc + (size_t)lab[r] * D;
            for (U32 q = xo[r]; q < xo[r + 1]; q++) a[xi[q]] += xv[q];
            cnt[lab[r]]++;
        }
        for (int k = 0; k < K; k++) {
            if (!cnt[k]) continue;
            float *ck = C + (size_t)k * D;
            for (int d = 0; d < D; d++) ck[d] = (float)acc[(size_t)k * D + d];
            dm_normalize(ck, D);
        }
    }
    int chain[DM_K], used[DM_K];
    memset(used, 0, sizeof(used));
    int cur = lab[0];
    for (int q = 0; q < K; q++) {
        chain[q] = cur; used[cur] = 1;
        int nb = -1; double bs = -1e300;
        for (int k = 0; k < K; k++)
            if (!used[k]) { double sc = dm_dot(C + (size_t)cur * D, C + (size_t)k * D, D); if (sc > bs) { bs = sc; nb = k; } }
        if (nb < 0) break;
        cur = nb;
    }
    U32 pos = 0;
    for (U32 k = 0; k < DM_FIX; k++) tmp[pos++] = ids[k];
    for (int q = 0; q < K; q++) {
        for (U32 r = 0; r < R; r++) if (lab[r] == chain[q]) tmp[pos++] = ids[DM_FIX + r];
    }
    if (pos == m) memcpy(ids, tmp, (size_t)m * sizeof(U32));
    free(rank); free(F); free(C); free(lab); free(dist); free(tmp); free(acc); free(xo); free(xi); free(xv);
}
static Buf wrt_build_dict(const U8 *in, U64 n) {
    WordTab t;
    wt_init(&t, 20);
    U8 key[W_MAXLEN];
    U64 i = 0;
    while (i < n) {
        if (!is_letter(in[i])) { i++; continue; }
        U64 j = i;
        while (j < n && is_letter(in[j])) j++;
        for (U64 s0 = i; s0 < j;) {
            U64 e0 = camel_end(in, s0, j);
            int len = (int)(e0 - s0);
            int cap;
            if (len <= W_MAXLEN && word_key(in + s0, len, key, &cap)) {
                long e = wt_find(&t, key, len, 1);
                t.count[e]++;
            }
            s0 = e0;
        }
        i = j;
    }
    U32 *ids = (U32 *)malloc((size_t)(t.n ? t.n : 1) * sizeof(U32));
    double *score = (double *)malloc((size_t)(t.n ? t.n : 1) * sizeof(double));
    if (!ids || !score) { fprintf(stderr, "Sin memoria (diccionario)\n"); exit(1); }
    U32 m = 0;
    for (U32 e = 0; e < t.n; e++) {
        score[e] = (double)t.count[e] * ((double)t.len[e] - 1.5);
        if (score[e] > 0) ids[m++] = e;
    }
    g_sort_tab = &t;
    g_sort_score = score;
    qsort(ids, m, sizeof(U32), cmp_score);
    U32 m12 = W_N1 + (U32)w_npf2 * 190;
    U32 m3 = 0;
    if (w_three && m > m12) {
        for (U32 k = m12; k < m && m3 < W3_N; k++) {
            U32 e = ids[k];
            U64 cn = t.count[e];
            int L = t.len[e];
            if (cn >= W3_MIN_COUNT && L > 3 && (U64)(L - 3) * cn > (U64)L + 6) ids[m12 + m3++] = e;
        }
    }
    if (m > m12) m = m12;
    qsort(ids, m, sizeof(U32), cmp_count);
    dict_magnet_order(ids, m, &t, in, n);
    if (m3) qsort(ids + m, m3, sizeof(U32), cmp_alpha);
    m += m3;
    Buf dict = {0};
    for (U32 k = 0; k < m; k++) {
        buf_write(&dict, t.store.d + t.off[ids[k]], t.len[ids[k]]);
        buf_put(&dict, '\n');
    }
    free(ids);
    free(score);
    wt_free(&t);
    return dict;
}
static void code_of(U32 idx, U8 *code, int *clen) {
    if (idx < W_N1) { code[0] = w_c1[idx]; *clen = 1; return; }
    idx -= W_N1;
    if (idx < (U32)w_npf2 * 190) {
        code[0] = w_pf[idx / 190];
        code[1] = w_second[idx % 190];
        *clen = 2;
        return;
    }
    idx -= (U32)w_npf2 * 190;
    code[0] = w_pf[24 + idx / 36100];
    code[1] = w_second[(idx % 36100) / 190];
    code[2] = w_second[idx % 190];
    *clen = 3;
}
static Buf wrt_encode(const U8 *in, U64 n, const U8 *dict, size_t dlen) {
    WordTab t;
    wt_init(&t, 14);
    size_t p = 0;
    while (p < dlen) {
        size_t q = p;
        while (dict[q] != '\n') q++;
        wt_find(&t, dict + p, (int)(q - p), 1);
        p = q + 1;
    }
    Buf out = {0};
    buf_reserve(&out, (size_t)(n / 4 * 3) + 1024);
    U8 key[W_MAXLEN];
    U64 i = 0;
    while (i < n) {
        int c = in[i];
        if (!is_letter(c)) {
            if (w_kind[c]) buf_put(&out, W_ESC);
            buf_put(&out, (U8)c);
            i++;
            continue;
        }
        U64 j = i;
        while (j < n && is_letter(in[j])) j++;
        for (U64 s0 = i; s0 < j;) {
            U64 e0 = camel_end(in, s0, j);
            int len = (int)(e0 - s0);
            int cap;
            long e = -1;
            if (len <= W_MAXLEN && word_key(in + s0, len, key, &cap)) e = wt_find(&t, key, len, 0);
            if (e >= 0) {
                U8 code[3];
                int clen;
                code_of((U32)e, code, &clen);
                if (cap == 1) buf_put(&out, W_CAP);
                else if (cap == 2) buf_put(&out, W_ALLCAP);
                buf_write(&out, code, (size_t)clen);
            } else {
                buf_write(&out, in + s0, (size_t)len);
            }
            s0 = e0;
        }
        i = j;
    }
    wt_free(&t);
    return out;
}
static int wrt_decode(const U8 *in, size_t n, const U8 *dict, size_t dlen, U8 *out, U64 outlen) {
    size_t nw = 0;
    for (size_t k = 0; k < dlen; k++) nw += dict[k] == '\n';
    U32 *woff = (U32 *)malloc((nw + 1) * sizeof(U32));
    U8 *wlen = (U8 *)malloc(nw + 1);
    if (!woff || !wlen) { fprintf(stderr, "Sin memoria (diccionario)\n"); exit(1); }
    size_t p = 0, k = 0;
    while (p < dlen) {
        size_t q = p;
        while (q < dlen && dict[q] != '\n') q++;
        woff[k] = (U32)p;
        wlen[k] = (U8)(q - p);
        k++;
        p = q + 1;
    }
    U64 o = 0;
    int cap = 0, ok = 1;
    size_t i = 0;
    while (i < n && ok) {
        int c = in[i];
        int kind = w_kind[c];
        long idx = -1;
        if (kind == 0) {
            if (o >= outlen) { ok = 0; break; }
            out[o++] = (U8)c;
            i++;
            continue;
        }
        if (c == W_ESC) {
            if (i + 1 >= n || o >= outlen) { ok = 0; break; }
            out[o++] = in[i + 1];
            i += 2;
            continue;
        }
        if (c == W_CAP) { cap = 1; i++; continue; }
        if (c == W_ALLCAP) { cap = 2; i++; continue; }
        if (kind == 2) {
            for (int t = 0; t < W_N1; t++) if (w_c1[t] == c) idx = t;
            i++;
        } else if (kind == 3) {
            if (i + 1 >= n || w_second_idx[in[i + 1]] < 0) { ok = 0; break; }
            int pf = 0;
            for (int t = 0; t < 26; t++) if (w_pf[t] == c) pf = t;
            idx = W_N1 + pf * 190 + w_second_idx[in[i + 1]];
            i += 2;
        } else if (kind == 4) {
            if (i + 2 >= n || w_second_idx[in[i + 1]] < 0 || w_second_idx[in[i + 2]] < 0) { ok = 0; break; }
            idx = W3_BASE + (c == 0xFF ? 36100 : 0) + w_second_idx[in[i + 1]] * 190 + w_second_idx[in[i + 2]];
            i += 3;
        } else {
            ok = 0;
            break;
        }
        if (idx < 0 || (size_t)idx >= nw || o + wlen[idx] > outlen) { ok = 0; break; }
        memcpy(out + o, dict + woff[idx], wlen[idx]);
        if (cap == 1 && wlen[idx]) out[o] = (U8)(out[o] - 32);
        else if (cap == 2) for (int q = 0; q < wlen[idx]; q++) out[o + q] = (U8)(out[o + q] - 32);
        o += wlen[idx];
        cap = 0;
    }
    free(woff);
    free(wlen);
    return ok && o == outlen;
}
static int g_progress = 0;
static double g_t0;
static double now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec + t.tv_nsec * 1e-9;
}
static void progress(const char *what, U64 i, U64 n, size_t outbytes) {
    if (!g_progress || n == 0) return;
    fprintf(stderr, "%s%s %5.1f%% (%llu/%llu MB)", g_lognl ? "" : "\r", what, i * 100.0 / n,
            (unsigned long long)(i >> 20), (unsigned long long)(n >> 20));
    if (outbytes) fprintf(stderr, " | %.2f MB comprimidos", outbytes / 1048576.0);
    if (i > 0) fprintf(stderr, " | quedan ~%.0f min ", (now() - g_t0) * (double)(n - i) / (double)i / 60.0);
    if (g_lognl) fputc('\n', stderr);
    fflush(stderr);
}
#define SX_BLOCK 24
static U64 g_sx_hist[4];
static void sx_put_block(Buf *o, int sx) {
    buf_put(o, 0);
    buf_put(o, (U8)(1 | (sx << 2)));
    put_u64(o, 64, 2);
    put_u64(o, 131072, 4);
    put_u64(o, 256, 2);
    put_u64(o, 4096, 2);
    put_u64(o, 384, 2);
    put_u64(o, 4096, 2);
    put_u64(o, 0x9E3779B97F4A7C15ULL, 8);
}
static int sx_get_block(const U8 *b) {
    const int sx = b[1] >> 2;
    return b[0] == 0 && !(sx & ~SX_ALL) ? sx : 0;
}
static void cm_encode(const U8 *in, U64 n, int tb, U32 mask, int nivel, int feats, Buf *out, int sx, int mx) {
    Predictor *P = (Predictor *)xmalloc(sizeof(Predictor));
    pred_init(P, tb, mask, nivel, feats, in, sx, mx);
    U32 x1 = 0, x2 = 0xFFFFFFFFu;
    U64 start = out->flushed + out->n;
    g_t0 = now();
    for (U64 i = 0; i < n; i++) {
        if ((i & 0xFFFFF) == 0) {
            progress("Comprimiendo", i, n, (size_t)(out->flushed + out->n - start));
            if (out->n >= (1u << 20)) buf_flush(out);
        }
        int c = in[i];
        for (int j = 7; j >= 0; j--) {
            int y = (c >> j) & 1;
            int p = pred_predict(P);
            U32 xmid = x1 + (U32)(((U64)(x2 - x1) * (U32)p) >> 12);
            if (y) x2 = xmid; else x1 = xmid + 1;
            pred_update(P, y);
            while (((x1 ^ x2) & 0xFF000000u) == 0) {
                buf_put(out, (U8)(x2 >> 24));
                x1 <<= 8;
                x2 = (x2 << 8) | 255;
            }
        }
    }
    for (int i = 0; i < 4; i++) { buf_put(out, (U8)(x1 >> 24)); x1 <<= 8; }
    if (g_progress && !g_lognl) fprintf(stderr, "\r%90s\r", "");
    memcpy(g_sx_hist, P->sx_hist, sizeof g_sx_hist);
    pred_free(P);
    free(P);
}
#define RD_CHUNK 65536
typedef struct {
    const U8 *mem; size_t mlen, mpos;
    FILE *f; U8 *b; size_t blen, bpos;
} Rd;
static inline int rd_byte(Rd *r) {
    if (r->mem) return r->mpos < r->mlen ? r->mem[r->mpos++] : -1;
    if (r->bpos == r->blen) {
        r->blen = r->f ? fread(r->b, 1, RD_CHUNK, r->f) : 0;
        r->bpos = 0;
        if (!r->blen) return -1;
    }
    return r->b[r->bpos++];
}
static int cm_decode(Rd *R, U8 *out, U64 n, int tb, U32 mask, int nivel, int feats, int sx, int mx) {
    Predictor *P = (Predictor *)xmalloc(sizeof(Predictor));
    pred_init(P, tb, mask, nivel, feats, out, sx, mx);
    int rb, ok = 1;
    U32 past = 0;
#define NEXTBYTE() ((rb = rd_byte(R)) < 0 ? (past++, 0u) : (U32)rb)
    U32 x1 = 0, x2 = 0xFFFFFFFFu, x = 0;
    for (int i = 0; i < 4; i++) x = (x << 8) | NEXTBYTE();
    g_t0 = now();
    for (U64 i = 0; i < n; i++) {
        if ((i & 0xFFFFF) == 0) progress("Descomprimiendo", i, n, 0);
        int c = 0;
        for (int j = 0; j < 8; j++) {
            int p = pred_predict(P);
            U32 xmid = x1 + (U32)(((U64)(x2 - x1) * (U32)p) >> 12);
            int y = x <= xmid;
            if (y) x2 = xmid; else x1 = xmid + 1;
            c = (c << 1) | y;
            if (j == 7) out[i] = (U8)c;
            pred_update(P, y);
            while (((x1 ^ x2) & 0xFF000000u) == 0) {
                x1 <<= 8;
                x2 = (x2 << 8) | 255;
                x = (x << 8) | NEXTBYTE();
            }
        }
        if (past > 4) { ok = 0; break; }
    }
#undef NEXTBYTE
    if (g_progress && !g_lognl) fprintf(stderr, "\r%90s\r", "");
    pred_free(P);
    free(P);
    return ok;
}
typedef struct {
    U64 off, len;
    U64 id;
    U32 idx;
    int group;
    const U8 *cat;
    U32 catlen;
    const U8 *cat2;
    U32 cat2len;
} PageInfo;
static const U8 *find_bytes(const U8 *h, const U8 *end, const char *nd) {
    size_t nn = strlen(nd);
    while (h + nn <= end) {
        const U8 *p = (const U8 *)memchr(h, nd[0], (size_t)(end - h) - nn + 1);
        if (!p) return NULL;
        if (memcmp(p, nd, nn) == 0) return p;
        h = p + 1;
    }
    return NULL;
}
static size_t parse_pages(const U8 *d, U64 n, PageInfo **out, U64 *head_len, U64 *tail_off) {
    const U8 *end = d + n, *p = d;
    size_t np = 0, cap = 0;
    PageInfo *pg = NULL;
    while (1) {
        const U8 *s = find_bytes(p, end, "  <page>");
        if (!s) break;
        const U8 *e = find_bytes(s + 8, end, "</page>\n");
        if (!e) break;
        e += 8;
        if (np && s != d + pg[np - 1].off + pg[np - 1].len) { free(pg); return 0; }
        if (np == cap) {
            cap = cap ? cap * 2 : 1024;
            pg = (PageInfo *)realloc(pg, cap * sizeof(PageInfo));
            if (!pg) { fprintf(stderr, "Sin memoria (paginas)\n"); exit(1); }
        }
        memset(&pg[np], 0, sizeof(PageInfo));
        pg[np].off = (U64)(s - d);
        pg[np].len = (U64)(e - s);
        pg[np].idx = (U32)np;
        const U8 *q = find_bytes(s, e, "<id>");
        if (!q) { free(pg); return 0; }
        q += 4;
        U64 id = 0;
        int nd = 0;
        while (q < e && *q >= '0' && *q <= '9' && nd < 19) { id = id * 10 + (U64)(*q - '0'); q++; nd++; }
        if (!nd || q + 5 > e || memcmp(q, "</id>", 5) != 0) { free(pg); return 0; }
        pg[np].id = id;
        np++;
        p = e;
    }
    if (np < 2) { free(pg); return 0; }
    *out = pg;
    *head_len = pg[0].off;
    *tail_off = pg[np - 1].off + pg[np - 1].len;
    return np;
}
static int is_ws(U8 c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == 11 || c == 12; }
typedef struct { const U8 *k; U32 len, count; } CatEnt;
typedef struct { CatEnt *t; U32 mask, n; } CatTab;
static CatEnt *cat_get(CatTab *T, const U8 *k, U32 len, int add) {
    U32 i = fnv1a_hash(k, len) & T->mask;
    while (T->t[i].k) {
        if (T->t[i].len == len && memcmp(T->t[i].k, k, len) == 0) return &T->t[i];
        i = (i + 1) & T->mask;
    }
    if (!add) return NULL;
    if ((T->n + 1) * 2 > T->mask) {
        CatTab N;
        N.mask = T->mask * 2 + 1;
        N.n = 0;
        N.t = (CatEnt *)calloc((size_t)N.mask + 1, sizeof(CatEnt));
        if (!N.t) { fprintf(stderr, "Sin memoria (categorias)\n"); exit(1); }
        for (U32 j = 0; j <= T->mask; j++)
            if (T->t[j].k) {
                U32 h = fnv1a_hash(T->t[j].k, T->t[j].len) & N.mask;
                while (N.t[h].k) h = (h + 1) & N.mask;
                N.t[h] = T->t[j];
                N.n++;
            }
        free(T->t);
        *T = N;
        return cat_get(T, k, len, add);
    }
    T->t[i].k = k;
    T->t[i].len = len;
    T->t[i].count = 0;
    T->n++;
    return &T->t[i];
}
#define MAXCAT 256
static int page_cats(const U8 *s, const U8 *e, const U8 **ck, U32 *cl) {
    int nc = 0;
    const U8 *p = s;
    while (nc < MAXCAT) {
        const U8 *q = find_bytes(p, e, "[[Category:");
        if (!q) break;
        q += 11;
        const U8 *r = q;
        while (r < e && *r != ']' && *r != '|') r++;
        if (r > q) {
            const U8 *a = q, *b = r;
            while (a < b && is_ws(*a)) a++;
            while (b > a && is_ws(b[-1])) b--;
            ck[nc] = a;
            cl[nc] = (U32)(b - a);
            nc++;
        }
        p = r;
    }
    return nc;
}
static int page_is_redirect(const U8 *s, const U8 *e) {
    const U8 *p = s;
    while (1) {
        const U8 *q = find_bytes(p, e, "<text");
        if (!q) return 0;
        const U8 *r = q + 5;
        while (r < e && *r != '>') r++;
        if (r < e && r + 1 + 9 <= e) {
            static const char *R = "#REDIRECT";
            int ok = 1;
            for (int i = 0; i < 9; i++) {
                U8 c = r[1 + i];
                if (c >= 'a' && c <= 'z') c = (U8)(c - 32);
                if (c != (U8)R[i]) { ok = 0; break; }
            }
            if (ok) return 1;
        }
        p = q + 5;
    }
}
static int cmp_bytes(const U8 *a, U32 la, const U8 *b, U32 lb) {
    int c = memcmp(a, b, la < lb ? la : lb);
    if (c) return c;
    return (la > lb) - (la < lb);
}
static int cmp_page_topic(const void *x, const void *y) {
    const PageInfo *a = (const PageInfo *)x, *b = (const PageInfo *)y;
    if (a->group != b->group) return a->group - b->group;
    int c = cmp_bytes(a->cat, a->catlen, b->cat, b->catlen);
    if (c) return c;
    c = cmp_bytes(a->cat2, a->cat2len, b->cat2, b->cat2len);
    if (c) return c;
    return (a->idx > b->idx) - (a->idx < b->idx);
}
static int cmp_page_id(const void *x, const void *y) {
    const PageInfo *a = (const PageInfo *)x, *b = (const PageInfo *)y;
    return (a->id > b->id) - (a->id < b->id);
}
static U8 *reorder_undo(const U8 *d, U64 n) {
    PageInfo *pg;
    U64 head, tail;
    size_t np = parse_pages(d, n, &pg, &head, &tail);
    if (!np) return NULL;
    qsort(pg, np, sizeof(PageInfo), cmp_page_id);
    U8 *o = (U8 *)malloc(n ? n : 1);
    if (!o) { fprintf(stderr, "Sin memoria (reordenacion)\n"); exit(1); }
    U64 w = 0;
    memcpy(o, d, head);
    w = head;
    for (size_t i = 0; i < np; i++) {
        memcpy(o + w, d + pg[i].off, pg[i].len);
        w += pg[i].len;
    }
    memcpy(o + w, d + tail, n - tail);
    free(pg);
    return o;
}
#define REORD_MAX 3
static int g_reord = 0;
static int cat_tier(U32 f, int mode) {
    if (mode == 2) return f >= 4 ? 2 : f >= 2 ? 1 : 0;
    return f >= 2 ? 1 : 0;
}
static int cat_better(U32 fa, const U8 *ka, U32 la, U32 fb, const U8 *kb, U32 lb, int mode) {
    if (mode == 0) return fa > fb || (fa == fb && cmp_bytes(ka, la, kb, lb) > 0);
    int ta = cat_tier(fa, mode), tb = cat_tier(fb, mode);
    if (ta != tb) return ta > tb;
    if (ta > 0 && fa != fb) return fa < fb;
    return cmp_bytes(ka, la, kb, lb) > 0;
}
static U8 *reorder_apply_mode(const U8 *d, U64 n, int mode) {
    PageInfo *pg;
    U64 head, tail;
    size_t np = parse_pages(d, n, &pg, &head, &tail);
    if (!np) return NULL;
    for (size_t i = 1; i < np; i++)
        if (pg[i].id <= pg[i - 1].id) { free(pg); return NULL; }
    CatTab T;
    T.mask = (1u << 16) - 1;
    T.n = 0;
    T.t = (CatEnt *)calloc((size_t)T.mask + 1, sizeof(CatEnt));
    if (!T.t) { fprintf(stderr, "Sin memoria (categorias)\n"); exit(1); }
    static const U8 *ck[MAXCAT];
    static U32 cl[MAXCAT];
    for (size_t i = 0; i < np; i++) {
        const U8 *s = d + pg[i].off, *e = s + pg[i].len;
        if (mode && page_is_redirect(s, e)) continue;
        int nc = page_cats(s, e, ck, cl);
        for (int a = 0; a < nc; a++) {
            int dup = 0;
            for (int b = 0; b < a; b++)
                if (cl[b] == cl[a] && memcmp(ck[b], ck[a], cl[a]) == 0) { dup = 1; break; }
            if (!dup) cat_get(&T, ck[a], cl[a], 1)->count++;
        }
    }
    for (size_t i = 0; i < np; i++) {
        const U8 *s = d + pg[i].off, *e = s + pg[i].len;
        pg[i].cat = (const U8 *)"";
        pg[i].catlen = 0;
        pg[i].cat2 = (const U8 *)"";
        pg[i].cat2len = 0;
        if (page_is_redirect(s, e)) { pg[i].group = 0; continue; }
        int nc = page_cats(s, e, ck, cl);
        if (!nc) { pg[i].group = 2; continue; }
        pg[i].group = 1;
        int best = 0;
        U32 bf = cat_get(&T, ck[0], cl[0], 0)->count;
        for (int a = 1; a < nc; a++) {
            U32 f = cat_get(&T, ck[a], cl[a], 0)->count;
            if (cat_better(f, ck[a], cl[a], bf, ck[best], cl[best], mode)) { best = a; bf = f; }
        }
        pg[i].cat = ck[best];
        pg[i].catlen = cl[best];
        if (mode == 3) {
            int best2 = -1;
            U32 bf2 = 0;
            for (int a = 0; a < nc; a++) {
                if (cl[a] == cl[best] && memcmp(ck[a], ck[best], cl[a]) == 0) continue;
                U32 f = cat_get(&T, ck[a], cl[a], 0)->count;
                if (best2 < 0 || cat_better(f, ck[a], cl[a], bf2, ck[best2], cl[best2], 1)) {
                    best2 = a;
                    bf2 = f;
                }
            }
            if (best2 >= 0) {
                pg[i].cat2 = ck[best2];
                pg[i].cat2len = cl[best2];
            }
        }
    }
    free(T.t);
    qsort(pg, np, sizeof(PageInfo), cmp_page_topic);
    U8 *o = (U8 *)malloc(n ? n : 1);
    if (!o) { fprintf(stderr, "Sin memoria (reordenacion)\n"); exit(1); }
    memcpy(o, d, head);
    U64 w = head;
    for (size_t i = 0; i < np; i++) {
        memcpy(o + w, d + pg[i].off, pg[i].len);
        w += pg[i].len;
    }
    memcpy(o + w, d + tail, n - tail);
    free(pg);
    U8 *back = reorder_undo(o, n);
    int ok = back && memcmp(back, d, n) == 0;
    free(back);
    if (!ok) { free(o); return NULL; }
    return o;
}
static U8 *reorder_apply(const U8 *d, U64 n) { return reorder_apply_mode(d, n, g_reord); }
#define MAGIC "VCME"
#define MAGIC_G "VCMG"
#define MAGIC_H "VCMH"
#define FF_BLOCK 10
#define MAGIC_I "VCMI"
#define MAGIC_J "VCMJ"
#define MX_BLOCK 1
#define MX_MAX 3
static U64 g_stream_n = 0;
static U64 g_ff_n = 0;
#define HDR_D 31
#define HDR_FLAGS(nivel) (1 | 4 | 8 | ((nivel) >= 2 ? 16 : 0) | 32)
static int nivel_feats(int nivel, unsigned ffm) {
    return (nivel >= 2 ? FEAT_WLSTM : 0) | (nivel >= 1 ? FEAT_S2 : 0) |
           (ffm ? FEAT_FF : 0);
}
static Buf vcm_compress(const U8 *in, U64 n, int tb, int nivel, unsigned ffm, int sx, int mx, FILE *fp,
                        U8 *own, int *did_reorder) {
    const U32 crc = crc32_buf(in, n);
    const U32 mask = nivel_mask(nivel);
    if (!ffmd_mask_ok(ffm) || (sx & ~SX_ALL) || mx < 0 || mx > MX_MAX) {
        fprintf(stderr, "FF_MARKDOWN, sorpresa o mextra: valor no valido\n");
        exit(1);
    }
    if (g_progress) fprintf(stderr, "Reordenando paginas por tematica...\r");
    U8 *reord = reorder_apply(in, n);
    if (reord) {
        in = reord;
        if (own) { free(own); own = NULL; }
    }
    const int did = reord != NULL;
    if (did_reorder) *did_reorder = did;
    U8 *ffs = NULL;
    U64 nt = n;
    if (ffm) {
        size_t fn = 0;
        if (g_progress) fprintf(stderr, "FF_MARKDOWN (mascara %u)...          \r", ffm);
        if (!ffmd_encode(in, (size_t)n, ffm, &ffs, &fn)) { fprintf(stderr, "FF_MARKDOWN: mascara no valida\n"); exit(1); }
        nt = fn;
        free(reord);
        reord = NULL;
        if (own) { free(own); own = NULL; }
        in = ffs;
    }
    g_ff_n = nt;
    wrt_layout(g_dic3);
    Buf dict = wrt_build_dict(in, nt);
    Buf t = wrt_encode(in, nt, dict.d ? dict.d : (const U8 *)"", dict.n);
    const size_t dlen = dict.n;
    Buf stream = {0};
    buf_reserve(&stream, dict.n + t.n + 1);
    buf_write(&stream, dict.d ? dict.d : (const U8 *)"", dict.n);
    buf_write(&stream, t.d ? t.d : (const U8 *)"", t.n);
    free(dict.d);
    free(t.d);
    free(ffs);
    free(reord);
    free(own);
    g_stream_n = stream.n;
    Buf out = {0};
    out.fp = fp;
    const int feats = nivel_feats(nivel, ffm);
    buf_write(&out, (const U8 *)(mx ? MAGIC_J : sx && ffm ? MAGIC_I : sx ? MAGIC_G : ffm ? MAGIC_H : MAGIC), 4);
    put_u64(&out, n, 8);
    buf_put(&out, (U8)(HDR_FLAGS(nivel) | (did ? 2 : 0) | (w_three ? 64 : 0) | (g_v33 ? 128 : 0)));
    put_u64(&out, dlen, 4);
    put_u64(&out, stream.n, 8);
    buf_put(&out, (U8)(tb | (g_tmem << 5) | (g_wl16 << 7)));
    put_u64(&out, mask, 4);
    buf_put(&out, (U8)nivel);
    put_u64(&out, crc, 4);
    if ((g_alr || g_run) && !ffm) { fprintf(stderr, "--alr y --run necesitan --ffmd distinto de 0\n"); exit(1); }
    if (g_pt && !mx) { fprintf(stderr, "--peter necesita --mextra distinto de 0\n"); exit(1); }
    if (mx) buf_put(&out, (U8)(mx | (sx ? 4 : 0) | (ffm ? 8 : 0) | ((g_pt & PT_ALL) << 4)));
    if (sx) sx_put_block(&out, sx);
    if (ffm) {
        buf_put(&out, (U8)ffm);
        buf_put(&out, (U8)(g_alr | (g_run << 4)));
        put_u64(&out, nt, 8);
    }
    if (g_v33) buf_put(&out, (U8)g_v33);
    cm_encode(stream.d, stream.n, tb, mask, nivel, feats, &out, sx, mx);
    free(stream.d);
    buf_flush(&out);
    return out;
}
static U8 *vcm_decompress_rd(Rd *R, U64 *outlen) {
    U8 in[HDR_D + 4 + MX_BLOCK + SX_BLOCK + FF_BLOCK];
    for (size_t q = 0; q < HDR_D + 4; q++) {
        int b = rd_byte(R);
        if (b < 0) return NULL;
        in[q] = (U8)b;
    }
    const int vI = memcmp(in, MAGIC_I, 4) == 0;
    const int vJ = memcmp(in, MAGIC_J, 4) == 0;
    g_pt = 0;
    g_alr = 0;
    g_run = 0;
    g_v33 = 0;
    g_tmem = (in[25] >> 5) & 3;
    g_wl16 = in[25] >> 7;
    int has_sx = vI || memcmp(in, MAGIC_G, 4) == 0;
    int has_ff = vI || memcmp(in, MAGIC_H, 4) == 0;
    if (!vJ && !has_sx && !has_ff && memcmp(in, MAGIC, 4) != 0) return NULL;
    const U64 n = get_u64(in + 4, 8);
    const int reordered = (in[12] >> 1) & 1;
    const size_t dlen = (size_t)get_u64(in + 13, 4);
    const U64 m = get_u64(in + 17, 8);
    const int tb = in[25] & 31;
    const U32 mask = (U32)get_u64(in + 26, 4);
    const int nivel = in[30];
    const U32 crc = (U32)get_u64(in + 31, 4);
    if (nivel > NIVEL_MAX || tb < 10 || tb > 28 || mask != nivel_mask(nivel) || dlen > m) return NULL;
    if ((in[12] & ~(2 | 64 | 128)) != HDR_FLAGS(nivel)) return NULL;
    const int has_v33 = (in[12] >> 7) & 1;
    wrt_layout((in[12] >> 6) & 1);
    size_t q = HDR_D + 4;
    int mx = 0;
    if (vJ) {
        const int b = rd_byte(R);
        if (b < 0) return NULL;
        in[q++] = (U8)b;
        mx = b & 3;
        if (!mx) return NULL;
        g_pt = (b >> 4) & PT_ALL;
        has_sx = (b >> 2) & 1;
        has_ff = (b >> 3) & 1;
    }
    const size_t extra = (has_sx ? SX_BLOCK : 0) + (has_ff ? FF_BLOCK : 0);
    for (size_t e = 0; e < extra; e++) {
        int b = rd_byte(R);
        if (b < 0) return NULL;
        in[q + e] = (U8)b;
    }
    int sx = 0;
    if (has_sx) {
        sx = sx_get_block(in + q);
        if (!sx) return NULL;
        q += SX_BLOCK;
    }
    unsigned ffm = 0;
    U64 nt = n;
    if (has_ff) {
        ffm = in[q];
        nt = get_u64(in + q + 2, 8);
        if (!ffm || !ffmd_mask_ok(ffm) || (in[q + 1] >> 4) > RUN_MAX || (in[q + 1] & 15) > 15) return NULL;
        g_alr = in[q + 1] & 15;
        g_run = in[q + 1] >> 4;
        if (nt > 2 * n + 64 || n > 256 * nt + 64) return NULL;
    }
    if (has_v33) {
        const int b = rd_byte(R);
        if (b <= 0 || (b & ~V33_ALL)) return NULL;
        g_v33 = b;
    }
    if (n > ((U64)1 << 40) || m > 4 * nt + 64 || nt > m * W_MAXLEN + 64) {
        if (g_progress) fprintf(stderr, "Archivo danado: tamanos imposibles en la cabecera\n");
        return NULL;
    }
    U8 *stream = (U8 *)calloc(m ? m : 1, 1);
    if (!stream) { fprintf(stderr, "Sin memoria (descompresion)\n"); exit(1); }
    if (!cm_decode(R, stream, m, tb, mask, nivel, nivel_feats(nivel, ffm), sx, mx)) {
        if (g_progress) fprintf(stderr, "Archivo cortado o danado: se acabaron los datos antes de tiempo\n");
        free(stream);
        return NULL;
    }
    U8 *out = (U8 *)malloc(nt ? nt : 1);
    if (!out) { fprintf(stderr, "Sin memoria (descompresion)\n"); exit(1); }
    int ok = wrt_decode(stream + dlen, m - dlen, stream, dlen, out, nt);
    free(stream);
    if (!ok) { free(out); return NULL; }
    if (ffm) {
        U8 *o2 = NULL;
        size_t on = 0;
        ok = ffmd_decode(out, (size_t)nt, ffm, (size_t)n, &o2, &on);
        free(out);
        if (!ok) return NULL;
        if (on != n) { free(o2); return NULL; }
        out = o2;
    }
    if (reordered) {
        U8 *orig = reorder_undo(out, n);
        free(out);
        if (!orig) return NULL;
        out = orig;
    }
    if (crc32_buf(out, n) != crc) {
        if (g_progress) fprintf(stderr, "Archivo danado: el CRC32 no coincide\n");
        free(out);
        return NULL;
    }
    *outlen = n;
    return out;
}
static U8 *vcm_decompress(const U8 *in, size_t inlen, U64 *outlen) {
    Rd R;
    memset(&R, 0, sizeof R);
    R.mem = in ? in : (const U8 *)"";
    R.mlen = in ? inlen : 0;
    return vcm_decompress_rd(&R, outlen);
}
static U8 *read_file(const char *path, U64 *n) {
    FILE *f = fopen(path, "rb");
    if (!f) { fprintf(stderr, "No se puede abrir '%s'\n", path); exit(1); }
    fseek(f, 0, SEEK_END);
    long long sz = ftell(f);
    fseek(f, 0, SEEK_SET);
    U8 *d = (U8 *)xmalloc(sz > 0 ? (size_t)sz : 1);
    size_t r = fread(d, 1, sz > 0 ? (size_t)sz : 0, f);
    fclose(f);
    *n = r;
    return d;
}
static int write_file(const char *path, const U8 *d, size_t n) {
    FILE *f = fopen(path, "wb");
    if (!f) return 0;
    size_t w = fwrite(d, 1, n, f);
    fclose(f);
    return w == n;
}
static int fp_fusiona(void) {
    volatile float a = 1.0f + 1.0f / 4096.0f, c = -(1.0f + 1.0f / 2048.0f);
    float r = a * a + c;
    return r != 0.0f;
}
static Buf num_test_text(void) {
    Buf b = {0};
    char line[1600];
    U32 x = 12345;
    U64 rev = 30000000, t0 = 1136073600;
    for (int pg = 0; pg < 60; pg++) {
        x = x * 1103515245u + 12345u;
        unsigned pop = 200 + (x >> 8) % 3000, hh = pop / 3 + (x >> 4) % 40, fam = hh * 2 / 3;
        rev += 50 + (x >> 12) % 400;
        U64 t = t0 + (rev - 30000000) / 3;
        char ts[24];
        ts_fmt((int64_t)t, 1, ts);
        unsigned d1 = (x >> 3) % 90, m1 = (x >> 9) % 60, s1 = (x >> 15) % 60;
        unsigned k = 1 + (x >> 5) % (pop - 1), k2 = 1 + (x >> 7) % (hh - 1);
        char p1[8], p2[8], dec[24];
        num_fmt(k, pop, 2, p1);
        num_fmt(k2, hh, 1, p2);
        U64 V = (U64)d1 * 3600 + m1 * 60 + s1;
        num_fmt_fix((V * 1000000 + 1800) / 3600, 6, dec);
        int L = snprintf(line, sizeof line,
            "  <page>\n    <title>Town %d</title>\n    <id>%d</id>\n    <revision>\n      <id>%llu</id>\n"
            "      <timestamp>%sZ</timestamp>\n      <contributor>\n        <username>Rambot</username>\n"
            "        <id>%d</id>\n      </contributor>\n      <text xml:space=\"preserve\">Town %d is located at "
            "%u&amp;deg;%u'%u&quot; North (%s). As of the census of 2000, there are %u people, %u households, and "
            "%u families. The density is %u.%u/km&amp;sup2; (%u.%u/mi&amp;sup2;). The racial makeup is %s%% White. "
            "There are %u households out of which %s%% have children.\n{{Mapit-US-cityscale|%s}}</text>\n"
            "    </revision>\n  </page>\n",
            pg, 1000 + pg * 2, (unsigned long long)rev, ts, 54321, pg, d1, m1, s1, dec, pop, hh, fam,
            pop / 10, pop % 10, pop * 259 / 1000, (pop * 259 / 100) % 10, p1, hh, p2, dec);
        if (L > 0 && L < (int)sizeof line) buf_write(&b, (const U8 *)line, (size_t)L);
    }
    return b;
}
static int st_rt(const U8 *d, size_t n, int nivel, unsigned ffm, int sx, int mx, size_t *csz, Buf *keep) {
    Buf c = vcm_compress(d ? d : (const U8 *)"", n, 16, nivel, ffm, sx, mx, NULL, NULL, NULL);
    U64 m = 0;
    U8 *r = vcm_decompress(c.d, c.n, &m);
    int good = r && m == n && (n == 0 || memcmp(r, d, n) == 0);
    if (good && memcmp(c.d, mx ? MAGIC_J : sx && ffm ? MAGIC_I : sx ? MAGIC_G : ffm ? MAGIC_H : MAGIC, 4) != 0) good = 0;
    if (csz) *csz = c.n;
    free(r);
    if (keep) *keep = c;
    else free(c.d);
    return good;
}
static int st_danado(Buf *c, const U8 *d, size_t n) {
    int bad = 0;
    for (size_t pos = 0; pos < c->n; pos += pos < (size_t)(HDR_D + 4 + MX_BLOCK + SX_BLOCK + FF_BLOCK + 32) ? 1 : 1 + c->n / 60) {
        for (int bit = (int)(pos % 3); bit < 8; bit += 3) {
            c->d[pos] ^= (U8)(1 << bit);
            U64 m = 0;
            U8 *r = vcm_decompress(c->d, c->n, &m);
            if (r && (m != n || memcmp(r, d, n) != 0)) bad = 1;
            free(r);
            c->d[pos] ^= (U8)(1 << bit);
        }
    }
    for (size_t cut = 0; cut < c->n; cut += 1 + c->n / 50) {
        U64 m = 0;
        U8 *r = vcm_decompress(c->d, cut, &m);
        if (r) bad = 1;
        free(r);
    }
    return !bad;
}
static int num_self_test(void) {
    int ok = 1;
    for (int64_t t = 0; t < 4000000000LL; t += 7777777) {
        char s[24];
        int64_t u;
        ts_fmt(t, 1, s);
        if (!ts_parse(s, &u) || u != t) { printf("FALLO en fechas (%lld)\n", (long long)t); ok = 0; break; }
    }
    {
        char s[NUM_SL];
        num_fmt(1, 1049, 2, s);
        if (strcmp(s, "0.10") != 0) { printf("FALLO en porcentajes (%s)\n", s); ok = 0; }
        num_fmt(1, 8, 1, s);
        if (strcmp(s, "12.5") != 0) { printf("FALLO en porcentajes (%s)\n", s); ok = 0; }
        num_fmt(1, 16, 2, s);
        if (strcmp(s, "6.25") != 0) { printf("FALLO en porcentajes (%s)\n", s); ok = 0; }
        num_fmt(1, 80, 1, s);
        if (strcmp(s, "1.2") != 0) { printf("FALLO en porcentajes (%s)\n", s); ok = 0; }
        num_fmt_grp(12546, 1, 1, s);
        if (strcmp(s, "1,254.6") != 0) { printf("FALLO en formato (%s)\n", s); ok = 0; }
        num_fmt_fix(36440331, 6, s);
        if (strcmp(s, "36.440331") != 0) { printf("FALLO en formato (%s)\n", s); ok = 0; }
    }
    Buf t = num_test_text();
    for (int lv = 1; lv <= 2; lv++) {
        size_t csz = 0;
        if (!st_rt(t.d, t.n, lv, 0, 0, 0, &csz, NULL)) { printf("FALLO en el modelo numerico (nivel %d)\n", lv); ok = 0; }
        if (lv == 1) printf("Plantillas de prueba: %zu B -> %zu B\n", t.n, csz);
    }
    free(t.d);
    return ok;
}
typedef struct { const char *s; size_t n; } FfLit;
#define FS(lit) {(lit), sizeof(lit) - 1}
static const FfLit ff_bodies[] = {
    FS("'''Valladolid''' is a &quot;city&quot; in [[Spain|Spanish]] lands, see [[Castile and Leon|castile]]. "
       "Also [[city|cities]], [[Paris, France|Paris]], [[Mercury (planet)|Mercury]] and [[Gato|gato]].\n"
       "== History ==\nThe ''old'' town &amp; the '''new''' one.&lt;ref&gt;{{cite web|url=http://www.x.org/a|title=X}}&lt;/ref&gt;\n"
       "===Economy===\n[[Image:Plaza.jpg|thumb|The [[Plaza Mayor]] at night]]\n"
       "In 1987 it had 320,000 people; 45.3% voted.\n[[Category:Cities in Spain]]\n[[es:Valladolid]]"),
    FS("#REDIRECT [[Valladolid]]"),
    FS("{{Infobox|name=X}}\n== Bad heading ==  \n= x =\n==\n====== Six ======\n======= Seven =======\n"
       "== a == b ==\n==x ==\n== y==\n=== Mixed ==\n= =\n"
       "'''''both''''' ''''four'''' 'one' ''''''six'''''' &amp;quot;double&amp;quot; &amp;nbsp; &amp;amp;\n"
       "&lt;/text&gt; raw \" and < and > x &unknown; & alone &quot\n"),
    FS("[[a]] [[|x]] [[x|]] [[x|y|z]] [[x\ny|z]] [[Foo|foo bar]] [[Gato|gatos]] [[A, B|A]] [[C (d)|C]] [[E (f)|E g]] "
       "[[''it''|x]] [[x|''it'']] [[&quot;q&quot;|r]] [[a&amp;b|c]] [[http://x.org|web]] [[x|y]]] [[[x|y]]\n"
       "[[Image:A.jpg|thumb|[[nested|n]] and [[more]]]] [[Category:Z|*]] [[Long|"
       "0123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789"
       "0123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789"
       "0123456789012345678901234567890123456789012345678901234567890123456789]]\n"),
    FS("line with CRLF\r\n== Head ==\r\nmore ''x''\r\n"),
    FS("bytes \x01\x02\x03\x04\x05\x13\x14\x1f\x7f\xc0\xc1\xf5\xff\x80\x8d\x98\x99 NUL:<\x00> "
       "[[\x00x|y]] ''\x00'' \x00\x81\x00\x00\x8d\x00\x00\x00 \x00\x8d done"),
    FS("Short text with [[Link|links]] and '''bold'''.\n\n== See also ==\n* [[Other]]\n"),
};
static Buf ff_test_wiki(int npages) {
    Buf b = {0};
    char t[600];
    static const char hd[] = "<mediawiki xmlns=\"http://www.mediawiki.org/xml/export-0.3/\" version=\"0.3\" xml:lang=\"en\">\n"
                             "  <siteinfo>\n    <sitename>Wikipedia</sitename>\n  </siteinfo>\n";
    static const char ts[] = "      <text xml:space=\"preserve\">";
    static const char ts2[] = "      <text>";
    static const char tv[] = "      <text xml:space=\"preserve\" />\n    </revision>\n  </page>\n";
    static const char te[] = "</text>\n    </revision>\n  </page>\n";
    static const char tw[] = "</text>\n   </revision>\n  </page>\n";
    static const char tail[] = "  <page>\n    <title>Part";
    buf_write(&b, (const U8 *)hd, sizeof hd - 1);
    const int nb = (int)(sizeof ff_bodies / sizeof ff_bodies[0]);
    for (int p = 0; p < npages; p++) {
        int k = p % nb;
        int len = snprintf(t, sizeof t, "  <page>\n    <title>%s %d</title>\n    <id>%d</id>\n%s    <revision>\n      <id>%d</id>\n"
                           "      <timestamp>2006-%02d-%02dT%02d:%02d:%02dZ</timestamp>\n      <contributor>\n",
                           k == 1 ? "Alias" : "Topic &amp; co", p, 10 + 3 * p,
                           p % 5 == 4 ? "    <restrictions>edit=sysop</restrictions>\n" : "", 100000 + 7 * p, 1 + p % 12,
                           1 + p % 28, p % 24, p % 60, (p * 7) % 60);
        buf_write(&b, (const U8 *)t, (size_t)len);
        if (p % 3 == 2) len = snprintf(t, sizeof t, "        <ip>10.0.%d.%d</ip>\n", p % 256, (p * 13) % 256);
        else len = snprintf(t, sizeof t, "        <username>User%d</username>\n        <id>%d</id>\n", p % 7, 500 + p % 7);
        buf_write(&b, (const U8 *)t, (size_t)len);
        len = snprintf(t, sizeof t, "      </contributor>\n%s%s", p % 4 == 1 ? "      <minor />\n" : "",
                       p % 3 == 0 ? "      <comment>/* History */ &quot;fix&quot; &amp; typo</comment>\n" : "");
        buf_write(&b, (const U8 *)t, (size_t)len);
        if (k == 6 && p % 2) { buf_write(&b, (const U8 *)tv, sizeof tv - 1); continue; }
        if (p % 11 == 10) buf_write(&b, (const U8 *)ts2, sizeof ts2 - 1);
        else buf_write(&b, (const U8 *)ts, sizeof ts - 1);
        buf_write(&b, (const U8 *)ff_bodies[k].s, ff_bodies[k].n);
        if (p % 13 == 12) buf_write(&b, (const U8 *)tw, sizeof tw - 1);
        else buf_write(&b, (const U8 *)te, sizeof te - 1);
    }
    buf_write(&b, (const U8 *)tail, sizeof tail - 1);
    return b;
}
static const FfLit ff_frags[] = {
    FS("\n  <page>"), FS("\n    <title>"), FS("</title>"), FS("\n    <id>"), FS("</id>"), FS("\n    <revision>"),
    FS("\n      <id>"), FS("\n      <timestamp>"), FS("</timestamp>"), FS("\n      <text xml:space=\"preserve\">"),
    FS("</text>"), FS("\n    </revision>"), FS("\n  </page>"), FS("\n      <minor />"), FS("<text xml:space=\"preserve\" />"),
    FS("\n      <contributor>"), FS("\n        <username>"), FS("</username>"), FS("\n      </contributor>"),
    FS("&quot;"), FS("&amp;"), FS("&lt;"), FS("&gt;"), FS("&amp;quot;"), FS("\""), FS("<"), FS(">"), FS("&"),
    FS("[["), FS("]]"), FS("|"), FS("[[A|a]]"), FS("[[Foo bar|foo bars]]"), FS("[[P, Q|P]]"), FS("[[R (s)|R]]"),
    FS("[[Gato|gato]]"), FS("''"), FS("'''"), FS("'''''"), FS("'"), FS("\n== H ==\n"), FS("\n==H==\n"), FS("\n="),
    FS("="), FS("\n"), FS(" "), FS("word"), FS("Word"), FS("123"), FS("2006-01-02T03:04:05Z"), FS("\x00"),
    FS("\x00\x81"), FS("\x00\x8d"), FS("\x00\x00"), FS("\x05"), FS("\x13"), FS("\x01"), FS("\x02"), FS("\xc3\xa9"),
    FS("\r\n"), FS("{{"), FS("}}"), FS("http://x.org/"), FS("  "),
};
static int ff_sx_self_test(void) {
    int ok = 1, nrt = 0;
    Buf w[2];
    w[0] = ff_test_wiki(42);
    memset(&w[1], 0, sizeof w[1]);
    for (int r = 0; r < 6; r++) buf_write(&w[1], (const U8 *)ff_bodies[5].s, ff_bodies[5].n);
    static const unsigned masks[] = {0, 1, 2, 8, 16, 32, 3, 34, 27, 59};
    static const int sxs[] = {0, 1, 2, 16, 18, 19};
    const int nm = (int)(sizeof masks / sizeof masks[0]), ns = (int)(sizeof sxs / sizeof sxs[0]);
    size_t sz[2][2] = {{0, 0}, {0, 0}};
    for (int i = 0; i < 2; i++)
        for (int q = 0; q < nm; q++)
            for (int s = 0; s < 2; s++) {
                size_t c = 0;
                nrt++;
                if (!st_rt(w[i].d, w[i].n, 1, masks[q], s ? 19 : 0, 0, &c, NULL)) {
                    printf("FALLO: volcado %d, FF %u, sorpresa %d\n", i, masks[q], s ? 19 : 0);
                    ok = 0;
                }
                if (i == 0 && (masks[q] == 0 || masks[q] == 59)) sz[masks[q] != 0][s] = c;
            }
    for (int s = 1; s < ns; s++) {
        nrt++;
        if (!st_rt(w[0].d, w[0].n, 1, 59, sxs[s], 0, NULL, NULL) ||
            ((sxs[s] & SX_SURP) && g_sx_hist[0] + g_sx_hist[1] + g_sx_hist[2] + g_sx_hist[3] == 0)) {
            printf("FALLO: sorpresa %d\n", sxs[s]);
            ok = 0;
        }
    }
    for (int lv = 0; lv <= 2; lv += 2)
        for (int v = 0; v < 2; v++) {
            nrt++;
            if (!st_rt(w[0].d, w[0].n, lv, v ? 59 : 27, v ? 19 : 18, 0, NULL, NULL)) {
                printf("FALLO: nivel %d\n", lv);
                ok = 0;
            }
        }
    {
        Buf c = vcm_compress(w[0].d, w[0].n, 16, 1, 27, 0, 0, NULL, NULL, NULL);
        if (g_ff_n >= w[0].n) { printf("FALLO: FF_MARKDOWN no acorta el volcado de prueba\n"); ok = 0; }
        free(c.d);
    }
    printf("Volcado de prueba (%zu B, nivel 1; NO es enwik): sin nada %zu, sorpresa 19 %zu, FF 59 %zu, las dos %zu\n",
           w[0].n, sz[0][0], sz[0][1], sz[1][0], sz[1][1]);
    {
        U32 r = 2026u;
#define FF_RND() (r = r * 1103515245u + 12345u, (r >> 8) & 0xFFFFFF)
        const int nf = (int)(sizeof ff_frags / sizeof ff_frags[0]);
        for (int it = 0; it < 40; it++) {
            Buf f = {0};
            int np = 50 + (int)(FF_RND() % 400);
            for (int j = 0; j < np; j++) {
                const FfLit *L = &ff_frags[FF_RND() % (U32)nf];
                buf_write(&f, (const U8 *)L->s, L->n);
            }
            const unsigned m = masks[FF_RND() % (U32)nm];
            const int sx = sxs[FF_RND() % (U32)ns];
            const int mx = (int)(FF_RND() % (MX_MAX + 1));
            nrt++;
            if (!st_rt(f.d, f.n, 0, m, sx, mx, NULL, NULL)) {
                printf("FALLO en el fuzz: vuelta %d, FF %u, sorpresa %d, mextra %d\n", it, m, sx, mx);
                ok = 0;
            }
            free(f.d);
        }
#undef FF_RND
    }
    {
        size_t base = 0, mxz[MX_MAX + 1] = {0};
        nrt++;
        if (!st_rt(w[0].d, w[0].n, 1, 43, 19, 0, &base, NULL)) { printf("FALLO: mextra 0\n"); ok = 0; }
        for (int mx = 1; mx <= MX_MAX; mx++)
            for (int lv = 0; lv <= 2; lv++)
                for (int v = 0; v < 4; v++) {
                    const unsigned ffm = (v & 1) ? 43 : 0;
                    const int sx = (v & 2) ? 19 : 0;
                    size_t c = 0;
                    nrt++;
                    if (!st_rt(w[0].d, w[0].n, lv, ffm, sx, mx, &c, NULL)) {
                        printf("FALLO: mextra %d, nivel %d, FF %u, sorpresa %d\n", mx, lv, ffm, sx);
                        ok = 0;
                    }
                    if (lv == 1 && v == 3) mxz[mx] = c;
                }
        for (int mx = 1; mx <= MX_MAX; mx++)
            if (mxz[mx] == base) { printf("FALLO: mextra %d no cambia nada\n", mx); ok = 0; }
        printf("Mezcladores extra (nivel 1, FF 43, sorpresa 19; NO es enwik): mextra 0 %zu, 1 %zu, 2 %zu, 3 %zu\n",
               base, mxz[1], mxz[2], mxz[3]);
    }
    for (int i = 0; i < 2; i++) free(w[i].d);
    if (ok) printf("FF_MARKDOWN, sorpresa y mezcladores extra: %d idas y vueltas con el original exacto\n", nrt);
    return ok;
}
static int self_test(void) {
    static const char *cases[] = {
        "<page><title>Valladolid</title><text>In the city of [[Valladolid]], the history of [[Spain]] "
        "is long. In the city of [[Madrid]], too. THE End, McDonald, a I.</text></page>\n",
        "", "x", "\x01\x02\x03\x04\x14\xf5\xff the The THE\x7f\xc0\xc1 a\x01", "the", "The\x14", "\xf5" "a",
        "USA ISBN II HIV usa Usa NewParliamentHouseInCanberra DVDCover UKDeputyPrimeMinisters DVDs ABCs PhDs "
        "McDonald iPhone XMLHttpRequest A I aB AbC THE\x03the\x03 \x03USA USA2 2USA new parliament house cover",
        "ABCDEFGHIJKLMNOPQRSTUVWXYZABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz "
        "AbcdefghijklmnopqrstuvwxyZ HTTPServerHTTPServer IIIIII IiIi",
    };
    int ok = 1;
    for (size_t k = 0; k < sizeof(cases) / sizeof(cases[0]); k++) {
        Buf tmp = {0};
        const int reps = k == 0 ? 10 : 3;
        for (int r = 0; r < reps; r++) buf_write(&tmp, (const U8 *)cases[k], strlen(cases[k]));
        for (int v = 0; v < 4; v++) {
            const int nivel = (v >> 1) * 2, todo = v & 1;
            size_t csz = 0;
            if (!st_rt(tmp.d, tmp.n, nivel, todo ? 59 : 0, todo ? 19 : 0, 0, &csz, NULL)) {
                printf("FALLO en caso %zu (nivel %d, %s)\n", k, nivel, todo ? "sorpresa y FF" : "sin nada");
                ok = 0;
            }
            if (k == 0 && !todo) printf("Ejemplo nivel %d: %zu B -> %zu B\n", nivel, tmp.n, csz);
        }
        free(tmp.d);
    }
    {
        const char *wiki =
            "<mediawiki>\n  <siteinfo>x</siteinfo>\n"
            "  <page>\n    <title>B</title>\n    <id>5</id>\n    <text xml:space=\"preserve\">Bee [[Category:Zoo]] [[Category:Animals]]</text>\n  </page>\n"
            "  <page>\n    <title>R</title>\n    <id>7</id>\n    <text xml:space=\"preserve\">#redirect [[B]]</text>\n  </page>\n"
            "  <page>\n    <title>C</title>\n    <id>9</id>\n    <text xml:space=\"preserve\">Cat [[Category:Animals|C]]</text>\n  </page>\n"
            "  <page>\n    <title>N</title>\n    <id>12</id>\n    <text xml:space=\"preserve\">No category here</text>\n  </page>\n"
            "  <page>\n    <title>Part";
        const size_t wl = strlen(wiki);
        int did = 0;
        Buf c = vcm_compress((const U8 *)wiki, wl, 16, 1, 0, 0, 0, NULL, NULL, &did);
        U64 m = 0;
        U8 *r = vcm_decompress(c.d, c.n, &m);
        int good = did && r && m == wl && memcmp(r, wiki, wl) == 0;
        U8 *ro = reorder_apply((const U8 *)wiki, wl);
        const char *exp_order = "RBCN";
        if (ro) {
            const U8 *q = ro;
            for (int k = 0; k < 4 && good; k++) {
                q = find_bytes(q, ro + wl, "<title>");
                if (!q || q[7] != (U8)exp_order[k]) good = 0;
                else q += 7;
            }
        } else good = 0;
        if (!good) { printf("FALLO en la reordenacion tematica\n"); ok = 0; }
        free(ro); free(c.d); free(r);
    }
    {
        const char *s = "In the city of [[Valladolid]], the USA and the UK. NewParliamentHouse. ";
        Buf tt = {0};
        for (int r = 0; r < 40; r++) buf_write(&tt, (const U8 *)s, strlen(s));
        Buf w = ff_test_wiki(12);
        int bad = 0;
        for (int v = 0; v < 8; v++) {
            const Buf *b = v < 2 || v == 6 ? &tt : &w;
            const int nivel = v < 2 ? 2 * v : v == 6 ? 0 : 1;
            const unsigned ffm = v == 3 || v == 5 ? 59 : v == 7 ? 43 : 0;
            const int sx = v == 4 || v == 5 || v == 7 ? 19 : 0;
            const int mx = v == 6 ? 3 : v == 7 ? 2 : 0;
            Buf c = {0};
            if (!st_rt(b->d, b->n, nivel, ffm, sx, mx, NULL, &c) || !st_danado(&c, b->d, b->n)) bad = 1;
            free(c.d);
        }
        free(tt.d);
        free(w.d);
        if (bad) { printf("FALLO: un archivo danado o cortado no se rechazo\n"); ok = 0; }
        else printf("Archivos danados y cortados (VCME, VCMG, VCMH, VCMI y VCMJ): ninguna salida equivocada\n");
    }
    if (!num_self_test()) ok = 0;
    if (!ff_sx_self_test()) ok = 0;
    {
        /* --tmem: ida y vuelta con 0..3, sola y junto a --dic3, --alr y --run; y archivo danado */
        Buf w = ff_test_wiki(20), ws = ff_test_wiki(6), c3 = {0};
        size_t sz[4] = {0}, szx = 0;
        for (int tm = 0; tm <= TMEM_ALL; tm++) {
            g_tmem = tm;
            if (!st_rt(w.d, w.n, 1, 43, 19, 2, &sz[tm], NULL)) { printf("FALLO: tmem=%d nivel 1\n", tm); ok = 0; }
        }
        g_tmem = 3; g_dic3 = 1; g_alr = 8; g_run = 6; g_wl16 = 1;
        if (!st_rt(w.d, w.n, 2, 43, 19, 2, &szx, NULL)) { printf("FALLO: tmem=3 + dic3 + alr + run nivel 2\n"); ok = 0; }
        g_dic3 = 0; g_alr = 0; g_run = 0; g_tmem = 3; g_wl16 = 0;
        if (!st_rt(ws.d, ws.n, 2, 43, 19, 2, NULL, &c3) || !st_danado(&c3, ws.d, ws.n)) { printf("FALLO: tmem danado o cortado\n"); ok = 0; }
        g_tmem = 0;
        printf("Memoria compacta (--tmem=0..3, nivel 1; NO es enwik): 0=%zu, 1=%zu, 2=%zu, 3=%zu | tmem3+dic3+alr8+run6+wl16 nivel 2: %zu\n", sz[0], sz[1], sz[2], sz[3], szx);
        free(c3.d); free(ws.d); free(w.d);
    }
    {
        const char *w2 =
            "<mediawiki>\n"
            "  <page>\n    <title>A</title>\n    <id>1</id>\n    <text xml:space=\"preserve\">[[Category:All]] [[Category:Med]] [[Category:Pair]]</text>\n  </page>\n"
            "  <page>\n    <title>B</title>\n    <id>2</id>\n    <text xml:space=\"preserve\">[[Category:All]] [[Category:Med]]</text>\n  </page>\n"
            "  <page>\n    <title>C</title>\n    <id>3</id>\n    <text xml:space=\"preserve\">[[Category:All]] [[Category:Med]]</text>\n  </page>\n"
            "  <page>\n    <title>D</title>\n    <id>4</id>\n    <text xml:space=\"preserve\">[[Category:All]] [[Category:Pair]]</text>\n  </page>\n"
            "  <page>\n    <title>E</title>\n    <id>5</id>\n    <text xml:space=\"preserve\">[[Category:All]] [[Category:Med]]</text>\n  </page>\n"
            "  <page>\n    <title>F</title>\n    <id>6</id>\n    <text xml:space=\"preserve\">[[Category:All]]</text>\n  </page>\n";
        const size_t wl2 = strlen(w2);
        static const char *const exp[4] = {"ABCDEF", "FBCEAD", "DFABCE", "FBCEDA"};
        int rgood = 1;
        for (int m = 0; m <= REORD_MAX; m++) {
            U8 *ro = reorder_apply_mode((const U8 *)w2, wl2, m);
            U8 *bk = ro ? reorder_undo(ro, wl2) : NULL;
            if (!ro || !bk || memcmp(bk, w2, wl2) != 0) rgood = 0;
            const U8 *q = ro;
            for (int k = 0; k < 6 && rgood; k++) {
                q = find_bytes(q, ro + wl2, "<title>");
                if (!q || q[7] != (U8)exp[m][k]) rgood = 0;
                else q += 7;
            }
            free(bk); free(ro);
        }
        if (!rgood) { printf("FALLO en --reord=0..3\n"); ok = 0; }
        Buf w = ff_test_wiki(20), ws = ff_test_wiki(6), cv = {0};
        size_t s0 = 0, s1 = 0, s2 = 0, s4 = 0, s7 = 0;
        g_tmem = 3; g_dic3 = 1; g_alr = 8; g_run = 6; g_wl16 = 1; g_reord = 1;
        g_v33 = 0; if (!st_rt(w.d, w.n, 2, 43, 19, 2, &s0, NULL)) { printf("FALLO: v33=0\n"); ok = 0; }
        g_tmem = 3; g_dic3 = 1; g_alr = 8; g_run = 6; g_wl16 = 1; g_v33 = 1;
        if (!st_rt(w.d, w.n, 2, 43, 19, 2, &s1, NULL)) { printf("FALLO: v33=1\n"); ok = 0; }
        g_tmem = 3; g_dic3 = 1; g_alr = 8; g_run = 6; g_wl16 = 1; g_v33 = 2;
        if (!st_rt(w.d, w.n, 2, 43, 19, 2, &s2, NULL)) { printf("FALLO: v33=2\n"); ok = 0; }
        g_tmem = 3; g_dic3 = 1; g_alr = 8; g_run = 6; g_wl16 = 1; g_v33 = 4;
        if (!st_rt(w.d, w.n, 2, 43, 19, 2, &s4, NULL)) { printf("FALLO: v33=4\n"); ok = 0; }
        g_tmem = 3; g_dic3 = 1; g_alr = 8; g_run = 6; g_wl16 = 1; g_v33 = 7;
        if (!st_rt(w.d, w.n, 2, 43, 19, 2, &s7, NULL)) { printf("FALLO: v33=7\n"); ok = 0; }
        g_tmem = 3; g_dic3 = 1; g_alr = 8; g_run = 6; g_wl16 = 1; g_v33 = 7;
        if (!st_rt(ws.d, ws.n, 2, 43, 19, 2, NULL, &cv) || !st_danado(&cv, ws.d, ws.n)) {
            printf("FALLO: V33 danado o cortado\n"); ok = 0;
        }
        g_tmem = 0; g_dic3 = 0; g_alr = 0; g_run = 0; g_wl16 = 0; g_v33 = 0; g_reord = 0;
        printf("V33 (--reord=0..3 OK | nivel 2 combo, NO es enwik): v33=0 %zu, 1 %zu, 2 %zu, 4 %zu, 7 %zu\n",
               s0, s1, s2, s4, s7);
        free(cv.d); free(ws.d); free(w.d);
    }
    printf("Auto-test %s\n", ok ? "OK" : "FALLO");
    return ok;
}
static void sx_report(int sx) {
    if (!sx) return;
    U64 t = g_sx_hist[0] + g_sx_hist[1] + g_sx_hist[2] + g_sx_hist[3];
    if (!t) t = 1;
    printf("SORPRESA variantes=%d (S1 %s, S2 %s, F %s) | bytes por nivel: %.1f%% %.1f%% %.1f%% %.1f%%\n", sx,
           (sx & SX_MIX) ? "si" : "no", (sx & SX_FINAL) ? "si" : "no", (sx & SX_C1) ? "si" : "no",
           g_sx_hist[0] * 100.0 / t, g_sx_hist[1] * 100.0 / t, g_sx_hist[2] * 100.0 / t, g_sx_hist[3] * 100.0 / t);
}
static int arg_num(const char *que, const char *s, int lo, int hi) {
    char *end = NULL;
    long x = strtol(s, &end, 10);
    if (!*s || !end || *end || x < lo || x > hi) { fprintf(stderr, "%s: tiene que ser un numero de %d a %d\n", que, lo, hi); exit(1); }
    return (int)x;
}
static int g_sx = 19;
static unsigned g_ffmd = 43;
static int g_mx = 2;
static int options(int argc, char **argv) {
    int k = 1;
    for (int i = 1; i < argc; i++) {
        const char *a = argv[i];
        if (strncmp(a, "--sorpresa=", 11) == 0) {
            g_sx = arg_num("--sorpresa", a + 11, 0, SX_ALL);
            if (g_sx & ~SX_ALL) { fprintf(stderr, "--sorpresa: suma de 1, 2 y 16 (19 = las tres)\n"); exit(1); }
        } else if (strncmp(a, "--ffmd=", 7) == 0) {
            g_ffmd = (unsigned)arg_num("--ffmd", a + 7, 0, FFMD_ALL);
            if (!ffmd_mask_ok(g_ffmd)) { fprintf(stderr, "--ffmd: suma de 1, 2, 8, 16 y 32 (59 = todas)\n"); exit(1); }
        } else if (strncmp(a, "--alr=", 6) == 0) {
            g_alr = arg_num("--alr", a + 6, 0, 15);
        } else if (strncmp(a, "--run=", 6) == 0) {
            g_run = arg_num("--run", a + 6, 0, RUN_MAX);
        } else if (strncmp(a, "--dic3=", 7) == 0) {
            g_dic3 = arg_num("--dic3", a + 7, 0, 1);
        } else if (strncmp(a, "--wl16=", 7) == 0) {
            g_wl16 = arg_num("--wl16", a + 7, 0, 1);
        } else if (strncmp(a, "--tmem=", 7) == 0) {
            g_tmem = arg_num("--tmem", a + 7, 0, TMEM_ALL);
        } else if (strncmp(a, "--peter=", 8) == 0) {
            g_pt = arg_num("--peter", a + 8, 0, PT_ALL);
        } else if (strncmp(a, "--mextra=", 9) == 0) {
            g_mx = arg_num("--mextra", a + 9, 0, MX_MAX);
        } else if (strncmp(a, "--reord=", 8) == 0) {
            g_reord = arg_num("--reord", a + 8, 0, REORD_MAX);
        } else if (strncmp(a, "--v33=", 6) == 0) {
            g_v33 = arg_num("--v33", a + 6, 0, V33_ALL);
        } else if (strncmp(a, "--lognl=", 8) == 0) {
            g_lognl = arg_num("--lognl", a + 8, 0, 1);
        } else if (strncmp(a, "--", 2) == 0) {
            fprintf(stderr, "Opcion desconocida: %s (solo hay --sorpresa=N, --ffmd=N, --mextra=N, --dic3=N, --alr=N, --run=N, --tmem=N, --wl16=N, --peter=N, --reord=N, --v33=N y --lognl=N)\n", a);
            exit(1);
        } else {
            argv[k++] = argv[i];
        }
    }
    argv[k] = NULL;
    return k;
}
int main(int argc, char **argv) {
    init_stretch();
    init_sx();
    init_rec();
    init_st16();
    wrt_init();
    if (fp_fusiona())
        fprintf(stderr, "AVISO: compilado con FMA (falta -ffp-contract=off). Los archivos de nivel 2+ "
                        "pueden no descomprimirse en otro equipo.\n");
    argc = options(argc, argv);
    if (argc == 1) return self_test() ? 0 : 1;
    if (argc >= 4 && argc <= 6 && strcmp(argv[1], "c") == 0) {
        const int tb = argc >= 5 ? arg_num("MEM", argv[4], 10, 28) : 18;
        const int nivel = argc >= 6 ? arg_num("NIVEL", argv[5], 0, NIVEL_MAX) : 1;
        g_progress = 1;
        U64 n;
        U8 *raw = read_file(argv[2], &n);
        FILE *fp = fopen(argv[3], "wb");
        if (!fp) { fprintf(stderr, "No se puede escribir '%s'\n", argv[3]); return 1; }
        double t = now();
        int did = 0;
        Buf c = vcm_compress(raw, n, tb, nivel, g_ffmd, g_sx, g_mx, fp, raw, &did);
        t = now() - t;
        if (fclose(fp) != 0) { fprintf(stderr, "Error al cerrar '%s'\n", argv[3]); return 1; }
        U64 total = c.flushed + c.n;
        printf("%llu -> %llu B | bpc %.3f | %.1f s | MEM=%d nivel=%d | reordenado %s | flujo %llu B\n",
               (unsigned long long)n, (unsigned long long)total, n ? total * 8.0 / n : 0, t, tb, nivel, did ? "SI" : "NO",
               (unsigned long long)g_stream_n);
        if (g_ffmd)
            printf("FFMD mascara=%u flujo_ff=%llu original=%llu (%+.2f %%)\n", g_ffmd, (unsigned long long)g_ff_n,
                   (unsigned long long)n, n ? (g_ff_n * 100.0 / n - 100.0) : 0.0);
        sx_report(g_sx);
        if (g_alr) printf("ALR=%d (aprendizaje adaptativo por juego de pesos)\n", g_alr);
        if (g_run) printf("RUN=%d (repeticion por contexto)\n", g_run);
        if (g_dic3) printf("DIC3=1 (codigos de 3 bytes de la v2.5)\n");
        if (g_wl16) printf("WL16=1 (vocabulario del WLSTM de 16k palabras)\n");
        if (g_tmem || (g_v33 & V33_TUNE))
            printf("TMEM=%d (reparto %s, u16 %s, afinado %s) | tablas=%.1f MB\n", g_tmem,
                   (g_tmem & TMEM_SPLIT) ? "si" : "no", (g_tmem & TMEM_U16) ? "si" : "no",
                   (g_v33 & V33_TUNE) ? "si" : "no", g_tab_bytes / 1048576.0);
        if (g_reord) printf("REORD=%d (%s)\n", g_reord,
                            g_reord == 1 ? "cat especifica >=2" :
                            g_reord == 2 ? "cat especifica >=4" : "cat especifica >=2 + secundaria");
        if (g_v33) printf("V33=%d (apm2 %s, mm2 %s, tune %s)\n", g_v33,
                          (g_v33 & V33_APM2) ? "si" : "no",
                          (g_v33 & V33_MM2) ? "si" : "no",
                          (g_v33 & V33_TUNE) ? "si" : "no");
        if (g_pt) printf("PETER=%d (%s%s%s%s)\n", g_pt, g_pt & PT_2V ? "dos velocidades " : "",
                         g_pt & PT_REB ? "rebote " : "", g_pt & PT_RSEL ? "rebote-mezclador " : "", g_pt & PT_APM ? (PTV == 1 ? "APM-rebote" : "APM-rapido") : "");
        if (g_mx)
            printf("MEXTRA=%d (mezcladores extra: forma%s)\n", g_mx,
                   g_mx == 2 ? " y byte anterior" : g_mx == 3 ? " y estado de la wiki" : "");
        free(c.d);
        return 0;
    }
    if (argc == 4 && strcmp(argv[1], "d") == 0) {
        g_progress = 1;
        U64 n = 0, m = 0;
        FILE *f = fopen(argv[2], "rb");
        if (!f) { fprintf(stderr, "No se puede abrir '%s'\n", argv[2]); return 1; }
        fseek(f, 0, SEEK_END);
        long long sz = ftell(f);
        fseek(f, 0, SEEK_SET);
        n = sz > 0 ? (U64)sz : 0;
        Rd R;
        memset(&R, 0, sizeof R);
        R.f = f;
        R.b = (U8 *)xmalloc(RD_CHUNK);
        double t = now();
        U8 *r = vcm_decompress_rd(&R, &m);
        t = now() - t;
        fclose(f);
        free(R.b);
        if (!r) { fprintf(stderr, "Archivo no valido\n"); return 1; }
        if (!write_file(argv[3], r, (size_t)m)) { fprintf(stderr, "No se puede escribir '%s'\n", argv[3]); return 1; }
        printf("%llu -> %llu B | %.1f s\n", (unsigned long long)n, (unsigned long long)m, t);
        free(r);
        return 0;
    }
    fprintf(stderr, "Uso: %s                     auto-test\n"
                    "     %s c ENTRADA SALIDA [MEM] [NIVEL] [--sorpresa=19] [--ffmd=43] [--mextra=2] [--dic3=1] [--alr=0..15] [--run=0..6] [--tmem=0..3] [--wl16=0..1] [--peter=0..15] [--reord=0..3] [--v33=0..7] [--lognl=0..1]\n"
                    "     %s d ENTRADA SALIDA\n"
                    "MEM de 10 a 28 (18 por defecto); NIVEL de 0 a %d (1 por defecto)\n",
            argv[0], argv[0], argv[0], NIVEL_MAX);
    return 1;
}
