// Builds the project timeline at the top of the GitHub profile README.
//
// A README can't run scripts or hover effects, but every image can carry its own link. So the timeline
// is cut into one SVG strip per card (assets/timeline-<slug>.svg). The strips sit side by side with no
// gap and read as one screen, while each card opens its own page: a project card plays that project's
// demo video on alanyu.here, the [Your Company] card opens the site's Quick résumé.
//
// The look is copied from the résumé site's second screen (src/three/props/secondscreen.js) and the
// demo videos' timeline (video/src/b-timeline.js): palette, title bar, axis, nodes, cards, the blue
// status bar with the site's own "click to play" hint, and the dashed "next" card. The site's screen
// is vertical; here the axis runs left to right: oldest → now → next.
//
// Every word comes from the site's src/content.js and src/strings.js (English); demo lengths come from
// src/demos.json, rounded like the site's clock(). Proportional text is turned into outlines with
// Nunito (SIL OFL 1.1), so it looks the same on every computer; the short monospace labels stay live
// text (system mono, about 0.6 em per character).
//
// Run from this repo:
//   NUNITO_DIR=<folder with Nunito-Bold.ttf and Nunito-ExtraBold.ttf> node tools/timeline.mjs
// DESK_RESUME points at the site's source; it defaults to a desk-resume folder next to this repo.
// Writes the strips, rewrites the README between the timeline markers, prints a fit report and exits
// with 1 if any text would not fit. Then run tools/check-timeline.mjs before committing.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const SITE = resolve(process.env.DESK_RESUME || resolve(REPO, '../desk-resume'));
const FONTS = process.env.NUNITO_DIR;
if (!FONTS) throw new Error('Set NUNITO_DIR to a folder with Nunito-Bold.ttf and Nunito-ExtraBold.ttf (Google Fonts, SIL OFL 1.1)');
const ASSETS = resolve(REPO, 'assets');
const README = resolve(REPO, 'README.md');
const HOME = 'https://alanyu.here/';
const MARK_START = '<!-- timeline: written by tools/timeline.mjs -->';
const MARK_END = '<!-- /timeline -->';

const { content } = await import(`${SITE}/src/content.js`);
const { t } = await import(`${SITE}/src/strings.js`);
const demos = JSON.parse(readFileSync(`${SITE}/src/demos.json`, 'utf8'));
const { default: opentype } = await import(`${SITE}/node_modules/three/examples/jsm/libs/opentype.module.js`);

