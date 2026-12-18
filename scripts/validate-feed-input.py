import json, sys, importlib.util
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, quote
root=Path(__file__).resolve().parent/"feed-contract"
spec=importlib.util.spec_from_file_location("feed_validator",root/"scripts/validate-feed.py")
v=importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)
def uri(s):
    u=urlsplit(s)
    return urlunsplit((u.scheme,u.netloc,quote(u.path,safe="/%:@!$&'()*+,;=-._~"),quote(u.query,safe="%=&?/:@!$'()*+,;~-._"),quote(u.fragment,safe="%/?")))
def normalize(x):
    if isinstance(x,dict):
        return {k: (uri(val) if k in ("url","store_url","source_url") and isinstance(val,str) else normalize(val)) for k,val in x.items()}
    if isinstance(x,list):
        return [normalize(val) for val in x]
    return x
a=normalize(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))
v.check_feed(a["feed"])
v.validate(a["master"],"product-master")
v.require(len({v.key(o) for o in a["master"]["products"]})==len(a["master"]["products"]),"duplicate master products")
v.require(a["feed"]["catalog_sha"]==a["catalogSha"] and a["feed"]["master_sha"]==a["masterSha"],"pinned SHA mismatch")
print("Pinned input schema validation passed")
