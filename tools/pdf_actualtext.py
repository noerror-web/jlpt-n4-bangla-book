"""Give every drawn line a real text layer through marked-content ActualText.

WeasyPrint writes one CMap entry per glyph, keyed on the first cluster it met,
so Bangla clusters that span several glyphs (conjuncts such as র্থ, two-part
vowel signs such as ো) lose their text or receive their neighbour's: the page
looks right but copy-paste and search come out scrambled.

PDF has the answer for exactly this case: mark the glyphs with the text they
stand for. PDF 32000-1 §14.6.1 says a reader replaces the marked content with
/ActualText when it extracts or searches text. Readers that ignore the property
(the operators are plain marked content) keep the old behaviour, so this can
only add information.

Import this module before writing the PDF; it wraps
``weasyprint.draw.text.draw_first_line``.
"""

import weasyprint.draw.text as _text

_original = _text.draw_first_line
_applied = False


def _actual_text(text):
    """PDF text string holding ``text`` as UTF-16BE with a BOM."""
    encoded = text.encode('utf-16-be', 'replace').hex().upper()
    return f'<FEFF{encoded}>'.encode()


def _draw_first_line(stream, textbox, text_overflow, block_ellipsis, matrix):
    text = textbox.text
    if not text or not text.strip():
        return _original(
            stream, textbox, text_overflow, block_ellipsis, matrix)

    start = len(stream.stream)
    emojis = _original(
        stream, textbox, text_overflow, block_ellipsis, matrix)
    if len(stream.stream) == start:
        return emojis

    begin = b'/Span << /ActualText ' + _actual_text(text) + b' >> BDC'
    stream.stream[start:start] = [begin]
    stream.stream.append(b'EMC')
    return emojis


def apply():
    global _applied
    if _applied:
        return
    _text.draw_first_line = _draw_first_line
    _applied = True


apply()
