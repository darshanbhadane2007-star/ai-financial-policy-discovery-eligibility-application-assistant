#!/usr/bin/env python3
"""Idempotently seed all schemes, full guide fields, and required_documents from
rules/schemes.json + rules/schemes_extracted.json into Supabase PostgreSQL via PostgREST.

Usage:
  python scripts/seed_supabase_schemes.py --dry-run
  $env:SUPABASE_URL = "https://<ref>.supabase.co"
  $env:SUPABASE_SERVICE_ROLE_KEY = "<service-role-or-secret-key>"
  python scripts/seed_supabase_schemes.py
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCHEMES_PATH = ROOT / "rules" / "schemes.json"
EXTRACTED_PATH = ROOT / "rules" / "schemes_extracted.json"
BATCH_SIZE = 200
DOC_BATCH_SIZE = 400


def _clean_text(val: object, max_len: int = 0) -> str:
    if not val:
        return ""
    s = re.sub(r"[ \t]+", " ", str(val)).strip()
    if max_len and len(s) > max_len:
        s = s[:max_len].rstrip()
    return s


def _split_lines(text: str, max_items: int = 20, max_len: int = 300) -> list[str]:
    if not text or text.strip().lower() == "not stated in source":
        return []
    parts = re.split(r"[\r\n]+", text)
    out: list[str] = []
    seen: set[str] = set()
    for p in parts:
        cleaned = re.sub(r"^[\s\-•*\d.)]+", "", p).strip()
        if len(cleaned) < 4:
            continue
        cleaned = cleaned[:max_len].rstrip()
        key = cleaned.lower()
        if key not in seen:
            seen.add(key)
            out.append(cleaned)
        if len(out) >= max_items:
            break
    return out


def build_payloads() -> tuple[list[dict], list[dict]]:
    schemes = json.loads(SCHEMES_PATH.read_text(encoding="utf-8"))
    guides_list = json.loads(EXTRACTED_PATH.read_text(encoding="utf-8")) if EXTRACTED_PATH.exists() else []
    guides = {g["id"]: g for g in guides_list if g.get("id")}

    scheme_rows: list[dict] = []
    doc_rows: list[dict] = []

    for s in schemes:
        sid = str(s["id"]).strip()
        g = guides.get(sid, {})
        crit = s.get("criteria") or {}

        docs_text = _clean_text(g.get("required_documents") or g.get("documents_text"), 3000)
        if docs_text.lower() == "not stated in source":
            docs_text = ""
        steps_text = _clean_text(g.get("application_steps") or g.get("application_text"), 3500)
        if steps_text.lower() == "not stated in source":
            steps_text = ""
        elig_text = _clean_text(g.get("eligibility_text"), 3000)
        benefits_text = _clean_text(g.get("benefits_text"), 2000)
        other_beneficiary = _clean_text(crit.get("other"), 300)

        elig_conditions = _split_lines(elig_text, max_items=15)
        who_can_apply = _split_lines(other_beneficiary, max_items=5) or elig_conditions[:3]

        scheme_rows.append({
            "scheme_id": sid,
            "name": _clean_text(s.get("name") or g.get("name") or sid, 300),
            "ministry": _clean_text(s.get("department") or g.get("department"), 250),
            "purpose": _clean_text(other_beneficiary or benefits_text[:300], 500),
            "category": _clean_text(s.get("category") or g.get("category") or "General", 250),
            "benefit_type": "",
            "application_url": _clean_text(s.get("official_link") or g.get("official_link") or g.get("myscheme_url"), 600),
            "official_source": _clean_text(s.get("source_file") or g.get("source_file"), 250),
            "last_verified": _clean_text(g.get("scraped_at"), 40),
            "overview": _clean_text(elig_text[:800] if elig_text else other_beneficiary, 1000),
            "who_can_apply": who_can_apply,
            "eligibility_conditions": elig_conditions,
            "benefit_summary": benefits_text,
            "required_documents_text": docs_text,
            "application_steps_text": steps_text,
            "criteria": crit,
        })

        for idx, doc_name in enumerate(_split_lines(docs_text, max_items=12, max_len=240)):
            doc_id = f"{sid}__doc_{idx}_{hashlib.sha1(doc_name.encode('utf-8')).hexdigest()[:6]}"
            doc_rows.append({
                "id": doc_id,
                "scheme_id": sid,
                "name": doc_name,
                "mandatory": True,
                "readiness": "MISSING",
                "source_rule": _clean_text(s.get("source_file") or "myscheme", 120),
                "reason": f"Required document listed for {s.get('name') or sid}"[:300],
            })

    return scheme_rows, doc_rows


def post_batch(url: str, table: str, on_conflict: str, rows: list[dict], headers: dict[str, str]) -> None:
    req = urllib.request.Request(
        f"{url}/rest/v1/{table}?on_conflict={on_conflict}",
        data=json.dumps(rows, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers=headers,
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            if resp.status not in (200, 201, 204):
                sys.exit(f"{table} batch failed with HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:400]
        sys.exit(
            f"{table} batch failed with HTTP {exc.code}: {body}\n"
            "Check that SUPABASE_SERVICE_ROLE_KEY is your real secret/service_role key."
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed full SchemeGuide catalog into Supabase.")
    parser.add_argument("--dry-run", action="store_true", help="Validate mappings locally without uploading.")
    args = parser.parse_args()

    scheme_rows, doc_rows = build_payloads()
    stats = {
        "schemes": len(scheme_rows),
        "with_overview": sum(1 for r in scheme_rows if r["overview"]),
        "with_who_can_apply": sum(1 for r in scheme_rows if r["who_can_apply"]),
        "with_eligibility_conditions": sum(1 for r in scheme_rows if r["eligibility_conditions"]),
        "with_benefit_summary": sum(1 for r in scheme_rows if r["benefit_summary"]),
        "with_required_documents_text": sum(1 for r in scheme_rows if r["required_documents_text"]),
        "with_application_steps_text": sum(1 for r in scheme_rows if r["application_steps_text"]),
        "required_documents_rows": len(doc_rows),
    }
    print("Prepared payload stats:", json.dumps(stats, indent=2))
    if args.dry_run:
        return

    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key or key.startswith("<") or "your-service-role-key" in key.lower():
        sys.exit(
            "Missing real SUPABASE_SERVICE_ROLE_KEY.\n"
            "Get it from Supabase Dashboard -> Project Settings -> API Keys "
            "(copy the 'service_role' or 'secret' key — NOT the publishable/anon key)."
        )

    headers = {
        "Content-Type": "application/json",
        "apikey": key,
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    if key.count(".") == 2:
        headers["Authorization"] = f"Bearer {key}"

    for i in range(0, len(scheme_rows), BATCH_SIZE):
        post_batch(url, "schemes", "scheme_id", scheme_rows[i : i + BATCH_SIZE], headers)
        print(f"Upserted schemes {min(i + BATCH_SIZE, len(scheme_rows))}/{len(scheme_rows)}")

    for i in range(0, len(doc_rows), DOC_BATCH_SIZE):
        post_batch(url, "required_documents", "id", doc_rows[i : i + DOC_BATCH_SIZE], headers)
        if (i // DOC_BATCH_SIZE) % 5 == 0 or i + DOC_BATCH_SIZE >= len(doc_rows):
            print(f"Upserted required_documents {min(i + DOC_BATCH_SIZE, len(doc_rows))}/{len(doc_rows)}")

    print("Done seeding full SchemeGuide catalog + required_documents into Supabase.")


if __name__ == "__main__":
    main()
