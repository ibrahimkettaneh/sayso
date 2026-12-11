"""Build or verify the versioned PMC JATS corpus from the saved PubMed search."""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import csv
from datetime import datetime, timezone
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time
import unicodedata
from html import unescape
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, unquote, urlencode, urlparse
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

RESEARCH = Path(__file__).resolve().parents[1] / "research"
SOURCES = RESEARCH / "sources"
DISCOVERY = SOURCES / "literature-search"
OUTPUT = SOURCES / "discovery-fulltexts"
CLOUD = "https://pmc-oa-opendata.s3.amazonaws.com"
CONVERTER = "https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/"
PMC = "https://pmc.ncbi.nlm.nih.gov/articles/"
BUCKET = "pmc-oa-opendata"
PMCID = re.compile(r"PMC\d+")
VERSION = re.compile(r"PMC\d+\.[1-9]\d*")
DOI = re.compile(r"10\.\d{4,9}/[^\s<>\"&]+", re.I)
CC_LINK = re.compile(
    r"https?://(?:www\.)?creativecommons\.org/(licenses|publicdomain)/"
    r"(by(?:-nc)?(?:-sa|-nd)?|zero)/([1-4]\.0)(?:/[a-z]{2}(?:-[a-z]+)?)?/?(?=[\s#?<\"').,]|$)", re.I
)
LICENSES = {"CC BY", "CC BY-SA", "CC0"}
TIERS = ("1-autism-aac", "2-aided-partners", "3-autism-symbols", "4-other-discovery")
STATUSES = {"downloaded", "existing-fulltext", "duplicate-pmid", "no-pmcid", "no-cloud-version",
            "license-excluded", "retracted", "unverified-body", "identifier-conflict", "request-error"}
COVERAGE = ("pmid", "canonical_pmid", "pmcid", "doi", "priority", "searches", "status", "detail", "title")
PROVENANCE = ("pmid", "pmcid", "doi", "xml_doi", "priority", "searches", "title", "version", "license", "license_url",
              "body_words", "file", "bytes", "sha256", "cloud_md5", "retrieved_utc", "metadata_url", "retrieval_url", "pmc_url")
AUTISM_MARKER = re.compile(r"\b(?:autis\w*|asperger\w*)\b", re.I)
TRANSIENT = {429, 500, 502, 503, 504}


class Rate:
    def __init__(self, per_second):
        self.interval = 1 / per_second
        self.next = 0.0
        self.lock = threading.Lock()

    def wait(self):
        with self.lock:
            time.sleep(max(0, self.next - time.monotonic()))
            self.next = time.monotonic() + self.interval

    def backoff(self, seconds):
        with self.lock:
            self.next = max(self.next, time.monotonic() + seconds)


cloud_rate = Rate(6)
converter_rate = Rate(2)


def fetch(url, rate):
    for attempt in range(3):
        rate.wait()
        try:
            with urlopen(Request(url, headers={"User-Agent": "AAC-Discovery-Corpus/1.0"}), timeout=15) as response:
                return response.read()
        except HTTPError as error:
            if error.code not in TRANSIENT or attempt == 2:
                raise
            retry_after = error.headers.get("Retry-After", "")
            rate.backoff(int(retry_after) if retry_after.isdigit() else 2 ** (attempt + 1))
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(2 ** (attempt + 1))


def clean(value):
    return " ".join(str(value or "").split())


def node_text(node):
    return clean("".join(node.itertext())) if node is not None else ""


def doi(value):
    identifier = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", "", unquote(clean(value)), flags=re.I)
    return identifier.casefold() if DOI.fullmatch(identifier) else ""


def title_key(title):
    title = re.sub(r"\s+[-–|:]\s+(?:PMC|PubMed|Scientific Reports(?:\s*\|.*)?)\s*$", "", clean(title), flags=re.I)
    title = unicodedata.normalize("NFKD", title.casefold()).replace("\u00ad", "")
    return " ".join(re.findall(r"[^\W_]+", title))


