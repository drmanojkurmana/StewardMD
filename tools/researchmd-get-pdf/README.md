# ResearchMD Get PDF: local DOI autodetect

Helper for the **ResearchMD -> Read Study -> Get PDF** step, where the study card needs a DOI
before it can call `POST /v1/projects/{pid}/papers/fetch-pdf` (`functions/api/research/_pdf_fetch.js`).

Paste a link or drop a local PDF; it finds the DOI and resolves the metadata through CrossRef.
Nothing is sent anywhere except the page you pasted and the CrossRef/DataCite APIs.

## Usage

```sh
python3 tools/researchmd-get-pdf/doi.py "<link, bare DOI, or /path/to/paper.pdf>"
```

```sh
python3 tools/researchmd-get-pdf/doi.py https://doi.org/10.1371/journal.pone.0173466
python3 tools/researchmd-get-pdf/doi.py https://www.mdpi.com/2072-6694/11/4/532
python3 tools/researchmd-get-pdf/doi.py https://www.mdpi.com/2072-6694/11/4/532/pdf
python3 tools/researchmd-get-pdf/doi.py ~/Downloads/paper.pdf
python3 tools/researchmd-get-pdf/doi.py --json https://doi.org/10.1038/nature14539
python3 tools/researchmd-get-pdf/doi.py --quiet https://doi.org/10.1038/nature14539   # DOI only
cat link.txt | python3 tools/researchmd-get-pdf/doi.py -
```

Requires `requests` and `pypdf` (`python3 -m pip install requests pypdf`; `fonttools` silences
pypdf CFF font warnings on some publisher PDFs).

## Detection ladder (first hit wins)

| rung | signal | label |
|------|--------|-------|
| a | `doi.org` / `dx.doi.org` URL, prefix stripped | `doi.org-url` |
| b | `10.\d{4,9}/...` in the URL path or query | `doi-in-url` |
| c | page fetch: final redirected URL, `citation_doi` / `dc.identifier` / `prism.doi` meta, JSON-LD, Content-Disposition filename | `meta-tag`, `content-disposition`, `redirect-url` |
| d | response is a PDF: text from the **first 2 pages only**, then DOI regex | `pdf-url` |
| e | local PDF path, same as (d), no download | `local-pdf` |
| f | fetched arXiv PDF with no DOI printed in it: `10.48550/arXiv.<id>` | `arxiv-id` |

Every candidate is validated and normalised through `api.crossref.org/works/<doi>` before it is
printed, so a hit is a real DOI, not just a regex match. Rung (f) validates at DataCite, since
arXiv mints those DOIs there. If one rung's candidate is bogus the next candidate is tried, which
is what makes line-wrapped DOIs work: the text is scanned as printed, then with pairwise
line-break repair, then fully de-hyphenated, and the registry decides.

Exit code 0 when a DOI is found and verified, 1 when nothing resolves, 2 on bad usage.

## Relation to the app's ladder

The app resolves a **known** DOI to bytes (R2 cache, Unpaywall, Europe PMC, SCI-Bot, Sci-Hub chain).
This tool is the step before it: getting the DOI out of whatever the study was pasted as.

## Tests

```sh
python3 tools/researchmd-get-pdf/test_doi.py     # offline, regex and line-break cases only
```
