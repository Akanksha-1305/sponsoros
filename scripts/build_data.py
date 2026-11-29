"""Export Sponsor_Dataset.xlsx to data/source.json (raw rows, duplicates kept on purpose).
The app de-duplicates at query time so the import-retry rows stay visible as a data-quality check."""
import json, pandas as pd, warnings, pathlib
warnings.filterwarnings("ignore")
root = pathlib.Path(__file__).resolve().parent.parent
x = pd.read_excel(root / "data/Sponsor_Dataset.xlsx", sheet_name=None)
sheets = {"Event": "event", "Targets": "targets", "Brands": "brands", "Sponsor contacts": "contacts",
          "Sponsor campaigns": "campaigns", "Sponsor interactions": "interactions",
          "Brand qualification": "qualification", "Partner opportunities": "opportunities",
          "Opportunity history": "opportunity_history", "Sponsor activations": "activations"}
out = {}
for s, k in sheets.items():
    df = x[s].copy()
    for c in df.columns:
        if pd.api.types.is_datetime64_any_dtype(df[c]):
            df[c] = df[c].dt.strftime("%Y-%m-%d %H:%M:%S")
    df = df.astype(object).where(pd.notnull(df), None)
    out[k] = df.to_dict(orient="records")
(root / "data/source.json").write_text(json.dumps(out, separators=(",", ":"), default=str))
print({k: len(v) for k, v in out.items()})
