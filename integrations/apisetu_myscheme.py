"""Server-side API Setu / myScheme Service API connector and incremental sync engine.

Verified public OpenAPI 3.0 spec:
  https://cf-media.api-setu.in/specfiles/1706681664_myscheme-QuestionnaireEligibility-v1.yaml
Endpoint:
  GET https://apisetu.gov.in/dic/myscheme/srv/v1/rules/eligibility/form/schemes/list
Auth headers (server-side only, never exposed via VITE_*):
  X-APISETU-CLIENTID
  X-APISETU-APIKEY

Disabled by default (MYSCHEME_API_ENABLED=false) until valid API Setu credentials
and publisher approval are configured. Test fixtures are strictly labeled and never
treated as live government data.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Mapping

logger = logging.getLogger("schemeguide.apisetu_myscheme")

DEFAULT_BASE_URL = "https://apisetu.gov.in/dic/myscheme"
QUESTIONNAIRE_LIST_ENDPOINT = "/srv/v1/rules/eligibility/form/schemes/list"
SPEC_URL = "https://cf-media.api-setu.in/specfiles/1706681664_myscheme-QuestionnaireEligibility-v1.yaml"
SOURCE_ID = "apisetu_myscheme"
SLUG_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$")
SENSITIVE_HEADERS = frozenset({"x-apisetu-apikey", "x-apisetu-clientid", "authorization"})


class ApiSetuError(Exception):
    """Base error with structured, secret-free serialization."""

    code: str = "APISETU_ERROR"
    http_status: int | None = None
    retryable: bool = False

    def __init__(self, message: str, *, code: str | None = None, http_status: int | None = None, retryable: bool | None = None) -> None:
        super().__init__(message)
        if code is not None:
            self.code = code
        if http_status is not None:
            self.http_status = http_status
        if retryable is not None:
            self.retryable = retryable

    def to_dict(self) -> dict[str, Any]:
        return {
            "error": self.code,
            "message": str(self),
            "http_status": self.http_status,
            "retryable": self.retryable,
            "source": SOURCE_ID,
        }


class ApiSetuDisabledError(ApiSetuError):
    code = "CONNECTOR_DISABLED"


class ApiSetuConfigError(ApiSetuError):
    code = "INVALID_CONFIGURATION"


class ApiSetuAuthError(ApiSetuError):
    code = "AUTHENTICATION_FAILED"
    http_status = 401


class ApiSetuSubscriptionPendingError(ApiSetuError):
    code = "SUBSCRIPTION_PENDING_OR_FORBIDDEN"
    http_status = 403


class ApiSetuRateLimitError(ApiSetuError):
    code = "RATE_LIMITED"
    http_status = 429
    retryable = True

    def __init__(self, message: str, *, retry_after: float | None = None) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class ApiSetuTimeoutError(ApiSetuError):
    code = "REQUEST_TIMEOUT"
    retryable = True


class ApiSetuInvalidResponseError(ApiSetuError):
    code = "INVALID_RESPONSE"


class ApiSetuUpstreamError(ApiSetuError):
    code = "UPSTREAM_ERROR"
    retryable = True


def _parse_bool(val: str | None, default: bool = False) -> bool:
    if val is None or val.strip() == "":
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _parse_float(val: str | None, default: float) -> float:
    if val is None or val.strip() == "":
        return default
    try:
        return float(val.strip())
    except ValueError as exc:
        raise ApiSetuConfigError(f"Expected numeric value, got {val!r}") from exc


def _parse_int(val: str | None, default: int) -> int:
    if val is None or val.strip() == "":
        return default
    try:
        return int(val.strip())
    except ValueError as exc:
        raise ApiSetuConfigError(f"Expected integer value, got {val!r}") from exc


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def redact_headers(headers: Mapping[str, str]) -> dict[str, str]:
    """Return a copy of headers with credentials masked for safe logging."""
    out: dict[str, str] = {}
    for k, v in headers.items():
        if k.lower() in SENSITIVE_HEADERS:
            out[k] = "***REDACTED***" if v else ""
        else:
            out[k] = v
    return out


def compute_content_hash(slug: str, languages: list[str]) -> str:
    """Deterministic SHA-256 hash for normalized scheme availability data."""
    canonical = json.dumps({"slug": slug, "languages": sorted(set(languages))}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class ApiSetuConfig:
    enabled: bool = False
    base_url: str = DEFAULT_BASE_URL
    client_id: str = ""
    api_key: str = field(default="", repr=False)
    api_key_next: str = field(default="", repr=False)
    api_version: str = "v1"
    timeout_seconds: float = 15.0
    max_retries: int = 2
    backoff_base_seconds: float = 0.5
    rate_limit_rps: float = 1.0
    page_size: int = 25

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> "ApiSetuConfig":
        src = env if env is not None else os.environ
        # Prefer MYSCHEME_* names; accept existing APISETU_* aliases for backwards compatibility
        return cls(
            enabled=_parse_bool(src.get("MYSCHEME_API_ENABLED"), default=False),
            base_url=(src.get("MYSCHEME_API_BASE_URL") or src.get("APISETU_BASE_URL") or DEFAULT_BASE_URL).strip().rstrip("/"),
            client_id=(src.get("MYSCHEME_CLIENT_ID") or src.get("APISETU_CLIENT_ID") or "").strip(),
            api_key=(src.get("MYSCHEME_API_KEY") or src.get("APISETU_API_KEY") or "").strip(),
            api_key_next=(src.get("MYSCHEME_API_KEY_NEXT") or "").strip(),
            api_version=(src.get("MYSCHEME_API_VERSION") or "v1").strip() or "v1",
            timeout_seconds=_parse_float(src.get("MYSCHEME_TIMEOUT_SECONDS"), 15.0),
            max_retries=_parse_int(src.get("MYSCHEME_MAX_RETRIES"), 2),
            backoff_base_seconds=_parse_float(src.get("MYSCHEME_BACKOFF_BASE_SECONDS"), 0.5),
            rate_limit_rps=_parse_float(src.get("MYSCHEME_RATE_LIMIT_RPS"), 1.0),
            page_size=_parse_int(src.get("MYSCHEME_PAGE_SIZE"), 25),
        )

    def validate(self, *, require_credentials: bool = True) -> None:
        parsed = urllib.parse.urlparse(self.base_url)
        if parsed.scheme != "https" or not parsed.netloc:
            raise ApiSetuConfigError("MYSCHEME_API_BASE_URL must be a valid https:// URL")
        if self.timeout_seconds <= 0 or self.timeout_seconds > 120:
            raise ApiSetuConfigError("MYSCHEME_TIMEOUT_SECONDS must be between 0 and 120")
        if self.max_retries < 0 or self.max_retries > 5:
            raise ApiSetuConfigError("MYSCHEME_MAX_RETRIES must be between 0 and 5")
        if self.backoff_base_seconds < 0:
            raise ApiSetuConfigError("MYSCHEME_BACKOFF_BASE_SECONDS must be non-negative")
        if self.rate_limit_rps <= 0:
            raise ApiSetuConfigError("MYSCHEME_RATE_LIMIT_RPS must be greater than 0")
        if self.page_size < 1 or self.page_size > 100:
            raise ApiSetuConfigError("MYSCHEME_PAGE_SIZE must be between 1 and 100")
        if require_credentials and self.enabled:
            if not self.client_id or not (self.api_key or self.api_key_next):
                raise ApiSetuConfigError(
                    "MYSCHEME_CLIENT_ID and MYSCHEME_API_KEY are required when MYSCHEME_API_ENABLED=true"
                )

    def to_safe_dict(self) -> dict[str, Any]:
        """Return non-secret configuration diagnostics."""
        return {
            "source": SOURCE_ID,
            "enabled": self.enabled,
            "base_url": self.base_url,
            "api_version": self.api_version,
            "client_id_configured": bool(self.client_id),
            "api_key_configured": bool(self.api_key),
            "api_key_next_configured": bool(self.api_key_next),
            "timeout_seconds": self.timeout_seconds,
            "max_retries": self.max_retries,
            "rate_limit_rps": self.rate_limit_rps,
            "page_size": self.page_size,
        }


class ApiSetuAuthAdapter:
    """Builds API Setu header auth with safe key-rotation support."""

    def __init__(self, client_id: str, primary_key: str, next_key: str = "") -> None:
        self._client_id = client_id.strip()
        self._keys = [k.strip() for k in (primary_key, next_key) if k and k.strip()]
        self._active_idx = 0

    def has_credentials(self) -> bool:
        return bool(self._client_id and self._keys)

    def has_rotation_key(self) -> bool:
        return len(self._keys) > 1 and self._active_idx + 1 < len(self._keys)

    def rotate_key(self) -> bool:
        if self.has_rotation_key():
            self._active_idx += 1
            logger.info("Rotated API Setu credential slot to index %d", self._active_idx)
            return True
        return False

    def build_headers(self) -> dict[str, str]:
        if not self.has_credentials():
            raise ApiSetuConfigError("API Setu credentials are not configured")
        return {
            "Accept": "application/json",
            "X-APISETU-CLIENTID": self._client_id,
            "X-APISETU-APIKEY": self._keys[self._active_idx],
        }


class RateLimiter:
    """Simple monotonic-clock spacing limiter for polite API Setu batch sync."""

    def __init__(
        self,
        rate_per_second: float,
        *,
        clock: Callable[[], float] = time.monotonic,
        sleeper: Callable[[float], None] = time.sleep,
    ) -> None:
        self._min_interval = 1.0 / rate_per_second if rate_per_second > 0 else 0.0
        self._clock = clock
        self._sleeper = sleeper
        self._last_call: float | None = None

    def acquire(self) -> None:
        if self._min_interval <= 0:
            return
        now = self._clock()
        if self._last_call is not None:
            wait = self._min_interval - (now - self._last_call)
            if wait > 0:
                self._sleeper(wait)
                now = self._clock()
        self._last_call = now


@dataclass(frozen=True)
class RawHttpResponse:
    status: int
    body: bytes
    headers: Mapping[str, str] = field(default_factory=dict)


TransportFn = Callable[[str, dict[str, str], float], RawHttpResponse]


def _default_transport(url: str, headers: dict[str, str], timeout: float) -> RawHttpResponse:
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return RawHttpResponse(
                status=int(getattr(resp, "status", 200)),
                body=resp.read(),
                headers={k.lower(): v for k, v in resp.headers.items()},
            )
    except urllib.error.HTTPError as exc:
        body = exc.read() if hasattr(exc, "read") else b""
        hdrs = {k.lower(): v for k, v in exc.headers.items()} if exc.headers else {}
        return RawHttpResponse(status=int(exc.code), body=body, headers=hdrs)


def validate_slugs(slugs: list[str] | None) -> list[str] | None:
    if slugs is None:
        return None
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in slugs:
        s = str(raw or "").strip()
        if not SLUG_RE.match(s):
            raise ApiSetuConfigError(f"Invalid scheme slug: {raw!r}")
        low = s.lower()
        if low not in seen:
            seen.add(low)
            cleaned.append(s)
    return cleaned


def parse_questionnaire_response(
    payload: Any,
    *,
    api_version: str,
    endpoint: str,
    fetched_at: str,
    is_test_fixture: bool = False,
) -> tuple[list[dict[str, Any]], int]:
    """Validate and normalize PublishedSchemeDetailsDto into versionable records.

    Handles both OpenAPI example list-of-dicts (`[{"slug": ["en", "hi"]}]`)
    and declared object shape (`{"slug": ["en", "hi"]}`).
    Returns (normalized_records, duplicates_skipped).
    """
    if not isinstance(payload, dict):
        raise ApiSetuInvalidResponseError("Expected JSON object at top level")
    status_val = str(payload.get("status", "")).strip().lower()
    if status_val != "success":
        raise ApiSetuInvalidResponseError(f"Unexpected API status value: {payload.get('status')!r}")
    data = payload.get("data")
    entries: list[tuple[str, Any]] = []
    if isinstance(data, list):
        for item in data:
            if not isinstance(item, dict) or not item:
                raise ApiSetuInvalidResponseError("Each item in 'data' list must be a non-empty object")
            for k, v in item.items():
                entries.append((str(k), v))
    elif isinstance(data, dict):
        for k, v in data.items():
            entries.append((str(k), v))
    else:
        raise ApiSetuInvalidResponseError("Response 'data' field must be a list or object")

    records: list[dict[str, Any]] = []
    seen: set[str] = set()
    duplicates = 0
    for slug_raw, langs_raw in entries:
        slug = slug_raw.strip()
        if not SLUG_RE.match(slug):
            raise ApiSetuInvalidResponseError(f"Invalid scheme slug in response: {slug_raw!r}")
        if not isinstance(langs_raw, list) or not all(isinstance(x, str) and x.strip() for x in langs_raw):
            raise ApiSetuInvalidResponseError(f"Invalid language codes for scheme '{slug}'")
        key = slug.lower()
        if key in seen:
            duplicates += 1
            continue
        seen.add(key)
        langs = sorted({x.strip().lower() for x in langs_raw})
        content_hash = compute_content_hash(slug, langs)
        records.append({
            "scheme_id": slug,
            "questionnaire_languages": langs,
            "provenance": {
                "source": SOURCE_ID,
                "api_version": api_version,
                "endpoint": endpoint,
                "spec_url": SPEC_URL,
                "fetched_at": fetched_at,
                "content_hash": content_hash,
                "is_test_fixture": is_test_fixture,
            },
        })
    return records, duplicates


def load_test_fixture(fixture_path: Path) -> list[dict[str, Any]]:
    """Load clearly labeled local fixture data (never treated as live government data)."""
    raw = json.loads(fixture_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or "_fixture_notice" not in raw:
        raise ApiSetuInvalidResponseError("Fixture file must include an explicit '_fixture_notice' marker")
    records, _ = parse_questionnaire_response(
        raw,
        api_version="v1-fixture",
        endpoint=f"fixture://{fixture_path.name}",
        fetched_at=_utc_now_iso(),
        is_test_fixture=True,
    )
    return records


def _parse_retry_after(headers: Mapping[str, str]) -> float | None:
    raw = headers.get("retry-after")
    if not raw:
        return None
    try:
        val = float(raw.strip())
        return val if val >= 0 else None
    except ValueError:
        return None


def _extract_error_description(body: bytes) -> str:
    text = body.decode("utf-8", errors="replace").strip()
    if not text:
        return ""
    try:
        obj = json.loads(text)
        if isinstance(obj, dict):
            return str(obj.get("errorDescription") or obj.get("message") or obj.get("error") or "")[:200]
    except json.JSONDecodeError:
        pass
    return text[:200]


class ApiSetuMySchemeClient:
    """Validated, rate-limited, retrying client for API Setu myScheme v1."""

    def __init__(
        self,
        config: ApiSetuConfig,
        *,
        transport: TransportFn = _default_transport,
        sleeper: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.config = config
        self.config.validate(require_credentials=config.enabled)
        self._auth = ApiSetuAuthAdapter(config.client_id, config.api_key, config.api_key_next)
        self._transport = transport
        self._sleeper = sleeper
        self._limiter = RateLimiter(config.rate_limit_rps, clock=clock, sleeper=sleeper)

    def _build_url(self, slugs: list[str] | None) -> str:
        url = f"{self.config.base_url}{QUESTIONNAIRE_LIST_ENDPOINT}"
        if slugs:
            flt = json.dumps({"slug": {"$in": slugs}}, separators=(",", ":"))
            url = f"{url}?filters={urllib.parse.quote(flt, safe='')}"
        return url

    def _execute_get(self, url: str) -> RawHttpResponse:
        if not self.config.enabled:
            raise ApiSetuDisabledError(
                "myScheme API Setu connector is disabled (set MYSCHEME_API_ENABLED=true after approval)."
            )
        if not self._auth.has_credentials():
            raise ApiSetuConfigError("Missing MYSCHEME_CLIENT_ID / MYSCHEME_API_KEY credentials.")

        attempts = self.config.max_retries + 1
        last_error: ApiSetuError | None = None
        rotated_once = False

        for attempt in range(attempts):
            self._limiter.acquire()
            headers = self._auth.build_headers()
            logger.info(
                "API Setu GET attempt=%d/%d url=%s headers=%s",
                attempt + 1,
                attempts,
                url.split("?", 1)[0],
                redact_headers(headers),
            )
            try:
                resp = self._transport(url, headers, self.config.timeout_seconds)
            except (TimeoutError, socket.timeout) as exc:
                last_error = ApiSetuTimeoutError(f"API Setu request timed out after {self.config.timeout_seconds}s")
                if attempt + 1 < attempts:
                    self._sleeper(self.config.backoff_base_seconds * (2 ** attempt))
                    continue
                raise last_error from exc
            except urllib.error.URLError as exc:
                if isinstance(exc.reason, (TimeoutError, socket.timeout)):
                    last_error = ApiSetuTimeoutError(f"API Setu request timed out after {self.config.timeout_seconds}s")
                else:
                    last_error = ApiSetuUpstreamError("API Setu network request failed")
                if attempt + 1 < attempts:
                    self._sleeper(self.config.backoff_base_seconds * (2 ** attempt))
                    continue
                raise last_error from exc

            if resp.status == 200:
                return resp

            detail = _extract_error_description(resp.body)
            if resp.status == 401:
                if not rotated_once and self._auth.rotate_key():
                    rotated_once = True
                    continue
                raise ApiSetuAuthError(detail or "API Setu authentication failed (HTTP 401)")
            if resp.status == 403:
                raise ApiSetuSubscriptionPendingError(
                    detail or "API Setu subscription pending approval or forbidden (HTTP 403)"
                )
            if resp.status == 429:
                retry_after = _parse_retry_after(resp.headers)
                last_error = ApiSetuRateLimitError(
                    detail or "API Setu rate limit exceeded (HTTP 429)",
                    retry_after=retry_after,
                )
                if attempt + 1 < attempts:
                    delay = retry_after if retry_after is not None else self.config.backoff_base_seconds * (2 ** attempt)
                    self._sleeper(delay)
                    continue
                raise last_error
            if resp.status >= 500:
                last_error = ApiSetuUpstreamError(
                    detail or f"API Setu upstream error (HTTP {resp.status})",
                    http_status=resp.status,
                )
                if attempt + 1 < attempts:
                    self._sleeper(self.config.backoff_base_seconds * (2 ** attempt))
                    continue
                raise last_error
            raise ApiSetuInvalidResponseError(
                detail or f"API Setu rejected request (HTTP {resp.status})",
                http_status=resp.status,
            )

        raise last_error or ApiSetuUpstreamError("API Setu request exhausted retries")

    def fetch_questionnaire_availability(self, slugs: list[str] | None = None) -> tuple[list[dict[str, Any]], int]:
        """Fetch and validate scheme availability, paginating slug lists in chunks."""
        clean_slugs = validate_slugs(slugs)
        chunks: list[list[str] | None]
        if not clean_slugs:
            chunks = [None]
        else:
            ps = self.config.page_size
            chunks = [clean_slugs[i : i + ps] for i in range(0, len(clean_slugs), ps)]

        all_records: list[dict[str, Any]] = []
        seen: set[str] = set()
        total_dupes = 0
        fetched_at = _utc_now_iso()

        for chunk in chunks:
            url = self._build_url(chunk)
            resp = self._execute_get(url)
            try:
                payload = json.loads(resp.body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ApiSetuInvalidResponseError("API Setu returned malformed JSON") from exc

            recs, dupes = parse_questionnaire_response(
                payload,
                api_version=self.config.api_version,
                endpoint=QUESTIONNAIRE_LIST_ENDPOINT,
                fetched_at=fetched_at,
                is_test_fixture=False,
            )
            total_dupes += dupes
            for rec in recs:
                sid = rec["scheme_id"].lower()
                if sid in seen:
                    total_dupes += 1
                    continue
                seen.add(sid)
                all_records.append(rec)

        return all_records, total_dupes

    def check_subscription_status(self) -> dict[str, Any]:
        """Probe subscription readiness without leaking credentials."""
        if not self.config.enabled:
            return {
                "status": "disabled",
                "ready": False,
                "reason": "MYSCHEME_API_ENABLED is false; awaiting API Setu approval and credentials.",
                "config": self.config.to_safe_dict(),
            }
        try:
            records, _ = self.fetch_questionnaire_availability(["igndps"])
            return {
                "status": "active",
                "ready": True,
                "records_returned": len(records),
                "config": self.config.to_safe_dict(),
            }
        except ApiSetuSubscriptionPendingError as exc:
            return {"status": "subscription_pending", "ready": False, "error": exc.to_dict(), "config": self.config.to_safe_dict()}
        except ApiSetuAuthError as exc:
            return {"status": "auth_failed", "ready": False, "error": exc.to_dict(), "config": self.config.to_safe_dict()}
        except ApiSetuError as exc:
            return {"status": "error", "ready": False, "error": exc.to_dict(), "config": self.config.to_safe_dict()}


@dataclass
class SyncResult:
    status: str  # synced | disabled | failed
    source: str
    api_version: str
    is_test_fixture: bool
    used_fallback: bool
    added: list[dict[str, Any]] = field(default_factory=list)
    updated: list[dict[str, Any]] = field(default_factory=list)
    unchanged_count: int = 0
    duplicates_skipped: int = 0
    index_updated: bool = False
    error: dict[str, Any] | None = None
    next_state: dict[str, dict[str, Any]] = field(default_factory=dict)

    def to_summary(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "source": self.source,
            "api_version": self.api_version,
            "is_test_fixture": self.is_test_fixture,
            "used_fallback": self.used_fallback,
            "added_count": len(self.added),
            "updated_count": len(self.updated),
            "unchanged_count": self.unchanged_count,
            "duplicates_skipped": self.duplicates_skipped,
            "index_updated": self.index_updated,
            "error": self.error,
        }


def sync_scheme_availability(
    client: ApiSetuMySchemeClient,
    *,
    previous_state: Mapping[str, Mapping[str, Any]] | None = None,
    slugs: list[str] | None = None,
    on_index_update: Callable[[list[dict[str, Any]]], None] | None = None,
) -> SyncResult:
    """Incrementally sync scheme availability, track versions, and trigger index updates on change."""
    state: dict[str, dict[str, Any]] = {
        k: dict(v) for k, v in (previous_state or {}).items()
    }
    try:
        records, dupes = client.fetch_questionnaire_availability(slugs)
    except ApiSetuDisabledError as exc:
        return SyncResult(
            status="disabled",
            source=SOURCE_ID,
            api_version=client.config.api_version,
            is_test_fixture=False,
            used_fallback=True,
            error=exc.to_dict(),
            next_state=state,
        )
    except ApiSetuError as exc:
        logger.warning("API Setu sync failed (%s): %s", exc.code, exc)
        return SyncResult(
            status="failed",
            source=SOURCE_ID,
            api_version=client.config.api_version,
            is_test_fixture=False,
            used_fallback=True,
            error=exc.to_dict(),
            next_state=state,
        )

    added: list[dict[str, Any]] = []
    updated: list[dict[str, Any]] = []
    unchanged = 0
    now = _utc_now_iso()

    for rec in records:
        sid = rec["scheme_id"]
        prov = rec["provenance"]
        new_hash = prov["content_hash"]
        prev = state.get(sid)
        if prev is None:
            versioned = {**rec, "version": 1, "previous_hash": None, "updated_at": now}
            state[sid] = {
                "content_hash": new_hash,
                "version": 1,
                "questionnaire_languages": rec["questionnaire_languages"],
                "updated_at": now,
                "provenance": prov,
            }
            added.append(versioned)
        elif prev.get("content_hash") == new_hash:
            unchanged += 1
        else:
            next_ver = int(prev.get("version", 1)) + 1
            versioned = {**rec, "version": next_ver, "previous_hash": prev.get("content_hash"), "updated_at": now}
            state[sid] = {
                "content_hash": new_hash,
                "version": next_ver,
                "previous_hash": prev.get("content_hash"),
                "questionnaire_languages": rec["questionnaire_languages"],
                "updated_at": now,
                "provenance": prov,
            }
            updated.append(versioned)

    changed = added + updated
    index_updated = False
    if changed and on_index_update is not None:
        on_index_update(changed)
        index_updated = True

    return SyncResult(
        status="synced",
        source=SOURCE_ID,
        api_version=client.config.api_version,
        is_test_fixture=False,
        used_fallback=False,
        added=added,
        updated=updated,
        unchanged_count=unchanged,
        duplicates_skipped=dupes,
        index_updated=index_updated,
        next_state=state,
    )
