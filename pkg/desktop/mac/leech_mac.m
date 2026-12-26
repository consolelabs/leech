/* Right-clicks, and pages in browser tabs.
 *
 * Blood 0.0.19's window draws into a UiMetalView, whose shellHandle is the handle Blood's own calls take. It
 * lets other views sit above that one, and passes them their clicks and keys. It has no right-clicks, so
 * they're given to it here, and a page would keep the app's shortcuts to itself. Everything runs on the main thread, which is where Blood runs the app's loop.
 */
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>
#include "leech_mac.h"

extern uint64_t blood_ui_post_event(uint64_t host, uint64_t kind, uint64_t mods, int64_t a, int64_t b);
extern float blood_ui_ui_scale(uint64_t host);

static uint64_t handle_of(NSView *v) { return [[v valueForKey:@"shellHandle"] unsignedLongLongValue]; }

static NSView *view_of(uint64_t host) {
    Class metal = NSClassFromString(@"UiMetalView");
    if (!metal || host == 0) return nil;
    for (NSWindow *w in NSApp.windows)
        for (NSView *v in w.contentView.subviews)
            if ([v isKindOfClass:metal] && handle_of(v) == host) return v;
    return nil;
}

// ---- right-clicks

static IMP left_down;

static void right_down(NSView *self, SEL cmd, NSEvent *e) {
    (void)cmd;
    uint64_t host = handle_of(self);
    if (host == 0) return;
    float scale = blood_ui_ui_scale(host);
    if (scale <= 0) scale = 1;
    NSPoint p = [self convertPoint:e.locationInWindow fromView:nil];
    int64_t x = llround(p.x / scale * 16), y = llround(p.y / scale * 16);
    // Bits 16 and 17 say which button it is.
    blood_ui_post_event(host, 4, 1u << 16, x, y);
    blood_ui_post_event(host, 5, 1u << 16, x, y);
}

static void any_down(NSView *self, SEL cmd, NSEvent *e) {
    if (e.modifierFlags & NSEventModifierFlagControl) right_down(self, cmd, e);
    else ((void (*)(id, SEL, NSEvent *))left_down)(self, cmd, e);
}

int32_t leech_mac_watch(uint64_t host) {
    if (left_down) return 1;
    Class metal = NSClassFromString(@"UiMetalView");
    if (!metal || !view_of(host)) return 0;
    class_addMethod(metal, @selector(rightMouseDown:), (IMP)right_down, "v@:@");
    left_down = method_setImplementation(class_getInstanceMethod(metal, @selector(mouseDown:)), (IMP)any_down);
    return 1;
}

// ---- pages

static bool fine(NSURL *u) {
    NSString *s = u.scheme.lowercaseString;
    return [s isEqual:@"http"] || [s isEqual:@"https"] || [u.absoluteString isEqual:@"about:blank"];
}

