import json
import joblib
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import OneHotEncoder
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score

with open("synthetic_profiles.json", "r", encoding="utf-8") as f:
    data = json.load(f)

rows = []
for item in data:
    p = item["profile"]
    row = {
        "age": p.get("age") or 35,
        "annual_income": p.get("annual_income") or 300000,
        "state": p.get("state") or "Other",
        "gender": p.get("gender") or "Other",
        "category": p.get("category") or "Other",
        "occupation": p.get("occupation") or "Other",
        "target": item["any_eligible"]
    }
    rows.append(row)

df = pd.DataFrame(rows)

X = df.drop(columns=["target"])
y = df["target"]

X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

cat_cols = ["state", "gender", "category", "occupation"]
num_cols = ["age", "annual_income"]

preprocessor = ColumnTransformer(
    transformers=[
        ("cat", OneHotEncoder(handle_unknown="ignore"), cat_cols),
        ("num", "passthrough", num_cols)
    ]
)

model = Pipeline(steps=[
    ("pre", preprocessor),
    ("clf", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42))
])

print("Training scikit-learn classifier...")
model.fit(X_train, y_train)

y_pred = model.predict(X_test)

acc = float(accuracy_score(y_test, y_pred))
prec = float(precision_score(y_test, y_pred, zero_division=0))
rec = float(recall_score(y_test, y_pred, zero_division=0))
f1 = float(f1_score(y_test, y_pred, zero_division=0))

metrics = {
    "accuracy": round(acc, 4),
    "precision": round(prec, 4),
    "recall": round(rec, 4),
    "f1": round(f1, 4),
    "train_samples": len(X_train),
    "test_samples": len(X_test)
}

print(f"Metrics: Accuracy={acc:.4f}, Precision={prec:.4f}, Recall={rec:.4f}, F1={f1:.4f}")

joblib.dump(model, "clf.joblib")
with open("metrics.json", "w", encoding="utf-8") as f:
    json.dump(metrics, f, indent=2)

print("Saved clf.joblib and metrics.json successfully.")