def discovery_rows():
    manifest = json.loads((DISCOVERY / "search-manifest.json").read_bytes())
    source = (DISCOVERY / "pubmed-records.xml").read_bytes()
    if hashlib.sha256(source).hexdigest() != manifest["records_sha256"]:
        raise ValueError("Discovery XML does not match its search manifest")
    queries = defaultdict(set)
    for query, result in manifest["queries"].items():
        for pmid in result["pmids"]:
            queries[pmid].add(query)

    rows = {}
    root = ET.fromstring(source)
    for record in root:
        article = record.find("MedlineCitation/Article") if record.tag == "PubmedArticle" else record.find("BookDocument")
        pmid = record.findtext("MedlineCitation/PMID") or record.findtext("BookDocument/PMID")
        article_ids = {item.attrib["IdType"]: node_text(item)
                       for path in ("PubmedData", "BookDocument", "PubmedBookData")
                       for item in record.findall(path + "/ArticleIdList/ArticleId")}
        title = node_text(article.find("ArticleTitle")) or node_text(article.find("Book/BookTitle"))
        searches = queries[pmid]
        autism_text = " ".join([title, *(node_text(node) for path in (
            "MedlineCitation/Article/Abstract", "MedlineCitation/MeshHeadingList",
            "MedlineCitation/KeywordList", "BookDocument/Abstract",
        ) for node in record.findall(path))])
        if "autism-aac" in searches:
            priority = TIERS[0]
        elif "aided-partners" in searches:
            priority = TIERS[1]
        elif "aac-symbols" in searches and AUTISM_MARKER.search(autism_text):
            priority = TIERS[2]
        else:
            priority = TIERS[3]
        if pmid in rows or not pmid or not title:
            raise ValueError(f"Missing or duplicate discovery identity for PMID {pmid}")
        rows[pmid] = dict(pmid=pmid, canonical_pmid=manifest["alias_to_canonical_pmid"].get(pmid, pmid),
                          pmcid=article_ids.get("pmc", ""), doi=doi(article_ids.get("doi")) or
                          doi(article.findtext("ELocationID[@EIdType='doi'][@ValidYN='Y']")),
                          title=title, priority=priority, searches=";".join(sorted(searches)))
    if root.tag != "PubmedArticleSet" or set(rows) != set(queries) or len(rows) != manifest["distinct_pmids"]:
        raise ValueError("Discovery PMID coverage does not match the search manifest")
    return rows


def mappings(pmids):
    result = {}
    for start in range(0, len(pmids), 100):
        batch = pmids[start:start + 100]
        params = dict(ids=",".join(batch), format="json", idtype="pmid", versions="yes", tool="aac_discovery_corpus")
        if email := os.environ.get("NCBI_EMAIL"):
            params["email"] = email
        response = json.loads(fetch(CONVERTER + "?" + urlencode(params), converter_rate))
        received = {item["requested-id"]: item for item in response["records"]}
        if response["status"] != "ok" or set(received) != set(batch) or len(response["records"]) != len(batch):
            raise ValueError(f"Incomplete PMC ID Converter batch starting with PMID {batch[0]}")
        for pmid, item in received.items():
            if str(item.get("pmid", "")) != pmid or (item.get("status") == "error" and
                    item.get("errmsg") != "Identifier not found in PMC"):
                raise ValueError(f"Unexpected PMC ID Converter record for PMID {pmid}")
        result.update(received)
    return result


