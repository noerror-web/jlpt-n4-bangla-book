// Small HTML helpers: furigana markup, escaping, block rendering.
import fs from "node:fs";
import path from "node:path";

import { N5_KANJI, KANJI_BY_DAY } from "../data/n4kanji.js";

const KANJI = "\\u4E00-\\u9FFF\\u3005\\u3006\\u30F6";
// Ruby base may start with a number so that 50円[ごじゅうえん] reads as one group.
const BASE = `0-9０-９,，${KANJI}`;
const IS_KANJI = /[\u4E00-\u9FFF\u3005]/;
const RUBY_SRC = `([${BASE}]+)\\[([^\\]]+)\\]`;
const rubyRe = () => new RegExp(RUBY_SRC, "g");
const KANA_RE = /^[\u3040-\u309F]+$/;

export const esc = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const ALWAYS = Symbol("always-ruby");

let currentKnown = null;
/** Kanji the reader knows at this point of the book; null shows every reading. */
export const setKnown = (set) => (currentKnown = set);
export const getKnown = () => currentKnown;

let lexicon = null;
/** Word → reading pairs harvested from the book's own annotated data. */
export function buildLexicon(dir = "book/data") {
  const lex = new Map();
  const add = (w, r) => {
    if (!w || !r || w.length > 12 || lex.has(w)) return;
    if (!IS_KANJI.test(w) || !KANA_RE.test(r)) return;
    lex.set(w, r);
  };
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
  } catch {
    return lex;
  }
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of text.matchAll(/([\u4E00-\u9FFF\u3005][\u4E00-\u9FFF\u3005\u3040-\u309F]*)\[([\u3040-\u309F]+)\]/g))
      add(m[1], m[2]);
    for (const m of text.matchAll(/\[\s*"([^"]+)"\s*,\s*"([\u3040-\u309F]+)"\s*,/g)) add(m[1], m[2]);
    for (const m of text.matchAll(/"([^"|]+)\|([\u3040-\u309F]+)\|/g)) add(m[1], m[2]);
  }
  const byFirst = new Map();
  for (const w of [...lex.keys()].sort((a, b) => b.length - a.length)) {
    const c = w[0];
    if (!byFirst.has(c)) byFirst.set(c, []);
    byFirst.get(c).push(w);
  }
  return { lex, byFirst };
}

function lex() {
  if (!lexicon) lexicon = buildLexicon();
  return lexicon;
}

/** Split a word against its reading: 使い方/つかいかた → 使[つか]い方[かた] */
function alignWord(word, reading) {
  let out = "";
  let ri = 0;
  for (let i = 0; i < word.length; i++) {
    const c = word[i];
    if (!IS_KANJI.test(c)) {
      if (reading[ri] !== c) return null;
      out += c;
      ri++;
      continue;
    }
    let j = i;
    while (j < word.length && IS_KANJI.test(word[j])) j++;
    const run = word.slice(i, j);
    const nextKana = word[j];
    const end = nextKana ? reading.indexOf(nextKana, ri) : reading.length;
    if (end < 0) return null;
    const read = reading.slice(ri, end);
    if (!read) return null;
    out += `${run}[${read}]`;
    ri = end;
    i = j - 1;
  }
  return ri === reading.length ? out : null;
}

const annotated = new Map();
/** Add furigana to bare kanji words using the book's own readings. */
function annotateRaw(text = "") {
  const s = String(text);
  if (!IS_KANJI.test(s)) return s;
  if (annotated.has(s)) return annotated.get(s);
  const { lex: words, byFirst } = lex();
  let out = "";
  let i = 0;
  while (i < s.length) {
    const candidates = byFirst.get(s[i]);
    let hit = null;
    if (candidates) {
      for (const w of candidates) {
        if (!s.startsWith(w, i)) continue;
        const a = alignWord(w, words.get(w));
        if (a) {
          hit = { html: a, len: w.length };
          break;
        }
      }
    }
    if (hit) {
      // The delimiter keeps a free-standing kanji just before the word out of
      // the ruby base: 使役 + 受身[うけみ], not 役受身[うけみ].
      out += `\u0001${hit.html}`;
      i += hit.len;
    } else {
      out += s[i];
      i++;
    }
  }
  annotated.set(s, out);
  return out;
}

