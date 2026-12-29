#ifndef __wasm__
#include_next <stdlib.h>
#else
#pragma once
#include <stddef.h>
#include "own.h"
void *malloc(size_t) OWN(malloc);
void *calloc(size_t, size_t) OWN(calloc);
void *realloc(void *, size_t) OWN(realloc);
void free(void *) OWN(free);
double strtod(const char *, char **) OWN(strtod);
#define alloca __builtin_alloca
_Noreturn void abort(void) OWN(abort);
static inline int abs(int n) { return n < 0 ? -n : n; }
#endif
