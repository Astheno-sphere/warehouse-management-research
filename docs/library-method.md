# Library method

How `library/` is built, and what it does not claim. Checked 2026-12-21.

## Frontier systems (`library/frontier-systems.json`)

- Every system entry carries a `source` URL that was actually retrieved
  when the entry was added. URLs are copied verbatim, never constructed
  from a domain.
- Vendor or trade-press numbers live under `reported` and stay labelled
  as reported. If the retrieved snippet does not support a number,
  `reported` is empty and only the task is described, as far as the
  snippet supports it.
- `architecture` is one of the declared architecture ids. New
  architectures (mobile-manipulator, humanoid, sortation) were added
  only with a stated trade-off, because those systems do not fit the
  original fixed / goods-to-person / AMR split honestly.
- Country is recorded only where the cited source supports it;
  otherwise it says so instead of guessing.

## Curated problems (`library/problems.json`)

Each problem maps a logistics pain to the mechanical/software design
question it creates, where it is seen, and the robot class it implies.
New problems are added only when genuinely distinct, not rewordings.

## Scraped problems (`library/problems-scraped.json`)

Primary route, OpenAlex keyless:

```bash
python3 scripts/scrape_problems.py --query "warehouse robot congestion" --limit 10
```

The script queries OpenAlex, keeps title as published, year, DOI and
citation count, and dedupes by OpenAlex ID. Nothing is summarised into
existence.

2026-12-21 deepening run: OpenAlex returned HTTP 429 (rate limit) on
the first query. It was not retried or hammered. To reach the target
depth honestly, the remaining records were scraped from Crossref
instead: journal-article metadata, 2015 or later, title relevance gate
(warehouse/intralogistics, or robot + logistics/fulfilment/picking),
DOI required, deduped by DOI and normalised title, across 12 queries
(congestion/fleet, slotting, order batching, AMR safety, cold chain,
piece picking/grasping, palletising, returns, energy, digital twin,
human-robot collaboration, layout). Those records are tagged
`source: crossref` with `openalex_id: crossref:<doi>` so the existing
dedupe script keeps working; original records are tagged
`source: openalex`. Provenance is per record, never blended.

## IP boundary

- Fetching means metadata and permissively licensed material with the
  licence recorded (`library/open-source-repos.json`).
- Patented or proprietary mechanisms (for example a vendor's picking
  mechanism) are studied as problems and prior art to design around,
  never copied as geometry, diagrams or code.
- Paper titles and DOIs are bibliographic facts; full texts are not
  reproduced.

## Known limits

- Trade-press snippets are weaker evidence than vendor datasheets or
  filings; entries sourced that way describe task and architecture,
  not verified performance.
- Crossref title search is noisier than OpenAlex full-text search;
  the relevance gate reduces but does not eliminate off-topic records.
  Treat scraped records as a reading list with provenance, not as
  vetted findings.
- Citation counts are as returned at scrape time and will drift.
- The library is a map of the frontier, not a procurement shortlist:
  no prices, no availability, no site fit is claimed.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
