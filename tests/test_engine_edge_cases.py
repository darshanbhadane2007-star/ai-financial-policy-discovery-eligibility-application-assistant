"""Edge-case tests for deterministic rules engine validation and evaluation."""
from __future__ import annotations

import pytest
from pydantic import ValidationError

from rules.engine import UserProfile, evaluate_scheme_eligibility


def test_landholding_rejects_infinity_and_nan():
    with pytest.raises(ValidationError):
        UserProfile(landholding_acres=float("inf"))
    with pytest.raises(ValidationError):
        UserProfile(landholding_acres=float("-inf"))
    with pytest.raises(ValidationError):
        UserProfile(landholding_acres=float("nan"))
    with pytest.raises(ValidationError):
        UserProfile(landholding_acres=-0.1)


def test_string_eligibility_conditions_marks_potentially_eligible():
    res = evaluate_scheme_eligibility(
        {
            "id": "str-cond",
            "name": "Rural Stipend",
            "criteria": {"states": ["Maharashtra"]},
            "eligibility_conditions": "Applicant must submit bank passbook copy.",
        },
        UserProfile(state="Maharashtra"),
    )
    assert res.decision_label == "POTENTIALLY_ELIGIBLE"
    assert res.status == "unknown"
    assert any("passbook" in u for u in res.unverified_conditions)


def test_occupation_token_matching_and_failure():
    scheme = {"id": "occ-1", "name": "Artisan Aid", "criteria": {"occupation": "artisan / weaver"}}
    assert evaluate_scheme_eligibility(scheme, UserProfile(occupation="Weaver")).decision_label == "ELIGIBLE"
    assert evaluate_scheme_eligibility(scheme, UserProfile(occupation="Engineer")).decision_label == "NOT_ELIGIBLE"
    assert evaluate_scheme_eligibility(scheme, UserProfile()).decision_label == "NEEDS_MORE_INFORMATION"


def test_disability_percentage_and_landholding_ceiling():
    scheme = {
        "id": "combo-1",
        "name": "Disability Farmer Support",
        "criteria": {
            "disability_required": True,
            "min_disability_percentage": 40,
            "max_landholding_acres": 5.0,
        },
    }
    ok = evaluate_scheme_eligibility(
        scheme,
        UserProfile(disability_status=True, disability_percentage=50, landholding_acres=3.5),
    )
    assert ok.decision_label == "ELIGIBLE"

    low_pct = evaluate_scheme_eligibility(
        scheme,
        UserProfile(disability_status=True, disability_percentage=30, landholding_acres=3.5),
    )
    assert low_pct.decision_label == "NOT_ELIGIBLE"

    over_land = evaluate_scheme_eligibility(
        scheme,
        UserProfile(disability_status=True, disability_percentage=50, landholding_acres=6.0),
    )
    assert over_land.decision_label == "NOT_ELIGIBLE"

    missing_pct = evaluate_scheme_eligibility(
        scheme,
        UserProfile(disability_status=True, landholding_acres=3.5),
    )
    assert missing_pct.decision_label == "NEEDS_MORE_INFORMATION"
    assert "disability_percentage" in missing_pct.missing_info


def test_string_category_and_hard_fail_precedence():
    scheme = {
        "id": "cat-str",
        "name": "SC Hostel Grant",
        "criteria": {"category": "SC", "states": ["Maharashtra"]},
        "eligibility_conditions": ["Minimum 75% attendance required"],
    }
    pass_struct = evaluate_scheme_eligibility(scheme, UserProfile(category="sc", state="Maharashtra"))
    assert pass_struct.decision_label == "POTENTIALLY_ELIGIBLE"

    fail_state = evaluate_scheme_eligibility(scheme, UserProfile(category="SC", state="Assam"))
    assert fail_state.decision_label == "NOT_ELIGIBLE"
