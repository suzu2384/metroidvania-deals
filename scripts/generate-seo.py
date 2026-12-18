#!/usr/bin/env python3
"""Render crawlable, non-JavaScript-dependent pages from canonical catalog and articles.
Generated pages live in _seo; publish copies them into the site artifact.
"""
import argparse
import base64
import hashlib
import lzma
from game_profiles import load_profiles
import html
import importlib.util
import json
import re
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import quote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "_seo"
BASE = "https://suzu2384.github.io/metroidvania-deals/"
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
PLATFORMS = ("Switch", "PS", "Steam", "Xbox")
HOSTS = {
    "Switch": {"store-jp.nintendo.com"},
    "PS": {"store.playstation.com"},
    "Steam": {"store.steampowered.com"},
    "Xbox": {"xbox.com", "www.xbox.com", "microsoft.com", "www.microsoft.com"},
}
FALLBACK = BASE + "assets/ogp.png"
spec = importlib.util.spec_from_file_location("generator", ROOT / "scripts/generate-site-data.py")
generator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generator)


def esc(value):
    return html.escape(str(value), quote=True)


def valid_id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", value):
        raise ValueError(f"Invalid page ID: {value!r}")
    return value


def page_url(kind, ident=None):
    return BASE + kind + "/" + (quote(valid_id(ident), safe="") + "/" if ident else "")


def rel_url(kind, ident=None, depth=2):
    return "../" * depth + kind + "/" + (quote(valid_id(ident), safe="") + "/" if ident else "")


def cover(game):
    ident = game.get("igdbImageId")
    if not game.get("igdbDisabled") and isinstance(ident, str) and re.fullmatch(r"[A-Za-z0-9_-]+", ident):
        return "https://images.igdb.com/igdb/image/upload/t_cover_big/" + ident + ".jpg"
    return FALLBACK


def safe_store(offer):
    url = offer.get("url")
    if not isinstance(url, str):
        return ""
    try:
        p = urlsplit(url)
        if p.scheme == "https" and p.netloc in HOSTS.get(offer.get("platform"), set()) and p.path.startswith("/"):
            return url
    except ValueError:
        pass
    return ""


def json_script(value):
    return json.dumps(value, ensure_ascii=False).replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")


def meta(name, value, attr="name"):
    return f'<meta {attr}="{esc(name)}" content="{esc(value)}">'


def document(title, description, canonical, image, kind, body, schema, depth, version):
    prefix = "../" * depth
    section = "article" if kind == "article" else "game" if depth == 2 else "blog" if "/articles/" in canonical else "games"
    full_title = title + " | メヴァディール"
    head = "".join([
        meta("description", description),
        f"<title>{esc(full_title)}</title>",
        f'<link rel="canonical" href="{esc(canonical)}">',
        meta("og:type", kind, "property"), meta("og:locale", "ja_JP", "property"),
        meta("og:site_name", "メヴァディール", "property"),
        meta("og:title", full_title, "property"), meta("og:description", description, "property"),
        meta("og:url", canonical, "property"), meta("og:image", image, "property"),
        meta("twitter:card", "summary_large_image" if image == FALLBACK else "summary"),
        meta("twitter:title", full_title), meta("twitter:description", description), meta("twitter:image", image),
        f'<link rel="stylesheet" href="{prefix}assets/style.css?v={esc(version)}">',
        f'<link rel="stylesheet" href="{prefix}assets/site-design.css?v={esc(version)}">',
        meta("theme-color", "#214b91"),
        f'<link rel="icon" href="{prefix}assets/favicon.svg" type="image/svg+xml">',
        f'<script type="application/ld+json">{json_script(schema)}</script>',
    ])
    return (
        '<!doctype html>\n<html lang="ja" data-site-design="magazine" data-theme="light" data-site-page="' + section + '"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">' + head + '</head><body>'
        '<header class="site-header"><div class="header-inner"><a class="brand" href="' + prefix +
        '"><img class="site-approved-logo" src="' + prefix + 'assets/site-approved-logo.svg" alt="メヴァディール METROIDVANIA DEALS" width="1016" height="320"></a>'
        '<nav aria-label="メインメニュー"><a href="' + prefix + 'articles/"' + (' class="active" aria-current="page"' if section in ("blog", "article") else '') + '><svg class="site-nav-icon" aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/></svg><span class="site-nav-label">ブログ</span></a><a href="' + prefix + '#games"' + (' class="active" aria-current="page"' if section in ("games", "game") else '') + '><svg class="site-nav-icon" aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg><span class="site-nav-label">ゲーム一覧</span></a></nav></div></header>'
        '<main class="container seo-page" id="main">' + body + '</main><footer><div class="container footer-inner">'
        '<div><strong>メヴァディール</strong><small>METROIDVANIA DEALS · v' + esc(version) +
        '</small></div><p>掲載価格は確認時点の情報です。最新価格は公式ストアをご確認ください。</p>'
        '<p>ゲーム画像の出典：<a href="https://www.igdb.com/" rel="noopener noreferrer">IGDB</a> ｜ 各ゲーム画像の著作権は各権利者に帰属します。</p>'
        '<p><a href="' + prefix + '#settings">データのバックアップ・復元</a></p>'
        '</div></footer></body></html>\n'
    )


