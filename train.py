"""train.py – Build a FAISS inner-product index over cleaned government scheme texts.

Uses FastEmbed with 'BAAI/bge-small-en-v1.5' passage embedding,
cleans text with ftfy + collapsed whitespace, skips files containing 'copy' or 'readme' in the name,
chunks ~512 chars, drops duplicate chunks, L2-normalizes vectors, and saves:
  - schemes.index  (faiss.IndexFlatIP for cosine similarity)
  - schemes.pkl    (list of dicts with 'text' and 'source' keys)
"""

import os, pickle, re, sys
import faiss
import ftfy
import numpy as np
import pandas as pd
from fastembed import TextEmbedding

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data", "myscheme")
INDEX_PATH = os.path.join(BASE_DIR, "schemes.index")
TEXTS_PATH = os.path.join(BASE_DIR, "schemes.pkl")
MODEL_NAME = "BAAI/bge-small-en-v1.5"
CHUNK_MAX = 512


def clean_text(text: str) -> str:
    """Fix mojibake with ftfy and collapse all whitespace runs to a single space."""
    if not text:
        return ""
    fixed = ftfy.fix_text(text)
    collapsed = re.sub(r"\s+", " ", fixed).strip()
    return collapsed


def read_csv_or_parquet(path: str) -> list[dict]:
    if path.endswith(".parquet"):
        df = pd.read_parquet(path)
    else:
        df = pd.read_csv(path, on_bad_lines="skip")
    records = []
    base_name = os.path.basename(path)
    for _, row in df.iterrows():
        parts = [f"{col}: {val}" for col, val in row.items() if pd.notna(val)]
        raw_text = " ".join(parts)
        cleaned = clean_text(raw_text)
        if len(cleaned) > 20:
            records.append({"text": cleaned, "source": base_name})
    return records


def read_text(path: str) -> list[dict]:
    from pypdf import PdfReader

    base_name = os.path.basename(path)
    if path.lower().endswith(".pdf"):
        reader = PdfReader(path)
        full_text = " ".join(clean_text(p.extract_text() or "") for p in reader.pages)
    else:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            full_text = clean_text(f.read())

    full_text = clean_text(full_text)
    chunks = []
    for i in range(0, len(full_text), CHUNK_MAX):
        chunk = full_text[i : i + CHUNK_MAX].strip()
        if len(chunk) > 20:
            chunks.append({"text": chunk, "source": base_name})
    return chunks


def load_all_docs() -> list[dict]:
    docs = []
    if not os.path.isdir(DATA_DIR):
        sys.exit(f"ERROR: {DATA_DIR} not found.")

    skipped = 0
    total_files = 0

    for root, _, files in os.walk(DATA_DIR):
        for fname in files:
            low_fname = fname.lower()
            # Skip any file containing "copy" or "readme"
            if "copy" in low_fname or "readme" in low_fname:
                skipped += 1
                continue

            path = os.path.join(root, fname)
            try:
                if low_fname.endswith((".csv", ".parquet")):
                    docs.extend(read_csv_or_parquet(path))
                    total_files += 1
                elif low_fname.endswith((".txt", ".md", ".json", ".pdf")):
                    docs.extend(read_text(path))
                    total_files += 1
            except Exception as e:
                print(f"  WARN: skipping {fname}: {e}")

    print(f"Skipped {skipped} files (copy/readme). Loaded {total_files} distinct files.")

    # Deduplicate chunks based on cleaned text content
    unique_docs = []
    seen_texts = set()
    for d in docs:
        t_key = d["text"].lower()
        if t_key not in seen_texts:
            seen_texts.add(t_key)
            unique_docs.append(d)

    print(f"Deduplicated chunks: {len(docs)} -> {len(unique_docs)} unique chunks.")
    return unique_docs


def main():
    print(f"Loading docs from {DATA_DIR} ...")
    docs = load_all_docs()
    if not docs:
        sys.exit("ERROR: no usable text found in data/myscheme")

    print(f"Initializing FastEmbed model {MODEL_NAME} ...")
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    opts.enable_cpu_mem_arena = False
    opts.enable_mem_pattern = False
    model = TextEmbedding(MODEL_NAME, session_options=opts)

    texts = [d["text"] for d in docs]
    print(f"Embedding {len(texts)} chunks with FastEmbed passage embedding ...")

    # FastEmbed passage embed (passage_embed or embed)
    embeddings_list = list(model.passage_embed(texts, batch_size=128))
    embeddings = np.array(embeddings_list, dtype="float32")

    # L2-normalize vectors for inner product cosine similarity
    faiss.normalize_L2(embeddings)
    dim = embeddings.shape[1]

    index = faiss.IndexFlatIP(dim)
    index.add(embeddings)
    print(f"FAISS IndexFlatIP: {index.ntotal} vectors, dim={dim}")

    faiss.write_index(index, INDEX_PATH)
    with open(TEXTS_PATH, "wb") as f:
        pickle.dump(docs, f)
    print(f"Saved {INDEX_PATH} and {TEXTS_PATH}")


if __name__ == "__main__":
    main()
