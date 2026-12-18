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
BADGE_DIR = POST_DIR / "badges"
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
            if p["date"][:7] != path.stem or not re.fullmatch(re.escape(p["date"]) + r"-[a-z0-9][a-z0-9-]*", p["id"]) or p["id"] in seen:
                raise ValueError(f"Duplicate or mismatched article ID: {p['id']}")
            if p.get("publishedAt"):
                published = datetime.fromisoformat(p["publishedAt"])
                if published.tzinfo is None or published.astimezone(JST).date().isoformat() != p["date"]:
                    raise ValueError(f"Invalid publication time: {p['id']}")
            seen.add(p["id"])
        months[path.stem] = sorted(posts, key=post_sort_key, reverse=True)
    return months


def post_sort_key(p):
    published = p.get("publishedAt") or ""
    return p["date"], bool(published), published, p["id"]


def ordered_posts(months):
    return sorted((p for rows in months.values() for p in rows), key=post_sort_key, reverse=True)


def cover_game_ids(p):
    # Rank by the maximum documented discount in this article, not current prices.
    scores = {}
    for entry in p.get("entries", []):
        gid = entry["gameId"]
        best = max((o["discount"] for o in entry.get("offers", [])
                    if type(o.get("discount")) is int), default=-1)
        scores[gid] = max(scores.get(gid, -1), best)
    return sorted(scores, key=lambda gid: (-scores[gid], gid))[:3]


def index_entry(p):
    row = {**{k: p[k] for k in ("id", "date", "title", "tags", "summary", "games")},
           "checkedAt": p.get("checkedAt"), "month": p["date"][:7], "coverGameIds": cover_game_ids(p)}
    for key in ("publishedAt", "articleType", "coverImage", "comicImage", "comicAlt"):
        if p.get(key):
            row[key] = p[key]
    return row


def search_text(p):
    return " ".join(p.get("body", []) + [
        e["title"] + " " + e["description"] + " " + " ".join(o["platform"] for o in e.get("offers", []))
        for e in p.get("entries", [])
    ])


def article_badges(months):
    """Compare strictly earlier articles, not current prices or other membership conditions."""
    seen_games, seen_platforms, minima = set(), set(), {}
    result = {month: {} for month in months}
    by_date = {}
    for p in ordered_posts(months):
        by_date.setdefault(p["date"], []).append(p)
    for date, rows in sorted(by_date.items()):
        for p in rows:
            labels = {}
            for e in p.get("entries", []):
                gid = e["gameId"]
                for o in e.get("offers", []):
                    platform = o["platform"]
                    key = (gid, platform)
                    price = o.get("price")
                    condition = o.get("memberOnly")
                    prev = minima.get((gid, platform, condition))
                    badge = None
                    if gid not in seen_games:
                        badge = {"type": "new"}
                    elif key not in seen_platforms:
                        badge = {"type": "platform"}
                    elif type(price) is int and price >= 0 and type(condition) is bool and prev is not None and price < prev:
                        badge = {"type": "drop", "amount": prev - price}
                    if badge:
                        labels.setdefault(gid, {})[platform] = badge
            result[date[:7]][p["id"]] = labels
        for p in rows:
            for e in p.get("entries", []):
                gid = e["gameId"]
                seen_games.add(gid)
                for o in e.get("offers", []):
                    platform = o["platform"]
                    seen_platforms.add((gid, platform))
                    price, condition = o.get("price"), o.get("memberOnly")
                    if type(price) is int and price >= 0 and type(condition) is bool:
                        k = (gid, platform, condition)
                        minima[k] = min(price, minima.get(k, price))
    return result


FEEDS = {
    "feed.xml": ("", None, None),
    "feed-switch.xml": ("Switch", "Switch", None),
    "feed-ps.xml": ("PS", "PS", None),
    "feed-steam.xml": ("Steam", "Steam", None),
    "feed-xbox.xml": ("Xbox", "Xbox", None),
    "feed-50.xml": ("50%以上", None, 50),
    "feed-75.xml": ("75%以上", None, 75),
}


def feed_entries(p, platform=None, minimum=None):
    entries = []
    for entry in p.get("entries", []):
        offers = [o for o in entry.get("offers", [])
                  if (platform is None or o.get("platform") == platform)
                  and (minimum is None or (type(o.get("discount")) is int and o["discount"] >= minimum))]
        if offers:
            entries.append({**entry, "offers": offers})
    return entries


def rss_description(p, entries=None, label=""):
    rows = []
    for e in p.get("entries", []) if entries is None else entries:
        offers = []
        for o in e.get("offers", []):
            if type(o.get("price")) is not int:
                continue
            discount = o.get("discount")
            off = f" {discount}%OFF" if type(discount) is int and discount > 0 else ""
            member = "（会員限定）" if o.get("memberOnly") else ""
            offers.append(f"{o['platform']}{off} {o['price']:,}円{member}")
        if offers:
            rows.append(e["title"] + "：" + " ／ ".join(offers))
    intro = p["summary"] if not label else f"{p['date']}掲載時点の{label}該当作品。現在価格は公式ストアでご確認ください。"
    return "\n".join([intro, *rows])


