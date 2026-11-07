import json, random

STATES = ["Maharashtra", "Assam", "Tamil Nadu", "Gujarat", "Haryana", "Madhya Pradesh", "Rajasthan", "Goa", "Puducherry", "Punjab", "Bihar", "Uttar Pradesh", "Karnataka"]
CATEGORIES = ["General", "OBC", "SC", "ST"]
GENDERS = ["Male", "Female"]
OCCUPATIONS = ["farmer", "agricultural labourer", "student", "entrepreneur", "teacher", "engineer", "unorganized workers", "fisherman", "weaver", "none"]

with open("rules/schemes.json", "r", encoding="utf-8") as f:
    schemes = json.load(f)

from rules.engine import UserProfile, evaluate_scheme_eligibility

profiles = []
random.seed(42)

for i in range(5500):
    p = {
        "age": random.randint(15, 75),
        "annual_income": random.choice([50000, 80000, 150000, 250000, 400000, 550000, 750000, 1200000, 2500000]),
        "state": random.choice(STATES),
        "gender": random.choice(GENDERS),
        "category": random.choice(CATEGORIES),
        "occupation": random.choice(OCCUPATIONS)
    }
    # occasionally leave 1-2 fields None to simulate missing profile values
    if random.random() < 0.15:
        p[random.choice(["state", "category", "occupation", "annual_income"])] = None

    u_prof = UserProfile(**p)
    # Target label: 1 if eligible for at least one scheme, else 0 (or count of eligible schemes)
    labels = {}
    for s in schemes:
        res = evaluate_scheme_eligibility(s, u_prof)
        labels[s["id"]] = 1 if res.status == "eligible" else 0
    
    profiles.append({
        "profile": p,
        "labels": labels,
        "any_eligible": 1 if any(v == 1 for v in labels.values()) else 0
    })

with open("synthetic_profiles.json", "w", encoding="utf-8") as f:
    json.dump(profiles, f, indent=2)

print(f"Generated {len(profiles)} synthetic profiles.")
eligible_count = sum(p["any_eligible"] for p in profiles)
print(f"Profiles eligible for at least one scheme: {eligible_count} / {len(profiles)} ({eligible_count/len(profiles)*100:.1f}%)")

