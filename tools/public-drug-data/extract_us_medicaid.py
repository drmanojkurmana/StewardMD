"""US Medicaid 2025 payments per FDA product -> JSON rows for us_prices.mjs. Run: uv run --with duckdb extract_us_medicaid.py <sdud.parquet> <drug-ndc.json> <out.json> [year]

Inputs (public domain): Openpipe `medicaid_drug_state.parquet` (CMS State Drug Utilization Data by NDC) and the
openFDA NDC bulk file, download.open.fda.gov/drug/ndc/. Solid oral forms only: SDUD has no unit column, and
injections mix vials with mL, so their per-unit price cannot be read safely.
"""
import json
import sys

import duckdb

sdud, ndc, out = sys.argv[1:4]
year = int(sys.argv[4]) if len(sys.argv) > 4 else 2025
c = duckdb.connect()
c.execute("set memory_limit='5GB'")
rows = c.execute(
    """
with fda as (
  select unnest(results) x from read_json(?, maximum_object_size=600000000, columns={results:
    'STRUCT(product_ndc VARCHAR,generic_name VARCHAR,brand_name VARCHAR,dosage_form VARCHAR,marketing_category VARCHAR,active_ingredients STRUCT(name VARCHAR,strength VARCHAR)[])[]'})
), products as (
  select lpad(split_part(x.product_ndc,'-',1),5,'0')||lpad(split_part(x.product_ndc,'-',2),4,'0') ndc9, x.*
  from fda where x.dosage_form like 'TABLET%' or x.dosage_form like 'CAPSULE%'
  qualify row_number() over (partition by ndc9 order by x.brand_name) = 1
), paid as (
  select left(ndc,9) ndc9, sum(units) units, sum(total_reimbursed) paid, sum(prescriptions) rx
  from read_parquet(?) where year = ? and not suppressed and units > 0 and total_reimbursed > 0 and prescriptions > 0
  group by 1
)
select ndc9, brand_name, dosage_form, marketing_category, to_json(active_ingredients), units, paid, rx
from paid join products using (ndc9) order by ndc9""",
    [ndc, sdud, year],
).fetchall()
keys = ["ndc9", "brand", "form", "category", "ingredients", "units", "paid", "rx"]
recs = [dict(zip(keys, r)) for r in rows]
for r in recs:
    r["ingredients"] = json.loads(r["ingredients"])
with open(out, "w") as f:
    json.dump({"year": year, "records": recs}, f)
print(f"{len(recs)} products -> {out}")
