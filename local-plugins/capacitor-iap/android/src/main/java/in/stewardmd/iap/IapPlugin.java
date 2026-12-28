package in.stewardmd.iap;

import android.app.Activity;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;

/**
 * Google Play Billing bridge (Android side of the "Iap" plugin; the iOS side is StoreKit 2).
 *
 * Same methods and shapes as IapPlugin.swift so iap.js runs one flow on both platforms:
 *   getProducts({productIds}) -> { products: [{ id, displayName, description, price, priceAmount }] }
 *   purchase({productId, accountId?}) -> { productId, transactionId, purchaseToken, orderId, platform } |
 *                                        { cancelled: true } | { pending: true }
 *   restore() -> { entitlements: [...] }, unfinishedTransactions() -> { transactions: [...] }
 *   finishTransaction() -> { finished: true } (a no-op: the SERVER acknowledges or consumes after it has
 *   verified the token with Google, so a purchase is never trusted from the device).
 * transactionId carries the Play purchase token, which is what /api/billing/iap/verify checks.
 * Purchases completed outside a purchase() call (a pending payment that clears later) are sent to JS
 * as a "transactionUpdated" event.
 */
@CapacitorPlugin(name = "Iap")
public class IapPlugin extends Plugin implements PurchasesUpdatedListener {

