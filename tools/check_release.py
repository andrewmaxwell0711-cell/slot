"""Read-only release checks for Crystal Casino. Run from the repository root.

Reads files and runs `node --check` / `ast.parse`; it writes nothing and makes no network calls.
"""
import ast, json, pathlib, re, shutil, subprocess, sys

root = pathlib.Path.cwd()
errors = []
notes = []


def text(path):
    return path.read_text(encoding="utf-8")


# --- layout: files the app needs (live CSS is css/*.css; styles.css is the noscript fallback) ---
required = ["index.html", "casino.js", "app.js", "settings.js", "lobby.js", "fx.js", "errors.js", "gems.js",
            "styles.css", "manifest.webmanifest", "sw.js", "server/app.py", "css/core.css", "requirements.txt",
            "i18n.js", "i18n-en.js", "i18n/en.json", "i18n/es.json", "i18n/pt-BR.json", "i18n/de.json", "server/i18n.py"]
for name in required:
    if not (root / name).is_file():
        errors.append("Missing " + name)

# --- Python syntax ---
for p in sorted((root / "server").rglob("*.py")):
    try:
        ast.parse(text(p), filename=str(p))
    except (SyntaxError, UnicodeError) as e:
        errors.append(f"{p}: {e}")

# --- JavaScript syntax: classic root scripts + sw.js, ES modules under assets/, tools ---
node = shutil.which("node")
if not node:
    errors.append("Node.js required")
else:
    classic = sorted(root.glob("*.js"))
    for p in classic:
        r = subprocess.run([node, "--check", str(p)], capture_output=True, text=True)
        if r.returncode:
            errors.append(f"{p}: {r.stderr.strip()}")
    modules = []
    for sub in ("assets/graphics", "assets/audio", "assets/v12", "assets/v13", "assets/v14"):
        d = root / sub
        if d.is_dir():
            modules += sorted(list(d.rglob("*.js"))+list(d.rglob("*.mjs")))
    for p in modules:
        r = subprocess.run([node, "--input-type=module", "--check"], input=text(p), text=True, capture_output=True)
        if r.returncode:
            errors.append(f"{p}: {r.stderr.strip()}")
    for p in sorted((root / "tools").glob("*.js")) + sorted((root / "tools").glob("*.mjs")):
        flag = ["--input-type=module", "--check"] if p.suffix == ".mjs" else ["--check", str(p)]
        r = subprocess.run([node, *flag], input=text(p) if p.suffix == ".mjs" else None, text=True, capture_output=True)
        if r.returncode:
            errors.append(f"{p}: {r.stderr.strip()}")
    notes.append(f"syntax-checked {len(classic)} root scripts, {len(modules)} modules")

# --- index.html: every local script/stylesheet it loads must exist ---
if (root / "index.html").is_file():
    html = text(root / "index.html")
    for ref in re.findall(r'<(?:script|link)[^>]+(?:src|href)="([^"#?]+)"', html):
        if ref.startswith(("http:", "https:", "//", "data:")):
            continue
        if ref.startswith("/api/") or "'" in ref or "+" in ref:  # built at runtime by inline scripts
            continue
        if not (root / ref.lstrip("/")).exists():
            errors.append("index.html references a missing file: " + ref)
    for banned in ("Live Casino", "Sportsbook", "Sports Betting"):
        if banned.lower() in html.lower():
            errors.append("index.html contains a banned tab/label: " + banned)

# --- V12 art pack: every path listed in assets/v12/manifest.json (and the derived files) exists ---
v12 = root / "assets" / "v12"
if v12.is_dir():
    try:
        for rel in json.loads(text(v12 / "manifest.json")):
            if not (v12 / rel).is_file():
                errors.append("assets/v12 manifest entry missing: " + rel)
    except (OSError, ValueError) as e:
        errors.append(f"assets/v12/manifest.json: {e}")
    for rel in ("symbols/topaz.webp", "chips/gold.webp", "art.js", "art.css", "NOTICE.md"):
        if not (v12 / rel).is_file():
            errors.append("assets/v12 missing " + rel)

