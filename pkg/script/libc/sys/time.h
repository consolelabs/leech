#ifndef __wasm__
#include_next <sys/time.h>
#else
#pragma once
#include <time.h>
struct timeval { time_t tv_sec; long tv_usec; };
static inline int gettimeofday(struct timeval *t, void *z) { (void)z; t->tv_sec = 0; t->tv_usec = 0; return 0; }
#endif
