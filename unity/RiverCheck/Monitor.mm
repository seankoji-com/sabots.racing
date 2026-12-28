// Cross-platform part of the test product. The same WebKit stage runner and
// result writer are exercised in the Mac rehearsal and on the iPad.
#import <Foundation/Foundation.h>
#import <TargetConditionals.h>
#import <WebKit/WebKit.h>
#import <QuartzCore/QuartzCore.h>
#import <cmath>
#if TARGET_OS_IOS
#import <UIKit/UIKit.h>
typedef UIView RCView;
typedef UILabel RCLabel;
extern "C" void UnityPause(int);
#else
#import <Cocoa/Cocoa.h>
typedef NSView RCView;
typedef NSTextField RCLabel;
#endif

#define RC_API extern "C" __attribute__((visibility("default")))

static RCView *activeView(void) {
#if TARGET_OS_IOS
    for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
        if (![scene isKindOfClass:UIWindowScene.class] ||
            scene.activationState!=UISceneActivationStateForegroundActive) continue;
        for (UIWindow *window in ((UIWindowScene *)scene).windows)
            if (window.isKeyWindow) return window.rootViewController.view;
    }
    // Unity releases without a scene manifest still use a single UIWindow.
    id<UIApplicationDelegate> delegate=UIApplication.sharedApplication.delegate;
    if ([delegate respondsToSelector:@selector(window)]) return delegate.window.rootViewController.view;
    return nil;
#else
    return (NSApp.mainWindow ?: NSApp.keyWindow).contentView;
#endif
}

// Nil when the view can host a trial. Otherwise, what the person should do.
// The iOS 27 SDK no longer honours UIRequiresFullScreen, so check the size.
static NSString *obstacle(RCView *view, CGSize wanted) {
    CGSize now=view.bounds.size;
#if TARGET_OS_IOS
    if (UIApplication.sharedApplication.applicationState!=UIApplicationStateActive) return @"Waiting for River Check to be in front.";
    if (NSProcessInfo.processInfo.lowPowerModeEnabled)
        return @"Turn off Low Power Mode in Settings, under Battery.\nThen come back to River Check.";
    if (NSProcessInfo.processInfo.thermalState==NSProcessInfoThermalStateCritical)
        return @"The iPad is too hot. River Check will carry on when it has cooled.";
    UIScreen *screen=view.window.windowScene.screen ?: UIScreen.mainScreen;
    CGSize full=screen.bounds.size;
    if (now.width<now.height) return @"Turn the iPad sideways.";
    if (std::fabs(now.width-full.width)>1 || std::fabs(now.height-full.height)>1)
        return @"Make River Check fill the whole screen.\nIn Settings, open Multitasking & Gestures and choose Full Screen Apps.";
#endif
    if (wanted.width>0 && (lround(now.width)!=lround(wanted.width) || lround(now.height)!=lround(wanted.height)))
        return @"The window changed size. Put it back to carry on.";
    return nil;
}

// A plain message over the whole view, before or between trials.
static RCLabel *banner;
static void notice(RCView *view, NSString *message) {
    if (!message.length) { [banner removeFromSuperview]; banner=nil; return; }
    if (!banner) {
#if TARGET_OS_IOS
        banner=[[UILabel alloc] initWithFrame:CGRectZero];
        banner.numberOfLines=0;
        banner.textAlignment=NSTextAlignmentCenter;
        banner.textColor=UIColor.whiteColor;
        banner.font=[UIFont systemFontOfSize:26 weight:UIFontWeightSemibold];
        banner.backgroundColor=[UIColor colorWithRed:.035 green:.20 blue:.27 alpha:1];
#else
        banner=[NSTextField wrappingLabelWithString:@""];
        banner.alignment=NSTextAlignmentCenter;
        banner.textColor=NSColor.whiteColor;
        banner.font=[NSFont systemFontOfSize:22 weight:NSFontWeightSemibold];
        banner.drawsBackground=YES;
        banner.backgroundColor=[NSColor colorWithRed:.035 green:.20 blue:.27 alpha:1];
#endif
    }
#if TARGET_OS_IOS
    banner.text=message;
#else
    banner.stringValue=message;
#endif
    banner.frame=view.bounds;
    if (banner.superview!=view) [view addSubview:banner];
}

