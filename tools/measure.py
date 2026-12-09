"""Print vertical extent of top-level elements per page (layout debugging)."""
import sys
from weasyprint import HTML

doc = HTML(filename=sys.argv[1], base_url=".").render()
scale = 25.4 / 96
for i, page in enumerate(doc.pages, 1):
    rows = []
    def walk(b):
        el = getattr(b, "element", None)
        cls = el.get("class") if el is not None and hasattr(el, "get") else None
        if cls in ("dayopen", "kanji-grid", "vocab", "gram", "trap", "quiz", "kbox", "vbox", "gbox"):
            rows.append((cls, round(b.position_y * scale, 1), round((b.position_y + b.margin_height()) * scale, 1)))
        for c in getattr(b, "children", []):
            walk(c)
    walk(page._page_box)
    seen = []
    for r in rows:
        if not seen or seen[-1][0] != r[0] or seen[-1][2] != r[2]:
            seen.append(r)
    print(i, seen[:14])
