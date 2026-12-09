# 50 Days to Master JLPT N4 — Bangla Edition

By **MD Mominur Islam**. A complete, print-ready self-study textbook for Bangla
speakers who have passed JLPT N5 and are working towards JLPT N4: 50 study
days, full furigana, and every non-listening exam format with a printable mock.

**Download:** [50-Days-to-Master-JLPT-N4-Bangla-Edition-B5-v2.1.pdf](https://github.com/noerror-web/jlpt-n4-bangla-book/releases/latest)
(the latest release also carries the HTML edition and the listening audio).

## What is inside

| Item | Count |
| --- | --- |
| Study days (45 lessons + 5 review/mock days) | 50 |
| Core N4 kanji, 4 per study day, with stroke-order SVG | 180 |
| Vocabulary entries (deduplicated) | 929 |
| Transitive / intransitive verb pairs | 32 |
| Grammar patterns, one card each | 135 |
| Quiz questions (mini-quiz + review) | 268 |
| Reading passages (questions) | 15 (49) |
| ★ sentence-ordering items | 20 |
| Cloze items | 20 |
| Listening scripts with generated MP3 | 15 |

Furigana is progressive. The 103 JLPT N5 kanji are assumed known from Day 1;
after that each study day adds its four kanji to the learner's set
(`knownKanji(d)` = N5 + days 1…d). A reading is printed only when the word
still contains a kanji the reader has not met yet, so the book gradually stops
annotating what has been taught. Kanji-box example words and the vocabulary
tables always keep their readings, and a word quoted in a 「…」の読み question is
never annotated — that would give the answer away. Readings live in the sources
as `漢字[かんじ]`; `book/lib/html.mjs` converts them to ruby HTML at render time
and fills in any bare kanji word from the book's own word list.

## Layout

- B5 trim (**176 × 250 mm**) with 3 mm bleed band, TrimBox set, corner marks.
- Text layer written per line as `ActualText`, so Bangla copy/search works in
  Acrobat and Preview.
- Grammar cards use `break-inside: avoid` (`.gcard`) so no card splits across a
  page break; `.gram` no longer overrides it.

## Build

Requires Node 20+, Python 3.10+ with `pypdf`, `weasyprint` and the fonts in
`node_modules/@fontsource`.

```bash
npm install
npm run build                 # renders book/out/book.html
python3 tools/pdf_build.py    # HTML -> book/out/book.pdf (bleed, TrimBox, CMYK)
```

Listening audio (Day 48 traps and Day 50 mock scripts), rendered with
`edge-tts` (`ja-JP-NanamiNeural` / `ja-JP-KeitaNeural`):

```bash
pip install edge-tts
python3 tools/generate_audio.py           # writes audio/*.mp3
python3 tools/generate_audio.py --force   # re-render everything
```

## QA

All three checks must pass with zero errors before a release:

```bash
npm run qa                        # content: counts, duplicates, furigana, numbering, audio
python3 qa/check_text_layer.py    # Bangla words extractable from the PDF
python3 qa/verify_final.py        # layout: overflow, thin pages, page count
```

`npm run qa` also fails on a checklist bullet that is not a plain string, on a
kanji/vocab checklist line that disagrees with the rendered day, and on an
`expand-vocab.js` block keyed to a day without a vocab array (such a block would
never be merged).

## Repository layout

```
book/data/       day sources (d01–d50), kanji allocation, vocab/grammar/exam/mock expansions
book/lib/        enrich.mjs (merge layer) and html.mjs (ruby, tables, quiz blocks)
book/styles/     print.css (B5 print stylesheet)
book/assets/     kanji stroke-order SVGs
book/out/        build output: book.html, book.pdf
audio/           generated listening MP3s for Day 48 and Day 50
qa/              content, text-layer and final-layout checks
tools/           PDF assembly, kanji SVG generator, audio generator
```

## License

Text and audio are for personal study use. Kanji stroke data follows the
respective open kanji data sources listed in `book/assets/kanji/`.
