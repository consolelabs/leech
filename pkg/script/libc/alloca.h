#ifndef __wasm__
#include_next <alloca.h>
#else
#pragma once
#define alloca __builtin_alloca
#endif
