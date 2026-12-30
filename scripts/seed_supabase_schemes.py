#!/usr/bin/env python3
"""Idempotently seed all schemes from rules/schemes.json into Supabase PostgreSQL via PostgREST.

Usage:
  $env:SUPABASE_URL = "https://<ref>.supabase.co"
  $env:SUPABASE_SERVICE_ROLE_KEY = "<service-role-key>"
  python scripts/seed_supabase_schemes.py
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCHEMES_PATH = ROOT / "rules" / "schemes.json"
BATCH_SIZE = 200


def main() -> None:
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        sys.exit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running this script.")

    schemes = json.loads(SCHEMES_PATH.read_text(encoding="utf-8"))
    print(f"Loaded {len(schemes)} schemes from {SCHEMES_PATH}")

    for i in range(0, len(schemes), BATCH_SIZE):
        chunk = schemes[i : i + BATCH_SIZE]
        rows = [
            {
                "scheme_id": s["id"],
                "name": s.get("name") or s["id"],
                "ministry": s.get("department") or "",
                "purpose": (s.get("criteria") or {}).get("other") or "",
                "category": s.get("category") or "General",
                "benefit_type": "",
                "application_url": s.get("official_link") or "",
                "official_source": s.get("source_file") or "",
                "last_verified": "",
                "criteria": s.get("criteria") or {},
            }
            for s in chunk
        ]
        req = urllib.request.Request(
            f"{url}/rest/v1/schemes?on_conflict=scheme_id",
            data=json.dumps(rows).encode("utf-8"),
            method="POST",
            headers={
                "Content-Type": "application/json",
                "apikey": key,
                "Authorization": f"Bearer {key}",
                "Prefer": "resolution=merge-duplicates,return=minimal",
            },
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status not in (200, 201, 204):
                sys.exit(f"Batch {i} failed with HTTP {resp.status}")
        print(f"Upserted {min(i + BATCH_SIZE, len(schemes))}/{len(schemes)}")

    print("Done seeding Supabase schemes table.")


if __name__ == "__main__":
    main()
