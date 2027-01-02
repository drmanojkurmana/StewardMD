pub mod ffi;

use serde::de::{self, SeqAccess, Visitor};
use serde::ser::SerializeSeq;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;
use std::collections::BTreeMap;
use std::f64::consts::PI;
use std::fmt;

/// A normalized page point `[x, y]` or `[x, y, pressure]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pt {
    pub x: f64,
    pub y: f64,
    pub p: Option<f64>,
    pub has_p: bool,
}

impl Pt {
    pub fn new(x: f64, y: f64, p: Option<f64>) -> Self {
        Self {
            x,
            y,
            p,
            has_p: true,
        }
    }
}

impl Serialize for Pt {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let len = if self.has_p { 3 } else { 2 };
        let mut seq = serializer.serialize_seq(Some(len))?;
        seq.serialize_element(&self.x)?;
        seq.serialize_element(&self.y)?;
        if self.has_p {
            seq.serialize_element(&self.p)?;
        }
        seq.end()
    }
}

struct PtVisitor;

impl<'de> Visitor<'de> for PtVisitor {
    type Value = Pt;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a 2- or 3-element array [x, y, pressure?]")
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Self::Value, A::Error> {
        let x: f64 = seq
            .next_element()?
            .ok_or_else(|| de::Error::invalid_length(0, &self))?;
        let y: f64 = seq
            .next_element()?
            .ok_or_else(|| de::Error::invalid_length(1, &self))?;
        let (p, has_p) = match seq.next_element::<Option<f64>>()? {
            Some(v) => (v, true),
            None => (None, false),
        };
        while seq.next_element::<de::IgnoredAny>()?.is_some() {}
        Ok(Pt { x, y, p, has_p })
    }
}

impl<'de> Deserialize<'de> for Pt {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_seq(PtVisitor)
    }
}

