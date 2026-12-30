// The functions of a C library that QuickJS calls, for WebAssembly. Included by engine.c.
#include <math.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

int errno;
void *blood_alloc(size_t, size_t);
void blood_free(void *, size_t);
_Noreturn void abort(void) { __builtin_trap(); }

// What Blood hands out has to be given back with its size, which is kept in front.
void *malloc(size_t n) {
    size_t *p = n < SIZE_MAX - 16 ? blood_alloc(n + 16, 16) : NULL;
    if (!p) return NULL;
    *p = n;
    return p + 16 / sizeof *p;
}
size_t malloc_usable_size(void *p) { return p ? ((size_t *)p)[-(ptrdiff_t)(16 / sizeof(size_t))] : 0; }
void free(void *p) { if (p) blood_free((char *)p - 16, malloc_usable_size(p) + 16); }
void *calloc(size_t n, size_t size) {
    size_t all;
    if (__builtin_mul_overflow(n, size, &all)) return NULL;
    void *p = malloc(all);
    if (p) memset(p, 0, all);
    return p;
}
void *realloc(void *old, size_t n) {
    void *p = malloc(n);
    if (!p) return NULL;
    size_t had = malloc_usable_size(old);
    if (old) memcpy(p, old, had < n ? had : n);
    free(old);
    return p;
}

void *memchr(const void *s, int c, size_t n) {
    for (const unsigned char *p = s; n--; p++) if (*p == (unsigned char)c) return (void *)p;
    return NULL;
}
size_t strlen(const char *s) { size_t n = 0; while (s[n]) n++; return n; }
int strcmp(const char *a, const char *b) { while (*a && *a == *b) a++, b++; return (unsigned char)*a - (unsigned char)*b; }
char *strchr(const char *s, int c) { for (;; s++) { if (*s == (char)c) return (char *)s; if (!*s) return NULL; } }
char *strrchr(const char *s, int c) { char *at = NULL; for (;; s++) { if (*s == (char)c) at = (char *)s; if (!*s) return at; } }
char *strstr(const char *s, const char *what) {
    size_t n = strlen(what);
    for (;; s++) {
        size_t i = 0;
        while (i < n && s[i] == what[i]) i++;
        if (i == n) return (char *)s;
        if (!*s) return NULL;
    }
}

double round(double x) { return trunc(x + copysign(0x1.fffffffffffffp-2, x)); }
long lrint(double x) { return (long)rint(x); }
double scalbn(double x, int n) {
    for (; n > 1000; n -= 1000) x *= 0x1p1000;
    for (; n < -900; n += 900) x *= 0x1p-900;
    union { uint64_t bits; double value; } by = { .bits = (uint64_t)(1023 + n) << 52 };
    return x * by.value;
}
double frexp(double x, int *e) {
    union { double value; uint64_t bits; } u = { x };
    int up = (int)(u.bits >> 52 & 0x7ff);
    *e = 0;
    if (up == 0x7ff || x == 0) return x;
    if (!up) { x = frexp(x * 0x1p64, e); *e -= 64; return x; }
    *e = up - 1022;
    u.bits = (u.bits & 0x800fffffffffffff) | 0x3fe0000000000000;
    return u.value;
}
double strtod(const char *s, char **end) { JSATODTempMem m; const char *at; double d = js_atod(s, &at, 10, 0, &m); if (end) *end = (char *)at; return d; }

// Flags -, 0 and +, a width, a precision, and d, i, u, x, X, p, c and s. Anything else is written as it is.
int vsnprintf(char *out, size_t room, const char *f, va_list all) {
    size_t n = 0;
#define PUT(c) do { char ch = (c); if (n + 1 < room) out[n] = ch; n++; } while (0)
    for (; *f; f++) {
        if (*f != '%') { PUT(*f); continue; }
        const char *from = f++;
        int left = 0, zero = 0, plus = 0, wide = 0, most = -1, big = 0;
        for (;; f++) { if (*f == '-') left = 1; else if (*f == '0') zero = 1; else if (*f == '+') plus = 1; else break; }
        if (*f == '*') { wide = va_arg(all, int); f++; if (wide < 0) { left = 1; wide = -wide; } }
        else while (*f >= '0' && *f <= '9') wide = wide * 10 + *f++ - '0';
        if (*f == '.') { most = 0; f++; if (*f == '*') { most = va_arg(all, int); f++; } else while (*f >= '0' && *f <= '9') most = most * 10 + *f++ - '0'; }
        for (;; f++) { if (*f == 'l') big++; else if (*f == 'j') big = 2; else if (*f != 'z' && *f != 't' && *f != 'h') break; }
        char digits[24], sign = 0;
        const char *text = digits;
        size_t len = 0;
        if (*f == 's') { text = va_arg(all, const char *); if (!text) text = "(null)"; while ((most < 0 || len < (size_t)most) && text[len]) len++; zero = 0; }
        else if (*f == 'c') { digits[0] = (char)va_arg(all, int); len = 1; zero = 0; }
        else if (*f && strchr("diuxXp", *f)) {
            int with_sign = *f == 'd' || *f == 'i';
            uint64_t v = big > 1 ? va_arg(all, uint64_t) : with_sign ? (uint64_t)(int64_t)va_arg(all, int) : va_arg(all, unsigned);
            if (with_sign && (int64_t)v < 0) { sign = '-'; v = -v; } else if (with_sign && plus) sign = '+';
            unsigned base = with_sign || *f == 'u' ? 10 : 16;
            char *p = digits + sizeof digits;
            do { *--p = (*f == 'X' ? "0123456789ABCDEF" : "0123456789abcdef")[v % base]; v /= base; } while (v);
            text = p;
            len = (size_t)(digits + sizeof digits - p);
        }
        else { if (*f == '%') { PUT('%'); continue; } while (from <= f && *from) PUT(*from++); if (!*f) break; continue; }
        int pad = wide - (int)len - (sign != 0);
        if (!left && !zero) while (pad-- > 0) PUT(' ');
        if (sign) PUT(sign);
        if (!left && zero) while (pad-- > 0) PUT('0');
        for (size_t i = 0; i < len; i++) PUT(text[i]);
        if (left) while (pad-- > 0) PUT(' ');
    }
#undef PUT
    if (room) out[n < room ? n : room - 1] = 0;
    return (int)n;
}
int snprintf(char *out, size_t room, const char *f, ...) {
    va_list all;
    va_start(all, f);
    int n = vsnprintf(out, room, f, all);
    va_end(all);
    return n;
}