# --- manifest: valid JSON, compliant description, icons exist ---
if (root / "manifest.webmanifest").is_file():
    try:
        m = json.loads(text(root / "manifest.webmanifest"))
        desc = m.get("description", "").lower()
        if "no cash value" not in desc or "18+" not in desc:
            errors.append("manifest description must state virtual coins / no cash value / 18+")
        for icon in m.get("icons", []):
            if not (root / icon["src"].lstrip("/")).is_file():
                errors.append("manifest icon missing: " + icon["src"])
        if not any("maskable" in i.get("purpose", "") for i in m.get("icons", [])):
            errors.append("manifest has no maskable icon")
    except (ValueError, KeyError) as e:
        errors.append("manifest.webmanifest: " + str(e))

# --- service worker must never cache API or auth ---
if (root / "sw.js").is_file():
    sw = text(root / "sw.js")
    for needle in ('"/api/"', "Authorization", '"GET"'):
        if needle not in sw:
            errors.append("sw.js lost a safety guard: " + needle)

# --- Flask serves every root script the page loads (ALLOWED_STATIC + routes) ---
if (root / "server/app.py").is_file():
    app_src = text(root / "server/app.py")
    for name in ("app.js", "casino.js", "settings.js", "sw.js"):
        if f'"{name}"' not in app_src:
            errors.append(f"server/app.py does not serve {name}")

# --- i18n: catalogs parse, carry every English key and placeholder, and the embedded English is current ---
if all((root / f"i18n/{c}.json").is_file() for c in ("en", "es", "pt-BR", "de")):
    try:
        cats = {c: json.loads(text(root / f"i18n/{c}.json")) for c in ("en", "es", "pt-BR", "de")}
        ph = lambda v: sorted(re.findall(r"\{[A-Za-z0-9_]+\}", json.dumps(v, ensure_ascii=False)))
        for c in ("es", "pt-BR", "de"):
            missing = [k for k in cats["en"] if k not in cats[c]]
            if missing:
                errors.append(f"i18n/{c}.json is missing {len(missing)} keys, e.g. {missing[0]}")
            miss_srv = [k for k in cats["en"]["server"] if k not in cats[c].get("server", {})]
            if miss_srv:
                errors.append(f"i18n/{c}.json server section is missing {len(miss_srv)} entries")
        for needle in ("legal.simulated", "legal.coins_no_value", "age.yes"):
            for c in cats:
                if not str(cats[c].get(needle, "")).strip():
                    errors.append(f"i18n/{c}.json: {needle} is empty")
        r = subprocess.run([sys.executable, str(root / "tools/i18n_build.py"), "--check"], capture_output=True, text=True)
        if r.returncode:
            errors.append("i18n-en.js is stale: run python3 tools/i18n_build.py")
        notes.append(f"i18n: {len(cats['en']) - 1} strings + {len(cats['en']['server'])} server messages x 4 locales")
    except (ValueError, KeyError) as e:
        errors.append("i18n catalogs: " + str(e))
if (root / "sw.js").is_file() and "/i18n/" not in text(root / "sw.js"):
    errors.append("sw.js does not cache the i18n catalogs")
if (root / "index.html").is_file() and "i18n-en.js" not in text(root / "index.html"):
    errors.append("index.html does not load i18n-en.js / i18n.js")

# --- Three.js imports must use the pinned jsDelivr +esm build (one shared instance) ---
for p in sorted((root / "assets").rglob("*.js")):
    src = "\n".join(l for l in text(p).splitlines() if not l.lstrip().startswith("//"))
    for m in re.finditer(r"""from\s+["'](three(?:/[^"']*)?)["']""", src):
        errors.append(f"{p}: bare '{m.group(1)}' import (use the jsDelivr +esm URL)")

# --- no committed secrets (pattern scan of text files; read-only) ---
secret = re.compile(r"(sk_live_[0-9A-Za-z]{10,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|AKIA[0-9A-Z]{16})")
for p in list(root.glob("*.js")) + list((root / "server").rglob("*.py")) + [root / "index.html"]:
    if p.is_file() and secret.search(text(p)):
        errors.append(f"{p}: looks like a committed secret")

print("\n".join(notes))
print("\n".join(errors) if errors else "Static release checks passed")
sys.exit(bool(errors))