/// Stored stroke format: `{id,doc,page,tool,color,w,pts,gone,t}` plus optional style fields,
/// preserving any unknown fields via `extra`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Stroke {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub doc: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub page: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub w: Option<f64>,
    #[serde(default)]
    pub pts: Vec<Pt>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gone: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub t: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sens: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tip: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snap: Option<String>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct StrokeOpts {
    #[serde(default)]
    pub style: Option<String>,
    #[serde(default)]
    pub sens: Option<f64>,
    #[serde(default)]
    pub tip: Option<f64>,
    #[serde(default)]
    pub w: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RecognizedShape {
    pub kind: String,
    pub pts: Vec<Pt>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
pub enum EraserTarget {
    Circle([f64; 2]),
    Segment([[f64; 2]; 2]),
}

#[inline]
pub fn clamp(v: f64, a: f64, b: f64) -> f64 {
    if v < a {
        a
    } else if v > b {
        b
    } else {
        v
    }
}

#[inline]
fn js_round(x: f64) -> f64 {
    if x.is_nan() || x.is_infinite() || x.abs() >= 4_503_599_627_370_496.0 {
        return x;
    }
    let fl = x.floor();
    let r = if x - fl >= 0.5 { fl + 1.0 } else { fl };
    if r == 0.0 {
        0.0
    } else {
        r
    }
}

#[inline]
pub fn r4(n: f64) -> f64 {
    let v = js_round(n * 10000.0) / 10000.0;
    if v == 0.0 {
        0.0
    } else {
        v
    }
}

pub fn width_factor(pressure: Option<f64>, sens: Option<f64>) -> f64 {
    let p = match pressure {
        Some(v) if !v.is_nan() => clamp(v, 0.0, 1.0),
        _ => 0.5,
    };
    let s = clamp(sens.unwrap_or(0.5), 0.0, 1.0);
    f64::max(0.08, 1.0 + s * (p - 0.5) * 2.0)
}

pub fn eff_pressure(pressure: Option<f64>, sens: Option<f64>) -> f64 {
    let p = match pressure {
        Some(v) if !v.is_nan() => clamp(v, 0.0, 1.0),
        _ => 0.5,
    };
    let s = clamp(sens.unwrap_or(0.5), 0.0, 1.0);
    0.5 + (p - 0.5) * s
}

pub fn point_scale(style: Option<&str>, ep: f64, t: f64, tip: Option<f64>) -> f64 {
    if style == Some("ball") {
        return 0.55 + 0.45 * (0.5 + ep * 0.6);
    }
    let end = t.min(1.0 - t);
    if style == Some("brush") {
        let taper = clamp(end * 6.0, 0.06, 1.0);
        return taper * (0.25 + 1.1 * ep);
    }
    let sharp = clamp(tip.unwrap_or(0.7), 0.0, 1.0);
    let taper = clamp(end * (3.0 + sharp * 9.0), 0.05 + (1.0 - sharp) * 0.3, 1.0);
    taper * (0.3 + 1.05 * ep)
}

pub fn stroke_widths(pts: &[Pt], opts: &StrokeOpts, w_px: f64) -> Vec<f64> {
    let n = pts.len();
    let mut out = Vec::with_capacity(n);
    let w_norm = match opts.w {
        Some(v) if v != 0.0 && !v.is_nan() => v,
        _ => 0.0032,
    };
    let style = match opts.style.as_deref() {
        Some(s) if !s.is_empty() => s,
        _ => "ball",
    };
    for (i, pt) in pts.iter().enumerate() {
        let t = if n <= 1 {
            0.5
        } else {
            i as f64 / (n - 1) as f64
        };
        let ep = eff_pressure(pt.p, opts.sens);
        let base = w_norm * w_px * width_factor(pt.p, opts.sens);
        let r = base * point_scale(Some(style), ep, t, opts.tip) * 0.5;
        out.push(r.max(0.15));
    }
    out
}

pub fn densify(pts: &[Pt], w_px: f64, h_px: f64, step: Option<f64>) -> Vec<Pt> {
    if pts.len() < 2 {
        return pts.to_vec();
    }
    let mut len = 0.0_f64;
    for i in 1..pts.len() {
        let dx = (pts[i].x - pts[i - 1].x) * w_px;
        let dy = (pts[i].y - pts[i - 1].y) * h_px;
        len += (dx * dx + dy * dy).sqrt();
    }
    let base_step = match step {
        Some(v) if v != 0.0 && !v.is_nan() => v,
        _ => 2.0,
    };
    let step_val = base_step.max(len / 4000.0);
    let mut out = Vec::with_capacity(pts.len());
    out.push(pts[0]);
    for i in 1..pts.len() {
        let a = pts[i - 1];
        let b = pts[i];
        let dx = (b.x - a.x) * w_px;
        let dy = (b.y - a.y) * h_px;
        let d = (dx * dx + dy * dy).sqrt();
        let k = if d > 0.0 && step_val > 0.0 {
            (d / step_val).floor() as usize
        } else {
            0
        };
        let pa = a.p.unwrap_or(0.5);
        let pb = b.p.unwrap_or(0.5);
        for j in 1..=k {
            let t = j as f64 / (k + 1) as f64;
            out.push(Pt {
                x: a.x + (b.x - a.x) * t,
                y: a.y + (b.y - a.y) * t,
                p: Some(pa + (pb - pa) * t),
                has_p: true,
            });
        }
        out.push(b);
    }
    out
}

fn smooth_poly(arr: Vec<[f64; 2]>) -> Vec<[f64; 2]> {
    let n = arr.len();
    if n < 3 {
        return arr;
    }
    let mut o = Vec::with_capacity(n);
    o.push(arr[0]);
    for j in 1..(n - 1) {
        o.push([
            (arr[j - 1][0] + arr[j][0] * 2.0 + arr[j + 1][0]) / 4.0,
            (arr[j - 1][1] + arr[j][1] * 2.0 + arr[j + 1][1]) / 4.0,
        ]);
    }
    o.push(arr[n - 1]);
    o
}

pub fn outline(pts: &[Pt], opts: &StrokeOpts, w_px: f64, h_px: f64) -> Vec<[f64; 2]> {
    if pts.is_empty() {
        return Vec::new();
    }
    let dpts = densify(pts, w_px, h_px, Some(2.0));
    let radii = stroke_widths(&dpts, opts, w_px);
    let n = dpts.len();
    if n == 1 {
        let r = radii[0];
        let cx = dpts[0].x * w_px;
        let cy = dpts[0].y * h_px;
        let mut dot = Vec::with_capacity(8);
        for i in 0..8 {
            let a = (i as f64 / 8.0) * PI * 2.0;
            dot.push([cx + a.cos() * r, cy + a.sin() * r]);
        }
        return dot;
    }
    let mut px = Vec::with_capacity(n);
    for p in &dpts {
        px.push([p.x * w_px, p.y * h_px]);
    }
    let mut left = Vec::with_capacity(n);
    let mut right = Vec::with_capacity(n);
    for i in 0..n {
        let a = px[i.saturating_sub(1)];
        let b = px[(i + 1).min(n - 1)];
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        let raw_len = (dx * dx + dy * dy).sqrt();
        let len = if raw_len == 0.0 { 1.0 } else { raw_len };
        let nx = -dy / len;
        let ny = dx / len;
        left.push([px[i][0] + nx * radii[i], px[i][1] + ny * radii[i]]);
        right.push([px[i][0] - nx * radii[i], px[i][1] - ny * radii[i]]);
    }
    let mut out = smooth_poly(left);
    let mut sr = smooth_poly(right);
    sr.reverse();
    out.extend(sr);
    out
}

pub fn recognize_shape(pts: &[Pt], w_px: f64, h_px: f64) -> Option<RecognizedShape> {
    if pts.len() < 3 {
        return None;
    }
    let mut px = Vec::with_capacity(pts.len());
    for p in pts {
        px.push([p.x * w_px, p.y * h_px]);
    }
    let mut len = 0.0_f64;
    for i in 1..px.len() {
        let dx = px[i][0] - px[i - 1][0];
        let dy = px[i][1] - px[i - 1][1];
        len += (dx * dx + dy * dy).sqrt();
    }
    if len < 18.0 {
        return None;
    }
    let mut minx = f64::INFINITY;
    let mut miny = f64::INFINITY;
    let mut maxx = f64::NEG_INFINITY;
    let mut maxy = f64::NEG_INFINITY;
    let mut pr = 0.0_f64;
    for (k, q) in px.iter().enumerate() {
        if q[0] < minx {
            minx = q[0];
        }
        if q[0] > maxx {
            maxx = q[0];
        }
        if q[1] < miny {
            miny = q[1];
        }
        if q[1] > maxy {
            maxy = q[1];
        }
        pr += pts[k].p.unwrap_or(0.5);
    }
    pr = r4(pr / pts.len() as f64);
    let bw = maxx - minx;
    let bh = maxy - miny;
    let raw_diag = (bw * bw + bh * bh).sqrt();
    let diag = if raw_diag == 0.0 { 1.0 } else { raw_diag };
    let a0 = px[0];
    let a1 = px[px.len() - 1];
    let gdx = a1[0] - a0[0];
    let gdy = a1[1] - a0[1];
    let gap = (gdx * gdx + gdy * gdy).sqrt();

    let to_rel = |x: f64, y: f64| Pt::new(r4(x / w_px), r4(y / h_px), Some(pr));
    let dense_pts = |list: &[[f64; 2]], closed: bool| -> Vec<Pt> {
        let n = list.len();
        let segs = if closed { n } else { n - 1 };
        let mut out = Vec::with_capacity(segs * 8 + 1);
        for j in 0..segs {
            let a = list[j];
            let b = list[(j + 1) % n];
            for k in 0..8 {
                let f = k as f64 / 8.0;
                out.push(to_rel(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f));
            }
        }
        let last = if closed { list[0] } else { list[n - 1] };
        out.push(to_rel(last[0], last[1]));
        out
    };

    let closed = gap < 0.22 * diag && len > 2.2 * diag && bw.min(bh) > 14.0;
    if !closed {
        return Some(RecognizedShape {
            kind: "line".to_string(),
            pts: dense_pts(&[a0, a1], false),
        });
    }

    let cx = (minx + maxx) / 2.0;
    let cy = (miny + maxy) / 2.0;
    let rx = if bw / 2.0 == 0.0 { 1.0 } else { bw / 2.0 };
    let ry = if bh / 2.0 == 0.0 { 1.0 } else { bh / 2.0 };
    let m_raw = bw.min(bh);
    let m = if m_raw == 0.0 { 1.0 } else { m_raw };
    let mut e_err = 0.0_f64;
    let mut r_err = 0.0_f64;
    for q in &px {
        let dx = (q[0] - cx) / rx;
        let dy = (q[1] - cy) / ry;
        e_err += ((dx * dx + dy * dy).sqrt() - 1.0).abs();
        let d_edge = (q[0] - minx)
            .abs()
            .min((q[0] - maxx).abs())
            .min((q[1] - miny).abs())
            .min((q[1] - maxy).abs());
        r_err += d_edge / m;
    }
    e_err /= px.len() as f64;
    r_err /= px.len() as f64;

    if e_err.min(r_err) > 0.12 {
        return None;
    }
    if r_err <= e_err {
        return Some(RecognizedShape {
            kind: "rect".to_string(),
            pts: dense_pts(
                &[[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy]],
                true,
            ),
        });
    }
    let mut el = Vec::with_capacity(49);
    for i in 0..=48 {
        let t = (i as f64 / 48.0) * PI * 2.0;
        el.push(to_rel(cx + t.cos() * rx, cy + t.sin() * ry));
    }
    Some(RecognizedShape {
        kind: "ellipse".to_string(),
        pts: el,
    })
}

#[inline]
pub fn dist_pt_seg(px: f64, py: f64, ax: f64, ay: f64, bx: f64, by: f64) -> f64 {
    let dx = bx - ax;
    let dy = by - ay;
    let l = dx * dx + dy * dy;
    let t = if l != 0.0 {
        clamp(((px - ax) * dx + (py - ay) * dy) / l, 0.0, 1.0)
    } else {
        0.0
    };
    let cx = ax + t * dx - px;
    let cy = ay + t * dy - py;
    (cx * cx + cy * cy).sqrt()
}

fn seg_cross(a1: [f64; 2], a2: [f64; 2], b1: [f64; 2], b2: [f64; 2]) -> bool {
    #[inline]
    fn orient(p: [f64; 2], q: [f64; 2], r: [f64; 2]) -> i8 {
        let v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        if v > 0.0 {
            1
        } else if v < 0.0 {
            -1
        } else {
            0
        }
    }
    #[inline]
    fn on_seg(p: [f64; 2], q: [f64; 2], r: [f64; 2]) -> bool {
        q[0] <= p[0].max(r[0])
            && q[0] >= p[0].min(r[0])
            && q[1] <= p[1].max(r[1])
            && q[1] >= p[1].min(r[1])
    }
    let o1 = orient(a1, a2, b1);
    let o2 = orient(a1, a2, b2);
    let o3 = orient(b1, b2, a1);
    let o4 = orient(b1, b2, a2);
    if o1 != o2 && o3 != o4 {
        return true;
    }
    (o1 == 0 && on_seg(a1, b1, a2))
        || (o2 == 0 && on_seg(a1, b2, a2))
        || (o3 == 0 && on_seg(b1, a1, b2))
        || (o4 == 0 && on_seg(b1, a2, b2))
}

pub fn stroke_hits_eraser(
    stroke: &Stroke,
    target: &EraserTarget,
    rad: f64,
    w_px: f64,
    h_px: f64,
) -> bool {
    if stroke.gone == Some(true) || stroke.pts.is_empty() {
        return false;
    }
    let half = (stroke.w.unwrap_or(0.0) * w_px) / 2.0;
    let eff = rad + half;
    let eff2 = eff * eff;
    match *target {
        EraserTarget::Circle([cx, cy]) => {
            for p in &stroke.pts {
                let dx = (p.x - cx) * w_px;
                let dy = (p.y - cy) * h_px;
                if dx * dx + dy * dy <= eff2 {
                    return true;
                }
            }
            let cpx = cx * w_px;
            let cpy = cy * h_px;
            for i in 1..stroke.pts.len() {
                if dist_pt_seg(
                    cpx,
                    cpy,
                    stroke.pts[i - 1].x * w_px,
                    stroke.pts[i - 1].y * h_px,
                    stroke.pts[i].x * w_px,
                    stroke.pts[i].y * h_px,
                ) <= eff
                {
                    return true;
                }
            }
            false
        }
        EraserTarget::Segment([p0, p1]) => {
            let a = [p0[0] * w_px, p0[1] * h_px];
            let b = [p1[0] * w_px, p1[1] * h_px];
            for p in &stroke.pts {
                if dist_pt_seg(p.x * w_px, p.y * h_px, a[0], a[1], b[0], b[1]) <= eff {
                    return true;
                }
            }
            for i in 1..stroke.pts.len() {
                let s0 = [stroke.pts[i - 1].x * w_px, stroke.pts[i - 1].y * h_px];
                let s1 = [stroke.pts[i].x * w_px, stroke.pts[i].y * h_px];
                if dist_pt_seg(a[0], a[1], s0[0], s0[1], s1[0], s1[1]) <= eff
                    || dist_pt_seg(b[0], b[1], s0[0], s0[1], s1[0], s1[1]) <= eff
                    || seg_cross(a, b, s0, s1)
                {
                    return true;
                }
            }
            false
        }
    }
}

pub fn erase_hits(
    strokes: &[Stroke],
    target: &EraserTarget,
    rad: f64,
    w_px: f64,
    h_px: f64,
) -> Vec<Value> {
    let mut out = Vec::new();
    for st in strokes {
        if stroke_hits_eraser(st, target, rad, w_px, h_px) {
            if let Some(id) = &st.id {
                out.push(id.clone());
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pressure_and_widths() {
        assert_eq!(width_factor(Some(0.0), Some(0.0)), 1.0);
        assert_eq!(width_factor(Some(1.0), Some(0.0)), 1.0);
        assert_eq!(width_factor(Some(0.5), Some(0.5)), 1.0);
        assert_eq!(width_factor(Some(1.0), Some(1.0)), 2.0);
        assert!(width_factor(Some(0.0), Some(1.0)) < 0.2);
        assert_eq!(eff_pressure(Some(0.9), Some(0.0)), 0.5);
    }

    #[test]
    fn outline_single_point_and_poly() {
        let single = outline(
            &[Pt::new(0.5, 0.5, Some(0.5))],
            &StrokeOpts {
                style: Some("fountain".into()),
                sens: Some(0.5),
                tip: Some(0.7),
                w: Some(0.004),
            },
            1000.0,
            1000.0,
        );
        assert_eq!(single.len(), 8);

        let line: Vec<Pt> = (0..21)
            .map(|i| Pt::new(i as f64 / 20.0, 0.5, Some(0.5)))
            .collect();
        let poly = outline(
            &line,
            &StrokeOpts {
                style: Some("fountain".into()),
                sens: Some(0.5),
                tip: Some(0.7),
                w: Some(0.0032),
            },
            800.0,
            800.0,
        );
        assert!(poly.len() >= 40);
        assert_eq!(poly.len() % 2, 0);
    }

    #[test]
    fn recognize_shapes_all_kinds() {
        let w = 800.0;
        let h = 1100.0;
        let line: Vec<Pt> = (0..40)
            .map(|i| Pt::new((100.0 + i as f64 * 10.0) / w, (300.0 + (i as f64).sin() * 6.0) / h, Some(0.5)))
            .collect();
        assert_eq!(recognize_shape(&line, w, h).unwrap().kind, "line");

        let mut rect = Vec::new();
        for i in 0..=20 {
            rect.push(Pt::new((100.0 + i as f64 * 15.0) / w, 200.0 / h, Some(0.5)));
        }
        for i in 0..=10 {
            rect.push(Pt::new(400.0 / w, (200.0 + i as f64 * 15.0) / h, Some(0.5)));
        }
        for i in 0..=20 {
            rect.push(Pt::new((400.0 - i as f64 * 15.0) / w, 350.0 / h, Some(0.5)));
        }
        for i in 0..=10 {
            rect.push(Pt::new(100.0 / w, (350.0 - i as f64 * 14.0) / h, Some(0.5)));
        }
        assert_eq!(recognize_shape(&rect, w, h).unwrap().kind, "rect");

        let ell: Vec<Pt> = (0..60)
            .map(|i| {
                let t = (i as f64 / 57.0) * PI * 2.0;
                Pt::new((300.0 + t.cos() * 120.0) / w, (400.0 + t.sin() * 80.0) / h, Some(0.5))
            })
            .collect();
        assert_eq!(recognize_shape(&ell, w, h).unwrap().kind, "ellipse");

        let tiny = vec![
            Pt::new(10.0 / w, 10.0 / h, Some(0.5)),
            Pt::new(12.0 / w, 11.0 / h, Some(0.5)),
            Pt::new(13.0 / w, 12.0 / h, Some(0.5)),
        ];
        assert!(recognize_shape(&tiny, w, h).is_none());
    }

    #[test]
    fn stroke_json_roundtrip_preserves_unknown_fields() {
        let raw = r##"{
            "id": "st_1",
            "doc": "doc_9",
            "page": 3,
            "tool": "pen",
            "color": "#42cdb5",
            "w": 0.0032,
            "pts": [[0.1, 0.2, 0.5], [0.3, 0.4, null], [0.5, 0.6]],
            "gone": false,
            "t": 1733000000000,
            "style": "fountain",
            "sens": 0.5,
            "tip": 0.7,
            "snap": "line",
            "a": 12.5,
            "fill": "25",
            "shape": {"type": "rect", "x": 0.1, "y": 0.2},
            "customUnknown": [1, "two", {"three": true}]
        }"##;
        let parsed: Stroke = serde_json::from_str(raw).expect("parse stroke");
        let serialized = serde_json::to_string(&parsed).expect("serialize stroke");
        let v_in: Value = serde_json::from_str(raw).unwrap();
        let v_out: Value = serde_json::from_str(&serialized).unwrap();
        assert_eq!(v_in, v_out);
    }

    #[test]
    fn eraser_circle_and_segment_hits() {
        let s1: Stroke = serde_json::from_str(
            r#"{"id":"s1","w":0.004,"pts":[[0.1,0.1,0.5],[0.9,0.1,0.5]],"gone":false}"#,
        )
        .unwrap();
        let s2: Stroke = serde_json::from_str(
            r#"{"id":"s2","w":0.004,"pts":[[0.1,0.8,0.5],[0.9,0.8,0.5]],"gone":false}"#,
        )
        .unwrap();
        let s3: Stroke = serde_json::from_str(
            r#"{"id":"s3","w":0.004,"pts":[[0.1,0.1,0.5],[0.9,0.1,0.5]],"gone":true}"#,
        )
        .unwrap();
        let strokes = vec![s1, s2, s3];

        let c_hits = erase_hits(&strokes, &EraserTarget::Circle([0.5, 0.1]), 12.0, 500.0, 500.0);
        assert_eq!(c_hits, vec![Value::String("s1".into())]);

        let seg_hits = erase_hits(
            &strokes,
            &EraserTarget::Segment([[0.5, 0.05], [0.5, 0.15]]),
            4.0,
            500.0,
            500.0,
        );
        assert_eq!(seg_hits, vec![Value::String("s1".into())]);

        let miss_hits = erase_hits(
            &strokes,
            &EraserTarget::Segment([[0.2, 0.3], [0.8, 0.5]]),
            10.0,
            500.0,
            500.0,
        );
        assert!(miss_hits.is_empty());
    }
}
