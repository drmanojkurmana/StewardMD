/* functions/_maik_images.js — MaiK image questions (owner, 2026-12-18).
 *
 * A question with images always answers at HIGH (Runware DeepSeek V4.1 Flash 1214, which reads images).
 * Images have their OWN daily counter per plan; they never use the daily HIGH answers.
 * Up to 3 images per question, each one counts. Owner accounts are not limited.
 * Cost: images are metered at the model's real token usage, never the flat per-image fee
 * (AI_COST_PER_IMAGE_INR), which was sized for the old Gemini image reader.
 */
import { istDay } from "./_counters.js";

export const MAX_IMAGES_PER_QUESTION = 3;
export const IMAGE_DAILY_LIMITS = { free: 5, trainee: 5, coresident: 8, pro: 10, physician: 15, physicianpro: 20, ultimate: 30 };
const IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"];
// The app shrinks each photo to about 1600 px JPEG (roughly 300 KB) before upload; this is the hard ceiling.
export const IMAGE_MAX_B64_CHARS = 2800000;   // about 2 MB decoded

/* body.images -> { count, parts } with Gemini-style inline_data parts, or { error } for a bad upload.
 * Accepts data URLs ("data:image/jpeg;base64,...") or { mime, data } objects. */
export function parseQuestionImages(list) {
  if (list == null) return { count: 0, parts: [] };
  if (!Array.isArray(list)) return { error: "images must be a list" };
  if (list.length > MAX_IMAGES_PER_QUESTION) return { error: "At most " + MAX_IMAGES_PER_QUESTION + " images per question." };
  const parts = [];
  for (const it of list) {
    let mime = "", data = "";
    if (typeof it === "string") {
      const m = it.match(/^data:([a-z/+.-]+);base64,(.*)$/i);
      if (!m) return { error: "Each image must be a base64 data URL." };
      mime = m[1].toLowerCase(); data = m[2];
    } else if (it && typeof it === "object") {
      mime = String(it.mime || "").toLowerCase(); data = String(it.data || "");
    }
    if (IMAGE_MIME.indexOf(mime) < 0) return { error: "Only JPEG, PNG or WebP images." };
    if (!data || data.length > IMAGE_MAX_B64_CHARS) return { error: "Each image must be under 2 MB." };
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) return { error: "Image data is not valid base64." };
    parts.push({ inline_data: { mime_type: mime, data: data } });
  }
  return { count: parts.length, parts };
}

// Env MAIK_IMAGE_LIMIT_<PLAN> (e.g. MAIK_IMAGE_LIMIT_PRO=12) overrides one plan's daily limit.
export function imageDailyLimit(env, plan) {
  const p = IMAGE_DAILY_LIMITS[plan] != null ? plan : "free";
  const raw = env && env["MAIK_IMAGE_LIMIT_" + p.toUpperCase()];
  const n = Number(raw);
  return (raw != null && raw !== "" && Number.isFinite(n) && n >= 0) ? Math.floor(n) : IMAGE_DAILY_LIMITS[p];
}

export function imageQuotaKey(doctorKey, now) {
  return "aiu:img:" + String(doctorKey || "anon") + ":" + istDay(now || Date.now());
}

export async function getImageUsage(store, doctorKey, now) {
  if (!store || !doctorKey) return 0;
  try { return Math.max(0, Math.floor(Number(await store.get(imageQuotaKey(doctorKey, now))) || 0)); } catch (e) { return 0; }
}

// shortcut: read-then-write in KV can undercount two uploads landing in the same instant; fine for a soft daily cap.
export async function recordImageUse(store, doctorKey, n, now) {
  if (!store || !doctorKey || !(n > 0)) return 0;
  try {
    const next = (await getImageUsage(store, doctorKey, now)) + n;
    await store.put(imageQuotaKey(doctorKey, now), String(next), { expirationTtl: 60 * 60 * 48 });
    return next;
  } catch (e) { return 0; }
}

const PLAN_ORDER = ["free", "trainee", "coresident", "pro", "physician", "physicianpro", "ultimate"];
const PLAN_LABEL = { free: "Free", trainee: "Trainee", coresident: "Co-Resident", pro: "Pro", physician: "Physician", physicianpro: "Physician Pro", ultimate: "Ultimate" };

// The next plan up with a higher image limit, named in the limit message (an upgrade is the way to more).
export function nextImagePlan(env, plan) {
  const cur = imageDailyLimit(env, plan);
  for (let i = PLAN_ORDER.indexOf(plan) + 1; i > 0 && i < PLAN_ORDER.length; i++) {
    if (imageDailyLimit(env, PLAN_ORDER[i]) > cur) return PLAN_ORDER[i];
  }
  return null;
}

export function imageLimitMessage(env, plan, limit) {
  const up = nextImagePlan(env, plan);
  const more = up ? " " + PLAN_LABEL[up] + " includes " + imageDailyLimit(env, up) + " a day." : "";
  return "You have used today's " + limit + " image uploads. They reset at midnight." + more;
}
