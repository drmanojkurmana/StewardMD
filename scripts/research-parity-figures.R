#!/usr/bin/env Rscript
# ResearchMD Brief R phase 3: figure-number parity on the two public datasets
# that the brief names beyond dat.bcg (which scripts/research-parity.R already
# covers end to end).
#
# Generates test/fixtures/research/figures-reference.json for
# test/research-figures-parity.test.mjs. The JSON is committed because it pins
# the exact reference values; regenerate it with:
#
#   Rscript scripts/research-parity-figures.R
#
# Pinned reference calls (any change is a reviewed contract change):
#   survival::survfit(Surv(time, DEATH_EVENT) ~ 1, conf.type = "log")
#   survival::survdiff(Surv(time, DEATH_EVENT) ~ high_blood_pressure, rho = 0)
#   survival::coxph(Surv(time, DEATH_EVENT) ~ age + sex + ejection_fraction +
#                   serum_creatinine, ties = "efron")
#   pROC::roc(Outcome, Glucose | BMI, direction = "auto")
#   pROC::ci.auc(..., method = "delong"), pROC::var(...) (SE is its square root)
#   pROC::coords(r, "best", best.method = "youden")
#   stats::binom.test(tp, nCases)$conf.int, stats::binom.test(tn, nControls)$conf.int
#   pROC::roc.test(rGlucose, rBMI, method = "delong", paired = TRUE)
#
# Datasets (public, de-identified teaching data, committed under
# test/fixtures/research/):
#   heart_failure_clinical_records.csv
#     UCI ML Repository, Heart Failure Clinical Records (dataset 519), n = 299.
#     Chicco D, Jurman G. BMC Med Inform Decis Mak 2020;20:16.
#   pima_diabetes.csv
#     UCI ML Repository, Pima Indians Diabetes (dataset 34), n = 768.
#     Smith JW, Everhart JE, Dickson WC, Knowler WC, Johannes RS. 1988.
#     Values fetched from the plotly/datasets mirror and cross-checked row for
#     row against the jbrownlee/Datasets mirror (identical values, header added).
#     Patients with Glucose = 0 or BMI = 0 are excluded as missing (16 rows),
#     leaving n = 752 for both ROCs and the paired DeLong test.
#
# Numeric gate: abs diff <= 1e-4 OR rel diff <= 1e-4 (p < 1e-6: < 1e-6).

stopifnot(file.exists("test/fixtures/research/heart_failure_clinical_records.csv"),
          file.exists("test/fixtures/research/pima_diabetes.csv"))
OUT <- "test/fixtures/research/figures-reference.json"

for (p in c("survival", "pROC")) {
  if (!requireNamespace(p, quietly = TRUE)) {
    stop(sprintf(paste0("package '%s' is not installed. Install it first:\n",
                        "  install.packages(%s, repos=\"https://cloud.r-project.org\")"),
                 p, dQuote(p)))
  }
}
suppressMessages(library(survival))
suppressMessages(library(pROC))

LEVEL <- 0.95

## ---- minimal JSON writer (base R only; same shape as research-parity.R) ----
json_escape <- function(s) {
  s <- gsub("\\", "\\\\", s, fixed = TRUE)
  s <- gsub("\"", "\\\"", s, fixed = TRUE)
  s <- gsub("\n", "\\n", s, fixed = TRUE)
  s <- gsub("\r", "\\r", s, fixed = TRUE)
  s <- gsub("\t", "\\t", s, fixed = TRUE)
  s <- gsub("\f", "\\f", s, fixed = TRUE)
  paste0("\"", s, "\"")
}
json_num <- function(x) {
  if (length(x) != 1L || !is.finite(x)) stop("non-finite number in JSON output")
  formatC(unname(x), digits = 15L, format = "g")
}
json_val <- function(x) {
  if (is.null(x)) return("null")
  if (is.logical(x) && length(x) == 1L) return(if (x) "true" else "false")
  if (is.character(x) && length(x) == 1L) return(json_escape(x))
  if ((is.numeric(x) || is.integer(x)) && length(x) == 1L) return(json_num(x))
  if (is.list(x)) {
    n <- names(x)
    if (!is.null(n) && all(nzchar(n))) {
      kv <- paste(vapply(n, json_escape, character(1)),
                  vapply(x, json_val, character(1)), sep = ":")
      return(paste0("{", paste(kv, collapse = ","), "}"))
    }
    return(paste0("[", paste(vapply(x, json_val, character(1)),
                             collapse = ","), "]"))
  }
  if (is.atomic(x) && length(x) > 1L) {
    return(paste0("[",
                  paste(vapply(seq_along(x), function(i) json_val(x[i]),
                               character(1)), collapse = ","),
                  "]"))
  }
  stop("unsupported JSON value")
}

