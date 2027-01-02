import "./helpers/trust-cf-access-header.mjs";
/* Public clinic page v1 (no booking): GET/POST /org/public-page, publish, slug registry, GET /c/<slug>.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/opd-public-page.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as H from "./helpers/opd-router-harness.mjs";
const { docs, api, OWNER_A, OWNER_B, NURSE_A, HR_B } = H;
const PP = await import("../functions/_public_page.js");
const pub = await import("../functions/c/[slug].js");

const PAGE = { slug: "sunrise-clinic", name: "Sunrise Clinic", about: "Family clinic in Madurai.", address: "12 Main Road, Madurai", mapUrl: "https://www.google.com/maps/place/Sunrise", phone: "9876543210", whatsapp: "9876543210", doctors: [{ name: "Dr A Rao", qualification: "MBBS", speciality: "General Medicine", days: "Mon to Sat", hours: "9 AM to 1 PM" }] };
async function save(orgId, who, page) { return api("/org/public-page", "POST", { orgId, publicPage: page || PAGE }, who); }
const openPages = () => { H.ENV.PUBLIC_CLINIC_PAGES = "1"; };   // publishing is off unless the server says so; the last test covers off
async function publish(orgId, who) { openPages(); return api("/org/public-page/publish", "POST", { orgId, published: true, confirm: PP.CONFIRM_TEXT }, who); }
async function getPub(slug) {
  openPages();
  const res = await pub.onRequest({ request: new Request("https://stewardmd.in/c/" + slug), env: H.ENV, params: { slug } });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

test("default unpublished; staff.admin only; hospital isolation", async () => {
  H.seed();
  const g = await api("/org/public-page?orgId=org-a", "GET", null, OWNER_A);
  assert.equal(g.__status, 200, JSON.stringify(g));
  assert.equal(g.publicPage.published, false);
  assert.equal(g.publicPage.slug, "");
  assert.ok([401, 403].includes((await api("/org/public-page", "POST", { orgId: "org-a", publicPage: PAGE })).__status), "unauthenticated refused");
  assert.equal((await save("org-a", NURSE_A)).__status, 403);
  assert.ok([403, 404].includes((await save("org-a", HR_B)).__status));
  assert.equal((await api("/org/public-page?orgId=org-a", "GET", null, NURSE_A)).__status, 403);
});

test("save validates, reads back, audits; /org/update cannot change it", async () => {
  H.seed();
  const r = await save("org-a", OWNER_A);
  assert.equal(r.__status, 200, JSON.stringify(r));
  assert.equal(r.publicPage.slug, "sunrise-clinic");
  assert.equal(r.publicPage.published, false, "saving a draft never publishes");
  assert.equal((await api("/org/public-page?orgId=org-a", "GET", null, OWNER_A)).publicPage.name, "Sunrise Clinic");
  const ev = [...docs.keys()].filter((k) => k.startsWith("q_events/"));
  assert.ok(ev.length >= 1, "audited");
  const bypass = await api("/org/update", "POST", { orgId: "org-a", publicPage: { ...PAGE, name: "Hacked Name" } }, OWNER_A);
  assert.equal(bypass.__status, 422, JSON.stringify(bypass));
  assert.equal(bypass.error, "use_public_page_route");
  const renamed = await api("/org/update", "POST", { orgId: "org-a", name: "Renamed Clinic" }, OWNER_A);
  assert.equal(renamed.__status, 200, JSON.stringify(renamed));
  assert.equal((await api("/org/public-page?orgId=org-a", "GET", null, OWNER_A)).publicPage.slug, "sunrise-clinic", "unrelated update keeps the page");
});

test("validation: about limit, map allow-list, javascript:, slug rules, doctors cap", async () => {
  H.seed();
  const bad = async (patch, re) => {
    const r = await save("org-a", OWNER_A, { ...PAGE, ...patch });
    assert.equal(r.__status, 422, JSON.stringify(r));
    assert.match(r.message, re);
  };
  await bad({ about: "x".repeat(401) }, /400/);
  await bad({ mapUrl: "javascript:alert(1)" }, /https/);
  await bad({ mapUrl: "https://evil.example/maps" }, /Google Maps/);
  await bad({ mapUrl: "http://www.google.com/maps/x" }, /https/);
  await bad({ slug: "Bad Slug!" }, /small letters/);
  await bad({ slug: "ab" }, /3 to 60/);
  await bad({ slug: "admin" }, /reserved/);
  await bad({ slug: "bad--slug" }, /small letters/);
  await bad({ doctors: Array.from({ length: 21 }, (_, i) => ({ name: "Dr " + i })) }, /20 doctors/);
  assert.equal((await api("/org/public-page?orgId=org-a", "GET", null, OWNER_A)).publicPage.slug, "", "nothing saved");
  assert.equal((await save("org-a", OWNER_A, { ...PAGE, mapUrl: "https://maps.app.goo.gl/abc123" })).__status, 200);
});

test("publish needs the exact confirmation; unpublish works at once; identical 404s", async () => {
  H.seed();
  openPages();
  await save("org-a", OWNER_A);
  const noConfirm = await api("/org/public-page/publish", "POST", { orgId: "org-a", published: true, confirm: "yes" }, OWNER_A);
  assert.equal(noConfirm.__status, 422);
  assert.match(noConfirm.message, /Anyone on the internet can see this page\./);
  const before = await getPub("sunrise-clinic");
  const unknown = await getPub("no-such-clinic");
  assert.equal(before.status, 404); assert.equal(unknown.status, 404); assert.equal(before.body, unknown.body, "unpublished and unknown are identical");
  const p = await publish("org-a", OWNER_A);
  assert.equal(p.__status, 200, JSON.stringify(p)); assert.equal(p.publicPage.published, true);
  const live = await getPub("sunrise-clinic");
  assert.equal(live.status, 200);
  assert.match(live.body, /Sunrise Clinic/);
  assert.match(live.body, /Timings can change\. Call before you travel\./);
  assert.ok(!/book|appointment/i.test(live.body.replace(/There is no online booking[^<]*/, "")), "no booking button: " + live.body.slice(0, 400));
  assert.ok(Number((live.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 999) <= 300);
  assert.equal(live.headers.get("set-cookie"), null);
  assert.ok(!/<script(?! type="application\/ld\+json")/.test(live.body), "no script besides JSON-LD");
  const un = await api("/org/public-page/publish", "POST", { orgId: "org-a", published: false }, OWNER_A);
  assert.equal(un.__status, 200, JSON.stringify(un));
  const after = await getPub("sunrise-clinic");
  assert.equal(after.status, 404); assert.equal(after.body, unknown.body);
});

