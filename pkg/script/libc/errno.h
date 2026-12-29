#ifndef __wasm__
#include_next <errno.h>
#else
#pragma once
extern int errno;
#endif
