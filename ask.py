"""ask.py – Semantic search over government schemes.

Loads the FAISS index and texts from train.py, takes a user profile
as input, and prints the top 5 matching schemes.
"""

import os, pickle, sys
import faiss
from sentence_transformers import SentenceTransformer

INDEX_PATH = os.path.join(os.path.dirname(__file__), "schemes.index")
TEXTS_PATH = os.path.join(os.path.dirname(__file__), "schemes.pkl")
MODEL_NAME = "paraphrase-multilingual-MiniLM-L12-v2"
TOP_K = 5


def main():
    if not os.path.exists(INDEX_PATH):
        sys.exit("ERROR: schemes.index not found. Run train.py first.")

    print("Loading index and model ...")
    index = faiss.read_index(INDEX_PATH)
    with open(TEXTS_PATH, "rb") as f:
        docs = pickle.load(f)
    model = SentenceTransformer(MODEL_NAME)

    if len(sys.argv) > 1:
        query = " ".join(sys.argv[1:])
    else:
        query = input("\nDescribe yourself (age, income, occupation, state, needs):\n> ")

    print(f"\nSearching {index.ntotal} schemes for: {query!r}\n")
    embedding = model.encode([query])
    distances, indices = index.search(embedding, TOP_K)

    print(f"{'='*60}")
    print(f" Top {TOP_K} matching schemes")
    print(f"{'='*60}")
    for rank, (dist, idx) in enumerate(zip(distances[0], indices[0]), 1):
        doc = docs[idx]
        preview = doc["text"][:300].replace("\n", " | ")
        print(f"\n--- #{rank}  (score: {dist:.2f}, source: {doc['source']}) ---")
        print(preview)
    print()


if __name__ == "__main__":
    main()

