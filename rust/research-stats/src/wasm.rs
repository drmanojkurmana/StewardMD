//! Plain WebAssembly exports (no wasm-bindgen), so the same .wasm file loads
//! in the app's WebView and in a Cloudflare Worker with a few lines of JS:
//!
//!   ptr = rs_alloc(len); write UTF-8 request bytes at ptr;
//!   out = rs_run(ptr, len);            // pointer to the response
//!   outLen = rs_result_len();          // its length in bytes
//!   read the response; rs_free(out, outLen);
//!
//! The request buffer is freed by rs_run.

#![allow(clippy::missing_safety_doc)]

#[cfg(not(feature = "app-kernel"))]
use std::cell::Cell;

#[cfg(not(feature = "app-kernel"))]
thread_local! {
    static LAST_LEN: Cell<usize> = const { Cell::new(0) };
}

#[cfg(not(feature = "app-kernel"))]
#[no_mangle]
pub extern "C" fn rs_alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::<u8>::with_capacity(len.max(1));
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[cfg(not(feature = "app-kernel"))]
#[no_mangle]
pub unsafe extern "C" fn rs_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        // SAFETY: ptr came from rs_alloc / rs_run with this capacity.
        drop(Vec::from_raw_parts(ptr, 0, len.max(1)));
    }
}

#[cfg(not(feature = "app-kernel"))]
#[no_mangle]
pub unsafe extern "C" fn rs_run(ptr: *mut u8, len: usize) -> *mut u8 {
    // SAFETY: the caller wrote `len` bytes at `ptr`, allocated by rs_alloc(len).
    let input = Vec::from_raw_parts(ptr, len, len.max(1));
    let text = String::from_utf8_lossy(&input).into_owned();
    drop(input);
    let out = crate::run_json(&text).into_bytes().into_boxed_slice();
    LAST_LEN.with(|c| c.set(out.len()));
    Box::into_raw(out) as *mut u8
}

#[cfg(not(feature = "app-kernel"))]
#[no_mangle]
pub extern "C" fn rs_result_len() -> usize {
    LAST_LEN.with(|c| c.get())
}

// ---- Cox Newton kernel for the app's JS cox() (src/cox_core.rs) ----
// Numbers pass through linear memory as f64, no JSON:
//   inp = cx_alloc(2n + n*p): t[0..n], e[n..2n], x row-major after;  out = cx_alloc(6 + 3p)
//   cx_fit(inp, n, p, breslow, maxIter, eps, out) fills
//   out = [started, ll0, ll, iterations, converged, sepFlag, beta[p], sep[p] (0/1), variances[p] (NaN = none)]

#[no_mangle]
pub extern "C" fn cx_alloc(count: usize) -> *mut f64 {
    let mut buf = Vec::<f64>::with_capacity(count.max(1));
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[no_mangle]
pub unsafe extern "C" fn cx_free(ptr: *mut f64, count: usize) {
    if !ptr.is_null() {
        // SAFETY: ptr came from cx_alloc(count).
        drop(Vec::from_raw_parts(ptr, 0, count.max(1)));
    }
}

#[no_mangle]
pub unsafe extern "C" fn cx_fit(inp: *const f64, n: usize, p: usize, breslow: u32, max_iter: u32, eps: f64, out: *mut f64) {
    // SAFETY: the caller allocated inp with 2n + n*p values and out with 6 + 3p values (cx_alloc).
    let all = std::slice::from_raw_parts(inp, 2 * n + n * p);
    let s = crate::cox_core::Subjects { t: &all[..n], e: &all[n..2 * n], x: &all[2 * n..], p };
    let f = crate::cox_core::fit(&s, breslow != 0, max_iter, eps);
    let o = std::slice::from_raw_parts_mut(out, 6 + 3 * p);
    o[0] = if f.started { 1.0 } else { 0.0 };
    o[1] = f.ll0;
    o[2] = f.ll;
    o[3] = f.iterations as f64;
    o[4] = if f.converged { 1.0 } else { 0.0 };
    o[5] = if f.sep_flag { 1.0 } else { 0.0 };
    for j in 0..p {
        o[6 + j] = f.beta[j];
        o[6 + p + j] = if f.sep[j] { 1.0 } else { 0.0 };
        o[6 + 2 * p + j] = f.variances[j];
    }
}
