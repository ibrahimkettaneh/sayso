"""Generate an offline, searchable browser index for the PubMed discovery collection."""
import argparse
import csv
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

RESEARCH = Path(__file__).resolve().parents[1] / "research"


def plain(node):
    return " ".join("".join(node.itertext()).split()) if node is not None else ""


def catalog():
    search = RESEARCH / "sources/literature-search"
    sources = RESEARCH / "sources/discovery-fulltexts"
    manifest = json.loads((search / "search-manifest.json").read_text())
    keep = set(manifest["canonical_pmids"])
    with (sources / "provenance.tsv").open() as stream:
        local = {row["pmid"]: str((sources / row["file"]).relative_to(RESEARCH))
                 for row in csv.DictReader(stream, delimiter="\t")}
    views = {pmid: f"article-readers/{pmid}.html" for pmid in local}
    with (sources / "coverage.tsv").open() as stream:
        for row in csv.DictReader(stream, delimiter="\t"):
            if row["status"] == "existing-fulltext":
                local[row["pmid"]] = row["detail"]
    rows = []
    for _, node in ET.iterparse(search / "pubmed-records.xml", events=("end",)):
        if node.tag not in {"PubmedArticle", "PubmedBookArticle"}:
            continue
        pmid = node.findtext("MedlineCitation/PMID") or node.findtext("BookDocument/PMID")
        if pmid in keep:
            detail = node.find("MedlineCitation/Article")
            if detail is None:
                detail = node.find("BookDocument")
            title = plain(detail.find("ArticleTitle")) or plain(detail.find("Book/BookTitle"))
            date = detail.find("Journal/JournalIssue/PubDate")
            if date is None:
                date = detail.find("Book/PubDate")
            date_text = " ".join(date.itertext()) if date is not None else ""
            year = re.search(r"\b(?:19|20)\d\d\b", date_text)
            parts = [p for p in detail.findall("Abstract/AbstractText") if plain(p)]
            if not parts:
                parts = [p for p in node.findall(".//OtherAbstract/AbstractText") if plain(p)]
            abstract = "\n\n".join(((p.get("Label") + ". ") if p.get("Label") else "") + plain(p) for p in parts)
            author = detail.find("AuthorList/Author")
            author_name = "" if author is None else author.findtext("LastName") or plain(author.find("CollectiveName"))
            path = local.get(pmid, "")
            if path and (not (RESEARCH / path).resolve().is_relative_to(RESEARCH / "sources")
                         or not (RESEARCH / path).is_file()):
                raise ValueError(f"Missing local article for PMID {pmid}")
            rows.append([pmid, title, year[0] if year else "", author_name, abstract, path, views.get(pmid, "")])
        node.clear()
    if len(rows) != len(keep) or len({row[0] for row in rows}) != len(keep):
        raise ValueError("Catalog does not cover every canonical PMID")
    if {row[0] for row in rows if row[5]} != set(local):
        raise ValueError("Full-text index and publication list disagree")
    rows.sort(key=lambda row: (row[2], int(row[0])), reverse=True)
    return rows


PAGE = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sayso research library</title>
<style>
:root{font:17px/1.5 system-ui,sans-serif;color:#20332c;background:#f6f7f3}body{max-width:56rem;margin:auto;padding:1.5rem}
h1{font-size:clamp(1.65rem,5vw,2.4rem);margin-bottom:.2rem}a{color:#135b43}label{display:block}input[type=search]{width:100%;font:inherit;padding:.65rem;border:1px solid #66766d;border-radius:.4rem;margin:.25rem 0 .6rem}
input[type=checkbox]{width:1.1rem;height:1.1rem}button,summary,a{cursor:pointer}button{font:inherit;padding:.4rem 1rem}
article{padding:1rem 0;border-top:1px solid #cbd4cd}h2{font-size:1.12rem;margin:.2rem 0}.details{color:#4c6054;font-size:.9rem}.abstract{white-space:pre-line}
.actions{display:flex;gap:1rem;flex-wrap:wrap;margin:.4rem 0}#status{margin:1rem 0}.pager{display:flex;align-items:center;gap:1rem}summary{color:#224c38}
</style><main><h1>Sayso research library</h1><p>Search publication titles, first authors, PubMed IDs and abstracts. Open a local article to read its full text offline. The collection includes several populations and study designs.</p>
<label for="query">Search publications</label><input type="search" id="query" placeholder="For example, communication partner">
<label><input type="checkbox" id="local"> Only publications with a verified local full text</label>
<p role="status" id="status"></p><div id="results"></div><nav class="pager" aria-label="Results pages"><button id="previous">Previous</button><span id="page"></span><button id="next">Next</button></nav></main>
<script type="application/json" id="records">__RECORDS__</script>
<script>
const records=JSON.parse(document.getElementById('records').textContent);
const searchable=records.map(row=>row.slice(0,5).join(' ').toLowerCase());
const get=id=>document.getElementById(id);
const add=(root,tag,text)=>{const e=document.createElement(tag);e.textContent=text;root.append(e);return e;};
const pageSize=20;
let page=0,matches=[];
function filter(){
  const words=get('query').value.trim().toLowerCase().split(/\\s+/).filter(Boolean);
  matches=records.filter((row,i)=>(!get('local').checked||row[5])&&words.every(word=>searchable[i].includes(word)));
  page=0;render();
}
function render(){
 const results=get('results');results.replaceChildren();
 get('status').textContent=matches.length+' of '+records.length+' publications';
 const pages=Math.ceil(matches.length/pageSize);
 get('previous').disabled=page===0;get('next').disabled=page+1>=pages;
 get('page').textContent=pages?'Page '+(page+1)+' of '+pages:'';
 for(const [pmid,title,year,author,abstract,path,view] of matches.slice(page*pageSize,(page+1)*pageSize)){
  const article=add(results,'article','');add(article,'h2',title);
  add(article,'div',[author,year,'PMID '+pmid].filter(Boolean).join(' · ')).className='details';
  const links=add(article,'div','');links.className='actions';
  if(view)add(links,'a','Read article offline').href=view;
  if(path)add(links,'a',view?'Original XML':'Read local full text ('+path.split('.').pop().toUpperCase()+')').href=path;
  add(links,'a','PubMed record').href='https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/';
  if(abstract){const details=add(article,'details','');add(details,'summary','Read abstract');add(details,'p',abstract).className='abstract';}
 }
}
get('query').addEventListener('input',filter);get('local').addEventListener('change',filter);
function turn(step){page+=step;render();get('query').scrollIntoView({block:'start'});}
get('previous').onclick=()=>turn(-1);get('next').onclick=()=>turn(1);filter();
</script></html>"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=RESEARCH / "publication-catalog.html")
    output = parser.parse_args().output
    rows = catalog()
    encoded = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    output.write_text(PAGE.replace("__RECORDS__", encoded), encoding="utf-8")
    print(f"{len(rows)} publications, {sum(bool(row[4]) for row in rows)} with an abstract, "
          f"{sum(bool(row[5]) for row in rows)} linked full-text files")
