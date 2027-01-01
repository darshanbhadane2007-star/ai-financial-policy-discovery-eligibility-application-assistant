"""Comprehensive unit & integration tests for the API Setu / myScheme connector (§18)."""
from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest

from integrations.apisetu_myscheme import (
    ApiSetuAuthError,
    ApiSetuConfig,
    ApiSetuConfigError,
    ApiSetuDisabledError,
    ApiSetuInvalidResponseError,
    ApiSetuMySchemeClient,
    ApiSetuRateLimitError,
    ApiSetuSubscriptionPendingError,
    ApiSetuTimeoutError,
    RawHttpResponse,
    load_test_fixture,
    redact_headers,
    sync_scheme_availability,
)

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "apisetu_myscheme_sample.json"


def _enabled_config(**overrides) -> ApiSetuConfig:
    base = dict(
        enabled=True,
        base_url="https://apisetu.gov.in/dic/myscheme",
        client_id="in.gov.example.test",
        api_key="super-secret-primary-key",
        timeout_seconds=5.0,
        max_retries=2,
        backoff_base_seconds=0.01,
        rate_limit_rps=100.0,
        page_size=2,
    )
    base.update(overrides)
    return ApiSetuConfig(**base)


def test_config_disabled_by_default_and_validation():
    cfg = ApiSetuConfig.from_env({})
    assert cfg.enabled is False
    cfg.validate()
    client = ApiSetuMySchemeClient(cfg)
    status = client.check_subscription_status()
    assert status["status"] == "disabled"
    assert status["ready"] is False
    with pytest.raises(ApiSetuDisabledError):
        client.fetch_questionnaire_availability(["igndps"])

    with pytest.raises(ApiSetuConfigError):
        ApiSetuConfig(enabled=True, client_id="", api_key="").validate()
    with pytest.raises(ApiSetuConfigError):
        ApiSetuConfig(enabled=True, base_url="http://apisetu.gov.in/dic/myscheme", client_id="id", api_key="k").validate()
    with pytest.raises(ApiSetuConfigError):
        ApiSetuConfig(rate_limit_rps=0).validate()
    with pytest.raises(ApiSetuConfigError):
        ApiSetuConfig(timeout_seconds=0).validate()
    with pytest.raises(ApiSetuConfigError):
        ApiSetuConfig(page_size=0).validate()
    with pytest.raises(ApiSetuConfigError):
        ApiSetuConfig.from_env({"MYSCHEME_TIMEOUT_SECONDS": "not-a-number"})


def test_auth_failure_401_and_no_retry_without_rotation_key():
    calls = 0

    def transport(url, headers, timeout):
        nonlocal calls
        calls += 1
        return RawHttpResponse(status=401, body=b'{"errorDescription":"Invalid API key"}')

    client = ApiSetuMySchemeClient(_enabled_config(), transport=transport, sleeper=lambda _: None)
    with pytest.raises(ApiSetuAuthError) as exc_info:
        client.fetch_questionnaire_availability(["igndps"])
    assert calls == 1
    assert "super-secret-primary-key" not in str(exc_info.value)
    assert exc_info.value.to_dict()["error"] == "AUTHENTICATION_FAILED"


def test_key_rotation_recovers_from_401():
    seen_keys: list[str] = []

    def transport(url, headers, timeout):
        seen_keys.append(headers["X-APISETU-APIKEY"])
        if headers["X-APISETU-APIKEY"] == "old-key":
            return RawHttpResponse(status=401, body=b'{"errorDescription":"Expired key"}')
        return RawHttpResponse(
            status=200,
            body=json.dumps({"status": "success", "data": [{"igndps": ["en", "hi"]}]}).encode(),
        )

    cfg = _enabled_config(api_key="old-key", api_key_next="new-rotated-key")
    client = ApiSetuMySchemeClient(cfg, transport=transport, sleeper=lambda _: None)
    recs, _ = client.fetch_questionnaire_availability(["igndps"])
    assert seen_keys == ["old-key", "new-rotated-key"]
    assert recs[0]["scheme_id"] == "igndps"


def test_subscription_pending_403_no_retry():
    calls = 0

    def transport(url, headers, timeout):
        nonlocal calls
        calls += 1
        return RawHttpResponse(status=403, body=b'{"status":"failed","errorDescription":"Subscription pending"}')

    client = ApiSetuMySchemeClient(_enabled_config(), transport=transport, sleeper=lambda _: None)
    status = client.check_subscription_status()
    assert calls == 1
    assert status["status"] == "subscription_pending"
    assert status["ready"] is False
    with pytest.raises(ApiSetuSubscriptionPendingError):
        client.fetch_questionnaire_availability(["igndps"])


