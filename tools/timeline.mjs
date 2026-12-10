// Builds assets/timeline.svg for the GitHub profile README.
//
// The look is copied from the résumé site's second screen (src/three/props/secondscreen.js in the
// site's source) and the demo videos' outro (video/src/b-timeline.js): same palette, title bar, node
// and card styles, blue status bar, and the dashed "next" card for [Your Company]. The site screen is
// vertical; here the axis runs left to right (oldest → now → next) so it fits a README.
//
// Every word comes from the site's src/content.js (English), read the same way video/src/data.js does.
// Proportional text is turned into outlines with Nunito (SIL OFL 1.1), so it looks the same on every
// computer; the short monospace labels stay live text (system mono, about 0.6 em per character).
//
// Run from this repo:
//   NUNITO_DIR=<folder with Nunito-Bold.ttf and Nunito-ExtraBold.ttf> node tools/timeline.mjs
// DESK_RESUME points at the site's source; it defaults to a desk-resume folder next to this repo.
// Writes assets/timeline.svg and prints a fit report (exit code 1 if any text would not fit).
// Then run tools/check-timeline.mjs (headless Chrome, no screenshots) before committing.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = resolve(process.env.DESK_RESUME || resolve(HERE, '../../desk-resume'));
const FONTS = process.env.NUNITO_DIR;
if (!FONTS) throw new Error('Set NUNITO_DIR to a folder with Nunito-Bold.ttf and Nunito-ExtraBold.ttf (Google Fonts, SIL OFL 1.1)');
const OUT = resolve(HERE, '../assets/timeline.svg');

const { content } = await import(`${SITE}/src/content.js`);
const { default: opentype } = await import(`${SITE}/node_modules/three/examples/jsm/libs/opentype.module.js`);

