#ifndef __wasm__
#include_next <fcntl.h>
#else
#pragma once
#define O_RDONLY 0
#endif
