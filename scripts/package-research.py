"""Index local reading copies and package the research notes for offline reading."""
import csv
import hashlib
from io import BytesIO
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from collections import Counter
from html import unescape
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

RESEARCH = Path(__file__).resolve().parents[1] / "research"
PROJECT = RESEARCH.parent
SOURCES = RESEARCH / "sources"
INDEX = RESEARCH / "download-index.tsv"
ARCHIVE = RESEARCH / "aac-research-library.zip"
HEADERS = ("local_path", "format", "bytes", "sha256", "embedded_title_if_available")
# These project files are referenced from the research briefs and their manuals.
PROJECT_REFERENCES = (
    "README.md", "native/App.tsx", "web/src/app.tsx", "assets/symbols/CREDITS.md", "server/README.md",
    "scripts/import-obz.mjs", "scripts/print-boards.py", "scripts/refresh-literature-search.py",
    "scripts/download-discovery-fulltexts.py", "scripts/build-research-catalog.py", "scripts/build-article-readers.py",
    "native/components/device-voice-picker.tsx", "native/components/my-words.tsx",
    "shared/data/sets/communikate20.ts", "shared/data/sets/vocalflair40.ts",
    "shared/model.ts", "native/lib/use-aac.ts",
)


def describe(path):
    raw = path.read_bytes()
    title = ""
    kind = path.suffix[1:].lower()
    if not raw:
        raise ValueError(f"Empty source: {path}")
    if kind == "pdf":
        metadata = subprocess.check_output(["pdfinfo", path], text=True, errors="replace")
        if not re.search(r"(?m)^Pages:\s+[1-9]", metadata):
            raise ValueError(f"Unreadable PDF: {path}")
        match = re.search(r"(?m)^Title:[ \t]*(.*)$", metadata)
        title = match[1] if match else ""
    elif kind in {"html", "htm"}:
        match = re.search(r"<title[^>]*>(.*?)</title>", raw.decode(errors="replace"), re.I | re.S)
        title = unescape(re.sub(r"<[^>]+>", "", match[1])) if match else ""
        if re.search(r"^(just a moment|access denied|forbidden|error (403|404)|404 not found|robot check|attention required)", title.strip(), re.I):
            raise ValueError(f"Unexpected page: {path}")
        if "abstract" in path.stem:
            kind = "abstract page"
    elif kind == "docx":
        with ZipFile(BytesIO(raw)) as document:
            ET.fromstring(document.read("word/document.xml"))
    elif kind == "xml":
        tree = ET.fromstring(raw)
        if tree.tag == "article" and tree.find("body") is not None:
            kind = "full-text XML"
            article_title = tree.find("./front/article-meta/title-group/article-title")
            if article_title is not None:
                title = "".join(article_title.itertext())
        if tree.tag == "PubmedArticleSet":
            kind = "PubMed records"
    elif kind == "json":
        json.loads(raw)
        if "abstract" in path.stem:
            kind = "abstract record"
    return (str(path.relative_to(RESEARCH)), kind, len(raw),
            hashlib.sha256(raw).hexdigest(), " ".join(title.split()))


def main():
    files = sorted(p for p in SOURCES.rglob("*") if p.is_file() and not p.name.startswith("."))
    # Topic source registers are packaged alongside the reading copies.
    registers = {p for p in files if p.name.lower() in {"sources.md", "provenance.tsv", "search-manifest.json"}}
    coverage = SOURCES / "discovery-fulltexts" / "coverage.tsv"
    registers.add(coverage)
    reading = [p for p in files if p not in registers]
    if not reading:
        raise ValueError("The local research source collection is empty")
    rows = [describe(p) for p in reading]
    with tempfile.TemporaryDirectory(dir=RESEARCH) as staging:
        staged_index = Path(staging) / INDEX.name
        with staged_index.open("w", newline="") as out:
            writer = csv.writer(out, delimiter="\t", lineterminator="\n")
            writer.writerow(HEADERS)
            writer.writerows(rows)
        staged_catalog = Path(staging) / "publication-catalog.html"
        subprocess.run([sys.executable, PROJECT / "scripts/build-research-catalog.py", "--output", staged_catalog], check=True)
        staged_readers = Path(staging) / "article-readers"
        subprocess.run([sys.executable, PROJECT / "scripts/build-article-readers.py", "--output", staged_readers], check=True)
        staged_zip = Path(staging) / ARCHIVE.name
        with ZipFile(staged_zip, "w", ZIP_DEFLATED, compresslevel=1) as archive:
            for name in PROJECT_REFERENCES:
                archive.write(PROJECT / name, name)
            for path in sorted([*RESEARCH.glob("*.md"), *files]):
                archive.write(path, str(path.relative_to(PROJECT)))
            archive.write(staged_index, str(INDEX.relative_to(PROJECT)))
            archive.write(staged_catalog, "research/publication-catalog.html")
            for path in sorted(staged_readers.glob("*.html")):
                archive.write(path, f"research/article-readers/{path.name}")
        with ZipFile(staged_zip) as archive:
            bad = archive.testzip()
            if bad:
                raise ValueError(f"Damaged archive member: {bad}")
        published_readers = RESEARCH / staged_readers.name
        published_readers.mkdir(exist_ok=True)
        for path in staged_readers.iterdir():
            path.replace(published_readers / path.name)
        staged_catalog.replace(RESEARCH / staged_catalog.name)
        staged_index.replace(INDEX)
        staged_zip.replace(ARCHIVE)
    print(f"{len(rows)} reading files, {len({row[3] for row in rows})} distinct hashes, {sum(row[2] for row in rows)} bytes")
    print(dict(Counter(row[1] for row in rows)))


if __name__ == "__main__":
    main()
