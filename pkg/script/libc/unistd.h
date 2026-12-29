#ifndef __wasm__
#include_next <unistd.h>
#else
#pragma once
#include <stddef.h>
// Only stirs hash tables here, and a script has to go the same way each time.
static inline int getentropy(void *p, size_t n) { __builtin_memset(p, 7, n); return 0; }
#endif
