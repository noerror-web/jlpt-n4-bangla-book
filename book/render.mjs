// Book renderer: data → single HTML → WeasyPrint PDF (two passes for TOC/index page numbers).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { syllabus } from './data/syllabus.js';
import { esc, jp, rubyHtml, bnNum, quizBlock, vocabTable, masuRow, sechead, kataToHira, setKnown, stemHtml } from './lib/html.mjs';
import { knownKanji } from './data/n4kanji.js';
import { front } from './data/front.js';
import { figures } from './lib/figures.mjs';
import { enrichDays } from './lib/enrich.mjs';

const ROOT = path.resolve('.');
const OUT = path.join(ROOT, 'book/out');
const DATA = path.join(ROOT, 'book/data');
const SAMPLE = process.env.SAMPLE === '1';
const PAGES_PER_TOC = 3;

const strokeCount = JSON.parse(fs.readFileSync(path.join(ROOT, 'book/assets/kanji/stroke-count.json'), 'utf8'));

const DATA_MODULES = [];
async function preload() {
  // ESM is async-only, so day modules are loaded up front, then read synchronously.
  const files = fs.readdirSync(DATA).filter((f) => /^d\d+\.js$/.test(f)).sort();
  for (const f of files) {
    const mod = await import(new URL(`./data/${f}`, import.meta.url));
    if (mod?.default) DATA_MODULES.push(mod.default);
  }
}
// Deterministic option rotation so the correct answer is not always ①.
function rot(q, dayNo, i) {
  const n = q.o.length;
  const k = ((dayNo * 2 + i) % n - q.a + n) % n;
  if (!k) return q;
  return { ...q, o: q.o.slice(k).concat(q.o.slice(0, k)), a: (q.a - k + n) % n };
}

let STATS = { kanji: 0, vocab: 0, grammar: 0 };
const fillBook = (s) =>
  String(s)
    .replace(/\{k\}/g, bnNum(STATS.kanji))
    .replace(/\{v\}/g, bnNum(STATS.vocab))
    .replace(/\{g\}/g, bnNum(STATS.grammar));

function bookStats(days) {
  return {
    kanji: days.reduce((n, d) => n + (d.kanji || []).length, 0),
    vocab: days.reduce((n, d) => n + (d.vocab || []).length, 0),
    grammar: days.reduce((n, d) => n + (d.grammar || []).length, 0),
  };
}

function loadDays() {
  const days = enrichDays(DATA_MODULES.slice().sort((a, b) => a.no - b.no)).map((d) => ({
    ...d,
    quiz: (d.quiz || []).map((q, i) => rot(q, d.no, i)),
    order: (d.order || []).map((q, i) => rot(q, d.no + 5, i)),
    readings: (d.readings || []).map((p, k) => ({
      ...p,
      qs: (p.qs || []).map((q, i) => rot(q, d.no + k + 1, i)),
    })),
    cloze: (d.cloze || []).map((p, k) => ({
      ...p,
      qs: (p.qs || []).map((q, i) => rot(q, d.no + k + 7, i)),
    })),
    mock: d.mock
      ? {
          ...d.mock,
          sections: (d.mock.sections || []).map((s, si) => ({
            ...s,
            items: (s.items || []).map((q, i) => rot(q, d.no + si * 3 + 2, i)),
          })),
        }
      : d.mock,
  }));
  let n = 0;
  for (const d of days) for (const g of d.grammar || []) g.id = `G${String(++n).padStart(3, "0")}`;
  return days;
}

const kanjiSvg = (ch) => {
  const f = path.join(ROOT, 'book/assets/kanji', `${ch}.svg`);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace('<svg ', '<svg class="kvg" ') : '';
};

// Inline clock icon: never rely on an emoji font (⏱ prints as a filled circle).
const clockIcon = () =>
  `<svg class="clock" viewBox="0 0 16 16" width="9" height="9" aria-hidden="true">` +
  `<circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.5"/>` +
  `<path d="M8 4.6V8l2.6 1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;

/* ---------------- components ---------------- */
function coverPage() {
  return `
