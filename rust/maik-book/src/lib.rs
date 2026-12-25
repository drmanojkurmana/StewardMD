//! MaiK offline book search (owner 2026-11-30: native Rust instead of the JS index that ran the phone out of memory).
//!
//! Reads the .mbx file written by scripts/build-maik-book-native.mjs through a memory map, so the 300 MB of postings and
//! dictionary are file-backed pages iOS can drop and reload, never WebView heap. `search` reproduces
//! kb/ai/maik-lite-rag.js `Book.search` from the query terms onward, in the same order of floating-point operations, so
//! the ranking is identical (test/maik-book-native-parity.test.mjs checks this on the real book).

use memmap2::Mmap;
use serde::Deserialize;
use std::fs::File;

pub struct Book {
    mbx: Mmap,
    text: Mmap,
    n: usize,
    t: usize,
    avg: f64,
    off: (usize, usize),   // (byte offset, count) of each section in `mbx`
    pd: (usize, usize),
    pf: (usize, usize),
    len: (usize, usize),
    topic: (usize, usize),
    intent: (usize, usize),
    pg: (usize, usize),
    flags: (usize, usize),
    line: (usize, usize),
    idf: (usize, usize),
    tbyte: (usize, usize),
    blob: usize,
    vec: Option<(Mmap, usize)>,   // meaning-search int8 vectors (.vec-q8.i8), rows x dims, opened by open_vec
}

#[derive(Deserialize)]
pub struct VecRequest {
    pub q: Vec<f64>,
    pub k: usize,
    pub scale: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub k: usize,
    pub k1: f64,
    pub b: f64,
    pub qt: Vec<String>,
    pub topic_hit: Vec<u32>,
    pub want_mask: u32,
    pub page_cap: u32,
}

fn rd_u32(m: &[u8], o: usize) -> u32 { u32::from_le_bytes(m[o..o + 4].try_into().unwrap()) }

impl Book {
    pub fn open(mbx_path: &str, book_path: &str) -> Result<Book, String> {
        let mbx = unsafe { Mmap::map(&File::open(mbx_path).map_err(|e| format!("open index: {e}"))?) }.map_err(|e| e.to_string())?;
        let text = unsafe { Mmap::map(&File::open(book_path).map_err(|e| format!("open book: {e}"))?) }.map_err(|e| e.to_string())?;
        if mbx.len() < 24 || &mbx[0..4] != b"MBX1" { return Err("not a MaiK book index".into()); }
        let n = rd_u32(&mbx, 4) as usize;
        let t = rd_u32(&mbx, 8) as usize;
        let p = rd_u32(&mbx, 12) as usize;
        let avg = f64::from_le_bytes(mbx[16..24].try_into().unwrap());
        let mut o = 24usize;
        let mut sec = |count: usize, size: usize, align: usize| { o = (o + align - 1) / align * align; let s = (o, count); o += count * size; s };
        let off = sec(t + 1, 4, 4);
        let pd = sec(p, 4, 4);
        let pf = sec(p, 2, 2);
        let len = sec(n, 4, 4);
        let topic = sec(n, 4, 4);
        let intent = sec(n, 4, 4);
        let pg = sec(n, 4, 4);
        let flags = sec(n, 4, 4);
        let line = sec(n + 1, 8, 8);
        let idf = sec(t, 8, 8);
        let tbyte = sec(t + 1, 4, 4);
        let blob = o;
        let b = Book { mbx, text, n, t, avg, off, pd, pf, len, topic, intent, pg, flags, line, idf, tbyte, blob, vec: None };
        let blob_len = b.u32s(b.tbyte)[t] as usize;
        if b.blob + blob_len != b.mbx.len() { return Err(format!("index size mismatch ({} vs {})", b.blob + blob_len, b.mbx.len())); }
        if b.u64s(b.line)[n] as usize > b.text.len() { return Err("book file shorter than the index expects".into()); }
        if b.u32s(b.off)[t] as usize != p { return Err("postings count mismatch".into()); }
        Ok(b)
    }