/** Same as the internal pass, without the ruby-boundary delimiters. */
export const annotate = (text = "") => annotateRaw(text).replace(/\u0001/g, "");

function needsRuby(base, known) {
  if (known === ALWAYS || known == null) return true;
  for (const c of base) if (IS_KANJI.test(c) && !known.has(c)) return true;
  return false;
}

function rubySpan(base, read, known) {
  return needsRuby(base, known)
    ? `<span class="rb"><span class="rt">${esc(read)}</span><span class="base">${esc(base)}</span></span>`
    : esc(base);
}


/** Marked text → HTML, dropping readings the reader already knows. */
function renderMarked(text, known) {
  let out = "";
  let last = 0;
  let m;
  const re = rubyRe();
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index));
    out += rubySpan(m[1], m[2], known);
    last = m.index + m[0].length;
  }
  out += esc(text.slice(last));
  return out.replace(/\u0001/g, "");
}

/**
 * 学校[がっこう] → ruby span, unless the reader already knows 学校.
 * Bare kanji words are annotated from the book's lexicon first, so a plain
 * 「この店は…」 still gets 店[みせ] when 店 is not yet learned.
 */
export function jp(text = "", known = currentKnown) {
  if (text == null) return "";
  const k = known === undefined ? currentKnown : known;
  let out = "";
  let last = 0;
  let m;
  const src = String(text);
  const re = rubyRe();
  while ((m = re.exec(src))) {
    out += renderMarked(annotateRaw(src.slice(last, m.index)), k);
    out += rubySpan(m[1], m[2], k);
    last = m.index + m[0].length;
  }
  out += renderMarked(annotateRaw(src.slice(last)), k);
  return out;
}

/** Like jp(), but leaves existing HTML tags alone: used for raw block markup. */
export function rubyHtml(html = "", known = currentKnown) {
  const k = known === undefined ? currentKnown : known;
  return String(html).replace(rubyRe(), (_, base, read) => rubySpan(base, read, k));
}

/** Plain Japanese with kana only (no ruby needed). */
export const jpRaw = (text = "") => esc(text);

export function kanjiLeft(text = "") {
  const re = new RegExp(`[${KANJI}]`, "g");
  return (String(text).match(re) || []).length;
}

export const bnNum = (n) =>
  String(n).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[+d]);

