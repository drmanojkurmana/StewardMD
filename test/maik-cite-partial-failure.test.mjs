/* One group of sentences whose check fails twice must not throw away every other citation, and the cards
 * must carry the real book (owner screenshot, 2026-12-27: no citations, "StewardMD Knowledge Base"). */
import { test } from "node:test";
import assert from "node:assert/strict";
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
const DERM = "Standard textbooks: Rook's Textbook of Dermatology; Andrews' Diseases of the Skin";
const F = ["Velvety thickening appears on the posterior neck and axillae.", "Skin tags often accompany the flexural plaques.", "Insulin resistance is the most common underlying driver.",
  "Abrupt widespread onset suggests an internal malignancy.", "Gastric adenocarcinoma is the commonest associated tumour.", "Nicotinic acid can produce drug induced plaques.", "Weight reduction improves the flexural plaques slowly."];
async function run(breaks) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes("api.runware.ai")) return new Response("{}");
    const user = JSON.parse(init.body).messages[1].content, sents = (user.split(/\nSENTENCES\n/)[1] || "").split("\n").map((l) => /^(\d+)\.\s+(.*)$/.exec(l)).filter(Boolean);
    const srcs = [...user.matchAll(/^\[(\d+)\] (.*)$/gm)];
    if (breaks(user.split(/\nSENTENCES\n/)[1] || "")) return new Response("busy", { status: 500 });
    const r = sents.map((m) => { const q = F.find((f) => m[2].includes(f.slice(0, 25))) || "", hit = srcs.find((x) => q && x[2].includes(q)); return { i: Number(m[1]), v: hit ? "supported" : "not_stated", s: hit ? Number(hit[1]) : 0, q: hit ? q : "" }; });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ r }) }, finish_reason: "stop" }], usage: {} }));
  };
  try {
    const pkg = { question: "acanthosis nigricans", grounding: [{ diseaseId: "acanthosis_nigricans", name: "Acanthosis nigricans", knowledge: F.map((text) => ({ section: "harrison.pearl", text, source: { ref: DERM, page: "" } })) }] };
    const request = new Request("https://x/api/ai/cite", { method: "POST", headers: { "content-type": "application/json", origin: "https://stewardmd.in", "X-SMD-Device": "test-partial" }, body: JSON.stringify({ answer: F.join(" "), question: "acanthosis nigricans", cite2: 1, stage: "first", package: pkg }) });
    const res = await onRequest({ request, env: { RUNWARE_API_KEY: "x", AI_PROVIDER: "runware", MAIK_SAFETY_READ: "0", APPCHECK_EMERGENCY_OFF: "1" }, params: { path: ["cite"] }, waitUntil() {} });
    return await res.json();
  } finally { globalThis.fetch = real; }
}
test("a failed group keeps the other groups' citations, and the card names the book", async () => {
  const all = await run(() => false);
  assert.equal(all.ok, true, JSON.stringify(all).slice(0, 300));
  assert.equal(all.proofSources[0].title, "Rook's Textbook of Dermatology; Fitzpatrick's Dermatology");
  const full = all.sentences.filter((s) => s.supported).length;
  const part = await run((s) => s.includes("Weight reduction"));
  const kept = part.ok ? part.sentences.filter((s) => s.supported).length : -1;
  assert.ok(kept > 0 && kept < full, "kept " + kept + " of " + full);
  assert.ok(part.sentences.filter((s) => !s.supported).every((s) => s.status === "uncited"), "unchecked lines are never shown as sourced");
});
test("when every group fails the check still reports failure", async () => { assert.equal((await run(() => true)).ok, false); });
