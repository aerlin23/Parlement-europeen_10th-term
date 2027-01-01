#!/usr/bin/env python3
"""Monthly sync of current MEPs from the European Parliament's official XML list.
Committee seats come from the EP Open Data portal. Committee chairs and group
coordinators are only compared: differences go to the report for human review.
Writes to the test version (preview-vN/) when there is one, else to the live files.
Fails closed when the source format is unexpected; never empties the directory.
"""
import json
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.request import Request, urlopen

SOURCE = "https://www.europarl.europa.eu/meps/en/full-list/xml"
# Backup source (EP Open Data portal), used when the XML list answers empty.
OPEN_DATA = "https://data.europarl.europa.eu/api/v2/meps/show-current?format=application%2Fld%2Bjson"
OPEN_DATA_GROUPS = {"PPE","S&D","PfE","ECR","Renew","Verts/ALE","The Left","ESN","NI"}
MEP_RECORDS = "https://data.europarl.europa.eu/api/v2/meps/"
BODIES = "https://data.europarl.europa.eu/api/v2/corporate-bodies/"
BUREAU = {"CHAIR":"COMMITTEE_CHAIR","CHAIR_VICE":"COMMITTEE_VICE_CHAIR"}
# Exit code telling the workflow that the sources are down and a later run should retry.
EXIT_UNAVAILABLE = 75
BASE = next(iter(sorted(Path(".").glob("preview-v*"))),Path("."))
MEMBERS = BASE/"members.json"
COUNTRIES = {
 "BE":"Belgium","BG":"Bulgaria","CZ":"Czechia","DK":"Denmark","DE":"Germany",
 "EE":"Estonia","IE":"Ireland","EL":"Greece","GR":"Greece","ES":"Spain",
 "FR":"France","HR":"Croatia","IT":"Italy","CY":"Cyprus","LV":"Latvia",
 "LT":"Lithuania","LU":"Luxembourg","HU":"Hungary","MT":"Malta","NL":"Netherlands",
 "AT":"Austria","PL":"Poland","PT":"Portugal","RO":"Romania","SI":"Slovenia",
 "SK":"Slovakia","FI":"Finland","SE":"Sweden"
}
GROUPS = {
 "Group of the European People's Party (Christian Democrats)":"PPE",
 "Group of the Progressive Alliance of Socialists and Democrats in the European Parliament":"S&D",
 "Patriots for Europe Group":"PfE",
 "Renew Europe Group":"Renew",
 "European Conservatives and Reformists Group":"ECR",
 "Renew Europe Group":"Renew",
 "Group of the Greens/European Free Alliance":"Verts/ALE",
 "The Left group in the European Parliament - GUE/NGL":"The Left",
 "Europe of Sovereign Nations Group":"ESN",
 "Non-attached Members":"NI",
 "Non-attached":"NI",
}

class SourceUnavailable(RuntimeError):
    """The EP servers are down for now; nothing suggests that the data or format changed."""

def is_outage(error):
    if isinstance(error,HTTPError):
        return error.code>=500 or error.code==429
    return isinstance(error,(OSError,HTTPException))

def read_json(request,attempts=4,wait=20):
    """Read one Open Data answer, retrying while the portal is down or limits the request rate."""
    for attempt in range(1,attempts+1):
        try:
            with urlopen(request,timeout=65) as response:
                return json.loads(response.read(65_000_000))
        except (OSError,HTTPException,ValueError) as error:
            print(f"Open Data attempt {attempt}/{attempts} failed: {error}",flush=True)
            if attempt==attempts:
                if is_outage(error):
                    raise SourceUnavailable(f"EP Open Data unavailable after {attempts} attempts ({error}); existing data left unchanged") from error
                raise
            time.sleep(wait*attempt)

def text(node, *names):
    for name in names:
        for child in node.iter():
            key=child.tag.rsplit("}",1)[-1].lower()
            if key==name.lower() and child.text and child.text.strip():
                return child.text.strip()
    return ""