def breadcrumb_schema(items):
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": name, "item": url}
        for i, (name, url) in enumerate(items, 1)]}


def graph(main, crumbs):
    return {"@context": "https://schema.org", "@graph": [main, breadcrumb_schema(crumbs)]}


def tag_html(tags):
    return '<div class="tags">' + "".join(f'<span class="tag">{esc(t)}</span>' for t in tags) + "</div>"


def price_row(offer, platform):
    if not offer:
        return f'<tr><th scope="row">{esc(platform)}</th><td>未確認</td><td>—</td><td>—</td></tr>'
    price = offer.get("price")
    discount = offer.get("discount")
    regular = offer.get("regular")
    text = f"{price:,}円" if type(price) is int and price >= 0 else "未確認"
    if type(discount) is int and discount > 0:
        text += f"（{discount}%OFF）"
    if offer.get("memberOnly") is True:
        text += "・会員限定"
    elif offer.get("memberOnly") is not False:
        text += "・会員条件未確認"
    if type(regular) is int and regular >= 0 and type(discount) is int and discount > 0:
        text += f"／通常 {regular:,}円"
    end = offer.get("saleEnd") or ("不明" if type(discount) is int and discount > 0 else "—")
    url = safe_store(offer)
    link = f'<a href="{esc(url)}" rel="noopener noreferrer">公式ストア</a>' if url else "—"
    return (f'<tr><th scope="row">{esc(platform)}</th><td>{esc(text)}</td>'
            f'<td>{esc(offer.get("checkedAt") or "未確認")}<br>終了：{esc(end)}</td><td>{link}</td></tr>')


def price_table(offers, all_platforms=False):
    by_platform = {o["platform"]: o for o in offers if o.get("platform") in PLATFORMS}
    rows = "".join(price_row(by_platform.get(p), p) for p in PLATFORMS if all_platforms or p in by_platform)
    return ('<div class="seo-table-wrap"><table class="seo-price-table"><thead><tr><th>機種</th><th>確認価格</th>'
            '<th>確認日時・セール終了</th><th>購入先</th></tr></thead><tbody>' + rows + '</tbody></table></div>')


def profile_html(profile):
    if not profile:
        return ""
    editions = []
    for e in profile["editions"]:
        pairs = [("発売日（" + e["platform"] + "）", e.get("releaseDate")),
                 ("開発元", "、".join(e.get("developers", []))),
                 ("販売元", "、".join(e.get("publishers", [])))]
        rows = "".join(f"<dt>{esc(k)}</dt><dd>{esc(v)}</dd>" for k, v in pairs if v)
        source = e["source"]
        editions.append(f'<div class="profile-edition"><h3>{esc(e["platform"])}版</h3><dl class="profile-facts">{rows}</dl>'
                        f'<p class="profile-source">出典：<a href="{esc(source["url"])}" rel="noopener noreferrer">{esc(source["label"])}</a>（確認日 {esc(source["checkedOn"])}）</p></div>')
    return '<section class="game-profile"><h2>作品の基本情報</h2>' + "".join(editions) + '<p class="note">発売日・販売元などは記載機種のストア情報です。未掲載機種の情報は未確認です。</p></section>'


