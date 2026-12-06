//! StewardMD PDF maker. A small JSON document model in, a PDF out.
//!
//! The app's documents (prescription, Code Blue sheet, logbook reports, protocol sheets) are built as a list of
//! blocks: text (styled runs), tables (cells hold text or images), images (PNG / JPEG), rules, spaces and page
//! breaks, plus an optional footer with page numbers. Text is shaped with rustybuzz (a HarfBuzz port, so
//! Devanagari and Telugu join correctly), each character uses the first registered font that has it, and the
//! fonts are embedded as subsets with a ToUnicode map, so the text in the PDF can be searched and copied.
//!
//! A character that no font has is an error, not a box: the caller then makes the document another way
//! (the phone's own print engine). See `vault/plans/FASTUP.md` 3.4.

use base64::Engine as _;
use miniz_oxide::deflate::compress_to_vec_zlib;
use pdf_writer::types::{CidFontType, FontFlags, SystemInfo, UnicodeCmap};
use pdf_writer::{Content, Filter, Finish, Name, Pdf, Rect, Ref, Str, TextStr};
use rustybuzz::ttf_parser;
use serde::Deserialize;
use std::collections::{BTreeMap, HashMap};

#[cfg(target_arch = "wasm32")]
mod wasm;

// ---------------------------------------------------------------- model

fn d_w() -> f32 { 595.28 }
fn d_h() -> f32 { 841.89 }
fn d_margin() -> [f32; 4] { [42.0, 40.0, 48.0, 40.0] }
fn d_size() -> f32 { 10.0 }
fn d_lh() -> f32 { 1.3 }
fn d_color() -> String { "#14202b".into() }
fn d_border() -> f32 { 0.5 }
fn d_pad() -> f32 { 4.0 }
fn d_one() -> usize { 1 }

#[derive(Deserialize)]
pub struct Doc {
    #[serde(default = "d_w")]
    pub w: f32,
    #[serde(default = "d_h")]
    pub h: f32,
    /// top, right, bottom, left (pt)
    #[serde(default = "d_margin")]
    pub margin: [f32; 4],
    /// registered font ids, in fallback order
    pub fonts: Fonts,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub footer: Option<Footer>,
    #[serde(default = "d_size")]
    pub size: f32,
    #[serde(default = "d_lh")]
    pub lh: f32,
    #[serde(default = "d_color")]
    pub color: String,
    pub blocks: Vec<Block>,
    /// drawn at the foot of every page, above the bottom margin (e.g. a verification QR); the body ends above it
    #[serde(default)]
    pub stamp: Vec<Block>,
}

#[derive(Deserialize)]
pub struct Fonts {
    pub regular: Vec<usize>,
    #[serde(default)]
    pub bold: Vec<usize>,
}

#[derive(Deserialize)]
pub struct Footer {
    /// "{p}" and "{n}" are replaced by the page number and the page count
    pub text: String,
    #[serde(default)]
    pub size: Option<f32>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub align: Option<String>,
}

#[derive(Deserialize, Clone)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum Block {
    Text(TextB),
    Table(TableB),
    Image(ImageB),
    Rule(RuleB),
    Space { h: f32 },
    Pagebreak {},
}

#[derive(Deserialize, Clone, Default)]
pub struct Run {
    pub s: String,
    #[serde(default)]
    pub b: Option<bool>,
    #[serde(default)]
    pub size: Option<f32>,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Deserialize, Clone, Default)]
pub struct TextB {
    #[serde(default)]
    pub runs: Vec<Run>,
    /// shorthand for one run
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub size: Option<f32>,
    #[serde(default)]
    pub b: bool,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub align: Option<String>,
    #[serde(default)]
    pub lh: Option<f32>,
    #[serde(default)]
    pub before: f32,
    #[serde(default)]
    pub after: f32,
    #[serde(default)]
    pub indent: f32,
}

#[derive(Deserialize, Clone)]
pub struct TableB {
    /// relative column widths
    pub cols: Vec<f32>,
    pub rows: Vec<Row>,
    #[serde(default = "d_border")]
    pub border: f32,
    #[serde(default)]
    pub border_color: Option<String>,
    #[serde(default = "d_pad")]
    pub pad: f32,
    /// the first `header` rows are drawn again at the top of each page the table continues on
    #[serde(default)]
    pub header: usize,
    #[serde(default)]
    pub size: Option<f32>,
    #[serde(default)]
    pub before: f32,
    #[serde(default)]
    pub after: f32,
    /// table width in pt (default: the full text width); narrower tables sit left unless `align` says otherwise
    #[serde(default)]
    pub w: Option<f32>,
    #[serde(default)]
    pub align: Option<String>,
}

#[derive(Deserialize, Clone)]
pub struct Row {
    pub cells: Vec<Cell>,
    #[serde(default)]
    pub fill: Option<String>,
}

#[derive(Deserialize, Clone, Default)]
pub struct Cell {
    #[serde(default)]
    pub blocks: Vec<Block>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub runs: Vec<Run>,
    #[serde(default)]
    pub b: bool,
    #[serde(default)]
    pub align: Option<String>,
    #[serde(default)]
    pub fill: Option<String>,
    #[serde(default = "d_one")]
    pub span: usize,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Deserialize, Clone)]
