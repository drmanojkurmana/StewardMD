import Foundation
import Capacitor
import StoreKit

/**
 * Minimal StoreKit 2 in-app-purchase bridge for StewardMD Pro (iOS 15+).
 *
 * The purchase happens here and returns the UNFINISHED transaction to JS, which POSTs it to
 * /api/billing/iap/verify. Only after the server confirms with a 2xx response does JS call
 * `finishTransaction({ transactionId })`. On app start, `unfinishedTransactions` and the
 * `transactionUpdated` event (Transaction.updates) hand any un-cleared transactions back to JS so
 * a network failure after payment never loses a consumable or subscription; the server dedupes
 * receipts idempotently. A purchase is NEVER trusted from the client alone. iOS-only for now;
 * Android Play Billing is a later addition.
 *
 * JS: Capacitor.Plugins.Iap
 *   .getProducts({ productIds: [String] })   -> { products: [{ id, displayName, description, price, priceAmount }] }
 *   .purchase({ productId })                  -> { transactionId, originalTransactionId, productId } | { cancelled } | { pending }
 *   .restore()                                -> { entitlements: [{ productId, transactionId, originalTransactionId }] }
 *   .currentEntitlements()                    -> { entitlements: [...] }
 *   .finishTransaction({ transactionId })     -> { finished: Bool, transactionId: String }
 *   .unfinishedTransactions()                 -> { transactions: [{ productId, transactionId, originalTransactionId }] }
 *   Event "transactionUpdated"                -> { productId, transactionId, originalTransactionId }
 */
@objc(IapPlugin)
public class IapPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IapPlugin"
    public let jsName = "Iap"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "currentEntitlements", returnType: CAPPluginReturnPromise),
        // APPEND-ONLY: keep existing method indices intact.
        CAPPluginMethod(name: "finishTransaction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unfinishedTransactions", returnType: CAPPluginReturnPromise)
    ]

    private var updatesTask: Task<Void, Never>?

    override public func load() {
        if #available(iOS 15.0, *) {
            updatesTask?.cancel()
            updatesTask = Task { [weak self] in
                for await result in Transaction.updates {
                    guard let self = self else { break }
                    if case .verified(let transaction) = result {
                        let txId = String(transaction.id)
                        let origId = String(transaction.originalID)
                        let prodId = transaction.productID
                        // Never call transaction.finish() here; JS verifies with the server first.
                        DispatchQueue.main.async { [weak self] in
                            self?.notifyListeners("transactionUpdated", data: [
                                "transactionId": txId,
                                "originalTransactionId": origId,
                                "productId": prodId
                            ])
                        }
                    }
                }
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        guard let ids = call.getArray("productIds", String.self), !ids.isEmpty else {
            call.reject("productIds required"); return
        }
        if #available(iOS 15.0, *) {
            Task {
                do {
                    let products = try await Product.products(for: ids)
                    let arr: [[String: Any]] = products.map { p in
                        return [
                            "id": p.id,
                            "displayName": p.displayName,
                            "description": p.description,
                            "price": p.displayPrice,
                            "priceAmount": (p.price as NSDecimalNumber).doubleValue
                        ]
                    }
                    call.resolve(["products": arr])
                } catch {
                    call.reject("getProducts failed: \(error.localizedDescription)")
                }
            }
        } else {
            call.reject("StoreKit 2 requires iOS 15 or later")
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let pid = call.getString("productId") else { call.reject("productId required"); return }
        if #available(iOS 15.0, *) {
            Task {
                do {
                    let products = try await Product.products(for: [pid])
                    guard let product = products.first else { call.reject("product not found: \(pid)"); return }
                    let result = try await product.purchase()
                    switch result {
                    case .success(let verification):
                        switch verification {
                        case .verified(let transaction):
                            // Do NOT finish here: JS verifies with the server first and only then
                            // calls finishTransaction(id), so a network error never loses a consumable.
                            call.resolve(self.transactionPayload(transaction))
                        case .unverified(_, let err):
                            call.reject("purchase unverified: \(err.localizedDescription)")
                        }
                    case .userCancelled:
                        call.resolve(["cancelled": true])
                    case .pending:
                        call.resolve(["pending": true])
                    @unknown default:
                        call.reject("unknown purchase result")
                    }
                } catch {
                    call.reject("purchase failed: \(error.localizedDescription)")
                }
            }
        } else {
            call.reject("StoreKit 2 requires iOS 15 or later")
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        if #available(iOS 15.0, *) {
            Task {
                do { try await AppStore.sync() } catch { /* sync is best-effort */ }
                await self.resolveEntitlements(call)
            }
        } else {
            call.reject("StoreKit 2 requires iOS 15 or later")
        }
    }

    @objc func currentEntitlements(_ call: CAPPluginCall) {
        if #available(iOS 15.0, *) {
            Task { await self.resolveEntitlements(call) }
        } else {
            call.reject("StoreKit 2 requires iOS 15 or later")
        }
    }

    @objc func finishTransaction(_ call: CAPPluginCall) {
        var rawId = call.getString("transactionId") ?? call.getString("id")
        if rawId == nil, let num = call.getInt("transactionId"), num >= 0 { rawId = String(num) }
        if rawId == nil, let num = call.getInt("id"), num >= 0 { rawId = String(num) }
        guard let idStr = rawId, let targetId = UInt64(idStr) else {
            call.reject("transactionId required"); return
        }
        if #available(iOS 15.0, *) {
            Task {
                var finished = false
                for await result in Transaction.unfinished {
                    if case .verified(let transaction) = result, transaction.id == targetId {
                        await transaction.finish()
                        finished = true
                        break
                    }
                }
                call.resolve(["finished": finished, "transactionId": idStr])
            }
        } else {
            call.reject("StoreKit 2 requires iOS 15 or later")
        }
    }

    @objc func unfinishedTransactions(_ call: CAPPluginCall) {
        if #available(iOS 15.0, *) {
            Task {
                var items: [[String: Any]] = []
                for await result in Transaction.unfinished {
                    if case .verified(let t) = result {
                        items.append(self.transactionPayload(t))
                    }
                }
                call.resolve(["transactions": items])
            }
        } else {
            call.reject("StoreKit 2 requires iOS 15 or later")
        }
    }

    @available(iOS 15.0, *)
    private func transactionPayload(_ transaction: Transaction) -> [String: Any] {
        return [
            "productId": transaction.productID,
            "transactionId": String(transaction.id),
            "originalTransactionId": String(transaction.originalID)
        ]
    }

    @available(iOS 15.0, *)
    private func resolveEntitlements(_ call: CAPPluginCall) async {
        var active: [[String: Any]] = []
        for await result in Transaction.currentEntitlements {
            if case .verified(let t) = result {
                active.append(self.transactionPayload(t))
            }
        }
        call.resolve(["entitlements": active])
    }
}