def game_page(g, posts, version, profile=None):
    gid = valid_id(g["id"])
    url = page_url("games", gid)
    image = cover(g)
    title = g["title"]
    description = g["description"]
    desc = f"{title}の作品紹介・機種別価格情報。{description}"
    related = [p for p in posts if gid in p["games"]]
    related_html = "".join(f'<li><a href="{rel_url("articles", p["id"])}">{esc(p["title"])}</a></li>' for p in related)
    picture = (f'<img class="seo-cover" src="{esc(image)}" alt="{esc(title)}のカバー" referrerpolicy="no-referrer">'
               if image != FALLBACK else "")
    body = (f'<a class="back" href="../../games/">← ゲーム一覧</a><article class="detail">'
            f'<div class="seo-intro">{picture}<div><h1>{esc(title)}</h1>{tag_html(g["tags"])}<p>{esc(description)}</p></div></div>'
            f'<p><a class="primary" href="../../#game/{quote(gid, safe="")}">価格比較・価格履歴・お気に入りなどの詳細機能を開く</a></p>'
            '<h2>機種別の最終確認価格</h2><p class="note">以下は確認時点の記録です。終了済みのセールを含む場合があります。現在価格は公式ストアをご確認ください。未確認は非対応を意味しません。</p>'
            + price_table(g.get("offers", []), True) + profile_html(profile) + '<h2>関連する記事</h2>' +
            (f"<ul>{related_html}</ul>" if related_html else "<p>関連記事はまだありません。</p>") + "</article>")
    # Do not assert product availability, ratings, or offer prices as live rich-result data.
    schema = graph({"@type": "WebPage", "name": title, "url": url, "description": description,
                    "inLanguage": "ja", "about": {"@type": "VideoGame", "name": title, "description": description}},
                   [("ホーム", BASE), ("ゲーム一覧", page_url("games")), (title, url)])
    return document(title, desc, url, image, "website", body, schema, 2, version)


def article_page(p, games, version):
    pid = valid_id(p["id"])
    title, url = p["title"], page_url("articles", pid)
    selected = [games[i] for i in generator.cover_game_ids(p) if i in games]
    image = BASE + p["coverImage"] if p.get("articleType") == "comic" and p.get("coverImage") else next((cover(g) for g in selected if cover(g) != FALLBACK), FALLBACK)
    entries = []
    for e in p.get("entries", []):
        gid = valid_id(e["gameId"])
        g = games[gid]
        entries.append(f'<section class="seo-entry"><h3><a href="{rel_url("games", gid)}">{esc(e["title"])}</a></h3>'
                       f'<p>{esc(e["description"])}</p>' + price_table(e.get("offers", [])) + "</section>")
    if not entries:
        entries = [f'<p><a href="{rel_url("games", gid)}">{esc(games[gid]["title"])}</a></p>' for gid in p["games"]]
    comic = (f'<figure class="comic-figure"><img src="../../{esc(p["comicImage"])}" alt="{esc(p.get("comicAlt") or title)}" '
             'width="1520" height="3080" decoding="async"></figure>') if p.get("articleType") == "comic" and p.get("comicImage") else ""
    body = (f'<a class="back" href="../../articles/">← ブログ一覧</a><article class="detail{" comic-article" if comic else ""}">'
            f'<time datetime="{esc(p.get("publishedAt") or p["date"])}">{esc(p["date"])}</time><h1>{esc(title)}</h1>{tag_html(p["tags"])}'
            f'<p>{esc(p["summary"])}</p>' + "".join(f"<p>{esc(t)}</p>" for t in p.get("body", [])) +
            comic + ("" if comic else f'<p><a class="primary" href="../../#post/{quote(pid, safe="")}">機種別絞り込み・共有機能を開く</a></p>'
            '<h2>掲載作品・掲載時点の価格</h2><p class="note">記事掲載時点の記録です。現在価格は各作品詳細・公式ストアでご確認ください。</p>'
            + "".join(entries)) + "</article>")
    schema = graph({"@type": "BlogPosting", "headline": title, "description": p["summary"], "url": url,
                    "mainEntityOfPage": url, "datePublished": p.get("publishedAt") or p["date"], "inLanguage": "ja", "image": image,
                    "author": {"@type": "Organization", "name": "メヴァディール", "url": BASE},
                    "publisher": {"@type": "Organization", "name": "メヴァディール", "url": BASE}},
                   [("ホーム", BASE), ("ブログ", page_url("articles")), (title, url)])
    return document(title, p["summary"], url, image, "article", body, schema, 2, version)


def directory_page(kind, rows, version):
    title = "ゲーム一覧" if kind == "games" else "ブログ・新着記事"
    desc = "メトロイドヴァニア作品の紹介・機種別価格情報の一覧。" if kind == "games" else "メトロイドヴァニアのセール情報・記事一覧。"
    url = page_url(kind)
    links = "".join(f'<li><a href="{quote(valid_id(r["id"]), safe="")}/">{esc(r["title"])}</a>'
                    + (f' <time datetime="{esc(r["date"])}">{esc(r["date"])}</time>' if "date" in r else "")
                    + "</li>" for r in rows)
    route = "#games" if kind == "games" else "#blog"
    body = f'<article class="detail"><h1>{title}</h1><p>{desc}</p><p><a class="primary" href="../{route}">検索・絞り込みで探す</a></p><ul class="seo-directory">{links}</ul></article>'
    schema = graph({"@type": "CollectionPage", "name": title, "url": url, "description": desc, "inLanguage": "ja"},
                   [("ホーム", BASE), (title, url)])
    return document(title, desc, url, FALLBACK, "website", body, schema, 1, version)