md5_of <- function(path) unname(tools::md5sum(path))

## ---- heart failure: KM, log-rank, Cox (survival 3.8) ----
hf_path <- "test/fixtures/research/heart_failure_clinical_records.csv"
hf <- read.csv(hf_path, stringsAsFactors = FALSE)
stopifnot(nrow(hf) == 299L)

km <- survfit(Surv(time, DEATH_EVENT) ~ 1, data = hf, conf.type = "log")
ks <- summary(km, times = sort(unique(hf$time)))
km_steps <- lapply(seq_along(ks$time), function(i) {
  list(t = unname(ks$time[i]), atRisk = unname(ks$n.risk[i]),
       events = unname(ks$n.event[i]), censored = unname(ks$n.censor[i]),
       survival = unname(ks$surv[i]), ciLower = unname(ks$lower[i]),
       ciUpper = unname(ks$upper[i]))
})
km_med <- unname(ks$table[c("median", "0.95LCL", "0.95UCL")])
med_or_null <- function(x) if (is.na(x)) NULL else unname(x)

lr <- survdiff(Surv(time, DEATH_EVENT) ~ high_blood_pressure, data = hf, rho = 0)
lr_df <- length(lr$n) - 1L
lr_p <- pchisq(unname(lr$chisq), df = lr_df, lower.tail = FALSE)
lr_obs <- unname(lr$obs)
lr_exp <- unname(lr$exp)

cox <- coxph(Surv(time, DEATH_EVENT) ~ age + sex + ejection_fraction +
               serum_creatinine, data = hf, ties = "efron")
cs <- summary(cox)
cox_coefs <- lapply(rownames(cs$coefficients), function(nm) {
  list(predictor = nm, beta = unname(cs$coefficients[nm, "coef"]),
       se = unname(cs$coefficients[nm, "se(coef)"]),
       hr = unname(cs$coefficients[nm, "exp(coef)"]),
       ciLower = unname(cs$conf.int[nm, "lower .95"]),
       ciUpper = unname(cs$conf.int[nm, "upper .95"]),
       z = unname(cs$coefficients[nm, "z"]),
       p = unname(cs$coefficients[nm, "Pr(>|z|)"]))
})

heart <- list(
  n = nrow(hf), events = sum(hf$DEATH_EVENT),
  km = list(steps = km_steps,
            median = list(value = med_or_null(km_med[1]),
                          lower = med_or_null(km_med[2]),
                          upper = med_or_null(km_med[3]))),
  logRank = list(chi2 = unname(lr$chisq), df = lr_df, p = lr_p,
                 labels = sub(".*=", "", names(lr$n)),
                 groups = unname(lr$n), observed = lr_obs, expected = lr_exp),
  cox = list(n = unname(cox$n), nEvents = unname(cox$nevent),
             logLik = unname(cox$loglik[2]),
             lrChi2 = unname(cs$logtest["test"]),
             lrDf = unname(cs$logtest["df"]),
             lrP = unname(cs$logtest["pvalue"]),
             coefficients = cox_coefs)
)

## ---- Pima: two ROCs, exact Youden intervals, paired DeLong ----
pima_path <- "test/fixtures/research/pima_diabetes.csv"
pima <- read.csv(pima_path, stringsAsFactors = FALSE)
stopifnot(nrow(pima) == 768L)
pima <- pima[pima$Glucose > 0 & pima$BMI > 0, , drop = FALSE]

