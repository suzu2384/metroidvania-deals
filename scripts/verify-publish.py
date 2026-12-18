#!/usr/bin/env python3
"""Verify the exact public Pages artifact, independently of the daily AI monitor."""
import argparse
import hashlib
import json
import re
import tempfile
import time
import uuid
from pathlib import Path
from urllib.request import Request, urlopen

BASE = "https://suzu2384.github.io/metroidvania-deals/"
ARTICLE_ID = re.compile(r"\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*")
SHA = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")
FIXED = {"index.html", "data/posts/index.json", "data/games.json", "feed.xml", "assets/app.js", "assets/style.css", "assets/site-design.css", "assets/site-approved-logo.svg", "assets/site-map-original.svg", "assets/site-cover-approved.svg", "assets/vaal-zero.webp", "assets/medi-zero.webp"}
FIXED |= {"assets/comics/meva-comic-001.webp", "assets/comics/meva-comic-001-cover.webp"}
FIXED |= {f"assets/heading-corner-{size}-{density}x.webp" for size in (40, 52, 56, 66) for density in (1, 2, 3)}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def article_paths(latest):
    if latest is None:
        return set()
    if not isinstance(latest, str) or not ARTICLE_ID.fullmatch(latest):
        raise ValueError("Invalid latest article ID")
    return {f"data/posts/{latest[:7]}.json", f"articles/{latest}/index.html"}


def manifest(root, commit, source_commit):
    if not COMMIT.fullmatch(commit) or not COMMIT.fullmatch(source_commit):
        raise ValueError("Invalid build commit")
    rows = json.loads((root / "data/posts/index.json").read_bytes())
    latest = rows[0]["id"] if rows else None
    files = {path: digest((root / path).read_bytes()) for path in sorted(FIXED | article_paths(latest))}
    return {"commit": commit, "sourceCommit": source_commit, "latestArticle": latest, "files": files}


def verify_once(expected, fetch):
    raw = fetch("deployment.json")
    if digest(raw) != expected:
        raise ValueError("Public deployment manifest does not match the validated build")
    data = json.loads(raw)
    if not COMMIT.fullmatch(data["commit"]) or not COMMIT.fullmatch(data["sourceCommit"]):
        raise ValueError("Invalid public commit")
    files = data["files"]
    latest = data["latestArticle"]
    if set(files) != FIXED | article_paths(latest):
        raise ValueError("Invalid public verification file set")
    for path, expected_hash in files.items():
        if not SHA.fullmatch(expected_hash):
            raise ValueError("Invalid file hash")
        actual = fetch(path)
        if digest(actual) != expected_hash:
            raise ValueError(f"Public content mismatch: {path}")
        if path == "data/posts/index.json":
            rows = json.loads(actual)
            if (rows[0]["id"] if rows else None) != latest:
                raise ValueError("Latest article index mismatch")
    return data


def public_fetch(path):
    # Verify the actual public URL rather than the Git repository or Actions artifact.
    # Directory URLs match the links users and RSS readers actually open.
    public_path = path[:-10] if path.endswith("/index.html") and path.startswith("articles/") else path
    url = BASE + public_path + "?meva_verify=" + uuid.uuid4().hex
    req = Request(url, headers={"Cache-Control": "no-cache", "Pragma": "no-cache",
                                "User-Agent": "MevaDeals-PublicationVerifier/1.0"})
    with urlopen(req, timeout=12) as response:
        if response.status != 200 or not response.geturl().startswith(BASE):
            raise ValueError(f"Unexpected public response for {path}")
        # Limit response size even if the public server returns unexpected content.
        content = response.read(32 * 1024 * 1024 + 1)
        if len(content) > 32 * 1024 * 1024:
            raise ValueError(f"Oversized response: {path}")
        return content


def verify(expected):
    if not SHA.fullmatch(expected):
        raise ValueError("Missing or invalid expected build manifest hash")
    deadline = time.monotonic() + 240
    attempt = 0
    while True:
        attempt += 1
        try:
            data = verify_once(expected, public_fetch)
            print("Verified public commit:", data["commit"])
            print("Verified latest article:", data["latestArticle"] or "(none)")
            return
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print(f"::warning::Public verification attempt {attempt}: {exc}", flush=True)
            if time.monotonic() >= deadline or attempt >= 12:
                raise SystemExit("::error::Public site did not match the validated build") from exc
            time.sleep(min(20, max(0, deadline - time.monotonic())))


def self_test():
    latest = "2026-12-12-sales"
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for path in FIXED | article_paths(latest):
            file = root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(b"fixture")
        (root / "data/posts/index.json").write_text(json.dumps([{"id": latest}]))
        data = manifest(root, "a"*40, "b"*40)
        raw = json.dumps(data).encode()
        content = {path: (root / path).read_bytes() for path in data["files"]}
        content["deployment.json"] = raw
        assert verify_once(digest(raw), content.__getitem__) == data

        def rejects(expected, files):
            try:
                verify_once(expected, files.__getitem__)
            except (ValueError, KeyError):
                return
            raise AssertionError("Invalid publication accepted")

        rejects("c"*64, content)
        rejects(digest(raw), {**content, "data/posts/index.json": b"[]"})
        rejects(digest(raw), {**content, f"articles/{latest}/index.html": b"old page"})
        rejects(digest(raw), {**content, "feed.xml": b"old feed"})
        (root / "data/posts/index.json").write_text("[]")
        empty = manifest(root, "a"*40, "b"*40)
        assert empty["latestArticle"] is None and set(empty["files"]) == FIXED
    print("Publication verification self-tests passed")


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--self-test", action="store_true")
    mode.add_argument("--manifest", type=Path)
    mode.add_argument("--verify")
    parser.add_argument("--commit")
    parser.add_argument("--source-commit")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.manifest:
        data = manifest(args.manifest, args.commit or "", args.source_commit or "")
        (args.manifest / "deployment.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    else:
        verify(args.verify)


if __name__ == "__main__":
    main()