static NSDictionary *systemSample(void) {
    NSProcessInfo *process=NSProcessInfo.processInfo;
    NSArray *states=@[@"nominal",@"fair",@"serious",@"critical"];
    NSInteger state=process.thermalState;
    NSMutableDictionary *result=[@{@"time":@(NSDate.date.timeIntervalSince1970),
        @"uptime":@(process.systemUptime),
        @"thermal":state>=0 && state<(NSInteger)states.count ? states[state] : @"unknown"} mutableCopy];
#if TARGET_OS_IOS
    UIDevice *device=UIDevice.currentDevice;
    result[@"batteryLevel"]=@(device.batteryLevel);
    result[@"batteryState"]=@[@"unknown",@"unplugged",@"charging",@"full"][device.batteryState];
    result[@"lowPower"]=@(process.lowPowerModeEnabled);
#else
    result[@"batteryLevel"]=@(-1);
    result[@"batteryState"]=@"Mac rehearsal";
#endif
    return result;
}

// Serve only the bundled Web folder through a private URL scheme. An ephemeral
// WKWebsiteDataStore isolates cookies, local storage and caches for each stage.
@interface RCLocal : NSObject <WKURLSchemeHandler>
@property(nonatomic,copy) NSString *root;
@end

@implementation RCLocal
- (void)webView:(WKWebView *)web startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSURL *url=task.request.URL;
    NSString *relative=url.path;
    NSDictionary *types=@{@"html":@"text/html",@"js":@"text/javascript",@"json":@"application/json",
        @"css":@"text/css",@"woff2":@"font/woff2",@"png":@"image/png",@"jpg":@"image/jpeg",
        @"webp":@"image/webp",@"svg":@"image/svg+xml",@"glb":@"model/gltf-binary"};
    BOOL local=[url.scheme isEqual:@"rivercheck"] && [url.host isEqual:@"game"] &&
        [relative hasPrefix:@"/"] && ![relative.pathComponents containsObject:@".."];
    NSString *path=local ? [[self.root stringByAppendingPathComponent:[relative substringFromIndex:1]]
                             stringByResolvingSymlinksInPath] : nil;
    NSData *data=nil;
    if ([path hasPrefix:[self.root stringByAppendingString:@"/"]])
        data=[NSData dataWithContentsOfFile:path options:NSDataReadingMappedIfSafe error:nil];
    NSString *type=types[relative.pathExtension.lowercaseString] ?: @"application/octet-stream";
    NSHTTPURLResponse *response=[[NSHTTPURLResponse alloc] initWithURL:url statusCode:data ? 200:404
        HTTPVersion:@"HTTP/1.1" headerFields:@{@"Content-Type":type,@"Cache-Control":@"no-store",
        @"Access-Control-Allow-Origin":@"*",@"Content-Length":@(data.length).stringValue}];
    [task didReceiveResponse:response];
    if (data) [task didReceiveData:data];
    [task didFinish];
}
- (void)webView:(WKWebView *)web stopURLSchemeTask:(id<WKURLSchemeTask>)task {}
@end

@interface RCMonitor : NSObject <WKNavigationDelegate,WKScriptMessageHandler>
@property(nonatomic,weak) RCView *view;
@property(nonatomic,strong) RCLabel *label;
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,copy) NSString *root;
@property(nonatomic,copy) NSString *output;
@property(nonatomic,strong) NSDictionary *plan;
@property(nonatomic,strong) NSDictionary *stage;
@property(nonatomic,strong) NSMutableArray *observations;
@property(nonatomic,strong) NSTimer *sampler;
@property(nonatomic,copy) NSString *problem;
@property(nonatomic) NSInteger completed;
@property(nonatomic) NSInteger position; // The trial to run next, from 1.
@property(nonatomic) NSInteger attempt;
@property(nonatomic,strong) NSMutableArray *faults;
@property(nonatomic,strong) NSMutableArray *skipped;
@property(nonatomic,strong) NSMutableArray *notes;
@property(nonatomic) BOOL active;  // Between a trial's start and its result.
@property(nonatomic) BOOL faulted; // The last attempt was lost.
@property(nonatomic) BOOL waking;  // Unity should resume once we are in front.
@property(nonatomic) BOOL saved;
@property(nonatomic) BOOL stopped;
@property(nonatomic) BOOL suspended;
@property(nonatomic) BOOL previousIdle;
@property(nonatomic) BOOL previousBattery;
@property(nonatomic) double deadline;
@property(nonatomic) NSInteger width;
@property(nonatomic) NSInteger height;
- (BOOL)begin:(NSInteger)index;
- (void)fail:(NSString *)reason;
- (void)fault:(NSString *)reason;
- (void)note:(NSString *)text;
- (BOOL)save:(NSDictionary *)payload;
- (void)finish:(NSString *)reason;
@end

