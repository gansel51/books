"""Build docs/assets/library.json (and book covers) from a Goodreads export.

Usage: python3 utilities/build_library.py [--no-covers]
"""
import csv
import json
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXPORT = ROOT / "data/goodreads_library_export.csv"
PICKS = ROOT / "data/picks.json"
COVER_ISBNS = ROOT / "data/cover_isbns.json"  # preferred edition, by book id
OUTPUT = ROOT / "docs/assets/library.json"
COVERS = ROOT / "docs/images/covers"

# Only these shelves are ever published. Reviews and private notes never are.
PUBLIC_SHELVES = {
    "nyc-collection": "nyc",
    "favorites": "favorite",
    "essential-five": "essential",
    "top-100-book-poster": "top100",
}
RECENT_COUNT = 7


def clean(text):
    return re.sub(r"\s+", " ", (text or "").replace("’", "'").replace("‘", "'")).strip()


def split_title(raw):
    """'Red Rising (Red Rising Saga, #1)' -> ('Red Rising', 'Red Rising Saga, #1')."""
    match = re.match(r"^(.*?)\s*\(([^()]*#[^()]*)\)$", raw)
    return (match[1], match[2]) if match else (raw, "")


def short(title):
    """Title without its subtitle."""
    return title.split(": ")[0]


def recent_five_stars(read):
    """Latest five-star reads, one per series so a binge doesn't fill the shelf."""
    recent, seen = [], set()
    for book in sorted(read, key=lambda b: (b["dateRead"], b["dateAdded"], b["id"]), reverse=True):
        series = book["series"].split("#")[0].strip(" ,") or re.sub(r",? Volume \d+$", "", book["title"])
        if book["rating"] == 5 and book["dateRead"] and series not in seen:
            seen.add(series)
            recent.append(book["id"])
    return recent[:RECENT_COUNT]