pub struct ImageB {
    /// base64 PNG or JPEG
    pub data: String,
    pub w: f32,
    #[serde(default)]
    pub h: Option<f32>,
    #[serde(default)]
    pub align: Option<String>,
    #[serde(default)]
    pub before: f32,
    #[serde(default)]
    pub after: f32,
}

#[derive(Deserialize, Clone)]
pub struct RuleB {
    #[serde(default = "d_border")]
    pub w: f32,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub before: f32,
    #[serde(default)]
    pub after: f32,
}

// ---------------------------------------------------------------- errors

#[derive(Debug)]
pub enum PdfError {
    Json(String),
    NoFont(usize),
    MissingGlyph(char),
    Image(String),
    /// a table row or image taller than the page body (it cannot be split)
    TooTall(f32),
}
impl PdfError {
    pub fn code(&self) -> String {
        match self {
            PdfError::Json(m) => format!("bad_document: {m}"),
            PdfError::NoFont(i) => format!("no_font: {i}"),
            PdfError::TooTall(h) => format!("too_tall: {h:.0}"),
            PdfError::MissingGlyph(c) => format!("missing_glyph: U+{:04X}", *c as u32),
            PdfError::Image(m) => format!("bad_image: {m}"),
        }
    }
}

// ---------------------------------------------------------------- display list

type Rgb = [f32; 3];

#[derive(Clone)]
struct Glyph {
    gid: u16,
    x: f32,
    y: f32,
}

#[derive(Clone)]
enum Op {
    /// glyph positions relative to the op origin; y grows downwards (layout space)
    Glyphs { font: usize, size: f32, color: Rgb, glyphs: Vec<Glyph>, spans: Vec<(usize, usize, String)> },
    Rect { x: f32, y: f32, w: f32, h: f32, fill: Option<Rgb>, stroke: Option<(Rgb, f32)> },
    Line { x1: f32, y1: f32, x2: f32, y2: f32, color: Rgb, w: f32 },
    Image { idx: usize, x: f32, y: f32, w: f32, h: f32 },
}

impl Op {
    fn shifted(&self, dx: f32, dy: f32) -> Op {
        match self {
            Op::Glyphs { font, size, color, glyphs, spans } => Op::Glyphs {
                font: *font, size: *size, color: *color, spans: spans.clone(),
                glyphs: glyphs.iter().map(|g| Glyph { gid: g.gid, x: g.x + dx, y: g.y + dy }).collect(),
            },
            Op::Rect { x, y, w, h, fill, stroke } => Op::Rect { x: x + dx, y: y + dy, w: *w, h: *h, fill: *fill, stroke: *stroke },
            Op::Line { x1, y1, x2, y2, color, w } => Op::Line { x1: x1 + dx, y1: y1 + dy, x2: x2 + dx, y2: y2 + dy, color: *color, w: *w },
            Op::Image { idx, x, y, w, h } => Op::Image { idx: *idx, x: x + dx, y: y + dy, w: *w, h: *h },
        }
    }
}

/// One unbreakable piece of vertical flow: a text line, an image, a table row...
#[derive(Clone)]
struct Atom {
    h: f32,
    ops: Vec<Op>,
    /// a space: dropped at the top of a page
    gap: bool,
    page_break: bool,
    /// table rows to repeat if this atom starts a new page (table headers)
    repeat: Option<std::rc::Rc<Vec<Atom>>>,
}
impl Atom {
    fn gap(h: f32) -> Atom { Atom { h, ops: vec![], gap: true, page_break: false, repeat: None } }
}

// ---------------------------------------------------------------- fonts and shaping

struct FontInfo<'a> {
    face: rustybuzz::Face<'a>,
    upem: f32,
}

struct Ctx<'a> {
    files: &'a [Vec<u8>],
    fonts: Vec<Option<FontInfo<'a>>>,
    /// font id -> original gid -> text it stands for
    used: BTreeMap<usize, BTreeMap<u16, String>>,
    images: Vec<ImageObj>,
    regular: Vec<usize>,
    bold: Vec<usize>,
    base_size: f32,
    base_lh: f32,
    base_color: Rgb,
}

struct ImageObj {
    w: u32,
    h: u32,
    data: Vec<u8>,
    filter: Filter,
    gray: bool,
    mask: Option<Vec<u8>>,
}

#[derive(Clone, Copy)]
struct Style {
    bold: bool,
    size: f32,
    color: Rgb,
}

/// A shaped run of glyphs in one font and style.
#[derive(Clone)]
struct Shaped {
    font: usize,
    style: Style,
    /// (gid, x_advance, x_offset, y_offset) in pt
    glyphs: Vec<(u16, f32, f32, f32)>,
    width: f32,
    /// ActualText spans: glyph range and the text it stands for
    spans: Vec<(usize, usize, String)>,
}

/// A breakable unit of a paragraph: the text up to a break opportunity.
struct Piece {
    runs: Vec<Shaped>,
    width: f32,
    /// holds a digit: never cut between clusters (a dose cut as "72." / "89" reads as two numbers)
    digit: bool,
    /// width of trailing spaces (not counted at the end of a line)
    trail: f32,
    hard: bool,
}

fn parse_color(s: &str) -> Rgb {
    let h = s.trim().trim_start_matches('#');
    let v = |i: usize, n: usize| u8::from_str_radix(&h[i..i + n], 16).unwrap_or(0) as f32 / if n == 1 { 15.0 } else { 255.0 };
    match h.len() {
        3 => [v(0, 1), v(1, 1), v(2, 1)],
        6 => [v(0, 2), v(2, 2), v(4, 2)],
        _ => [0.0, 0.0, 0.0],
    }
}

