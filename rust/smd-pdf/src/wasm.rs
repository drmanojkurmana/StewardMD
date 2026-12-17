//! Plain WebAssembly exports (no wasm-bindgen), the same convention as rust/research-stats:
//!   id  = pdf_add_font(rs_alloc(n) filled with a TTF, n)      fonts stay registered for the page's life
//!   out = pdf_make(rs_alloc(n) filled with the JSON document, n)
//!   len = rs_result_len(); ok = pdf_ok();                       ok 1: out is the PDF; 0: out is an error code (UTF-8)
//!   rs_free(out, len)
//! Input buffers are taken over (freed) by pdf_add_font / pdf_make.

#![allow(clippy::missing_safety_doc)]

use std::cell::{Cell, RefCell};

thread_local! {
    static LAST_LEN: Cell<usize> = const { Cell::new(0) };
    static LAST_OK: Cell<u32> = const { Cell::new(0) };
    static FONTS: RefCell<Vec<Vec<u8>>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn rs_alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::<u8>::with_capacity(len.max(1));
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[no_mangle]
pub unsafe extern "C" fn rs_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        drop(Vec::from_raw_parts(ptr, 0, len.max(1)));
    }
}

#[no_mangle]
pub unsafe extern "C" fn pdf_add_font(ptr: *mut u8, len: usize) -> u32 {
    let data = Vec::from_raw_parts(ptr, len, len.max(1));
    FONTS.with(|f| { let mut f = f.borrow_mut(); f.push(data); (f.len() - 1) as u32 })
}

#[no_mangle]
pub extern "C" fn pdf_font_count() -> u32 { FONTS.with(|f| f.borrow().len() as u32) }

#[no_mangle]
pub unsafe extern "C" fn pdf_make(ptr: *mut u8, len: usize) -> *mut u8 {
    let input = Vec::from_raw_parts(ptr, len, len.max(1));
    let text = String::from_utf8_lossy(&input).into_owned();
    drop(input);
    let res = FONTS.with(|f| crate::run(&text, &f.borrow()));
    let (ok, bytes) = match res { Ok(b) => (1, b), Err(e) => (0, e.into_bytes()) };
    let mut out = bytes;
    if out.is_empty() { out.push(b' '); }
    let out = out.into_boxed_slice();
    LAST_LEN.with(|c| c.set(out.len()));
    LAST_OK.with(|c| c.set(ok));
    Box::into_raw(out) as *mut u8
}

#[no_mangle]
pub extern "C" fn rs_result_len() -> usize { LAST_LEN.with(|c| c.get()) }

#[no_mangle]
pub extern "C" fn pdf_ok() -> u32 { LAST_OK.with(|c| c.get()) }
