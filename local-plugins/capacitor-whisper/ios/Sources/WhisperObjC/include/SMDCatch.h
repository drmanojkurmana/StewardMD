#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN
/// Runs `block` and turns an Objective-C exception (AVAudioNode installTap raises one on a format
/// mismatch) into an NSError, so Swift can fail softly instead of aborting the app.
BOOL SMDCatch(NS_NOESCAPE void (^block)(void), NSError * _Nullable * _Nullable error);
NS_ASSUME_NONNULL_END
