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
    gender: Optional[str] = Field(None, max_length=20)
    category: Optional[str] = Field(None, max_length=50)
    occupation: Optional[str] = Field(None, max_length=100)

class SchemeEligibilityResult(BaseModel):
    scheme_id: str
    scheme_name: str
    status: str  # eligible | not_eligible | unknown
    reasons: List[str]
    missing_info: List[str]
    source: str
    ml_probability: Optional[float] = None

def evaluate_scheme_eligibility(scheme: Dict[str, Any], profile: UserProfile) -> SchemeEligibilityResult:
    crit = scheme.get("criteria", {})
    reasons = []
    missing_info = []
    disqualified = False
    
    # 1. Age
    min_age = crit.get("min_age")
    max_age = crit.get("max_age")
    if min_age is not None or max_age is not None:
        if profile.age is None:
            missing_info.append("age")
        else:
            if min_age is not None and profile.age < min_age:
                disqualified = True
                reasons.append(f"Age {profile.age} is below minimum requirement of {min_age}")
            elif max_age is not None and profile.age > max_age:
                disqualified = True
                reasons.append(f"Age {profile.age} exceeds maximum limit of {max_age}")
            else:
                reasons.append(f"Age {profile.age} meets criteria")

    # 2. Annual Income
    max_inc = crit.get("max_annual_income")
    if max_inc is not None:
        if profile.annual_income is None:
            missing_info.append("annual_income")
        else:
            if profile.annual_income > max_inc:
                disqualified = True
                reasons.append(f"Income ₹{profile.annual_income:,} exceeds maximum limit of ₹{max_inc:,}")
            else:
                reasons.append(f"Income ₹{profile.annual_income:,} is within ceiling of ₹{max_inc:,}")

    # 3. State
    req_states = _as_list(crit.get("states"))
    if req_states:
        if not profile.state:
            missing_info.append("state")
        else:
            st_clean = profile.state.strip().lower()
            allowed = [s.strip().lower() for s in req_states]
            if st_clean not in allowed:
                disqualified = True
                reasons.append(f"State '{profile.state}' is not among eligible states: {', '.join(req_states)}")
            else:
                reasons.append(f"State '{profile.state}' matches eligibility")

    # 4. Gender
    req_gender = crit.get("gender")
    if req_gender:
        if not profile.gender:
            missing_info.append("gender")
        else:
            if profile.gender.strip().lower() != req_gender.strip().lower():
                disqualified = True
                reasons.append(f"Scheme is designated for {req_gender}")
            else:
                reasons.append(f"Gender matches {req_gender}")

    # 5. Category (caste/social group)
    req_cats = _as_list(crit.get("category"))
    if req_cats:
        if not profile.category:
            missing_info.append("category")
        else:
            p_cat = profile.category.strip().upper()
            allowed_cats = [c.strip().upper() for c in req_cats]
            if p_cat not in allowed_cats:
                disqualified = True
                reasons.append(f"Category '{profile.category}' not eligible (requires: {', '.join(req_cats)})")
            else:
                reasons.append(f"Category '{profile.category}' meets criteria")

    # 6. Occupation
    req_occ = crit.get("occupation")
    if req_occ:
        if not profile.occupation:
            missing_info.append("occupation")
        else:
            p_occ = profile.occupation.strip().lower()
            allowed_tokens = [t.strip() for t in req_occ.lower().replace('/', ',').split(',') if t.strip()]
            matched = any(token in p_occ or p_occ in token for token in allowed_tokens)
            if not matched:
                disqualified = True
                reasons.append(f"Occupation '{profile.occupation}' does not match required: {req_occ}")
            else:
                reasons.append(f"Occupation '{profile.occupation}' matches requirement")

    if disqualified:
        status_val = "not_eligible"
    elif missing_info:
        status_val = "unknown"
        if not reasons:
            reasons.append(f"Additional details required: {', '.join(missing_info)}")
    else:
        status_val = "eligible"
        if not reasons:
            reasons.append("All specified criteria satisfied")

    return SchemeEligibilityResult(
        scheme_id=scheme["id"],
        scheme_name=scheme["name"],
        status=status_val,
        reasons=reasons,
        missing_info=missing_info,
        source=scheme.get("source_file", "unknown")
    )

