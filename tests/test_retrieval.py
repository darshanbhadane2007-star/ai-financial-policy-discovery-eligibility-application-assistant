"""Unit tests for BM25Index, RRF fusion, query expansion, and LGD geo resolution."""
from __future__ import annotations

import numpy as np

import retrieval
from retrieval import BM25Index, expand_query, resolve_geo_states, rrf_fuse, tokenize


def test_tokenize_filters_stopwords_and_short_tokens():
    assert tokenize("The a scheme for farmer in India") == ["scheme", "farmer", "in", "india"]
    assert tokenize("") == []


def test_bm25_empty_and_zero_matches():
    idx = BM25Index().fit([])
    scores = idx.scores("farmer")
    assert scores.shape == (0,)

    idx2 = BM25Index().fit(["student scholarship college", "farmer crop irrigation"])
    s = idx2.scores("farmer irrigation")
    assert s[1] > s[0] == 0.0
    assert float(idx2.scores("unmatchedtokenxyz").sum()) == 0.0


def test_rrf_fuse_empty_and_ranking():
    assert rrf_fuse(np.zeros(0), np.zeros(0)).shape == (0,)
    tfidf = np.array([0.1, 0.9, 0.0, 0.5], dtype=np.float32)
    bm25 = np.array([0.2, 0.8, 0.0, 0.3], dtype=np.float32)
    fused = rrf_fuse(tfidf, bm25, top_pool=4)
    assert fused[1] > fused[3] > fused[0] > fused[2] == 0.0


def test_expand_query_adds_synonyms_and_geo_state():
    expanded = expand_query("kisan scheme Jalgaon")
    low = expanded.lower()
    assert "agriculture" in low
    assert "maharashtra" in low
    assert "maharashtra" in [s.lower() for s in resolve_geo_states("Jalgaon scholarship")]


def test_geo_cache_not_poisoned_on_transient_failure(monkeypatch, tmp_path):
    orig_cache = retrieval._GEO_CACHE
    orig_path = retrieval.LGD_JSON_PATH
    try:
        retrieval._GEO_CACHE = None
        bad_file = tmp_path / "broken_lgd.json"
        bad_file.write_text("{not-json", encoding="utf-8")
        retrieval.LGD_JSON_PATH = bad_file
        assert retrieval._load_geo_lookup() == {}
        assert retrieval._GEO_CACHE is None
    finally:
        retrieval._GEO_CACHE = orig_cache
        retrieval.LGD_JSON_PATH = orig_path
