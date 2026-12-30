#ifndef __wasm__
#include_next <assert.h>
#else
#pragma once
#define assert(x) ((void)0)
#endif
