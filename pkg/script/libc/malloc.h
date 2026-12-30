#ifndef __wasm__
#include_next <malloc.h>
#else
#pragma once
#include <stddef.h>
#include "own.h"
size_t malloc_usable_size(void *) OWN(malloc_usable_size);
#endif
