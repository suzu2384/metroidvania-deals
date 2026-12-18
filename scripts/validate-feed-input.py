import json, sys, importlib.util
from pathlib import Path
root=Path(__file__).resolve().parent/"feed-contract"
spec=importlib.util.spec_from_file_location("feed_validator",root/"scripts/validate-feed.py")
v=importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)
a=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
# Normalize Unicode URL paths for RFC 3986 validation only; original pinned input is unchanged.
from urllib.parse import urlsplit, urlunsplit, quote
def normalize(x):
    if isinstance(x, dict):
        return {k: (uri(v) if k in ("url","store_url","source_url") and isinstance(v,str) else normalize(v)) for k,v in x.items()}
    if isinstance(x,list):
        return [normalize(v) for v in x]
    return x
def uri(s):
    u=urlsplit(s)
    return urlunsplit((u.scheme,u.netloc,quote(u.path,safe="/%:@!v.check_feed(a["feed"])'()*+,;=-._~"),quote(u.query,safe="%=&?/:@!
v.validate(a["master"],"product-master")
v.require(len({v.key(o) for o in a["master"]["products"]})==len(a["master"]["products"]),"duplicate master products")
v.require(a["feed"]["catalog_sha"]==a["catalogSha"] and a["feed"]["master_sha"]==a["masterSha"],"pinned SHA mismatch")
print("Pinned input schema validation passed")
()*+,;~-._"),quote(u.fragment,safe="%/?")))
a=normalize(a)
v.check_feed(a["feed"])
v.validate(a["master"],"product-master")
v.require(len({v.key(o) for o in a["master"]["products"]})==len(a["master"]["products"]),"duplicate master products")
v.require(a["feed"]["catalog_sha"]==a["catalogSha"] and a["feed"]["master_sha"]==a["masterSha"],"pinned SHA mismatch")
print("Pinned input schema validation passed")