def existing_fulltexts(rows):
    titles = defaultdict(list)
    for row in rows.values():
        titles[title_key(row["title"])].append(row["pmid"])
    matches = {}
    sources = defaultdict(set)
    for register in sorted(SOURCES.glob("*/provenance.tsv")):
        if register.parent == OUTPUT:
            continue
        with register.open(newline="", encoding="utf-8") as stream:
            for item in csv.DictReader(stream, delimiter="\t"):
                name = item.get("file") or item.get("filename")
                if name and "abstract" not in (item.get("coverage") or "").lower():
                    for field in ("canonical_url", "public_source_url", "doi_or_identifier"):
                        if value := item.get(field, ""):
                            sources[register.parent / name].add(value)
    files = [path for path in sorted(SOURCES.glob("*/*")) if path.is_file() and path.parent != OUTPUT
             and not re.search(r"abstract|summary|poster|handout", path.stem, re.I)]
    for path in files:
        identifiers = set(sources[path])
        exact_titles = []
        first_pages = ""
        if path.suffix.lower() == ".pdf":
            info = subprocess.run(["pdfinfo", path], capture_output=True, text=True, errors="replace", check=True).stdout
            exact_titles += re.findall(r"(?m)^Title:[ \t]*(.+)$", info)
            output = subprocess.run(["pdftotext", "-f", "1", "-l", "2", path, "-"], capture_output=True,
                                    text=True, errors="replace", check=True).stdout
            first_pages = " ".join(f" {title_key(page[:700])} " for page in output.split("\f"))
        elif path.suffix.lower() in {".html", ".htm"}:
            raw = path.read_text(errors="replace")
            head = re.split(r"</head\s*>", raw, maxsplit=1, flags=re.I)[0]
            exact_titles += re.findall(r"<title\b[^>]*>(.*?)</title>", head, flags=re.I | re.S)
            for tag in re.findall(r"<(?:meta|link)\b[^>]*>", head, flags=re.I):
                attrs = {key.lower(): unescape(value) for key, _, value in re.findall(r"([\w:-]+)\s*=\s*(['\"])(.*?)\2", tag)}
                name = (attrs.get("name") or attrs.get("property") or "").lower()
                if name in {"citation_doi", "citation_pmid", "citation_pmcid", "dc.identifier"}:
                    value = attrs.get("content", "")
                    identifiers.add(f"pmid:{value}" if name == "citation_pmid" else value)
                if name in {"citation_title", "dc.title"}:
                    exact_titles.append(attrs.get("content", ""))
                if attrs.get("rel") == "canonical":
                    identifiers.add(attrs.get("href", ""))
        else:
            continue
        identified = set()
        for value in identifiers:
            if key := doi(value):
                identified.add(key)
            if match := re.fullmatch(r"(?:pmid:\s*|https?://pubmed\.ncbi\.nlm\.nih\.gov/)(\d+)/?", value, re.I):
                identified.add(match[1])
            if match := re.match(r"^(?:https?://[^/]*ncbi\.nlm\.nih\.gov/.*?articles/)?(PMC\d+)(?:\W|$)", value):
                identified.add(match[1])
        pmids = {row["pmid"] for row in rows.values()
                 if identified.intersection((row["doi"], row["pmcid"], row["pmid"]))}
        for title in exact_titles:
            key = title_key(unescape(re.sub(r"<[^>]+>", "", title)))
            if len(key.split()) >= 5 and len(titles[key]) == 1:
                pmids.update(titles[key])
        if first_pages and not pmids:
            for key, candidates in titles.items():
                if len(key.split()) >= 7 and len(candidates) == 1 and f" {key} " in first_pages:
                    pmids.update(candidates)
        canonical = {rows[pmid]["canonical_pmid"] for pmid in pmids}
        if len(canonical) == 1:
            matches.setdefault(canonical.pop(), str(path.relative_to(RESEARCH)))
    return matches


def listed_versions(pmcid):
    prefix = f"metadata/{pmcid}."
    keys = []
    token = ""
    while True:
        params = {"list-type": 2, "prefix": prefix}
        if token:
            params["continuation-token"] = token
        root = ET.fromstring(fetch(CLOUD + "/?" + urlencode(params), cloud_rate))
        if not root.tag.endswith("}ListBucketResult") or root.findtext("{*}Prefix") != prefix:
            raise ValueError(f"Unexpected cloud listing for {pmcid}")
        keys.extend(root.findall("{*}Contents/{*}Key"))
        token = root.findtext("{*}NextContinuationToken")
        if not token:
            break
    versions = {Path(node.text).stem for node in keys if VERSION.fullmatch(Path(node.text).stem)}
    return sorted(versions, key=lambda value: int(value.split(".")[1]), reverse=True)


