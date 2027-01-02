#![allow(clippy::missing_safety_doc)]

use crate::{
    densify, eff_pressure, erase_hits, outline, point_scale, recognize_shape, stroke_widths,
    width_factor, EraserTarget, Pt, Stroke, StrokeOpts,
};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::slice;

#[no_mangle]
pub extern "C" fn sc_alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::<u8>::with_capacity(len.max(1));
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[no_mangle]
pub unsafe extern "C" fn sc_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        drop(Vec::from_raw_parts(ptr, 0, len.max(1)));
    }
}

fn pack_bytes(bytes: Vec<u8>) -> u64 {
    let bytes = if bytes.is_empty() {
        b"null".to_vec()
    } else {
        bytes
    };
    let boxed = bytes.into_boxed_slice();
    let len = boxed.len();
    let ptr = Box::into_raw(boxed) as *mut u8;
    ((ptr as usize as u64) << 32) | (len as u64)
}

unsafe fn run_json<Req, Res>(ptr: *const u8, len: usize, f: impl FnOnce(Req) -> Res) -> u64
where
    Req: DeserializeOwned,
    Res: Serialize,
{
    if ptr.is_null() {
        return pack_bytes(br#"{"error":"null_ptr"}"#.to_vec());
    }
    let slice = slice::from_raw_parts(ptr, len);
    let req: Req = match serde_json::from_slice(slice) {
        Ok(v) => v,
        Err(_) => return pack_bytes(br#"{"error":"invalid_json"}"#.to_vec()),
    };
    let res = f(req);
    match serde_json::to_vec(&res) {
        Ok(v) => pack_bytes(v),
        Err(_) => pack_bytes(br#"{"error":"serialize_failed"}"#.to_vec()),
    }
}

#[derive(Deserialize)]
struct PressureReq {
    #[serde(default)]
    pressure: Option<f64>,
    #[serde(default)]
    sens: Option<f64>,
}

#[derive(Deserialize)]
struct PointScaleReq {
    #[serde(default)]
    style: Option<String>,
    ep: f64,
    t: f64,
    #[serde(default)]
    tip: Option<f64>,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct StrokeWidthsReq {
    #[serde(default)]
    pts: Vec<Pt>,
    #[serde(default)]
    opts: Option<StrokeOpts>,
    W: f64,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct DensifyReq {
    #[serde(default)]
    pts: Option<Vec<Pt>>,
    W: f64,
    H: f64,
    #[serde(default)]
    step: Option<f64>,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct OutlineReq {
    #[serde(default)]
    pts: Option<Vec<Pt>>,
    #[serde(default)]
    opts: Option<StrokeOpts>,
    W: f64,
    H: f64,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct OutlineManyItem {
    #[serde(default)]
    pts: Option<Vec<Pt>>,
    #[serde(default)]
    opts: Option<StrokeOpts>,
    #[serde(default)]
    W: Option<f64>,
    #[serde(default)]
    H: Option<f64>,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct OutlineManyReq {
    items: Vec<OutlineManyItem>,
    #[serde(default)]
    W: Option<f64>,
    #[serde(default)]
    H: Option<f64>,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct RecognizeReq {
    #[serde(default)]
    pts: Option<Vec<Pt>>,
    W: f64,
    H: f64,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct EraseHitsReq {
    strokes: Vec<Stroke>,
    target: EraserTarget,
    rad: f64,
    W: f64,
    H: f64,
}

#[no_mangle]
pub unsafe extern "C" fn sc_width_factor(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: PressureReq| width_factor(r.pressure, r.sens))
}

#[no_mangle]
pub unsafe extern "C" fn sc_eff_pressure(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: PressureReq| eff_pressure(r.pressure, r.sens))
}

#[no_mangle]
pub unsafe extern "C" fn sc_point_scale(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: PointScaleReq| {
        point_scale(r.style.as_deref(), r.ep, r.t, r.tip)
    })
}

#[no_mangle]
pub unsafe extern "C" fn sc_stroke_widths(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: StrokeWidthsReq| {
        stroke_widths(&r.pts, &r.opts.unwrap_or_default(), r.W)
    })
}

#[no_mangle]
pub unsafe extern "C" fn sc_densify(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: DensifyReq| {
        r.pts.map(|pts| densify(&pts, r.W, r.H, r.step))
    })
}

#[no_mangle]
pub unsafe extern "C" fn sc_outline(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: OutlineReq| match r.pts {
        Some(pts) => outline(&pts, &r.opts.unwrap_or_default(), r.W, r.H),
        None => Vec::new(),
    })
}

#[no_mangle]
pub unsafe extern "C" fn sc_outline_many(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: OutlineManyReq| {
        let def_w = r.W.unwrap_or(0.0);
        let def_h = r.H.unwrap_or(0.0);
        let mut out = Vec::with_capacity(r.items.len());
        for item in r.items {
            let w = item.W.unwrap_or(def_w);
            let h = item.H.unwrap_or(def_h);
            match item.pts {
                Some(pts) => out.push(outline(&pts, &item.opts.unwrap_or_default(), w, h)),
                None => out.push(Vec::new()),
            }
        }
        out
    })
}

#[no_mangle]
pub unsafe extern "C" fn sc_recognize_shape(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: RecognizeReq| match r.pts {
        Some(pts) => recognize_shape(&pts, r.W, r.H),
        None => None,
    })
}

#[no_mangle]
pub unsafe extern "C" fn sc_erase_hits(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |r: EraseHitsReq| -> Vec<Value> {
        erase_hits(&r.strokes, &r.target, r.rad, r.W, r.H)
    })
}

#[no_mangle]
pub unsafe extern "C" fn sc_stroke_roundtrip(ptr: *const u8, len: usize) -> u64 {
    run_json(ptr, len, |s: Stroke| s)
}
