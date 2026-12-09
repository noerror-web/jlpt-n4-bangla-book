// Content QA: counts, duplicates, missing answers, furigana coverage, structural gaps.
import fs from 'node:fs';
import path from 'node:path';
import { syllabus } from '../book/data/syllabus.js';
import { enrichDays } from '../book/lib/enrich.mjs';
import { VOCAB_EXTRA } from '../book/data/expand-vocab.js';

const ROOT = path.resolve('.');
const DATA = path.join(ROOT, 'book/data');
const errors = [];
const warn = [];
const stats = {};

const KANJI_RE = /[\u4E00-\u9FFF\u3005]/;
const KANJI_RUN = /[\u4E00-\u9FFF\u3005]+/g;
const READING_RE = /^[\u3040-\u309F\u30A0-\u30FFー・]+$/;

function checkFurigana(text, where) {
  if (!text) return;
  // every kanji run must be followed by a bracketed kana reading
  const cleaned = text.replace(/[\u4E00-\u9FFF\u3005]+\[([^\]]+)\]/g, (m, r) => {
    if (!READING_RE.test(r)) errors.push(`${where}: reading “${r}” is not kana in “${m}”`);
    return "";
  });
  if (KANJI_RE.test(cleaned)) {
    const bad = cleaned.match(KANJI_RUN);
    errors.push(`${where}: kanji without furigana: ${bad ? bad.join("・") : "?"} in “${text.slice(0, 60)}”`);
  }
}

// Walk every string so a simplified-Chinese character cannot hide in Bangla prose.
function walkStrings(v, where) {
  if (typeof v === "string") {
    const m = v.match(CN_LEAK);
    if (m) errors.push(`${where}: simplified-Chinese “${m[0]}” in “${v.slice(0, 40)}”`);
    const d = v.match(/[\u0900-\u0963\u0966-\u097F]/);
    if (d) errors.push(`${where}: Devanagari “${d[0]}” in “${v.slice(0, 40)}”`);
    // a Bengali numeral inside a Japanese-only string (no Bengali letters) is a typesetting slip
    if (/[\u3040-\u30FA]/.test(v) && /[\u09E6-\u09EF]/.test(v) && !/[\u0985-\u09B9]/.test(v))
      errors.push(`${where}: Bengali numeral inside Japanese text “${v.slice(0, 40)}”`);
  } else if (Array.isArray(v)) {
    v.forEach((x) => walkStrings(x, where));
  } else if (v && typeof v === "object") {
    for (const k of Object.keys(v)) walkStrings(v[k], where);
  }
}

const files = fs.readdirSync(DATA).filter((f) => /^d\d+\.js$/.test(f)).sort();
const raw = [];
for (const f of files) raw.push((await import(path.join(DATA, f))).default);
raw.sort((a, b) => a.no - b.no);
const days = enrichDays(raw);

// Simplified-Chinese characters that never belong in Japanese or Bangla text
const CN_LEAK = /[这那个们吗说汉语时们]/;

const byNo = new Map(days.map((d) => [d.no, d]));
const expectedDays = syllabus.map((s) => s.d);
const missingDays = expectedDays.filter((n) => !byNo.has(n));
if (missingDays.length) warn.push(`days not written yet: ${missingDays.join(", ")}`);

const allKanji = [];
const allWords = [];
const allGram = [];
// Totals cover every day, including the review/special days the checks below skip.
for (const d of days) {
  for (const k of d.kanji || []) allKanji.push(k.k);
  for (const w of d.vocab || []) allWords.push(w);
  for (const g of d.grammar || []) allGram.push({ id: g.id, p: g.p });
}
let quizCount = 0;
let readingQ = 0;
let clozeQ = 0;
let orderQ = 0;