fn is_joiner(c: char) -> bool {
    matches!(c, '\u{200C}' | '\u{200D}' | '\u{FE00}'..='\u{FE0F}' | '\u{0300}'..='\u{036F}')
}

impl<'a> Ctx<'a> {
    fn font(&self, id: usize) -> &FontInfo<'a> { self.fonts[id].as_ref().expect("checked") }

    fn pick(&self, list: &[usize], c: char, prev: Option<usize>) -> Result<usize, PdfError> {
        if c == '\n' || c == '\r' || c == '\t' || is_joiner(c) {
            if let Some(p) = prev { return Ok(p); }
        }
        for &id in list {
            if self.font(id).face.glyph_index(c).is_some() { return Ok(id); }
        }
        if c.is_whitespace() || c.is_control() || is_joiner(c) { return Ok(prev.unwrap_or(list[0])); }
        Err(PdfError::MissingGlyph(c))
    }

    fn shape(&mut self, text: &str, font: usize, style: Style) -> Shaped {
        let mut buf = rustybuzz::UnicodeBuffer::new();
        buf.push_str(text);
        buf.guess_segment_properties();
        let fi = self.font(font);
        let scale = style.size / fi.upem;
        let out = rustybuzz::shape(&fi.face, &[], buf);
        let infos = out.glyph_infos();
        let pos = out.glyph_positions();
        let mut starts: Vec<usize> = infos.iter().map(|g| g.cluster as usize).collect();
        starts.sort_unstable();
        starts.dedup();
        let mut glyphs = Vec::with_capacity(infos.len());
        let mut width = 0.0;
        for (g, p) in infos.iter().zip(pos.iter()) {
            let adv = p.x_advance as f32 * scale;
            glyphs.push((g.glyph_id as u16, adv, p.x_offset as f32 * scale, p.y_offset as f32 * scale));
            width += adv;
        }
        // Text for copy and search. Each glyph stands for the characters the font's own cmap maps to it; the
        // characters of a cluster that no glyph claims (a conjunct, a ligature) go to the glyph that claimed none.
        // A cluster drawn with several glyphs, or in an order other than the text's (a Devanagari i-matra sits
        // before its consonant), also gets an ActualText span with the cluster's text.
        let mut spans = vec![];
        let mut texts: Vec<String> = vec![String::new(); infos.len()];
        let mut i = 0;
        while i < infos.len() {
            let cl = infos[i].cluster;
            let mut j = i;
            while j < infos.len() && infos[j].cluster == cl { j += 1; }
            let cs = cl as usize;
            let ce = starts.iter().find(|&&s| s > cs).copied().unwrap_or(text.len());
            let ctext = text.get(cs..ce).unwrap_or("");
            let mut left: Vec<char> = ctext.chars().collect();
            for k in i..j {
                let gid = infos[k].glyph_id as u16;
                if let Some(pos) = left.iter().position(|&c| fi.face.glyph_index(c).map(|g| g.0) == Some(gid)) {
                    texts[k].push(left.remove(pos));
                }
            }
            if !left.is_empty() {
                let k = (i..j).find(|&k| texts[k].is_empty()).unwrap_or(i);
                texts[k].extend(left.drain(..));
            }
            let joined: String = texts[i..j].concat();
            if (j - i > 1 || joined != ctext) && !ctext.trim().is_empty() {
                spans.push((i, j, ctext.to_string()));
            }
            i = j;
        }
        let used = self.used.entry(font).or_default();
        for (k, t) in texts.into_iter().enumerate() {
            let e = used.entry(glyphs[k].0).or_default();
            if e.is_empty() && !t.trim().is_empty() { *e = t; }
        }
        Shaped { font, style, glyphs, width, spans }
    }

    /// Shape a paragraph into breakable pieces.
    fn pieces(&mut self, runs: &[(String, Style)]) -> Result<Vec<Piece>, PdfError> {
        let mut full = String::new();
        let mut spans: Vec<(usize, usize, Style)> = vec![];
        for (s, st) in runs {
            let a = full.len();
            full.push_str(s);
            spans.push((a, full.len(), *st));
        }
        let mut out = vec![];
        let mut start = 0;
        let mut breaks: Vec<(usize, bool)> = unicode_linebreak::linebreaks(&full)
            .map(|(i, o)| (i, matches!(o, unicode_linebreak::BreakOpportunity::Mandatory)))
            .collect();
        if breaks.last().map(|b| b.0) != Some(full.len()) { breaks.push((full.len(), false)); }
        for (end, hard) in breaks {
            if end <= start { continue; }
            let seg = &full[start..end];
            // trailing whitespace (and the newline of a hard break) does not take part in the line width
            let body_len = seg.trim_end().len();
            let mut piece = Piece { runs: vec![], width: 0.0, trail: 0.0, hard: hard && end < full.len() || seg.ends_with('\n'), digit: seg.chars().any(|c| c.is_numeric()) };
            for part in 0..2 {
                let (a, b) = if part == 0 { (start, start + body_len) } else { (start + body_len, end) };
                if a >= b { continue; }
                // split by style span, then by font
                for &(sa, sb, st) in &spans {
                    let (x, y) = (a.max(sa), b.min(sb));
                    if x >= y { continue; }
                    let list = if st.bold && !self.bold.is_empty() { self.bold.clone() } else { self.regular.clone() };
                    let text = &full[x..y];
                    let text = if part == 1 { text.replace(['\n', '\r'], "") } else { text.to_string() };
                    if text.is_empty() { continue; }
                    let mut cur: Option<usize> = None;
                    let mut acc = String::new();
                    for c in text.chars() {
                        let f = self.pick(&list, c, cur)?;
                        if Some(f) != cur && !acc.is_empty() {
                            let sh = self.shape(&acc, cur.unwrap(), st);
                            if part == 0 { piece.width += sh.width } else { piece.trail += sh.width }
                            piece.runs.push(sh);
                            acc.clear();
                        }
                        cur = Some(f);
                        acc.push(c);
                    }
                    if !acc.is_empty() {
                        let sh = self.shape(&acc, cur.unwrap(), st);
                        if part == 0 { piece.width += sh.width } else { piece.trail += sh.width }
                        piece.runs.push(sh);
                    }
                }
            }
            out.push(piece);
            start = end;
        }
        Ok(out)
    }
}