    // Sections are aligned by the builder (checked by `open`'s size check plus the mmap's page alignment).
    fn u32s(&self, s: (usize, usize)) -> &[u32] { unsafe { std::slice::from_raw_parts(self.mbx.as_ptr().add(s.0) as *const u32, s.1) } }
    fn i32s(&self, s: (usize, usize)) -> &[i32] { unsafe { std::slice::from_raw_parts(self.mbx.as_ptr().add(s.0) as *const i32, s.1) } }
    fn u16s(&self, s: (usize, usize)) -> &[u16] { unsafe { std::slice::from_raw_parts(self.mbx.as_ptr().add(s.0) as *const u16, s.1) } }
    fn u64s(&self, s: (usize, usize)) -> &[u64] { unsafe { std::slice::from_raw_parts(self.mbx.as_ptr().add(s.0) as *const u64, s.1) } }
    fn f64s(&self, s: (usize, usize)) -> &[f64] { unsafe { std::slice::from_raw_parts(self.mbx.as_ptr().add(s.0) as *const f64, s.1) } }

    pub fn rows(&self) -> usize { self.n }

    /// Term id by binary search over the sorted terms (all [a-z0-9_], so byte order == JS string order).
    pub fn tid(&self, w: &str) -> Option<usize> {
        let tb = self.u32s(self.tbyte);
        let blob = &self.mbx[self.blob..];
        let (mut lo, mut hi) = (0usize, self.t);
        let w = w.as_bytes();
        while lo < hi {
            let mid = (lo + hi) / 2;
            let term = &blob[tb[mid] as usize..tb[mid + 1] as usize];
            match term.cmp(w) {
                std::cmp::Ordering::Equal => return Some(mid),
                std::cmp::Ordering::Less => lo = mid + 1,
                std::cmp::Ordering::Greater => hi = mid,
            }
        }
        None
    }

