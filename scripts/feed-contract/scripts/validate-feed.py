import json
from pathlib import Path
from datetime import datetime, timezone, timedelta
from jsonschema import Draft202012Validator, FormatChecker
ROOT=Path(__file__).resolve().parents[1]
def load(p):
    return json.loads(p.read_text(encoding="utf-8"))
def validate(data, name):
    schema=load(ROOT/"schemas"/(name+".schema.json"))
    Draft202012Validator.check_schema(schema)
    Draft202012Validator(schema,format_checker=FormatChecker()).validate(data)
def require(ok,msg):
    if not ok: raise ValueError(msg)
def key(o): return (o["store"],o["product_id"])
def check_feed(f):
    validate(f,"sale-feed")
    require(len({s["store"] for s in f["stores"]})==4,"duplicate stores")
    require(len({key(o) for o in f["offers"]})==len(f["offers"]),"duplicate products")
    start=datetime.fromisoformat(f["started_at"]); end=datetime.fromisoformat(f["completed_at"])
    require(start<=end,"invalid run period")
    for o in f["offers"]:
        at=datetime.fromisoformat(o["observed_at"])
        require(start<=at<=end and at.astimezone(timezone(timedelta(hours=9))).date().isoformat()==f["business_date"],"invalid observation time")
        for p in [o["pricing"]]+[m["pricing"] for m in o["member_pricing"]]:
            if p is None: continue
            require(p["regular_price"] is None or p["regular_price"]>=p["current_price"],"price exceeds regular")
            require((p["discount_percent"] is None)==(p["discount_source"]=="unknown"),"discount source mismatch")
        require((o["member_status"]=="available")==bool(o["member_pricing"]),"member status mismatch")
    for s in f["stores"]:
        require(s["failed_count"]<=s["checked_count"]<=s["expected_count"],"invalid counts")
        if s["status"]=="complete":
            require(s["checked_count"]==s["expected_count"] and not s["failed_count"] and not s["errors"] and s["discovery"] and all(d["status"]=="complete" and not d["errors"] for d in s["discovery"]),"incomplete store")
    if f["status"]=="complete":
        require(all(s["status"]=="complete" for s in f["stores"]) and not f["errors"] and all(o["sale_status"]!="check_failed" for o in f["offers"]),"incomplete feed")
def pointer(p, f):
    validate(p,"latest")
    for k in ("schema_version","run_id","revision","business_date","status","completed_at"):
        require(p[k]==f[k],"pointer mismatch "+k)
    d=f["business_date"]
    require(p["feed_path"]==f"feeds/{d[:4]}/{d[5:7]}/{d}.json","pointer path mismatch")
def main():
    ex=load(ROOT/"examples/sale-feed.json"); check_feed(ex); pointer(load(ROOT/"examples/latest.json"),ex)
    for p in [ROOT/"examples/product-master.json",ROOT/"masters/products.json"]:
        if p.exists():
            m=load(p); validate(m,"product-master"); require(len({key(o) for o in m["products"]})==len(m["products"]),"duplicate master products")
    for p in (ROOT/"feeds").rglob("*.json"):
        f=load(p); check_feed(f); d=f["business_date"]; require(p.relative_to(ROOT).as_posix()==f"feeds/{d[:4]}/{d[5:7]}/{d}.json","feed path mismatch")
    for p in (ROOT/"attempts").rglob("*.json"): check_feed(load(p))
    for name in ("latest.json","latest-complete.json"):
        p=ROOT/name
        if p.exists():
            v=load(p); validate(v,"latest"); pointer(v,load(ROOT/v["feed_path"]))
            if name=="latest-complete.json": require(v["status"]=="complete","invalid complete pointer")
    print("Feed validation passed")
if __name__=="__main__": main()