// ---------------------------------------------------------------- layout

fn runs_of(t: &TextB, ctx: &Ctx, inherit: Option<f32>) -> Vec<(String, Style)> {
    let size = t.size.or(inherit).unwrap_or(ctx.base_size);
    let color = t.color.as_deref().map(parse_color).unwrap_or(ctx.base_color);
    let mut v = vec![];
    if let Some(s) = &t.text { v.push((s.clone(), Style { bold: t.b, size, color })); }
    for r in &t.runs {
        v.push((r.s.clone(), Style {
            bold: r.b.unwrap_or(t.b),
            size: r.size.unwrap_or(size),
            color: r.color.as_deref().map(parse_color).unwrap_or(color),
        }));
    }
    v
}

/// Lay out a paragraph into line atoms at width `width`.
fn text_atoms(t: &TextB, ctx: &mut Ctx, width: f32, inherit: Option<f32>) -> Result<Vec<Atom>, PdfError> {
    let runs = runs_of(t, ctx, inherit);
    let lh = t.lh.unwrap_or(ctx.base_lh);
    let pieces = ctx.pieces(&runs)?;
    let avail = (width - t.indent).max(1.0);
    let mut lines: Vec<Vec<Shaped>> = vec![];
    let mut widths: Vec<f32> = vec![];
    let mut cur: Vec<Shaped> = vec![];
    let mut cur_w = 0.0f32;
    let mut pending_trail = 0.0f32;
    let mut pending_runs: Vec<Shaped> = vec![];
    for p in pieces {
        let need = cur_w + pending_trail + p.width;
        if !cur.is_empty() && need > avail + 0.01 {
            lines.push(std::mem::take(&mut cur));
            widths.push(cur_w);
            cur_w = 0.0;
            pending_trail = 0.0;
            pending_runs.clear();
        }
        // a piece wider than a whole line: cut it between clusters, unless it holds a number (then it runs past the
        // edge, as it does in the phone's own rendering)
        if cur.is_empty() && p.width > avail && !p.digit {
            let mut line: Vec<Shaped> = vec![];
            let mut w = 0.0;
            for r in p.runs.iter() {
                let mut part = Shaped { font: r.font, style: r.style, glyphs: vec![], width: 0.0, spans: vec![] };
                for &g in &r.glyphs {
                    if w + g.1 > avail && w > 0.0 {
                        if !part.glyphs.is_empty() { line.push(part.clone()); }
                        lines.push(std::mem::take(&mut line));
                        widths.push(w);
                        w = 0.0;
                        part = Shaped { font: r.font, style: r.style, glyphs: vec![], width: 0.0, spans: vec![] };
                    }
                    part.glyphs.push(g);
                    part.width += g.1;
                    w += g.1;
                }
                if !part.glyphs.is_empty() { line.push(part); }
            }
            cur = line;
            cur_w = w;
            if p.hard { lines.push(std::mem::take(&mut cur)); widths.push(cur_w); cur_w = 0.0; }
            continue;
        }
        cur.extend(pending_runs.drain(..));
        cur_w += pending_trail;
        let n_body = p.runs.len();
        let _ = n_body;
        // body runs go on the line now; trailing-space runs wait until something follows them
        let body_w = p.width;
        let mut body = vec![];
        let mut trail_runs = vec![];
        let mut acc = 0.0;
        for r in p.runs {
            if acc + 0.001 < body_w { acc += r.width; body.push(r); } else { trail_runs.push(r); }
        }
        cur.extend(body);
        cur_w += body_w;
        pending_trail = p.trail;
        pending_runs = trail_runs;
        if p.hard {
            lines.push(std::mem::take(&mut cur));
            widths.push(cur_w);
            cur_w = 0.0;
            pending_trail = 0.0;
            pending_runs.clear();
        }
    }
    if !cur.is_empty() { lines.push(cur); widths.push(cur_w); }
    if lines.is_empty() {
        lines.push(vec![]);
        widths.push(0.0);
    }
    let mut atoms = vec![];
    if t.before > 0.0 { atoms.push(Atom::gap(t.before)); }
    let base = runs.first().map(|r| r.1.size).unwrap_or(ctx.base_size);
    for (line, w) in lines.into_iter().zip(widths) {
        let max = line.iter().map(|r| r.style.size).fold(base, f32::max);
        let h = max * lh;
        let baseline = (h - max) / 2.0 + max * 0.8;
        let x0 = t.indent + match t.align.as_deref() {
            Some("center") => (avail - w) / 2.0,
            Some("right") => avail - w,
            _ => 0.0,
        };
        let mut ops = vec![];
        let mut x = x0;
        for r in line {
            let mut gl = Vec::with_capacity(r.glyphs.len());
            for (gid, adv, xo, yo) in r.glyphs {
                gl.push(Glyph { gid, x: x + xo, y: baseline - yo });
                x += adv;
            }
            ops.push(Op::Glyphs { font: r.font, size: r.style.size, color: r.style.color, glyphs: gl, spans: r.spans });
        }
        atoms.push(Atom { h, ops, gap: false, page_break: false, repeat: None });
    }
    if t.after > 0.0 { atoms.push(Atom::gap(t.after)); }
    Ok(atoms)
}

