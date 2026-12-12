//! The Cox model's Newton fit, ported line for line from the app's own JS
//! (`research-stats.js`: `coxPartial`, `coxPartialPerBlock`, `solveLinear`
//! and the Newton loop inside `cox`), so the phone gets the same answer
//! faster (owner 2026-12-13: switch stats to Rust where faster and the same).
//!
//! It is only the arithmetic. The JS `cox()` still reads the rows, applies its
//! own checks and warnings, centres and sorts the subjects, and builds the
//! result; it hands this kernel the prepared numbers. So this is not a second
//! model entry point and the compliance rule of `run_json` does not apply here:
//! the caller is the JS model that already ran its checks.
//!
//! Same operations in the same order as the JS, so results match to the last
//! few bits (exp/ln may differ in the final ulp between engines).

/// What the Newton fit returns. `variances[j]` is NaN where the JS has null.
#[derive(Debug, Clone)]
pub struct CoxFit {
    /// false only when the partial likelihood at beta = 0 could not be computed (JS: fit0 null)
    pub started: bool,
    pub ll0: f64,
    pub ll: f64,
    pub iterations: u32,
    pub converged: bool,
    pub sep_flag: bool,
    pub beta: Vec<f64>,
    pub sep: Vec<bool>,
    pub variances: Vec<f64>,
}

struct Parts {
    ll: f64,
    score: Vec<f64>,
    info: Vec<Vec<f64>>,
}

/// Prepared subjects, sorted by time ascending, covariates already centred.
pub struct Subjects<'a> {
    pub t: &'a [f64],
    pub e: &'a [f64],
    /// row-major n x p
    pub x: &'a [f64],
    pub p: usize,
}

impl Subjects<'_> {
    fn n(&self) -> usize {
        self.t.len()
    }
    fn row(&self, j: usize) -> &[f64] {
        &self.x[j * self.p..(j + 1) * self.p]
    }
}

fn zero_mat(p: usize) -> Vec<Vec<f64>> {
    vec![vec![0.0; p]; p]
}

/// JS solveLinear: Gaussian elimination with partial pivoting; None where JS returns null.
pub fn solve_linear(a: &[Vec<f64>], b: &[f64]) -> Option<Vec<f64>> {
    let n = b.len();
    if n == 0 || a.len() != n {
        return None;
    }
    let mut m: Vec<Vec<f64>> = (0..n)
        .map(|i| {
            let mut r = Vec::with_capacity(n + 1);
            r.extend_from_slice(&a[i][..n]);
            r.push(b[i]);
            r
        })
        .collect();
    for k in 0..n {
        let mut max = m[k][k].abs();
        let mut max_r = k;
        for (i, row) in m.iter().enumerate().skip(k + 1) {
            if row[k].abs() > max {
                max = row[k].abs();
                max_r = i;
            }
        }
        if !(max > 1e-12) {
            return None;
        }
        if max_r != k {
            m.swap(k, max_r);
        }
        let pivot = m[k][k];
        for i in k + 1..n {
            let factor = m[i][k] / pivot;
            for j in k..=n {
                let v = factor * m[k][j];
                m[i][j] -= v;
            }
        }
    }
    let mut x = vec![0.0; n];
    for i in (0..n).rev() {
        let mut sum = m[i][n];
        for j in i + 1..n {
            sum -= m[i][j] * x[j];
        }
        x[i] = sum / m[i][i];
        if !x[i].is_finite() {
            return None;
        }
    }
    Some(x)
}

fn accum_cov(x: &[f64], w: f64, sum_x: &mut [f64], sum_xx: &mut [Vec<f64>]) {
    for i in 0..x.len() {
        let xw = w * x[i];
        sum_x[i] += xw;
        for j in 0..x.len() {
            sum_xx[i][j] += xw * x[j];
        }
    }
}

