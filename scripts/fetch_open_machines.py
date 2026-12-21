#!/usr/bin/env python3
"""Fetch open-source machine assets listed in library/open-machines.json.

Each asset is pinned to a commit SHA, a raw URL, a byte size and a sha256 hash.
Binaries and CAD files stay out of git; this script downloads them on demand
and refuses files whose hash does not match the manifest.

Only the Python standard library is used.

Examples:
    python scripts/fetch_open_machines.py --list
    python scripts/fetch_open_machines.py --list --only ur-ros2-description
    python scripts/fetch_open_machines.py --only ur-ros2-description robotiq-hande
    python scripts/fetch_open_machines.py --dest assets/open-machines
    python scripts/fetch_open_machines.py --licences-only
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "library" / "open-machines.json"
USER_AGENT = "warehouse-open-machines/1.0 (+https://github.com/Astheno-sphere/warehouse-management-research)"
DEFAULT_DEST = ROOT / "assets" / "open-machines"


def load_manifest(path: Path = MANIFEST) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def asset_url(machine: dict, asset: dict) -> str:
    if asset.get("url"):
        return asset["url"]
    return f"https://raw.githubusercontent.com/{machine['repo']}/{machine['commit']}/{asset['path']}"


def select_machines(data: dict, only: list[str] | None) -> list[dict]:
    machines = data["machines"]
    if not only:
        return machines
    known = {m["id"] for m in machines}
    unknown = [name for name in only if name not in known]
    if unknown:
        raise SystemExit(f"unknown machine id(s): {unknown}; valid: {sorted(known)}")
    return [m for m in machines if m["id"] in only]


def download(url: str, timeout: int = 90) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def print_list(machines: list[dict]) -> None:
    for m in machines:
        lic = m["license"]["spdx"]
        print(f"{m['id']:22} {m['role']:26} {lic:16} ★{m.get('stars', 0):<6} {m['repo']}")
        for a in m["assets"]:
            print(f"    {a['kind']:8} {a['size_bytes']:>9} B  {a['path']}")
        print(f"    story: {m['solwr_mapping']}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Download pinned assets for the open machines manifest")
    parser.add_argument("--manifest", default=str(MANIFEST), help="path to open-machines.json")
    parser.add_argument("--dest", default=str(DEFAULT_DEST), help="download folder (default assets/open-machines)")
    parser.add_argument("--only", nargs="+", help="machine ids to process")
    parser.add_argument("--list", action="store_true", help="show manifest entries and asset paths, do not download")
    parser.add_argument("--licences-only", action="store_true", help="download only licence and notice files")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)

    manifest_path = Path(args.manifest)
    data = load_manifest(manifest_path)
    machines = select_machines(data, args.only)

    if args.list:
        print_list(machines)
        return 0

    dest = Path(args.dest)
    downloaded = skipped = failed = 0
    for m in machines:
        for a in m["assets"]:
            if args.licences_only and a["kind"] != "license":
                continue
            target = dest / m["id"] / a["path"]
            if target.exists() and target.stat().st_size == a["size_bytes"] and sha256_file(target) == a["sha256"]:
                skipped += 1
                continue
            url = asset_url(m, a)
            try:
                blob = download(url)
            except urllib.error.HTTPError as exc:
                failed += 1
                print(f"FAIL  {m['id']}/{a['path']}: HTTP {exc.code} ({url})", file=sys.stderr)
                continue
            except urllib.error.URLError as exc:
                failed += 1
                print(f"FAIL  {m['id']}/{a['path']}: {exc.reason}", file=sys.stderr)
                continue
            digest = hashlib.sha256(blob).hexdigest()
            if len(blob) != a["size_bytes"] or digest != a["sha256"]:
                failed += 1
                print(
                    f"HASH  {m['id']}/{a['path']}: manifest size={a['size_bytes']} sha256={a['sha256'][:12]} "
                    f"got size={len(blob)} sha256={digest[:12]}",
                    file=sys.stderr,
                )
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(blob)
            downloaded += 1
            if not args.quiet:
                print(f"ok    {m['id']}/{a['path']} ({len(blob)} B)")

    print(f"done: downloaded={downloaded} already_ok={skipped} failed={failed} dest={dest}")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