def test_success_list_and_dict_formats_with_pagination_and_dedupe():
    urls_called: list[str] = []

    def transport(url, headers, timeout):
        urls_called.append(url)
        if len(urls_called) == 1:
            body = {"status": "success", "data": [{"igndps": ["hi", "en"]}, {"cegssc": ["en"]}]}
        else:
            # Second page returns object shape + duplicate igndps
            body = {"status": "success", "data": {"pm-kisan": ["en", "hi", "mr"], "igndps": ["en", "hi"]}}
        return RawHttpResponse(status=200, body=json.dumps(body).encode())

    client = ApiSetuMySchemeClient(_enabled_config(page_size=2), transport=transport, sleeper=lambda _: None)
    recs, dupes = client.fetch_questionnaire_availability(["igndps", "cegssc", "pm-kisan", "igndps"])
    assert len(urls_called) == 2
    assert [r["scheme_id"] for r in recs] == ["igndps", "cegssc", "pm-kisan"]
    assert recs[0]["questionnaire_languages"] == ["en", "hi"]
    assert dupes == 1
    prov = recs[0]["provenance"]
    assert prov["source"] == "apisetu_myscheme"
    assert prov["api_version"] == "v1"
    assert prov["endpoint"] == "/srv/v1/rules/eligibility/form/schemes/list"
    assert prov["is_test_fixture"] is False
    assert len(prov["content_hash"]) == 64


def test_rate_limiting_429_retry_after_and_exhaustion():
    sleeps: list[float] = []
    calls = 0

    def transport_recovers(url, headers, timeout):
        nonlocal calls
        calls += 1
        if calls == 1:
            return RawHttpResponse(status=429, body=b'{"message":"Too many requests"}', headers={"retry-after": "1.5"})
        return RawHttpResponse(status=200, body=json.dumps({"status": "success", "data": [{"igndps": ["en"]}]}).encode())

    client = ApiSetuMySchemeClient(_enabled_config(), transport=transport_recovers, sleeper=sleeps.append)
    recs, _ = client.fetch_questionnaire_availability(["igndps"])
    assert len(recs) == 1
    assert 1.5 in sleeps

    def transport_always_429(url, headers, timeout):
        return RawHttpResponse(status=429, body=b"rate limited")

    client2 = ApiSetuMySchemeClient(_enabled_config(max_retries=1), transport=transport_always_429, sleeper=lambda _: None)
    with pytest.raises(ApiSetuRateLimitError):
        client2.fetch_questionnaire_availability(["igndps"])


def test_timeout_retries_then_raises():
    calls = 0

    def transport(url, headers, timeout):
        nonlocal calls
        calls += 1
        raise TimeoutError("timed out")

    client = ApiSetuMySchemeClient(_enabled_config(max_retries=2), transport=transport, sleeper=lambda _: None)
    with pytest.raises(ApiSetuTimeoutError):
        client.fetch_questionnaire_availability(["igndps"])
    assert calls == 3


def test_invalid_response_shapes_rejected():
    bad_bodies = [
        b"{not-json",
        json.dumps(["array"]).encode(),
        json.dumps({"status": "failure", "data": []}).encode(),
        json.dumps({"status": "success", "data": "wrong"}).encode(),
        json.dumps({"status": "success", "data": [{"bad slug!": ["en"]}]}).encode(),
        json.dumps({"status": "success", "data": [{"igndps": "en"}]}).encode(),
    ]
    for raw in bad_bodies:
        client = ApiSetuMySchemeClient(
            _enabled_config(),
            transport=lambda u, h, t, b=raw: RawHttpResponse(status=200, body=b),
            sleeper=lambda _: None,
        )
        with pytest.raises(ApiSetuInvalidResponseError):
            client.fetch_questionnaire_availability(["igndps"])


def test_retry_on_503_but_not_400():
    calls_503 = 0

    def transport_503(url, headers, timeout):
        nonlocal calls_503
        calls_503 += 1
        if calls_503 < 2:
            return RawHttpResponse(status=503, body=b'{"errorDescription":"Unavailable"}')
        return RawHttpResponse(status=200, body=json.dumps({"status": "success", "data": [{"igndps": ["en"]}]}).encode())

    c1 = ApiSetuMySchemeClient(_enabled_config(), transport=transport_503, sleeper=lambda _: None)
    recs, _ = c1.fetch_questionnaire_availability(["igndps"])
    assert calls_503 == 2 and len(recs) == 1

    calls_400 = 0

    def transport_400(url, headers, timeout):
        nonlocal calls_400
        calls_400 += 1
        return RawHttpResponse(status=400, body=b'{"errorDescription":"Bad request"}')

    c2 = ApiSetuMySchemeClient(_enabled_config(), transport=transport_400, sleeper=lambda _: None)
    with pytest.raises(ApiSetuInvalidResponseError):
        c2.fetch_questionnaire_availability(["igndps"])
    assert calls_400 == 1


