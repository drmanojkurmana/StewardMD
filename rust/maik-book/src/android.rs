//! JNI layer for local-plugins/capacitor-maik-book/android (class in.stewardmd.maikbook.MaikBookNative).
//! Same calls and the same JSON answers as the iOS C ABI in lib.rs, so kb/ai/maik-lite-kb-store.js needs one code path.
//! A handle is a Box<Book> pointer passed to Java as a long; 0 means "not open". The Java side runs every call on one
//! thread, so a handle is never used from two threads at once.

use crate::{err, rows_json, search_json, vec_search_json, Book};
use jni::objects::{JClass, JString};
use jni::sys::{jint, jlong, jstring};
use jni::JNIEnv;
use std::panic::{catch_unwind, AssertUnwindSafe};

fn jstr(env: &mut JNIEnv, s: &JString) -> Option<String> {
    if s.is_null() { return None; }
    env.get_string(s).ok().map(|j| j.into())
}

fn ret(env: &mut JNIEnv, s: String) -> jstring {
    env.new_string(s).map(|j| j.into_raw()).unwrap_or(std::ptr::null_mut())
}

fn book<'a>(h: jlong) -> Option<&'a mut Book> {
    if h == 0 { None } else { Some(unsafe { &mut *(h as *mut Book) }) }
}

/// Opens index + book. Returns the handle; on failure throws java.io.IOException with the reason and returns 0.
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_open(mut env: JNIEnv, _c: JClass, mbx: JString, bk: JString) -> jlong {
    let (m, b) = match (jstr(&mut env, &mbx), jstr(&mut env, &bk)) {
        (Some(m), Some(b)) => (m, b),
        _ => { let _ = env.throw_new("java/io/IOException", "mbx and book paths are required"); return 0; }
    };
    match catch_unwind(|| Book::open(&m, &b)) {
        Ok(Ok(book)) => Box::into_raw(Box::new(book)) as jlong,
        Ok(Err(e)) => { let _ = env.throw_new("java/io/IOException", e); 0 }
        Err(_) => { let _ = env.throw_new("java/io/IOException", "panic opening the book"); 0 }
    }
}

/// JSON request -> {"hits": [[score, row], ...]} or {"error": ...}
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_search(mut env: JNIEnv, _c: JClass, h: jlong, req: JString) -> jstring {
    let out = match (book(h), jstr(&mut env, &req)) {
        (Some(bk), Some(q)) => search_json(bk, &q),
        (None, _) => err("book not open"),
        _ => err("req is required"),
    };
    ret(&mut env, out)
}

/// JSON [row ids] -> {"rows": ["<json line>", ...]} or {"error": ...}
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_rows(mut env: JNIEnv, _c: JClass, h: jlong, ids: JString) -> jstring {
    let out = match (book(h), jstr(&mut env, &ids)) {
        (Some(bk), Some(q)) => rows_json(bk, &q),
        (None, _) => err("book not open"),
        _ => err("ids is required"),
    };
    ret(&mut env, out)
}

/// Maps the meaning-search vectors. Returns null on success, else the error text.
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_openVec(mut env: JNIEnv, _c: JClass, h: jlong, path: JString, dims: jint) -> jstring {
    let res = match (book(h), jstr(&mut env, &path)) {
        (Some(bk), Some(p)) => {
            if dims <= 0 { Err("dims must be positive".to_string()) } else {
                match catch_unwind(AssertUnwindSafe(|| bk.open_vec(&p, dims as usize))) {
                    Ok(r) => r,
                    Err(_) => Err("panic opening vectors".to_string()),
                }
            }
        }
        (None, _) => Err("book not open".to_string()),
        _ => Err("path is required".to_string()),
    };
    match res { Ok(()) => std::ptr::null_mut(), Err(e) => ret(&mut env, e) }
}

/// {"q":[floats],"k":n,"scale":s} -> {"hits": [[cosine, row], ...]} or {"error": ...}
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_vecSearch(mut env: JNIEnv, _c: JClass, h: jlong, req: JString) -> jstring {
    let out = match (book(h), jstr(&mut env, &req)) {
        (Some(bk), Some(q)) => vec_search_json(bk, &q),
        (None, _) => err("book not open"),
        _ => err("req is required"),
    };
    ret(&mut env, out)
}

#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_openMulti(mut env: JNIEnv, _c: JClass, pairs: JString) -> jlong {
    let s = match jstr(&mut env, &pairs) { Some(s) => s, _ => { let _ = env.throw_new("java/io/IOException", "pairs are required"); return 0; } };
    let parsed: Result<Vec<(String, String)>, String> = serde_json::from_str(&s).map_err(|e| e.to_string());
    match catch_unwind(|| parsed.and_then(|p| crate::MultiBook::open(&p))) {
        Ok(Ok(mb)) => Box::into_raw(Box::new(mb)) as jlong,
        Ok(Err(e)) => { let _ = env.throw_new("java/io/IOException", e); 0 }
        Err(_) => { let _ = env.throw_new("java/io/IOException", "panic opening books"); 0 }
    }
}
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_searchMulti(mut env: JNIEnv, _c: JClass, h: jlong, req: JString) -> jstring {
    let out = if h == 0 { err("books not open") } else {
        match jstr(&mut env, &req) { Some(q) => crate::multi_search_json(unsafe { &*(h as *const crate::MultiBook) }, &q), _ => err("req is required") }
    };
    ret(&mut env, out)
}
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_closeMulti(_env: JNIEnv, _c: JClass, h: jlong) {
    if h != 0 { unsafe { drop(Box::from_raw(h as *mut crate::MultiBook)) } }
}

/// Frees the handle (unmaps the files). 0 is ignored.
#[no_mangle]
pub extern "system" fn Java_in_stewardmd_maikbook_MaikBookNative_close(_env: JNIEnv, _c: JClass, h: jlong) {
    if h != 0 { unsafe { drop(Box::from_raw(h as *mut Book)) } }
}
