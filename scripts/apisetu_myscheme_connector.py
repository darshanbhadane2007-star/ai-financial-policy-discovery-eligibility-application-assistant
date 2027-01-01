#!/usr/bin/env python3
"""CLI wrapper for the server-side API Setu / myScheme connector.

Usage:
  python scripts/apisetu_myscheme_connector.py --status
  python scripts/apisetu_myscheme_connector.py --fixture
  MYSCHEME_API_ENABLED=true MYSCHEME_CLIENT_ID=... MYSCHEME_API_KEY=... \
    python scripts/apisetu_myscheme_connector.py --slugs igndps cegssc

Note: Live synchronization stays disabled unless MYSCHEME_API_ENABLED=true and
approved API Setu credentials are supplied via server-side environment variables.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from integrations.apisetu_myscheme import (  # noqa: E402
    ApiSetuConfig,
    ApiSetuError,
    ApiSetuMySchemeClient,
    load_test_fixture,
    sync_scheme_availability,
)

DEFAULT_FIXTURE = ROOT / "tests" / "fixtures" / "apisetu_myscheme_sample.json"
DEFAULT_STATE = ROOT / "data" / "raw" / "myscheme" / "apisetu_sync_state.json"


def _load_state(path: Path) -> dict:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser(description="API Setu / myScheme Eligibility Questionnaire v1 connector.")
    parser.add_argument("--slugs", nargs="*", default=None, help="Optional scheme slugs to filter.")
    parser.add_argument("--status", action="store_true", help="Check connector config and subscription readiness.")
    parser.add_argument("--fixture", action="store_true", help="Read clearly labeled local test fixture (no live call).")
    parser.add_argument("--state-file", type=Path, default=DEFAULT_STATE, help="Incremental sync state JSON path.")
    args = parser.parse_args()

    if args.fixture:
        records = load_test_fixture(DEFAULT_FIXTURE)
        print("WARNING: TEST FIXTURE ONLY — NOT LIVE GOVERNMENT DATA")
        print(json.dumps({"is_test_fixture": True, "count": len(records), "records": records}, indent=2))
        return

    try:
        config = ApiSetuConfig.from_env()
        client = ApiSetuMySchemeClient(config)
    except ApiSetuError as exc:
        print(json.dumps(exc.to_dict(), indent=2))
        sys.exit(1)

    if args.status:
        status = client.check_subscription_status()
        print(json.dumps(status, indent=2))
        sys.exit(0 if status["ready"] or status["status"] == "disabled" else 2)

    prev = _load_state(args.state_file)
    result = sync_scheme_availability(client, previous_state=prev, slugs=args.slugs)
    print(json.dumps(result.to_summary(), indent=2))

    if result.status == "synced":
        args.state_file.parent.mkdir(parents=True, exist_ok=True)
        args.state_file.write_text(json.dumps(result.next_state, indent=2, ensure_ascii=False), encoding="utf-8")
        return
    if result.status == "disabled":
        sys.exit(0)
    sys.exit(2)


if __name__ == "__main__":
    main()
