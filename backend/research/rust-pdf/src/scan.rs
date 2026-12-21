//! The phone's fast page reader: for each chosen page, either its text (when
//! it has a text layer) or, for a scanned page, the page's own JPEG, so the
//! phone's OCR can read it without pdf.js drawing the page first.
//!
//! `{"total": N, "pages": [{"n", "w", "h", "text", "scan"}]}`
//!
//! - `text`: the page text (pdfplumber's `extract_text`, the same as `rs_run`'s
//!   page `text`, rows in visual order), or `""` when the page has no text.
//! - `scan`: only for a page with no text, when the whole page is one JPEG that
//!   can be shown as it is: `{"jpeg": base64, "pw", "ph", "rot"}` (`pw` x `ph`
//!   pixels, `rot` = degrees to turn it clockwise to stand upright: 0, 90, 180,
//!   270). `null` when the page has no text and is anything else (several
//!   images, a PNG-style image, CMYK, a mask, drawing on top, a JPEG with its
//!   own EXIF turn): the caller then draws the page with pdf.js as before.
//! - `hidden`: true when all the page's text is invisible (render mode 3): the
//!   OCR text a scanner app lays over its own picture. Such a page also gets
//!   `scan` when its picture qualifies.
//! - `w`, `h`: the page as shown (after /Rotate), in points.
//!
//! The JPEG is the file's own bytes, copied, never decoded, so nothing is lost.

use lopdf::{Dictionary, Document, Object};
use serde_json::{json, Value};

use crate::interp::{apply_rect, FontCache, Interp, M};
use crate::pdfobj::{as_name, deref, dict_get, num};
use crate::words::{extract_text, extract_words, py_isspace, text_from_words, words_from_chars, PChar};
use crate::{collect_pages, rect_of, Error};

