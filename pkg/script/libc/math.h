#ifndef __wasm__
#include_next <math.h>
#else
#pragma once
#include "own.h"
#define NAN __builtin_nanf("")
#define INFINITY __builtin_inff()
#define isnan __builtin_isnan
#define isinf __builtin_isinf
#define isfinite __builtin_isfinite
#define signbit __builtin_signbit
#define fabs __builtin_fabs
#define floor __builtin_floor
#define ceil __builtin_ceil
#define trunc __builtin_trunc
#define rint __builtin_rint
#define sqrt __builtin_sqrt
#define copysign __builtin_copysign
#define fmin __builtin_fmin
#define fmax __builtin_fmax
// JavaScript's own, which the page passes in. They go by other names, or clang would take them for its own.
#define FROM_PAGE(module, name) __attribute__((import_module(module), import_name(#name))) double page_##name
FROM_PAGE("Math", sin)(double);
#define sin page_sin
FROM_PAGE("Math", cos)(double);
#define cos page_cos
FROM_PAGE("Math", tan)(double);
#define tan page_tan
FROM_PAGE("Math", asin)(double);
#define asin page_asin
FROM_PAGE("Math", acos)(double);
#define acos page_acos
FROM_PAGE("Math", atan)(double);
#define atan page_atan
FROM_PAGE("Math", sinh)(double);
#define sinh page_sinh
FROM_PAGE("Math", cosh)(double);
#define cosh page_cosh
FROM_PAGE("Math", tanh)(double);
#define tanh page_tanh
FROM_PAGE("Math", asinh)(double);
#define asinh page_asinh
FROM_PAGE("Math", acosh)(double);
#define acosh page_acosh
FROM_PAGE("Math", atanh)(double);
#define atanh page_atanh
FROM_PAGE("Math", exp)(double);
#define exp page_exp
FROM_PAGE("Math", expm1)(double);
#define expm1 page_expm1
FROM_PAGE("Math", log)(double);
#define log page_log
FROM_PAGE("Math", log1p)(double);
#define log1p page_log1p
FROM_PAGE("Math", log2)(double);
#define log2 page_log2
FROM_PAGE("Math", log10)(double);
#define log10 page_log10
FROM_PAGE("Math", cbrt)(double);
#define cbrt page_cbrt
FROM_PAGE("Math", atan2)(double, double);
#define atan2 page_atan2
FROM_PAGE("Math", pow)(double, double);
#define pow page_pow
FROM_PAGE("Math", hypot)(double, double);
#define hypot page_hypot
FROM_PAGE("page", fmod)(double, double);
#define fmod page_fmod
double scalbn(double, int) OWN(scalbn);
double frexp(double, int *) OWN(frexp);
long lrint(double) OWN(lrint);
double round(double) OWN(round);
#endif
