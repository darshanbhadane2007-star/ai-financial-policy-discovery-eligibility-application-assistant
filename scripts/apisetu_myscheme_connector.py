#!/usr/bin/env python3
"""Official API Setu connector for myScheme Eligibility Questionnaire API v1.

Spec discovered via REA from:
  https://cf-media.api-setu.in/specfiles/1706681664_myscheme-QuestionnaireEligibility-v1.yaml
Evidence IDs:
  ev_ba8d381eac4f686898e17ccccfcb21efbf5213c58aa22b676b5e4b5d60a53452
  ev_9235aa5d2336a156f3677c30f5b1083d051384f90cd708c71e6ff76ef36cb52b

Requires partner registration at https://consume.apisetu.gov.in/consumer/myscheme:
  $env:APISETU_CLIENT_ID = "<your-client-id>"
  $env:APISETU_API_KEY   = "<your-api-key>"
  python scripts/apisetu_myscheme_connector.py --slugs igndps cegssc
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE_URL = "https://apisetu.gov.in/dic/myscheme"
ENDPOINT = "/srv/v1/rules/eligibility/form/schemes/list"
OUT_PATH = Path(__file__).resolve().parent.parent / "data" / "raw" / "myscheme" / "apisetu_questionnaire_list.json"


def fetch_questionnaire_availability(client_id: str, api_key: str, slugs: list[str] | None = None) -> dict:
    url = f"{BASE_URL}{ENDPOINT}"
    if slugs:
        flt = json.dumps({"slug": {"$in": slugs}}, separators=(",", ":"))
        url = f"{url}?filters={urllib.parse.quote(flt, safe='')}"

    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "X-APISETU-CLIENTID": client_id,
            "X-APISETU-APIKEY": api_key,
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch myScheme questionnaire availability from API Setu.")
    parser.add_argument("--slugs", nargs="*", default=None, help="Optional scheme slugs to filter.")
    args = parser.parse_args()

    client_id = os.environ.get("APISETU_CLIENT_ID", "").strip()
    api_key = os.environ.get("APISETU_API_KEY", "").strip()
    if not client_id or not api_key:
        print(
            "API Setu credentials not configured.\n"
            "Register at https://consume.apisetu.gov.in/consumer/myscheme and set:\n"
            "  APISETU_CLIENT_ID\n"
            "  APISETU_API_KEY\n"
            f"Endpoint: GET {BASE_URL}{ENDPOINT}"
        )
        sys.exit(0)

    try:
        payload = fetch_questionnaire_availability(client_id, api_key, args.slugs)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:300]
        sys.exit(f"API Setu returned HTTP {exc.code}: {body}")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved API Setu response -> {OUT_PATH}")


if __name__ == "__main__":
    main()