function checkExpansion(d) {
  const qOk = (q, where) => {
    if (!q.s || !q.o || q.o.length !== 4) errors.push(`${where}: needs 4 options`);
    if (typeof q.a !== "number" || q.a < 0 || q.a > 3) errors.push(`${where}: bad answer index`);
    if (!q.e || q.e.length < 8) errors.push(`${where}: missing Bangla explanation`);
    for (const o of q.o || []) checkFurigana(o, where);
    checkFurigana(q.s, where);
  };
  for (const p of d.readings || []) {
    if (!p.title || !p.jp) errors.push(`day ${d.no}: reading passage missing title/body`);
    checkFurigana(String(p.jp).replace(/\n/g, " "), `day ${d.no} passage ${p.title || ""}`);
    if (!p.qs?.length) errors.push(`day ${d.no}: reading passage has no questions`);
    p.qs?.forEach((q, i) => qOk(q, `day ${d.no} reading q${i + 1}`));
    readingQ += p.qs?.length || 0;
  }
  for (const p of d.cloze || []) {
    if (!p.title || !p.jp) errors.push(`day ${d.no}: cloze passage missing title/body`);
    checkFurigana(String(p.jp).replace(/\n/g, " "), `day ${d.no} cloze ${p.title || ""}`);
    if (!p.qs?.length) errors.push(`day ${d.no}: cloze passage has no questions`);
    p.qs?.forEach((q, i) => qOk(q, `day ${d.no} cloze q${i + 1}`));
    clozeQ += p.qs?.length || 0;
  }
  for (const [i, q] of (d.order || []).entries()) {
    qOk(q, `day ${d.no} order q${i + 1}`);
    if (!q.star) errors.push(`day ${d.no} order q${i + 1}: not a ★ ordering item`);
    orderQ++;
  }
}

// Every expansion block must target a day that actually has a vocab array; keys
// pointing at review/special days are silently dropped by the merge.
{
  const withVocab = new Set(days.filter((d) => Array.isArray(d.vocab)).map((d) => String(d.no)));
  const dead = Object.keys(VOCAB_EXTRA).filter((k) => !withVocab.has(k));
  if (dead.length) errors.push(`expand-vocab: blocks for days without vocab are never merged: ${dead.join(", ")}`);
}

