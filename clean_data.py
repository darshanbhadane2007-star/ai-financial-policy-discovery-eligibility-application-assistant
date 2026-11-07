import pickle, re
from ftfy import fix_text

docs = pickle.load(open("schemes.pkl", "rb"))
bad = lambda t: "Ã" in t or "â€" in t or "â¹" in t
print("garbled before:", sum(bad(d["text"]) for d in docs))

for d in docs:
    cleaned = fix_text(d["text"])
    cleaned = cleaned.replace("â€\u200b", '"').replace("â€", '"').replace("â¹", "₹")
    d["text"] = re.sub(r"\s+", " ", cleaned).strip()

print("garbled after:", sum(bad(d["text"]) for d in docs))
pickle.dump(docs, open("schemes.pkl", "wb"))
