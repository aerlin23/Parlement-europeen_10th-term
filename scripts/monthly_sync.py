import json
from urllib.request import Request, urlopen
U="https://data.europarl.europa.eu/api/v2/meps/show-current?format=application%2Fld%2Bjson"
d=json.load(urlopen(Request(U,headers={"Accept":"application/ld+json","User-Agent":"Vademecum-PE-Data-Check/1.0"}),timeout=60))
print("TOPKEYS",list(d)[:10]); items=d.get("data") or []
print("COUNT",len(items))
for it in items[:3]: print("ITEM",json.dumps(it,ensure_ascii=False))
import collections
for k in ("api:country-of-representation","api:political-group"):
    print("VALUES",k,collections.Counter(str(i.get(k)) for i in items).most_common(12))
for q in ("https://data.europarl.europa.eu/api/v2/meps/124831?format=application%2Fld%2Bjson",):
    try:
        x=json.load(urlopen(Request(q,headers={"Accept":"application/ld+json","User-Agent":"Vademecum-PE-Data-Check/1.0"}),timeout=60));print("DETAIL",json.dumps(x,ensure_ascii=False)[:3000])
    except Exception as e: print("DETAILERR",e)
raise SystemExit(1)
