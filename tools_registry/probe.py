import argparse, json
from .registry import probe_all
if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("--json", action="store_true"); p.parse_args()
    print(json.dumps(probe_all(), indent=2))