test("slug race: two clinics can never own one slug; changing frees the old only for its owner", async () => {
  H.seed();
  assert.equal((await save("org-a", OWNER_A)).__status, 200);
  const taken = await save("org-b", OWNER_B);
  assert.equal(taken.__status, 409, JSON.stringify(taken));
  assert.equal(taken.error, "slug_taken");
  // Change org-a slug, then org-b may take the freed one.
  assert.equal((await save("org-a", OWNER_A, { ...PAGE, slug: "sunrise-two" })).__status, 200);
  assert.equal(docs.has("q_public_slugs/sunrise-clinic"), false, "old slug freed");
  assert.equal((await save("org-b", OWNER_B)).__status, 200, JSON.stringify(await save("org-b", OWNER_B)));
});

test("XSS in every field and in JSON-LD is escaped; no private org field leaks", async () => {
  H.seed();
  const x = "<script>alert(1)</script>";
  const evil = { slug: "evil-clinic", name: x, about: x + "</script><script>alert(2)<\/script>", address: x, mapUrl: "https://www.google.com/maps/place/x", phone: "9876543210", whatsapp: "9876543210", doctors: [{ name: x, qualification: x, speciality: x, days: x, hours: x }] };
  assert.equal((await save("org-a", OWNER_A, evil)).__status, 200);
  assert.equal((await publish("org-a", OWNER_A)).__status, 200);
  // Fill the org with marker strings that must never reach the public HTML.
  const f = docs.get("q_orgs/org-a").fields;
  f.name = "MARKER-ORGNAME"; f.code = "MARKER-CODE"; f.ownerUid = "MARKER-OWNER"; f.doctorName = "MARKER-DOCTOR"; f.phone = "MARKER-PHONE";
  docs.set("q_tickets/tk-x", { fields: { patientName: "MARKER-PATIENT", phone: "MARKER-TICKET" }, updateTime: "t1" });
  const live = await getPub("evil-clinic");
  assert.equal(live.status, 200, live.body);
  assert.ok(!live.body.includes(x), "raw script payload leaked");
  assert.ok(!live.body.includes("</script><script>"), "JSON-LD break-out");
  assert.ok(live.body.includes("&lt;script&gt;"), "escaped form present");
  for (const m of ["MARKER-ORGNAME", "MARKER-CODE", "MARKER-OWNER", "MARKER-DOCTOR", "MARKER-PHONE", "MARKER-PATIENT", "MARKER-TICKET"]) assert.ok(!live.body.includes(m), "leaked " + m);
  const ld = live.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ld, "JSON-LD present");
  assert.ok(!ld[1].includes("<"), "JSON-LD must escape <: " + ld[1]);
  assert.equal(JSON.parse(ld[1])["@type"], "MedicalClinic");
});

