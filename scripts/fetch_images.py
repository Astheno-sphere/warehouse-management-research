"""Fetch licence-recorded images from library/images.json into library/assets/images/.
Binaries stay out of git; the manifest carries licence, author and source page."""
import hashlib, json, pathlib, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent.parent
def main():
    data = json.loads((ROOT/"library/images.json").read_text())
    dest = ROOT/"library/assets/images"; dest.mkdir(parents=True, exist_ok=True)
    for img in data["images"]:
        out = dest/img["file"]
        req = urllib.request.Request(img["thumb_url"], headers={"User-Agent":"warehouse-research/1.0"})
        blob = urllib.request.urlopen(req, timeout=60).read()
        out.write_bytes(blob)
        print(img["file"], len(blob), hashlib.sha256(blob).hexdigest()[:16], img["licence"])
if __name__ == "__main__":
    main()
