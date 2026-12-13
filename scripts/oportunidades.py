"""Collect official public notices and prepare explicitly approved catalog entries."""
import argparse
import hashlib
import html
import json
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

SOURCES = (
    ("Agência Brasil · Educação", "Brasil", "https://agenciabrasil.ebc.com.br/rss/educacao/feed.xml", ("agenciabrasil.ebc.com.br",), True),
    ("Seduc Ceará", "Ceará", "https://www.seduc.ce.gov.br/feed/", ("seduc.ce.gov.br",), True),
    ("Governo do Ceará", "Ceará", "https://www.ceara.gov.br/feed/", ("ceara.gov.br",), False),
    ("Ministério da Educação", "Brasil", "https://www.gov.br/mec/pt-br/assuntos/noticias/RSS", ("gov.br",), True),
)
CATEGORIES = {"cursos", "vagas", "concursos", "noticias", "dicas"}
CATALOG = Path("teste-3.1/oportunidades.json")
DRAFTS = Path("oportunidades-rascunhos.json")
SUMMARY = Path("oportunidades-revisao.md")


def today():
    return datetime.now(ZoneInfo("America/Fortaleza")).date().isoformat()


def normalize(value):
    return "".join(char for char in unicodedata.normalize("NFD", value.lower())
                   if not unicodedata.combining(char))


def classify(title):
    value = normalize(title)
    if re.search(r"\b(concursos?|selec(?:ao|oes)|editais|edital|retificac\w+)\b", value):
        return "concursos"
    if re.search(r"\b(emprego|contratacao|contrata|processo seletivo)\b", value):
        return "vagas"
    if re.search(r"\b(cursos?|formac\w+|oficinas?|capacitac\w+|webinari\w+)\b", value):
        return "cursos"
    return "noticias"


def official_link(value, domains):
    url = urllib.parse.urlsplit(value.strip())
    host = (url.hostname or "").lower()
    if url.scheme != "https" or url.username or url.password:
        return ""
    if not any(host == domain or host.endswith("." + domain) for domain in domains):
        return ""
    if host == "www.gov.br" and not url.path.startswith("/mec/"):
        return ""
    query = urllib.parse.urlencode([
        (key, val) for key, val in urllib.parse.parse_qsl(url.query)
        if not key.lower().startswith("utm_")
    ])
    return urllib.parse.urlunsplit(("https", url.netloc, url.path.rstrip("/"), query, ""))


def child(item, name):
    return next((node for node in item if node.tag.split("}")[-1] == name), None)


def clean(value):
    return " ".join(re.sub(r"<[^>]+>", "", html.unescape(value or "")).split())


def read_feed(feed, domains):
    request = urllib.request.Request(feed, headers={"User-Agent": "RedeProf/1.0 (public education news reader)"})
    with urllib.request.urlopen(request, timeout=15) as response:
        final = response.geturl()
        if not official_link(final, domains):
            raise ValueError("Redirecionamento fora da fonte configurada")
        payload = response.read(2_000_001)
    if len(payload) > 2_000_000:
        raise ValueError("Feed excede o limite de leitura")
    root = ET.fromstring(payload)
    if root.tag.split("}")[-1].lower() not in {"rss", "feed", "rdf"}:
        raise ValueError("Resposta não é um feed RSS ou Atom")
    return [node for node in root.iter() if node.tag.split("}")[-1] in {"item", "entry"}][:30]


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, records):
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def collect():
    published = {item["url"].rstrip("/") for item in read_json(CATALOG)}
    candidates = {}
    failures = []
    for source, region, feed, domains, education_only in SOURCES:
        try:
            rows = read_feed(feed, domains)
        except (OSError, ValueError, ET.ParseError) as exc:
            failure = f"{source}: {exc}"
            failures.append(failure)
            print(failure, file=sys.stderr)
            continue
        print(f"{source}: {len(rows)} registros recebidos")
        for node in rows:
            title_node, link_node = child(node, "title"), child(node, "link")
            if title_node is None or link_node is None:
                continue
            title = clean(title_node.text)[:240]
            url = official_link(link_node.get("href") or link_node.text or "", domains)
            if not title or not url or url in published:
                continue
            if not education_only and not re.search(
                r"\b(educacao|professores?|docentes?|escolas?|ensino|magisterio)\b", normalize(title)
            ):
                continue
            key = hashlib.sha256(url.encode()).hexdigest()[:16]
            candidates.setdefault(url, {
                "id": key, "title": title, "category": classify(title), "region": region,
                "source": source, "url": url, "found": today()
            })
    print(f"{len(candidates)} sugestões novas para revisão")
    write_json(DRAFTS, list(candidates.values()))
    lines = ["# Oportunidades para revisar", "",
             "Abra a fonte oficial e confira os dados antes de aprovar o ID.", ""]
    for row in candidates.values():
        title = html.escape(row["title"]).replace("[", "&#91;").replace("]", "&#93;")
        lines.append(f'- `{row["id"]}` · {row["category"]} · {row["source"]} · [{title}](<{row["url"]}>)')
    if not candidates:
        lines.append("Nenhuma nova sugestão nesta coleta.")
    if failures:
        lines.extend(["", "### Fontes indisponíveis", *("- " + failure for failure in failures)])
    SUMMARY.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return int(len(failures) == len(SOURCES))


def approve(ids, metadata):
    selected = {value.strip().lower() for value in ids.split(",") if value.strip()}
    if not selected or any(not re.fullmatch(r"[a-f0-9]{16}", value) for value in selected):
        raise ValueError("Informe IDs da coleta separados por vírgula")
    drafts = {row["id"]: row for row in read_json(DRAFTS)}
    if not selected <= drafts.keys():
        raise ValueError("IDs ausentes da coleta: " + ", ".join(sorted(selected - drafts.keys())))
    if not isinstance(metadata, dict) or not metadata.keys() <= selected:
        raise ValueError("Os detalhes devem ser um objeto JSON indexado pelos IDs aprovados")
    published = read_json(CATALOG)
    existing = {row["url"]: index for index, row in enumerate(published)}
    for key in sorted(selected):
        entry = {name: value for name, value in drafts[key].items() if name != "found"}
        fields = metadata.get(key, {})
        if not isinstance(fields, dict) or not fields.keys() <= {"category", "deadline", "cost", "summary"}:
            raise ValueError(f"Detalhes inválidos para {key}")
        if any(not isinstance(value, str) or len(value) > 450 for value in fields.values()):
            raise ValueError(f"Detalhes inválidos para {key}")
        if "category" in fields and fields["category"] not in CATEGORIES:
            raise ValueError(f"Categoria inválida para {key}")
        if fields.get("deadline"):
            deadline = fields["deadline"]
            if date.fromisoformat(deadline).isoformat() != deadline:
                raise ValueError(f"Prazo deve usar AAAA-MM-DD para {key}")
        entry.update(fields, checked=today())
        index = existing.get(entry["url"])
        if index is None:
            published.append(entry)
        else:
            published[index] = entry
    published.sort(key=lambda row: (row.get("checked", ""), row["title"]), reverse=True)
    write_json(CATALOG, published)


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("collect")
    approval = commands.add_parser("approve")
    approval.add_argument("ids")
    approval.add_argument("metadata", nargs="?", default="{}")
    args = parser.parse_args()
    if args.command == "collect":
        return collect()
    approve(args.ids, json.loads(args.metadata))
    return 0


if __name__ == "__main__":
    sys.exit(main())