def fetch_xml(attempts=3, wait=15):
    """Download the official list, retrying: the EP site sometimes answers with an empty body."""
    request=Request(SOURCE,headers={"User-Agent":"Mozilla/5.0 (compatible; EuropeanParliamentDirectory/1.0)","Accept":"application/xml,text/xml;q=0.9,*/*;q=0.5"})
    last=None
    for attempt in range(1,attempts+1):
        try:
            with urlopen(request,timeout=65) as response:
                data=response.read(8_000_000)
            if not data.strip():
                raise ValueError("empty response from the European Parliament site")
            return ET.fromstring(data)
        except Exception as error:
            last=error
            print(f"Attempt {attempt}/{attempts} failed: {error}",flush=True)
            if attempt<attempts:
                time.sleep(wait*attempt)
    raise RuntimeError(f"Official MEP list unavailable after {attempts} attempts ({last}); existing data left unchanged")

def read_official(root):
    rows=[]
    for elem in root.iter():
        if elem.tag.rsplit("}",1)[-1].lower()!="mep":
            continue
        mid=text(elem,"id","mepId","persId")
        name=text(elem,"fullName","name")
        country=text(elem,"country","countryCode")
        group=text(elem,"politicalGroup","politicalGroupName","group")
        if not mid.isdigit() or not name or not country or not group:
            continue
        country=COUNTRIES.get(country.upper(),country)
        group=GROUPS.get(group)
        if group is None:
            raise ValueError("Unknown political group for "+mid+": "+str(text(elem,"politicalGroup","politicalGroupName","group")))
        if country not in COUNTRIES.values():
            raise ValueError("Unknown country for "+mid+": "+country)
        rows.append({"id":mid,"name":name,"country":country,"group":group})
    return check_roster(rows)

def check_roster(rows):
    if not 680<=len(rows)<=735:
        raise ValueError("Unexpected MEP count: "+str(len(rows))+"; source may have changed")
    if len({x["id"] for x in rows})!=len(rows):
        raise ValueError("Duplicate IDs in official data")
    return rows

def read_open_data(payload):
    rows=[]
    for item in payload.get("data") or []:
        mid=str(item.get("identifier") or "").strip()
        name=str(item.get("label") or "").strip()
        code=str(item.get("api:country-of-representation") or "").strip().upper()
        group=str(item.get("api:political-group") or "").strip()
        if not mid.isdigit() or not name:
            continue
        country=COUNTRIES.get(code)
        if country is None:
            raise ValueError("Unknown country for "+mid+": "+code)
        if group not in OPEN_DATA_GROUPS:
            raise ValueError("Unknown political group for "+mid+": "+group)
        rows.append({"id":mid,"name":name,"country":country,"group":group})
    return check_roster(rows)

def fetch_open_data():
    request=Request(OPEN_DATA,headers={"User-Agent":"Vademecum-PE-Data-Check/1.0","Accept":"application/ld+json, application/json;q=0.9"})
    return read_open_data(read_json(request))

def fetch_member_email(mid):
    """Use the published mailbox on the individual EP Open Data record."""
    url=f"https://data.europarl.europa.eu/api/v2/meps/{mid}"
    request=Request(url,headers={"Accept":"application/ld+json, application/json"})
    with urlopen(request,timeout=12) as response:
        records=json.load(response).get("data",[])
    for record in records:
        if str(record.get("identifier"))!=mid:
            continue
        addresses=record.get("hasEmail",[])
        for value in addresses if isinstance(addresses,list) else [addresses]:
            if isinstance(value,str):
                address=value.removeprefix("mailto:").lower()
                if re.fullmatch(r"[a-z0-9._+'-]+@europarl\.europa\.eu",address):
                    return address
    return ""