const font = (file) => {
  const b = readFileSync(`${FONTS}/${file}`);
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const XBOLD = font('Nunito-ExtraBold.ttf'); // 800: the site's canvas text default (project names)
const BOLD = font('Nunito-Bold.ttf'); // 700: tags and the status bar, as on the site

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
const projects = content.projects.map((p, i) => ({
  no: String(i + 1).padStart(2, '0'),
  name: p.name,
  tag: p.tag,
  period: p.period,
  color: p.color || ACCENT[i % ACCENT.length],
}));
const n = projects.length;
const NEXT = { company: content.next.company, seeking: content.facts[0].v };
const COUNT = `${n} project${n === 1 ? '' : 's'}`; // strings.js projectCount (en)
const NAMEPLATE = `${content.name} · ${content.title}`; // the video's status bar, right side

// ── layout (viewBox units; GitHub shows the README about 830 px wide, so 1 unit ≈ 0.52 px)
const W = 1600;
const TITLE = 60;
const FOOT = 44;
const PAD = 24; // card ↔ window edge
const GAP = 46; // axis ↔ card
const CH = 188; // card height
const M = n + 1; // nodes: the projects, then next
// Cards are centred on their nodes and alternate above / below the axis, so a card may be almost two
// node pitches wide. Widest card that leaves ≥ 24 units between same-side neighbours:
const CW = Math.min(500, Math.floor(((2 * (W - 2 * PAD)) / (M - 1) - 24) / (1 + 2 / (M - 1))));
const X0 = PAD + CW / 2;
const PITCH = (W - 2 * PAD - CW) / (M - 1);
const NODE_X = Array.from({ length: M }, (_, i) => Math.round(X0 + i * PITCH));
const TOP_Y = TITLE + 30;
const AY = TOP_Y + CH + GAP;
const LOW_Y = AY + GAP;
const H = LOW_Y + CH + 30 + FOOT;
const up = (i) => i % 2 === 0; // first card above the axis

const AXIS_X0 = 40;
const LAST_X = NODE_X[n - 1];
const NEXT_X = NODE_X[n];
const ARROW_BASE = LAST_X + 66;
const ARROW_TIP = ARROW_BASE + 24;
const NOW_X = ARROW_TIP + 10;
const FUTURE_X0 = NOW_X + 3 * 20 * MONO_EM + 12;
const FUTURE_X1 = NEXT_X - 24;

// card content (relative to the card's top-left)
const STRIP = 10;
const PX = STRIP + 24; // text inset
const INNER = CW - PX - 24;
const PERIOD = 24; // mono
const INDEX = 26; // mono
const TAG = 22;
const PILL_H = 40;
const PILL_PAD = 16;
const NAME_TRACK = -0.02; // b-timeline.js projectNameSize

// ── helpers
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// opentype adds the letter spacing after the last glyph too; take that one back off
const width = (f, s, size, track = 0) => f.getAdvanceWidth(s, size, { kerning: true, letterSpacing: track }) - (track ? track * size : 0);
// Each distinct glyph is stored once in <defs>, in font units (integers, y flipped), and every
// occurrence is a <use> inside a run group scaled to the font size: about a third of the bytes.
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
const mono = (s, x, y, size, { weight = 600, fill, anchor, cls } = {}) =>
  `<text${cls ? ` class="${cls}"` : ''} x="${r1(x)}" y="${r1(y)}" font-family="${MONO}" font-size="${size}" font-weight="${weight}" fill="${fill}"${anchor ? ` text-anchor="${anchor}"` : ''}>${esc(s)}</text>`;
const monoWidth = (s, size) => [...s].length * size * MONO_EM;
const report = [];
const fit = (label, need, room) => {
  report.push({ label, need: Math.round(need), room: Math.round(room), ok: need <= room });
};

// one name size for every card, the largest ≤ 48 at which the longest name fits (like projectNameSize)
const NAMES = [...projects.map((p) => p.name), NEXT.company];
let NAME = 48;
while (NAME > 20 && Math.max(...NAMES.map((s) => width(XBOLD, s, NAME, NAME_TRACK))) > INNER) NAME -= 1;

// ── animation timing (seconds): the axis draws left → right, each node pops when the line reaches it
const DRAW_START = 0.2;
const DRAW_DUR = 1.4;
const reach = (x) => DRAW_START + (DRAW_DUR * (x - AXIS_X0)) / (ARROW_TIP - AXIS_X0);
const NEXT_AT = DRAW_START + DRAW_DUR + 0.25;
const PING_AT = NEXT_AT + 0.8;
const delay = (s) => `style="animation-delay:${s.toFixed(2)}s"`;

// ── parts
function card(p, i) {
  const nx = NODE_X[i];
  const isUp = up(i);
  const x = nx - CW / 2;
  const y = isUp ? TOP_Y : LOW_Y;
  const px = x + PX;
  const tagW = width(BOLD, p.tag, TAG);
  fit(`${p.name}: name`, width(XBOLD, p.name, NAME, NAME_TRACK), INNER);
  fit(`${p.name}: tag pill`, tagW + 2 * PILL_PAD, INNER);
  fit(`${p.name}: period + index`, monoWidth(p.period, PERIOD) + 24 + monoWidth(p.no, INDEX), INNER);
  const t = reach(nx);
  return `
  <path class="a grow ${isUp ? 'from-bottom' : 'from-top'}" ${delay(t + 0.08)} d="M${nx} ${isUp ? AY - 18 : AY + 18}V${isUp ? y + CH : y}" stroke="${p.color}" stroke-width="4"/>
  <g class="a ${isUp ? 'rise-up' : 'rise-down'}" ${delay(t + 0.16)}>
    <clipPath id="c${i}"><rect x="${x}" y="${y}" width="${CW}" height="${CH}" rx="20"/></clipPath>
    <rect x="${x}" y="${y}" width="${CW}" height="${CH}" rx="20" fill="${CARD}"/>
    <rect x="${x}" y="${y}" width="${STRIP}" height="${CH}" fill="${p.color}" clip-path="url(#c${i})"/>
    ${mono(p.period, px, y + 46, PERIOD, { weight: 700, fill: p.color })}
    ${mono(p.no, x + CW - 24, y + 47, INDEX, { weight: 700, fill: 'rgba(255,255,255,0.13)', anchor: 'end' })}
    ${outline(XBOLD, p.name, px - 2, y + 108, NAME, { track: NAME_TRACK, fill: TEXT })}
    <rect x="${px}" y="${y + 126}" width="${r1(tagW + 2 * PILL_PAD)}" height="${PILL_H}" rx="${PILL_H / 2}" fill="${PILL}"/>
    ${outline(BOLD, p.tag, px + PILL_PAD, y + 126 + 27.5, TAG, { fill: p.color })}
  </g>
  <g class="a pop" ${delay(t)}>
    <circle cx="${nx}" cy="${AY}" r="20" fill="${BG}"/>
    <circle cx="${nx}" cy="${AY}" r="13" fill="${p.color}"/>
  </g>`;
}

function nextCard() {
  const i = n;
  const nx = NEXT_X;
  const isUp = up(i);
  const x = nx - CW / 2;
  const y = isUp ? TOP_Y : LOW_Y;
  const px = x + PX;
  const pillW = width(BOLD, NEXT.seeking, TAG) + 2 * PILL_PAD;
  fit('next: company', width(XBOLD, NEXT.company, NAME, NAME_TRACK), INNER);
  fit('next: seeking pill', pillW, INNER);
  return `
  <path class="a fade" ${delay(NEXT_AT - 0.15)} d="M${FUTURE_X0} ${AY}H${FUTURE_X1}" stroke="${AXIS}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 12"/>
  <path class="a grow ${isUp ? 'from-bottom' : 'from-top'}" ${delay(NEXT_AT + 0.1)} d="M${nx} ${isUp ? AY - 18 : AY + 18}V${isUp ? y + CH : y}" stroke="${GHOST}" stroke-width="3" stroke-dasharray="7 7"/>
  <g class="a ${isUp ? 'rise-up' : 'rise-down'}" ${delay(NEXT_AT + 0.2)}>
    <rect x="${x + 1.5}" y="${y + 1.5}" width="${CW - 3}" height="${CH - 3}" rx="19" fill="rgba(255,255,255,0.03)" stroke="${GHOST}" stroke-width="3" stroke-dasharray="14 10"/>
    ${mono('next', px, y + 46, PERIOD, { weight: 700, fill: SOFT })}
    ${outline(XBOLD, NEXT.company, px - 2, y + 108, NAME, { track: NAME_TRACK, fill: TEXT })}
    <rect x="${px}" y="${y + 126}" width="${r1(pillW)}" height="${PILL_H}" rx="${PILL_H / 2}" fill="${PILL}"/>
    ${outline(BOLD, NEXT.seeking, px + PILL_PAD, y + 126 + 27.5, TAG, { fill: TEXT })}
  </g>
  <circle class="ping" cx="${nx}" cy="${AY}" r="13" fill="none" stroke="${TEXT}" stroke-width="5"/>
  <g class="a pop" ${delay(NEXT_AT)}>
    <circle cx="${nx}" cy="${AY}" r="20" fill="${BG}"/>
    <circle cx="${nx}" cy="${AY}" r="12" fill="${BG}" stroke="${GHOST}" stroke-width="3" stroke-dasharray="4.7 4.7"/>
  </g>`;
}

function axis() {
  const ticks = [];
  for (let x = AXIS_X0 + 48; x < ARROW_BASE - 12; x += 96) {
    ticks.push(`<rect class="a fade" ${delay(reach(x))} x="${x - 1.5}" y="${AY - 9}" width="3" height="18" fill="${TICK}"/>`);
  }
  const L = ARROW_BASE - AXIS_X0;
  return `
  <circle class="a fade" ${delay(DRAW_START)} cx="${AXIS_X0}" cy="${AY}" r="6" fill="${AXIS}"/>
  <path class="draw" d="M${AXIS_X0} ${AY}H${ARROW_BASE}" stroke="${AXIS}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${L} ${L + 20}" stroke-dashoffset="0"/>
  ${ticks.join('\n  ')}
  <g class="a fade" ${delay(DRAW_START + DRAW_DUR - 0.05)}>
    <path d="M${ARROW_TIP} ${AY}L${ARROW_BASE} ${AY - 12}V${AY + 12}Z" fill="${AXIS}"/>
    ${mono('now', NOW_X, AY + 7, 20, { fill: DIM })}
  </g>`;
}

function chrome() {
  const lights = ['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<circle cx="${32 + i * 28}" cy="${TITLE / 2}" r="8.5" fill="${c}"/>`).join('');
  const fy = H - FOOT / 2;
  fit('status bar', 46 + monoWidth('projects.timeline', 20) + 40 + width(BOLD, NAMEPLATE, 20), W - 56);
  return {
    under: `
  <rect width="${W}" height="${H}" fill="${BG}"/>
  <rect width="${W}" height="${TITLE}" fill="${BAR}"/>
  ${lights}
  ${mono('timeline', 116, TITLE / 2 + 8, 22, { fill: SOFT })}
  ${mono(COUNT, W - 28, TITLE / 2 + 7, 20, { fill: DIM, anchor: 'end' })}
  <rect y="${H - FOOT}" width="${W}" height="${FOOT}" fill="${BLUE}"/>
  <circle cx="34" cy="${fy}" r="6" fill="#fff"/>
  ${mono('projects.timeline', 48, fy + 7, 20, { weight: 800, fill: '#fff' })}
  ${outline(BOLD, NAMEPLATE, W - 28, fy + 7, 20, { align: 'right', fill: ON_BLUE })}`,
  };
}

// ── assemble
const L = ARROW_BASE - AXIS_X0;
const label = [
  'Project timeline, oldest to newest:',
  ...projects.map((p) => `${p.name}, ${p.tag}, ${p.period};`),
  `next: ${NEXT.company}, ${NEXT.seeking}.`,
].join(' ');

const body = `<g clip-path="url(#window)">${chrome().under}
${axis()}
${projects.map(card).join('')}
${nextCard()}
</g>`; // built before the <defs> below, which only then know every glyph used

const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="title">
<title id="title">${esc(label)}</title>
<style>
  .a { animation-duration: .55s; animation-timing-function: cubic-bezier(.2,.8,.2,1); animation-fill-mode: both; }
  .fade { animation-name: fade; animation-duration: .35s; }
  .pop { transform-box: fill-box; transform-origin: center; animation-name: pop; animation-duration: .5s; animation-timing-function: cubic-bezier(.34,1.56,.64,1); }
  .grow { transform-box: fill-box; animation-name: grow; animation-duration: .3s; }
  .from-bottom { transform-origin: center bottom; }
  .from-top { transform-origin: center top; }
  .rise-up { animation-name: rise-up; }
  .rise-down { animation-name: rise-down; }
  .draw { animation: draw ${DRAW_DUR}s cubic-bezier(.45,0,.25,1) ${DRAW_START}s both; }
  .ping { opacity: 0; transform-box: fill-box; transform-origin: center; animation: ping 2.4s cubic-bezier(0,.55,.45,1) ${PING_AT.toFixed(2)}s infinite; }
  @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes pop { from { transform: scale(0); } to { transform: scale(1); } }
  @keyframes grow { from { transform: scale(1, 0); } to { transform: scale(1, 1); } }
  @keyframes rise-up { from { opacity: 0; transform: translate(0, 18px); } to { opacity: 1; transform: translate(0, 0); } }
  @keyframes rise-down { from { opacity: 0; transform: translate(0, -18px); } to { opacity: 1; transform: translate(0, 0); } }
  @keyframes draw { from { stroke-dashoffset: ${L + 8}; } to { stroke-dashoffset: 0; } }
  @keyframes ping { 0% { opacity: .5; transform: scale(1); stroke-width: 5; } 80%, 100% { opacity: 0; transform: scale(3.4); stroke-width: .45; } }
  @media (prefers-reduced-motion: reduce) { .a, .draw, .ping { animation: none; } }
</style>
<defs><clipPath id="window"><rect width="${W}" height="${H}" rx="22"/></clipPath>
${[...glyphs].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join('\n')}
</defs>
${body}
<rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="21.5" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>
</svg>
`;

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, svg);
console.log(`wrote ${OUT}: ${W}×${H}, ${(svg.length / 1024).toFixed(1)} KB, card ${CW} wide, name size ${NAME}`);
console.log(`nodes at x = ${NODE_X.join(', ')}; future segment ${Math.round(FUTURE_X1 - FUTURE_X0)} units`);
for (const r of report) console.log(`${r.ok ? 'ok  ' : 'OVER'} ${r.label}: ${r.need} / ${r.room}`);
if (report.some((r) => !r.ok) || FUTURE_X1 - FUTURE_X0 < 30) process.exitCode = 1;
