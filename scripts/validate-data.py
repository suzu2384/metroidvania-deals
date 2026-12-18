#!/usr/bin/env python3
"""Validate canonical and generated site data."""
import importlib.util
from game_profiles import load_profiles
import re
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

spec = importlib.util.spec_from_file_location("generate_site_data", Path(__file__).with_name("generate-site-data.py"))
generator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generator)
load = generator.read_json


def tag_key(value):
    return unicodedata.normalize("NFKC", value).strip().lower()


def validate_taxonomy(games):
    taxonomy = load("data/taxonomy.json")
    assert taxonomy["schemaVersion"] == 1, "Unsupported taxonomy schema"
    categories = taxonomy["categories"]
    category_ids = {c["id"] for c in categories}
    assert len(category_ids) == len(categories), "Duplicate taxonomy category"
    assert all(re.fullmatch(r"[a-z][a-z0-9-]*", c["id"]) and c["label"].strip() for c in categories)
    tag_ids, labels, lookup = set(), set(), {}
    for tag in taxonomy["tags"]:
        assert re.fullmatch(r"[a-z][a-z0-9-]*", tag["id"]) and tag["id"] not in tag_ids, "Duplicate or invalid tag ID"
        assert tag["category"] in category_ids and tag["label"].strip() and tag["criteria"].strip(), "Incomplete tag definition"
        assert tag["label"] not in labels and isinstance(tag["aliases"], list), "Invalid tag label or aliases"
        assert tag.get("status", "active") in {"active", "legacy"}, "Invalid tag status"
        tag_ids.add(tag["id"])
        labels.add(tag["label"])
        for name in [tag["label"], *tag["aliases"]]:
            assert isinstance(name, str) and name.strip(), "Empty tag name"
            key = tag_key(name)
            assert key not in lookup or lookup[key] == tag["id"], f"Ambiguous tag alias: {name}"
            lookup[key] = tag["id"]
    for game in games:
        assert isinstance(game["tags"], list) and all(isinstance(t, str) and t.strip() for t in game["tags"]), f"Invalid game tags: {game['id']}"
        assert len(game["tags"]) == len(set(game["tags"])), f"Duplicate game tags: {game['id']}"
        assert isinstance(game["description"], str) and game["description"].strip(), f"Missing description: {game['id']}"
        assert all(t in labels for t in game.get("legacyTags", [])), f"Invalid legacy tag: {game['id']}"
        for name in game["tags"]:
            if tag_key(name) not in lookup:
                print(f"WARNING: Unknown game tag: {game['id']}: {name}")
            elif name not in labels:
                print(f"WARNING: Noncanonical game tag: {game['id']}: {name}")


def lossless_webp_size(path):
    data = Path(path).read_bytes()
    assert data[:4] == b"RIFF" and data[8:16] == b"WEBPVP8L" and data[20] == 0x2f, f"Invalid lossless WebP: {path}"
    packed = int.from_bytes(data[21:25], "little")
    return (packed & 0x3fff) + 1, ((packed >> 14) & 0x3fff) + 1


def validate_comics(posts):
    for post in (p for p in posts if p.get("articleType") == "comic"):
        match = re.fullmatch(r"(\d{4}-\d{2}-\d{2})-comic-(\d{3})", post["id"])
        assert match and match.group(1) == post["date"], f"Invalid comic article ID: {post['id']}"
        episode = match.group(2)
        assert post["title"].startswith(f"【4コマ漫画 第{int(episode)}話】") and "4コマ漫画" in post["tags"], f"Invalid comic title or tag: {post['id']}"
        image = f"assets/comics/meva-comic-{episode}.webp"
        cover = f"assets/comics/meva-comic-{episode}-cover.webp"
        assert post.get("comicImage") == image and post.get("coverImage") == cover, f"Invalid comic paths: {post['id']}"
        size = lossless_webp_size(image)
        assert size == (1520, 3080) if episode == "001" else all(n > 0 for n in size), f"Invalid comic dimensions: {image}"
        assert lossless_webp_size(cover) == (600, 300), f"Invalid comic cover dimensions: {cover}"


def main():
    games = load("data/games.json")
    validate_taxonomy(games)
    profiles = load_profiles(games)
    print(f"Validated {len(profiles)} editorial game profiles")
    ids = {g["id"] for g in games}
    assert len(ids) == len(games), "Duplicate game IDs"
    months = generator.monthly_posts()
    posts = generator.ordered_posts(months)
    validate_comics(posts)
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
    assert load("data/price-low-index.json") == generator.price_record_index(True), "Price low index mismatch"
    print(f"Validated {len(games)} games and {len(posts)} articles")


if __name__ == "__main__":
    main()
