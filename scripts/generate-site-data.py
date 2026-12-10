#!/usr/bin/env python3
"""Build derived listing/search indexes and RSS from monthly article sources."""
import json
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from email.utils import format_datetime
from pathlib import Path

POST_DIR = Path("data/posts")
SEARCH_DIR = POST_DIR / "search"
BASE = "https://suzu2384.github.io/metroidvania-deals/"
ATOM = "http://www.w3.org/2005/Atom"
JST = timezone(timedelta(hours=9))
ET.register_namespace("atom", ATOM)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def monthly_posts():
    months, seen = {}, set()
    for path in sorted(POST_DIR.glob("*.json")):
        if not re.fullmatch(r"\d{4}-\d{2}", path.stem):
            continue
        posts = read_json(path)
        if not isinstance(posts, list):
            raise ValueError(f"Invalid article array: {path}")
        for p in posts:
            datetime.strptime(p["date"], "%Y-%m-%d")
            if p["date"][:7] != path.stem or p["id"] != p["date"] + "-sales" or p["id"] in seen:
                raise ValueError(f"Duplicate or mismatched article ID: {p['id']}")
            seen.add(p["id"])
        months[path.stem] = sorted(posts, key=lambda p: (p["date"], p["id"]), reverse=True)
    return months


def ordered_posts(months):
    return sorted((p for rows in months.values() for p in rows), key=lambda p: (p["date"], p["id"]), reverse=True)


def index_entry(p):
    return {**{k: p[k] for k in ("id", "date", "title", "tags", "summary", "games")},
            "checkedAt": p.get("checkedAt"), "month": p["date"][:7]}


def search_text(p):
    return " ".join(p.get("body", []) + [
        e["title"] + " " + e["description"] + " " + " ".join(o["platform"] for o in e.get("offers", []))
        for e in p.get("entries", [])
    ])


def rss(posts):
    root = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(root, "channel")
    for key, value in (("title", "メヴァディール"), ("link", BASE),
                       ("description", "メトロイドヴァニア専門のゲーム情報"), ("language", "ja")):
        ET.SubElement(channel, key).text = value
    ET.SubElement(channel, f"{{{ATOM}}}link", {"href": BASE + "feed.xml", "rel": "self", "type": "application/rss+xml"})
    for p in posts:
        item = ET.SubElement(channel, "item")
        url = BASE + "#post/" + p["id"]
        ET.SubElement(item, "title").text = p["title"]
        ET.SubElement(item, "link").text = url
        ET.SubElement(item, "guid", {"isPermaLink": "true"}).text = url
        dt = datetime.fromisoformat((p.get("checkedAt") or p["date"] + "T07:00:00+09:00").replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=JST)
        ET.SubElement(item, "pubDate").text = format_datetime(dt.astimezone(timezone.utc), usegmt=True)
        ET.SubElement(item, "description").text = p["summary"]
        for tag in p["tags"]:
            ET.SubElement(item, "category").text = tag
    return root


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(value, ensure_ascii=False, indent=2) + "\n"
    if not path.exists() or path.read_text(encoding="utf-8") != content:
        path.write_text(content, encoding="utf-8")


def main():
    months = monthly_posts()
    posts = ordered_posts(months)
    write_json(POST_DIR / "index.json", [index_entry(p) for p in posts])
    for month, rows in months.items():
        write_json(SEARCH_DIR / f"{month}.json", {p["id"]: search_text(p) for p in rows})
    for path in SEARCH_DIR.glob("*.json"):
        if re.fullmatch(r"\d{4}-\d{2}", path.stem) and path.stem not in months:
            path.unlink()
    content = ET.tostring(rss(posts), encoding="utf-8", xml_declaration=True) + b"\n"
    path = Path("feed.xml")
    if not path.exists() or path.read_bytes() != content:
        path.write_bytes(content)
    print(f"Generated indexes and RSS for {len(posts)} articles in {len(months)} months")


if __name__ == "__main__":
    main()