@implementation RCMonitor
- (void)status:(NSString *)text final:(BOOL)final {
    if (!self.label) {
#if TARGET_OS_IOS
        self.label=[[UILabel alloc] initWithFrame:CGRectZero];
        self.label.textAlignment=NSTextAlignmentCenter;
        self.label.textColor=UIColor.whiteColor;
        self.label.numberOfLines=0;
        self.label.userInteractionEnabled=NO;
#else
        self.label=[NSTextField wrappingLabelWithString:@""];
        self.label.textColor=NSColor.whiteColor;
        self.label.alignment=NSTextAlignmentCenter;
        self.label.drawsBackground=YES;
        self.label.bezeled=NO;
        self.label.editable=NO;
        self.label.selectable=NO;
#endif
    }
    CGRect bounds=self.view.bounds;
    CGFloat w=CGRectGetWidth(bounds), h=CGRectGetHeight(bounds);
    CGFloat top=14;
    CGRect rect=CGRectMake(0,0,w,h);
    if (!final) {
        CGFloat box=MIN(w-20,490);
#if TARGET_OS_IOS
        top+=self.view.safeAreaInsets.top;
#else
        top=self.view.isFlipped ? top : h-top-32;
#endif
        rect=CGRectMake((w-box)/2,top,box,32);
    }
#if TARGET_OS_IOS
    self.label.font=[UIFont systemFontOfSize:final ? 28 : 15 weight:UIFontWeightSemibold];
    self.label.backgroundColor=[UIColor colorWithRed:.035 green:.20 blue:.27 alpha:final ? 1:.94];
    self.label.text=text;
#else
    self.label.font=[NSFont systemFontOfSize:final ? 24 : 14 weight:NSFontWeightSemibold];
    self.label.backgroundColor=[NSColor colorWithRed:.035 green:.20 blue:.27 alpha:final ? 1:.94];
    self.label.stringValue=text;
    if (final) rect=CGRectMake(0,h/2-70,w,140);
#endif
    self.label.frame=rect;
    [self.label removeFromSuperview];
    [self.view addSubview:self.label];
}

- (BOOL)write:(id)data name:(NSString *)name {
    NSData *json=[NSJSONSerialization dataWithJSONObject:data options:0 error:nil];
    NSString *dest=[self.output stringByAppendingPathComponent:name];
    if (!json || [NSFileManager.defaultManager fileExistsAtPath:dest]) return NO;
    return [json writeToFile:dest options:NSDataWritingAtomic error:nil];
}

- (void)closeWeb {
    WKWebView *old=self.web;
    self.web=nil;
    if (old) {
        old.navigationDelegate=nil;
        [old.configuration.userContentController removeScriptMessageHandlerForName:@"riverCheck"];
        [old stopLoading];
        [old removeFromSuperview];
    }
#if TARGET_OS_IOS
    if (self.suspended) {
        self.suspended=NO;
        dispatch_async(dispatch_get_main_queue(),^{
            // Unity must not draw while another app is in front.
            if (UIApplication.sharedApplication.applicationState==UIApplicationStateActive) [self wake];
            else self.waking=YES;
        });
    }
#endif
}

#if TARGET_OS_IOS
- (void)wake {
    self.waking=NO;
    UnityPause(0);
    UIApplication.sharedApplication.idleTimerDisabled=!self.stopped;
}
- (void)active:(NSNotification *)unused {
    if (self.waking) dispatch_async(dispatch_get_main_queue(),^{ if (self.waking) [self wake]; });
}
#endif

- (void)note:(NSString *)text {
    if (self.notes.count<40) [self.notes addObject:@{@"trial":@(self.position),@"text":text ?: @"",
        @"time":@(NSDate.date.timeIntervalSince1970)}];
}

