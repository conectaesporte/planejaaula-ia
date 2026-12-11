"""Refresh Beta discovery from public official RSS feeds; retain references on failure."""
import json, urllib.request, xml.etree.ElementTree as ET, hashlib, re, html
from pathlib import Path
from urllib.parse import urlparse
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone

path = Path("teste-3.1/oportunidades.json")
old = json.loads(path.read_text(encoding="utf-8"))
feeds = [
 ("Seduc Ceará", "Ceará", "https://www.seduc.ce.gov.br/feed/"),
 ("CAPES", "Brasil", "https://www.gov.br/capes/pt-br/assuntos/noticias/RSS"),
 ("MEC", "Brasil", "https://www.gov.br/mec/pt-br/assuntos/noticias/RSS"),
]
def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()
def category(title):
    if re.search(r"concurso|processo seletivo|seleção", title, re.I): return "concursos"
    if re.search(r"curso|formação|capacitação", title, re.I): return "cursos"
    return "noticias"
records = {x["url"]: x for x in old}
success = 0
for source, region, url in feeds:
    try:
        req = urllib.request.Request(url, headers={"User-Agent":"RedeProf/1.0 (public education RSS)"})
        with urllib.request.urlopen(req, timeout=25) as response:
            raw = response.read(2_000_001)
        if len(raw)>2_000_000: raise ValueError("feed too large")
        root = ET.fromstring(raw)
        items = root.findall(".//item")
        if not items: raise ValueError("empty RSS")
        fresh = {}
        for item in items[:30]:
            title = clean(item.findtext("title"))
            link = (item.findtext("link") or "").strip()
            host = urlparse(link).hostname or ""
            if not title or urlparse(link).scheme != "https" or not (host == "gov.br" or host.endswith(".gov.br")): continue
            try: published = parsedate_to_datetime(item.findtext("pubDate")).date().isoformat()
            except (ValueError, TypeError, AttributeError): published = ""
            fresh[link] = dict(id=hashlib.sha256(link.encode()).hexdigest()[:20], title=title, category=category(title), region=region, source=source, url=link, summary="Consulte a publicação oficial para verificar detalhes e prazos.", kind="publicacao", published=published)
        if not fresh: raise ValueError("no valid records")
        records = {k:v for k,v in records.items() if v.get("source") != source or v.get("kind") == "catalogo"}
        records.update(fresh)
        success += 1
        print(source, len(fresh))
    except Exception as exc:
        print(source, type(exc).__name__, str(exc))
if not success: raise SystemExit("No feed succeeded; existing catalog preserved")
ordered = sorted(records.values(), key=lambda x:(x.get("kind")!="catalogo",x.get("published","")), reverse=True)
path.write_text(json.dumps(ordered,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
