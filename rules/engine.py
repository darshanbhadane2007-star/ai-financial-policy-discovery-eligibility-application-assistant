from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

def _as_list(val: Any) -> List[str]:
    if not val:
        return []
    if isinstance(val, str):
        return [val]
    return [str(x) for x in val if x is not None and str(x).strip()]


class UserProfile(BaseModel):
    age: Optional[int] = Field(None, ge=0, le=120)
    annual_income: Optional[int] = Field(None, ge=0)
    state: Optional[str] = Field(None, max_length=100)
    district: Optional[str] = Field(None, max_length=100)
    taluka: Optional[str] = Field(None, max_length=100)
    village: Optional[str] = Field(None, max_length=100)
    gender: Optional[str] = Field(None, max_length=20)
    category: Optional[str] = Field(None, max_length=50)
    occupation: Optional[str] = Field(None, max_length=100)
    education_level: Optional[str] = Field(None, max_length=100)
    rural_or_urban: Optional[str] = Field(None, max_length=20)
    bpl_status: Optional[bool] = None
    disability_status: Optional[bool] = None
    disability_percentage: Optional[int] = Field(None, ge=0, le=100)
    farmer_status: Optional[bool] = None
    landholding_acres: Optional[float] = Field(None, ge=0, allow_inf_nan=False)
    widow_status: Optional[bool] = None
    minority_status: Optional[bool] = None
    employment_status: Optional[str] = Field(None, max_length=50)


SUPPORTED_CRITERIA_KEYS = frozenset({
    "min_age",
    "max_age",
    "max_annual_income",
    "states",
    "gender",
    "category",
    "occupation",
    "bpl_required",
    "disability_required",
    "min_disability_percentage",
    "farmer_required",
    "max_landholding_acres",
    "widow_required",
    "minority_required",
    "rural_or_urban",
})


class SchemeEligibilityResult(BaseModel):
    scheme_id: str
    scheme_name: str
    status: str  # eligible | not_eligible | unknown (backward-compatible)
    decision_label: str = "NEEDS_MORE_INFORMATION"  # ELIGIBLE | POTENTIALLY_ELIGIBLE | NOT_ELIGIBLE | NEEDS_MORE_INFORMATION
    reasons: List[str]
    verified_conditions: List[str] = Field(default_factory=list)
    failed_conditions: List[str] = Field(default_factory=list)
    unverified_conditions: List[str] = Field(default_factory=list)
    missing_info: List[str]
    source: str
    ml_probability: Optional[float] = None


