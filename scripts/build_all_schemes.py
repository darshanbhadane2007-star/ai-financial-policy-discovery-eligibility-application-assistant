"""Parse all unique myScheme PDFs in data/myscheme/text_data/ into:
  - rules/schemes_extracted.json  (clean name, link, eligibility, documents, application steps)
  - rules/schemes.json            (preserves existing hand-curated rules verbatim, appends all others)

Run:
  .venv\\Scripts\\python scripts\\build_all_schemes.py
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import ftfy
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
PDF_DIR = ROOT / "data" / "myscheme" / "text_data"
SCHEMES_JSON = ROOT / "rules" / "schemes.json"
EXTRACTED_JSON = ROOT / "rules" / "schemes_extracted.json"

INDIAN_STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
    "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka",
    "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram",
    "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
    "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir",
    "Ladakh", "Lakshadweep", "Puducherry",
]

TRAILING_URL_WORDS = re.compile(
    r"(Step|Sources|Where|Feedback|Note|Check|Guidelines|Apply|Frequently|"
    r"Documents|Details|Click|Read|View|Download|Here|Ok|Was|Available|"
    r"Official|Website|Portal|Form|List|More|For|Visit|Link|Annexure|"
    r"Notification|Scheme|Registration|Login|Sign|Back|Home|News|Page)\b.*$"
)

SECTION_HEADERS = [
    ("details", r"Details"),
    ("benefits", r"Benefits"),
    ("eligibility", r"Eligibility"),
    ("exclusions", r"Exclusions"),
    ("application", r"Application\s+Process"),
    ("documents", r"Documents\s+Required"),
    ("faq", r"Frequently\s+Asked\s+Questions"),
    ("sources", r"Sources\s+And\s+References"),
]


def clean_text(raw: str) -> str:
    txt = ftfy.fix_text(raw or "")
    # Common mojibake / zero-width / ligatures left in myScheme PDF exports
    txt = txt.replace("\u200b", "").replace("\ufeff", "").replace("\xa0", " ")
    txt = txt.replace("â€\u200b", "'").replace("â€", "'").replace("â¹", "₹")
    txt = txt.replace("ﬁ", "fi").replace("ﬂ", "fl")
    txt = re.sub(r"[ \t]+", " ", txt)
    txt = re.sub(r"\n{2,}", "\n", txt)
    return txt.strip()


def extract_clean_name(full_text: str, fallback: str) -> str:
    head = full_text.split("Are you sure", 1)[0]
    head = head.split("Sign In", 1)[0]
    head = re.sub(r"\s+", " ", head).strip()
    if not head or len(head) > 220:
        return fallback
    return head


def strip_chrome(full_text: str) -> str:
    body = full_text
    for marker in ("Check Eligibility", "Apply Now"):
        if marker in body[:1800]:
            body = body.split(marker, 1)[1]
    for footer in ("OkWas this helpful?", "Was this helpful?", "FeedbackSomething went wrong", "©202"):
        idx = body.find(footer)
        if idx > 200:
            body = body[:idx]
    return body.strip()


def split_sections(body: str) -> dict[str, str]:
    """Slice body strictly in ascending order of section headers."""
    found: list[tuple[int, int, str]] = []
    search_from = 0
    for key, pattern in SECTION_HEADERS:
        m = re.search(pattern, body[search_from:])
        if m:
            start = search_from + m.start()
            end = search_from + m.end()
            found.append((start, end, key))
            search_from = end

    sections: dict[str, str] = {}
    for i, (_, content_start, key) in enumerate(found):
        content_end = found[i + 1][0] if i + 1 < len(found) else len(body)
        val = body[content_start:content_end].replace("\n", " ")
        val = re.sub(r"\s+", " ", val).strip()
        if val:
            sections[key] = val
    return sections


def extract_official_link(body: str) -> str | None:
    for m in re.finditer(r"https?://[^\s<>\"'\]]+", body):
        url = m.group(0).rstrip(".,;)")
        # Strip camel-joined PDF labels like "...phpSources" or "...0Step"
        url = re.sub(
            r"([a-z0-9/_\-])(Step\d*|Sources|Where|Feedback|Note\d*|Frequently|Documents|Details|Was|Ok|Check|Guidelines|Click|Read|View|Download|Here)$",
            r"\1",
            url,
        )
        url = TRAILING_URL_WORDS.sub("", url).rstrip(".,;)/") if re.search(r"[a-z0-9](Step|Sources|Where|Feedback)", url) else url
        if "myscheme.gov.in" in url.lower():
            continue
        if any(url.lower().endswith(ext) for ext in (".png", ".jpg", ".jpeg", ".svg", ".gif", ".ico")):
            continue
        if len(url) >= 10:
            return url
    return None


def parse_inr_amount(num_str: str, unit: str | None) -> int | None:
    try:
        val = float(num_str.replace(",", "").strip())
    except ValueError:
        return None
    u = (unit or "").lower()
    if u in ("lakh", "lakhs", "lac", "lacs"):
        val *= 100_000
    elif u in ("crore", "crores", "cr"):
        val *= 10_000_000
    elif u in ("thousand", "k"):
        val *= 1_000
    amount = int(round(val))
    return amount if 1_000 <= amount <= 100_000_000 else None


def extract_criteria(body_prefix: str, eligibility_text: str) -> dict[str, Any]:
    """Conservative regex extraction; leaves ambiguous fields None so engine never falsely disqualifies."""
    crit: dict[str, Any] = {
        "min_age": None,
        "max_age": None,
        "max_annual_income": None,
        "states": None,
        "gender": None,
        "category": None,
        "occupation": None,
        "other": None,
    }
    el = eligibility_text or ""

    # Age range: "between 18 and 59 years" / "18 to 60 years"
    m_range = re.search(r"\bbetween\s+(\d{1,2})\s+(?:and|to|-)\s+(\d{1,2})\s+years?\b", el, re.I)
    if not m_range:
        m_range = re.search(r"\bage(?:\s+limit)?[^.]{0,30}?(\d{1,2})\s*(?:to|-)\s*(\d{1,2})\s*years?\b", el, re.I)
    if m_range:
        lo, hi = int(m_range.group(1)), int(m_range.group(2))
        if 0 <= lo < hi <= 100:
            crit["min_age"], crit["max_age"] = lo, hi
    else:
        m_min = re.search(r"\b(?:minimum\s+age|at\s+least|above\s+the\s+age\s+of|aged?\s+above)\s*(?:of|is|:)?\s*(\d{1,2})\s*years?\b", el, re.I)
        m_max = re.search(r"\b(?:maximum\s+age|age\s+limit(?:\s+will\s+be|\s+is)?|not\s+exceed(?:ing)?\s+(?:the\s+age\s+of)?|below\s+the\s+age\s+of)\s*(?:of|is|:)?\s*(\d{1,2})\s*years?\b", el, re.I)
        if m_min and 1 <= int(m_min.group(1)) <= 90:
            crit["min_age"] = int(m_min.group(1))
        if m_max and 5 <= int(m_max.group(1)) <= 100:
            crit["max_age"] = int(m_max.group(1))

    # Annual income ceiling
    m_inc = re.search(
        r"(?:annual|family|household)\s+income[^.]{0,60}?(?:not\s+exceed(?:ing)?|less\s+than|up\s*to|below|within|maximum(?:\s+of)?|<=?)\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr|thousand)?",
        el,
        re.I,
    )
    if m_inc:
        crit["max_annual_income"] = parse_inr_amount(m_inc.group(1), m_inc.group(2))

    # State: check leading prefix tag (myScheme prints state name right after Check Eligibility)
    matched_states = [s for s in INDIAN_STATES if body_prefix.lower().startswith(s.lower())]
    if not matched_states:
        matched_states = [
            s for s in INDIAN_STATES
            if re.search(rf"\b(?:resident|domicile)\s+of\s+(?:the\s+state\s+of\s+)?{re.escape(s)}\b", el, re.I)
        ]
    if matched_states:
        crit["states"] = sorted(set(matched_states))

    # Gender: only explicit exclusive restrictions
    if re.search(r"\b(?:women\s+only|only\s+(?:for\s+)?women|female\s+only|only\s+female|girl\s+child|widow(?:s)?)\b", el, re.I):
        crit["gender"] = "female"

    # Social category: only when explicitly restricted in eligibility text
    cats: list[str] = []
    if re.search(r"\bscheduled\s+caste|\bSC/ST\b|\bSC\b", el):
        cats.append("SC")
    if re.search(r"\bscheduled\s+tribe|\bSC/ST\b|\bST\b", el):
        cats.append("ST")
    if re.search(r"\bOBC\b|other\s+backward\s+class", el, re.I):
        cats.append("OBC")
    if re.search(r"\bEWS\b|economically\s+weaker\s+section", el, re.I):
        cats.append("EWS")
    if cats and not re.search(r"irrespective\s+of\s+(?:their\s+)?caste|all\s+categories|all\s+castes", el, re.I):
        # Only set category when eligibility doesn't explicitly say "general/all"
        if len(cats) <= 3:
            crit["category"] = cats

    return crit


def main() -> None:
    if not PDF_DIR.exists():
        raise SystemExit(f"PDF directory not found: {PDF_DIR}")

    # Load existing hand-curated schemes to preserve their IDs and criteria verbatim
    existing_schemes: list[dict[str, Any]] = []
    if SCHEMES_JSON.exists():
        existing_schemes = json.loads(SCHEMES_JSON.read_text(encoding="utf-8"))
    by_source: dict[str, dict[str, Any]] = {
        s["source_file"].lower(): s for s in existing_schemes if s.get("source_file")
    }
    used_ids: set[str] = {s["id"] for s in existing_schemes if s.get("id")}

    # Deduplicate PDFs (skip "* copy.pdf" duplicates)
    pdf_files = sorted(
        p for p in PDF_DIR.glob("*.pdf")
        if " copy" not in p.stem.lower()
    )
    print(f"Found {len(pdf_files)} unique-named PDFs in {PDF_DIR}")

    extracted_out: list[dict[str, Any]] = []
    schemes_out: list[dict[str, Any]] = list(existing_schemes)
    errors = 0
    docs_non_empty = 0
    app_non_empty = 0
    links_found = 0

    for idx, pdf_path in enumerate(pdf_files, 1):
        fname = pdf_path.name
        slug = re.sub(r"[^a-z0-9\-]+", "-", pdf_path.stem.lower()).strip("-")
        curated = by_source.get(fname.lower())
        scheme_id = curated["id"] if curated else slug
        if not curated and scheme_id in used_ids:
            continue
        used_ids.add(scheme_id)

        try:
            reader = PdfReader(str(pdf_path))
            raw = "\n".join(p.extract_text() or "" for p in reader.pages)
            full_text = clean_text(raw)
        except Exception as exc:
            errors += 1
            print(f"  [WARN] Failed to parse {fname}: {exc}")
            continue

        if len(full_text) < 80:
            errors += 1
            continue

        name = curated["name"] if curated else extract_clean_name(full_text, slug.replace("-", " ").title())
        body = strip_chrome(full_text)
        sections = split_sections(body)
        official_link = (curated.get("official_link") if curated else None) or extract_official_link(body)

        eligibility_text = sections.get("eligibility") or "not stated in source"
        docs_text = sections.get("documents") or "not stated in source"
        app_text = sections.get("application") or "not stated in source"

        if docs_text != "not stated in source":
            docs_non_empty += 1
        if app_text != "not stated in source":
            app_non_empty += 1
        if official_link:
            links_found += 1

        extracted_out.append({
            "id": scheme_id,
            "name": name,
            "source_file": fname,
            "official_link": official_link,
            "details_text": (sections.get("details") or "")[:2000],
            "benefits_text": (sections.get("benefits") or "")[:2000],
            "eligibility_text": eligibility_text[:4000],
            "documents_text": docs_text[:3000],
            "application_text": app_text[:4000],
            # Canonical aliases matching main.py SchemeGuideResponse
            "required_documents": docs_text[:3000],
            "application_steps": app_text[:4000],
        })

        if not curated:
            crit = extract_criteria(body[:120], eligibility_text)
            schemes_out.append({
                "id": scheme_id,
                "name": name,
                "source_file": fname,
                "official_link": official_link,
                "criteria": crit,
            })

        if idx % 150 == 0:
            print(f"  Parsed {idx}/{len(pdf_files)} PDFs...")

    EXTRACTED_JSON.write_text(json.dumps(extracted_out, indent=2, ensure_ascii=False), encoding="utf-8")
    SCHEMES_JSON.write_text(json.dumps(schemes_out, indent=2, ensure_ascii=False), encoding="utf-8")

    print(
        f"Done.\n"
        f"  schemes_extracted.json: {len(extracted_out)} schemes "
        f"(docs: {docs_non_empty}, application_steps: {app_non_empty}, links: {links_found})\n"
        f"  schemes.json:           {len(schemes_out)} schemes (preserved {len(existing_schemes)} curated)\n"
        f"  skipped/errors:         {errors}"
    )


if __name__ == "__main__":
    main()
