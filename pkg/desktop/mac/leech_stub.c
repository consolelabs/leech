/* There are no browser tabs outside macOS. */
#include "leech_mac.h"

int32_t leech_mac_watch(uint64_t host) { (void)host; return 0; }
int32_t leech_mac_web_open(uint64_t host, uint64_t id, const uint8_t *url, size_t len) { (void)host; (void)id; (void)url; (void)len; return 0; }
int32_t leech_mac_web_place(uint64_t host, uint64_t id, float x, float y, float w, float h, uint32_t shown) { (void)host; (void)id; (void)x; (void)y; (void)w; (void)h; (void)shown; return 0; }
int32_t leech_mac_web_do(uint64_t id, uint32_t what) { (void)id; (void)what; return 0; }
uint64_t leech_mac_web_state(uint64_t id, uint8_t *out, size_t cap) { (void)id; (void)out; (void)cap; return 0; }
int32_t leech_mac_web_close(uint64_t id) { (void)id; return 0; }