roc_one <- function(pred) {
  r <- roc(pima$Outcome, pima[[pred]], direction = "auto", quiet = TRUE)
  ci <- as.numeric(ci.auc(r, conf.level = LEVEL, method = "delong"))
  best <- as.data.frame(coords(r, x = "best", best.method = "youden",
                               ret = c("threshold", "sensitivity", "specificity"),
                               transpose = FALSE))
  ncase <- sum(pima$Outcome == 1)
  nctrl <- sum(pima$Outcome == 0)
  best_rows <- lapply(seq_len(nrow(best)), function(k) {
    tp <- round(best$sensitivity[k] * ncase)
    tn <- round(best$specificity[k] * nctrl)
    sci <- binom.test(tp, ncase, conf.level = LEVEL)$conf.int
    pci <- binom.test(tn, nctrl, conf.level = LEVEL)$conf.int
    list(threshold = unname(best$threshold[k]),
         sensitivity = unname(best$sensitivity[k]),
         specificity = unname(best$specificity[k]),
         tp = tp, tn = tn,
         sensLower = unname(sci[1]), sensUpper = unname(sci[2]),
         specLower = unname(pci[1]), specUpper = unname(pci[2]))
  })
  list(r = r, out = list(
    nCases = ncase, nControls = nctrl, direction = unname(r$direction),
    auc = unname(auc(r)), se = sqrt(as.numeric(var(r, method = "delong"))),
    ciLower = ci[1], ciUpper = ci[3], best = best_rows))
}

gl <- roc_one("Glucose")
bm <- roc_one("BMI")
tt <- roc.test(gl$r, bm$r, method = "delong", paired = TRUE)

pima_out <- list(
  n = nrow(pima), nCases = gl$out$nCases, nControls = gl$out$nControls,
  glucose = gl$out, bmi = bm$out,
  comparison = list(
    a = "Glucose", b = "BMI", n = nrow(pima),
    aucA = gl$out$auc, aucB = bm$out$auc,
    diff = gl$out$auc - bm$out$auc,
    z = unname(tt$statistic), p = unname(tt$p.value),
    ciLower = unname(tt$conf.int[1]), ciUpper = unname(tt$conf.int[2]))
)

## ---- write ----
doc <- list(
  meta = list(
    generatedBy = "scripts/research-parity-figures.R",
    generatedAt = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
    rVersion = R.version.string,
    packages = list(survival = as.character(packageVersion("survival")),
                    pROC = as.character(packageVersion("pROC"))),
    level = LEVEL, tolerance = list(abs = 1e-4, rel = 1e-4),
    datasets = list(
      heartFailure = list(file = hf_path, n = nrow(hf), md5 = md5_of(hf_path),
                          source = "UCI ML Repository dataset 519; Chicco & Jurman 2020"),
      pima = list(file = pima_path, n = nrow(pima), md5 = md5_of(pima_path),
                  source = "UCI ML Repository dataset 34; Smith et al. 1988; Glucose > 0 and BMI > 0")),
    referenceCalls = list(
      km = "survival::survfit(Surv(time, DEATH_EVENT) ~ 1, conf.type = \"log\")",
      logRank = "survival::survdiff(Surv(time, DEATH_EVENT) ~ high_blood_pressure, rho = 0)",
      cox = "survival::coxph(Surv(time, DEATH_EVENT) ~ age + sex + ejection_fraction + serum_creatinine, ties = \"efron\")",
      roc = "pROC::roc(Outcome, predictor, direction = \"auto\")",
      aucCi = "pROC::ci.auc(r, 0.95, method = \"delong\"); sqrt(pROC::var(r)) for SE",
      best = "pROC::coords(r, \"best\", best.method = \"youden\")",
      exact = "stats::binom.test(tp, nCases)$conf.int / binom.test(tn, nControls)$conf.int",
      paired = "pROC::roc.test(rGlucose, rBMI, method = \"delong\", paired = TRUE)")
  ),
  heartFailure = heart,
  pima = pima_out
)

writeLines(json_val(doc), OUT)
cat("wrote", OUT, "\n")
