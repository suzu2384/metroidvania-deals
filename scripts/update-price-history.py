#!/usr/bin/env python3
"""Build compact observed price histories from retained Git snapshots; no network or AI."""
import argparse
import json
import subprocess
from datetime import datetime, timezone, timedelta
from pathlib import Path

JST = timezone(timedelta(hours=9))
PLATFORMS = {"Switch", "PS", "Steam", "Xbox"}
OUTPUT = Path("data/price-history.json")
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
    paths = ("data/games.json", "data/posts.json")
    commits = git("log", "--first-parent", "--reverse", "--format=%H", "HEAD", "--", *paths).splitlines()
    seen = set()
    # Replay unique blobs chronologically. This recovers missed workflow runs and
    # older price changes even when several updates arrived before a runner started.
    for commit in commits:
        for path in reversed(paths):
            spec = f"{commit}:{path}"
            exists = subprocess.run(["git", "cat-file", "-e", spec], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if exists.returncode != 0:
                continue
            blob = git("rev-parse", spec).strip()
            key = (path, blob)
            if key in seen:
                continue
            seen.add(key)
            data = json.loads(git("show", spec))
            ingest(observations, data if path == paths[0] else [], data if path == paths[1] else [])
    # A current snapshot has precedence over historical article data at the same checkedAt.
    ingest(observations, json.loads(Path(paths[0]).read_text(encoding="utf-8")),
           json.loads(Path(paths[1]).read_text(encoding="utf-8")))
    return compact(observations)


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
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    series = [points for platforms in data["games"].values() for points in platforms.values()]
    print(f"{len(data['games'])} games, {len(series)} platform histories, {sum(map(len, series))} observations")


if __name__ == "__main__":
    main()
