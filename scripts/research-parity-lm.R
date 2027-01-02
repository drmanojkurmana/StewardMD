#!/usr/bin/env Rscript
# ResearchMD Brief R2 Phase 3: R lm() parity reference generator.
#
# Uses base R only (no external packages required) to generate
# test/fixtures/research/lm-reference.json, committed for CI & offline tests.
#
# Reference calls:
#   1. mtcars (datasets::mtcars, Henderson & Velleman 1981):
#      lm(mpg ~ wt + hp, data = mtcars), confint at 0.95 & 0.90, HC3 SEs
#   2. mtcars with factor predictor:
#      lm(mpg ~ wt + factor(cyl), data = mtcars), confint at 0.95, HC3 SEs
#   3. iris (datasets::iris, Fisher 1936):
#      lm(Sepal.Length ~ Sepal.Width + Species, data = iris)
#   4. ToothGrowth (datasets::ToothGrowth, Crampton 1947):
#      lm(len ~ factor(supp) + factor(dose), data = ToothGrowth)
#   5. Missing-value + unused factor level case:
#      lm(y ~ as.character(grp) + x, data = df_na) where level "A" only occurs in NA row

stopifnot(dir.exists("test/fixtures/research"))
OUT <- "test/fixtures/research/lm-reference.json"

json_escape <- function(s) {
  s <- gsub("\\", "\\\\", s, fixed = TRUE)
  s <- gsub("\"", "\\\"", s, fixed = TRUE)
  s <- gsub("\n", "\\n", s, fixed = TRUE)
  s <- gsub("\r", "\\r", s, fixed = TRUE)
  s <- gsub("\t", "\\t", s, fixed = TRUE)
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
    return(paste0("[", paste(vapply(x, json_val, character(1)), collapse = ","), "]"))
  }
  if (is.atomic(x) && length(x) > 1L) {
    return(paste0("[", paste(vapply(seq_along(x), function(i) json_val(x[i]), character(1)), collapse = ","), "]"))
  }
  stop("unsupported JSON value")
}

hc3_se <- function(fit) {
  X <- model.matrix(fit)
  e <- resid(fit)
  h <- hatvalues(fit)
  bread <- solve(crossprod(X))
  V <- bread %*% t(X) %*% diag((e / (1 - h))^2) %*% X %*% bread
  unname(sqrt(diag(V)))
}

pack_lm <- function(fit, level = 0.95, term_map = NULL, include_hc3 = FALSE) {
  s <- summary(fit)
  ci <- confint(fit, level = level)
  rn <- rownames(s$coefficients)
  coefs <- lapply(seq_len(nrow(s$coefficients)), function(j) {
    nm <- rn[j]
    term <- if (!is.null(term_map) && nm %in% names(term_map)) term_map[[nm]] else if (nm == "(Intercept)") "Intercept" else nm
    list(
      term = term,
      rTerm = nm,
      estimate = unname(s$coefficients[j, 1]),
      se = unname(s$coefficients[j, 2]),
      t = unname(s$coefficients[j, 3]),
      p = unname(s$coefficients[j, 4]),
      ciLower = unname(ci[j, 1]),
      ciUpper = unname(ci[j, 2])
    )
  })
  f <- s$fstatistic
  out <- list(
    n = nobs(fit),
    dfResidual = unname(fit$df.residual),
    level = level,
    coefficients = coefs,
    sigma = unname(s$sigma),
    r2 = unname(s$r.squared),
    adjR2 = unname(s$adj.r.squared),
    fStatistic = unname(f["value"]),
    fDf = c(unname(f["numdf"]), unname(f["dendf"])),
    fP = unname(pf(f["value"], f["numdf"], f["dendf"], lower.tail = FALSE)),
    aic = unname(AIC(fit)),
    fitted = unname(fitted(fit)),
    residuals = unname(resid(fit))
  )
  if (include_hc3) out$hc3Se <- as.list(hc3_se(fit))
  out
}

# 1. mtcars: mpg ~ wt + hp (95% & 90% CI + HC3)
mt <- mtcars
m_num95 <- lm(mpg ~ wt + hp, data = mt)
m_num90 <- lm(mpg ~ wt + hp, data = mt)