fn decode_image(data: &str) -> Result<ImageObj, PdfError> {
    let raw = base64::engine::general_purpose::STANDARD
        .decode(data.trim().trim_start_matches("data:image/png;base64,").trim_start_matches("data:image/jpeg;base64,"))
        .map_err(|e| PdfError::Image(e.to_string()))?;
    if raw.starts_with(&[0xFF, 0xD8]) {
        // JPEG: find the frame header for size and components
        let mut i = 2;
        while i + 9 < raw.len() {
            if raw[i] != 0xFF { i += 1; continue; }
            let m = raw[i + 1];
            let len = ((raw[i + 2] as usize) << 8) | raw[i + 3] as usize;
            if matches!(m, 0xC0 | 0xC1 | 0xC2) {
                let h = ((raw[i + 5] as u32) << 8) | raw[i + 6] as u32;
                let w = ((raw[i + 7] as u32) << 8) | raw[i + 8] as u32;
                let comps = raw[i + 9];
                if comps != 1 && comps != 3 { return Err(PdfError::Image("cmyk jpeg".into())); }
                return Ok(ImageObj { w, h, data: raw, filter: Filter::DctDecode, gray: comps == 1, mask: None });
            }
            i += 2 + len;
        }
        return Err(PdfError::Image("jpeg without frame".into()));
    }
    let mut dec = png::Decoder::new(std::io::Cursor::new(&raw));
    dec.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = dec.read_info().map_err(|e| PdfError::Image(e.to_string()))?;
    let mut buf = vec![0; reader.output_buffer_size()];
    let info = reader.next_frame(&mut buf).map_err(|e| PdfError::Image(e.to_string()))?;
    let px = &buf[..info.buffer_size()];
    let (w, h) = (info.width, info.height);
    let n = (w * h) as usize;
    let (mut rgb, mut alpha, mut gray) = (Vec::with_capacity(n * 3), vec![], false);
    match info.color_type {
        png::ColorType::Rgb => rgb.extend_from_slice(px),
        png::ColorType::Rgba => {
            alpha.reserve(n);
            for c in px.chunks_exact(4) { rgb.extend_from_slice(&c[..3]); alpha.push(c[3]); }
        }
        png::ColorType::Grayscale => { gray = true; rgb.extend_from_slice(px); }
        png::ColorType::GrayscaleAlpha => {
            gray = true;
            for c in px.chunks_exact(2) { rgb.push(c[0]); alpha.push(c[1]); }
        }
        png::ColorType::Indexed => return Err(PdfError::Image("indexed png not expanded".into())),
    }
    let mask = if alpha.iter().any(|&a| a != 255) { Some(compress_to_vec_zlib(&alpha, 6)) } else { None };
    Ok(ImageObj { w, h, data: compress_to_vec_zlib(&rgb, 6), filter: Filter::FlateDecode, gray, mask })
}

fn image_atom(b: &ImageB, ctx: &mut Ctx, width: f32) -> Result<Vec<Atom>, PdfError> {
    let img = decode_image(&b.data)?;
    let w = b.w.min(width);
    let h = b.h.map(|h| h * w / b.w).unwrap_or(w * img.h as f32 / img.w.max(1) as f32);
    let x = match b.align.as_deref() { Some("center") => (width - w) / 2.0, Some("right") => width - w, _ => 0.0 };
    ctx.images.push(img);
    let idx = ctx.images.len() - 1;
    let mut v = vec![];
    if b.before > 0.0 { v.push(Atom::gap(b.before)); }
    v.push(Atom { h, ops: vec![Op::Image { idx, x, y: 0.0, w, h }], gap: false, page_break: false, repeat: None });
    if b.after > 0.0 { v.push(Atom::gap(b.after)); }
    Ok(v)
}

/// Stack atoms with no page breaks (for table cells).
fn stack(atoms: Vec<Atom>) -> (f32, Vec<Op>) {
    let mut y = 0.0;
    let mut ops = vec![];
    for a in atoms {
        for o in a.ops { ops.push(o.shifted(0.0, y)); }
        y += a.h;
    }
    (y, ops)
}

