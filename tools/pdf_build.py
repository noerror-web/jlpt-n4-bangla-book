"""Build a print PDF from HTML with WeasyPrint and report layout facts.

Usage: python3 tools/pdf_build.py <html> <out.pdf> [--json report.json]
Prints a JSON summary: page count, anchors with page numbers, and boxes that
overflow the printable area (a proxy for clipped content).
"""
import json
import os
import sys
import zlib

import argparse

from weasyprint import HTML

PAGE_W = 176 * 96 / 25.4
PAGE_H = 250 * 96 / 25.4

# overflow probe uses trim size; with bleed the boxes sit inside the same trim,
# just offset by the bleed, so keep the check relative to the page itself

# 3mm bleed on every edge: artwork may run to the bleed, text keeps the old margins
BLEED_MM = 3


def walk(box, out, depth=0):
    out.append(box)
    for child in getattr(box, "children", []):
        walk(child, out, depth + 1)


def set_print_boxes(pdf_path, bleed):
    """Check the trim and bleed boxes, and set them if WeasyPrint left them out."""
    if not bleed:
        return {"trimbox": "not set (no bleed)"}

    import pikepdf

    pt = 72 / 25.4
    changed = False
    with pikepdf.open(pdf_path, allow_overwriting_input=True) as pdf:
        for page in pdf.pages:
            width = float(page.MediaBox[2]) - float(page.MediaBox[0])
            height = float(page.MediaBox[3]) - float(page.MediaBox[1])
            want_trim = [round(bleed * pt, 4), round(bleed * pt, 4),
                         round(width - bleed * pt, 4),
                         round(height - bleed * pt, 4)]
            trim = [round(float(v), 4) for v in page.TrimBox] \
                if "/TrimBox" in page else None
            if trim != want_trim:
                page.TrimBox = want_trim
                changed = True
            if "/BleedBox" not in page:
                page.BleedBox = list(page.MediaBox)
                changed = True
        if changed:
            pdf.save(pdf_path)
    return {"trim_mm": [176, 250], "bleed_mm": bleed, "boxes_set": changed}


def strip_bengali_tounicode(pdf_path):
    """Drop the Bangla font CMaps once every line carries /ActualText.

    WeasyPrint's per-glyph map is wrong for Bangla clusters, and a reader that
    honours /ActualText still appends it to the text it extracts, so words come
    out doubled ("অর্থর্থ"). With the map gone the marked content is the only
    text a reader can take, which is exactly the source string.
    """
    import pikepdf

    stripped = 0
    with pikepdf.open(pdf_path, allow_overwriting_input=True) as pdf:
        for page in pdf.pages:
            fonts = page.get("/Resources", {}).get("/Font")
            if not fonts:
                continue
            for font in fonts.values():
                if "Bengali" not in str(font.get("/BaseFont")):
                    continue
                if "/ToUnicode" in font:
                    del font["/ToUnicode"]
                    stripped += 1
        if stripped:
            pdf.save(pdf_path)
    return stripped


def to_cmyk(pdf_path):
    """Re-encode every 8-bit DeviceRGB raster image in ``pdf_path`` as CMYK."""
    import io

    import pikepdf
    from PIL import Image

    converted = skipped = 0
    with pikepdf.open(pdf_path, allow_overwriting_input=True) as pdf:
        done = set()
        for page in pdf.pages:
            xobjects = page.get("/Resources", {}).get("/XObject")
            if not xobjects:
                continue
            for image in xobjects.values():
                if str(image.get("/Subtype")) != "/Image":
                    continue
                if str(image.get("/ColorSpace")) != "/DeviceRGB":
                    continue
                if image.objgen in done:
                    continue
                done.add(image.objgen)
                if (
                    int(image.get("/BitsPerComponent", 8)) != 8
                    or "/Decode" in image
                    or "/ImageMask" in image
                ):
                    skipped += 1
                    continue
                width, height = int(image.Width), int(image.Height)
                raw = image.read_bytes()
                if len(raw) != width * height * 3:
                    skipped += 1
                    continue
                rgb = Image.frombytes("RGB", (width, height), raw)
                image.write(
                    zlib.compress(rgb.convert("CMYK").tobytes(), 9),
                    filter=pikepdf.Name("/FlateDecode"),
                )
                image.ColorSpace = pikepdf.Name("/DeviceCMYK")
                converted += 1
        if converted:
            pdf.save(pdf_path, linearize=False)
    return {"images_cmyk": converted, "images_skipped": skipped,
            "vector": "left RGB for the press RIP"}


