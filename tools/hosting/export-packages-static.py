#!/usr/bin/env python3
"""Produce/read-only check a noindex Tidelight Packages static visual candidate."""
import argparse, concurrent.futures, datetime as dt, html, json, re, subprocess
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin,urlsplit,urlunsplit

ORIGIN="https://package.tidelight.app"
ROUTES=("/", "/dashboard", "/sdk", "/mcp", "/python", "/react", "/cli")
IDS=("sdk","mcp","python","react","cli")
NAMES=dict(zip(IDS,("@tidelight/sdk","@tidelight/mcp","tidelight","@tidelight/react","@tidelight/cli")))
CSS_URL=re.compile(r"""url\(\s*(['"]?)([^)'"\s]+)\1\s*\)""")
ASSET=re.compile(r"/(?:_next/static/[A-Za-z0-9_.~/-]+|[A-Za-z0-9_.-]+\.(?:svg|png|webp|jpg|ico))$")
VERSION=re.compile(r"[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?$")
MAX=2_500_000

def get(path):
    assert path.startswith("/") and not path.startswith("//")
    data=subprocess.check_output(["curl","--proto","=https","-fsS","--retry","1","--max-time","30","--max-filesize",str(MAX),ORIGIN+path])
    if not data or len(data)>MAX: raise ValueError("invalid response size")
    return data

def attr(nodes):
    return "".join(f" {k}"+("" if v is None else '="'+html.escape(v,quote=True)+'"') for k,v in nodes.items())

class Page(HTMLParser):
    """Keep SSR markup/styles, never copy Next executable inline data."""
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.parts=[]; self.assets=set();self.muted=0;self.skipping=None
    def asset(self,v,base="/"):
        p=urlsplit(urljoin(ORIGIN+base,v))
        if p.netloc!=urlsplit(ORIGIN).netloc or p.scheme!="https" or p.query or not ASSET.fullmatch(p.path) or ".." in p.path.split("/"):
            raise ValueError(f"unapproved asset: {v}")
        self.assets.add(p.path)
        return p.path+(("#"+p.fragment) if p.fragment else "")
    def handle_decl(self,d): self.parts.append(f"<!{d}>")
    def handle_starttag(self,t,a):
        if self.muted:
            if t==self.skipping:self.muted+=1
            return
        if t in {"script","iframe","style","object","embed","noscript"}:
            self.muted=1;self.skipping=t;return
        d={k:v for k,v in a if not k.startswith("on") and k not in {"srcdoc","nonce","ping","integrity"}}
        if t=="link":
            if d.get("rel") not in ("stylesheet","icon","canonical"):return
            if d.get("rel")!="canonical":d["href"]=self.asset(d["href"])
        if t=="meta" and (d.get("http-equiv") or d.get("name","").lower() in {"robots","googlebot"}):return
        if t=="a" and (v:=d.get("href")) and not v.startswith("#"):
            p=urlsplit(urljoin(ORIGIN,v))
            if p.scheme not in {"https","http","mailto"}:d.pop("href")
            elif p.netloc==urlsplit(ORIGIN).netloc and p.path in ROUTES and not p.query:
                d["href"]=urlunsplit(("","",p.path,"",p.fragment))
            elif v.startswith("/") and not v.startswith("//"):d["href"]=ORIGIN+v
        if t=="img" and d.get("src"):
            d.pop("srcset",None); d["src"]=self.asset(d["src"])
        if t in {"video","audio","source"} and (d.get("src") or d.get("srcset")):raise ValueError("media requires review")
        if t=="form":
            if any(d.get(k) for k in ("action","method","target")):raise ValueError("live form disallowed")
        if t in {"button","input","select","textarea"}:d["disabled"]=None
        self.parts.append("<"+t+attr(d)+">")
        if t=="head":
            self.parts.append('<meta name="robots" content="noindex,nofollow,noarchive"><link rel="stylesheet" href="/static-pilot.css"><script defer src="/static-pilot.js"></script>')
        if t=="body":
            self.parts.append('<aside id="static-pilot-note" aria-label="Preview status"><strong>Static Packages review candidate</strong><p>Use <a href="https://package.tidelight.app/">production Packages</a> for the live workspace and original interactive features.</p><p id="static-registry-status" role="status">No current registry data confirmed.</p><ul id="static-registry-list"></ul></aside>')
    def handle_startendtag(self,t,a):
        if t in {"script","iframe","style","object","embed","noscript"}:return
        self.handle_starttag(t,a)
    def handle_endtag(self,t):
        if self.muted:
            if t==self.skipping:
                self.muted-=1
                if not self.muted:self.skipping=None
            return
        self.parts.append(f"</{t}>")
    def handle_data(self,d):
        if not self.muted:self.parts.append(d)
    def handle_entityref(self,d):
        if not self.muted:self.parts.append(f"&{d};")
    def handle_charref(self,d):
        if not self.muted:self.parts.append(f"&#{d};")