fn table_atoms(t: &TableB, ctx: &mut Ctx, full: f32) -> Result<Vec<Atom>, PdfError> {
    let width = t.w.map(|w| w.clamp(1.0, full)).unwrap_or(full);
    let ox = match t.align.as_deref() { Some("center") => (full - width) / 2.0, Some("right") => full - width, _ => 0.0 };
    let total: f32 = t.cols.iter().sum::<f32>().max(0.0001);
    let cw: Vec<f32> = t.cols.iter().map(|c| c / total * width).collect();
    let bc = t.border_color.as_deref().map(parse_color).unwrap_or([0.78, 0.8, 0.83]);
    let mut rows = vec![];
    for row in &t.rows {
        let mut col = 0;
        let mut cells = vec![];
        let mut hmax: f32 = 0.0;
        for c in &row.cells {
            let span = c.span.max(1).min(cw.len().saturating_sub(col).max(1));
            let x = ox + cw[..col.min(cw.len())].iter().sum::<f32>();
            let w = cw[col.min(cw.len())..(col + span).min(cw.len())].iter().sum::<f32>();
            let inner = (w - 2.0 * t.pad).max(1.0);
            let mut atoms = vec![];
            if c.text.is_some() || !c.runs.is_empty() {
                let tb = TextB { text: c.text.clone(), runs: c.runs.clone(), b: c.b, align: c.align.clone(), color: c.color.clone(), ..Default::default() };
                atoms.extend(text_atoms(&tb, ctx, inner, t.size)?);
            }
            for b in &c.blocks { atoms.extend(block_atoms(b, ctx, inner, t.size)?); }
            let (h, ops) = stack(atoms);
            hmax = hmax.max(h);
            cells.push((x, w, ops, c.fill.clone().or(row.fill.clone())));
            col += span;
        }
        let h = hmax + 2.0 * t.pad;
        let mut ops = vec![];
        for (x, w, _, fill) in &cells {
            if let Some(f) = fill { ops.push(Op::Rect { x: *x, y: 0.0, w: *w, h, fill: Some(parse_color(f)), stroke: None }); }
        }
        if t.border > 0.0 {
            for (x, w, _, _) in &cells {
                ops.push(Op::Rect { x: *x, y: 0.0, w: *w, h, fill: None, stroke: Some((bc, t.border)) });
            }
        }
        for (x, _, cops, _) in cells {
            for o in cops { ops.push(o.shifted(x + t.pad, t.pad)); }
        }
        rows.push(Atom { h, ops, gap: false, page_break: false, repeat: None });
    }
    let head = std::rc::Rc::new(rows.iter().take(t.header).cloned().collect::<Vec<_>>());
    let mut v = vec![];
    if t.before > 0.0 { v.push(Atom::gap(t.before)); }
    for (i, mut r) in rows.into_iter().enumerate() {
        if i >= t.header && !head.is_empty() { r.repeat = Some(head.clone()); }
        v.push(r);
    }
    if t.after > 0.0 { v.push(Atom::gap(t.after)); }
    Ok(v)
}

fn block_atoms(b: &Block, ctx: &mut Ctx, width: f32, inherit: Option<f32>) -> Result<Vec<Atom>, PdfError> {
    match b {
        Block::Text(t) => text_atoms(t, ctx, width, inherit),
        Block::Table(t) => table_atoms(t, ctx, width),
        Block::Image(i) => image_atom(i, ctx, width),
        Block::Rule(r) => {
            let c = r.color.as_deref().map(parse_color).unwrap_or([0.78, 0.8, 0.83]);
            let mut v = vec![];
            if r.before > 0.0 { v.push(Atom::gap(r.before)); }
            v.push(Atom { h: r.w, ops: vec![Op::Line { x1: 0.0, y1: r.w / 2.0, x2: width, y2: r.w / 2.0, color: c, w: r.w }], gap: false, page_break: false, repeat: None });
            if r.after > 0.0 { v.push(Atom::gap(r.after)); }
            Ok(v)
        }
        Block::Space { h } => Ok(vec![Atom::gap(*h)]),
        Block::Pagebreak {} => Ok(vec![Atom { h: 0.0, ops: vec![], gap: false, page_break: true, repeat: None }]),
    }
}

fn paginate(atoms: Vec<Atom>, top: f32, bottom: f32, left: f32) -> Vec<Vec<Op>> {
    let mut pages: Vec<Vec<Op>> = vec![vec![]];
    let mut y = top;
    let mut empty = true;
    for a in atoms {
        if a.page_break {
            if !empty { pages.push(vec![]); y = top; empty = true; }
            continue;
        }
        if a.gap && empty { continue; }
        if y + a.h > bottom && !empty {
            pages.push(vec![]);
            y = top;
            empty = true;
            if a.gap { continue; }
            if let Some(head) = &a.repeat {
                for hrow in head.iter() {
                    for o in &hrow.ops { pages.last_mut().unwrap().push(o.shifted(left, y)); }
                    y += hrow.h;
                }
            }
        }
        for o in &a.ops { pages.last_mut().unwrap().push(o.shifted(left, y)); }
        y += a.h;
        if !a.gap { empty = false; }
    }
    pages
}

// ---------------------------------------------------------------- PDF output

fn font_name(i: usize) -> Vec<u8> { format!("F{i}").into_bytes() }