// Lose one attempt, not the session. A trial gets two attempts. Keep every
// lost attempt on disk. Give up early if the app plainly cannot work here.
- (void)fault:(NSString *)reason {
    if (self.stopped) return;
    if (!reason.length) reason=@"Unexpected player failure";
    if (!self.active) { [self note:reason]; return; }
    self.active=NO;
    self.faulted=YES;
    [self.observations addObject:systemSample()];
    [self write:@{@"stage":self.stage,@"attempt":@(self.attempt),@"problem":reason,@"system":self.observations}
        name:[NSString stringWithFormat:@"fault-%02ld-%ld.json",(long)self.position,(long)self.attempt]];
    [self.faults addObject:@{@"trial":@(self.position),@"attempt":@(self.attempt),@"problem":reason}];
    if (self.attempt>=2) {
        [self.skipped addObject:@(self.position)];
        self.position++;
        self.attempt=1;
    } else self.attempt++;
    [self closeWeb];
    if ((self.faults.count>=4 && self.completed==0) || self.faults.count>=8)
        [self finish:[@"Too many trials failed. The last problem was: " stringByAppendingString:reason]];
}

- (void)fail:(NSString *)reason {
    if (!self.stopped) [self finish:reason.length ? reason : @"Unexpected player failure"];
}

- (void)finish:(NSString *)reason {
    if (self.stopped) return;
    if (!reason.length && (self.position!=18 || !self.completed)) reason=@"The trial sequence was incomplete";
    self.stopped=YES;
    self.active=NO;
    notice(self.view,nil);
    [self.sampler invalidate];
#if TARGET_OS_IOS
    [NSNotificationCenter.defaultCenter removeObserver:self name:UIApplicationWillResignActiveNotification object:nil];
#endif
    [self closeWeb];
    NSString *endName=reason.length?@"failed.json":@"done.json";
    NSDictionary *end=@{@"completed":@(self.completed),@"problem":reason ?: @"",
        @"faults":self.faults,@"skipped":self.skipped,@"notes":self.notes,
        @"system":systemSample(),@"activeTrial":self.stage ?: @{},@"samples":self.observations ?: @[]};
    if (![self write:end name:endName]) reason=@"Unable to write the final record";
    self.problem=reason;
#if TARGET_OS_IOS
    UIApplication.sharedApplication.idleTimerDisabled=self.previousIdle;
    UIDevice.currentDevice.batteryMonitoringEnabled=self.previousBattery;
#endif
    NSString *text=[NSString stringWithFormat:@"River Check %@\n\n%@%ld of 17 trials are saved.\n"
        "You can use the device again. Leave River Check installed.",
        reason.length ? @"stopped early" : @"finished",
        reason.length ? [reason stringByAppendingString:@"\n\n"] : @"",(long)self.completed];
    [self status:text final:YES];
}

- (void)inactive:(NSNotification *)note { [self fault:@"The app was interrupted"]; }

- (void)sample {
    if (self.stopped) return;
    if (NSProcessInfo.processInfo.thermalState==NSProcessInfoThermalStateCritical) {
        [self fault:@"The device reached its critical thermal state"];
        return;
    }
    if (self.web && CACurrentMediaTime()>self.deadline) {
        [self fault:@"The WebKit trial timed out"];
        return;
    }
    if (self.active) [self.observations addObject:systemSample()];
}

