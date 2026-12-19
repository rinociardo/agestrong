// format.js — small shared pieces of UI: target text, load text, figures.

import { h, svg } from '../dom.js';
import { t } from '../i18n.js';
import { render as renderFig, poseFor } from '../figure.js';
import { loadLabel } from '../units.js';

export function range(min, max) { return min === max ? `${min}` : `${min}–${max}`; }

/** '3 × 8–10 reps each side', '2 × 30 s each side', '3 × 30–40 m' */
export function targetText(tg) {
  const unit = t(`measure.${tg.measure}`);
  const side = tg.perSide ? ` ${t('target.perSide')}` : '';
  const hold = tg.holdSec ? `, ${t('target.hold', { s: tg.holdSec })}` : '';
  return `${tg.sets} × ${range(tg.min, tg.max)} ${unit}${side}${hold}`;
}

export function unitText(measure, value) {
  return t(`measure.${measure}`);
}

export function loadText(app, load, ex) {
  if (!load) return '';
  const count = ex?.load?.count || 1;
  const main = loadLabel(load, app.store.equipmentById, { unit: app.store.profile?.units?.load || 'lb', count, t });
  const also = (load.also || []).map(id => app.store.equipmentById.get(id)?.name).filter(Boolean);
  return also.length ? `${main} + ${also.join(', ')}` : main;
}

/** Start → end pictures with captions; null when the exercise has none. */
export function figurePair(app, ex, { hideLoad = false, captions = true } = {}) {
  const pose = poseFor(ex, app.store.poses);
  if (!pose) return null;
  const hide = hideLoad || !!ex.pictures.hideLoad;
  return h('div', { class: 'fig' },
    h('figure', {}, svg(renderFig(pose.start, { hideLoad: hide, title: pose.startCaption || t('fig.start') })), captions && h('figcaption', {}, pose.startCaption || '')),
    h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
    h('figure', {}, svg(renderFig(pose.end, { hideLoad: hide, title: pose.endCaption || t('fig.end') })), captions && h('figcaption', {}, pose.endCaption || '')));
}

/** Small picture for lists: the end pose, which shows the movement best. */
export function thumb(app, ex, { hideLoad = false } = {}) {
  const pose = poseFor(ex, app.store.poses);
  return h('span', { class: 'thumb' }, pose ? svg(renderFig(pose.end, { hideLoad: hideLoad || !!ex.pictures.hideLoad })) : null);
}

export function fmtDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  try { return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, opts); } catch { return iso; }
}
export function fmtTime(isoTs) {
  try { return new Date(isoTs).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); } catch { return ''; }
}