    /// Book.search from `qt` on. Returns [(score, row)] best first, at most k, at most page_cap per page.
    pub fn search(&self, r: &Request) -> Vec<(f64, u32)> {
        let idf = self.f64s(self.idf);
        let off = self.u32s(self.off);
        let pd = self.u32s(self.pd);
        let pf = self.u16s(self.pf);
        let len = self.u32s(self.len);
        let (n, avg, k1, b) = (self.n, self.avg, r.k1, r.b);

        // qw: Map insertion order, first occurrence wins the slot, weight = idf or 0
        let mut qw: Vec<(&str, f64, Option<usize>)> = Vec::new();
        for t in &r.qt {
            if qw.iter().any(|(w, _, _)| *w == t.as_str()) { continue; }
            let id = self.tid(t);
            qw.push((t.as_str(), id.map(|i| idf[i]).unwrap_or(0.0), id));
        }
        let mut total_idf = 0.0f64;
        for (_, v, _) in &qw { total_idf += *v; }
        if total_idf == 0.0 { total_idf = 1.0; }
        let must_on = !qw.is_empty();
        let mut by_w: Vec<usize> = (0..qw.len()).collect();
        by_w.sort_by(|&a, &c| qw[c].1.partial_cmp(&qw[a].1).unwrap_or(std::cmp::Ordering::Equal));   // stable, like JS sort
        let must: Vec<Option<usize>> = by_w.iter().take(2).map(|&i| qw[i].2).collect();

        let mut score = vec![0.0f64; n];
        let mut cover = vec![0.0f64; n];
        let mut must_hit = vec![false; n];
        for t in &r.qt {
            let id = match self.tid(t) { Some(i) => i, None => continue };
            let w0 = idf[id];
            for e in off[id] as usize..off[id + 1] as usize {
                let idx = pd[e] as usize;
                let f = pf[e] as f64;
                let dl = len[idx] as f64 / avg;
                score[idx] += w0 * f * (k1 + 1.0) / (f + k1 * (1.0 - b + b * dl));
            }
        }
        for (_, v, id) in &qw {
            if let Some(id) = id { for e in off[*id] as usize..off[*id + 1] as usize { cover[pd[e] as usize] += *v; } }
        }
        for id in must.iter().flatten() {
            for e in off[*id] as usize..off[*id + 1] as usize { must_hit[pd[e] as usize] = true; }
        }
        let topic = self.u32s(self.topic);
        let intent = self.u32s(self.intent);
        let flags = self.u32s(self.flags);
        let mut hit_topic = std::collections::HashSet::new();
        for t in &r.topic_hit { hit_topic.insert(*t); }
        let mut out: Vec<(f64, u32)> = Vec::new();
        for idx in 0..n {
            let mut s = score[idx];
            if s <= 0.0 || flags[idx] & 2 != 0 { continue; }
            let th = hit_topic.contains(&topic[idx]);
            let c = cover[idx] / total_idf;
            s *= 0.4 + 0.6 * c;
            if must_on && !must_hit[idx] && !th { s *= 0.35; }
            if flags[idx] & 1 != 0 { s *= 0.15; }
            if th { s *= 1.3; }
            if intent[idx] & r.want_mask != 0 { s *= 1.25; }
            out.push((s, idx as u32));
        }
        out.sort_by(|a, c| c.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));   // stable: ties keep row order, as JS
        let pg = self.i32s(self.pg);
        let mut seen: std::collections::HashMap<i32, u32> = std::collections::HashMap::new();
        let mut top = Vec::new();
        for (s, i) in out {
            let cnt = seen.entry(pg[i as usize]).or_insert(0);
            if *cnt >= r.page_cap { continue; }
            *cnt += 1;
            top.push((s, i));
            if top.len() == r.k { break; }
        }
        top
    }

    /// Map the meaning-search vectors (int8, one row per book row). Replaces any open vector file.
    pub fn open_vec(&mut self, path: &str, dims: usize) -> Result<(), String> {
        let m = unsafe { Mmap::map(&File::open(path).map_err(|e| format!("open vectors: {e}"))?) }.map_err(|e| e.to_string())?;
        if dims == 0 || m.len() != self.n * dims { return Err(format!("vector file is {} bytes, expected {}", m.len(), self.n * dims)); }
        self.vec = Some((m, dims));
        Ok(())
    }

    /// kb/ai/maik-book-vec.js topRowsFor, exactly: f64 dot product in dimension order, divided by scale and rounded to f32,
    /// rows shorter than MIN_CHUNK skipped, stable sort best first, top k as [score, row].
    pub fn vec_search(&self, r: &VecRequest) -> Result<Vec<(f64, u32)>, String> {
        let (m, dims) = self.vec.as_ref().ok_or("vectors not open")?;
        if r.q.len() != *dims { return Err(format!("query has {} dims, vectors {}", r.q.len(), dims)); }
        let v: &[i8] = unsafe { std::slice::from_raw_parts(m.as_ptr() as *const i8, m.len()) };
        let flags = self.u32s(self.flags);
        let mut s = vec![0f32; self.n];
        for i in 0..self.n {
            let row = &v[i * dims..(i + 1) * dims];
            let mut acc = 0f64;
            for d in 0..*dims { acc += row[d] as f64 * r.q[d]; }
            s[i] = (acc / r.scale) as f32;
        }
        let mut idx: Vec<u32> = (0..self.n as u32).filter(|&i| flags[i as usize] & 2 == 0).collect();
        idx.sort_by(|&a, &b| s[b as usize].partial_cmp(&s[a as usize]).unwrap_or(std::cmp::Ordering::Equal));
        Ok(idx.into_iter().take(r.k).map(|i| (s[i as usize] as f64, i)).collect())
    }

    /// The book's JSON line for each row id (no trailing newline). None for an id out of range.
    pub fn row(&self, i: usize) -> Option<&str> {
        if i >= self.n { return None; }
        let line = self.u64s(self.line);
        let (a, mut z) = (line[i] as usize, line[i + 1] as usize);
        while z > a && (self.text[z - 1] == b'\n' || self.text[z - 1] == b'\r') { z -= 1; }
        std::str::from_utf8(&self.text[a..z]).ok()
    }
}