/// Least share of the page one image must cover to count as "the page".
const MIN_COVER: f64 = 0.80;

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64(data: &[u8]) -> String {
    let mut s = String::with_capacity(data.len().div_ceil(3) * 4);
    for c in data.chunks(3) {
        let b = [c[0], *c.get(1).unwrap_or(&0), *c.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        s.push(B64[(n >> 18) as usize & 63] as char);
        s.push(B64[(n >> 12) as usize & 63] as char);
        s.push(if c.len() > 1 { B64[(n >> 6) as usize & 63] as char } else { '=' });
        s.push(if c.len() > 2 { B64[n as usize & 63] as char } else { '=' });
    }
    s
}

/// What a JPEG says about itself: pixel size, colour components, EXIF turn.
#[derive(Debug, PartialEq)]
pub struct JpegInfo {
    pub w: u32,
    pub h: u32,
    pub comps: u8,
    /// EXIF Orientation (1 = as stored), if the file has one.
    pub exif_orient: Option<u16>,
}

fn exif_orientation(app1: &[u8]) -> Option<u16> {
    // "Exif\0\0" then a TIFF header.
    let t = app1.strip_prefix(b"Exif\0\0")?;
    if t.len() < 8 {
        return None;
    }
    let le = match &t[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    let u16at = |o: usize| -> Option<u16> {
        let b = t.get(o..o + 2)?;
        Some(if le { u16::from_le_bytes([b[0], b[1]]) } else { u16::from_be_bytes([b[0], b[1]]) })
    };
    let u32at = |o: usize| -> Option<u32> {
        let b = t.get(o..o + 4)?;
        Some(if le { u32::from_le_bytes([b[0], b[1], b[2], b[3]]) } else { u32::from_be_bytes([b[0], b[1], b[2], b[3]]) })
    };
    let ifd = u32at(4)? as usize;
    let n = u16at(ifd)? as usize;
    for i in 0..n.min(512) {
        let e = ifd + 2 + i * 12;
        if u16at(e)? == 0x0112 {
            return u16at(e + 8);
        }
    }
    None
}

/// Read the JPEG's markers up to its frame header. None = not a JPEG we can
/// hand over as it is (bad markers, progressive is fine, arithmetic too).
pub fn jpeg_info(j: &[u8]) -> Option<JpegInfo> {
    if j.len() < 4 || j[0] != 0xFF || j[1] != 0xD8 {
        return None;
    }
    let mut i = 2;
    let mut exif = None;
    while i + 4 <= j.len() {
        if j[i] != 0xFF {
            return None;
        }
        let m = j[i + 1];
        if m == 0xFF {
            i += 1; // fill byte
            continue;
        }
        if m == 0x01 || (0xD0..=0xD7).contains(&m) {
            i += 2;
            continue;
        }
        let len = ((j[i + 2] as usize) << 8) | j[i + 3] as usize;
        if len < 2 || i + 2 + len > j.len() {
            return None;
        }
        let seg = &j[i + 4..i + 2 + len];
        match m {
            0xE1 if exif.is_none() => exif = exif_orientation(seg),
            // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC)
            0xC0..=0xCF if m != 0xC4 && m != 0xC8 && m != 0xCC => {
                if seg.len() < 6 {
                    return None;
                }
                let h = ((seg[1] as u32) << 8) | seg[2] as u32;
                let w = ((seg[3] as u32) << 8) | seg[4] as u32;
                return Some(JpegInfo { w, h, comps: seg[5], exif_orient: exif });
            }
            0xDA => return None, // scan before a frame header
            _ => {}
        }
        i += 2 + len;
    }
    None
}

/// ASCII85 (PDF's ASCII85Decode): None on bad input.
pub fn ascii85(src: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(src.len() * 4 / 5);
    let mut grp = [0u8; 5];
    let mut n = 0;
    let mut i = 0;
    if src.starts_with(b"<~") {
        i = 2;
    }
    while i < src.len() {
        let c = src[i];
        i += 1;
        match c {
            b'~' => break,
            b'z' if n == 0 => out.extend_from_slice(&[0, 0, 0, 0]),
            b'!'..=b'u' => {
                grp[n] = c - b'!';
                n += 1;
                if n == 5 {
                    let v = grp.iter().try_fold(0u32, |a, &d| a.checked_mul(85)?.checked_add(d as u32))?;
                    out.extend_from_slice(&v.to_be_bytes());
                    n = 0;
                }
            }
            c if c.is_ascii_whitespace() || c == 0 => {}
            _ => return None,
        }
    }
    if n == 1 {
        return None;
    }
    if n > 1 {
        for k in grp.iter_mut().skip(n) {
            *k = 84;
        }
        let v = grp.iter().try_fold(0u32, |a, &d| a.checked_mul(85)?.checked_add(d as u32))?;
        out.extend_from_slice(&v.to_be_bytes()[..n - 1]);
    }
    Some(out)
}

/// The JPEG file inside an image stream: DCTDecode alone, or after
/// ASCII85Decode (as reportlab writes it). None for any other filter chain.
fn jpeg_bytes(doc: &Document, s: &lopdf::Stream) -> Option<Vec<u8>> {
    let names: Vec<&[u8]> = match dict_get(doc, &s.dict, b"Filter")? {
        Object::Name(n) => vec![n.as_slice()],
        Object::Array(a) => a.iter().map(|o| as_name(deref(doc, o))).collect::<Option<Vec<_>>>()?,
        _ => return None,
    };
    if dict_get(doc, &s.dict, b"DecodeParms").is_some_and(|p| !matches!(p, Object::Array(a) if a.iter().all(|x| matches!(deref(doc, x), Object::Null)))) {
        // DecodeParms on a DCT stream (ColorTransform) changes the colours: let pdf.js draw it.
        return None;
    }
    match names.as_slice() {
        [b"DCTDecode"] => Some(s.content.clone()),
        [b"ASCII85Decode", b"DCTDecode"] | [b"A85", b"DCTDecode"] => ascii85(&s.content),
        _ => None,
    }
}

/// Colour components the image's colour space says, for the ones a phone shows
/// right without help (grey, RGB). None = anything else (CMYK, Indexed, Lab...).
fn plain_components(doc: &Document, d: &Dictionary) -> Option<u8> {
    match dict_get(doc, d, b"ColorSpace")? {
        Object::Name(n) if n == b"DeviceRGB" || n == b"CalRGB" => Some(3),
        Object::Name(n) if n == b"DeviceGray" || n == b"CalGray" => Some(1),
        Object::Array(a) if !a.is_empty() => {
            let kind = as_name(deref(doc, &a[0]))?;
            match kind {
                b"ICCBased" => {
                    let s = deref(doc, a.get(1)?).as_stream().ok()?;
                    match num(doc, s.dict.get(b"N").ok()?)? as i64 {
                        1 => Some(1),
                        3 => Some(3),
                        _ => None,
                    }
                }
                b"CalRGB" => Some(3),
                b"CalGray" => Some(1),
                _ => None,
            }
        }
        _ => None,
    }
}

/// The default Decode array ([0 1] per component) or none at all.
fn default_decode(doc: &Document, d: &Dictionary) -> bool {
    match dict_get(doc, d, b"Decode") {
        None => true,
        Some(Object::Array(a)) => a.chunks(2).all(|p| {
            p.len() == 2 && num(doc, &p[0]) == Some(0.0) && num(doc, &p[1]) == Some(1.0)
        }),
        Some(_) => false,
    }
}

/// Degrees to turn the image clockwise so it stands upright on the shown page,
/// from the matrix it is drawn with (device space, y up). None = skewed,
/// mirrored or not square to the page.
pub fn upright_turn(m: &M) -> Option<u16> {
    let [a, b, c, d, _, _] = *m;
    let det = a * d - b * c;
    if !(det > 0.0) {
        return None; // mirrored, flat or NaN
    }
    let s = det.abs().sqrt();
    let tiny = |v: f64| v.abs() <= s * 1e-3;
    if tiny(b) && tiny(c) {
        if a > 0.0 && d > 0.0 {
            return Some(0);
        }
        if a < 0.0 && d < 0.0 {
            return Some(180);
        }
    }
    if tiny(a) && tiny(d) {
        if b < 0.0 && c > 0.0 {
            return Some(90);
        }
        if b > 0.0 && c < 0.0 {
            return Some(270);
        }
    }
    None
}

fn overlap(a: (f64, f64, f64, f64), b: (f64, f64, f64, f64)) -> f64 {
    let w = a.2.min(b.2) - a.0.max(b.0);
    let h = a.3.min(b.3) - a.1.max(b.1);
    if w > 0.0 && h > 0.0 { w * h } else { 0.0 }
}

fn norm(r: (f64, f64, f64, f64)) -> (f64, f64, f64, f64) {
    (r.0.min(r.2), r.1.min(r.3), r.0.max(r.2), r.1.max(r.3))
}

pub fn page_ctm_rot(doc: &Document, attrs: &Dictionary) -> Result<(M, f64, [f64; 4]), Error> {
    let rotate_raw = match attrs.get(b"Rotate").ok().map(|o| deref(doc, o)) {
        None => 0.0,
        Some(o) => num(doc, o).ok_or(Error::Unsupported("rotate"))?,
    };
    let rot_miner = ((rotate_raw as i64 + 360) % 360 + 360) % 360;
    let mb = rect_of(doc, attrs.get(b"MediaBox").ok()).ok_or(Error::Unsupported("mediabox"))?;
    let [x0, y0, x1, y1] = mb;
    let ctm: M = match rot_miner {
        90 => [0.0, -1.0, 1.0, 0.0, -y0, x1],
        180 => [-1.0, 0.0, 0.0, -1.0, x1, y1],
        270 => [0.0, 1.0, -1.0, 0.0, y1, -x0],
        _ => [1.0, 0.0, 0.0, 1.0, -x0, -y0],
    };
    Ok((ctm, rotate_raw.rem_euclid(360.0), mb))
}

fn one_page(doc: &Document, fonts: &mut FontCache, n: usize, attrs: &Dictionary) -> Result<Value, Error> {
    let (ctm, rotation, mb) = page_ctm_rot(doc, attrs)?;
    let pbox = norm(apply_rect(&ctm, (mb[0], mb[1], mb[2], mb[3])));
    let (width, height) = (pbox.2 - pbox.0, pbox.3 - pbox.1);

    let resources = attrs.get(b"Resources").ok().and_then(|o| deref(doc, o).as_dict().ok());
    let (content, ids) = crate::page_contents(doc, attrs)?;
    let mut it = Interp::new(doc, fonts);
    let mut anc = ids;
    it.run(resources, &content, ctm, &mut anc)?;

    // pdfplumber's page box, as in extract_page, so `text` matches rs_run's.
    let (nx0, nx1) = if mb[0] <= mb[2] { (mb[0], mb[2]) } else { (mb[2], mb[0]) };
    let (ny0, ny1) = if mb[1] <= mb[3] { (mb[1], mb[3]) } else { (mb[3], mb[1]) };
    let raw = if rotation == 90.0 || rotation == 270.0 { (ny0, nx0, ny1, nx1) } else { (nx0, ny0, nx1, ny1) };
    let mb_height = raw.3 - raw.1;
    let pb = (raw.0, mb_height - raw.3, raw.2, mb_height - raw.1);
    let ph = pb.3 - pb.1;
    let (mb_x0, mb_top) = (pb.0, pb.1);

    let has_text = it.chars.iter().any(|c| !c.text.is_empty() && !py_isspace(&c.text));
    // Only invisible text (a scanner app's own OCR laid over its picture): the page is still a scan, and the
    // picture is handed over too so the phone can read it with its own OCR as before.
    let hidden = has_text && it.chars.iter().all(|c| c.hidden || c.text.is_empty() || py_isspace(&c.text));
    let mut text = String::new();
    if has_text {
        let chars: Vec<PChar> = it
            .chars
            .iter()
            .map(|c| {
                let (mut cx0, mut cx1) = (c.x0, c.x1);
                if mb_x0 != 0.0 {
                    cx0 += mb_x0;
                    cx1 += mb_x0;
                }
                PChar {
                    text: c.text.clone(),
                    x0: cx0,
                    x1: cx1,
                    top: (ph - c.y1) + mb_top,
                    bottom: (ph - c.y0) + mb_top,
                    upright: c.upright,
                    size: c.size,
                    matrix: c.matrix,
                    adv: c.adv,
                }
            })
            .collect();
        text = if rotation == 0.0 {
            let w = extract_words(&chars);
            extract_text(&w, &chars)
        } else {
            let pairs = words_from_chars(&chars);
            text_from_words(&pairs, &chars)
        };
    }

    let mut scan = Value::Null;
    let painted = it.paths.lines.is_empty() && it.paths.curves.is_empty() && it.paths.rects.len() <= 2;
    if (!has_text || hidden) && it.images.len() == 1 && it.inline_images == 0 && painted {
        let (id, m) = it.images[0];
        if let (Ok(Object::Stream(s)), Some(rot)) = (doc.get_object(id).map(|o| deref(doc, o)), upright_turn(&m)) {
            let d = &s.dict;
            let area = norm(apply_rect(&m, (0.0, 0.0, 1.0, 1.0)));
            let cover = overlap(area, pbox) / (width * height).max(1e-9);
            let mask = d.get(b"SMask").is_ok()
                || d.get(b"Mask").is_ok()
                || matches!(dict_get(doc, d, b"ImageMask"), Some(Object::Boolean(true)));
            let bpc_ok = dict_get(doc, d, b"BitsPerComponent").and_then(|o| num(doc, o)).is_none_or(|b| b == 8.0);
            if cover >= MIN_COVER && !mask && bpc_ok && default_decode(doc, d) && plain_components(doc, d).is_some() {
                if let Some(jpg) = jpeg_bytes(doc, s) {
                    if let Some(info) = jpeg_info(&jpg) {
                        // grey or colour JPEG (a grey JPEG labelled RGB draws the same); never CMYK
                        let comps_ok = info.comps == 1 || info.comps == 3;
                        if comps_ok && info.exif_orient.is_none_or(|o| o == 1) && info.w > 0 && info.h > 0 {
                            scan = json!({ "jpeg": base64(&jpg), "pw": info.w, "ph": info.h, "rot": rot });
                        }
                    }
                }
            }
        }
    }
    Ok(json!({
        "n": n,
        "w": crate::round2(width),
        "h": crate::round2(height),
        "text": text,
        "hidden": hidden,
        "scan": scan,
    }))
}

/// Text or scan JPEG for the chosen pages (1-based; out-of-range pages are
/// left out). Pages are read one by one, so one page this reader cannot copy
/// does not stop the others: it comes back `{"n", "error": reason}` and the
/// caller reads that page the old way.
pub fn extract_pages(data: &[u8], wanted: &[usize], max_bytes: usize) -> Result<Value, Error> {
    if data.len() > max_bytes {
        return Err(Error::Code("ceiling_bytes"));
    }
    let mut doc = Document::load_mem(data).map_err(|_| Error::Unsupported("load_failed"))?;
    if doc.is_encrypted() {
        doc.decrypt("").map_err(|_| Error::Unsupported("encrypted"))?;
    }
    crate::pdfobj::load_reals(data, &doc);
    let r = (|| {
        let pages = collect_pages(&doc)?;
        let mut fonts = FontCache::new();
        let mut out = Vec::new();
        for &n in wanted {
            if n == 0 || n > pages.len() {
                continue;
            }
            out.push(match one_page(&doc, &mut fonts, n, &pages[n - 1]) {
                Ok(v) => v,
                Err(Error::Unsupported(r)) | Err(Error::Code(r)) => json!({ "n": n, "error": r }),
            });
        }
        Ok(json!({ "pages": out, "total": pages.len() }))
    })();
    crate::pdfobj::clear_reals();
    r
}

/// The page count alone (cheap: no page is read).
pub fn page_count(data: &[u8], max_bytes: usize) -> Result<usize, Error> {
    if data.len() > max_bytes {
        return Err(Error::Code("ceiling_bytes"));
    }
    let mut doc = Document::load_mem(data).map_err(|_| Error::Unsupported("load_failed"))?;
    if doc.is_encrypted() {
        doc.decrypt("").map_err(|_| Error::Unsupported("encrypted"))?;
    }
    Ok(collect_pages(&doc)?.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn b64_matches_the_standard() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
        assert_eq!(base64(&[0xFF, 0xD8, 0xFF]), "/9j/");
    }

    #[test]
    fn ascii85_decodes() {
        assert_eq!(ascii85(b"87cURD]i,\"Ebo80~>").unwrap(), b"Hello World!");
        assert_eq!(ascii85(b"z~>").unwrap(), vec![0, 0, 0, 0]);
        assert_eq!(ascii85(b"<~9jqo^~>").unwrap(), b"Man ");
        assert!(ascii85(b"abc{").is_none());
    }

    #[test]
    fn turns() {
        assert_eq!(upright_turn(&[600.0, 0.0, 0.0, 800.0, 0.0, 0.0]), Some(0));
        assert_eq!(upright_turn(&[-600.0, 0.0, 0.0, -800.0, 600.0, 800.0]), Some(180));
        assert_eq!(upright_turn(&[0.0, -600.0, 800.0, 0.0, 0.0, 600.0]), Some(90));
        assert_eq!(upright_turn(&[0.0, 600.0, -800.0, 0.0, 800.0, 0.0]), Some(270));
        assert_eq!(upright_turn(&[600.0, 0.0, 0.0, -800.0, 0.0, 800.0]), None); // mirrored
        assert_eq!(upright_turn(&[500.0, 100.0, -100.0, 500.0, 0.0, 0.0]), None); // skewed
    }

    #[test]
    fn jpeg_header_and_exif() {
        // SOI, APP1 Exif (big endian, Orientation 6), SOF0 3 comps 40x30, EOI
        let mut j = vec![0xFF, 0xD8];
        let tiff: Vec<u8> = [
            b"MM".to_vec(), vec![0, 42, 0, 0, 0, 8], vec![0, 1], vec![0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0], vec![0, 0, 0, 0],
        ]
        .concat();
        let app1 = [b"Exif\0\0".to_vec(), tiff].concat();
        j.extend([0xFF, 0xE1, ((app1.len() + 2) >> 8) as u8, (app1.len() + 2) as u8]);
        j.extend(&app1);
        j.extend([0xFF, 0xC0, 0, 17, 8, 0, 30, 0, 40, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]);
        j.extend([0xFF, 0xD9]);
        assert_eq!(jpeg_info(&j), Some(JpegInfo { w: 40, h: 30, comps: 3, exif_orient: Some(6) }));
        assert_eq!(jpeg_info(b"\x89PNG"), None);
    }
}