    private BillingClient client;
    private PluginCall purchaseCall;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
    }

    private interface Ready { void run(); }
    private interface DetailsCb { void done(List<ProductDetails> list); }

    private void whenReady(final PluginCall call, final Ready r) {
        if (client.isReady()) { r.run(); return; }
        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult res) {
                if (res.getResponseCode() == BillingClient.BillingResponseCode.OK) r.run();
                else call.reject("billing-unavailable: " + res.getDebugMessage());
            }
            @Override public void onBillingServiceDisconnected() { }
        });
    }

    // Look up product ids as subscriptions first, then as one-time products for any not found.
    private void details(final List<String> ids, final DetailsCb cb) {
        query(ids, BillingClient.ProductType.SUBS, subs -> {
            List<String> rest = new ArrayList<>(ids);
            for (ProductDetails d : subs) rest.remove(d.getProductId());
            if (rest.isEmpty()) { cb.done(subs); return; }
            query(rest, BillingClient.ProductType.INAPP, inapp -> {
                List<ProductDetails> all = new ArrayList<>(subs);
                all.addAll(inapp);
                cb.done(all);
            });
        });
    }

    private void query(List<String> ids, String type, final DetailsCb cb) {
        List<QueryProductDetailsParams.Product> ps = new ArrayList<>();
        for (String id : ids) ps.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(type).build());
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(ps).build(), (res, result) -> {
            List<ProductDetails> list = (result != null && result.getProductDetailsList() != null) ? result.getProductDetailsList() : new ArrayList<ProductDetails>();
            cb.done(list);
        });
    }

    // The monthly base plan's own offer; a product without one (the Thesis pass, prepaid "yearly") uses its only plan.
    private ProductDetails.SubscriptionOfferDetails offerFor(ProductDetails d) {
        List<ProductDetails.SubscriptionOfferDetails> offers = d.getSubscriptionOfferDetails();
        if (offers == null || offers.isEmpty()) return null;
        for (ProductDetails.SubscriptionOfferDetails o : offers) {
            if ("monthly".equals(o.getBasePlanId()) && o.getOfferId() == null) return o;
        }
        return offers.get(0);
    }

    @PluginMethod
    public void getProducts(final PluginCall call) {
        final List<String> ids = toList(call.getArray("productIds"));
        if (ids.isEmpty()) { call.reject("productIds required"); return; }
        whenReady(call, () -> details(ids, list -> {
            JSArray arr = new JSArray();
            for (ProductDetails d : list) {
                JSObject o = new JSObject();
                o.put("id", d.getProductId());
                o.put("displayName", d.getName());
                o.put("description", d.getDescription());
                long micros = 0; String price = "";
                ProductDetails.OneTimePurchaseOfferDetails one = d.getOneTimePurchaseOfferDetails();
                ProductDetails.SubscriptionOfferDetails sub = offerFor(d);
                if (one != null) { micros = one.getPriceAmountMicros(); price = one.getFormattedPrice(); }
                else if (sub != null) {
                    List<ProductDetails.PricingPhase> phases = sub.getPricingPhases().getPricingPhaseList();
                    if (!phases.isEmpty()) { ProductDetails.PricingPhase ph = phases.get(phases.size() - 1); micros = ph.getPriceAmountMicros(); price = ph.getFormattedPrice(); }
                }
                o.put("price", price);
                o.put("priceAmount", micros / 1000000.0);
                arr.put(o);
            }
            JSObject out = new JSObject();
            out.put("products", arr);
            call.resolve(out);
        }));
    }

    @PluginMethod
    public void purchase(final PluginCall call) {
        final String id = call.getString("productId");
        if (id == null || id.isEmpty()) { call.reject("productId required"); return; }
        if (purchaseCall != null) { call.reject("purchase-in-progress"); return; }
        final String accountId = call.getString("accountId");
        whenReady(call, () -> {
            List<String> ids = new ArrayList<>();
            ids.add(id);
            details(ids, list -> {
                if (list.isEmpty()) { call.reject("product-not-found"); return; }
                ProductDetails d = list.get(0);
                BillingFlowParams.ProductDetailsParams.Builder pb = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d);
                if (BillingClient.ProductType.SUBS.equals(d.getProductType())) {
                    ProductDetails.SubscriptionOfferDetails o = offerFor(d);
                    if (o == null) { call.reject("no-offer"); return; }
                    pb.setOfferToken(o.getOfferToken());
                }
                List<BillingFlowParams.ProductDetailsParams> pl = new ArrayList<>();
                pl.add(pb.build());
                final BillingFlowParams.Builder fb = BillingFlowParams.newBuilder().setProductDetailsParamsList(pl);
                if (accountId != null && !accountId.isEmpty()) fb.setObfuscatedAccountId(accountId);
                final Activity act = getActivity();
                if (act == null) { call.reject("no-activity"); return; }
                call.setKeepAlive(true);
                purchaseCall = call;
                act.runOnUiThread(() -> {
                    BillingResult r = client.launchBillingFlow(act, fb.build());
                    if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) finishCall(r, null);
                });
            });
        });
    }

    @Override
    public void onPurchasesUpdated(BillingResult res, List<Purchase> purchases) {
        if (purchaseCall != null) {
            Purchase first = (purchases != null && !purchases.isEmpty()) ? purchases.get(0) : null;
            finishCall(res, first);
            return;
        }
        // A purchase that finished outside purchase() (a pending payment that cleared): tell JS.
        if (res.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) notifyListeners("transactionUpdated", payload(p));
            }
        }
    }

    private void finishCall(BillingResult res, Purchase p) {
        PluginCall call = purchaseCall;
        purchaseCall = null;
        if (call == null) return;
        call.setKeepAlive(false);
        int code = res.getResponseCode();
        JSObject out = new JSObject();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) { out.put("cancelled", true); call.resolve(out); }
        else if (code == BillingClient.BillingResponseCode.OK && p != null && p.getPurchaseState() == Purchase.PurchaseState.PENDING) { out.put("pending", true); call.resolve(out); }
        else if (code == BillingClient.BillingResponseCode.OK && p != null) call.resolve(payload(p));
        else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) call.reject("already-owned");
        else call.reject("billing-error-" + code + ": " + res.getDebugMessage());
    }

    private JSObject payload(Purchase p) {
        JSObject o = new JSObject();
        o.put("productId", p.getProducts().isEmpty() ? "" : p.getProducts().get(0));
        o.put("transactionId", p.getPurchaseToken());
        o.put("purchaseToken", p.getPurchaseToken());
        o.put("orderId", p.getOrderId());
        o.put("platform", "google");
        o.put("acknowledged", p.isAcknowledged());
        return o;
    }

    // Purchases the store reports as owned; onlyUnacked = those the server has not acknowledged yet.
    private void owned(final PluginCall call, final boolean onlyUnacked, final String key) {
        whenReady(call, () -> {
            final JSArray arr = new JSArray();
            client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(), (r1, subs) -> {
                add(arr, subs, onlyUnacked);
                client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r2, inapp) -> {
                    add(arr, inapp, onlyUnacked);
                    JSObject out = new JSObject();
                    out.put(key, arr);
                    call.resolve(out);
                });
            });
        });
    }

    private void add(JSArray arr, List<Purchase> list, boolean onlyUnacked) {
        if (list == null) return;
        for (Purchase p : list) {
            if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
            if (onlyUnacked && p.isAcknowledged()) continue;
            arr.put(payload(p));
        }
    }

    @PluginMethod
    public void restore(PluginCall call) { owned(call, false, "entitlements"); }

    @PluginMethod
    public void currentEntitlements(PluginCall call) { owned(call, false, "entitlements"); }

    @PluginMethod
    public void unfinishedTransactions(PluginCall call) { owned(call, true, "transactions"); }

    @PluginMethod
    public void finishTransaction(PluginCall call) {
        JSObject out = new JSObject();
        out.put("finished", true);
        out.put("transactionId", call.getString("transactionId"));
        call.resolve(out);
    }

    private static List<String> toList(JSArray a) {
        List<String> out = new ArrayList<>();
        if (a == null) return out;
        for (int i = 0; i < a.length(); i++) {
            String s = a.optString(i, "");
            if (!s.isEmpty()) out.add(s);
        }
        return out;
    }
}
