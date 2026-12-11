#!/usr/bin/env python3
"""Validate canonical and generated site data."""
import importlib.util
import xml.etree.ElementTree as ET
from pathlib import Path

spec = importlib.util.spec_from_file_location("generate_site_data", Path(__file__).with_name("generate-site-data.py"))
generator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generator)
load = generator.read_json


def main():
    games = load("data/games.json")
    ids = {g["id"] for g in games}
    assert len(ids) == len(games), "Duplicate game IDs"
    months = generator.monthly_posts()
    posts = generator.ordered_posts(months)
    assert load("data/posts/monitor-listing-index.json") == generator.monitor_listing_index(posts), "Monitor listing index mismatch"
    assert all(set(p["games"]) <= ids for p in posts), "Unknown game reference"
    assert all(e["gameId"] in ids for p in posts for e in p.get("entries", [])), "Unknown entry game"
    assert load("data/posts/index.json") == [generator.index_entry(p) for p in posts], "Post index mismatch"
    search_dir = Path("data/posts/search")
    assert {p.stem for p in search_dir.glob("*.json")} == set(months), "Search month mismatch"
    for month, rows in months.items():
        assert load(search_dir / f"{month}.json") == {p["id"]: generator.search_text(p) for p in rows}, month
    badge_dir = Path("data/posts/badges")
    assert {p.stem for p in badge_dir.glob("*.json")} == set(months), "Badge month mismatch"
    for month, labels in generator.article_badges(months).items():
        assert load(badge_dir / f"{month}.json") == labels, "Badge mismatch"
    for path in Path("data/price-history").glob("*.json"):
        history = load(path)
        assert history["schemaVersion"] == 1 and history["gameId"] == path.stem, path
        for platform, points in history["platforms"].items():
            assert platform in {"Switch", "PS", "Steam", "Xbox"}, path
            assert [p["checkedAt"] for p in points] == sorted({p["checkedAt"] for p in points}), path
    for filename in generator.FEEDS:
        assert ET.tostring(ET.parse(filename).getroot()) == ET.tostring(generator.rss(posts, filename)), f"RSS mismatch: {filename}"
    manifest = load("manifest.json")
    assert manifest["start_url"] == "./" and manifest["scope"] == "./", "Manifest scope mismatch"
    for icon in manifest["icons"]:
        path = Path(icon["src"])
        assert path.is_file(), f"Missing icon: {path}"
        data = path.read_bytes()
        assert data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR", f"Invalid PNG: {path}"
        assert f"{int.from_bytes(data[16:20], 'big')}x{int.from_bytes(data[20:24], 'big')}" == icon["sizes"], f"Icon size mismatch: {path}"
    assert load("data/price-record-index.json") == generator.price_record_index(), "Price record index mismatch"
    print(f"Validated {len(games)} games and {len(posts)} articles")


if __name__ == "__main__":
    main()