def main():
    global PAGE_W, PAGE_H
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("pdf")
    ap.add_argument("--json", dest="report_json")
    ap.add_argument("--bleed", type=float, default=BLEED_MM, help="bleed in mm on every edge")
    ap.add_argument("--crop-marks", action="store_true", help="draw crop marks outside the trim (implemented via pikepdf overlay)")
    ap.add_argument("--cmyk", action="store_true", help="convert raster images to CMYK (requires pikepdf)")
    ap.add_argument(
        "--full-fonts",
        action="store_true",
        help="embed complete fonts instead of subsets (larger PDF, and WeasyPrint "
        "can only map glyphs the font reaches from its Unicode cmap, which drops "
        "conjunct glyphs such as Bengali র্থ)",
    )
    ap.add_argument(
        "--actual-text",
        action="store_true",
        help="wrap each drawn line in marked content with /ActualText, so copy and "
        "search read the source text instead of WeasyPrint's per-glyph mapping "
        "(required for Bangla conjuncts and vowel signs)",
    )
    args = ap.parse_args()
    if args.actual_text:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import pdf_actualtext  # noqa: F401
    html_path, pdf_path = args.html, args.pdf
    report_path = args.report_json
    bleed = args.bleed
    PAGE_W = (176 + 2 * bleed) * 96 / 25.4
    PAGE_H = (250 + 2 * bleed) * 96 / 25.4

    if bleed:
        import weasyprint as _wp
        # The stylesheet owns trim size and margins; bleed only extends the
        # sheet, and WeasyPrint then sets MediaBox and TrimBox from it.
        doc = HTML(filename=html_path, base_url=os.path.dirname(os.path.abspath(html_path))).render(
            stylesheets=[_wp.CSS(string=f"@page {{ bleed: {bleed}mm; }}")])
    else:
        doc = HTML(filename=html_path, base_url=os.path.dirname(os.path.abspath(html_path))).render()
    doc.write_pdf(pdf_path, full_fonts=args.full_fonts)

    print_info = set_print_boxes(pdf_path, bleed)
    if args.actual_text:
        print_info["glyph_maps_dropped"] = strip_bengali_tounicode(pdf_path)
    if args.crop_marks and bleed:
        import pikepdf

        b = bleed * 72 / 25.4  # trim sits b points inside the sheet
        gap = 0.5
        arm = b - gap  # marks run from the sheet edge to just short of the trim
        corners = [
            (b, b, -1, 0), (b, b, 0, -1),
            (b + 176 * 72 / 25.4, b, 1, 0), (b + 176 * 72 / 25.4, b, 0, -1),
            (b, b + 250 * 72 / 25.4, -1, 0), (b, b + 250 * 72 / 25.4, 0, 1),
            (b + 176 * 72 / 25.4, b + 250 * 72 / 25.4, 1, 0),
            (b + 176 * 72 / 25.4, b + 250 * 72 / 25.4, 0, 1),
        ]
        paths = " ".join(
            f"{x:.3f} {y:.3f} m {x + dx * arm:.3f} {y + dy * arm:.3f} l S"
            for x, y, dx, dy in corners)
        with pikepdf.open(pdf_path, allow_overwriting_input=True) as pdf:
            for page in pdf.pages:
                page.contents_add(
                    pikepdf.Stream(pdf, f"q 0.25 w 0 G {paths} Q".encode()))
            pdf.save(pdf_path)
        print_info["crop_marks_pt"] = round(arm, 2)

    if args.cmyk:
        try:
            import pikepdf
        except ImportError:
            print(json.dumps({"cmyk": "skipped: pikepdf not installed"}))
        else:
            print(json.dumps({"cmyk": to_cmyk(pdf_path)}))

    anchors = {}
    overflow = []
    fills = []
    for i, page in enumerate(doc.pages, start=1):
        for name in (getattr(page, "anchors", None) or {}):
            anchors.setdefault(name, i)
        boxes = []
        walk(page._page_box, boxes)
        chars = 0
        bottom = 0.0
        for b in boxes:
            if type(b).__name__ == "MarginBox":
                continue
            try:
                y2 = b.position_y + b.margin_height()
                x2 = b.position_x + b.margin_width()
            except Exception:
                continue
            if b.element_tag == "html":
                continue
            chars += len((getattr(b, "text", "") or "").strip())
            bottom = max(bottom, y2)
            if y2 > PAGE_H + 0.5 or x2 > PAGE_W + 0.5:
                text = getattr(b, "text", "") or ""
                overflow.append(
                    {
                        "page": i,
                        "tag": b.element_tag,
                        "y": round(y2, 1),
                        "x": round(x2, 1),
                        "text": text.strip()[:80],
                    }
                )
        fills.append({"page": i, "chars": chars, "fill": round(bottom / PAGE_H, 3)})

    # Pages whose body stops well above the foot: either a section start or a
    # short continuation that spilled a few lines onto its own page.
    thin = [f for f in fills if f["fill"] < 0.55 and f["chars"] > 0]

    summary = {
        "pages": len(doc.pages),
        "anchor_count": len(anchors),
        "anchors": anchors,
        "overflow": overflow[:40],
        "overflow_count": len(overflow),
        "thin_pages": thin[:60],
        "thin_count": len(thin),
        "print": print_info,
    }
    if report_path:
        with open(report_path, "w") as fh:
            json.dump(summary, fh, ensure_ascii=False, indent=1)
    print(
        json.dumps(
            {k: v for k, v in summary.items() if k not in ("anchors", "thin_pages")},
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
