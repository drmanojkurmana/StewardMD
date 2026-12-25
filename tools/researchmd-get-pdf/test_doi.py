#!/usr/bin/env python3
"""Offline tests for doi.py: DOI regex, line-break repair, URL handling. No network."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import doi  # noqa: E402

CASES = [
    ("doi:10.1000/xyz123", "10.1000/xyz123"),
    ("DOI 10.1038/nature14539)", "10.1038/nature14539"),
    ("https://doi.org/10.1371/journal.pone.0173466.", "10.1371/journal.pone.0173466"),
    ("braces: (10.1016/S0140-6736(20)30183-5)", "10.1016/S0140-6736(20)30183-5"),
    # DOI wrapped across a line break, hyphen already in the suffix
    ("doi:10.3390/cancers11-\n040532\nmore text", "10.3390/cancers11-040532"),
    # DOI wrapped across a line break with no hyphen
    ("doi:10.1371/journal.pone.\n0173466\nAbstract", "10.1371/journal.pone.0173466"),
    # DOI at end of line, prose after it
    ("DOI: 10.1038/nature14539\nAbstract text", "10.1038/nature14539"),
    ("no doi here at all", None),
]

URL_CASES = [
    ("https://doi.org/10.1371/journal.pone.0173466", "10.1371/journal.pone.0173466", "_from_doi_url"),
    ("https://dx.doi.org/10.1038/nature14539", "10.1038/nature14539", "_from_doi_url"),
    ("https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0173466",
     "10.1371/journal.pone.0173466", "_from_url_body"),
    ("https://www.mdpi.com/2072-6694/11/4/532", None, "_from_doi_url"),
]

META_HTML = '''<html><head>
<meta name="citation_doi" content="10.3390/cancers11040532" />
</head><body>x</body></html>'''

JSONLD_HTML = '''<html><head><script type="application/ld+json">
{"@type": "ScholarlyArticle", "doi": "10.1038/nature14539"}
</script></head></html>'''

ARXIV_CASES = [
    ("https://arxiv.org/pdf/1706.03762v5", "10.48550/arXiv.1706.03762"),
    ("https://arxiv.org/abs/1706.03762", "10.48550/arXiv.1706.03762"),
    ("https://example.com/paper.pdf", None),
]


def main() -> int:
    failed = 0

    for text, want in CASES:
        got = doi.extract_doi_from_text(text)
        ok = got == want
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  extract_doi_from_text({text[:40]!r}) -> {got!r}")

    for url, want, fn_name in URL_CASES:
        got = getattr(doi, fn_name)(url)
        ok = got == want
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  {fn_name}({url[:52]!r}) -> {got!r}")

    got = doi._from_meta_tags(META_HTML)
    ok = got == "10.3390/cancers11040532"
    failed += not ok
    print(f"{'PASS' if ok else 'FAIL'}  _from_meta_tags(citation_doi) -> {got!r}")

    got = doi._from_meta_tags(JSONLD_HTML)
    ok = got == "10.1038/nature14539"
    failed += not ok
    print(f"{'PASS' if ok else 'FAIL'}  _from_meta_tags(json-ld) -> {got!r}")

    for url, want in ARXIV_CASES:
        got = doi._from_arxiv(url)
        ok = got == want
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  _from_arxiv({url!r}) -> {got!r}")

    got = doi._from_content_disposition(
        {"Content-Disposition": 'attachment; filename="10.1000_abc123.pdf"'})
    ok = got == "10.1000/abc123"
    failed += not ok
    print(f"{'PASS' if ok else 'FAIL'}  _from_content_disposition -> {got!r}")

    total = len(CASES) + len(URL_CASES) + 2 + len(ARXIV_CASES) + 1
    print(f"\n{total - failed}/{total} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
