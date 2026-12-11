"""Create offline HTML reading views of the licensed JATS texts in the index."""
import argparse
import csv
from html import escape
from pathlib import Path
import re
import xml.etree.ElementTree as ET

RESEARCH = Path(__file__).resolve().parents[1] / "research"
SOURCES = RESEARCH / "sources/discovery-fulltexts"
XLINK = "{http://www.w3.org/1999/xlink}href"
MATH = "{http://www.w3.org/1998/Math/MathML}"
TAGS = {
    "p": "p", "sec": "section", "bold": "strong", "italic": "em", "sub": "sub", "sup": "sup",
    "list-item": "li", "disp-quote": "blockquote", "monospace": "code", "preformat": "pre",
    "fig": "figure", "table-wrap": "div", "boxed-text": "aside", "caption": "div",
    "label": "b", "fn": "div", "ref-list": "section", "ref": "p", "disp-formula": "div",
    "table": "table", "tbody": "tbody", "thead": "thead", "tr": "tr", "th": "th", "td": "td",
}
STYLE = """
:root{font:18px/1.65 system-ui,sans-serif;color:#1b2a24;background:#fafbf8}
body{max-width:52rem;margin:0 auto;padding:1.25rem}h1,h2,h3,h4,h5,h6{line-height:1.27}
h1{font-size:clamp(1.7rem,4.5vw,2.35rem)}a{color:#14583c}p{margin:.8em 0}
section{margin:1.4rem 0}aside,figure{margin:1rem 0;padding:.8rem;background:#eef2eb}
div.table-wrap{overflow-x:auto}table{border-collapse:collapse;font-size:.9rem}
td,th{padding:.3rem;border:1px solid #abb7b0}summary{cursor:pointer}math{overflow-wrap:anywhere}
"""


def plain(node):
    return " ".join("".join(node.itertext()).split()) if node is not None else ""


def attr(name, value):
    return f' {name}="{escape(value, quote=True)}"'


def html_node(node, level=1):
    tag = node.tag.rsplit("}", 1)[-1]
    level += tag == "sec"
    if tag == "alternatives":
        # Publishers often include an equation three times (image, MathML and TeX).
        for variant in (MATH + "math", "tex-math", "table", "alt-text"):
            chosen = node.find(variant)
            if chosen is not None:
                return html_node(chosen, level)
    if tag == "break":
        return "<br>"
    content = escape(node.text or "") + "".join(
        html_node(child, level) + escape(child.tail or "") for child in node
    )
    attrs = attr("id", node.get("id")) if node.get("id") else ""
    if node.tag.startswith(MATH):
        if re.fullmatch(r"m[a-z]+|(?:semantics|annotation)", tag):
            return f"<{tag}{attrs}>{content}</{tag}>"
    out = TAGS.get(tag)
    if tag == "title":
        out = f"h{min(6, max(level, 2))}"
    elif tag == "list":
        out = "ol" if node.get("list-type") in {"order", "ordered", "alpha-lower", "roman-lower"} else "ul"
    elif tag == "xref" and node.get("rid"):
        out = "a"
        attrs += attr("href", "#" + node.get("rid").split()[0])
    elif tag in {"ext-link", "uri"}:
        target = node.get(XLINK) or plain(node)
        if target.startswith(("https://", "http://")):
            out = "a"
            attrs += attr("href", target)
    elif tag in {"td", "th"}:
        for name in ("rowspan", "colspan"):
            if (node.get(name) or "").isdigit():
                attrs += attr(name, node.get(name))
    elif tag == "table-wrap":
        attrs += ' class="table-wrap"'
    if out is None:
        if not attrs:
            return content
        out = "span"
    return f"<{out}{attrs}>{content}</{out}>"


def author_name(author):
    name = author.find("name")
    if name is None:
        return plain(author.find("collab"))
    return " ".join(s for s in (plain(name.find(k)) for k in ("prefix", "given-names", "surname", "suffix")) if s)


def reader(row):
    root = ET.parse(SOURCES / row["file"]).getroot()
    meta = root.find("./front/article-meta")
    title = escape(plain(meta.find("./title-group/article-title")))
    authors = ", ".join(author_name(a) for a in meta.findall('./contrib-group/contrib[@contrib-type="author"]'))
    abstract = "".join(html_node(a) for a in meta.findall("abstract"))
    body = html_node(root.find("body"))
    back = root.find("back")
    endmatter = html_node(back) if back is not None else ""
    appended = []
    for sub in root.findall("sub-article"):
        sub_body = sub.find("body")
        if sub_body is None:
            continue
        language = sub.get("{http://www.w3.org/XML/1998/namespace}lang", "")
        label = {"pt": "Portuguese translation", "es": "Spanish translation"}.get(language, "Accompanying document")
        sub_title = plain(sub.find("front-stub/title-group/article-title"))
        sub_back = sub.find("back")
        appended.append(f'<details><summary>{label}</summary><section' + (attr("lang", language) if language else "")
                        + f'><h2>{escape(sub_title or label)}</h2>{html_node(sub_body)}'
                        + (html_node(sub_back) if sub_back is not None else "") + "</section></details>")
    if not title or not authors or not body:
        raise ValueError(f"Incomplete reader for {row['pmid']}")
    copyright = escape(plain(meta.find("./permissions/copyright-statement")))
    licenses = " ".join(html_node(p) for p in meta.findall("./permissions/license/license-p"))
    links = (
        f'<a href="../publication-catalog.html">Publication catalog</a> · '
        f'<a href="../sources/discovery-fulltexts/{escape(row["file"])}">Original XML</a> · '
        f'<a href="{escape(row["pmc_url"])}">Publisher-supplied article at PMC</a>'
    )
    return (
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" '
        f'content="width=device-width,initial-scale=1"><title>{title}</title><style>{STYLE}</style>'
        f'<main><nav>{links}</nav><h1>{title}</h1><p>{escape(authors)}</p>'
        f'<p>Offline reading view reformatted from the original article. Figure images and '
        f'supplementary files can be consulted through PMC. '
        f'<a href="{escape(row["license_url"])}">{escape(row["license"])}</a></p>'
        + (f'<section aria-label="Abstract"><h2>Abstract</h2>{abstract}</section>' if abstract else '')
        + body + endmatter + "".join(appended)
        + f'<footer><p>{copyright}</p>{licenses}<nav>{links}</nav></footer></main></html>'
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=RESEARCH / "article-readers")
    output = parser.parse_args().output
    output.mkdir(parents=True, exist_ok=True)
    with (SOURCES / "provenance.tsv").open() as stream:
        rows = list(csv.DictReader(stream, delimiter="\t"))
    for row in rows:
        (output / (row["pmid"] + ".html")).write_text(reader(row), encoding="utf-8")
    print(f"{len(rows)} local full-text HTML reading views")
