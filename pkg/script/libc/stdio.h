#ifndef __wasm__
#include_next <stdio.h>
#else
#pragma once
#include <stdarg.h>
#include <stddef.h>
#include "own.h"
typedef struct FILE FILE;
#define stdout ((FILE *)0)
#define stderr ((FILE *)0)
int vsnprintf(char *, size_t, const char *, va_list) OWN(vsnprintf);
int snprintf(char *, size_t, const char *, ...) OWN(snprintf);
// QuickJS only prints to look at itself.
#define printf(...) 0
#define fprintf(...) 0
#define vfprintf(...) 0
#define putchar(c) 0
#define fwrite(...) 0
#endif