- (BOOL)open:(RCView *)view root:(NSString *)root output:(NSString *)output {
    self.root=root;
    self.output=output;
    self.view=view;
    self.position=self.attempt=1;
    self.faults=[NSMutableArray array];
    self.skipped=[NSMutableArray array];
    self.notes=[NSMutableArray array];
    self.width=lround(view.bounds.size.width);
    self.height=lround(view.bounds.size.height);
    NSData *json=[NSData dataWithContentsOfFile:[root stringByAppendingPathComponent:@"plan.json"]];
    if (!json) return NO;
    self.plan=[NSJSONSerialization JSONObjectWithData:json options:0 error:nil];
    if ([self.plan[@"steps"] count]!=17) return NO;
#if TARGET_OS_IOS
    // Unity has already asked for an awake screen. Normal sleep is what to restore.
    self.previousIdle=NO;
    self.previousBattery=UIDevice.currentDevice.batteryMonitoringEnabled;
    UIApplication.sharedApplication.idleTimerDisabled=YES;
    UIDevice.currentDevice.batteryMonitoringEnabled=YES;
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(inactive:)
        name:UIApplicationWillResignActiveNotification object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(active:)
        name:UIApplicationDidBecomeActiveNotification object:nil];
    NSURL *folder=[NSURL fileURLWithPath:output isDirectory:YES];
    [folder setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
    UIScreen *screen=view.window.windowScene.screen ?: UIScreen.mainScreen;
    NSNumber *scale=@(screen.scale);
    CGSize whole=screen.bounds.size;
#if TARGET_OS_SIMULATOR
    NSString *platform=@"iPadOS Simulator";
#else
    NSString *platform=@"iPadOS";
#endif
#else
    CGSize whole=view.bounds.size;
    NSNumber *scale=@(view.window.backingScaleFactor);
    NSString *platform=@"macOS";
#endif
    if (![self write:@{@"platform":platform,@"os":NSProcessInfo.processInfo.operatingSystemVersionString,
           @"bundle":NSBundle.mainBundle.bundleIdentifier ?: @"",@"width":@(self.width),@"height":@(self.height),
           @"screenWidth":@(lround(whole.width)),@"screenHeight":@(lround(whole.height)),
           @"scale":scale,@"system":systemSample(),@"digest":self.plan[@"digest"]} name:@"system.json"]) {
        [self fail:@"Cannot start the log"]; return YES;
    }
    self.sampler=[NSTimer scheduledTimerWithTimeInterval:5 target:self selector:@selector(sample:)
        userInfo:nil repeats:YES];
    [self status:@"River Check is starting. Leave the app open." final:NO];
    return YES;
}

- (void)sample:(NSTimer *)timer { [self sample]; }

- (BOOL)begin:(NSInteger)index {
    if (self.stopped || self.active || self.web || index!=self.position || index>17) return NO;
    self.stage=self.plan[@"steps"][index-1];
    self.observations=[NSMutableArray arrayWithObject:systemSample()];
    self.saved=self.faulted=NO;
    self.active=YES;
    BOOL three=[self.stage[@"engine"] isEqual:@"three"];
    NSString *title=[NSString stringWithFormat:@"River Check   %ld / 17     %@   %@%@",
        (long)index,three?@"Three.js":@"Unity",[self.stage[@"quality"] capitalizedString],
        [self.stage[@"adaptive"] boolValue]?@" adaptive":@""];
    [self status:title final:NO];
    if (!three) return YES;
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
    RCLocal *local=[RCLocal new];
    local.root=[[self.root stringByAppendingPathComponent:@"Web"] stringByResolvingSymlinksInPath];
    [config setURLSchemeHandler:local forURLScheme:@"rivercheck"];
    [config.userContentController addScriptMessageHandler:self name:@"riverCheck"];
    self.web=[[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    self.web.navigationDelegate=self;
#if TARGET_OS_IOS
    self.web.scrollView.contentInsetAdjustmentBehavior=UIScrollViewContentInsetAdjustmentNever;
    self.web.scrollView.scrollEnabled=NO;
    self.web.userInteractionEnabled=NO;
#endif
    [self.view addSubview:self.web];
    [self status:title final:NO];
    NSString *fixed=[self.stage[@"adaptive"] boolValue] ? @"" : @"&fixedDpr=1&sharp=1&riverFixed=1";
    NSString *address=[NSString stringWithFormat:
        @"rivercheck://game/index.html?touch=1&telemetry=0&stage=%ld&quality=%@%@",
        (long)index,self.stage[@"quality"],fixed];
    self.deadline=CACurrentMediaTime()+[self.stage[@"end"] doubleValue]/60+70;
    [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:address]]];
#if TARGET_OS_IOS
    // Leave the Unity loop before suspending it. WebKit handles the entire
    // stage, including its completion notification, in the meantime.
    dispatch_async(dispatch_get_main_queue(),^{
        if (self.web && !self.stopped) {
            self.suspended=YES;
            UnityPause(1);
            UIApplication.sharedApplication.idleTimerDisabled=YES;
        }
    });
#endif
    return YES;
}