def xml_fields(raw, row, expected_license):
    article = ET.fromstring(raw)
    meta = article.find("front/article-meta")
    if article.tag != "article" or meta is None:
        raise ValueError("expected a single JATS article")
    ids = {node.get("pub-id-type"): node_text(node) for node in meta.findall("article-id")}
    xml_pmcid = ids.get("pmcid") or ids.get("pmc") or ("PMC" + ids["pmcaid"] if ids.get("pmcaid") else "")
    if xml_pmcid.isdecimal():
        xml_pmcid = "PMC" + xml_pmcid
    xml_pmid = ids.get("pmid", "")
    xml_doi = doi(ids.get("doi"))
    translation_dois = {doi(node_text(node))
                        for node in article.findall("sub-article[@article-type='translation']/front-stub/article-id[@pub-id-type='doi']")}
    if (xml_pmcid != row["pmcid"] or (xml_pmid and xml_pmid != row["pmid"])
            or (row["doi"] and xml_doi and row["doi"] not in {xml_doi, *translation_dois})
            or (row.get("xml_doi") and row["xml_doi"] != xml_doi)
            or (not xml_pmid and not (xml_doi and row["doi"] == xml_doi))):
        raise ValueError(f"JATS identifier mismatch: {xml_pmid} / {xml_pmcid} / {xml_doi}")
    if ids.get("pmcid-ver") and ids["pmcid-ver"] != row["version"]:
        raise ValueError("JATS version differs from the selected cloud version")
    license_nodes = meta.findall("permissions/license")
    license_refs = [node_text(ref) for ref in meta.findall("permissions/license/{*}license_ref")]
    licenses = license_links(license_refs)
    if not licenses:
        values = [value for node in license_nodes for child in node.iter() for value in child.attrib.values()]
        values.extend(text for node in license_nodes for text in node.itertext())
        licenses = license_links(values)
        # Publisher boilerplate often also identifies a CC0 waiver for underlying data.
        if any(code != "CC0" for code, _ in licenses):
            licenses = [(code, link) for code, link in licenses if code != "CC0"]
    license_urls = [link for code, link in licenses if not expected_license or code == expected_license]
    if not license_urls or len({code for code, _ in licenses}) != 1:
        raise ValueError("JATS lacks a matching article-level Creative Commons license URL")
    # Count prose in the outer article's body. Neither front-matter abstracts nor back matter qualify.
    body = article.find("body")
    paragraphs = [node_text(node) for node in body.iter("p")] if body is not None else []
    words = sum(len(re.findall(r"[^\W_]+", paragraph)) for paragraph in paragraphs)
    if words < 100 or sum(bool(paragraph) for paragraph in paragraphs) < 2:
        raise ValueError(f"insufficient prose in the outer JATS body ({words} words)")
    return {"body_words": str(words), "license_url": license_urls[0], "xml_doi": xml_doi,
            "license": licenses[0][0]}


def license_links(values):
    return [("CC0" if link[2].lower() == "zero" else "CC " + link[2].upper(), link[0])
            for value in values for link in CC_LINK.finditer(value)]


def cloud_article(row, versions, out):
    rejected = []
    attempted = set()
    for candidates in (versions, None):
        for version in candidates if candidates is not None else listed_versions(row["pmcid"]):
            if version in attempted:
                continue
            attempted.add(version)
            try:
                metadata_url = f"{CLOUD}/{version}/{version}.json"
                meta = json.loads(fetch(metadata_url, cloud_rate))
                if (meta.get("pmcid") != row["pmcid"] or str(meta.get("pmid")) != row["pmid"]
                        or str(meta.get("version")) != version.split(".")[1]
                        or (row.get("converter_doi") and doi(meta.get("doi")) not in {"", row["converter_doi"]})):
                    rejected.append(("identifier-conflict", f"{version} cloud metadata mismatch"))
                    continue
                if meta.get("is_retracted") is True:
                    return "retracted", version, None
                license_code = clean(meta.get("license_code"))
                if license_code not in LICENSES or meta.get("is_pmc_openaccess") is not True:
                    rejected.append(("license-excluded", f"{version} {license_code or 'unclassified'}"))
                    continue
                obj = urlparse(meta.get("xml_url", ""))
                md5 = parse_qs(obj.query).get("md5", [""])[0]
                if (obj.scheme != "s3" or obj.netloc != BUCKET or obj.path != f"/{version}/{version}.xml"
                        or not re.fullmatch(r"[a-f0-9]{32}", md5)):
                    rejected.append(("unverified-body", f"{version} missing expected XML object or checksum"))
                    continue
                retrieval_url = CLOUD + obj.path
                raw = fetch(retrieval_url, cloud_rate)
                if hashlib.md5(raw, usedforsecurity=False).hexdigest() != md5:
                    rejected.append(("unverified-body", f"{version} cloud MD5 mismatch"))
                    continue
                file = f"articles/{version}.xml"
                item = {**row, "doi": row["doi"] or doi(meta.get("doi")), "version": version,
                        "xml_doi": doi(meta.get("doi")),
                        "license": license_code, "file": file, "cloud_md5": md5, "bytes": str(len(raw)),
                        "retrieved_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                        "sha256": hashlib.sha256(raw).hexdigest(), "metadata_url": metadata_url,
                        "retrieval_url": retrieval_url, "pmc_url": PMC + row["pmcid"] + "/"}
                try:
                    item.update(xml_fields(raw, item, license_code))
                except (ValueError, ET.ParseError) as error:
                    rejected.append(("unverified-body", f"{version} {error}"))
                    continue
                replace(out / file, raw)
                return "downloaded", version, item
            except HTTPError as error:
                rejected.append(("no-cloud-version" if error.code == 404 else "request-error", f"{version} HTTP {error.code}"))
            except (URLError, TimeoutError, ValueError) as error:
                rejected.append(("request-error", f"{version} {error}"))
        if candidates is not None and rejected and all(status == "license-excluded" for status, _ in rejected):
            # The converter provided the available versions and they all have explicit restrictions.
            break
    for status in ("request-error", "identifier-conflict", "unverified-body", "license-excluded", "no-cloud-version"):
        if any(reason == status for reason, _ in rejected):
            return status, "; ".join(detail for _, detail in rejected), None
    return "no-cloud-version", "versioned PMC Cloud object unavailable", None


