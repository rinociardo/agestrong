// tempo.js — turns an exercise's tempo into a timed list of spoken cues
// (FR-20): "down, 2, 3, up". Pure: the player in the UI speaks them.

/**
 * cues(tempo, reps) → [{ atMs, say, rep, kind: 'phase'|'count'|'end' }]
 * A phase longer than 1 s is counted out: 'down' at 0, '2' at 1 s, '3' at 2 s.
 */
export function cues(tempo, reps, { startDelayMs = 1500 } = {}) {
  if (!tempo || !tempo.length || reps < 1) return [];
  const out = [];
  let t = startDelayMs;
  for (let rep = 1; rep <= reps; rep++) {
    for (const ph of tempo) {
      out.push({ atMs: t, say: ph.fast ? `${ph.cue}!` : ph.cue, rep, kind: 'phase' });
      const whole = Math.round(ph.sec);
      for (let s = 2; s <= whole; s++) out.push({ atMs: t + (s - 1) * 1000, say: String(s), rep, kind: 'count' });
      t += ph.sec * 1000;
    }
  }
  out.push({ atMs: t + 200, say: 'done', rep: reps, kind: 'end' });
  return out;
}

export const repMs = tempo => (tempo || []).reduce((s, p) => s + p.sec * 1000, 0);

/** '3-1' style text for the log: seconds of each phase. */
export function label(tempo) {
  return tempo && tempo.length ? tempo.map(p => (p.fast ? 'X' : String(p.sec))).join('-') : null;
}

/** Spoken cues for a hold: start, every 10 s, the last 5 s, switch sides, end. */
export function holdCues(seconds, perSide) {
  const out = [];
  const sides = perSide ? 2 : 1;
  let t = 0;
  for (let side = 1; side <= sides; side++) {
    out.push({ atMs: t, say: side === 1 ? 'hold' : 'other side, hold', side, kind: 'phase' });
    for (let s = 10; s < seconds - 5; s += 10) out.push({ atMs: t + s * 1000, say: `${s}`, side, kind: 'count' });
    for (let s = 5; s >= 1; s--) if (seconds - s > 0) out.push({ atMs: t + (seconds - s) * 1000, say: String(s), side, kind: 'count' });
    t += seconds * 1000;
    if (side < sides) { out.push({ atMs: t, say: 'switch sides', side, kind: 'switch' }); t += 5000; }
  }
  out.push({ atMs: t, say: 'done', side: sides, kind: 'end' });
  return out;
}
