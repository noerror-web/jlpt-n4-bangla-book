"""Check that the PDF's text layer carries the book's Bangla words.

Copy-paste and search only work when the PDF maps the glyphs WeasyPrint drew
back to the original characters. That mapping is produced per font, so a
missing or reordered cluster shows up as a mangled word in the extracted text.

Usage: .venv/bin/python qa/check_text_layer.py [book/out/book.pdf] [--sample 400]
Exit status 0 when at least --min-coverage of the sampled words are found.
"""
import argparse
import collections
import html as htmllib
import random
import re
import sys

BANGLA = re.compile(r"[\u0980-\u09FF]")
WORD = re.compile(r"[\u0980-\u09FF\u200c\u200d]+")


def pdf_text(path):
    import pymupdf

    doc = pymupdf.open(path)
    return "\n".join(page.get_text() for page in doc)


def html_words(path):
    src = open(path, encoding="utf-8").read()
    src = re.sub(r"<style.*?</style>|<script.*?</script>", " ", src, flags=re.S)
    text = htmllib.unescape(re.sub(r"<[^>]+>", " ", src))
    words = [w for w in WORD.findall(text) if len(w) >= 3]
    return collections.Counter(words)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf", nargs="?", default="book/out/book.pdf")
    ap.add_argument("--html", default="book/out/book.html")
    ap.add_argument("--sample", type=int, default=400)
    ap.add_argument("--min-coverage", type=float, default=0.9)
    args = ap.parse_args()

    counts = html_words(args.html)
    text = pdf_text(args.pdf)
    flat = re.sub(r"\s+", "", text)

    words = list(counts)
    random.Random(7).shuffle(words)
    sample = words[: args.sample]
    found = [w for w in sample if w in text or w in flat]
    missing = [w for w in sample if w not in found]

    # character-level sanity: every Bangla codepoint used in the book should
    # appear in the PDF text layer too (a missing one means an unmapped glyph)
    html_chars = collections.Counter(c for w in words for c in w)
    pdf_chars = set(text)
    lost = [c for c in html_chars if c not in pdf_chars]

    coverage = len(found) / len(sample) if sample else 1.0
    print(f"pdf            {args.pdf}")
    print(f"bangla words   {len(words)} distinct in html")
    print(f"sampled        {len(sample)}")
    print(f"found verbatim {len(found)}  ({coverage:.1%})")
    print(f"chars missing  {len(lost)} {''.join(sorted(lost)[:20])}")
    print("examples missing:", ", ".join(missing[:12]))
    ok = coverage >= args.min_coverage and not lost
    print("TEXT LAYER", "OK" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
