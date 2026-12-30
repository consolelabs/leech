#pragma once
// Blood brings a few functions with these names for itself, so ours go by another name once compiled.
#define OWN(name) __asm__("script_" #name)