def slugify(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")[:70]


def read_export():
    with EXPORT.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            title, series = split_title(clean(row["Title"]))
            if not title:
                continue
            shelves = {s.strip() for s in row["Bookshelves"].split(",")}
            yield {
                "title": title,
                "series": series,
                "author": clean(row["Author"]),
                "rating": float(row["My Rating"] or 0),
                "dateRead": row["Date Read"].replace("/", "-"),
                "dateAdded": row["Date Added"].replace("/", "-"),
                "pages": int(row["Number of Pages"] or 0),
                "status": row["Exclusive Shelf"],
                "shelves": sorted(v for k, v in PUBLIC_SHELVES.items() if k in shelves),
                "isbns": [i for i in (re.sub(r"[^0-9X]", "", row[k]) for k in ("ISBN13", "ISBN")) if i],
            }


def merge_editions(rows):
    """Combine rows for the same title and author, keeping the best of each."""
    order = {"read": 0, "currently-reading": 1, "to-read": 2}
    merged = {}
    for row in rows:
        key = (slugify(row["title"]), slugify(row["author"]))
        if key not in merged:
            merged[key] = row
            continue
        book = merged[key]
        book["rating"] = max(book["rating"], row["rating"])
        for field in ("dateRead", "dateAdded"):
            book[field] = max(book[field], row[field])
        book["pages"] = book["pages"] or row["pages"]
        book["series"] = book["series"] or row["series"]
        book["status"] = min(book["status"], row["status"], key=lambda s: order.get(s, 3))
        book["shelves"] = sorted({*book["shelves"], *row["shelves"]})
        book["isbns"] += [i for i in row["isbns"] if i not in book["isbns"]]
    books = sorted(merged.values(), key=lambda b: (b["title"].lower(), b["author"]))
    ids = Counter()
    for book in books:
        base = slugify(book["title"]) or "book"
        ids[base] += 1
        book["id"] = base if ids[base] == 1 else f"{base}-{ids[base]}"
    return books


def resolve_picks(books):
    picks, errors = [], []
    for shelf in json.loads(PICKS.read_text(encoding="utf-8")):
        found = []
        for entry in shelf["books"]:
            want = entry if isinstance(entry, dict) else {"title": entry}
            matches = [
                b for b in books
                if want["title"].lower() in (b["title"].lower(), short(b["title"]).lower())
                and want.get("author", b["author"]) == b["author"]
            ]
            good = [b for b in matches if b["status"] == "read"
                    and (b["rating"] == 5 or "favorite" in b["shelves"])]
            if len(good) == 1:
                found.append(good[0]["id"])
            else:
                why = "matches several books; add an author" if len(good) > 1 else (
                    "is unread, or is neither 5 stars nor a favorite" if matches else "is not in the export")
                errors.append(f"{shelf['shelf']}: '{want['title']}' {why}")
        picks.append({"shelf": shelf["shelf"], "books": found})
    if errors:
        sys.exit("Fix data/picks.json:\n  " + "\n  ".join(errors))
    return picks


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "book-cover-builder/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read()
    except (urllib.error.URLError, TimeoutError):
        return None


def download_cover(book):
    target = COVERS / f"{book['id']}.jpg"
    if target.exists():
        return
    urls = [f"https://covers.openlibrary.org/b/isbn/{i}-L.jpg?default=false" for i in book["isbns"]]
    for url in urls:
        image = fetch(url)
        if image and image.startswith(b"\xff\xd8") and len(image) > 1500:
            target.write_bytes(image)
            return
    query = urllib.parse.urlencode({
        "title": short(book["title"]), "author": book["author"], "fields": "cover_i", "limit": 5})
    found = json.loads(fetch(f"https://openlibrary.org/search.json?{query}") or b"{}")
    for doc in found.get("docs", []):
        if doc.get("cover_i"):
            image = fetch(f"https://covers.openlibrary.org/b/id/{doc['cover_i']}-L.jpg?default=false")
            if image and image.startswith(b"\xff\xd8"):
                target.write_bytes(image)
                return
    print(f"  no cover: {book['title']}")


def main():
    rows = list(read_export())
    read_count = sum(r["status"] == "read" for r in rows)
    nyc_count = sum("nyc" in r["shelves"] for r in rows)
    books = merge_editions(rows)
    preferred = json.loads(COVER_ISBNS.read_text(encoding="utf-8"))
    for book in books:
        if book["id"] in preferred:
            book["isbns"].insert(0, preferred[book["id"]])
    picks = resolve_picks(books)
    read = [b for b in books if b["status"] == "read"]

    essential = [b["id"] for b in books if "essential" in b["shelves"]]
    recent = recent_five_stars(read)

    featured = {*essential, *recent, *(i for p in picks for i in p["books"])}
    COVERS.mkdir(parents=True, exist_ok=True)
    if "--no-covers" not in sys.argv:
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(download_cover, [b for b in books if b["id"] in featured]))
        for stale in COVERS.glob("*.jpg"):
            if stale.stem not in featured:
                stale.unlink()

    # The library page shows books that are owned, read, or being read.
    published = []
    for b in books:
        if b["status"] == "to-read" and "nyc" not in b["shelves"]:
            continue
        cover = COVERS / f"{b['id']}.jpg"
        published.append({
            **{k: b[k] for k in ("id", "title", "series", "author", "rating", "dateRead",
                                 "pages", "status", "shelves")},
            "cover": f"images/covers/{cover.name}" if cover.exists() else "",
        })

    poster = [b for b in books if "top100" in b["shelves"]]
    library = {
        "stats": {
            "read": read_count,
            "nyc": nyc_count,
            "authors": len({b["author"] for b in read}),
            "fiveStars": sum(b["rating"] == 5 for b in read),
            "topAuthors": [{"name": n, "count": c}
                           for n, c in sorted(Counter(b["author"] for b in read).items(),
                                              key=lambda x: (-x[1], x[0]))[:5]],
            "top100": {"read": sum(b["status"] == "read" for b in poster), "total": len(poster)},
        },
        "essentialFive": essential,
        "recentFiveStars": recent,
        "picks": picks,
        "books": published,
    }
    OUTPUT.write_text(json.dumps(library, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(library["stats"], ensure_ascii=False))
    print(f"{len(published)} books, {len(featured)} featured -> {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