fn partial_per_block(s: &Subjects, etas: &[f64], breslow: bool, want: bool) -> Option<Parts> {
    let p = s.p;
    let n = s.n();
    let mut ll = 0.0;
    let mut score = vec![0.0; p];
    let mut info = zero_mat(p);
    let mut idx = 0;
    while idx < n {
        let t = s.t[idx];
        let start = idx;
        let mut death_idx = Vec::new();
        while idx < n && s.t[idx] == t {
            if s.e[idx] == 1.0 {
                death_idx.push(idx);
            }
            idx += 1;
        }
        let dcount = death_idx.len();
        if dcount == 0 {
            continue;
        }
        let mut max_eta = -1e300;
        for &eta in &etas[start..n] {
            if eta > max_eta {
                max_eta = eta;
            }
        }
        let mut sum_w = 0.0;
        let mut sum_wx = vec![0.0; p];
        let mut sum_wxx = zero_mat(p);
        let mut sum_dw = 0.0;
        let mut sum_dwx = vec![0.0; p];
        let mut sum_dwxx = zero_mat(p);
        let mut sum_dx = vec![0.0; p];
        let mut sum_deta = 0.0;
        for j in start..n {
            let dw = etas[j] - max_eta;
            let w = if dw < -745.0 { 0.0 } else { dw.exp() };
            sum_w += w;
            if want {
                accum_cov(s.row(j), w, &mut sum_wx, &mut sum_wxx);
            }
        }
        if !(sum_w > 0.0) {
            return None;
        }
        for &j in &death_idx {
            sum_deta += etas[j];
            let dw = etas[j] - max_eta;
            let w = if dw < -745.0 { 0.0 } else { dw.exp() };
            sum_dw += w;
            let xj = s.row(j);
            for i1 in 0..p {
                sum_dx[i1] += xj[i1];
            }
            if want {
                accum_cov(xj, w, &mut sum_dwx, &mut sum_dwxx);
            }
        }
        let dc = dcount as f64;
        if breslow {
            ll += sum_deta - dc * (max_eta + sum_w.ln());
            if want {
                let inv = 1.0 / sum_w;
                for i1 in 0..p {
                    score[i1] += sum_dx[i1] - dc * sum_wx[i1] * inv;
                }
                for i1 in 0..p {
                    for j1 in 0..p {
                        info[i1][j1] += dc * (sum_wxx[i1][j1] * inv - sum_wx[i1] * sum_wx[j1] * inv * inv);
                    }
                }
            }
        } else {
            ll += sum_deta;
            let mut s1 = vec![0.0; p];
            for k in 0..dcount {
                let frac = k as f64 / dc;
                let s0 = sum_w - frac * sum_dw;
                if !(s0 > 0.0) {
                    return None;
                }
                ll -= max_eta + s0.ln();
                if want {
                    for i1 in 0..p {
                        s1[i1] = sum_wx[i1] - frac * sum_dwx[i1];
                    }
                    let inv = 1.0 / s0;
                    for i1 in 0..p {
                        score[i1] -= s1[i1] * inv;
                    }
                    for i1 in 0..p {
                        for j1 in 0..p {
                            let v = (sum_wxx[i1][j1] - frac * sum_dwxx[i1][j1]) * inv - s1[i1] * s1[j1] * inv * inv;
                            info[i1][j1] += v;
                        }
                    }
                }
            }
            if want {
                for i1 in 0..p {
                    score[i1] += sum_dx[i1];
                }
            }
        }
    }
    if !ll.is_finite() {
        return None;
    }
    Some(Parts { ll, score, info })
}

fn partial(s: &Subjects, beta: &[f64], breslow: bool, want: bool) -> Option<Parts> {
    let p = beta.len();
    let n = s.n();
    let mut ll = 0.0;
    let mut score = vec![0.0; p];
    let mut info = zero_mat(p);
    let mut etas = vec![0.0; n];
    let mut min_eta = f64::INFINITY;
    let mut max_eta = f64::NEG_INFINITY;
    for (j, eta_out) in etas.iter_mut().enumerate() {
        let xj = s.row(j);
        let mut eta = 0.0;
        for i in 0..p {
            eta += xj[i] * beta[i];
        }
        *eta_out = eta;
        if eta < min_eta {
            min_eta = eta;
        }
        if eta > max_eta {
            max_eta = eta;
        }
    }
    if n == 0 {
        return Some(Parts { ll: 0.0, score, info });
    }
    if !min_eta.is_finite() || !max_eta.is_finite() || (max_eta - min_eta) > 600.0 {
        return partial_per_block(s, &etas, breslow, want);
    }
    let mut run_w = 0.0;
    let mut run_wx = vec![0.0; p];
    let mut run_wxx = vec![0.0; p * p];
    let mut sum_dwx = vec![0.0; p];
    let mut sum_dwxx = vec![0.0; p * p];
    let mut sum_dx = vec![0.0; p];
    let mut s1 = vec![0.0; p];
    let mut end = n;
    while end > 0 {
        let t = s.t[end - 1];
        let mut start = end - 1;
        while start > 0 && s.t[start - 1] == t {
            start -= 1;
        }
        let mut dcount = 0usize;
        let mut sum_dw = 0.0;
        let mut sum_deta = 0.0;
        if want {
            for a in 0..p {
                sum_dwx[a] = 0.0;
                sum_dx[a] = 0.0;
            }
            for v in sum_dwxx.iter_mut() {
                *v = 0.0;
            }
        }
        for j in start..end {
            let w = (etas[j] - max_eta).exp();
            run_w += w;
            let xj = s.row(j);
            if want {
                for a in 0..p {
                    let xja = w * xj[a];
                    run_wx[a] += xja;
                    let off = a * p;
                    for b in 0..p {
                        run_wxx[off + b] += xja * xj[b];
                    }
                }
            }
            if s.e[j] == 1.0 {
                dcount += 1;
                sum_deta += etas[j];
                sum_dw += w;
                if want {
                    for a in 0..p {
                        sum_dx[a] += xj[a];
                        let xja = w * xj[a];
                        sum_dwx[a] += xja;
                        let off = a * p;
                        for b in 0..p {
                            sum_dwxx[off + b] += xja * xj[b];
                        }
                    }
                }
            }
        }
        if dcount > 0 {
            if !(run_w > 0.0) {
                return None;
            }
            let dc = dcount as f64;
            if breslow {
                ll += sum_deta - dc * (max_eta + run_w.ln());
                if want {
                    let inv = 1.0 / run_w;
                    for a in 0..p {
                        score[a] += sum_dx[a] - dc * run_wx[a] * inv;
                    }
                    for a in 0..p {
                        let off = a * p;
                        for b in 0..p {
                            info[a][b] += dc * (run_wxx[off + b] * inv - run_wx[a] * run_wx[b] * inv * inv);
                        }
                    }
                }
            } else {
                ll += sum_deta;
                for k in 0..dcount {
                    let frac = k as f64 / dc;
                    let s0 = run_w - frac * sum_dw;
                    if !(s0 > 0.0) {
                        return None;
                    }
                    ll -= max_eta + s0.ln();
                    if want {
                        let inv = 1.0 / s0;
                        for a in 0..p {
                            s1[a] = run_wx[a] - frac * sum_dwx[a];
                            score[a] -= s1[a] * inv;
                        }
                        for a in 0..p {
                            let off = a * p;
                            for b in 0..p {
                                info[a][b] += (run_wxx[off + b] - frac * sum_dwxx[off + b]) * inv - s1[a] * s1[b] * inv * inv;
                            }
                        }
                    }
                }
                if want {
                    for a in 0..p {
                        score[a] += sum_dx[a];
                    }
                }
            }
        }
        end = start;
    }
    if !ll.is_finite() {
        return None;
    }
    Some(Parts { ll, score, info })
}

