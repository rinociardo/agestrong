// hlc.js — hybrid logical clock stamps (the WaterWise v2 design).
// A stamp is '<13-digit ms>-<4-digit counter>-<deviceId>' and sorts as text.
// It keeps increasing even if the wall clock goes backwards, and the device
// suffix means two devices never produce equal stamps. '0' is the baseline.

export const BASELINE = '0';

export function makeClock(deviceId, ms = 0, n = 0) {
  if (!/^[0-9a-f]{32}$/.test(deviceId)) throw new Error('deviceId must be 32 hex chars');
  return { ms, n, dev: deviceId };
}

export function format(ms, n, dev) {
  return `${String(ms).padStart(13, '0')}-${String(n).padStart(4, '0')}-${dev}`;
}

export function parse(stamp) {
  if (stamp === BASELINE) return null;
  const m = /^(\d{13})-(\d{4})-([0-9a-f]{32})$/.exec(stamp || '');
  if (!m) throw new Error(`bad stamp: ${stamp}`);
  return { ms: Number(m[1]), n: Number(m[2]), dev: m[3] };
}

/** Next stamp: strictly greater than anything issued or observed. Mutates clock. */
export function tick(clock, now = Date.now()) {
  if (now > clock.ms) { clock.ms = now; clock.n = 0; }
  else { clock.n += 1; if (clock.n > 9999) { clock.ms += 1; clock.n = 0; } }
  return format(clock.ms, clock.n, clock.dev);
}

/** Move the clock past a stamp seen from elsewhere. Mutates clock. */
export function observe(clock, stamp) {
  const p = parse(stamp);
  if (!p) return;
  if (p.ms > clock.ms || (p.ms === clock.ms && p.n > clock.n)) { clock.ms = p.ms; clock.n = p.n; }
}

/** The device inside a stamp, or null for the baseline. */
export function stampDevice(stamp) { const p = parse(stamp); return p ? p.dev : null; }

/** 128 random bits as 32 lowercase hex characters. */
export function randomHex128() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}
