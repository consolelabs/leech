#ifndef __wasm__
#include_next <time.h>
#else
#pragma once
typedef long long time_t;
struct tm { int tm_sec, tm_min, tm_hour, tm_mday, tm_mon, tm_year, tm_wday, tm_yday, tm_isdst; long tm_gmtoff; };
struct timespec { time_t tv_sec; long tv_nsec; };
#define CLOCK_MONOTONIC 1
#define CLOCK_REALTIME 0
static inline int clock_gettime(int c, struct timespec *t) { (void)c; t->tv_sec = 0; t->tv_nsec = 0; return 0; }
static inline struct tm *localtime_r(const time_t *at, struct tm *t) { (void)at; __builtin_memset(t, 0, sizeof *t); return t; }
#endif
