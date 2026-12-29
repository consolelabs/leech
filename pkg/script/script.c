// Runs script.js in QuickJS. A script gets JavaScript itself and nothing else: no files, network, modules or timers.
#include <stdint.h>
#include <string.h>
#include "quickjs/quickjs.h"

// Every so many steps QuickJS asks whether to go on. Counted rather than timed, so that a script ends in the same place each time.
enum { MOST_ASKS = 10000, MOST_MEMORY = 64 << 20, MOST_STACK = 192 << 10 };

static int too_long(JSContext *ctx, void *asks) {
    (void)ctx;
    return ++*(int *)asks > MOST_ASKS;
}

static int64_t put(const char *text, size_t len, uint8_t *out, size_t room) {
    if (len > room) return -2;
    memcpy(out, text, len);
    return (int64_t)len;
}

// The output's length, -1 if the script was ended for taking too long or too much, or -2 if there's no room for the output.
// `runner` is script.js with a zero after it.
int64_t leech_script_run(const char *runner, size_t runner_len, const uint8_t *input, size_t len, uint8_t *out, size_t room) {
    int asks = 0;
    int64_t got = -1;
    JSRuntime *rt = JS_NewRuntime();
    if (!rt) return -1;
    JS_SetMemoryLimit(rt, MOST_MEMORY);
    JS_SetMaxStackSize(rt, MOST_STACK);
    JS_SetInterruptHandler(rt, too_long, &asks);
    JSContext *ctx = JS_NewContext(rt);
    if (ctx) {
        JSValue start = JS_Eval(ctx, runner, runner_len - 1, "leech", JS_EVAL_TYPE_GLOBAL);
        JSValue text = JS_NewStringLen(ctx, (const char *)input, len);
        JSValue step = JS_Call(ctx, start, JS_UNDEFINED, 1, &text);
        JS_FreeValue(ctx, text);
        JS_FreeValue(ctx, start);
        while (JS_IsFunction(ctx, step)) {
            JSContext *at;
            while (JS_ExecutePendingJob(rt, &at) > 0) {}
            // A job that's cut short may leave the script's own promise waiting forever, so this is looked at first.
            if (asks > MOST_ASKS) break;
            JSValue said = JS_Call(ctx, step, JS_UNDEFINED, 0, NULL);
            size_t n = 0;
            const char *words = JS_IsString(said) ? JS_ToCStringLen(ctx, &n, said) : NULL;
            if (words && n) got = put(words, n, out, room);
            int over = !words || n;
            JS_FreeCString(ctx, words);
            JS_FreeValue(ctx, said);
            if (over) break;
        }
        JS_FreeValue(ctx, step);
        JS_FreeContext(ctx);
    }
    JS_FreeRuntime(rt);
    return got;
}