def fetch_records(url,ids,batch=50):
    """Read several Open Data records per request."""
    ids=list(ids)
    records=[]
    for start in range(0,len(ids),batch):
        request=Request(url+",".join(ids[start:start+batch])+"?format=application%2Fld%2Bjson",
                        headers={"User-Agent":"Vademecum-PE-Data-Check/1.0","Accept":"application/ld+json, application/json;q=0.9"})
        records+=read_json(request).get("data") or []
    return records

def read_committees(records,labels,known,today):
    """Return {mep id: {committee code: set of roles}} for seats held today."""
    result={}
    for record in records:
        seats=result.setdefault(str(record.get("identifier")),{})
        memberships=record.get("hasMembership") or []
        for item in memberships if isinstance(memberships,list) else [memberships]:
            if "/COMMITTEE_PARLIAMENTARY" not in str(item.get("membershipClassification")):
                continue
            period=item.get("memberDuring") or {}
            if period.get("startDate","")>today or period.get("endDate",today)<today:
                continue
            code=labels.get(str(item.get("organization","")).rsplit("/",1)[-1])
            if code not in known:
                raise ValueError("Unknown committee: "+str(item.get("organization"))+" "+str(code))
            seats.setdefault(code,set()).add(str(item.get("role","")).rsplit("/",1)[-1])
    return result

def fetch_committees(ids,known,today):
    records=fetch_records(MEP_RECORDS,ids)
    missing=set(ids)-{str(r.get("identifier")) for r in records}
    if missing:
        raise ValueError("Open Data records missing: "+", ".join(sorted(missing)))
    bodies={str(m.get("organization","")).rsplit("/",1)[-1] for r in records for m in r.get("hasMembership") or []
            if "/COMMITTEE_PARLIAMENTARY" in str(m.get("membershipClassification"))}
    labels={str(b.get("identifier")):b.get("label") for b in fetch_records(BODIES,sorted(bodies))}
    return read_committees(records,labels,known,today)

def apply_committees(item,seats,now):
    """Update the committee list of one member; return a readable change, or None."""
    target={code:"SUBSTITUTE" if roles<={"MEMBER_SUBSTITUTE"} else "MEMBER" for code,roles in seats.items()}
    before={c["code"]:c["status"] for c in item.get("committees",[])}
    if before==target:
        return None
    order=[code for code in before if code in target]+sorted(set(target)-set(before))
    item["committees"]=[{"code":code,"status":target[code],"position":target[code]} for code in order]
    item["committeesCheckedAt"]=now
    return {"name":item["name"],"from":before,"to":target}

def review_bureau(members,committees):
    """Committee chairs and vice-chairs that differ from the official data."""
    notes=[]
    for m in members:
        ours={(f["committee"],f["type"]) for f in m.get("parliamentaryFunctions",[]) if f.get("type") in BUREAU.values()}
        official={(code,BUREAU[role]) for code,roles in committees[m["id"]].items() for role in roles if role in BUREAU}
        notes+=[f"{m['name']} : {code} {kind} à ajouter" for code,kind in sorted(official-ours)]
        notes+=[f"{m['name']} : {code} {kind} à retirer" for code,kind in sorted(ours-official)]
    return notes

def review_coordinators(entries,members,committees):
    """Coordinators are not in the official data: list those that cannot be right any more."""
    by_id={m["id"]:m for m in members}
    notes=[]
    for e in entries:
        m=by_id.get(str(e["id"]))
        label=f"{m['name'] if m else e['id']} : {e['committee']} ({e['group']})"
        if m is None:
            notes.append(label+", n'est plus député")
        elif m["group"]!=e["group"]:
            notes.append(label+", siège maintenant dans le groupe "+m["group"])
        elif e["committee"] not in committees[m["id"]]:
            notes.append(label+", n'est plus dans la commission")
    return notes

def load_official():
    """Official XML list first; EP Open Data as a backup. Returns (rows, source)."""
    try:
        return read_official(fetch_xml()),SOURCE
    except Exception as error:
        print("XML list unavailable, trying EP Open Data:",error,flush=True)
    return fetch_open_data(),OPEN_DATA

