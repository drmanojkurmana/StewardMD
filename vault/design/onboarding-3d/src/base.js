// Small helpers every part of the page shares. No 3D library: the places and tools are pictures computed offline (see render/).
export const PI = Math.PI, sin = Math.sin, cos = Math.cos;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
export const live = {}; // what the open example is doing, read by its picture (the heart beats at the rate on the slider)
export const ctgAt = t => { let v = 150 + sin(t * 19) * 1.2 + sin(t * 7.3) * .8, u = 0; for (const c of [2, 5, 8]) { u += Math.exp(-(((t - c) / .42) ** 2)); v -= 28 * Math.exp(-(((t - c - .75) / .5) ** 2)); } return [v, Math.min(1, u)]; };
export const ecg = x => { x = ((x % 1) + 1) % 1; const g = (m, s, a) => a * Math.exp(-((x - m) ** 2) / (2 * s * s)); return g(.18, .025, .12) - g(.285, .008, .14) + g(.31, .011, 1) - g(.34, .01, .26) + g(.54, .042, .24); };
