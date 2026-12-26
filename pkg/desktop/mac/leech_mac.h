/* What the Mac app needs from AppKit and WebKit that Blood's own window doesn't have. */
#ifndef LEECH_MAC_H
#define LEECH_MAC_H
#include <stddef.h>
#include <stdint.h>

int32_t leech_mac_watch(uint64_t host);
int32_t leech_mac_web_open(uint64_t host, uint64_t id, const uint8_t *url, size_t len);
int32_t leech_mac_web_place(uint64_t host, uint64_t id, float x, float y, float w, float h, uint32_t shown);
int32_t leech_mac_web_do(uint64_t id, uint32_t what);
uint64_t leech_mac_web_state(uint64_t id, uint8_t *out, size_t cap);
int32_t leech_mac_web_close(uint64_t id);
#endif
