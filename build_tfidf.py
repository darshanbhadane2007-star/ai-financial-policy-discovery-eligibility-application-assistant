import pickle
import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
import numpy as np

def build_tfidf():
    print("Loading schemes.pkl...")
    with open("schemes.pkl", "rb") as f:
        docs = pickle.load(f)

    # Filter out non-document metadata files like git json dumps if present
    clean_docs = [d for d in docs if not d.get("source", "").endswith(".json")]
    if len(clean_docs) != len(docs):
        print(f"Filtered {len(docs) - len(clean_docs)} non-scheme metadata entries. Retaining {len(clean_docs)} scheme documents.")
        with open("schemes.pkl", "wb") as f:
            pickle.dump(clean_docs, f)
        docs = clean_docs

    texts = [doc.get("text", "") for doc in docs]
    print(f"Loaded {len(texts)} chunks. Fitting TfidfVectorizer...")

    vec = TfidfVectorizer(
        ngram_range=(1, 2),
        sublinear_tf=True,
        stop_words="english",
        max_features=50000,
        min_df=2,
        dtype=np.float32,
    )
    matrix = vec.fit_transform(texts)
    # Clear stop_words_ to save memory and disk space
    vec.stop_words_ = None

    print(f"TF-IDF matrix shape: {matrix.shape}")
    print("Saving to tfidf.joblib (compress=3)...")
    joblib.dump((vec, matrix), "tfidf.joblib", compress=3)
    print("Successfully built and saved tfidf.joblib.")

if __name__ == "__main__":
    build_tfidf()