test("wiring: middleware allows /c/, sitemap has no clinic pages, opd.html carries the form and poster", () => {
  const mw = readFileSync(new URL("../functions/_middleware.js", import.meta.url), "utf8");
  assert.match(mw, /url\.pathname\.startsWith\("\/c\/"\)/);
  const sm = readFileSync(new URL("../sitemap.xml", import.meta.url), "utf8");
  assert.ok(!sm.includes("/c/"), "no clinic pages in sitemap in v1");
  const wsq = readFileSync(new URL("../wardsynq/site/_worker.js", import.meta.url), "utf8");
  assert.match(wsq, /startsWith\("\/c\/"\)/, "wardsynq.com forwards /c/");
  const h = readFileSync(new URL("../opd.html", import.meta.url), "utf8");
  assert.match(h, /Public page/);
  assert.match(h, /Anyone on the internet can see this page\./);
  assert.match(h, /org\/public-page/);
  assert.match(h, /vendor\/qrcode-generator\.js/);
  assert.match(h, /Print QR poster/);
  assert.ok(!/—/.test(h.slice(h.indexOf("Public page"), h.indexOf("Public page") + 3000)), "no em-dash in the new app text");
});

test("publishing switched off: nothing can be published and a published page is not served", async () => {
  const { publishingOn, waNumber, renderPublicPage } = await import("../functions/_public_page.js");
  assert.equal(publishingOn({}), false); assert.equal(publishingOn({ PUBLIC_CLINIC_PAGES: "0" }), false);
  const res = await pub.onRequest({ request: new Request("https://stewardmd.in/c/sunrise"), env: Object.assign({}, H.ENV, { PUBLIC_CLINIC_PAGES: "" }), params: { slug: "sunrise" } });
  assert.equal(res.status, 404);
  const bad = await pub.onRequest({ request: new Request("https://stewardmd.in/c/x"), env: H.ENV, params: { slug: "%E0%A4%A" } });
  assert.equal(bad.status, 404);
  assert.equal(waNumber("98765 43210"), "919876543210"); assert.equal(waNumber("+91 98765 43210"), "919876543210"); assert.equal(waNumber("098765 43210"), "919876543210");
  assert.ok(!renderPublicPage({ name: "A", phone: "0891 2345678" }).includes("wa.me"));
});

test("two admins saving different addresses at once: one wins, the other is told, no address is left orphaned", async () => {
  H.seed();
  await save("org-a", OWNER_A, Object.assign({}, PAGE, { slug: "old-clinic" }));
  const r = await Promise.all(["clinic-one", "clinic-two"].map((slug) => save("org-a", OWNER_A, Object.assign({}, PAGE, { slug }))));
  assert.deepEqual(r.map((x) => x.__status).sort(), [200, 409]);
  const kept = [...docs.keys()].filter((k) => k.startsWith("q_public_slugs/"));
  assert.equal(kept.length, 1, kept.join());
  assert.equal(kept[0], "q_public_slugs/" + docs.get("q_orgs/org-a").fields.publicPage.slug);
});