/// Make a PDF from a document (JSON) and the registered font files.
pub fn make_pdf(json: &str, font_files: &[Vec<u8>]) -> Result<Vec<u8>, PdfError> {
    let doc: Doc = serde_json::from_str(json).map_err(|e| PdfError::Json(e.to_string()))?;
    let mut fonts: Vec<Option<FontInfo>> = Vec::with_capacity(font_files.len());
    for f in font_files {
        fonts.push(rustybuzz::Face::from_slice(f, 0).map(|face| FontInfo { upem: face.units_per_em() as f32, face }));
    }
    for &id in doc.fonts.regular.iter().chain(doc.fonts.bold.iter()) {
        if fonts.get(id).map(|f| f.is_none()).unwrap_or(true) { return Err(PdfError::NoFont(id)); }
    }
    if doc.fonts.regular.is_empty() { return Err(PdfError::NoFont(usize::MAX)); }
    let mut ctx = Ctx {
        files: font_files,
        fonts, used: BTreeMap::new(), images: vec![], regular: doc.fonts.regular.clone(), bold: doc.fonts.bold.clone(),
        base_size: doc.size, base_lh: doc.lh, base_color: parse_color(&doc.color),
    };
    let [mt, mr, mb, ml] = doc.margin;
    let width = doc.w - ml - mr;
    let mut atoms = vec![];
    for b in &doc.blocks { atoms.extend(block_atoms(b, &mut ctx, width, None)?); }
    let mut stamp = vec![];
    for b in &doc.stamp { stamp.extend(block_atoms(b, &mut ctx, width, None)?); }
    let (sh, sops) = stack(stamp);
    let bottom = if sh > 0.0 { doc.h - mb - sh - 6.0 } else { doc.h - mb };
    let body = bottom - mt;
    if body < 60.0 { return Err(PdfError::TooTall(sh)); }
    if let Some(a) = atoms.iter().find(|a| a.h > body + 0.5) { return Err(PdfError::TooTall(a.h)); }
    let mut pages = paginate(atoms, mt, bottom, ml);
    if sh > 0.0 {
        for page in pages.iter_mut() { for o in &sops { page.push(o.shifted(ml, doc.h - mb - sh)); } }
    }
    if let Some(f) = &doc.footer {
        let n = pages.len();
        for (i, page) in pages.iter_mut().enumerate() {
            let text = f.text.replace("{p}", &(i + 1).to_string()).replace("{n}", &n.to_string());
            let tb = TextB { text: Some(text), size: Some(f.size.unwrap_or(8.0)), color: f.color.clone(), align: f.align.clone(), lh: Some(1.2), ..Default::default() };
            let (h, ops) = stack(text_atoms(&tb, &mut ctx, width, None)?);
            let y = doc.h - mb + (mb - h) / 2.0;
            for o in ops { page.push(o.shifted(ml, y)); }
        }
    }
    Ok(write_pdf(&doc, &ctx, pages))
}

