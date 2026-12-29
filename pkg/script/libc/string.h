#ifndef __wasm__
#include_next <string.h>
#else
#pragma once
#include <stddef.h>
#include "own.h"
void *memcpy(void *, const void *, size_t);
void *memmove(void *, const void *, size_t);
void *memset(void *, int, size_t);
int memcmp(const void *, const void *, size_t);
void *memchr(const void *, int, size_t) OWN(memchr);
size_t strlen(const char *) OWN(strlen);
int strcmp(const char *, const char *) OWN(strcmp);
char *strchr(const char *, int) OWN(strchr);
char *strrchr(const char *, int) OWN(strrchr);
char *strstr(const char *, const char *) OWN(strstr);
#endif
