#!/usr/bin/env python3
"""Build compact observed price histories from retained Git snapshots; no network or AI."""
import argparse
import json
import re
import subprocess
from datetime import datetime, timezone, timedelta
from pathlib import Path

JST = timezone(timedelta(hours=9))
PLATFORMS = {"Switch", "PS", "Steam", "Xbox"}
OUTPUT = Path("data/price-history")
FIELDS = ("price", "discount", "regular", "memberOnly", "saleStart", "saleEnd")


def stamp(value):
    if not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            return None
        return dt.astimezone(JST).isoformat(timespec="seconds")
    except ValueError:
        return None


def sale_date(value):
    if isinstance(value, str) and len(value) == 10:
        try:
            return datetime.strptime(value, "%Y-%m-%d").date().isoformat()
        except ValueError:
            return None
    return stamp(value)


def integer(value, maximum=None):
    return value if type(value) is int and value >= 0 and (maximum is None or value <= maximum) else None


def record(observations, game_id, offer):
    platform = offer.get("platform")
    at = stamp(offer.get("checkedAt"))
    price = integer(offer.get("price"))
    if not isinstance(game_id, str) or not game_id or platform not in PLATFORMS or at is None or price is None:
        return
    point = {
        "checkedAt": at,
        "price": price,
        "discount": integer(offer.get("discount"), 100),
        "regular": integer(offer.get("regular")),
        "memberOnly": offer.get("memberOnly") if type(offer.get("memberOnly")) is bool else None,
        "saleStart": sale_date(offer.get("saleStart")),
        "saleEnd": sale_date(offer.get("saleEnd")),
    }
    # For identical observation timestamps, later Git snapshots supersede earlier ones.
    observations.setdefault((game_id, platform), {})[at] = point


def ingest(observations, games, posts):
    for post in posts:
        for entry in post.get("entries", []):
            for offer in entry.get("offers", []):
                record(observations, entry.get("gameId"), offer)
    for game in games:
        for offer in game.get("offers", []):
            record(observations, game.get("id"), offer)


def compact(observations):
    result = {"schemaVersion": 1, "games": {}}
    for (game_id, platform), points in sorted(observations.items()):
        history = []
        previous = None
        for _, point in sorted(points.items()):
            state = tuple(point[field] for field in FIELDS)
            if state != previous:
                history.append(point)
                previous = state
        if history:
            result["games"].setdefault(game_id, {})[platform] = history
    return result


def git(*args):
    return subprocess.check_output(["git", *args], text=True, encoding="utf-8")


def build():
    observations = {}
    game_path = "data/games.json"
    legacy_path = "data/posts.json"
    month_pattern = re.compile(r"data/posts/\d{4}-\d{2}\.json")
    paths = (game_path, legacy_path, "data/posts")
    commits = git("log", "--first-parent", "--reverse", "--format=%H", "HEAD", "--", *paths).splitlines()
    seen = set()
    # Replay unique source blobs; deleted legacy files remain available in Git history.
    for commit in commits:
        tree = git("ls-tree", "-r", commit, "--", *paths)
        entries = []
        for line in tree.splitlines():
            meta, path = line.split("\t", 1)
            if path in (game_path, legacy_path) or month_pattern.fullmatch(path):
                entries.append((path, meta.split()[2]))
        # Article snapshots precede current games at each revision.
        for path, blob in sorted(entries, key=lambda item: (item[0] == game_path, item[0])):
            key = (path, blob)
            if key in seen:
                continue
            seen.add(key)
            data = json.loads(git("show", blob))
            ingest(observations, data if path == game_path else [], data if path != game_path else [])
    current_posts = []
    for path in sorted(Path("data/posts").glob("*.json")):
        if month_pattern.fullmatch(path.as_posix()):
            current_posts.extend(json.loads(path.read_text(encoding="utf-8")))
    ingest(observations, json.loads(Path(game_path).read_text(encoding="utf-8")), current_posts)
    return compact(observations)


def write_histories(data):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for game_id, platforms in data["games"].items():
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", game_id):
            raise ValueError(f"Invalid game ID: {game_id}")
        path = OUTPUT / f"{game_id}.json"
        content = json.dumps({"schemaVersion": 1, "gameId": game_id, "platforms": platforms},
                             ensure_ascii=False, indent=2) + "\n"
        if not path.exists() or path.read_text(encoding="utf-8") != content:
            path.write_text(content, encoding="utf-8")


def self_test():
    obs = {}
    base = {"platform": "Steam", "price": 1000, "discount": 50, "regular": 2000,
            "memberOnly": False, "saleEnd": "2026-12-10T00:00:00+09:00"}
    for day, price, discount in [(1, 1000, 50), (2, 1000, 50), (3, 500, 75), (4, 1000, 50)]:
        record(obs, "test", {**base, "checkedAt": f"2026-12-0{day}T07:00:00+09:00",
                             "price": price, "discount": discount})
    record(obs, "test", {**base, "platform": "Switch", "checkedAt": "2026-12-01T07:00:00+09:00"})
    record(obs, "test", {**base, "checkedAt": None, "price": 1})
    data = compact(obs)["games"]["test"]
    assert [p["price"] for p in data["Steam"]] == [1000, 500, 1000]
    assert len(data["Switch"]) == 1
    assert data["Steam"][0]["checkedAt"] == "2026-12-01T07:00:00+09:00"
    assert all(p["discount"] > 0 for p in data["Steam"])  # no invented normal-price event
    print("Price history self-test passed")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    data = build()
    write_histories(data)
    series = [points for platforms in data["games"].values() for points in platforms.values()]
    print(f"{len(data['games'])} games, {len(series)} platform histories, {sum(map(len, series))} observations")


if __name__ == "__main__":
    main()
