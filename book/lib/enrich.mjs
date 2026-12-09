// Single place where the day modules are merged with the expansion data:
//   kanji  → data/n4kanji.js (canonical N4 allocation)
//   vocab  → data/expand-vocab.js
//   grammar→ data/expand-grammar.js
//   reading/cloze/★ → data/expand-exam.js
//   mock            → data/expand-mock.js
// Both book/render.mjs and qa/check_content.mjs consume the result, so the book
// and its QA always see the same content.
import { KANJI_BY_DAY } from '../data/n4kanji.js';
import { VOCAB_EXTRA, PAIRS } from '../data/expand-vocab.js';
import { GRAMMAR_EXTRA } from '../data/expand-grammar.js';
import { READINGS, ORDER, CLOZE } from '../data/expand-exam.js';
import { LISTENING_SCRIPTS } from '../data/expand-mock.js';

const kanjiCards = (no) =>
  (KANJI_BY_DAY[no] || []).map((e) => ({
    k: e[0],
    lvl: 'N4',
    on: e[1],
    kun: e[2],
    bn: e[3],
    words: e.slice(4).map((w) => w.split('|')),
  }));

export const PAIR_TABLE = PAIRS;

const bnDigits = (n) => String(n).replace(/\d/g, (c) => '০১২৩৪৫৬৭৮৯'[+c]);

// The day modules were written against the v1 kanji/vocab allocation, so their
// checklist bullets hold stale characters and word counts. Rewrite the two
// generated bullets (kanji list, vocab count) from the merged data on every run.
export function syncChecklist(day) {
  const c = day.checklist;
  if (!Array.isArray(c)) return c;
  const ks = (day.kanji || []).map((k) => k.k);
  const nv = (day.vocab || []).length;
  const out = c.slice();

  if (ks.length && typeof out[0] === 'string' && /কাঞ্জি/.test(out[0]) && !/\{k\}/.test(out[0])) {
    const list = ks.join('・');
    const num = bnDigits(ks.length);
    const m = out[0].match(/^(.*?)(:\s*|\s*[（(])([\u4E00-\u9FFF・]+)\s*[）)]?\s*$/);
    if (m) {
      const paren = !m[2].includes(':');
      const head = m[1].replace(/[০-৯]+/, num);
      out[0] = `${head}${paren ? ' (' : ': '}${list}${paren ? ')' : ''}`;
    }
  }
  if (nv && typeof out[1] === 'string' && /শব্দ/.test(out[1]) && /^[০-৯]+/.test(out[1])) {
    out[1] = out[1].replace(/^[০-৯]+/, bnDigits(nv));
  }
  return out;
}

export function enrichDay(d) {
  const no = d.no;
  const out = { ...d };
  if (KANJI_BY_DAY[no]) out.kanji = kanjiCards(no);
  if (d.vocab) out.vocab = [...d.vocab, ...(VOCAB_EXTRA[no] || [])];
  if (d.grammar && GRAMMAR_EXTRA[no]) out.grammar = [...d.grammar, ...GRAMMAR_EXTRA[no]];
  const readings = [...(d.passage ? [d.passage] : []), ...(READINGS[no] || [])];
  if (readings.length) out.readings = readings;
  if (CLOZE[no]) out.cloze = CLOZE[no];
  if (ORDER[no]) out.order = ORDER[no];
  if (no === 44) out.pairs = PAIRS;
  if (no === 50) {
    out.mock = { ...(d.mock || {}), scripts: LISTENING_SCRIPTS };
  }
  if (!d.special) out.checklist = syncChecklist(out);
  return out;
}

export function enrichDays(days) {
  const out = days.map(enrichDay);
  let n = 0;
  for (const d of out)
    for (const g of d.grammar || []) g.id = `G${String(++n).padStart(3, '0')}`;
  return out;
}
