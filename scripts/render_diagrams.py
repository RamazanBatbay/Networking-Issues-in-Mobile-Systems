import base64
import html
import json
import os
import re
import subprocess
import tempfile

# Diagrams embedded in the M1 report: output SVG name -> source .mermaid name in docs/diagrams.
# The class diagram is too wide for one A4 page, so it is rendered as two figures, split at the
# "%% WEB SERVICE BACKEND TIER" / "%% CROSS-TIER BOUNDARY" comments of class_diagram.mermaid.
DIAGRAMS = {
    "use_case": "use_case",
    "class_diagram_client": "class_diagram",
    "class_diagram_service": "class_diagram",
    "erd": "erd",
    "architecture_overview": "architecture_overview",
}

SERVICE_MARKER = "    %% WEB SERVICE BACKEND TIER"
CROSS_TIER_MARKER = "    %% CROSS-TIER BOUNDARY"

MERMAID_CDN = "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"

MERMAID_CONFIG = {
    "startOnLoad": False,
    "theme": "base",
    "flowchart": {"curve": "basis", "wrappingWidth": 400},
    "themeVariables": {
        "fontFamily": "Segoe UI, Helvetica, Arial, sans-serif",
        "fontSize": "14px",
        "primaryColor": "#eff6ff",
        "primaryBorderColor": "#1e3a8a",
        "primaryTextColor": "#0f172a",
        "lineColor": "#334155",
        "secondaryColor": "#f8fafc",
        "tertiaryColor": "#f1f5f9",
        "clusterBkg": "#f8fafc",
        "clusterBorder": "#94a3b8",
    },
}


def find_browser():
    chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
    edge_path = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    return chrome_path if os.path.exists(chrome_path) else edge_path


def render_sources(sources):
    """Render {name: mermaid_source} in headless Chrome; returns {name: {"svg"|"error": str}}."""
    page = f"""<!DOCTYPE html>
<html><head><meta charset="UTF-8"><script src="{MERMAID_CDN}"></script></head>
<body><div id="out"></div>
<script>
const sources = {json.dumps(sources)};
mermaid.initialize({json.dumps(MERMAID_CONFIG)});
(async () => {{
    const out = {{}};
    for (const [name, src] of Object.entries(sources)) {{
        try {{
            const {{ svg }} = await mermaid.render("fig-" + name.replace(/_/g, "-"), src);
            out[name] = {{ svg }};
        }} catch (e) {{
            out[name] = {{ error: String(e && e.message || e) }};
        }}
    }}
    const json = JSON.stringify(out);
    document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(json)));
}})();
</script></body></html>"""

    with tempfile.TemporaryDirectory() as tmp:
        page_path = os.path.join(tmp, "render.html")
        with open(page_path, "w", encoding="utf-8") as f:
            f.write(page)
        cmd = [
            find_browser(),
            "--headless=new",
            "--disable-gpu",
            "--virtual-time-budget=20000",
            "--dump-dom",
            f"file:///{page_path.replace(os.sep, '/')}",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")

    match = re.search(r'<div id="out">([^<]+)</div>', res.stdout)
    if not match:
        raise SystemExit(f"ERROR: Mermaid rendering produced no output. stderr: {res.stderr[-2000:]}")
    return json.loads(base64.b64decode(html.unescape(match.group(1))).decode("utf-8"))


def load_source(diagrams_dir, name, source):
    with open(os.path.join(diagrams_dir, f"{source}.mermaid"), encoding="utf-8") as f:
        text = f.read()
    if name == "class_diagram_client":
        return text[:text.index(SERVICE_MARKER)]
    if name == "class_diagram_service":
        return "classDiagram\n" + text[text.index(SERVICE_MARKER):text.index(CROSS_TIER_MARKER)]
    return text


def clean_svg(svg):
    """Drop the empty / ';'-prefixed inline styles Mermaid emits (flagged by HTML/CSS linters)."""
    svg = re.sub(r'\sstyle="[;\s]*"', "", svg)
    return re.sub(r'style="[;\s]+', 'style="', svg)


def main():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    diagrams_dir = os.path.join(base_dir, "docs", "diagrams")

    sources = {name: load_source(diagrams_dir, name, source) for name, source in DIAGRAMS.items()}
    results = render_sources(sources)

    failed = False
    for name in DIAGRAMS:
        result = results.get(name, {"error": "missing"})
        if "error" in result:
            print(f"ERROR: {name}.mermaid failed to render: {result['error']}")
            failed = True
            continue
        svg_path = os.path.join(diagrams_dir, f"{name}.svg")
        with open(svg_path, "w", encoding="utf-8") as f:
            f.write(clean_svg(result["svg"]))
        print(f"Rendered {svg_path}")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