- (BOOL)save:(NSDictionary *)payload {
    if (self.stopped || !self.active) return NO;
    if (![payload isKindOfClass:NSDictionary.class]) { [self fault:@"Malformed result"]; return NO; }
    if ([payload[@"error"] isKindOfClass:NSString.class]) { [self fault:payload[@"error"]]; return NO; }
    NSArray *frames=payload[@"frames"];
    if (![payload[@"digest"] isEqual:self.plan[@"digest"]] ||
        ![payload[@"engine"] isEqual:self.stage[@"engine"]] ||
        ![payload[@"quality"] isEqual:self.stage[@"quality"]] ||
        ![payload[@"stage"] isEqual:self.stage[@"number"]] ||
        ![frames isKindOfClass:NSArray.class] || frames.count<2 ||
        [payload[@"width"] integerValue]!=self.width || [payload[@"height"] integerValue]!=self.height ||
        lround(self.view.bounds.size.width)!=self.width || lround(self.view.bounds.size.height)!=self.height) {
        [self fault:@"Unexpected renderer, race or display size."]; return NO;
    }
    NSInteger last=0, previous=-1;
    double begin=0, end=0;
    for (NSArray *f in frames) {
        if (![f isKindOfClass:NSArray.class] || f.count!=18) { [self fault:@"Incomplete positions"]; return NO; }
        double stamp=[f[0] doubleValue];
        NSInteger tick=[f[1] integerValue], serial=[f[2] integerValue];
        if (previous<0) begin=stamp;
        else if (stamp<=end || serial!=previous+1 || tick<last || tick>last+15) {
            [self fault:@"Interrupted frame sequence"]; return NO;
        }
        if (![self.stage[@"adaptive"] boolValue] &&
            ([f[3] integerValue]!=self.width || [f[4] integerValue]!=self.height ||
            [f[5] integerValue]!=([self.stage[@"quality"] isEqual:@"high"]?4:0))) {
            [self fault:@"Unexpected resolution or anti-aliasing"]; return NO;
        }
        previous=serial;
        last=tick;
        end=stamp;
    }
    NSInteger first=[frames.firstObject[1] integerValue];
    if (first<[self.stage[@"first"] integerValue] || first>[self.stage[@"first"] integerValue]+15 ||
        last<[self.stage[@"end"] integerValue] || last>[self.stage[@"end"] integerValue]+15 ||
        fabs(end-begin-(last-first)*1000.0/60)>250) {
        [self fault:@"The timing window did not match the replay"]; return NO;
    }
    [self.observations addObject:systemSample()];
    // WebKit limits pages to 30 frames per second in this mode. Unity has no such limit.
    for (NSDictionary *s in self.observations) if ([s[@"lowPower"] boolValue]) {
        [self fault:@"Low Power Mode was on"]; return NO;
    }
    NSDictionary *trial=@{@"stage":self.stage,@"attempt":@(self.attempt),@"system":self.observations,@"player":payload};
    NSString *name=[NSString stringWithFormat:@"trial-%02ld.json",(long)self.position];
    if (![self write:trial name:name]) { [self fault:@"The result could not be saved"]; return NO; }
    self.completed++;
    self.position++;
    self.attempt=1;
    self.active=NO;
    self.saved=YES;
    [self closeWeb];
    return YES;
}