def replace(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".", delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(data)
            stream.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def read_tsv(path, key):
    with path.open(newline="", encoding="utf-8") as stream:
        table = list(csv.DictReader(stream, delimiter="\t"))
    keyed = {row[key]: row for row in table}
    if len(keyed) != len(table):
        raise ValueError(f"Duplicate {key} in {path}")
    return keyed


def write_tsv(path, cols, rows):
    stream = io.StringIO()
    writer = csv.DictWriter(stream, cols, delimiter="\t", extrasaction="ignore", lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    replace(path, stream.getvalue().encode())


def verified_file(out, item, *, strict=True):
    if (item["license"] not in LICENSES or not VERSION.fullmatch(item["version"])
            or item["version"].split(".")[0] != item["pmcid"] or item["file"] != f"articles/{item['version']}.xml"):
        raise ValueError(f"Unexpected provenance fields for PMID {item['pmid']}")
    path = out / item["file"]
    raw = path.read_bytes()
    embedded = xml_fields(raw, item, item["license"])
    if (str(len(raw)) != item["bytes"] or hashlib.sha256(raw).hexdigest() != item["sha256"]
            or hashlib.md5(raw, usedforsecurity=False).hexdigest() != item["cloud_md5"]
            or (strict and any(item[key] != value for key, value in embedded.items()))):
        raise ValueError(f"Article verification failed for PMID {item['pmid']}")
    if not item.get("retrieved_utc"):
        embedded["retrieved_utc"] = datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat(timespec="seconds")
    return embedded


def verify(out, discovery):
    coverage = read_tsv(out / "coverage.tsv", "pmid")
    provenance = read_tsv(out / "provenance.tsv", "pmid")
    if set(coverage) != set(discovery) or set(provenance) != {pmid for pmid, row in coverage.items()
                                                            if row["status"] == "downloaded"}:
        raise ValueError("Discovery, coverage and provenance counts disagree")
    for pmid, row in coverage.items():
        expected = discovery[pmid]
        if (row["status"] not in STATUSES or any(row[key] != expected[key] for key in
                ("canonical_pmid", "priority", "searches", "title")) or
                any(expected[key] and row[key] != expected[key] for key in ("pmcid", "doi")) or
                (pmid != expected["canonical_pmid"]) != (row["status"] == "duplicate-pmid")):
            raise ValueError(f"Coverage identity mismatch for PMID {pmid}")
    for pmid, item in provenance.items():
        if any(coverage[pmid][key] and coverage[pmid][key] != item[key] for key in
                ("pmid", "pmcid", "doi", "priority", "searches", "title")):
            raise ValueError(f"Coverage/provenance identity mismatch for PMID {pmid}")
        verified_file(out, item)
    if (set(out.glob("articles/*")) != {out / item["file"] for item in provenance.values()} or
            any(len({item[key] for item in provenance.values() if item[key]}) !=
                sum(bool(item[key]) for item in provenance.values()) for key in ("pmcid", "doi", "sha256"))):
        raise ValueError("Corpus has orphan files or duplicate identifiers/content")
    print(f"{len(coverage)} PMIDs; {len(provenance)} verified articles; "
          f"{sum(int(item['bytes']) for item in provenance.values()):,} bytes", flush=True)
    for tier in TIERS:
        counts = Counter(row["status"] for row in coverage.values() if row["priority"] == tier)
        print(tier, sum(counts.values()), dict(sorted(counts.items())), flush=True)
    print("licenses", dict(Counter(item["license"] for item in provenance.values())), flush=True)


def download(out, discovery, resume):
    previous = read_tsv(out / "provenance.tsv", "pmid") if (out / "provenance.tsv").exists() else {}
    previous_coverage = read_tsv(out / "coverage.tsv", "pmid") if resume and (out / "coverage.tsv").exists() else {}
    ordered = sorted(discovery.values(), key=lambda row: (row["priority"], -int(row["pmid"])))
    converter = mappings([row["pmid"] for row in ordered])
    print(f"Mapped {len(converter)} PMIDs, {sum(bool(item.get('pmcid')) for item in converter.values())} with PMC IDs", flush=True)
    existing = existing_fulltexts(discovery)
    print(f"Matched {len(existing)} distinct works already in the reading library", flush=True)
    coverage, provenance = {}, {}
    pending = []
    for row in ordered:
        pmid = row["pmid"]
        mapped = converter[pmid]
        cloud_pmcid = mapped.get("pmcid", "")
        mapped_doi = doi(mapped.get("doi"))
        old = previous_coverage.get(pmid, {})
        if pmid != row["canonical_pmid"]:
            status, detail = "duplicate-pmid", row["canonical_pmid"]
        elif ((cloud_pmcid and not PMCID.fullmatch(cloud_pmcid)) or
              (cloud_pmcid and row["pmcid"] and cloud_pmcid != row["pmcid"])):
            status, detail = "identifier-conflict", f"PMC ID Converter: {cloud_pmcid} {mapped_doi}"
        else:
            row = {**row, "pmcid": row["pmcid"] or cloud_pmcid, "doi": row["doi"] or mapped_doi,
                   "converter_doi": mapped_doi}
            if pmid in existing:
                status, detail = "existing-fulltext", existing[pmid]
            elif not row["pmcid"]:
                status, detail = "no-pmcid", "No PMC link in source XML or PMC ID Converter"
            elif pmid in previous:
                item = previous[pmid]
                item.update(verified_file(out, item, strict=False))
                provenance[pmid] = item
                status, detail = "downloaded", item["version"]
            elif (row["pmcid"] == old.get("pmcid") and row["doi"] == old.get("doi")
                  and old.get("status") in {"license-excluded", "no-cloud-version", "retracted"}):
                status, detail = old["status"], old["detail"]
            else:
                versions = [version["pmcid"] for version in mapped.get("versions", [])
                            if VERSION.fullmatch(version["pmcid"]) and version["pmcid"].split(".")[0] == row["pmcid"]]
                pending.append((row, sorted(versions, key=lambda value: int(value.split(".")[1]), reverse=True)))
                continue
        coverage[pmid] = {**row, "status": status, "detail": detail}

    def collect(work):
        row, versions = work
        try:
            return cloud_article(row, versions, out)
        except (URLError, TimeoutError, ET.ParseError, ValueError) as error:
            return "request-error", clean(error), None

    def checkpoint():
        write_tsv(out / "provenance.tsv", PROVENANCE, (provenance[row["pmid"]] for row in ordered if row["pmid"] in provenance))
        write_tsv(out / "coverage.tsv", COVERAGE, (coverage[row["pmid"]] for row in ordered if row["pmid"] in coverage))

    out.joinpath("articles").mkdir(exist_ok=True)
    print(f"Checking {len(pending)} remaining PMC works in priority order", flush=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        for count, ((row, _), (status, detail, item)) in enumerate(zip(pending, pool.map(collect, pending)), 1):
            coverage[row["pmid"]] = {**row, "status": status, "detail": detail}
            if item:
                provenance[row["pmid"]] = item
            if count % 25 == 0:
                checkpoint()
                print(f"{count}/{len(pending)} checked; {len(provenance)} downloaded", flush=True)
    for pmid, item in previous.items():
        if coverage.get(pmid, {}).get("status") == "existing-fulltext":
            verified_file(out, item, strict=False)
            (out / item["file"]).unlink()
    checkpoint()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--verify", action="store_true", help="reconcile the ledgers and validate every local article without network access")
    parser.add_argument("--resume", action="store_true", help="reuse previous determinations for known exclusions")
    args = parser.parse_args()
    discovery = discovery_rows()
    if args.verify:
        verify(args.output, discovery)
        return
    args.output.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(args.output, os.O_RDONLY)
    try:
        fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        download(args.output, discovery, args.resume)
        verify(args.output, discovery)
    finally:
        os.close(descriptor)


if __name__ == "__main__":
    main()
