import json, sys, importlib.util
from pathlib import Path
root=Path(__file__).resolve().parent/"feed-contract"
spec=importlib.util.spec_from_file_location("feed_validator",root/"scripts/validate-feed.py")
v=importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)
a=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
v.check_feed(a["feed"])
v.validate(a["master"],"product-master")
v.require(len({v.key(o) for o in a["master"]["products"]})==len(a["master"]["products"]),"duplicate master products")
v.require(a["feed"]["catalog_sha"]==a["catalogSha"] and a["feed"]["master_sha"]==a["masterSha"],"pinned SHA mismatch")
print("Pinned input schema validation passed")