const font = (file) => {
  const b = readFileSync(`${FONTS}/${file}`);
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const XBOLD = font('Nunito-ExtraBold.ttf'); // 800: the site's canvas text default (project names)
const BOLD = font('Nunito-Bold.ttf'); // 700: tags, pills, the status bar hint

// ── palette (secondscreen.js / b-timeline.js)
const BG = '#141922';
const BAR = '#1c2330';
const CARD = '#1d2532';
const AXIS = '#3a4658';
const TICK = '#2b3545';
const DIM = '#6f7c90';
const SOFT = '#c5cfdd';
const TEXT = '#f2f5fa';
const BLUE = '#2e6be6';
const ON_BLUE = '#dbe6ff';
const GHOST = 'rgba(242,245,250,0.55)'; // the next card's dashed outline (b-timeline.js nextCard)
const PILL = 'rgba(255,255,255,0.09)';
const ACCENT = ['#ffd866', '#ff9eb5', '#8fd0ff', '#a5e3a0']; // fallback when a project has no color
const MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";
const MONO_EM = 0.62; // widest common monospace advance (Menlo / DejaVu Sans Mono: 0.602 em) plus slack

// ── data
const clock = (sec) => {
  const s = Math.round(sec); // src/demos.js clock()
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const lower = (s) => (/^.[a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s); // 'Long-running …' → 'long-running …', 'iOS' stays
const slugOf = (name) => name.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); // video/src/data.js
const projects = content.projects.map((p, i) => {
  const d = p.demo && demos[p.demo];
  const time = d ? clock(d.duration) : null;
  return {
    slug: slugOf(p.name),
    name: p.name,
    tag: p.tag,
    period: p.period,
    color: p.color || ACCENT[i % ACCENT.length],
    time,
    href: d ? `${HOME}#demo-${p.demo}` : HOME,
    alt: `${p.name}, ${lower(p.tag)}, ${p.period}.${time ? ` ${t('playDemoAria', { name: p.name, time })}` : ''}`,
  };
});
const NEXT = {
  slug: 'next',
  company: content.next.company,
  seeking: content.facts[0].v,
  label: t('quickResume'),
  href: `${HOME}#resume`, // src/ui/sheet.js opens the Quick résumé for this hash
};
NEXT.alt = `Next: ${NEXT.company}, ${NEXT.seeking}. ${NEXT.label}`;
const COUNT = t('projectCount', { n: projects.length });
const HINT = t('screenPlay'); // the site's second-screen status bar: 'click to play'

// ── layout (viewBox units; GitHub shows the README about 830 px wide, so 1 unit ≈ 0.52 px)
const COLS = projects.length + 1; // the projects, then next
const SW = 320; // one strip = one card
const W = SW * COLS;
const TITLE = 60;
const FOOT = 44;
const AY = 112; // axis
const PADX = 16;
const CW = SW - 2 * PADX; // card width
const CY = AY + 40; // card top
const STRIP = 8; // the card's colour strip
const INSET = STRIP + 18;
const IW = CW - INSET - 16; // text width inside a card
const PERIOD = 22; // mono
const NAME_MAX = 38;
const NAME_MIN = 28; // below this a name may take two lines instead
const NAME_TRACK = -0.02; // b-timeline.js projectNameSize
const TAG_MAX = 22;
const PILL_H = 38;
const PILL_FS = 21;
const colX = (i) => i * SW;
const nodeX = (i) => colX(i) + SW / 2;

const AXIS_X0 = 40;
const LAST_X = nodeX(projects.length - 1);
const NEXT_X = nodeX(projects.length);
const ARROW_BASE = LAST_X + 56;
const ARROW_TIP = ARROW_BASE + 24;
const NOW_X = ARROW_TIP + 10;
const FUTURE_X0 = NOW_X + 3 * 20 * MONO_EM + 12;
const FUTURE_X1 = NEXT_X - 24;

// ── helpers
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// opentype adds the letter spacing after the last glyph too; take that one back off
const width = (f, s, size, track = 0) => f.getAdvanceWidth(s, size, { kerning: true, letterSpacing: track }) - (track ? track * size : 0);
// Each distinct glyph is stored once per strip in <defs>, in font units (integers, y flipped), and every
// occurrence is a <use> inside a run group scaled to the font size.
const glyphs = new Map(); // id → path data
function outline(f, s, x, y, size, { track = 0, align = 'left', fill } = {}) {
  const upm = f.unitsPerEm;
  const w = width(f, s, size, track);
  const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  const uses = [];
  f.forEachGlyph(s, 0, 0, upm, { kerning: true, letterSpacing: track }, (g, gx) => {
    const d = g.getPath(0, 0, upm).toPathData(0);
    if (!d) return; // space
    const id = `${f === XBOLD ? 'x' : 'b'}${g.index}`;
    glyphs.set(id, d);
    uses.push(`<use xlink:href="#${id}" x="${Math.round(gx)}"/>`);
  });
  return `<g fill="${fill}" transform="translate(${r1(x0)} ${r1(y)}) scale(${+(size / upm).toFixed(5)})">${uses.join('')}</g>`;
}
const mono = (s, x, y, size, { weight = 600, fill, anchor } = {}) =>
  `<text x="${r1(x)}" y="${r1(y)}" font-family="${MONO}" font-size="${size}" font-weight="${weight}" fill="${fill}"${anchor ? ` text-anchor="${anchor}"` : ''}>${esc(s)}</text>`;
const monoWidth = (s, size) => [...s].length * size * MONO_EM;

// Up to two lines, as even as possible (like secondscreen.js balanced()); null if two lines aren't enough
function wrap(f, s, size, max, track = 0) {
  if (width(f, s, size, track) <= max) return [s];
  const words = s.split(' ');
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(' ');
    const b = words.slice(k).join(' ');
    const wa = width(f, a, size, track);
    const wb = width(f, b, size, track);
    if (wa > max || wb > max) continue;
    if (!best || Math.abs(wa - wb) < best.d) best = { d: Math.abs(wa - wb), lines: [a, b] };
  }
  return best && best.lines;
}
// the largest size ≤ max at which every string fits in two lines
function sizeFor(f, strings, max, track = 0) {
  let s = max;
  while (s > 14 && strings.some((x) => !wrap(f, x, s, IW, track))) s -= 1;
  return s;
}
// names: one line if that keeps them at least `min`, so short names don't sit above an empty row
function nameSize(strings, max, min, track) {
  let s = max;
  while (s > min && strings.some((x) => width(XBOLD, x, s, track) > IW)) s -= 1;
  return strings.every((x) => width(XBOLD, x, s, track) <= IW) ? s : sizeFor(XBOLD, strings, max, track);
}

const report = [];
const fit = (label, need, room) => report.push({ label, need: Math.round(need), room: Math.round(room), ok: need <= room });

// ── type sizes and the card's vertical rhythm (every card reserves the same rows, so rows line up)
const NAME = nameSize([...projects.map((p) => p.name), NEXT.company], NAME_MAX, NAME_MIN, NAME_TRACK);
const TAG = sizeFor(BOLD, [...projects.map((p) => p.tag), NEXT.seeking], TAG_MAX);
const nameLines = (s) => wrap(XBOLD, s, NAME, IW, NAME_TRACK) || [s];
const tagLines = (s) => wrap(BOLD, s, TAG, IW) || [s];
const NAME_ROWS = Math.max(...[...projects.map((p) => p.name), NEXT.company].map((s) => nameLines(s).length));
const TAG_ROWS = Math.max(...[...projects.map((p) => p.tag), NEXT.seeking].map((s) => tagLines(s).length));
const NAME_LH = Math.round(NAME * 1.1);
const TAG_LH = Math.round(TAG * 1.27);
const Y_PERIOD = CY + 40;
const Y_NAME = Y_PERIOD + Math.round(NAME * 1.3);
const Y_TAG = Y_NAME + (NAME_ROWS - 1) * NAME_LH + Math.round(TAG * 1.6);
const Y_PILL = Y_TAG + (TAG_ROWS - 1) * TAG_LH + 26; // pill top
const CH = Y_PILL + PILL_H + 22 - CY;
const H = CY + CH + 28 + FOOT;

// ── animation timing (seconds): the axis draws left → right, each node pops when the line reaches it
const DRAW_START = 0.2;
const DRAW_DUR = 1.4;
const reach = (x) => DRAW_START + (DRAW_DUR * (x - AXIS_X0)) / (ARROW_TIP - AXIS_X0);
const NEXT_AT = DRAW_START + DRAW_DUR + 0.25;
const PING_AT = NEXT_AT + 0.8;
const delay = (s) => `style="animation-delay:${s.toFixed(2)}s"`;

// ── parts: every drawn piece with its horizontal extent, so each strip only carries what it shows
const parts = [];
const part = (x0, x1, svg) => parts.push({ x0, x1, svg });

// title bar and status bar (their backgrounds are drawn in every strip, see strip())
['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => part(23 + i * 28, 41 + i * 28, `<circle cx="${32 + i * 28}" cy="${TITLE / 2}" r="8.5" fill="${c}"/>`));
part(116, 116 + monoWidth('timeline', 22), mono('timeline', 116, TITLE / 2 + 8, 22, { fill: SOFT }));
part(W - 28 - monoWidth(COUNT, 20), W - 28, mono(COUNT, W - 28, TITLE / 2 + 7, 20, { fill: DIM, anchor: 'end' }));
const FY = H - FOOT / 2;
part(28, 40, `<circle cx="34" cy="${FY}" r="6" fill="#fff"/>`);
part(48, 48 + monoWidth('projects.timeline', 20), mono('projects.timeline', 48, FY + 7, 20, { weight: 800, fill: '#fff' }));
const hintW = width(BOLD, HINT, 20);
part(W - 28 - hintW, W - 28, outline(BOLD, HINT, W - 28, FY + 7, 20, { align: 'right', fill: ON_BLUE }));
fit('status bar: left and right labels apart', 48 + monoWidth('projects.timeline', 20) + 40 + hintW, W - 28);
fit('title bar: label and count apart', 116 + monoWidth('timeline', 22) + 40 + monoWidth(COUNT, 20), W - 28);

// axis
const L = ARROW_BASE - AXIS_X0;
part(AXIS_X0 - 6, AXIS_X0 + 6, `<circle class="a fade" ${delay(DRAW_START)} cx="${AXIS_X0}" cy="${AY}" r="6" fill="${AXIS}"/>`);
part(AXIS_X0 - 3, ARROW_BASE + 3, `<path class="draw" d="M${AXIS_X0} ${AY}H${ARROW_BASE}" stroke="${AXIS}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${L} ${L + 20}" stroke-dashoffset="0"/>`);
for (let x = AXIS_X0 + 48; x < ARROW_BASE - 12; x += 96) {
  if (projects.some((_, i) => Math.abs(nodeX(i) - x) < 30)) continue; // a node covers it anyway
  part(x - 2, x + 2, `<rect class="a fade" ${delay(reach(x))} x="${x - 1.5}" y="${AY - 9}" width="3" height="18" fill="${TICK}"/>`);
}
part(
  ARROW_BASE,
  NOW_X + monoWidth('now', 20),
  `<g class="a fade" ${delay(DRAW_START + DRAW_DUR - 0.05)}><path d="M${ARROW_TIP} ${AY}L${ARROW_BASE} ${AY - 12}V${AY + 12}Z" fill="${AXIS}"/>${mono('now', NOW_X, AY + 7, 20, { fill: DIM })}</g>`,
);
part(FUTURE_X0, FUTURE_X1, `<path class="a fade" ${delay(NEXT_AT - 0.15)} d="M${FUTURE_X0} ${AY}H${FUTURE_X1}" stroke="${AXIS}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 12"/>`);
fit('"now" stays left of the future segment', NOW_X + monoWidth('now', 20) + 12, FUTURE_X0 + 1);
fit('future segment long enough', 30, FUTURE_X1 - FUTURE_X0);

// a pill at the bottom of a card: the play badge with the demo length, or the next card's link
function playPill(x, y, time) {
  const w = 16 + 12 + 10 + monoWidth(time, PILL_FS) + 16;
  const tri = `M${x + 16} ${y + 11}V${y + PILL_H - 11}L${x + 28} ${y + PILL_H / 2}Z`;
  return { w, svg: `<rect x="${x}" y="${y}" width="${r1(w)}" height="${PILL_H}" rx="${PILL_H / 2}" fill="${PILL}"/><path d="${tri}" fill="${TEXT}"/>${mono(time, x + 38, y + 26, PILL_FS, { weight: 700, fill: SOFT })}` };
}
function linkPill(x, y, label) {
  const tw = width(BOLD, label, PILL_FS);
  const w = 16 + tw + 10 + 11 + 16;
  const ax = x + 16 + tw + 10;
  const ay = y + PILL_H / 2;
  const arrow = `M${ax} ${ay + 5.5}L${ax + 11} ${ay - 5.5}M${ax + 2} ${ay - 5.5}H${ax + 11}V${ay + 3.5}`; // ↗
  return {
    w,
    svg: `<rect x="${x}" y="${y}" width="${r1(w)}" height="${PILL_H}" rx="${PILL_H / 2}" fill="${PILL}"/>${outline(BOLD, label, x + 16, y + 26, PILL_FS, { fill: TEXT })}<path d="${arrow}" fill="none" stroke="${TEXT}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  };
}

// project cards
projects.forEach((p, i) => {
  const nx = nodeX(i);
  const x = colX(i) + PADX;
  const px = x + INSET;
  const t0 = reach(nx);
  const names = nameLines(p.name);
  const tags = tagLines(p.tag);
  names.forEach((s) => fit(`${p.name}: name "${s}"`, width(XBOLD, s, NAME, NAME_TRACK), IW));
  tags.forEach((s) => fit(`${p.name}: tag "${s}"`, width(BOLD, s, TAG), IW));
  fit(`${p.name}: period`, monoWidth(p.period, PERIOD), IW);
  const pill = p.time ? playPill(px, CY + Y_PILL - CY, p.time) : null;
  if (pill) fit(`${p.name}: play pill`, pill.w, IW);
  part(nx - 2, nx + 2, `<path class="a grow from-top" ${delay(t0 + 0.08)} d="M${nx} ${AY + 18}V${CY}" stroke="${p.color}" stroke-width="4"/>`);
  part(
    x,
    x + CW,
    `<g class="a rise-down" ${delay(t0 + 0.16)}>
  <clipPath id="c${i}"><rect x="${x}" y="${CY}" width="${CW}" height="${CH}" rx="20"/></clipPath>
  <rect x="${x}" y="${CY}" width="${CW}" height="${CH}" rx="20" fill="${CARD}"/>
  <rect x="${x}" y="${CY}" width="${STRIP}" height="${CH}" fill="${p.color}" clip-path="url(#c${i})"/>
  ${mono(p.period, px, Y_PERIOD, PERIOD, { weight: 700, fill: p.color })}
  ${names.map((s, j) => outline(XBOLD, s, px - 1, Y_NAME + j * NAME_LH, NAME, { track: NAME_TRACK, fill: TEXT })).join('')}
  ${tags.map((s, j) => outline(BOLD, s, px, Y_TAG + j * TAG_LH, TAG, { fill: p.color })).join('')}
  ${pill ? pill.svg : ''}
</g>`,
  );
  part(nx - 20, nx + 20, `<g class="a pop" ${delay(t0)}><circle cx="${nx}" cy="${AY}" r="20" fill="${BG}"/><circle cx="${nx}" cy="${AY}" r="13" fill="${p.color}"/></g>`);
});

// the next card: dashed, waiting for a company name (b-timeline.js nextCard)
{
  const nx = NEXT_X;
  const x = colX(projects.length) + PADX;
  const px = x + INSET - STRIP; // no colour strip on this card
  const names = nameLines(NEXT.company);
  const tags = tagLines(NEXT.seeking);
  names.forEach((s) => fit(`next: company "${s}"`, width(XBOLD, s, NAME, NAME_TRACK), IW + STRIP));
  tags.forEach((s) => fit(`next: seeking "${s}"`, width(BOLD, s, TAG), IW + STRIP));
  const pill = linkPill(px, Y_PILL, NEXT.label);
  fit('next: link pill', pill.w, IW + STRIP);
  part(nx - 2, nx + 2, `<path class="a grow from-top" ${delay(NEXT_AT + 0.1)} d="M${nx} ${AY + 18}V${CY}" stroke="${GHOST}" stroke-width="3" stroke-dasharray="7 7"/>`);
  part(
    x,
    x + CW,
    `<g class="a rise-down" ${delay(NEXT_AT + 0.2)}>
  <rect x="${x + 1.5}" y="${CY + 1.5}" width="${CW - 3}" height="${CH - 3}" rx="19" fill="rgba(255,255,255,0.03)" stroke="${GHOST}" stroke-width="3" stroke-dasharray="14 10"/>
  ${mono('next', px, Y_PERIOD, PERIOD, { weight: 700, fill: SOFT })}
  ${names.map((s, j) => outline(XBOLD, s, px - 1, Y_NAME + j * NAME_LH, NAME, { track: NAME_TRACK, fill: TEXT })).join('')}
  ${tags.map((s, j) => outline(BOLD, s, px, Y_TAG + j * TAG_LH, TAG, { fill: SOFT })).join('')}
  ${pill.svg}
</g>`,
  );
  part(nx - 46, nx + 46, `<circle class="ping" cx="${nx}" cy="${AY}" r="13" fill="none" stroke="${TEXT}" stroke-width="5"/>`);
  part(nx - 20, nx + 20, `<g class="a pop" ${delay(NEXT_AT)}><circle cx="${nx}" cy="${AY}" r="20" fill="${BG}"/><circle cx="${nx}" cy="${AY}" r="12" fill="${BG}" stroke="${GHOST}" stroke-width="3" stroke-dasharray="4.7 4.7"/></g>`);
}

// ── one SVG per strip: the whole picture's coordinates, a viewBox showing only that strip
const CSS = `
  .a { animation-duration: .55s; animation-timing-function: cubic-bezier(.2,.8,.2,1); animation-fill-mode: both; }
  .fade { animation-name: fade; animation-duration: .35s; }
  .pop { transform-box: fill-box; transform-origin: center; animation-name: pop; animation-duration: .5s; animation-timing-function: cubic-bezier(.34,1.56,.64,1); }
  .grow { transform-box: fill-box; animation-name: grow; animation-duration: .3s; }
  .from-top { transform-origin: center top; }
  .rise-down { animation-name: rise-down; }
  .draw { animation: draw ${DRAW_DUR}s cubic-bezier(.45,0,.25,1) ${DRAW_START}s both; }
  .ping { opacity: 0; transform-box: fill-box; transform-origin: center; animation: ping 2.4s cubic-bezier(0,.55,.45,1) ${PING_AT.toFixed(2)}s infinite; }
  @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes pop { from { transform: scale(0); } to { transform: scale(1); } }
  @keyframes grow { from { transform: scale(1, 0); } to { transform: scale(1, 1); } }
  @keyframes rise-down { from { opacity: 0; transform: translate(0, -18px); } to { opacity: 1; transform: translate(0, 0); } }
  @keyframes draw { from { stroke-dashoffset: ${L + 8}; } to { stroke-dashoffset: 0; } }
  @keyframes ping { 0% { opacity: .5; transform: scale(1); stroke-width: 5; } 80%, 100% { opacity: 0; transform: scale(3.4); stroke-width: .45; } }
  @media (prefers-reduced-motion: reduce) { .a, .draw, .ping { animation: none; } }
`;
const items = [...projects, NEXT];
const files = items.map((item, i) => {
  const sx = colX(i);
  const body = parts.filter((p) => p.x1 > sx && p.x0 < sx + SW).map((p) => p.svg).join('\n');
  const used = [...new Set([...body.matchAll(/xlink:href="#([^"]+)"/g)].map((m) => m[1]))];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${sx} 0 ${SW} ${H}" width="${SW}" height="${H}" role="img" aria-labelledby="title">
<title id="title">${esc(item.alt)}</title>
<style>${CSS}</style>
<defs><clipPath id="window"><rect width="${W}" height="${H}" rx="22"/></clipPath>
${used.map((id) => `<path id="${id}" d="${glyphs.get(id)}"/>`).join('\n')}
</defs>
<g clip-path="url(#window)">
<rect width="${W}" height="${H}" fill="${BG}"/>
<rect width="${W}" height="${TITLE}" fill="${BAR}"/>
<rect y="${H - FOOT}" width="${W}" height="${FOOT}" fill="${BLUE}"/>
${body}
</g>
<rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="21.5" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>
</svg>
`;
  return { name: `timeline-${item.slug}.svg`, svg, item };
});

mkdirSync(ASSETS, { recursive: true });
for (const f of readdirSync(ASSETS)) if (/^timeline.*\.svg$/.test(f) && !files.some((x) => x.name === f)) rmSync(resolve(ASSETS, f));
for (const f of files) writeFileSync(resolve(ASSETS, f.name), f.svg);

// README: the strips on one line with nothing between them (any space would show as a gap).
// 100% / COLS, a hair under, so rounding can never push the last strip onto a new line.
const pct = `${(Math.floor(10000 / COLS) / 100 - 0.01).toFixed(2)}%`;
const line = files.map((f) => `<a href="${f.item.href}"><img src="assets/${f.name}" width="${pct}" alt="${esc(f.item.alt)}"></a>`).join('');
const readme = readFileSync(README, 'utf8');
const a = readme.indexOf(MARK_START);
const b = readme.indexOf(MARK_END);
if (a < 0 || b < a) throw new Error(`README.md needs the markers ${MARK_START} … ${MARK_END}`);
writeFileSync(README, `${readme.slice(0, a + MARK_START.length)}\n\n${line}\n\n${readme.slice(b)}`);

console.log(`wrote ${files.length} strips of ${SW}×${H} (${files.map((f) => `${f.name} ${(f.svg.length / 1024).toFixed(1)} KB`).join(', ')})`);
console.log(`name ${NAME}px × ${NAME_ROWS} rows, tag ${TAG}px × ${TAG_ROWS} rows, card ${CW}×${CH}, strip width in README ${pct}`);
for (const r of report) console.log(`${r.ok ? 'ok  ' : 'OVER'} ${r.label}: ${r.need} / ${r.room}`);
if (report.some((r) => !r.ok)) process.exitCode = 1;
