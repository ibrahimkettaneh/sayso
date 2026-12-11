"""Download the PubMed discovery set. Uses only the Python standard library."""

import argparse
import collections
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/"
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / "research/sources/literature-search"
ID_LIMIT = 9999  # PubMed ESearch only returns the first 9,999 IDs.
BATCH = 100


def tiab(*terms):
    return "(" + " OR ".join(f'{term}[tiab]' for term in terms) + ")"


def adjacent(*phrases):
    # PubMed can search adjacent words even when the phrase has no index entry.
    return "(" + " OR ".join(f'"{phrase}"[tiab:~0]' for phrase in phrases) + ")"


AUTISM = '(autis*[tiab] OR "Autism Spectrum Disorder"[mh] OR "Autistic Disorder"[mh])'
SPEECH = tiab(
    '"minimally verbal"', '"minimally speaking"', 'nonspeaking', '"non-speaking"',
    '"limited speech"', '"minimal speech"', '"little or no functional speech"', '"limited spoken language"',
)
SPEECH_VARIANTS = adjacent(
    "little or no speech", "few or no words", "few spoken words", "without phrase speech",
    "intermittent speech", "unreliable speech", "part time speaking", "unreliably speaking",
)
NONVERBAL = tiab("nonverbal", '"non-verbal"')
LANGUAGE = tiab("speech", "spoken", '"expressive language"', '"receptive language"')
AAC = "(" + tiab(
    '"augmentative and alternative communication"', '"augmentative communication"',
    '"alternative and augmentative communication"', '"speech generating device*"',
    '"voice output communication aid*"', '"picture exchange communication system*"',
    '"communication board*"', '"communication book*"',
) + " OR (AAC[tiab] AND communicat*[tiab]))"
SYMBOLS = tiab("symbol*", "pictogra*", "pictur*", '"visual scene display*"', '"grid display*"')
AIDED = tiab(
    '"aided language stimulation"', '"aided language input"', '"aided language model*"',
    '"aided AAC model*"', '"aided input"',
)
AIDED_VARIANTS = adjacent(
    "aided communication modeling", "aided communication modelling", "aided augmented input",
    "augmented language input",
)
PARTNERS = tiab(
    "partner*", "peer*", "caregiver*", "parent*", "teacher*", "classmate*",
    "dyad*", "interaction*", "conversation*", '"turn-taking"',
)
QUERIES = {
    "speech-population": f"{AUTISM} AND ({SPEECH} OR {SPEECH_VARIANTS} OR ({NONVERBAL} AND {LANGUAGE}))",
    "autism-aac": f'{AUTISM} AND ({AAC} OR PECS[tiab] OR "picture exchange"[tiab])',
    "aac-symbols": f"{AAC} AND {SYMBOLS}",
    "aided-partners": f"{AIDED} OR {AIDED_VARIANTS} OR ({AAC} AND {PARTNERS})",
}


def utc():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def request(endpoint, **params):
    params.update(db="pubmed", tool="aac_literature_discovery")
    if os.environ.get("NCBI_EMAIL"):
        params["email"] = os.environ["NCBI_EMAIL"]
    url = BASE + endpoint + "?" + urlencode(params)
    for attempt in range(4):
        time.sleep(0.4)
        try:
            with urlopen(Request(url), timeout=90) as response:
                return response.read()
        except HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                raise
        except (URLError, TimeoutError):
            if attempt == 3:
                raise
        time.sleep(2 ** (attempt + 1))


def search(term):
    response = json.loads(request("esearch.fcgi", term=term, retmode="json",
                                  retstart=0, retmax=ID_LIMIT, sort="pub_date"))
    result = response["esearchresult"]
    ids = result["idlist"]
    count = int(result["count"])
    if result.get("errorlist") or count == 0 or count != len(set(ids)) or count != len(ids):
        raise ValueError(f"Incomplete or invalid ESearch result: {count} matches, "
                         f"{len(set(ids))} different IDs; errors {result.get('errorlist')}")
    return {"searched_utc": utc(), "query": term, "translation": result["querytranslation"],
            "warnings": result.get("warninglist", {}), "hit_count": count, "pmids": ids}


def article_id(record):
    container = "MedlineCitation" if record.tag == "PubmedArticle" else "BookDocument"
    return record.findtext(container + "/PMID")


