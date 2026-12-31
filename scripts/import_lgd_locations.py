"""
Reusable official LGD importer for SchemeGuide (Country -> State -> District -> Taluka -> Village).

Sources:
  - Government of India Local Government Directory (https://lgdirectory.gov.in/)
  - Maharashtra Common Village Master (https://mahavillages.mahabhumi.gov.in/)
  - Daily LGD Parquet snapshot mirror (https://github.com/ramSeraph/opendata/releases/tag/lgd-parquet-latest)

Modes:
  1. --build-json <parquet_dir>  Updates rules/lgd_locations.json (states, MH districts, MH talukas)
                                 and writes chunked SQL seed files to --sql-out (default scratch).
  2. --push-supabase <parquet_dir> Upserts states/districts/subdistricts/villages using
                                 SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY env vars.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import pandas as pd

SOURCE_DATE = "2026-12-08"
SOURCE_URL = "https://lgdirectory.gov.in/"
MH_SOURCE_URL = "https://mahavillages.mahabhumi.gov.in/"

TERM_MAP: dict[int, str] = {
    27: "Taluka", 24: "Taluka", 30: "Taluka", 38: "Taluka",
    29: "Taluk", 32: "Taluk", 33: "Taluk", 34: "Taluk",
    28: "Mandal", 36: "Mandal",
    18: "Circle", 12: "Circle", 13: "Circle",
    17: "C.D. Block", 19: "C.D. Block", 20: "C.D. Block", 10: "C.D. Block",
    14: "Sub-Division", 11: "Sub-Division", 16: "Sub-Division", 31: "Sub-Division",
    15: "R.D. Block",
    9: "Tehsil", 23: "Tehsil", 8: "Tehsil", 3: "Tehsil", 6: "Tehsil",
    5: "Tehsil", 2: "Tehsil", 1: "Tehsil", 37: "Tehsil", 22: "Tehsil",
    21: "Tehsil", 7: "Tehsil", 35: "Tehsil", 4: "Tehsil",
}


def sql_str(val: Any) -> str:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return "NULL"
    s = str(val).strip()
    if not s:
        return "NULL"
    return "'" + s.replace("'", "''") + "'"


def load_frames(parquet_dir: Path):
    df_d = pd.read_parquet(parquet_dir / "districts.parquet")
    df_s = pd.read_parquet(parquet_dir / "subdistricts.parquet")
    df_v = pd.read_parquet(parquet_dir / "villages.parquet")
    return df_d, df_s, df_v


KNOWN_FORMER_NAMES: dict[int, str] = {
    3963: "Edlabad",  # Muktainagar (formerly Edlabad)
}


def clean_subdistrict_name(raw: str, lgd_code: int | None = None) -> tuple[str, str | None]:
    s = str(raw).strip()
    if lgd_code is not None and lgd_code in KNOWN_FORMER_NAMES:
        base = s.split(" (", 1)[0].strip() if " (" in s else s
        return base, KNOWN_FORMER_NAMES[lgd_code]
    return s, None


def post_batch(url: str, key: str, table: str, rows: list[dict[str, Any]], pk: str) -> None:
    endpoint = f"{url.rstrip('/')}/rest/v1/{table}?on_conflict={pk}"
    data = json.dumps(rows, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=data,
        method="POST",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        if resp.status >= 300:
            raise RuntimeError(f"{table} batch failed: HTTP {resp.status}")


def build_artifacts(parquet_dir: Path, lgd_json_path: Path, sql_out: Path | None) -> None:
    df_d, df_s, df_v = load_frames(parquet_dir)

    with lgd_json_path.open("r", encoding="utf-8") as f:
        existing = json.load(f)

    # Preserve Marathi local_name & renamed former_name already verified for Maharashtra districts
    existing_d_map = {int(d["lgd_code"]): d for d in existing.get("districts", [])}

    states = []
    for s in existing["states"]:
        code = int(s["lgd_code"])
        states.append({
            **s,
            "subdistrict_term": TERM_MAP.get(code, "Sub-district"),
            "source_date": SOURCE_DATE,
        })

    mh_districts = []
    for _, r in df_d[df_d["state_code"] == "27"].sort_values("district_name").iterrows():
        code = int(r["district_code"])
        prev = existing_d_map.get(code, {})
        mh_districts.append({
            "lgd_code": code,
            "state_lgd_code": 27,
            "name": prev.get("name") or str(r["district_name"]).strip(),
            "former_name": prev.get("former_name"),
            "local_name": prev.get("local_name"),
            "source_date": SOURCE_DATE,
        })

    mh_subdistricts = []
    for _, r in df_s[df_s["state_code"] == "27"].sort_values(["district_code", "subdistrict_name"]).iterrows():
        s_code = int(r["subdistrict_code"])
        name, former = clean_subdistrict_name(r["subdistrict_name"], s_code)
        mh_subdistricts.append({
            "lgd_code": s_code,
            "district_lgd_code": int(r["district_code"]),
            "state_lgd_code": 27,
            "name": name,
            "former_name": former,
            "local_name": None,
            "term": "Taluka",
            "source_date": SOURCE_DATE,
        })

    payload = {
        "metadata": {
            "source": SOURCE_URL,
            "maharashtra_village_source": MH_SOURCE_URL,
            "snapshot_date": SOURCE_DATE,
            "states_count": len(states),
            "districts_count": len(mh_districts),
            "subdistricts_count": len(mh_subdistricts),
            "note": "Offline fallback snapshot covers all 36 States/UTs, 36 Maharashtra districts, and 358 Maharashtra talukas. Complete India districts/subdistricts and Maharashtra villages are stored in Supabase PostgreSQL.",
        },
        "states": states,
        "districts": mh_districts,
        "subdistricts": mh_subdistricts,
    }
    lgd_json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Updated {lgd_json_path}: {len(states)} states, {len(mh_districts)} MH districts, {len(mh_subdistricts)} MH talukas")

    if sql_out:
        sql_out.mkdir(parents=True, exist_ok=True)
        # 1. All-India districts (790) — preserve MH local_name & former_name
        d_vals = []
        for _, r in df_d.sort_values(["state_code", "district_name"]).iterrows():
            code = int(r["district_code"])
            st = int(r["state_code"])
            prev = existing_d_map.get(code, {}) if st == 27 else {}
            name = prev.get("name") or str(r["district_name"]).strip()
            former = prev.get("former_name")
            local = prev.get("local_name")
            d_vals.append(f"({code},{st},{sql_str(name)},{sql_str(former)},{sql_str(local)},'{SOURCE_URL}','{SOURCE_DATE}')")
        (sql_out / "01_districts_all.sql").write_text(
            "INSERT INTO public.districts (lgd_code, state_lgd_code, name, former_name, local_name, source_url, source_date) VALUES\n"
            + ",\n".join(d_vals)
            + "\nON CONFLICT (lgd_code) DO UPDATE SET name=EXCLUDED.name, state_lgd_code=EXCLUDED.state_lgd_code, former_name=COALESCE(EXCLUDED.former_name, public.districts.former_name), local_name=COALESCE(EXCLUDED.local_name, public.districts.local_name), source_date=EXCLUDED.source_date, updated_at=NOW();\n",
            encoding="utf-8",
        )

        # 2. MH subdistricts (358)
        s_vals = []
        for s in mh_subdistricts:
            s_vals.append(
                f"({s['lgd_code']},{s['district_lgd_code']},{s['state_lgd_code']},{sql_str(s['name'])},{sql_str(s['former_name'])},NULL,'Taluka','{SOURCE_URL}','{SOURCE_DATE}')"
            )
        (sql_out / "02_subdistricts_mh.sql").write_text(
            "INSERT INTO public.subdistricts (lgd_code, district_lgd_code, state_lgd_code, name, former_name, local_name, term, source_url, source_date) VALUES\n"
            + ",\n".join(s_vals)
            + "\nON CONFLICT (lgd_code) DO UPDATE SET name=EXCLUDED.name, former_name=EXCLUDED.former_name, term=EXCLUDED.term, source_date=EXCLUDED.source_date, updated_at=NOW();\n",
            encoding="utf-8",
        )

        # 3. Jalgaon villages (1,468) — immediate SQL seed chunks
        jg_v = df_v[(df_v["state_code"] == "27") & (df_v["district_code"] == "478")].sort_values(["subdistrict_code", "village_name"])
        v_vals = []
        for _, r in jg_v.iterrows():
            v_vals.append(
                f"({int(r['village_code'])},{int(r['subdistrict_code'])},478,27,{sql_str(r['village_name'])},{sql_str(r['village_name_local'])},{sql_str(r['village_category'])},{sql_str(r['village_status'])},'{MH_SOURCE_URL}','{SOURCE_DATE}')"
            )
        chunk_sz = 500
        for idx in range(0, len(v_vals), chunk_sz):
            part = v_vals[idx: idx + chunk_sz]
            (sql_out / f"03_villages_jalgaon_{idx // chunk_sz + 1}.sql").write_text(
                "INSERT INTO public.villages (lgd_code, subdistrict_lgd_code, district_lgd_code, state_lgd_code, name, local_name, category, status, source_url, source_date) VALUES\n"
                + ",\n".join(part)
                + "\nON CONFLICT (lgd_code) DO UPDATE SET name=EXCLUDED.name, local_name=EXCLUDED.local_name, category=EXCLUDED.category, status=EXCLUDED.status, source_date=EXCLUDED.source_date, updated_at=NOW();\n",
                encoding="utf-8",
            )
        print(f"Wrote SQL chunks to {sql_out}: {len(d_vals)} districts, {len(s_vals)} MH talukas, {len(v_vals)} Jalgaon villages")


def push_supabase(parquet_dir: Path, state_code: str = "27", batch_size: int = 500) -> None:
    url = os.environ.get("SUPABASE_URL", "").strip()
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        print("Error: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.", file=sys.stderr)
        sys.exit(1)

    df_d, df_s, df_v = load_frames(parquet_dir)

    d_rows = [
        {
            "lgd_code": int(r["district_code"]),
            "state_lgd_code": int(r["state_code"]),
            "name": str(r["district_name"]).strip(),
            "source_url": SOURCE_URL,
            "source_date": SOURCE_DATE,
        }
        for _, r in df_d.iterrows()
    ]
    for i in range(0, len(d_rows), batch_size):
        post_batch(url, key, "districts", d_rows[i: i + batch_size], "lgd_code")
    print(f"Upserted {len(d_rows)} districts")

    sub_df = df_s if state_code == "ALL" else df_s[df_s["state_code"] == state_code]
    s_rows = []
    for _, r in sub_df.iterrows():
        st_code = int(r["state_code"])
        s_code = int(r["subdistrict_code"])
        name, former = clean_subdistrict_name(r["subdistrict_name"], s_code)
        s_rows.append({
            "lgd_code": s_code,
            "district_lgd_code": int(r["district_code"]),
            "state_lgd_code": st_code,
            "name": name,
            "former_name": former,
            "term": TERM_MAP.get(st_code, "Sub-district"),
            "source_url": SOURCE_URL,
            "source_date": SOURCE_DATE,
        })
    for i in range(0, len(s_rows), batch_size):
        post_batch(url, key, "subdistricts", s_rows[i: i + batch_size], "lgd_code")
    print(f"Upserted {len(s_rows)} subdistricts")

    vil_df = df_v if state_code == "ALL" else df_v[df_v["state_code"] == state_code]
    v_rows = [
        {
            "lgd_code": int(r["village_code"]),
            "subdistrict_lgd_code": int(r["subdistrict_code"]),
            "district_lgd_code": int(r["district_code"]),
            "state_lgd_code": int(r["state_code"]),
            "name": str(r["village_name"]).strip(),
            "local_name": str(r["village_name_local"]).strip() or None,
            "category": str(r["village_category"]).strip() or None,
            "status": str(r["village_status"]).strip() or None,
            "source_url": MH_SOURCE_URL if str(r["state_code"]) == "27" else SOURCE_URL,
            "source_date": SOURCE_DATE,
        }
        for _, r in vil_df.iterrows()
    ]
    for i in range(0, len(v_rows), batch_size):
        post_batch(url, key, "villages", v_rows[i: i + batch_size], "lgd_code")
        if (i // batch_size) % 20 == 0:
            print(f"  villages progress: {min(i + batch_size, len(v_rows))}/{len(v_rows)}")
    print(f"Upserted {len(v_rows)} villages")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--build-json", metavar="PARQUET_DIR")
    p.add_argument("--sql-out", metavar="SQL_DIR")
    p.add_argument("--push-supabase", metavar="PARQUET_DIR")
    p.add_argument("--state-code", default="27", help="State LGD code (default 27=Maharashtra) or ALL")
    args = p.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    if args.build_json:
        build_artifacts(
            Path(args.build_json),
            repo_root / "rules" / "lgd_locations.json",
            Path(args.sql_out) if args.sql_out else None,
        )
    elif args.push_supabase:
        push_supabase(Path(args.push_supabase), state_code=args.state_code)
    else:
        p.print_help()
        sys.exit(1)
