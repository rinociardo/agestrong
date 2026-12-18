// dom.js — a tiny element builder. h('button', {class: 'big', onclick}, 'Go')
// Attributes starting with "on" become listeners; style may be an object;
// children may be strings, nodes, arrays, null or false (skipped).

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;          // only for our own SVG strings
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** Replace everything in `root` with `nodes`. */
export function mount(root, ...nodes) {
  root.replaceChildren();
  append(root, nodes);
}

/** Inline SVG from a string we generated ourselves (figure.js). */
export function svg(markup, cls = '') {
  const wrap = document.createElement('span');
  wrap.innerHTML = markup;
  const el = wrap.firstElementChild;
  if (cls) el.classList.add(...cls.split(' '));
  return el;
}