<section class="cover">
  <svg class="cover-bg" viewBox="0 0 176 250" preserveAspectRatio="none">
    <defs>
      <pattern id="sg" width="72" height="36" patternUnits="userSpaceOnUse">
        <g fill="none" stroke="#7f93d4" stroke-width="0.55" opacity="0.10">
          <circle cx="36" cy="36" r="33"/><circle cx="36" cy="36" r="24"/><circle cx="36" cy="36" r="15"/>
          <circle cx="0" cy="36" r="33"/><circle cx="0" cy="36" r="24"/><circle cx="0" cy="36" r="15"/>
          <circle cx="72" cy="36" r="33"/><circle cx="72" cy="36" r="24"/><circle cx="72" cy="36" r="15"/>
          <circle cx="18" cy="0" r="33"/><circle cx="18" cy="0" r="24"/>
          <circle cx="54" cy="0" r="33"/><circle cx="54" cy="0" r="24"/>
        </g>
      </pattern>
      <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0" stop-color="#1b2a5c"/><stop offset="0.55" stop-color="#15214a"/><stop offset="1" stop-color="#0e1734"/>
      </linearGradient>
    </defs>
    <rect width="176" height="250" fill="url(#bg)"/>
    <rect width="176" height="250" fill="url(#sg)"/>
    <circle cx="150" cy="34" r="52" fill="none" stroke="#c9a45c" stroke-width="0.7" opacity="0.55"/>
    <circle cx="150" cy="34" r="46" fill="none" stroke="#c9a45c" stroke-width="0.35" opacity="0.35"/>
    <path d="M0 196 L176 158" stroke="#c9a45c" stroke-width="0.5" opacity="0.4"/>
    <path d="M0 204 L176 166" stroke="#c9a45c" stroke-width="0.25" opacity="0.3"/>
  </svg>
  <div class="cv-inner">
    <div class="cv-kicker">JLPT N4 · SELF-STUDY · BANGLA EDITION</div>
    <div class="cv-jp">50日で合格！</div>
    <div class="cv-title">৫০ দিনে<br><span>JLPT N4</span> আয়ত্ত</div>
    <div class="cv-sub">বাংলা ভাষাভাষী শিক্ষার্থীদের জন্য<br>সম্পূর্ণ স্ব-অধ্যয়ন গাইড</div>
    <div class="cv-badge"><span>N4</span></div>
    <div class="cv-feats">
      <div><b>${bnNum(STATS.kanji)}</b><span>কাঞ্জি</span></div>
      <div><b>${bnNum(STATS.vocab)}</b><span>শব্দ</span></div>
      <div><b>${bnNum(STATS.grammar)}</b><span>ব্যাকরণ</span></div>
      <div><b>৫০</b><span>দিন</span></div>
    </div>
    <div class="cv-author">লেখক<br><span>MD Mominur Islam</span></div>
  </div>
  <style>
    .cv-inner{position:absolute;left:18mm;right:19mm;top:0;height:250mm;color:#fff;font-family:"Noto Sans Bengali","NSB Latin";}
    .cv-kicker{position:absolute;top:24mm;font-family:"NSB Latin";font-size:7.4pt;letter-spacing:.26em;color:#b9c4e2}
    .cv-jp{position:absolute;top:36mm;font-family:"Noto Sans JP";font-size:12pt;color:#c9a45c;letter-spacing:.14em}
    .cv-title{position:absolute;top:50mm;width:142mm;font-size:34pt;font-weight:800;line-height:1.32;letter-spacing:-.015em}
    .cv-title span{color:#f0c977}
    .cv-sub{position:absolute;top:112mm;font-size:11pt;line-height:1.7;color:#dfe5f5}
    .cv-badge{position:absolute;right:0;top:158mm;width:34mm;height:34mm;border:1.6pt solid #c9a45c;border-radius:2mm;transform:rotate(-6deg);display:flex;align-items:center;justify-content:center}
    .cv-badge span{font-family:"NSB Latin";font-size:23pt;font-weight:700;color:#f0c977;letter-spacing:.04em}
    .cv-feats{position:absolute;left:0;right:0;top:196mm;display:flex;gap:5mm}
    .cv-feats div{border-top:0.8pt solid rgba(201,164,92,.6);padding-top:2.4mm;flex:1}
    .cv-feats b{display:block;font-family:"NSB Latin";font-size:15pt;color:#f0c977}
    .cv-feats span{font-size:8.2pt;color:#cdd6ec}
    .cv-author{position:absolute;left:0;bottom:10mm;font-size:8.4pt;color:#aeb9d4;letter-spacing:.04em}
    .cv-author span{font-family:"NSB Latin";font-size:12pt;color:#fff;letter-spacing:.06em;font-weight:600}
  </style>
</section>`;
}

function titlePage() {
  return `
<section class="fm pagebreak" style="text-align:center;padding-top:40mm">
  <div style="font-family:'Noto Sans JP';font-size:11pt;color:#a8823c;letter-spacing:.2em">50日で合格！</div>
  <h1 style="font-size:30pt;line-height:1.3;margin-top:8mm;color:#16233f">৫০ দিনে<br>JLPT N4 আয়ত্ত</h1>
  <div style="font-size:11pt;color:#4a5470;margin-top:6mm">বাংলা ভাষাভাষী শিক্ষার্থীদের জন্য সম্পূর্ণ প্রস্তুতি গাইড</div>
  <div style="margin:14mm auto 0;width:40mm;height:0.8pt;background:#c9a45c"></div>
  <div style="margin-top:12mm;font-size:9pt;color:#6b7385">লেখক</div>
  <div style="font-family:'NSB Latin';font-size:15pt;font-weight:700;color:#16233f;letter-spacing:.05em;margin-top:2mm">MD MOMINUR ISLAM</div>
  <div style="margin-top:46mm;font-size:8.6pt;color:#8a90a0">প্রথম প্রকাশ · ২০২৬</div>
</section>`;
}

function tocPage(anchors) {
  const pnum = (id) => (anchors[id] ? bnNum(anchors[id]) : "—");
  const dataByNo = new Map(DATA_MODULES.map((d) => [d.no, d]));
  const fixed = syllabus.map((s) => {
    const d = dataByNo.get(s.d);
    return d ? { ...s, bn: d.theme, jp: d.jp } : s;
  });
  const rows = fixed
    .map((s) => {
      const cls = s.review ? "" : "";
      return `<div class="toc-row" style="${s.review ? "background:#fbf6ee" : ""}"><span class="n">${bnNum(s.d)}</span><span class="t">${cls}${s.bn}</span><span class="j">${s.jp}</span><span class="p">${pnum("day-" + s.d)}</span></div>`;
    })
    .join("");
  return `
<section class="pagebreak" id="toc" style="page:no Folio">
  <div style="text-align:center;margin-bottom:6mm">
    <div style="font-family:'NSB Latin';font-size:7.4pt;letter-spacing:.28em;color:#a83446">CONTENTS</div>
    <h1 style="font-size:22pt;color:#16233f;margin-top:2mm">সূচিপত্র</h1>
  </div>
  <div class="toc-part">প্রথম অংশ · দিন ১–১০</div>
  ${fixed.slice(0, 10).map((s) => row(s, anchors)).join("")}
  <div class="toc-part">দ্বিতীয় অংশ · দিন ১১–২০</div>
  ${fixed.slice(10, 20).map((s) => row(s, anchors)).join("")}
  <div class="toc-part">তৃতীয় অংশ · দিন ২১–৩০</div>
  ${fixed.slice(20, 30).map((s) => row(s, anchors)).join("")}
  <div class="toc-part">চতুর্থ অংশ · দিন ৩১–৪০</div>
  ${fixed.slice(30, 40).map((s) => row(s, anchors)).join("")}
  <div class="toc-part">পঞ্চম অংশ · দিন ৪১–৫০</div>
  ${fixed.slice(40, 50).map((s) => row(s, anchors)).join("")}
  ${tocLine("বিশেষ অনুশীলনী (পরীক্ষার ধরন)", "特別問題集", pnum("pack"))}
  <div class="toc-part">পরিশিষ্ট</div>
  ${tocLine("উত্তরপত্র ও ব্যাখ্যা", "解答と解説", pnum("answers"))}
  ${tocLine("কুইক-রেফারেন্স চার্ট", "早見表", pnum("cheat"))}
  ${tocLine("শ্রবণ পরীক্ষার স্ক্রিপ্ট", "聴解スクリプト", pnum("scripts"))}
  ${tocLine("ব্যাকরণ সূচি", "文法索引", pnum("gindex"))}
  ${tocLine("কাঞ্জি সূচি", "漢字索引", pnum("kindex"))}
  ${tocLine("শব্দ সূচি", "語彙索引", pnum("vindex"))}
</section>`;
}

const row = (s, anchors) =>
  `<div class="toc-row" style="${s.review ? "background:#fbf6ee" : ""}"><span class="n">${bnNum(s.d)}</span><span class="t">${s.bn}</span><span class="j">${s.jp}</span><span class="p">${anchors["day-" + s.d] ? bnNum(anchors["day-" + s.d]) : "—"}</span></div>`;
const tocLine = (t, j, p) => `<div class="toc-row"><span class="n"></span><span class="t">${t}</span><span class="j">${j}</span><span class="p">${p}</span></div>`;

/* ---------------- day pieces ---------------- */
function kanjiCard(k) {
  const strokes = strokeCount[k.k] || "?";
  const words = k.words
    .map(([w, r, bn]) => `<div><span class="w">${w}</span> <span class="r">${r}</span> — ${bn}</div>`)
    .join("");
  return `<td><div class="kcell">${kanjiSvg(k.k)}<div class="kinfo">
    <div class="khead"><span class="ch">${k.k}</span><span class="st">${bnNum(strokes)} স্ট্রোক</span><span class="klvl">${k.lvl || "N4"}</span></div>
    <div class="kread"><span class="lab">অন</span> ${k.on || "—"} &nbsp; <span class="lab">কুন</span> ${k.kun || "—"}</div>
    <div class="kmean">${k.bn}</div>
    <div class="kwords">${words}</div>
  </div></div></td>`;
}

function kanjiBox(day) {
  const cards = day.kanji.map(kanjiCard);
  const rows = [];
  for (let i = 0; i < cards.length; i += 2) {
    if (i + 1 < cards.length) rows.push(`<tr>${cards[i]}${cards[i + 1]}</tr>`);
    else rows.push(`<tr>${cards[i].replace("<td>", '<td colspan="2" class="wide">')}</tr>`);
  }
  return `<div class="kbox">${sechead(1, "কাঞ্জি বক্স", `${bnNum(day.kanji.length)}টি নতুন কাঞ্জি`)}<table class="kanji-grid">${rows.join("")}</table></div>`;
}

function grammarBlock(g) {
  const ex = g.ex
    .map(([a, b]) => `<li><div class="jp">${jp(a)}</div><div class="bn">${b}</div></li>`)
    .join("");
  return `<div class="gram gcard" id="g-${g.id}">
  <div class="gram-head"><div class="id">${g.id} · JLPT N4</div><div class="pt">${esc(g.p)}</div></div>
  <div class="gram-body">
    <div class="struct"><span class="lab">গঠন</span>${jp(g.st)}</div>
    <div class="gexp">${rubyHtml(g.bn)}</div>
    ${g.nu ? `<div class="gexp nu"><b style="color:#a83446">সূক্ষ্ম পার্থক্য:</b> ${rubyHtml(g.nu)}</div>` : ""}
    <ul class="exlist">${ex}</ul>
    ${g.tr ? `<div class="gtrap"><b>পরীক্ষার ফাঁদ:</b> ${rubyHtml(g.tr)}</div>` : ""}
  </div></div>`;
}

function trapBox(t) {
  const rows = t.rows
    .map(([x, o, why]) => `<tr><td class="x">${jp(x)}</td><td class="o">${jp(o)}</td><td class="why">${jp(why)}</td></tr>`)
    .join("");
  return `<div class="trap"><div class="trap-h">JLPT Trap Alert<span class="en">বাংলাভাষীদের সাধারণ ভুল</span></div>
  <div class="trap-b">
    <p>${t.intro}</p>
    <table class="trap-table"><thead><tr><th style="width:27%">ভুল ব্যবহার</th><th style="width:30%">সঠিক রূপ</th><th>কারণ</th></tr></thead><tbody>${rows}</tbody></table>
    ${t.compare ? `<div class="cmp"><span class="pair">${t.compare.pair}</span><br>${t.compare.note}</div>` : ""}
  </div></div>`;
}

function quizSection(day, startNo = 1, secNo = 5) {
  return `<div class="quiz">${sechead(secNo, "দিনের মিনি-কুইজ", `${bnNum(day.quiz.length)}টি প্রশ্ন · সময় ৮ মিনিট`)}
  <div class="qinstr">নিচের প্রতিটি প্রশ্নে সবচেয়ে উপযুক্ত উত্তরটি বেছে নিন। উত্তর ও ব্যাখ্যা বইয়ের শেষে “উত্তরপত্র” অংশে।</div>
  ${quizBlock(day.quiz, startNo)}</div>`;
}

/* ---- expansion blocks: reading, cloze, ★ ordering, pairs ---- */
const readingCount = (day) => (day.readings || []).reduce((n, p) => n + (p.qs || []).length, 0);
const clozeCount = (day) => (day.cloze || []).reduce((n, p) => n + (p.qs || []).length, 0);
const orderCount = (day) => (day.order || []).length;

function readingBoxes(day, startNo = 1, secNo = 4) {
  let n = startNo;
  return (day.readings || [])
    .map((p, k) => {
      const html = `<div class="pbox pbox-read">${sechead(
        secNo,
        "পাঠ-বোঝা (読解)",
        `${k === 0 ? "প্যাসেজ" : "অতিরিক্ত প্যাসেজ"} · ${bnNum((p.qs || []).length)}টি প্রশ্ন`
      )}${passageBlock(p, n)}</div>`;
      n += (p.qs || []).length;
      return html;
    })
    .join("");
}

function clozeBoxes(day, startNo = 1, secNo = 5) {
  let n = startNo;
  return (day.cloze || [])
    .map((p) => {
      const html = `<div class="pbox pbox-cloze">${sechead(
        secNo,
        "文章の文法 (cloze)",
        `${bnNum((p.qs || []).length)}টি শূন্যস্থান`
      )}${passageBlock(p, n)}</div>`;
      n += (p.qs || []).length;
      return html;
    })
    .join("");
}

function orderBox(day, startNo = 1, secNo = 6, label = "বাক্য সাজানো (★ · 文の組み立て)") {
  return `<div class="pbox">${sechead(secNo, label, `${bnNum(day.order.length)}টি প্রশ্ন`)}
    <div class="quiz orderbox">
    <div class="qinstr">চারটি অংশ সঠিক ক্রমে সাজালে বাক্যটি সম্পূর্ণ হয়। ★ চিহ্নিত ঘরে যে অংশটি বসবে, সেটিই উত্তর।</div>
    ${quizBlock(day.order, startNo)}</div></div>`;
}

function pairsTable(pairs) {
  const rows = pairs
    .map(
      ([i, ir, ib, t, tr, tb]) =>
        `<tr><td class="pk">${esc(i)}</td><td class="pr">${esc(ir)}</td><td>${esc(ib)}</td><td class="pk">${esc(t)}</td><td class="pr">${esc(tr)}</td><td>${esc(tb)}</td></tr>`
    )
    .join("");
  return `<div class="pbox pairbox">
    <div class="exam-meta"><b>自動詞・他動詞 জোড়া (${bnNum(pairs.length)} জোড়া)</b><span> transitive / intransitive</span></div>
    <div class="qinstr">বাঁ দিকের 自動詞 নিজে থেকেই ঘটা কাজ, ডান দিকের 他動詞 কেউ করে। পরীক্ষায় ている/てある ও が/を ফাঁদে এ জোড়া আলাদা করা হয়।</div>
    <table class="plain pairs"><thead><tr><th>自動詞</th><th>পাঠ</th><th>অর্থ</th><th>他動詞</th><th>পাঠ</th><th>অর্থ</th></tr></thead><tbody>${rows}</tbody></table>
  </div>`;
}

function dayPage(day, anchorMap) {
  setKnown(knownKanji(day.no));
  let sec = 4;
  const readSec = day.readings ? sec++ : 0;
  const clozeSec = day.cloze ? sec++ : 0;
  const orderSec = day.order ? sec++ : 0;
  return `
<section class="daystart" id="day-${day.no}">
  <div class="dayopen">
    <table><tr>
      <td class="dayno"><small>দিন</small>${bnNum(day.no)}</td>
      <td><div class="daytheme" data-h="দিন ${bnNum(day.no)} · ${day.theme}">${day.theme}</div>
      <div class="daytheme-jp">${day.jp}</div>
      <div class="daygoal"><b>আজকের লক্ষ্য:</b> ${day.goal}</div></td>
    </tr></table>
    <ul class="checklist">${day.checklist.map((c) => `<li>${c}</li>`).join("")}</ul>
    ${day.plan ? `<div class="planline">${clockIcon()} ${day.plan}</div>` : ""}
  </div>
  ${kanjiBox(day)}
  <div class="vbox">${sechead(2, "মূল শব্দভান্ডার", `${bnNum(day.vocab.length)}টি শব্দ`)}${vocabTable(day.vocab)}</div>
  <div class="gbox">${sechead(3, "ব্যাকরণ গভীরে", `${bnNum(day.grammar.length)}টি প্যাটার্ন`)}${day.grammar.map(grammarBlock).join("")}</div>
  ${day.pairs ? pairsTable(day.pairs) : ""}
  ${day.trap?.figure && figures[day.trap.figure] ? `<div class="fig">${figures[day.trap.figure]()}<div class="figcap">${day.trap.figcap || ""}</div></div>` : ""}
  ${trapBox(day.trap)}
  ${day.readings ? readingBoxes(day, 1, readSec) : ""}
  ${day.cloze ? clozeBoxes(day, readingCount(day) + 1, clozeSec) : ""}
  ${day.order ? orderBox(day, readingCount(day) + clozeCount(day) + 1, orderSec) : ""}
  ${quizSection(day, readingCount(day) + clozeCount(day) + orderCount(day) + 1, sec)}
  ${day.tip ? `<div class="tip"><span class="lab">শিক্ষকের টিপ:</span>${day.tip}</div>` : ""}
  <div class="daynav">পরবর্তী দিন · ${syllabus.find((s) => s.d === day.no + 1)?.bn || ""}</div>
</section>`;
}

/* ---------------- review day ---------------- */
function bnMinutes(s) {
  const map = "০১২৩৪৫৬৭৮৯";
  return (String(s).match(/[০-৯]+/g) || []).reduce((a, x) => a + Number([...x].map((d) => map.indexOf(d)).join("")), 0);
}

function reviewStats(day, all) {
  const range = all.filter((d) => d.no < day.no && d.no >= day.no - 9 && !d.review && !d.special);
  const kanji = range.flatMap((d) => (d.kanji || []).map((k) => [k.k, k.on, k.bn]));
  const grammar = range.flatMap((d) => (d.grammar || []).map((g) => [g.p, g.st]));
  const minutes = (day.mock.sections || []).reduce((s, x) => s + bnMinutes(x.time), 0);
  const questions = (day.mock.sections || []).reduce((s, x) => s + x.items.length, 0) + (day.passage?.qs?.length || 0);
  return { range, kanji, grammar, minutes, questions };
}

const fillCounts = (s, st) =>  String(s)
    .replace(/\{k\}/g, bnNum(st.kanji.length))
    .replace(/\{g\}/g, bnNum(st.grammar.length))
    .replace(/\{q\}/g, bnNum(st.questions))
    .replace(/\{m\}/g, bnNum(st.minutes));

function reviewPage(day, all) {
  setKnown(knownKanji(day.no));
  const st = reviewStats(day, all);
  const krows = st.kanji
    .map(([k, on, bn]) => `<tr><td class="kk">${k}</td><td class="kr">${on}</td><td class="kb">${bn}</td></tr>`)
    .join("");
  const gramRows = st.grammar
    .map(([p, u]) => `<tr><td class="jp-s" style="width:30%;font-weight:600;color:#22346b">${esc(p)}</td><td class="jp-s" style="font-size:8pt">${jp(u)}</td></tr>`)
    .join("");
  const vocabRows = day.recap.vocab
    .map(masuRow)
    .map(([w, r, bn]) => `<tr><td class="jp-s" style="width:22%">${w}</td><td style="width:26%;color:#8a6b3f;font-size:7.8pt">${r}</td><td>${bn}</td></tr>`)
    .join("");
  let qn = 0;
  const sections = day.mock.sections
    .map((s) => {
      const block = `<div class="mock-sec" style="margin-bottom:3.2mm">
      <div class="exam-meta"><b>${s.name}</b><span>${s.time}</span></div>
      ${quizBlock(s.items, qn + 1)}
    </div>`;
      qn += s.items.length;
      return block;
    })
    .join("");
  return `
<section class="daystart" id="day-${day.no}">
  <div class="dayopen" style="background:#fbf6ee;border-color:#a8823c">
    <table><tr>
      <td class="dayno" style="color:#a8823c"><small>দিন</small>${bnNum(day.no)}</td>
      <td><div class="daytheme" data-h="দিন ${bnNum(day.no)} · ${day.theme}">${day.theme}</div>
      <div class="daytheme-jp">${day.jp}</div>
      <div class="daygoal"><b>আজকের লক্ষ্য:</b> ${fillCounts(day.goal, st)}</div></td>
    </tr></table>
    <ul class="checklist">${day.checklist.map((c) => `<li>${fillCounts(c, st)}</li>`).join("")}</ul>
  </div>
  ${sechead(1, "কাঞ্জি পুনরালোচনা", `${bnNum(st.kanji.length)}টি কাঞ্জি`)}
  <table class="plain recap-k" style="margin-bottom:3mm"><thead><tr><th style="width:13%">কাঞ্জি</th><th style="width:18%">পাঠ</th><th>অর্থ</th></tr></thead><tbody>${krows}</tbody></table>
  ${sechead(2, "ব্যাকরণ পুনরালোচনা", `${bnNum(st.grammar.length)}টি প্যাটার্ন`)}
  <table class="plain" style="margin-bottom:3mm"><thead><tr><th style="width:30%">প্যাটার্ন</th><th>গঠন</th></tr></thead><tbody>${gramRows}</tbody></table>
  ${sechead(3, "শব্দ পুনরালোচনা", `${bnNum(day.recap.vocab.length)}টি শব্দ`)}
  <table class="plain" style="margin-bottom:3mm"><thead><tr><th style="width:22%">শব্দ</th><th style="width:26%">পাঠ</th><th>অর্থ</th></tr></thead><tbody>${vocabRows}</tbody></table>
  ${sechead(4, "মিনি মক টেস্ট", `${bnNum(st.questions)}টি প্রশ্ন · সময় ${bnNum(st.minutes)} মিনিট`)}
  <div class="qinstr">ঘড়ি ধরে বসুন। উত্তরপত্রে উত্তর লিখুন, তারপর বইয়ের শেষে মিলিয়ে নিন।</div>
  ${sections}
  ${day.passage ? passageBlock(day.passage, qn + 1) : ""}
  ${day.cloze ? clozeBoxes(day, qn + (day.passage?.qs?.length || 0) + 1, 5) : ""}
  ${day.order ? orderBox(day, qn + (day.passage?.qs?.length || 0) + clozeCount(day) + 1, day.cloze ? 6 : 5) : ""}
</section>`;
}

function passageBlock(p, startNo = 1) {
  const qs = (p.qs || []).map((q, i) => {
    const opts = q.o.map((o, j) => `<span><span class="mk">${["①", "②", "③", "④"][j]}</span>${jp(o)}</span>`).join("");
    return `<div class="qitem"><div class="qhead"><span class="qno">${bnNum(startNo + i)}</span><div class="qstem">${stemHtml(q.s)}</div></div><div class="qopts">${opts}</div></div>`;
  }).join("");
  const body = String(p.jp).split(/\n{2,}/).map((para) => `<p>${jp(para.replace(/\n/g, "\u2003"))}</p>`).join("");
  return `<div class="passage"><div class="ptitle">${esc(p.title)}</div><div class="jp">${body}</div>${p.src ? `<div class="src">${p.src}</div>` : ""}</div>
  ${p.intro ? `<div class="qinstr">${rubyHtml(p.intro)}</div>` : ""}${qs}`;
}

/* ---------------- special day (46-50) ---------------- */
function specialPage(day) {
  setKnown(knownKanji(day.no));
  let startNo = 1;
  const body = day.blocks
    .map((b) => {
      if (b.t === "quiz" && b.items?.length) {
        const html = `<div class="quiz">${quizBlock(b.items, startNo)}</div>`;
        startNo += b.items.length;
        return html;
      }
      return renderBlock(b);
    })
    .join("");
  let qn = startNo - 1;
  const mockHtml = (day.mock?.sections || [])
    .map((s) => {
      const block = `<div class="mock-sec" style="margin-top:4mm">
      <div class="exam-meta"><b>${s.name}</b><span>${s.time || ""}</span></div>
      ${s.intro ? `<div class="qinstr">${jp(s.intro)}</div>` : ""}
      ${quizBlock(s.items, qn + 1)}
    </div>`;
      qn += s.items.length;
      return block;
    })
    .join("");
  const passageHtml = day.readings ? readingBoxes(day, qn + 1) : "";
  qn += readingCount(day);
  const clozeHtml = day.cloze ? clozeBoxes(day, qn + 1) : "";
  qn += clozeCount(day);
  const orderHtml = day.order ? orderBox(day, qn + 1, "মিনি মক · 文の組み立て（★）") : "";
  qn += orderCount(day);
  const quizHtml = day.quiz?.length
    ? `<div class="quiz" style="margin-top:4mm">${
        day.quizHead
          ? `<div class="exam-meta"><b>${day.quizHead.name}</b><span>${day.quizHead.meta || ""}</span></div>`
          : ""
      }${quizBlock(day.quiz, qn + 1)}</div>`
    : "";
  return `
<section class="daystart" id="day-${day.no}">
  <div class="dayopen">
    <table><tr>
      <td class="dayno"><small>দিন</small>${bnNum(day.no)}</td>
      <td><div class="daytheme" data-h="দিন ${bnNum(day.no)} · ${day.theme}">${day.theme}</div>
      <div class="daytheme-jp">${day.jp}</div>
      <div class="daygoal"><b>লক্ষ্য:</b> ${day.goal}</div></td>
    </tr></table>
    ${day.checklist ? `<ul class="checklist">${day.checklist.map((c) => `<li>${c}</li>`).join("")}</ul>` : ""}
  </div>
  ${body}
  ${mockHtml}
  ${passageHtml}
  ${clozeHtml}
  ${orderHtml}
  ${quizHtml}
</section>`;
}

function renderBlock(b) {
  switch (b.t) {
    case "h":
      return `<h2 style="font-size:14pt;color:#22346b;margin:5mm 0 2.4mm;border-bottom:0.8pt solid #cfd6e8;padding-bottom:1.2mm" ${b.id ? `id="${b.id}"` : ""}>${b.text}</h2>`;
    case "h3":
      return `<h3 style="font-size:10.8pt;color:#16233f;margin:3.6mm 0 1.6mm">${b.text}</h3>`;
    case "p":
      return `<p ${b.cls ? `class="${b.cls}"` : ""}>${b.html ? b.text : jp(b.text)}</p>`;
    case "tip":
      return `<div class="tip"><span class="lab">${b.lab || "কৌশল"}:</span>${b.html ? b.text : jp(b.text)}</div>`;
    case "trap": {
      const fw = "０１２３４５６７８９";
      const num = (b.title || "").match(/スクリプト([０-９])/)?.[1];
      const n = num ? (fw.indexOf(num) >= 0 ? fw.indexOf(num) : num) : null;
      const audio = n ? `<div class="audio">♪ <a href="../../audio/day48-script${n}.mp3">audio/day48-script${n}.mp3</a></div>` : "";
      return `<div class="trap"><div class="trap-h">${b.title || "JTrap"}</div><div class="trap-b">${b.html ? rubyHtml(b.html) : ""}${audio}</div></div>`;
    }
    case "table": {
      const head = b.head ? `<thead><tr>${b.head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>` : "";
      const rows = b.rows.map((r) => `<tr>${r.map((c) => `<td>${jp(c)}</td>`).join("")}</tr>`).join("");
      return `<table class="plain" style="margin-bottom:3.6mm">${head}<tbody>${rows}</tbody></table>`;
    }
    case "vocab":
      return vocabTable(b.rows);
    case "quiz":
      return `<div class="quiz">${quizBlock(b.items)}</div>`;
    case "passage":
      return passageBlock(b);
    case "fig":
      return `<div class="fig">${b.svg}<div class="figcap">${b.cap || ""}</div></div>`;
    case "raw":
      return b.html;
    case "pagebreak":
      return `<div style="break-after:page"></div>`;
    default:
      return "";
  }
}

/* ---------------- front / back matter ---------------- */
function fmSection(blocks) {
  if (Array.isArray(blocks)) return blocks.map(renderBlock).join("");
  return blocks == null ? "" : String(blocks);
}

function frontMatter(anchors) {
  setKnown(knownKanji(50));
  return `${coverPage()}
${titlePage()}
<section class="pagebreak fm" id="copyright">${fmSection(front.colophon)}</section>
<section class="pagebreak" id="howto">${fmSection(front.howto)}</section>
<section class="pagebreak" id="exam">${fmSection(front.exam)}</section>
<section class="pagebreak" id="plan">${fmSection(front.plan)}</section>
${tocPage(anchors)}`;
}

function answerKey(days) {
  const line = (label, q) =>
    `<div class="ans-line"><span class="q">${label}</span><span class="a">${["①", "②", "③", "④"][q.a]}</span><span class="e">${jp(q.e)}</span></div>`;
  const parts = days
    .map((d) => {
      setKnown(knownKanji(d.no));
      const chunks = [];
      let n = 0;
      if (d.special && d.blocks?.length) {
        let head = "";
        for (const b of d.blocks) {
          if (b.t === "h" || b.t === "h3") head = b.text || "";
          if (b.t === "quiz" && b.items?.length) {
            chunks.push(
              `<div class="ans-sub">${esc(head || "চেক-প্রশ্ন")}</div>` +
                b.items.map((q, i) => line(bnNum(n + i + 1), q)).join("")
            );
            n += b.items.length;
          }
        }
      }
      if (d.mock?.sections?.length) {
        d.mock.sections.forEach((s) => {
          chunks.push(
            `<div class="ans-sub">${esc(s.name)}</div>` +
              s.items.map((q, i) => line(bnNum(n + i + 1), q)).join("")
          );
          n += s.items.length;
        });
      }
      if (d.readings?.length) {
        d.readings.forEach((p) => {
          if (!p.qs?.length) return;
          chunks.push(`<div class="ans-sub">পাঠ-বোঝা (読解) · ${esc(p.title || "")}</div>` + p.qs.map((q, i) => line(bnNum(n + i + 1), q)).join(""));
          n += p.qs.length;
        });
      }
      if (d.cloze?.length) {
        d.cloze.forEach((p) => {
          if (!p.qs?.length) return;
          chunks.push(`<div class="ans-sub">文章の文法 (cloze) · ${esc(p.title || "")}</div>` + p.qs.map((q, i) => line(bnNum(n + i + 1), q)).join(""));
          n += p.qs.length;
        });
      }
      if (d.order?.length) {
        chunks.push(`<div class="ans-sub">বাক্য সাজানো (★ · 文の組み立て)</div>` + d.order.map((q, i) => line(bnNum(n + i + 1), q)).join(""));
        n += d.order.length;
      }
      if (d.quiz?.length) {
        const sub = d.special ? "" : `<div class="ans-sub">দিনের মিনি-কুইজ</div>`;
        chunks.push(sub + d.quiz.map((q, i) => line(bnNum(n + i + 1), q)).join(""));
        n += d.quiz.length;
      }
      if (!chunks.length) return "";
      const title = d.review ? `দিন ${bnNum(d.no)} · মিনি মক` : d.special ? `দিন ${bnNum(d.no)} · ${d.theme}` : `দিন ${bnNum(d.no)} · ${d.theme}`;
      return `<div class="ans-day"><h4>${title}</h4>${chunks.join("")}</div>`;
    })
    .join("");
  return `<section class="daystart" id="answers"><div class="dayopen" style="background:#f4f6fb"><table><tr><td class="dayno" style="font-size:23pt;width:20mm">উত্তর</td><td><div class="daytheme" data-h="পরিশিষ্ট · উত্তরপত্র ও ব্যাখ্যা">উত্তরপত্র ও ব্যাখ্যা</div><div class="daytheme-jp">解答と解説</div></td></tr></table></div>
  <p class="small muted">প্রতিটি উত্তরের সঙ্গে সংক্ষিপ্ত বাংলা ব্যাখ্যা দেওয়া হলো। ভুল হলে ব্যাখ্যাটি পড়ে সংশ্লিষ্ট দিনের অংশটি আবার দেখুন।</p>
  ${parts}</section>`;
}

function indexPages(days, anchors) {
  setKnown(knownKanji(50));
  const grams = days.flatMap((d) => (d.grammar || []).map((g) => ({ id: g.id, p: g.p, d: d.no })));
  const sorted = grams
    .map((g) => ({ ...g, key: kataToHira(g.p.replace(/[〜~]/g, "")) }))
    .sort((a, b) => a.key.localeCompare(b.key, "ja"));
  const gRows = sorted
    .map((g) => `<tr><td class="ip">${anchors["g-" + g.id] ? bnNum(anchors["g-" + g.id]) : "—"}</td><td class="it">${esc(g.p)}</td><td class="id">দিন ${bnNum(g.d)}</td></tr>`)
    .join("");
  const kanji = days.flatMap((d) => (d.kanji || []).map((k) => ({ ...k, d: d.no })));
  const kSorted = kanji
    .map((k) => ({ ...k, key: kataToHira((k.on || "").split(/[、,]/)[0].trim()) }))
    .sort((a, b) => a.key.localeCompare(b.key, "ja"));
  const kRows = kSorted
    .map((k) => `<tr><td class="ip">${anchors["day-" + k.d] ? bnNum(anchors["day-" + k.d]) : "—"}</td><td class="ik">${k.k}</td><td class="it">${esc(k.on)} · ${k.bn}</td><td class="id">দিন ${bnNum(k.d)}</td></tr>`)
    .join("");
  // vocabulary index: gojuon order by the word's kana reading
  const vocab = days.flatMap((d) => (d.vocab || []).map((v) => ({ w: masuRow(v)[0], r: masuRow(v)[1], bn: v[2], pos: v[3], d: d.no })));
  const vSorted = vocab
    .map((v) => ({ ...v, key: kataToHira(v.r) }))
    .sort((a, b) => a.key.localeCompare(b.key, "ja"));
  const vRows = vSorted
    .map((v) => `<tr><td class="ip">${anchors["day-" + v.d] ? bnNum(anchors["day-" + v.d]) : "—"}</td><td class="it"><span class="vi-w">${jp(v.w)}</span> <span class="vi-r">${esc(v.r)}</span> — ${esc(v.bn)}</td><td class="id">দিন ${bnNum(v.d)}</td></tr>`)
    .join("");
  return `<section class="daystart" id="gindex">
  <div class="dayopen" style="background:#f4f6fb"><table><tr><td class="dayno" style="font-size:19pt;width:20mm">সূচি</td><td><div class="daytheme" data-h="পরিশিষ্ট · ব্যাকরণ সূচি">ব্যাকরণ সূচি</div><div class="daytheme-jp">文法索引 · 五十音順</div></td></tr></table></div>
  <p class="small muted">গোজুওন ক্রমে সাজানো। বাঁ পাশের সংখ্যা পৃষ্ঠা নম্বর।</p>
  <table class="idx"><thead><tr><th class="ip">পৃষ্ঠা</th><th class="it">ব্যাকরণ প্যাটার্ন</th><th class="id">দিন</th></tr></thead><tbody>${gRows}</tbody></table>
  </section>
  <section class="daystart" id="kindex">
  <div class="dayopen" style="background:#f4f6fb"><table><tr><td class="dayno" style="font-size:19pt;width:20mm">সূচি</td><td><div class="daytheme" data-h="পরিশিষ্ট · কাঞ্জি সূচি">কাঞ্জি সূচি</div><div class="daytheme-jp">漢字索引 · 五十音順</div></td></tr></table></div>
  <p class="small muted">অন-ইয়োমি অনুসারে সাজানো ${bnNum(STATS.kanji)}টি কাঞ্জি।</p>
  <table class="idx"><thead><tr><th class="ip">পৃষ্ঠা</th><th class="ik">কাঞ্জি</th><th class="it">অন-ইয়োমি · অর্থ</th><th class="id">দিন</th></tr></thead><tbody>${kRows}</tbody></table>
  </section>
  <section class="daystart" id="vindex">
  <div class="dayopen" style="background:#f4f6fb"><table><tr><td class="dayno" style="font-size:19pt;width:20mm">সূচি</td><td><div class="daytheme" data-h="পরিশিষ্ট · শব্দ সূচি">শব্দ সূচি</div><div class="daytheme-jp">語彙索引 · 五十音順</div></td></tr></table></div>
  <p class="small muted">গোজুওন ক্রমে সাজানো ${bnNum(STATS.vocab)}টি শব্দ। কাঞ্জি শব্দের ওপরে পাঠ দেওয়া আছে।</p>
  <table class="idx vidx"><thead><tr><th class="ip">পৃষ্ঠা</th><th class="it">শব্দ · পাঠ · অর্থ</th><th class="id">দিন</th></tr></thead><tbody>${vRows}</tbody></table>
  </section>`;
}

function backMatter(days, anchors) {
  return `${answerKey(days)}
${cheatSheet()}
${scriptsPage(days)}
${indexPages(days, anchors)}
<section class="pagebreak" id="last">${fmSection(fillBook(front.ending))}</section>`;
}

/* Quick-reference appendix: verb conjugation master chart + transitive/intransitive pairs. */
function cheatSheet() {
  setKnown(knownKanji(50));
  const forms = ["辞書形", "ます形", "て形", "た形", "ない形", "可能形", "意向形", "ば形", "受身", "使役", "命令・禁止"];
  const conj = [
    ["書く (১)", "書きます", "書いて", "書いた", "書かない", "書ける", "書こう", "書けば", "書かれる", "書かせる", "書け / 書くな"],
    ["飲む (১)", "飲みます", "飲んで", "飲んだ", "飲まない", "飲める", "飲もう", "飲めば", "飲まれる", "飲ませる", "飲め / 飲むな"],
    ["話す (১)", "話します", "話して", "話した", "話さない", "話せる", "話そう", "話せば", "話される", "話させる", "話せ / 話すな"],
    ["待つ (১)", "待ちます", "待って", "待った", "待たない", "待てる", "待とう", "待てば", "待たれる", "待たせる", "待て / 待つな"],
    ["食べる (২)", "食べます", "食べて", "食べた", "食べない", "食べられる", "食べよう", "食べれば", "食べられる", "食べさせる", "食べろ / 食べるな"],
    ["見る (২)", "見ます", "見て", "見た", "見ない", "見られる", "見よう", "見れば", "見られる", "見させる", "見ろ / 見るな"],
    ["する (⟂)", "します", "して", "した", "しない", "できる", "しよう", "すれば", "される", "させる", "しろ / するな"],
    ["来る (⟂)", "来ます", "来て", "来た", "来ない", "来られる", "来よう", "来れば", "来られる", "来させる", "来い / 来るな"],
  ];
  const pairs = [
    ["開く/開ける", "あく/あける", "খোলা হয় / খোলা"],
    ["閉まる/閉める", "しまる/しめる", "বন্ধ হয় / বন্ধ করা"],
    ["つく/つける", "つく/つける", "জ্বলে / জ্বালানো"],
    ["消える/消す", "きえる/けす", "নিভে যায় / নেভানো"],
    ["始まる/始める", "はじまる/はじめる", "শুরু হয় / শুরু করা"],
    ["終わる/終える", "おわる/おえる", "শেষ হয় / শেষ করা"],
    ["入る/入れる", "はいる/いれる", "ঢোকে / ভরা"],
    ["出る/出す", "でる/だす", "বেরোয় / বের করা"],
    ["壊れる/壊す", "こわれる/こわす", "ভেঙে যায় / ভাঙা"],
    ["落ちる/落とす", "おちる/おとす", "পড়ে যায় / ফেলা"],
    ["決まる/決める", "きまる/きめる", "ঠিক হয় / ঠিক করা"],
    ["変わる/変える", "かわる/かえる", "বদলায় / বদলানো"],
    ["見つかる/見つける", "みつかる/みつける", "খুঁজে পাওয়া যায় / খুঁজে বের করা"],
    ["並ぶ/並べる", "ならぶ/ならべる", "সারি দাঁড়ায় / সারিবদ্ধ করা"],
    ["集まる/集める", "あつまる/あつめる", "জড়ো হয় / জমা করা"],
    ["続く/続ける", "つづく/つづける", "চলে / চালিয়ে যাওয়া"],
    ["止まる/止める", "とまる/とめる", "থামে / থামানো"],
    ["直る/直す", "なおる/なおす", "সেরে ওঠে / মেরামত করা"],
    ["割れる/割る", "われる/わる", "ভেঙে (চাক) যায় / ভাঙা"],
    ["折れる/折る", "おれる/おる", "ভাঁজ/ভেঙে যায় / ভাঁজ করা"],
    ["汚れる/汚す", "よごれる/よごす", "নোংরা হয় / নোংরা করা"],
    ["冷える/冷やす", "ひえる/ひやす", "ঠান্ডা হয় / ঠান্ডা করা"],
    ["温まる/温める", "あたたまる/あたためる", "উষ্ণ হয় / গরম করা"],
    ["増える/増やす", "ふえる/ふやす", "বাড়ে / বাড়ানো"],
    ["減る/減らす", "へる/へらす", "কমে / কমানো"],
  ];
  const conjRows = conj.map((r) => `<tr>${r.map((c, i) => `<td${i === 0 ? ' class="vh"' : ""}>${jp(c)}</td>`).join("")}</tr>`).join("");
  const pairRows = pairs
    .map(([k, r, bn], i) => {
      const [j, t] = k.split("/");
      const [jr, tr] = r.split("/");
      return `<tr><td class="pn">${bnNum(i + 1)}</td><td>${jp(`${j}[${jr}]`)}</td><td>${jp(`${t}[${tr}]`)}</td><td class="bn">${bn}</td></tr>`;
    })
    .join("");
  return `<section class="daystart pagebreak" id="cheat">
  <div class="dayopen" style="background:#f4f6fb"><table><tr><td class="dayno" style="font-size:19pt;width:20mm">চার্ট</td><td><div class="daytheme" data-h="পরিশিষ্ট · কুইক-রেফারেন্স চার্ট">কুইক-রেফারেন্স চার্ট</div><div class="daytheme-jp">早見表</div></td></tr></table></div>
  <p class="small muted">পরীক্ষার আগের দিন ও হলের বাইরে দ্রুত দেখার জন্য দুটি টেবিল—রোজ অল্প অল্প করে চোখ বুলান।</p>

  <h3 class="cheat-h">১. ক্রিয়া রূপভেদ মাস্টার চার্ট（動詞の活用一覧）</h3>
  <table class="plain conj"><thead><tr><th></th>${forms.map((f) => `<th>${f}</th>`).join("")}</tr></thead><tbody>${conjRows}</tbody></table>
  <div class="tip"><span class="lab">পড়ার নিয়ম:</span>গ্রুপ ১ (五段) — う-ধ্বনির ক্রিয়া, て形 ধাপে ধাপে বদলায় (く→いて, む·ぶ·ん→んで, く·ぐ→いで, す→して, る·つ·う→って)। গ্রুপ ২ (一段) — る কেটে る/て/ない/よう জোড়া; 可能形 = られる。 অনিয়মিত — する→できる, 来る→来られる。</div>


  <h3 class="cheat-h">২. স্বয়ংক্রিয় ক্রিয়া · অন্যান্য ক্রিয়া জুটি ২৫（自動詞・他動詞ペア25）</h3>
  <table class="plain vpairs"><thead><tr><th></th><th>自動詞 (নিজে ঘটে)</th><th>他動詞 (কেউ করে)</th><th>অর্থ</th></tr></thead><tbody>${pairRows}</tbody></table>
  <div class="tip"><span class="lab">মনে রাখুন:</span>自動詞 + ている = অবস্থা (ドアが開いている = দরজা খোলা আছে); 他動詞 + てある = কেউ করে রেখেছে (ドアが開けてある = দরজা খোলা রাখা হয়েছে)। 自動詞ের কর্তা কণা が, 他動詞ের কর্ম কণা を。</div>

  </section>`;
}

function scriptsPage(days) {
  setKnown(knownKanji(50));
  const mock = days.find((d) => d.no === 50);
  if (!mock || !mock.scripts) return `<section class="daystart" id="scripts"><h1>স্ক্রিপ্ট</h1></section>`;
  return `<section class="daystart" id="scripts">
  <div class="dayopen" style="background:#f4f6fb"><table><tr><td class="dayno" style="font-size:19pt;width:20mm">শ্রবণ</td><td><div class="daytheme" data-h="পরিশিষ্ট · শ্রবণ স্ক্রিপ্ট">শ্রবণ পরীক্ষার স্ক্রিপ্ট</div><div class="daytheme-jp">聴解スクリプト</div></td></tr></table></div>
  <p class="small muted">এই অংশটি পরীক্ষার সময় পড়বেন না। অনুশীলনের সময় কেউ জোরে পড়ে শোনালে, অথবা ফোনের টেক্সট-টু-স্পিচ দিয়ে শুনে প্রশ্নগুলোর উত্তর দিন।</p>
  ${mock.scripts.map((s, i) => {
    const file = `day50-script${String(i + 1).padStart(2, "0")}.mp3`;
    return `<div class="passage"><div class="ptitle">${s.title}</div><div class="jp">${
    s.lines
      ? s.lines.map(([sp, t]) => `<div class="scr-line"><span class="scr-sp">${esc(sp)}</span>${jp(t)}</div>`).join("")
      : String(s.jp).split(/\n+/).map((l) => jp(l)).join("<br>")
  }</div><div class="src">${s.note || ""}</div><div class="audio">♪ <a href="../../audio/${file}">audio/${file}</a></div></div>`;
  }).join("")}
  </section>`;
}

/* ---------------- assembly ---------------- */
function partDivider(idx, bn, jpTitle, range) {
  const bnRange = range.split("–").map((x) => bnNum(Number(x))).join("–");
  return `<section class="partdiv" style="break-before:page"><div class="inner">
  <div class="kicker">PART ${bnNum(idx)} · দিন ${bnRange}</div>
  <h2 data-h="${bn}" style="string-set: partname attr(data-h)">${bn}</h2>
  <div class="jp">${jpTitle}</div>
  </div></section>`;
}

const PARTS = [
  ["প্রথম অংশ · ভিত্তি গড়া", "基礎を固める 10日間", "1–10"],
  ["দ্বিতীয় অংশ · দৈনন্দিন জীবন", "日常を語る 10日間", "11–20"],
  ["তৃতীয় অংশ · ব্যাকরণের কাঠামো", "文法の骨組み 10日間", "21–30"],
  ["চতুর্থ অংশ · বিশ্লেষণ ও কৌশল", "読解と応用 10日間", "31–40"],
  ["পঞ্চম অংশ · পরীক্ষার প্রস্তুতি", "本番への仕上げ 10日間", "41–50"],
];

function buildHtml(days, anchors) {
  const usable = days.filter(Boolean);
  const body = usable
    .map((d) => {
      const page =
        d.review ? reviewPage(d, usable)
        : d.special ? specialPage(d)
        : dayPage(d, anchors);
      const idx = PARTS.findIndex((p) => d.no === Number(p[2].split("–")[0]));
      return idx >= 0 ? `${partDivider(idx + 1, ...PARTS[idx])}\n${page}` : page;
    })
    .join("\n");
  return `<!DOCTYPE html>
<html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>৫০ দিনে JLPT N4 আয়ত্ত</title>
<meta name="author" content="MD Mominur Islam">
<meta name="description" content="50 Days to Master JLPT N4 (Bangla Edition) — 180 kanji, 743 words, 123 grammar points, 50-day self-study plan">
<meta name="keywords" content="JLPT N4, Bangla, Japanese, kanji, vocabulary, grammar, textbook">
<link rel="stylesheet" href="../styles/print.css">
</head><body>
${frontMatter(anchors)}
${body}
${backMatter(usable, anchors)}
</body></html>`;
}

/* ---------------- main ---------------- */
async function main() {
  await preload();
  const days = loadDays().map((d) => d);
  STATS = bookStats(days);
  if (SAMPLE) {
    const d1 = days.find((d) => d.no === 1);
    const html = `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><link rel="stylesheet" href="../styles/print.css"></head><body>
${coverPage()}
${titlePage()}
${dayPage(d1, {})}
</body></html>`;
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'sample.html'), html);
    console.log(JSON.stringify({ sample: true, bytes: html.length }));
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  const htmlPath = path.join(OUT, 'book.html');
  const bleed = process.argv.includes('--bleed') ? 3 : 0;
  const pass1 = buildHtml(days, {});
  fs.writeFileSync(htmlPath, pass1);

  const report1 = path.join(OUT, 'report1.json');
  const runBuild = (pdf, report) => {
    try {
      execFileSync(path.join(ROOT, '.venv/bin/python'), [path.join(ROOT, 'tools/pdf_build.py'), htmlPath, pdf, '--json', report, '--actual-text', ...(bleed ? ['--bleed', String(bleed)] : [])], { stdio: 'inherit', maxBuffer: 1 << 28 });
    } catch (e) {
      console.error('PDF build failed', e.message);
      process.exit(1);
    }
  };
  runBuild(path.join(OUT, 'book.pdf'), report1);
  const a1 = JSON.parse(fs.readFileSync(report1, 'utf8')).anchors || {};

  const pass2 = buildHtml(days, a1);
  fs.writeFileSync(htmlPath, pass2);
  runBuild(path.join(OUT, 'book.pdf'), path.join(OUT, 'report2.json'));
  console.log(JSON.stringify({ pages: JSON.parse(fs.readFileSync(path.join(OUT, 'report2.json'), 'utf8')).pages, anchors: Object.keys(a1).length }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
