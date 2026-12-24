#!/usr/bin/env python3
"""
doi.py - autodetect a DOI from a pasted link or a local PDF, then resolve it
         against CrossRef.

The detection ladder (stops at the first hit):
  1. doi.org / dx.doi.org URL            -> strip the prefix, that IS the DOI
  2. DOI-shaped regex in the URL path/query
  3. Fetch the URL and inspect            -> final redirected URL, citation_doi /
                                           dc.identifier / prism.doi meta tags,
                                           JSON-LD, Content-Disposition filename
  4. If the response is a PDF             -> download it and regex the text of the
                                           FIRST 1-2 pages only (handles "doi:10.x/y",
                                           "https://doi.org/10.x/y" and DOIs broken
                                           across a line break)
  5. A local PDF path                     -> same as (4), no download
  6. A fetched arXiv PDF with no DOI printed in it -> its arXiv DOI
                                           (10.48550/arXiv.<id>, verified at DataCite)

Every candidate is then validated/normalized through the CrossRef REST API, which
also returns the metadata block that gets printed.

Usage
-----
  # one-liner: let the agent extract the DOI from a link you paste in chat
  python3 doi.py "<paste whatever link or DOI you were given>"

  python3 doi.py https://doi.org/10.1371/journal.pone.0173466
  python3 doi.py https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0173466
  python3 doi.py https://arxiv.org/pdf/1706.03762v5          # direct .pdf URL
  python3 doi.py ~/Downloads/paper.pdf                       # local PDF file
  python3 doi.py --json https://doi.org/10.1038/nature14539  # machine-readable
  cat link.txt | python3 doi.py -                          # read target from stdin
  python3 doi.py --help

Exit codes: 0 = DOI found + verified, 1 = nothing found / not a real DOI,
2 = bad usage.
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import urllib.parse
from dataclasses import dataclass, field, asdict
from typing import Any

__all__ = [
    "DoiResult",
    "detect",
    "detect_candidates",
    "crossref_lookup",
    "datacite_lookup",
    "verify_doi",
    "extract_doi_candidates",
    "extract_doi_from_text",
    "extract_pdf_text",
    "main",
]

TIMEOUT = 30
MAX_PDF_BYTES = 60 * 1024 * 1024          # don't pull down absurd files
PDF_HEAD_PAGES = 2                        # only ever look at the first pages
MAX_BYTES_FOR_HTML = 4 * 1024 * 1024

UA = (
    "doi.py/1.0 (autodetect DOI from link or PDF; "
    "runs locally; mailto:{mailto}) "
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"
)

# --------------------------------------------------------------------------- #
# Regexes
# --------------------------------------------------------------------------- #

# A bare DOI: registrant prefix 10.NNNN[.N...]/suffix, no whitespace/quotes/angle.
DOI_CORE = r"10\.\d{4,9}/[^\s\"'<>\u00a0]+"

# Context-wrapped forms seen in papers: "doi: 10.x/y", "DOI 10.x/y",
# "https://doi.org/10.x/y", "dx.doi.org/10.x/y", "doi.org/10.x/y".
DOI_IN_TEXT = re.compile(
    r"(?:https?://)?(?:dx\.)?doi\.org/(" + DOI_CORE + r")"
    r"|\bdoi\s*[:.]?\s*(" + DOI_CORE + r")"
    r"|\b(10\.\d{4,9}/[^\s\"'<>\u00a0]+)",
    re.IGNORECASE,
)

# Used when scanning a URL path/query.
DOI_IN_URL = re.compile(DOI_CORE, re.IGNORECASE)

META_PATTERNS = [
    re.compile(
        r"<meta[^>]+?name\s*=\s*[\"'](?:citation_doi|dc\.identifier|"
        r"dc\.identifier\.doi|prism\.doi|prism:doi|bepress_citation_doi|"
        r"citation_doi|article:doi)[\"'][^>]*?>",
        re.IGNORECASE,
    ),
]

JSONLD_DOI = re.compile(r'"doi"\s*:\s*"(10\.\d{4,9}/[^"]+)"', re.IGNORECASE)
JSONLD_SAMEAS = re.compile(
    r'"sameAs"\s*:\s*"(?:https?://(?:dx\.)?doi\.org/)?(10\.\d{4,9}/[^"]+)"',
    re.IGNORECASE,
)
TEXTUAL_DOI_IN_HTML = re.compile(
    r"(?:doi\.org/|\bdoi\s*:\s*)(10\.\d{4,9}/[^\s\"'<>?#]+)", re.IGNORECASE
)

TRIM_TAIL = ".,;:)}]>" + "\u2019\u201d" + "\"'"


# --------------------------------------------------------------------------- #
# Result container
# --------------------------------------------------------------------------- #

@dataclass
class DoiResult:
    ok: bool = False
    doi: str | None = None
    source: str | None = None        # which rung of the ladder hit
    matched: str | None = None       # raw candidate before normalization
    target: str | None = None        # what the user gave us
    resolved_url: str | None = None  # final URL after redirects
    verified: bool = False           # the registry confirmed it exists
    verified_via: str | None = None  # "crossref" | "datacite" | None
    metadata: dict[str, Any] = field(default_factory=dict)
    candidates: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    error: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# --------------------------------------------------------------------------- #
# Normalization helpers
# --------------------------------------------------------------------------- #

def _clean_doi(raw: str) -> str:
    """Trim wrapper punctuation / trailing junk from a raw DOI candidate."""
    s = raw.strip()
    s = s.lstrip("\"'<([{")
    s = s.rstrip(TRIM_TAIL)
    for prefix in ("https://doi.org/", "http://doi.org/",
                   "https://dx.doi.org/", "http://dx.doi.org/",
                   "doi.org/", "dx.doi.org/", "doi:", "DOI:", "doi "):
        if s.lower().startswith(prefix.lower()):
            s = s[len(prefix):]
    s = s.strip().rstrip(TRIM_TAIL)
    # A closing ")" is only junk if it is unbalanced.
    while s.endswith(")") and s.count(")") > s.count("("):
        s = s[:-1]
    while s.endswith("]") and s.count("]") > s.count("["):
        s = s[:-1]
    s = s.rstrip(TRIM_TAIL)
    return s


def _unhyphenate(text: str) -> str:
    """Join words/DOIs split across line breaks: "10.1000/xyz-\\n123" -> one line."""
    t = re.sub(r"-\s*\n\s*", "-", text)
    t = re.sub(r"\s*\n\s*", "", t)
    return t


def _repair_linebreaks(text: str) -> str:
    """Rebuild lines that a DOI got wrapped across, one pair at a time.

    Yields a compact candidate instead of one giant joined blob, e.g.
    "doi:10.3390/cancers11-\n040532" -> "10.3390/cancers11-040532".
    """
    lines = text.splitlines()
    out: list[str] = []
    for i in range(len(lines) - 1):
        a = lines[i].strip()
        b = lines[i + 1].strip()
        if not a or not b or not re.search(r"10\.\d{4,9}/\S*$", a):
            continue
        if re.match(r"^[\w\-./()\[\];:]+$", b):
            out.append(a + b.lstrip("-") if a.endswith("-") else a + b)
    return "\n".join(out)


def _scan_blob(blob: str, limit: int = 200) -> list[str]:
    got: list[str] = []
    for m in DOI_IN_TEXT.finditer(blob):
        cand = next((g for g in m.groups() if g), None)
        if not cand:
            continue
        cand = _clean_doi(cand)
        if len(cand) > limit:
            cand = _clean_doi(cand[:limit])
        if _looks_like_doi(cand):
            got.append(cand)
    return got


def extract_doi_candidates(text: str) -> list[str]:
    """All plausible DOIs in arbitrary text, best-first and de-duplicated.

    Order: as-printed, then line-break repairs, then a fully de-hyphenated
    blob (last resort, produces long/noisy candidates that the registry
    check will reject if they are wrong).
    """
    if not text:
        return []
    passes = (
        _scan_blob(_repair_linebreaks(text))[:2],   # strongest signal: DOI wrapped
        _scan_blob(text),
        _scan_blob(_unhyphenate(text), limit=120),
    )
    out: list[str] = []
    seen: set[str] = set()
    for group in passes:
        for cand in group:
            key = cand.lower()
            if key not in seen:
                seen.add(key)
                out.append(cand)
    return out


def extract_doi_from_text(text: str) -> str | None:
    """First plausible DOI in arbitrary text (paper header, HTML, PDF page text)."""
    cands = extract_doi_candidates(text)
    return cands[0] if cands else None


def _looks_like_doi(s: str) -> bool:
    return bool(re.match(r"^10\.\d{4,9}/\S+$", s)) and len(s) > 7


def _looks_like_url(s: str) -> bool:
    return bool(re.match(r"^https?://", s, re.IGNORECASE))


# --------------------------------------------------------------------------- #
# HTTP
# --------------------------------------------------------------------------- #

def _headers(mailto: str) -> dict[str, str]:
    return {
        "User-Agent": UA.format(mailto=mailto),
        "Accept": "text/html,application/xhtml+xml,application/pdf,"
                  "application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }


def _get(url: str, mailto: str, timeout: int = TIMEOUT, stream: bool = True):
    import requests

    return requests.get(
        url,
        headers=_headers(mailto),
        timeout=timeout,
        allow_redirects=True,
        stream=stream,
    )


# --------------------------------------------------------------------------- #
# Ladder steps
# --------------------------------------------------------------------------- #

def _from_doi_url(url: str) -> str | None:
    """Rung (a): the URL is a doi.org resolver link."""
    try:
        p = urllib.parse.urlparse(url)
    except ValueError:
        return None
    host = (p.netloc or "").lower()
    if host in {"doi.org", "www.doi.org", "dx.doi.org", "www.dx.doi.org"}:
        cand = _clean_doi(urllib.parse.unquote(p.path.lstrip("/")))
        if _looks_like_doi(cand):
            return cand
    return None


def _from_url_body(url: str) -> str | None:
    """Rung (b): a DOI-shaped string sitting in the URL path or query."""
    try:
        p = urllib.parse.urlparse(url)
    except ValueError:
        return None
    haystacks = [urllib.parse.unquote(p.path), urllib.parse.unquote(p.query),
                 urllib.parse.unquote(p.fragment)]
    for h in haystacks:
        for m in DOI_IN_URL.finditer(h or ""):
            cand = _clean_doi(m.group(0))
            if _looks_like_doi(cand):
                return cand
    return None


def _from_meta_tags(html: str) -> str | None:
    """citation_doi / dc.identifier / prism.doi meta tags, or JSON-LD."""
    for pat in META_PATTERNS:
        for tag in pat.findall(html):
            m = re.search(r"content\s*=\s*[\"']([^\"']+)[\"']", tag, re.IGNORECASE)
            if not m:
                continue
            val = m.group(1).strip()
            found = extract_doi_from_text(val) or _clean_doi(val)
            if _looks_like_doi(found):
                return found
    for rx in (JSONLD_DOI, JSONLD_SAMEAS):
        m = rx.search(html)
        if m:
            cand = _clean_doi(m.group(1))
            if _looks_like_doi(cand):
                return cand
    return None


def _from_content_disposition(headers: Any) -> str | None:
    cd = ""
    for k, v in (headers or {}).items():
        if k.lower() == "content-disposition":
            cd = v
            break
    if not cd:
        return None
    m = re.search(r"filename\*?=(?:UTF-8''|\")?([^\";]+)", cd, re.IGNORECASE)
    if not m:
        return None
    name = urllib.parse.unquote(m.group(1))
    # A filename cannot hold "/", so publishers write "10.1000_abc123.pdf".
    variants = [name, re.sub(r"\b(10\.\d{4,9})_", r"\1/", name)]
    for variant in variants:
        cand = extract_doi_from_text(variant)
        if not cand:
            continue
        cand = re.sub(r"\.(pdf|xml|html?|nxml|epub)$", "", cand, flags=re.IGNORECASE)
        if _looks_like_doi(cand):
            return cand
    return None


def extract_pdf_text(data: bytes, pages: int = PDF_HEAD_PAGES) -> str:
    """Extract text from only the first `pages` pages of a PDF."""
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    chunks: list[str] = []
    total = len(reader.pages)
    for i in range(min(pages, total)):
        try:
            chunks.append(reader.pages[i].extract_text() or "")
        except Exception as exc:                      # pragma: no cover
            chunks.append("")
            sys.stderr.write(f"[warn] page {i+1} text extraction failed: {exc}\n")
    return "\n".join(chunks)


def _is_pdf_response(resp, url: str) -> bool:
    ctype = (resp.headers.get("Content-Type") or "").lower()
    if "application/pdf" in ctype or "application/x-pdf" in ctype:
        return True
    if ctype.startswith("text/html"):
        return False
    return urllib.parse.urlparse(str(resp.url or url)).path.lower().endswith(".pdf")


def _pdf_candidates_from_bytes(data: bytes, pages: int) -> list[str]:
    try:
        text = extract_pdf_text(data, pages=pages)
    except Exception as exc:
        sys.stderr.write(f"[warn] could not parse PDF: {exc}\n")
        return []
    if not text.strip():
        return []
    return extract_doi_candidates(text)


# --------------------------------------------------------------------------- #
# CrossRef
# --------------------------------------------------------------------------- #

def crossref_lookup(doi: str, mailto: str, timeout: int = TIMEOUT) -> dict | None:
    """Return the CrossRef 'message' dict for `doi`, or None if not found."""
    import requests

    url = "https://api.crossref.org/works/" + urllib.parse.quote(doi, safe="/")
    headers = {
        "User-Agent": UA.format(mailto=mailto),
        "Accept": "application/json",
    }
    params = {}
    if mailto and "@" in mailto:
        params["mailto"] = mailto
    try:
        r = requests.get(url, headers=headers, params=params, timeout=timeout)
    except Exception as exc:
        sys.stderr.write(f"[warn] CrossRef request failed: {exc}\n")
        return None
    if r.status_code != 200:
        return None
    try:
        return r.json().get("message")
    except ValueError:
        return None


def _summarize(msg: dict) -> dict[str, Any]:
    def _first(v):
        if isinstance(v, list):
            return v[0] if v else None
        return v

    title = _first(msg.get("title")) or ""
    authors: list[str] = []
    for a in msg.get("author", []) or []:
        name = " ".join(x for x in (a.get("given"), a.get("family")) if x)
        if not name:
            name = a.get("name") or ""
        if name:
            authors.append(name.strip())

    year = None
    for key in ("published-print", "published-online", "issued", "created"):
        parts = (msg.get(key) or {}).get("date-parts")
        if parts and parts[0] and parts[0][0]:
            year = parts[0][0]
            break

    return {
        "title": title.strip(),
        "authors": authors,
        "year": year,
        "container": (_first(msg.get("container-title")) or "").strip(),
        "publisher": (msg.get("publisher") or "").strip(),
        "type": msg.get("type"),
        "url": msg.get("URL") or f"https://doi.org/{msg.get('DOI','')}",
        "doi": msg.get("DOI"),
        "volume": msg.get("volume"),
        "issue": msg.get("issue"),
        "pages": msg.get("page"),
        "citation_count": msg.get("is-referenced-by-count"),
    }


ARXIV_ID_RX = re.compile(
    r"arxiv\.org/(?:abs|pdf|html|format)/([a-z\-]+(?:\.[a-z]{2})?/\d{7}|\d{4}\.\d{4,5})",
    re.IGNORECASE,
)


def _from_arxiv(url: str) -> str | None:
    """Last-resort rung: an arXiv URL/PDF has a registered DOI 10.48550/arXiv.<id>.

    arXiv mints these with DataCite (not CrossRef), so they are verified there.
    """
    m = ARXIV_ID_RX.search(url or "")
    if not m:
        return None
    ident = m.group(1)
    # arXiv DOIs never carry the version suffix.
    ident = re.sub(r"v\d+$", "", ident)
    return f"10.48550/arXiv.{ident}"


def datacite_lookup(doi: str, mailto: str, timeout: int = TIMEOUT) -> dict | None:
    """Return a CrossRef-shaped message dict from DataCite, or None."""
    import requests

    url = "https://api.datacite.org/dois/" + urllib.parse.quote(doi, safe="/")
    try:
        r = requests.get(url, headers={"User-Agent": UA.format(mailto=mailto),
                                       "Accept": "application/json"}, timeout=timeout)
    except Exception as exc:
        sys.stderr.write(f"[warn] DataCite request failed: {exc}\n")
        return None
    if r.status_code != 200:
        return None
    try:
        a = r.json()["data"]["attributes"]
    except (ValueError, KeyError, TypeError):
        return None
    return {
        "DOI": a.get("doi"),
        "title": [t.get("title", "") for t in (a.get("titles") or [])][:1],
        "author": [{"name": c.get("name", "")} for c in (a.get("creators") or [])],
        "container-title": [a.get("publisher") or ""],
        "publisher": a.get("publisher") or "",
        "type": a.get("types", {}).get("resourceTypeGeneral", "").lower() or None,
        "URL": a.get("url") or f"https://doi.org/{a.get('doi', doi)}",
        "issued": {"date-parts": [[a.get("publicationYear")]]},
    }


def verify_doi(doi: str, mailto: str, timeout: int = TIMEOUT) -> tuple[dict | None, str | None]:
    """Confirm a DOI exists: CrossRef first, then DataCite (arXiv/Zenodo DOIs).

    Returns (message, registry) where registry is "crossref" | "datacite" | None.
    """
    msg = crossref_lookup(doi, mailto, timeout)
    if msg:
        return msg, "crossref"
    msg = datacite_lookup(doi, mailto, timeout)
    if msg:
        return msg, "datacite"
    return None, None


def tidy_doi(doi: str) -> str:
    """Cosmetic casing fix for DOIs whose canonical registry form is all-lower."""
    if doi.lower().startswith("10.48550/arxiv."):
        return "10.48550/arXiv." + doi.split("/", 1)[1].split(".", 1)[1]
    return doi


# --------------------------------------------------------------------------- #
# The ladder
# --------------------------------------------------------------------------- #

def detect_candidates(target: str, mailto: str, timeout: int = TIMEOUT,
                      pages: int = PDF_HEAD_PAGES,
                      result: DoiResult | None = None) -> list[tuple[str, str]]:
    """Run the detection ladder, returning [(doi, rung_label), ...] in order."""
    res = result if result is not None else DoiResult(target=target)
    found: list[tuple[str, str]] = []

    # ---- local file -------------------------------------------------------- #
    path = os.path.expanduser(target.strip().strip("'\""))
    if not _looks_like_url(path) and os.path.isfile(path):
        res.notes.append(f"local file: {path}")
        with open(path, "rb") as fh:
            data = fh.read(MAX_PDF_BYTES)
        cands_ = _pdf_candidates_from_bytes(data, pages)
        if cands_:
            found.extend((c, "local-pdf") for c in cands_)
        else:
            res.notes.append("no DOI in the first pages of the local file")
        return found

    if not _looks_like_url(target):
        # Maybe the user pasted a bare DOI, or "doi:10.x/y" with no URL.
        for cand in extract_doi_candidates(target):
            found.append((cand, "pasted-text"))
        if found:
            return found
        res.notes.append("target is neither a URL nor an existing local file")
        return found

    # ---- rung (a): doi.org resolver URL ----------------------------------- #
    cand = _from_doi_url(target)
    if cand:
        found.append((cand, "doi.org-url"))

    # ---- rung (b): DOI-shaped string in the URL --------------------------- #
    cand = _from_url_body(target)
    if cand:
        found.append((cand, "doi-in-url"))

    # ---- rung (c)/(d): fetch and inspect ---------------------------------- #
    try:
        resp = _get(target, mailto, timeout=timeout)
    except Exception as exc:
        res.notes.append(f"fetch failed: {exc}")
        c = _from_arxiv(target)
        if c:
            found.append((c, "arxiv-id"))
            res.candidates = [d for d, _ in found]
        return found

    res.resolved_url = str(resp.url)

    # (c1) final URL after redirects
    final = str(resp.url)
    if final != target:
        for getter, label in ((_from_doi_url, "redirect-url"),):
            c = getter(final)
            if c:
                found.append((c, label))
        c = _from_url_body(final)
        if c:
            found.append((c, "redirect-url"))

    # (c2) Content-Disposition filename (works for PDF downloads too)
    c = _from_content_disposition(resp.headers)
    if c:
        found.append((c, "content-disposition"))

    ctype = (resp.headers.get("Content-Type") or "").lower()

    if _is_pdf_response(resp, target) or "pdf" in ctype:
        # ---- rung (d): it's a PDF, but only look at the first pages ------- #
        try:
            data = resp.raw.read(MAX_PDF_BYTES, decode_content=True) if resp.raw else resp.content
        except Exception:
            data = resp.content
        cands_ = _pdf_candidates_from_bytes(data, pages)
        if cands_:
            found.extend((c, "pdf-url") for c in cands_)
        else:
            res.notes.append("PDF fetched but no DOI in the first pages")
    else:
        # ---- rung (c): HTML meta tags / JSON-LD ---------------------------- #
        try:
            html = resp.content[:MAX_BYTES_FOR_HTML].decode(
                resp.encoding or "utf-8", errors="replace")
        except Exception:
            html = ""
        c = _from_meta_tags(html)
        if c:
            found.append((c, "meta-tag"))
        if not c:
            for c in extract_doi_candidates(html[:400_000])[:3]:
                found.append((c, "html-text"))

    # ---- rung (f): arXiv URL whose PDF carries no printed DOI -------------- #
    if not found:
        c = _from_arxiv(target)
        if c:
            found.append((c, "arxiv-id"))

    # de-dupe, preserve order
    seen: set[str] = set()
    uniq: list[tuple[str, str]] = []
    for d, label in found:
        key = d.lower()
        if key not in seen:
            seen.add(key)
            uniq.append((d, label))
    res.candidates = [d for d, _ in uniq]
    return uniq


def detect(target: str, mailto: str | None = None, timeout: int = TIMEOUT,
           pages: int = PDF_HEAD_PAGES, verify: bool = True,
           max_candidates: int = 6) -> DoiResult:
    """Full pipeline: detect a DOI, then validate/normalize it via CrossRef."""
    mailto = mailto or os.environ.get("CROSSREF_MAILTO") or "noreply@example.com"
    res = DoiResult(target=target)

    try:
        cands = detect_candidates(target, mailto, timeout=timeout,
                                  pages=pages, result=res)
    except Exception as exc:
        res.error = f"detection error: {exc}"
        return res

    if not cands:
        res.error = "no DOI found"
        return res

    chosen: tuple[str, str] | None = None
    msg: dict | None = None
    registry: str | None = None

    for cand, label in cands[:max_candidates]:
        if not verify:
            chosen = (cand, label)
            break
        m, reg = verify_doi(cand, mailto, timeout=timeout)
        if m:
            chosen, msg, registry = (cand, label), m, reg
            break
        res.notes.append(f"no CrossRef/DataCite record for {cand} (rung {label})")

    if chosen is None:
        res.matched = cands[0][0]
        if verify:
            res.error = ("candidate DOI(s) found but none resolved at CrossRef: "
                         + ", ".join(c for c, _ in cands[:max_candidates]))
        else:
            res.error = "no DOI found"
        return res

    doi, label = chosen
    res.ok = True
    res.doi = tidy_doi((msg or {}).get("DOI") or doi)   # registry's canonical form
    res.source = label
    res.matched = doi
    res.verified = msg is not None
    res.verified_via = registry
    res.metadata = _summarize(msg) if msg else {}
    return res


# --------------------------------------------------------------------------- #
# Output
# --------------------------------------------------------------------------- #

def _verified_label(res: "DoiResult") -> str:
    reg = {"crossref": "CrossRef", "datacite": "DataCite"}.get(res.verified_via or "")
    return f"  (verified at {reg})" if reg else "  (verified)"


def format_human(res: DoiResult) -> str:
    if not res.ok:
        lines = ["No DOI found."]
        if res.error:
            lines.append(f"  reason: {res.error}")
        for n in res.notes:
            lines.append(f"  note: {n}")
        if res.candidates:
            lines.append("  candidates tried: " + ", ".join(res.candidates))
        return "\n".join(lines)

    m = res.metadata or {}
    lines = [
        f"DOI: {res.doi}",
        f"  found via   : {res.source}"
        + (_verified_label(res) if res.verified else "  (NOT verified)"),
    ]
    if res.resolved_url:
        lines.append(f"  final URL   : {res.resolved_url}")
    if m:
        if m.get("title"):
            lines.append(f"  title       : {m['title']}")
        authors = m.get("authors") or []
        if authors:
            shown = ", ".join(authors[:6])
            if len(authors) > 6:
                shown += f", et al. ({len(authors)} authors)"
            lines.append(f"  authors     : {shown}")
        if m.get("year"):
            lines.append(f"  year        : {m['year']}")
        if m.get("container"):
            lines.append(f"  journal     : {m['container']}")
        if m.get("publisher"):
            lines.append(f"  publisher   : {m['publisher']}")
        if m.get("type"):
            lines.append(f"  type        : {m['type']}")
        if m.get("url"):
            lines.append(f"  url         : {m['url']}")
    for n in res.notes:
        lines.append(f"  note: {n}")
    return "\n".join(lines)


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="doi.py",
        description="Autodetect a DOI from a link or local PDF and resolve it via CrossRef.",
        epilog=(
            "examples:\n"
            "  python3 doi.py https://doi.org/10.1371/journal.pone.0173466\n"
            "  python3 doi.py https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0173466\n"
            "  python3 doi.py https://arxiv.org/pdf/1706.03762v5\n"
            "  python3 doi.py ~/Downloads/paper.pdf\n"
            "  python3 doi.py --json https://doi.org/10.1038/nature14539\n"
            "  cat link.txt | python3 doi.py -\n"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument("target", nargs="?",
                   help="URL, path to a local PDF, or a bare DOI. "
                        "Use '-' to read it from stdin.")
    p.add_argument("--json", action="store_true",
                   help="print machine-readable JSON instead of text")
    p.add_argument("--mailto", default=os.environ.get("CROSSREF_MAILTO", ""),
                   help="your email for CrossRef's polite pool "
                        "(or set CROSSREF_MAILTO)")
    p.add_argument("--timeout", type=int, default=TIMEOUT, help="seconds per request")
    p.add_argument("--pages", type=int, default=PDF_HEAD_PAGES,
                   help="how many leading PDF pages to scan (default: 2)")
    p.add_argument("--no-verify", action="store_true",
                   help="skip CrossRef validation (fast, but unchecked)")
    p.add_argument("--quiet", action="store_true",
                   help="print only the DOI on success")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    target = args.target
    if target in (None, "-"):
        if sys.stdin is None or sys.stdin.isatty():
            if target is None:
                sys.stderr.write(
                    "error: no target given.\n"
                    "usage: python3 doi.py <URL | /path/to/paper.pdf | DOI>\n"
                    "Try: python3 doi.py --help\n")
                return 2
            sys.stderr.write("error: stdin is a terminal, nothing to read.\n")
            return 2
        target = sys.stdin.read().strip()
        if not target:
            sys.stderr.write("error: empty input on stdin.\n")
            return 2

    target = target.strip()
    # Tolerate a pasted line with surrounding text: pull out the first URL.
    if not _looks_like_url(target) and not os.path.isfile(os.path.expanduser(target)):
        m = re.search(r"https?://\S+", target)
        if m:
            target = m.group(0)

    res = detect(target, mailto=args.mailto or None, timeout=args.timeout,
                 pages=args.pages, verify=not args.no_verify)

    if args.json:
        print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))
    elif args.quiet and res.ok:
        print(res.doi)
    else:
        print(format_human(res))

    if not res.ok:
        sys.stderr.write(f"\nCould not determine a DOI from: {target}\n")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