def doi(record):
    for path in ("PubmedData/ArticleIdList/ArticleId[@IdType='doi']",
                 "BookDocument/ArticleIdList/ArticleId[@IdType='doi']",
                 "PubmedBookData/ArticleIdList/ArticleId[@IdType='doi']",
                 "MedlineCitation/Article/ELocationID[@EIdType='doi'][@ValidYN='Y']"):
        value = record.findtext(path)
        if value and value.strip():
            value = value.strip().casefold()
            for prefix in ("https://doi.org/", "http://doi.org/", "http://dx.doi.org/", "doi:"):
                value = value.removeprefix(prefix)
            return value.strip()
    return None


def has_abstract(record):
    return any("".join(node.itertext()).strip()
               for path in ("MedlineCitation/Article/Abstract", "MedlineCitation/OtherAbstract",
                            "BookDocument/Abstract")
               for node in record.findall(path + "/AbstractText"))


def refresh(out):
    started = utc()
    searches = {}
    for name, term in QUERIES.items():
        searches[name] = search(term)
        print(name, searches[name]["hit_count"], flush=True)
    ids = sorted({pmid for result in searches.values() for pmid in result["pmids"]}, key=int)
    articles = ET.Element("PubmedArticleSet")
    doi_groups = collections.defaultdict(list)
    pmids_with_abstract = set()
    fetch_batches = []
    for start in range(0, len(ids), BATCH):
        batch = ids[start:start + BATCH]
        root = ET.fromstring(request("efetch.fcgi", id=",".join(batch),
                                     rettype="pubmed", retmode="xml"))
        received = {article_id(record): record for record in root}
        if root.tag != "PubmedArticleSet" or set(received) != set(batch) or len(root) != len(batch):
            raise ValueError(f"EFetch identity or count mismatch at offset {start}")
        for pmid in batch:
            record = received[pmid]
            articles.append(record)
            if identifier := doi(record):
                doi_groups[identifier].append(pmid)
            if has_abstract(record):
                pmids_with_abstract.add(pmid)
        fetch_batches.append({"offset": start, "count": len(batch), "first_pmid": batch[0],
                              "last_pmid": batch[-1], "fetched_utc": utc()})

    shared_dois = {key: values for key, values in doi_groups.items() if len(values) > 1}
    aliases = {alias: group[0] for group in shared_dois.values() for alias in group[1:]}
    canonical = [pmid for pmid in ids if pmid not in aliases]
    canonical_with_abstract = {aliases.get(pmid, pmid) for pmid in pmids_with_abstract}
    with tempfile.TemporaryDirectory(dir=out) as temp:
        xml_path = Path(temp) / "pubmed-records.xml"
        ET.ElementTree(articles).write(xml_path, encoding="utf-8", xml_declaration=True)
        audit = {
            "started_utc": started, "finished_utc": utc(), "database": "PubMed",
            "endpoint_base": BASE, "esearch": {"sort": "pub_date", "retmode": "json",
                "retstart": 0, "retmax": ID_LIMIT}, "queries": searches,
            "efetch": {"retmode": "xml", "rettype": "pubmed", "batch_size": BATCH,
                       "ordering": "ascending numeric PMID", "batches": fetch_batches},
            "query_memberships": sum(s["hit_count"] for s in searches.values()),
            "distinct_pmids": len(ids), "pmids_with_abstract": len(pmids_with_abstract),
            "pmids_with_doi": sum(map(len, doi_groups.values())),
            "normalized_dois_with_multiple_pmids": shared_dois,
            "canonical_pmids": canonical, "alias_to_canonical_pmid": aliases,
            "distinct_doi_or_pmid_keys": len(canonical),
            "distinct_records_with_abstract": len(canonical_with_abstract),
            "records_sha256": hashlib.sha256(xml_path.read_bytes()).hexdigest(),
        }
        manifest = Path(temp) / "search-manifest.json"
        manifest.write_text(json.dumps(audit, indent=2) + "\n", encoding="utf-8")
        xml_path.replace(out / xml_path.name)
        manifest.replace(out / manifest.name)
    print(f"{len(canonical)} distinct publications, {len(canonical_with_abstract)} with abstracts "
          f"({len(ids)} PMIDs before DOI matching)", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    output = parser.parse_args().output
    output.mkdir(exist_ok=True, parents=True)
    refresh(output)
