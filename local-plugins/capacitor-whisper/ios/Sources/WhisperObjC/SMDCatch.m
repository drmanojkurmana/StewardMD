#import "SMDCatch.h"

BOOL SMDCatch(NS_NOESCAPE void (^block)(void), NSError * _Nullable * _Nullable error) {
    @try { block(); return YES; }
    @catch (NSException *e) {
        if (error) *error = [NSError errorWithDomain:@"SMDCatch" code:1
                                            userInfo:@{NSLocalizedDescriptionKey: e.reason ?: e.name}];
        return NO;
    }
}