def evaluate_scheme_eligibility(scheme: Dict[str, Any], profile: UserProfile) -> SchemeEligibilityResult:
    crit = scheme.get("criteria", {}) or {}
    reasons: List[str] = []
    verified: List[str] = []
    failed: List[str] = []
    missing_info: List[str] = []
    disqualified = False

    def _pass(msg: str) -> None:
        reasons.append(msg)
        verified.append(msg)

    def _fail(msg: str) -> None:
        nonlocal disqualified
        disqualified = True
        reasons.append(msg)
        failed.append(msg)

    # 1. Age
    min_age = crit.get("min_age")
    max_age = crit.get("max_age")
    if min_age is not None or max_age is not None:
        if profile.age is None:
            missing_info.append("age")
        elif min_age is not None and profile.age < min_age:
            _fail(f"Age {profile.age} is below minimum requirement of {min_age}")
        elif max_age is not None and profile.age > max_age:
            _fail(f"Age {profile.age} exceeds maximum limit of {max_age}")
        else:
            _pass(f"Age {profile.age} meets criteria")

    # 2. Annual Income
    max_inc = crit.get("max_annual_income")
    if max_inc is not None:
        if profile.annual_income is None:
            missing_info.append("annual_income")
        elif profile.annual_income > max_inc:
            _fail(f"Income ₹{profile.annual_income:,} exceeds maximum limit of ₹{max_inc:,}")
        else:
            _pass(f"Income ₹{profile.annual_income:,} is within ceiling of ₹{max_inc:,}")

    # 3. State
    req_states = _as_list(crit.get("states"))
    if req_states:
        if not (profile.state or "").strip():
            missing_info.append("state")
        elif profile.state.strip().lower() not in [s.strip().lower() for s in req_states]:
            _fail(f"State '{profile.state}' is not among eligible states: {', '.join(req_states)}")
        else:
            _pass(f"State '{profile.state}' matches eligibility")

    # 4. Gender
    req_gender = crit.get("gender")
    if req_gender:
        if not (profile.gender or "").strip():
            missing_info.append("gender")
        elif profile.gender.strip().lower() != req_gender.strip().lower():
            _fail(f"Scheme is designated for {req_gender}")
        else:
            _pass(f"Gender matches {req_gender}")

    # 5. Category (caste/social group)
    req_cats = _as_list(crit.get("category"))
    if req_cats:
        if not (profile.category or "").strip():
            missing_info.append("category")
        elif profile.category.strip().upper() not in [c.strip().upper() for c in req_cats]:
            _fail(f"Category '{profile.category}' not eligible (requires: {', '.join(req_cats)})")
        else:
            _pass(f"Category '{profile.category}' meets criteria")

    # 6. Occupation
    req_occ = crit.get("occupation")
    if req_occ:
        if not (profile.occupation or "").strip():
            missing_info.append("occupation")
        else:
            p_occ = profile.occupation.strip().lower()
            allowed_tokens = [t.strip() for t in req_occ.lower().replace("/", ",").split(",") if t.strip()]
            if not any(token in p_occ or p_occ in token for token in allowed_tokens):
                _fail(f"Occupation '{profile.occupation}' does not match required: {req_occ}")
            else:
                _pass(f"Occupation '{profile.occupation}' matches requirement")

    # 7. Extended structured criteria (evaluated only when declared in scheme criteria)
    if crit.get("bpl_required") is True:
        if profile.bpl_status is None:
            missing_info.append("bpl_status")
        elif not profile.bpl_status:
            _fail("Scheme requires BPL (Below Poverty Line) household status")
        else:
            _pass("BPL status satisfied")

    if crit.get("disability_required") is True:
        if profile.disability_status is None:
            missing_info.append("disability_status")
        elif not profile.disability_status:
            _fail("Scheme requires person-with-disability status")
        else:
            min_pct = crit.get("min_disability_percentage")
            if min_pct is not None:
                if profile.disability_percentage is None:
                    missing_info.append("disability_percentage")
                elif profile.disability_percentage < min_pct:
                    _fail(f"Disability percentage {profile.disability_percentage}% is below required {min_pct}%")
                else:
                    _pass(f"Disability percentage {profile.disability_percentage}% meets criteria")
            else:
                _pass("Disability status satisfied")

    if crit.get("farmer_required") is True:
        if profile.farmer_status is None:
            missing_info.append("farmer_status")
        elif not profile.farmer_status:
            _fail("Scheme requires farmer status")
        else:
            _pass("Farmer status satisfied")

    max_land = crit.get("max_landholding_acres")
    if max_land is not None:
        if profile.landholding_acres is None:
            missing_info.append("landholding_acres")
        elif profile.landholding_acres > max_land:
            _fail(f"Landholding {profile.landholding_acres} acres exceeds limit of {max_land} acres")
        else:
            _pass(f"Landholding {profile.landholding_acres} acres within ceiling of {max_land} acres")

    if crit.get("widow_required") is True:
        if profile.widow_status is None:
            missing_info.append("widow_status")
        elif not profile.widow_status:
            _fail("Scheme is designated for widows")
        else:
            _pass("Widow status satisfied")

    if crit.get("minority_required") is True:
        if profile.minority_status is None:
            missing_info.append("minority_status")
        elif not profile.minority_status:
            _fail("Scheme is designated for minority communities")
        else:
            _pass("Minority status satisfied")

    req_area = crit.get("rural_or_urban")
    if req_area:
        if not profile.rural_or_urban:
            missing_info.append("rural_or_urban")
        elif profile.rural_or_urban.strip().lower() != str(req_area).strip().lower():
            _fail(f"Scheme applies to {req_area} residents only")
        else:
            _pass(f"Residence area matches {req_area}")

    unverified: List[str] = []
    for k, v in crit.items():
        if k not in SUPPORTED_CRITERIA_KEYS and v not in (None, "", [], {}):
            unverified.append(f"Unsupported structured criterion '{k}' requires portal verification")

    raw_desc = scheme.get("eligibility_conditions")
    if isinstance(raw_desc, list):
        for item in raw_desc:
            text = str(item or "").strip()
            if text:
                unverified.append(text)
    elif isinstance(raw_desc, str) and raw_desc.strip():
        unverified.append(raw_desc.strip())

    # Never falsely mark a user ELIGIBLE when no structured conditions exist or descriptive rules remain unverified
    has_structured_checks = bool(verified or failed or missing_info)
    if not has_structured_checks and not unverified:
        unverified.append("No structured eligibility rules extracted yet; verify on the official scheme portal")

    if disqualified:
        status_val = "not_eligible"
        label = "NOT_ELIGIBLE"
    elif missing_info:
        status_val = "unknown"
        label = "NEEDS_MORE_INFORMATION"
        if not reasons:
            reasons.append(f"Additional details required: {', '.join(missing_info)}")
    elif unverified:
        status_val = "unknown"
        label = "POTENTIALLY_ELIGIBLE"
        if not reasons:
            reasons.append("Structured rules did not disqualify you; verify remaining official conditions before applying")
    else:
        status_val = "eligible"
        label = "ELIGIBLE"
        if not reasons:
            reasons.append("All specified criteria satisfied")

    return SchemeEligibilityResult(
        scheme_id=scheme["id"],
        scheme_name=scheme["name"],
        status=status_val,
        decision_label=label,
        reasons=reasons,
        verified_conditions=verified,
        failed_conditions=failed,
        unverified_conditions=unverified[:8],
        missing_info=missing_info,
        source=scheme.get("source_file", "unknown"),
    )