fn write_pdf(doc: &Doc, ctx: &Ctx, pages: Vec<Vec<Op>>) -> Vec<u8> {
    let mut pdf = Pdf::new();
    let mut next = 1;
    let mut alloc = || { let r = Ref::new(next); next += 1; r };
    let catalog = alloc();
    let tree = alloc();
    let info = alloc();

    // fonts: subset each used font; content uses the new glyph ids
    struct Emb { type0: Ref, remap: subsetter::GlyphRemapper }
    let mut emb: HashMap<usize, Emb> = HashMap::new();
    let mut font_objs = vec![];
    for (&id, glyphs) in &ctx.used {
        let mut remap = subsetter::GlyphRemapper::new();
        for &g in glyphs.keys() { remap.remap(g); }
        let (t0, cid, desc, file, cmap) = (alloc(), alloc(), alloc(), alloc(), alloc());
        font_objs.push((id, t0, cid, desc, file, cmap));
        emb.insert(id, Emb { type0: t0, remap });
    }
    for (id, t0, cid, desc, file, cmap_ref) in font_objs {
        let fi = ctx.font(id);
        let e = &emb[&id];
        let data: &[u8] = &ctx.files[id];
        let sub = subsetter::subset(data, 0, &e.remap).unwrap_or_else(|_| data.to_vec());
        let name = format!("SMDAA{}+F{}", (b'A' + (id % 26) as u8) as char, id);
        let base = Name(name.as_bytes());
        pdf.type0_font(t0).base_font(base).encoding_predefined(Name(b"Identity-H")).descendant_font(cid).to_unicode(cmap_ref);
        let scale = 1000.0 / fi.upem;
        let mut c = pdf.cid_font(cid);
        c.subtype(CidFontType::Type2).base_font(base)
            .system_info(SystemInfo { registry: Str(b"Adobe"), ordering: Str(b"Identity"), supplement: 0 })
            .font_descriptor(desc).default_width(0.0).cid_to_gid_map_predefined(Name(b"Identity"));
        {
            let mut widths: Vec<(u16, f32)> = ctx.used[&id].keys()
                .map(|&g| (e.remap.get(g).unwrap_or(0), fi.face.glyph_hor_advance(ttf_parser::GlyphId(g)).unwrap_or(0) as f32 * scale))
                .collect();
            widths.sort_by_key(|w| w.0);
            let mut w = c.widths();
            for (g, adv) in widths { w.consecutive(g, [adv]); }
        }
        c.finish();
        let bb = fi.face.global_bounding_box();
        let mut flags = FontFlags::SYMBOLIC;
        if fi.face.is_italic() { flags |= FontFlags::ITALIC; }
        pdf.font_descriptor(desc).name(base).flags(flags)
            .bbox(Rect::new(bb.x_min as f32 * scale, bb.y_min as f32 * scale, bb.x_max as f32 * scale, bb.y_max as f32 * scale))
            .italic_angle(fi.face.italic_angle())
            .ascent(fi.face.ascender() as f32 * scale).descent(fi.face.descender() as f32 * scale)
            .cap_height(fi.face.capital_height().unwrap_or(fi.face.ascender()) as f32 * scale)
            .stem_v(80.0).font_file2(file);
        let packed = compress_to_vec_zlib(&sub, 6);
        pdf.stream(file, &packed).filter(Filter::FlateDecode).pair(Name(b"Length1"), sub.len() as i32);
        let mut cm = UnicodeCmap::new(Name(b"Custom"), SystemInfo { registry: Str(b"Adobe"), ordering: Str(b"UCS"), supplement: 0 });
        for (&g, text) in &ctx.used[&id] {
            if text.is_empty() { continue; }
            if let Some(n) = e.remap.get(g) { cm.pair_with_multiple(n, text.chars()); }
        }
        pdf.cmap(cmap_ref, &cm.finish());
    }

    // images
    let mut img_refs = vec![];
    for img in &ctx.images {
        let r = alloc();
        let m = img.mask.as_ref().map(|_| alloc());
        let mut x = pdf.image_xobject(r, &img.data);
        x.filter(img.filter);
        x.width(img.w as i32).height(img.h as i32).bits_per_component(8);
        if img.gray { x.color_space().device_gray(); } else { x.color_space().device_rgb(); }
        if let Some(m) = m { x.s_mask(m); }
        x.finish();
        if let (Some(m), Some(md)) = (m, &img.mask) {
            let mut s = pdf.image_xobject(m, md);
            s.filter(Filter::FlateDecode);
            s.width(img.w as i32).height(img.h as i32).bits_per_component(8);
            s.color_space().device_gray();
        }
        img_refs.push(r);
    }

    let page_refs: Vec<(Ref, Ref)> = pages.iter().map(|_| (alloc(), alloc())).collect();
    pdf.catalog(catalog).pages(tree);
    pdf.pages(tree).kids(page_refs.iter().map(|p| p.0)).count(pages.len() as i32);
    {
        let mut di = pdf.document_info(info);
        if !doc.title.is_empty() { di.title(TextStr(&doc.title)); }
        di.producer(TextStr("StewardMD"));
    }
    let h = doc.h;
    for (ops, (pr, cr)) in pages.iter().zip(page_refs.iter()) {
        let mut c = Content::new();
        let mut used_fonts = vec![];
        let mut used_imgs = vec![];
        for op in ops {
            match op {
                Op::Rect { x, y, w, h: rh, fill, stroke } => {
                    c.save_state();
                    if let Some(f) = fill { c.set_fill_rgb(f[0], f[1], f[2]); c.rect(*x, h - y - rh, *w, *rh); c.fill_nonzero(); }
                    if let Some((s, lw)) = stroke { c.set_stroke_rgb(s[0], s[1], s[2]); c.set_line_width(*lw); c.rect(*x, h - y - rh, *w, *rh); c.stroke(); }
                    c.restore_state();
                }
                Op::Line { x1, y1, x2, y2, color, w } => {
                    c.save_state();
                    c.set_stroke_rgb(color[0], color[1], color[2]).set_line_width(*w);
                    c.move_to(*x1, h - y1).line_to(*x2, h - y2).stroke();
                    c.restore_state();
                }
                Op::Image { idx, x, y, w, h: ih } => {
                    let name = format!("Im{idx}");
                    c.save_state();
                    c.transform([*w, 0.0, 0.0, *ih, *x, h - y - ih]);
                    c.x_object(Name(name.as_bytes()));
                    c.restore_state();
                    if !used_imgs.contains(idx) { used_imgs.push(*idx); }
                }
                Op::Glyphs { font, size, color, glyphs, spans } => {
                    let e = &emb[font];
                    let fname = font_name(*font);
                    c.begin_text();
                    c.set_font(Name(&fname), *size);
                    c.set_fill_rgb(color[0], color[1], color[2]);
                    let mut si = 0;
                    for (k, g) in glyphs.iter().enumerate() {
                        if si < spans.len() && spans[si].0 == k {
                            c.begin_marked_content_with_properties(Name(b"Span")).properties().actual_text(TextStr(&spans[si].2));
                        }
                        let n = e.remap.get(g.gid).unwrap_or(0);
                        c.set_text_matrix([1.0, 0.0, 0.0, 1.0, g.x, h - g.y]);
                        c.show(Str(&n.to_be_bytes()));
                        if si < spans.len() && spans[si].1 == k + 1 { c.end_marked_content(); si += 1; }
                    }
                    c.end_text();
                    if !used_fonts.contains(font) { used_fonts.push(*font); }
                }
            }
        }
        let body = compress_to_vec_zlib(&c.finish(), 6);
        pdf.stream(*cr, &body).filter(Filter::FlateDecode);
        let mut p = pdf.page(*pr);
        p.media_box(Rect::new(0.0, 0.0, doc.w, doc.h)).parent(tree).contents(*cr);
        let mut res = p.resources();
        {
            let mut fd = res.fonts();
            for f in &used_fonts { let n = font_name(*f); fd.pair(Name(&n), emb[f].type0); }
        }
        {
            let mut xd = res.x_objects();
            for i in &used_imgs { let n = format!("Im{i}"); xd.pair(Name(n.as_bytes()), img_refs[*i]); }
        }
    }
    pdf.finish()
}

/// JSON in, PDF bytes or an error code out (for the WASM and test front ends).
pub fn run(json: &str, fonts: &[Vec<u8>]) -> Result<Vec<u8>, String> {
    make_pdf(json, fonts).map_err(|e| e.code())
}
