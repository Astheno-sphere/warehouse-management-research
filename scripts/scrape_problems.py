"""Scrape warehouse problems from OpenAlex (keyless) into the library.

Provenance is kept per record (OpenAlex ID, DOI, year). Nothing is
summarised into existence: titles are stored as published.
Usage: python3 scripts/scrape_problems.py --query "warehouse robot congestion" --limit 10
"""
from __future__ import annotations

import argparse
import json
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def scrape(query: str, limit: int) -> list[dict]:
    params = urllib.parse.urlencode({
        "search": query, "per-page": limit,
        "select": "id,title,publication_year,doi,cited_by_count"})
    req = urllib.request.Request(
        f"https://api.openalex.org/works?{params}",
        headers={"User-Agent": "warehouse-management-research (library scrape)"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.load(resp)
    return [{"query": query, "openalex_id": w["id"], "title": w["title"],
             "year": w["publication_year"], "doi": w.get("doi"),
             "cited_by_count": w.get("cited_by_count")}
            for w in data["results"]]


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--query", required=True)
    ap.add_argument("--limit", type=int, default=10)
    args = ap.parse_args()
    records = scrape(args.query, args.limit)
    out = ROOT / "library" / "problems-scraped.json"
    existing = json.loads(out.read_text()) if out.exists() else {"records": []}
    seen = {r["openalex_id"] for r in existing["records"]}
    fresh = [r for r in records if r["openalex_id"] not in seen]
    existing["records"].extend(fresh)
    out.write_text(json.dumps(existing, indent=2))
    print(f"{len(fresh)} new records -> {out} (total {len(existing['records'])})")
