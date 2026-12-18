// figure.js — draws a stick figure from data/poses.json as an SVG string.
// Pure (no DOM), so the tests can render every pose. Style follows the
// reference drawings: black figure, blue weights and bands, grey props.
// Colours come from CSS classes (styles.css), so dark mode just works.

const VIEW = '0 -8 120 108';
const r1 = n => Math.round(n * 10) / 10;

function poly(pts, cls, width) {
  const p = [];
  for (let i = 0; i < pts.length; i += 2) p.push(`${r1(pts[i])},${r1(pts[i + 1])}`);
  return `<polyline points="${p.join(' ')}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${cls ? ` class="${cls}"` : ''}/>`;
}

/**
 * render(fig, { hideLoad, title }) → '<svg …>…</svg>'
 * hideLoad: drop weights and bands (a bodyweight version of the same move).
 */
export function render(fig, { hideLoad = false, title = '' } = {}) {
  const out = [];
  if (fig.ground !== false) out.push(`<line x1="2" y1="96.5" x2="118" y2="96.5" stroke-width="1" class="ground" stroke="currentColor"/>`);
  for (const p of fig.props || []) out.push(poly(p, 'prop', 2));
  if (!hideLoad) for (const b of fig.bands || []) out.push(poly(b, 'band', 2.4));
  for (const b of fig.balls || []) out.push(`<circle cx="${b[0]}" cy="${b[1]}" r="${b[2]}" stroke-width="1.8" class="ball"/>`);
  for (const l of fig.lines || []) out.push(poly(l, '', 3.6));
  if (fig.head) out.push(`<circle cx="${fig.head[0]}" cy="${fig.head[1]}" r="6" fill="currentColor"/>`);
  if (!hideLoad) for (const [x, y] of fig.weights || []) out.push(`<rect x="${r1(x - 5)}" y="${r1(y - 3)}" width="10" height="6" rx="1.2" class="load" stroke-width="0"/>`);
  if (fig.mark) {
    const [x, y] = fig.mark;
    out.push(`<path d="M${x - 7} ${y - 7}L${x + 7} ${y + 7}M${x + 7} ${y - 7}L${x - 7} ${y + 7}" stroke="currentColor" stroke-width="3" stroke-linecap="round" class="mark"/>`);
  }
  const t = title ? `<title>${title.replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'))}</title>` : '';
  return `<svg class="stick" viewBox="${VIEW}" xmlns="http://www.w3.org/2000/svg" role="img"${title ? '' : ' aria-hidden="true"'}>${t}${out.join('')}</svg>`;
}

/** Both positions of an exercise: { start, end, startCaption, endCaption } or null. */
export function poseFor(exercise, poses) {
  const id = exercise?.pictures?.pose;
  return id && poses[id] ? poses[id] : null;
}