export function kataToHira(s = "") {
  return s.replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

// Vocabulary is stored in dictionary form; the book prints verbs in ます form.
const MASU_GODAN = { う: "います", く: "きます", ぐ: "ぎます", す: "します", つ: "ちます", ぬ: "にます", ぶ: "びます", む: "みます", る: "ります" };
const I_ROW = "いきしちにひみりぎじびぴ";
const E_ROW = "えけせてねへめれげぜでべぺ";
// Honorific verbs that do not follow the regular る rule.
const SPECIAL_MASU = {
  くださる: "くださいます",
  くださいます: "くださいます",
  なさる: "なさいます",
  いらっしゃる: "いらっしゃいます",
  おっしゃる: "おっしゃいます",
  ござる: "ございます",
};
// Godan verbs that end in いる/える and so look ichidan.
const GODAN_RU = new Set(
  "帰る 入る 走る 切る 知る 要る 減る 滑る 蹴る 参る 限る 握る 焦る 散る 混じる 交じる 湿る 照る 練る 捻る 喋る 陥る 遮る 甦る 覆る 作る 混じる 蔑る 陥る 捩る".split(" ")
);

/** Dictionary form (word, kana reading) → ます form. Non-verbs and odd endings pass through. */
export function masu(word, reading) {
  const w = String(word ?? "");
  const r = kataToHira(String(reading ?? ""));
  if (!/^[\u3040-\u309F]+$/.test(r)) return [w, String(reading ?? "")];
  if (w.endsWith("する")) return [w.slice(0, -2) + "します", r.slice(0, -2) + "します"];
  if (SPECIAL_MASU[w]) return [SPECIAL_MASU[w], SPECIAL_MASU[r] || r];
  if (w.endsWith("来る")) return [w.slice(0, -1) + "ます", (r.endsWith("くる") ? r.slice(0, -2) + "きます" : r.slice(0, -1) + "ます")];
  if (w.endsWith("くる")) return [w.slice(0, -2) + "きます", r.slice(0, -2) + "きます"];
  const last = r.slice(-1);
  const prev = r.slice(-2, -1);
  if (last === "る" && (I_ROW.includes(prev) || E_ROW.includes(prev))) {
    if (GODAN_RU.has(w)) return [w.slice(0, -1) + "ります", r.slice(0, -1) + "ります"];
    return [w.slice(0, -1) + "ます", r.slice(0, -1) + "ます"];
  }
  if (MASU_GODAN[last]) return [w.slice(0, -1) + MASU_GODAN[last], r.slice(0, -1) + MASU_GODAN[last]];
  return [w, String(reading ?? "")];
}

/** A vocab row [word, reading, bangla, pos] with verbs printed in ます form. */
export const masuRow = ([w, r, bn, pos]) => {
  if (pos !== "v") return [w, r, bn, pos];
  const [mw, mr] = masu(w, r);
  return [mw, mr, bn, pos];
};

/** Quiz stem: a word quoted for its reading is shown without furigana. */
export function stemHtml(text = "", known = currentKnown) {
  const m = /「([^」]+)」の(?:正しい)?読/.exec(String(text));
  if (!m) return jp(text, known);
  const quoted = `「${m[1]}」`;
  const i = text.indexOf(quoted);
  const plain = m[1].replace(rubyRe(), "$1");
  return jp(text.slice(0, i), known) + `「${esc(plain)}」` + jp(text.slice(i + quoted.length), known);
}

export function quizBlock(items, startNo = 1) {
  return items
    .map((q, i) => {
      const opts = q.o
        .map((o, j) => `<span><span class="mk">${["①", "②", "③", "④"][j]}</span>${jp(o)}</span>`)
        .join("");
      const stem = stemHtml(q.s);
      return `<div class="qitem"><div class="qhead"><span class="qno">${bnNum(startNo + i)}</span><div class="qstem">${q.s.includes("[") ? `<span class="jp">${stem}</span>` : stem}</div></div><div class="qopts">${opts}</div></div>`;
    })
    .join("");
}

export function vocabTable(rows) {
  const POS = { n: "বিশেষ্য", v: "ক্রিয়া", i: "বিশেষণ (i)", na: "বিশেষণ (na)", adv: "ক্রিয়াবিশেষণ", exp: "ভাবপ্রকাশ", c: "সংযোজক" };
  const body = rows
    .map(masuRow)
    .map(
      ([w, r, bn, pos]) =>
        `<tr><td class="word">${w}</td><td><span class="read">${r}</span><span class="pos">${POS[pos] || pos || ""}</span></td><td>${bn}</td></tr>`
    )
    .join("");
  return `<table class="vocab"><thead><tr><th style="width:34%">শব্দ (কাঞ্জি/কানা)</th><th style="width:26%">পাঠ (読み) ও পদ</th><th style="width:40%">অর্থ</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function sechead(num, ttl, sub = "") {
  return `<div class="sechead"><span class="num">${bnNum(num)}</span><span class="ttl">${ttl}</span>${sub ? `<span class="sub">${sub}</span>` : ""}</div>`;
}

export { N5_KANJI, KANJI_BY_DAY };