def test_incremental_sync_versioning_and_index_hook():
    indexed_batches: list[list[dict]] = []

    def make_client(data):
        return ApiSetuMySchemeClient(
            _enabled_config(),
            transport=lambda u, h, t: RawHttpResponse(status=200, body=json.dumps({"status": "success", "data": data}).encode()),
            sleeper=lambda _: None,
        )

    # Run 1: initial add -> version 1, index updated
    r1 = sync_scheme_availability(
        make_client([{"cegssc": ["en", "hi"]}, {"igndps": ["en"]}]),
        on_index_update=indexed_batches.append,
    )
    assert r1.status == "synced"
    assert len(r1.added) == 2 and len(r1.updated) == 0 and r1.unchanged_count == 0
    assert r1.index_updated is True
    assert r1.added[0]["version"] == 1 and r1.added[0]["previous_hash"] is None

    # Run 2: identical -> unchanged, index NOT needlessly rebuilt
    r2 = sync_scheme_availability(
        make_client([{"cegssc": ["hi", "en"]}, {"igndps": ["en"]}]),
        previous_state=r1.next_state,
        on_index_update=indexed_batches.append,
    )
    assert len(r2.added) == 0 and len(r2.updated) == 0 and r2.unchanged_count == 2
    assert r2.index_updated is False
    assert len(indexed_batches) == 1

    # Run 3: igndps gains Marathi -> bumped to version 2 with previous_hash
    r3 = sync_scheme_availability(
        make_client([{"cegssc": ["en", "hi"]}, {"igndps": ["en", "mr"]}]),
        previous_state=r2.next_state,
        on_index_update=indexed_batches.append,
    )
    assert len(r3.updated) == 1 and r3.unchanged_count == 1 and r3.index_updated is True
    assert r3.updated[0]["scheme_id"] == "igndps"
    assert r3.updated[0]["version"] == 2
    assert r3.updated[0]["previous_hash"] == r1.next_state["igndps"]["content_hash"]


def test_source_failure_returns_fallback_metadata():
    client = ApiSetuMySchemeClient(
        _enabled_config(max_retries=0),
        transport=lambda u, h, t: RawHttpResponse(status=500, body=b'{"errorDescription":"Down"}'),
        sleeper=lambda _: None,
    )
    res = sync_scheme_availability(client, previous_state={"igndps": {"content_hash": "abc", "version": 1}})
    assert res.status == "failed"
    assert res.used_fallback is True
    assert res.next_state["igndps"]["version"] == 1  # previous state preserved
    assert res.error is not None and res.error["error"] == "UPSTREAM_ERROR"


def test_fixture_explicitly_labeled():
    recs = load_test_fixture(FIXTURE_PATH)
    assert len(recs) == 2
    assert all(r["provenance"]["is_test_fixture"] is True for r in recs)


def test_credential_protection_and_env_hygiene(caplog):
    cfg = _enabled_config(client_id="client-xyz", api_key="secret-abc", api_key_next="secret-next")
    assert "secret-abc" not in repr(cfg)
    assert "secret-next" not in repr(cfg)
    safe = cfg.to_safe_dict()
    assert "secret-abc" not in json.dumps(safe)
    assert safe["api_key_configured"] is True

    masked = redact_headers({"X-APISETU-CLIENTID": "client-xyz", "X-APISETU-APIKEY": "secret-abc", "Accept": "application/json"})
    assert masked["X-APISETU-CLIENTID"] == "***REDACTED***"
    assert masked["X-APISETU-APIKEY"] == "***REDACTED***"
    assert masked["Accept"] == "application/json"

    with caplog.at_level(logging.INFO):
        c = ApiSetuMySchemeClient(
            cfg,
            transport=lambda u, h, t: RawHttpResponse(status=200, body=json.dumps({"status": "success", "data": []}).encode()),
            sleeper=lambda _: None,
        )
        c.fetch_questionnaire_availability(["igndps"])
    assert "secret-abc" not in caplog.text
    assert "client-xyz" not in caplog.text

    env_example = (Path(__file__).resolve().parent.parent / ".env.example").read_text(encoding="utf-8")
    assert "VITE_MYSCHEME" not in env_example
    assert "VITE_APISETU" not in env_example
    assert "MYSCHEME_API_ENABLED=false" in env_example