@interface LeechWeb : NSObject <WKNavigationDelegate, WKUIDelegate>
@end
@implementation LeechWeb
- (void)webView:(WKWebView *)v decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))done {
    // Only pages: nothing here opens files or other apps.
    done(!a.targetFrame.isMainFrame || fine(a.request.URL) ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)v decidePolicyForNavigationResponse:(WKNavigationResponse *)r decisionHandler:(void (^)(WKNavigationResponsePolicy))done {
    done(r.canShowMIMEType ? WKNavigationResponsePolicyAllow : WKNavigationResponsePolicyCancel);
}
- (WKWebView *)webView:(WKWebView *)v createWebViewWithConfiguration:(WKWebViewConfiguration *)c forNavigationAction:(WKNavigationAction *)a windowFeatures:(WKWindowFeatures *)f {
    if (fine(a.request.URL)) [v loadRequest:a.request];
    return nil;
}
- (void)webView:(WKWebView *)v requestMediaCapturePermissionForOrigin:(WKSecurityOrigin *)o initiatedByFrame:(WKFrameInfo *)f type:(WKMediaCaptureType)t decisionHandler:(void (^)(WKPermissionDecision))done {
    done(WKPermissionDecisionDeny);
}
- (void)webView:(WKWebView *)v didFailProvisionalNavigation:(WKNavigation *)n withError:(NSError *)e {
    // Stopped, or turned into something that isn't shown.
    if (e.code == NSURLErrorCancelled || [e.domain isEqual:@"WebKitErrorDomain"]) return;
    NSString *why = [[e.localizedDescription stringByReplacingOccurrencesOfString:@"&" withString:@"&amp;"] stringByReplacingOccurrencesOfString:@"<" withString:@"&lt;"];
    NSURL *at = e.userInfo[NSURLErrorFailingURLErrorKey];
    [v loadHTMLString:[NSString stringWithFormat:@"<title>Didn't open</title><body style='background:#0a0a0a;color:#a19a97;font:13px ui-monospace,monospace;padding:14px'><p style='color:#ff4a5f'>This page didn't open.<p>%@", why] baseURL:at && fine(at) ? at : nil];
}
@end

/* A page that has the cursor gets every key first. The app's own shortcuts still have to work then, so they go to
 * leech. The rest, such as copy, paste and reload, stays with the page. */
@interface LeechPage : WKWebView
@property(weak) NSView *metal;
@end
@implementation LeechPage
- (BOOL)performKeyEquivalent:(NSEvent *)e {
    NSResponder *r = self.window.firstResponder;
    NSString *s = e.charactersIgnoringModifiers.lowercaseString;
    if (e.type != NSEventTypeKeyDown || !self.metal || s.length != 1 || ![r isKindOfClass:NSView.class] || ![(NSView *)r isDescendantOf:self]) return [super performKeyEquivalent:e];
    // The bits are Blood's: 1 for command, 2 for shift, 4 for option, 8 for control.
    NSEventModifierFlags f = e.modifierFlags;
    uint64_t mods = (f & NSEventModifierFlagCommand ? 1 : 0) | (f & NSEventModifierFlagShift ? 2 : 0) | (f & NSEventModifierFlagOption ? 4 : 0) | (f & NSEventModifierFlagControl ? 8 : 0);
    NSString *ours = mods == 1 ? @"kno,/bi123456789" : mods == 9 ? @"rbp" : mods == 12 ? @"t" : mods == 5 ? @"w" : @"";
    // With option held a letter may come as another sign, so then the key's place says which it is.
    if (mods == 12 && e.keyCode == 17) s = @"t";
    if (mods == 5 && e.keyCode == 13) s = @"w";
    if ([ours rangeOfString:s].location == NSNotFound) return [super performKeyEquivalent:e];
    [self.window makeFirstResponder:self.metal];
    blood_ui_post_event(handle_of(self.metal), 7, mods, [s characterAtIndex:0], 0);
    return YES;
}
@end

static LeechWeb *keeper;
static NSMutableDictionary<NSNumber *, WKWebView *> *pages;

int32_t leech_mac_web_open(uint64_t host, uint64_t id, const uint8_t *url, size_t len) {
    @autoreleasepool {
        NSView *metal = view_of(host);
        NSURL *u = [NSURL URLWithString:[[NSString alloc] initWithBytes:url length:len encoding:NSUTF8StringEncoding] ?: @""];
        if (!metal || !u || !fine(u)) return 0;
        if (!pages) { pages = [NSMutableDictionary new]; keeper = [LeechWeb new]; }
        WKWebView *v = pages[@(id)];
        if (!v) {
            LeechPage *page = [[LeechPage alloc] initWithFrame:NSMakeRect(0, 0, 100, 100) configuration:[WKWebViewConfiguration new]];
            page.metal = metal;
            v = page;
            v.navigationDelegate = keeper;
            v.UIDelegate = keeper;
            v.allowsBackForwardNavigationGestures = YES;
            v.inspectable = YES;
            v.underPageBackgroundColor = [NSColor colorWithSRGBRed:0.04 green:0.04 blue:0.04 alpha:1];
            v.hidden = YES;
            [metal.superview addSubview:v positioned:NSWindowAbove relativeTo:metal];
            pages[@(id)] = v;
        }
        [v loadRequest:[NSURLRequest requestWithURL:u]];
        return 1;
    }
}

int32_t leech_mac_web_place(uint64_t host, uint64_t id, float x, float y, float w, float h, uint32_t shown) {
    WKWebView *v = pages[@(id)];
    NSView *metal = view_of(host);
    if (!v || !metal) return 0;
    if (!shown) {
        if (!v.hidden) {
            NSResponder *r = v.window.firstResponder;
            if ([r isKindOfClass:NSView.class] && [(NSView *)r isDescendantOf:v]) [v.window makeFirstResponder:metal];
            v.hidden = YES;
        }
        return 1;
    }
    float scale = blood_ui_ui_scale(host);
    if (scale <= 0) scale = 1;
    NSRect at = [metal convertRect:NSMakeRect(x * scale, y * scale, w * scale, h * scale) toView:metal.superview];
    if (!NSEqualRects(v.frame, at)) v.frame = at;
    if (v.hidden) v.hidden = NO;
    return 1;
}

int32_t leech_mac_web_do(uint64_t id, uint32_t what) {
    WKWebView *v = pages[@(id)];
    if (!v) return 0;
    if (what == 0) [v goBack];
    if (what == 1) [v goForward];
    if (what == 2) [v reload];
    if (what == 3) [v stopLoading];
    return 1;
}

/* Three letters for loading, back and forward, then the address and the title, each on a line. */
uint64_t leech_mac_web_state(uint64_t id, uint8_t *out, size_t cap) {
    @autoreleasepool {
        WKWebView *v = pages[@(id)];
        if (!v) return 0;
        NSString *title = [v.title ?: @"" stringByReplacingOccurrencesOfString:@"\n" withString:@" "];
        if (title.length > 200) title = [title substringToIndex:200];
        NSString *s = [NSString stringWithFormat:@"%c%c%c\n%@\n%@", v.loading ? 'y' : 'n', v.canGoBack ? 'y' : 'n', v.canGoForward ? 'y' : 'n', v.URL.absoluteString ?: @"", title];
        NSData *d = [s dataUsingEncoding:NSUTF8StringEncoding allowLossyConversion:YES];
        if (d.length > cap) return 0;
        memcpy(out, d.bytes, d.length);
        return d.length;
    }
}

int32_t leech_mac_web_close(uint64_t id) {
    WKWebView *v = pages[@(id)];
    if (!v) return 0;
    leech_mac_web_do(id, 3);
    v.navigationDelegate = nil;
    v.UIDelegate = nil;
    NSResponder *r = v.window.firstResponder;
    if ([r isKindOfClass:NSView.class] && [(NSView *)r isDescendantOf:v]) [v.window makeFirstResponder:v.superview.subviews.firstObject];
    [v removeFromSuperview];
    [pages removeObjectForKey:@(id)];
    return 1;
}