/// The Newton loop of JS `cox()`, from `beta = 0` to the final information matrix.
pub fn fit(s: &Subjects, breslow: bool, max_iter: u32, eps: f64) -> CoxFit {
    let p = s.p;
    let mut out = CoxFit {
        started: false,
        ll0: f64::NAN,
        ll: f64::NAN,
        iterations: 0,
        converged: false,
        sep_flag: false,
        beta: vec![0.0; p],
        sep: vec![false; p],
        variances: vec![f64::NAN; p],
    };
    let mut beta = vec![0.0; p];
    let fit0 = match partial(s, &beta, breslow, true) {
        Some(f) => f,
        None => return out,
    };
    out.started = true;
    let ll0 = fit0.ll;
    let mut ll = ll0;
    let mut iterations = 0u32;
    let mut converged = false;
    let mut sep = vec![false; p];
    let mut prev_abs = vec![0.0; p];
    let mut grow = vec![0u32; p];
    let mut sep_flag = false;
    let mut parts = fit0;
    for iter in 0..max_iter {
        if iter > 0 {
            parts = match partial(s, &beta, breslow, true) {
                Some(f) => f,
                None => break,
            };
            ll = parts.ll;
        }
        let step = match solve_linear(&parts.info, &parts.score) {
            Some(st) => st,
            None => {
                for j in 0..p {
                    if beta[j].abs() > 15.0 {
                        sep[j] = true;
                        sep_flag = true;
                    }
                }
                break;
            }
        };
        let mut scale = 1.0;
        let mut accepted: Option<(Vec<f64>, f64)> = None;
        for _h in 0..=10 {
            let trial: Vec<f64> = (0..p).map(|j| beta[j] + scale * step[j]).collect();
            if let Some(tf) = partial(s, &trial, breslow, false) {
                if tf.ll.is_finite() && tf.ll >= ll - eps * 1f64.max(ll.abs()) {
                    accepted = Some((trial, tf.ll));
                    break;
                }
            }
            scale *= 0.5;
        }
        let (trial, trial_ll) = match accepted {
            Some(a) => a,
            None => break,
        };
        let old_ll = ll;
        beta = trial;
        ll = trial_ll;
        iterations += 1;
        let dll = (ll - old_ll).abs();
        for j in 0..p {
            let absb = beta[j].abs();
            if !absb.is_finite() {
                sep[j] = true;
                sep_flag = true;
            } else {
                if dll < 1e-6 && absb > prev_abs[j] + 1e-12 {
                    grow[j] += 1;
                } else {
                    grow[j] = 0;
                }
                prev_abs[j] = absb;
                if absb > 15.0 || grow[j] >= 3 {
                    sep[j] = true;
                    sep_flag = true;
                }
            }
        }
        if sep_flag {
            break;
        }
        if dll <= eps * 1f64.max(ll.abs()) {
            converged = true;
            break;
        }
    }
    if sep_flag {
        converged = false;
    }
    if let Some(final_fit) = partial(s, &beta, breslow, true) {
        ll = final_fit.ll;
        for j in 0..p {
            let mut unit = vec![0.0; p];
            unit[j] = 1.0;
            if let Some(col) = solve_linear(&final_fit.info, &unit) {
                if col[j].is_finite() && col[j] > 1e-16 {
                    out.variances[j] = col[j];
                }
            }
        }
    }
    out.ll0 = ll0;
    out.ll = ll;
    out.iterations = iterations;
    out.converged = converged;
    out.sep_flag = sep_flag;
    out.beta = beta;
    out.sep = sep;
    out
}