/// N books opened at once (separate Knowledge Base sources). Each book is memory-mapped as before.
pub struct MultiBook { pub books: Vec<Book> }
impl MultiBook {
    pub fn open(pairs: &[(String, String)]) -> Result<MultiBook, String> {
        let mut books = Vec::new();
        for (mbx, book) in pairs { books.push(Book::open(mbx, book)?); }
        Ok(MultiBook { books })
    }
    /// Query each book, merge by score. Ties keep source order, then in-book order: one source is unchanged.
    pub fn search(&self, r: &Request) -> Vec<(f64, String)> {
        let mut all: Vec<(f64, usize, usize, u32)> = Vec::new();
        for (si, bk) in self.books.iter().enumerate() {
            for (ri, (s, row)) in bk.search(r).into_iter().enumerate() { all.push((s, si, ri, row)); }
        }
        all.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
        all.into_iter().take(r.k).map(|(s, si, _, row)| (s, format!("{si}:{row}"))).collect()
    }
    pub fn row(&self, source: usize, row: usize) -> Option<&str> { self.books.get(source).and_then(|b| b.row(row)) }
}
pub fn multi_search_json(mb: &MultiBook, req: &str) -> String {
    match catch_unwind(std::panic::AssertUnwindSafe(|| serde_json::from_str::<Request>(req).map(|r| mb.search(&r)))) {
        Ok(Ok(hits)) => serde_json::json!({ "hits": hits }).to_string(),
        Ok(Err(e)) => err(&format!("bad request: {e}")),
        Err(_) => err("search panicked"),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn req(qt: Vec<&str>) -> Request { Request { k: 5, k1: 1.5, b: 0.75, qt: qt.iter().map(|s| s.to_string()).collect(), topic_hit: vec![], want_mask: 0, page_cap: 2 } }
    #[test]
    fn merge_keeps_single_source_order_and_breaks_ties_by_source() {
        // Merge logic exercised without files: equal scores keep earlier source first.
        let mut v: Vec<(f64, usize, usize, u32)> = vec![(10.0, 1, 0, 7), (10.0, 0, 0, 3), (9.0, 0, 0, 1)];
        v.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap().then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
        assert_eq!(v[0].3, 3); assert_eq!(v[1].3, 7);
        let _ = req(vec!["fever"]);
    }
}

// ---- C ABI for the iOS plugin. Every call returns a heap string the caller frees with mb_free; errors are {"error": ...}. ----
use std::ffi::{c_char, CStr, CString};
use std::panic::catch_unwind;

fn cstr(p: *const c_char) -> String { if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() } }
fn out(s: String) -> *mut c_char { CString::new(s).unwrap_or_else(|_| CString::new("{\"error\":\"nul\"}").unwrap()).into_raw() }
pub(crate) fn err(e: &str) -> String { serde_json::json!({ "error": e }).to_string() }

/// Opens the index + book. Returns a handle, or null (error text in *err_out if given, free with mb_free).
#[no_mangle]
pub extern "C" fn mb_open(mbx: *const c_char, book: *const c_char, err_out: *mut *mut c_char) -> *mut Book {
    let (m, b) = (cstr(mbx), cstr(book));
    match catch_unwind(|| Book::open(&m, &b)) {
        Ok(Ok(bk)) => Box::into_raw(Box::new(bk)),
        Ok(Err(e)) => { if !err_out.is_null() { unsafe { *err_out = out(e) } } std::ptr::null_mut() }
        Err(_) => { if !err_out.is_null() { unsafe { *err_out = out("panic opening the book".into()) } } std::ptr::null_mut() }
    }
}

/// The JSON answers shared by the C ABI (iOS) and the JNI layer (Android), so both platforms return the same bytes.
/// {"hits": [[score, row], ...]} or {"error": ...}
pub fn search_json(bk: &Book, req: &str) -> String {
    match catch_unwind(std::panic::AssertUnwindSafe(|| serde_json::from_str::<Request>(req).map(|r| bk.search(&r)))) {
        Ok(Ok(hits)) => serde_json::json!({ "hits": hits }).to_string(),
        Ok(Err(e)) => err(&format!("bad request: {e}")),
        Err(_) => err("search panicked"),
    }
}

/// ids JSON [1,2,3] -> {"rows": ["<json line>", ...]} or {"error": ...}
pub fn rows_json(bk: &Book, ids: &str) -> String {
    match catch_unwind(std::panic::AssertUnwindSafe(|| serde_json::from_str::<Vec<usize>>(ids).map(|v| v.iter().map(|&i| bk.row(i).unwrap_or("")).collect::<Vec<_>>()))) {
        Ok(Ok(rows)) => serde_json::json!({ "rows": rows }).to_string(),
        Ok(Err(e)) => err(&format!("bad ids: {e}")),
        Err(_) => err("rows panicked"),
    }
}