# 2. mtcars: mpg ~ wt + factor(cyl)
mt_fac <- mtcars
mt_fac$cyl <- factor(mt_fac$cyl)
m_fac <- lm(mpg ~ wt + cyl, data = mt_fac)

# 3. iris: Sepal.Length ~ Sepal.Width + Species
m_iris <- lm(Sepal.Length ~ Sepal.Width + Species, data = iris)

# 4. ToothGrowth: len ~ factor(supp) + factor(dose)
tg <- ToothGrowth
tg$supp <- factor(tg$supp)
tg$dose <- factor(tg$dose)
m_tg <- lm(len ~ supp + dose, data = tg)

# 5. Dropped factor level in incomplete row
df_na <- data.frame(
  y = c(NA_real_, 10, 12, 14, 18, 21),
  grp = c("A", "B", "C", "B", "C", "B"),
  x = c(1, 2, 3, 4, 5, 6),
  stringsAsFactors = FALSE
)
m_na <- lm(y ~ grp + x, data = df_na)

payload <- list(
  meta = list(
    generatedBy = "scripts/research-parity-lm.R",
    rVersion = R.version.string,
    tolerance = list(abs = 1e-6, rel = 1e-6),
    sources = list(
      mtcars = "datasets::mtcars (Henderson & Velleman 1981, Biometrics 37:391-411)",
      iris = "datasets::iris (Fisher 1936, Annals of Eugenics 7:179-188)",
      ToothGrowth = "datasets::ToothGrowth (Crampton 1947, Journal of Nutrition 33:491-504)"
    )
  ),
  datasets = list(
    mtcars = list(
      columns = c("mpg", "wt", "hp", "cyl"),
      rows = lapply(seq_len(nrow(mt)), function(i) list(mt$mpg[i], mt$wt[i], mt$hp[i], mt$cyl[i]))
    ),
    iris = list(
      columns = c("Sepal.Length", "Sepal.Width", "Species"),
      rows = lapply(seq_len(nrow(iris)), function(i) list(iris$Sepal.Length[i], iris$Sepal.Width[i], as.character(iris$Species[i])))
    ),
    ToothGrowth = list(
      columns = c("len", "supp", "dose"),
      rows = lapply(seq_len(nrow(tg)), function(i) list(tg$len[i], as.character(tg$supp[i]), as.numeric(as.character(tg$dose[i]))))
    ),
    droppedLevel = list(
      columns = c("y", "grp", "x"),
      rows = list(
        list(NULL, "A", 1),
        list(10, "B", 2),
        list(12, "C", 3),
        list(14, "B", 4),
        list(18, "C", 5),
        list(21, "B", 6)
      )
    )
  ),
  models = list(
    mtcars_wt_hp = pack_lm(m_num95, 0.95, include_hc3 = TRUE),
    mtcars_wt_hp_90 = pack_lm(m_num90, 0.90, include_hc3 = FALSE),
    mtcars_wt_cyl = pack_lm(
      m_fac, 0.95,
      term_map = list("(Intercept)" = "Intercept", "cyl6" = "cyl: 6 vs 4", "cyl8" = "cyl: 8 vs 4"),
      include_hc3 = TRUE
    ),
    iris_sepal_species = pack_lm(
      m_iris, 0.95,
      term_map = list(
        "(Intercept)" = "Intercept",
        "Speciesversicolor" = "Species: versicolor vs setosa",
        "Speciesvirginica" = "Species: virginica vs setosa"
      )
    ),
    toothgrowth_supp_dose = pack_lm(
      m_tg, 0.95,
      term_map = list(
        "(Intercept)" = "Intercept",
        "suppVC" = "supp: VC vs OJ",
        "dose1" = "dose: 1 vs 0.5",
        "dose2" = "dose: 2 vs 0.5"
      )
    ),
    dropped_level = pack_lm(
      m_na, 0.95,
      term_map = list("(Intercept)" = "Intercept", "grpC" = "grp: C vs B")
    )
  )
)

writeLines(json_val(payload), OUT, useBytes = TRUE)
cat("Wrote", OUT, "\n")
