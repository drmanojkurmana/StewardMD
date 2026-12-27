// Touch and the app around this page. Inside StewardMD (onboard-3d.js opens it in a frame) HOST is the app's side of the bridge; on its own the page works without it.
export const AT = /onboard-3d\.html$/.test(location.pathname) ? 'onboard-3d/' : ''; // the folder of the places and models: beside the page, or in the app's own folder
export const HOST = (() => { try { return window.parent !== window && window.parent.SMD_OB3D_HOST || null; } catch (e) { return null; } })();
export const PL = HOST && HOST.places || AT; // the full-size places: beside the page, or the address the app gives (they can also come from the app's server; with no internet the walk is skipped)
// Haptics, one step stronger than asked for, and the big moments land twice (owner, 2026-12-26: "stronger haptics").
// In the app they go through its own engine, so the haptics setting, the system's tuned effects and its 45 ms limit all apply.
const UP = { selection: ['light'], tap: ['medium'], light: ['medium'], medium: ['heavy'], heavy: ['heavy', 'heavy'], success: ['heavy', 'success'], warning: ['heavy', 'warning'], error: ['heavy', 'error'] };
const MS = { selection: 14, tap: 24, light: 24, medium: 40, heavy: 65, success: [55, 45, 95], warning: [70, 50, 70, 50, 70], error: [90, 50, 90] }; let sw;
const tick = () => { if (!sw) { sw = document.createElement('label'); sw.setAttribute('aria-hidden', 'true'); sw.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0;pointer-events:none'; sw.innerHTML = '<input type="checkbox" switch tabindex="-1">'; document.body.append(sw); } sw.click(); }; // the only tick Safari gives a page
export function hap(kind) { try { const H = HOST ? HOST.haptics() : null; if (HOST) { (UP[kind] || []).forEach((k, i) => i ? setTimeout(() => H && H[k] && H[k](), 62 * i) : H && H[k] && H[k]()); return; } if (navigator.vibrate) navigator.vibrate(MS[kind]); else if (/iPhone|iPad/.test(navigator.userAgent)) tick(); } catch (e) { /* no motor, no harm */ } }
export const beats = (...list) => list.forEach(([k, ms]) => setTimeout(() => hap(k), ms));
window.SMD_HAPTICS = Object.fromEntries(Object.keys(UP).map(k => [k, () => hap(k)])); // the swarm stories ask for these by name
// every button presses back, the main ones harder; a slider ticks as it moves
addEventListener('pointerdown', e => { const b = e.target.closest?.('button,.hit,.scope,[data-act]'); if (b && !b.disabled && !b.closest('#smdStory')) hap(b.matches('.cta,.go2,.slide,.op') ? 'medium' : 'light'); }, true);
let last = 0; addEventListener('input', e => { if (e.target.type === 'range' && performance.now() - last > 60) { last = performance.now(); hap('selection'); } }, true);