PILOT_CSS="#static-pilot-note{margin:auto;padding:1rem 1.25rem;border:1px solid #657d9c;max-width:74rem;background:#102038;color:#fff}#static-pilot-note a{color:#b5edff}#static-registry-list{display:flex;gap:1rem;flex-wrap:wrap}.tic-registry-facts,.tic-package-card-status,.tic-package-card-install,.tic-package-ghcr-link{display:none!important}"
PILOT_JS="""(async()=>{const status=document.getElementById('static-registry-status'),list=document.getElementById('static-registry-list');
 try{const r=await fetch('/api/developers/packages.json',{cache:'no-store',credentials:'omit'});if(!r.ok)throw Error();
 const data=await r.json(), checked=Date.parse(data.checkedAt), age=Date.now()-checked;
 if(!Number.isFinite(age)||age< -300000)throw Error();
 const stale=age>data.maxAgeSeconds*1000;
 status.textContent=(stale?'Stale registry snapshot. Check the registry for current versions. ':'Registry snapshot, not a live lookup. ')+data.checkedAt;
 for(const p of Object.values(data.packages)){const el=document.createElement('li');el.textContent=p.name+': '+(p.version??'unavailable');list.append(el);}
 }catch{status.textContent='Registry snapshot unavailable. Check the official registries.';}
})();"""
HEADER="/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'\n/api/developers/packages.json\n  Cache-Control: no-store\n"

def snapshot(b):
    d=json.loads(b)
    checked=d["checkedAt"]
    x=dt.datetime.fromisoformat(checked.replace("Z","+00:00"))
    age=(dt.datetime.now(dt.timezone.utc)-x).total_seconds()
    if not -300<=age<=86400: raise ValueError("registry evidence clock not usable")
    out={}
    for i in IDS:
        p=d["packages"][i]
        if p["name"]!=NAMES[i] or p["registry"]!=("pypi" if i=="python" else "npm"):
            raise ValueError("unexpected registry identity")
        v=p.get("version")
        out[i]={"name":NAMES[i],"version":v if p.get("status")=="published" and isinstance(v,str) and VERSION.fullmatch(v) else None}
    return json.dumps({"checkedAt":checked,"maxAgeSeconds":1200,"packages":out},sort_keys=True).encode()

def page(path):
    p=Page();p.feed(get(path).decode());p.close()
    body="".join(p.parts)
    if p.muted or not all(x in body for x in ('<title>','rel="canonical"','id="static-pilot-note"','<h1')):
        raise ValueError("page is incomplete")
    out=("/index.html" if path=="/" else path+"/index.html")
    return out,body.encode(),p.assets

def export():
    out={"/static-pilot.css":PILOT_CSS.encode(),"/static-pilot.js":PILOT_JS.encode(),"/_headers":HEADER.encode(),"/api/developers/packages.json":snapshot(get("/api/developers/packages"))}
    pending=set()
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for path,body,assets in pool.map(page,ROUTES):out[path]=body;pending.update(assets)
        while pending:
            batch=sorted(pending); pending=set()
            for p,b in zip(batch,pool.map(get,batch)):
                out[p]=b
                if p.endswith(".css"):
                    css=b.decode()
                    if re.search(r"@import(?:\s|[\"'])",css):raise ValueError("CSS imports require review")
                    parser=Page()
                    for _,v in CSS_URL.findall(css):
                        if not v.startswith(("data:","#")):parser.asset(v,p)
                    pending.update(parser.assets)
            pending.difference_update(out)
            if len(out)>200:raise ValueError("too many assets")
    if sum(map(len,out.values()))>12_000_000:raise ValueError("export size cap exceeded")
    return out

def self_test():
    p=Page()
    p.feed('<!doctype html><html><head><title>Package</title><script>PRIVATE_RSC</script></head><body><a href="#quickstart">jump</a><a href="https://package.tidelight.app/sdk#quickstart">go</a><button onclick="bad()">copy</button></body></html>')
    body="".join(p.parts)
    assert 'PRIVATE_RSC' not in body and 'onclick' not in body and '<button disabled>' in body
    assert 'href="#quickstart"' in body and 'href="/sdk#quickstart"' in body and 'noindex' in body
    try:
        p.asset("https://other.test/data.js")
        raise AssertionError("off-host asset accepted")
    except ValueError:pass
    proof={"checkedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"packages":{i:{"name":NAMES[i],"registry":"pypi" if i=="python" else "npm","version":"0.1.3" if i!="react" else "bad version","status":"published"} for i in IDS}}
    x=json.loads(snapshot(json.dumps(proof)))
    assert x["packages"]["sdk"]["version"]=="0.1.3" and x["packages"]["react"]["version"] is None
    proof["checkedAt"]="2030-01-01T00:00:00Z"
    try:
        snapshot(json.dumps(proof))
        raise AssertionError("future snapshot accepted")
    except ValueError:pass
    print("Static markup, navigation, asset boundary and timestamp fixtures passed.")

if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--out",type=Path,help="Write reviewed candidate to a NEW isolated directory; default checks in memory.")
    cli.add_argument("--self-test",action="store_true")
    args=cli.parse_args()
    if args.self_test:
        self_test()
        raise SystemExit(0)
    files=export()
    print(json.dumps({"routes":ROUTES,"files":len(files),"bytes":sum(map(len,files.values())),"registry":json.loads(files["/api/developers/packages.json"])},indent=2))
    if args.out:
        args.out.mkdir(exist_ok=False)
        for k,v in files.items():
            p=args.out/k.lstrip("/");p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(v)