def expected():
    games = generator.read_json(ROOT / "data/games.json")
    posts = generator.ordered_posts(generator.monthly_posts())
    version = (ROOT / "VERSION").read_text().strip()
    by_id = {valid_id(g["id"]): g for g in games}
    profiles = load_profiles(games)
    if len(by_id) != len(games):
        raise ValueError("Duplicate game IDs")
    files = {
        "games/index.html": directory_page("games", sorted(games, key=lambda g: (g["title"], g["id"])), version),
        "articles/index.html": directory_page("articles", posts, version),
    }
    for g in games:
        files[f'games/{valid_id(g["id"])}/index.html'] = game_page(g, posts, version, profiles.get(g['id']))
    for p in posts:
        files[f'articles/{valid_id(p["id"])}/index.html'] = article_page(p, by_id, version)
    sitemap = ET.Element("urlset", xmlns=SITEMAP_NS)
    for url in [BASE] + [BASE + path.removesuffix("index.html") for path in sorted(files)]:
        ET.SubElement(ET.SubElement(sitemap, "url"), "loc").text = url
    files["sitemap.xml"] = ET.tostring(sitemap, encoding="unicode", xml_declaration=True) + "\n"
    return files


def validate(files):
    from html.parser import HTMLParser
    class PageParser(HTMLParser):
        def __init__(self):
            super().__init__()
            self.canonical, self.og, self.h1, self.links = [], {}, 0, []
        def handle_starttag(self, tag, attrs):
            a = dict(attrs)
            if tag == "link" and a.get("rel") == "canonical":
                self.canonical.append(a.get("href"))
            if tag == "meta" and a.get("property", "").startswith("og:"):
                self.og[a["property"]] = a.get("content")
            if tag == "h1":
                self.h1 += 1
            if tag == "a":
                self.links.append(a.get("href", ""))
    actual = {str(p.relative_to(OUT)) for p in OUT.rglob("*") if p.is_file()}
    assert actual == set(files), "SEO generated file set mismatch"
    urls = {BASE, *(BASE + k.removesuffix("index.html") for k in files if k.endswith("index.html"))}
    sitemap = ET.parse(OUT / "sitemap.xml").getroot()
    locs = [x.text for x in sitemap.findall(f"{{{SITEMAP_NS}}}url/{{{SITEMAP_NS}}}loc")]
    assert set(locs) == urls and len(locs) == len(urls), "Sitemap mismatch"
    from urllib.parse import urljoin
    for name, content in files.items():
        path = OUT / name
        assert path.read_text(encoding="utf-8") == content, f"Outdated SEO file: {name}"
        if not name.endswith(".html"):
            continue
        p = PageParser()
        p.feed(content)
        canonical = BASE + name.removesuffix("index.html")
        assert p.canonical == [canonical] and p.og.get("og:url") == canonical and p.og.get("og:title") and p.og.get("og:image") and p.h1 == 1, name
        for link in p.links:
            target = urljoin(canonical, link).split("#", 1)[0]
            if target.startswith(BASE):
                assert target in urls, f"Broken internal SEO link: {name}: {link}"
    print(f"Validated {len(urls)} sitemap URLs and {len(files)-1} static HTML pages")


def main():
    import os
    os.chdir(ROOT)
    parser = argparse.ArgumentParser()
    parser.add_argument("--validate", action="store_true")
    args = parser.parse_args()
    cover_svg = lzma.decompress(base64.b64decode((ROOT / "scripts/site-cover-approved.svg.xz.b64").read_text().strip(), validate=True))
    assert hashlib.sha256(cover_svg).hexdigest() == "2d34007db48ae837d437a280665743b2fd52f63e44eefe8284986ff77a29b53a"
    asset = ROOT / "assets/site-cover-approved.svg"
    if not args.validate:
        asset.write_bytes(cover_svg)
    assert asset.read_bytes() == cover_svg
    files = expected()
    if not args.validate:
        if OUT.exists():
            shutil.rmtree(OUT)
        for name, content in files.items():
            path = OUT / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
    validate(files)


if __name__ == "__main__":
    main()