- (void)userContentController:(WKUserContentController *)c didReceiveScriptMessage:(WKScriptMessage *)msg {
    if (!self.web || self.web!=msg.webView || !msg.frameInfo.isMainFrame ||
        ![msg.frameInfo.request.URL.host isEqual:@"game"] || ![msg.body isKindOfClass:NSString.class]) return;
    NSData *data=[msg.body dataUsingEncoding:NSUTF8StringEncoding];
    NSDictionary *payload=[NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
#if !TARGET_OS_IOS
    if ([self.plan[@"quick"] boolValue] && self.completed<4 && [payload[@"frames"] count]) {
        // Snapshot only the game Web view, outside the sample window.
        WKWebView *current=self.web;
        [current takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image, NSError *error) {
            if (current!=self.web) return;
            if (!image || error) { [self fault:@"No WebKit rehearsal picture"]; return; }
            NSBitmapImageRep *buffer=[[NSBitmapImageRep alloc] initWithData:image.TIFFRepresentation];
            NSData *png=[buffer representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            NSString *name=[NSString stringWithFormat:@"three-%@.png",self.stage[@"quality"]];
            if (![png writeToFile:[self.output stringByAppendingPathComponent:name] atomically:YES]) {
                [self fault:@"Unable to save rehearsal picture"]; return;
            }
            [self save:payload];
        }];
        return;
    }
#endif
    [self save:payload];
}

- (void)webView:(WKWebView *)view decidePolicyForNavigationAction:(WKNavigationAction *)action
        decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
    NSURL *url=action.request.URL;
    handler([url.scheme isEqual:@"rivercheck"] && [url.host isEqual:@"game"] ?
        WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)web didFailProvisionalNavigation:(WKNavigation *)n withError:(NSError *)err {
    if (web==self.web) [self fault:[@"WebKit could not load. " stringByAppendingString:err.localizedDescription]];
}
- (void)webView:(WKWebView *)web didFailNavigation:(WKNavigation *)n withError:(NSError *)err {
    if (web==self.web) [self fault:err.localizedDescription];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)web {
    if (web==self.web) [self fault:@"WebKit stopped"];
}
@end

static RCMonitor *flow;
RC_API int RCStart(const char *root,const char *output) {
    @autoreleasepool {
        if (flow) return 1;
        RCView *v=activeView();
        if (!v || v.bounds.size.width<1) return 0;
        NSString *problem=obstacle(v,CGSizeZero);
        notice(v,problem);
        if (problem) return 0;
        RCMonitor *next=[RCMonitor new];
        if (![next open:v root:[NSString stringWithUTF8String:root]
                   output:[NSString stringWithUTF8String:output]]) return 0;
        flow=next;
        return 1;
    }
}
RC_API int RCWidth(void) { return (int)lround(flow.view.bounds.size.width); }
RC_API int RCHeight(void) { return (int)lround(flow.view.bounds.size.height); }
RC_API int RCBegin(int index) { @autoreleasepool { return [flow begin:index] ? 1:0; } }
RC_API int RCState(void) { return flow.problem.length ? -1 : flow.faulted ? 2 : flow.saved ? 1 : 0; }
RC_API int RCNext(void) { return (int)flow.position; }
// 1 when a trial may start. Otherwise the screen says what to change.
RC_API int RCReady(void) {
    @autoreleasepool {
        NSString *problem=obstacle(flow.view,CGSizeMake(flow.width,flow.height));
        notice(flow.view,problem);
        return problem ? 0 : 1;
    }
}
RC_API void RCFault(const char *message) {
    @autoreleasepool { [flow fault:[NSString stringWithUTF8String:message]]; }
}
// For a failure before the first trial, when there is no monitor to show it.
RC_API void RCNotice(const char *message) {
    NSString *text=[NSString stringWithUTF8String:message];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,NSEC_PER_SEC),dispatch_get_main_queue(),^{
        RCView *v=activeView();
        if (v && !flow) notice(v,text);
    });
}
RC_API int RCSave(const double *values,int count,const char *gpu,double frameMs,double stepMs) {
    if (count<2 || count>8192 || flow.web || ![flow.stage[@"engine"] isEqual:@"unity"]) return 0;
    @autoreleasepool {
        NSMutableArray *rows=[NSMutableArray arrayWithCapacity:count];
        for (int i=0;i<count;i++) {
            NSMutableArray *row=[NSMutableArray arrayWithCapacity:18];
            for (int k=0;k<18;k++) {
                double v=values[18*i+k];
                if (!std::isfinite(v)) return 0;
                [row addObject:@(v)];
            }
            [rows addObject:row];
        }
        return [flow save:@{@"stage":flow.stage[@"number"],@"engine":@"unity",@"digest":flow.plan[@"digest"],
            @"quality":flow.stage[@"quality"],@"width":@(flow.width),@"height":@(flow.height),
            @"clock":@"Unity camera",@"rules":@{@"frameMs":@(frameMs),@"stepMs":@(stepMs)},@"gpu":[NSString stringWithUTF8String:gpu],@"frames":rows}] ? 1:0;
    }
}
RC_API void RCStop(const char *message) {
    @autoreleasepool { [flow finish:[NSString stringWithUTF8String:message]]; }
}
RC_API void RCClose(void) {
    if (!flow.stopped) [flow fail:@"Player closed"];
    flow=nil;
}
