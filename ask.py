"""ask.py – Search over government schemes using TF-IDF."""

import os, pickle, sys
import joblib
import numpy as np

TFIDF_PATH = os.path.join(os.path.dirname(__file__), "tfidf.joblib")
TEXTS_PATH = os.path.join(os.path.dirname(__file__), "schemes.pkl")
TOP_K = 5

STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
    "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
    "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
    "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
    "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu", "Ladakh"
]

EXPAND = {
    "farmer": "agriculture crop kisan cultivation land",
    "farming": "agriculture crop kisan land",
    "student": "scholarship education students",
    "woman": "women girl mahila",
    "women": "women girl mahila",
    "widow": "widow pension",
    "senior": "old age pension senior citizen",
    "disabled": "disability divyang pension",
    "business": "loan entrepreneur startup msme",
    "house": "housing home awas",
}


def search(query: str, top_k: int = TOP_K):
    vec, mat = joblib.load(TFIDF_PATH)
    with open(TEXTS_PATH, "rb") as f:
        docs = pickle.load(f)

    tokens = [t.lower() for t in query.split()]
    extra = " ".join(EXPAND[t] for t in tokens if t in EXPAND)
    full_q = f"{query} {extra}".strip()

    q_vec = vec.transform([full_q])
    scores = (mat * q_vec.T).toarray().ravel().astype(np.float64)

    matched_states = [s for s in STATES if s.lower() in query.lower()]
    for state in matched_states:
        sl = state.lower()
        for i, d in enumerate(docs):
            if sl in d["text"].lower():
                scores[i] *= 2.0

    top_indices = np.argsort(scores)[::-1]
    matches = []
    seen = set()
    for idx in top_indices:
        score = scores[idx]
        if score <= 0:
            break
        doc = docs[idx]
        if doc["source"] in seen:
            continue
        seen.add(doc["source"])
        matches.append({
            "rank": len(matches) + 1,
            "score": float(score),
            "source": doc["source"],
            "preview": doc["text"][:300]
        })
        if len(matches) >= top_k:
            break
    return matches


def main():
    if not os.path.exists(TFIDF_PATH) or not os.path.exists(TEXTS_PATH):
        sys.exit("ERROR: tfidf.joblib or schemes.pkl not found.")

    if len(sys.argv) > 1:
        query = " ".join(sys.argv[1:])
    else:
        query = input("\nDescribe yourself (age, income, occupation, state, needs):\n> ")

    print(f"\nSearching schemes for: {query!r}\n")
    results = search(query)
    print(f"{'='*60}")
    print(f" Top {len(results)} matching schemes")
    print(f"{'='*60}")
    for r in results:
        preview = r["preview"].replace("\n", " | ")
        print(f"\n--- #{r['rank']}  (score: {r['score']:.4f}, source: {r['source']}) ---")
        print(preview)
    print()


if __name__ == "__main__":
    main()
