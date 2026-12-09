#!/usr/bin/env python3
"""Validate split articles, index, price histories and RSS without external APIs."""
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def index_entry(post):
    return {
        "id": post["id"], "date": post["date"], "title": post["title"],
        "tags": post["tags"], "summary": post["summary"], "games": post["games"],
        "checkedAt": post.get("checkedAt"), "month": post["date"][:7],
        "searchText": " ".join(post.get("body", []) + [
            e["title"] + " " + e["description"] + " " + " ".join(o["platform"] for o in e.get("offers", []))
            for e in post.get("entries", [])
        ]),
    }


def main():
    games = load("data/games.json")
    ids = {g["id"] for g in games}
    assert len(ids) == len(games), "Duplicate game IDs"
    posts = []
    for path in sorted(Path("data/posts").glob("*.json")):
        if not re.fullmatch(r"\d{4}-\d{2}", path.stem):
            continue
        month_posts = load(path)
        assert all(p["date"][:7] == path.stem for p in month_posts), path
        posts.extend(month_posts)
    assert len({p["id"] for p in posts}) == len(posts), "Duplicate post IDs"
    assert all(set(p["games"]) <= ids for p in posts), "Unknown game reference"
    assert all(e["gameId"] in ids for p in posts for e in p.get("entries", [])), "Unknown entry game"
    expected = sorted(map(index_entry, posts), key=lambda p: (p["date"], p["id"]), reverse=True)
    assert load("data/posts/index.json") == expected, "Post index differs from article data"
    for path in Path("data/price-history").glob("*.json"):
        history = load(path)
        assert history["schemaVersion"] == 1 and history["gameId"] == path.stem, path
        for platform, points in history["platforms"].items():
            assert platform in {"Switch", "PS", "Steam", "Xbox"}, path
            assert [p["checkedAt"] for p in points] == sorted({p["checkedAt"] for p in points}), path
    feed = ET.parse("feed.xml")
    links = [i.findtext("link") for i in feed.findall("./channel/item")]
    expected_links = {"https://suzu2384.github.io/metroidvania-deals/#post/" + p["id"] for p in posts}
    assert len(links) == len(set(links)) and set(links) == expected_links, "RSS article mismatch"
    print(f"Validated {len(games)} games and {len(posts)} articles")


if __name__ == "__main__":
    main()