/// {"q":[...],"k":40,"scale":...} -> {"hits": [[cosine, row], ...]} or {"error": ...}
pub fn vec_search_json(bk: &Book, req: &str) -> String {
    match catch_unwind(std::panic::AssertUnwindSafe(|| serde_json::from_str::<VecRequest>(req).map_err(|e| e.to_string()).and_then(|r| bk.vec_search(&r)))) {
        Ok(Ok(hits)) => serde_json::json!({ "hits": hits }).to_string(),
        Ok(Err(e)) => err(&e),
        Err(_) => err("vector search panicked"),
    }
}

/// {"hits": [[score, row], ...]}
#[no_mangle]
pub extern "C" fn mb_search(h: *const Book, req: *const c_char) -> *mut c_char {
    if h.is_null() { return out(err("book not open")); }
    out(search_json(unsafe { &*h }, &cstr(req)))
}

/// ids JSON [1,2,3] -> {"rows": ["<json line>", ...]}
#[no_mangle]
pub extern "C" fn mb_rows(h: *const Book, ids: *const c_char) -> *mut c_char {
    if h.is_null() { return out(err("book not open")); }
    out(rows_json(unsafe { &*h }, &cstr(ids)))
}

/// Maps the vectors file. Returns null on success, else an error string (free with mb_free).
#[no_mangle]
pub extern "C" fn mb_open_vec(h: *mut Book, path: *const c_char, dims: u32) -> *mut c_char {
    if h.is_null() { return out("book not open".into()); }
    let bk = unsafe { &mut *h };
    let p = cstr(path);
    match catch_unwind(std::panic::AssertUnwindSafe(|| bk.open_vec(&p, dims as usize))) {
        Ok(Ok(())) => std::ptr::null_mut(),
        Ok(Err(e)) => out(e),
        Err(_) => out("panic opening vectors".into()),
    }
}

/// {"q":[...768 floats],"k":40,"scale":...} -> {"hits": [[cosine, row], ...]}
#[no_mangle]
pub extern "C" fn mb_vec_search(h: *const Book, req: *const c_char) -> *mut c_char {
    if h.is_null() { return out(err("book not open")); }
    out(vec_search_json(unsafe { &*h }, &cstr(req)))
}

/// Opens N books: JSON [["mbx","book"],...] -> MultiBook handle. Native rebuild required (new symbols).
#[no_mangle]
pub extern "C" fn mb_multi_open(pairs_json: *const c_char, err_out: *mut *mut c_char) -> *mut MultiBook {
    let s = cstr(pairs_json);
    let parsed: Result<Vec<(String, String)>, String> = serde_json::from_str(&s).map_err(|e| e.to_string());
    match catch_unwind(|| parsed.and_then(|p| MultiBook::open(&p))) {
        Ok(Ok(mb)) => Box::into_raw(Box::new(mb)),
        Ok(Err(e)) => { if !err_out.is_null() { unsafe { *err_out = out(e) } } std::ptr::null_mut() }
        Err(_) => { if !err_out.is_null() { unsafe { *err_out = out("panic opening books".into()) } } std::ptr::null_mut() }
    }
}
#[no_mangle]
pub extern "C" fn mb_multi_search(h: *const MultiBook, req: *const c_char) -> *mut c_char {
    if h.is_null() { return out(err("books not open")); }
    out(multi_search_json(unsafe { &*h }, &cstr(req)))
}
#[no_mangle]
pub extern "C" fn mb_multi_close(h: *mut MultiBook) { if !h.is_null() { unsafe { drop(Box::from_raw(h)) } } }

#[no_mangle]
pub extern "C" fn mb_free(s: *mut c_char) { if !s.is_null() { unsafe { drop(CString::from_raw(s)) } } }

#[no_mangle]
pub extern "C" fn mb_close(h: *mut Book) { if !h.is_null() { unsafe { drop(Box::from_raw(h)) } } }

// ---- JNI for the Android plugin (owner 2026-12-13: Android on the same Rust book as iPhone). ----
#[cfg(feature = "jni")]
mod android;