def main():
    current=json.loads(MEMBERS.read_text(encoding="utf-8"))
    official,source=load_official()
    old={str(m["id"]):m for m in current}
    before=set(old)
    after={m["id"] for m in official}
    additions=sorted(after-before)
    departures=sorted(before-after)
    # A large change is almost certainly a parsing error, not a parliamentary reshuffle.
    if len(additions)>20 or len(departures)>20:
        raise ValueError("Suspicious membership change: +"+str(len(additions))+" / -"+str(len(departures)))
    now=datetime.now(timezone.utc).strftime("%Y-%m-%d")
    updated=[]
    changed_groups=[]
    for entry in official:
        mid=entry["id"]
        if mid in old:
            item=old[mid].copy()
            if item.get("group")!=entry["group"]:
                changed_groups.append({"name":item.get("name"),"from":item.get("group"),"to":entry["group"]})
            item.update({"name":entry["name"],"country":entry["country"],"group":entry["group"]})
        else:
            item={
                **entry,"lastName":entry["name"].split()[-1].title(),
                "groupLabel":"","gender":"","genderSource":"",
                "role":"","coordinators":[],"committees":[],
                "parliamentaryFunctions":[]
            }
        if not item.get("email") or (mid in old and item["name"]!=old[mid]["name"]):
            try:
                address=fetch_member_email(mid)
                if address:
                    item["email"]=address
            except (OSError,ValueError) as error:
                print(f"Official email lookup failed for {mid}: {error}",flush=True)
        if item!=old.get(mid):
            # Only refreshed members get the new source/date (keeps hand-curated sources).
            item["membershipSource"]=source
            item["membershipCheckedAt"]=now
        updated.append(item)
    # Keep the existing order (no noisy diff); newcomers are inserted alphabetically.
    position={str(m["id"]):i for i,m in enumerate(current)}
    kept=sorted((m for m in updated if m["id"] in position),key=lambda m:position[m["id"]])
    for item in (m for m in updated if m["id"] not in position):
        key=(item.get("lastName") or item["name"]).casefold()
        at=next((i for i,m in enumerate(kept) if (m.get("lastName") or m["name"]).casefold()>key),len(kept))
        kept.insert(at,item)
    updated=kept
    known=json.loads((BASE/"committees.json").read_text(encoding="utf-8"))
    committees=fetch_committees([m["id"] for m in updated],known,now)
    changed_committees=[c for c in (apply_committees(m,committees[m["id"]],now) for m in updated) if c]
    if len(changed_committees)>150:
        raise ValueError("Suspicious committee change: "+str(len(changed_committees))+" members")
    coordinators=json.loads((BASE/"coordinators.json").read_text(encoding="utf-8"))["entries"]
    result={
      "checkedAt":now,"total":len(updated),
      "newMembers":[{"id":m["id"],"name":m["name"]} for m in official if m["id"] in additions],
      "departedMembers":[{"id":mid,"name":old[mid]["name"]} for mid in departures],
      "changedGroups":changed_groups,
      "changedCommittees":changed_committees,
      "bureauToReview":review_bureau(updated,committees),
      "coordinatorsToReview":review_coordinators(coordinators,updated,committees),
      "scope":"Roster, names, countries, groups and committee seats. Committee chairs and coordinators are listed for review, never changed. Hemicycle seats are not checked."
    }
    Path("monthly-sync-report.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    # Only the date of the check changed? Leave members.json untouched.
    if updated!=current:
        MEMBERS.write_text(json.dumps(updated,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        if BASE!=Path("."):
            subprocess.run([sys.executable,"scripts/version_test.py","sceller"],check=True)
    print(json.dumps(result,ensure_ascii=False,indent=2))

if __name__=="__main__":
    try:
        main()
    except SourceUnavailable as error:
        print(error,flush=True)
        sys.exit(EXIT_UNAVAILABLE)
