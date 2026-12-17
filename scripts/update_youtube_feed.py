#!/usr/bin/env python3
"""Fetch the channel's public RSS feed and write assets/feed/youtube.json.

Runs on a schedule in .github/workflows/feed.yml; needs no API key. The page reads the
JSON to render the "Latest uploads" strip. On any error the old file is kept untouched.
"""
import json
import pathlib
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

CHANNEL_ID = "UCON8Mlm4be6b3OUhvwH6ncA"  # youtube.com/@irusland
FEED = f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}"
OUT = pathlib.Path(__file__).resolve().parent.parent / "assets" / "feed" / "youtube.json"
LIMIT = 12
NS = {
    "a": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}


def clean_title(title: str) -> str:
    # Drop trailing hashtags ("… #gopro #wheelie") and squeeze spaces; keep inline ones.
    title = re.sub(r"(\s+#[\w-]+)+\s*$", "", title)
    return re.sub(r"\s{2,}", " ", title).strip() or title


def main() -> int:
    req = urllib.request.Request(FEED, headers={"User-Agent": "feed-updater"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        root = ET.fromstring(resp.read())

    items = []
    for entry in root.findall("a:entry", NS)[:LIMIT]:
        vid = entry.findtext("yt:videoId", namespaces=NS)
        link = entry.find("a:link", NS).get("href", "")
        stats = entry.find("media:group/media:community/media:statistics", NS)
        items.append({
            "id": vid,
            "title": clean_title(entry.findtext("a:title", namespaces=NS) or ""),
            "published": entry.findtext("a:published", namespaces=NS),
            "short": "/shorts/" in link,
            "url": link,
            "views": int(stats.get("views", 0)) if stats is not None else 0,
        })

    if not items:
        print("feed is empty; keeping the old file", file=sys.stderr)
        return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps({"channel": "https://www.youtube.com/@irusland", "items": items},
                      ensure_ascii=False, indent=1) + "\n"
    if OUT.exists() and OUT.read_text() == data:
        print("no changes")
        return 0
    OUT.write_text(data)
    print(f"wrote {len(items)} items to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
