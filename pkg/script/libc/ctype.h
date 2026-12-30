#ifndef __wasm__
#include_next <ctype.h>
#else
#pragma once
static inline int isdigit(int c) { return c >= '0' && c <= '9'; }
#endif