for (const d of days) {
  const sy = syllabus.find((s) => s.d === d.no);
  if (!sy) { errors.push(`day ${d.no}: not in syllabus`); continue; }
  walkStrings(d, `day ${d.no}`);
  if (!d.theme || !d.jp || !d.goal) errors.push(`day ${d.no}: missing theme/jp/goal`);

  // checklist: plain strings only (a nested array means a vocab row was misplaced)
  if (!Array.isArray(d.checklist) || !d.checklist.length) errors.push(`day ${d.no}: missing checklist`);
  (d.checklist || []).forEach((c, i) => {
    if (typeof c !== "string") {
      errors.push(`day ${d.no}: checklist[${i}] is not a string: ${JSON.stringify(c)}`);
      return;
    }
    if (!/[\u0980-\u09FF]/.test(c) && !/[\u3040-\u30FF\u4E00-\u9FFF]/.test(c))
      errors.push(`day ${d.no}: checklist[${i}] has no readable text: ${c}`);
    if (!sy.review && /^\s*[\{\[]/.test(c)) errors.push(`day ${d.no}: checklist[${i}] still has a template: ${c}`);
  });
  // the generated kanji/vocab bullets must match the merged allocation
  const bn = (s) => Number(String(s).replace(/[০-৯]/g, (x) => "০১২৩৪৫৬৭৮৯".indexOf(x)));
  const ck = d.checklist || [];
  if (!d.special && d.kanji?.length && typeof ck[0] === "string" && /কাঞ্জি/.test(ck[0]) && !/[{]/.test(ck[0])) {
    const listed = (ck[0].match(/[\u4E00-\u9FFF\u3005]/g) || []).join("");
    const real = d.kanji.map((k) => k.k).join("");
    if (listed !== real) errors.push(`day ${d.no}: checklist kanji ${listed} != merged ${real}`);
  }
  if (!d.special && d.vocab?.length && typeof ck[1] === "string" && /শব্দ/.test(ck[1])) {
    const n = ck[1].match(/^[০-৯]+/);
    if (!n || bn(n[0]) !== d.vocab.length)
      errors.push(`day ${d.no}: checklist vocab count ${n ? bn(n[0]) : "?"} != merged ${d.vocab.length}`);
  }

  if (sy.review) {
    if (!d.review) errors.push(`day ${d.no}: expected review day`);
    continue;
  }
  if (d.special) continue;

  // kanji
  const ks = d.kanji || [];
  if (ks.length < 4 || ks.length > 5) errors.push(`day ${d.no}: ${ks.length} kanji (need 4-5)`);
  const expected = sy.kanji || [];
  const got = ks.map((k) => k.k);
  if (expected.join("") !== got.join(""))
    errors.push(`day ${d.no}: kanji ${got.join("")} != syllabus ${expected.join("")}`);
  for (const k of ks) {
    if (!k.on || !k.kun || !k.bn) errors.push(`day ${d.no}: kanji ${k.k} missing reading/meaning`);
    if (!k.words || k.words.length < 2) errors.push(`day ${d.no}: kanji ${k.k} needs 2 words`);
    for (const [w, r, bn] of k.words || []) {
      if (!w || !r || !bn) errors.push(`day ${d.no}: kanji ${k.k} word incomplete`);
    }
  }

  // vocab
  const vs = d.vocab || [];
  if (vs.length < 15 || vs.length > 26) errors.push(`day ${d.no}: ${vs.length} vocab (need 15-26)`);
  for (const [w, r, bn, pos] of vs) {
    if (!w || !r || !bn || !pos) errors.push(`day ${d.no}: vocab row incomplete: ${w}`);
    if (KANJI_RE.test(w) && !READING_RE.test(r)) errors.push(`day ${d.no}: vocab reading not kana: ${w} ${r}`);
  }

  // grammar
  const gs = d.grammar || [];
  if (gs.length < 2 || gs.length > 4) errors.push(`day ${d.no}: ${gs.length} grammar (need 2-4)`);
  for (const g of gs) {
    if (!g.id || !g.p || !g.st || !g.bn) errors.push(`day ${d.no}: grammar ${g.id || "?"} missing fields`);
    if (!g.ex || g.ex.length !== 3) errors.push(`day ${d.no}: grammar ${g.p} needs exactly 3 examples`);
    if (!g.nu) warn.push(`day ${d.no}: grammar ${g.p} has no nuance line`);
    if (!g.tr) warn.push(`day ${d.no}: grammar ${g.p} has no trap line`);
    for (const [a, b] of g.ex || []) {
      checkFurigana(a, `day ${d.no} grammar ${g.p}`);
      if (!b || !/[\u0980-\u09FF]/.test(b)) errors.push(`day ${d.no}: grammar ${g.p} example lacks Bangla translation: ${a}`);
    }
  }

  // trap box
  if (!d.trap || !d.trap.rows || d.trap.rows.length < 2) errors.push(`day ${d.no}: trap box needs >= 2 rows`);
  for (const [x, o, why] of d.trap?.rows || []) {
    checkFurigana(x, `day ${d.no} trap wrong`);
    checkFurigana(o, `day ${d.no} trap right`);
    if (!why) errors.push(`day ${d.no}: trap row missing reason`);
  }

  // quiz
  const qs = d.quiz || [];
  if (qs.length < 5 || qs.length > 10) errors.push(`day ${d.no}: ${qs.length} quiz items (need 5-10)`);
  qs.forEach((q, i) => {
    if (!q.s || !q.o || q.o.length !== 4) errors.push(`day ${d.no} q${i + 1}: needs 4 options`);
    if (typeof q.a !== "number" || q.a < 0 || q.a > 3) errors.push(`day ${d.no} q${i + 1}: bad answer index`);
    if (!q.e || q.e.length < 8) errors.push(`day ${d.no} q${i + 1}: missing Bangla explanation`);
    // quiz stems and options intentionally carry no ruby: the options are the answer
    quizCount++;
  });

  checkExpansion(d);
}

// Reading passages, 文章の文法 cloze and ★ ordering also run on review/special
// days, which the main pass skips, so they are checked and counted here.
for (const d of days) {
  const sy = syllabus.find((s) => s.d === d.no);
  if (sy && !sy.review && !d.special) continue;
  checkExpansion(d);
}

// duplicates
const dup = (arr) => arr.filter((x, i) => arr.indexOf(x) !== i);
const dupK = [...new Set(dup(allKanji))];
const dupW = [...new Set(dup(allWords))];
const dupG = [...new Set(dup(allGram.map((g) => g.p)))];
if (dupK.length) errors.push(`duplicate kanji across days: ${dupK.join(" ")}`);
if (dupW.length) warn.push(`duplicate vocab words: ${dupW.slice(0, 20).join(", ")}`);
if (dupG.length) errors.push(`duplicate grammar patterns: ${dupG.join(", ")}`);
const dupId = [...new Set(dup(allGram.map((g) => g.id)))];
if (dupId.length) errors.push(`duplicate grammar ids: ${dupId.join(", ")}`);

// MCQ numbering: every printed question number must match the answer key row-for-row
const htmlPath = path.join(ROOT, "book/out/book.html");
if (fs.existsSync(htmlPath)) {
  const h = fs.readFileSync(htmlPath, "utf8");
  const bnToInt = (s) => Number([...s].map((c) => "০১২৩৪৫৬৭৮৯".indexOf(c)).join(""));
  const starts = [...h.matchAll(/<section class="daystart" id="day-(\d+)"/g)].map((m) => ({ no: +m[1], i: m.index }));
  const ansAt = h.indexOf('id="answers"');
  const printed = new Map();
  for (const s of starts) {
    if (s.i > ansAt) break;
    const next = starts.find((x) => x.i > s.i);
    printed.set(s.no, [...h.slice(s.i, next ? next.i : ansAt).matchAll(/class="qno">([^<]+)</g)].map((m) => m[1]));
  }
  const keyed = [...h.slice(ansAt).matchAll(/<div class="ans-day"><h4>দিন ([০-৯]+)[^<]*<\/h4>/g)].map((m) => ({ no: bnToInt(m[1]), i: m.index }));
  const ak = h.slice(ansAt);
  let compared = 0;
  keyed.forEach((b, k) => {
    const seg = ak.slice(b.i, k + 1 < keyed.length ? keyed[k + 1].i : ak.length);
    const rows = [...seg.matchAll(/class="q">([^<]+)</g)].map((m) => m[1]);
    const page = printed.get(b.no) || [];
    compared++;
    if (rows.join(",") !== page.join(","))
      errors.push(`day ${b.no}: answer-key numbers [${rows.join(",")}] != printed [${page.join(",")}]`);
  });
  for (const [no, qs] of printed) if (qs.length && !keyed.some((b) => b.no === no)) errors.push(`day ${no}: ${qs.length} printed questions with no answer-key block`);
  stats.numbering_days = compared;
}

// Listening audio must exist for every Day 48/50 script and be a real MP3 stream.
{
  const mock = days.find((d) => d.no === 50)?.mock;
  const want = [
    ...Array.from({ length: 5 }, (_, i) => `day48-script${i + 1}.mp3`),
    ...Array.from({ length: mock?.scripts?.length || 0 }, (_, i) => `day50-script${String(i + 1).padStart(2, "0")}.mp3`),
  ];
  for (const f of want) {
    const p = path.join("audio", f);
    if (!fs.existsSync(p)) { errors.push(`audio: missing ${p} (run tools/generate_audio.py)`); continue; }
    const b = fs.readFileSync(p);
    if (b.length < 10_000 || b[0] !== 0xff || (b[1] & 0xe0) !== 0xe0)
      errors.push(`audio: ${p} is not a usable MP3 (${b.length} bytes)`);
  }
  stats.audio = want.length;
}

// Rendered output must not show raw furigana markup such as 何時[なんじ].
{
  const p = path.join("book/out/book.html");
  if (!fs.existsSync(p)) warn.push("book/out/book.html not built; unparsed-furigana gate skipped");
  else {
    const html = fs.readFileSync(p, "utf8");
    const left = html.match(/[0-9０-９,，\u4e00-\u9fff々]+\[[ぁ-ゖァ-ヶー]+\]/g) || [];
    for (const m of [...new Set(left)]) errors.push(`html: unparsed furigana markup “${m}” in book/out/book.html`);
    stats.bracket_leaks = left.length;

    // Progressive furigana must not leak the answer of a reading question.
    const quoted = [...html.matchAll(/「([^」]{0,20})」の(?:正しい)?読み方/g)].filter((m) => m[1].includes('class="rb"')).map((m) => m[0]);
    for (const m of [...new Set(quoted)]) errors.push(`html: reading question shows furigana on its target word: ${m}`);
    stats.reading_leaks = quoted.length;

    // Furigana must still be printed somewhere: a build with every kanji known
    // would mean the progressive set is wrong.
    stats.ruby_groups = (html.match(/class="rb"/g) || []).length;
    if (stats.ruby_groups === 0) errors.push("html: no furigana rendered at all");
  }
}

stats.kanji = allKanji.length;
stats.vocab = allWords.length;
stats.grammar = allGram.length;
stats.quiz = quizCount;
stats.reading_q = readingQ;
stats.cloze_q = clozeQ;
stats.order_q = orderQ;
stats.days = days.length;

console.log(JSON.stringify({ stats, errors: errors.length, warnings: warn.length }, null, 0));
if (errors.length) console.log(errors.slice(0, 40).join("\n"));
if (warn.length) console.log("WARN:\n" + warn.slice(0, 15).join("\n"));
process.exit(errors.length ? 1 : 0);
