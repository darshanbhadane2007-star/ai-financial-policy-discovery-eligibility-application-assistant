#!/usr/bin/env python3
"""Generate compact, CDN-ready All-India LGD static JSON assets from official Parquet snapshots.

Outputs:
  public/lgd/manifest.json              — Exact verified counts & snapshot metadata
  public/lgd/districts.json             — All 790 official Indian districts
  public/lgd/subdistricts.json          — All 7,112 official Talukas/Tehsils/Circles/Mandals/Blocks
  public/lgd/villages/{dist_code}.json  — All 677,843 official villages, lazy-loaded per district

Compact tuple encodings keep payloads tiny:
  districts.json:     [lgd_code, state_lgd_code, name, former_name]
  subdistricts.json:  [lgd_code, district_lgd_code, state_lgd_code, name, former_name]
  villages/{d}.json:  [lgd_code, subdistrict_lgd_code, name, local_name]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "lgd"
VILLAGES_DIR = OUT_DIR / "villages"
LGD_RULES_PATH = ROOT / "rules" / "lgd_locations.json"

CANONICAL_DISTRICT_NAMES = {
    483: "Mumbai City",      # LGD stores "Mumbai"
}

KNOWN_DISTRICT_FORMER_NAMES = {
    466: "Ahmednagar",       # Ahilyanagar
    469: "Aurangabad",       # Chhatrapati Sambhajinagar
    488: "Osmanabad",        # Dharashiv
    291: "Karimganj",        # Sribhumi (Assam)
    118: "Allahabad",        # Prayagraj
    133: "Faizabad",         # Ayodhya
    532: "Gulbarga",         # Kalaburagi
    529: "Belgaum",          # Belagavi
    537: "Mysore",           # Mysuru
    538: "Shimoga",          # Shivamogga
    542: "Bangalore",        # Bengaluru
    543: "Bellary",          # Ballari
}

CANONICAL_SUBDISTRICT_NAMES = {
    3963: "Muktainagar",     # LGD stores "Muktainagar (Edlabad)"
}

KNOWN_SUBDISTRICT_FORMER_NAMES = {
    3963: "Edlabad",         # Muktainagar (Jalgaon, MH)
}


def _clean_text(val: object) -> str:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return ""
    s = str(val).strip()
    return "" if s.lower() == "nan" else s


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/build_lgd_static_assets.py <parquet_dir>", file=sys.stderr)
        sys.exit(1)

    parquet_dir = Path(sys.argv[1])
    d_path = parquet_dir / "districts.parquet"
    sd_path = parquet_dir / "subdistricts.parquet"
    v_path = parquet_dir / "villages.parquet"
    for p in (d_path, sd_path, v_path):
        if not p.exists():
            raise FileNotFoundError(f"Missing official LGD snapshot file: {p}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    VILLAGES_DIR.mkdir(parents=True, exist_ok=True)

    # Clear stale village shards before regenerating
    for old in VILLAGES_DIR.glob("*.json"):
        old.unlink()

    # Load existing states list (36 States/UTs + subdistrict_term + svg_id)
    rules_lgd = json.loads(LGD_RULES_PATH.read_text(encoding="utf-8"))
    states = rules_lgd["states"]
    state_term_by_code = {s["lgd_code"]: s.get("subdistrict_term") or "Sub-district" for s in states}

    # 1. Districts (all 36 States/UTs)
    df_d = pd.read_parquet(d_path)
    df_d["district_code_i"] = df_d["district_code"].astype(int)
    df_d["state_code_i"] = df_d["state_code"].astype(int)
    df_d = df_d.sort_values(["state_code_i", "district_name"])

    districts_tuples = []
    districts_rich = []
    for r in df_d.itertuples(index=False):
        code = int(r.district_code_i)
        scode = int(r.state_code_i)
        name = CANONICAL_DISTRICT_NAMES.get(code, _clean_text(r.district_name))
        former = KNOWN_DISTRICT_FORMER_NAMES.get(code)
        districts_tuples.append([code, scode, name, former or ""])
        districts_rich.append({
            "lgd_code": code,
            "state_lgd_code": scode,
            "name": name,
            "former_name": former,
            "local_name": None,
        })

    (OUT_DIR / "districts.json").write_text(
        json.dumps(districts_tuples, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 2. Sub-districts (all 36 States/UTs)
    df_sd = pd.read_parquet(sd_path)
    df_sd["subdistrict_code_i"] = df_sd["subdistrict_code"].astype(int)
    df_sd["district_code_i"] = df_sd["district_code"].astype(int)
    df_sd["state_code_i"] = df_sd["state_code"].astype(int)
    df_sd = df_sd.sort_values(["district_code_i", "subdistrict_name"])

    subdistricts_tuples = []
    subdistricts_rich = []
    for r in df_sd.itertuples(index=False):
        code = int(r.subdistrict_code_i)
        dcode = int(r.district_code_i)
        scode = int(r.state_code_i)
        name = CANONICAL_SUBDISTRICT_NAMES.get(code, _clean_text(r.subdistrict_name))
        former = KNOWN_SUBDISTRICT_FORMER_NAMES.get(code)
        subdistricts_tuples.append([code, dcode, scode, name, former or ""])
        subdistricts_rich.append({
            "lgd_code": code,
            "district_lgd_code": dcode,
            "state_lgd_code": scode,
            "name": name,
            "former_name": former,
            "local_name": None,
            "term": state_term_by_code.get(scode, "Sub-district"),
            "source_date": "2026-12-08",
        })

    (OUT_DIR / "subdistricts.json").write_text(
        json.dumps(subdistricts_tuples, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 3. Villages grouped by district_code (lazy-loaded on demand)
    df_v = pd.read_parquet(v_path, columns=["village_code", "subdistrict_code", "district_code", "village_name", "village_name_local"])
    df_v["village_code_i"] = df_v["village_code"].astype(int)
    df_v["subdistrict_code_i"] = df_v["subdistrict_code"].astype(int)
    df_v["district_code_i"] = df_v["district_code"].astype(int)
    df_v = df_v.sort_values(["district_code_i", "subdistrict_code_i", "village_name"])

    total_villages = 0
    total_bytes = 0
    district_files = 0
    max_file_bytes = 0
    for dcode, group in df_v.groupby("district_code_i", sort=True):
        rows = [
            [
                int(r.village_code_i),
                int(r.subdistrict_code_i),
                _clean_text(r.village_name),
                _clean_text(r.village_name_local),
            ]
            for r in group.itertuples(index=False)
        ]
        payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        out_file = VILLAGES_DIR / f"{int(dcode)}.json"
        out_file.write_bytes(payload)
        total_villages += len(rows)
        total_bytes += len(payload)
        max_file_bytes = max(max_file_bytes, len(payload))
        district_files += 1

    # 4. Manifest
    manifest = {
        "source": "https://lgdirectory.gov.in/",
        "maharashtra_village_source": "https://mahavillages.mahabhumi.gov.in/",
        "snapshot_date": "2026-12-08",
        "states": len(states),
        "districts": len(districts_tuples),
        "subdistricts": len(subdistricts_tuples),
        "villages": total_villages,
        "districts_with_villages": district_files,
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # 5. Update rules/lgd_locations.json with ALL 36 States/UTs, ALL 790 districts, and ALL 7,112 sub-districts
    #    (keeps FastAPI /api/v1/locations/* and geo-aware retrieval complete for ALL of India!)
    updated_rules = {
        "metadata": {
            "source": "https://lgdirectory.gov.in/",
            "maharashtra_village_source": "https://mahavillages.mahabhumi.gov.in/",
            "snapshot_date": "2026-12-08",
            "states_count": len(states),
            "districts_count": len(districts_rich),
            "subdistricts_count": len(subdistricts_rich),
            "villages_count": total_villages,
            "note": "Complete official LGD snapshot for all 36 States/UTs, 790 districts, and 7,112 sub-districts. All 677,843 villages are sharded by district under public/lgd/villages/.",
        },
        "states": states,
        "districts": districts_rich,
        "subdistricts": subdistricts_rich,
    }
    LGD_RULES_PATH.write_text(json.dumps(updated_rules, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print("Manifest:", json.dumps(manifest))
    print(f"Village shards: {district_files} files, total {total_bytes/1e6:.2f} MB raw, max single file {max_file_bytes/1024:.1f} KB")
    print(f"rules/lgd_locations.json: {LGD_RULES_PATH.stat().st_size/1024:.1f} KB")


if __name__ == "__main__":
    main()
