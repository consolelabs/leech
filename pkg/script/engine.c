// QuickJS itself. WebAssembly has no C library, so `libc` has the little that QuickJS needs of one.
#ifdef __wasm__
#define __wasi__ 1
#endif
#include "quickjs/quickjs-amalgam.c"
#ifdef __wasm__
#include "libc/libc.c"
#endif
