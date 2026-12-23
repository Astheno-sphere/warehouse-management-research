// Canonical JSON + SHA-256 for warehouse.event/2.0 digest fixtures.
// Canonical form: object keys sorted, no whitespace, UTF-8, non-finite banned.
// Fixture keys are ASCII so Python sort_keys and JS default sort agree.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export function canonicalJson(value) {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite number");
    return JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
  }
  throw new Error("unsupported type " + typeof value);
}

export function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

if (process.argv[1] && process.argv[1].endsWith("canonical_digest.mjs")) {
  const fixtures = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const out = {};
  for (const fixture of fixtures.fixtures) {
    out[fixture.name] = sha256Hex(canonicalJson(fixture.value));
  }
  process.stdout.write(JSON.stringify(out) + "\n");
}
