"""Validate editorial game profiles separately from price observations."""
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

PLATFORMS = {"Switch", "PS", "Steam", "Xbox"}
HOSTS = {"store.steampowered.com", "store-jp.nintendo.com", "www.nintendo.com", "www.nintendo.co.jp",
         "store.playstation.com", "www.playstation.com", "www.xbox.com", "xbox.com", "www.microsoft.com", "microsoft.com"}
PATH = Path(__file__).resolve().parents[1] / "data/game-profiles.json"


def check_date(value):
    assert isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value), "Invalid profile date"
    date.fromisoformat(value)


def load_profiles(games):
    data = json.loads(PATH.read_text(encoding="utf-8"))
    assert data["schemaVersion"] == 1 and isinstance(data["games"], dict), "Invalid profile schema"
    assert set(data["games"]) <= {g["id"] for g in games}, "Unknown profile game ID"
    for gid, profile in data["games"].items():
        assert set(profile) == {"editions"} and isinstance(profile["editions"], list) and profile["editions"], gid
        seen = set()
        for e in profile["editions"]:
            assert set(e) <= {"platform", "releaseDate", "developers", "publishers", "source"}, gid
            platform = e["platform"]
            assert platform in PLATFORMS and platform not in seen, f"Invalid or duplicate platform: {gid}"
            seen.add(platform)
            assert any(k in e for k in ("releaseDate", "developers", "publishers")), gid
            if "releaseDate" in e:
                check_date(e["releaseDate"])
            for key in ("developers", "publishers"):
                if key in e:
                    values = e[key]
                    assert isinstance(values, list) and values and all(isinstance(v, str) and v.strip() for v in values), f"Invalid {key}: {gid}"
                    assert len(values) == len(set(values)), gid
            source = e["source"]
            assert set(source) == {"label", "url", "checkedOn"} and isinstance(source["label"], str) and source["label"].strip(), gid
            u = urlsplit(source["url"])
            assert u.scheme == "https" and u.netloc in HOSTS and u.path.startswith("/"), f"Invalid source: {gid}"
            if platform == "Steam":
                assert u.netloc == "store.steampowered.com" and re.fullmatch(r"/app/\d+/(?:[^/]+/)?", u.path), gid
            check_date(source["checkedOn"])
    return data["games"]