def rss(posts, filename="feed.xml"):
    label, platform, minimum = FEEDS[filename]
    root = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(root, "channel")
    suffix = " | " + label if label else ""
    for key, value in (("title", "メヴァディール" + suffix), ("link", BASE),
                       ("description", "メトロイドヴァニア専門のゲーム情報" + suffix), ("language", "ja")):
        ET.SubElement(channel, key).text = value
    ET.SubElement(channel, f"{{{ATOM}}}link", {"href": BASE + filename, "rel": "self", "type": "application/rss+xml"})
    for p in posts:
        entries = feed_entries(p, platform, minimum) if label else None
        if label and not entries:
            continue
        item = ET.SubElement(channel, "item")
        url = BASE + "#post/" + p["id"]
        title = p["title"] if not label else f"{p['date']} {label}の掲載セール {len(entries)}作品"
        ET.SubElement(item, "title").text = title
        ET.SubElement(item, "link").text = BASE + "articles/" + p["id"] + "/"
        ET.SubElement(item, "guid", {"isPermaLink": "true"}).text = url
        dt = datetime.fromisoformat((p.get("publishedAt") or p.get("checkedAt") or p["date"] + "T07:00:00+09:00").replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=JST)
        ET.SubElement(item, "pubDate").text = format_datetime(dt.astimezone(timezone.utc), usegmt=True)
        ET.SubElement(item, "description").text = rss_description(p, entries, label)
        for tag in p["tags"]:
            ET.SubElement(item, "category").text = tag
    return root


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(value, ensure_ascii=False, indent=2) + "\n"
    if not path.exists() or path.read_text(encoding="utf-8") != content:
        path.write_text(content, encoding="utf-8")


def comparable_low(offer, points, allow_tie=False):
    if type(offer.get("memberOnly")) is not bool or type(offer.get("price")) is not int or offer["price"] < 0 or not offer.get("checkedAt"):
        return False
    try:
        at = datetime.fromisoformat(offer["checkedAt"])
        if at.tzinfo is None:
            return False
        past = [p["price"] for p in points if p.get("memberOnly") is offer["memberOnly"] and type(p.get("price")) is int and p["price"] >= 0 and datetime.fromisoformat(p["checkedAt"]) < at]
    except (ValueError, TypeError, KeyError):
        return False
    return bool(past) and (offer["price"] <= min(past) if allow_tie else offer["price"] < min(past))


def price_record_index(allow_tie=False):
    games = read_json(Path("data/games.json"))
    result = {}
    for g in games:
        path = Path("data/price-history") / (g["id"] + ".json")
        if not path.is_file():
            continue
        history = read_json(path).get("platforms", {})
        records = [o for o in g.get("offers", []) if comparable_low(o, history.get(o["platform"], []), allow_tie)]
        if records:
            result[g["id"]] = ([{"platform": o["platform"], "price": o["price"], "memberOnly": o["memberOnly"], "checkedAt": o["checkedAt"]} for o in records]
                               if allow_tie else [o["platform"] for o in records])
    return result


def test_comparable_low():
    offer = {"price": 500, "memberOnly": False, "checkedAt": "2026-12-11T07:00:00+09:00"}
    past = [{"price": 500, "memberOnly": False, "checkedAt": "2026-12-10T07:00:00+09:00"},
            {"price": 100, "memberOnly": True, "checkedAt": "2026-12-10T07:00:00+09:00"},
            {"price": 10, "memberOnly": False, "checkedAt": "2026-12-12T07:00:00+09:00"}]
    assert not comparable_low(offer, past)
    assert comparable_low(offer, past, True)
    assert comparable_low({**offer, "price": 400}, past)
    assert not comparable_low({**offer, "price": 600}, past, True)
    assert not comparable_low(offer, [offer], True)
    assert not comparable_low({**offer, "memberOnly": None}, past, True)


def monitor_listing_index(posts):
    """Latest published offer per game, platform, and explicit membership condition."""
    result = {}
    for p in posts:
        for e in p.get("entries", []):
            for o in e.get("offers", []):
                if type(o.get("memberOnly")) is not bool or type(o.get("price")) is not int or type(o.get("discount")) is not int or o["discount"] <= 0 or not o.get("checkedAt"):
                    continue
                try:
                    at = datetime.fromisoformat(o["checkedAt"])
                    if at.tzinfo is None:
                        continue
                except (ValueError, TypeError):
                    continue
                key = (e["gameId"], o["platform"], o["memberOnly"])
                previous = result.get(key)
                if previous is None or at > previous[0]:
                    result[key] = (at, {"gameId": e["gameId"], "date": p["date"], "offer": o})
    return {"schemaVersion": 1, "entries": [result[k][1] for k in sorted(result)]}


def main():
    test_comparable_low()
    write_json(Path("data/price-record-index.json"), price_record_index())
    write_json(Path("data/price-low-index.json"), price_record_index(True))
    months = monthly_posts()
    posts = ordered_posts(months)
    write_json(POST_DIR / "monitor-listing-index.json", monitor_listing_index(posts))
    write_json(POST_DIR / "index.json", [index_entry(p) for p in posts])
    for month, rows in months.items():
        write_json(SEARCH_DIR / f"{month}.json", {p["id"]: search_text(p) for p in rows})
    for path in SEARCH_DIR.glob("*.json"):
        if re.fullmatch(r"\d{4}-\d{2}", path.stem) and path.stem not in months:
            path.unlink()
    for month, labels in article_badges(months).items():
        write_json(BADGE_DIR / f"{month}.json", labels)
    for path in BADGE_DIR.glob("*.json"):
        if re.fullmatch(r"\d{4}-\d{2}", path.stem) and path.stem not in months:
            path.unlink()
    for filename in FEEDS:
        content = ET.tostring(rss(posts, filename), encoding="utf-8", xml_declaration=True) + b"\n"
        path = Path(filename)
        if not path.exists() or path.read_bytes() != content:
            path.write_bytes(content)
    print(f"Generated indexes and RSS for {len(posts)} articles in {len(months)} months")


if __name__ == "__main__":
    main()
