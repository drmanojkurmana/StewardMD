// The few Capacitor types the local plugins use, so CI can typecheck them against the iOS SDK without installing packages.
import Foundation
import UIKit
public let CAPPluginReturnPromise = "promise"
public let CAPPluginReturnCallback = "callback"
public let CAPPluginReturnNone = "none"
public class CAPPluginMethod: NSObject { public init(name: String, returnType: String) {} }
@objc public protocol CAPBridgeProtocol { var viewController: UIViewController? { get } }
@objc open class CAPPlugin: NSObject {
    public weak var bridge: CAPBridgeProtocol?
    @objc open func load() {}
    public func notifyListeners(_ eventName: String, data: [String: Any]?) {}
    public func notifyListeners(_ eventName: String, data: [String: Any]?, retainUntilConsumed: Bool) {}
}
public protocol CAPBridgedPlugin { var identifier: String { get }; var jsName: String { get }; var pluginMethods: [CAPPluginMethod] { get } }
@objc public class CAPPluginCall: NSObject {
    public func getDouble(_ k: String) -> Double? { nil }
    public func getString(_ k: String) -> String? { nil }
    public func resolve() {}
    public func resolve(_ d: [String: Any]) {}
    public func reject(_ m: String, _ c: String? = nil, _ e: Error? = nil) {}
}
